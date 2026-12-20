// The Table and Calendar views of a board, shown in #view instead of the lists.
import {
  $, S, act, addDaysISO, api, avatar, byId, currentBoard, dueInfo, endCardDrag, esc, fmtDay, icon, labelText, labelsOf,
  matchesFilter, memberById, onRender, openCard, plural, setBoardView, startCardDrag, todayISO,
} from './core.js';
import { openPopover, closePopover } from './popover.js';
import { dropId, dueBody, isCardDrag, mondayOf, swap } from './panels.js';

const title = (job) => job.brief?.businessName || 'Untitled card';

// Module state: what is being looked at.
let month = todayISO().slice(0, 7); // 'YYYY-MM'
let sort = { key: 'list', dir: 'asc' };
let mode = null;

// ------------------------------------------------------------------ drag state

let dragging = false;
let lastDrag = 0;
let dirty = false;
const busy = () => dragging && Date.now() - lastDrag < 4000;
document.addEventListener('dragstart', () => { dragging = true; lastDrag = Date.now(); }, true);
document.addEventListener('dragover', () => { lastDrag = Date.now(); }, true);
document.addEventListener('dragend', () => {
  dragging = false;
  clearDrop();
  if (dirty) renderView();
}, true);
document.addEventListener('drop', () => { dragging = false; }, true);

function clearDrop() {
  document.querySelectorAll('.vc-day.drop-over').forEach((el) => el.classList.remove('drop-over'));
  document.querySelectorAll('.vc-card.is-dragged').forEach((el) => el.classList.remove('is-dragged'));
}

// ------------------------------------------------------------------ data

/** The board's open cards in open lists that pass the search and filter, with their list. */
function boardCards() {
  const board = currentBoard();
  if (!board) return [];
  const lists = board.lists.filter((list) => !list.archived);
  const index = new Map(lists.map((list, i) => [list.id, i]));
  return S.jobs
    .filter((job) => index.has(job.listId) && !job.archived && matchesFilter(job))
    .map((job) => ({ job, list: lists[index.get(job.listId)], listIndex: index.get(job.listId) }))
    .sort((a, b) => a.listIndex - b.listIndex || a.job.order - b.job.order);
}

// ------------------------------------------------------------------ table

const COLUMNS = [
  { key: 'title', label: 'Card' },
  { key: 'list', label: 'List' },
  { key: 'labels', label: 'Labels' },
  { key: 'members', label: 'Members' },
  { key: 'due', label: 'Due date' },
  { key: 'checklist', label: 'Checklist' },
];

function checklistOf(job) {
  const items = (job.checklists ?? []).flatMap((list) => list.items ?? []);
  return { done: items.filter((item) => item.done).length, total: items.length };
}

/** A value to sort by; null always sorts last. */
function sortValue(row, key) {
  const { job } = row;
  switch (key) {
    case 'title': return title(job).toLowerCase();
    case 'list': return row.listIndex * 1e6 + job.order;
    case 'labels': return labelsOf(job).map(labelText).join(' ').toLowerCase() || null;
    case 'members': return (job.assignees ?? []).map((id) => memberById(id)?.name ?? '').join(' ').toLowerCase() || null;
    case 'due': return job.due ? `${job.due} ${job.dueTime || '00:00'}` : null;
    case 'checklist': {
      const c = checklistOf(job);
      return c.total ? c.done / c.total : null;
    }
    default: return 0;
  }
}

function sortRows(rows) {
  const dir = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null && y === null) return a.listIndex - b.listIndex || a.job.order - b.job.order;
    if (x === null) return 1;
    if (y === null) return -1;
    const diff = typeof x === 'number' ? x - y : x.localeCompare(y);
    return diff * dir || a.listIndex - b.listIndex || a.job.order - b.job.order;
  });
}

function tableRow({ job, list }) {
  const cover = job.cover?.color ? `cover-c-${esc(job.cover.color)}` : job.cover ? 'vt-dot-image' : 'vt-dot-none';
  const labels = labelsOf(job);
  const people = (job.assignees ?? []).map(memberById).filter(Boolean);
  const due = dueInfo(job);
  const check = checklistOf(job);
  return `<tr data-card-id="${esc(job.id)}"${job.complete ? ' class="complete"' : ''}>
    <th scope="row" class="vt-card"><button type="button" class="vt-open" data-open data-key="vt-${esc(job.id)}">
      <span class="vt-dot ${cover}" aria-hidden="true"></span>
      ${job.complete ? `<span class="vt-done" title="Complete">${icon('tick', 14)}<span class="sr">Complete:</span></span>` : ''}
      <span class="vt-title">${esc(title(job))}</span></button></th>
    <td class="vt-list">${esc(list.title)}</td>
    <td>${labels.length ? `<span class="labels">${labels.map((l) => `<span class="label label-c-${esc(l.color)}" title="${esc(labelText(l))}">${esc(l.name || '')}<span class="sr">${l.name ? '' : esc(labelText(l))}</span></span>`).join('')}</span>` : ''}</td>
    <td>${people.length ? `<span class="avatars">${people.map((m) => avatar(m)).join('')}</span>` : ''}</td>
    <td>${due ? `<span class="badge ${due.cls}" title="${esc(due.say)}">${icon('clock', 14)}<span aria-hidden="true">${esc(due.text)}</span><span class="sr">${esc(due.say)}</span></span>` : ''}</td>
    <td>${check.total ? `<span class="badge${check.done === check.total ? ' ok' : ''}">${icon('check', 14)}<span aria-hidden="true">${check.done}/${check.total}</span><span class="sr">${check.done} of ${check.total} done</span></span>` : ''}</td>
  </tr>`;
}

function tableHtml() {
  const rows = sortRows(boardCards());
  const head = COLUMNS.map((c) => {
    const active = sort.key === c.key;
    const aria = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" aria-sort="${aria}"><button type="button" class="vt-sort${active ? ' active' : ''}" data-sort="${c.key}" data-key="sort-${c.key}">
      ${esc(c.label)}<span class="vt-arrow" aria-hidden="true">${active ? (sort.dir === 'asc' ? '↑' : '↓') : ''}</span></button></th>`;
  }).join('');
  const empty = rows.length ? '' : `<tr class="vt-empty"><td colspan="${COLUMNS.length}">${
    S.jobs.some((job) => currentBoard()?.lists.some((l) => l.id === job.listId) && !job.archived) ? 'No cards match the search or filter.' : 'No cards on this board yet.'
  }</td></tr>`;
  return `<div class="vw-panel vt-panel">
    <div class="vt-scroll" tabindex="-1">
      <table class="vt">
        <caption class="sr">Cards on ${esc(currentBoard()?.title ?? 'this board')}, ${plural(rows.length, 'card')}</caption>
        <thead><tr>${head}</tr></thead>
        <tbody>${rows.map(tableRow).join('')}${empty}</tbody>
      </table>
    </div>
  </div>`;
}

// ------------------------------------------------------------------ calendar

const MAX_IN_DAY = 4;

function calendarCard(job, key = 'vc') {
  const bar = job.cover?.color ? `<span class="vc-bar cover-c-${esc(job.cover.color)}" aria-hidden="true"></span>` : '';
  const due = dueInfo(job);
  return `<button type="button" class="vc-card${job.complete ? ' complete' : ''}${bar ? ' has-bar' : ''}" draggable="true" data-card-id="${esc(job.id)}" data-open data-key="${key}-${esc(job.id)}" title="${esc(title(job))}${due ? ` (${esc(due.say)})` : ''}">
    ${bar}<span class="vc-title">${job.complete ? `<span class="vc-done">${icon('tick', 10)}<span class="sr">Complete:</span></span>` : ''}${job.dueTime ? `<span class="vc-time${due?.cls === 'alert' ? ' late' : ''}">${esc(job.dueTime)}</span>` : ''}${esc(title(job))}</span>
  </button>`;
}

function byDay(rows) {
  const days = new Map();
  for (const { job } of rows) {
    if (!job.due) continue;
    if (!days.has(job.due)) days.set(job.due, []);
    days.get(job.due).push(job);
  }
  for (const list of days.values()) list.sort((a, b) => (a.dueTime || '').localeCompare(b.dueTime || '') || title(a).localeCompare(title(b)));
  return days;
}

function calendarHtml() {
  const rows = boardCards();
  const days = byDay(rows);
  const undated = rows.filter((r) => !r.job.due).length;
  const first = `${month}-01`;
  const start = mondayOf(first);
  // 31 days after the 1st is always in the next month.
  const last = addDaysISO(`${addDaysISO(first, 31).slice(0, 7)}-01`, -1);
  const weeks = Math.ceil((Math.round((new Date(`${last}T00:00:00`) - new Date(`${start}T00:00:00`)) / 864e5) + 1) / 7);
  const today = todayISO();
  const weekdays = Array.from({ length: 7 }, (_, i) => `<div class="vc-wd" aria-hidden="true">${esc(fmtDay(addDaysISO(start, i), { weekday: 'short' }))}</div>`).join('');
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const day = addDaysISO(start, i);
    const cards = days.get(day) ?? [];
    const shown = cards.length > MAX_IN_DAY ? cards.slice(0, MAX_IN_DAY - 1) : cards;
    const more = cards.length - shown.length;
    const cls = [
      'vc-day',
      day.slice(0, 7) !== month ? 'outside' : '',
      day === today ? 'today' : '',
      cards.length ? 'has-cards' : '',
    ].filter(Boolean).join(' ');
    return `<div class="${cls}" data-day="${day}" role="group" aria-label="${esc(fmtDay(day, { weekday: 'long', day: 'numeric', month: 'long' }))}${cards.length ? `, ${plural(cards.length, 'card')}` : ''}">
      <div class="vc-date"><span class="vc-wd-inline">${esc(fmtDay(day, { weekday: 'short' }))}</span><span class="vc-dn">${day.slice(8) === '01' ? esc(fmtDay(day, { day: 'numeric', month: 'short' })) : Number(day.slice(8))}</span></div>
      <div class="vc-cards">${shown.map((job) => calendarCard(job)).join('')}${more ? `<button type="button" class="vc-more" data-more="${day}" data-key="more-${day}">+${more} more</button>` : ''}</div>
    </div>`;
  }).join('');
  const label = fmtDay(first, { month: 'long', year: 'numeric' });
  return `<div class="vw-panel vc-panel">
    <header class="vc-head">
      <h2 class="vc-month" aria-live="polite">${esc(label)}</h2>
      <div class="vc-nav">
        <button type="button" class="subtle" data-month="today" data-key="m-today">Today</button>
        <button type="button" class="icon-btn" data-month="-1" data-key="m-prev" aria-label="Previous month">${icon('left')}</button>
        <button type="button" class="icon-btn" data-month="1" data-key="m-next" aria-label="Next month">${icon('right')}</button>
      </div>
      <span class="spacer"></span>
      <p class="vc-undated">${icon('calendar', 14)}<span>${plural(undated, 'card')} with no due date</span>${undated ? ' <button type="button" class="text-btn" data-to-table data-key="to-table">Show in table</button>' : ''}</p>
    </header>
    <div class="vc-grid" style="--weeks:${weeks}">${weekdays}${cells}</div>
    ${[...days.keys()].some((day) => day.startsWith(month)) ? '' : `<p class="vc-empty-month">No cards due in ${esc(label)}.</p>`}
  </div>`;
}

function shiftMonth(by) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function openMore(anchor, day) {
  openPopover(anchor, {
    title: fmtDay(day, { weekday: 'long', day: 'numeric', month: 'long' }),
    width: 280,
    className: 'vc-more-pop',
    render(body) {
      const jobs = byDay(boardCards()).get(day) ?? [];
      body.innerHTML = `<div class="vc-more-list">${jobs.map((job) => calendarCard(job, 'pop')).join('')}</div>`;
      body.addEventListener('click', (event) => {
        const card = event.target.closest('[data-card-id]');
        if (!card) return;
        closePopover();
        openCard(card.dataset.cardId);
      });
      body.addEventListener('dragstart', (event) => {
        const card = event.target.closest('[data-card-id]');
        if (card) startCardDrag(event, card.dataset.cardId);
      });
      body.addEventListener('dragend', () => endCardDrag());
    },
  });
}

/** Set a card's due date from a drop on a day. A card from elsewhere (the Inbox) joins this board first. */
async function dropOnDay(id, day) {
  const job = byId(id);
  const board = currentBoard();
  if (!job || !board) return;
  const here = board.lists.some((list) => list.id === job.listId && !list.archived);
  if (here && job.due === day) return;
  const target = board.lists.find((list) => !list.archived);
  await act(async () => {
    if (!here) {
      if (!target) throw new Error('Add a list to this board first');
      await api(`/api/jobs/${id}/move`, { method: 'POST', body: { to: target.id, before: null } });
    }
    await api(`/api/jobs/${id}`, { method: 'PATCH', body: dueBody(job, day) });
  });
}

// ------------------------------------------------------------------ wiring

function wire(view) {
  view.addEventListener('click', (event) => {
    const sortButton = event.target.closest('[data-sort]');
    if (sortButton) {
      const key = sortButton.dataset.sort;
      sort = sort.key === key ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' };
      renderView(true);
      return;
    }
    const nav = event.target.closest('[data-month]');
    if (nav) {
      if (nav.dataset.month === 'today') month = todayISO().slice(0, 7);
      else shiftMonth(Number(nav.dataset.month));
      renderView(true);
      return;
    }
    if (event.target.closest('[data-to-table]')) {
      setBoardView('table');
      return;
    }
    const more = event.target.closest('[data-more]');
    if (more) {
      openMore(more, more.dataset.more);
      return;
    }
    // A card in the calendar, the card button in the table, or anywhere on a table row.
    const card = event.target.closest('[data-card-id]');
    if (card && !event.target.closest('a')) openCard(card.dataset.cardId);
  });

  view.addEventListener('dragstart', (event) => {
    const card = event.target.closest?.('.vc-card[data-card-id]');
    if (!card) return;
    startCardDrag(event, card.dataset.cardId);
    setTimeout(() => card.classList.add('is-dragged'));
  });
  view.addEventListener('dragend', () => {
    endCardDrag();
    clearDrop();
  });
  view.addEventListener('dragover', (event) => {
    const day = event.target.closest('.vc-day');
    if (!day || !isCardDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    for (const el of view.querySelectorAll('.vc-day.drop-over')) if (el !== day) el.classList.remove('drop-over');
    day.classList.add('drop-over');
  });
  view.addEventListener('dragleave', (event) => {
    const day = event.target.closest('.vc-day');
    if (day && !day.contains(event.relatedTarget)) day.classList.remove('drop-over');
  });
  view.addEventListener('drop', (event) => {
    const day = event.target.closest('.vc-day');
    const id = dropId(event);
    if (!day || !id) return;
    event.preventDefault();
    clearDrop();
    endCardDrag();
    dragging = false;
    dropOnDay(id, day.dataset.day);
  });
}

export function renderView(force = false) {
  const view = $('view');
  const show = S.view === 'board' && (S.boardView === 'table' || S.boardView === 'calendar') && Boolean(currentBoard());
  view.hidden = !show;
  if (!show) {
    mode = null;
    return;
  }
  if (busy() && !force) {
    dirty = true;
    return;
  }
  dirty = false;
  if (mode !== S.boardView) {
    mode = S.boardView;
    view.dataset.mode = mode;
    view.setAttribute('aria-label', mode === 'table' ? 'Table' : 'Calendar');
  }
  swap(view, mode === 'table' ? tableHtml() : calendarHtml());
}

export function init() {
  wire($('view'));
  onRender(renderView);
}
