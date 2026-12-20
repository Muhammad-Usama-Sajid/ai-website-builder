// STOP AND TELL (work order 3 W3b G4, owner 3 Dec 2026): "Lost Squarespace sign-in, or a changed editor / page data:
// stop at once and tell me on the board. No retry loops." (archive/owner-rules/feedback-build-method-3dec.md G4)
//
// - LOST SIGN-IN: a site's data call answers 401 / 403, or the tab has no crumb cookie. Signing a tab in to a site is
//   ONE read-only editor handshake (site-signin.mjs; that is how the shared browser signs in to a site, not a retry).
//   If the sign-in is not back after it, or the same run needs a second handshake for the same site: STOP.
// - CHANGED PAGE DATA / EDITOR: a page document without the shape the tool works on (pageShapeFaults), or a known
//   editor call that answers "not found" / "not allowed" (404 / 405 / 410): STOP.
// A stop: (1) a HOLD (data/stops/hold.json): every Squarespace step of every run refuses to start while it is there,
// and the worker starts no session; (2) ONE comment on the board (the site's card, else the "Claude chat" card);
// (3) a line in data/stops/stops.jsonl (the daily summary reads it). The stop error's name ends in "Stop", so
// retryPageData / wholeThenParts pass it on at once and never try again.
// The hold ends only with the owner's board comment "OK RESUME ..." on that card, written after the stop.
//   node squarespace/stop-tell.mjs status        is there a hold? (and the last stops)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardComments, okComment, boardComment, DATA_DIR } from './approvals.mjs';
import { postOnBoard, logInstead } from './board-quiet.mjs';

export class SignInStop extends Error { constructor(m) { super(m); this.name = 'SignInStop'; } }
export class PageDataChangedStop extends Error { constructor(m) { super(m); this.name = 'PageDataChangedStop'; } }
export class HoldStop extends Error { constructor(m) { super(m); this.name = 'HoldStop'; } }

// TEST SAFETY: under `node --test` (NODE_TEST_CONTEXT is set) a stop never writes the REAL hold or a REAL card comment
// (3 Dec 2026: fake page documents in old tests put a hold on the real tool): the default data folder is a temp one.
const TEST_DATA = process.env.NODE_TEST_CONTEXT ? path.join(os.tmpdir(), `stop-tell-test-${process.pid}`) : null;
const real = (data) => (TEST_DATA && data === DATA_DIR ? TEST_DATA : data);
const stopsDir = (data = DATA_DIR) => path.join(real(data), 'stops');
export const holdFile = (data = DATA_DIR) => path.join(stopsDir(data), 'hold.json');
export const stopsLog = (data = DATA_DIR) => path.join(stopsDir(data), 'stops.jsonl');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

/** Does this error text mean a lost sign-in? (narrow on purpose: a timeout or a 500 is no sign-in problem) */
export const signInTrouble = (why) => /\bHTTP 40[13]\b|\(HTTP 40[13]\)|status 40[13]\b|no crumb|not signed in|sign-in NOT back/i.test(String(why ?? ''));
/** Does this HTTP status of a known editor call mean the editor / its data calls changed? */
export const editorChangedStatus = (status) => [404, 405, 410].includes(Number(status));

/**
 * The faults of a page document's SHAPE (what the tool reads and writes): [] when it is the known shape.
 * regions[] -> sections[] -> (fluidEngineContext.gridContents[] -> { content.value { id, definitionName }, layout.desktop
 * { start { x, y }, end { x, y } } }).
 */
export function pageShapeFaults(doc) {
  const out = [];
  if (!doc || typeof doc !== 'object') return ['the page document is not an object'];
  if (!Array.isArray(doc.regions) || !doc.regions.length) return ['no "regions" list'];
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  doc.regions.forEach((r, ri) => {
    if (!Array.isArray(r?.sections)) { out.push(`region ${ri + 1}: no "sections" list`); return; }
    r.sections.forEach((s, si) => {
      if (!s || typeof s !== 'object' || !s.id) { out.push(`section ${si + 1}: no id`); return; }
      if (!('fluidEngineContext' in s) || s.fluidEngineContext == null) return; // a section without a grid (a gallery, a blog list ...)
      const g = s.fluidEngineContext.gridContents;
      if (!Array.isArray(g)) { out.push(`section ${si + 1}: "fluidEngineContext" has no "gridContents" list`); return; }
      g.forEach((b, bi) => {
        const v = b?.content?.value; const d = b?.layout?.desktop;
        if (!v || !v.id || typeof v.definitionName !== 'string') out.push(`section ${si + 1} block ${bi + 1}: no content.value id / definitionName`);
        if (!d || !num(d.start?.x) || !num(d.start?.y) || !num(d.end?.x) || !num(d.end?.y)) out.push(`section ${si + 1} block ${bi + 1}: no layout.desktop start / end`);
      });
    });
  });
  return out;
}

/** "OK RESUME" alone (any case, spaces around). */
// "OK RESUME" in any spelling (owner 9 Dec 2026: "okay resume" may also end a hold): ok / okay / okey, any case, a comma
// or dash between; never "not ok resume" or "OK RESUMED"
export const resumeWord = (text) => /^(?:ok|okay|okey|okk)[\s,.!:-]*resume\b/i.test(String(text ?? '').trim());

/** The MAIN folder's data of a working copy (a git worktree: its .git FILE says "gitdir: <main>/.git/worktrees/<name>"),
 *  or null in the main folder itself (pure but for reading that one file). */
export function mainDataOf(data) {
  try {
    const m = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/][^\\/]+\s*$/m.exec(fs.readFileSync(path.join(path.dirname(path.resolve(data)), '.git'), 'utf8'));
    const main = m ? path.join(path.resolve(m[1]), 'data') : null;
    return main && path.resolve(main) !== path.resolve(data) ? main : null;
  } catch { return null; }
}
/** The hold, or null. A hold ends (and is removed) when its card has a board comment "OK RESUME ..." written after it.
 *  EVERY RUN READS THE MAIN HOLD (owner 9 Dec 2026: "every run must read the main hold file, from the main folder or a
 *  working copy"): a working copy also obeys the hold of the main folder (its card comments are the main folder's). */
export function activeHold({ data = DATA_DIR, comments = null } = {}) {
  const main = mainDataOf(real(data));
  if (main) { const h = oneHold({ data: main, comments }); if (h) return h; }
  return oneHold({ data, comments });
}
function oneHold({ data, comments }) {
  const h = readJson(holdFile(data));
  if (!h) return null;
  const list = comments ?? cardComments(h.card, { data });
  // plain "OK RESUME" counts, as the stop's own message asks (4 Dec 2026: the owner wrote exactly that; okComment wants a
  // word after the kind, so the hold stayed)
  const ok = list.find((c) => boardComment(c) && (okComment(c.text)?.kind === 'RESUME' || resumeWord(c.text)) && Date.parse(c.at) > Date.parse(h.at));
  if (!ok) return h;
  try { fs.rmSync(holdFile(data), { force: true }); fs.appendFileSync(stopsLog(data), `${JSON.stringify({ at: new Date().toISOString(), kind: 'resumed', card: h.card, commentId: ok.id, hold: h.at })}\n`); } catch { /* best effort */ }
  return null;
}

/** Throws HoldStop while a hold is on (call it before any Squarespace step). */
export function assertNoHold(opts = {}) {
  const h = activeHold(opts);
  if (h) throw new HoldStop(`STOPPED (on hold since ${h.at}): ${h.kind} - ${h.what}. Nothing runs on Squarespace until the owner writes "OK RESUME" on card ${h.card} (board).`);
}

/** The card a stop is told on: the site's card, else the "Claude chat" card (data/phone-app/chat.json). */
export function cardFor({ clientId = null, site = null, data = DATA_DIR } = {}) {
  if (clientId) return clientId;
  if (site) {
    let host = ''; try { host = new URL(String(site).startsWith('http') ? site : `https://${site}`).hostname; } catch { /* none */ }
    const dir = path.join(data, 'clients');
    let ids = []; try { ids = fs.readdirSync(dir); } catch { /* none */ }
    if (host) for (const id of ids) for (const f of ['build.json', 'job.json']) { try { if (fs.readFileSync(path.join(dir, id, f), 'utf8').includes(`//${host}`)) return id; } catch { /* none */ } }
  }
  return readJson(path.join(data, 'phone-app', 'chat.json'))?.cardId ?? null;
}

/** Writes one comment on a card (data/clients/<id>/job.json; tool comments have no board mark). */
export function writeCardComment(card, text, { data = DATA_DIR, now = new Date() } = {}) {
  if (!card) return false;
  // A QUIET BOARD (owner, 8 Dec 2026): a routine line goes to the client's activity log (squarespace/board-quiet.mjs)
  // (14 Dec 2026: a reply to his latest board comment always reaches the card, whatever its words.)
  const file = path.join(real(data), 'clients', card, 'job.json');
  let job = null; try { job = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* no card file */ }
  if (!postOnBoard(text, job?.comments, now.getTime())) return logInstead(path.join(real(data), 'clients'), card, text, now.toISOString());
  try {
    if (!job) return false;
    const at = now.toISOString();
    job.comments = [...(job.comments ?? []), { id: `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 7)}`, at, text }];
    job.updatedAt = at;
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(job, null, 2));
    fs.renameSync(`${file}.tmp`, file);
    return true;
  } catch { return false; }
}

/**
 * STOP: puts the hold on (if none), tells the board once per hold, logs the stop, and RETURNS the error to throw.
 * kind = 'sign-in lost' | 'page data changed' | 'editor changed'.
 */
export function stopAndTell(kind, what, { clientId = null, site = null, data = DATA_DIR, log = console.log, now = new Date() } = {}) {
  const card = cardFor({ clientId, site, data });
  const text = `STOPPED (${kind}): ${what}${site ? ` (site ${site})` : ''}. The tool stopped at once and tries nothing again (owner rule G4). Nothing runs on Squarespace until you write "OK RESUME" on this card.`;
  fs.mkdirSync(stopsDir(data), { recursive: true });
  const had = readJson(holdFile(data));
  if (!had) {
    fs.writeFileSync(holdFile(data), `${JSON.stringify({ at: now.toISOString(), kind, what: String(what).slice(0, 400), site, card }, null, 1)}\n`);
    writeCardComment(card, text, { data, now });
  }
  fs.appendFileSync(stopsLog(data), `${JSON.stringify({ at: now.toISOString(), kind, what: String(what).slice(0, 400), site, card, told: !had })}\n`);
  log(text);
  const E = kind === 'sign-in lost' ? SignInStop : PageDataChangedStop;
  return new E(text);
}

/** Throws the stop when the page document has a changed shape (call after every read of a page document). */
export function assertPageShape(doc, { where = '', clientId = null, site = null, data = DATA_DIR, log = console.log } = {}) {
  const f = pageShapeFaults(typeof doc === 'string' ? JSON.parse(doc) : doc);
  if (f.length) throw stopAndTell('page data changed', `${where ? `${where}: ` : ''}the page document does not have the shape the tool knows (${f.slice(0, 3).join('; ')}${f.length > 3 ? `; ... ${f.length - 3} more` : ''})`, { clientId, site, data, log });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const h = activeHold();
  console.log(h ? `ON HOLD since ${h.at}: ${h.kind} - ${h.what} (card ${h.card}; the owner writes "OK RESUME" there)` : 'no hold: Squarespace steps may run');
  try { console.log(fs.readFileSync(stopsLog(), 'utf8').trim().split('\n').slice(-5).join('\n')); } catch { console.log('(no stops recorded)'); }
}

// ---------------------------------------------------------------- A QUESTION FOR THE OWNER = A REAL STOP (work order 6)
// Owner, 8 Dec 2026: "a 'stop / ask the owner' message is a REAL stop: the step exits with an error and the next step
// refuses to run until the owner answers." askOwner() writes the question (data/clients/<id>/open-questions.json), tells
// it on the client's card ONCE and returns the error to throw; assertNoOpenQuestion() (grid-design, html-to-layout,
// design-from-layout, build-from-layout) refuses while a question of that page (or of the whole site) is open. It is
// answered by the owner's BOARD comment starting "ANSWER <question id>" written after it (a tool comment never counts).
export class AskStop extends Error { constructor(m) { super(m); this.name = 'AskStop'; } }
export const questionsFile = (clientId, data = DATA_DIR) => path.join(real(data), 'clients', clientId, 'open-questions.json');
const answerOf = (q, comments) => comments.find((c) => boardComment(c) && new RegExp(`^\\s*answer\\s+${q.id}\\b`, 'i').test(String(c.text ?? '')) && Date.parse(c.at) > Date.parse(q.at)) ?? null;

/** Writes the question, tells it on the card once, logs it, and RETURNS the AskStop to throw. page null = the whole site. */
export function askOwner(clientId, page, question, { data = DATA_DIR, log = console.log, now = new Date() } = {}) {
  const f = questionsFile(clientId, data); const all = readJson(f) ?? [];
  let q = all.find((x) => x.page === (page ?? null) && x.question === String(question) && !x.answeredAt);
  if (!q) {
    q = { id: `q${now.getTime().toString(36)}`, page: page ?? null, question: String(question).slice(0, 600), at: now.toISOString() };
    all.push(q); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `${JSON.stringify(all, null, 1)}\n`);
    writeCardComment(clientId, `QUESTION ${q.id}${page ? ` (${page})` : ''}: ${q.question} -- The next steps of ${page ? `this page` : 'this site'} are refused until you answer on this card: "ANSWER ${q.id}: <your answer>".`, { data, now });
  }
  const text = `STOPPED - QUESTION FOR THE OWNER ${q.id}${page ? ` (${page})` : ''}: ${q.question} (the next steps refuse until his board comment "ANSWER ${q.id}: ...")`;
  log(text);
  return new AskStop(text);
}
/** The open questions of a page (and the site-wide ones), answered ones marked in the file. */
export function openQuestions(clientId, page = null, { data = DATA_DIR, comments = null } = {}) {
  const f = questionsFile(clientId, data); const all = readJson(f); if (!Array.isArray(all) || !all.length) return [];
  const list = comments ?? cardComments(clientId, { data: real(data) }); let changed = false;
  for (const q of all) if (!q.answeredAt) { const a = answerOf(q, list); if (a) { q.answeredAt = a.at; q.answer = String(a.text).slice(0, 600); q.commentId = a.id ?? null; changed = true; } }
  if (changed) fs.writeFileSync(f, `${JSON.stringify(all, null, 1)}\n`);
  return all.filter((q) => !q.answeredAt && (q.page == null || page == null || q.page === page));
}
/** Throws AskStop while a question of this page (or of the site) waits for the owner. */
export function assertNoOpenQuestion(clientId, page = null, opts = {}) {
  const open = openQuestions(clientId, page, opts);
  if (open.length) throw new AskStop(`REFUSED: ${open.length} question(s) for the owner are open (${open.map((q) => `${q.id}${q.page ? ` ${q.page}` : ''}: ${q.question.slice(0, 120)}`).join(' | ')}): nothing more on ${page ?? 'this site'} until his board comment "ANSWER <id>: ..."`);
}
