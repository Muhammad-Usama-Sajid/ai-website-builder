// Trello <-> our board sync (owner, 28 Nov 2026; rule knowledge/archive/owner-rules/feedback-trello-sync.md).
// Plain code, NO AI: runs every 30 minutes (Windows Task Scheduler, scripts/trello-sync.vbs).
//   node scripts/trello-sync.mjs            one sync run (pull, then push)
//   node scripts/trello-sync.mjs --dry      show what would change, write nothing
//
// PULL (partner board -> our board):
//   - an open card in an "active" list (Urgent, Todo, In Progress, Revision, Awaiting Info) with no card on our board
//     -> a full new card (description, due date, Trello comments, files and links);
//   - a linked card with new Trello comments, new files or a list change -> the card is updated, and when the change
//     means work (a client comment, a move into Revision/Urgent/Todo) it is written to data/trello-sync/inbox.md
//     (read at the start of every Claude session) and the card gets the "Revision" label;
//   - a card is linked to an existing card of ours by its Squarespace address or Fiverr order number.
// PUSH (our board -> Trello), only when our card's list CHANGES after it was linked:
//   review -> comment "design ready"; building -> comment "work started"; done -> comment + move to
//   "Preview is Ready" (new site) or "Revisions Completed" (revision).
// MIRROR (optional, config.ownBoard): every linked card also has a copy on our own Trello board, in the list with
//   the same name, moved when the partner's card moves.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, api, comment, moveToList } from './trello.mjs';
import { hideLogins } from './hide-logins.mjs';
import { partnerPushAllowed, startedCommentFor } from '../server/delivery-approval.js';
// What on a card is new work: comments, list moves, an UPDATED DESCRIPTION ("request updated"), checklists, a card
// that came back from another board (owner, 29 Nov 2026 night).
import { ACTION_FILTER, readAction, listCameBack, isOwnAttachment, addWorkLine, reopenForWork, trelloIndex, pushesFor } from './trello-work.mjs';
// The card's KIND by itself (owner, 28 Nov 2026 night): Trello list "Revision", a revision label, or new client work on
// a finished card -> 'revision'; otherwise 'new-site'. The board's main button starts the latest method for that kind.
import { isRevisionWork, kindFromTrello, kindOf, setKind, siteFromText } from '../server/latest-method.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENTS = path.join(ROOT, 'data', 'clients');
const DIR = path.join(ROOT, 'data', 'trello-sync');
const CONFIG_FILE = path.join(DIR, 'config.json');
const STATE_FILE = path.join(DIR, 'state.json');
const INBOX = path.join(DIR, 'inbox.md');
const LOG = path.join(DIR, 'sync.log');
const DRY = process.argv.includes('--dry');
const MAX_FILE = 60 * 1024 * 1024;

const DEFAULT_CONFIG = {
  partnerBoard: '0j0iKLzH',
  activeLists: ['Urgent', 'Todo', 'In Progress', 'Revision', 'Awaiting Info'],
  workLists: ['Urgent', 'Todo', 'Revision'],
  doneListNew: 'Preview is Ready',
  doneListRevision: 'Revisions Completed',
  pushComments: {
    review: 'Design is ready and waiting for review.',
    building: 'Work started on our side.',
    done: 'Finished and checked on desktop and phone.',
  },
  ownBoard: null,
  partnerMembers: ['abdulmoiz30', 'eshaanwar'],
  // one comment on a NEW order's card, by the sync itself (owner, 1 Dec 2026); '' switches it off
  startedComment: 'Thank you, we have received this order and started work on it. If we need anything from you or the client, we will ask here.',
};

fs.mkdirSync(DIR, { recursive: true });
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fb; } };
const writeJson = (f, v) => { if (DRY) return; fs.writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 2)); fs.renameSync(`${f}.tmp`, f); };
if (!fs.existsSync(CONFIG_FILE)) writeJson(CONFIG_FILE, DEFAULT_CONFIG);
const config = { ...DEFAULT_CONFIG, ...readJson(CONFIG_FILE, {}) };
const state = readJson(STATE_FILE, { cards: {}, lastRun: null });
const now = new Date().toISOString();
const prevRun = state.lastRun; // the run before this one (state.lastRun is set to `now` at the end)
const lines = [];
const log = (s) => { lines.push(s); console.log(s); };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- our board ----------
function loadCards() {
  const out = [];
  for (const e of fs.readdirSync(CLIENTS, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const job = readJson(path.join(CLIENTS, e.name, 'job.json'), null);
    if (job?.id) out.push(job);
  }
  return out;
}
// Saves only what the sync added (comments, files, labels, the Trello link) on top of the card as it is on disk NOW,
// so a comment or list change written by a helper or the board while the sync ran is never lost.
function saveCard(job) {
  if (DRY) return;
  const f = path.join(CLIENTS, job.id, 'job.json');
  const fresh = readJson(f, null);
  let out = job;
  if (fresh?.id) {
    const merge = (a = [], b = []) => { const ids = new Set(a.map((x) => x.id)); return [...a, ...b.filter((x) => !ids.has(x.id))]; };
    out = { ...fresh, trello: job.trello,
      comments: merge(fresh.comments, job.comments).sort((x, y) => String(x.at).localeCompare(String(y.at))),
      attachments: merge(fresh.attachments, job.attachments),
      labels: [...new Set([...(fresh.labels ?? []), ...(job.labels ?? [])])] };
    // The kind and the site address only when THIS run set them (a kind changed on the board is kept otherwise).
    if (kindSet.has(job.id)) { out.kind = job.kind; out.shopify = { ...(fresh.shopify ?? {}), platform: job.shopify.platform, kind: job.shopify.kind }; }
    if (job.build?.siteUrl && !fresh.build?.siteUrl) out.build = { ...(fresh.build ?? {}), siteUrl: job.build.siteUrl };
  }
  out.updatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(out, null, 2));
  fs.renameSync(`${f}.tmp`, f);
}
const kindSet = new Set(); // cards whose kind this run set
function giveKind(job, kind) {
  if (job.kind === kind) return false;
  setKind(job, kind);
  kindSet.add(job.id);
  log(`  kind: "${job.brief?.businessName}" -> ${kind}`);
  return true;
}
const cardText = (job) => [job.description, job.brief?.notes, job.build?.siteUrl, job.brief?.businessName].join('\n');
const keysOf = (text) => ({
  hosts: new Set((String(text).match(/\b[a-z0-9]+(?:-[a-z0-9]+)*\.squarespace\.com/gi) ?? []).map((h) => h.toLowerCase())),
  orders: new Set(String(text).match(/\bFO[0-9A-F]{8,}\b/g) ?? []),
});

function blankCard(name) {
  return {
    id: newId(), createdAt: now, updatedAt: now, status: 'new', stage: null, template: 'atelier',
    brief: { businessName: name, niche: '', location: '', goal: '', services: '', audience: '', tone: '', brandColors: '',
      facts: '', referenceSites: '', notes: '', phone: '', email: '', address: '' },
    options: { draftWith: null, feedback: '' }, attention: null, log: [],
    usage: { claudeCalls: 0, claudeOutputTokens: 0, geminiCalls: 0, localCalls: 0 }, build: { siteUrl: '' },
    comments: [], description: '', checklists: [], labels: [], assignees: [], due: '', archived: false, complete: false,
    start: '', dueTime: '', reminder: -1, recurring: '', remindedFor: '', cover: null, attachments: [], watching: false,
    isTemplate: false, listId: 'new', order: 0, palette: null,
  };
}

// ---------- Trello ----------
async function boardData(board) {
  const lists = await get(`boards/${board}/lists`, { filter: 'open', fields: 'name' });
  const cards = await get(`boards/${board}/cards`, {
    filter: 'open', fields: 'name,desc,due,idList,shortLink,shortUrl,dateLastActivity,labels',
  });
  const listName = new Map(lists.map((l) => [l.id, l.name]));
  return { lists, cards: cards.map((c) => ({ ...c, list: listName.get(c.idList) ?? '?' })) };
}
const cardActions = (id) => get(`cards/${id}/actions`, {
  filter: ACTION_FILTER, limit: 200,
  memberCreator_fields: 'username',
});
const cardAttachments = (id) => get(`cards/${id}/attachments`, { fields: 'name,url,isUpload,bytes,date,mimeType,idMember' });
// Our own Trello member id: files we attach (preview videos) are not client work (1 Dec 2026, isOwnAttachment).
let ourMemberId = null;
async function ourId() {
  if (ourMemberId === null) { try { ourMemberId = (await get('members/me', { fields: 'id' }))?.id ?? ''; } catch { ourMemberId = ''; } }
  return ourMemberId;
}

async function download(att, job) {
  const secret = readJson(path.join(ROOT, 'data', 'secrets', 'trello.json'), {});
  const r = await fetch(att.url, {
    headers: { Authorization: `OAuth oauth_consumer_key="${secret.key}", oauth_token="${secret.token}"` },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const body = Buffer.from(await r.arrayBuffer());
  const id = newId();
  const name = att.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
  const stored = `${id}-${name}`;
  if (!DRY) {
    fs.mkdirSync(path.join(CLIENTS, job.id, 'files'), { recursive: true });
    fs.writeFileSync(path.join(CLIENTS, job.id, 'files', stored), body);
  }
  return { id, kind: 'file', name, type: att.mimeType || 'application/octet-stream', size: body.length, stored, addedAt: now,
    trelloId: att.id };
}

async function takeAttachments(card, job, known) {
  const added = [];
  const me = await ourId();
  for (const att of await cardAttachments(card.id)) {
    if (known.has(att.id)) continue;
    known.add(att.id);
    if (isOwnAttachment(att, me)) { log(`  (our own file on the card, not work: ${att.name})`); continue; }
    if (att.isUpload && (att.bytes ?? 0) <= MAX_FILE) {
      try { const a = await download(att, job); job.attachments.push(a); added.push(att.name); }
      catch (e) { log(`  ! file "${att.name}": ${e.message}`); job.attachments.push({ id: newId(), kind: 'link', name: att.name, url: att.url, addedAt: now, trelloId: att.id }); }
    } else {
      job.attachments.push({ id: newId(), kind: 'link', name: att.name || att.url, url: att.url, addedAt: now, trelloId: att.id });
      added.push(att.name || att.url);
    }
  }
  return added;
}

function addComment(job, text) { job.comments = [...(job.comments ?? []), { id: newId(), at: new Date().toISOString(), text: hideLogins(text) }]; }
// W3 E (work order 3, 3 Dec 2026): a WORK line goes onto the open, unclaimed line of the same card when one waits
// (trello-work.mjs addWorkLine); a NEW card line is always its own line.
function inbox(entry, { card = null } = {}) {
  const head = fs.existsSync(INBOX) ? '' : '# Trello inbox - work that came in from the partner\'s Trello board\n\n'
    + 'The sync (scripts/trello-sync.mjs) writes here. A Claude session reads this first, does the work (owner rules),\n'
    + 'then marks the line [x].\n\n';
  if (!card) { if (!DRY) fs.appendFileSync(INBOX, `${head}- [ ] ${entry} (times UTC)\n`); log(`  INBOX: ${entry}`); return; }
  const r = addWorkLine(fs.existsSync(INBOX) ? fs.readFileSync(INBOX, 'utf8') : '', entry, card, { head });
  if (!DRY) { fs.writeFileSync(`${INBOX}.tmp`, r.text); fs.renameSync(`${INBOX}.tmp`, INBOX); }
  log(`  INBOX${r.merged ? ' (added to the open line of this card)' : ''}: ${entry}`);
}

// ---------- run ----------
async function run() {
  const { cards } = await boardData(config.partnerBoard);
  const ours = loadCards();
  const byTrello = trelloIndex(ours); // main links + the extra links of merged cards (18 Dec 2026)

  for (const card of cards) {
    const st = state.cards[card.id] ??= { seenActions: [], seenAttachments: [], list: null, localList: null, revision: false };
    const seen = new Set(st.seenActions);
    const knownAtt = new Set(st.seenAttachments);
    let job = byTrello.get(card.id);

    // Link to an existing card of ours by its Squarespace address or Fiverr order number.
    let linked = false;
    if (!job) {
      const k = keysOf(card.desc);
      job = ours.find((j) => { const o = keysOf(cardText(j)); return [...k.hosts].some((h) => o.hosts.has(h)) || [...k.orders].some((x) => o.orders.has(x)); });
      if (job) {
        job.trello = { cardId: card.id, shortLink: card.shortLink, url: card.shortUrl, board: config.partnerBoard };
        linked = true;
        log(`link: Trello "${card.name}" (${card.list}) = our "${job.brief?.businessName}"`);
      }
    }

    const actions = (await cardActions(card.id)).reverse(); // oldest first
    const first = st.list === null;

    // A new order in an active list with no card of ours: make the full card.
    if (!job && config.activeLists.includes(card.list)) {
      job = blankCard(card.name);
      job.trello = { cardId: card.id, shortLink: card.shortLink, url: card.shortUrl, board: config.partnerBoard };
      const order = card.desc.match(/\bFO[0-9A-F]{8,}\b/)?.[0];
      const site = card.desc.match(/https?:\/\/[a-z0-9-]+\.squarespace\.com\/?\S*/i)?.[0]?.replace(/[)"\]].*$/, '');
      job.description = `From Trello: ${card.shortUrl} (list "${card.list}")\n${order ? `Fiverr order ${order}\n` : ''}`
        + `${site ? `Squarespace: ${site}\n` : ''}\n${hideLogins(card.desc)}`;
      job.brief.notes = `Trello card ${card.shortLink}${order ? `, Fiverr ${order}` : ''}`;
      if (card.due) { job.due = card.due.slice(0, 10); job.dueTime = card.due.slice(11, 16); }
      if (card.list === 'Revision') job.labels = ['revision'];
      if (card.list === 'Urgent') job.labels = ['urgent'];
      giveKind(job, kindFromTrello({ list: card.list, labels: card.labels ?? [] }));
      if (site) job.build.siteUrl = siteFromText(site);
      for (const a of actions) if (a.type === 'commentCard') addComment(job, `Trello comment (${a.memberCreator?.username}, ${a.date.slice(0, 16).replace('T', ' ')}):\n${a.data.text}`);
      const files = await takeAttachments(card, job, knownAtt);
      addComment(job, `New card from Trello (list "${card.list}"): ${actions.filter((a) => a.type === 'commentCard').length} comments and ${files.length} files/links taken in.`);
      inbox(`${now.slice(0, 16)} NEW ${card.list.toUpperCase()}: "${card.name}" -> our card ${job.id} (${card.shortUrl})`);
      ours.push(job);
      byTrello.set(card.id, job);
      log(`new card: "${card.name}" (${card.list}) -> ${job.id}`);
      for (const a of actions) seen.add(a.id);
      // "WORK STARTED" ON A NEW ORDER, ONCE (owner, 1 Dec 2026: "when you find a new order in the partner's Trello,
      // comment that the work is started, ask anything necessary that is missing, and no more updates there").
      // No AI: this line. Missing input is asked by the worker in ONE message; then nothing until the delivery.
      if (startedCommentFor(card.list, config, st)) {
        if (!DRY) await comment(card.shortLink, config.startedComment);
        st.startedPosted = now;
        addComment(job, 'Told the partner on Trello: work started (one comment; no more updates there until the delivery).');
        log(`started comment: "${card.name}"`);
      }
      saveCard(job);
    } else if (job) {
      job.trello ??= { cardId: card.id, shortLink: card.shortLink, url: card.shortUrl, board: config.partnerBoard };
      let changed = false;
      let work = false;
      for (const a of actions) {
        if (seen.has(a.id)) continue;
        seen.add(a.id);
        // First look: what is already there is old news, EXCEPT what came after our card was made (WRK HRD, 28 Nov:
        // the client's "5 pages" comment came between our card and the first sync, and was skipped).
        if (first && !(job.createdAt && a.date > job.createdAt)) continue;
        // An action older than the last run that we never saw is old news (a type the sync did not read before).
        if (!first && prevRun && a.date <= prevRun) continue;
        const r = readAction(a, { workLists: config.workLists, hide: hideLogins, currentDesc: card.desc });
        if (!r) continue;
        addComment(job, r.note);
        changed = true;
        if (r.work) work = true;
      }
      if (!first && !work && listCameBack(st.list, card.list, config.workLists)) {
        addComment(job, `Trello: card is back in "${card.list}" (moved from another board or list).`);
        changed = true; work = true;
      }
      if (!first) {
        const files = await takeAttachments(card, job, knownAtt);
        if (files.length) { addComment(job, `New files/links from Trello: ${files.join(', ')}`); changed = true; work = true; }
      } else {
        for (const att of await cardAttachments(card.id)) knownAtt.add(att.id);
      }
      // Not a revision while the card waits in an active list ("Awaiting Info" too; isRevisionWork, 30 Nov 2026).
      const revisionWork = isRevisionWork({ list: card.list, work, activeLists: config.activeLists });
      if (revisionWork) {
        if (!job.labels.includes('revision')) { job.labels = [...job.labels, 'revision']; changed = true; }
        st.revision = true;
      }
      // Kind: a revision when the list or a label says so, or new client work came on a finished card.
      if (giveKind(job, kindFromTrello({ list: card.list, labels: card.labels ?? [], wasDone: revisionWork, current: kindOf(job) }))) changed = true;
      if (!job.build?.siteUrl) {
        const site = siteFromText(card.desc);
        if (site) { job.build = { ...(job.build ?? {}), siteUrl: site }; changed = true; }
      }
      const reopen = reopenForWork(job, { work, cardName: card.name, list: card.list });
      if (reopen) { const { note, ...set } = reopen; Object.assign(job, set); addComment(job, note); changed = true; st.localList = job.listId; log(`reopened: "${card.name}" -> our card ${job.id} back in New (new work on a Done card)`); }
      if (work) inbox(`${now.slice(0, 16)} WORK on "${card.name}" (Trello list "${card.list}") -> our card ${job.id} "${job.brief?.businessName}" (${card.shortUrl})`, { card: job.id });
      if (changed || linked) saveCard(job);
    }

    // PUSH: our list changed since the last run -> Trello. Only the MAIN link of a merged card (18 Dec 2026).
    if (job && pushesFor(job, card.id)) {
      const local = job.listId;
      // A NEW SITE goes to the partner ("Preview is Ready") only after the OWNER approved it on our board (owner,
      // 1 Dec 2026): deliver-site.mjs asks for his approval (card in Review), his move to Done approves, then
      // deliver-site.mjs --approved sends the delivery message. This push never does it for a new site.
      const revision = st.revision || card.list === 'Revision';
      const may = local === 'done' ? partnerPushAllowed(job, { revision }) : { ok: true };
      if (st.localList && local !== st.localList && local === 'done' && !may.ok) {
        log(`push HELD: "${card.name}" is Done on our board, nothing sent to the partner by the sync: ${may.why}`);
      } else if (st.localList && local !== st.localList && config.pushComments[local]) {
        let text = config.pushComments[local];
        if (local === 'done') {
          const target = revision ? config.doneListRevision : config.doneListNew;
          if (!DRY) { const m = await moveToList(card.shortLink, target); text += m.moved ? ` Moved to "${m.list}".` : ''; }
          st.revision = false;
        }
        if (!DRY) await comment(card.shortLink, text);
        log(`push: "${card.name}" our list ${st.localList} -> ${local}: "${text}"`);
      }
      st.localList = local;
    }

    // MIRROR on our own Trello board (when configured).
    if (job && config.ownBoard) await mirror(card, st);

    st.list = card.list;
    st.seenActions = [...seen].slice(-500);
    st.seenAttachments = [...knownAtt];
  }
}

let ownLists = null;
async function mirror(card, st) {
  ownLists ??= await get(`boards/${config.ownBoard}/lists`, { filter: 'open', fields: 'name' });
  if (!ownLists.length) return;
  const want = ownLists.find((l) => l.name.toLowerCase() === card.list.toLowerCase()) ?? ownLists[0];
  if (DRY) { log(`mirror: "${card.name}" -> own list "${want.name}"`); return; }
  if (!st.mirrorId) {
    const m = await api('POST', 'cards', { idList: want.id, name: card.name, desc: `Partner card: ${card.shortUrl}\n\n${hideLogins(card.desc)}`.slice(0, 16000), due: card.due ?? '' });
    st.mirrorId = m.id;
    log(`mirror: made "${card.name}" in own list "${want.name}"`);
  } else if (st.mirrorList !== want.id) {
    await api('PUT', `cards/${st.mirrorId}`, { idList: want.id });
    log(`mirror: moved "${card.name}" to own list "${want.name}"`);
  }
  st.mirrorList = want.id;
}

try {
  await run();
  state.lastRun = now;
  writeJson(STATE_FILE, state);
  if (!DRY) fs.appendFileSync(LOG, `${now} ok${lines.length ? `\n  ${lines.join('\n  ')}` : ''}\n`);
} catch (e) {
  if (!DRY) fs.appendFileSync(LOG, `${now} ERROR ${e.stack}\n`);
  console.error(e);
  process.exitCode = 1;
}

// The AUTOMATIC WORKER (owner, 29 Nov 2026 evening): open, unclaimed inbox lines are started at once by
// scripts/auto-work.mjs (up to autoWork.parallel sessions at once, its own lock; it ends by itself when nothing is
// left; a running worker fills its free slots by itself every minute). Detached, so this sync
// run ends now. config.json autoWork.enabled=false switches it off.
if (!DRY) {
  // BOARD FLOW CHECK first (owner, 29 Nov 2026: dead ends on the board must be found and fixed by the tool itself):
  // every open card is opened like the owner sees it; each new dead end becomes a "BOARD DEAD END" inbox line, which
  // the automatic worker below fixes. Capped at 5 minutes; a failure never stops the sync.
  try {
    const { execFileSync } = await import('node:child_process');
    const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'board-flow-check.mjs')], { cwd: ROOT, timeout: 5 * 60 * 1000, encoding: 'utf8', windowsHide: true });
    fs.appendFileSync(LOG, `${new Date().toISOString()} ${out.trim().split('\n').pop()}\n`);
  } catch (e) {
    fs.appendFileSync(LOG, `${new Date().toISOString()} board flow check failed: ${String(e.message).slice(0, 200)}\n`);
  }
  const { parseInbox, pickNext, reviveTimeCapLines, reviveOutageLines, reviveDeadLines, reviveReadyReviews, nextStepLines, pageStateOf, liveClaimFacts } = await import('./auto-work.mjs');
  // Long jobs stopped only by the time cap go on as their next part (owner, 29 Nov 2026 night: "finish without stopping").
  if (fs.existsSync(INBOX)) {
    const revived = reviveTimeCapLines(fs.readFileSync(INBOX, 'utf8'), { max: config.autoWork?.maxParts ?? 5 });
    if (revived) { fs.writeFileSync(`${INBOX}.tmp`, revived); fs.renameSync(`${INBOX}.tmp`, INBOX); fs.appendFileSync(LOG, `${new Date().toISOString()} time-cap job continued as its next part\n`); }
    // 15 Dec 2026: a session ended by the account limit / no internet goes on by itself (waits for the reset)
    const readTail = (rel) => { try { const b = fs.readFileSync(path.join(ROOT, rel)); return b.subarray(Math.max(0, b.length - 400000)).toString('utf8'); } catch { return ''; } };
    const back = reviveOutageLines(fs.readFileSync(INBOX, 'utf8'), { readTail });
    if (back) { fs.writeFileSync(`${INBOX}.tmp`, back); fs.renameSync(`${INBOX}.tmp`, INBOX); fs.appendFileSync(LOG, `${new Date().toISOString()} job(s) stopped by an outage restarted (CONTINUE lines)\n`); }
    // 16 Dec 2026: a review left waiting for its page's build goes on when that build is done
    // NO DEAD ENDS (owner 16 Dec 2026): a job that ended "NOT started again by itself" goes on (at most 3 retries)
    try { const dead = reviveDeadLines(fs.readFileSync(INBOX, 'utf8')); if (dead) { fs.writeFileSync(`${INBOX}.tmp`, dead); fs.renameSync(`${INBOX}.tmp`, INBOX); fs.appendFileSync(LOG, `${new Date().toISOString()} stopped job(s) restarted by themselves (no dead ends)\n`); } } catch (e) { fs.appendFileSync(LOG, `${new Date().toISOString()} dead-line sweep failed: ${String(e.message).slice(0, 200)}\n`); }
    const ready = reviveReadyReviews(fs.readFileSync(INBOX, 'utf8'));
    if (ready) { fs.writeFileSync(`${INBOX}.tmp`, ready); fs.renameSync(`${INBOX}.tmp`, INBOX); fs.appendFileSync(LOG, `${new Date().toISOString()} review(s) whose build is done started again (new PAGE REVIEW lines)\n`); }
    // 16 Dec 2026: a site of the queue with nothing open gets its next step (reviews of unreviewed pages, then the site end)
    try {
      const cards = [].concat((config.autoWork?.siteOrder ?? [])[0] ?? []); // only the site(s) at the front of the queue
      const nextAdd = nextStepLines(parseInbox(fs.readFileSync(INBOX, 'utf8')), { cards, final: config.finalCards ?? [], pageState: (id) => pageStateOf(path.join(ROOT, 'data', 'clients', id)) });
      if (nextAdd.length) { const cur = fs.readFileSync(INBOX, 'utf8'); fs.writeFileSync(`${INBOX}.tmp`, `${cur}${cur.endsWith('\n') ? '' : '\n'}${nextAdd.map((l) => `- [ ] ${l}`).join('\n')}\n`); fs.renameSync(`${INBOX}.tmp`, INBOX); fs.appendFileSync(LOG, `${new Date().toISOString()} next step written for a site with nothing open (${nextAdd.length} line(s))\n`); }
    } catch (e) { fs.appendFileSync(LOG, `${new Date().toISOString()} next-step check failed: ${String(e.message).slice(0, 200)}\n`); }
    // 16 Dec 2026 (owner, point 3): a new line with a very long task keeps its head; the full task goes to a file
    try { const { shortNewLines } = await import('./line-notes.mjs'); const s = shortNewLines(fs.readFileSync(INBOX, 'utf8')); if (s != null) { fs.writeFileSync(`${INBOX}.tmp`, s); fs.renameSync(`${INBOX}.tmp`, INBOX); fs.appendFileSync(LOG, `${new Date().toISOString()} long new line(s) made short (full task in data/trello-sync/line-notes/)\n`); } } catch { /* stays */ }
    // SMALL NOTE FILES (owner 16 Dec 2026, point 4): answered questions + status entries older than 3 days -> archive/knowledge-history/
    try { const { archiveNotes } = await import('./notes-archive.mjs'); const r = archiveNotes(); if (r.status || r.questions) fs.appendFileSync(LOG, `${new Date().toISOString()} notes archived: STATUS.md ${r.status} entr(ies), QUESTIONS-FOR-OWNER.md ${r.questions} answered section(s)\n`); } catch { /* stays */ }
    // 16 Dec 2026 (owner OK to plan A): saved tool-fix patches are committed by plain code in the background, no AI
    try {
      { // every sync: patches and the site data snapshot (the script itself decides; one run at a time)
        const { spawn } = await import('node:child_process');
        spawn(process.execPath, [path.join(ROOT, 'scripts', 'commit-ready.mjs')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
      }
    } catch { /* no folder */ }
  }
  // finalCards (owner, 1 Dec 2026): a site the owner finalized is never started; the worker skips it too.
  const work = fs.existsSync(INBOX) && pickNext(parseInbox(fs.readFileSync(INBOX, 'utf8')), { claims: liveClaimFacts(), finalCards: config.finalCards ?? [], oneSite: config.autoWork?.oneSite, siteOrder: config.autoWork?.siteOrder ?? [], pageBatch: config.autoWork?.pageBatch, pageOrder: Object.values(config.autoWork?.pageOrder ?? {}).flat() });
  const starting = Boolean(work && (config.autoWork?.enabled ?? true));
  // THE WORKER RUNS THE QUICK FULL TEST ITSELF (owner, 13 Dec 2026: sites waited all night on rule G5 after another
  // chat changed the tool code): site work waiting ONLY for G5 starts scripts/full-test-auto.mjs, which runs the test on
  // the practice site and starts the worker when it passed. A failure never stops the sync.
  if (!starting) {
    try {
      const { liveDecision } = await import('./full-test-auto.mjs');
      const d = await liveDecision();
      if (d.run) {
        const { spawn } = await import('node:child_process');
        spawn(process.execPath, [path.join(ROOT, 'scripts', 'full-test-auto.mjs')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
      } else if (!/already passed|no site line|is OFF/.test(d.why)) fs.appendFileSync(LOG, `${new Date().toISOString()} automatic full test not started: ${d.why}\n`);
    } catch (e) {
      fs.appendFileSync(LOG, `${new Date().toISOString()} automatic full test check failed: ${String(e.message).slice(0, 200)}\n`);
    }
  }
  if (starting) {
    const { spawn } = await import('node:child_process');
    spawn(process.execPath, [path.join(ROOT, 'scripts', 'auto-work.mjs')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
    fs.appendFileSync(LOG, `${new Date().toISOString()} auto-work started for: ${work.text.slice(0, 120)}\n`);
  }
  // THE ALARM (tool fix phase 7): open work but nothing running for autoWork.alarmMinutes (15) = ONE comment on the
  // focus card (else the chat card) with the reason, once per stall. The worker checks it too while it waits; this is
  // the net when no worker runs at all. Off / paused worker: no alarm. A failure never stops the sync.
  try {
    const { alarmTick, readConfig } = await import('./auto-work.mjs');
    const t = alarmTick({ cfg: readConfig(), starting });
    if (t.alarm) fs.appendFileSync(LOG, `${new Date().toISOString()} ALARM posted on card ${t.card}: ${t.reason.slice(0, 200)}\n`);
  } catch (e) {
    fs.appendFileSync(LOG, `${new Date().toISOString()} alarm check failed: ${String(e.message).slice(0, 200)}\n`);
  }
  // HOURLY STUCK CHECK (owner 19 Dec 2026: "hourly check if there is no stuck job or error if that not cost too much
  // ai"): plain code, NO AI, once an hour (every 2nd sync). Repairs a cut page line by itself; a new finding = ONE short
  // comment on the chat card. A failure never stops the sync.
  try {
    const { stuckTick } = await import('./stuck-check.mjs');
    const s = await stuckTick();
    if (s.ran) fs.appendFileSync(LOG, `${new Date().toISOString()} hourly stuck check: ${s.findings.length} finding(s), ${s.tell.length} new told, ${s.fixed} fixed by itself\n`);
  } catch (e) {
    fs.appendFileSync(LOG, `${new Date().toISOString()} hourly stuck check failed: ${String(e.message).slice(0, 200)}\n`);
  }
  // DAILY SUMMARY (work order 3 W3b G6): ONE comment a day on the "Claude chat" card (what ran, minutes, AI tokens,
  // what failed, what waits for the owner), posted by the first sync at or after 21:00. A failure never stops the sync.
  try {
    const { dailyTick } = await import('./daily-summary.mjs');
    const days = dailyTick();
    if (days.length) fs.appendFileSync(LOG, `${new Date().toISOString()} daily summary posted: ${days.join(', ')}\n`);
  } catch (e) {
    fs.appendFileSync(LOG, `${new Date().toISOString()} daily summary failed: ${String(e.message).slice(0, 200)}\n`);
  }
  // The owner's board comments: the server starts the reply worker at once (server/owner-comments.js); this is the
  // safety net when that start failed (30 Nov 2026).
  const reply = fs.existsSync(INBOX) && pickNext(parseInbox(fs.readFileSync(INBOX, 'utf8')), { ownerComments: true });
  if (reply && (config.autoWork?.enabled ?? true)) {
    const { spawn } = await import('node:child_process');
    spawn(process.execPath, [path.join(ROOT, 'scripts', 'auto-work.mjs'), '--owner-comments'], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
    fs.appendFileSync(LOG, `${new Date().toISOString()} reply worker started for: ${reply.text.slice(0, 120)}\n`);
  }
}
