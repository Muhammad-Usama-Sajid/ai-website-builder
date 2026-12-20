import path from 'node:path';
import { LABEL_COLORS, STATUS_ROLE, boardOfList, getList, place, roleList } from './lists.js';
import { kindOf } from './latest-method.js';
import { createJob, getJob, listJobs, readArtifact, saveJob } from './store.js';
import { notify } from './team.js';
import { HttpError, newId } from './util.js';
import { queueOwnerComment } from './owner-comments.js';
import { approveDelivery, approveHomeBuild } from './delivery-approval.js';
import { assertNoBanned } from '../squarespace/hard-rules.mjs';
import { roomForComment, COMMENT_LIMIT } from './comment-archive.js';
import { DATA } from './util.js';
// The old slow method (approveJob, startGenerating, the pipeline queue) was moved to archive/old-slow-method/
// (owner, 28 Nov 2026: "completely remove the old slow method"). See archive/old-slow-method/README.md.

/** The checklist every approved site gets, so the Squarespace build can be ticked off. */
const BUILD_STEPS = [
  'Duplicate the master template',
  'Enter the palette in Site Styles',
  'Set the heading and body fonts',
  'Fill the Home page',
  'Fill the About page',
  'Fill the Services page',
  'Fill the Contact page and form',
  'Add the photos',
  'Set SEO titles and descriptions',
  'Check on a phone and test the form',
];
export const REMINDERS = [-1, 0, 5, 10, 15, 60, 120, 1440, 2880];
export const REPEATS = ['', 'daily', 'weekly', 'monthly'];

/** Bring a card saved by an older version up to the current shape. */
export function upgradeCard(job) {
  job.description ??= '';
  job.archived ??= false;
  job.complete ??= false;
  job.start ??= '';
  job.dueTime ??= '';
  job.reminder ??= -1;
  job.recurring ??= '';
  job.remindedFor ??= '';
  job.cover ??= null;
  job.attachments ??= [];
  job.watching ??= false;
  job.isTemplate ??= false;
  // Every card has a kind (owner, 28 Nov 2026); the migration (scripts/set-card-kinds.mjs) writes it to the file.
  job.kind ??= kindOf(job);
  if (!job.checklists) {
    job.checklists = [];
    const old = job.checklist ?? {};
    if (job.status === 'building' || job.status === 'done' || Object.keys(old).length) {
      const keys = ['duplicate', 'colours', 'fonts', 'home', 'about', 'services', 'contact', 'images', 'seo', 'check'];
      addBuildChecklist(job);
      job.checklists[0].items.forEach((item, i) => { item.done = Boolean(old[keys[i]]); });
    }
  }
  delete job.checklist;
  if (!job.listId || !getList(job.listId)) job.listId = roleList(STATUS_ROLE[job.status])?.id ?? 'new';
  return job;
}

function addBuildChecklist(job) {
  if (job.checklists.some((list) => list.kind === 'build')) return;
  job.checklists.unshift({
    id: newId(),
    kind: 'build',
    title: 'Build in Squarespace',
    items: BUILD_STEPS.map((text) => ({ id: newId(), text, done: false })),
  });
}

// ------------------------------------------------------------------ automation

const addDays = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * Run the board's rules for a card that was just added to, or moved into, `listId`.
 * Rules never trigger further rules, so two rules can never loop.
 */
export function runRules(job, trigger) {
  const board = boardOfList(job.listId);
  if (!board?.rules?.length) return;
  const listId = job.listId;
  const done = [];
  for (const rule of board.rules) {
    if (!rule.enabled || rule.trigger !== trigger || rule.listId !== listId) continue;
    switch (rule.action) {
      case 'complete':
        job.complete = true;
        done.push('marked it complete');
        break;
      case 'uncomplete':
        job.complete = false;
        done.push('marked it not complete');
        break;
      case 'label':
        if (!job.labels.includes(rule.value)) job.labels = board.labels.filter((l) => l.id === rule.value || job.labels.includes(l.id)).map((l) => l.id);
        done.push('added a label');
        break;
      case 'member':
        if (!job.assignees.includes(rule.value)) job.assignees.push(rule.value);
        done.push('added a member');
        break;
      case 'unassign':
        job.assignees = [];
        done.push('removed all members');
        break;
      case 'due':
        job.due = addDays(rule.value);
        job.complete = false;
        done.push(rule.value === 0 ? 'set it due today' : `set it due in ${rule.value} day${rule.value === 1 ? '' : 's'}`);
        break;
      case 'cover':
        job.cover = { color: rule.value };
        done.push('set a cover colour');
        break;
      case 'checklist': {
        const [title, ...items] = rule.value.split('\n').map((s) => s.trim()).filter(Boolean);
        if (job.checklists.length < 20) {
          job.checklists.push({ id: newId(), title: (items.length ? title : 'Checklist').slice(0, 80), items: (items.length ? items : [title]).slice(0, 100).map((text) => ({ id: newId(), text: text.slice(0, 300), done: false })) });
        }
        done.push('added a checklist');
        break;
      }
      case 'comment':
        if (job.comments.length < COMMENT_LIMIT) job.comments.push({ id: newId(), at: new Date().toISOString(), text: rule.value, auto: true });
        done.push('posted a comment');
        break;
      case 'archive':
        job.archived = true;
        done.push('archived it');
        break;
      case 'move':
        if (getList(rule.value)) {
          place(job, rule.value);
          done.push(`moved it to ${getList(rule.value).title}`);
        }
        break;
      default:
    }
  }
  if (done.length) {
    saveJob(job);
    notify('moved', job, `Automation ${done.join(', ')}`);
  }
}

// ------------------------------------------------------------------ website status

/** Change the website status, and move the card to the list that goes with it. */
function setStatus(job, status, message) {
  job.status = status;
  const list = roleList(STATUS_ROLE[status]);
  if (list) place(job, list.id, null, { top: true });
  else saveJob(job);
  notify('moved', job, message);
  return job;
}

function requireSite(job) {
  if (!readArtifact(job.id, 'spec')) throw new HttpError(404, 'This client has not been generated yet');
}

export function reopenJob(job) {
  requireSite(job);
  if (job.status !== 'building' && job.status !== 'done') throw new HttpError(409, 'Only an approved or delivered site can go back to review');
  return setStatus(job, 'review', 'Site sent back to review');
}

export function finishJob(job) {
  if (job.status !== 'building') throw new HttpError(409, 'Only a site that is being built can be marked delivered');
  return setStatus(job, 'done', 'Site marked as delivered');
}

/**
 * What dropping a card on a list does to its website, if anything. Cards can go
 * in any list; only these moves carry a meaning. The board shows the same hints.
 * Dropping on Generating or Building never starts the old method any more (owner, 28 Nov 2026): the card just moves.
 */
export function dropEffect(job, list) {
  switch (list.role) {
    case 'generating':
      return null;
    case 'building':
      return job.status === 'done' ? 'rebuild' : null;
    case 'done':
      return job.status === 'building' ? 'finish' : null;
    case 'review':
      return job.status === 'building' || job.status === 'done' ? 'reopen' : null;
    default:
      return null;
  }
}

/** Move a card to a list, before another card or last, running whatever that move means. */
export function moveJob(job, listId, beforeId) {
  const list = getList(listId);
  if (!list) throw new HttpError(400, 'Unknown list');
  const moved = list.id !== job.listId;
  if (moved) {
    const from = getList(job.listId);
    const effect = dropEffect(job, list);
    if (effect === 'rebuild') job.status = 'building';
    else if (effect === 'finish') job.status = 'done';
    else if (effect === 'reopen') job.status = 'review';
    // Labels belong to a board, so a card moved to another board keeps only the ones that exist there.
    const target = boardOfList(list.id);
    if (target !== boardOfList(job.listId)) job.labels = job.labels.filter((id) => target.labels.some((label) => label.id === id));
    notify('moved', job, `Moved from ${from?.title ?? 'another list'} to ${list.title}`);
    // The owner's own move to Done approves a delivery that waits for him (1 Dec 2026, delivery-approval.js).
    if (list.role === 'done') approveDelivery(job);
    // ... and his move back to Building approves a built Home page that waits for him (the other pages follow).
    if (list.role === 'building') approveHomeBuild(job);
  }
  place(job, list.id, beforeId);
  if (moved) runRules(job, 'moved');
  return job;
}

/**
 * A copy of a card's own content (never its website). Options: where it goes,
 * its title, and which parts to keep. Used for Copy card, templates and copying lists or boards.
 */
export function copyJob(job, { listId = null, title = null, keep = {}, asTemplate = false, labelMap = null, quiet = false, top = false } = {}) {
  const keepAll = { checklists: true, labels: true, members: true, dates: true, attachments: false, comments: false, ...keep };
  const name = (title ?? (asTemplate || job.isTemplate ? job.brief.businessName : `${job.brief.businessName} (copy)`)).slice(0, 120);
  const copy = createJob({ ...job.brief, businessName: name });
  copy.description = job.description;
  copy.cover = job.cover?.color ? { color: job.cover.color } : null;
  copy.isTemplate = asTemplate;
  if (keepAll.labels) copy.labels = labelMap ? job.labels.map((id) => labelMap.get(id)).filter(Boolean) : [...job.labels];
  if (keepAll.members) copy.assignees = [...job.assignees];
  if (keepAll.dates) {
    copy.due = job.due;
    copy.dueTime = job.dueTime;
    copy.start = job.start;
    copy.reminder = job.reminder;
    copy.recurring = job.recurring;
  }
  if (keepAll.checklists) {
    copy.checklists = job.checklists
      .filter((list) => list.kind !== 'build')
      .map((list) => ({ id: newId(), title: list.title, items: list.items.map((item) => ({ id: newId(), text: item.text, done: false })) }));
  }
  if (keepAll.attachments) copy.attachments = job.attachments.filter((a) => a.kind === 'link').map((a) => ({ ...a, id: newId() }));
  const target = listId && getList(listId) ? listId : getList(job.listId) ? job.listId : roleList('new').id;
  if (!labelMap && boardOfList(target) !== boardOfList(job.listId)) {
    const labels = boardOfList(target).labels;
    copy.labels = copy.labels.filter((id) => labels.some((l) => l.id === id));
  }
  // Right after the original when it stays in the same list.
  const siblings = listJobs().filter((c) => c.listId === target && !c.archived && c.id !== copy.id);
  const after = target === job.listId ? siblings[siblings.findIndex((c) => c.id === job.id) + 1]?.id ?? null : null;
  place(copy, target, after, { top });
  if (!quiet) notify('moved', copy, job.isTemplate && !asTemplate ? `Created from the template "${job.brief.businessName}"` : `Copied from "${job.brief.businessName}"`);
  if (!asTemplate) runRules(copy, 'added');
  return copy;
}

/** Mark a card complete. A repeating card moves its dates on instead and stays open. */
export function setComplete(job, complete) {
  job.complete = Boolean(complete);
  if (job.complete && job.recurring && job.due) {
    const shift = (date) => {
      if (!date) return date;
      const d = new Date(`${date}T00:00:00`);
      if (job.recurring === 'daily') d.setDate(d.getDate() + 1);
      if (job.recurring === 'weekly') d.setDate(d.getDate() + 7);
      if (job.recurring === 'monthly') d.setMonth(d.getMonth() + 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    job.due = shift(job.due);
    job.start = shift(job.start);
    job.complete = false;
    job.remindedFor = '';
    for (const list of job.checklists) for (const item of list.items) item.done = false;
    notify('moved', job, `Done for now. It repeats ${job.recurring}: next due ${job.due}`);
    return;
  }
  notify('moved', job, job.complete ? 'Marked complete' : 'Marked not complete');
}

// ------------------------------------------------------------------ comments

export function addComment(job, text, { byOwner = false, queue = queueOwnerComment } = {}) {
  const body = String(text ?? '').trim();
  if (!body) throw new HttpError(400, 'Write the comment first');
  if (body.length > 100000) throw new HttpError(400, 'That comment is too long (100,000 characters at most)');
  // a full card moves its old routine tool lines to the archive first; the OWNER is never refused (server/comment-archive.js)
  if (!roomForComment(job, { byOwner, dir: path.join(DATA, 'clients', job.id) })) throw new HttpError(409, `This card has ${COMMENT_LIMIT} comments and none could be archived (node server/comment-archive.js ${job.id})`);
  // W6 hard rule: the tool never writes the banned name on the board (the owner's own words are his)
  if (!byOwner) { try { assertNoBanned(body, 'the board comment'); } catch (e) { throw new HttpError(400, e.message); } }
  // the owner's own comment from the board carries by "owner" + from "board": the ONLY place that sets them (real
  // approvals, work order 3 W2 F: an "OK ..." counts only from such a comment; test/approvals.test.js)
  const comment = { id: newId(), at: new Date().toISOString(), text: body, ...(byOwner ? { by: 'owner', from: 'board' } : {}) };
  job.comments.push(comment);
  notify('comment', job, `New comment: ${body.length > 90 ? `${body.slice(0, 90)}...` : body}`);
  const saved = saveJob(job);
  // the owner's own comment is answered at once by the reply worker (owner, 30 Nov 2026; server/owner-comments.js)
  if (byOwner) queue(job, comment);
  return saved;
}

export function editComment(job, commentId, text) {
  const comment = job.comments.find((c) => c.id === commentId);
  if (!comment) throw new HttpError(404, 'Comment not found');
  const body = String(text ?? '').trim();
  if (!body) throw new HttpError(400, 'A comment cannot be empty');
  if (body.length > 100000) throw new HttpError(400, 'That comment is too long (100,000 characters at most)');
  comment.text = body;
  comment.editedAt = new Date().toISOString();
  return saveJob(job);
}

export const REACTIONS = ['👍', '❤️', '🎉', '😄', '👀', '✅'];

/** Toggle one reaction on a comment. */
export function reactComment(job, commentId, emoji) {
  const comment = job.comments.find((c) => c.id === commentId);
  if (!comment) throw new HttpError(404, 'Comment not found');
  if (!REACTIONS.includes(emoji)) throw new HttpError(400, 'Unknown reaction');
  comment.reactions = (comment.reactions ?? []).includes(emoji) ? comment.reactions.filter((r) => r !== emoji) : [...(comment.reactions ?? []), emoji];
  return saveJob(job);
}

export function removeComment(job, commentId) {
  const before = job.comments.length;
  job.comments = job.comments.filter((comment) => comment.id !== commentId);
  if (job.comments.length === before) throw new HttpError(404, 'Comment not found');
  return saveJob(job);
}

// ------------------------------------------------------------------ card fields

export function setTitle(job, value) {
  const title = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!title) throw new HttpError(400, 'A card needs a title');
  if (title.length > 120) throw new HttpError(400, 'That title is too long (120 characters at most)');
  job.brief.businessName = title;
}

export function setDescription(job, value) {
  const text = String(value ?? '').replace(/\r/g, '').trim();
  if (text.length > 500000) throw new HttpError(400, 'That description is too long (500,000 characters at most)');
  job.description = text;
}

function cleanDate(value, what) {
  const date = String(value ?? '').trim();
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, `The ${what} date is not a valid date`);
  return date;
}

export function setDates(job, body) {
  if (body.due !== undefined) job.due = cleanDate(body.due, 'due');
  if (body.start !== undefined) job.start = cleanDate(body.start, 'start');
  if (body.dueTime !== undefined) {
    const time = String(body.dueTime ?? '').trim();
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new HttpError(400, 'The due time is not a valid time');
    job.dueTime = time;
  }
  if (body.reminder !== undefined) {
    const minutes = Number(body.reminder);
    if (!REMINDERS.includes(minutes)) throw new HttpError(400, 'Unknown reminder');
    job.reminder = minutes;
  }
  if (body.recurring !== undefined) {
    if (!REPEATS.includes(body.recurring)) throw new HttpError(400, 'Unknown repeat');
    job.recurring = body.recurring;
  }
  if (job.start && job.due && job.start > job.due) throw new HttpError(400, 'The start date is after the due date');
  job.remindedFor = ''; // a changed date earns a fresh reminder
}

/** A card can carry any labels of the board it is on, kept in the board's own order. */
export function setLabels(job, labels) {
  const available = boardOfList(job.listId)?.labels ?? [];
  if (!Array.isArray(labels) || labels.some((id) => !available.some((label) => label.id === id))) throw new HttpError(400, 'Unknown label');
  job.labels = available.filter((label) => labels.includes(label.id)).map((label) => label.id);
}

export function setCover(job, cover) {
  if (cover === null) {
    job.cover = null;
    return;
  }
  if (cover?.color && LABEL_COLORS.includes(cover.color)) {
    job.cover = { color: cover.color };
    return;
  }
  const attachment = job.attachments.find((a) => a.id === cover?.attachmentId);
  if (attachment && attachment.kind === 'file' && /^image\//.test(attachment.type)) {
    job.cover = { attachmentId: attachment.id };
    return;
  }
  throw new HttpError(400, 'Choose a colour or an image attachment for the cover');
}

/** Replace a card's checklists with the given ones, cleaned. New lists and items get ids here. */
export function setChecklists(job, input) {
  if (!Array.isArray(input) || input.length > 20) throw new HttpError(400, 'A card can have up to 20 checklists');
  job.checklists = input.map((list) => {
    const title = String(list?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!title) throw new HttpError(400, 'A checklist needs a title');
    const items = Array.isArray(list.items) ? list.items : [];
    if (items.length > 100) throw new HttpError(400, 'A checklist can have up to 100 items');
    return {
      id: /^[a-z0-9]{6,20}$/.test(list.id ?? '') ? list.id : newId(),
      ...(list.kind === 'build' ? { kind: 'build' } : {}),
      title,
      items: items.map((item) => {
        const text = String(item?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
        if (!text) throw new HttpError(400, 'A checklist item cannot be empty');
        return { id: /^[a-z0-9]{6,20}$/.test(item.id ?? '') ? item.id : newId(), text, done: Boolean(item.done) };
      }),
    };
  });
}

export function setArchived(job, archived) {
  if (job.status === 'generating' || job.status === 'queued') throw new HttpError(409, 'Wait until the site has finished generating');
  job.archived = Boolean(archived);
  notify('moved', job, job.archived ? 'Archived' : 'Sent back to the board');
}

// ------------------------------------------------------------------ reminders

/** When a card's reminder is due, as a time in ms, or null. Untimed due dates count as 9:00. */
function reminderAt(job) {
  if (!job.due || job.reminder < 0 || job.complete || job.archived) return null;
  const due = new Date(`${job.due}T${job.dueTime || '09:00'}:00`);
  return due.getTime() - job.reminder * 60000;
}

/** Notify once for each card whose reminder time has passed. Runs every minute. */
export function sendReminders(now = Date.now()) {
  for (const job of listJobs()) {
    const at = reminderAt(job);
    if (at === null || at > now) continue;
    const key = `${job.due}T${job.dueTime}/${job.reminder}`;
    if (job.remindedFor === key) continue;
    job.remindedFor = key;
    saveJob(job);
    const when = job.dueTime ? `${job.due} at ${job.dueTime}` : job.due;
    notify('reminder', job, job.reminder === 0 ? `Due now (${when})` : `Due soon: ${when}`);
  }
}

export const cardById = (id) => getJob(id);
