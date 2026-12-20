// REAL APPROVALS (work order 3 step W2 F; the owner's decision D7, 3 Dec 2026: "When he approves a design on the board,
// every code part and CSS part shown in that design is approved with it. Anything new after that needs a comment from
// him on the card that starts with OK (for example "OK CODE gradient heading"). The tool accepts only what matches a
// real comment of his." archive/owner-rules/feedback-build-method-3dec.md).
//
// Before W2 a free text in "ownerDecision" / "ownerOk" / "OWNER OK" approved anything (fact F6): any session could write
// it. Now an approval is ONE of:
//   - "snapshot": the text of a code part / CSS part is the same as one in the design he approved (design-approve stores
//     design/approved-snapshot.json: a hash of every block list, look-kit CSS part and code part);
//   - "comment":  the entry names `commentId`, a comment ON THE CARD that came from the board (the owner's own comment:
//     by "owner" / from "board", written only by server/board.js addComment), whose text starts with "OK <KIND> " and
//     names the thing ("OK CODE gradient heading", "OK CSS header", "OK SCRIPT google tag", "OK ROUND 3 home");
//   - "legacy":   an entry that existed before W2 (listed in design/approvals-before-w2.json). It keeps working for the
//     parts ALREADY on a page (the gate passes them); it approves nothing NEW (the save step does not count it).
// A free text alone approves nothing new. No script may post as the board (test/approvals.test.js).
//
//   node squarespace/approvals.mjs legacy [clientId]   write approvals-before-w2.json (once) and print the list per client
//   node squarespace/approvals.mjs snapshot <clientId> store the approved-design snapshot now (design-approve does it)
//   node squarespace/approvals.mjs show <clientId>     every approval of the client with its comment id and date
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { cssParts } from './css-parts.mjs';
import { declarationsOf, colourCode } from './owner-permissions.mjs';

const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(TOOL_ROOT, 'data');
/** The kinds an "OK" comment can name. */
export const OK_KINDS = ['CODE', 'CSS', 'SCRIPT', 'ROUND', 'ACCEPT', 'WAIVER', 'TEST', 'WORKER', 'SWITCH', 'RESUME', 'LIMIT', 'BLOOM', 'PUBLISH', 'REBUILD', 'FAULTS']; // SWITCH, RESUME, LIMIT: W3b G1 / G4 / G3
/** The approval files of a client (design/) and the kind of "OK" comment each needs. */
export const LIST_KINDS = { 'allowed-code.json': 'CODE', 'allowed-scripts.json': 'SCRIPT' };

export const normText = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const normName = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const hashOf = (s) => crypto.createHash('sha256').update(normText(s)).digest('hex').slice(0, 16);
const stable = (v) => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter((k) => !k.startsWith('_')).sort().map((k) => [k, stable(v[k])])) : v);
/** The hash of one list entry (its own fields; annotations starting with "_" left out). */
export const entryHash = (file, entry) => crypto.createHash('sha256').update(`${file}|${JSON.stringify(stable(entry))}`).digest('hex').slice(0, 16);

/** "OK CODE gradient heading" -> { kind: 'CODE', what: 'gradient heading' }, else null. */
export function okComment(text) {
  const m = /^OK\s+([A-Z]+)\s+([\s\S]+)$/.exec(String(text ?? '').trim());
  return m && OK_KINDS.includes(m[1]) ? { kind: m[1], what: m[2].trim() } : null;
}
/** EVERY "OK <KIND> <what>" in one comment (owner 9 Dec 2026, Stacy's card: "OK FAULTS all OK PUBLISH home, masshealth,
 *  contact" = two OKs in one comment): the comment starts with an OK; each later "OK <KIND>" (a known kind, in
 *  capitals) starts the next one. -> [{ kind, what }] ([] when the comment does not start with an OK). */
export function okComments(text) {
  const t = String(text ?? '').trim(); if (!okComment(t)) return [];
  const at = [...t.matchAll(new RegExp(`(?:^|\\s)OK\\s+(${OK_KINDS.join('|')})\\s+`, 'g'))];
  return at.map((m, i) => ({ kind: m[1], what: t.slice(m.index + m[0].length, i + 1 < at.length ? at[i + 1].index : t.length).trim() })).filter((x) => x.what);
}
/** The OKs of one kind in a comment (okComments). */
export const oksOf = (text, kind) => okComments(text).filter((x) => x.kind === kind);
/** A comment the owner wrote on the board (only server/board.js addComment sets these marks). */
export const boardComment = (c) => !!c && (c.from === 'board' || c.by === 'owner');

/** The owner's board comment "OK REBUILD <page>" on the card (owner 8 Dec 2026, item 15: a whole page is rebuilt only for
 * a real redesign with his OK), or null. The page is named by its address (a "-vN" mark may be left out). */
export function rebuildApproval(comments, page) {
  const want = normName(String(page).replace(/-(v\d+|new-build)$/i, ''));
  return (comments ?? []).find((c) => boardComment(c) && oksOf(c.text, 'REBUILD').some((ok) => [normName(ok.what), normName(ok.what.replace(/-(v\d+|new-build)$/i, ''))].some((w) => w === normName(page) || w === want)))
    ?? answeredOk(comments, 'REBUILD', page);
}

// A SHORT OK ANSWERS THE QUESTION (14 Dec 2026, alexmorgan: the tool asked "please write OK REBUILD home / OK REBUILD
// about / OK REBUILD contact", he answered "OK REBUILD" twice, and was asked again each time; 12 hours lost). A bare
// "OK <KIND>" (any case, no page) covers exactly the pages the tool's newest request (within 24 h before it) named as
// "OK <KIND> <page>". The pages are still named, by the question he answered; nothing else is covered.
const ASK_WINDOW_MS = 24 * 3600e3;
/** The pages a tool comment asks for as "OK <KIND> <page>" (pure) -> normName list. */
export const askedPages = (text, kind) => [...String(text ?? '').matchAll(new RegExp(`\\bOK ${kind}\\s+([a-z0-9][a-z0-9-]*)`, 'gi'))].map((m) => normName(m[1].replace(/-(v\d+|new-build)$/i, '')));
/** The owner's bare "OK <KIND>" that answers the tool's newest request naming this page, or null (pure). */
export function answeredOk(comments, kind, page) {
  const list = comments ?? []; const want = normName(String(page).replace(/-(v\d+|new-build)$/i, ''));
  const bare = new RegExp(`^\\s*ok(?:ay)?\\s+${kind}\\s*[.!]*\\s*$`, 'i');
  for (let i = 0; i < list.length; i++) {
    const c = list[i]; if (!boardComment(c) || !bare.test(String(c.text ?? ''))) continue;
    const t = Date.parse(c.at ?? 0);
    for (let k = i - 1; k >= 0; k--) {
      const q = list[k]; if (t - Date.parse(q.at ?? 0) > ASK_WINDOW_MS) break;
      if (boardComment(q)) continue;
      const pages = askedPages(q.text, kind); if (!pages.length) continue;
      if (pages.includes(want) || pages.includes('all')) return c;
      break; // the newest request that names pages decides
    }
  }
  return null;
}

/** The owner's board comment "OK FAULTS <page>" (or "OK FAULTS all") on the card, or null (owner 9 Dec 2026: "Stacy
 * publishes everything now as it is; faults are fixed later": the page is built and published with its faults left;
 * the fault gates log them instead of refusing). Never covers a hard rule: publishing still needs "OK PUBLISH", an
 * owner-managed page is still never touched. */
export function faultsApproval(comments, page) {
  const want = normName(String(page).replace(/-(v\d+|new-build)$/i, ''));
  return (comments ?? []).find((c) => boardComment(c) && oksOf(c.text, 'FAULTS').some((ok) => {
    const names = ok.what.split(/[,;]|\band\b/).map((w) => normName(w.replace(/-(v\d+|new-build)$/i, ''))).filter(Boolean);
    return names.some((w) => w === 'all' || w === 'all pages' || w === normName(page) || w === want); }))
    ?? answeredOk(comments, 'FAULTS', page);
}
/** faultsApproval for a card by its id (reads its comments). */
export const faultsOk = (clientId, page, { data = DATA_DIR } = {}) => faultsApproval(cardComments(clientId, { data }), page);

/** HIS DESIGN APPROVAL IS THE OK (owner 15 Dec 2026, tool chat: "If I approve the design its mean its okay so you need to
 *  work on it as much as you can stopping right away is not the solution" -> "yes build this rule into the tool").
 *  Before, each difference the checks could not accept needed its own board comment "OK ACCEPT <name>" (Northwind: about 20
 *  for 5 pages) and the pages waited for hours. Now his design approval on the board (job.design.approved, approvedBy
 *  "owner (board)", set only by server/free-design.js approveFreeDesign) approves every difference to THAT design the
 *  worker could not remove with native Squarespace: the page goes on. Never covers: publishing (OK PUBLISH), new photos
 *  or words, code, or the always-fail items (exceptions.mjs neverExcept). -> { at } or null (pure). */
export function designApproval(job) {
  const d = job?.design;
  return d?.approved === true && /^owner \(board\)/.test(String(d.approvedBy ?? '')) ? { at: d.approvedAt ?? null } : null;
}
/** designApproval for a card by its id (reads data/clients/<id>/job.json). */
export function designOk(clientId, { data = DATA_DIR } = {}) {
  if (!clientId) return null;
  try { return designApproval(JSON.parse(fs.readFileSync(path.join(data, 'clients', clientId, 'job.json'), 'utf8'))); } catch { return null; }
}

/** The comments of a card (data/clients/<id>/job.json), [] when none. */
export function cardComments(clientId, { data = DATA_DIR } = {}) {
  if (!clientId) return [];
  try { return JSON.parse(fs.readFileSync(path.join(data, 'clients', clientId, 'job.json'), 'utf8')).comments ?? []; } catch { return []; }
}

/**
 * Does comment `commentId` approve the thing? -> { ok, why, commentId, at, text }. kind = 'CODE' | 'CSS' | ...;
 * name = the thing's name: the comment's words after the kind must contain it (case, signs and spaces ignored).
 */
export function commentApproval(comments, commentId, { kind = null, name = '', within = false } = {}) {
  const bad = (why) => ({ ok: false, why, commentId: commentId ?? null });
  if (!commentId) return bad('no commentId (an "OK ..." comment of the owner on the card)');
  const c = (comments ?? []).find((x) => x && x.id === commentId);
  if (!c) return bad(`comment ${commentId} is not on the card`);
  if (!boardComment(c)) return bad(`comment ${commentId} was not written by the owner on the board`);
  // (every OK in the comment counts: okComments)
  const oks = okComments(c.text); const ok = (kind ? oks.find((x) => x.kind === kind) : null) ?? oks[0] ?? null;
  if (!ok) return bad(`comment ${commentId} does not start with "OK <${OK_KINDS.join('|')}> "`);
  if (kind && ok.kind !== kind) return bad(`comment ${commentId} approves "${ok.kind}", not "${kind}"`);
  // within: the comment's words are part of the name (a CSS part "OK CSS header" for the part "header: site-wide ...")
  const names = (x) => (within ? normName(name).includes(normName(x.what)) && normName(x.what) : normName(x.what).includes(normName(name)));
  if (name && !oks.filter((x) => !kind || x.kind === kind).some(names)) return bad(`comment ${commentId} ("${normText(c.text).slice(0, 60)}") does not name "${name}"`);
  return { ok: true, why: null, commentId, at: c.at ?? null, text: normText(c.text).slice(0, 120) };
}

// ---------------------------------------------------------------- legacy entries (before W2)
export const legacyFile = (clientId, data = DATA_DIR) => path.join(data, 'clients', clientId, 'design', 'approvals-before-w2.json');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
/** The hashes of the entries that existed before W2 (Set). */
export const legacyHashes = (clientId, data = DATA_DIR) => new Set((readJson(legacyFile(clientId, data), {}).entries ?? []).map((e) => e.hash));

/** The list files of a client that carry approvals: design/allowed-code.json, allowed-scripts.json, pages/finish/accepted.json. */
export const approvalFiles = (clientId, data = DATA_DIR) => ({
  'allowed-code.json': path.join(data, 'clients', clientId, 'design', 'allowed-code.json'),
  'allowed-scripts.json': path.join(data, 'clients', clientId, 'design', 'allowed-scripts.json'),
  'accepted.json': path.join(data, 'clients', clientId, 'pages', 'finish', 'accepted.json'),
});

/** Writes approvals-before-w2.json ONCE (an existing file is never changed): every entry that exists now. */
export function writeLegacy(clientId, { data = DATA_DIR, now = new Date() } = {}) {
  const f = legacyFile(clientId, data);
  if (fs.existsSync(f)) return { kept: true, ...readJson(f, {}) };
  const entries = [];
  for (const [name, file] of Object.entries(approvalFiles(clientId, data))) {
    const list = readJson(file, []);
    for (const e of Array.isArray(list) ? list : []) entries.push({ file: name, hash: entryHash(name, e), what: normText(e.name ?? e.match ?? e.pattern ?? '').slice(0, 80), words: normText(e.ownerDecision ?? e.reason ?? '').slice(0, 160) });
  }
  if (!entries.length) return { written: false, entries };
  const rec = { at: now.toISOString(), note: 'work order 3 W2 F: entries that existed before real approvals. They keep working for parts already on a page; nothing NEW is approved by them.', entries };
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${JSON.stringify(rec, null, 1)}\n`);
  return { written: true, ...rec };
}

// ---------------------------------------------------------------- the approved-design snapshot (design-approve)
export const snapshotFile = (clientId, data = DATA_DIR) => path.join(data, 'clients', clientId, 'design', 'approved-snapshot.json');
const filesIn = (dir, rx) => { try { return fs.readdirSync(dir).filter((f) => rx.test(f)).sort().map((f) => path.join(dir, f)); } catch { return []; } };

/** The snapshot of the design as it is now: block lists, look-kit CSS parts (design/look/*.css), code parts (design/look/code/*.html). */
export function takeSnapshot(clientId, { data = DATA_DIR, now = new Date() } = {}) {
  const d = path.join(data, 'clients', clientId, 'design');
  const rel = (f) => path.relative(d, f).replace(/\\/g, '/');
  const lists = Object.fromEntries(filesIn(path.join(d, 'layout'), /\.json$/).map((f) => [rel(f), hashOf(fs.readFileSync(f, 'utf8'))]));
  const css = filesIn(path.join(d, 'look'), /\.css$/).flatMap((f) => cssParts(fs.readFileSync(f, 'utf8')).filter((p) => normText(p.text)).map((p) => ({ file: rel(f), heading: p.heading, hash: hashOf(p.text) })));
  const code = filesIn(path.join(d, 'look', 'code'), /\.html$/).map((f) => ({ file: rel(f), name: path.basename(f, '.html'), hash: hashOf(fs.readFileSync(f, 'utf8')), text: normText(fs.readFileSync(f, 'utf8')) }));
  return { at: now.toISOString(), lists, css, code };
}

/** Stores the snapshot (at the owner's design approval). Returns it. */
export function storeSnapshot(clientId, { data = DATA_DIR, now = new Date() } = {}) {
  const s = takeSnapshot(clientId, { data, now });
  fs.mkdirSync(path.dirname(snapshotFile(clientId, data)), { recursive: true });
  fs.writeFileSync(snapshotFile(clientId, data), `${JSON.stringify(s, null, 1)}\n`);
  return s;
}
export const readSnapshot = (clientId, data = DATA_DIR) => readJson(snapshotFile(clientId, data), null);

/** Does a CSS part's text match a part of the approved design? */
export const snapshotCssOk = (text, snap) => !!snap && (snap.css ?? []).some((p) => p.hash === hashOf(text));
/** Does a code block's html hold a code part of the approved design (the whole part, whitespace ignored)? */
export const snapshotCodeOk = (html, snap) => !!snap && (snap.code ?? []).some((p) => p.text && normText(html).includes(p.text));

// ---------------------------------------------------------------- one entry
/**
 * The approval of one list entry -> { via: 'comment' | 'legacy' | null, commentId, at, why }.
 * file = 'allowed-code.json' | 'allowed-scripts.json' | 'accepted.json'.
 */
export function entryApproval(entry, { file, comments = [], legacy = new Set() } = {}) {
  const kind = file === 'accepted.json' ? 'ACCEPT' : LIST_KINDS[file] ?? null;
  const name = entry?.name ?? entry?.match ?? entry?.pattern ?? '';
  if (entry?.commentId) {
    const c = commentApproval(comments, entry.commentId, { kind, name });
    return c.ok ? { via: 'comment', commentId: c.commentId, at: c.at, why: null } : { via: null, commentId: entry.commentId, at: null, why: c.why };
  }
  if (legacy.has(entryHash(file, entry))) return { via: 'legacy', commentId: null, at: null, why: 'an entry from before W2: keeps working for parts already on a page, approves nothing new' };
  return { via: null, commentId: null, at: null, why: `a NEW entry needs "commentId": the owner's board comment "OK ${kind ?? '...'} ${name || '<name>'}"` };
}

/**
 * Is an entry approved? mode 'gate' = for what a page already has (legacy counts); mode 'save' = for something NEW
 * (only the snapshot or a real comment). An entry WITHOUT the _approval mark (a list passed straight in, e.g. by a test)
 * is treated as legacy when it carries the owner's words.
 */
export function entryOk(a, mode = 'gate') {
  if (!a) return false;
  const via = a._approval ? a._approval.via : (String(a.ownerDecision ?? '').trim() ? 'legacy' : null);
  if (via === 'comment' || via === 'snapshot') return true;
  return via === 'legacy' && mode === 'gate';
}

/** The entries of one approval file of a client, each with its _approval. */
export function annotatedList(clientId, file, { data = DATA_DIR, comments = null, legacy = null } = {}) {
  const list = readJson(approvalFiles(clientId, data)[file], []);
  const cm = comments ?? cardComments(clientId, { data }); const lg = legacy ?? legacyHashes(clientId, data);
  return (Array.isArray(list) ? list : []).map((e) => ({ ...e, _approval: entryApproval(e, { file, comments: cm, legacy: lg }) }));
}

/** The entries of one approval file that count in the GATE (a real comment, or listed before W2) and the ones that do
 * not (a new entry without the owner's "OK" comment): { ok: [entries], refused: [{ entry, why }] }. */
export function approvedEntries(clientId, file, { data = DATA_DIR, comments = null, legacy = null } = {}) {
  const ok = []; const refused = [];
  for (const e of annotatedList(clientId, file, { data, comments, legacy })) {
    const { _approval: a, ...entry } = e;
    if (entryOk(e, 'gate')) ok.push(entry); else refused.push({ entry, why: a.why });
  }
  return { ok, refused };
}

/** The record of a built page (W2): data/clients/<id>/design/layout/<page>.built.json { units, reasons: { offsets,
 * phoneCopies } }. The save step and the finish gate read the SAME reasons (the gate's numbers list each "why"). */
export const builtFile = (clientId, page, data = DATA_DIR) => path.join(data, 'clients', clientId, 'design', 'layout', `${String(page).replace(/^new-/, '')}.built.json`);
export function readBuilt(clientId, page, { data = DATA_DIR } = {}) {
  const j = readJson(builtFile(clientId, page, data), {}) ?? {};
  // 13 Dec 2026: the transforms the block list DECLARES (designs) stay in the record; before, the gate lost them and every
  // declared Scale (owner method: ~90% for even inner space in a card) was an open CODE RULE item
  return { units: j.units ?? [], reasons: { offsets: j.reasons?.offsets ?? {}, phoneCopies: j.reasons?.phoneCopies ?? {}, designs: j.reasons?.designs ?? [] } };
}
/** After a page save: the job's reasons are added to the page's record (a block's newer reason replaces its older one). */
export function recordReasons(clientId, page, reasons, { data = DATA_DIR, units = null } = {}) {
  if (!clientId || !page || !reasons || !(Object.keys(reasons.offsets ?? {}).length || Object.keys(reasons.phoneCopies ?? {}).length || Array.isArray(reasons.designs) || units)) return null;
  const f = builtFile(clientId, page, data); const j = readJson(f, {}) ?? {};
  const out = { ...j, ...(units ? { units } : {}), reasons: { offsets: { ...(j.reasons?.offsets ?? {}), ...(reasons.offsets ?? {}) }, phoneCopies: { ...(j.reasons?.phoneCopies ?? {}), ...(reasons.phoneCopies ?? {}) }, designs: reasons.designs ?? j.reasons?.designs ?? [] } }; // the newest list's declared transforms replace the older ones
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `${JSON.stringify(out, null, 1)}\n`);
  return f;
}

/** Every approval of a client, for the reports ("each approval with its comment id and date"). */
export function approvalReport(clientId, { data = DATA_DIR } = {}) {
  const rows = [];
  for (const file of Object.keys(approvalFiles(clientId, data))) for (const e of annotatedList(clientId, file, { data })) rows.push({ file, what: normText(e.name ?? e.match ?? e.pattern ?? '').slice(0, 70), via: e._approval.via ?? 'NOT APPROVED', commentId: e._approval.commentId, at: e._approval.at, why: e._approval.why });
  const snap = readSnapshot(clientId, data);
  if (snap) rows.push({ file: 'approved-snapshot.json', what: `${(snap.css ?? []).length} CSS part(s), ${(snap.code ?? []).length} code part(s), ${Object.keys(snap.lists ?? {}).length} block list(s)`, via: 'snapshot', commentId: null, at: snap.at, why: null });
  return rows;
}
export const approvalLine = (r) => `APPROVAL ${r.via}${r.commentId ? ` comment ${r.commentId}` : ''}${r.at ? ` ${String(r.at).slice(0, 16)}` : ''}: ${r.file} "${r.what}"${r.via === 'NOT APPROVED' && r.why ? ` (${r.why})` : ''}`;

/** The CSS guard's refused parts that the owner approved anyway: by the approved-design snapshot (the same text) or by
 * the job's css.commentId ("OK CSS <words of the part heading>"). parts = [{ heading, text }] -> { ok, lines } */
export function cssPartsApproval(parts, { client = null, commentId = null, comments = null, data = DATA_DIR } = {}) {
  const snap = client ? readSnapshot(client, data) : null; const cm = comments ?? cardComments(client, { data });
  const lines = []; let ok = true;
  for (const p of parts ?? []) {
    if (snapshotCssOk(p.text, snap)) { lines.push(`"${p.heading.slice(0, 60)}": in the approved design (snapshot ${String(snap.at).slice(0, 16)})`); continue; }
    let c = commentApproval(cm, commentId, { kind: 'CSS', name: p.heading, within: true });
    // THE OWNER'S OK PASSES THROUGH (owner 8 Dec 2026, item 22: "OK CSS font: Great Vibes" must reach the builder, whose
    // job names no commentId): without a matching job commentId, his own board comment "OK CSS <words>" on the card
    // whose words are in this part's heading approves it (at least 8 letters of words: never a one-word OK for all)
    if (!c.ok) { const own = ownerCssComment(cm, p.heading); if (own) c = commentApproval(cm, own.id, { kind: 'CSS', name: p.heading, within: true }); }
    // HIS FONT OK COVERS EVERY PART OF THAT FONT (Stacy chat 9 Dec 2026: "OK CSS font: Great Vibes" did not reach the
    // kit's "heading script words" and "script line" parts, whose headings do not name the font): a part whose only
    // font is the approved one, with no text size and no colour code (1. TEXT: sizes native, site colours only)
    if (!c.ok) { const f = ownerFontComment(cm, p.text); if (f) c = { ok: true, commentId: f.id, at: f.at ?? null }; }
    if (c.ok) lines.push(`"${p.heading.slice(0, 60)}": owner comment ${c.commentId} (${String(c.at).slice(0, 16)})`); else { ok = false; lines.push(`"${p.heading.slice(0, 60)}": NOT approved (${c.why})`); }
  }
  return { ok, lines };
}
/** The owner's latest board comment "OK CSS <words>" whose words are part of this CSS part heading (pure), or null. */
export function ownerCssComment(comments, heading) {
  const h = normName(heading);
  return [...(comments ?? [])].reverse().find((x) => { if (!boardComment(x)) return false; const ok = okComment(x.text); const w = ok?.kind === 'CSS' ? normName(ok.what) : ''; return w.replace(/ /g, '').length >= 8 && h.includes(w); }) ?? null;
}

/** The owner's latest board comment "OK CSS font: <family>" that covers this CSS part (pure), or null: every font-family
 * in the part names that family first, it sets only the letters' look (FONT_OK_PROPS: no text size, no font shorthand,
 * nothing hidden) and no colour code. */
const FONT_OK_PROPS = new Set(['font-family', 'font-weight', 'font-style', 'letter-spacing', 'line-height', 'color']);
export function ownerFontComment(comments, cssText) {
  const decls = declarationsOf(cssText);
  const fams = decls.filter((d) => d.prop === 'font-family').map((d) => d.value.split(',')[0].replace(/["']/g, '').trim().toLowerCase());
  if (!fams.length || new Set(fams).size !== 1) return null;
  if (decls.some((d) => !FONT_OK_PROPS.has(d.prop) || colourCode(d.value))) return null;
  return [...(comments ?? [])].reverse().find((x) => { if (!boardComment(x)) return false; const ok = okComment(x.text); const m = ok?.kind === 'CSS' ? /^font\s*:?\s*(.+)$/i.exec(ok.what) : null; return !!m && m[1].replace(/["'.]/g, '').trim().toLowerCase() === fams[0]; }) ?? null;
}

// ---------------------------------------------------------------- the round limit
/** The owner's OK for a page past the round limit: a board comment "OK ROUND <n> <page>" on the card. */
export function roundApproval(comments, { round, page }) {
  const c = [...(comments ?? [])].reverse().find((x) => boardComment(x) && okComment(x.text)?.kind === 'ROUND' && normName(okComment(x.text).what) === normName(`${round} ${page}`));
  return c ? { ok: true, commentId: c.id, at: c.at } : { ok: false, why: `no board comment "OK ROUND ${round} ${page}" of the owner on the card` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, id] = process.argv.slice(2);
  const clients = id ? [id] : (() => { try { return fs.readdirSync(path.join(DATA_DIR, 'clients')).filter((x) => fs.existsSync(path.join(DATA_DIR, 'clients', x, 'job.json'))); } catch { return []; } })();
  if (cmd === 'legacy') {
    for (const c of clients) { const r = writeLegacy(c); if (!(r.entries ?? []).length) continue; console.log(`${c}: ${r.kept ? 'kept' : 'written'} ${r.entries.length} entr${r.entries.length === 1 ? 'y' : 'ies'} from before W2 (parts already on a page only):`); for (const e of r.entries) console.log(`  - ${e.file}: "${e.what}"${e.words ? ` (${e.words.slice(0, 90)})` : ''}`); }
  } else if (cmd === 'snapshot' && id) { const s = storeSnapshot(id); console.log(`${id}: snapshot stored: ${Object.keys(s.lists).length} block list(s), ${s.css.length} CSS part(s), ${s.code.length} code part(s)`); }
  else if (cmd === 'show' && id) { for (const r of approvalReport(id)) console.log(approvalLine(r)); }
  else { console.log('usage: node squarespace/approvals.mjs legacy [clientId] | snapshot <clientId> | show <clientId>'); process.exitCode = 2; }
}
