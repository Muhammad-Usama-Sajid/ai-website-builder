// THE WORKER RUNS THE QUICK FULL TEST ITSELF (owner, 13 Dec 2026 night: "the worker is not working ... it is not
// creating websites ... please permanently fix that"). Rule G5 holds every site job until a quick full test passed on
// the tool code as it is now. Other chats change the tool code during the day and nobody ran the test, so the sites
// waited all night (12 Dec 2026: commit c2fc7a4 at 22:25 PKT; orla, alexmorgan and Kestrel waited 5 hours).
// Now the Trello sync (every 30 min) starts this script when ALL of these are true:
//   - the worker is ON (config autoWork.enabled);
//   - some open site line waits ONLY for G5 (with G5 passed it would start);
//   - the tool code has not changed for QUIET_MIN minutes (a chat in the middle of a change is not tested half-way);
//   - the last run did not already FAIL on exactly this code (a failed code needs a fix, not the same test again:
//     full-test.mjs then told the "Claude chat" card);
//   - no auto run in the last GAP_MIN minutes, and none running now.
// It runs node scripts/full-test.mjs (practice site only), and when it PASSED it starts the worker at once.
//   node scripts/full-test-auto.mjs          run it now (what the sync starts)
//   node scripts/full-test-auto.mjs --dry    say what the sync would decide
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lastPassed, codeFiles, codeFingerprint, LAST } from './full-test.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const AUTO = path.join(ROOT, 'data', 'full-test', 'auto-run.json');
const LOG = path.join(ROOT, 'data', 'trello-sync', 'sync.log');
export const QUIET_MIN = 20;
export const GAP_MIN = 60;
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const alive = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** The newest change time of any tool code file (ms). */
export function newestCodeMs(root = ROOT) {
  let t = 0;
  for (const f of codeFiles(root)) { try { t = Math.max(t, fs.statSync(path.join(root, f)).mtimeMs); } catch { /* gone */ } }
  return t;
}

/**
 * Should the worker run the quick full test now? (pure) -> { run: boolean, why: string }
 * waitsOnlyForTest = an open site line would start if G5 had passed.
 */
export function autoTestDecision({ enabled, passed, waitsOnlyForTest, last, fingerprint, auto, autoRunning, newestMs, now = Date.now(), quietMin = QUIET_MIN, gapMin = GAP_MIN }) {
  if (enabled === false) return { run: false, why: 'the worker is OFF' };
  if (passed) return { run: false, why: 'the quick full test already passed on this code' };
  if (!waitsOnlyForTest) return { run: false, why: 'no site line waits only for the quick full test' };
  if (autoRunning) return { run: false, why: 'an automatic full test runs now' };
  if (last && last.ok === false && last.fingerprint === fingerprint) return { run: false, why: `the last full test FAILED on exactly this code (${last.at}); the tool needs a fix first` };
  if (newestMs && now - newestMs < quietMin * 60e3) return { run: false, why: `the tool code changed ${Math.round((now - newestMs) / 60e3)} min ago; it runs when the code is quiet for ${quietMin} min` };
  if (auto?.at && now - Date.parse(auto.at) < gapMin * 60e3) return { run: false, why: `an automatic full test ran ${Math.round((now - Date.parse(auto.at)) / 60e3)} min ago (at most one per ${gapMin} min)` };
  return { run: true, why: 'site work waits only for the quick full test (G5)' };
}

/** The live facts for the decision. */
export async function liveDecision({ cfg = null } = {}) {
  const { parseInbox, pickNext, liveClaimFacts, readConfig } = await import('./auto-work.mjs');
  const c = cfg ?? readConfig();
  const tc = readJson(path.join(ROOT, 'data', 'trello-sync', 'config.json'), {});
  const inboxFile = path.join(ROOT, 'data', 'trello-sync', 'inbox.md');
  const passed = lastPassed().ok;
  let waitsOnlyForTest = false;
  if (!passed && fs.existsSync(inboxFile)) {
    const lines = parseInbox(fs.readFileSync(inboxFile, 'utf8'));
    const opts = { finalCards: tc.finalCards ?? [], oneSite: tc.autoWork?.oneSite, siteOrder: tc.autoWork?.siteOrder ?? [], pageBatch: tc.autoWork?.pageBatch, pageOrder: Object.values(tc.autoWork?.pageOrder ?? {}).flat() };
    const live = liveClaimFacts();
    waitsOnlyForTest = !pickNext(lines, { ...opts, claims: live }) && Boolean(pickNext(lines, { ...opts, claims: { ...live, testWhy: () => null } }));
  }
  const auto = readJson(AUTO);
  return autoTestDecision({ enabled: c.enabled, passed, waitsOnlyForTest, last: readJson(LAST), fingerprint: codeFingerprint(), auto, autoRunning: auto?.running && alive(auto.pid), newestMs: newestCodeMs() });
}

const log = (m) => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${m}\n`); } catch { /* only a record */ } };

// A FAILED TEST IS FIXED BY ITSELF (owner 13 Dec 2026: "run the test but it must fix when it fails"): a failed automatic
// run writes ONE "QUICK TEST FIX" line for the worker (G5 and the one-website rule do not hold it). At most MAX_FIXES
// such lines in 24 h (never circle); past that only the card comment of full-test.mjs stays.
export const MAX_FIXES = 3;
/** The inbox line to add after a failed run (pure), or null. -> { line } | { why } */
export function testFixLine(inboxText, { why, fingerprint, run, card, now = new Date(), max = MAX_FIXES } = {}) {
  const rows = String(inboxText ?? '').split(/\r?\n/).filter((r) => / QUICK TEST FIX:/.test(r));
  if (rows.some((r) => r.startsWith('- [ ] '))) return { why: 'a QUICK TEST FIX line is still open' };
  const recent = rows.filter((r) => { const m = /^- \[.\] (\d{4}-\d\d-\d\dT\d\d:\d\d)/.exec(r); return m && now - Date.parse(`${m[1]}Z`) < 24 * 3600e3; });
  if (recent.length >= max) return { why: `${recent.length} QUICK TEST FIX lines in 24 h already (max ${max}): the owner looks` };
  return { line: `- [ ] ${now.toISOString().slice(0, 16)} QUICK TEST FIX: (card ${card}) -> the automatic quick full test FAILED on tool code ${fingerprint}: ${String(why ?? '').replace(/\s+/g, ' ').slice(0, 300)}. Find the cause in ${run ?? 'data/full-test/<newest run>'} (convert / design / build logs). If the tool is at fault, fix the TOOL (practice site only, never a client site), add a test that fails on the old code, npm test, then node scripts/full-test.mjs until it passes, and commit (the hook checks). If it was not the code (browser, sign-in, a claim), remove that cause and run the full test again. Then mark this line [x] with what you did. (times UTC)` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--dry')) {
    const d = await liveDecision();
    console.log(`${d.run ? 'WOULD RUN' : 'would not run'}: ${d.why}`);
  } else {
    const at = new Date().toISOString();
    fs.mkdirSync(path.dirname(AUTO), { recursive: true });
    fs.writeFileSync(AUTO, `${JSON.stringify({ at, pid: process.pid, running: true, fingerprint: codeFingerprint() })}\n`);
    log('automatic quick full test started (G5: site work waited only for it)');
    let out = '';
    try { out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'full-test.mjs')], { cwd: ROOT, encoding: 'utf8', timeout: 60 * 60e3, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }); } catch (e) { out = `${e.stdout ?? ''}${e.stderr ?? ''}${e.message ?? ''}`; }
    const ok = lastPassed().ok;
    fs.writeFileSync(AUTO, `${JSON.stringify({ at, pid: process.pid, running: false, ok, fingerprint: codeFingerprint() })}\n`);
    const result = (out.match(/QUICK FULL TEST: .*/g) ?? []).pop() ?? (ok ? 'PASSED' : 'no result line');
    log(`automatic quick full test: ${result.slice(0, 200)}`);
    if (!ok) {
      try {
        const inbox = path.join(ROOT, 'data', 'trello-sync', 'inbox.md');
        const last = readJson(LAST) ?? {};
        const card = readJson(path.join(ROOT, 'data', 'phone-app', 'chat.json'))?.cardId ?? 'chat';
        const text = fs.existsSync(inbox) ? fs.readFileSync(inbox, 'utf8') : '';
        const r = testFixLine(text, { why: last.why, fingerprint: last.fingerprint, run: last.run, card });
        if (r.line) { fs.appendFileSync(inbox, `${text.endsWith('\n') || !text ? '' : '\n'}${r.line}\n`); log('QUICK TEST FIX line written: the worker fixes the failed test'); } else log(`no QUICK TEST FIX line: ${r.why}`);
      } catch (e) { log(`QUICK TEST FIX line failed: ${String(e.message).slice(0, 200)}`); }
    }
    // passed: the site work starts; failed: the QUICK TEST FIX line starts
    spawn(process.execPath, [path.join(ROOT, 'scripts', 'auto-work.mjs')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
    log(`auto-work started after the ${ok ? 'passed' : 'failed'} automatic full test`);
  }
}
