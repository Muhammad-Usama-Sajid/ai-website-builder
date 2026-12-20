// The boards page: Boards, Templates and Home tabs, with the workspace sidebar.
import {
  $, S, act, api, backgroundUrl, boardById, boardOfJob, byId, dueDays, dueInfo, esc, goTo, icon, listById, matchesFilter,
  onRender, openBoards, openCard, plural, refresh, stamp, store, todayISO, togglePanel,
} from './core.js';
import { openPopover } from './popover.js';
import { confirmPop, patch } from './drawer.js';

/** Starter templates the server knows (STARTERS in server/index.js). Their lists are shown as a preview. */
const STARTERS = [
  { id: 'kanban', name: 'Kanban', bg: 'ocean', text: 'A simple flow from backlog to done, for any kind of work.', lists: ['Backlog', 'To do', 'Doing', 'Review', 'Done'] },
  { id: 'website', name: 'Web design project', bg: 'dusk', text: 'Take each client site from waiting on info to delivered, with labels for priority and payment.', lists: ['Awaiting info', 'To do', 'In progress', 'Revision', 'Preview ready', 'Revisions completed', 'Delivered'] },
  { id: 'weekly', name: 'Weekly planner', bg: 'forest', text: 'Plan the week a day at a time, then move things to Done.', lists: ['This week', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Done'] },
  { id: 'content', name: 'Content calendar', bg: 'plum', text: 'Move posts, videos and emails from idea to published, labelled by channel.', lists: ['Ideas', 'Writing', 'Editing', 'Scheduled', 'Published'] },
];
const ROTATE = ['ocean', 'forest', 'sunset', 'plum', 'dusk', 'meadow'];
const TABS = [['boards', 'board', 'Boards'], ['templates', 'template', 'Templates'], ['home', 'home', 'Home']];

const H = { creating: false, newTitle: '', createError: '', busy: false };
const memo = { html: '' };
const cardTitle = (job) => job.brief?.businessName ?? 'Untitled card';

// ------------------------------------------------------------------ pieces

const bgStyle = (b) => (b.background === 'image' && b.backgroundImage ? ` style="background-image:url('${esc(backgroundUrl(b))}')"` : '');
const bgClass = (b) => (b.background === 'image' && b.backgroundImage ? 'photo' : `bg-${esc(b.background)}`);

function tile(b) {
  return `<li class="hm-tile ${bgClass(b)}${b.starred ? ' starred' : ''}"${bgStyle(b)}>
    <button type="button" class="hm-tile-open" data-act="open-board" data-arg="${esc(b.id)}"><span>${esc(b.title)}</span></button>
    ${b.isTemplate ? '<span class="hm-tag">Template</span>' : ''}
    <button type="button" class="hm-star" data-act="star" data-arg="${esc(b.id)}" aria-pressed="${Boolean(b.starred)}" aria-label="${b.starred ? 'Unstar' : 'Star'} ${esc(b.title)}">${icon('star')}</button>
  </li>`;
}

function createTile() {
  if (!H.creating) {
    return `<li class="hm-tile hm-new"><button type="button" class="hm-new-btn" data-act="create-start">${icon('plus')}<span>Create new board</span></button></li>`;
  }
  return `<li class="hm-tile hm-new open">
    <form id="hm-create" class="hm-create">
      <label class="sr" for="hm-new-title">Board title</label>
      <input id="hm-new-title" maxlength="60" placeholder="Board title" autocomplete="off" value="${esc(H.newTitle)}" required>
      ${H.createError ? `<p class="hm-error" role="alert">${esc(H.createError)}</p>` : ''}
      <span class="actions"><button type="submit" class="primary"${H.busy ? ' disabled' : ''}>Create</button><button type="button" class="subtle" data-act="create-cancel">Cancel</button></span>
    </form>
  </li>`;
}

const section = (id, ic, title, inner) => `<section class="hm-sec" aria-labelledby="hm-${id}"><h2 id="hm-${id}">${icon(ic)}<span>${esc(title)}</span></h2>${inner}</section>`;
const empty = (text) => `<p class="hint hm-empty">${esc(text)}</p>`;
const tiles = (boards, extra = '') => `<ul class="hm-tiles">${boards.map(tile).join('')}${extra}</ul>`;

function where(job) {
  const b = boardOfJob(job);
  const list = listById(job.listId);
  return [b?.title ?? 'Unknown board', list?.title].filter(Boolean).join(' · ');
}

// ------------------------------------------------------------------ tabs

function boardsTab() {
  const open = openBoards();
  let html = '';
  if (S.query) {
    const hits = S.jobs.filter((job) => boardOfJob(job) && matchesFilter(job));
    const shown = hits.slice(0, 50);
    html += section('hits', 'search', 'Cards matching', hits.length
      ? `<ul class="hm-rows">${shown
          .map((job) => `<li><button type="button" class="hm-row" data-act="open-card" data-arg="${esc(job.id)}">
              <span class="hm-row-title">${esc(cardTitle(job))}</span>
              <span class="hint">${esc(where(job))}${job.archived ? ' · archived' : ''}${boardOfJob(job)?.closed ? ' · closed board' : ''}</span>
            </button></li>`)
          .join('')}</ul>${hits.length > shown.length ? `<p class="hint">${hits.length - shown.length} more. Add another word to narrow the search.</p>` : ''}`
      : empty(`No cards match “${S.query}”. Try fewer or different words.`));
  }
  const starred = open.filter((b) => b.starred);
  html += section('starred', 'star', 'Starred boards', starred.length ? tiles(starred) : empty('Star a board to keep it here: point at a board and choose the star.'));
  const recent = store.get('board.recent', []).map(boardById).filter((b) => b && !b.closed && !b.inbox).slice(0, 4);
  html += section('recent', 'clock', 'Recently viewed', recent.length ? tiles(recent) : empty('Boards you open show up here.'));
  html += section('yours', 'board', 'Your boards', tiles(open, createTile()));
  const closed = S.boards.filter((b) => b.closed && !b.inbox);
  html += section('closed', 'archive', 'Closed boards', closed.length
    ? `<ul class="hm-closed">${closed
        .map((b) => `<li>
            <span class="hm-chip ${bgClass(b)}"${bgStyle(b)} aria-hidden="true"></span>
            <strong>${esc(b.title)}</strong>
            <span class="actions"><button type="button" data-act="reopen" data-arg="${esc(b.id)}">Reopen</button>
            <button type="button" class="subtle danger-text" data-act="delete-board" data-arg="${esc(b.id)}">${icon('trash')}Delete</button></span>
          </li>`)
        .join('')}</ul>`
    : empty('No closed boards. Closing a board from its menu puts it here, where you can reopen it.'));
  return html;
}

function templatesTab() {
  const listPreview = (names) => `<ul class="hm-tpl-lists" aria-label="Lists">${names.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
  const starters = `<ul class="hm-tpls">${STARTERS.map((t) => `<li class="hm-tpl">
      <div class="hm-tpl-top bg-${t.bg}"><strong>${esc(t.name)}</strong></div>
      <div class="hm-tpl-body"><p>${esc(t.text)}</p>${listPreview(t.lists)}
        <button type="button" data-act="use-starter" data-arg="${t.id}">${icon('template')}Use template</button></div>
    </li>`).join('')}</ul>`;
  const mine = openBoards().filter((b) => b.isTemplate);
  const own = mine.length
    ? `<ul class="hm-tpls">${mine
        .map((b) => {
          const cards = S.jobs.filter((job) => !job.archived && b.lists.some((l) => l.id === job.listId && !l.archived)).length;
          const first = (b.description ?? '').split('\n')[0];
          return `<li class="hm-tpl">
            <div class="hm-tpl-top ${bgClass(b)}"${bgStyle(b)}><strong>${esc(b.title)}</strong></div>
            <div class="hm-tpl-body"><p>${esc(first || `A board of yours with ${plural(cards, 'card')}.`)}</p>
              ${listPreview(b.lists.filter((l) => !l.archived).map((l) => l.title))}
              <span class="actions"><button type="button" data-act="use-board" data-arg="${esc(b.id)}">${icon('template')}Use template</button>
              <button type="button" class="subtle" data-act="open-board" data-arg="${esc(b.id)}">Open</button></span></div>
          </li>`;
        })
        .join('')}</ul>`
    : empty('Choose Make template in any board’s menu and it shows up here, ready to copy.');
  return section('starters', 'template', 'Templates', `<p class="hint hm-lead">Start a board from a ready-made set of lists. You can rename and change everything afterwards.</p>${starters}`)
    + section('own', 'board', 'Your templates', own);
}

function homeTab() {
  const upcoming = S.jobs
    .filter((job) => {
      const b = boardOfJob(job);
      const list = listById(job.listId);
      if (!b || b.closed || !list || list.archived || job.archived || job.complete || job.status === 'done') return false;
      const days = dueDays(job);
      return days !== null && days <= 7;
    })
    .sort((a, b) => `${a.due} ${a.dueTime || '99:99'}`.localeCompare(`${b.due} ${b.dueTime || '99:99'}`));
  const next = upcoming.length
    ? `<ul class="hm-rows">${upcoming
        .map((job) => {
          const info = dueInfo(job);
          return `<li><button type="button" class="hm-row hm-due" data-act="open-card" data-arg="${esc(job.id)}">
            <span class="hm-row-title">${esc(cardTitle(job))}</span>
            <span class="hint">${esc(where(job))}</span>
            <span class="badge ${esc(info.cls)}" title="${esc(info.say)}">${icon('clock')}<span>${esc(info.text)}</span><span class="sr">, ${esc(info.say)}</span></span>
          </button></li>`;
        })
        .join('')}</ul>`
    : empty('Nothing is due in the next 7 days. Cards with due dates show up here, soonest first.');
  const notes = S.notes.slice(0, 20);
  const activity = notes.length
    ? `<ol class="hm-rows">${notes
        .map((n) => {
          const job = byId(n.jobId);
          const inner = `<span><strong class="hm-row-title">${esc(n.title)}</strong> <span class="hm-row-text">${esc(n.text)}</span></span>
            <span class="hint">${job ? `${esc(boardOfJob(job)?.title ?? '')} · ` : ''}<time datetime="${esc(n.at)}">${esc(stamp(n.at))}</time></span>`;
          return `<li>${job ? `<button type="button" class="hm-row" data-act="open-card" data-arg="${esc(job.id)}">${inner}</button>` : `<div class="hm-row gone">${inner}</div>`}</li>`;
        })
        .join('')}</ol>`
    : empty('Nothing yet. Card moves, comments and reminders show up here.');
  return section('next', 'calendar', 'Up next', next) + section('activity', 'activity', 'Recent activity', activity);
}

// ------------------------------------------------------------------ page

function build() {
  const tab = TABS.some(([id]) => id === S.homeTab) ? S.homeTab : 'boards';
  const body = tab === 'templates' ? templatesTab() : tab === 'home' ? homeTab() : boardsTab();
  return `<div class="hm">
    <nav class="hm-side" aria-label="Boards page">
      <ul class="hm-tabs">${TABS.map(([id, ic, label]) => `<li><button type="button" class="hm-tab" data-act="tab" data-arg="${id}"${tab === id ? ' aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></button></li>`).join('')}</ul>
      <h2 class="hm-side-h">Workspace</h2>
      <ul class="hm-ws">${openBoards()
        .map((b) => `<li><button type="button" data-act="open-board" data-arg="${esc(b.id)}"><span class="hm-chip ${bgClass(b)}"${bgStyle(b)} aria-hidden="true"></span><span>${esc(b.title)}</span>${b.starred ? `<span class="hm-ws-star">${icon('star')}<span class="sr">, starred</span></span>` : ''}</button></li>`)
        .join('')}</ul>
    </nav>
    <div class="hm-main" data-day="${todayISO()}">${body}</div>
  </div>`;
}

function renderHome(force) {
  const home = $('home');
  if (S.view !== 'home') {
    if (memo.html) {
      home.innerHTML = '';
      memo.html = '';
    }
    return;
  }
  patch(home, build(), memo, force);
}

const draw = () => patch($('home'), build(), memo, true);

function openJob(id) {
  const job = byId(id);
  if (!job) return;
  const b = boardOfJob(job);
  if (b?.inbox) togglePanel('inbox', true);
  else if (b && !b.closed) goTo('board', b.id);
  openCard(job.id);
}

/** Ask for a title, then create a board from a starter or from one of the owner's template boards. */
function useTemplate(anchor, { starter = null, board = null }) {
  const name = starter ? STARTERS.find((t) => t.id === starter)?.name : board?.title;
  openPopover(anchor, {
    title: 'Create from template',
    width: 300,
    render(body, pop) {
      body.innerHTML = `<form class="pop-body" id="hm-tpl-form">
        <label class="field">Board title<input id="hm-tpl-title" maxlength="60" required autocomplete="off" value="${esc(name ?? '')}"></label>
        ${board ? '<label class="check"><input type="checkbox" id="hm-tpl-keep" checked> Keep cards</label>' : ''}
        <p class="notice alert" role="alert" hidden></p>
        <button type="submit" class="primary">Create board</button>
      </form>`;
      const form = body.querySelector('form');
      form.querySelector('input').select();
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const title = form.querySelector('#hm-tpl-title').value.trim();
        const note = form.querySelector('.notice');
        if (!title) {
          note.textContent = 'Give the new board a title.';
          note.hidden = false;
          return;
        }
        const button = form.querySelector('[type=submit]');
        button.disabled = true;
        try {
          const created = await api('/api/boards', {
            method: 'POST',
            body: starter ? { title, starter, background: STARTERS.find((t) => t.id === starter)?.bg } : { title, fromBoard: board.id, keepCards: form.querySelector('#hm-tpl-keep').checked },
          });
          await refresh(true);
          pop.close();
          goTo('board', created.id);
        } catch (err) {
          note.textContent = err.message;
          note.hidden = false;
          button.disabled = false;
        }
      });
    },
  });
}

async function createBoard() {
  const title = H.newTitle.trim();
  if (!title) {
    H.createError = 'Type a title for the board.';
    draw();
    $('hm-new-title')?.focus();
    return;
  }
  H.busy = true;
  H.createError = '';
  draw();
  try {
    const created = await api('/api/boards', { method: 'POST', body: { title, background: ROTATE[S.boards.length % ROTATE.length] } });
    Object.assign(H, { creating: false, newTitle: '', busy: false });
    await refresh(true);
    goTo('board', created.id);
  } catch (err) {
    H.busy = false;
    H.createError = err.message;
    draw();
    $('hm-new-title')?.focus();
  }
}

function onClick(event) {
  const t = event.target.closest('[data-act]');
  if (!t || !$('home').contains(t)) return;
  const { act: name, arg } = t.dataset;
  const b = arg ? boardById(arg) : null;
  switch (name) {
    case 'tab':
      goTo('home', null, arg);
      $('home').querySelector(`[data-act="tab"][data-arg="${arg}"]`)?.focus();
      break;
    case 'open-board':
      if (b) goTo('board', b.id);
      break;
    case 'open-card':
      openJob(arg);
      break;
    case 'star':
      if (b) act(() => api(`/api/boards/${encodeURIComponent(b.id)}`, { method: 'PATCH', body: { starred: !b.starred } }));
      break;
    case 'create-start':
      H.creating = true;
      H.createError = '';
      draw();
      $('hm-new-title')?.focus();
      break;
    case 'create-cancel':
      Object.assign(H, { creating: false, newTitle: '', createError: '' });
      draw();
      $('home').querySelector('[data-act="create-start"]')?.focus();
      break;
    case 'reopen':
      if (b) act(() => api(`/api/boards/${encodeURIComponent(b.id)}`, { method: 'PATCH', body: { closed: false } }));
      break;
    case 'delete-board': {
      if (!b) break;
      const n = S.jobs.filter((job) => b.lists.some((l) => l.id === job.listId)).length;
      confirmPop(t, {
        title: 'Delete board?',
        text: `“${b.title}” is deleted for good${n ? `, with its ${plural(n, 'card')}` : ''}. There is no undo.`,
        async work() {
          await api(`/api/boards/${encodeURIComponent(b.id)}`, { method: 'DELETE' });
          await refresh(true);
        },
        refocus: () => $('home').querySelector('[data-act="create-start"]')?.focus(),
      });
      break;
    }
    case 'use-starter':
      useTemplate(t, { starter: arg });
      break;
    case 'use-board':
      if (b) useTemplate(t, { board: b });
      break;
    default:
  }
}

export function init() {
  const home = $('home');
  home.addEventListener('click', onClick);
  home.addEventListener('input', (event) => {
    if (event.target.id === 'hm-new-title') H.newTitle = event.target.value;
  });
  home.addEventListener('submit', (event) => {
    if (event.target.id !== 'hm-create') return;
    event.preventDefault();
    createBoard();
  });
  home.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && event.target.id === 'hm-new-title') {
      event.preventDefault();
      Object.assign(H, { creating: false, newTitle: '', createError: '' });
      draw();
      home.querySelector('[data-act="create-start"]')?.focus();
    }
  });
  onRender(renderHome);
}
