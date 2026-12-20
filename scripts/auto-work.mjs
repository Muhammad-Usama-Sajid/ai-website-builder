// AUTOMATIC WORKER (owner, 29 Nov 2026 evening): "Every new order you can start automatically ... instantly. Every
// revision assigned do automatically and must update statuses on both boards."
// Rule: knowledge/archive/owner-rules/feedback-auto-start-orders.md.
//
// The Trello sync (no AI) writes work lines to data/trello-sync/inbox.md and then starts this script. It takes the
// open lines nobody has claimed and gives each to a fresh Claude Code session (claude -p, auto permission mode, the
// project's CLAUDE.md and method list). AI is used only when there is work.
// PARALLEL (owner, 1 Dec 2026: "when a chat crashes its parallel helpers stop; the worker must go on with them, in
// parallel"): up to config.json autoWork.parallel sessions (default 3) run at once, each with its own lock file
// (data/trello-sync/auto-work/running/) and log. A site's pages can be separate lines, one per page
// (PAGE BUILD / PAGE REVIEW, written by scripts/page-jobs.mjs): page lines of the SAME card run side by side, but
// never two lines of the same page; a whole-site line (BUILD, FINISH, header/footer, publish, delivery, a revision)
// still runs alone on its card. A card in config.json "finalCards" (the owner finalized the site) is never worked on.
//   node scripts/auto-work.mjs           do every open, unclaimed line (up to N at once), then stop
//   node scripts/auto-work.mjs --dry     list everything it WOULD start now, in parallel, and why the rest waits
//                                       (also while the worker is switched off; nothing is started or written)
//   node scripts/auto-work.mjs --dry --inbox <file>   the same plan for ANOTHER inbox (a sample; --inbox only with --dry)
//   node scripts/auto-work.mjs --owner-comments   the REPLY worker: only the owner's own board comments (OWNER COMMENT
//                                       lines, written by server/owner-comments.js), with its own lock, so an answer
//                                       comes even while a long job runs (owner, 30 Nov 2026).
// A line is CLAIMED when it ends with "-- claimed by <who> <time>": every chat claims a line before working on it
// (CLAUDE.md section 0), so the worker and a chat never do the same job. Only one worker PROCESS runs at a time
// (auto-work.lock); it runs its sessions side by side and fills free slots by itself every minute.
// A session that ends without marking its line [x] is NOT started again by itself: the line and the card say so.
import { roundApproval, cardComments, faultsApproval, designOk } from '../squarespace/approvals.mjs';
import { activeHold } from '../squarespace/stop-tell.mjs';
import { limitOf, limitSet, limitWhy, liveOver, tokenCounter, records, pageUse, okLimitSince, tellLimit, jobTypeOf, budgetTypeOf, budgetName, lineBudgetSince, lineSince, laterOf } from './page-limit.mjs';
import { phaseBlock, phaseOfLine } from './phase-page.mjs';
import { lastPassed } from './full-test.mjs';
import { isPatchCommitLine } from './commit-ready.mjs';
import { siteEndSplit, siteEndCtx } from '../squarespace/site-end-items.mjs';
import { queueOn, checkState, ensureChecks, reviewCheckNote, BUILD_QUEUE_NOTE, event as queueEvent } from './check-queue.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'data', 'trello-sync');
const INBOX = path.join(DIR, 'inbox.md');
const LOCK = path.join(DIR, 'auto-work.lock');
const REPLY_LOCK = path.join(DIR, 'auto-work-replies.lock');
const LOGS = path.join(DIR, 'auto-work');
const CONFIG_FILE = path.join(DIR, 'config.json');
const CLAUDE = process.env.CLAUDE_CLI ?? path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'npm', 'claude.cmd');

// NEVER STUCK (owner, 29 Nov 2026 evening: "if it meets something it does not know, it must not circle there like the
// old method and waste our hours"). A session is STOPPED when: it shows no new step for stallMinutes (a Claude tool
// call lasts at most 10 min, so silence longer than that means stuck); it repeats the SAME tool call loopRepeats
// times; or it runs longer than maxHours. Then the line and the card say why, and it is NOT started again by itself.
// parallel = sessions at once (1 = the old one-at-a-time worker); minFreeGb = a 2nd, 3rd ... session starts only while
// the PC has this much free memory (owner, 28 Nov: 3 restarts under load; "4 pages at once, 10 overload the PC").
// TOOL FIX PHASE 7 (3 Dec 2026, plan knowledge/TOOL-FIX-PLAN.md): parallel 3 by default (was 6; the owner may raise it
// in config autoWork.parallel - the cost of each extra session is in knowledge/tool-fix-progress.md "Phase 7 result");
// alarmMinutes = open work but nothing running this long -> ONE card comment with the reason (once per stall).
export const DEFAULTS = { enabled: true, model: 'opus', maxHours: 3, stallMinutes: 25, loopRepeats: 5, parallel: 3, minFreeGb: 4, maxCpu: 80, alarmMinutes: 15 };
/** SESSIONS AT ONCE (owner, 18 Dec 2026 tool chat: "no max 5 ... as many as work it can handle"): config autoWork.parallel
 *  0 = NO fixed number; only the PC's room decides (roomFor: minFreeGb free memory AND CPU under maxCpu). A number =
 *  that many at most (the old way). */
export const sessionsMax = (cfg) => (Number(cfg?.parallel) === 0 ? Infinity : Math.max(1, Number(cfg?.parallel) || 1));
/** With no fixed number, ONE new session per round (a minute): a new session needs a while before it uses its memory,
 *  so the next room check must see it first (several started in the same second would all pass the same check). */
export const startsThisRound = (slots, max) => (Number.isFinite(max) ? slots : Math.min(slots, 1));
export const maxText = (max) => (Number.isFinite(max) ? String(max) : 'no fixed number, as many as the PC has room for');
const RUNNING = path.join(LOGS, 'running');
const STALL_FILE = path.join(LOGS, 'stall.json');
const AI_GUARD_FILE = path.join(LOGS, 'ai-guard.json'); // the AI guard's notes already posted (owner 20 Dec 2026)
/** The owner's chat card on our board ("Claude chat", server/phone-app.js keeps its id in data/phone-app/chat.json):
 *  the alarm goes there when there is no focus card. null when there is none. */
export function chatCardId(file = path.join(ROOT, 'data', 'phone-app', 'chat.json')) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).cardId ?? null; } catch { return null; }
}

/** ROUNDS PER PAGE (owner; plan phase 7 "keep the limit of 3 rounds per page; the 4th asks the owner"). A page line's
 *  round: "(card x) page home (round 2)" -> 2; no round -> 1. scripts/page-jobs.mjs uses the same two (one source). */
// owner 15 Dec 2026 ("I cant always check and ask to continue"): 6 rounds (was 3). Owner 16 Dec 2026 "No OK Round
// please": past MAX_ROUNDS the rounds go on by themselves; page-jobs.mjs only tells him on the card (no question).
export const MAX_ROUNDS = 6;
export const roundOf = (text) => Number(/\(card \w+\) page [\w-]+ \(round (\d+)\)/.exec(String(text ?? ''))?.[1] ?? 1);
/** The owner's word that lets a page past the round limit: his BOARD comment "OK ROUND <n> <page>" on the card (work
 *  order 3 W2 F, approvals.mjs roundApproval). Before W2 an "OWNER OK" typed into the inbox line was enough; any session
 *  could type it. comments = the card's comments (default: read from data/clients/<card>/job.json). */
export const ownerOkRound = (text, { comments = null, card = null, page = null, round = null } = {}) => {
  const m = /\(card (\w+)\) page ([\w-]+)/.exec(String(text ?? ''));
  const c = card ?? m?.[1]; const pg = page ?? m?.[2]; if (!c || !pg) return false;
  return roundApproval(comments ?? cardComments(c), { round: round ?? roundOf(text), page: pg }).ok;
};

// A LONG JOB HANDS OVER TO A FRESH SESSION (owner 16 Dec 2026, "OKay" to plan C after "A lot of ai is consumed whats the
// reason"): every AI step reads the whole session again; on 15 Dec a step read 134k tokens on average (up to 364k), and
// 99% of all AI use was this re-reading. Past FRESH_AT_TOKENS of context the session is stopped BETWEEN two steps (no
// command running, no background command in the last 30 min) and goes on at once in a fresh CONTINUE line that reads the
// progress file and the log's end. Measured on the 15 Dec logs: about a quarter less AI. At most FRESH_STARTS per job;
// config autoWork.freshAtTokens (0 = off). Never an owner reply session.
export const FRESH_AT_TOKENS = 160000;
export const FRESH_STARTS = 8;
/** feed(stream-json row, now) -> null, or the reason to hand over (pure). */
export function freshWatch(limit = FRESH_AT_TOKENS, { quietMin = 30 } = {}) {
  const pending = new Set(); let ctx = 0; let backgroundAt = -Infinity;
  return (row, now = Date.now()) => {
    let e; try { e = JSON.parse(row); } catch { return null; }
    if (e.type === 'assistant') {
      const u = e.message?.usage; if (u) ctx = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      for (const c of e.message?.content ?? []) if (c.type === 'tool_use') { pending.add(c.id); if (c.input?.run_in_background || c.name === 'Monitor') backgroundAt = now; }
      return null;
    }
    if (e.type !== 'user') return null;
    let answered = false;
    for (const c of e.message?.content ?? []) if (c.type === 'tool_result') { pending.delete(c.tool_use_id); answered = true; }
    if (!answered || pending.size || ctx < limit || now - backgroundAt < quietMin * 60e3) return null;
    return `fresh start: the session's context is ${Math.round(ctx / 1000)}k tokens (over ${Math.round(limit / 1000)}k); a fresh session goes on (saves AI)`;
  };
}
/** THE PAGE CARD FIRST (owner 20 Dec 2026, AI-saving plan step 4): a restarted page job reads its short page card
 *  (scripts/auto-fix.mjs card: done, open, the newest new/changed faults) before the long progress file (pure). */
export const pageCardHint = (card, core) => { const pg = /\bpage ([\w-]+)/.exec(String(core ?? ''))?.[1]; return pg ? ` FIRST read the short page card data/clients/${card}/pages/finish/${pg}-card.md when it exists (one file: done, open, the newest faults); open the long progress file only for what the card does not say.` : ''; };
/** The CONTINUE line after a fresh-start hand-over, or null past max (pure). Keeps the job's marks. */
export function freshLine(text, { rel = '', last = '', now = new Date(), max = FRESH_STARTS } = {}) {
  const n = Number(/\(fresh start (\d+) of \d+\)/.exec(text)?.[1] ?? 0) + 1;
  if (n > max) return null;
  const card = /\(card (\w+)[);]/.exec(text)?.[1] ?? /our card (\w+)/.exec(text)?.[1];
  if (!card) return null;
  const core = (/ THE JOB: (.*?)(?: -- (?:claimed by|auto-work) .*)?$/.exec(text)?.[1] ?? text.replace(/ -- (?:claimed by|auto-work|PROGRESS) .*$/, '')).replace(/\s*\(times UTC\)\s*$/, '');
  const marks = [/\(limit restart \d+ of \d+\)/, /\(new budget from [^)]+\)/, /\(outage restart \d+ of \d+\)/].map((re) => re.exec(text)?.[0]).filter(Boolean).map((x) => ` ${x}`).join('');
  return `${now.toISOString().slice(0, 16)} CONTINUE: (card ${card}) (fresh start ${n} of ${max})${marks} -> the last session handed over because its context got long (log ${rel}). `
    + `Read data/clients/${card}/PROGRESS.md (a page: its pages/finish/<page>-progress.md), the card comments and the END of that log, then do ONLY what is left.${pageCardHint(card, core)} ${handOver(last)}. THE JOB: ${core} (times UTC)`;
}

/** Watches the session's stream-json events. feed(line) -> null, or the reason to stop it.
 *  A LOOP = the same call (its notes such as "description" left out) that got the SAME answer `repeats` times. The same
 *  check run after different edits gets different answers, so normal work never counts (live test 29 Nov: the model
 *  wrote "test 1 of 8", "test 2 of 8" ... in the note of identical commands). */
export function loopWatch(repeats = DEFAULTS.loopRepeats) {
  const NOTES = new Set(['description', 'timeout', 'run_in_background']);
  const pending = new Map();
  const seen = new Map();
  const callKey = (c) => `${c.name} ${JSON.stringify(Object.fromEntries(Object.entries(c.input ?? {}).filter(([k]) => !NOTES.has(k))))}`;
  const answer = (r) => (typeof r.content === 'string' ? r.content : JSON.stringify(r.content ?? '')).slice(0, 4000);
  return (row) => {
    let e;
    try { e = JSON.parse(row); } catch { return null; }
    for (const c of e.message?.content ?? []) {
      if (e.type === 'assistant' && c.type === 'tool_use') pending.set(c.id, callKey(c));
      if (e.type === 'user' && c.type === 'tool_result' && pending.has(c.tool_use_id)) {
        const call = pending.get(c.tool_use_id);
        pending.delete(c.tool_use_id);
        const key = `${call} => ${answer(c)}`;
        const n = (seen.get(key) ?? 0) + 1;
        seen.set(key, n);
        if (n >= repeats) return `the same step with the same answer ${n} times (${call.slice(0, 120)})`;
      }
    }
    return null;
  };
}

/** Why a session must stop now, or null (pure, for tests). */
export function stopReason({ startedAt, lastStepAt, now, cfg, waiting = false }) {
  if (now - startedAt > cfg.maxHours * 3600e3) return `over the time cap of ${cfg.maxHours} h`;
  // A SESSION THAT WAITS FOR ITS OWN BACKGROUND JOB IS NOT STUCK (owner 16 Dec 2026, orla In Sync review: its finish
  // check ran in the background and waited its turn behind 3 other reviews of the same site; the 25-min guard stopped it
  // and it was never started again). While its turn has ended and it launched a background job, it gets WAIT_MINUTES.
  const quiet = waiting ? (cfg.waitMinutes ?? WAIT_MINUTES) : cfg.stallMinutes;
  if (now - lastStepAt > quiet * 60e3) return waiting ? `no new step for ${quiet} min while it waited for its own background job (stuck)` : `no new step for ${quiet} min (stuck)`;
  return null;
}
export const WAIT_MINUTES = 75;
export const WAIT_RESTARTS = 2;
/** feed(stream-json row) -> true while the session's turn has ended and it launched a background job (run_in_background /
 *  Monitor) whose end it waits for (pure). Any new message of the session ends the wait. */
export function waitWatch() {
  let bg = 0; let ended = false;
  return (row) => {
    let e; try { e = JSON.parse(row); } catch { return ended && bg > 0; }
    if (e.type === 'result') ended = true;
    else if (e.type === 'assistant' || e.type === 'user') {
      ended = false;
      for (const c of e.message?.content ?? []) if (c.type === 'tool_use' && (c.input?.run_in_background || c.name === 'Monitor')) bg++;
    }
    return ended && bg > 0;
  };
}
/** The CONTINUE line after a session stopped while it waited for its background job, or null past max (pure). */
export function waitRestartLine(text, { max = WAIT_RESTARTS, rel = '', now = new Date() } = {}) {
  const n = Number(/\(wait restart (\d+) of \d+\)/.exec(text)?.[1] ?? 0) + 1;
  if (n > max) return null;
  const card = /\(card (\w+)[);]/.exec(text)?.[1] ?? /our card (\w+)/.exec(text)?.[1];
  if (!card) return null;
  const core = (/ THE JOB: (.*?)(?: -- (?:claimed by|auto-work) .*)?$/.exec(text)?.[1] ?? text.replace(/ -- (?:claimed by|auto-work|PROGRESS) .*$/, '')).replace(/\s*\(times UTC\)\s*$/, '');
  return `${now.toISOString().slice(0, 16)} CONTINUE: (card ${card}) (wait restart ${n} of ${max}) -> the last session was stopped while it waited for its own background job (log ${rel}). Read data/clients/${card}/PROGRESS.md and the page's progress file, then do ONLY what is left; run a long check in the foreground or wait for it with an until-loop. THE JOB: ${core} (times UTC)`;
}

/** A PAGE line (one page of a site): { job: 'build' | 'review', page: <slug> }, else null. A CONTINUE line of a page
 *  line keeps its page (its "THE JOB:" part holds the original text). */
export function pageJobOf(text) {
  // 2 Dec 2026: sessions write their own next part as 'CONTINUE: PAGE BUILD "Site" (card x) page y (part 2)' (no colon
  // after BUILD). Read without the colon it was a whole-site line, waited behind its own ended page line, and 5 Wellness
  // pages stood still for hours. The colon is optional now.
  // 15 Dec 2026 (Northwind research-profile): 'CONTINUE BUILD: "Site" (card x) page y' was a whole-site line, so it waited
  // for the page's own PAGE REVIEW, which waited for the build: nothing ran. It is a page build now.
  const m = /\b(?:PAGE (BUILD|REVIEW)|CONTINUE (BUILD))\b:? .*?\(card \w+\) page ([a-z0-9][\w-]*)/i.exec(String(text ?? ''));
  return m ? { job: (m[1] ?? m[2]).toLowerCase(), page: m[3].toLowerCase().replace(/^new-/, '') } : null;
}

/** Every task line of the inbox: {index, open, text, claimed, card, page, job}. page/job only on PAGE lines. */
export function parseInbox(text) {
  return text.split(/\r?\n/).map((raw, index) => {
    const m = /^- \[( |x)\] (.*)$/.exec(raw);
    if (!m) return null;
    const pj = pageJobOf(m[2]);
    return {
      index, raw, open: m[1] === ' ', text: m[2],
      claimed: /-- claimed by /.test(m[2]),
      // "(card <id>)" or "(card <id>; ...)" (1 Dec 2026: FINISH WELLNESS was written "(card mz9c1e90d286; 13 pages" and
      // had NO card, so it blocked nothing and could never be taken over)
      // 3 Dec 2026 (tool fix phase 7): "our card to Review" in a SITE END / DELIVER line read as card "to", so the line
      // did not wait for its own card's page lines. Only an id-like word after "our card" is a card: it has a digit or
      // is 12 small letters / digits (the board's id form, e.g. mz9c1e90d286).
      // 15 Dec 2026: "asked on our card 05:02 UTC" / "our card 15 Dec" read as card "05" / "15": an id has a letter too.
      card: /\bour card ((?=\w*\d)(?=\w*[a-z])\w+|[a-z0-9]{12}\b)/.exec(m[2])?.[1] ?? /\(card (\w+)[);]/.exec(m[2])?.[1] ?? null,
      page: pj?.page ?? null, job: pj?.job ?? null,
    };
  }).filter(Boolean);
}

/** Two lines that may NOT run at the same time: the same card, unless both are page lines of different pages. */
/** A SITE STYLES line (themes, palette, fonts, the button style) that PAGES NEED before they can finish (2 Dec 2026,
 *  Wellness: "COPPER-LINE THEMES" waited for the page lines while the pages waited for the themes - a deadlock). It runs
 *  beside page lines; it still waits for other whole-site lines of its card. */
export const isSiteStylesLine = (text) => /\bSITE STYLES\b/.test(String(text ?? ''));
export const conflicts = (a, b) => !!a.card && a.card === b.card && (!a.page || !b.page || a.page === b.page)
  && !((isSiteStylesLine(a.text) && b.page) || (isSiteStylesLine(b.text) && a.page));

/**
 * The limits a session runs with. The REPLY worker (owner comments, the phone chat) gets a hard stop of
 * replyMaxMinutes (default 30) so one long request never blocks the chat (30 Nov 2026: a picture job held it 1 h+).
 */
export function runConfig(cfg, owner, line = null) {
  const base = owner ? { ...cfg, maxHours: (cfg.replyMaxMinutes ?? 30) / 60, freshAtTokens: 0 } : cfg;
  return { ...base, model: modelFor(line, base) };
}

/**
 * THE MODEL PER JOB (owner, 2 Dec 2026: "why are you consuming too much AI?" -> "implement 2: the cheaper model for
 * routine work"). Building and final judgment keep cfg.model (opus); the kinds listed in cfg.routineKinds use
 * cfg.routineModel (sonnet). Kinds: 'owner-comment' (answers on the board), 'page-review' (a PAGE REVIEW line; listed
 * since 2 Dec 2026: squarespace/review-page.mjs does the measuring, the reviewer reads its sheet and a few crops),
 * 'page-build', 'site'. Unknown or missing = the main model.
 * TOOL FIX PHASE 7 (3 Dec 2026): routine work = measuring, re-checks, status, reviews with the review tool, answers to
 * the owner's comments. New kind 're-check': a line whose job word is RE-CHECK / RECHECK / MEASURE / STATUS (also as a
 * CONTINUE part). A PAGE REVIEW is read like pageJobOf reads it, so a session's own 'CONTINUE: PAGE REVIEW "X" (card c)
 * page p (part 2)' (no colon) is a review too - the old test wanted "PAGE REVIEW: " and gave it the main model.
 * The main model keeps: designs, builds (a new kind of section), whole-site jobs and the owner's requests.
 */
const RECHECK = /^\S+ (?:CONTINUE: )?(?:PAGE )?(?:RE-?CHECK|MEASURE|STATUS)\b/i;
export function jobKind(text) {
  const t = String(text ?? '');
  if (isOwnerComment(t)) return 'owner-comment';
  const pj = pageJobOf(t);
  if (pj?.job === 'review' || (!pj && /\bPAGE REVIEW: /.test(t))) return 'page-review';
  const head = / THE JOB: (.*)$/.exec(t)?.[1] ?? t;
  if (RECHECK.test(t) || RECHECK.test(head)) return 're-check';
  if (pj?.job === 'build' || /\bPAGE BUILD: /.test(t)) return 'page-build';
  return 'site';
}
export function modelFor(line, cfg) {
  const kinds = cfg?.routineKinds ?? [];
  return line && cfg?.routineModel && kinds.includes(jobKind(line.text)) ? cfg.routineModel : (cfg?.model ?? DEFAULTS.model);
}

/** An owner's own board comment (server/owner-comments.js). */
export const isOwnerComment = (text) => /^\S+ OWNER COMMENT on /.test(String(text ?? ''));
/** The owner's own request from the chat card ("OWNER REQUEST: ..."): like his comments, it is never held by the
 *  one-website rule (3 Dec 2026: the job with his Wellness answers sat on the chat card for 5 hours as "off focus"). */
export const isOwnerRequest = (text) => /^\S+ OWNER REQUEST:/.test(String(text ?? ''));
/** The owner's request OR a CONTINUE of it (its "THE JOB:" part is his request). 18 Dec 2026: a CONTINUE of his
 *  request was a plain whole-site line again: it waited behind dead page lines (03395ea freed only the first line) and
 *  lost his "first slot". Both count as his request in every rule. */
export const isOwnerJob = (text) => isOwnerRequest(text) || isOwnerRequest(/ THE JOB: (.*)$/.exec(String(text ?? ''))?.[1]);
/** A fix of the tool after the automatic quick full test FAILED (owner 13 Dec 2026: "run the test but it must fix when it
 *  fails"; scripts/full-test-auto.mjs writes it). Rule G5 does not hold it (it IS the way out of G5), nor does the
 *  one-website rule. */
export const isTestFixLine = (text) => /^\S+ QUICK TEST FIX:/.test(String(text ?? ''));

/**
 * The next line to do: open, not claimed, and no other open line of the SAME card is claimed (that card is busy).
 * OWNER COMMENT lines belong to the reply worker ({ ownerComments: true }): it takes them even on a busy card (the
 * owner still gets an answer; the session tells him who works on it), and the normal worker leaves them.
 */
/** The UTC time in "claimed by <who> yyyy-mm-ddThh:mm", or null. */
export function claimTime(text) {
  const m = /claimed by .*?(\d{4}-\d\d-\d\dT\d\d:\d\d)/.exec(text);
  return m ? Date.parse(`${m[1]}Z`) : null;
}

/**
 * A claim made BEFORE the last PC restart, on a card that has not changed for an hour, is left over: the chat or
 * session that made it is gone. It no longer blocks the card's other lines (1 Dec 2026: Cobalt & Co's approved
 * BUILD waited over an hour behind a 29 Nov chat claim). A chat still at work changes its card, so it keeps it.
 */
export const QUIET_MS = 90 * 60 * 1000;
export function staleClaim(line, { bootMs, cardChangedMs, pageChangedMs, now = Date.now() } = {}) {
  if (!line.claimed || bootMs == null) return false;
  const t = claimTime(line.text);
  if (t == null) return false;
  // A PAGE line is quiet when ITS OWN page files are quiet (1 Dec 2026: one helper per page; the other pages of the
  // card may still be worked on). A page with no files at all yet: the card's files decide, as before.
  const changed = !line.card ? null
    : (line.page && pageChangedMs ? pageChangedMs(line.card, line.page) : null) ?? cardChangedMs?.(line.card) ?? null;
  if (t < bootMs) return changed == null || now - changed > 60 * 60 * 1000;
  // 1 Dec 2026 (owner: "what if the progress pauses due to a fault?"): a CHAT claim made after the restart whose chat
  // stopped (its helpers die with it) - claimed 90+ min ago and the card's work files quiet for 90+ min - is left over too.
  if (/claimed by auto-work/.test(line.text)) return false;
  return changed != null && now - t > QUIET_MS && now - changed > QUIET_MS;
}

/** The facts staleClaim needs, from this PC: the boot time, the card's and each page's last change. */
export function liveClaimFacts(cfg = readConfig()) {
  const memo = new Map(); // one pick round reads each card / page once
  const once = (key, fn) => (memo.has(key) ? memo.get(key) : (memo.set(key, fn()), memo.get(key)));
  return {
    // W3b G4: a hold (lost sign-in / changed page data): nothing starts until the owner's board comment "OK RESUME"
    holdWhy: () => once('hold', () => { const h = activeHold(); return h ? `ON HOLD since ${h.at} (${h.kind}: ${String(h.what).slice(0, 120)}); the owner's board comment "OK RESUME" on card ${h.card} ends it` : null; }),
    // W3b G5: the quick full test must have passed on the tool code as it is now
    testWhy: () => once('fulltest', () => { if (cfg?.skipQuickTest) return null; /* owner 13 Dec 2026: "Dont wait for quick test" (config autoWork.skipQuickTest) */ const s = lastPassed(); return s.ok ? null : `QUICK FULL TEST (owner rule G5): ${s.why}`; }),
    // W3b G3: the page's hard limit (config autoWork.pageLimit; not decided = no limit)
    limitWhy: (id, slug, line = null) => (limitSet(limitOf(cfg)) ? once(`limit#${id}#${slug}#${line?.index ?? ''}`, () => limitWhy(id, slug, { cfg, ...once('records', () => records()), comments: once(`comments#${id}`, () => cardComments(id)), line })) : null),
    bootMs: Date.now() - os.uptime() * 1000,
    cardChangedMs: (id) => once(id, () => lastWorkMs(path.join(ROOT, 'data', 'clients', id))),
    pageChangedMs: (id, slug) => once(`${id}#${slug}`, () => lastPageWorkMs(path.join(ROOT, 'data', 'clients', id), slug, layoutDirsOf(id, slug))),
    gateOpen: (id, slug) => once(`gate#${id}#${slug}`, () => gateOpenOf(path.join(ROOT, 'data', 'clients', id), slug)),
    // plan A (owner 16 Dec 2026): a queue card's review waits for a check NEWER than the page's last save (no AI waits)
    checkWhy: (id, slug) => (queueOn(cfg, id) ? once(`check#${id}#${slug}`, () => { const s = checkState(id, slug); return s.fresh || s.gaveUp ? null : `waits for the check queue (plain code, no AI): ${s.why}`; }) : null),
    // 14 Dec 2026: the owner's "OK FAULTS <page>" (or all) lets the page's review start with open items left
    // owner rule 15 Dec 2026: his design approval on the board = the OK; the review starts with the items left (it
    // lists what is still visible) instead of waiting for "OK FAULTS <page>"
    faultsOk: (id, slug) => once(`faults#${id}#${slug}`, () => !!faultsApproval(once(`comments#${id}`, () => cardComments(id)), slug) || !!designOk(id)),
    // 14 Dec 2026: the card's site is open at /config in the owner's browser (refreshOwnerEditorHosts, each pick round)
    ownerTabOpen: (id) => { const h = siteHostOf(id); return !!h && ownerEditorHosts.has(h); },
    // owner 20 Dec 2026 ("too much ai"): restarts after the limit one by one, and the AI guard (sessions per page)
    outageGapMin: cfg?.outageGapMin ?? OUTAGE_GAP_MIN,
    aiGuard: (l) => {
      const max = cfg?.aiGuardSessions ?? AI_GUARD_SESSIONS; if (!max || !l.card) return null;
      const since = Math.max(Date.now() - 24 * 3600e3, guardOkAt(once(`comments#${l.card}`, () => cardComments(l.card)), l.page));
      const names = once('logs', () => { try { return fs.readdirSync(LOGS); } catch { return []; } });
      return aiGuardWhy(l, { sessions: sessionsOf(names, l.card, l.page, since), max });
    },
  };
}

// A JOB THAT ONLY WAITED FOR THE OWNER'S /config TAB (owner 14 Dec 2026, alexmorgan Home: "why it stuck again" ... "ok"):
// the stuck guard stopped it after 25 silent min and it was never started again. Now such a stop (the log shows the
// pre-flight refusal "is open in the tool browser") becomes a CONTINUE line marked "(waits for the owner's /config tab)",
// at most OWNER_TAB_RESTARTS times per job, and that line starts by itself as soon as the tab is closed.
export const OWNER_TAB_RESTARTS = 3;
export const OWNER_TAB_MARK = "(waits for the owner's /config tab)";
/** The log shows the build refused for the owner's /config tab (pure). */
export const waitedForOwnerTab = (logTail) => /SIGN-IN PRE-FLIGHT: the editor of \S+ is open in the tool browser|FOR YOU: the work on \S+ is WAITING: the site is open at/.test(String(logTail ?? ''));
/** -> the CONTINUE line's text (without "- [ ] "), or null past the restarts (pure). */
export function ownerTabLine(text, { max = OWNER_TAB_RESTARTS, rel = '', now = new Date() } = {}) {
  const n = Number(/\(owner-tab restart (\d+) of \d+\)/.exec(text)?.[1] ?? 0) + 1;
  if (n > max) return null;
  const card = /\(card (\w+)[);]/.exec(text)?.[1] ?? /our card (\w+)/.exec(text)?.[1];
  if (!card) return null;
  const core = (/ THE JOB: (.*?)(?: -- (?:claimed by|auto-work) .*)?$/.exec(text)?.[1] ?? text.replace(/ -- (?:claimed by|auto-work|PROGRESS) .*$/, '')).replace(/\s*\(times UTC\)\s*$/, '');
  return `${now.toISOString().slice(0, 16)} CONTINUE: (card ${card}) (owner-tab restart ${n} of ${max}) ${OWNER_TAB_MARK} -> the last session only waited for the site open at /config in the owner's browser and was stopped as stuck (log ${rel}). Read data/clients/${card}/PROGRESS.md, the card comments and that log, then do ONLY what is left. THE JOB: ${core} (times UTC)`;
}
/** The hosts the owner's browser (port 9333) has open at /config, read once per pick round. */
let ownerEditorHosts = new Set();
export async function refreshOwnerEditorHosts({ fetchFn = fetch, cdp = 'http://127.0.0.1:9333' } = {}) {
  try { const t = await (await fetchFn(`${cdp}/json/list`, { signal: AbortSignal.timeout(3000) })).json(); ownerEditorHosts = new Set(t.filter((x) => x.type === 'page' && /^https:\/\/[^/]+\/config/.test(x.url)).map((x) => new URL(x.url).host)); }
  catch { ownerEditorHosts = new Set(); }
  return ownerEditorHosts;
}
const siteHostOf = (id) => { try { const u = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'clients', id, 'job.json'), 'utf8')).build?.siteUrl; return u ? new URL(u).host : null; } catch { return null; } };

/** Open items in a page's last finish report (pages/finish/<slug>.json, finish-page.mjs check), or null (no report). */
// 15 Dec 2026 (Northwind collaboration: a PAGE REVIEW started at 86 open): the gate of a live-site page-only build writes
// pages/finish/new-<slug>.json; only <slug>.json was read, so the count was null and the review was not held back.
// Now the NEWER of <slug>.json and new-<slug>.json counts.
export function gateOpenOf(clientDir, slug) {
  const dir = path.join(clientDir, 'pages', 'finish');
  const names = [...new Set([`${slug}.json`, `new-${String(slug).replace(/^new-/, '')}.json`])];
  const found = names.map((n) => { try { return { f: path.join(dir, n), t: fs.statSync(path.join(dir, n)).mtimeMs }; } catch { return null; } })
    .filter(Boolean).sort((a, b) => b.t - a.t);
  for (const { f } of found) {
    // 16 Dec 2026 (owner OK to plan B): only THIS PAGE's items count; SITE END items (header, footer, site code, links to
    // pages not switched yet ...) are the site end step's (squarespace/site-end-items.mjs), also in older reports
    try { const r = JSON.parse(fs.readFileSync(f, 'utf8')); if (Array.isArray(r.open)) return siteEndSplit(r.open, siteEndCtx(clientDir)).page.length; } catch { /* next */ }
  }
  return null;
}

/** The page backup folders of a card's page: data/layout-edit/<site>/<slug | new-slug>/ (quick.mjs, restore, forms). */
export function layoutDirsOf(id, slug, root = ROOT) {
  let host = null;
  try {
    const url = JSON.parse(fs.readFileSync(path.join(root, 'data', 'clients', id, 'job.json'), 'utf8')).build?.siteUrl;
    host = /https?:\/\//.test(url ?? '') ? new URL(url).hostname.split('.')[0] : null;
  } catch { /* no card or no site yet */ }
  return host ? [slug, `new-${slug}`].map((p) => path.join(root, 'data', 'layout-edit', host, p)) : [];
}

/** The last change of ONE PAGE's work: pages/finish/<slug>.* (+ <slug>-review / -progress / -pictures) and the page
 *  backups (each layout dir, its backups/ and restore-backups/). null when the page has no files yet. */
export function lastPageWorkMs(clientDir, slug, layoutDirs = []) {
  const times = [];
  const at = (f) => { try { times.push(fs.statSync(f).mtimeMs); } catch { /* none */ } };
  const mine = (n) => n.startsWith(`${slug}.`)
    || (n.startsWith(`${slug}-`) && /^(review|progress|pictures)(\.|$)/.test(n.slice(slug.length + 1)));
  const finish = path.join(clientDir, 'pages', 'finish');
  try { for (const f of fs.readdirSync(finish)) if (mine(f)) at(path.join(finish, f)); } catch { /* none */ }
  for (const d of layoutDirs) {
    for (const sub of ['', 'backups', 'restore-backups']) {
      const dir = path.join(d, sub);
      try { for (const f of fs.readdirSync(dir, { withFileTypes: true })) if (f.isFile()) at(path.join(dir, f.name)); } catch { /* none */ }
    }
  }
  return times.length ? Math.max(...times) : null;
}

/** The last change of a card's WORK: job.json, PROGRESS.md and the finish reports (a builder writes them as it goes). */
export function lastWorkMs(dir) {
  const times = [];
  const at = (f) => { try { times.push(fs.statSync(f).mtimeMs); } catch { /* none */ } };
  at(path.join(dir, 'job.json')); at(path.join(dir, 'PROGRESS.md'));
  try { for (const f of fs.readdirSync(path.join(dir, 'pages', 'finish'))) at(path.join(dir, 'pages', 'finish', f)); } catch { /* none */ }
  return times.length ? Math.max(...times) : null;
}

/** A worker line that ENDED (stopped, ended without finishing, left for someone): never started again by itself. */
const ENDED = /-- auto-work (STOPPED|ended|part stopped)|-- LEFT FOR |NOT started again/i;
const endedByWorker = (l) => /claimed by auto-work/.test(l.text) && ENDED.test(l.text);

/** A worker claim from BEFORE the last PC restart with no end note: the worker and its session died with the PC. */
const deadWorkerClaim = (l, claims) => /claimed by auto-work/.test(l.text) && !ENDED.test(l.text)
  && claims.bootMs != null && (claimTime(l.text) ?? Infinity) < claims.bootMs;

/** A line a CHAT claimed, whose chat stopped (stale claim): the worker TAKES IT OVER and continues from PROGRESS.md
 *  (a page line: from that page's progress file). Also a worker line that the PC restart cut off (no end note). */
export const takeOver = (l, claims) => l.open && l.claimed && !l.running && !isOwnerComment(l.text) && staleClaim(l, claims)
  && (!/claimed by auto-work/.test(l.text) || deadWorkerClaim(l, claims));

/**
 * Why `l` cannot start now, or null (it can). `pool` = all lines, with the ones starting in this round marked
 * `running`. Rules: a line of a FINAL card never starts; a line runs only when nothing it conflicts with runs
 * (same card; page lines of different pages do not conflict); a whole-site line waits while its card has open page
 * lines (pages first, then header / footer / publish / delivery alone); a PAGE REVIEW waits for its page's PAGE BUILD.
 */
export function blockReason(l, pool, claims = {}, final = new Set(), { commentsOf = null } = {}) {
  if (!l.open || isOwnerComment(l.text)) return 'not for this worker';
  if (l.running) return 'starts now';
  if (l.card && final.has(l.card)) return 'FINAL card (config.json finalCards): the owner finalized it, never worked on';
  // 16 Dec 2026 (owner OK to plan A): committing a saved patch is plain code, never an AI session
  if (isPatchCommitLine(l.text)) return 'commit of a saved patch: scripts/commit-ready.mjs does it at the next Trello sync (no AI)';
  // A line LEFT FOR someone (the owner PAUSED it, or another chat does it) never starts by itself (13 Dec 2026: orla's
  // line "LEFT FOR owner: PAUSED ... the owner writes RESUME orla" was unclaimed, so the worker would have started it).
  if (!l.claimed && handedOver(l.text)) return `left for ${/-- LEFT FOR ([^:]{1,40})/.exec(l.text)?.[1] ?? 'someone'}: not started by itself (see the note in the line)`;
  // W3b G4 / G3: a hold stops every start; a page past its hard limit is not started by itself
  const hold = claims.holdWhy?.() ?? (isTestFixLine(l.text) ? null : claims.testWhy?.()); if (hold) return hold;
  // an outage restart waits for the account limit's reset / the network (15 Dec 2026)
  // AFTER A SITE (owner 19 Dec 2026, going to sleep: "finish Northwind 2 first ... next work on our latest plan"): a line
  // with "(after card <id> is done)" waits while that card still has an open line that can run (not LEFT FOR someone,
  // not ended by the worker)
  const ac = /\(after card (\w+) is done\)/.exec(l.text);
  if (ac && ac[1] !== l.card && pool.some((o) => o !== l && o.open && o.card === ac[1] && !isOwnerComment(o.text) && !endedByWorker(o) && !(!o.claimed && handedOver(o.text)))) return `waits: after card ${ac[1]} is done (it still has open work)`;
  const nb = /\(not before (\d{4}-\d\d-\d\dT\d\d:\d\dZ)\)/.exec(l.text);
  if (nb && Date.parse(nb[1]) > (claims.now ?? Date.now())) return `waits: not before ${nb[1].slice(11, 16)} UTC (the last session was stopped by an outage: account limit or network)`;
  const gap = outageGapWhy(l, pool, { now: claims.now ?? Date.now(), gapMin: claims.outageGapMin ?? OUTAGE_GAP_MIN }); if (gap) return gap;
  const guard = claims.aiGuard?.(l); if (guard) return guard;
  if (l.card && l.text.includes(OWNER_TAB_MARK) && claims.ownerTabOpen?.(l.card)) return "waits: the site is open at /config in the owner's browser (the card says it); starts by itself when that tab is closed";
  const lim = l.card ? claims.limitWhy?.(l.card, l.page, l) : null; if (lim) return lim; // W6: revision / delivery count per card
  // ROUNDS NEVER WAIT FOR THE OWNER (owner 16 Dec 2026: "No OK Round please"; his rule 3: a question never blocks a site).
  // Before: past MAX_ROUNDS a page line waited for his board comment "OK ROUND <n> <page>". Now every round starts by
  // itself; past MAX_ROUNDS page-jobs.mjs only TELLS him on the card. The page's AI limits (page-limit.mjs) still apply.
  // A worker line that ENDED is not running: nobody works on it, so it blocks nothing (2 Dec 2026: ended page lines
  // blocked their own CONTINUE lines for hours, because the card's other pages kept the claim "fresh").
  const busy = (o) => o.running || (o.claimed && !endedByWorker(o) && !staleClaim(o, claims));
  if (l.claimed && !takeOver(l, claims)) {
    if (/claimed by auto-work/.test(l.text) && ENDED.test(l.text)) return 'the worker ended / stopped it earlier or left it for a chat (needs a look); not started again by itself';
    return busy(l) ? `claimed, still active (${/claimed by auto-work/.test(l.text) ? 'a worker session' : 'a chat'} works on it)` : 'claimed; not taken over';
  }
  const near = pool.filter((o) => o !== l && o.open && !isOwnerComment(o.text) && conflicts(l, o));
  const b = near.find(busy);
  if (b) return `${b.page ? `page ${b.page}` : 'a whole-site line'} of this card runs (inbox line ${b.index + 1})`;
  // the OWNER'S OWN REQUEST is held only by page lines that CAN still run (18 Dec 2026, Northwind: his "build it as a NEW
  // website" waited for ever behind old page lines that had ended or were LEFT FOR the owner; they never run again by
  // themselves). Other whole-site lines (site end: header, footer, publish) still wait for every open page line.
  const deadPage = (o) => isOwnerJob(l.text) && (endedByWorker(o) || (!o.claimed && handedOver(o.text)));
  if (!l.page && !isSiteStylesLine(l.text) && near.some((o) => o.page && !deadPage(o))) return 'whole-site line: waits until the card\'s open page lines are done';
  if (l.job === 'review' && near.some((o) => o.page === l.page && o.job === 'build' && !endedByWorker(o))) return `waits for the PAGE BUILD of ${l.page}`;
  // CHECK QUEUE (plan A, owner 16 Dec 2026): the review starts only with a check newer than the page's last save; the
  // queue (scripts/check-queue.mjs, plain code) makes it while no AI session waits
  const cq = l.job === 'review' && l.card && l.page ? claims.checkWhy?.(l.card, l.page) : null; if (cq) return cq;
  // 2 Dec 2026 (Stacy Home): a builder that hit its time cap marked PAGE BUILD [x] ("part 1 done", gate at 83) and the
  // review started in the minute before its CONTINUE line was written. A review starts only when the page's last
  // finish report (pages/finish/<page>.json) shows 0 open items (WORKFLOW.md step 5: gate to 0, then the review).
  const gate = l.job === 'review' && l.card && claims.gateOpen ? claims.gateOpen(l.card, l.page) : null;
  // 14 Dec 2026 (alexmorgan: Services 556, Case Studies 282, Contact 273 open items; the reviews waited for 0 for a day
  // and blocked the whole-site line, although the owner wrote "OK FAULTS all"): his OK FAULTS for the page = the review
  // starts with the items left (it lists what is still visible; his 9 Dec rule: the fault gates log, not refuse)
  if (gate > 0 && !claims.faultsOk?.(l.card, l.page)) return `waits: the finish gate of ${l.page} is at ${gate} open items (a review starts only at 0; a builder line must bring it there)`;
  if (l.claimed && near.some((o) => /claimed by auto-work/.test(o.text))) return 'take-over waits: another line of this card or page is the worker\'s';
  return null;
}

/**
 * What the worker starts NOW, up to `max` lines at once, and why each other open line waits.
 * Open unclaimed lines first (inbox order), then take-overs. Each line picked counts as running for the next pick.
 */
/** A client revision (a quick job the partner waits for): it may run beside the focus site. */
export const isRevisionLine = (text) => /\bNEW REVISION\b|\(Trello list "Revision"\)/.test(String(text ?? ''));
/**
 * ONE WEBSITE AT A TIME (owner, 2 Dec 2026: "complete Wellness by the end of Wednesday ... next Moms On Duty, after that
 * Cobalt, then according to dates; 1 website at a time so you can better manage the load"). The focus card is the first
 * card of siteOrder that still has open lines; after the list, the card whose oldest open line is oldest. Other cards'
 * lines wait, except client revisions and the owner's comments. Final cards never count.
 */
export function focusCard(lines, { siteOrder = [], finalCards = [] } = {}) {
  const final = new Set(finalCards ?? []);
  // a line LEFT FOR someone (paused by the owner) does not make its card the focus (13 Dec 2026: paused orla held
  // alexmorgan and Kestrel all night)
  const open = lines.filter((l) => l.open && l.card && !final.has(l.card) && !isOwnerComment(l.text) && !isRevisionLine(l.text) && !isOwnerJob(l.text) && !isTestFixLine(l.text) && !(!l.claimed && handedOver(l.text)));
  for (const entry of siteOrder ?? []) for (const id of [].concat(entry)) if (open.some((l) => l.card === id)) return id;
  const when = (l) => /^(\d{4}-\d\d-\d\dT\d\d:\d\d)/.exec(String(l.text))?.[1] ?? '9999';
  return open.slice().sort((a, b) => when(a).localeCompare(when(b)))[0]?.card ?? null;
}

/**
 * SITES THAT RUN TOGETHER (owner, 12 Dec 2026, card comment mz12a6509ba6 on Kestrel: "You can do both at the same
 * time"): an entry of siteOrder may be a LIST of cards, e.g. [["alexmorgan", "kestrel"], "wellness"]. When the focus
 * card is in such a list, every card of that list is "the website now": their lines run side by side (each still one
 * whole-site session per card, one heavy browser job at a time). A plain entry keeps the old one-site rule.
 */
export function focusGroup(lines, opts = {}) {
  const focus = focusCard(lines, opts);
  if (!focus) return null;
  const entry = (opts.siteOrder ?? []).find((e) => Array.isArray(e) && e.includes(focus));
  return new Set(entry ?? [focus]);
}

/**
 * THREE PAGES AT A TIME (owner, 2 Dec 2026: "first take three pages, Home, About and one more page, finalize them
 * fully, then move to the next 3 pages"). With pageBatch N, only the first N pages of the focus card that still have
 * open page lines (build or review) may run; a page leaves the batch only when ALL its lines are done (built, reviewed,
 * looked). Order: pageOrder (config) first, then the page whose first open line comes first in the inbox.
 */
export function pageBatchOf(lines, focus, { pageBatch = 0, pageOrder = [] } = {}) {
  if (!focus || !(pageBatch > 0)) return null;
  const pages = [];
  for (const l of lines) if (l.open && l.card === focus && l.page && !pages.includes(l.page)) pages.push(l.page);
  const at = (p) => { const i = (pageOrder ?? []).indexOf(p); return i < 0 ? 1e6 : i; };
  return new Set(pages.map((p, i) => ({ p, i })).sort((a, b) => at(a.p) - at(b.p) || a.i - b.i).slice(0, pageBatch).map((x) => x.p));
}

export function planBatch(lines, { claims = {}, finalCards = [], max = 1, oneSite = false, siteOrder = [], pageBatch = 0, pageOrder = [] } = {}) {
  const final = new Set(finalCards ?? []);
  const focus = oneSite ? focusCard(lines, { siteOrder, finalCards }) : null;
  const group = oneSite ? focusGroup(lines, { siteOrder, finalCards }) : null;
  const batch = pageBatchOf(lines, focus, { pageBatch, pageOrder });
  const outOfBatch = (l) => batch && l.card === focus && l.page && !batch.has(l.page);
  const offFocus = (l) => (focus && l.card && !group.has(l.card) && !isOwnerComment(l.text) && !isRevisionLine(l.text) && !isOwnerJob(l.text) && !isTestFixLine(l.text)) || outOfBatch(l);
  let pool = [...lines];
  const start = [];
  while (start.length < max) {
    const free = (l) => !offFocus(l) && blockReason(l, pool, claims, final) === null;
    // NEAREST TO FINISHED FIRST (owner, 2 Dec 2026: "those pages who have less errors, please complete them before"):
    // among free lines, a client revision first, then PAGE BUILD lines by their page's open finish-gate items (fewest
    // first); every other line keeps its inbox order after them. A stable sort, so equal lines keep inbox order.
    // THE OWNER'S OWN REQUESTS FIRST (18 Dec 2026: with every site in parallel, old new-order lines took all 5 slots
    // and his priority request "Northwind: build it as a NEW website" waited); then the cards of siteOrder (his priority
    // order) before other cards
    const order = (siteOrder ?? []).flatMap((x) => (Array.isArray(x) ? x : [x]));
    const prio = (l) => { const i = order.indexOf(l.card); return i < 0 ? order.length : i; };
    const rank = (l) => (isTestFixLine(l.text) ? -3 : isOwnerJob(l.text) ? -2 : isRevisionLine(l.text) ? -1
      : l.page && l.job === 'build' && claims.gateOpen ? (claims.gateOpen(l.card, l.page) ?? 1e6) : 1e7 + prio(l));
    const byRank = (arr) => arr.slice().sort((a, b) => rank(a) - rank(b));
    const next = byRank(pool.filter((l) => !l.claimed && free(l)))[0] ?? byRank(pool.filter((l) => l.claimed && free(l)))[0];
    if (!next) break;
    start.push(next);
    pool = pool.map((l) => (l === next ? { ...l, claimed: true, running: true } : l));
  }
  const waiting = pool.filter((l) => l.open && !l.running && !isOwnerComment(l.text))
    .map((l) => ({ line: l, why: ((l.card && final.has(l.card)) || (!l.claimed && handedOver(l.text)) ? blockReason(l, pool, claims, final) : null) ?? (outOfBatch(l) ? `${pageBatch} pages at a time: first finish ${[...batch].join(', ')} (config autoWork.pageBatch)` : offFocus(l) ? `one website at a time: card ${[...group].join(' + ')} first (config autoWork.siteOrder)` : null) ?? blockReason(l, pool, claims, final) ?? `no free slot now (${max} at once)` }));
  return { start, waiting };
}

export const pickBatch = (lines, opts = {}) => planBatch(lines, opts).start;

export function pickNext(lines, { ownerComments = false, claims = {}, finalCards = [], oneSite = false, siteOrder = [], pageBatch = 0, pageOrder = [] } = {}) {
  if (ownerComments) return lines.find((l) => l.open && !l.claimed && isOwnerComment(l.text)) ?? null;
  return pickBatch(lines, { claims, finalCards, max: 1, oneSite, siteOrder, pageBatch, pageOrder })[0] ?? null;
}

/** The inbox text with one line changed (found by its exact text, so lines the sync added meanwhile are kept). */
export function withLine(text, oldRaw, newRaw) {
  const i = text.split(/\r?\n/).indexOf(oldRaw);
  if (i < 0) return null;
  const rows = text.split(/\r?\n/);
  rows[i] = newRaw;
  return rows.join('\n');
}

/**
 * A JOB AT THE AI LIMIT GOES ON BY ITSELF (owner 13 Dec 2026, alexmorgan card: "isnt it need to restart by itself";
 * before: it stopped and waited for ever for "OK LIMIT"). The stopped line becomes a CONTINUE line with a NEW BUDGET of
 * the same size ("(new budget from <time>)", page-limit.mjs lineBudgetSince), at most `max` times per job; after that
 * it stops and asks the owner as before. Returns the new line's text (without "- [ ] "), or null.
 */
// owner 13 Dec 2026 (away 24 h: "dont wait for anything for me"): 5 restarts per job (was 2); config
// autoWork.pageLimit.autoRestarts changes it
export const LIMIT_RESTARTS = 5;
/**
 * THE HAND-OVER (alexmorgan 14 Dec 2026: the publish session stopped at the AI limit right after "Switch done ... Now
 * password 123 and the visitor test"; the next session read "do ONLY what is left", took the publish as finished and
 * skipped the password, the visitor test and the delivery). The restart line now carries the last session's LAST
 * WORDS and asks for PROOF of every step before one is skipped. -> its last 3 messages, one line, at most 400 chars.
 */
export function lastWords(logTail = '') {
  const said = [];
  for (const l of String(logTail).split('\n').reverse()) {
    if (said.length >= 3) break;
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (j?.type !== 'assistant') continue;
    const txt = (j.message?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join(' ').trim();
    if (txt) said.unshift(txt);
  }
  return said.join(' / ').replace(/\s+/g, ' ').replace(/ -- /g, ' - ').replace(/THE JOB:/g, 'the job:').replace(/"/g, "'").slice(-400).trim();
}
export const PROOF_RULE = 'CHECK EVERY STEP OF THE JOB IN ORDER: a step is done only with PROOF (its result in that log, or the live state now, e.g. the site\'s password page, the card\'s list, the saved page); do every step without proof';
const handOver = (last) => `${PROOF_RULE}${last ? `; the last session's last words: "${last}"` : ''}`;
export function limitRestartLine(text, { max = LIMIT_RESTARTS, rel = '', now = new Date(), last = '' } = {}) {
  const n = Number(/\(limit restart (\d+) of \d+\)/.exec(text)?.[1] ?? 0) + 1;
  if (n > max) return null;
  const card = /\(card (\w+)[);]/.exec(text)?.[1] ?? /our card (\w+)/.exec(text)?.[1];
  if (!card) return null;
  const core = (/ THE JOB: (.*?)(?: -- (?:claimed by|auto-work) .*)?$/.exec(text)?.[1] ?? text.replace(/ -- (?:claimed by|auto-work|PROGRESS) .*$/, '')).replace(/\s*\(times UTC\)\s*$/, '');
  const at = now.toISOString();
  return `${at.slice(0, 16)} CONTINUE: (card ${card}) (limit restart ${n} of ${max}) (new budget from ${at}) -> the last session stopped at the AI `
    + `limit (log ${rel}). Read data/clients/${card}/PROGRESS.md, the card comments and that log, then do ONLY what is left. ${handOver(last)}. THE JOB: ${core} (times UTC)`;
}

/**
 * LONG JOBS GO ON BY THEMSELVES (owner, 29 Nov 2026 night: "I am going to sleep; finish all the work without
 * stopping"). A session stopped ONLY by the time cap (not stuck, not looping) gets a CONTINUE line, part 2, 3 ... up
 * to `max` parts; the next session picks it up at once. Stuck or looping sessions still stop for a look (never
 * circle). Returns the new line's text (without "- [ ] "), or null.
 */
export function continuationLine(text, stopped, { max = 5, rel = '', now = new Date(), last = '' } = {}) {
  if (!/^over the time cap/.test(stopped ?? '')) return null;
  // "(part 2 of 5)" (the worker's form) or "(part 2)" (a session's own CONTINUE line): the count goes on, so a page
  // never circles past max parts.
  const part = Number(/\(part (\d+)(?: of \d+)?\)/.exec(text)?.[1] ?? 1);
  if (part + 1 > max) return null;
  const card = /\(card (\w+)[);]/.exec(text)?.[1] ?? /our card (\w+)/.exec(text)?.[1];
  if (!card) return null;
  const core = (/ THE JOB: (.*?)(?: -- claimed by .*)?$/.exec(text)?.[1] ?? text.replace(/ -- claimed by .*$/, '')).replace(/\s*\(times UTC\)\s*$/, '');
  return `${now.toISOString().slice(0, 16)} CONTINUE: (card ${card}) (part ${part + 1} of ${max}) -> the last session stopped at the time cap `
    + `(log ${rel}). Read data/clients/${card}/PROGRESS.md, the card comments and that log, then do ONLY what is left. ${handOver(last)}. THE JOB: ${core} (times UTC)`;
}

/**
 * Safety net, run by every Trello sync: an open line that a worker STOPPED only at the time cap (also by an older
 * worker process that still had the old code) is closed and continued as its next part. Returns the new inbox text,
 * or null when nothing changed.
 */
export function reviveTimeCapLines(text, { max = 5, now = new Date() } = {}) {
  let changed = false;
  const add = [];
  const all = parseInbox(text);
  const rows = text.split(/\r?\n/).map((raw, i) => {
    // 2 Dec 2026: a PAGE BUILD session that ended ITSELF (exit 0) before the gate reached 0 - mostly near its time cap -
    // was left "NOT started again" and its page stood still for hours. Such a page line goes on like a time-cap line:
    // closed when a later open line of the same page already continues it, else continued as its next part (max parts).
    const pl = all.find((l) => l.index === i);
    if (pl?.open && pl.job === 'build' && pl.page && /-- auto-work ended without finishing \(exit 0\)/.test(raw)) {
      const later = all.some((o) => o.index > i && o.open && o.card === pl.card && o.page === pl.page && o.job === 'build' && !endedByWorker(o));
      if (later) { changed = true; return `${raw.replace(/^- \[ \]/, '- [x]')} -- continued in a later CONTINUE line of this page`; }
      const body = raw.slice(6).replace(/ -- auto-work ended without finishing.*$/, '');
      const rel = /\(log ([^)]+)\)/.exec(body)?.[1] ?? '';
      const next = continuationLine(body, 'over the time cap', { max, rel, now });
      if (!next) return raw;
      changed = true;
      add.push(`- [ ] ${next}`);
      return `${raw.replace(/^- \[ \]/, '- [x]')} -- continued as its next part by the sync`;
    }
    if (!raw.startsWith('- [ ] ') || !/-- auto-work STOPPED: over the time cap/.test(raw)) return raw;
    const body = raw.slice(6).replace(/ -- auto-work STOPPED: over the time cap.*$/, '');
    const rel = /\(log ([^)]+)\)/.exec(body)?.[1] ?? '';
    const next = continuationLine(body, 'over the time cap', { max, rel, now });
    if (!next) return raw;
    changed = true;
    add.push(`- [ ] ${next}`);
    return `${raw.replace(/^- \[ \]/, '- [x]')} -- revived as a CONTINUE line by the sync`;
  });
  if (!changed) return null;
  const out = rows.join('\n');
  return `${out}${out.endsWith('\n') ? '' : '\n'}${add.join('\n')}\n`;
}


// AN OUTAGE IS NOT A DEAD END (15 Dec 2026, owner "Whats the progress": from 17:15 PKT the Claude account hit its 5-hour
// limit and then the internet dropped; 7 Northwind / orla sessions ended "exit 1" and were marked "NOT started again by
// itself", so nothing ran for 5 hours although the limit reset at 17:50). A session whose LAST result is the account
// limit or an unreachable API goes on by itself in a CONTINUE line that waits "(not before <time>)": the reset time the
// message names (+5 min), or 15 min for the network; at most OUTAGE_RESTARTS times per job.
export const OUTAGE_RESTARTS = 8;
/** The minutes a time zone is ahead of UTC at date d (0 when unknown). */
export function tzOffsetMin(tz, d = new Date()) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(d.getTime() / 60000) * 60000) / 60000);
  } catch { return 0; }
}
/** The outage that ended a session, from its log's LAST result record, or null (pure): { kind, until }. */
export function outageOf(logTail = '', now = new Date()) {
  let res = null;
  for (const l of String(logTail).split('\n').reverse()) { let j; try { j = JSON.parse(l); } catch { continue; } if (j?.type === 'result') { res = j; break; } }
  const t = String(res?.result ?? '');
  if (!res) return null;
  // times count from when the session STOPPED (its record's written_at), so a late sweep starts at once
  const at0 = Date.parse(res.written_at ?? '') || now.getTime(); const base = new Date(Math.min(at0, now.getTime()));
  const lim = /hit your [\w -]*limit[^\n]*?resets (\d{1,2})(?::(\d\d))?\s*(am|pm)(?:\s*\(([^)]+)\))?/i.exec(t);
  if (lim) {
    const off = lim[4] ? tzOffsetMin(lim[4], base) : 0; const h = (+lim[1] % 12) + (/pm/i.test(lim[3]) ? 12 : 0); const m = +(lim[2] ?? 0);
    const local = new Date(base.getTime() + off * 60e3);
    let at = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, m) - off * 60e3;
    if (at <= base.getTime()) at += 24 * 3600e3;
    return { kind: 'the Claude account limit', until: new Date(Math.min(at + 5 * 60e3, base.getTime() + 6 * 3600e3)) };
  }
  if (/rate_limit_error|usage limit/i.test(t)) return { kind: 'the Claude account limit', until: new Date(base.getTime() + 60 * 60e3) };
  if (/Can't reach the API server|ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|overloaded_error|Connection error/i.test(t)) return { kind: 'no internet (API not reachable)', until: new Date(base.getTime() + 15 * 60e3) };
  return null;
}
// RESTARTS ONE BY ONE (owner 20 Dec 2026, "too much ai is getting consumed dont know why?": on 19 Dec 25 sessions cut
// off by the 5-hour limit all started again together after the reset; each re-read every rule (36k -> 77k tokens before
// any work) and the burst ran into the limit again; restarts were 67% of the day's AI). An outage restart starts only
// when no other outage restart started in the last OUTAGE_GAP_MIN minutes (nor in this same batch).
// config autoWork.outageGapMin (0 = off).
export const OUTAGE_GAP_MIN = 5;
export const isOutageRestart = (text) => /\(outage restart \d+ of \d+\)/.test(String(text ?? ''));
/** Why an outage restart must wait for the one before it, or null (pure). */
export function outageGapWhy(l, pool, { now = Date.now(), gapMin = OUTAGE_GAP_MIN } = {}) {
  if (!gapMin || !isOutageRestart(l.text)) return null;
  const recent = pool.find((o) => o !== l && isOutageRestart(o.text) && ((o.running && claimTime(o.text) == null) || (claimTime(o.text) != null && now - claimTime(o.text) < gapMin * 60e3)));
  return recent ? `waits: restarts after the limit go one by one (one every ${gapMin} min; inbox line ${recent.index + 1} started just now)` : null;
}

// THE AI GUARD (owner 20 Dec 2026, same day: every page took 7-9 sessions on 19 Dec): a page (or a card's whole-site
// work) that already had AI_GUARD_SESSIONS worker sessions since his last "OK LIMIT <page>" (at most the last 24 h)
// does not start another one by itself; the worker tells him once on the card. His board comment "OK LIMIT <page>"
// (or "OK LIMIT all") gives it AI_GUARD_SESSIONS more. Never held: his own requests and comments, client revisions,
// test fixes, tool lines (no card). config autoWork.aiGuardSessions (0 = off).
// OFF BY DEFAULT (owner 20 Dec 2026, the same day: "it will only delay the work; the main aim is to finalize the website,
// however many rounds it takes; fix WHY so much AI is used"). Kept only behind an explicit config number.
export const AI_GUARD_SESSIONS = 0;
const logTimeMs = (name) => { const m = /^(\d{4})-(\d\d)-(\d\d)-(\d\d)-(\d\d)-/.exec(name); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : 0; };
/** How many worker sessions a card's page (or its whole-site work: page null) had since sinceMs, from the log file
 *  names "<yyyy-mm-dd-hh-mm UTC>-<card>[-<page>].log" (pure). */
export function sessionsOf(names, card, page, sinceMs) {
  const end = page ? `-${card}-${page}.log` : `-${card}.log`;
  return (names ?? []).filter((n) => n.endsWith(end) && logTimeMs(n) >= sinceMs).length;
}
/** The guard's word for one line, or null (pure). */
export function aiGuardWhy(l, { sessions = 0, max = AI_GUARD_SESSIONS } = {}) {
  if (!max || !l.card || isOwnerJob(l.text) || isOwnerComment(l.text) || isRevisionLine(l.text) || isTestFixLine(l.text) || / TOOL FIX\b/.test(l.text.split(' -> ')[0])) return null;
  if (sessions < max) return null;
  return `AI GUARD: ${l.page ? `page ${l.page}` : 'the whole-site work'} of card ${l.card} already had ${sessions} AI sessions (at most ${max} in 24 h); the owner's board comment "OK LIMIT ${l.page ?? 'all'}" gives it ${max} more`;
}
/** The time of the owner's newest "OK LIMIT <page>" / "OK LIMIT all" board comment, or 0 (pure). */
export function guardOkAt(comments, page) {
  return Math.max(0, okLimitSince(comments, 'all') ?? 0, page ? okLimitSince(comments, page) ?? 0 : 0);
}
/** The waiting lines the AI guard holds that the owner was not told about yet -> [{ key, card, why }] (pure). */
export function aiGuardNews(plan, told = {}, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10); const out = [];
  for (const w of plan?.waiting ?? []) {
    if (!/^AI GUARD:/.test(w.why ?? '')) continue;
    const key = `${w.line.card}#${w.line.page ?? ''}#${day}`;
    if (told[key] || out.some((x) => x.key === key)) continue;
    out.push({ key, card: w.line.card, why: w.why });
  }
  return out;
}

/** The CONTINUE line after an outage, or null past OUTAGE_RESTARTS (pure). */
export function outageLine(text, { kind, until, rel = '', last = '', now = new Date(), max = OUTAGE_RESTARTS } = {}) {
  const n = Number(/\(outage restart (\d+) of \d+\)/.exec(text)?.[1] ?? 0) + 1;
  if (n > max) return null;
  const card = /\(card (\w+)[);]/.exec(text)?.[1] ?? /our card (\w+)/.exec(text)?.[1];
  if (!card) return null;
  const core = (/ THE JOB: (.*?)(?: -- (?:claimed by|auto-work) .*)?$/.exec(text)?.[1] ?? text.replace(/ -- (?:claimed by|auto-work|PROGRESS) .*$/, '')).replace(/\s*\(times UTC\)\s*$/, '');
  // keep the job's budget marks: "(limit restart n of m)" and "(new budget from <time>)" (page-limit.mjs lineBudgetSince),
  // else the page counted its minutes from long ago and stopped at its limit at once (15 Dec 2026)
  const marks = [/\(limit restart \d+ of \d+\)/.exec(text)?.[0], /\(new budget from [^)]+\)/.exec(text)?.[0]].filter(Boolean).map((x) => ` ${x}`).join('');
  return `${now.toISOString().slice(0, 16)} CONTINUE: (card ${card}) (outage restart ${n} of ${max})${marks} (not before ${new Date(until).toISOString().slice(0, 16)}Z) -> the last session was stopped by ${kind} `
    + `(log ${rel}). Read data/clients/${card}/PROGRESS.md, the card comments and that log, then do ONLY what is left.${pageCardHint(card, core)} ${handOver(last)}. THE JOB: ${core} (times UTC)`;
}
/** The sync's sweep (pure but for readTail): open lines a worker session ended with "exit 1" because of an outage ->
 *  closed + a CONTINUE line each. readTail(rel) = the log's last part. -> the new inbox text, or null. */
export function reviveOutageLines(text, { readTail = () => '', now = new Date(), max = OUTAGE_RESTARTS } = {}) {
  const add = []; let changed = false;
  const rows = String(text).split(/\r?\n/).map((raw) => {
    if (!raw.startsWith('- [ ] ') || !/claimed by auto-work/.test(raw) || !/-- auto-work ended without finishing \(exit 1\); NOT started again by itself/.test(raw)) return raw;
    const rel = [...raw.matchAll(/claimed by auto-work \S+ \(log ([^)]+)\)/g)].pop()?.[1]; if (!rel) return raw;
    const tail = readTail(rel); const o = outageOf(tail, now); if (!o) return raw;
    const next = outageLine(raw.slice(6), { ...o, rel, last: lastWords(tail), now, max }); if (!next) return raw;
    changed = true; add.push(`- [ ] ${next}`);
    return `${raw.replace(/^- \[ \]/, '- [x]')} -- (${o.kind}, not a fault) restarted by itself in a CONTINUE line`;
  });
  if (!changed) return null;
  const out = rows.join('\n');
  return `${out}${out.endsWith('\n') ? '' : '\n'}${add.join('\n')}\n`;
}

// A REVIEW LEFT WAITING FOR ITS BUILD GOES ON WHEN THE BUILD IS DONE (16 Dec 2026, owner "whats the northwind progress
// now": the PAGE REVIEW lines of Northwind research-profile, exploration-in-action and psychedelic-afterglow-project were
// "LEFT FOR the build chain: the page is not built yet" at 04:59; the builds finished in the evening, a session even
// wrote "READY: review it now", but the worker read the old LEFT FOR note as "needs a look" and 2 of 5 slots stood
// empty). An open PAGE REVIEW line that was left / ended, whose page has a LATER build line that is closed and no open
// build line, is closed and written again as a fresh PAGE REVIEW line. Never a line left for the owner (paused).
// NO DEAD ENDS (owner 16 Dec 2026: "many problem and stuck i cant affoard that for future site"): 15 jobs in 3 days ended
// as "NOT started again by itself" because only KNOWN stop reasons (AI limit, outage, owner tab, background wait) went
// on. Now ANY stop goes on by itself in a CONTINUE line "(retry n of RETRIES)", keeping the job's marks; only a hold
// (the owner's "OK RESUME" ends it), the page limit past its restarts, a pause / hand-over (-- LEFT FOR) and a saved
// patch's commit stay stopped. Past the retries: the old way (one card comment). The sync revives such lines too.
export const RETRIES = 3;
/** Stop reasons that must stay stopped (pure). */
export const staysStopped = (stopped) => /^on hold|^over the page limit/.test(String(stopped ?? ''));
/** The CONTINUE line after any other stop, or null past max (pure). */
export function retryLine(text, { why = '', rel = '', last = '', now = new Date(), max = RETRIES } = {}) {
  const n = Number(/\(retry (\d+) of \d+\)/.exec(text)?.[1] ?? 0) + 1;
  if (n > max) return null;
  const card = /\(card (\w+)[);]/.exec(text)?.[1] ?? /our card (\w+)/.exec(text)?.[1];
  if (!card) return null;
  const core = (/ THE JOB: (.*?)(?: -- (?:claimed by|auto-work) .*)?$/.exec(text)?.[1] ?? text.replace(/ -- (?:claimed by|auto-work|PROGRESS) .*$/, '')).replace(/\s*\(times UTC\)\s*$/, '');
  const marks = [/\(limit restart \d+ of \d+\)/.exec(text)?.[0], /\(new budget from [^)]+\)/.exec(text)?.[0]].filter(Boolean).map((x) => ` ${x}`).join('');
  return `${now.toISOString().slice(0, 16)} CONTINUE: (card ${card}) (retry ${n} of ${max})${marks} -> the last session ${why || 'ended without finishing'} (log ${rel}). Read data/clients/${card}/PROGRESS.md, the page's progress file and that log, then do ONLY what is left. ${handOver(last)}. THE JOB: ${core} (times UTC)`;
}
/** The sync's sweep (pure): open worker lines that ended as "NOT started again by itself" for a reason that need not
 *  stay stopped, claimed in the last maxAgeH hours, with no LATER line of the same card + page -> closed + a retry line
 *  each. -> the new inbox text, or null. */
export function reviveDeadLines(text, { now = new Date(), max = RETRIES, maxAgeH = 24, minAgeMin = 10 } = {}) {
  const rows = String(text).split(/\r?\n/); const add = []; let changed = false;
  const keyOf = (raw) => `${/\(card (\w+)[);]/.exec(raw)?.[1] ?? /our card (\w+)/.exec(raw)?.[1] ?? '-'}|${pageJobOf(raw.slice(6))?.page ?? ''}`;
  const lastAt = new Map(); rows.forEach((r, i) => { if (/^- \[.\] /.test(r)) lastAt.set(keyOf(r), i); });
  const out = rows.map((raw, i) => {
    const toNext = raw.startsWith('- [ ] ') && leftForNextSession(raw.slice(6));
    if (!raw.startsWith('- [ ] ') || !/claimed by auto-work/.test(raw) || !(/NOT started again by itself/.test(raw) || toNext)) return raw;
    const body = raw.slice(6);
    if ((!toNext && handedOver(body)) || /PAUSED/.test(body) || isPatchCommitLine(body)) return raw;
    const why = toNext ? 'handed the rest to the next session (LEFT FOR next session)' : /-- auto-work (STOPPED: [^;]*|ended without finishing \(exit -?\d+\))[^-]*?NOT started again by itself/.exec(body)?.[1] ?? '';
    if (staysStopped(why.replace(/^STOPPED: /, ''))) return raw;
    if (lastAt.get(keyOf(raw)) !== i) return raw; // a later line of the same card + page took over
    const at = [...body.matchAll(/claimed by auto-work (\d{4}-\d\d-\d\dT\d\d:\d\d)/g)].pop()?.[1];
    const age = at ? (now - Date.parse(`${at}Z`)) / 60e3 : Infinity;
    if (!(age >= minAgeMin && age <= maxAgeH * 60)) return raw;
    const rel = [...body.matchAll(/claimed by auto-work \S+ \(log ([^)]+)\)/g)].pop()?.[1] ?? '';
    const next = retryLine(body, { why: why.replace(/^STOPPED: /, 'was stopped: ').replace(/^ended/, 'ended'), rel, now, max }); if (!next) return raw;
    changed = true; add.push(`- [ ] ${next}`);
    return `${raw.replace(/^- \[ \]/, '- [x]')} -- (sync ${now.toISOString().slice(0, 16)}) restarted by itself in a CONTINUE line (no dead ends)`;
  });
  if (!changed) return null;
  const o = out.join('\n');
  return `${o}${o.endsWith('\n') ? '' : '\n'}${add.join('\n')}\n`;
}

export function reviveReadyReviews(text, { now = new Date() } = {}) {
  const all = parseInbox(text); const add = []; let changed = false;
  const same = (a, b) => a.card === b.card && a.page === b.page;
  const rows = String(text).split(/\r?\n/).map((raw, i) => {
    const l = all.find((x) => x.index === i);
    if (!l?.open || l.job !== 'review' || !l.page || !l.card) return raw;
    if (!(endedByWorker(l) || (!l.claimed && handedOver(l.text)))) return raw;
    if (/-- LEFT FOR (the )?owner|PAUSED/i.test(l.text)) return raw;
    if (!all.some((o) => o.index > i && !o.open && o.job === 'build' && same(o, l))) return raw;
    if (all.some((o) => o.open && o.job === 'build' && same(o, l))) return raw;
    if (all.some((o) => o !== l && o.open && o.job === 'review' && same(o, l))) return raw;
    const core = l.text.replace(/^\d{4}-\d\d-\d\dT\d\d:\d\d\s+/, '').split(' -- ')[0].replace(/\s*\(times UTC\)\s*$/, '');
    changed = true;
    add.push(`- [ ] ${now.toISOString().slice(0, 16)} ${core}. The page's build is done (its later build line is closed): read data/clients/${l.card}/pages/finish/${l.page}-progress.md first (times UTC)`);
    return `${raw.replace(/^- \[ \]/, '- [x]')} -- the build of this page is done; the review goes on in a new line (by itself ${now.toISOString().slice(0, 16)})`;
  });
  if (!changed) return null;
  const out = rows.join('\n');
  return `${out}${out.endsWith('\n') ? '' : '\n'}${add.join('\n')}\n`;
}

// A SITE IN THE QUEUE NEVER STANDS WITH NOTHING TO DO (16 Dec 2026, owner "progress update for both": orla had NO
// open line for 6 hours. Its 5 pages were built, only Home was reviewed, and every page "waits for the site end", but no
// line for the site end was ever written). When a card at the FRONT of siteOrder (the site(s) in work) has no open line: a PAGE REVIEW line for each built
// page that has no review yet; when all built pages are reviewed and the card never had a SITE END / DELIVER line: the
// SITE END line (publish only with the owner's "OK PUBLISH"). pageState(card) -> { built: [slugs], reviewed: [slugs] }.
// 16 Dec 2026 (owner: "orla stood 2.5 h"): the old test /\b(SITE END|DELIVER)\b/ read the WHOLE line, and every PAGE
// REVIEW line says "its SITE END items are not its work", so a site whose pages were all reviewed never got its SITE END
// line. Only the line's TYPE counts: the first words after the time ("SITE END:", "DELIVER PREVIEW:", "DELIVER (OWNER
// APPROVED):", "DELIVER:").
export const isSiteEndLine = (text) => /^(?:\d{4}-\d\d-\d\dT\d\d:\d\d\s+)?(?:SITE END|DELIVER)\b[^:]{0,40}:/.test(String(text ?? ''));
export function nextStepLines(lines, { cards = [], final = [], pageState, now = new Date() } = {}) {
  const add = []; const t = now.toISOString().slice(0, 16);
  for (const id of cards) {
    if (final.includes(id)) continue;
    const mine = lines.filter((l) => l.card === id && !isOwnerComment(l.text) && !isOwnerRequest(l.text));
    if (!mine.length || mine.some((l) => l.open)) continue;
    const st = pageState?.(id); if (!st?.built?.length) continue;
    const name = /"([^"]+)" \(card /.exec(mine.map((l) => l.text).reverse().find((x) => /"[^"]+" \(card /.test(x)) ?? '')?.[1] ?? id;
    const todo = st.built.filter((p) => !st.reviewed.includes(p));
    for (const p of todo) add.push(`${t} PAGE REVIEW: "${name}" (card ${id}) page ${p} -> SEPARATE REVIEW (not the builder; WORKFLOW.md step 5): every section against the design at 1440 and 390, pages/finish/${p}-review.json, finish-page.mjs looked only when all ok; faults -> a new round with page-jobs.mjs. The page is built and was never reviewed; its SITE END items are not its work (times UTC)`);
    if (!todo.length && !mine.some((l) => isSiteEndLine(l.text))) add.push(`${t} SITE END: "${name}" (card ${id}) -> every page is built and reviewed: the site end step (knowledge/WORKFLOW.md, the end of a build): header and footer like the design (the SITE END items of the finish reports), links, the gate of each page again; publish ONLY with the owner's "OK PUBLISH"; then deliver-site.mjs puts OUR card in Review (partner delivery only after he moves our card to Done) (times UTC)`);
  }
  return add;
}
/** { built, reviewed } of a client folder: pages with a build record; pages with a review (pages/finish/<slug>-review.json). */
export function pageStateOf(clientDir) {
  let built = []; try { built = fs.readdirSync(path.join(clientDir, 'design', 'layout')).map((f) => /^([a-z0-9][\w-]*)\.built\.json$/.exec(f)?.[1]).filter(Boolean); } catch { /* none */ }
  let fin = []; try { fin = fs.readdirSync(path.join(clientDir, 'pages', 'finish')); } catch { /* none */ }
  return { built, reviewed: built.filter((p) => fin.includes(`${p}-review.json`) || fin.includes(`new-${p}-review.json`)) };
}

/** True when the session found the line already being done by someone else and left it for them (a correct result). */
export const handedOver = (text) => /-- LEFT FOR /.test(text) && !/-- auto-work (STOPPED|ended)/.test(text.split('-- LEFT FOR ').pop());
// LEFT FOR THE NEXT SESSION GOES ON BY ITSELF (19 Dec 2026, owner "is anything stuck"): the Northwind 2 research-library
// build session ended at 10:12 UTC with "-- LEFT FOR next session: page built + saved (build 4), gate 1 = 93 items
// (session time up)". That is no hand-over to a chat or the owner, but the worker read every LEFT FOR as "needs a look"
// and the page stood still. The sync's dead-line sweep (reviveDeadLines) now writes its CONTINUE line.
/** The line's LAST note hands the job to the next worker session (pure). */
export const leftForNextSession = (text) => handedOver(text) && /^(?:the |a )?(?:next|new|fresh) session\b/i.test(String(text).split('-- LEFT FOR ').pop())
  && !/PAUSED|owner/i.test(String(text).split('-- LEFT FOR ').pop().slice(0, 60));

export function promptFor(line, { final = false, parallel = DEFAULTS.parallel, queue = null } = {}) {
  return [
    'You are the AUTOMATIC WORKER of the Site Builder (this folder). The owner allowed it on 29 Nov 2026: every new',
    'order starts at once and every assigned revision is done automatically, with the statuses on BOTH boards.',
    `Do ONLY this inbox line (data/trello-sync/inbox.md); it is already claimed for you:\n  ${line.text}`,
    ...(queue ?? []), // the check queue (plan A): the check result to read / the checks the queue runs
    ...(final ? ['THIS CARD IS FINAL (data/trello-sync/config.json "finalCards"; the owner finalized the site): answer only.',
      'Never change the site, its pages, styles or files, and make no inbox line for it. If the owner clearly asks for',
      'new work on it (18 Dec 2026: "OK BLOOM revision", "Continue please" were answered with "write: remove it from the',
      'final list" - a dead end), THAT IS HIS OK: take the card out of "finalCards" in data/trello-sync/config.json',
      '(write his words + comment id in "finalCardsWhy"), queue the work as an OWNER REQUEST line, and tell him so.',
      'Never ask him for a special phrase.'] : []),
    `Other worker sessions may run AT THE SAME TIME on other lines (up to ${maxText(sessionsMax({ parallel }))}; on the same site only on OTHER pages):`,
    'touch only what your line names; saves only through the save queue (quick-queue.sh / quick.mjs); Custom CSS only',
    'your own labelled part; browser builds wait for each other by themselves (one heavy job at a time).',
    'A LONG SESSION IS HANDED OVER to a fresh one (owner 16 Dec 2026, saves AI): write each finished step to the progress',
    'file AT ONCE (PROGRESS.md / pages/finish/<page>-progress.md), so the next session goes on from there. The finish',
    'report\'s "SITE END" items (header, footer, site code, links to pages not switched yet, cookie banner) are NOT your',
    'page\'s work: never fix, re-check or explain them in a page round; the site end step does them.',
    'ON THE TO-DO LINE ONLY A SHORT MARK (owner 16 Dec 2026): "-- DONE <time>: <a few words>" / "-- LEFT FOR <who>: <why>",',
    'at most 200 characters; every longer note goes into the progress file (the tool moves a longer one there).',
    `First read CLAUDE.md and the JOB FILE of this line: knowledge/jobs/${jobTypeOf(line.text)}.md (W6: only the files it names), YOUR METHOD ROWS data/trello-sync/reading/${budgetTypeOf(line.text)}.md (the rows of knowledge/CURRENT-METHODS.md for this job, made at its start; search the whole list for anything else), the card`,
    '(data/clients/<id>/job.json, its comments and files) and follow them exactly: the latest method only, one heavy job',
    'on the PC at a time, backups before every write, quick.mjs checks with pictures you look at yourself.',
    '- A REVISION: write the client\'s points as a checklist in data/revisions/<site>/<date>-trello/, do every point',
    '  100%, then close it on both boards: node scripts/close-card.mjs <clientId> "Revisions Completed" <comment file>',
    '  "<board comment>" (plain simple English, as icynexis).',
    '- A NEW ORDER: complete the card (brief, site address, files), then the free design (Home first), card comments',
    '  on our board. THE OWNER APPROVES EVERY DESIGN HIMSELF (owner, 30 Nov 2026; the 29 Nov "never wait" approvals are',
    '  SWITCHED OFF - never press Approve for him, never run no-wait-approve.mjs): (1) design ONLY the Home page, put',
    '  it on the card, move the card to Review, comment "Home design ready for your approval", and FINISH. (2) Only',
    '  after HE approves the Home (a DESIGN THE OTHER PAGES line comes): design the other pages, comment "All pages',
    '  ready: press Approve and build", and FINISH. (3) Build in Squarespace ONLY from a BUILD line his own click made.',
    '  THE WORKFLOW OF EVERY SITE, START TO END: knowledge/WORKFLOW.md (owner, 1 Dec 2026; the Wellness Home method:',
    '  native first section by section, code at most 25%, finish gate incl. design-match, a SEPARATE review).',
    '  THE BUILD GOES THROUGH ALL PAGES (owner, 1 Dec 2026 evening: "that rule is for the initial design to approve the',
    '  build"): his approvals are for the DESIGNS only. From a BUILD line do the site styles (backup first), then build',
    '  ALL approved pages WITHOUT STOPPING for an approval: Home first as the pilot (in this session), then the others in',
    '  its style, each native first, through the finish gate and a SEPARATE review; then header, footer, publish,',
    '  deliver-site.mjs. THE OTHER PAGES SIDE BY SIDE (owner 18 Dec 2026: "as many as it can handle"): when Home has',
    '  passed its finish gate, hand the approved pages NOT built yet out as ONE LINE EACH, mark your BUILD line [x]',
    '  ("pages handed out") and end your session: node scripts/page-jobs.mjs <id> <their slugs> --review --then',
    '  "header + footer like the design, switch / publish only with his OK PUBLISH, deliver-site.mjs" (the worker runs',
    '  them at once, as many as the PC has room for).',
    '  Never buy, never change billing, never delete.',
    '  (4) THE ORDER OF A BUILD AND ITS END (owner, 1 Dec 2026 evening; this replaces "the preview goes to the partner',
    '  at once"): (a) SITE STYLES FIRST - also on a live site, after a backup (node squarespace/site-backup.mjs; "if a',
    '  client wants it back"); (b) every page section by section, then EVERY page through the FINISH GATE: node',
    '  squarespace/finish-page.mjs check <site> <id> <page> shows 0 open items (look faults, spacing, parts, the small',
    '  details, the HEADER and FOOTER against the design, links), you looked at its whole-page pictures at 1920, 1440,',
    '  1024 and 390 and ran finish-page.mjs looked ("signed" or "built" alone is NOT finished; knowledge/TOOLS.md says',
    '  which tool fixes what); THE BUILDER NEVER DECLARES ITS OWN PAGE FINISHED (owner, 1 Dec 2026,',
    '  owner rule feedback-owner-is-not-the-checker.md: knowledge/CHECKS.md): after the gate shows 0, a SEPARATE review (a fresh',
    '  helper, never the one that built the page) compares every section with the design at 1440 and 390 and writes',
    '  data/clients/<id>/pages/finish/<page>-review.json; only that reviewer runs finish-page.mjs looked (it refuses',
    '  without the review); tell the owner every "ACCEPTED FOR LATER" item; (c) AT THE END, when the site is 100% finished: the design\'s HEADER and FOOTER and the',
    '  pages PUBLISHED (the new pages take the real addresses, the old ones kept hidden as "(Original)", backup first)',
    '  - ONLY with the owner\'s OK (CLAUDE.md hard rules; his OK is written in owner-rules or on the card), else ask him with one line; (d) then ask for HIS approval: node scripts/deliver-site.mjs',
    '  <id> --site <url> --pages ... --trello <partner card> puts OUR card in Review with "READY FOR YOUR APPROVAL" and',
    '  the delivery message - it sends NOTHING to the partner. FINISH there. NEVER move a new-site card to Done',
    '  yourself. (e) Only when the OWNER moves the card to Done on his board comes a line DELIVER (OWNER APPROVED):',
    '  run node scripts/deliver-site.mjs <id> --approved (the message goes to the partner\'s card, which moves to',
    '  "Preview is Ready"). A site that is NOT live yet: password 123 as usual. A LIVE site (a real domain, published):',
    '  --live --site <the live address> (NEVER a password on a live site). A session that ends before step (d): put',
    '  "- [ ] <UTC time> DELIVER PREVIEW: \\"<name>\\" (card <id>) (times UTC)" at the end of the inbox so it is never forgotten.',
    '  THE PARTNER\'S CARD OF A NEW ORDER (owner, 1 Dec): the sync already wrote ONE "work started" comment there. You',
    '  check at once what is MISSING to do the job (access to the site, logo, texts, photos, the domain, what the',
    '  client wants) and ask for ALL of it in ONE message on the partner\'s card (node scripts/trello.mjs comment),',
    '  with the default you use meanwhile. After that NO more updates there until the delivery.',
    '- A PAGE BUILD line ("PAGE BUILD: ... page <slug>", one page of a site; other pages are built by other sessions at',
    '  the same time): work ONLY on that page (its hidden new-<slug> page): knowledge/WORKFLOW.md step 4 (native first,',
    '  section by section) and the finish gate to 0 open items (node squarespace/finish-page.mjs check <site> <id> <slug>).',
    '  Never the site styles, header, footer, menu, publish, delivery or another page. Keep',
    '  data/clients/<id>/pages/finish/<slug>-progress.md current (done / next) after every finished section: a CONTINUE',
    '  or take-over session starts there. THE BUILDER NEVER REVIEWS ITS OWN PAGE: never write <slug>-review.json, never',
    '  run finish-page.mjs looked. BEFORE THE HAND-OVER (owner, 2 Dec 2026: fewer review rounds): run the review tool on',
    '  your own page, node squarespace/review-page.mjs <site> <id> <slug> --password 123, read',
    '  pages/finish/<slug>-review-sheet.md and fix EVERY "OFF" line first (run it again until none is left, or write in',
    '  <slug>-progress.md why one belongs to the design). Gate at 0 AND the sheet clean: mark the line [x]; the PAGE REVIEW line of that page is done by ANOTHER',
    '  session (if it is missing: node scripts/page-jobs.mjs <id> <slug> --review-only).',
    '  BEFORE A SECTION: read knowledge/DESIGN-THINKING.md (examples, not rules) and the decisions of the owner (node squarespace/owner-decisions.mjs show <id>)',
    '  (a decided point is never asked again): a section like one listed gets that decision (native, or an approved coded part: add it to design/allowed-code.json',
    '  with his words). STUCK on a section (a new kind, no earlier answer): write it to knowledge/QUESTIONS-FOR-OWNER.md (page, section,',
    '  what is hard, picture path, your default) AND post it on our card (node scripts/card-comment.mjs <id> "QUESTION: ..."), then',
    '  build the other sections or go to the next page; never loop on it, never hidden code (knowledge/jobs/build.md "When stuck").',
    '  NO HIDDEN CODE (owner, 2 Dec 2026, checked by squarespace/code-rules.mjs): no <style> in code blocks',
    '  that changes native blocks (size, spacing, colour, font) and no scripts in code blocks; accordions / FAQs / tabs /',
    '  forms are the NATIVE blocks (styled site-wide); pills = Paragraph 3 / Monospace text + the site-wide pill style, lines',
    '  = native line blocks, icons = SVG in a native image block (no code blocks); text 2px / gaps 8px / sizes 16px off',
    '  natively is accepted instead of code. A script (carousel / scrolling testimonials only): write the question to',
    '  knowledge/QUESTIONS-FOR-OWNER.md and go on with the other sections. Before the',
    '  hand-over run node scripts/code-audit.mjs <site> new-<slug> --client <id> and fix every CODE RULE line (the finish',
    '  gate fails on them too; they can never be accepted).',
    '- A PAGE REVIEW line: you are the SEPARATE REVIEWER (owner rule feedback-owner-is-not-the-checker.md: knowledge/CHECKS.md,',
    '  WORKFLOW.md section 9). You did not build this page and you change NOTHING on it. Do NOT write your own measuring',
    '  scripts: run finish-page.mjs check, then node squarespace/review-page.mjs <site> <id> <slug> --password 123 (it',
    '  measures every section at 1440 and 390 and clicks every anchor and accordion); read',
    '  pages/finish/<slug>-review-sheet.md; look ONLY at the crops of the sections with an OFF line',
    '  (pages/finish/<slug>-review-crops/) plus one whole-page picture per width (whole-1440.jpg, whole-390.jpg); judge',
    '  against every rule the owner gave (fonts, spacing, overlays, gradients, code share, photos, links, phone).',
    '  Write data/clients/<id>/pages/finish/<slug>-review.json { "reviewer": "auto-work review session <your log>",',
    '  "reviewedAt", "sections": [{ "n", "1440", "390" }] }. Every section "ok" at both widths: run finish-page.mjs',
    '  looked, mark the line [x]. Faults: write them in the review file, then node scripts/page-jobs.mjs <id> <slug>',
    '  --review --what "fix the review faults in pages/finish/<slug>-review.json" (a new build + review round for',
    '  another session) and mark your line [x]. Every round starts by itself (owner 16 Dec 2026: "No OK Round please");',
    '  past round 6 page-jobs.mjs only tells the owner on the card.',
    '- A line TAKEN OVER (its note says TAKEN OVER): a chat or session stopped in the middle. Do not start again: read',
    '  PROGRESS.md (a page line: pages/finish/<slug>-progress.md and its last finish report), the card comments and the',
    '  page backups, then do only what is left.',
    '- An OWNER COMMENT (the owner wrote on our board and waits for the answer NOW): read that comment (its id is in',
    '  the line) and the newest comments of the card, then ANSWER ON THE CARD FIRST, within minutes: node',
    '  scripts/card-comment.mjs <id> "<answer>" (plain simple English, short). A question: answer it from the card,',
    '  STATUS.md, the logs and the running processes. A question about what runs, the PC, a restart or a power-off, or',
    '  stopped work: FIRST run node scripts/pc-status.mjs and answer ONLY from its facts (times in PKT); never guess.',
    '  PROGRESS (owner 14 Dec 2026: "it says completed, or not clear about the progress"): ANY question whether a site is',
    '  done, its progress, an update, what is left: FIRST run node scripts/card-progress.mjs <id> and put its sheet in the',
    '  answer WORD FOR WORD (it is built from the facts on disk), then at most 2 short lines of your own. Never call a page',
    '  done or in progress from PROGRESS.md, old comments or memory.',
  '  WHY A SITE DOES NOT RUN (13 Dec 2026: a reply said "the worker was off" while it was ON and the sites waited on',
  '  rule G5): ALSO run node scripts/auto-work.mjs --dry and node scripts/full-test-auto.mjs --dry and give the',
  '  WAITING reason of that card word for word in simple English. Say "the worker is off" ONLY when --dry prints',
  '  "The worker is OFF". Waiting on the QUICK FULL TEST: the worker runs it by itself (full-test-auto.mjs) when the',
  '  tool code is quiet for 20 min; say when.',
    '  A FAULT HE FOUND on a page (score card, plan step 9): record it ONCE before fixing: node scripts/score-card.mjs fault',
    '  <id> <not-found|buried|fix-failed> "<what>" [--check <item>] (not-found = no check item had it; buried = a check',
    '  item had it, but among many or as a note; fix-failed = it was fixed before and came back).',
    '  A request: say what you will do, do it by the rules above, then a',
    '  second comment with the result. If another chat or a build already works on that card, still answer: say who',
    '  works on it and what is next, and add his point to that work (a line in data/trello-sync/inbox.md). Answer',
    '  every newer OWNER COMMENT line of the same card in the same session and mark those lines [x] too.',
    '  QUICK ANSWERS ONLY (owner, 30 Nov 2026: the chat must always answer within minutes): this reply session has',
    '  about 10 minutes of work at most (a hard stop at 30). A request that needs LONG work (designing, pictures,',
    '  building, many site edits) is NOT done here: add a normal line at the end of data/trello-sync/inbox.md for the',
    '  main worker, "- [ ] <UTC time yyyy-mm-ddThh:mm> OWNER REQUEST: \\"<what he asked, short>\\" -> our card <id>',
    '  (times UTC)", answer on the card that it is queued and its result comes here, mark the OWNER COMMENT line [x],',
    '  and finish.',
    '- NOT WORK (a chat message, a mistake, a duplicate): mark the line [x] and say why.',
    '- ALREADY BEING DONE (another chat or a running build chain works on it - look at knowledge/STATUS.md, the card and',
    '  the running processes first): do NOT do it twice; add " -- LEFT FOR <who>: <why>" to the end of the line (keep',
    '  it [ ]) and finish at once. That is a correct result, not a failure.',
    'THE PARTNER\'S TRELLO GETS FEW MESSAGES (owner, 30 Nov 2026): write on the partner\'s Trello card ONLY to (a) ask',
    '  for input or instructions from the partner or the client, (b) ask for missing access, (c) answer a question the',
    '  client asked there, (d) deliver: a new site ONLY after the owner approved it on our board (step 4 above,',
    '  deliver-site.mjs --approved -> "Preview is Ready") or the finished revision (close-card.mjs).',
    '  Everything else - work started, design ready, progress, notes - goes ONLY on our board (card-comment.mjs).',
    'Questions: write them in knowledge/QUESTIONS-FOR-OWNER.md with a default, use the default, never wait.',
    'NEVER CIRCLE: if a step fails twice the same way, do not try it a third time - write what failed and why on the',
    'card (node scripts/card-comment.mjs <id> "BLOCKED: ...") and in QUESTIONS-FOR-OWNER.md, do the rest of the job,',
    'and finish. Never wait for something that may not come. A watchdog stops this session after 25 min without a',
    'new step, the same step 5 times, or 3 hours.',
    'Blocked (no site access, missing files): card comment + question, then finish.',
    'LONG JOBS (a whole site or store): keep data/clients/<id>/PROGRESS.md up to date after every finished part (done /',
    'next), so a CONTINUE session can pick up exactly there if the time cap stops you. Never redo finished parts.',
    'When done: mark the line [x] in data/trello-sync/inbox.md with a short result, and add one line to',
    'knowledge/STATUS.md. Plain simple English everywhere; never another project name. Never delete anything.',
  ].join('\n') + phaseBlock(line.text); // the phase page of a proven phase (plan step 6: scripts/phase-page.mjs)
}

/** The worker's settings: config.json autoWork + the top-level "finalCards" (sites the owner finalized). A config
 *  that cannot be read switches the worker OFF (the final-cards guard must never be lost silently). */
export function readConfig(file = CONFIG_FILE) {
  try {
    const all = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { ...DEFAULTS, ...(all.autoWork ?? {}), finalCards: Array.isArray(all.finalCards) ? all.finalCards : [] };
  } catch (e) {
    return { ...DEFAULTS, enabled: false, finalCards: [], why: `config.json could not be read (${e.message.split(/\r?\n/)[0]})` };
  }
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const stamp = () => new Date().toISOString().slice(0, 16);

/** ONE ATOMIC LOCK FILE (18 Dec 2026: two --fresh workers, started in the same second, both read "no live lock", both
 *  wrote one, and both claimed the SAME Northwind line: 2 sessions, 2 "Started automatically" comments). fs.openSync 'wx'
 *  makes the file only when it does not exist, so of two takers exactly one wins. A lock of a dead process is moved
 *  aside (renamed, then checked that it was the dead one) and taken once more. Returns true = this pid holds it. */
export function lockFileTake(file, { pid = process.pid, isAlive = alive, extra = {} } = {}) {
  for (let i = 0; i < 3; i++) {
    try {
      const fd = fs.openSync(file, 'wx');
      try { fs.writeSync(fd, JSON.stringify({ pid, at: new Date().toISOString(), ...extra })); } finally { fs.closeSync(fd); }
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let old = null; try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* being written, or broken */ }
    if (old?.pid === pid) return true;
    if (old?.pid && isAlive(old.pid)) return false;
    if (!old) { try { if (Date.now() - fs.statSync(file).mtimeMs < 10e3) return false; } catch { continue; } } // just being written
    const aside = `${file}.${pid}.stale`;
    try { fs.renameSync(file, aside); } catch { continue; } // another taker moved it first: try again
    let moved = null; try { moved = JSON.parse(fs.readFileSync(aside, 'utf8')); } catch { /* broken */ }
    if (moved?.pid && moved.pid !== old?.pid && isAlive(moved.pid)) { // it was a NEW live lock: put it back
      try { fs.renameSync(aside, file); } catch { /* it stays aside; its owner still runs */ }
      return false;
    }
    try { fs.rmSync(aside, { force: true }); } catch { /* only a leftover */ }
  }
  return false;
}

function takeLock(file = LOCK) {
  return lockFileTake(file, { extra: { parallel: true } });
}

/** The atomic CLAIM of one inbox line (18 Dec 2026): a lock file per line (the line's text, hashed) in
 *  auto-work/claims/. A worker writes its "-- claimed by" note only while it holds that file, and re-reads the inbox
 *  first: a 2nd worker either finds the file taken or the line already changed. Returns the file, or null. */
export const CLAIMS = path.join(LOGS, 'claims');
export function claimLine(raw, { dir = CLAIMS, pid = process.pid, isAlive = alive } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${crypto.createHash('sha1').update(String(raw)).digest('hex').slice(0, 20)}.lock`);
  return lockFileTake(file, { pid, isAlive, extra: { line: String(raw).slice(0, 200) } }) ? file : null;
}

/** The lock a --fresh worker holds from its start until it holds the worker lock (18 Dec 2026: during its 60 s wait
 *  the worker lock was free, so the old worker started a 2nd fresh one in the same second). */
export const freshLockOf = (lock) => `${lock}.fresh`;

/** The session lock files (data/trello-sync/auto-work/running/): one per running session. Files of a worker that is
 *  gone are removed. */
export function readRunning(dir = RUNNING, isAlive = alive) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) {
    let e = null;
    try { e = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch { continue; }
    if (!e?.pid || !isAlive(e.pid)) { try { fs.rmSync(path.join(dir, n), { force: true }); } catch { /* gone */ } continue; }
    out.push({ ...e, file: n });
  }
  return out;
}

function changeLine(line, suffix) {
  const text = fs.readFileSync(INBOX, 'utf8');
  const next = withLine(text, line.raw, `${line.raw} ${suffix}`);
  if (next === null) return false;
  fs.writeFileSync(`${INBOX}.tmp`, next);
  fs.renameSync(`${INBOX}.tmp`, INBOX);
  return true;
}

function cardComment(card, text) {
  if (!card) return;
  spawn(process.execPath, [path.join(ROOT, 'scripts', 'card-comment.mjs'), card, text], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
}

// Windows: kill the whole process tree (cmd -> claude -> its tools), not only the shell.
function killTree(pid) {
  try { spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ }
}

/** The tools a worker session gets (14 Dec 2026: every tool the 257 job logs since 29 Nov used, + Glob; ToolSearch
 *  loads the connectors, e.g. Unsplash photos for a design). Before: all ~184 tools and ~80 skills of the PC's plugins
 *  (trading, Zoom, ...), never used: a session started with ~51k tokens of context, now ~26k, re-read at every step.
 *  config autoWork.tools (a comma list) overrides it. */
export const JOB_TOOLS = 'Bash,PowerShell,Read,Edit,Write,Grep,Glob,Monitor,TaskStop,ToolSearch,ListAgents,SendMessage';
/** OLD THINGS ASIDE (plan step 10, 15 Dec 2026): every worker session loads this settings file; its PreToolUse hook
 *  (scripts/worker-hooks/no-archive.mjs) refuses any tool call that names archive/ or D:\\Archive. Written fresh at
 *  each start (node's own path, so the hook runs without PATH). */
export const WORKER_SETTINGS = path.join(ROOT, 'data', 'trello-sync', 'auto-work', 'worker-settings.json');
export function workerSettings(node = process.execPath) {
  const hook = path.join(ROOT, 'scripts', 'worker-hooks', 'no-archive.mjs');
  return { hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: `"${node}" "${hook}"` }] }] } };
}
export function writeWorkerSettings(file = WORKER_SETTINGS) {
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(workerSettings(), null, 1)); return file;
}

/** The command words of one worker session (pure). */
export function sessionArgs(cfg) {
  const args = ['-p', '--permission-mode', 'auto', '--model', cfg.model, '--output-format', 'stream-json', '--verbose',
    '--tools', String(cfg.tools || JOB_TOOLS).replace(/\s+/g, ''), '--disable-slash-commands', '--settings', `"${WORKER_SETTINGS}"`];
  if (cfg.maxBudgetUsd) args.push('--max-budget-usd', String(cfg.maxBudgetUsd));
  return args;
}

/** Runs one session. Resolves {code, stopped}: stopped = the reason the watchdog stopped it, or null. */
export function runSession(line, cfg, logFile, { prompt = promptFor(line), onChild, limitCheck = null, holdCheck = () => activeHold(), env = null } = {}) {
  return new Promise((resolve) => {
    writeWorkerSettings();
    const args = sessionArgs(cfg);
    try { fs.appendFileSync(logFile, `WORKER START: prompt ${prompt.length} chars; phase page: ${/THE PHASE WAY/.test(prompt) ? 'yes' : 'no'}; line phase: ${phaseOfLine(line?.text) ?? 'none'}; settings ${WORKER_SETTINGS}\n`); } catch { /* only a note */ }
    const child = spawn(`"${CLAUDE}"`, args, { cwd: ROOT, shell: true, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], ...(env ? { env: { ...process.env, ...env } } : {}) });
    try { onChild?.(child.pid); } catch { /* only a note */ }
    child.stdin.end(prompt);
    const startedAt = Date.now();
    let lastStepAt = startedAt;
    let stopped = null;
    let rest = '';
    const loop = loopWatch(cfg.loopRepeats);
    const waitW = waitWatch(); let waiting = false;
    const freshAt = cfg.freshAtTokens ?? FRESH_AT_TOKENS;
    const fresh = freshAt > 0 && Number(/\(fresh start (\d+) of \d+\)/.exec(line?.text ?? '')?.[1] ?? 0) < FRESH_STARTS ? freshWatch(freshAt) : null;
    const tokens = tokenCounter(); let liveTokens = 0; // W3b G3: this session's AI tokens so far
    // W3b G3 / G4: past the page's hard limit, or a hold (lost sign-in / changed page data): stop at once
    const guard = () => {
      const lim = limitCheck?.({ elapsedMin: Math.round((Date.now() - startedAt) / 60000), liveTokens });
      if (lim) return lim;
      const h = holdCheck?.();
      return h ? `on hold (${h.kind}: ${String(h.what).slice(0, 120)}); the owner's "OK RESUME" ends it` : null;
    };
    const stop = (why) => {
      if (stopped) return;
      stopped = why;
      fs.appendFileSync(logFile, `\nSTOPPED BY THE WATCHDOG: ${why}\n`);
      killTree(child.pid);
    };
    child.stdout.on('data', (d) => {
      fs.appendFileSync(logFile, d);
      lastStepAt = Date.now();
      const rows = (rest + d).split('\n');
      rest = rows.pop();
      for (const r of rows) { const why = loop(r) ?? fresh?.(r); if (why) stop(why); liveTokens = tokens(r); waiting = waitW(r); }
      if (limitCheck) { const why = limitCheck({ elapsedMin: Math.round((Date.now() - startedAt) / 60000), liveTokens }); if (why) stop(why); }
    });
    child.stderr.on('data', (d) => fs.appendFileSync(logFile, d));
    const watch = setInterval(() => { const why = stopReason({ startedAt, lastStepAt, now: Date.now(), cfg, waiting }) ?? guard(); if (why) stop(why); }, 60e3);
    child.on('exit', (code) => { clearInterval(watch); resolve({ code, stopped }); });
    child.on('error', (e) => { clearInterval(watch); fs.appendFileSync(logFile, `\nSTART FAILED: ${e.message}\n`); resolve({ code: -1, stopped: `could not start (${e.message})` }); });
  });
}

/** The cost line of a finished session (from its JSON result), for data/trello-sync/auto-work/usage.csv. */
export function usageOf(logText) {
  // The result is ONE JSON object on its own line (its keys come in any order); the last such line counts.
  for (const row of logText.trim().split(/\r?\n/).reverse()) {
    if (!row.startsWith('{')) continue;
    try {
      const r = JSON.parse(row);
      if (r.total_cost_usd === undefined && r.type !== 'result') continue;
      return { cost: r.total_cost_usd ?? '', turns: r.num_turns ?? '', ms: r.duration_ms ?? '', error: r.is_error ? 'yes' : 'no' };
    } catch { /* not the result line */ }
  }
  return null;
}

/**
 * THE ALARM (tool fix phase 7, plan: "open work but nothing running for 15 minutes = a card comment with the reason").
 * Pure. plan = planBatch() of the inbox now; running = the worker sessions alive (readRunning). Open work = open lines
 * for this worker, not on a FINAL card. Something runs = a worker session, a line a CHAT works on (claimed, still
 * active), or the worker starting right now. The reason comes from the --dry waiting reasons.
 */
export function stallOf({ plan, running = [], starting = false }) {
  // FINAL cards and OLD LINES (owner 3 Dec 2026: blocked until W7, he is not asked about them) are no stall
  const waits = plan.waiting.filter((w) => !/^FINAL card|^OLD LINE/.test(w.why));
  const open = plan.start.length + waits.length;
  const chat = waits.some((w) => /^claimed, still active \(a chat/.test(w.why));
  if (!open || running.length || starting || chat) return { stalled: false, open, reason: '' };
  const parts = [];
  if (plan.start.length) parts.push(`${plan.start.length} line(s) could start now, but no worker session runs (the next "Trello sync" run starts the worker; is the Windows task on?)`);
  const count = new Map();
  for (const w of waits) {
    const why = /worker session works on it/.test(w.why) ? 'claimed by the worker, but no worker session runs' : w.why.replace(/\(inbox line \d+\)/, '').trim();
    const e = count.get(why) ?? { n: 0, at: w.line };
    e.n += 1; count.set(why, e);
  }
  for (const [why, e] of [...count].sort((a, b) => b[1].n - a[1].n).slice(0, 3)) {
    parts.push(`${e.n} line(s): ${why} (e.g. inbox line ${e.at.index + 1}, card ${e.at.card ?? '-'}${e.at.page ? ` page ${e.at.page}` : ''})`);
  }
  return { stalled: true, open, reason: `${open} open line(s), nothing running. ${parts.join('; ')}. Full list: node scripts/auto-work.mjs --dry` };
}

/** One alarm per stall (pure): state = { since, alarmedAt } (ISO). Returns { state, alarm }. */
// THE SAME ALARM AT MOST ONCE IN ALARM_QUIET_HOURS (18 Dec 2026: orla's card got the same ALARM 6 times in one night:
// a session that started and ended at once ended each stall, so every new stall alarmed again). The last alarm (its
// reason without numbers, and its time) is kept across stalls.
export const ALARM_QUIET_HOURS = 6;
const alarmKey = (r) => String(r ?? '').replace(/\d+/g, '#').slice(0, 240);
export function stallStep({ stall, state = {}, now = Date.now(), minutes = DEFAULTS.alarmMinutes }) {
  const last = state.last ?? null;
  const keep = last ? { last } : {};
  if (!stall.stalled) return { state: keep, alarm: false };
  const since = state.since ?? new Date(now).toISOString();
  if (!state.alarmedAt && now - Date.parse(since) >= minutes * 60e3) {
    const at = new Date(now).toISOString(); const key = alarmKey(stall.reason);
    const same = last && last.key === key && now - Date.parse(last.at) < ALARM_QUIET_HOURS * 3600e3;
    return { state: { since, alarmedAt: at, reason: stall.reason, last: same ? last : { key, at } }, alarm: !same };
  }
  return { state: { since, alarmedAt: state.alarmedAt ?? null, ...keep }, alarm: false };
}

/** The card the alarm goes to: the focus card (one website at a time), else the owner's chat card. */
export const alarmCard = (lines, cfg, chat = chatCardId()) => (cfg.oneSite ? focusCard(lines, cfg) : null) ?? chat;

/**
 * The alarm, live: reads the inbox, the running sessions and data/trello-sync/auto-work/stall.json, writes the state and
 * posts ONE card comment when open work had nothing running for cfg.alarmMinutes. Off / paused worker: no alarm (the
 * owner switched it off) and the state is cleared. Called by the worker while it waits with nothing running, and by
 * every Trello sync run. Returns { stalled, alarm, reason, card, done } (done = this stall's alarm is already out).
 */
export function alarmTick({ cfg, starting = false, inboxFile = INBOX, stateFile = STALL_FILE, guardFile = AI_GUARD_FILE, now = Date.now(), comment = cardComment, claims = liveClaimFacts(), running = readRunning() } = {}) {
  if (!cfg.enabled || pausedNow(cfg, now) || !fs.existsSync(inboxFile)) {
    try { fs.rmSync(stateFile, { force: true }); } catch { /* none */ }
    return { stalled: false, alarm: false, done: true };
  }
  const lines = parseInbox(fs.readFileSync(inboxFile, 'utf8'));
  const max = sessionsMax(cfg);
  const plan = planBatch(lines, { claims, finalCards: cfg.finalCards, max, oneSite: cfg.oneSite, siteOrder: cfg.siteOrder, pageBatch: cfg.pageBatch, pageOrder: cfg.pageOrder?.[focusCard(lines, cfg) ?? ''] ?? [] });
  const stall = stallOf({ plan, running, starting });
  let state = {};
  try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* none */ }
  const step = stallStep({ stall, state, now, minutes: cfg.alarmMinutes ?? DEFAULTS.alarmMinutes });
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(step.state));
  const card = alarmCard(lines, cfg);
  if (step.alarm && card) comment(card, `ALARM (automatic worker): open work but nothing running for ${cfg.alarmMinutes ?? DEFAULTS.alarmMinutes} min. ${stall.reason}`);
  // THE AI GUARD tells him ONCE a day per page (owner 20 Dec 2026)
  try {
    let told = {}; try { told = JSON.parse(fs.readFileSync(guardFile, 'utf8')); } catch { /* none yet */ }
    const news = aiGuardNews(plan, told, now);
    for (const n of news) { comment(n.card, `${n.why}. It waits so it does not use more AI. Write "OK LIMIT ${/page (\S+)/.exec(n.why)?.[1] ?? 'all'}" here if it should go on.`); told[n.key] = new Date(now).toISOString(); }
    if (news.length) fs.writeFileSync(guardFile, JSON.stringify(told, null, 1));
  } catch (e) { console.error(`AI guard note failed: ${e.message}`); }
  return { stalled: stall.stalled, alarm: step.alarm, reason: stall.reason, card, done: !!step.state.alarmedAt };
}

/**
 * THE WORKER RESTARTS ITSELF WHEN ITS CODE CHANGED (tool fix phase 7: "so it never runs old rules"). A hash of
 * auto-work.mjs and every file it imports (relative imports, followed through). The worker takes it at its start; when
 * it differs, it starts NO new session, lets the running ones finish (never kills its own children) and exits; the next
 * Trello sync run starts the fresh code.
 */
export function codeFingerprint(entry = fileURLToPath(import.meta.url), { depth = 1 } = {}) {
  // 15 Dec 2026 (owner: orla + Northwind in parallel): the WORKER'S OWN code only = this file and the files it imports
  // directly (depth 1). Before, all ~100 files of the import tree counted: every tool fix a site session committed
  // (design-grid-match, site-kit, live-check ...) paused new sessions until the running one ended, so the second site
  // of a pair waited for hours. Sessions start fresh and use the tool files from disk anyway.
  const h = crypto.createHash('sha1');
  const seen = new Set();
  const visit = (file, level) => {
    if (seen.has(file)) return;
    seen.add(file);
    let src;
    try { src = fs.readFileSync(file, 'utf8'); } catch { h.update(`missing ${file}\n`); return; }
    h.update(`${file}\n${src}\n`);
    if (level >= depth) return;
    for (const m of src.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) visit(path.resolve(path.dirname(file), m[1]), level + 1);
  };
  visit(path.resolve(entry), 0);
  return h.digest('hex').slice(0, 16);
}

/** Free session slots now (pure): none once the code changed (running sessions finish, no new one starts). */
// 16 Dec 2026 (owner "whats the progress now": 4 Northwind reviews waited an hour+ behind ONE running fix job after a tool
// commit): a worker whose code changed HANDS OVER at once - it frees the lock and starts the fresh worker, then only
// finishes its own sessions. The fresh worker counts those (`others`: sessions of another live worker) in its slots.
export const slotsFree = ({ running, max, codeChanged = false, others = 0 }) => (codeChanged ? 0 : Math.max(0, max - running - others));
/** Removes a worker lock only when it is this process's own (a fresh worker may hold it already). */
export function releaseLock(file, pid = process.pid) {
  try { if (JSON.parse(fs.readFileSync(file, 'utf8')).pid !== pid) return false; } catch { return false; }
  try { fs.rmSync(file, { force: true }); return true; } catch { return false; }
}
/** Sessions of OTHER live workers that take main-worker slots (not owner replies). */
export const otherSessions = (entries, pid = process.pid) => entries.filter((e) => e.pid !== pid && e.kind !== 'reply' && !isOwnerComment(String(e.line ?? ''))).length;
let handedOff = false;
/** A live worker holds the lock (its process answers). */
export function lockHeldByLive(file) {
  let pid; try { pid = JSON.parse(fs.readFileSync(file, 'utf8')).pid; } catch { return false; }
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

const short = (t, n = 150) => (t.length > n ? `${t.slice(0, n - 3)}...` : t);
const kindOf = (l) => (l.page ? `page ${l.page} (${l.job})` : 'whole site');

/** The --dry listing (pure): everything the worker would start NOW in parallel, and why every other open line waits. */
export function dryReport({ lines, cfg, claims = {}, running = [], lockPid = null, freeGb = null }) {
  const max = sessionsMax(cfg);
  const oldWorker = lockPid && !running.some((r) => r.pid === lockPid);
  const busySlots = running.length + (oldWorker ? 1 : 0);
  const free = Math.max(0, max - busySlots);
  const plan = planBatch(lines, { claims, finalCards: cfg.finalCards, max: free, oneSite: cfg.oneSite, siteOrder: cfg.siteOrder, pageBatch: cfg.pageBatch, pageOrder: cfg.pageOrder?.[focusCard(lines, cfg) ?? ''] ?? [] });
  const out = ['DRY RUN: nothing is started.',
    ...(cfg.enabled === false ? [`The worker is OFF (${cfg.why ?? 'config.json autoWork.enabled=false'}): this is the plan it WOULD run when switched on.`] : []),
    `Sessions at once: ${maxText(max)} (config.json autoWork.parallel).${freeGb == null ? '' : ` Free memory now: ${freeGb.toFixed(1)} GB (a 2nd or later session starts only with ${cfg.minFreeGb ?? DEFAULTS.minFreeGb} GB free).`}`,
    `Final cards, never worked on: ${(cfg.finalCards ?? []).join(', ') || '(none)'}`,
    `Page limit (W3b G3, config autoWork.pageLimit): ${limitSet(limitOf(cfg)) ? `${limitOf(cfg).minutes ?? '-'} minutes, ${limitOf(cfg).tokens ?? '-'} AI tokens per page${limitOf(cfg).from != null ? `, counted from ${new Date(limitOf(cfg).from).toISOString().slice(0, 16)} UTC (the old way does not count; old lines past it = OLD LINE, blocked until W7)` : ''}` : 'NOT DECIDED by the owner yet (no limit used)'}`,
    ...(claims.holdWhy?.() ? [`HOLD: ${claims.holdWhy()}`] : [])];
  out.push(`Running now: ${busySlots}`);
  for (const r of running) out.push(`  - session of worker ${r.pid}: card ${r.card ?? '-'} ${r.page ? `page ${r.page}` : 'whole site'}: ${short(r.line ?? '', 110)}`);
  if (oldWorker) {
    out.push(`  - worker pid ${lockPid} holds data/trello-sync/auto-work.lock and runs the OLD one-line-at-a-time code`,
      '    (no session lock files). A new start exits while it runs; the parallel worker starts with the next start after it ends.');
  } else if (lockPid) out.push(`  (worker pid ${lockPid} runs: it fills free slots by itself every minute)`);
  out.push(`WOULD START IN PARALLEL (${plan.start.length} of ${Number.isFinite(free) ? free : 'any number of'} free slot${free === 1 ? '' : 's'}${Number.isFinite(free) ? '' : '; the PC room check decides, one new session a minute'}):`);
  if (!plan.start.length) out.push('  (nothing)');
  plan.start.forEach((l, i) => out.push(`  ${i + 1}. inbox line ${l.index + 1} | card ${l.card ?? '-'} | ${kindOf(l)} | ${l.claimed ? 'TAKE OVER (claim quiet 90+ min)' : 'new'} | model ${modelFor(l, cfg)} (${jobKind(l.text)})`,
    `     ${short(l.text.replace(/ -- claimed by .*$/, ''))}`));
  out.push(`WAITING (${plan.waiting.length}):`);
  for (const w of plan.waiting) out.push(`  - inbox line ${w.line.index + 1} | card ${w.line.card ?? '-'} | ${kindOf(w.line)} | ${w.why}`, `     ${short(w.line.text, 110)}`);
  // The alarm as it stands NOW: open work with nothing running or starting gets ONE card comment after alarmMinutes.
  const stall = stallOf({ plan, running: [...running, ...(oldWorker ? [{}] : [])] });
  out.push(stall.stalled && !plan.start.length
    ? `ALARM: open work, nothing running. After ${cfg.alarmMinutes ?? DEFAULTS.alarmMinutes} min ONE comment on card ${alarmCard(lines, cfg)}: ${stall.reason}`
    : `Alarm: none (${plan.start.length ? 'the lines above would start' : stall.open ? 'something runs' : 'no open work'}).`);
  return out.join('\n');
}

const freeGbNow = () => os.freemem() / 1024 ** 3;
/** True while config autoWork.pausedUntil (an ISO time) is in the future. */
export const pausedNow = (cfg, now = Date.now()) => Boolean(cfg?.pausedUntil) && Date.parse(cfg.pausedUntil) > now;
/** The PC's CPU use in % over one second (Windows has no load average). */
export async function cpuNow(ms = 1000) {
  const snap = () => os.cpus().reduce((a, c) => { const t = c.times; a.idle += t.idle; a.all += t.user + t.nice + t.sys + t.idle + t.irq; return a; }, { idle: 0, all: 0 });
  const a = snap(); await new Promise((r) => setTimeout(r, ms)); const b = snap();
  return b.all > a.all ? Math.round(100 * (1 - (b.idle - a.idle) / (b.all - a.all))) : 0;
}
/**
 * ADAPTIVE (owner, 1 Dec 2026: "if we have free PC and RAM we can also expand the tasks"): up to cfg.parallel sessions,
 * but a 2nd or later one starts only while the PC has room: cfg.minFreeGb free memory AND CPU under cfg.maxCpu %.
 * Returns '' when it may start, else why not.
 */
export function roomFor({ running, freeGb, cpu, cfg }) {
  if (!running) return '';
  const minGb = cfg.minFreeGb ?? DEFAULTS.minFreeGb; const maxCpu = cfg.maxCpu ?? DEFAULTS.maxCpu;
  if (freeGb < minGb) return `only ${freeGb.toFixed(1)} GB free (needs ${minGb})`;
  if (cpu != null && cpu >= maxCpu) return `CPU ${cpu}% (needs under ${maxCpu}%)`;
  return '';
}

/** The command of the worker's FRESH START after its code changed (pure). 14 Dec 2026: the worker exited and the next
 *  Trello sync started the new code, up to 30 min later (07:31-08:00 PKT nothing ran although the Case Studies review
 *  was free); several chats change its 96 files every day. Now it starts itself again, once, after FRESH_WAIT_S (a chat
 *  may still be saving files); a fresh start that finds the code changed again exits (the sync starts it: no loop). */
export const FRESH_WAIT_S = 60;
export const freshStartArgs = (owner) => [fileURLToPath(import.meta.url), ...(owner ? ['--owner-comments'] : []), '--fresh'];
function startFresh(owner, fresh) {
  if (fresh) { console.log(`${stamp()} CODE CHANGED again: the next Trello sync run starts the fresh code`); return; }
  if (lockHeldByLive(freshLockOf(owner ? REPLY_LOCK : LOCK))) { console.log(`${stamp()} CODE CHANGED: a fresh worker is already starting (no 2nd one)`); return; }
  console.log(`${stamp()} CODE CHANGED: this worker exits and starts the fresh code in ${FRESH_WAIT_S} s`);
  try { spawn(process.execPath, freshStartArgs(owner), { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch (e) { console.error(`fresh start failed: ${e.message} (the next Trello sync starts it)`); }
}

async function main() {
  const argv = process.argv.slice(2);
  const fresh = argv.includes('--fresh');
  // 18 Dec 2026: only ONE fresh worker at a time (a 2nd one exits at once); it holds its lock until it holds the worker lock
  const freshLock = freshLockOf(argv.includes('--owner-comments') ? REPLY_LOCK : LOCK);
  if (fresh) {
    if (!lockFileTake(freshLock)) { console.log(`${stamp()} another fresh worker is already starting: this one exits`); return; }
    process.on('exit', () => releaseLock(freshLock));
    await new Promise((ok) => setTimeout(ok, FRESH_WAIT_S * 1000)); // the files a chat saves settle first
  }
  const startPrint = codeFingerprint(); // the code this worker runs; a change -> finish the running sessions and exit
  const dry = argv.includes('--dry');
  const owner = argv.includes('--owner-comments');
  // --inbox <file>: a SAMPLE inbox for the dry plan (tool fix phase 7). Never for a live run: the real inbox only.
  const inboxFile = argv.includes('--inbox') ? path.resolve(argv[argv.indexOf('--inbox') + 1] ?? '') : INBOX;
  if (inboxFile !== INBOX && !dry) { console.error('auto-work: --inbox is only for --dry (a live run reads the real inbox only)'); process.exitCode = 1; return; }
  const lock = owner ? REPLY_LOCK : LOCK;
  const cfg = readConfig();
  const lines = () => parseInbox(fs.readFileSync(inboxFile, 'utf8'));
  const pick = () => (owner ? pickNext(lines(), { ownerComments: true })
    : pickNext(lines(), { claims: liveClaimFacts(), finalCards: cfg.finalCards, oneSite: cfg.oneSite, siteOrder: cfg.siteOrder, pageBatch: cfg.pageBatch, pageOrder: cfg.pageOrder?.[focusCard(lines(), cfg) ?? ''] ?? [] }));
  // The dry plan works also while the worker is OFF (tool fix phase 7: the plan must be checkable before it is turned on).
  if (dry) {
    if (!fs.existsSync(inboxFile)) { console.log(`no inbox at ${inboxFile}`); return; }
    if (owner) { const next = pick(); console.log(next ? `would start: ${next.text}` : 'nothing to do'); return; }
    let lockPid = null;
    try { const l = JSON.parse(fs.readFileSync(LOCK, 'utf8')); if (l.pid && alive(l.pid)) lockPid = l.pid; } catch { /* no lock */ }
    if (inboxFile !== INBOX) console.log(`SAMPLE INBOX: ${inboxFile} (the real inbox is not read)`);
    // a SAMPLE inbox shows the planning only: the live hold (G4), quick full test (G5) and page limits (G3) are the
    // state of the real tool, so they are left out there (said in one line)
    const live = liveClaimFacts(cfg);
    const claims = inboxFile === INBOX ? live : { ...live, holdWhy: undefined, testWhy: undefined, limitWhy: undefined };
    if (inboxFile !== INBOX) console.log('(sample: the live hold, quick full test and page limits are not applied)');
    console.log(dryReport({ lines: lines(), cfg, claims, running: inboxFile === INBOX ? readRunning() : [], lockPid: inboxFile === INBOX ? lockPid : null, freeGb: freeGbNow() }));
    return;
  }
  if (!cfg.enabled) { console.log(`auto-work is switched off (${cfg.why ?? 'config.json autoWork.enabled=false'})`); return; }
  // 2 Dec 2026: the Claude plan's WEEKLY LIMIT was reached (helpers stopped with HTTP 429). Until config autoWork.pausedUntil
  // no session is started (it would fail at once and mark lines as stopped); after that time the worker goes on by itself.
  if (pausedNow(cfg)) { console.log(`auto-work paused until ${cfg.pausedUntil} (${cfg.pauseWhy ?? 'usage limit'})`); return; }
  if (!fs.existsSync(INBOX)) return;
  if (!owner) queueTick(lines(), cfg); // the check queue gets its requests even when nothing can start now
  // A comment that came in just while this worker was ending (its new start found the lock) is taken here.
  while (pick()) {
    if (codeFingerprint() !== startPrint) { startFresh(owner, fresh); return; }
    if (!takeLock(lock)) { console.log('another auto-work runs'); return; }
    if (fresh) releaseLock(freshLock); // it holds the worker lock now: a later code change may start the next fresh one
    let end = 'done';
    try { end = await dispatch({ cfg, owner, lines, startPrint, lock }); } finally { releaseLock(lock); }
    if (end === 'code-changed') { if (!handedOff || !lockHeldByLive(lock)) startFresh(owner, false); return; } // it ran sessions: always one fresh start
  }
}

/**
 * Runs up to cfg.parallel sessions at once (the reply worker: one). Every minute, and whenever a session ends, the
 * inbox is read again and free slots are filled (new lines, CONTINUE parts, take-overs). A 2nd or later session
 * starts only while the PC has cfg.minFreeGb free memory.
 */
/** The settings for ONE round of the worker loop (owner 15 Dec 2026: he paired orla + Northwind and lowered minFreeGb,
 *  but the running worker kept the settings it read at its start, so orla did not start). Read again every round;
 *  a config that cannot be read keeps the settings of the start (the final-cards guard is never lost). */
export function roundConfig(startCfg, read = readConfig) {
  const now = read();
  return now.enabled === false && now.why ? startCfg : now;
}

/** SHARED BROWSER HEALTH (16 Dec 2026: a hung 9555 stopped 3 orla fix rounds): one real connect per minute, in the
 *  background; two hung in a row = the safe restart (squarespace/browser-health.mjs). Never blocks the loop. */
let healthBusy = false;
function browserHealthTick() {
  if (healthBusy) return; healthBusy = true;
  import('../squarespace/browser-health.mjs').then((m) => m.healthTick()).then((r) => { if (r !== 'ok' && r !== 'down') console.log(`${stamp()} shared browser: ${r}`); })
    .catch(() => { /* the next minute */ }).finally(() => { healthBusy = false; });
}

/** The check queue's tick (plan A): a request for each queue card's review that waits only for its check; runners start. */
export function queueTick(all, cfg, { claims = liveClaimFacts(cfg), ensure = ensureChecks } = {}) {
  try {
    if (!cfg?.checkQueue) return [];
    const final = new Set(cfg.finalCards ?? []);
    const bare = { ...claims, checkWhy: () => null };
    return ensure(all, { cfg, reviewReady: (l) => blockReason(l, all, bare, final) == null });
  } catch (e) { console.error(`check queue tick failed: ${e.message}`); return []; }
}

async function dispatch({ cfg: startCfg, owner, lines, startPrint = codeFingerprint(), lock = LOCK }) {
  fs.mkdirSync(LOGS, { recursive: true });
  readRunning(); // clears lock files of a worker that is gone
  // 13 Dec 2026 (owner: the chat is slow): the reply worker answers up to cfg.replyParallel (default 2) comments at once
  const running = new Map();
  let memoNote = '';
  let codeChanged = false;
  let lastRunning = 0;
  for (;;) {
    const cfg = roundConfig(startCfg); // queue (siteOrder), parallel, minFreeGb: as the owner set them NOW
    const max = owner ? Math.max(1, Number(cfg.replyParallel) || 2) : sessionsMax(cfg);
    await refreshOwnerEditorHosts();
    // Its own code changed (auto-work.mjs or a file it imports): no new session; the running ones finish (never killed).
    if (!codeChanged && codeFingerprint() !== startPrint) {
      codeChanged = true;
      console.log(`${stamp()} CODE CHANGED: no new session here; the fresh worker starts NOW and takes the free slots; ${running.size} running session(s) of this worker finish here`);
      if (running.size && !handedOff) { handedOff = true; releaseLock(lock); startFresh(owner, false); }
    }
    // 16 Dec 2026 (orla): the fresh worker found nothing to start (the reviews were this worker's) and exited; when one
    // of this handed-off worker's sessions ends, its end wrote the next step: with no live worker, one starts NOW (not at
    // the next sync, up to 30 min later)
    if (handedOff && running.size < lastRunning && !lockHeldByLive(lock)) startFresh(owner, false);
    lastRunning = running.size;
    if (!owner) { queueTick(lines(), cfg); browserHealthTick(); }
    const others = owner ? 0 : otherSessions(readRunning());
    const slots = startsThisRound(slotsFree({ running: running.size, max, codeChanged, others }), max);
    if (slots > 0) {
      const batch = owner ? [pickNext(lines(), { ownerComments: true })].filter(Boolean) // one per round; a started line is claimed, so the next round takes the next comment
        : pickBatch(lines(), { claims: liveClaimFacts(), finalCards: cfg.finalCards, max: slots, oneSite: cfg.oneSite, siteOrder: cfg.siteOrder, pageBatch: cfg.pageBatch, pageOrder: cfg.pageOrder?.[focusCard(lines(), cfg) ?? ''] ?? [] });
      for (const line of batch) {
        const why = running.size + others ? roomFor({ running: running.size + others, freeGb: freeGbNow(), cpu: await cpuNow(), cfg }) : '';
        if (why) {
          const note = `${why}: no new session until the PC has room (${running.size} running)`;
          if (note !== memoNote) { console.log(`${stamp()} ${note}`); memoNote = note; }
          break;
        }
        const id = Symbol(line.text);
        running.set(id, runLine(line, cfg, owner)
          .catch((e) => console.error(`auto-work session failed: ${e.message}`))
          .finally(() => running.delete(id)));
      }
    }
    if (!running.size) {
      if (owner || codeChanged) break;
      // THE ALARM: open work but nothing runs. The worker watches every minute (a line that becomes free starts at
      // once); after cfg.alarmMinutes ONE card comment says why, then it exits. No open work: it exits at once.
      let tick = { done: true };
      try { tick = alarmTick({ cfg }); } catch (e) { console.error(`alarm check failed: ${e.message}`); }
      if (!tick.stalled || tick.done) break;
    }
    let timer;
    await Promise.race([...running.values(), new Promise((ok) => { timer = setTimeout(ok, owner ? 5e3 : 60e3); })]);
    clearTimeout(timer);
  }
  return codeChanged ? 'code-changed' : 'done';
}

/** One session for one line: claim, its own lock file and log, the session, then the result on the line and card. */
/** The check-queue mode of a line (plan A, owner 16 Dec 2026), or null: page lines of a queue card. A review gets the
 *  fresh check to read; a fix round is told the queue checks after it; both sessions get CHECK_QUEUE_ONLY (the two
 *  measuring tools refuse in them). A review whose check the queue gave up on measures itself (never a dead end). */
export function queueMode(line, cfg, owner, { state = checkState } = {}) {
  if (owner || !line?.card || !line.page || !queueOn(cfg, line.card)) return null;
  if (line.job === 'review') {
    const st = state(line.card, line.page);
    const review = { fresh: st.fresh, check: st.result?.startedAt ?? null, lastSave: st.lastSave?.at ?? null };
    return { note: reviewCheckNote(st), env: st.fresh ? { CHECK_QUEUE_ONLY: line.card } : null, review, log: st.fresh ? `review reads the check of ${review.check} (last save ${review.lastSave ?? 'none'})` : `no fresh check (${st.why}): the review measures itself` };
  }
  if (line.job === 'build') return { note: BUILD_QUEUE_NOTE, env: { CHECK_QUEUE_ONLY: line.card }, log: 'fix round: the queue runs the full checks after it' };
  return null;
}

async function runLine(line, cfg, owner) {
  let logFile = path.join(LOGS, `${stamp().replace(/[:T]/g, '-')}-${line.card ?? 'line'}${line.page ? `-${line.page}` : ''}.log`);
  if (fs.existsSync(logFile)) logFile = logFile.replace(/\.log$/, `-${Date.now() % 100000}.log`);
  const rel = path.relative(ROOT, logFile).replace(/\\/g, '/');
  const from = line.page ? `pages/finish/${line.page}-progress.md and its last finish report` : 'PROGRESS.md';
  const taken = line.claimed ? ` (TAKEN OVER: the session that claimed this line stopped - its work was quiet 90+ min; continue from ${from})` : '';
  // 18 Dec 2026: the claim is ATOMIC (one lock file per line); changeLine re-reads the inbox, so a line another worker
  // claimed meanwhile is not found and nothing starts
  const claim = claimLine(line.raw);
  if (!claim) { console.log(`${stamp()} another worker claims this line now; not started twice: ${short(line.text, 100)}`); return; }
  if (!changeLine(line, `-- claimed by auto-work ${stamp()} (log ${rel})${taken}`)) { releaseLock(claim); return; }
  fs.mkdirSync(RUNNING, { recursive: true });
  const lockFile = path.join(RUNNING, `${line.card ?? 'line'}-${line.page ?? 'site'}-${Date.now()}.json`);
  const lockInfo = { pid: process.pid, kind: owner ? 'reply' : 'work', card: line.card, page: line.page, line: line.text.slice(0, 300), log: rel, at: new Date().toISOString() };
  fs.writeFileSync(lockFile, JSON.stringify(lockInfo));
  try {
    cardComment(line.card, owner ? 'Got your comment. Claude is reading it and answers here in a few minutes.'
      : `Started automatically${line.page ? ` (page ${line.page})` : ''}: ${line.text.replace(/\s*\(times UTC\).*$/, '')}`);
    // CHECK QUEUE (plan A, owner 16 Dec 2026): a page line of a queue card never runs the full checks itself
    const qm = queueMode(line, cfg, owner);
    const prompt = promptFor(line, { final: !!line.card && (cfg.finalCards ?? []).includes(line.card), parallel: owner ? 1 : cfg.parallel, queue: qm?.note });
    if (qm) { try { fs.appendFileSync(logFile, `CHECK QUEUE: ${qm.log}\n`); } catch { /* only a note */ } if (qm.review) queueEvent({ kind: 'review-start', id: line.card, page: line.page, check: qm.review.check, lastSave: qm.review.lastSave, fresh: qm.review.fresh, log: rel }); }
    const onChild = (child) => { try { fs.writeFileSync(lockFile, JSON.stringify({ ...lockInfo, child })); } catch { /* only a note */ } };
    // W3b G3: the page's use before this session (its hard limit counts this session on top, live)
    const lim = limitOf(cfg, budgetTypeOf(line.text)); // W6 (14 Dec: a review has its own budget): the limit of this job type (per page or per card)
    let limitCheck = null;
    if (!owner && line.card && (line.page || lim.per === 'card') && limitSet(lim)) {
      const page = lim.per === 'card' ? null : line.page;
      const prior = pageUse({ card: line.card, page, type: lim.type, ...records(), since: laterOf(okLimitSince(cardComments(line.card), budgetName(lim, line.page)), lim.per === 'card' ? lineBudgetSince(line.text) : lineSince(line.text)) });
      limitCheck = ({ elapsedMin, liveTokens }) => liveOver({ prior, elapsedMin, liveTokens, lim });
    }
    // 16 Dec 2026 (owner, point 2): the job's own method rows, made fresh from CURRENT-METHODS.md + the rule ledger
    try { (await import('./job-reading.mjs')).writeReading(budgetTypeOf(line.text)); } catch (e) { try { fs.appendFileSync(logFile, `METHOD ROWS NOT MADE: ${e.message} (the whole list stays)\n`); } catch { /* only a note */ } }
    const { code, stopped } = await runSession(line, runConfig(cfg, owner, line), logFile, { prompt, onChild, limitCheck, env: qm?.env ?? null });
    const use = usageOf(fs.readFileSync(logFile, 'utf8'));
    const csv = path.join(LOGS, 'usage.csv');
    if (!fs.existsSync(csv)) fs.writeFileSync(csv, 'finished,card,model,exit,cost_usd,turns,minutes,error,log\n');
    fs.appendFileSync(csv, `${new Date().toISOString()},${line.card ?? ''},${modelFor(line, cfg)},${code},${use?.cost ?? ''},${use?.turns ?? ''},${use ? Math.round(use.ms / 60000) : ''},${use?.error ?? ''},${rel}\n`);
    // PER-PAGE RECORD (tool fix phase 7): rounds, minutes and usage of each page, by script (no AI):
    // data/clients/<id>/pages/metrics.json. A child process, so it always runs its newest code.
    if (line.card && line.page) {
      try { spawn(process.execPath, [path.join(ROOT, 'scripts', 'page-metrics.mjs'), line.card], { cwd: ROOT, stdio: 'ignore', windowsHide: true }); } catch { /* only a record */ }
    }
    // 16 Dec 2026 (owner, point 3): the notes this job wrote on its line are made short; the full notes go to the page's
    // progress file (the tool reads marks only; a long old note stopped 3 Northwind reviews)
    if (!owner) { try { const { tidyJobLine } = await import('./line-notes.mjs'); const tidied = tidyJobLine(fs.readFileSync(INBOX, 'utf8'), line.text, { card: line.card, page: line.page }); if (tidied != null) { fs.writeFileSync(`${INBOX}.tmp`, tidied); fs.renameSync(`${INBOX}.tmp`, INBOX); } } catch { /* the line stays as it is */ } }
    const after = parseInbox(fs.readFileSync(INBOX, 'utf8')).find((l) => l.text.startsWith(line.text));
    let last = ''; try { const buf = fs.readFileSync(logFile); last = lastWords(buf.subarray(Math.max(0, buf.length - 400000)).toString('utf8')); } catch { /* no log */ }
    const next = !owner && after?.open && !handedOver(after.text) ? continuationLine(after.text, stopped, { max: cfg.maxParts ?? 5, rel, last }) : null;
    if (next) {
      // Time cap only: close this part and queue the next one; the dispatcher picks it up at once.
      const text = fs.readFileSync(INBOX, 'utf8');
      const closed = withLine(text, after.raw, `${after.raw.replace(/^- \[ \]/, '- [x]')} -- auto-work part stopped at the time cap; continued in a CONTINUE line`);
      if (closed !== null) {
        fs.writeFileSync(`${INBOX}.tmp`, `${closed}${closed.endsWith('\n') ? '' : '\n'}- [ ] ${next}\n`);
        fs.renameSync(`${INBOX}.tmp`, INBOX);
        cardComment(line.card, `Long job: part ${/\(part (\d+)/.exec(next)?.[1]} continues automatically (the last part reached the ${cfg.maxHours} h time cap while still working).`);
        return;
      }
    }
    if (!owner && after?.open && !handedOver(after.text) && /^fresh start:/.test(stopped ?? '')) {
      const again = freshLine(after.text, { rel, last });
      const closed = again ? withLine(fs.readFileSync(INBOX, 'utf8'), after.raw, `${after.raw.replace(/^- \[ \]/, '- [x]')} -- auto-work handed over to a fresh session (long context, saves AI); continued in a CONTINUE line`) : null;
      if (closed !== null && closed !== undefined) {
        fs.writeFileSync(`${INBOX}.tmp`, `${closed}${closed.endsWith('\n') ? '' : '\n'}- [ ] ${again}\n`);
        fs.renameSync(`${INBOX}.tmp`, INBOX);
        return;
      }
    }
    if (after?.open && !handedOver(after.text) && /^over the page limit/.test(stopped ?? '')) {
      // owner 13 Dec 2026: it goes on by itself with a new budget (at most LIMIT_RESTARTS times per job)
      const again = limitRestartLine(after.text, { rel, max: cfg.pageLimit?.autoRestarts ?? LIMIT_RESTARTS, last });
      const text = again ? fs.readFileSync(INBOX, 'utf8') : null;
      const closed = again ? withLine(text, after.raw, `${after.raw.replace(/^- \[ \]/, '- [x]')} -- auto-work stopped at the AI limit (${stopped.replace(/^over the page limit: /, '')}); restarted by itself in a CONTINUE line`) : null;
      if (closed !== null) {
        fs.writeFileSync(`${INBOX}.tmp`, `${closed}${closed.endsWith('\n') ? '' : '\n'}- [ ] ${again}\n`);
        fs.renameSync(`${INBOX}.tmp`, INBOX);
        return;
      }
      // W3b G3: past the hard limit: the line ends, ONE card comment + a question; it never continues by itself
      changeLine(after, `-- auto-work STOPPED: ${stopped}; NOT started again by itself`);
      tellLimit(line.card, budgetName(lim, line.page), stopped.replace(/^over the page limit: /, ''), { comment: cardComment });
      return;
    }
    if (after?.open && !handedOver(after.text) && (!stopped || /^no new step/.test(stopped))) { // (stuck, or a session that ended itself while it waited)
      let tail = ''; try { const buf = fs.readFileSync(logFile); tail = buf.subarray(Math.max(0, buf.length - 400000)).toString('utf8'); } catch { /* no log */ }
      const tab = waitedForOwnerTab(tail);
      const again = tab ? ownerTabLine(after.text, { rel }) : /while it waited for its own background job/.test(stopped ?? '') ? waitRestartLine(after.text, { rel }) : null;
      const closed = again ? withLine(fs.readFileSync(INBOX, 'utf8'), after.raw, `${after.raw.replace(/^- \[ \]/, '- [x]')} -- auto-work ${stopped ? 'stopped' : 'ended'} ${tab ? "while it only waited for the owner's /config tab; goes on by itself in a CONTINUE line once that tab is closed" : 'while it waited for its own background job; goes on by itself in a CONTINUE line'}`) : null;
      if (closed !== null && closed !== undefined) {
        fs.writeFileSync(`${INBOX}.tmp`, `${closed}${closed.endsWith('\n') ? '' : '\n'}- [ ] ${again}\n`);
        fs.renameSync(`${INBOX}.tmp`, INBOX);
        return;
      }
    }
    if (!owner && !stopped && code !== 0 && after?.open && !handedOver(after.text)) {
      // AN OUTAGE IS NOT A DEAD END (15 Dec 2026): the account limit / no internet -> a waiting CONTINUE line
      let tail = ''; try { const buf = fs.readFileSync(logFile); tail = buf.subarray(Math.max(0, buf.length - 400000)).toString('utf8'); } catch { /* no log */ }
      const o = outageOf(tail);
      const again = o ? outageLine(after.text, { ...o, rel, last }) : null;
      const closed = again ? withLine(fs.readFileSync(INBOX, 'utf8'), after.raw, `${after.raw.replace(/^- \[ \]/, '- [x]')} -- (${o.kind}, not a fault) restarted by itself in a CONTINUE line`) : null;
      if (closed !== null && closed !== undefined) {
        fs.writeFileSync(`${INBOX}.tmp`, `${closed}${closed.endsWith('\n') ? '' : '\n'}- [ ] ${again}\n`);
        fs.renameSync(`${INBOX}.tmp`, INBOX);
        return;
      }
    }
    if (!owner && after?.open && !handedOver(after.text) && !staysStopped(stopped) && !isPatchCommitLine(after.text)) {
      // NO DEAD ENDS (owner 16 Dec 2026): any other stop goes on by itself, at most RETRIES times
      const again = retryLine(after.text, { why: stopped ? `was stopped: ${stopped}` : `ended without finishing (exit ${code})`, rel, last });
      const closed = again ? withLine(fs.readFileSync(INBOX, 'utf8'), after.raw, `${after.raw.replace(/^- \[ \]/, '- [x]')} -- auto-work ${stopped ? `stopped: ${stopped}` : `ended without finishing (exit ${code})`}; restarted by itself in a CONTINUE line`) : null;
      if (closed !== null && closed !== undefined) {
        fs.writeFileSync(`${INBOX}.tmp`, `${closed}${closed.endsWith('\n') ? '' : '\n'}- [ ] ${again}\n`);
        fs.renameSync(`${INBOX}.tmp`, INBOX);
        return;
      }
    }
    if (after?.open && !handedOver(after.text)) {
      const why = stopped ? `STOPPED: ${stopped}` : `ended without finishing (exit ${code})`;
      changeLine(after, `-- auto-work ${why}; NOT started again by itself`);
      cardComment(line.card, `NEEDS A LOOK: the automatic worker ${why}${line.page ? ` (page ${line.page})` : ''} (log ${rel}). It was not started again, so no hours are lost; a chat continues from the log.`);
      fs.appendFileSync(path.join(ROOT, 'knowledge', 'QUESTIONS-FOR-OWNER.md'), `\n- (${stamp()} UTC, automatic worker) card ${line.card}${line.page ? ` page ${line.page}` : ''}: ${why}. Log: ${rel}. DEFAULT: the next chat reads the log and finishes the job.\n`);
      // A page builder that ended itself (exit 0) goes on at once as its next part (see reviveTimeCapLines).
      if (!owner && line.page && line.job === 'build' && !stopped && code === 0) {
        const revived = reviveTimeCapLines(fs.readFileSync(INBOX, 'utf8'), { max: cfg.maxParts ?? 5 });
        if (revived) { fs.writeFileSync(`${INBOX}.tmp`, revived); fs.renameSync(`${INBOX}.tmp`, INBOX); }
      }
    }
    // a page's review that waited for this build goes on now (16 Dec 2026, reviveReadyReviews)
    if (!owner && line.page && line.job === 'build') {
      try { const back = reviveReadyReviews(fs.readFileSync(INBOX, 'utf8')); if (back) { fs.writeFileSync(`${INBOX}.tmp`, back); fs.renameSync(`${INBOX}.tmp`, INBOX); } } catch { /* the sync does it next */ }
    }
  } finally {
    try { fs.rmSync(lockFile, { force: true }); } catch { /* gone */ }
    releaseLock(claim); // the inbox line carries the claim now
    // 16 Dec 2026 (owner "okay do that", point 1): every job saves ITS OWN uncommitted tool changes as a patch, which
    // scripts/commit-ready.mjs commits after npm test (no AI); a site of the front of the queue with nothing open gets
    // its next step (nextStepLines). Never stops the worker.
    try {
      const { saveOwn } = await import("./own-changes.mjs");
      const r = await saveOwn(fs.readFileSync(logFile, "utf8"), path.basename(logFile, ".log"), { msg: `Tool changes of the job: ${String(line.text).slice(0, 140)}` });
      if (r.saved) spawn(process.execPath, [path.join(ROOT, "scripts", "commit-ready.mjs")], { cwd: ROOT, detached: true, stdio: "ignore", windowsHide: true }).unref();
    } catch (e) { try { fs.appendFileSync(logFile, `\nOWN CHANGES NOT SAVED: ${e.message}\n`); } catch { /* only a note */ } }
    if (!owner) {
      try {
        const c = readConfig(); const cur = fs.readFileSync(INBOX, "utf8");
        const add = nextStepLines(parseInbox(cur), { cards: [].concat((c.siteOrder ?? [])[0] ?? []), final: c.finalCards ?? [], pageState: (id) => pageStateOf(path.join(ROOT, "data", "clients", id)) });
        if (add.length) { fs.writeFileSync(`${INBOX}.tmp`, `${cur}${cur.endsWith("\n") ? "" : "\n"}${add.map((l) => `- [ ] ${l}`).join("\n")}\n`); fs.renameSync(`${INBOX}.tmp`, INBOX); }
      } catch { /* the sync does it next */ }
    }
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'auto-work.mjs') {
  main().catch((e) => { console.error('auto-work failed:', e.message); process.exitCode = 1; });
}
