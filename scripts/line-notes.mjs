// SHORT TO-DO LINES (owner 16 Dec 2026, "okay do that", point 3 of the reliable plan): sessions wrote their notes into
// the inbox lines (up to 4,285 characters), and the tool misread an old note ("LEFT FOR ... not built yet") as a stop:
// 3 Northwind reviews never started. Now a line keeps short marks only:
//   - at a job's end, every note the job added to its line that is longer than NOTE_MAX keeps its first words (the mark:
//     DONE / LEFT FOR <who> / READY ...) and the full note moves to the page's progress file (else PROGRESS.md);
//   - at each sync, a NEW open line longer than TASK_MAX keeps its head and the full task moves to
//     data/trello-sync/line-notes/<time>-<card>.md, named in the line ("read it first").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NOTE_MAX = 240; export const NOTE_KEEP = 200;
export const TASK_MAX = 1500; export const TASK_KEEP = 700;

/** Splits the text a job appended to its line into " -- " notes; long ones are cut (pure). -> { text, moved } */
export function tidyNotes(appended, { where = 'the progress file', max = NOTE_MAX, keep = NOTE_KEEP } = {}) {
  const parts = String(appended).split(' -- '); const moved = [];
  const out = parts.map((p, i) => {
    if (i === 0 || p.length <= max) return p;
    moved.push(p);
    return `${p.slice(0, keep).replace(/\s+\S*$/, '')} ... (full note: ${where})`;
  });
  return { text: out.join(' -- '), moved };
}
// THE CUT LINE KEEPS ITS PAGE (19 Dec 2026, owner "is anything stuck"): Northwind 2 CONTINUE lines of the pages research and
// psychedelic-afterglow-project were cut at 700 characters BEFORE their "THE JOB: PAGE BUILD ... page <slug>" part. The
// worker then read them as WHOLE-SITE lines, which wait while any page of the card runs; the other pages kept running,
// so the 2 pages stood still from 05:00 to 12:45 UTC. Now the short line ends with the page mark (same words as
// auto-work.mjs pageJobOf reads).
const PAGE_JOB = /\b(?:PAGE (BUILD|REVIEW)|CONTINUE (BUILD))\b:? .*?\(card (\w+)\) page ([a-z0-9][\w-]*)/i;
/** The page mark of a line's text ("THE JOB: PAGE BUILD: (card x) page y"), or '' when it is not a page line (pure). */
export function pageMarkOf(text) {
  const m = PAGE_JOB.exec(String(text ?? ''));
  return m ? `THE JOB: PAGE ${(m[1] ?? m[2]).toUpperCase()}: (card ${m[3]}) page ${m[4]}` : '';
}
/** A new line's long task cut to its head (pure). -> { text, full } or null when it is short. */
export function shortTask(text, { file, max = TASK_MAX, keep = TASK_KEEP } = {}) {
  const t = String(text); if (t.length <= max) return null;
  const end = /\s*\(times UTC\)\s*$/.test(t) ? ' (times UTC)' : '';
  const head = t.slice(0, keep).replace(/\s+\S*$/, '');
  const mark = pageMarkOf(t); const keepMark = mark && pageMarkOf(head) !== mark ? ` ... ${mark}` : '';
  return { text: `${head}${keepMark} ... THE FULL TASK: ${file} (read it first)${end}`, full: t };
}
/** The file a card / page note goes to. */
export const notesFileOf = (card, page, root = ROOT) => (card ? path.join(root, 'data', 'clients', card, ...(page ? ['pages', 'finish', `${page}-progress.md`] : ['PROGRESS.md'])) : path.join(root, 'data', 'trello-sync', 'line-notes', 'site-lines.md'));
const rel = (f, root = ROOT) => path.relative(root, f).replace(/\\/g, '/');

/** At a job's end: the notes it added to its own line (after `claimedText`) made short; the full notes appended to the
 *  notes file. Returns the new inbox text or null. */
export function tidyJobLine(inbox, claimedText, { card, page, root = ROOT, now = new Date() } = {}) {
  const rows = String(inbox).split('\n');
  const i = rows.findIndex((r) => /^- \[( |x)\] /.test(r) && r.slice(6).startsWith(claimedText));
  if (i < 0) return null;
  const head = rows[i].slice(0, 6) + claimedText; const appended = rows[i].slice(head.length);
  const file = notesFileOf(card, page, root);
  const { text, moved } = tidyNotes(appended, { where: rel(file, root) });
  if (!moved.length) return null;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `\n## Notes moved from the to-do line (${now.toISOString().slice(0, 16)} UTC)\n${moved.map((m) => `- ${m}`).join('\n')}\n`);
  rows[i] = head + text;
  return rows.join('\n');
}
/** At a sync: new open unclaimed lines with a long task -> short + the full task in a file. Returns the new text or null. */
export function shortNewLines(inbox, { root = ROOT } = {}) {
  let changed = false;
  const rows = String(inbox).split('\n').map((r) => {
    if (!r.startsWith('- [ ] ') || r.includes(' -- ')) return r; // claimed / noted lines are a job's: never cut here
    const t = r.slice(6); const at = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)/.exec(t)?.[1]?.replace(':', '') ?? 'line';
    const card = /\(card (\w+)[);]/.exec(t)?.[1] ?? 'site';
    const f = path.join(root, 'data', 'trello-sync', 'line-notes', `${at}-${card}-${t.length}.md`);
    const s = shortTask(t, { file: rel(f, root) }); if (!s) return r;
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `# The full task of the to-do line (moved ${new Date().toISOString().slice(0, 16)} UTC)\n\n${s.full}\n`);
    changed = true; return `- [ ] ${s.text}`;
  });
  return changed ? rows.join('\n') : null;
}

/** A cut OPEN line that lost its page (cut before the page mark existed, 19 Dec 2026) gets the page mark of its full task
 *  file back. -> { text, fixed } or null. The hourly stuck check (stuck-check.mjs) runs it. */
export function repairCutPageLines(inbox, { root = ROOT } = {}) {
  const eol = String(inbox).includes('\r\n') ? '\r\n' : '\n';
  const rows = String(inbox).split(/\r?\n/); let fixed = 0;
  rows.forEach((r, i) => {
    if (!r.startsWith('- [ ] ')) return;
    const m = / \.\.\. THE FULL TASK: (\S+) \(read it first\)/.exec(r); if (!m) return;
    const own = r.slice(6).split(' -- ')[0];
    if (pageMarkOf(own)) return;
    let full = ''; try { full = fs.readFileSync(path.join(root, m[1]), 'utf8'); } catch { return; }
    const mark = pageMarkOf(full); if (!mark) return;
    rows[i] = r.replace(m[0], ` ... ${mark}${m[0]}`); fixed += 1;
  });
  return fixed ? { text: rows.join(eol), fixed } : null;
}
