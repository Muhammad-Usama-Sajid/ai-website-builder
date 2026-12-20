// ONE SAVE FOR A GROUP OF QUICK.MJS JOBS (owner, 1 Dec 2026: "make the tool faster"; Wellness needed 468 saves,
// 12-14 h of page loading). A section was saved as 2-8 separate quick.mjs runs (places, phone rows, add/remove,
// colours ...), each with its own page load, measuring, try, save, check, pictures and design compare (~1.5-3 min).
// This merges jobs of the SAME page into ONE job, so quick-queue.sh saves them in ONE run. The merged document is the
// same as the jobs saved one after another (layout-changes.mjs applies blocks, then removes, then adds, per section).
//
//   node squarespace/merge-jobs.mjs <job.json> [<job.json> ...]          prints the job files to run, one per line
//                                                                          (merged groups are written to
//                                                                          data/builder/merged-jobs/)
// A job stays on its own (never merged) when it changes CSS, names another page, has keys this file does not know,
// compares against another design file, or changes a block an earlier job of the group removes.
// The old way (one save per job): QUEUE_ONE_BY_ONE=1 sh squarespace/quick-queue.sh ...
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KNOWN = new Set(['page', 'compare', 'changes', 'changesFile', 'widths', 'shots', 'note', 'notes', 'why']);
const SEC_KEYS = new Set(['n', 'id', 'blocks', 'remove', 'add', 'mobileRows', 'desktopRows', 'rowGap', 'styles', 'backgroundImageId', 'customId']); // customId: the section anchor (2 Dec 2026)

/** Reads a job file into { file, job } with changesFile and compare.design made independent of the file's folder. */
export function loadJob(file) {
  const job = JSON.parse(fs.readFileSync(file, 'utf8'));
  const base = path.dirname(path.resolve(file));
  if (!job.changes && job.changesFile) { job.changes = JSON.parse(fs.readFileSync(path.resolve(base, job.changesFile), 'utf8')); delete job.changesFile; }
  if (job.compare?.design) job.compare = { ...job.compare, design: path.resolve(base, job.compare.design) };
  return { file, job };
}

/** Why this job cannot join a group (null = it can). */
export function soloReason(job) {
  if (job.css) return 'changes CSS';
  if (!job.page) return 'no page';
  if (!job.changes?.sections?.length) return 'no page changes';
  const extra = Object.keys(job).filter((k) => !KNOWN.has(k)); if (extra.length) return `unknown key ${extra[0]}`;
  for (const s of job.changes.sections) { const x = Object.keys(s).filter((k) => !SEC_KEYS.has(k)); if (x.length) return `unknown section key ${x[0]}`; }
  return null;
}

const key = (s) => `${s.n}|${s.n === 0 ? '' : (s.id ?? '')}`;

/** Adds job `b` into merged job `m` (both plain objects). Returns null when it worked, else the reason it cannot. */
export function addInto(m, b) {
  if (m.page !== b.page) return 'another page';
  const dm = m.compare?.design ?? null; const db = b.compare?.design ?? null;
  if (dm && db && dm !== db) return 'another design file';
  // a block that an earlier job removed cannot be changed later; check before touching m
  const removed = new Set(m.changes.sections.flatMap((s) => s.remove ?? []));
  for (const s of b.changes.sections) for (const x of s.blocks ?? []) if (removed.has(x.id)) return `changes block ${x.id} that an earlier job removes`;
  for (const s of b.changes.sections) {
    let t = m.changes.sections.find((x) => key(x) === key(s));
    if (!t) { m.changes.sections.push(structuredClone(s)); continue; }
    if (s.n !== 0 && t.id && s.id && !(t.id.startsWith(s.id) || s.id.startsWith(t.id))) return 'another section id';
    for (const k of ['mobileRows', 'desktopRows', 'rowGap']) if (s[k] != null) t[k] = s[k];
    // backgroundImageId null = the photo OFF (layout-changes.mjs, 1 Dec 2026): kept when merged, like a photo id
    if (s.backgroundImageId !== undefined) t.backgroundImageId = s.backgroundImageId;
    if (s.styles) t.styles = { ...(t.styles ?? {}), ...s.styles };
    for (const x of s.blocks ?? []) {
      const was = (t.blocks ??= []).find((y) => y.id === x.id);
      if (!was) { t.blocks.push(structuredClone(x)); continue; }
      const { value, ...rest } = structuredClone(x);
      Object.assign(was, rest);
      if (value) was.value = { ...(was.value ?? {}), ...value }; // layout-changes does Object.assign per job: same result
    }
    if (s.remove?.length) t.remove = [...new Set([...(t.remove ?? []), ...s.remove])];
    if (s.add?.length) t.add = [...(t.add ?? []), ...structuredClone(s.add)];
  }
  if (db) {
    const pairs = [...(m.compare?.sections ?? []), ...(b.compare.sections ?? [])];
    const seen = new Set(); const uniq = pairs.filter((p) => { const k2 = JSON.stringify(p); if (seen.has(k2)) return false; seen.add(k2); return true; });
    m.compare = { design: db, sections: uniq, widths: [...new Set([...(m.compare?.widths ?? []), ...(b.compare.widths ?? [1440, 390])])] };
  } else if (!m.compare && b.compare) m.compare = structuredClone(b.compare);
  for (const k of ['widths', 'shots']) if (b[k] || m[k]) m[k] = [...new Set([...(m[k] ?? []), ...(b[k] ?? [])])].sort((x, y) => y - x);
  return null;
}

/**
 * Groups jobs in their order: a job joins the group before it when it can; otherwise it starts a new group.
 * Returns [{ files: [...], job (merged, or the original when alone), reasons: [...] }].
 */
export function groupJobs(loaded) {
  const out = [];
  for (const { file, job } of loaded) {
    const solo = soloReason(job);
    const last = out[out.length - 1];
    if (!solo && last && !last.solo) {
      const trial = structuredClone(last.job);
      const why = addInto(trial, job);
      if (!why) { last.job = trial; last.files.push(file); continue; }
      out.push({ files: [file], job: structuredClone(job), solo: false, reasons: [`not merged with ${path.basename(last.files.at(-1))}: ${why}`] });
      continue;
    }
    out.push({ files: [file], job: structuredClone(job), solo: Boolean(solo), reasons: solo ? [`alone: ${solo}`] : [] });
  }
  return out;
}

/** Writes merged groups to `dir`; returns the job files to run, in order (an unmerged job keeps its own file). */
export function plan(files, { dir, now = Date.now() } = {}) {
  const groups = groupJobs(files.map(loadJob));
  return groups.map((g, i) => {
    if (g.files.length === 1) return { run: g.files[0], files: g.files, reasons: g.reasons };
    fs.mkdirSync(dir, { recursive: true });
    const name = `${g.job.page}-${new Date(now).toISOString().replace(/[:.]/g, '-')}-g${i + 1}-${g.files.map((f) => path.basename(f, '.json').split('-').pop()).join('')}.json`;
    const out = path.join(dir, name);
    fs.writeFileSync(out, JSON.stringify({ ...g.job, note: `merged from ${g.files.map((f) => path.basename(f)).join(', ')}` }, null, 1));
    // the original files, so quick-queue.sh can save them one by one if the merged save stops (e.g. a job that names
    // a block only an earlier SAVE of the group creates)
    fs.writeFileSync(`${out}.files`, g.files.map((f) => path.resolve(f)).join('\n') + '\n');
    return { run: out, files: g.files, reasons: g.reasons };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (!files.length) { console.log('node squarespace/merge-jobs.mjs <job.json> [...]   (prints the job files to run)'); process.exit(2); }
  const HERE = path.dirname(fileURLToPath(import.meta.url));
  const res = plan(files, { dir: path.join(HERE, '..', 'data', 'builder', 'merged-jobs') });
  for (const r of res) {
    if (r.files.length > 1) console.error(`MERGED ${r.files.length} jobs into one save: ${r.files.map((f) => path.basename(f)).join(' + ')}`);
    for (const why of r.reasons) console.error(`  ${why}`);
    console.log(r.run);
  }
}
