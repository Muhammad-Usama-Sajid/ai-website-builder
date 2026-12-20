// HOURLY STUCK CHECK (owner 19 Dec 2026: "can we add hourly check if there is no stuck job or error if that not cost too
// much ai"). PLAIN CODE, NO AI: the Trello sync runs it once an hour (every 2nd run). It reads the to-do list, the
// running sessions and the sync log, and finds:
//   1. a line the worker ended and nobody starts again ("needs a look"), open for 1 h or more;
//   2. a line that has WAITED 3 h or more while other work runs (19 Dec: 2 Northwind 2 pages waited 7 h behind the other
//      pages because their cut lines lost the page name). Normal waits are no finding: a wait for the Claude limit's
//      reset, a line left for the owner / PAUSED, a FINAL card, an OLD LINE, the site end and any whole-site line (they wait
//      for the pages), a review waiting for its own page's build, a commit-only line (it waits for clean tests);
//   3. a running session whose log has not changed for 45 min (its own watchdog should have stopped it);
//   4. errors in the sync log in the last hour.
// It first repairs what it can by itself (a cut page line gets its page mark back). A NEW finding goes in ONE short
// comment on the owner's chat card (the same finding at most once in 12 h); the full list is in
// data/trello-sync/stuck-report.md. Nothing is stopped or deleted here. AUTO FIX (owner 19 Dec): new findings also get
// ONE capped "TOOL FIX: STUCK FIX" line for the worker (AI): small fixes at once, a major change only after his YES.
//   node scripts/stuck-check.mjs          -> runs the check now (prints the findings; posts a comment for new ones)
//   node scripts/stuck-check.mjs --dry    -> prints only
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'data', 'trello-sync');
const INBOX = path.join(DIR, 'inbox.md');
const STATE = path.join(DIR, 'auto-work', 'stuck-check.json');
const REPORT = path.join(DIR, 'stuck-report.md');
const SYNC_LOG = path.join(DIR, 'sync.log');

export const EVERY_MIN = 55;          // once an hour (the sync runs every 30 min)
export const LOOK_AFTER_H = 1;        // a "needs a look" line
export const WAIT_AFTER_H = 3;        // a waiting line
export const SILENT_MIN = 45;         // a running session's log
export const QUIET_H = 12;            // the same finding is told again only after this

/** A wait that is normal, never a finding (pure). */
export function normalWait(l, why) {
  const w = String(why ?? ''); const t = String(l?.text ?? '');
  if (/^(FINAL card|OLD LINE|starts now|not for this worker)|waits: not before|left for |^claimed, still active|open at \/config|^on hold|limit/i.test(w)) return true;
  if (/-- LEFT FOR (the )?owner|PAUSED/i.test(t)) return true;
  if (/^(?:\d{4}-\d\d-\d\dT\d\d:\d\d\s+)?(?:SITE END|DELIVER)\b[^:]{0,40}:/.test(t)) return true;
  if (/^(?:\d{4}-\d\d-\d\dT\d\d:\d\d\s+)?TOOL FIX \(commit only\)/.test(t)) return true;
  if (l?.job === 'review' && l?.page && new RegExp(`^page ${l.page} of this card runs`).test(w)) return true;
  if (!l?.page && /^page \S+ of this card runs/.test(w)) return true; // a whole-site line waits for its pages (by design)
  return false;
}
const lineKey = (l) => `${l.card ?? '-'}|${l.page ?? ''}|${String(l.text).slice(0, 60)}`;
const short = (s, n = 110) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 3)}...` : t; };

/**
 * The findings (pure). waiting = [{ line, why }] (auto-work planBatch); running = [{ card, page, line, log, mtimeMs }];
 * seen = { <key>: firstSeenMs } of waiting lines from the last runs. -> { findings: [{ key, kind, card, text }], seen }
 */
export function stuckFindings({ waiting = [], running = [], syncLog = '', seen = {}, now = Date.now(), lines = waiting.map((w) => w.line) } = {}) {
  const findings = []; const nextSeen = {};
  for (const { line: l, why } of waiting) {
    // since when it waits: an unclaimed line since it was written (its time stamp), an ended line since its last claim
    const at = (s) => (s ? Date.parse(`${s}Z`) : NaN);
    const own = /needs a look/.test(why) ? at([...String(l.text).matchAll(/claimed by auto-work (\d{4}-\d\d-\d\dT\d\d:\d\d)/g)].pop()?.[1])
      : !l.claimed ? at(/^(\d{4}-\d\d-\d\dT\d\d:\d\d)/.exec(l.text)?.[1]) : NaN;
    const k = lineKey(l); const first = Math.min(seen[k] ?? now, Number.isFinite(own) ? own : now); nextSeen[k] = first;
    const hours = (now - first) / 3600e3; const where = `${l.card ? `card ${l.card}` : 'tool'}${l.page ? ` page ${l.page}` : ''}`;
    if (/needs a look/.test(why)) {
      if (/TOOL FIX \(commit only\)/.test(l.text)) continue;
      // a review left for its page's build goes on by itself when that build closes (reviveReadyReviews)
      if (l.job === 'review' && lines.some((o) => o.open && o.job === 'build' && o.card === l.card && o.page === l.page)) continue;
      if (hours >= LOOK_AFTER_H) findings.push({ key: `look|${k}`, kind: 'ended', card: l.card, text: `Line ${l.index + 1} (${where}) ended and does not start again by itself (${Math.floor(hours)} h): ${short(l.text)}` });
      continue;
    }
    if (normalWait(l, why)) continue;
    if (hours >= WAIT_AFTER_H) findings.push({ key: `wait|${k}`, kind: 'waits', card: l.card, text: `Line ${l.index + 1} (${where}) has waited ${Math.floor(hours)} h: ${short(why.replace(/\(inbox line \d+\)/, ''), 90)}` });
  }
  for (const r of running) {
    if (r.mtimeMs == null) continue;
    const min = (now - r.mtimeMs) / 60e3;
    if (min >= SILENT_MIN) findings.push({ key: `silent|${r.log}`, kind: 'silent', card: r.card, text: `A running job (${r.card ? `card ${r.card}` : 'tool'}${r.page ? ` page ${r.page}` : ''}) has written nothing for ${Math.floor(min)} min (log ${r.log})` });
  }
  const errs = String(syncLog).split(/\r?\n/).filter((x) => {
    const at = Date.parse(x.slice(0, 24)); return at && now - at <= 3600e3 && /\b(failed|error)\b/i.test(x);
  });
  for (const e of errs.slice(-3)) findings.push({ key: `sync|${e.slice(25, 90).replace(/\d+/g, '#')}`, kind: 'error', card: null, text: `Sync error: ${short(e.slice(25), 140)}` });
  return { findings, seen: nextSeen };
}

/** Which findings to tell now (pure): new ones, or the same one again after QUIET_H. -> { tell, told } */
export function toTell(findings, told = {}, now = Date.now()) {
  const tell = findings.filter((f) => !(told[f.key] && now - told[f.key] < QUIET_H * 3600e3));
  const next = {}; for (const f of findings) next[f.key] = tell.includes(f) ? now : (told[f.key] ?? now);
  return { tell, told: next };
}

/** The card comment (pure): plain short English for the owner. */
export function commentText(tell, fixed = 0, autoFix = false) {
  const lines = tell.slice(0, 8).map((f) => `- ${f.text}`);
  const more = tell.length > 8 ? `\n- and ${tell.length - 8} more (data/trello-sync/stuck-report.md)` : '';
  const next = autoFix ? 'A fix job has started by itself (small fixes only; for a big change it asks you first).' : 'A tool chat can fix it.';
  return `HOURLY CHECK (no AI): ${tell.length} thing(s) may be stuck.${fixed ? ` ${fixed} fixed by itself.` : ''}\n${lines.join('\n')}${more}\n${next} Full list: data/trello-sync/stuck-report.md`;
}

// AUTO FIX (owner 19 Dec 2026: "yes auto fix but for major change ask me"): for new findings the check also writes ONE
// "TOOL FIX: STUCK FIX" line; a worker session (AI) finds why and makes the work go on. A SMALL fix it does at once; a
// MAJOR change it never does: it asks the owner on the chat card and waits for his YES. Cost cap: one such line open at
// a time, at most AI_FIX_PER_DAY a day. Off: config.json autoWork.stuckAutoFix = false.
export const AI_FIX_PER_DAY = 4;
export const STUCK_FIX_RULES = [
  'Find WHY each one is stuck (the inbox line, its log, the page progress file, node scripts/auto-work.mjs --dry) and make the work go on.',
  'SMALL FIX = do it now: start the stuck job again (a CONTINUE line), mend or close a broken or duplicate to-do line, or a small tool code fix with a test that fails on the old code (+ method list, rule 2).',
  'MAJOR CHANGE = do NOT do it: a change to how pages are built, checked or delivered, to the hard rules, to config limits, more than 3 code files or about 80 changed lines, deleting anything, anything on a live site (switch / publish), billing.',
  'For a major change post ONE comment on the chat card: "QUESTION (stuck fix): <what is stuck, what you want to change and why, short plain English>. Say YES to do it." and end the line with -- LEFT FOR owner: <the question>.',
  "Never build or change a client page here. Commit only your own lines; if npm test fails on other sessions' work, queue a TOOL FIX (commit only) line. End with -- DONE <what you fixed>.",
].join(' ');
/** The STUCK FIX line for the worker (pure), or null: never while one is open; the day cap. */
export function stuckFixLine(tell, { inbox = '', fixesToday = 0, max = AI_FIX_PER_DAY, now = Date.now() } = {}) {
  if (!tell.length || fixesToday >= max) return null;
  if (String(inbox).split(/\r?\n/).some((r) => r.startsWith('- [ ] ') && /TOOL FIX: STUCK FIX/.test(r))) return null;
  const list = tell.slice(0, 5).map((f, i) => `(${i + 1}) ${f.text.slice(0, 200)}`).join(' ');
  return `${new Date(now).toISOString().slice(0, 16)} TOOL FIX: STUCK FIX (hourly check; owner 19 Dec 2026 "yes auto fix but for major change ask me"): ${list}. ${STUCK_FIX_RULES} (times UTC)`;
}

/** Live: once an hour (force = now). Returns { ran, findings, tell, fixed }. */
export async function stuckTick({ force = false, dry = false, now = Date.now() } = {}) {
  let state = {}; try { state = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { /* first run */ }
  if (!force && state.lastRun && now - Date.parse(state.lastRun) < EVERY_MIN * 60e3) return { ran: false };
  const aw = await import('./auto-work.mjs');
  const cfg = aw.readConfig();
  if (!fs.existsSync(INBOX)) return { ran: false };
  // 1. repair first what the tool can repair by itself
  let fixed = 0;
  if (!dry) {
    try {
      const { repairCutPageLines } = await import('./line-notes.mjs');
      const r = repairCutPageLines(fs.readFileSync(INBOX, 'utf8'));
      if (r) { fs.writeFileSync(`${INBOX}.tmp`, r.text); fs.renameSync(`${INBOX}.tmp`, INBOX); fixed += r.fixed; }
    } catch { /* the finding stays */ }
  }
  const lines = aw.parseInbox(fs.readFileSync(INBOX, 'utf8'));
  const plan = aw.planBatch(lines, { claims: aw.liveClaimFacts(cfg), finalCards: cfg.finalCards, max: aw.sessionsMax(cfg), oneSite: cfg.oneSite, siteOrder: cfg.siteOrder, pageBatch: cfg.pageBatch, pageOrder: cfg.pageOrder?.[aw.focusCard(lines, cfg) ?? ''] ?? [] });
  const running = aw.readRunning().map((r) => { let mtimeMs = null; try { mtimeMs = fs.statSync(path.join(ROOT, r.log)).mtimeMs; } catch { /* no log */ } return { card: r.card, page: r.page, log: r.log, mtimeMs }; });
  let syncLog = ''; try { const b = fs.readFileSync(SYNC_LOG); syncLog = b.subarray(Math.max(0, b.length - 60000)).toString('utf8'); } catch { /* none */ }
  const { findings, seen } = stuckFindings({ waiting: plan.waiting, running, syncLog, seen: state.seen ?? {}, now, lines });
  const { tell, told } = toTell(findings, state.told ?? {}, now);
  const stamp = new Date(now).toISOString().slice(0, 16);
  const report = `# Hourly stuck check (no AI) - ${stamp} UTC\n\n${findings.length ? findings.map((f) => `- ${f.text}`).join('\n') : 'Nothing stuck.'}\n${fixed ? `\nFixed by itself: ${fixed} cut page line(s) got their page name back.\n` : ''}`;
  let autoFix = false;
  if (!dry) {
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    // AUTO FIX: one STUCK FIX line for the worker (AI), capped
    const day = stamp.slice(0, 10); const fixes = state.fixDay === day ? (state.fixesToday ?? 0) : 0;
    const fixText = cfg.stuckAutoFix === false ? null : stuckFixLine(tell, { inbox: fs.readFileSync(INBOX, 'utf8'), fixesToday: fixes, now });
    if (fixText) { const cur = fs.readFileSync(INBOX, 'utf8'); fs.writeFileSync(`${INBOX}.tmp`, `${cur}${cur.endsWith('\n') ? '' : '\n'}- [ ] ${fixText}\n`); fs.renameSync(`${INBOX}.tmp`, INBOX); autoFix = true; }
    fs.writeFileSync(STATE, JSON.stringify({ lastRun: new Date(now).toISOString(), seen, told, fixDay: day, fixesToday: fixes + (autoFix ? 1 : 0) }, null, 1));
    fs.writeFileSync(REPORT, report);
    const card = aw.chatCardId();
    if (tell.length && card) spawn(process.execPath, [path.join(ROOT, 'scripts', 'card-comment.mjs'), card, commentText(tell, fixed, autoFix)], { cwd: ROOT, stdio: 'ignore', windowsHide: true, detached: true }).unref();
  }
  return { ran: true, findings, tell, fixed, report, autoFix };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await stuckTick({ force: true, dry: process.argv.includes('--dry') });
  console.log(r.report ?? 'not run');
  if (r.tell?.length && !process.argv.includes('--dry')) console.log(`(${r.tell.length} new finding(s) posted on the chat card)`);
}
