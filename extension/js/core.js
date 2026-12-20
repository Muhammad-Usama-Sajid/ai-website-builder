// Shared state, data access and helpers for every part of the board.
// Feature modules import from here; nothing here imports a feature module.

export const IN_EXTENSION = location.protocol === 'chrome-extension:';
export const API = IN_EXTENSION ? 'http://127.0.0.1:4317' : '';

export const COLOR_NAMES = { green: 'Green', yellow: 'Yellow', orange: 'Orange', red: 'Red', purple: 'Purple', blue: 'Blue', sky: 'Sky', lime: 'Lime', pink: 'Pink', grey: 'Grey' };
export const BG_NAMES = { ocean: 'Ocean', forest: 'Forest', sunset: 'Sunset', plum: 'Plum', slate: 'Slate', rose: 'Rose', dusk: 'Dusk', meadow: 'Meadow' };
export const REMINDER_NAMES = { '-1': 'None', 0: 'At time of due date', 5: '5 minutes before', 10: '10 minutes before', 15: '15 minutes before', 60: '1 hour before', 120: '2 hours before', 1440: '1 day before', 2880: '2 days before' };
export const REPEAT_NAMES = { '': 'Never', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' };

// ------------------------------------------------------------------ state

/**
 * Everything the board knows. Read it anywhere; change it only through api() + refresh(),
 * except the view settings (view, boardId, boardView, query, filter, panels), which are local.
 */
export const S = {
  jobs: [],
  boards: [],
  meta: { builder: 'clients', inbox: 'inbox', labelColors: Object.keys(COLOR_NAMES), backgrounds: Object.keys(BG_NAMES), reminders: [], repeats: [] },
  members: [],
  notes: [],
  providers: null,
  online: null,
  view: 'board', // 'board' or 'home'
  homeTab: 'boards', // 'boards', 'templates' or 'home'
  boardId: 'clients',
  boardView: 'board', // 'board', 'table' or 'calendar'
  query: '',
  filter: null,
  panels: { inbox: false, planner: false },
};

export const store = {
  get(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage blocked: the setting is just not remembered */
    }
  },
};

export const emptyFilter = () => ({ keyword: '', labels: [], members: [], due: [], status: '' });
S.filter = emptyFilter();
S.view = store.get('board.view', 'board');
S.homeTab = store.get('board.homeTab', 'boards');
S.boardId = store.get('board.current', 'clients');
S.boardView = store.get('board.boardView', 'board');
S.panels = store.get('board.panels', { inbox: false, planner: false });

// ------------------------------------------------------------------ helpers

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const $ = (id) => document.getElementById(id);

const svg = (paths, size = 16) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
/** Small line icons, drawn for this app. Use as ICONS.name, or icon('name', size). */
const PATHS = {
  clock: '<circle cx="8" cy="8" r="6.25"/><path d="M8 4.5V8l2.4 1.6"/>',
  comment: '<path d="M2.5 3h11v7.5H7.6L4.5 13v-2.5h-2z"/>',
  check: '<rect x="2.5" y="2.5" width="11" height="11" rx="2.5"/><path d="M5.2 8.2l2 2 3.8-4.2"/>',
  tick: '<path d="M4 8.4l2.6 2.6L12 5.4"/>',
  plus: '<path d="M8 3.5v9M3.5 8h9"/>',
  text: '<path d="M2.5 4h11M2.5 8h11M2.5 12h7"/>',
  pencil: '<path d="M10.8 2.7l2.5 2.5L5.5 13H3v-2.5z"/>',
  dots: '<circle cx="3.5" cy="8" r=".7"/><circle cx="8" cy="8" r=".7"/><circle cx="12.5" cy="8" r=".7"/>',
  star: '<path d="M8 2.2l1.75 3.6 3.95.55-2.86 2.8.67 3.95L8 11.25 4.49 13.1l.67-3.95-2.86-2.8 3.95-.55z"/>',
  filter: '<path d="M2.5 4h11M4.5 8h7M6.5 12h3"/>',
  eye: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.9"/>',
  clip: '<path d="M10.5 4.5L5.4 9.6a1.6 1.6 0 0 0 2.3 2.3l5.4-5.4a3 3 0 0 0-4.3-4.3L3.4 7.6a4.4 4.4 0 0 0 6.2 6.2l4-4"/>',
  tag: '<path d="M2.5 2.5h5.3l5.7 5.7-5.3 5.3-5.7-5.7z"/><circle cx="5.3" cy="5.3" r=".9"/>',
  user: '<circle cx="8" cy="5.5" r="2.7"/><path d="M2.8 13.5a5.2 5.2 0 0 1 10.4 0"/>',
  users: '<circle cx="6" cy="5.5" r="2.3"/><path d="M1.8 13a4.2 4.2 0 0 1 8.4 0"/><path d="M10.5 3.4a2.3 2.3 0 0 1 0 4.4M12 9.4a4.2 4.2 0 0 1 2.2 3.6"/>',
  image: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="5.7" cy="6.5" r="1.1"/><path d="M2.5 11.5l3.5-3 2.5 2 2-1.5 3 2.5"/>',
  calendar: '<rect x="2" y="3" width="12" height="11" rx="1.5"/><path d="M2 6.5h12M5.5 1.8v2.4M10.5 1.8v2.4"/>',
  arrow: '<path d="M3 8h10M9 4l4 4-4 4"/>',
  copy: '<rect x="5" y="5" width="8.5" height="8.5" rx="1.5"/><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5"/>',
  link: '<path d="M6.8 9.2a2.8 2.8 0 0 0 4 0l2-2a2.8 2.8 0 0 0-4-4l-.9.9"/><path d="M9.2 6.8a2.8 2.8 0 0 0-4 0l-2 2a2.8 2.8 0 0 0 4 4l.9-.9"/>',
  archive: '<rect x="2" y="3" width="12" height="3.2" rx="1"/><path d="M3 6.2V13h10V6.2M6.5 9h3"/>',
  card: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2 6.5h12"/>',
  bolt: '<path d="M9 1.8L3.5 9h4L7 14.2 12.5 7h-4z"/>',
  lock: '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2"/>',
  share: '<circle cx="6" cy="5.5" r="2.3"/><path d="M1.8 13a4.2 4.2 0 0 1 8.4 0M12.5 5v5M10 7.5h5"/>',
  inbox: '<path d="M2 9.5l1.6-6h8.8L14 9.5V13H2z"/><path d="M2 9.5h3.5l1 1.6h3l1-1.6H14"/>',
  board: '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M6 2.5v11M10 2.5v7"/>',
  switch: '<rect x="2" y="3" width="5" height="10" rx="1"/><rect x="9" y="3" width="5" height="6" rx="1"/>',
  table: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2 6.5h12M2 9.8h12M6 3v10"/>',
  bell: '<path d="M4 11V7.5a4 4 0 0 1 8 0V11l1.2 1.5H2.8z"/><path d="M6.6 14a1.5 1.5 0 0 0 2.8 0"/>',
  search: '<circle cx="7" cy="7" r="4.3"/><path d="M10.2 10.2l3.3 3.3"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  chevron: '<path d="M4.5 6.5L8 10l3.5-3.5"/>',
  left: '<path d="M10 3.5L5.5 8l4.5 4.5"/>',
  right: '<path d="M6 3.5L10.5 8 6 12.5"/>',
  collapse: '<path d="M5.5 3v10M10.5 3v10M2.5 8h3M13.5 8h-3"/>',
  template: '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M5 6h6M5 9h3.5"/><path d="M11 9.5v3M9.5 11h3"/>',
  home: '<path d="M2.5 7.5L8 3l5.5 4.5V13h-11z"/><path d="M6.5 13V9.5h3V13"/>',
  activity: '<path d="M1.5 8.5h3l2-5 3 9 2-4h3"/>',
  download: '<path d="M8 2.5v8M4.8 7.5L8 10.7l3.2-3.2M3 13.5h10"/>',
  print: '<path d="M4.5 6V2.5h7V6"/><rect x="2" y="6" width="12" height="5.5" rx="1.2"/><path d="M4.5 10h7v3.5h-7z"/>',
  trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9"/>',
  repeat: '<path d="M3 7a4.5 4.5 0 0 1 8.2-2.5M13 9a4.5 4.5 0 0 1-8.2 2.5"/><path d="M11.5 2.2v2.6H9M4.5 13.8v-2.6H7"/>',
  sort: '<path d="M4.5 3v10M2.5 11l2 2 2-2M11.5 13V3M9.5 5l2-2 2 2"/>',
  palette: '<path d="M8 2a6 6 0 1 0 0 12c1 0 1.5-.6 1.5-1.4 0-1-.9-1.2-.9-2s.6-1.3 1.6-1.3H12A2 2 0 0 0 14 7.2C14 4.3 11.3 2 8 2z"/><circle cx="5" cy="7" r=".8"/><circle cx="7.5" cy="4.8" r=".8"/><circle cx="10.5" cy="5.2" r=".8"/>',
  info: '<circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4M8 5v.2"/>',
  settings: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
  moon: '<path d="M13 9.6A5.5 5.5 0 1 1 6.4 3a4.3 4.3 0 0 0 6.6 6.6z"/>',
  keyboard: '<rect x="1.5" y="4" width="13" height="8" rx="1.5"/><path d="M4 6.5h.1M6.5 6.5h.1M9 6.5h.1M11.5 6.5h.1M4.5 9.5h7"/>',
  circle: '<circle cx="8" cy="8" r="6"/>',
};
export const icon = (name, size = 16) => svg(PATHS[name] ?? '', size);
export const ICONS = new Proxy({}, { get: (_, name) => icon(name) });

export function avatar(member, size = '') {
  let hash = 0;
  for (const ch of member.id) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  const initials = member.name.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
  return `<span class="avatar ${size}" style="background:hsl(${hash} 45% 34%)" title="${esc(member.name)}"><span aria-hidden="true">${esc(initials)}</span><span class="sr">${esc(member.name)}</span></span>`;
}

// ------------------------------------------------------------------ server

// ------------------------------------------------------------------ problems

/** Recent problems, newest first, shown in the account menu so they can be read after the message is gone. */
export const problems = [];
let lastToast = { text: '', at: 0 };

/** Record a problem and say it once (the same message is not repeated within 30 seconds). */
export function reportProblem(message, detail = '') {
  problems.unshift({ at: new Date().toISOString(), message, detail: String(detail).slice(0, 500) });
  problems.length = Math.min(problems.length, 30);
  if (detail) console.error(message, detail);
  if (lastToast.text === message && Date.now() - lastToast.at < 30000) return;
  lastToast = { text: message, at: Date.now() };
  toast(message, 'alert');
}

/** Plain-language message for a failed request. */
function requestError(res, data) {
  if (data?.error) return data.error;
  if (res.status === 404) return 'That item no longer exists. It may have been deleted.';
  if (res.status === 413) return 'That file is too large.';
  if (res.status >= 500) return 'Something went wrong in the tool. The details are in the start.cmd window.';
  return `The request failed (${res.status}).`;
}

/**
 * Talk to the local tool. Fails with a plain message: when the tool is not running,
 * takes too long (20 s, or 3 minutes for uploads), or returns an error.
 */
export async function api(path, { method = 'GET', body, raw, headers = {}, timeout } = {}) {
  const init = { method, headers: { ...headers }, signal: AbortSignal.timeout(timeout ?? (raw !== undefined ? 180000 : 20000)) };
  if (raw !== undefined) init.body = raw;
  else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`${API}${path}`, init);
  } catch (err) {
    if (err.name === 'TimeoutError') throw new Error('The tool took too long to answer. Try again in a moment.');
    throw new Error('Cannot reach the local tool. Is start.cmd running?');
  }
  const data = await res.json().catch(() => (res.ok ? null : {}));
  if (!res.ok) throw new Error(requestError(res, data));
  if (data === null) throw new Error('The tool sent an answer the board could not read.');
  return data;
}

/** Upload a File as a card attachment. */
export const uploadAttachment = (jobId, file) =>
  api(`/api/jobs/${jobId}/attachments`, { method: 'POST', raw: file, headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) } });

export const attachmentUrl = (jobId, attachmentId, download = false) => `${API}/api/jobs/${jobId}/attachments/${attachmentId}${download ? '?download=1' : ''}`;
export const backgroundUrl = (board) => `${API}/api/boards/${board.id}/background?v=${encodeURIComponent(board.backgroundImage ?? '')}`;

/** A short message at the bottom. With `undo`, it offers an Undo button for five seconds. */
export function toast(message, kind = '', undo = null) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  const text = document.createElement('span');
  text.textContent = message;
  el.append(text);
  if (undo) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Undo';
    button.addEventListener('click', () => {
      el.remove();
      act(undo);
    });
    el.append(button);
  }
  // Inside an open dialog the page outside is inert, so the message (and its Undo) goes in the dialog.
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  let box = $('toasts');
  if (dialog) {
    box = dialog.querySelector(':scope > .toasts') ?? Object.assign(document.createElement('div'), { className: 'toasts', role: 'status' });
    if (!box.parentNode) dialog.append(box);
  }
  box.append(el);
  // Re-enter the top layer so the message shows above any open dialog.
  if (box.showPopover) {
    box.setAttribute('popover', 'manual');
    if (box.matches(':popover-open')) box.hidePopover();
    box.showPopover();
  }
  setTimeout(() => el.remove(), undo ? 5000 : 6000);
}

/** Run a change; on failure say why. Either way, redraw from the server's state. */
export async function act(work) {
  let result;
  try {
    result = await work();
  } catch (err) {
    problems.unshift({ at: new Date().toISOString(), message: err.message, detail: '' });
    problems.length = Math.min(problems.length, 30);
    toast(err.message, 'alert');
  }
  await refresh(true);
  return result;
}

// ------------------------------------------------------------------ refresh and render

const renderers = [];
/** Register a function that redraws part of the page. Called with `force` after every refresh. */
export const onRender = (fn) => renderers.push(fn);
export function render(force = false) {
  // One part failing to draw never stops the others.
  for (const fn of renderers) {
    try {
      fn(force);
    } catch (err) {
      reportProblem('Part of the page could not be drawn. If it looks wrong, reload with F5.', err?.stack ?? err);
    }
  }
}

const loaders = [];
/** Register extra data to fetch on every refresh, e.g. the open card's history. */
export const onLoad = (fn) => loaders.push(fn);

let refreshing = null;
export async function refresh(force = false) {
  // One request at a time; a forced refresh waits for the running one, then runs again.
  if (refreshing) {
    await refreshing;
    if (!force) return;
  }
  refreshing = (async () => {
    try {
      const [jobs, meta, members, notes] = await Promise.all([api('/api/jobs'), api('/api/boards'), api('/api/team'), api('/api/notifications')]);
      S.jobs = jobs;
      S.boards = meta.boards;
      S.meta = meta;
      S.members = members;
      S.notes = notes;
      await Promise.all(loaders.map((fn) => Promise.resolve().then(fn).catch((err) => console.error(err))));
      S.online = true;
    } catch {
      S.online = false;
    }
  })();
  await refreshing;
  refreshing = null;
  // A board that was closed or deleted elsewhere: fall back to the boards page.
  const b = boardById(S.boardId);
  if (S.view === 'board' && S.online && (!b || b.closed || b.inbox)) goTo('home');
  render(force);
}

// ------------------------------------------------------------------ lookups

export const byId = (id) => S.jobs.find((job) => job.id === id);
export const boardById = (id) => S.boards.find((b) => b.id === id);
export const boardOfList = (listId) => S.boards.find((b) => b.lists.some((list) => list.id === listId));
export const listById = (id) => boardOfList(id)?.lists.find((list) => list.id === id);
export const boardOfJob = (job) => boardOfList(job.listId);
export const memberById = (id) => S.members.find((m) => m.id === id);
export const currentBoard = () => boardById(S.boardId) ?? boardById(S.meta.builder);
export const inboxBoard = () => boardById(S.meta.inbox);
export const openBoards = () => S.boards.filter((b) => !b.closed && !b.inbox);
export const labelText = (label) => label.name || `${COLOR_NAMES[label.color]} label`;
export const labelsOf = (job) => (boardOfJob(job)?.labels ?? []).filter((label) => job.labels?.includes(label.id));
/** Open cards in a list, in order. */
export const cardsIn = (listId) => S.jobs.filter((job) => job.listId === listId && !job.archived).sort((a, b) => a.order - b.order);
/** People who can be put on a card: the board's members, or the whole team if none are set. */
export const boardPeople = (board) => (board?.members?.length ? board.members.map(memberById).filter(Boolean) : S.members);

// ------------------------------------------------------------------ dates

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => isoDay(new Date());
export function addDaysISO(iso, days) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return isoDay(d);
}
export const fmtDay = (iso, opts = { day: 'numeric', month: 'short' }) => new Date(`${iso}T00:00:00`).toLocaleDateString([], opts);
export const stamp = (iso) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const DAY = 864e5;

/** Days from today to the due date (negative when past), or null. */
export function dueDays(job) {
  if (!job.due) return null;
  const today = new Date(`${todayISO()}T00:00:00`);
  return Math.round((new Date(`${job.due}T00:00:00`) - today) / DAY);
}

/** How a due date should look: { cls: '' | 'warn' | 'alert' | 'ok', text, say }. */
export function dueInfo(job) {
  const days = dueDays(job);
  if (days === null) return null;
  const date = fmtDay(job.due);
  const text = job.dueTime ? `${date}, ${job.dueTime}` : date;
  if (job.complete || job.status === 'done') return { cls: 'ok', text, say: `Complete, was due ${text}` };
  const now = new Date();
  const overdue = days < 0 || (days === 0 && job.dueTime && job.dueTime < `${pad(now.getHours())}:${pad(now.getMinutes())}`);
  if (overdue) return { cls: 'alert', text, say: days < 0 ? `Overdue by ${plural(-days, 'day')}` : 'Overdue' };
  if (days === 0) return { cls: 'warn', text, say: 'Due today' };
  if (days === 1) return { cls: 'warn', text, say: 'Due tomorrow' };
  return { cls: '', text, say: `Due ${text}` };
}

// ------------------------------------------------------------------ filter

export const filterCount = () => (S.filter.keyword ? 1 : 0) + S.filter.labels.length + S.filter.members.length + S.filter.due.length + (S.filter.status ? 1 : 0);

/** Whether a card passes the search box and the board filter. Groups combine with AND, choices in a group with OR. */
export function matchesFilter(job) {
  const words = `${S.query} ${S.filter.keyword}`.trim().toLowerCase();
  if (words) {
    const text = [
      job.brief.businessName, job.brief.niche, job.brief.location, job.description,
      ...labelsOf(job).map(labelText), ...(job.assignees ?? []).map((id) => memberById(id)?.name ?? ''),
    ].join(' ').toLowerCase();
    if (!words.split(/\s+/).every((word) => text.includes(word))) return false;
  }
  const f = S.filter;
  if (f.labels.length && !f.labels.some((id) => (id === 'none' ? !job.labels?.length : job.labels?.includes(id)))) return false;
  if (f.members.length) {
    const people = job.assignees ?? [];
    if (!f.members.some((id) => (id === 'none' ? people.length === 0 : people.includes(id)))) return false;
  }
  if (f.status === 'complete' && !job.complete) return false;
  if (f.status === 'incomplete' && job.complete) return false;
  if (f.due.length) {
    const days = dueDays(job);
    const ok = f.due.some((rule) => {
      if (rule === 'none') return days === null;
      if (days === null || job.complete) return false;
      if (rule === 'overdue') return days < 0;
      return days >= 0 && days <= { day: 1, week: 7, month: 31 }[rule];
    });
    if (!ok) return false;
  }
  return true;
}

// ------------------------------------------------------------------ navigation

/** Go to the boards page ('home') or a board ('board'). Clears the filter. */
export function goTo(view, boardId = S.boardId, homeTab = null) {
  S.view = view;
  if (boardId) S.boardId = boardId;
  if (homeTab) S.homeTab = homeTab;
  store.set('board.view', S.view);
  store.set('board.current', S.boardId);
  store.set('board.homeTab', S.homeTab);
  if (view === 'board') {
    const recent = store.get('board.recent', []).filter((id) => id !== S.boardId);
    store.set('board.recent', [S.boardId, ...recent].slice(0, 8));
  }
  S.filter = emptyFilter();
  render(true);
}

export function setBoardView(v) {
  S.boardView = v;
  store.set('board.boardView', v);
  render(true);
}

export function togglePanel(name, open = !S.panels[name]) {
  S.panels = { ...S.panels, [name]: open };
  store.set('board.panels', S.panels);
  render(true);
}

/**
 * Entry points one module offers to the others, filled in by each module's init():
 *  openDrawer(view)  board menu drawer: 'menu' | 'about' | 'activity' | 'archived' | 'background' | 'labels' | 'automation' | 'copy'  (drawer.js)
 *  openFilter()      the filter drawer  (drawer.js)
 *  openShare()       the Share board dialog  (drawer.js)
 *  openBriefForm(job | null)   the client details form  (website.js)
 *  switchBoards(anchor)        the Switch boards popover  (panels.js)
 *  openChat()                  the phone app's Claude chat  (chat.js)
 */
export const hooks = {
  openDrawer: () => {},
  openFilter: () => {},
  openShare: () => {},
  openBriefForm: () => {},
  switchBoards: () => {},
  openChat: () => {},
};

/** Card opening is provided by the card module; others call openCard(). */
let cardOpener = () => {};
export const setCardOpener = (fn) => { cardOpener = fn; };
export const openCard = (id, focus = null) => cardOpener(id, focus);

// ------------------------------------------------------------------ dragging between areas

/**
 * Cards can be dragged between the board, the Inbox and the Planner. Each area calls
 * startCardDrag on dragstart; areas that accept a drop read draggingCard().
 */
let dragged = null;
export const startCardDrag = (event, jobId) => {
  dragged = jobId;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/x-card', jobId);
  event.dataTransfer.setData('text/plain', jobId);
};
export const draggingCard = () => dragged;
export const endCardDrag = () => { dragged = null; };

// ------------------------------------------------------------------ last line of defence

window.addEventListener('error', (event) => {
  // Errors from a picture or file that failed to load are not program errors.
  if (!event.error) return;
  reportProblem('Something unexpected went wrong. Your last change may not have saved.', event.error.stack ?? event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  const message = event.reason?.message ?? String(event.reason);
  reportProblem(message.startsWith('Cannot reach') || message.startsWith('The tool') ? message : 'Something unexpected went wrong. Your last change may not have saved.', event.reason?.stack ?? message);
});
