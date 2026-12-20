// RULE SWITCHES (work order 3 W3b G1, owner 3 Dec 2026): "List all environment switches that turn a rule off
// (QUICK_FORCE, OLD_METHOD_ALLOWED, SQSP_ALLOW_SECOND_SESSION and the others). Remove each, or make it need my board
// comment starting with "OK"." (archive/owner-rules/feedback-build-method-3dec.md G1).
//
// Every environment name and every command-line flag the tool reads is in ONE of these lists. test/rule-switches.test.js
// reads every tool file: a name that is in no list fails the test (a new switch must be put in a list first), and a
// REMOVED name may not be read anywhere any more.
//   REMOVED  - the switch turned a rule off; it is gone, the rule is always on.
//   NEEDS_OK - the switch turns a rule off ONCE; it works only with the owner's board comment "OK SWITCH <NAME>" on the
//              card of the site, written in the last 24 hours (useSwitch below). Without it the run STOPS.
//   NOT_RULE - a setting that turns no rule off (a target, a timing, a debug print, a test path ...).
//   node squarespace/rule-switches.mjs        the list, for the owner
//   node squarespace/rule-switches.mjs close <NAME> <clientId>   close the open "OK SWITCH <NAME>" of that card now
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardComments, okComment, boardComment, normName } from './approvals.mjs';

/** Switches that turned a rule off and are gone (W3b G1, 3 Dec 2026). name -> what it used to turn off. */
export const REMOVED = {
  OLD_METHOD_ALLOWED: 'the old slow editor method (owner 28 Nov: switched off)',
  PHONE_OLD: 'the old drag-and-spread phone method',
  FAST_OFF: 'the page-data methods (forced the editor)',
  BLOCKS_KEYS: 'page-data blocks (forced the editor)', SETTINGS_KEYS: 'page-data settings (forced the editor)',
  PHONE_KEYS: 'page-data phone layout (forced the editor)', PLACE_KEYS: 'page-data places (forced the editor)',
  CSS_KEYS: 'the CSS save by data (forced the editor)', STYLES_KEYS: 'site styles by data (forced the editor)',
  BLOCKS_DATA: '=0: page-data blocks', SETTINGS_DATA: '=0: page-data settings', PHONE_DATA: '=0: page-data phone layout',
  BUILD_PLACE_BY_DATA: '=0: places by page data', CSS_DATA: '=0: the CSS save by data', STYLES_DATA: '=0: site styles by data',
  SQSP_ALLOW_SECOND_SESSION: 'the guard against a second editor session on a site while a build saves',
  SQSP_OWN_BROWSER: 'the shared signed-in browser (one system)',
  SITE_DATA_ALLOW_EDITOR: 'the refusal to write site styles while an editor tab of the site is open',
  DRAG_PLACE: 'places by page data (the old drag)',
  ALLOW_PARALLEL_ON_SITE: 'one writer per site',
  OLD_NEW_SITE: 'a new site in the shared browser (the old separate Chrome)',
  TAB_WATCHDOG: '=0: the safety net that closes leftover editor tabs',
  CLIENT_INPUT_READ: 'the stop on new client input after the design approval (design.inputReadAt on the card stays the way)',
  ONE_HEAVY_JOB: '=0: one heavy job on the PC at a time',
  '--old-auto-approve': 'no-wait-approve.mjs approving a design for the owner',
};

/** Switches that turn a rule off once, only with the owner's board comment "OK SWITCH <NAME>" (24 hours). */
export const NEEDS_OK = {
  SQSP_OLD: 'scripts/worker-hooks/no-archive.mjs: "1" lets a worker session read archive/ and D:\\Archive (the explicit OLD switch, plan step 10, 15 Dec 2026); the worker never sets it',
  QUICK_FORCE: 'save a job although its try shows new faults / the CSS trial does not match (quick-queue.sh QUICK_FORCE=1 = quick.mjs --force; both need "OK SWITCH QUICK_FORCE")',
  HALF_BUILT_OK: 'build-design.js: build a page again that a failed run may have left half-built',
  DUPLICATE_OK: 'duplicate guard: add blocks to a section that holds blocks the build did not record',
  SQSP_NATIVE_WAIVER: 'a code part where the map has no native way: needs "OK WAIVER <map row>" (sqsp-map.mjs waiverOk, W2)',
};

/** Settings that turn no rule off. name -> what it is. */
export const NOT_RULE = {
  FIT_SHORT_TEXTS: 'build-from-layout.mjs: "0" skips the short-text / button-gap fit after a build (a speed switch for tests; the gate still measures)',
  GRID_FIT_PASSES: 'grid-design.mjs: how many fit passes (default 3; "0" = the measured place only, a trial to see what the passes changed); the gate still measures the result',
  FIX_LADDERS: 'build-from-layout.mjs: "0" skips the fix ladders (card space, empty gaps, centring) after a build (a speed switch for tests; the gate still measures)',
  PF_DEBUG: 'scripts/phone-fit.mjs: prints the blocks of one section (debug print)',
  SQSP_CHAT: 'the name of a chat for the page claim (squarespace/page-claim.mjs; one chat per page at a time): turns no rule off', CLAUDE_CODE_SESSION_ID: 'the Claude Code id of a chat (page-claim.mjs: who holds a page); turns no rule off',
  SQSP_HELPER: 'the name of a helper chat (only with the owner\'s OK): NOTED in the list stamp and the build record, the gate warns; turns no rule off (work order 6)',
  SQSP_SHARED_CDP: 'the shared browser address', SQSP_SITE_URL: 'the site a write is allowed on (a guard, not a switch)',
  SQSP_SITE_KIND: 'practice / created site', SQSP_CLIENT_ID: 'the card for tool comments', SQSP_PAGE: 'the page of a step',
  SQSP_LINKS: 'link map of a build', SQSP_TABS: 'tabs at a time (old code-page builder)', LOCK_SCOPE: 'the lock of one page (set by the page runner)',
  EXACT_PLAN: 'measured plans (the base build default)', FORM_FIT: 'base build: fit a card to the built form (a plan mode)',
  FORM_REMEASURE: 'measure the form again', SQSP_KEEP_STRAYS: 'keep stray lines (removes LESS)', FINISH_NO_RETRY: 'no second try of a gate step (FEWER tries)',
  FINISH_TEST_SIGNED_IN: 'test only: read a page signed in', FINISH_URL_ID: 'the page address of a section finish',
  SQSP_NO_KEYS: 'no keyboard placing', SQSP_REAL_KEYS: 'real key presses', SHOW: 'a visible browser', SHOW_BLOCKED: 'print blocked requests',
  SHARED_HEADED: 'a visible shared browser', SITE_PASSWORD: 'the visitor preview password', QUICK_SHOT_Q: 'picture quality',
  SQSP_PYTHON: 'python path (only inside the tool folder or a normal PC install: scripts/local-tools.mjs)',
  SQSP_FFMPEG: 'ffmpeg path (only inside the tool folder or a normal PC install: scripts/local-tools.mjs)', DESIGN_CDP: 'browser for design measuring',
  BOARD_URL: 'the board address', CLAUDE_CLI: 'the claude program path', CSS_CHECK_PAGE: 'the page of a CSS check',
  CSS_GUARD_LIB: 'test only: the library under test', MSYS_NO_PATHCONV: 'Git Bash path handling', QUEUE_ONE_BY_ONE: 'save queue: one job per save (its own retry of a merged save)',
  QUEUE_LIMIT_START: 'timing: save queue step limit', QUEUE_LIMIT_CHECK: 'timing: save queue step limit', QUEUE_LIMIT_MERGE: 'timing: save queue step limit',
  QUEUE_LIMIT_EDITORWAIT: 'timing: save queue step limit', QUEUE_LIMIT_SAVE: 'timing: save queue step limit',
  QUEUE_COMMENT_DATA: 'test only (under node --test): the data folder of a queue limit comment', QUICK_MJS: 'test only (under node --test): a fake save script for the save queue test',
  PHONE_BLOCK_MS: 'timing', PHONE_PAGE_MS: 'timing', PHONE_SECTION_MS: 'timing', PHONE_SPREAD_MS: 'timing', PHONE_STEP_MS: 'timing',
  DEBUG_COPY: 'debug print', DEBUG_MATCH: 'debug print', DEBUG_PHONE: 'debug print', DEBUG_PICS: 'debug print', DEBUG_SECTIONS: 'debug print', DEBUG_TEXT: 'debug print',
  SHOPIFY_CHECK_ONLINE: 'Shopify theme check', SHOPIFY_TLD_ROOT: 'Shopify theme check',
  APPDATA: 'Windows folder', LOCALAPPDATA: 'Windows folder', TMP: 'Windows folder', TEMP: 'Windows folder',
  SQSP_FULL_TEST: 'set by the quick full test for its own steps (G5)',
  SITE_HEAVY_HOLDER: 'set by site-pace.mjs heavyRun for its own child processes (they work in its turn; owner 9 Dec 2026)',
  CHECK_QUEUE_ONLY: 'set by auto-work.mjs on the AI sessions of a check-queue card: finish-page check and review-page refuse there (plan A, owner 16 Dec 2026; it adds a stop, never removes a rule)',
  CHECK_QUEUE_RUNNER: 'set by scripts/check-queue.mjs on the measuring tools it runs (plain code): they run there, and the finish check may wait its turn longer (plan A, owner 16 Dec 2026)',
  NODE_TEST_CONTEXT: 'set by node --test only: a stop under a test writes its hold and comment to a temp folder (G4 test safety)',
  '--skip': 'finish-page: a skipped step FAILS the page ("the page cannot pass without it")',
  '--skip-button-font': 'foundation.js: the button font is left to the site-wide CSS',
  '--no-password': 'deliver-site: no password line in the message', '--no-video': 'deliver-site: no video line',
  '--allow-mutations': 'Shopify CLI: a write the caller asked for (Shopify store, guarded in cli.js)', '--nodelete': 'Shopify theme push keeps files',
};

/** How long an "OK SWITCH <NAME>" comment is valid (one job, not for ever). */
export const OK_HOURS = 24;

// ONE USE (owner 8 Dec 2026, WRK HRD map: "one save only; close the switch right after it"): an "OK SWITCH" comment
// turns its rule off for ONE run (QUICK_FORCE: one save) and is then USED UP; the owner can also close it at once
// (node squarespace/rule-switches.mjs close <NAME> <clientId>). Used / closed comments are kept here by comment id.
// under node --test (NODE_TEST_CONTEXT) a test never writes the real file: a temp file of its own process
export const USES_FILE = process.env.NODE_TEST_CONTEXT
  ? path.join(os.tmpdir(), `rule-switch-uses-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`) // (8 Dec 2026: Windows reuses a pid, and an old run's file said "used up")
  : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'rule-switch-uses.json');
/** The used / closed switch comments: { <commentId>: { name, clientId, at, how: 'used' | 'closed', note } }. */
export function readUses(file = USES_FILE) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } }
/** Marks a switch comment used up or closed (written at once; a test passes its own file). */
export function markUse(commentId, { name, clientId = null, how = 'used', note = '', file = USES_FILE, now = Date.now() } = {}) {
  if (!commentId) return null;
  const u = readUses(file); u[commentId] = { name, clientId, at: new Date(now).toISOString(), how, note };
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, JSON.stringify(u, null, 1)); fs.renameSync(`${file}.tmp`, file);
  return u[commentId];
}
// the approval each switch of THIS run was given (useSwitch with { consume: false } -> switchUsed after the step)
const RUN = new Map();

/**
 * The owner's approval of switch `name` on card `clientId`: the NEWEST board comment "OK SWITCH <NAME> ..." of the
 * last OK_HOURS hours. -> { ok, why, commentId, at }.
 */
export function switchApproval(name, { clientId = null, comments = null, now = Date.now(), hours = OK_HOURS, uses = null } = {}) {
  const list = comments ?? (clientId ? cardComments(clientId) : []);
  if (!clientId && !comments) return { ok: false, why: 'no card is known for this run (job "client" / SQSP_CLIENT_ID)' };
  const want = normName(name);
  const hit = [...list].reverse().find((c) => { const ok = boardComment(c) && okComment(c.text); return ok && ok.kind === 'SWITCH' && `${normName(ok.what)} `.startsWith(`${want} `); });
  if (!hit) return { ok: false, why: `no board comment "OK SWITCH ${name}" of the owner on card ${clientId ?? '(none)'}` };
  const age = now - Date.parse(hit.at);
  if (!(age <= hours * 3600e3)) return { ok: false, why: `the comment "OK SWITCH ${name}" (${hit.id}, ${hit.at}) is older than ${hours} hours`, commentId: hit.id, at: hit.at };
  const u = (uses ?? readUses())[hit.id];
  if (u) return { ok: false, why: `the comment "OK SWITCH ${name}" (${hit.id}) was ${u.how === 'closed' ? 'CLOSED' : 'USED UP'} at ${u.at} (one use; a new run needs a new "OK SWITCH ${name}")`, commentId: hit.id, at: hit.at };
  return { ok: true, why: null, commentId: hit.id, at: hit.at };
}

/** Uses up the approval useSwitch gave THIS run (a switch asked with { consume: false }, e.g. QUICK_FORCE after its save). */
export function switchUsed(name, { note = '', file = USES_FILE, now = Date.now() } = {}) {
  const a = RUN.get(name); if (!a) return null;
  RUN.delete(name);
  if (a.used) return null;
  return markUse(a.commentId, { name, clientId: a.clientId, how: 'used', note, file, now });
}

/** Closes the newest open "OK SWITCH <name>" of a card at once (the owner's command; nothing else changes). */
export function closeSwitch(name, clientId, { comments = null, file = USES_FILE, now = Date.now(), note = 'closed by command' } = {}) {
  const a = switchApproval(name, { clientId, comments, now, uses: readUses(file) });
  if (!a.ok) return { closed: false, why: a.why };
  markUse(a.commentId, { name, clientId, how: 'closed', note, file, now });
  return { closed: true, commentId: a.commentId };
}

/**
 * A NEEDS_OK switch: is it asked for, and may it run? Not asked -> false. Asked and approved -> true (one log line).
 * Asked without the owner's comment -> throws (the run STOPS; nothing is done silently the normal way either, so the
 * person who asked sees why).
 */
export function useSwitch(name, { asked, clientId = null, comments = null, log = console.log, now = Date.now(), consume = true, file = USES_FILE } = {}) {
  if (!(name in NEEDS_OK)) throw new Error(`useSwitch: ${name} is not a NEEDS_OK switch (squarespace/rule-switches.mjs)`);
  if (!asked) return false;
  // the same run asking again (e.g. a build's next section) keeps ITS approval: the comment it used counts for this run
  // only; every other check (owner, board, name, 24 hours, card) is made again
  const mine = RUN.get(name); const uses = readUses(file); if (mine) delete uses[mine.commentId];
  const a = switchApproval(name, { clientId, comments, now, uses });
  if (a.ok && mine && a.commentId === mine.commentId) return true;
  if (!a.ok) throw Object.assign(new Error(`STOPPED (rule switch): ${name} turns a rule off (${NEEDS_OK[name]}); it needs the owner's board comment "OK SWITCH ${name}" on the card, at most ${OK_HOURS} hours old, not used before: ${a.why}`), { name: 'RuleSwitchStop' });
  RUN.set(name, { commentId: a.commentId, clientId, used: consume });
  if (consume) { markUse(a.commentId, { name, clientId, how: 'used', file, now }); log(`RULE SWITCH ${name} ON by the owner's board comment ${a.commentId} (${a.at}); used up now (one run)`); }
  else { log(`RULE SWITCH ${name} ON by the owner's board comment ${a.commentId} (${a.at}); used up after this run's save`); }
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === 'close') {
  const [name, clientId] = process.argv.slice(3);
  if (!name || !clientId || !(name in NEEDS_OK)) { console.log(`usage: node squarespace/rule-switches.mjs close <${Object.keys(NEEDS_OK).join('|')}> <clientId>`); process.exit(2); }
  const r = closeSwitch(name, clientId);
  console.log(r.closed ? `CLOSED: "OK SWITCH ${name}" (comment ${r.commentId}) on card ${clientId} no longer turns the rule off` : `nothing to close: ${r.why}`);
} else if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const show = (title, o) => { console.log(`\n${title}`); for (const [k, v] of Object.entries(o)) console.log(`  ${k.padEnd(26)} ${v}`); };
  show(`REMOVED (the rule is always on): ${Object.keys(REMOVED).length}`, REMOVED);
  show(`NEEDS "OK SWITCH <NAME>" board comment (${OK_HOURS} h): ${Object.keys(NEEDS_OK).length}`, NEEDS_OK);
  show(`NOT A RULE: ${Object.keys(NOT_RULE).length}`, NOT_RULE);
}
