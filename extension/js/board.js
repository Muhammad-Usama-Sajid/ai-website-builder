// The board: its header, lists, cards, drag and drop, list menus and quick edit.
import {
  $, S, act, api, avatar, boardById, boardPeople, byId, cardsIn, currentBoard, draggingCard, dueInfo, endCardDrag, esc, filterCount,
  hooks, icon, labelText, labelsOf, listById, matchesFilter, onRender, openBoards, openCard, plural, render, setBoardView,
  startCardDrag, attachmentUrl, toast, COLOR_NAMES,
} from './core.js';
import { closePopover, menuItems, openPopover, popoverOpen } from './popover.js';
import { DROP_HINT, dropEffect, siteLine } from './website.js';
import { cardPopover } from './card.js';

const board = $('board');
const head = $('board-head');

let composeList = null; // list whose "Add a card" box is open
let renameList = null;
let renameBoard = false;
let addingList = false;
let drag = null; // { kind: 'card' | 'list', id, list, before }
let hoverCard = null;
let lastKey = '';

// ------------------------------------------------------------------ card front

function badges(job) {
  const out = [];
  if (job.isTemplate) out.push(`<span class="badge template">${icon('template', 14)}This card is a template</span>`);
  if (job.watching) out.push(`<span class="badge" title="You are watching this card">${icon('eye', 14)}<span class="sr">Watching</span></span>`);
  const due = dueInfo(job);
  if (due) out.push(`<span class="badge ${due.cls}" title="${esc(due.say)}">${icon(job.complete ? 'check' : 'clock', 14)}${esc(due.text)}<span class="sr"> (${esc(due.say)})</span></span>`);
  if (job.description) out.push(`<span class="badge" title="This card has a description">${icon('text', 14)}<span class="sr">Has a description</span></span>`);
  if (job.comments?.length) out.push(`<span class="badge" title="${plural(job.comments.length, 'comment')}">${icon('comment', 14)}${job.comments.length}</span>`);
  if (job.attachments?.length) out.push(`<span class="badge" title="${plural(job.attachments.length, 'attachment')}">${icon('clip', 14)}${job.attachments.length}</span>`);
  const items = (job.checklists ?? []).flatMap((l) => l.items);
  if (items.length) {
    const done = items.filter((i) => i.done).length;
    out.push(`<span class="badge ${done === items.length ? 'ok' : ''}" title="Checklist items">${icon('check', 14)}${done}/${items.length}</span>`);
  }
  const p = job.palette;
  const swatches = p ? `<span class="swatches" title="Brand palette" aria-hidden="true">${[p.background, p.surface, p.accent, p.dark].map((hex) => `<i style="background:${esc(hex)}"></i>`).join('')}</span>` : '';
  const people = (job.assignees ?? []).map((id) => S.members.find((m) => m.id === id)).filter(Boolean);
  const avatars = people.length ? `<span class="avatars">${people.map((m) => avatar(m)).join('')}</span>` : '';
  return out.length || swatches || avatars ? `<div class="badges">${out.join('')}<span class="spacer"></span>${swatches}${avatars}</div>` : '';
}

export function coverHtml(job, size = 'cover-sm') {
  if (!job.cover) return '';
  if (job.cover.color) return `<div class="cover ${size} cover-c-${esc(job.cover.color)}" aria-hidden="true"></div>`;
  const att = job.attachments?.find((a) => a.id === job.cover.attachmentId);
  return att ? `<div class="cover ${size} image" aria-hidden="true"><img src="${esc(attachmentUrl(job.id, att.id))}" alt="" loading="lazy"></div>` : '';
}

export function cardFront(job) {
  const labels = labelsOf(job);
  return `<li class="card${job.complete ? ' is-complete' : ''}" draggable="true" tabindex="0" data-id="${esc(job.id)}" aria-label="${esc(job.brief?.businessName ?? job.id)}">
    ${coverHtml(job)}
    <div class="card-body">
      ${labels.length ? `<div class="labels">${labels.map((l) => `<span class="label label-c-${esc(l.color)}${l.name ? '' : ' bare'}" title="${esc(labelText(l))}">${esc(l.name)}<span class="sr">${l.name ? '' : esc(labelText(l))}</span></span>`).join('')}</div>` : ''}
      <div class="card-title-row">
        <button type="button" class="card-check${job.complete ? ' on' : ''}" data-check="${esc(job.id)}" aria-pressed="${job.complete}" aria-label="${job.complete ? 'Mark not complete' : 'Mark complete'}">${job.complete ? icon('tick', 12) : ''}</button>
        <span class="card-title">${esc((job.brief?.businessName ?? job.id))}</span>
      </div>
      ${siteLine(job)}
      ${badges(job)}
    </div>
    <button type="button" class="quick" data-quick="${esc(job.id)}" aria-label="Edit card ${esc((job.brief?.businessName ?? job.id))}" title="Edit card (E)">${icon('pencil', 14)}</button>
  </li>`;
}

// ------------------------------------------------------------------ header

function renderHead() {
  const b = currentBoard();
  const people = boardPeople(b);
  const views = { board: ['board', 'Board'], table: ['table', 'Table'], calendar: ['calendar', 'Calendar'] };
  const count = filterCount();
  head.innerHTML = `
    ${
      renameBoard
        ? `<input class="board-rename" id="board-rename" value="${esc(b.title)}" aria-label="Board name" maxlength="60">`
        : `<h1><button type="button" class="board-name" id="board-name" title="Rename this board">${esc(b.title)}</button></h1>`
    }
    <button type="button" class="head-btn view-btn" id="view-button" aria-haspopup="menu" title="Switch view">${icon(views[S.boardView][0])}<span>${views[S.boardView][1]}</span>${icon('chevron', 14)}</button>
    <span class="spacer"></span>
    ${b.members?.length ? `<span class="head-avatars">${people.slice(0, 5).map((m) => avatar(m)).join('')}${people.length > 5 ? `<span class="avatar more">+${people.length - 5}</span>` : ''}</span>` : ''}
    <button type="button" class="head-btn icon-only" id="automation-button" aria-label="Automation" title="Automation">${icon('bolt')}</button>
    <button type="button" class="head-btn${count ? ' on' : ''}" id="filter-button" title="Filter cards (F)">${icon('filter')}<span class="hide-narrow">Filter</span>${count ? `<span class="pill">${count}</span>` : ''}</button>
    ${count ? '<button type="button" class="head-btn" id="filter-clear" title="Clear the filter">Clear</button>' : ''}
    <button type="button" class="head-btn icon-only star${b.starred ? ' on' : ''}" id="board-star" aria-pressed="${b.starred}" aria-label="${b.starred ? 'Unstar' : 'Star'} this board" title="${b.starred ? 'Starred' : 'Star this board'}">${icon('star')}</button>
    <button type="button" class="head-btn share" id="share-button">${icon('share')}<span class="hide-narrow">Share</span></button>
    <button type="button" class="head-btn icon-only" id="board-menu-button" aria-label="Board menu" title="Menu">${icon('dots')}</button>`;
}

head.addEventListener('click', (event) => {
  const b = currentBoard();
  const target = event.target.closest('button');
  if (!target) return;
  switch (target.id) {
    case 'board-name':
      renameBoard = true;
      draw(true);
      $('board-rename')?.select();
      return;
    case 'view-button':
      return openPopover(target, {
        title: 'Views',
        width: 240,
        render(body, pop) {
          body.innerHTML = menuItems([
            { act: 'board', label: `${S.boardView === 'board' ? '✓ ' : ''}Board`, icon: 'board' },
            { act: 'table', label: `${S.boardView === 'table' ? '✓ ' : ''}Table`, icon: 'table' },
            { act: 'calendar', label: `${S.boardView === 'calendar' ? '✓ ' : ''}Calendar`, icon: 'calendar' },
          ]);
          body.addEventListener('click', (e) => {
            const item = e.target.closest('[data-act]');
            if (!item) return;
            pop.close();
            setBoardView(item.dataset.act);
          });
        },
      });
    case 'automation-button':
      return hooks.openDrawer('automation');
    case 'filter-button':
      return hooks.openFilter();
    case 'filter-clear':
      S.filter = { keyword: '', labels: [], members: [], due: [], status: '' };
      return render(true);
    case 'board-star':
      return act(() => api(`/api/boards/${b.id}`, { method: 'PATCH', body: { starred: !b.starred } }));
    case 'share-button':
      return hooks.openShare(false);
    case 'board-menu-button':
      return hooks.openDrawer('menu');
    default:
  }
});
head.addEventListener('keydown', (event) => {
  if (event.target.id !== 'board-rename') return;
  if (event.key === 'Enter') event.target.blur();
  if (event.key === 'Escape') {
    event.stopPropagation();
    renameBoard = false;
    draw(true);
  }
});
head.addEventListener('focusout', (event) => {
  if (event.target.id !== 'board-rename' || !renameBoard) return;
  renameBoard = false;
  const title = event.target.value.trim();
  const b = currentBoard();
  if (!title || title === b.title) return draw(true);
  act(() => api(`/api/boards/${b.id}`, { method: 'PATCH', body: { title } }));
});

// ------------------------------------------------------------------ lists

function listHtml(list) {
  const cards = cardsIn(list.id).filter(matchesFilter);
  if (list.collapsed) {
    return `<section class="list collapsed${list.color ? ` tint-${esc(list.color)}` : ''}" data-list="${esc(list.id)}" aria-label="${esc(list.title)} (collapsed)">
      <button type="button" class="expand" data-expand title="Expand list" aria-label="Expand ${esc(list.title)}">${icon('collapse', 14)}</button>
      <span class="collapsed-title">${esc(list.title)}</span><span class="count">${cards.length}</span>
    </section>`;
  }
  const title =
    renameList === list.id
      ? `<textarea class="rename-input" id="rename-input" rows="1" aria-label="List name" maxlength="60">${esc(list.title)}</textarea>`
      : `<h2 id="list-${esc(list.id)}"><button type="button" class="list-title" data-rename title="Rename this list">${esc(list.title)}</button></h2>`;
  const foot =
    composeList === list.id
      ? `<form class="composer" data-composer>
          <textarea id="composer-text" rows="3" placeholder="Enter a title or paste a link" aria-label="Title for the new card" maxlength="120"></textarea>
          <div class="actions"><button type="submit" class="primary">Add card</button><button type="button" class="icon-btn" data-compose-close aria-label="Cancel">${icon('close')}</button></div>
        </form>`
      : `<div class="list-foot"><button type="button" class="add-card" data-compose>${icon('plus')}Add a card</button>
          <button type="button" class="icon-btn" data-templates aria-label="Create from template" title="Create from template">${icon('template')}</button></div>`;
  return `<section class="list${list.color ? ` tint-${esc(list.color)}` : ''}" data-list="${esc(list.id)}" aria-labelledby="list-${esc(list.id)}">
    <header class="list-head" draggable="${renameList === list.id ? 'false' : 'true'}">
      ${title}
      <span class="count" title="${plural(cards.length, 'card')}">${cards.length}</span>
      <button type="button" class="icon-btn" data-collapse aria-label="Collapse ${esc(list.title)}" title="Collapse list">${icon('collapse', 14)}</button>
      <button type="button" class="icon-btn" data-list-menu aria-label="Actions for ${esc(list.title)}" title="List actions">${icon('dots')}</button>
    </header>
    <p class="drop-note"></p>
    <ul class="cards">${cards.map(cardFront).join('')}</ul>
    ${foot}
  </section>`;
}

function draw(force = false) {
  const onBoard = S.view === 'board';
  board.hidden = !onBoard || S.boardView !== 'board';
  if (!onBoard) return;
  const b = currentBoard();
  if (!b) return;
  if (drag) return; // never redraw under something being dragged
  const key = JSON.stringify([b, S.boardView, S.query, S.filter, S.members.length, composeList, renameList, renameBoard, addingList, new Date().toDateString(),
    S.jobs.filter((j) => b.lists.some((l) => l.id === j.listId)).map((j) => [j.id, j.updatedAt, j.status, j.stage])]);
  // The header shows on every view; the lists only on the board view.
  if (force || key !== lastKey) renderHeadKeepingFocus();
  if (board.hidden) return;
  if (!force && key === lastKey) return;
  lastKey = key;
  const typed = {};
  board.querySelectorAll('input[id], textarea[id]').forEach((el) => { typed[el.id] = el.value; });
  const active = board.contains(document.activeElement) ? document.activeElement : null;
  const focusId = active?.id || null;
  const focusCard = active?.closest?.('.card')?.dataset.id;
  const scrollLeft = board.scrollLeft;
  const scrolls = Object.fromEntries([...board.querySelectorAll('.list[data-list] .cards')].map((ul) => [ul.closest('.list').dataset.list, ul.scrollTop]));

  board.innerHTML = b.lists.filter((l) => !l.archived).map(listHtml).join('') +
    `<section class="list add-list">${
      addingList
        ? `<form id="add-list-form" class="composer"><input id="add-list-title" placeholder="Enter list name" aria-label="Name for a new list" maxlength="60" autocomplete="off">
            <div class="actions"><button type="submit" class="primary">Add list</button><button type="button" class="icon-btn" data-add-list-close aria-label="Cancel">${icon('close')}</button></div></form>`
        : `<button type="button" class="add-list-btn" data-add-list>${icon('plus')}Add another list</button>`
    }</section>`;

  for (const [id, value] of Object.entries(typed)) if ($(id) && id !== 'rename-input') $(id).value = value;
  board.scrollLeft = scrollLeft;
  for (const [id, top] of Object.entries(scrolls)) {
    const ul = board.querySelector(`.list[data-list="${id}"] .cards`);
    if (ul) ul.scrollTop = top;
  }
  const target = (focusId && $(focusId)) || (focusCard && board.querySelector(`.card[data-id="${focusCard}"]`));
  if (target) target.focus({ preventScroll: true });
}

function renderHeadKeepingFocus() {
  if (document.activeElement?.id === 'board-rename') return;
  renderHead();
}

/** Open one inline editor and close the others. */
function inline(change, focusId, select = false) {
  composeList = renameList = null;
  addingList = renameBoard = false;
  change();
  draw(true);
  const el = focusId && $(focusId);
  if (el) {
    el.focus();
    if (select) el.select();
  }
}

// ------------------------------------------------------------------ list menu

function listMenu(anchor, list) {
  const b = currentBoard();
  const open = b.lists.filter((l) => !l.archived);
  openPopover(anchor, {
    title: 'List actions',
    render(body, pop) {
      body.innerHTML = menuItems([
        { act: 'compose', label: 'Add card', icon: 'plus' },
        { act: 'copy', label: 'Copy list', icon: 'copy' },
        { act: 'move', label: 'Move list', icon: 'arrow' },
        { act: 'move-cards', label: 'Move all cards in this list', icon: 'arrow' },
        { act: 'sort', label: 'Sort by...', icon: 'sort' },
        '-',
        { act: 'collapse', label: 'Collapse list', icon: 'collapse' },
        { act: 'color', label: 'Change list colour', icon: 'palette' },
        '-',
        ...(list.role ? [] : [{ act: 'archive', label: 'Archive this list', icon: 'archive' }]),
        { act: 'archive-cards', label: 'Archive all cards in this list', icon: 'archive' },
      ]) + (list.role ? '<p class="hint">The website builder uses this list, so it stays on the board. You can rename it.</p>' : '');
      body.addEventListener('click', async (e) => {
        const item = e.target.closest('[data-act]');
        if (!item) return;
        switch (item.dataset.act) {
          case 'compose':
            pop.close();
            return inline(() => { composeList = list.id; }, 'composer-text');
          case 'copy':
            return pop.push('Copy list', (sub) => {
              sub.innerHTML = `<form class="pop-body"><label class="field">Name<textarea id="copy-list-name" rows="2" maxlength="60">${esc(list.title)} (copy)</textarea></label>
                <button type="submit" class="primary">Create list</button></form>`;
              sub.querySelector('form').addEventListener('submit', (ev) => {
                ev.preventDefault();
                pop.close();
                act(() => api(`/api/lists/${list.id}/copy`, { method: 'POST', body: { title: $('copy-list-name').value.trim() } }));
              });
            });
          case 'move':
            return pop.push('Move list', (sub) => {
              const boards = openBoards();
              sub.innerHTML = `<form class="pop-body">
                <label class="field">Board<select id="move-list-board">${boards.map((x) => `<option value="${esc(x.id)}"${x.id === b.id ? ' selected' : ''}>${esc(x.title)}${x.id === b.id ? ' (current)' : ''}</option>`).join('')}</select></label>
                <label class="field">Position<select id="move-list-pos"></select></label>
                <button type="submit" class="primary">Move</button></form>`;
              const fill = () => {
                const target = boardById($('move-list-board').value);
                const others = target.lists.filter((l) => !l.archived && l.id !== list.id);
                const current = target.id === b.id ? open.findIndex((l) => l.id === list.id) : others.length;
                $('move-list-pos').innerHTML = [...others.map((l, i) => `<option value="${esc(l.id)}"${i === current ? ' selected' : ''}>${i + 1}</option>`), `<option value=""${current >= others.length ? ' selected' : ''}>${others.length + 1}</option>`].join('');
              };
              fill();
              $('move-list-board').addEventListener('change', fill);
              sub.querySelector('form').addEventListener('submit', (ev) => {
                ev.preventDefault();
                const boardId = $('move-list-board').value;
                const before = $('move-list-pos').value || null;
                pop.close();
                act(() => api(`/api/lists/${list.id}/move`, { method: 'POST', body: { before, board: boardId === b.id ? null : boardId } }));
              });
            });
          case 'move-cards':
            return pop.push('Move all cards in this list', (sub) => {
              sub.innerHTML = menuItems(open.filter((l) => l.id !== list.id).map((l) => ({ act: 'to', arg: l.id, label: l.title })));
              sub.addEventListener('click', (ev) => {
                const to = ev.target.closest('[data-act="to"]');
                if (!to) return;
                pop.close();
                act(() => api(`/api/lists/${list.id}/move-cards`, { method: 'POST', body: { to: to.dataset.arg } }));
              });
            });
          case 'sort':
            return pop.push('Sort list', (sub) => {
              sub.innerHTML = menuItems([
                { act: 'by', arg: 'newest', label: 'Date created (newest first)' },
                { act: 'by', arg: 'oldest', label: 'Date created (oldest first)' },
                { act: 'by', arg: 'name', label: 'Card name (alphabetically)' },
                { act: 'by', arg: 'due', label: 'Due date' },
              ]);
              sub.addEventListener('click', (ev) => {
                const by = ev.target.closest('[data-act="by"]');
                if (!by) return;
                pop.close();
                act(() => api(`/api/lists/${list.id}/sort`, { method: 'POST', body: { by: by.dataset.arg } }));
              });
            });
          case 'collapse':
            pop.close();
            return act(() => api(`/api/lists/${list.id}`, { method: 'PATCH', body: { collapsed: true } }));
          case 'color':
            return pop.push('List colour', (sub) => {
              sub.innerHTML = `<div class="swatch-grid">${Object.entries(COLOR_NAMES).map(([key, name]) => `<button type="button" class="swatch cover-c-${key}${list.color === key ? ' on' : ''}" data-color="${key}" aria-label="${name}" aria-pressed="${list.color === key}" title="${name}"></button>`).join('')}</div>
                <button type="button" data-color="">Remove colour</button>`;
              sub.addEventListener('click', (ev) => {
                const c = ev.target.closest('[data-color]');
                if (!c) return;
                pop.close();
                act(() => api(`/api/lists/${list.id}`, { method: 'PATCH', body: { color: c.dataset.color } }));
              });
            });
          case 'archive':
            pop.close();
            await act(() => api(`/api/lists/${list.id}`, { method: 'PATCH', body: { archived: true } }));
            return toast(`List "${list.title}" archived.`, '', () => api(`/api/lists/${list.id}`, { method: 'PATCH', body: { archived: false } }));
          case 'archive-cards': {
            const n = cardsIn(list.id).length;
            if (!n) return pop.close();
            if (!confirm(`Archive all ${plural(n, 'card')} in "${list.title}"?`)) return null;
            pop.close();
            const res = await act(() => api(`/api/lists/${list.id}/archive-cards`, { method: 'POST', body: {} }));
            return toast(`${plural(res?.archived?.length ?? 0, 'card')} archived.`, '', () => Promise.all((res?.archived ?? []).map((id) => api(`/api/jobs/${id}`, { method: 'PATCH', body: { archived: false } }))));
          }
          default:
            return null;
        }
      });
    },
  });
}

function templatesMenu(anchor, list) {
  const b = currentBoard();
  openPopover(anchor, {
    title: 'Card templates',
    render(body, pop) {
      const templates = S.jobs.filter((j) => j.isTemplate && !j.archived && b.lists.some((l) => l.id === j.listId));
      body.innerHTML = `${
        templates.length
          ? `<div class="pop-menu">${templates.map((t) => `<button type="button" class="pop-item" data-use="${esc(t.id)}">${icon('template')}<span>${esc(t.brief.businessName)}</span></button>`).join('')}</div>`
          : '<p class="hint">No card templates on this board yet. A template is a card you copy to start new cards the same way.</p>'
      }
      <form class="pop-body" id="new-template-form"><label class="field">Create a new template<input id="new-template-title" placeholder="Template title" maxlength="120" autocomplete="off"></label>
      <button type="submit">Create template</button></form>`;
      body.addEventListener('click', (e) => {
        const use = e.target.closest('[data-use]');
        if (!use) return;
        const template = S.jobs.find((j) => j.id === use.dataset.use);
        pop.push(`Create from "${template.brief.businessName}"`, (sub) => {
          sub.innerHTML = `<form class="pop-body"><label class="field">Title<textarea id="from-template-title" rows="2" maxlength="120">${esc(template.brief.businessName)}</textarea></label>
            <button type="submit" class="primary">Create card</button></form>`;
          sub.querySelector('form').addEventListener('submit', async (ev) => {
            ev.preventDefault();
            pop.close();
            const created = await act(() => api('/api/jobs', { method: 'POST', body: { template: template.id, listId: list.id, title: $('from-template-title').value.trim() } }));
            if (created) openCard(created.id);
          });
        });
      });
      body.querySelector('#new-template-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = $('new-template-title').value.trim();
        if (!title) return;
        pop.close();
        const created = await act(async () => {
          const job = await api('/api/jobs', { method: 'POST', body: { title, listId: list.id } });
          return api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { isTemplate: true } });
        });
        if (created) openCard(created.id);
      });
    },
  });
}

// ------------------------------------------------------------------ quick edit

function quickEdit(job) {
  const cardEl = board.querySelector(`.card[data-id="${job.id}"]`);
  if (!cardEl) return openCard(job.id);
  closePopover();
  const box = cardEl.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'quick-layer';
  layer.innerHTML = `<div class="quick-card" style="left:${box.left}px;top:${box.top}px;width:${box.width}px">
      <div class="card editing">${coverHtml(job)}<div class="card-body">
        ${cardEl.querySelector('.labels')?.outerHTML ?? ''}
        <textarea id="quick-title" rows="3" aria-label="Card title" maxlength="120">${esc((job.brief?.businessName ?? job.id))}</textarea>
        ${cardEl.querySelector('.badges')?.outerHTML ?? ''}
      </div></div>
      <button type="button" class="primary" id="quick-save">Save</button>
    </div>
    <div class="quick-actions" style="left:${box.right + 8}px;top:${box.top}px">
      ${[
        ['open', 'card', 'Open card'], ['labels', 'tag', 'Edit labels'], ['members', 'user', 'Change members'], ['cover', 'image', 'Change cover'],
        ['dates', 'clock', 'Edit dates'], ['move', 'arrow', 'Move'], ['copy', 'copy', 'Copy card'], ['link', 'link', 'Copy link'], ['archive', 'archive', 'Archive'],
      ].map(([a, i, t]) => `<button type="button" data-quick-act="${a}">${icon(i)}${t}</button>`).join('')}
    </div>`;
  document.body.append(layer);
  // Keep the action column on screen.
  const actions = layer.querySelector('.quick-actions');
  if (box.right + 8 + actions.offsetWidth > window.innerWidth - 8) actions.style.left = `${Math.max(8, box.left - actions.offsetWidth - 8)}px`;
  if (box.top + actions.offsetHeight > window.innerHeight - 8) actions.style.top = `${Math.max(8, window.innerHeight - actions.offsetHeight - 8)}px`;
  const title = layer.querySelector('#quick-title');
  title.focus();
  title.select();
  const close = () => {
    layer.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  const save = async () => {
    const value = title.value.trim();
    close();
    if (value && value !== (job.brief?.businessName ?? job.id)) await act(() => api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { title: value } }));
  };
  const onKey = (e) => {
    if (popoverOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Enter' && e.target === title) {
      e.preventDefault();
      save();
    }
  };
  document.addEventListener('keydown', onKey, true);
  layer.addEventListener('mousedown', (e) => {
    if (e.target === layer) save();
  });
  layer.querySelector('#quick-save').addEventListener('click', save);
  actions.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-quick-act]');
    if (!button) return;
    const a = button.dataset.quickAct;
    if (a === 'open') {
      await save();
      return openCard(job.id);
    }
    if (a === 'archive') {
      close();
      await act(() => api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { archived: true } }));
      return toast(`"${(job.brief?.businessName ?? job.id)}" archived.`, '', () => api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { archived: false } }));
    }
    if (a === 'link') {
      const url = `${location.href.split('#')[0]}#card=${job.id}`;
      try {
        await navigator.clipboard.writeText(url);
        toast('Link copied. Opening it on this PC opens the card.');
      } catch {
        toast(url);
      }
      return close();
    }
    cardPopover(a, button, byId(job.id) ?? job, { onDone: close });
  });
}

// ------------------------------------------------------------------ board events

board.addEventListener('click', (event) => {
  const list = event.target.closest('.list[data-list]');
  const listId = list?.dataset.list;
  const t = event.target;
  if (t.closest('[data-compose]')) return inline(() => { composeList = listId; }, 'composer-text');
  if (t.closest('[data-compose-close]') || t.closest('[data-add-list-close]')) return inline(() => {});
  if (t.closest('[data-add-list]')) return inline(() => { addingList = true; }, 'add-list-title');
  if (t.closest('[data-rename]')) return inline(() => { renameList = listId; }, 'rename-input', true);
  if (t.closest('[data-list-menu]')) return listMenu(t.closest('[data-list-menu]'), listById(listId));
  if (t.closest('[data-templates]')) return templatesMenu(t.closest('[data-templates]'), listById(listId));
  if (t.closest('[data-collapse]')) return act(() => api(`/api/lists/${listId}`, { method: 'PATCH', body: { collapsed: true } }));
  if (t.closest('[data-expand]') || (list?.classList.contains('collapsed') && !t.closest('button'))) return act(() => api(`/api/lists/${listId}`, { method: 'PATCH', body: { collapsed: false } }));
  const check = t.closest('[data-check]');
  if (check) {
    const job = byId(check.dataset.check);
    return act(() => api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { complete: !job.complete } }));
  }
  const quick = t.closest('[data-quick]');
  if (quick) return quickEdit(byId(quick.dataset.quick));
  if (t.closest('input, textarea, form')) return;
  const card = t.closest('.card');
  if (card) openCard(card.dataset.id);
});

board.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (event.target.matches('[data-composer]')) {
    const text = $('composer-text');
    const title = text.value.trim();
    if (!title) return text.focus();
    text.value = '';
    // The box stays open, so several cards can be added one after another.
    await act(() => api('/api/jobs', { method: 'POST', body: { title, listId: composeList } }));
    const ul = board.querySelector(`.list[data-list="${composeList}"] .cards`);
    if (ul) ul.scrollTop = ul.scrollHeight;
    $('composer-text')?.focus();
  } else if (event.target.id === 'add-list-form') {
    const input = $('add-list-title');
    const title = input.value.trim();
    if (!title) return input.focus();
    input.value = '';
    await act(() => api(`/api/boards/${currentBoard().id}/lists`, { method: 'POST', body: { title } }));
    $('add-list-title')?.focus();
    board.scrollLeft = board.scrollWidth;
  }
});

board.addEventListener('keydown', (event) => {
  const el = event.target;
  if (el.id === 'composer-text' && event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    return el.form.requestSubmit();
  }
  if (el.id === 'rename-input') {
    if (event.key === 'Enter') {
      event.preventDefault();
      return el.blur();
    }
    if (event.key === 'Escape') {
      event.stopPropagation();
      return inline(() => {});
    }
    return;
  }
  if (event.key === 'Escape' && (composeList || addingList)) {
    event.stopPropagation();
    return inline(() => {});
  }
  if (el.classList?.contains('card') && (event.key === 'Enter' || event.key === ' ') && !popoverOpen()) {
    event.preventDefault();
    if (event.key === 'Enter') openCard(el.dataset.id);
  }
});

board.addEventListener('focusout', (event) => {
  if (event.target.id !== 'rename-input' || !renameList) return;
  const list = listById(renameList);
  const title = event.target.value.replace(/\s+/g, ' ').trim();
  renameList = null;
  if (!list || !title || title === list.title) return draw(true);
  act(() => api(`/api/lists/${list.id}`, { method: 'PATCH', body: { title } }));
});

board.addEventListener('mouseover', (event) => { hoverCard = event.target.closest('.card')?.dataset.id ?? null; });
board.addEventListener('mouseleave', () => { hoverCard = null; });

// ------------------------------------------------------------------ drag and drop

const gap = document.createElement('li');
gap.className = 'drop-gap';
gap.setAttribute('aria-hidden', 'true');

function endDrag() {
  drag = null;
  endCardDrag();
  gap.remove();
  board.classList.remove('is-dragging', 'is-dragging-list');
  board.querySelectorAll('.over, .list-before, .dragging').forEach((el) => el.classList.remove('over', 'list-before', 'dragging'));
}

board.addEventListener('dragstart', (event) => {
  const headEl = event.target.closest?.('.list-head');
  if (headEl && event.target === headEl) {
    const list = headEl.closest('.list');
    drag = { kind: 'list', id: list.dataset.list, before: null };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', drag.id);
    event.dataTransfer.setDragImage(list, 40, 20);
    requestAnimationFrame(() => {
      list.classList.add('dragging');
      board.classList.add('is-dragging-list');
    });
    return;
  }
  const card = event.target.closest?.('.card');
  const job = card && byId(card.dataset.id);
  if (!job) return;
  drag = { kind: 'card', id: job.id, list: null, before: null };
  startCardDrag(event, job.id);
  gap.style.height = `${card.offsetHeight}px`; // the gap is the size of the card being moved
  requestAnimationFrame(() => {
    card.classList.add('dragging');
    board.classList.add('is-dragging');
  });
  for (const list of board.querySelectorAll('.list[data-list]')) {
    const l = listById(list.dataset.list);
    const effect = l.id === job.listId ? null : dropEffect(job, l);
    const note = list.querySelector('.drop-note');
    if (note) note.textContent = effect ? DROP_HINT[effect] : '';
  }
});

board.addEventListener('dragover', (event) => {
  // Cards can also arrive from the Inbox or the Planner.
  if (!drag && draggingCard()) drag = { kind: 'card', id: draggingCard(), list: null, before: null, external: true };
  if (!drag) return;
  if (drag.kind === 'list') {
    event.preventDefault();
    const lists = [...board.querySelectorAll('.list[data-list]:not(.dragging)')];
    const before = lists.find((l) => {
      const box = l.getBoundingClientRect();
      return event.clientX < box.left + box.width / 2;
    });
    drag.before = before?.dataset.list ?? null;
    lists.forEach((l) => l.classList.toggle('list-before', l === before));
    board.querySelector('.add-list')?.classList.toggle('list-before', !before);
    return;
  }
  const list = event.target.closest('.list[data-list]');
  if (!list || list.classList.contains('collapsed')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  board.querySelectorAll('.list.over').forEach((other) => other !== list && other.classList.remove('over'));
  list.classList.add('over');
  const cards = [...list.querySelectorAll('.card:not(.dragging)')];
  const before = cards.find((c) => {
    const box = c.getBoundingClientRect();
    return event.clientY < box.top + box.height / 2;
  });
  drag.list = list.dataset.list;
  drag.before = before?.dataset.id ?? null;
  if (drag.external && !gap.style.height) gap.style.height = '40px';
  const ul = list.querySelector('.cards');
  if (before) ul.insertBefore(gap, before);
  else ul.append(gap);
});

board.addEventListener('dragleave', (event) => {
  if (drag?.external && !board.contains(event.relatedTarget)) {
    gap.remove();
    board.querySelectorAll('.list.over').forEach((l) => l.classList.remove('over'));
  }
});

board.addEventListener('drop', async (event) => {
  if (!drag) return;
  event.preventDefault();
  const { kind, id, list, before } = drag;
  endDrag();
  gap.style.height = '';
  if (kind === 'list') {
    if (before === id) return draw(true);
    return act(() => api(`/api/lists/${id}/move`, { method: 'POST', body: { before } }));
  }
  if (!list) return draw(true);
  await act(() => api(`/api/jobs/${id}/move`, { method: 'POST', body: { to: list, before } }));
});

board.addEventListener('dragend', () => {
  endDrag();
  gap.style.height = '';
  draw(true);
});

// ------------------------------------------------------------------ shortcuts on the hovered card

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (S.view !== 'board' || event.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]') || popoverOpen() || document.querySelector('.quick-layer')) return;
  const key = event.key.toLowerCase();
  if (key === 'n') {
    event.preventDefault();
    const list = document.querySelector('.list[data-list]:hover')?.dataset.list ?? currentBoard().lists.find((l) => !l.archived && !l.collapsed)?.id;
    if (list) inline(() => { composeList = list; }, 'composer-text');
    return;
  }
  const job = hoverCard ? byId(hoverCard) : null;
  if (!job) return;
  const anchor = board.querySelector(`.card[data-id="${job.id}"]`);
  const go = () => event.preventDefault();
  if (key === 'e') { go(); quickEdit(job); }
  else if (event.key === 'Enter') { go(); openCard(job.id); }
  else if (key === 'l') { go(); cardPopover('labels', anchor, job); }
  else if (key === 'd') { go(); cardPopover('dates', anchor, job); }
  else if (key === 'm') { go(); cardPopover('members', anchor, job); }
  else if (key === 'c') {
    go();
    act(async () => {
      await api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { archived: true } });
      toast(`"${(job.brief?.businessName ?? job.id)}" archived.`, '', () => api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { archived: false } }));
    });
  } else if (event.key === ' ') { go(); act(() => api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { complete: !job.complete } })); }
});

export function init() {
  onRender(draw);
}
