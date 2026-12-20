// HARD LIMIT PER PAGE (work order 3 W3b G3, owner 3 Dec 2026): "a hard limit per page for AI tokens and minutes. Past
// the limit the tool stops and reports on the board, and never continues by itself. Suggest the numbers from the
// tool's own records; I decide them." (archive/owner-rules/feedback-build-method-3dec.md G3)
//
// The numbers: config.json autoWork.pageLimit = { minutes, tokens }. null = NOT DECIDED by the owner yet: then no limit
// is used (no number is chosen for him). What counts: the worker sessions of ONE page (card + page slug), their clock
// minutes and their AI tokens (input + cache write + cache read + output; scripts/page-metrics.mjs logTokens), since
// his newest board comment "OK LIMIT <page>" on the card (his word = a new budget of the same size).
// - before a session: a page at or past the limit is not started (auto-work.mjs blockReason; --dry shows why);
// - during a session: the worker stops it when the page passes the limit (live tokens from the session's stream);
// - then ONE card comment + a question in knowledge/QUESTIONS-FOR-OWNER.md; the line is marked "NOT started again".
// OLD WAY (owner, 3 Dec 2026 after his answer A): "The old Wellness lines past the page limit stay blocked; do not ask me
// for 'OK LIMIT' on them. When W7 starts for Wellness, close those old lines and make new ones. Minutes and tokens used
// by the old way do not count against the new budget." -> config pageLimit.countFrom (ISO): only sessions from then
// count; an inbox line WRITTEN before it (its leading time, UTC; no time = old) whose page used the limit before it is an
// OLD LINE: blocked for good, no card comment, no question, "OK LIMIT" does not free it; W7 closes it, makes a new one.
//   node scripts/page-limit.mjs suggest          the numbers per page from the records, and options for the owner
//   node scripts/page-limit.mjs show <card> <page>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUsage, pageOfSession, tokensOfLog } from './page-metrics.mjs';
import { parseInbox } from './auto-work.mjs';
import { cardComments, okComment, boardComment, normName } from '../squarespace/approvals.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = path.join(ROOT, 'data', 'trello-sync', 'auto-work', 'usage.csv');
const INBOX = path.join(ROOT, 'data', 'trello-sync', 'inbox.md');
const STATE = path.join(ROOT, 'data', 'trello-sync', 'auto-work', 'page-limits.json');
const QUESTIONS = path.join(ROOT, 'knowledge', 'QUESTIONS-FOR-OWNER.md');

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : Number(v));
/** LIMITS PER JOB TYPE (owner W6, 5 Dec 2026): design 25M and build 25M AI tokens per PAGE, revision 10M and delivery
 *  5M per CARD (config autoWork.pageLimit.byJob = { <type>: { tokens, per: 'page' | 'card' } }). */
export const JOB_TYPES = ['design', 'build', 'revision', 'delivery'];
/** The job type of an inbox line (pure; its tag). Unknown page work counts as build. */
export function jobTypeOf(text) {
  const s = String(text ?? '').replace(/^\s*-\s*\[.\]\s*/, '').replace(/^\d{4}-\d\d-\d\dT\d\d:\d\d\s*/, '');
  if (/^(DELIVER|SITE END)/.test(s)) return 'delivery';
  if (/^(NEW REVISION|START REVISION|REVISION|OWNER REQUEST)/.test(s)) return 'revision';
  if (/^(START NEW SITE|DESIGN)/.test(s)) return 'design';
  return 'build';
}
/** The BUDGET type of an inbox line (pure): a PAGE REVIEW has its own budget (14 Dec 2026, alexmorgan: the review of
 *  Home could not start because the BUILD of Home had used the page's 90 minutes; the review is a different job). Its
 *  numbers: config pageLimit.byJob.review, else the plain pageLimit. The job FILE stays jobTypeOf. */
export const budgetTypeOf = (text) => (/^PAGE REVIEW\b/.test(String(text ?? '').replace(/^\s*-\s*\[.\]\s*/, '').replace(/^\d{4}-\d\d-\d\dT\d\d:\d\d\s*/, '')) ? 'review' : jobTypeOf(text));
/** The owner's numbers from the worker config: { minutes, tokens, per } for a job type (null = not decided). */
export const limitOf = (cfg, type = null) => {
  const from = Date.parse(cfg?.pageLimit?.countFrom ?? '');
  const job = type ? cfg?.pageLimit?.byJob?.[type] : null;
  return { minutes: num(job?.minutes ?? cfg?.pageLimit?.minutes), tokens: num(job?.tokens ?? cfg?.pageLimit?.tokens), per: job?.per === 'card' ? 'card' : 'page', ...(type ? { type } : {}), ...(Number.isFinite(from) ? { from } : {}) };
};
/** The name a budget is counted and freed under: the page, or the job type for a per-card budget (pure). */
export const budgetName = (lim, page) => (lim.per === 'card' ? lim.type ?? 'card' : page);
/** When an inbox line was written (its leading "YYYY-MM-DDTHH:MM", UTC) in ms, or null. */
export const lineTime = (text) => { const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)/.exec(String(text ?? '')); return m ? Date.parse(`${m[1]}:00Z`) : null; };
/** The block reason of an old line (fixed text: it never asks the owner for anything). */
export const OLD_LINE = 'OLD LINE';
export const limitSet = (lim) => lim.minutes != null || lim.tokens != null;
const fmtTokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

/** A line the worker RESTARTED BY ITSELF after the AI limit (owner 13 Dec 2026, alexmorgan card: "isnt it need to
 *  restart by itself") carries "(new budget from <ISO time>)": its use counts from then. -> ms or null. */
export const lineBudgetSince = (text) => { const m = /\(new budget from (\d{4}-\d\d-\d\dT[\d:.]+Z)\)/.exec(String(text ?? '')); return m ? Date.parse(m[1]) : null; };
export const laterOf = (a, b) => (a == null ? b : b == null ? a : Math.max(a, b));
/** EACH JOB LINE HAS ITS OWN BUDGET (owner 15 Dec 2026: "I cant always check and ask to continue"): a page job counts
 *  from its line's own time (or its "new budget from"), not from the page's whole history; before, a new review or fix
 *  round of a page that had used its minutes once stopped at once and waited for "OK LIMIT <page>". A running job still
 *  stops at the limit and restarts by itself at most 5 times (then ONE question). -> ms or null. */
export const lineSince = (text) => laterOf(lineBudgetSince(text), lineTime(text));

/** The time (ms) of the owner's newest board comment "OK LIMIT <page>" on the card, or null. */
export function okLimitSince(comments, page) {
  const want = normName(page);
  const hits = (comments ?? []).filter((c) => { const ok = boardComment(c) && okComment(c.text); return ok && ok.kind === 'LIMIT' && `${normName(ok.what)} `.startsWith(`${want} `); });
  return hits.length ? Math.max(...hits.map((c) => Date.parse(c.at))) : null;
}

/** What a page used (pure): its worker sessions from `since` and before `until` (ms) -> { sessions, minutes, tokens }.
 *  page null = every session of the card; type = only the sessions of that job type (their inbox line's tag). */
export function pageUse({ card, page, usage, lines, since = null, until = null, type = null }) {
  const at = (r) => r.startedAt ?? Date.parse(r.finished);
  const typeOf = (r) => { const l = lines.find((x) => x.card === r.card && String(x.text).includes(`(log ${r.log})`)); return l ? budgetTypeOf(l.text) : 'build'; };
  const rows = usage.filter((r) => r.card === card && (page == null || pageOfSession(r, lines)?.page === page) && (type == null || typeOf(r) === type) && (since == null || at(r) >= since) && (until == null || at(r) < until));
  return { sessions: rows.length, minutes: rows.reduce((a, r) => a + (r.minutes ?? 0), 0), tokens: rows.reduce((a, r) => a + (r.tokens ?? 0), 0) };
}

/** Is the use at or past the limit? -> the reason or null (pure). */
export function overLimit(use, lim) {
  const out = [];
  if (lim.minutes != null && use.minutes >= lim.minutes) out.push(`${use.minutes} of ${lim.minutes} minutes`);
  if (lim.tokens != null && use.tokens >= lim.tokens) out.push(`${fmtTokens(use.tokens)} of ${fmtTokens(lim.tokens)} AI tokens`);
  return out.length ? out.join(' and ') : null;
}

/** Why a page may not start now (its limit), or null (pure; comments = the card's comments; line = the inbox line). */
export function limitWhy(card, page, { cfg, usage, lines, comments, line = null }) {
  const lim = limitOf(cfg, line ? budgetTypeOf(line.text) : null);
  if (!limitSet(lim) || !card) return null;
  if (lim.per === 'card') {
    const name = budgetName(lim, page); const ok = laterOf(okLimitSince(comments, name), lineBudgetSince(line?.text));
    const since = lim.from != null && (ok == null || ok < lim.from) ? lim.from : ok;
    const why = overLimit(pageUse({ card, page: null, usage, lines, since, type: lim.type }), lim);
    return why ? `JOB LIMIT: the ${lim.type} of this card used ${why} (config autoWork.pageLimit.byJob); not started by itself; the owner's board comment "OK LIMIT ${name}" gives it a new budget` : null;
  }
  if (!page) return null;
  if (lim.from != null && line && (lineTime(line.text) ?? 0) < lim.from) {
    const old = overLimit(pageUse({ card, page, usage, lines, until: lim.from }), lim);
    if (old) return `${OLD_LINE} (owner 3 Dec 2026): page ${page} used ${old} the old way, past the page limit; stays blocked (no question to the owner); W7 closes this line and makes a new one`;
  }
  const ok = laterOf(okLimitSince(comments, page), lineSince(line?.text));
  const since = lim.from != null && (ok == null || ok < lim.from) ? lim.from : ok;
  const why = overLimit(pageUse({ card, page, usage, lines, since, type: lim.type ?? null }), lim);
  return why ? `PAGE LIMIT: page ${page} used ${why} (config autoWork.pageLimit); not started by itself; the owner's board comment "OK LIMIT ${page}" gives it a new budget` : null;
}

/** During a session (pure): prior = the page's use before it; elapsedMin / liveTokens = this session so far. */
export function liveOver({ prior, elapsedMin, liveTokens, lim }) {
  const why = overLimit({ minutes: prior.minutes + elapsedMin, tokens: prior.tokens + liveTokens }, lim);
  return why ? `over the page limit: ${why} (config autoWork.pageLimit)` : null;
}

/**
 * Counts the AI tokens of a running session from its stream-json rows: feed(row) -> the total so far. Each model
 * message counts once (by its id; the stream repeats a message for each of its parts).
 */
export function tokenCounter() {
  const per = new Map();
  let total = 0;
  return (row) => {
    let e; try { e = JSON.parse(row); } catch { return total; }
    const m = e?.type === 'assistant' ? e.message : null;
    if (!m?.usage) return total;
    const u = m.usage; const n = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0);
    const key = m.id ?? `row${per.size}`;
    total += n - (per.get(key) ?? 0); per.set(key, n);
    return total;
  };
}

/** The records now: usage rows (with tokens) and inbox lines. */
export function records({ usageFile = USAGE, inboxFile = INBOX } = {}) {
  const usage = readUsage(fs.existsSync(usageFile) ? fs.readFileSync(usageFile, 'utf8') : '', { tokensOf: (l) => tokensOfLog(l) });
  const lines = fs.existsSync(inboxFile) ? parseInbox(fs.readFileSync(inboxFile, 'utf8')) : [];
  return { usage, lines };
}

/** Tells the owner ONCE per page and budget: a card comment + a question. comment(card, text) writes the comment. */
export function tellLimit(card, page, why, { comment, stateFile = STATE, questionsFile = QUESTIONS, comments = null, now = new Date() } = {}) {
  const since = okLimitSince(comments ?? cardComments(card), page);
  const key = `${card}#${page}#${since ?? 0}`;
  let st = {}; try { st = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* first */ }
  if (st[key]) return { told: false };
  const t = now.toISOString().slice(0, 16);
  comment(card, `STOPPED (page limit): page ${page}: ${why}. The tool stopped it and does not go on by itself. Your board comment "OK LIMIT ${page}" gives the page a new budget of the same size.`);
  fs.appendFileSync(questionsFile, `\n- (${t} UTC, page-limit.mjs) PAGE LIMIT: card ${card} page ${page}: ${why}. Go on with this page? NO DEFAULT: it waits for your board comment "OK LIMIT ${page}".\n`);
  st[key] = now.toISOString();
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, `${JSON.stringify(st, null, 1)}\n`);
  return { told: true };
}

/** Per page totals from the records (pure) -> [{ card, page, sessions, minutes, tokens }], biggest first. */
export function pageTotals({ usage, lines }) {
  const m = new Map();
  for (const r of usage) {
    const at = r.card ? pageOfSession(r, lines) : null;
    if (!at) continue;
    const k = `${r.card}#${at.page}`;
    const p = m.get(k) ?? { card: r.card, page: at.page, sessions: 0, minutes: 0, tokens: 0 };
    p.sessions += 1; p.minutes += r.minutes ?? 0; p.tokens += r.tokens ?? 0;
    m.set(k, p);
  }
  return [...m.values()].sort((a, b) => b.tokens - a.tokens);
}
const pct = (arr, q) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]; };
/** The suggestion for the owner (pure): the spread per page and three options. */
export function suggest(totals) {
  const mins = totals.map((p) => p.minutes); const toks = totals.map((p) => p.tokens);
  const spread = (a) => ({ pages: a.length, median: pct(a, 0.5), p75: pct(a, 0.75), p90: pct(a, 0.9), max: a.length ? Math.max(...a) : null });
  return { minutes: spread(mins), tokens: spread(toks) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, card, page] = process.argv.slice(2);
  const rec = records();
  if (cmd === 'suggest') {
    const totals = pageTotals(rec);
    const s = suggest(totals);
    console.log(`Worker records: ${rec.usage.length} sessions; ${totals.length} pages with page sessions.`);
    console.log(`Minutes per page: median ${s.minutes.median}, 75% of pages under ${s.minutes.p75}, 90% under ${s.minutes.p90}, most ${s.minutes.max}`);
    console.log(`AI tokens per page: median ${fmtTokens(s.tokens.median ?? 0)}, 75% under ${fmtTokens(s.tokens.p75 ?? 0)}, 90% under ${fmtTokens(s.tokens.p90 ?? 0)}, most ${fmtTokens(s.tokens.max ?? 0)}`);
    for (const p of totals.slice(0, 15)) console.log(`  ${p.card} ${p.page.padEnd(24)} ${String(p.sessions).padStart(2)} sessions ${String(p.minutes).padStart(4)} min ${fmtTokens(p.tokens).padStart(7)} tokens`);
  } else if (cmd === 'show' && card && page) {
    const u = pageUse({ card, page, ...rec, since: okLimitSince(cardComments(card), page) });
    console.log(`page ${page} (card ${card}): ${u.sessions} sessions, ${u.minutes} min, ${fmtTokens(u.tokens)} AI tokens`);
  } else console.log('node scripts/page-limit.mjs suggest | show <card> <page>');
}
