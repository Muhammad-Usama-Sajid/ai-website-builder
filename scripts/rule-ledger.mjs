// THE RULE LEDGER (owner's plan step 4, 14 Dec 2026: "our all 56 knowledge files become 1 rule book divided in phases
// without missing anything"). Every rule-carrying line (a table row, a numbered point, a top-level bullet) of every
// RULES file (knowledge/FILES.md; the list = scripts/knowledge.mjs SOURCES) gets ONE mark in knowledge/rule-ledger.json:
//   RULE <n>   the line is (or repeats) rule <n> of knowledge/RULE-BOOK.md
//   HOW <n>    the how-to of rule <n> (stays in its file; the book line says where it is done)
//   TIP        a tip for a problem (no rule; read when that problem shows)
//   INFO       background / an example / a heading line (no rule, no tip)
//   OLD        out of date (why): to be rewritten or removed
//   NEW        a rule the book does not have yet: it goes into the book, then the line becomes RULE <n>
// and its PHASE(s) (0 = every phase, 1-9 = knowledge/PLAN.md "Phases") and its PROBLEM (PROBLEMS below).
// A line is found again by its FILE and the hash of its words, so an edited line is UNMARKED until it is marked again:
// a new rule can not slip in unseen (test/rule-ledger.test.js: 0 unmarked, 0 NEW, every RULE / HOW number in the book).
//   node scripts/rule-ledger.mjs count            unmarked / NEW / OLD per file
//   node scripts/rule-ledger.mjs units <file>     the file's units as JSON (id, text) - for marking
//   node scripts/rule-ledger.mjs phase <n>        every book rule + tip of phase n (step 6 prints these in the commands)
//   node scripts/rule-ledger.mjs mark <file> <line> <MARK> [<rule>] --phase 4,5 --problem <word> [--why ".."]   mark one line
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SOURCES } from './knowledge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LEDGER = path.join(ROOT, 'knowledge', 'rule-ledger.json');
export const BOOK = 'knowledge/RULE-BOOK.md';
export const MARKS = ['RULE', 'HOW', 'TIP', 'INFO', 'OLD', 'NEW'];
export const PHASES = { 0: 'every phase', 1: 'order + material', 2: 'design', 3: 'design onto the grid', 4: 'build the page', 5: 'look + fix in place', 6: 'review', 7: 'site end (header, footer, menu, publish)', 8: 'delivery', 9: 'revision' };
/** The problem words (one per mark). */
export const PROBLEMS = ['safety', 'approval', 'question', 'worker', 'tool-change', 'material', 'design', 'grid', 'block-list', 'build', 'save', 'check', 'spacing', 'alignment', 'button', 'text', 'phone', 'picture', 'video', 'colour', 'code-css', 'native', 'component', 'header-footer', 'publish', 'delivery', 'revision', 'shopify'];

const norm = (s) => String(s).replace(/\s+/g, ' ').trim().toLowerCase();
export const unitId = (text) => crypto.createHash('sha1').update(norm(text)).digest('hex').slice(0, 10);

/** The rule-carrying units of a markdown text (pure): table rows (not the header / divider), numbered points and
 *  top-level bullets with their continuation lines; code fences skipped. -> [{ id, line, text }] */
export function unitsOf(md) {
  const L = String(md).split(/\r?\n/); const out = []; let inCode = false; let cur = null;
  const close = () => { if (cur) { out.push({ ...cur, id: unitId(cur.text) }); cur = null; } };
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (/^```/.test(l)) { close(); inCode = !inCode; continue; }
    if (inCode) continue;
    if (/^\|/.test(l)) {
      close();
      const isDivider = /^\|[\s|:-]+\|?\s*$/.test(l); const isHeader = /^\|[\s|:-]+\|?\s*$/.test(L[i + 1] ?? '');
      if (!isDivider && !isHeader) out.push({ line: i + 1, text: l, id: unitId(l) });
      continue;
    }
    if (/^(\d+[a-z]?\.|[-*]) /.test(l)) { close(); cur = { line: i + 1, text: l }; continue; }
    if (cur && /^\s+\S/.test(l)) { cur.text += `\n${l}`; continue; }
    close();
  }
  close();
  // the same words twice in one file = one unit (one mark)
  const seen = new Set(); return out.filter((u) => (seen.has(u.id) ? false : seen.add(u.id)));
}

/** The book's rule numbers (A1 ... K9) from RULE-BOOK.md (pure). */
export const bookRules = (md) => new Set([...String(md).matchAll(/^\| ([A-Z]\d+) \|/gm)].map((m) => m[1]));

export const readLedger = (file = LEDGER) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };

/** What is not done yet (pure): files = { name: text }, ledger = { name: { id: mark } }. -> per file the unmarked units,
 *  the NEW and OLD marks, and marks that point to no book rule / name no phase or problem. */
export function ledgerState(files, ledger, book) {
  const rules = bookRules(book); const out = {};
  for (const [name, text] of Object.entries(files)) {
    if (name === BOOK) continue;
    const marks = ledger[name] ?? {}; const units = unitsOf(text);
    const r = { units: units.length, unmarked: [], NEW: [], OLD: [], bad: [] };
    for (const u of units) {
      const m = marks[u.id];
      if (!m) { r.unmarked.push(u); continue; }
      if (!MARKS.includes(m.mark)) r.bad.push(`${u.id}: mark "${m.mark}"`);
      if ((m.mark === 'RULE' || m.mark === 'HOW') && !rules.has(m.rule)) r.bad.push(`${u.id}: ${m.mark} ${m.rule} is no rule of the book`);
      if (!Array.isArray(m.phase) || !m.phase.length || m.phase.some((p) => !(p in PHASES))) r.bad.push(`${u.id}: phase ${JSON.stringify(m.phase)}`);
      if (!PROBLEMS.includes(m.problem)) r.bad.push(`${u.id}: problem "${m.problem}"`);
      if (m.mark === 'NEW') r.NEW.push({ ...u, ...m });
      if (m.mark === 'OLD') r.OLD.push({ ...u, ...m });
    }
    out[name] = r;
  }
  return out;
}

/** The book's rows with their Phase / Problem columns (pure) -> [{ n, text, phase: [..], problem }] */
export function bookRows(book) {
  return [...String(book).matchAll(/^\| ([A-Z]\d+) \| (.+)$/gm)].map((m) => {
    const cells = m[2].split(' | ').map((c) => c.replace(/\|\s*$/, '').trim());
    const ph = cells.find((c) => /^ph [0-9, ]+$/.test(c)); const pr = cells.find((c) => PROBLEMS.includes(c));
    return { n: m[1], text: cells[0], phase: ph ? ph.slice(3).split(/[ ,]+/).filter(Boolean).map(Number) : [], problem: pr ?? null };
  });
}

const readFiles = () => Object.fromEntries(SOURCES.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, arg] = process.argv.slice(2);
  const book = fs.readFileSync(path.join(ROOT, BOOK), 'utf8');
  if (cmd === 'count') {
    const st = ledgerState(readFiles(), readLedger(), book); let un = 0; let nw = 0; let old = 0; let bad = 0;
    for (const [f, r] of Object.entries(st)) { un += r.unmarked.length; nw += r.NEW.length; old += r.OLD.length; bad += r.bad.length; console.log(`${String(r.unmarked.length).padStart(4)} unmarked ${String(r.NEW.length).padStart(3)} NEW ${String(r.OLD.length).padStart(3)} OLD ${String(r.bad.length).padStart(3)} bad  of ${String(r.units).padStart(4)}  ${f}`); }
    const rows = bookRows(book); const untagged = rows.filter((x) => !x.phase.length || !x.problem).map((x) => x.n);
    console.log(`TOTAL: ${un} unmarked, ${nw} NEW, ${old} OLD, ${bad} bad; book rules without phase / problem: ${untagged.length}${untagged.length ? ` (${untagged.slice(0, 12).join(' ')})` : ''}`);
    process.exit(un || nw || bad || untagged.length ? 1 : 0);
  } else if (cmd === 'units' && arg) {
    console.log(JSON.stringify(unitsOf(fs.readFileSync(path.join(ROOT, arg), 'utf8')).map(({ id, line, text }) => ({ id, line, text })), null, 1));
  } else if (cmd === 'phase' && arg != null) {
    const n = Number(arg); const has = (p) => p.includes(n) || p.includes(0);
    console.log(`# PHASE ${n}: ${PHASES[n] ?? '?'} (from the rule book; knowledge/RULE-BOOK.md)`);
    for (const x of bookRows(book).filter((r) => has(r.phase))) console.log(`- ${x.n} [${x.problem}] ${x.text}`);
    const led = readLedger(); const files = readFiles(); const tips = [];
    for (const [f, marks] of Object.entries(led)) { const units = Object.fromEntries(unitsOf(files[f] ?? '').map((u) => [u.id, u])); for (const [id, m] of Object.entries(marks)) if (m.mark === 'TIP' && has(m.phase) && units[id]) tips.push(`- TIP [${m.problem}] ${f}:${units[id].line}`); }
    if (tips.length) console.log(`\n## Tips of this phase (look them up when the problem shows)\n${tips.join('\n')}`);
  } else if (cmd === 'mark' && arg) {
    // node scripts/rule-ledger.mjs mark <file> <line> <MARK> [<rule>] --phase 4,5 --problem text [--why "..."]
    const [, , line, mark, maybeRule] = process.argv.slice(2); const opt = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
    const u = unitsOf(fs.readFileSync(path.join(ROOT, arg), 'utf8')).find((x) => x.line === Number(line) || (x.line < Number(line) && x.text.split('\n').length + x.line > Number(line)));
    if (!u) { console.log(`no rule-carrying line at ${arg}:${line}`); process.exit(1); }
    const m = { mark, ...(mark === 'RULE' || mark === 'HOW' ? { rule: maybeRule } : {}), phase: String(opt('phase') ?? '').split(',').filter(Boolean).map(Number), problem: opt('problem'), ...(opt('why') ? { why: opt('why') } : {}) };
    const led = readLedger(); (led[arg] ??= {})[u.id] = m; fs.writeFileSync(LEDGER, `${JSON.stringify(led, null, 1)}\n`);
    console.log(`marked ${arg}:${u.line} ${u.id} = ${JSON.stringify(m)}`);
  } else { console.log('usage: rule-ledger.mjs count | units <file> | phase <n> | mark <file> <line> <MARK> [<rule>] --phase 4,5 --problem <word> [--why ".."]'); process.exit(2); }
}
