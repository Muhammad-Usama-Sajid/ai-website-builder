// ONE SEARCH OVER ALL KNOWLEDGE (owner 9 Dec 2026, point 5 "one source of truth": "knowledge find <words> searches ALL
// knowledge at once ... Before any CSS, code, workaround or 'not possible', the job must run it; the result is logged,
// and the gate fails if a CSS / code / workaround choice has no logged search").
//   node scripts/knowledge.mjs find "<words>" [--client <id>] [--for "code: <part>" | "css: <part>" | "workaround: <what>"]
//        every source at once (the native options map, the playbook with the owner methods, the look kit, the rules,
//        the owner's permissions and, with --client, that client's decisions); with --client the search is LOGGED in
//        data/clients/<id>/design/knowledge-searches.jsonl ("for" = the choice it is for).
// The gate (layout-check checkPage): a code part on a page or a CSS part of the site's look kit without a logged search
// "for" it = a fault ("NO KNOWLEDGE SEARCH"). Pure functions + the CLI; tests: test/knowledge.test.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadMap, findRows, rowText } from '../squarespace/sqsp-map.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** The knowledge files searched (one place each; the map is searched by its own rows). */
// THE RULES files of knowledge/FILES.md (plan step 3, 14 Dec 2026: the search read the old rules index, history, and NOT
// the rule book); test/knowledge-files.test.js keeps this list equal to FILES.md
export const SOURCES = ['knowledge/RULE-BOOK.md', 'knowledge/CURRENT-METHODS.md', 'knowledge/BAD-HABITS.md', 'knowledge/OWNER-PERMISSIONS.md', 'knowledge/CHECKS.md', 'knowledge/NATIVE-PLAYBOOK.md', 'knowledge/LOOK-KIT.md', 'knowledge/LAYOUT-LIST.md', 'knowledge/DESIGN-GUIDE.md', 'knowledge/DESIGN-THINKING.md', 'knowledge/WORKFLOW.md', 'knowledge/CAPABILITIES.md', 'knowledge/METHOD-TRIALS.md', 'knowledge/PLAN.md', 'knowledge/jobs/build.md', 'knowledge/jobs/delivery.md', 'knowledge/jobs/design.md', 'knowledge/jobs/revision.md', 'knowledge/jobs/shopify.md', 'knowledge/jobs/wix.md', 'knowledge/revisions-guide/RULES.md', 'knowledge/revisions-guide/STRICT-BUILD-CHECKLIST.md', 'knowledge/patterns/free-design-defaults.md', 'CLAUDE.md'];
const words = (s) => String(s ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** The lines of a text holding every word (pure) -> [{ line, text }]. */
export function linesWith(text, query) {
  const want = words(query); if (!want.length) return [];
  return String(text ?? '').split('\n').map((t, i) => ({ line: i + 1, text: t })).filter(({ text: t }) => { const have = new Set(words(t)); return want.every((w) => have.has(w) || [...have].some((h) => h.startsWith(w))); });
}

/** Every hit for the words (reads the files): { map: [rows], files: [{ file, line, text }] }. */
export function findKnowledge(query, { client = null, root = ROOT, map = null } = {}) {
  const files = [...SOURCES]; if (client) files.push(`data/clients/${client}/design/OWNER-DECISIONS.md`);
  const hits = [];
  for (const f of files) { let t = ''; try { t = fs.readFileSync(path.join(root, f), 'utf8'); } catch { continue; } for (const h of linesWith(t, query)) hits.push({ file: f, ...h }); }
  let rows = []; try { rows = findRows(map ?? loadMap(), query); } catch { /* no map */ }
  return { map: rows, files: hits };
}

export const searchLogFile = (client, root = ROOT) => path.join(root, 'data', 'clients', client, 'design', 'knowledge-searches.jsonl');
/** The logged searches of a client (reads the log). */
export function readSearchLog(client, { root = ROOT } = {}) {
  try { return fs.readFileSync(searchLogFile(client, root), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
}

/** NO KNOWLEDGE SEARCH (pure): the code parts of an expanded page and the site's look kit CSS parts without a logged
 *  search "for" them (its "for" names the part). -> faults */
/** THE BLOCK KINDS THAT NEED A LOGGED SEARCH (owner, Phase 3 item 13, 10 Dec 2026: "a block kind only after a logged
 *  knowledge search for it"; Stacy: a calendar was drawn as code because nobody looked up the Scheduling block): every
 *  kind beyond the plain ones (text, image, button, line, shape); a code block is judged by its part (below). KIND_WORDS
 *  = the search words the starter uses when it picks the kind itself. */
export const PLAIN_KINDS = ['text', 'image', 'button', 'line', 'shape', 'code'];
export const KIND_WORDS = { accordion: 'accordion', form: 'form', scheduling: 'scheduling', map: 'map', video: 'video', scrolling: 'scrolling', search: 'search' };
/** Logs one search (appends it to the client's log) and returns the entry. */
export function logSearch(client, query, forWhat, { root = ROOT, by = null, result = null } = {}) {
  const r = result ?? findKnowledge(query, { client, root });
  const e = { at: new Date().toISOString(), words: query, for: forWhat ?? null, mapRows: r.map.map((x) => x.id), lines: r.files.length, ...(by ? { by } : {}) };
  const f = searchLogFile(client, root); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, `${JSON.stringify(e)}\n`);
  return e;
}
export function searchFaults(x, site, log) {
  const fors = (log ?? []).map((e) => String(e.for ?? '').toLowerCase());
  const has = (kind, name) => fors.some((f) => f.includes(kind) && f.includes(String(name).toLowerCase()));
  const out = []; const parts = new Set();
  for (const s of x?.sections ?? []) for (const b of s.blocks ?? []) if (b.type === 'code' && b.part) parts.add(b.part);
  const kinds = new Set();
  for (const s of x?.sections ?? []) for (const b of s.blocks ?? []) if (b.type && !PLAIN_KINDS.includes(b.type)) kinds.add(b.type);
  for (const k of kinds) if (!has('kind', k)) out.push(`NO KNOWLEDGE SEARCH: block kind "${k}" was chosen without a logged search for it (owner, Phase 3 item 13): node scripts/knowledge.mjs find "${KIND_WORDS[k] ?? k}" --client <id> --for "kind: ${k}" (the starter logs its own when it picks the kind)`);
  for (const p of parts) if (!has('code', p)) out.push(`NO KNOWLEDGE SEARCH: code part "${p}" was chosen without a logged search for a native way (node scripts/knowledge.mjs find "<what it draws>" --client <id> --for "code: ${p}"; owner 9 Dec 2026)`);
  for (const c of site?.look?.css ?? []) { const name = typeof c === 'string' ? path.basename(c).replace(/\.css$/, '') : c?.name; if (name && !has('css', name)) out.push(`NO KNOWLEDGE SEARCH: CSS part "${name}" of the look kit was chosen without a logged search for a native way (node scripts/knowledge.mjs find "<what it does>" --client <id> --for "css: ${name}"; owner 9 Dec 2026)`); }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
  const pos = args.filter((a, i) => !a.startsWith('--') && !['--client', '--for'].includes(args[i - 1]));
  if (pos[0] !== 'find' || !pos[1]) { console.log('usage: node scripts/knowledge.mjs find "<words>" [--client <id>] [--for "code: <part>" | "css: <part>" | "workaround: <what>"]'); process.exit(2); }
  const client = opt('--client'); const r = findKnowledge(pos[1], { client });
  for (const row of r.map) console.log(`${rowText(row)}\n`);
  for (const h of r.files) console.log(`${h.file}:${h.line}: ${h.text.trim().slice(0, 240)}`);
  console.log(`\n${r.map.length} map row(s), ${r.files.length} line(s) in ${new Set(r.files.map((h) => h.file)).size} file(s) for "${pos[1]}"`);
  if (client) {
    const f = searchLogFile(client); logSearch(client, pos[1], opt('--for') ?? null, { result: r });
    console.log(`logged: ${path.relative(ROOT, f)}${opt('--for') ? ` (for ${opt('--for')})` : ' (no --for: it counts for no choice)'}`);
  }
}
