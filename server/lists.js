import path from 'node:path';
import { listJobs, saveJob } from './store.js';
import { DATA, HttpError, newId, readJson, writeJson } from './util.js';

const FILE = path.join(DATA, 'board.json');

/** The board the website builder works on. Its five starting lists have roles the builder uses. */
export const BUILDER_BOARD = 'clients';
/** A personal holding board with one list, shown as the Inbox panel rather than on the boards page. */
export const INBOX_BOARD = 'inbox';
export const INBOX_LIST = 'inbox-list';
export const LABEL_COLORS = ['green', 'yellow', 'orange', 'red', 'purple', 'blue', 'sky', 'lime', 'pink', 'grey'];
export const BACKGROUNDS = ['ocean', 'forest', 'sunset', 'plum', 'slate', 'rose', 'dusk', 'meadow', 'image'];
export const RULE_TRIGGERS = ['added', 'moved'];
export const RULE_ACTIONS = ['complete', 'uncomplete', 'label', 'member', 'unassign', 'due', 'checklist', 'comment', 'move', 'archive', 'cover'];

const ROLE_LISTS = [
  { id: 'new', title: 'New', role: 'new' },
  { id: 'generating', title: 'Generating', role: 'generating' },
  { id: 'review', title: 'Review', role: 'review' },
  { id: 'building', title: 'Building', role: 'building' },
  { id: 'done', title: 'Done', role: 'done' },
];
/** The labels the first version shipped with; their ids are already on existing cards. */
const FIRST_LABELS = [
  { id: 'urgent', name: 'Urgent', color: 'red' },
  { id: 'waiting', name: 'Waiting on client', color: 'orange' },
  { id: 'revision', name: 'Revision', color: 'purple' },
  { id: 'deposit', name: 'Deposit paid', color: 'blue' },
  { id: 'paid', name: 'Paid in full', color: 'green' },
  { id: 'priority', name: 'Priority client', color: 'sky' },
];

/** Which role list a card's website status belongs to. */
export const STATUS_ROLE = {
  new: 'new',
  queued: 'generating',
  generating: 'generating',
  attention: 'generating',
  review: 'review',
  building: 'building',
  done: 'done',
};

/** Fill in fields added after a board was first saved. */
function upgradeBoard(board) {
  board.description ??= '';
  board.members ??= [];
  board.watching ??= false;
  board.isTemplate ??= false;
  board.rules ??= [];
  board.labels ??= [];
  for (const list of board.lists) {
    list.archived ??= false;
    list.color ??= '';
    list.collapsed ??= false;
    list.role ??= null;
  }
  return board;
}

function inboxBoard() {
  return {
    id: INBOX_BOARD,
    title: 'Inbox',
    inbox: true,
    background: 'slate',
    starred: false,
    closed: false,
    createdAt: new Date().toISOString(),
    lists: [{ id: INBOX_LIST, title: 'Inbox', role: null }],
    labels: [],
  };
}

function load() {
  const saved = readJson(FILE, null);
  const loaded = saved?.boards ?? [
    // First run, or a file from before there were several boards (it held only lists).
    {
      id: BUILDER_BOARD,
      title: 'Clients',
      background: 'ocean',
      starred: true,
      closed: false,
      createdAt: new Date().toISOString(),
      lists: (saved?.lists ?? ROLE_LISTS).map((list) => ({ ...list })),
      labels: FIRST_LABELS.map((label) => ({ ...label })),
    },
  ];
  if (!loaded.some((board) => board.id === INBOX_BOARD)) loaded.push(inboxBoard());
  return loaded.map(upgradeBoard);
}

let boards = load();
const persist = () => writeJson(FILE, { boards });
persist();

// ------------------------------------------------------------------ lookups

export const listBoards = () => boards;
export const getBoard = (id) => boards.find((board) => board.id === id) ?? null;
export const boardOfList = (listId) => boards.find((board) => board.lists.some((list) => list.id === listId)) ?? null;
export const getList = (id) => boardOfList(id)?.lists.find((list) => list.id === id) ?? null;
export const roleList = (role) => getBoard(BUILDER_BOARD)?.lists.find((list) => list.role === role) ?? null;
export const boardOfLabel = (labelId) => boards.find((board) => board.labels.some((label) => label.id === labelId)) ?? null;
export const boardCards = (board) => listJobs().filter((job) => board.lists.some((list) => list.id === job.listId));

export function requireBoard(id) {
  const board = getBoard(id);
  if (!board) throw new HttpError(404, 'Board not found');
  return board;
}

export function requireList(id) {
  const list = getList(id);
  if (!list) throw new HttpError(404, 'List not found');
  return list;
}

function cleanTitle(input, what, max = 60) {
  const title = String(input ?? '').replace(/\s+/g, ' ').trim();
  if (!title) throw new HttpError(400, `A ${what} needs a name`);
  if (title.length > max) throw new HttpError(400, `That ${what} name is too long (${max} characters at most)`);
  return title;
}

const isProtected = (board) => board.id === BUILDER_BOARD || board.id === INBOX_BOARD;

// ------------------------------------------------------------------ boards

function newBoard({ title, background, lists, labels }) {
  return upgradeBoard({
    id: newId(),
    title: cleanTitle(title, 'board'),
    background: BACKGROUNDS.includes(background) && background !== 'image' ? background : 'ocean',
    starred: false,
    closed: false,
    createdAt: new Date().toISOString(),
    lists: (lists ?? ['To do', 'Doing', 'Done']).map((name) => ({ id: newId(), title: name, role: null })),
    labels: labels ?? LABEL_COLORS.slice(0, 6).map((color) => ({ id: newId(), name: '', color })),
  });
}

export function addBoard({ title, background, lists, labels }) {
  if (boards.length >= 60) throw new HttpError(409, 'You have reached the limit of 60 boards');
  const board = newBoard({ title, background, lists, labels });
  boards = [...boards, board];
  persist();
  return board;
}

export function updateBoard(id, changes, { memberIds = [] } = {}) {
  const board = requireBoard(id);
  if (board.id === INBOX_BOARD && Object.keys(changes).some((key) => key !== 'description')) {
    throw new HttpError(409, 'The Inbox cannot be changed this way');
  }
  if (changes.title !== undefined) board.title = cleanTitle(changes.title, 'board');
  if (changes.background !== undefined) {
    if (!BACKGROUNDS.includes(changes.background)) throw new HttpError(400, 'Unknown background');
    if (changes.background === 'image' && !board.backgroundImage) throw new HttpError(400, 'Upload a photo first');
    board.background = changes.background;
  }
  if (changes.description !== undefined) {
    const text = String(changes.description).replace(/\r/g, '').trim();
    if (text.length > 100000) throw new HttpError(400, 'That description is too long (100,000 characters at most)');
    board.description = text;
  }
  if (changes.members !== undefined) {
    if (!Array.isArray(changes.members) || changes.members.some((m) => !memberIds.includes(m))) throw new HttpError(400, 'Unknown team member');
    board.members = memberIds.filter((m) => changes.members.includes(m));
  }
  if (changes.starred !== undefined) board.starred = Boolean(changes.starred);
  if (changes.watching !== undefined) board.watching = Boolean(changes.watching);
  if (changes.isTemplate !== undefined) board.isTemplate = Boolean(changes.isTemplate);
  if (changes.closed !== undefined) {
    if (isProtected(board) && changes.closed) throw new HttpError(409, 'This board cannot be closed');
    board.closed = Boolean(changes.closed);
  }
  persist();
  return board;
}

export function setBoardImage(id, fileName) {
  const board = requireBoard(id);
  board.backgroundImage = fileName;
  board.background = 'image';
  persist();
  return board;
}

/** Remove a board for good. The caller deletes its cards first. */
export function removeBoard(id) {
  const board = requireBoard(id);
  if (isProtected(board)) throw new HttpError(409, 'This board cannot be deleted');
  if (!board.closed) throw new HttpError(409, 'Close the board first, then delete it');
  boards = boards.filter((other) => other.id !== id);
  persist();
  return board;
}

/**
 * A new board with the same lists, labels and rules. Returns the board and the
 * old-to-new id maps, so the caller can copy cards across.
 */
export function copyBoardShape(id, title) {
  const source = requireBoard(id);
  const listMap = new Map(source.lists.filter((l) => !l.archived).map((l) => [l.id, newId()]));
  const labelMap = new Map(source.labels.map((l) => [l.id, newId()]));
  const board = newBoard({
    title: title || `${source.title} (copy)`.slice(0, 60),
    background: source.background === 'image' ? 'ocean' : source.background,
    lists: [],
    labels: source.labels.map((l) => ({ ...l, id: labelMap.get(l.id) })),
  });
  board.lists = source.lists
    .filter((l) => !l.archived)
    .map((l) => ({ id: listMap.get(l.id), title: l.title, role: null, archived: false, color: l.color, collapsed: false }));
  board.description = source.description;
  board.rules = source.rules
    .filter((r) => listMap.has(r.listId) && (r.action !== 'move' || listMap.has(r.value)))
    .map((r) => ({
      ...r,
      id: newId(),
      listId: listMap.get(r.listId),
      value: r.action === 'move' ? listMap.get(r.value) : r.action === 'label' ? labelMap.get(r.value) ?? r.value : r.value,
    }));
  if (boards.length >= 60) throw new HttpError(409, 'You have reached the limit of 60 boards');
  boards = [...boards, board];
  persist();
  return { board, listMap, labelMap };
}

// ------------------------------------------------------------------ lists

export function addList(boardId, title, { after = null } = {}) {
  const board = requireBoard(boardId);
  if (board.id === INBOX_BOARD) throw new HttpError(409, 'The Inbox has a single list');
  if (board.lists.length >= 40) throw new HttpError(409, 'This board has reached its limit of 40 lists');
  const list = { id: newId(), title: cleanTitle(title, 'list'), role: null, archived: false, color: '', collapsed: false };
  const at = after ? board.lists.findIndex((l) => l.id === after) : -1;
  board.lists.splice(at === -1 ? board.lists.length : at + 1, 0, list);
  persist();
  return list;
}

export function updateList(id, changes) {
  const list = requireList(id);
  if (changes.title !== undefined) list.title = cleanTitle(changes.title, 'list');
  if (changes.archived !== undefined) {
    if (list.role && changes.archived) throw new HttpError(409, `The website builder uses "${list.title}", so it cannot be archived. You can rename it.`);
    if (list.id === INBOX_LIST && changes.archived) throw new HttpError(409, 'The Inbox list cannot be archived');
    list.archived = Boolean(changes.archived);
  }
  if (changes.color !== undefined) {
    if (changes.color !== '' && !LABEL_COLORS.includes(changes.color)) throw new HttpError(400, 'Unknown list colour');
    list.color = changes.color;
  }
  if (changes.collapsed !== undefined) list.collapsed = Boolean(changes.collapsed);
  persist();
  return list;
}

/** Move a list to sit before another list, on its own board or another one, or to the end. */
export function moveList(id, beforeId, boardId = null) {
  const from = boardOfList(id);
  if (!from) throw new HttpError(404, 'List not found');
  const to = boardId ? requireBoard(boardId) : from;
  const list = from.lists.find((other) => other.id === id);
  if (to !== from) {
    if (list.role) throw new HttpError(409, 'The website builder uses this list, so it stays on its board');
    if (to.id === INBOX_BOARD || from.id === INBOX_BOARD) throw new HttpError(409, 'The Inbox list cannot be moved');
    from.lists = from.lists.filter((other) => other.id !== id);
  }
  const rest = to.lists.filter((other) => other.id !== id);
  const at = beforeId ? rest.findIndex((other) => other.id === beforeId) : -1;
  rest.splice(at === -1 ? rest.length : at, 0, list);
  to.lists = rest;
  persist();
  return to.lists;
}

/** Remove a list for good. The caller deletes its cards first. */
export function removeList(id) {
  const list = requireList(id);
  if (list.role) throw new HttpError(409, `The website builder uses "${list.title}", so it cannot be deleted. You can rename it.`);
  if (list.id === INBOX_LIST) throw new HttpError(409, 'The Inbox list cannot be deleted');
  const board = boardOfList(id);
  board.lists = board.lists.filter((other) => other.id !== id);
  board.rules = board.rules.filter((r) => r.listId !== id && !(r.action === 'move' && r.value === id));
  persist();
}

// ------------------------------------------------------------------ labels

function cleanLabel({ name, color }, existing = {}) {
  const label = { ...existing };
  if (name !== undefined) label.name = String(name).replace(/\s+/g, ' ').trim().slice(0, 40);
  if (color !== undefined) {
    if (!LABEL_COLORS.includes(color)) throw new HttpError(400, 'Unknown label colour');
    label.color = color;
  }
  return label;
}

export function addLabel(boardId, input) {
  const board = requireBoard(boardId);
  if (board.labels.length >= 40) throw new HttpError(409, 'This board has reached its limit of 40 labels');
  const label = cleanLabel({ name: input?.name ?? '', color: input?.color ?? 'green' }, { id: newId() });
  board.labels.push(label);
  persist();
  return label;
}

export function updateLabel(id, input) {
  const board = boardOfLabel(id);
  if (!board) throw new HttpError(404, 'Label not found');
  const index = board.labels.findIndex((label) => label.id === id);
  board.labels[index] = cleanLabel(input ?? {}, board.labels[index]);
  persist();
  return board.labels[index];
}

/** Remove a label for good. The caller takes it off the cards that carry it. */
export function removeLabel(id) {
  const board = boardOfLabel(id);
  if (!board) throw new HttpError(404, 'Label not found');
  board.labels = board.labels.filter((label) => label.id !== id);
  board.rules = board.rules.filter((r) => !(r.action === 'label' && r.value === id));
  persist();
}

// ------------------------------------------------------------------ automation rules

/** Check a rule against its board. `memberIds` are the team's ids. */
function cleanRule(board, input, memberIds) {
  const trigger = String(input?.trigger ?? '');
  const action = String(input?.action ?? '');
  const listId = String(input?.listId ?? '');
  if (!RULE_TRIGGERS.includes(trigger)) throw new HttpError(400, 'Choose when the rule runs');
  if (!board.lists.some((l) => l.id === listId)) throw new HttpError(400, 'Choose a list on this board');
  if (!RULE_ACTIONS.includes(action)) throw new HttpError(400, 'Choose what the rule does');
  let value = input?.value ?? '';
  switch (action) {
    case 'label':
      if (!board.labels.some((l) => l.id === value)) throw new HttpError(400, 'Choose a label');
      break;
    case 'member':
      if (!memberIds.includes(value)) throw new HttpError(400, 'Choose a team member');
      break;
    case 'due': {
      const days = Number(value);
      if (!Number.isInteger(days) || days < 0 || days > 365) throw new HttpError(400, 'Days must be a whole number from 0 to 365');
      value = days;
      break;
    }
    case 'move':
      if (!board.lists.some((l) => l.id === value) || value === listId) throw new HttpError(400, 'Choose another list on this board');
      break;
    case 'cover':
      if (!LABEL_COLORS.includes(value)) throw new HttpError(400, 'Choose a cover colour');
      break;
    case 'checklist':
    case 'comment': {
      const text = String(value).replace(/\r/g, '').trim();
      if (!text) throw new HttpError(400, action === 'comment' ? 'Write the comment' : 'Write the checklist items, one per line');
      value = text.slice(0, 2000);
      break;
    }
    default:
      value = '';
  }
  return { trigger, listId, action, value };
}

export function addRule(boardId, input, memberIds) {
  const board = requireBoard(boardId);
  if (board.rules.length >= 50) throw new HttpError(409, 'This board has reached its limit of 50 rules');
  const rule = { id: newId(), enabled: true, ...cleanRule(board, input, memberIds) };
  board.rules.push(rule);
  persist();
  return rule;
}

export function updateRule(boardId, ruleId, changes) {
  const board = requireBoard(boardId);
  const rule = board.rules.find((r) => r.id === ruleId);
  if (!rule) throw new HttpError(404, 'Rule not found');
  if (changes.enabled !== undefined) rule.enabled = Boolean(changes.enabled);
  persist();
  return rule;
}

export function removeRule(boardId, ruleId) {
  const board = requireBoard(boardId);
  board.rules = board.rules.filter((r) => r.id !== ruleId);
  persist();
}

// ------------------------------------------------------------------ cards in lists

/** Put a card into a list: before another card, else first (`top`) or last. Renumbers that list. */
export function place(job, listId, beforeId = null, { top = false } = {}) {
  requireList(listId);
  const cards = listJobs().filter((card) => card.listId === listId && !card.archived && card.id !== job.id);
  let at = beforeId ? cards.findIndex((card) => card.id === beforeId) : -1;
  if (at === -1) at = top ? 0 : cards.length;
  cards.splice(at, 0, job);
  job.listId = listId;
  cards.forEach((card, index) => {
    // The placed card is always saved; its neighbours only if their position changed.
    if (card === job || card.order !== index) {
      card.order = index;
      saveJob(card);
    }
  });
  return job;
}

/** Reorder a list's cards for good by name, due date or age. */
export function sortList(listId, by) {
  requireList(listId);
  const cards = listJobs().filter((card) => card.listId === listId && !card.archived);
  const key = {
    name: (a, b) => a.brief.businessName.localeCompare(b.brief.businessName),
    due: (a, b) => (a.due || '9999').localeCompare(b.due || '9999'),
    newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
    oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
  }[by];
  if (!key) throw new HttpError(400, 'Unknown sort');
  cards.sort(key).forEach((card, index) => {
    card.order = index;
    saveJob(card);
  });
}
