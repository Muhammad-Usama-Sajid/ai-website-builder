// DAILY SUMMARY ON THE BOARD (work order 3 W3b G6, owner 3 Dec 2026): "A short daily summary on the board: what ran,
// minutes, AI tokens, what failed, what waits for me." (archive/owner-rules/feedback-build-method-3dec.md G6). A script, no AI.
//
// ONE comment per day on the "Claude chat" card (data/phone-app/chat.json), from the tool's own records:
//   what ran    worker sessions (data/trello-sync/auto-work/usage.csv), page saves (the save step's backups in
//               data/layout-edit/<site>/<page>/backups/), tool changes (git commits), quick full tests (G5)
//   minutes     worker session clock minutes
//   AI tokens   every Claude session of this folder (chats AND worker: the transcripts in
//               %USERPROFILE%\.claude\projects\<this folder>\*.jsonl, each model message once), and the worker's part
//   failed      worker sessions that stopped / ended with an error, stops (sign-in lost, page data changed: G4),
//               failed quick full tests
//   waits       the hold (G4), page limits reached (G3), questions in knowledge/QUESTIONS-FOR-OWNER.md not answered
// When: every Trello sync run calls dailyTick(); the summary of a day is posted at the first run at or after 21:00 (this
// PC's clock), or at the next run if the PC was off then (a missed day is posted the next day, at most 2 days back).
//   node scripts/daily-summary.mjs [YYYY-MM-DD] [--post]   print (and with --post: put on the card) the summary of a day
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readUsage, tokensOfLog, pageOfSession } from './page-metrics.mjs';
import { windowEntries, dayReport, cardNames } from './ai-day.mjs';
import { parseInbox } from './auto-work.mjs';
import { writeCardComment, holdFile, stopsLog } from '../squarespace/stop-tell.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
export const POST_HOUR = 21;
const STATE = path.join(DATA, 'trello-sync', 'daily-summary.json');
// Claude Code keeps a folder's transcripts under its path with ":" and "\" written as "-" (C:\Users\x -> c--Users-x)
const TRANSCRIPTS = path.join(os.homedir(), '.claude', 'projects', ROOT.replace(/[:\\/]/g, '-').replace(/^[A-Z]/, (c) => c.toLowerCase()));

const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const readLines = (f) => { try { return fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean); } catch { return []; } };
const fmtTokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
/** The local day "YYYY-MM-DD" of a time (this PC's clock). */
export const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** [start, end) of a local day in ms. */
export const dayWindow = (day) => { const [y, m, d] = day.split('-').map(Number); const s = new Date(y, m - 1, d).getTime(); return [s, new Date(y, m - 1, d + 1).getTime()]; };

/** AI tokens of every Claude session of this folder in [start, end): each model message once (pure on the texts). */
export function transcriptTokens(texts, [start, end]) {
  const seen = new Map();
  for (const text of texts) for (const row of String(text).split(/\r?\n/)) {
    if (!row.includes('"usage"')) continue;
    let e; try { e = JSON.parse(row); } catch { continue; }
    const u = e?.type === 'assistant' ? e.message?.usage : null;
    const t = Date.parse(e?.timestamp ?? '');
    if (!u || !(t >= start && t < end)) continue;
    const n = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0);
    seen.set(e.message.id ?? e.uuid, n);
  }
  return [...seen.values()].reduce((a, n) => a + n, 0);
}

/** Questions in QUESTIONS-FOR-OWNER.md that are not answered: their ids ("G3", "LK" ...) (pure). */
export function openQuestions(text) {
  const out = [];
  const blocks = String(text ?? '').split(/\r?\n(?=[A-Z][A-Z0-9]{0,5}\. )/);
  for (const b of blocks) {
    const m = /^([A-Z][A-Z0-9]{0,5})\. /.exec(b);
    if (!m) continue;
    if (/\bANSWERED\b/.test(b) || /\(Information|no answer needed/i.test(b.slice(0, 200))) continue;
    if (/\?/.test(b) || /NO DEFAULT/i.test(b)) out.push(m[1]);
  }
  return [...new Set(out)];
}

/** Page saves of the day: the save step's backups (named by their time) per site -> { site: count }. */
export function savesOf([start, end], dir = path.join(DATA, 'layout-edit')) {
  const per = {};
  let sites = []; try { sites = fs.readdirSync(dir); } catch { return per; }
  for (const s of sites) {
    let pages = []; try { pages = fs.readdirSync(path.join(dir, s)); } catch { continue; }
    for (const p of pages) {
      let files = []; try { files = fs.readdirSync(path.join(dir, s, p, 'backups')); } catch { continue; }
      for (const f of files) {
        const m = /^(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)-(\d{3})Z/.exec(f);
        const t = m ? Date.parse(`${m[1]}:${m[2]}:${m[3]}.${m[4]}Z`) : NaN;
        if (t >= start && t < end) per[s] = (per[s] ?? 0) + 1;
      }
    }
  }
  return per;
}

/** Everything the summary needs for one day, from the records (reads files). */
// STOPS BY CAUSE (owner 16 Dec 2026, "how we can get rid of this mini stuck"): the summary counts the day's job stops by
// cause and how many went on by themselves; a dead end is named, so the tool chat fixes the most common cause at its root.
const CAUSES = [['AI limit', /stopped at the AI limit|over the page limit/], ['outage', /not a fault\) restarted|outage restart/], ['background wait', /waited for its own background job/],
  ['stuck', /no new step for/], ['loop', /the same step with the same answer/], ['time cap', /over the time cap/], ['fresh start', /handed over to a fresh session/], ['error exit', /ended without finishing \(exit/]];
/** -> { n, causes: { cause: n }, wentOn, dead: [card page] } for lines claimed inside [start, end) (pure). */
export function stopsByCause(lines, [start, end]) {
  const r = { n: 0, causes: {}, wentOn: 0, dead: [] };
  for (const l of lines) {
    const at = [...String(l.text).matchAll(/claimed by auto-work (\d{4}-\d\d-\d\dT\d\d:\d\d)/g)].pop()?.[1];
    if (!at || !(Date.parse(`${at}Z`) >= start && Date.parse(`${at}Z`) < end)) continue;
    const ends = String(l.text).split(/ -- (?=auto-work |\(|LEFT FOR )/).slice(1).join(' -- ');
    const cause = CAUSES.find(([, re]) => re.test(ends))?.[0]; if (!cause) continue;
    r.n++; r.causes[cause] = (r.causes[cause] ?? 0) + 1;
    if (/restarted by itself|goes on by itself|continued in a CONTINUE line|restarted in a CONTINUE/.test(ends)) r.wentOn++;
    else if (l.open && /NOT started again by itself/.test(ends) && !/PAUSED/.test(ends)) r.dead.push(`${l.card ?? '-'}${l.page ? ` ${l.page}` : ''}`);
  }
  return r;
}

export function collect(day, { root = ROOT, transcripts = TRANSCRIPTS } = {}) {
  const win = dayWindow(day);
  const [start, end] = win;
  const inside = (t) => t >= start && t < end;
  const usageText = fs.existsSync(path.join(root, 'data', 'trello-sync', 'auto-work', 'usage.csv')) ? fs.readFileSync(path.join(root, 'data', 'trello-sync', 'auto-work', 'usage.csv'), 'utf8') : '';
  const lines = fs.existsSync(path.join(root, 'data', 'trello-sync', 'inbox.md')) ? parseInbox(fs.readFileSync(path.join(root, 'data', 'trello-sync', 'inbox.md'), 'utf8')) : [];
  const sessions = readUsage(usageText, { tokensOf: (l) => tokensOfLog(l, root) }).filter((r) => inside(Date.parse(r.finished)))
    .map((r) => ({ ...r, page: pageOfSession(r, lines)?.page ?? null }));
  let texts = [];
  try { texts = fs.readdirSync(transcripts).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(transcripts, f)).filter((f) => fs.statSync(f).mtimeMs >= start).map((f) => fs.readFileSync(f, 'utf8')); } catch { /* no transcripts */ }
  let commits = [];
  try { commits = execFileSync('git', ['log', `--since=${new Date(start).toISOString()}`, `--until=${new Date(end).toISOString()}`, '--format=%s'], { cwd: root, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean); } catch { /* no git */ }
  const fullTests = readLines(path.join(root, 'data', 'full-test', 'runs.jsonl')).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((r) => r && inside(Date.parse(r.at)));
  const stops = readLines(stopsLog(path.join(root, 'data'))).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((r) => r && r.kind !== 'resumed' && inside(Date.parse(r.at)));
  const hold = readJson(holdFile(path.join(root, 'data')));
  const limits = Object.entries(readJson(path.join(root, 'data', 'trello-sync', 'auto-work', 'page-limits.json'), {}) ?? {}).filter(([, at]) => inside(Date.parse(at))).map(([k]) => k.split('#').slice(0, 2).join(' '));
  const questions = openQuestions(fs.existsSync(path.join(root, 'knowledge', 'QUESTIONS-FOR-OWNER.md')) ? fs.readFileSync(path.join(root, 'knowledge', 'QUESTIONS-FOR-OWNER.md'), 'utf8') : '');
  const jobStops = stopsByCause(lines, win);
  // WHERE THE AI WENT (owner 20 Dec 2026, scripts/ai-day.mjs): this day's and the day before's worker sessions
  const logs = path.join(root, 'data', 'trello-sync', 'auto-work'); const inbox = path.join(root, 'data', 'trello-sync', 'inbox.md');
  const aiEntries = windowEntries(win, { logs, inbox }); const aiPrev = windowEntries([start - (end - start), start], { logs, inbox }).reduce((a, e) => a + e.units, 0) || null;
  return { day, jobStops, sessions, tokensAll: transcriptTokens(texts, win), saves: savesOf(win, path.join(root, 'data', 'layout-edit')), commits, fullTests, stops, hold, limits, questions, aiEntries, aiPrev };
}

/** The comment text (pure). At most about 10 short lines. */
export function summaryText(r) {
  const ses = r.sessions;
  const failed = ses.filter((s) => String(s.exit) !== '0' || s.error === 'yes');
  const minutes = ses.reduce((a, s) => a + (s.minutes ?? 0), 0);
  const workerTokens = ses.reduce((a, s) => a + (s.tokens ?? 0), 0);
  const cost = ses.reduce((a, s) => a + (s.cost ?? 0), 0);
  const savesN = Object.values(r.saves).reduce((a, n) => a + n, 0);
  const what = (s) => `${s.card ?? 'no card'}${s.page ? ` ${s.page}` : ''}`;
  const group = (arr) => { const m = new Map(); for (const s of arr) m.set(what(s), (m.get(what(s)) ?? 0) + 1); return [...m].map(([k, n]) => (n > 1 ? `${k} x${n}` : k)).slice(0, 5).join(', '); };
  const ft = r.fullTests; const ftFailed = ft.filter((t) => !t.ok);
  const out = [`DAILY SUMMARY ${r.day} (a script, no AI: scripts/daily-summary.mjs)`];
  out.push(`- Ran: ${ses.length} worker session(s)${ses.length ? ` (${group(ses)})` : ''}; ${savesN} page save(s)${savesN ? ` on ${Object.keys(r.saves).length} site(s): ${Object.entries(r.saves).map(([s, n]) => `${s} ${n}`).join(', ')}` : ''}; ${r.commits.length} tool change(s)${r.commits.length ? ` ("${r.commits[0].slice(0, 70)}"${r.commits.length > 1 ? ' ...' : ''})` : ''}; quick full test: ${ft.length ? `${ft.length} run(s), ${ft.length - ftFailed.length} passed` : 'not run'}.`);
  out.push(`- Minutes: ${minutes} worker minutes.`);
  out.push(`- AI tokens: ${fmtTokens(r.tokensAll)} in all Claude sessions of the tool folder (chats + worker); the worker's part ${fmtTokens(workerTokens)}${cost ? `, ${cost.toFixed(2)}` : ''}.`);
  if (r.aiEntries?.length) out.push(`- Where the AI went: ${dayReport(r.day, r.aiEntries, { prev: r.aiPrev, names: cardNames(r.aiEntries) }).replace(/^AI USE \S+ \(automatic worker\): /, '')}`);
  const fails = [
    ...failed.map((s) => `worker ${what(s)} (exit ${s.exit}${s.error === 'yes' ? ', error' : ''})`),
    ...r.stops.map((s) => `STOP ${s.kind}${s.site ? ` (${String(s.site).replace(/^https?:\/\//, '')})` : ''}`),
    ...ftFailed.map((t) => `quick full test (${String(t.why ?? '').slice(0, 60)})`)];
  out.push(`- Failed: ${fails.length ? fails.slice(0, 6).join('; ') : 'nothing'}.`);
  const js = r.jobStops; if (js?.n) out.push(`- Job stops: ${js.n} (${Object.entries(js.causes).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}); ${js.wentOn} went on by themselves${js.dead.length ? `; DEAD END ${js.dead.length} (${js.dead.slice(0, 4).join(', ')}): the tool chat fixes the cause` : ''}.`);
  const waits = [
    ...(r.hold ? [`HOLD since ${r.hold.at} (${r.hold.kind}): write "OK RESUME" on card ${r.hold.card}`] : []),
    ...(r.limits.length ? [`page limit reached: ${r.limits.join(', ')} ("OK LIMIT <page>")`] : []),
    ...(r.questions.length ? [`questions not answered (knowledge/QUESTIONS-FOR-OWNER.md): ${r.questions.slice(0, 12).join(', ')}${r.questions.length > 12 ? ' ...' : ''}`] : [])];
  out.push(`- Waits for you: ${waits.length ? waits.join('; ') : 'nothing'}.`);
  return out.join('\n');
}

/** The days to post now (pure): today after POST_HOUR, and a missed day (at most 2 back) not yet posted. */
export function daysToPost(now, posted = {}) {
  const today = dayOf(now);
  const out = [];
  for (let k = 2; k >= 1; k--) { const d = dayOf(new Date(now).setDate(new Date(now).getDate() - k)); if (!posted[d]) out.push(d); }
  if (new Date(now).getHours() >= POST_HOUR && !posted[today]) out.push(today);
  return out;
}

/** Called by every Trello sync run: posts the summaries that are due, once each. -> the days posted. */
export function dailyTick({ now = Date.now(), card = readJson(path.join(DATA, 'phone-app', 'chat.json'))?.cardId, stateFile = STATE, post = (c, t) => writeCardComment(c, t), make = (d) => summaryText(collect(d)) } = {}) {
  const st = readJson(stateFile, null);
  // the first run ever starts with today (no back-posting of old days)
  const posted = st ?? { [dayOf(new Date(now).setDate(new Date(now).getDate() - 1))]: 'start', [dayOf(new Date(now).setDate(new Date(now).getDate() - 2))]: 'start' };
  const done = [];
  for (const d of daysToPost(now, posted)) {
    if (!card) break;
    post(card, make(d));
    posted[d] = new Date(now).toISOString(); done.push(d);
  }
  if (done.length || !st) { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, `${JSON.stringify(posted, null, 1)}\n`); }
  return done;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const day = process.argv.slice(2).find((a) => /^\d{4}-\d\d-\d\d$/.test(a)) ?? dayOf(Date.now());
  const text = summaryText(collect(day));
  console.log(text);
  if (process.argv.includes('--post')) {
    const card = readJson(path.join(DATA, 'phone-app', 'chat.json'))?.cardId;
    console.log(card && writeCardComment(card, text) ? `posted on card ${card}` : 'NOT posted (no "Claude chat" card)');
  }
}
