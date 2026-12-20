// Starts the page: top bar, notifications, account menu, Create menu, global shortcuts, refresh loop.
import {
  $, S, IN_EXTENSION, act, api, avatar, backgroundUrl, problems, byId, boardOfJob, currentBoard, esc, goTo, hooks, icon, onRender, openBoards,
  openCard, refresh, render, stamp, store, togglePanel,
} from './core.js';
import { closePopover, menuItems, openPopover, popoverOpen } from './popover.js';
import * as board from './board.js';
import * as card from './card.js';
import * as website from './website.js';
import * as panels from './panels.js';
import * as views from './views.js';
import * as drawer from './drawer.js';
import * as home from './home.js';
import * as chat from './chat.js';
import { initPwa } from './pwa.js';

const KIND_LABEL = { ready: 'Ready', moved: 'Activity', assigned: 'Assigned', comment: 'Comment', attention: 'Needs you', reminder: 'Reminder' };
let lastSeen = store.get('board.lastSeen', '');

// ------------------------------------------------------------------ top bar

function renderTop() {
  const unread = S.notes.filter((n) => n.at > lastSeen).length;
  $('bell-count').textContent = unread ? String(unread > 99 ? '99+' : unread) : '';
  $('bell').setAttribute('aria-label', unread ? `Notifications, ${unread} new` : 'Notifications');
  $('offline').hidden = S.online !== false;
  $('create-button').disabled = S.online === false;
  const me = S.members[0];
  $('me-button').innerHTML = me ? avatar(me) : `<span class="avatar" style="background:#596773">${icon('user', 14)}</span>`;
  $('search').placeholder = S.view === 'home' ? 'Search all boards' : `Search ${currentBoard()?.title ?? ''}`;
}

$('brand').addEventListener('click', () => goTo('home', null, 'boards'));
$('search').addEventListener('input', (event) => {
  S.query = event.target.value.trim().toLowerCase();
  render(true);
});
$('help-button').addEventListener('click', () => $('shortcuts-dialog').showModal());

$('bell').addEventListener('click', (event) => {
  openPopover(event.currentTarget, {
    title: 'Notifications',
    width: 380,
    className: 'notes-pop',
    onClose() {
      // Everything listed has now been seen.
      if (S.notes[0]) lastSeen = S.notes[0].at;
      store.set('board.lastSeen', lastSeen);
      renderTop();
    },
    render(body) {
      body.innerHTML = S.notes.length
        ? `<ul class="notes">${S.notes
            .map((n) => {
              const job = byId(n.jobId);
              const where = job ? boardOfJob(job)?.title ?? '' : 'deleted card';
              return `<li class="${n.at > lastSeen ? 'unread' : ''}"><button type="button" data-note-job="${esc(n.jobId)}">
                <span class="note-kind k-${esc(n.kind)}">${esc(KIND_LABEL[n.kind] ?? n.kind)}</span>
                <strong>${esc(n.title)}</strong>
                <span class="note-text">${esc(n.text)}</span>
                <span class="note-meta">${esc(where)} · <time datetime="${esc(n.at)}">${esc(stamp(n.at))}</time></span>
              </button></li>`;
            })
            .join('')}</ul>`
        : '<p class="hint">Nothing yet. Card moves, comments, reminders and finished sites show up here.</p>';
      body.addEventListener('click', (e) => {
        const button = e.target.closest('[data-note-job]');
        if (!button) return;
        const job = byId(button.dataset.noteJob);
        closePopover();
        if (!job) return;
        const b = boardOfJob(job);
        if (b && !b.inbox && !job.archived) goTo('board', b.id);
        openCard(job.id);
      });
    },
  });
});

$('me-button').addEventListener('click', (event) => {
  const theme = window.getTheme();
  openPopover(event.currentTarget, {
    title: 'Account',
    width: 280,
    render(body, pop) {
      const me = S.members[0];
      body.innerHTML = `
        <div class="me-card">${me ? `${avatar(me, 'large')}<div><strong>${esc(me.name)}</strong><p class="hint">${esc(me.email || me.role || 'Team member')}</p></div>` : '<p class="hint">Add yourself as the first team member to see your name here.</p>'}</div>
        ${menuItems([
          { heading: 'Theme' },
          { act: 'theme', arg: 'system', label: `${theme === 'system' ? '✓ ' : ''}Match the computer`, icon: 'settings' },
          { act: 'theme', arg: 'light', label: `${theme === 'light' ? '✓ ' : ''}Light`, icon: 'circle' },
          { act: 'theme', arg: 'dark', label: `${theme === 'dark' ? '✓ ' : ''}Dark`, icon: 'moon' },
          '-',
          { act: 'team', label: 'Team members', icon: 'users' },
          { act: 'shortcuts', label: 'Keyboard shortcuts', icon: 'keyboard', hint: '?' },
          { act: 'problems', label: `Recent problems${problems.length ? ` (${problems.length})` : ''}`, icon: 'info' },
          ...(IN_EXTENSION ? [{ act: 'tab', label: 'Open in a new tab', icon: 'arrow' }] : []),
        ])}`;
      body.addEventListener('click', (e) => {
        const item = e.target.closest('[data-act]');
        if (!item) return;
        if (item.dataset.act === 'problems') {
          return pop.push('Recent problems', (sub) => {
            sub.innerHTML = problems.length
              ? `<ul class="problems">${problems.map((p) => `<li><strong>${esc(p.message)}</strong><span class="hint">${esc(stamp(p.at))}</span></li>`).join('')}</ul>
                 <button type="button" data-clear>Clear the list</button>`
              : '<p class="hint">No problems since this page was opened.</p>';
            sub.querySelector('[data-clear]')?.addEventListener('click', () => {
              problems.length = 0;
              pop.close();
            });
          });
        }
        if (item.dataset.act === 'theme') {
          window.setTheme(item.dataset.arg);
          pop.close();
          return;
        }
        pop.close();
        if (item.dataset.act === 'team') hooks.openShare(true);
        if (item.dataset.act === 'shortcuts') $('shortcuts-dialog').showModal();
        if (item.dataset.act === 'tab') chrome.tabs.create({ url: location.href });
      });
    },
  });
});

/** Create: a board, a client site, or a card straight into the Inbox. */
$('create-button').addEventListener('click', (event) => {
  openPopover(event.currentTarget, {
    title: 'Create',
    width: 320,
    render(body, pop) {
      body.innerHTML = menuItems([
        { act: 'board', label: 'Create board', icon: 'board' },
        { act: 'template', label: 'Start with a template', icon: 'template' },
        { act: 'client', label: 'New client website', icon: 'card' },
        { act: 'inbox', label: 'Add a card to the Inbox', icon: 'inbox' },
      ]);
      body.addEventListener('click', (e) => {
        const item = e.target.closest('[data-act]');
        if (!item) return;
        const choice = item.dataset.act;
        if (choice === 'board') {
          pop.push('Create board', (sub) => {
            sub.innerHTML = `<form id="create-board-form" class="pop-body">
              <label class="field">Board title<input id="create-board-title" required maxlength="60" autocomplete="off"></label>
              <button type="submit" class="primary">Create</button></form>`;
            sub.querySelector('form').addEventListener('submit', async (ev) => {
              ev.preventDefault();
              const title = $('create-board-title').value.trim();
              if (!title) return;
              const created = await act(() => api('/api/boards', { method: 'POST', body: { title, background: ['ocean', 'forest', 'sunset', 'plum', 'dusk', 'meadow'][S.boards.length % 6] } }));
              pop.close();
              if (created) goTo('board', created.id);
            });
          });
        } else if (choice === 'template') {
          pop.close();
          goTo('home', null, 'templates');
        } else if (choice === 'client') {
          pop.close();
          hooks.openBriefForm(null);
        } else if (choice === 'inbox') {
          pop.close();
          togglePanel('inbox', true);
          setTimeout(() => document.querySelector('#inbox-panel input, #inbox-panel textarea')?.focus(), 50);
        }
      });
    },
  });
});

// ------------------------------------------------------------------ layout

function renderLayout() {
  const onHome = S.view === 'home';
  $('home').hidden = !onHome;
  $('board-area').hidden = onHome;
  const b = currentBoard();
  const area = $('board-area');
  if (!onHome && b) {
    area.dataset.bg = b.background;
    area.style.backgroundImage = b.background === 'image' && b.backgroundImage ? `url("${backgroundUrl(b)}")` : '';
  }
  document.title = onHome ? 'Boards' : `${b?.title ?? 'Board'} | Boards`;
}

// ------------------------------------------------------------------ shortcuts that work anywhere

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]') || popoverOpen()) return;
  const key = event.key.toLowerCase();
  if (event.key === '/') {
    event.preventDefault();
    $('search').focus();
  } else if (event.key === '?') {
    event.preventDefault();
    $('shortcuts-dialog').showModal();
  } else if (key === 'b') {
    event.preventDefault();
    hooks.switchBoards($('brand'));
  } else if (key === 'i') {
    event.preventDefault();
    togglePanel('inbox');
  } else if (key === 'p') {
    event.preventDefault();
    togglePanel('planner');
  } else if (key === 'f' && S.view === 'board') {
    event.preventDefault();
    hooks.openFilter();
  }
});

document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));

// ------------------------------------------------------------------ start

onRender(renderLayout);
onRender(renderTop);
for (const module of [board, card, website, panels, views, drawer, home, chat]) module.init();
// The phone app: installable, updates itself (owner, 30 Nov 2026; pwa.js, ../sw.js).
initPwa({ inExtension: IN_EXTENSION });

// A board or the Inbox remembered from last time may no longer exist.
await refresh(true);
if (S.view === 'board' && !openBoards().some((b) => b.id === S.boardId)) goTo('board', S.meta.builder);
setInterval(() => refresh().catch((err) => console.error(err)), 2500);
// Opening a card from a link such as panel.html#card=<id>.
const fromHash = location.hash.match(/card=([a-z0-9]+)/);
if (fromHash && byId(fromHash[1])) openCard(fromHash[1]);
