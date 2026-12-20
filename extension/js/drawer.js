// The board menu drawer (menu, about, activity, archive, background, labels, automation, copy),
// the Filter drawer, and the Share board dialog.
import {
  $, S, API, COLOR_NAMES, BG_NAMES, act, api, avatar, backgroundUrl, boardById, boardPeople, byId, emptyFilter, esc,
  filterCount, goTo, hooks, icon, labelText, listById, matchesFilter, memberById, onRender, openCard, plural, refresh,
  render, stamp, toast,
} from './core.js';
import { closePopover, openPopover, popoverOpen } from './popover.js';

// ------------------------------------------------------------------ shared helpers (also used by home.js)

const TEXT_FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]), textarea, select';

/** A key that finds "the same" control again after a redraw. */
function keyOf(el) {
  const d = el.dataset ?? {};
  const value = el.type === 'checkbox' || el.type === 'radio' ? el.value : '';
  return `${el.id}|${d.act ?? ''}|${d.arg ?? ''}|${d.filter ?? ''}|${d.sh ?? ''}|${value}`;
}

/**
 * Replace a container's HTML only when it changed. While someone types in it, wait unless `force`.
 * Keeps focus, the caret and scroll positions (elements with data-scroll="name") across the redraw.
 */
export function patch(el, html, memo, force = false) {
  if (memo.html === html) return false;
  const active = document.activeElement;
  const inside = Boolean(active && active !== el && el.contains(active));
  if (inside && !force && active.matches(TEXT_FIELD)) return false;
  const key = inside ? keyOf(active) : null;
  let sel = null;
  try {
    if (inside && typeof active.selectionStart === 'number') sel = [active.selectionStart, active.selectionEnd];
  } catch {
    /* this kind of input has no caret */
  }
  const scrolls = [...el.querySelectorAll('[data-scroll]')].map((s) => [s.dataset.scroll, s.scrollTop]);
  const top = el.scrollTop;
  el.innerHTML = html;
  memo.html = html;
  el.scrollTop = top;
  for (const [name, y] of scrolls) {
    const s = el.querySelector(`[data-scroll="${name}"]`);
    if (s) s.scrollTop = y;
  }
  if (key) {
    const next = [...el.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')].find((c) => keyOf(c) === key);
    if (next) {
      next.focus({ preventScroll: true });
      if (sel) {
        try {
          next.setSelectionRange(...sel);
        } catch {
          /* no caret here */
        }
      }
    }
  }
  return true;
}

/** A small "are you sure" popover with one danger button. `work` may throw; the error shows in place. */
export function confirmPop(anchor, { title, text, button = 'Delete', work, refocus = null }) {
  openPopover(anchor, {
    title,
    width: 300,
    render(body, pop) {
      body.innerHTML = `<p>${esc(text)}</p>
        <p class="notice alert" role="alert" hidden></p>
        <button type="button" class="danger" data-confirm>${esc(button)}</button>`;
      const go = body.querySelector('[data-confirm]');
      go.addEventListener('click', async () => {
        go.disabled = true;
        try {
          await work();
          pop.close();
          if (!document.body.contains(anchor)) refocus?.();
        } catch (err) {
          const note = body.querySelector('.notice');
          note.textContent = err.message;
          note.hidden = false;
          go.disabled = false;
        }
      });
    },
  });
}

/** Board description as HTML: escaped first, then paragraphs, line breaks and clickable links. */
export function formatText(text) {
  const linked = (escaped) =>
    escaped.replace(/https?:\/\/[^\s<]+/g, (match) => {
      const trail = match.match(/(?:&quot;|&#39;|&gt;|[.,;:!?)\]])+$/)?.[0] ?? '';
      const url = trail ? match.slice(0, -trail.length) : match;
      return `<a href="${url}" target="_blank" rel="noopener">${url}</a>${trail}`;
    });
  return String(text ?? '')
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p>${linked(esc(para)).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

const cardTitle = (job) => job.brief?.businessName ?? 'Untitled card';
const boardCards = (b) => S.jobs.filter((job) => b.lists.some((list) => list.id === job.listId));
const openCardsOf = (b) => S.jobs.filter((job) => !job.archived && b.lists.some((list) => list.id === job.listId && !list.archived));

// ------------------------------------------------------------------ drawer state

const D = {
  open: false,
  mode: 'menu', // 'menu' or 'filter'
  stack: [],
  boardId: null,
  opener: null,
  aboutEditing: false,
  aboutDraft: '',
  activity: null,
  activityMark: undefined,
  activityLoading: false,
  activityError: '',
  archTab: 'cards',
  archQuery: '',
  labelEdit: null, // label id, or 'new'
  labelName: '',
  labelColor: 'green',
  rule: { trigger: 'added', listId: '', action: 'complete', value: '' },
  copyTitle: '',
  copyKeep: true,
  busy: '',
  errors: {},
};
const memo = { html: '' };
const el = () => $('drawer');
const drawerBoard = () => boardById(D.boardId);

const TITLES = {
  menu: 'Menu',
  about: 'About this board',
  activity: 'Activity',
  archived: 'Archived items',
  background: 'Change background',
  labels: 'Labels',
  automation: 'Automation',
  copy: 'Copy board',
  filter: 'Filter',
};
const viewTitle = (view) => (view === 'labelEdit' ? (D.labelEdit === 'new' ? 'Create label' : 'Edit label') : TITLES[view] ?? 'Menu');

const ACTION_NAMES = {
  complete: 'mark it complete',
  uncomplete: 'mark it not complete',
  label: 'add a label',
  member: 'add a member',
  unassign: 'remove all members',
  due: 'set the due date',
  checklist: 'add a checklist',
  comment: 'post a comment',
  move: 'move it to another list',
  archive: 'archive it',
  cover: 'set the cover colour',
};

/** Reset what a view keeps while it is open. */
function enter(view) {
  const b = drawerBoard();
  D.errors = {};
  if (view === 'about') {
    D.aboutEditing = false;
    D.aboutDraft = b?.description ?? '';
  }
  if (view === 'activity') {
    D.activity = null;
    D.activityError = '';
    loadActivity();
  }
  if (view === 'archived') D.archQuery = '';
  if (view === 'copy') {
    D.copyTitle = `${b?.title ?? 'Board'} (copy)`.slice(0, 60);
    D.copyKeep = true;
  }
  if (view === 'automation') {
    const first = b?.lists.find((l) => !l.archived);
    D.rule = { trigger: 'added', listId: first?.id ?? '', action: 'complete', value: '' };
  }
}

function openAt(mode, view) {
  if (S.view !== 'board') return;
  const board = boardById(S.boardId);
  if (!board || board.inbox) return;
  const same = D.open && D.mode === mode && D.boardId === S.boardId && D.stack.at(-1) === view;
  if (same) {
    closeDrawer();
    return;
  }
  if (!D.open) D.opener = document.activeElement;
  closePopover();
  D.open = true;
  D.mode = mode;
  D.boardId = S.boardId;
  D.stack = mode === 'filter' ? ['filter'] : view === 'menu' ? ['menu'] : ['menu', view];
  enter(view);
  el().hidden = false;
  el().setAttribute('aria-labelledby', 'dr-title');
  draw(true);
  if (view === 'menu') el().querySelector('#dr-title')?.focus();
  else focusFirst();
}

function closeDrawer(returnFocus = true) {
  if (!D.open) return;
  const hadFocus = el().contains(document.activeElement);
  D.open = false;
  D.stack = [];
  el().hidden = true;
  el().innerHTML = '';
  memo.html = '';
  if (returnFocus && hadFocus && D.opener && document.body.contains(D.opener)) D.opener.focus({ preventScroll: true });
  D.opener = null;
}

function focusFirst(selector = null) {
  const body = el().querySelector('.dr-body');
  const target = (selector && el().querySelector(selector)) || body?.querySelector('button, input, select, textarea, a[href]') || el().querySelector('[data-act="close"]');
  target?.focus({ preventScroll: true });
}

function draw(force = false) {
  if (!D.open) return;
  patch(el(), build(), memo, force);
}

async function loadActivity() {
  if (D.activityLoading) return;
  D.activityLoading = true;
  const id = D.boardId;
  const mark = S.notes[0]?.at ?? '';
  try {
    const list = await api(`/api/notifications?board=${encodeURIComponent(id)}`);
    if (id === D.boardId) {
      D.activity = list;
      D.activityError = '';
    }
  } catch (err) {
    if (id === D.boardId) D.activityError = err.message;
  }
  D.activityMark = mark;
  D.activityLoading = false;
  if (D.open && D.stack.at(-1) === 'activity') draw(false);
}

function renderDrawer(force) {
  renderShare(force);
  if (!D.open) return;
  const b = drawerBoard();
  if (S.view !== 'board' || S.boardId !== D.boardId || !b || b.closed) {
    closeDrawer(false);
    return;
  }
  const view = D.stack.at(-1);
  if (view === 'labelEdit' && D.labelEdit !== 'new' && !b.labels.some((l) => l.id === D.labelEdit)) D.stack.pop();
  if (view === 'activity' && (force || (S.notes[0]?.at ?? '') !== D.activityMark)) loadActivity();
  draw(force);
}

// ------------------------------------------------------------------ building the drawer

function build() {
  const b = drawerBoard();
  const view = D.stack.at(-1);
  const back = D.stack.length > 1 ? `<button type="button" class="icon-btn" data-act="back" aria-label="Back">${icon('left')}</button>` : '<span></span>';
  const body = b ? (VIEWS[view] ?? VIEWS.menu)(b) : '';
  return `<header class="dr-head">
      ${back}
      <h2 id="dr-title" tabindex="-1">${esc(viewTitle(view))}</h2>
      <button type="button" class="icon-btn" data-act="close" aria-label="Close ${esc(viewTitle(view).toLowerCase())}">${icon('close')}</button>
    </header>
    <div class="dr-body" data-scroll="body">${body}</div>`;
}

const error = (key) => (D.errors[key] ? `<p class="notice alert dr-error" role="alert">${esc(D.errors[key])}</p>` : '');
const item = (actName, ic, label, { arg = '', extra = '', after = '', cls = '' } = {}) =>
  `<button type="button" class="dr-item ${cls}" data-act="${actName}"${arg ? ` data-arg="${esc(arg)}"` : ''} ${extra}>${icon(ic)}<span>${esc(label)}</span>${after}</button>`;

function bgChip(b) {
  if (b.background === 'image' && b.backgroundImage) return `<span class="dr-chip photo" style="background-image:url('${esc(backgroundUrl(b))}')" aria-hidden="true"></span>`;
  return `<span class="dr-chip bg-${esc(b.background)}" aria-hidden="true"></span>`;
}

const VIEWS = {
  menu(b) {
    const isClients = b.id === S.meta.builder;
    return `<nav class="dr-menu" aria-label="Board menu">
      ${item('share', 'share', 'Share')}
      ${item('go', 'info', 'About this board', { arg: 'about' })}
      ${item('go', 'activity', 'Activity', { arg: 'activity' })}
      ${item('go', 'archive', 'Archived items', { arg: 'archived' })}
      <hr>
      ${item('go', 'palette', 'Change background', { arg: 'background', after: bgChip(b) })}
      ${item('go', 'tag', 'Labels', { arg: 'labels' })}
      ${item('go', 'bolt', 'Automation', { arg: 'automation', after: b.rules.length ? `<span class="dr-count">${b.rules.filter((r) => r.enabled).length}</span>` : '' })}
      ${item('watch', 'eye', b.watching ? 'Stop watching' : 'Watch', { extra: `aria-pressed="${b.watching}"`, after: b.watching ? `<span class="dr-tick">${icon('tick')}</span>` : '' })}
      ${item('go', 'copy', 'Copy board', { arg: 'copy' })}
      ${item('template', 'template', b.isTemplate ? 'Stop being a template' : 'Make template', { extra: `aria-pressed="${b.isTemplate}"`, after: b.isTemplate ? `<span class="dr-tick">${icon('tick')}</span>` : '' })}
      ${item('print', 'print', 'Print')}
      <a class="btn dr-item" href="${esc(`${API}/api/boards/${encodeURIComponent(b.id)}/export`)}" download>${icon('download')}<span>Export as file</span></a>
      <hr>
      ${isClients
        ? `<p class="hint dr-note">${icon('lock')}<span>The website builder uses the Clients board, so it cannot be closed.</span></p>`
        : item('close-board', 'close', 'Close board', { cls: 'danger' })}
    </nav>`;
  },

  about(b) {
    const people = (b.members ?? []).map(memberById).filter(Boolean);
    const description = D.aboutEditing
      ? `<form id="dr-desc-form" class="dr-form">
          <label class="sr" for="dr-desc">Board description</label>
          <textarea id="dr-desc" rows="8" maxlength="100000" placeholder="What is this board for? Links are clickable.">${esc(D.aboutDraft)}</textarea>
          ${error('about')}
          <div class="actions"><button type="submit" class="primary"${D.busy === 'about' ? ' disabled' : ''}>Save</button><button type="button" class="subtle" data-act="desc-cancel">Cancel</button></div>
          <p class="hint">Ctrl + Enter saves.</p>
        </form>`
      : `${b.description ? `<div class="dr-desc">${formatText(b.description)}</div>` : '<p class="hint">Add a description so it is clear what this board is for.</p>'}
        <div><button type="button" data-act="desc-edit">${icon('pencil')}Edit</button></div>`;
    return `<section class="dr-sec" aria-labelledby="dr-about-desc">
        <h3 id="dr-about-desc">${icon('text')}Description</h3>
        ${description}
      </section>
      <section class="dr-sec" aria-labelledby="dr-about-people">
        <h3 id="dr-about-people">${icon('users')}Board members</h3>
        ${people.length
          ? `<ul class="dr-people">${people.map((m) => `<li>${avatar(m)}<span><strong>${esc(m.name)}</strong>${m.role || m.email ? `<span class="hint">${esc(m.role || m.email)}</span>` : ''}</span></li>`).join('')}</ul>`
          : `<p class="hint">${S.members.length ? 'Nobody is added to this board yet, so anyone in the team can be put on its cards.' : 'No team members yet.'}</p>`}
        <div><button type="button" class="text-btn" data-act="share">Share this board</button></div>
      </section>`;
  },

  activity() {
    if (D.activityError && !D.activity) return `<p class="notice alert" role="alert">${esc(D.activityError)}</p>`;
    if (!D.activity) return '<p class="hint"><span class="spinner"></span> Loading activity…</p>';
    if (!D.activity.length) return '<p class="hint">Nothing has happened on this board yet. Adding, moving and commenting on cards shows up here.</p>';
    return `<ol class="dr-activity">${D.activity
      .map((n) => {
        const inner = `<strong>${esc(n.title)}</strong><span>${esc(n.text)}</span><time datetime="${esc(n.at)}">${esc(stamp(n.at))}</time>`;
        return `<li>${byId(n.jobId) ? `<button type="button" class="dr-act-row" data-act="open-card" data-arg="${esc(n.jobId)}">${inner}</button>` : `<div class="dr-act-row gone">${inner}</div>`}</li>`;
      })
      .join('')}</ol>`;
  },

  archived(b) {
    const q = D.archQuery.trim().toLowerCase();
    const cards = boardCards(b).filter((job) => job.archived && cardTitle(job).toLowerCase().includes(q));
    const lists = b.lists.filter((l) => l.archived && l.title.toLowerCase().includes(q));
    const tab = (id, label, n) => `<button type="button" data-act="arch-tab" data-arg="${id}" aria-pressed="${D.archTab === id}">${label} <span class="dr-count">${n}</span></button>`;
    let list;
    if (D.archTab === 'cards') {
      list = cards.length
        ? `<ul class="dr-arch">${cards
            .map((job) => {
              const where = listById(job.listId);
              return `<li>
                <button type="button" class="dr-link" data-act="open-card" data-arg="${esc(job.id)}">${esc(cardTitle(job))}</button>
                <span class="hint">in ${esc(where?.title ?? 'a deleted list')}${where?.archived ? ' (archived list)' : ''}</span>
                <span class="actions"><button type="button" data-act="card-restore" data-arg="${esc(job.id)}">${icon('repeat')}Send to board</button>
                <button type="button" class="subtle danger-text" data-act="card-delete" data-arg="${esc(job.id)}">${icon('trash')}Delete</button></span>
              </li>`;
            })
            .join('')}</ul>`
        : `<p class="hint">${q ? 'No archived cards match that search.' : 'No archived cards. Archive a card from its menu and it waits here.'}</p>`;
    } else {
      list = lists.length
        ? `<ul class="dr-arch">${lists
            .map((l) => {
              const n = S.jobs.filter((job) => job.listId === l.id).length;
              return `<li>
                <strong>${esc(l.title)}</strong><span class="hint">${plural(n, 'card')}</span>
                <span class="actions"><button type="button" data-act="list-restore" data-arg="${esc(l.id)}">${icon('repeat')}Send to board</button>
                <button type="button" class="subtle danger-text" data-act="list-delete" data-arg="${esc(l.id)}">${icon('trash')}Delete</button></span>
              </li>`;
            })
            .join('')}</ul>`
        : `<p class="hint">${q ? 'No archived lists match that search.' : 'No archived lists. Archive a list from its menu and it waits here.'}</p>`;
    }
    return `<div class="dr-seg" role="group" aria-label="Show">${tab('cards', 'Cards', boardCards(b).filter((j) => j.archived).length)}${tab('lists', 'Lists', b.lists.filter((l) => l.archived).length)}</div>
      <input type="search" id="dr-arch-q" placeholder="Search archive" aria-label="Search archived ${D.archTab}" value="${esc(D.archQuery)}" autocomplete="off">
      ${error('archived')}
      ${list}`;
  },

  background(b) {
    const tiles = Object.entries(BG_NAMES)
      .map(([id, name]) => {
        const on = b.background === id;
        return `<button type="button" class="dr-bg bg-${id}" data-act="bg" data-arg="${id}" aria-pressed="${on}" aria-label="${esc(name)}${on ? ', current' : ''}">${on ? `<span class="dr-bg-tick">${icon('tick', 18)}</span>` : ''}<span class="dr-bg-name" aria-hidden="true">${esc(name)}</span></button>`;
      })
      .join('');
    const photoOn = b.background === 'image';
    const photo = b.backgroundImage
      ? `<button type="button" class="dr-bg photo" data-act="bg" data-arg="image" style="background-image:url('${esc(backgroundUrl(b))}')" aria-pressed="${photoOn}" aria-label="Your photo${photoOn ? ', current' : ''}">${photoOn ? `<span class="dr-bg-tick">${icon('tick', 18)}</span>` : ''}</button>`
      : '';
    return `<section class="dr-sec" aria-labelledby="dr-bg-colours"><h3 id="dr-bg-colours">Colours</h3><div class="dr-bg-grid">${tiles}</div></section>
      <section class="dr-sec" aria-labelledby="dr-bg-photo"><h3 id="dr-bg-photo">Photo</h3>
        ${photo ? `<div class="dr-bg-grid">${photo}</div>` : ''}
        <label class="btn dr-upload">${D.busy === 'bg' ? '<span class="spinner"></span>' : icon('image')}<span>${D.busy === 'bg' ? 'Uploading…' : b.backgroundImage ? 'Upload a different photo' : 'Upload a photo'}</span>
          <input type="file" id="dr-bg-file" class="sr" accept="image/jpeg,image/png,image/webp,image/gif"${D.busy === 'bg' ? ' disabled' : ''}></label>
        <p class="hint">JPG, PNG, WebP or GIF, up to 10 MB. It stays on this PC.</p>
        ${error('bg')}
      </section>`;
  },

  labels(b) {
    const counts = new Map();
    for (const job of boardCards(b)) for (const id of job.labels ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
    return `<p class="hint">Labels pick out cards at a glance. Choose one to change its name or colour.</p>
      ${b.labels.length
        ? `<ul class="dr-labels">${b.labels
            .map((l) => `<li><button type="button" class="dr-bar label-c-${esc(l.color)}" data-act="label-edit" data-arg="${esc(l.id)}" aria-label="Edit ${esc(labelText(l))}, ${plural(counts.get(l.id) ?? 0, 'card')}">
                <span aria-hidden="true">${esc(l.name)}</span>${icon('pencil')}</button></li>`)
            .join('')}</ul>`
        : '<p class="hint">This board has no labels yet.</p>'}
      <button type="button" class="dr-wide" data-act="label-new">${icon('plus')}Create a new label</button>`;
  },

  labelEdit(b) {
    const existing = b.labels.find((l) => l.id === D.labelEdit);
    const n = existing ? S.jobs.filter((job) => job.labels?.includes(existing.id)).length : 0;
    return `<form id="dr-label-form" class="dr-form">
      <div class="dr-preview"><span class="dr-bar static label-c-${esc(D.labelColor)}">${esc(D.labelName.trim() || '')}</span></div>
      <label class="field">Title<input id="dr-label-name" maxlength="40" value="${esc(D.labelName)}" autocomplete="off" placeholder="Optional"></label>
      <fieldset class="dr-colours"><legend>Colour</legend>
        <div class="dr-swatches">${Object.entries(COLOR_NAMES)
          .map(([c, name]) => `<button type="button" class="dr-swatch label-c-${c}" data-act="label-color" data-arg="${c}" aria-pressed="${D.labelColor === c}" aria-label="${esc(name)}">${D.labelColor === c ? icon('tick') : ''}</button>`)
          .join('')}</div>
      </fieldset>
      ${error('label')}
      <div class="actions">
        <button type="submit" class="primary"${D.busy === 'label' ? ' disabled' : ''}>${existing ? 'Save' : 'Create'}</button>
        ${existing ? `<button type="button" class="danger" data-act="label-delete" data-arg="${esc(existing.id)}" data-count="${n}">Delete</button>` : ''}
      </div>
    </form>`;
  },

  automation(b) {
    const lists = b.lists.filter((l) => !l.archived);
    const r = D.rule;
    if (!lists.some((l) => l.id === r.listId)) r.listId = lists[0]?.id ?? '';
    normaliseRuleValue(b);
    const actions = (S.meta.ruleActions?.length ? S.meta.ruleActions : Object.keys(ACTION_NAMES)).filter((a) => ACTION_NAMES[a]);
    const opts = (pairs, current) => pairs.map(([v, label]) => `<option value="${esc(v)}"${String(v) === String(current) ? ' selected' : ''}>${esc(label)}</option>`).join('');
    const rules = b.rules.length
      ? `<ul class="dr-rules">${b.rules
          .map((rule) => `<li class="${rule.enabled ? '' : 'off'}">
            <p>${ruleSentence(rule, b)}</p>
            <div class="dr-rule-bar">
              <button type="button" class="dr-switch" role="switch" aria-checked="${rule.enabled}" data-act="rule-toggle" data-arg="${esc(rule.id)}"><span class="dr-knob" aria-hidden="true"></span><span>${rule.enabled ? 'On' : 'Off'}</span></button>
              <button type="button" class="subtle danger-text" data-act="rule-delete" data-arg="${esc(rule.id)}">${icon('trash')}Delete</button>
            </div></li>`)
          .join('')}</ul>`
      : '<p class="hint">No rules yet. Create one below.</p>';
    let value = '';
    switch (r.action) {
      case 'label':
        value = b.labels.length
          ? `<label class="field">Label<select id="dr-rule-value">${opts(b.labels.map((l) => [l.id, labelText(l)]), r.value)}</select></label>`
          : '<p class="hint">This board has no labels yet. Add some under Labels.</p>';
        break;
      case 'member':
        value = S.members.length
          ? `<label class="field">Member<select id="dr-rule-value">${opts(S.members.map((m) => [m.id, m.name]), r.value)}</select></label>`
          : '<p class="hint">There are no team members yet. Add people with Share.</p>';
        break;
      case 'due':
        value = `<label class="field">Days after the card arrives<input id="dr-rule-value" type="number" min="0" max="365" step="1" value="${esc(r.value)}"></label><p class="hint">0 makes it due the same day.</p>`;
        break;
      case 'cover':
        value = `<label class="field">Cover colour<select id="dr-rule-value">${opts(Object.entries(COLOR_NAMES), r.value)}</select></label>`;
        break;
      case 'move': {
        const others = lists.filter((l) => l.id !== r.listId);
        value = others.length
          ? `<label class="field">Move to<select id="dr-rule-value">${opts(others.map((l) => [l.id, l.title]), r.value)}</select></label>`
          : '<p class="hint">This board needs another list to move cards to.</p>';
        break;
      }
      case 'checklist':
        value = `<label class="field">Checklist<textarea id="dr-rule-value" rows="5" maxlength="2000" placeholder="Title on the first line&#10;One item per line">${esc(r.value)}</textarea></label><p class="hint">Title on the first line, one item per line.</p>`;
        break;
      case 'comment':
        value = `<label class="field">Comment<textarea id="dr-rule-value" rows="3" maxlength="2000">${esc(r.value)}</textarea></label>`;
        break;
      default:
        value = '';
    }
    return `<p class="notice">${icon('bolt')} Rules run on this PC whenever a card arrives in a list.</p>
      <section class="dr-sec" aria-labelledby="dr-rules-h"><h3 id="dr-rules-h">Rules</h3>${error('rules')}${rules}</section>
      <section class="dr-sec" aria-labelledby="dr-rule-new-h"><h3 id="dr-rule-new-h">Create rule</h3>
        <form id="dr-rule-form" class="dr-form">
          <label class="field">When<select id="dr-rule-trigger">${opts([['added', 'a card is added to'], ['moved', 'a card is moved into']], r.trigger)}</select></label>
          <label class="field">List<select id="dr-rule-list">${opts(lists.map((l) => [l.id, l.title]), r.listId)}</select></label>
          <label class="field">Then<select id="dr-rule-action">${opts(actions.map((a) => [a, ACTION_NAMES[a]]), r.action)}</select></label>
          ${value}
          ${error('rule')}
          <div><button type="submit" class="primary"${D.busy === 'rule' ? ' disabled' : ''}>Create rule</button></div>
        </form>
      </section>`;
  },

  copy() {
    return `<form id="dr-copy-form" class="dr-form">
      <label class="field">Title<input id="dr-copy-title" maxlength="60" required value="${esc(D.copyTitle)}" autocomplete="off"></label>
      <label class="check"><input type="checkbox" id="dr-copy-keep"${D.copyKeep ? ' checked' : ''}> Keep cards</label>
      <p class="hint">Lists, labels, rules and the description are always copied. Website builds are not.</p>
      ${error('copy')}
      <div><button type="submit" class="primary"${D.busy === 'copy' ? ' disabled' : ''}>${D.busy === 'copy' ? 'Creating…' : 'Create'}</button></div>
    </form>`;
  },

  filter(b) {
    const f = S.filter;
    const check = (group, value, inner, on) =>
      `<li><label class="dr-check"><input type="checkbox" data-filter="${group}" value="${esc(value)}"${on ? ' checked' : ''}>${inner}</label></li>`;
    const ico = (name, cls = '') => `<span class="dr-ico ${cls}" aria-hidden="true">${icon(name)}</span>`;
    const open = openCardsOf(b);
    const matched = open.filter(matchesFilter).length;
    const count = filterCount();
    const people = boardPeople(b);
    const dues = [
      ['none', 'No dates', ico('calendar')],
      ['overdue', 'Overdue', ico('clock', 'alert')],
      ['day', 'Due in the next day', ico('clock', 'warn')],
      ['week', 'Due in the next week', ico('clock')],
      ['month', 'Due in the next month', ico('clock')],
    ];
    return `<div class="dr-filter-sum" role="status">
        <span>${count || S.query ? `${matched === 1 ? '1 card matches' : `${matched} cards match`}` : `${plural(open.length, 'card')} on this board`}</span>
        ${count ? '<button type="button" data-act="filter-clear">Clear filter</button>' : ''}
      </div>
      <section class="dr-sec"><h3><label for="dr-f-keyword">Keyword</label></h3>
        <input type="search" id="dr-f-keyword" value="${esc(f.keyword)}" placeholder="Enter a keyword…" autocomplete="off" aria-describedby="dr-f-kw-hint">
        <p class="hint" id="dr-f-kw-hint">Search cards, members, labels and more.</p>
      </section>
      <section class="dr-sec" aria-labelledby="dr-f-members"><h3 id="dr-f-members">Members</h3><ul class="dr-checks">
        ${check('members', 'none', `${ico('user')}<span>No members</span>`, f.members.includes('none'))}
        ${people.map((m) => check('members', m.id, `${avatar(m)}<span>${esc(m.name)}</span>`, f.members.includes(m.id))).join('')}
      </ul>${S.members.length ? '' : '<p class="hint">Add people with Share to filter by member.</p>'}</section>
      <section class="dr-sec" aria-labelledby="dr-f-status"><h3 id="dr-f-status">Card status</h3><ul class="dr-checks">
        ${check('status', 'complete', `${ico('check', 'ok')}<span>Marked as complete</span>`, f.status === 'complete')}
        ${check('status', 'incomplete', `${ico('circle')}<span>Not marked as complete</span>`, f.status === 'incomplete')}
      </ul></section>
      <section class="dr-sec" aria-labelledby="dr-f-due"><h3 id="dr-f-due">Due date</h3><ul class="dr-checks">
        ${dues.map(([v, label, i]) => check('due', v, `${i}<span>${label}</span>`, f.due.includes(v))).join('')}
      </ul></section>
      <section class="dr-sec" aria-labelledby="dr-f-labels"><h3 id="dr-f-labels">Labels</h3><ul class="dr-checks">
        ${check('labels', 'none', `${ico('tag')}<span>No labels</span>`, f.labels.includes('none'))}
        ${b.labels.map((l) => check('labels', l.id, `<span class="dr-bar static label-c-${esc(l.color)}">${esc(l.name)}<span class="sr">${l.name ? '' : esc(labelText(l))}</span></span>`, f.labels.includes(l.id))).join('')}
      </ul></section>`;
  },
};

function ruleSentence(rule, b) {
  const listName = (id) => `<strong>${esc(b.lists.find((l) => l.id === id)?.title ?? 'a deleted list')}</strong>`;
  const when = rule.trigger === 'moved' ? `When a card is moved into ${listName(rule.listId)}` : `When a card is added to ${listName(rule.listId)}`;
  let then;
  switch (rule.action) {
    case 'complete': then = 'mark it complete'; break;
    case 'uncomplete': then = 'mark it not complete'; break;
    case 'label': {
      const label = b.labels.find((l) => l.id === rule.value);
      then = `add the label <strong>${esc(label ? labelText(label) : 'a deleted label')}</strong>`;
      break;
    }
    case 'member': then = `add <strong>${esc(memberById(rule.value)?.name ?? 'a removed team member')}</strong>`; break;
    case 'unassign': then = 'remove all members'; break;
    case 'due': {
      const days = Number(rule.value);
      then = days === 0 ? 'set the due date to the same day' : `set the due date ${plural(days, 'day')} later`;
      break;
    }
    case 'checklist': {
      const lines = String(rule.value).split('\n').map((s) => s.trim()).filter(Boolean);
      then = lines.length > 1 ? `add the checklist <strong>${esc(lines[0])}</strong> (${plural(lines.length - 1, 'item')})` : `add a checklist with <strong>${esc(lines[0] ?? '')}</strong>`;
      break;
    }
    case 'comment': {
      const text = String(rule.value);
      then = `post the comment <strong>“${esc(text.length > 80 ? `${text.slice(0, 80)}…` : text)}”</strong>`;
      break;
    }
    case 'move': then = `move it to ${listName(rule.value)}`; break;
    case 'archive': then = 'archive it'; break;
    case 'cover': then = `set the cover to <strong>${esc(COLOR_NAMES[rule.value] ?? rule.value)}</strong>`; break;
    default: then = esc(rule.action);
  }
  return `${when}, ${then}.`;
}

/** Keep the rule form's value in step with the chosen action, so what is shown is what is sent. */
function normaliseRuleValue(b) {
  const r = D.rule;
  const lists = b.lists.filter((l) => !l.archived);
  const pick = (ids, fallback = '') => (ids.includes(r.value) ? r.value : ids[0] ?? fallback);
  switch (r.action) {
    case 'label': r.value = pick(b.labels.map((l) => l.id)); break;
    case 'member': r.value = pick(S.members.map((m) => m.id)); break;
    case 'cover': r.value = pick(Object.keys(COLOR_NAMES)); break;
    case 'move': r.value = pick(lists.filter((l) => l.id !== r.listId).map((l) => l.id)); break;
    case 'due': if (r.value === '' || Number.isNaN(Number(r.value))) r.value = '1'; break;
    case 'checklist':
    case 'comment':
      r.value = typeof r.value === 'string' ? r.value : '';
      break;
    default: r.value = '';
  }
}

// ------------------------------------------------------------------ drawer actions

const patchBoard = (changes) => api(`/api/boards/${encodeURIComponent(D.boardId)}`, { method: 'PATCH', body: changes });

/** Run a request; on failure show the message in the view (under `key`) instead of a toast. */
async function attempt(key, work) {
  D.busy = key;
  D.errors = { ...D.errors, [key]: '' };
  draw(true);
  try {
    const result = await work();
    D.busy = '';
    await refresh(true);
    return result ?? true;
  } catch (err) {
    D.busy = '';
    D.errors = { ...D.errors, [key]: err.message };
    draw(true);
    return null;
  }
}

const refocusTitle = () => el().querySelector('#dr-title')?.focus();

function go(view) {
  D.stack.push(view);
  enter(view);
  draw(true);
  focusFirst();
}

function back() {
  const from = D.stack.pop();
  D.errors = {};
  if (D.stack.length === 0) D.stack = ['menu'];
  draw(true);
  const backTo = from === 'labelEdit' ? '[data-act="label-new"]' : `[data-act="go"][data-arg="${from}"]`;
  focusFirst(backTo);
}

function onClick(event) {
  const t = event.target.closest('[data-act]');
  if (!t || !el().contains(t)) return;
  const b = drawerBoard();
  if (!b) return;
  const { act: name, arg } = t.dataset;
  switch (name) {
    case 'close': closeDrawer(); break;
    case 'back': back(); break;
    case 'go': go(arg); break;
    case 'share': hooks.openShare(false); break;
    case 'watch': {
      const next = !b.watching;
      act(() => patchBoard({ watching: next })).then((ok) => ok && toast(next ? 'You are watching this board.' : 'You stopped watching this board.'));
      break;
    }
    case 'template': {
      const next = !b.isTemplate;
      act(() => patchBoard({ isTemplate: next })).then((ok) =>
        ok && toast(next ? 'This board is now a template. Find it under Templates on the boards page.' : 'This board is no longer a template.'));
      break;
    }
    case 'print': window.print(); break;
    case 'close-board':
      confirmPop(t, {
        title: 'Close board?',
        text: 'You can find and reopen closed boards at the bottom of the boards page.',
        button: 'Close board',
        async work() {
          await patchBoard({ closed: true });
          closeDrawer(false);
          await refresh(true);
          toast(`${b.title} closed.`);
        },
      });
      break;
    case 'desc-edit':
      D.aboutEditing = true;
      D.aboutDraft = b.description ?? '';
      draw(true);
      el().querySelector('#dr-desc')?.focus();
      break;
    case 'desc-cancel':
      D.aboutEditing = false;
      D.errors = {};
      draw(true);
      focusFirst('[data-act="desc-edit"]');
      break;
    case 'open-card': openCard(arg); break;
    case 'arch-tab':
      D.archTab = arg;
      draw(true);
      break;
    case 'card-restore': {
      const job = byId(arg);
      attempt('archived', () => api(`/api/jobs/${encodeURIComponent(arg)}`, { method: 'PATCH', body: { archived: false } })).then((ok) => {
        if (ok) toast(`${job ? cardTitle(job) : 'Card'} is back on the board.`);
        if (ok) refocusTitle();
      });
      break;
    }
    case 'card-delete': {
      const job = byId(arg);
      confirmPop(t, {
        title: 'Delete card?',
        text: `“${job ? cardTitle(job) : 'This card'}” and everything on it is deleted for good. There is no undo.`,
        async work() {
          await api(`/api/jobs/${encodeURIComponent(arg)}`, { method: 'DELETE' });
          await refresh(true);
        },
        refocus: refocusTitle,
      });
      break;
    }
    case 'list-restore':
      attempt('archived', () => api(`/api/lists/${encodeURIComponent(arg)}`, { method: 'PATCH', body: { archived: false } })).then((ok) => ok && refocusTitle());
      break;
    case 'list-delete': {
      const list = b.lists.find((l) => l.id === arg);
      const n = S.jobs.filter((job) => job.listId === arg).length;
      confirmPop(t, {
        title: 'Delete list?',
        text: `“${list?.title ?? 'This list'}” is deleted for good${n ? `, with the ${plural(n, 'card')} in it` : ''}. There is no undo.`,
        async work() {
          await api(`/api/lists/${encodeURIComponent(arg)}`, { method: 'DELETE' });
          await refresh(true);
        },
        refocus: refocusTitle,
      });
      break;
    }
    case 'bg':
      if (b.background !== arg) attempt('bg', () => patchBoard({ background: arg }));
      break;
    case 'label-new':
    case 'label-edit': {
      const label = b.labels.find((l) => l.id === arg);
      D.labelEdit = label ? label.id : 'new';
      D.labelName = label?.name ?? '';
      D.labelColor = label?.color ?? 'green';
      D.stack.push('labelEdit');
      D.errors = {};
      draw(true);
      el().querySelector('#dr-label-name')?.focus();
      break;
    }
    case 'label-color':
      D.labelColor = arg;
      draw(true);
      break;
    case 'label-delete': {
      const n = Number(t.dataset.count) || 0;
      confirmPop(t, {
        title: 'Delete label?',
        text: n === 1 ? 'It comes off the 1 card that carries it. There is no undo.' : n ? `It comes off the ${n} cards that carry it. There is no undo.` : 'No cards carry it. There is no undo.',
        async work() {
          await api(`/api/labels/${encodeURIComponent(arg)}`, { method: 'DELETE' });
          D.stack.pop();
          await refresh(true);
        },
        refocus: () => focusFirst('[data-act="label-new"]'),
      });
      break;
    }
    case 'rule-toggle': {
      const rule = b.rules.find((r) => r.id === arg);
      if (rule) attempt('rules', () => api(`/api/boards/${encodeURIComponent(b.id)}/rules/${encodeURIComponent(arg)}`, { method: 'PATCH', body: { enabled: !rule.enabled } }));
      break;
    }
    case 'rule-delete':
      attempt('rules', () => api(`/api/boards/${encodeURIComponent(b.id)}/rules/${encodeURIComponent(arg)}`, { method: 'DELETE' })).then((ok) => {
        if (ok) {
          toast('Rule deleted.');
          focusFirst('#dr-rule-trigger');
        }
      });
      break;
    case 'filter-clear':
      S.filter = emptyFilter();
      render(true);
      focusFirst('#dr-f-keyword');
      break;
    default:
  }
}

function onInput(event) {
  const t = event.target;
  if (t.id === 'dr-desc') D.aboutDraft = t.value;
  else if (t.id === 'dr-arch-q') {
    D.archQuery = t.value;
    draw(true);
  } else if (t.id === 'dr-label-name') {
    D.labelName = t.value;
    draw(true);
  } else if (t.id === 'dr-rule-value') D.rule.value = t.value;
  else if (t.id === 'dr-copy-title') D.copyTitle = t.value;
  else if (t.id === 'dr-f-keyword') {
    S.filter = { ...S.filter, keyword: t.value };
    render(true);
  }
}

function onChange(event) {
  const t = event.target;
  const b = drawerBoard();
  if (!b) return;
  if (t.id === 'dr-rule-trigger') D.rule.trigger = t.value;
  else if (t.id === 'dr-rule-list') D.rule.listId = t.value;
  else if (t.id === 'dr-rule-action') {
    D.rule.action = t.value;
    D.rule.value = '';
  } else if (t.id === 'dr-rule-value' && t.tagName === 'SELECT') D.rule.value = t.value;
  else if (t.id === 'dr-copy-keep') D.copyKeep = t.checked;
  else if (t.id === 'dr-bg-file') {
    uploadPhoto(t.files?.[0]);
    return;
  } else if (t.dataset.filter) {
    const group = t.dataset.filter;
    if (group === 'status') S.filter = { ...S.filter, status: t.checked ? t.value : '' };
    else {
      const rest = S.filter[group].filter((v) => v !== t.value);
      S.filter = { ...S.filter, [group]: t.checked ? [...rest, t.value] : rest };
    }
    render(true);
    return;
  } else return;
  if (t.id.startsWith('dr-rule')) {
    D.errors = { ...D.errors, rule: '' };
    draw(true);
  }
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
async function uploadPhoto(file) {
  if (!file) return;
  if (!IMAGE_TYPES.includes(file.type)) {
    D.errors = { ...D.errors, bg: 'Choose a JPG, PNG, WebP or GIF image.' };
    draw(true);
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    D.errors = { ...D.errors, bg: 'That photo is larger than 10 MB. Choose a smaller one.' };
    draw(true);
    return;
  }
  const ok = await attempt('bg', () => api(`/api/boards/${encodeURIComponent(D.boardId)}/background`, { method: 'POST', raw: file, headers: { 'Content-Type': file.type } }));
  if (ok) toast('Background photo set.');
}

async function onSubmit(event) {
  const form = event.target;
  const b = drawerBoard();
  if (!b || !el().contains(form)) return;
  event.preventDefault();
  if (form.id === 'dr-desc-form') saveDescription();
  if (form.id === 'dr-label-form') {
    const body = { name: D.labelName.trim(), color: D.labelColor };
    const editing = D.labelEdit !== 'new';
    const ok = await attempt('label', () =>
      editing ? api(`/api/labels/${encodeURIComponent(D.labelEdit)}`, { method: 'PATCH', body }) : api(`/api/boards/${encodeURIComponent(b.id)}/labels`, { method: 'POST', body }));
    if (ok && D.stack.at(-1) === 'labelEdit') back();
  }
  if (form.id === 'dr-rule-form') {
    const r = D.rule;
    const body = { trigger: r.trigger, listId: r.listId, action: r.action, value: r.action === 'due' ? Number(r.value) : r.value };
    const ok = await attempt('rule', () => api(`/api/boards/${encodeURIComponent(b.id)}/rules`, { method: 'POST', body }));
    if (ok) {
      if (r.action === 'checklist' || r.action === 'comment') r.value = '';
      draw(true);
      toast('Rule created.');
    }
  }
  if (form.id === 'dr-copy-form') {
    const title = D.copyTitle.trim();
    if (!title) {
      D.errors = { ...D.errors, copy: 'Give the new board a title.' };
      draw(true);
      return;
    }
    const created = await attempt('copy', () => api(`/api/boards/${encodeURIComponent(b.id)}/copy`, { method: 'POST', body: { title, keepCards: D.copyKeep } }));
    if (created?.id) {
      closeDrawer(false);
      goTo('board', created.id);
      toast(`Copied to ${created.title}.`);
    }
  }
}

async function saveDescription() {
  const ok = await attempt('about', () => patchBoard({ description: D.aboutDraft }));
  if (ok) {
    D.aboutEditing = false;
    draw(true);
    focusFirst('[data-act="desc-edit"]');
  }
}

function onKeydown(event) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && event.target.id === 'dr-desc') {
    event.preventDefault();
    saveDescription();
  }
}

// ------------------------------------------------------------------ share dialog

const SH = { teamOnly: false, name: '', email: '', role: 'Member', error: '', confirm: null, busy: false };
const shareMemo = { html: '' };
const shareBoard = () => {
  const b = boardById(S.boardId);
  return !SH.teamOnly && S.view === 'board' && b && !b.inbox ? b : null;
};

function buildShare() {
  const b = shareBoard();
  const onBoard = new Set(b?.members ?? []);
  const rows = S.members
    .map((m) => {
      const detail = [m.email, m.role].filter(Boolean).join(' · ');
      const confirming = SH.confirm === m.id;
      return `<li class="sh-row">
        ${avatar(m, 'large')}
        <span class="sh-who"><strong>${esc(m.name)}</strong>${detail ? `<span class="hint">${esc(detail)}</span>` : ''}</span>
        ${confirming
          ? `<span class="sh-confirm" role="group" aria-label="Remove ${esc(m.name)}"><span>Remove ${esc(m.name)} from the team? They come off every card and board.</span>
              <span class="actions"><button type="button" class="danger" data-sh="remove-yes" value="${esc(m.id)}">Remove</button><button type="button" class="subtle" data-sh="remove-no" value="${esc(m.id)}">Cancel</button></span></span>`
          : `<span class="sh-controls">
              ${b ? `<label class="check"><input type="checkbox" data-sh="toggle" value="${esc(m.id)}"${onBoard.has(m.id) ? ' checked' : ''}> On this board</label>` : ''}
              <button type="button" class="subtle danger-text" data-sh="remove" value="${esc(m.id)}" aria-label="Remove ${esc(m.name)} from the team">Remove from team</button>
            </span>`}
      </li>`;
    })
    .join('');
  return `<p class="hint sh-intro">People here can be assigned to cards. They do not get their own login yet.</p>
    <form id="sh-add" class="sh-add" novalidate>
      <label class="field">Name<input id="sh-name" maxlength="60" autocomplete="off" value="${esc(SH.name)}" required></label>
      <label class="field">Email (optional)<input id="sh-email" type="email" maxlength="120" autocomplete="off" value="${esc(SH.email)}"></label>
      <label class="field">Role<select id="sh-role">${['Member', 'Admin'].map((r) => `<option${SH.role === r ? ' selected' : ''}>${r}</option>`).join('')}</select></label>
      <button type="submit" class="primary"${SH.busy ? ' disabled' : ''}>${icon('plus')}Add</button>
    </form>
    ${SH.error ? `<p class="notice alert" role="alert">${esc(SH.error)}</p>` : ''}
    <h3 class="sh-h">${b ? 'Board members' : 'Team'}</h3>
    ${b && !onBoard.size && S.members.length ? '<p class="hint">Nobody is on this board yet, so anyone in the team can be put on its cards.</p>' : ''}
    ${rows ? `<ul class="sh-list">${rows}</ul>` : '<p class="hint">No one yet. Add the first person above.</p>'}`;
}

function renderShare(force) {
  const dialog = $('share-dialog');
  if (!dialog?.open) return;
  patch($('share-body'), buildShare(), shareMemo, force);
}

function openShare(teamOnly = false) {
  Object.assign(SH, { teamOnly: Boolean(teamOnly), name: '', email: '', role: 'Member', error: '', confirm: null, busy: false });
  if (!teamOnly && !shareBoard()) SH.teamOnly = true;
  closePopover();
  $('share-title').textContent = SH.teamOnly ? 'Team members' : 'Share board';
  shareMemo.html = '';
  const dialog = $('share-dialog');
  if (!dialog.open) dialog.showModal();
  patch($('share-body'), buildShare(), shareMemo, true);
  $('sh-name')?.focus();
}

function wireShare() {
  const body = $('share-body');
  const dialog = $('share-dialog');
  dialog.addEventListener('close', () => {
    SH.confirm = null;
    shareMemo.html = '';
  });
  body.addEventListener('input', (event) => {
    const t = event.target;
    if (t.id === 'sh-name') SH.name = t.value;
    if (t.id === 'sh-email') SH.email = t.value;
  });
  body.addEventListener('change', async (event) => {
    const t = event.target;
    if (t.id === 'sh-role') SH.role = t.value;
    if (t.dataset.sh === 'toggle') {
      const b = shareBoard();
      if (!b) return;
      const rest = b.members.filter((id) => id !== t.value);
      await act(() => api(`/api/boards/${encodeURIComponent(b.id)}`, { method: 'PATCH', body: { members: t.checked ? [...rest, t.value] : rest } }));
    }
  });
  body.addEventListener('click', async (event) => {
    const t = event.target.closest('[data-sh]');
    if (!t || t.dataset.sh === 'toggle') return;
    const id = t.value;
    if (t.dataset.sh === 'remove') {
      SH.confirm = id;
      patch(body, buildShare(), shareMemo, true);
      body.querySelector('[data-sh="remove-no"]')?.focus();
    } else if (t.dataset.sh === 'remove-no') {
      SH.confirm = null;
      patch(body, buildShare(), shareMemo, true);
      [...body.querySelectorAll('[data-sh="remove"]')].find((c) => c.value === id)?.focus();
    } else if (t.dataset.sh === 'remove-yes') {
      const name = memberById(id)?.name ?? 'Team member';
      SH.confirm = null;
      await act(() => api(`/api/team/${encodeURIComponent(id)}`, { method: 'DELETE' }));
      toast(`${name} removed from the team.`);
      $('sh-name')?.focus();
    }
  });
  body.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = SH.name.trim();
    if (!name) {
      SH.error = 'Type the person’s name.';
      patch(body, buildShare(), shareMemo, true);
      $('sh-name')?.focus();
      return;
    }
    SH.busy = true;
    SH.error = '';
    patch(body, buildShare(), shareMemo, true);
    try {
      const member = await api('/api/team', { method: 'POST', body: { name, email: SH.email.trim(), role: SH.role } });
      const b = shareBoard();
      if (b) await api(`/api/boards/${encodeURIComponent(b.id)}`, { method: 'PATCH', body: { members: [...b.members, member.id] } });
      SH.name = '';
      SH.email = '';
      toast(b ? `${member.name} added to this board.` : `${member.name} added to the team.`);
    } catch (err) {
      SH.error = err.message;
    }
    SH.busy = false;
    await refresh(true);
    patch(body, buildShare(), shareMemo, true);
    $('sh-name')?.focus();
  });
}

// ------------------------------------------------------------------ start

export function init() {
  const drawer = el();
  drawer.addEventListener('click', onClick);
  drawer.addEventListener('input', onInput);
  drawer.addEventListener('change', onChange);
  drawer.addEventListener('submit', onSubmit);
  drawer.addEventListener('keydown', onKeydown);
  wireShare();

  hooks.openDrawer = (view = 'menu') => openAt('menu', TITLES[view] && view !== 'filter' ? view : 'menu');
  hooks.openFilter = () => openAt('filter', 'filter');
  hooks.openShare = openShare;

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !D.open || event.defaultPrevented) return;
    if (popoverOpen() || document.querySelector('dialog[open]')) return;
    const t = event.target;
    // Escape in a field elsewhere on the page belongs to that field.
    if (t.closest?.('input, textarea, select, [contenteditable]') && !el().contains(t)) return;
    event.preventDefault();
    if (t.id === 'dr-desc') {
      D.aboutEditing = false;
      draw(true);
      focusFirst('[data-act="desc-edit"]');
      return;
    }
    closeDrawer();
  });

  onRender(renderDrawer);
}
