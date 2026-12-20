// WHERE THE AI WENT (owner 20 Dec 2026: "too much ai is getting consumed dont know why?" -> the new plan: "each day one
// short line on the tool card says how much AI was used and where"). PLAIN CODE, NO AI. One line in the DAILY SUMMARY
// (scripts/daily-summary.mjs, 21:00 on the chat card; one daily comment, not two): the day's worker session logs
// (data/trello-sync/auto-work/<yyyy-mm-dd-hh-mm UTC>-*.log): sessions, how many were restarts, the share of the biggest
// pages, and the change against the day before.
// AI use is counted in "units" (the token mix weighted as the price list weights it: a fresh input token 1, a cache
// write 1.25, a cache read 0.1, an output token 5); the comment shows shares and changes, never a money amount.
//   node scripts/ai-day.mjs [yyyy-mm-dd]     -> prints the line for that UTC day (default yesterday), posts nothing
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGS = path.join(ROOT, 'data', 'trello-sync', 'auto-work');
const INBOX = path.join(ROOT, 'data', 'trello-sync', 'inbox.md');

/** The weighted units of one usage record (pure). */
export const unitsOf = (u) => (u?.input_tokens ?? 0) + 1.25 * (u?.cache_creation_input_tokens ?? 0) + 0.1 * (u?.cache_read_input_tokens ?? 0) + 5 * (u?.output_tokens ?? 0);

/** The units one session log used: each AI step counted once (a step is written several times while it streams) (pure). */
export function logUnits(text) {
  const steps = new Map();
  for (const row of String(text).split('\n')) {
    if (!row.startsWith('{"type":"assistant"')) continue;
    let j; try { j = JSON.parse(row); } catch { continue; }
    if (j.message?.id && j.message.usage) steps.set(j.message.id, j.message.usage);
  }
  let w = 0; for (const u of steps.values()) w += unitsOf(u); return w;
}

/** What a log name is: { card, page } (page null = whole-site work, card null = a tool line) (pure). */
export function logWhat(name) {
  const m = /^\d{4}-\d\d-\d\d-\d\d-\d\d-(m[a-z0-9]{11})(?:-(.+))?\.log$/.exec(name);
  return m ? { card: m[1], page: m[2] ?? null } : { card: null, page: null };
}

/** The restart kind of the log's inbox line ("fresh start", "outage restart", ...) or null (pure). */
export function restartOf(inboxText, name) {
  const line = String(inboxText).split(/\r?\n/).find((r) => r.includes(`auto-work/${name}`)) ?? '';
  return /\((fresh start|outage restart|limit restart|retry|wait restart|owner-tab restart) \d+ of \d+\)/.exec(line.split(' THE JOB: ')[0])?.[1] ?? null;
}

/** The short report (pure). entries = [{ name, units, restart }]; prev = the day before's total units (or null);
 *  names = { card: 'site name' }. */
export function dayReport(day, entries, { prev = null, names = {} } = {}) {
  const total = entries.reduce((a, e) => a + e.units, 0);
  if (!entries.length || !total) return `AI USE ${day} (automatic worker): no sessions.`;
  const restarts = entries.filter((e) => e.restart);
  const pct = (v) => `${Math.round((v / total) * 100)}%`;
  const by = new Map();
  for (const e of entries) {
    const w = logWhat(e.name); const key = w.card ? `${names[w.card] ?? w.card} ${w.page ?? 'whole site'}` : 'tool jobs';
    const x = by.get(key) ?? { units: 0, n: 0 }; x.units += e.units; x.n += 1; by.set(key, x);
  }
  const top = [...by].sort((a, b) => b[1].units - a[1].units).slice(0, 3).map(([k, x]) => `${k} ${pct(x.units)} (${x.n} sessions)`).join(', ');
  const change = prev ? ` That is ${total >= prev ? `${Math.round((total / prev - 1) * 100)}% MORE` : `${Math.round((1 - total / prev) * 100)}% less`} than the day before.` : '';
  return `AI USE ${day} (automatic worker): ${entries.length} sessions, ${restarts.length} of them restarts (${pct(restarts.reduce((a, e) => a + e.units, 0))} of the AI).${change} Most AI: ${top}.`;
}

const logTimeMs = (name) => { const m = /^(\d{4})-(\d\d)-(\d\d)-(\d\d)-(\d\d)-/.exec(name); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN; };
/** The sessions that STARTED in [start, end) (ms) from the disk: [{ name, units, restart }]. */
export function windowEntries([start, end], { logs = LOGS, inbox = INBOX } = {}) {
  let names = []; try { names = fs.readdirSync(logs).filter((n) => n.endsWith('.log') && logTimeMs(n) >= start && logTimeMs(n) < end); } catch { return []; }
  let text = ''; try { text = fs.readFileSync(inbox, 'utf8'); } catch { /* no inbox */ }
  return names.map((name) => { let units = 0; try { units = logUnits(fs.readFileSync(path.join(logs, name), 'utf8')); } catch { /* unreadable */ } return { name, units, restart: restartOf(text, name) }; }).filter((e) => e.units > 0);
}

/** The site names of the cards (data/clients/<id>/job.json business name), for a readable report. */
export function cardNames(entries) {
  const out = {};
  for (const e of entries) {
    const { card } = logWhat(e.name); if (!card || out[card]) continue;
    try { const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'clients', card, 'job.json'), 'utf8')); out[card] = String(j.brief?.businessName ?? j.siteName ?? j.name ?? card).split(/\s+[-–]\s+/)[0].slice(0, 30); } catch { out[card] = card; }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const day = process.argv[2] ?? new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
  const entries = windowEntries([Date.parse(`${day}T00:00:00Z`), Date.parse(`${day}T00:00:00Z`) + 86400e3]);
  console.log(dayReport(day, entries, { names: cardNames(entries) }));
}
