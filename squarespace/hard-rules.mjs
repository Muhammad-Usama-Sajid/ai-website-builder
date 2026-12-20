// THE OWNER'S HARD RULES AS CHECKS (W6, owner 5 Dec 2026: "mechanical rules: make sure a check enforces each one").
// CLAUDE.md keeps one line per rule; this file is what makes them true:
//   - Bloom is never touched: every page save and every Custom CSS save on the Bloom card is refused, unless the
//     owner wrote "OK BLOOM <what>" on the card within 24 hours (his explicit word);
//   - never publish / switch pages without his OK: switch-pages.js needs his "OK PUBLISH <what>" within 24 hours;
//   - never the video editor's name in website, Trello or board work: the words in data/private/banned-words.txt
//     (out of git, filled in by the owner, one per line) are refused in page saves, list words, Trello comments,
//     board comments of the tool, and the scan (node squarespace/hard-rules.mjs scan) run by the quick full test;
//   - OWNER-MANAGED PAGES (owner, 9 Dec 2026): a page the owner finishes himself (config ownerManagedPages) is never
//     saved, re-measured or changed by the tool (ownerManagedRefusal, at the start of every page tool step).
// Pure functions + small readers; tests: test/hard-rules.test.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { okComment, oksOf, boardComment, cardComments } from './approvals.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OK_WITHIN_HOURS = 24;
export const BANNED_FILE = path.join(ROOT, 'data', 'private', 'banned-words.txt');

/** The owner's newest board comment "OK <kind> ..." on the card within `hours`, or null (pure). */
export function recentOk(comments, kind, { now = Date.now(), hours = OK_WITHIN_HOURS } = {}) {
  // validUntil (owner 19 Dec 2026, scripts/owner-said.mjs --days, at most 7 days): an OK he gave in the chat for LATER
  const fresh = (c) => now - Date.parse(c.at ?? 0) <= hours * 3600e3
    || (c.validUntil && now <= Date.parse(c.validUntil) && Date.parse(c.validUntil) - Date.parse(c.at ?? 0) <= 7 * 86400e3);
  const hits = (comments ?? []).filter((c) => boardComment(c) && oksOf(c.text, kind).length > 0 && fresh(c));
  return hits.length ? hits[hits.length - 1] : null;
}

/** The FINAL cards (the owner finalized the site: Bloom): data/trello-sync/config.json finalCards (no client id in code). */
export function finalCards({ file = path.join(ROOT, 'data', 'trello-sync', 'config.json') } = {}) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).finalCards ?? []; } catch { return []; }
}

/** null, or why a change on a FINAL card (Bloom) is refused (comments = that card's comments). The caller finds the card
 *  of a site address with code-rules.mjs clientOfSite. */
export function bloomRefusal(clientId, { comments = null, now = Date.now(), final = null } = {}) {
  if (!clientId || !(final ?? finalCards()).includes(clientId)) return null;
  const c = comments ?? cardComments(clientId);
  if (recentOk(c, 'BLOOM', { now })) return null;
  return 'refused: this site is FINAL (Bloom; config finalCards; archive/owner-rules/feedback-bloom-final-hands-off.md): nothing changes without the owner\'s board comment "OK BLOOM <what>" on its card (valid 24 hours)';
}

/** OWNER-MANAGED PAGES (owner, 9 Dec 2026: "the tool must NEVER save to, re-measure or change /services from now on;
 *  he finishes it himself"): data/trello-sync/config.json ownerManagedPages = { "<clientId>": { "<page>": "<why>" } }
 *  (no client id in code; only the owner adds or removes a page). */
export function ownerManagedPages({ file = path.join(ROOT, 'data', 'trello-sync', 'config.json') } = {}) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).ownerManagedPages ?? {}; } catch { return {}; }
}
/** null, or why a tool step on this page is refused (pure with `managed`). page = the page name the tools use
 *  ("services"); its copies and trial names ("services-v2", "zztrial-services") count too. */
export function ownerManagedRefusal(clientId, page, { managed = null } = {}) {
  const list = (managed ?? ownerManagedPages())[clientId] ?? {}; const p = String(page ?? '').toLowerCase().replace(/^\/+/, '');
  const hit = Object.keys(list).find((k) => { const n = k.toLowerCase(); return p === n || new RegExp(`^(?:zz[a-z]*-)?${n.replace(/[^a-z0-9]/g, '.')}(?:-v\\d+)?$`).test(p); });
  return hit ? `refused: page "${page}" is OWNER-MANAGED (${list[hit]}; data/trello-sync/config.json ownerManagedPages): the tool never saves to, re-measures or changes it; its fault lists stay as test data` : null;
}
/** Throws the refusal (the first line of every tool step that saves, measures or changes one page). */
export function assertNotOwnerManaged(clientId, page) { const why = ownerManagedRefusal(clientId, page); if (why) throw new Error(why); }

/** null, or why publishing / switching pages is refused (pure). */
export function publishRefusal(clientId, { comments = null, now = Date.now() } = {}) {
  const c = comments ?? cardComments(clientId);
  if (recentOk(c, 'PUBLISH', { now })) return null;
  return `refused: publishing / switching pages needs the owner's board comment "OK PUBLISH <what>" on card ${clientId} (valid 24 hours); nothing changed`;
}

/** The banned words (data/private/banned-words.txt; one per line, # = a note). [] when the file is missing. */
export function bannedWords({ file = BANNED_FILE } = {}) {
  let t = ''; try { t = fs.readFileSync(file, 'utf8'); } catch { return []; }
  return t.split(/\r?\n/).map((l) => l.replace(/#.*$/, '').trim()).filter((l) => l.length >= 2);
}

/** The banned words found in a text (whole words, any case; pure). */
export function bannedHits(text, words) {
  const s = String(text ?? '');
  return (words ?? []).filter((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}($|[^\\p{L}\\p{N}])`, 'iu').test(s));
}

/** Throws when a text holds a banned word (where = what is being sent; the word itself is never repeated). */
export function assertNoBanned(text, where, { words = bannedWords() } = {}) {
  const n = bannedHits(text, words).length;
  if (n) throw new Error(`refused: ${where} holds ${n} banned word(s) from data/private/banned-words.txt (owner's rule: never that name in website, Trello or board work)`);
}

/** Every text the tool wrote that the scan reads: the tool's own board comments (not the owner's, not copied client
 *  text), the knowledge files and the clients' block lists. -> [{ where, text }] */
export function scanSources({ root = ROOT } = {}) {
  const out = [];
  const clients = path.join(root, 'data', 'clients');
  for (const id of fs.existsSync(clients) ? fs.readdirSync(clients) : []) {
    try {
      const job = JSON.parse(fs.readFileSync(path.join(clients, id, 'job.json'), 'utf8'));
      (job.comments ?? []).forEach((c) => { if (!boardComment(c) && !/^(Trello comment|New card from Trello)/.test(String(c.text))) out.push({ where: `card ${id} comment ${c.id}`, text: c.text }); });
    } catch { /* no card */ }
    const lay = path.join(clients, id, 'design', 'layout');
    for (const f of fs.existsSync(lay) ? fs.readdirSync(lay).filter((x) => x.endsWith('.json')) : []) out.push({ where: `data/clients/${id}/design/layout/${f}`, text: fs.readFileSync(path.join(lay, f), 'utf8') });
  }
  const walk = (dir, rel) => { for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    if (e.isDirectory()) { if (e.name !== 'archive') walk(path.join(dir, e.name), `${rel}/${e.name}`); } else if (/\.(md|json)$/.test(e.name)) out.push({ where: `${rel}/${e.name}`, text: fs.readFileSync(path.join(dir, e.name), 'utf8') });
  } };
  walk(path.join(root, 'knowledge'), 'knowledge');
  out.push({ where: 'CLAUDE.md', text: fs.existsSync(path.join(root, 'CLAUDE.md')) ? fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8') : '' });
  return out;
}

/** The places that hold a banned word (pure over the sources). */
export const scanBanned = (sources, words) => (words?.length ? sources.filter((s) => bannedHits(s.text, words).length).map((s) => s.where) : []);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd] = process.argv.slice(2);
  if (cmd !== 'scan') { console.log('usage: node squarespace/hard-rules.mjs scan'); process.exit(2); }
  const words = bannedWords();
  if (!words.length) { console.log(`BANNED WORDS: ${path.relative(ROOT, BANNED_FILE)} is empty or missing (the owner fills it); nothing to scan`); process.exit(0); }
  const hits = scanBanned(scanSources(), words);
  for (const h of hits) console.log(`  BANNED WORD in ${h}`);
  console.log(hits.length ? `${hits.length} place(s) hold a banned word: remove it there` : `no banned word in the tool's texts (${words.length} word(s) checked)`);
  process.exitCode = hits.length ? 1 : 0;
}
