// TIDY DATA (owner 15 Dec 2026: "tool folder is currently to big please delete unnecessary things"): deletes only the
// things nobody reads again. Dry run by default (shows what would go and how many MB); --write deletes.
//   1. data/quick/<host>/<page>/<run>: look-check runs older than 3 days, except the NEWEST run of each page (kept always).
//   2. data/builder/evidence/*: build failure pictures older than 7 days.
// Never touched: client files, site backups and copies, sign-in profiles, worker logs, trials (proof), node_modules.
//   node scripts/tidy-data.mjs            what would be deleted (MB)
//   node scripts/tidy-data.mjs --write    delete it
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DAY = 86400e3;
export const QUICK_DAYS = 3;
export const EVIDENCE_DAYS = 7;

/** The look-check runs to delete (pure): runs = [{page, dir, time}] (time in ms). The newest run of each page stays. */
export function oldQuickRuns(runs, now = Date.now(), days = QUICK_DAYS) {
  const newest = new Map();
  for (const r of runs) if (!newest.has(r.page) || r.time > newest.get(r.page).time) newest.set(r.page, r);
  return runs.filter((r) => newest.get(r.page) !== r && now - r.time > days * DAY);
}

/** The evidence files to delete (pure): files = [{file, time}]. */
export function oldEvidence(files, now = Date.now(), days = EVIDENCE_DAYS) {
  return files.filter((f) => now - f.time > days * DAY);
}

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const kids = (p) => (isDir(p) ? fs.readdirSync(p).map((n) => path.join(p, n)) : []);
function sizeOf(p) {
  const s = fs.statSync(p);
  return s.isDirectory() ? kids(p).reduce((a, k) => a + sizeOf(k), 0) : s.size;
}

/** All look-check runs on disk: data/quick/<host>/<page>/<run>. */
export function quickRuns(root = path.join(ROOT, 'data', 'quick')) {
  const out = [];
  for (const host of kids(root).filter(isDir)) for (const page of kids(host).filter(isDir)) for (const dir of kids(page).filter(isDir))
    out.push({ page, dir, time: fs.statSync(dir).mtimeMs });
  return out;
}

export function evidenceFiles(root = path.join(ROOT, 'data', 'builder', 'evidence')) {
  return kids(root).filter((f) => !isDir(f)).map((file) => ({ file, time: fs.statSync(file).mtimeMs }));
}

function main() {
  const write = process.argv.includes('--write');
  const groups = [
    ['old look-check runs (data/quick)', oldQuickRuns(quickRuns()).map((r) => r.dir)],
    ['old build evidence pictures (data/builder/evidence)', oldEvidence(evidenceFiles()).map((f) => f.file)],
  ];
  let total = 0;
  for (const [name, paths] of groups) {
    const mb = paths.reduce((a, p) => a + sizeOf(p), 0) / 1048576;
    total += mb;
    console.log(`${name}: ${paths.length} items, ${mb.toFixed(0)} MB`);
    if (write) for (const p of paths) fs.rmSync(p, { recursive: true, force: true });
  }
  console.log(write ? `DELETED ${total.toFixed(0)} MB` : `would free ${total.toFixed(0)} MB (dry run; add --write to delete)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
