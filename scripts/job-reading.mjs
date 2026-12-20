// EACH JOB READS ITS OWN METHOD ROWS (owner 16 Dec 2026, "okay do that", point 2 of the reliable plan): the start
// reading (CLAUDE.md + the job file + CURRENT-METHODS.md) was 97,741 of the 97,773 characters allowed; every new rule
// needed something moved out. Every row of CURRENT-METHODS.md has its phases in the rule ledger
// (knowledge/rule-ledger.json; 0 = every phase). A job reads only the rows of ITS phases (+ the every-phase rows, and
// the rows with no phase yet), made fresh at its start; the whole list stays the one source and stays searchable.
// The owner's limit now holds per job type (test/instructions-consistent.test.js).
//   node scripts/job-reading.mjs [type]      sizes (or the text of one type)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unitId } from './rule-ledger.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const METHODS = 'knowledge/CURRENT-METHODS.md';
/** The phases each job type works in (rule-ledger PHASES: 1 order + material, 2 design, 3 onto the grid, 4 build,
 *  5 look + fix, 6 review, 7 site end, 8 delivery, 9 revision). */
export const JOB_PHASES = { design: [1, 2, 3], build: [3, 4, 5], review: [5, 6], revision: [4, 5, 9], delivery: [7, 8] };
export const READING_DIR = path.join(ROOT, 'data', 'trello-sync', 'reading');

/** The method list for one job type (pure): every line that is not a table row stays (headings, notes, table heads);
 *  a row stays when its phases include 0 or one of the job's, or it has no ledger entry yet. */
export function readingOf(md, ledger = {}, type = 'build') {
  const want = JOB_PHASES[type] ?? JOB_PHASES.build;
  const rows = String(md).replace(/\r/g, '').split('\n').filter((l) => {
    if (!/^\| /.test(l) || /^\|\s*(Task|What|#)\s*\|/.test(l) || /^\|[-| ]+\|$/.test(l)) return true;
    const ph = ledger[unitId(l)]?.phase; if (!Array.isArray(ph)) return true;
    return ph.includes(0) || ph.some((p) => want.includes(p));
  });
  return `# YOUR METHOD ROWS (${type} job): the rows of ${METHODS} for this job's phases; search the whole list for anything else\n\n${rows.join('\n')}`;
}
/** The reading of a type from the files now. */
export function readingNow(type, root = ROOT) {
  const md = fs.readFileSync(path.join(root, METHODS), 'utf8');
  let led = {}; try { led = JSON.parse(fs.readFileSync(path.join(root, 'knowledge', 'rule-ledger.json'), 'utf8'))[METHODS] ?? {}; } catch { /* none */ }
  return readingOf(md, led, type);
}
/** Writes data/trello-sync/reading/<type>.md (the worker, at a job's start) -> its repository path. */
export function writeReading(type, root = ROOT) {
  const dir = path.join(root, 'data', 'trello-sync', 'reading'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${type}.md`), readingNow(type, root));
  return `data/trello-sync/reading/${type}.md`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const t = process.argv[2];
  if (t) console.log(readingNow(t));
  else for (const k of Object.keys(JOB_PHASES)) console.log(`${k.padEnd(9)} ${[...readingNow(k)].length} chars`);
}
