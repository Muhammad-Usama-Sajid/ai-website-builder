// SMALL NOTE FILES (owner 16 Dec 2026, "okay do that", point 4 of the reliable plan): knowledge/STATUS.md and
// knowledge/QUESTIONS-FOR-OWNER.md had grown to ~59,000 characters each, and every job that reads them pays for it.
// Every Trello sync (plain code, no AI) moves to the archive (archive/knowledge-history/):
//   - STATUS.md: entries ("- ..." lines) older than KEEP_DAYS days; undated lines and the head stay;
//   - QUESTIONS-FOR-OWNER.md: sections ("## ...") that are ANSWERED / DONE / no longer needed and older than a day.
//     An open question always stays, however old.
//   node scripts/notes-archive.mjs [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KEEP_DAYS = 3;
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** The first date a text names ("2026-12-15", "15 Dec 2026"), as ms, or null (pure). */
export function dateOf(text) {
  const s = String(text);
  const a = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(s); const b = /\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (20\d\d)\b/i.exec(s);
  const ta = a ? Date.UTC(+a[1], +a[2] - 1, +a[3]) : null; const tb = b ? Date.UTC(+b[3], MONTHS[b[2].slice(0, 3).toLowerCase()], +b[1]) : null;
  if (ta == null) return tb; if (tb == null) return ta;
  return s.indexOf(a[0]) < s.indexOf(b[0]) ? ta : tb;
}
/** STATUS.md -> { keep, moved } (pure). */
export function splitStatus(md, now = Date.now(), days = KEEP_DAYS) {
  const keep = []; const moved = [];
  for (const l of String(md).replace(/\r/g, '').split('\n')) {
    const d = /^- /.test(l) && !/moved to archive/.test(l) ? dateOf(l) : null;
    (d != null && now - d > days * 86400e3 ? moved : keep).push(l);
  }
  return { keep: keep.join('\n'), moved };
}
// Only the plain markers the chats write: ANSWERED (capitals) anywhere, or DONE at a line start / "DONE (date".
// "Answer: ..." (how to answer) and "ANSWER (owner): wait ..." (put off) do not count: the question stays.
const ANSWERED = /\bANSWERED\b|^\s*-?\s*\**DONE\b|\bDONE \(\d/m;
/** QUESTIONS-FOR-OWNER.md -> { keep, moved } (pure): whole "## " sections that are answered and older than a day. */
export function splitQuestions(md, now = Date.now()) {
  const parts = String(md).replace(/\r/g, '').split(/\n(?=## )/);
  const keep = [parts[0]]; const moved = [];
  for (const p of parts.slice(1)) {
    const head = p.split('\n')[0]; const d = dateOf(head) ?? dateOf(p);
    const answered = ANSWERED.test(p);
    (answered && d != null && now - d > 86400e3 ? moved : keep).push(p);
  }
  return { keep: keep.join('\n'), moved };
}

function apply(file, split, archive, { dry, now }) {
  const f = path.join(ROOT, file); if (!fs.existsSync(f)) return 0;
  const { keep, moved } = split(fs.readFileSync(f, 'utf8'), now);
  if (!moved.length) return 0;
  if (!dry) {
    const a = path.join(ROOT, 'archive', 'knowledge-history', archive); fs.mkdirSync(path.dirname(a), { recursive: true });
    fs.appendFileSync(a, `\n\n# Moved from ${file} on ${new Date(now).toISOString().slice(0, 16)} UTC (scripts/notes-archive.mjs)\n${moved.join('\n')}\n`);
    fs.writeFileSync(`${f}.tmp`, keep.endsWith('\n') ? keep : `${keep}\n`); fs.renameSync(`${f}.tmp`, f);
  }
  return moved.length;
}
export function archiveNotes({ dry = false, now = Date.now() } = {}) {
  return { status: apply('knowledge/STATUS.md', splitStatus, 'STATUS-archive.md', { dry, now }), questions: apply('knowledge/QUESTIONS-FOR-OWNER.md', splitQuestions, 'QUESTIONS-archive.md', { dry, now }) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dry = process.argv.includes('--dry'); const r = archiveNotes({ dry });
  console.log(`${dry ? 'would move' : 'moved'}: STATUS.md ${r.status} entr(ies), QUESTIONS-FOR-OWNER.md ${r.questions} answered section(s)`);
}
