// PER-PAGE RECORD (tool fix phase 7, 3 Dec 2026; plan knowledge/TOOL-FIX-PLAN.md: "a script records, per page: rounds,
// minutes and usage. No AI writes this."). Reads the inbox (page lines, their rounds and logs) and the worker's
// data/trello-sync/auto-work/usage.csv (one row per session: cost, model, log), and writes
// data/clients/<id>/pages/metrics.json. The worker runs it after every page session; anyone may run it by hand.
//   node scripts/page-metrics.mjs <clientId> [--inbox <file>] [--usage <file>] [--out <file>] [--print]
//   node scripts/page-metrics.mjs --summary [--usage <file>]   average $ and minutes per worker session (all, per model)
// Minutes are CLOCK minutes of a session: from its start (the time in its log name) to its end (usage.csv "finished");
// the csv "minutes" column (the API's own duration) is often 0 for long sessions, so it is not used.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseInbox, roundOf } from './auto-work.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = path.join(ROOT, 'data', 'trello-sync', 'auto-work', 'usage.csv');
const INBOX = path.join(ROOT, 'data', 'trello-sync', 'inbox.md');

/**
 * AI TOKENS of a finished session (W3b G3 / G6): the "usage" of the session's result line in its log = input + cache
 * write + cache read + output tokens (all tokens the model read or wrote), or null when the log has no result.
 */
export function logTokens(logText) {
  for (const row of String(logText ?? '').trim().split(/\r?\n/).reverse()) {
    if (!row.startsWith('{') || !row.includes('"usage"')) continue;
    try {
      const r = JSON.parse(row);
      if (r.type !== 'result' || !r.usage) continue;
      const u = r.usage;
      return (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0);
    } catch { /* not the result line */ }
  }
  return null;
}
/** Tokens of the session whose log is `rel` (relative to the tool folder), null when the log is gone or has no result. */
export const tokensOfLog = (rel, root = ROOT) => { try { return logTokens(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { return null; } };

/** usage.csv text -> rows { finished, card, model, exit, cost, log, startedAt, minutes, tokens }. tokensOf(log) -> number | null. */
export function readUsage(text, { tokensOf = () => null } = {}) {
  const rows = String(text ?? '').trim().split(/\r?\n/);
  const head = (rows.shift() ?? '').split(',');
  return rows.filter(Boolean).map((r) => {
    const c = r.split(',');
    const o = Object.fromEntries(head.map((h, i) => [h, c[i] ?? '']));
    const stamp = /(\d{4}-\d\d-\d\d)-(\d\d)-(\d\d)-/.exec(path.basename(o.log ?? ''));
    const startedAt = stamp ? Date.parse(`${stamp[1]}T${stamp[2]}:${stamp[3]}:00Z`) : null;
    const end = Date.parse(o.finished);
    return {
      finished: o.finished, card: o.card || null, model: o.model, exit: o.exit, log: o.log,
      cost: o.cost_usd === '' ? null : Number(o.cost_usd), tokens: o.log ? tokensOf(o.log) : null,
      startedAt, minutes: startedAt != null && !Number.isNaN(end) ? Math.max(0, Math.round((end - startedAt) / 60000)) : null,
    };
  });
}

/** The page a session worked on: from the inbox line that names its log, else from the log name (<card>-<page>.log). */
export function pageOfSession(row, lines) {
  const line = lines.find((l) => l.page && l.card === row.card && l.text.includes(`(log ${row.log})`));
  if (line) return { page: line.page, job: line.job };
  const m = row.card ? new RegExp(`^\\d{4}-\\d\\d-\\d\\d-\\d\\d-\\d\\d-${row.card}-(.+?)(?:-\\d{1,5})?\\.log$`).exec(path.basename(row.log ?? '')) : null;
  return m ? { page: m[1].replace(/^new-/, ''), job: null } : null;
}

const lineTime = (text) => { const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)/.exec(text); return m ? Date.parse(`${m[1]}:00Z`) : null; };
const money = (n) => Math.round(n * 100) / 100;

/** The record of one card (pure): { card, writtenBy, updatedAt, pages: { <slug>: {...} } }. */
export function pageMetrics({ id, lines, usage, now = new Date() }) {
  const pages = {};
  const of = (slug) => (pages[slug] ??= {
    rounds: 0, buildLines: 0, reviewLines: 0, openLines: 0, sessions: 0, buildSessions: 0, reviewSessions: 0,
    sessionMinutes: 0, costUsd: 0, tokens: 0, models: {}, firstLineAt: null, lastSessionAt: null, clockMinutes: null, state: 'open',
  });
  for (const l of lines) {
    if (l.card !== id || !l.page) continue;
    const p = of(l.page);
    p.rounds = Math.max(p.rounds, roundOf(l.text));
    if (l.job === 'build') p.buildLines += 1; else p.reviewLines += 1;
    if (l.open) p.openLines += 1;
    const t = lineTime(l.text);
    if (t != null && (p.firstLineAt == null || t < Date.parse(p.firstLineAt))) p.firstLineAt = new Date(t).toISOString();
  }
  for (const row of usage) {
    if (row.card !== id) continue;
    const at = pageOfSession(row, lines);
    if (!at) continue;
    const p = of(at.page);
    p.sessions += 1;
    if (at.job === 'build') p.buildSessions += 1;
    if (at.job === 'review') p.reviewSessions += 1;
    p.sessionMinutes += row.minutes ?? 0;
    p.costUsd = money(p.costUsd + (row.cost ?? 0));
    p.tokens += row.tokens ?? 0;
    p.models[row.model] = (p.models[row.model] ?? 0) + 1;
    if (!p.lastSessionAt || row.finished > p.lastSessionAt) p.lastSessionAt = row.finished;
  }
  for (const p of Object.values(pages)) {
    if (p.firstLineAt && p.lastSessionAt) p.clockMinutes = Math.max(0, Math.round((Date.parse(p.lastSessionAt) - Date.parse(p.firstLineAt)) / 60000));
    p.state = p.openLines ? 'open' : p.reviewLines ? 'done' : 'built, no review line';
  }
  return { card: id, writtenBy: 'scripts/page-metrics.mjs (a script, no AI)', updatedAt: now.toISOString(), pages };
}

/** Average cost and clock minutes per worker session (pure): { all, byModel } of { sessions, avgUsd, avgMinutes, totalUsd }. */
export function usageSummary(usage) {
  const sum = (rows) => {
    const priced = rows.filter((r) => r.cost != null);
    const timed = rows.filter((r) => r.minutes != null);
    const usd = priced.reduce((a, r) => a + r.cost, 0);
    return {
      sessions: rows.length, avgUsd: priced.length ? money(usd / priced.length) : null,
      avgMinutes: timed.length ? Math.round(timed.reduce((a, r) => a + r.minutes, 0) / timed.length) : null, totalUsd: money(usd),
    };
  };
  const byModel = {};
  for (const m of [...new Set(usage.map((r) => r.model))]) byModel[m] = sum(usage.filter((r) => r.model === m));
  return { all: sum(usage), byModel };
}

function main(argv) {
  const value = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : null);
  const VALUED = new Set(['--inbox', '--usage', '--out']);
  const usage = readUsage(fs.existsSync(value('--usage') ?? USAGE) ? fs.readFileSync(value('--usage') ?? USAGE, 'utf8') : '', { tokensOf: (l) => tokensOfLog(l) });
  if (argv.includes('--summary')) {
    const s = usageSummary(usage);
    const row = (k, v) => `${k}: ${v.sessions} sessions, average $${v.avgUsd} and ${v.avgMinutes} min each (total $${v.totalUsd})`;
    console.log([row('all', s.all), ...Object.entries(s.byModel).map(([m, v]) => row(m, v))].join('\n'));
    return;
  }
  const [id] = argv.filter((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1]));
  if (!id) throw new Error('usage: node scripts/page-metrics.mjs <clientId> [--inbox <file>] [--usage <file>] [--out <file>] [--print] | --summary');
  const inbox = value('--inbox') ?? INBOX;
  const lines = fs.existsSync(inbox) ? parseInbox(fs.readFileSync(inbox, 'utf8')) : [];
  const rec = pageMetrics({ id, lines, usage });
  const out = value('--out') ?? path.join(ROOT, 'data', 'clients', id, 'pages', 'metrics.json');
  if (!fs.existsSync(path.join(ROOT, 'data', 'clients', id)) && !value('--out')) throw new Error(`no card ${id} (data/clients/${id})`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(`${out}.tmp`, `${JSON.stringify(rec, null, 2)}\n`);
  fs.renameSync(`${out}.tmp`, out);
  if (argv.includes('--print')) console.log(JSON.stringify(rec, null, 2));
  else console.log(`page metrics: ${Object.keys(rec.pages).length} page(s) -> ${path.relative(ROOT, out).replace(/\\/g, '/')}`);
}

if (process.argv[1] && path.basename(process.argv[1]) === 'page-metrics.mjs') {
  try { main(process.argv.slice(2)); } catch (e) { console.error(`page-metrics: ${e.message}`); process.exitCode = 1; }
}
