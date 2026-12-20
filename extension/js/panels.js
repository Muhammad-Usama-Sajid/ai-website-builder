// The Inbox and Planner side panels, the floating switcher at the bottom, and the Switch boards popover.
import {
  $, S, act, addDaysISO, api, attachmentUrl, backgroundUrl, boardOfJob, byId, cardsIn, draggingCard, dueInfo, endCardDrag, esc,
  fmtDay, goTo, hooks, icon, listById, onRender, openBoards, openCard, plural, startCardDrag, todayISO, togglePanel,
} from './core.js';
import { openPopover } from './popover.js';

const INBOX_LIST = 'inbox-list';

// ------------------------------------------------------------------ helpers shared with views.js

/** Monday of the week that holds `iso`. */
export function mondayOf(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return addDaysISO(iso, -((d.getDay() + 6) % 7));
}

/** The card id being dragged, from this page or from the drop event. */
export function dropId(event) {
  return draggingCard() || event.dataTransfer?.getData('text/x-card') || '';
}
/** Whether a drag carries a card (the id itself is only readable on drop). */
export const isCardDrag = (event) => Boolean(draggingCard()) || [...(event.dataTransfer?.types ?? [])].includes('text/x-card');

/**
 * The PATCH body that moves a card's due date to `day`, keeping its time.
 * A start date would end up after the due date, so it moves by the same number of days.
 */
export function dueBody(job, day) {
  const body = { due: day };
  if (job.start) {
    if (job.due) {
      const shift = Math.round((new Date(`${day}T00:00:00`) - new Date(`${job.due}T00:00:00`)) / 864e5);
      if (shift) body.start = addDaysISO(job.start, shift);
    }
    if ((body.start ?? job.start) > day) body.start = day;
  }
  return body;
}

/**
 * Replace an element's content only when it changed, and put the keyboard focus back on the
 * element with the same data-key afterwards (so the 2.5 s refresh never steals focus).
 */
export function swap(el, html) {
  if (el._html === html) return false;
  const key = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const scroll = el.scrollTop;
  el.innerHTML = html;
  el._html = html;
  el.scrollTop = scroll;
  if (key) el.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  return true;
}

/** Due date, checklist and comment badges for a compact card. */
export function cardBadges(job) {
  const parts = [];
  const due = dueInfo(job);
  if (due) parts.push(`<span class="badge ${due.cls}" title="${esc(due.say)}">${icon('clock', 14)}<span aria-hidden="true">${esc(due.text)}</span><span class="sr">${esc(due.say)}</span></span>`);
  const items = (job.checklists ?? []).flatMap((list) => list.items ?? []);
  if (items.length) {
    const done = items.filter((item) => item.done).length;
    parts.push(`<span class="badge${done === items.length ? ' ok' : ''}" title="Checklist items">${icon('check', 14)}<span aria-hidden="true">${done}/${items.length}</span><span class="sr">${done} of ${items.length} checklist items done</span></span>`);
  }
  const comments = job.comments?.length ?? 0;
  if (comments) parts.push(`<span class="badge" title="Comments">${icon('comment', 14)}<span aria-hidden="true">${comments}</span><span class="sr">${plural(comments, 'comment')}</span></span>`);
  return parts.length ? `<span class="pc-badges">${parts.join('')}</span>` : '';
}

/** A card's cover: a colour strip or the image, or nothing. */
function coverHtml(job) {
  if (job.cover?.color) return `<span class="pc-cover cover-c-${esc(job.cover.color)}" aria-hidden="true"></span>`;
  if (job.cover?.attachmentId && job.attachments?.some((a) => a.id === job.cover.attachmentId)) {
    return `<img class="pc-cover-img" src="${esc(attachmentUrl(job.id, job.cover.attachmentId))}" alt="" loading="lazy">`;
  }
  return '';
}

const title = (job) => job.brief?.businessName || 'Untitled card';

// ------------------------------------------------------------------ drag state

// While a card is being dragged anywhere on the page, redraws wait (they would drop the drag).
let dragging = false;
let lastDrag = 0;
let dirty = false;
const busy = () => dragging && Date.now() - lastDrag < 4000;
document.addEventListener('dragstart', () => { dragging = true; lastDrag = Date.now(); }, true);
document.addEventListener('dragover', () => { lastDrag = Date.now(); }, true);
document.addEventListener('dragend', () => {
  dragging = false;
  clearGaps();
  if (dirty) renderPanels();
}, true);
document.addEventListener('drop', () => {
  dragging = false;
  setTimeout(clearGaps);
}, true);

function clearGaps() {
  document.querySelectorAll('.pc-gap').forEach((el) => el.remove());
  document.querySelectorAll('.pl-day.drop-over').forEach((el) => el.classList.remove('drop-over'));
  document.querySelectorAll('.is-dragged').forEach((el) => el.classList.remove('is-dragged'));
}

function dragSource(el) {
  el.addEventListener('dragstart', (event) => {
    const source = event.target.closest?.('[data-card-id]');
    if (!source) return;
    startCardDrag(event, source.dataset.cardId);
    // Dim the card after the browser has taken its picture for the drag image.
    setTimeout(() => source.classList.add('is-dragged'));
  });
  el.addEventListener('dragend', () => {
    endCardDrag();
    clearGaps();
  });
}

// ------------------------------------------------------------------ switcher

function buildSwitcher() {
  const nav = $('switcher');
  nav.innerHTML = [
    ['inbox', 'inbox', 'Inbox'],
    ['planner', 'calendar', 'Planner'],
    ['board', 'board', 'Board'],
    ['switch', 'switch', 'Switch boards'],
    ['chat', 'comment', 'Chat'], // the phone app's Claude chat (owner, 30 Nov 2026; chat.js)
  ].map(([key, ic, text]) => `<button type="button" class="sw-btn" data-sw="${key}" title="${text}"${key === 'switch' || key === 'chat' ? ' aria-haspopup="dialog"' : ' aria-pressed="false"'}>${icon(ic, 16)}<span class="sw-text">${text}</span></button>`).join('');
  nav.addEventListener('click', (event) => {
    const button = event.target.closest('[data-sw]');
    if (!button) return;
    const key = button.dataset.sw;
    if (key === 'inbox' || key === 'planner') togglePanel(key);
    else if (key === 'switch') openSwitchBoards(button);
    else if (key === 'chat') hooks.openChat();
    else if (S.view !== 'board') goTo('board');
    else if (window.innerWidth <= 760 && (S.panels.inbox || S.panels.planner)) {
      // On a narrow screen the panels cover the board: Board brings it back.
      togglePanel('inbox', false);
      togglePanel('planner', false);
    }
  });
}

function renderSwitcher() {
  const nav = $('switcher');
  const pressed = { inbox: Boolean(S.panels.inbox), planner: Boolean(S.panels.planner), board: S.view === 'board' };
  for (const [key, on] of Object.entries(pressed)) nav.querySelector(`[data-sw="${key}"]`)?.setAttribute('aria-pressed', String(on));
}

// ------------------------------------------------------------------ Inbox

function buildInbox() {
  const panel = $('inbox-panel');
  panel.innerHTML = `
    <header class="sp-head">
      <h2>${icon('inbox', 16)} Inbox</h2>
      <button type="button" class="icon-btn" data-close-panel="inbox" aria-label="Close Inbox">${icon('close')}</button>
    </header>
    <div class="sp-scroll" id="inbox-scroll">
      <form class="ip-add" id="inbox-add-form">
        <label class="sr" for="inbox-add">Add a card to the Inbox</label>
        <textarea id="inbox-add" rows="1" placeholder="Add a card" maxlength="300" autocomplete="off"></textarea>
        <div class="ip-add-actions">
          <button type="submit" class="primary">Add card</button>
          <span class="hint">Enter to add, Esc to stop</span>
        </div>
      </form>
      <ol class="pc-list" id="inbox-cards" aria-label="Inbox cards"></ol>
      <div id="inbox-empty" class="ip-empty" hidden>
        <p>Capture to-dos here, then drag them onto a board.</p>
      </div>
    </div>
    <footer class="sp-foot">${icon('lock', 14)}<span>The Inbox is only visible to you</span></footer>`;

  const box = $('inbox-add');
  const grow = () => {
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight + 2, 160)}px`;
  };
  async function add() {
    const text = box.value.replace(/\s+/g, ' ').trim();
    if (!text) return;
    box.value = '';
    grow();
    await act(() => api('/api/jobs', { method: 'POST', body: { title: text, listId: INBOX_LIST, top: true } }));
  }
  box.addEventListener('input', grow);
  box.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      add();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      box.blur();
    }
  });
  $('inbox-add-form').addEventListener('submit', (event) => {
    event.preventDefault();
    add();
    box.focus();
  });

  panel.addEventListener('click', (event) => {
    const close = event.target.closest('[data-close-panel]');
    if (close) return closePanel(close.dataset.closePanel);
    const card = event.target.closest('.pc-card[data-card-id]');
    if (card) openCard(card.dataset.cardId);
  });

  const list = $('inbox-cards');
  dragSource(list);
  // The whole scrolling area takes drops, so an empty Inbox still accepts a card.
  const zone = $('inbox-scroll');
  zone.addEventListener('dragover', (event) => {
    if (!isCardDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    showGap(list, event.clientY);
  });
  zone.addEventListener('dragleave', (event) => {
    if (!zone.contains(event.relatedTarget)) list.querySelector('.pc-gap')?.remove();
  });
  zone.addEventListener('drop', (event) => {
    const id = dropId(event);
    if (!id) return;
    event.preventDefault();
    const before = beforeCard(list, event.clientY, id);
    list.querySelector('.pc-gap')?.remove();
    endCardDrag();
    dragging = false;
    const job = byId(id);
    if (!job) return;
    // Dropped where it already is: nothing to do.
    const order = cardsIn(INBOX_LIST).map((c) => c.id);
    if (job.listId === INBOX_LIST && order[order.indexOf(id) + 1] === (before ?? undefined)) return;
    act(() => api(`/api/jobs/${id}/move`, { method: 'POST', body: { to: INBOX_LIST, before } }));
  });
}

/** The card the dragged one would land before, from the pointer height; null for the end. */
function beforeCard(list, y, id) {
  for (const el of list.querySelectorAll('.pc-card[data-card-id]')) {
    if (el.dataset.cardId === id) continue;
    const box = el.getBoundingClientRect();
    if (y < box.top + box.height / 2) return el.dataset.cardId;
  }
  return null;
}

function showGap(list, y) {
  const id = draggingCard();
  const before = beforeCard(list, y, id);
  let gap = list.querySelector('.pc-gap');
  if (!gap) {
    gap = document.createElement('li');
    gap.className = 'pc-gap';
    gap.setAttribute('aria-hidden', 'true');
    const source = id && list.querySelector(`.pc-card[data-card-id="${CSS.escape(id)}"]`);
    gap.style.height = `${source ? source.offsetHeight : 40}px`;
  }
  const at = before ? list.querySelector(`.pc-card[data-card-id="${CSS.escape(before)}"]`)?.closest('li') : null;
  if (at) {
    if (gap.nextElementSibling !== at) list.insertBefore(gap, at);
  } else if (list.lastElementChild !== gap) list.append(gap);
}

function inboxCard(job) {
  const done = job.complete ? `<span class="pc-done" title="Complete">${icon('tick', 14)}<span class="sr">Complete:</span></span>` : '';
  return `<li><button type="button" class="pc-card${job.complete ? ' complete' : ''}" draggable="true" data-card-id="${esc(job.id)}" data-key="inbox-${esc(job.id)}">
    ${coverHtml(job)}
    <span class="pc-body"><span class="pc-title">${done}${esc(title(job))}</span>${cardBadges(job)}</span>
  </button></li>`;
}

function renderInbox() {
  const panel = $('inbox-panel');
  panel.hidden = !S.panels.inbox;
  if (panel.hidden) return;
  if (!$('inbox-cards')) buildInbox();
  const cards = cardsIn(INBOX_LIST);
  swap($('inbox-cards'), cards.map(inboxCard).join(''));
  $('inbox-empty').hidden = cards.length > 0;
}

// ------------------------------------------------------------------ Planner

let weekStart = mondayOf(todayISO());

function buildPlanner() {
  const panel = $('planner-panel');
  panel.innerHTML = `
    <header class="sp-head">
      <h2>${icon('calendar', 16)} Planner</h2>
      <button type="button" class="icon-btn" data-close-panel="planner" aria-label="Close Planner">${icon('close')}</button>
    </header>
    <div class="pl-nav">
      <p class="pl-month" id="planner-month" aria-live="polite"></p>
      <button type="button" class="subtle" data-week="today">Today</button>
      <button type="button" class="icon-btn" data-week="-7" aria-label="Previous week">${icon('left')}</button>
      <button type="button" class="icon-btn" data-week="7" aria-label="Next week">${icon('right')}</button>
    </div>
    <div class="sp-scroll"><ol class="pl-days" id="planner-days" aria-label="Days of the week"></ol></div>`;

  panel.addEventListener('click', (event) => {
    const close = event.target.closest('[data-close-panel]');
    if (close) return closePanel(close.dataset.closePanel);
    const nav = event.target.closest('[data-week]');
    if (nav) {
      weekStart = nav.dataset.week === 'today' ? mondayOf(todayISO()) : addDaysISO(weekStart, Number(nav.dataset.week));
      renderPlanner();
      return;
    }
    const check = event.target.closest('[data-complete]');
    if (check) {
      const job = byId(check.closest('[data-card-id]').dataset.cardId);
      if (job) act(() => api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { complete: !job.complete } }));
      return;
    }
    const open = event.target.closest('[data-open]');
    if (open) openCard(open.closest('[data-card-id]').dataset.cardId);
  });

  const days = $('planner-days');
  dragSource(days);
  days.addEventListener('dragover', (event) => {
    const day = event.target.closest('.pl-day');
    if (!day || !isCardDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    for (const el of days.querySelectorAll('.pl-day.drop-over')) if (el !== day) el.classList.remove('drop-over');
    day.classList.add('drop-over');
  });
  days.addEventListener('dragleave', (event) => {
    const day = event.target.closest('.pl-day');
    if (day && !day.contains(event.relatedTarget)) day.classList.remove('drop-over');
  });
  days.addEventListener('drop', (event) => {
    const day = event.target.closest('.pl-day');
    const id = dropId(event);
    if (!day || !id) return;
    event.preventDefault();
    day.classList.remove('drop-over');
    endCardDrag();
    dragging = false;
    const job = byId(id);
    if (!job || job.due === day.dataset.day) return;
    act(() => api(`/api/jobs/${id}`, { method: 'PATCH', body: dueBody(job, day.dataset.day) }));
  });
}

/** Cards due on a day, on any open board or the Inbox, by time (all-day ones first). */
function dueOn(day) {
  return S.jobs
    .filter((job) => job.due === day && !job.archived)
    .filter((job) => {
      const b = boardOfJob(job);
      return b && !b.closed && !listById(job.listId)?.archived;
    })
    .sort((a, b) => (a.dueTime || '').localeCompare(b.dueTime || '') || title(a).localeCompare(title(b)));
}

function plannerRow(job) {
  const b = boardOfJob(job);
  const cover = job.cover?.color ? ` cover-c-${esc(job.cover.color)}` : '';
  const due = dueInfo(job);
  return `<li><div class="pl-card${job.complete ? ' complete' : ''}" draggable="true" data-card-id="${esc(job.id)}">
    <span class="pl-bar${cover}" aria-hidden="true"></span>
    <button type="button" class="pl-check" data-complete aria-pressed="${job.complete}" data-key="plc-${esc(job.id)}" aria-label="${job.complete ? 'Mark incomplete' : 'Mark complete'}: ${esc(title(job))}">${icon('tick', 12)}</button>
    <button type="button" class="pl-open" data-open data-key="plo-${esc(job.id)}">
      <span class="pl-title">${esc(title(job))}</span>
      <span class="pl-meta"><span>${esc(b?.inbox ? 'Inbox' : b?.title ?? '')}</span>${job.dueTime ? `<span class="pl-time${due && due.cls === 'alert' ? ' late' : ''}">${esc(job.dueTime)}</span>` : ''}</span>
    </button>
  </div></li>`;
}

function renderPlanner() {
  const panel = $('planner-panel');
  panel.hidden = !S.panels.planner;
  if (panel.hidden) return;
  if (!$('planner-days')) buildPlanner();
  const today = todayISO();
  const end = addDaysISO(weekStart, 6);
  const sameMonth = weekStart.slice(0, 7) === end.slice(0, 7);
  const month = (iso) => fmtDay(iso, { month: 'long', year: 'numeric' });
  $('planner-month').textContent = sameMonth ? month(weekStart) : `${fmtDay(weekStart, { month: 'short' })} – ${month(end)}`;
  const html = Array.from({ length: 7 }, (_, i) => {
    const day = addDaysISO(weekStart, i);
    const cards = dueOn(day);
    return `<li class="pl-day${day === today ? ' today' : ''}${day < today ? ' past' : ''}" data-day="${day}">
      <h3 class="pl-date"><span class="pl-wd">${esc(fmtDay(day, { weekday: 'short' }))}</span><span class="pl-dn">${esc(fmtDay(day, { day: 'numeric' }))}</span>${day === today ? '<span class="pl-today">Today</span>' : ''}<span class="sr">${esc(fmtDay(day, { month: 'long' }))}</span></h3>
      ${cards.length ? `<ol class="pl-cards">${cards.map(plannerRow).join('')}</ol>` : '<p class="pl-none">Nothing planned</p>'}
    </li>`;
  }).join('');
  swap($('planner-days'), html);
}

function closePanel(name) {
  togglePanel(name, false);
  $('switcher').querySelector(`[data-sw="${name}"]`)?.focus();
}

// ------------------------------------------------------------------ Switch boards

function openSwitchBoards(anchor) {
  openPopover(anchor, {
    title: 'Switch boards',
    width: 340,
    className: 'switch-pop',
    render(body, pop) {
      body.innerHTML = `<label class="sr" for="switch-search">Search your boards</label>
        <input type="search" id="switch-search" placeholder="Search your boards" autocomplete="off">
        <div class="sb-results" id="switch-results"></div>`;
      const input = body.querySelector('#switch-search');
      const results = body.querySelector('#switch-results');
      const row = (b) => `<button type="button" class="sb-row${b.id === S.boardId && S.view === 'board' ? ' current' : ''}" data-board="${esc(b.id)}">
        <span class="sb-swatch${b.background === 'image' ? '' : ` bg-${esc(b.background)}`}" data-bg-image="${b.background === 'image' ? esc(b.id) : ''}" aria-hidden="true"></span>
        <span class="sb-title">${esc(b.title)}</span>
        ${b.starred ? `<span class="sb-star" title="Starred">${icon('star', 14)}<span class="sr">Starred</span></span>` : ''}
      </button>`;
      const draw = () => {
        const q = input.value.trim().toLowerCase();
        const boards = openBoards().filter((b) => !q || b.title.toLowerCase().includes(q));
        const starred = boards.filter((b) => b.starred);
        results.innerHTML = boards.length
          ? `${starred.length ? `<p class="pop-sub">${icon('star', 14)} Starred</p><div class="sb-group">${starred.map(row).join('')}</div>` : ''}
             <p class="pop-sub">${icon('board', 14)} Your boards</p><div class="sb-group">${boards.map(row).join('')}</div>`
          : `<p class="hint sb-none">No boards match “${esc(input.value.trim())}”.</p>`;
        for (const swatch of results.querySelectorAll('[data-bg-image]:not([data-bg-image=""])')) {
          const b = openBoards().find((x) => x.id === swatch.dataset.bgImage);
          if (b) swatch.style.backgroundImage = `url(${JSON.stringify(backgroundUrl(b))})`;
        }
      };
      const go = (id) => {
        pop.close();
        goTo('board', id);
      };
      input.addEventListener('input', draw);
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          const first = results.querySelector('[data-board]');
          if (first) go(first.dataset.board);
        } else if (event.key === 'ArrowDown') {
          event.preventDefault();
          results.querySelector('[data-board]')?.focus();
        }
      });
      results.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        const rows = [...results.querySelectorAll('[data-board]')];
        const i = rows.indexOf(document.activeElement);
        if (i < 0) return;
        event.preventDefault();
        if (event.key === 'ArrowUp' && i === 0) input.focus();
        else rows[Math.min(rows.length - 1, Math.max(0, i + (event.key === 'ArrowDown' ? 1 : -1)))].focus();
      });
      results.addEventListener('click', (event) => {
        const button = event.target.closest('[data-board]');
        if (button) go(button.dataset.board);
      });
      draw();
    },
  });
}

// ------------------------------------------------------------------ start

export function renderPanels(force = false) {
  renderSwitcher();
  if (busy() && !force) {
    dirty = true;
    return;
  }
  dirty = false;
  renderInbox();
  renderPlanner();
}

export function init() {
  buildSwitcher();
  hooks.switchBoards = (anchor) => openSwitchBoards(anchor ?? $('switcher').querySelector('[data-sw="switch"]'));
  onRender(renderPanels);
}
