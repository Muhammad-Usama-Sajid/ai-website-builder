// OWNER-APPROVED EXCEPTIONS PER CLIENT (owner 8 Dec 2026, tool consolidation item 20): "a client file (e.g. site.json
// "exceptions") where approved exceptions are listed (e.g. a seal and a badge on a photo seam, the lines touching text in the
// 2 four-column strips, the Contact card over the hero edge with Offset). The checks accept a listed exception and still
// fail on everything else."
//
// data/clients/<id>/design/layout/site.json:
//   "exceptions": [{ "name": "home seal on the seam", "page": "home-v2", "match": "<regex on the fault text>",
//                    "why": "<what it is and why it stays>", "commentId": "<his board comment "OK ACCEPT <name>">" }]
// - ONE page per entry ("page"; "home" also covers its build copy "home-v2"), a NARROW match (a block key / id in it);
// - counts only with his own board comment "OK ACCEPT <name>" (approvals.mjs; never a chat's own word), or since 15 Dec
//   2026 with "by": "design" and NO commentId: his design approval on the board is the OK (owner: "If I approve the design
//   its mean its okay ... stopping right away is not the solution"); the worker adds it with grid-design.mjs except;
// - used by: the list check (layout-check checkPage), the try and the after-save check (quick.mjs), the build's live
//   check (build-from-layout) and the finish gate (finish-page: before its always-fail list, his word wins there);
// - NEVER excepted (neverExcept): hidden styling, code share, an empty code block, a script, a change-only fault, a
//   refusal, banned words and photo rules, and any CODE RULE item but an Offset one. An Offset item and the CODE TEXT of a
//   small code card ARE allowed (the owner's Contact card over the hero edge, 8 Dec 2026).
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { commentApproval, cardComments, designOk } from './approvals.mjs';

export const NEVER_EXCEPT = /hidden styling|CODE (?:SHARE|EMPTY)\b|\bscript\b|CHANGE-ONLY|REFUSED|banned word|women|nudity|NOT SAVED|STOPPED/i;
/** May no exception ever accept this item? A CODE RULE item only when it is about an Offset (its words before "->"). */
export const neverExcept = (t) => { const s = String(t); const head = s.split(' -> ')[0]; return NEVER_EXCEPT.test(head) || (/^CODE RULE\b/i.test(s) && !(/\boffset\b/i.test(head) && !/\b(scale|skew|rotate)\b/i.test(head))); };
// 15 Dec 2026 (Northwind, page-only live site): the hidden build page "new-<page>" is the build copy of "<page>" too; the
// gate runs as "<page>" and every exception was written for "new-<page>", so none counted there
const basePage = (p) => String(p ?? '').replace(/^\/+/, '').replace(/^new-/i, '').replace(/-(v\d+|new-build)$/i, '');

/** Problems of the exception list itself (pure): each is a fault of the list check. */
export function exceptionProblems(list) {
  const out = [];
  if (list == null) return out;
  if (!Array.isArray(list)) return ['site.json exceptions: a list of { name, page, match, why, commentId }'];
  list.forEach((e, i) => {
    const at = `site.json exceptions[${i}]${e?.name ? ` "${e.name}"` : ''}`;
    if (!e || typeof e !== 'object') { out.push(`${at}: not an entry`); return; }
    for (const k of ['name', 'page', 'match', 'why']) if (!String(e[k] ?? '').trim()) out.push(`${at}: needs "${k}"`);
    if (e.page === '*' || /[*?]/.test(String(e.page ?? ''))) out.push(`${at}: ONE page per exception (no "*")`);
    let re = null; try { re = new RegExp(e.match, 'i'); } catch (err) { out.push(`${at}: match is not a regex (${err.message})`); }
    if (re && (String(e.match).replace(/[.*+?^${}()|[\]\\\s]/g, '').length < 6 || re.test('') || re.test('x'))) out.push(`${at}: match "${e.match}" is too broad (name the block / part, e.g. "s1 seal")`);
    if (!e.commentId && e.by !== 'design') out.push(`${at}: needs "commentId", his board comment "OK ACCEPT ${e.name ?? '<name>'}" (or "by": "design": his design approval)`);
  });
  return out;
}

/** The exceptions of a client with their approval: [{ ...entry, re, approved, why }] (reads site.json and the card). */
export function readExceptions(client, { data = DATA, site = null, comments = null } = {}) {
  let s = site;
  if (!s) { try { s = JSON.parse(fs.readFileSync(path.join(data, 'clients', client, 'design', 'layout', 'site.json'), 'utf8')); } catch { s = {}; } }
  return approveExceptions(s?.exceptions, comments ?? cardComments(client, { data }), { design: designOk(client, { data }) });
}

/** Each entry with its approval (pure): his board comment "OK ACCEPT <name>" approves it, or (owner 15 Dec 2026, "by":
 *  "design") his design approval on the board (approvals.mjs designApproval; design = { at } or null). */
export function approveExceptions(list, comments = [], { design = null } = {}) {
  if (!Array.isArray(list)) return [];
  return list.filter((e) => e && typeof e === 'object').map((e) => {
    let re = null; try { re = new RegExp(e.match, 'i'); } catch { /* exceptionProblems names it */ }
    const bad = exceptionProblems([e]);
    const c = bad.length ? { ok: false, why: bad[0] }
      : e.by === 'design' && !e.commentId ? (design ? { ok: true, at: design.at } : { ok: false, why: 'the design is not approved by the owner on the board yet' })
        : commentApproval(comments, e.commentId, { kind: 'ACCEPT', name: e.name });
    return { ...e, re, approved: !!c.ok && !!re, why: e.why, refusedWhy: c.ok ? null : c.why, ...(e.by === 'design' && c.ok ? { designAt: c.at } : {}) };
  });
}

/** ONE FAULT ID (owner 9 Dec 2026: "an exception has ONE fault id that the check rounds, the gate and the builder all use
 *  the same way"; the builder's record wrote "DESIGN 1024px s1 b2: ...", the look round "1024px: s1 b2: ..."): a fault
 *  line without its report's prefix ("- FAULT", "DESIGN") and with its width as "<n>px:" (pure). An exception's
 *  "match" is written for this form; applyExceptions uses it everywhere. */
export const faultId = (t) => gateLookForm(String(t ?? '').replace(/^\s*-?\s*(?:FAULT\s+)?(?:DESIGN\s+)?/, '')).replace(/^(\d+px):?\s+/, '$1: ').trim();
/** THE GATE'S LOOK ITEM IN THE LOOK ROUND'S FORM (15 Dec 2026, Northwind new-home 18:05: 0 of 15 accepted): the finish gate
 *  writes `LOOK 1440px overlap 15px ""(media)" x "TEXT"" [ids] (side room)`, a look round / save writes
 *  `1440px: LOOK 15px overlap "(media)" x "TEXT"`; an exception made in a look round must accept the gate's item (pure). */
export const gateLookForm = (s) => {
  const m = /^LOOK (\d+)px ([\w-]+)(?: (-?\d+)px)?(?: "(.*)")?(?: \[[^\]]*\])?(?: \([\w -]+ room\))?\s*$/.exec(s);
  return m ? `${m[1]}px: LOOK ${m[3] ?? 0}px ${m[2]}${m[4] != null ? ` ${m[4]}` : ''}` : s;
};
/** Splits faults into kept and accepted by the approved exceptions of this page (pure). text(f) = the fault's words. */
export function applyExceptions(faults, list, { page, text = (f) => String(f) } = {}) {
  const kept = []; const accepted = [];
  const mine = (list ?? []).filter((e) => e.approved && e.re && (e.page === page || basePage(e.page) === basePage(page)));
  for (const f of faults ?? []) {
    const t = text(f); const id = faultId(t);
    const e = neverExcept(t) ? null : mine.find((x) => x.re.test(id) || x.re.test(t));
    if (e) accepted.push({ fault: f, name: e.name, why: e.why, commentId: e.commentId, by: e.by ?? null, designAt: e.designAt ?? null }); else kept.push(f);
  }
  return { kept, accepted };
}

/** One report line per accepted fault. */
export const acceptedLine = (a, text = (f) => String(f)) => (a.by === 'design' && !a.commentId
  ? `DESIGN-APPROVED DIFFERENCE "${a.name}" (his design approval ${String(a.designAt ?? '').slice(0, 10)}): ${text(a.fault)} (${a.why})`
  : `OWNER EXCEPTION "${a.name}" (comment ${a.commentId}): ${text(a.fault)} (${a.why})`);

// ---------------------------------------------------------------- THE CLIENT'S OWN SITE CODE (item 25)
// Owner 8 Dec 2026 (tool consolidation item 25): "Client's own site code (e.g. Google tag, chat script): an approved
// exception per client, so the gate does not ask to remove it."
//   site.json "clientCode": [{ "name": "Google tag", "match": ["G-AB12CD34EF"], "where": "site" | "page",
//                              "page": "<slug, only for page code>", "why": "<whose code and why it stays>",
//                              "commentId": "<his board comment "OK ACCEPT <name>">" }]
// Only CODE INJECTION is judged this way (the gate's "CODE RULE code injection" item): the <script> / <noscript> /
// <link> / <iframe> / <meta> pieces holding one of the entry's match words are taken out, and whatever is left is still
// judged (a look script next to the Google tag still fails). Never a code block, never Custom CSS.

/** Problems of the clientCode list itself (pure). */
export function clientCodeProblems(list) {
  const out = [];
  if (list == null) return out;
  if (!Array.isArray(list)) return ['site.json clientCode: a list of { name, match, why, commentId }'];
  list.forEach((e, i) => {
    const at = `site.json clientCode[${i}]${e?.name ? ` "${e.name}"` : ''}`;
    if (!e || typeof e !== 'object') { out.push(`${at}: not an entry`); return; }
    for (const k of ['name', 'why']) if (!String(e[k] ?? '').trim()) out.push(`${at}: needs "${k}"`);
    const m = [].concat(e.match ?? []).map(String);
    if (!m.length || m.some((x) => x.trim().length < 6)) out.push(`${at}: "match" = the code's own id or address (6+ letters each, e.g. "G-AB12CD34EF")`);
    if (e.where != null && !['site', 'page'].includes(e.where)) out.push(`${at}: where is "site" or "page"`);
    if (!e.commentId) out.push(`${at}: needs "commentId", his board comment "OK ACCEPT ${e.name ?? '<name>'}"`);
  });
  return out;
}

/** The client's own code entries with their approval (pure): only his board comment "OK ACCEPT <name>" approves one. */
export function approveClientCode(list, comments = []) {
  if (!Array.isArray(list)) return [];
  return list.filter((e) => e && typeof e === 'object').map((e) => {
    const bad = clientCodeProblems([e]);
    const c = bad.length ? { ok: false, why: bad[0] } : commentApproval(comments, e.commentId, { kind: 'ACCEPT', name: e.name });
    return { ...e, matches: [].concat(e.match ?? []).map(String), approved: !!c.ok, refusedWhy: c.ok ? null : c.why };
  });
}

/** The client's own code of a client (reads site.json and the card). */
export function readClientCode(client, { data = DATA, site = null, comments = null } = {}) {
  let s = site;
  if (!s) { try { s = JSON.parse(fs.readFileSync(path.join(data, 'clients', client, 'design', 'layout', 'site.json'), 'utf8')); } catch { s = {}; } }
  if (!Array.isArray(s?.clientCode) || !s.clientCode.length) return [];
  return approveClientCode(s.clientCode, comments ?? cardComments(client, { data }));
}

const PIECE = /<script\b[\s\S]*?<\/script\s*>|<noscript\b[\s\S]*?<\/noscript\s*>|<iframe\b[\s\S]*?<\/iframe\s*>|<link\b[^>]*>|<meta\b[^>]*>|<!--[\s\S]*?-->/gi;
/** A code injection text without the approved client code pieces (pure): { rest, taken: [names] }. Comments go too. */
export function withoutClientCode(text, entries, { where = 'site', page = '' } = {}) {
  const mine = (entries ?? []).filter((e) => e.approved && e.matches?.length && (e.where ?? 'site') === where && (where !== 'page' || !e.page || e.page === page || basePage(e.page) === basePage(page)));
  const taken = new Set();
  const rest = String(text ?? '').replace(PIECE, (piece) => {
    if (piece.startsWith('<!--')) return '';
    const e = mine.find((x) => x.matches.some((m) => piece.includes(m)));
    if (!e) return piece;
    taken.add(e.name); return '';
  });
  return { rest: rest.trim(), taken: [...taken] };
}
