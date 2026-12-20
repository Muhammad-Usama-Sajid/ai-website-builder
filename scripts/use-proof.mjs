// PROOF OF USE (owner's plan step 10, 15 Dec 2026: "make sure the tool really uses all the updated things and old
// things aside"). Reads the automatic worker's session logs (data/trello-sync/auto-work/*.log) and shows per session:
//   phase page   a fix round (phase 5) / a review (phase 6) got its phase page in its prompt (the "WORKER START" head line, since step 10)
//   tips         the look check's book tips reached the session ("TIPS (from the book)" in a tool result)
//   archive      tool calls that named archive/ or D:\Archive: refused by the hook (scripts/worker-hooks/no-archive.mjs)
//                or OPENED (a miss)
//   note stop    the session's last words stop / wait / ask on a NOTE (notes never stop work: plan step 7) -> look
// A MISS (phase 5 without its page, an archive file opened) makes the exit code 1. Logs from before step 10 (no head
// line) are listed as "before step 10" and not judged.
//   node scripts/use-proof.mjs [--since 2026-12-15] [--card <id>] [<log>...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { oldRef } from './worker-hooks/no-archive.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGS = path.join(ROOT, 'data/trello-sync/auto-work');

/** The proof of one session log (pure: its text). */
export function proofOf(text) {
  const out = { started: false, phasePage: null, linePhase: null, tips: false, archiveTried: 0, archiveRefused: 0, noteStop: false, misses: [] };
  const head = /^WORKER START: .*phase page: (yes|no); line phase: (\w+)/m.exec(text);
  if (head) { out.started = true; out.phasePage = head[1] === 'yes'; out.linePhase = head[2] === 'none' ? null : Number(head[2]); }
  let last = '';
  for (const l of String(text).split(/\r?\n/)) {
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (j.type === 'result' && typeof j.result === 'string') last = j.result;
    for (const c of j.message?.content ?? []) {
      if (c.type === 'tool_use' && oldRef(JSON.stringify(c.input ?? {}))) out.archiveTried++;
      if (c.type === 'tool_result') {
        const r = typeof c.content === 'string' ? c.content : JSON.stringify(c.content ?? '');
        if (/REFUSED \(old things aside/.test(r)) out.archiveRefused++;
        if (/TIPS \(from the book\)/.test(r)) out.tips = true;
      }
      if (c.type === 'text') last = c.text;
    }
  }
  out.noteStop = /\bnotes?\b[^.\n]{0,80}\b(wait|waits|stop|stopped|ask|asked|question)\b|\b(wait|waits|stopped|asks?)\b[^.\n]{0,80}\bnotes?\b/i.test(last);
  if (out.started && [5, 6].includes(out.linePhase) && !out.phasePage) out.misses.push(`phase ${out.linePhase} line without its phase page`);
  if (out.archiveTried > out.archiveRefused) out.misses.push(`archive opened (${out.archiveTried - out.archiveRefused}x)`);
  return out;
}

export function report(rows) {
  const head = '| log | phase page | tips seen | archive tried / refused | note stop | result |\n|---|---|---|---|---|---|';
  const lines = rows.map(({ log, p }) => (p.started
    ? `| ${log} | ${[5, 6].includes(p.linePhase) ? (p.phasePage ? `yes (phase ${p.linePhase})` : `NO (phase ${p.linePhase})`) : 'no phase page due'} | ${p.tips ? 'yes' : '-'} | ${p.archiveTried} / ${p.archiveRefused} | ${p.noteStop ? 'LOOK' : '-'} | ${p.misses.length ? `MISS: ${p.misses.join('; ')}` : 'ok'} |`
    : `| ${log} | before step 10 | ${p.tips ? 'yes' : '-'} | ${p.archiveTried} / ${p.archiveRefused} | ${p.noteStop ? 'LOOK' : '-'} | ${p.archiveTried > p.archiveRefused ? 'archive read (before the hook)' : '-'} |`));
  const judged = rows.filter((r) => r.p.started); const miss = judged.filter((r) => r.p.misses.length);
  return `${head}\n${lines.join('\n')}\n${judged.length} session(s) judged, ${miss.length} with a miss; ${rows.length - judged.length} from before step 10.`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null; };
  const since = opt('since'); const card = opt('card');
  let logs = args.filter((a, i) => !a.startsWith('--') && !['--since', '--card'].includes(args[i - 1]));
  if (!logs.length) {
    logs = fs.readdirSync(LOGS).filter((f) => f.endsWith('.log') && (!card || f.includes(card)) && (!since || f.slice(0, 10) >= since)).sort().map((f) => path.join(LOGS, f));
  }
  const rows = logs.map((f) => ({ log: path.relative(ROOT, path.resolve(f)).replace(/\\/g, '/'), p: proofOf(fs.readFileSync(f, 'utf8')) }));
  console.log(report(rows));
  process.exit(rows.some((r) => r.p.misses.length) ? 1 : 0);
}
