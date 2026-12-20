// PHASE PAGES IN THE COMMANDS (owner's plan step 6, 15 Dec 2026). The step 5 trial (data/trials/step5, METHOD-TRIALS
// 15 Dec) gave a fix round the rules of ITS phase (phase 5, look + fix in place, from the rule book by tag) and the
// book's tips for its faults' problems, instead of "read the whole book": the same 11 of 11 faults fixed, 27 steps
// instead of 30, $1.16 instead of $1.65. So this is the DEFAULT now:
//   - a FIX ROUND line (PAGE BUILD "(round N)" / "fix the review faults") gets the phase 5 page + the tips of the
//     look problems in its prompt (scripts/auto-work.mjs promptFor);
//   - the look check (quick.mjs check) prints each fault with its PROBLEM word and, at the end, the book's tips for
//     the problems found ("a check item carries its problem's tips").
//   - a PAGE REVIEW line (phase 6) gets the phase 6 page + the review problems' tips (trial 15 Dec, data/trials/step6r:
//     both found 4 of 4 faults and changed nothing; 16 steps / $0.63 instead of 23 / $0.88).
// Other phases (build, site end, ...) keep the job file until a trial proves the phase page there too.
//   node scripts/phase-page.mjs <n>                 the phase page (rules of phase n + next phase)
//   node scripts/phase-page.mjs tips <problem>...   the phase 5 tips of these problems
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOOK, PHASES, bookRows, readLedger, unitsOf } from './rule-ledger.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Look check fault type -> the book's problem word (scripts/rule-ledger.mjs PROBLEMS). */
export const FAULT_PROBLEM = {
  overlap: 'spacing', 'block-gap': 'spacing', 'section-edge': 'spacing', 'box-edge': 'spacing', 'card-overflow': 'spacing',
  'phone-space': 'phone', 'page-wider': 'phone', 'page-edge': 'grid', spill: 'button', 'button-gap': 'button',
  'one-word-line': 'text', 'broken-word': 'text', 'big-text': 'text', 'style-mismatch': 'text', 'face-cut': 'picture',
  // check v12 (owner 17 Dec 2026)
  'line-on-text': 'spacing', 'bottom-room': 'spacing', 'button-stack': 'button', 'button-level': 'button',
  // check v13 (owner 18 Dec 2026)
  'pic-cut': 'picture', 'button-indent': 'alignment', 'card-inset': 'spacing', 'room-above': 'spacing', 'form-gap': 'spacing', 'quote-align': 'alignment', 'site-gap': 'button',
  // check v14 (owner 19 Dec 2026)
  'phone-gap': 'phone', 'row-unequal': 'alignment', 'hero-place': 'spacing', 'centre-off': 'alignment', 'text-past': 'text', 'pair-gap': 'button', 'phone-indent': 'phone', 'cut-off': 'phone',
};
export const problemOf = (type) => FAULT_PROBLEM[type] ?? 'check';
/** The problems of the look faults (the tips a fix round gets before its first check). */
export const LOOK_PROBLEMS = [...new Set(Object.values(FAULT_PROBLEM))];
/** The problems a separate review judges (the review sheet's kinds of OFF lines). */
export const REVIEW_PROBLEMS = ['spacing', 'alignment', 'text', 'picture', 'colour', 'button', 'phone', 'check'];

/** The phase of an inbox line, or null (only phases a trial proved get a phase page). 5 = a fix round, 6 = a review. */
export function phaseOfLine(text) {
  const s = String(text ?? '');
  if (/\bPAGE BUILD\b/.test(s) && (/\(round \d+\)/.test(s) || /fix the review faults/i.test(s))) return 5;
  if (/\bFIX ROUND\b/.test(s)) return 5;
  if (/\bPAGE REVIEW\b/.test(s)) return 6;
  return null;
}

const readText = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { return ''; } };

/** The rules of phase n (and of "every phase") from the rule book, plus the next phase. */
export function phasePage(n, { book = readText(BOOK) } = {}) {
  const has = (p) => p.includes(n) || p.includes(0);
  const rows = bookRows(book).filter((r) => has(r.phase)).map((x) => `- ${x.n} [${x.problem}] ${x.text}`);
  const next = PHASES[n + 1] ? `Next phase after this: ${n + 1} ${PHASES[n + 1]}${n + 1 === 6 ? ' (separate)' : ''}.` : '';
  return `# PHASE ${n}: ${PHASES[n] ?? '?'} (all its rules, from knowledge/RULE-BOOK.md)\n${rows.join('\n')}\n${next}`;
}

/** The book's TIP lines of these problems in phase n (their text, cut to `max` characters). */
export function tipsFor(problems, n = 5, { ledger = readLedger(), read = readText, max = 400 } = {}) {
  const want = new Set(problems); const out = [];
  for (const [f, marks] of Object.entries(ledger)) {
    const units = unitsOf(read(f));
    for (const u of units) {
      const m = marks[u.id];
      if (m && m.mark === 'TIP' && want.has(m.problem) && ((m.phase ?? []).includes(n) || (m.phase ?? []).includes(0))) out.push(`- [${m.problem}] (${f}) ${String(u.text).replace(/\s+/g, ' ').trim().slice(0, max)}`);
    }
  }
  return out;
}

/** The block a worker prompt gets for its line ('' when the line's phase has no proven page). */
export function phaseBlock(text, opts = {}) {
  const n = phaseOfLine(text);
  const head = (what) => `\n\nTHE PHASE WAY (plan step 6, 15 Dec 2026): this line is PHASE ${n}, ${what}. These are ALL the rules of this phase (nothing else of the book to read first):\n${phasePage(n, opts)}\n\n`;
  if (n === 5) return `${head('look + fix in place')}LOOK FAULTS AND THEIR PROBLEMS: ${Object.entries(FAULT_PROBLEM).map(([k, v]) => `${k} = ${v}`).join(', ')}. The book's tips for these problems:\n${tipsFor(LOOK_PROBLEMS, 5, opts).join('\n')}`;
  if (n === 6) return `${head('the separate review')}REVIEW PROBLEMS: ${REVIEW_PROBLEMS.join(', ')}. The book's tips for them:\n${tipsFor(REVIEW_PROBLEMS, 6, opts).join('\n')}`;
  return '';
}

/** The end of a look check: the problems of the faults found and their tips. */
export function checkTips(types, opts = {}) {
  const probs = [...new Set(types.map(problemOf))];
  if (!probs.length) return '';
  const tips = tipsFor(probs, 5, opts);
  return `PROBLEMS: ${probs.join(', ')} (phase 5, look + fix in place; the rules: node scripts/phase-page.mjs 5)${tips.length ? `\nTIPS (from the book):\n${tips.join('\n')}` : ''}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [a, ...rest] = process.argv.slice(2);
  if (a === 'tips') console.log(tipsFor(rest, 5).join('\n') || 'no tips');
  else if (/^\d$/.test(a ?? '')) console.log(phasePage(Number(a)));
  else { console.log('usage: phase-page.mjs <n> | tips <problem>...'); process.exit(2); }
}
