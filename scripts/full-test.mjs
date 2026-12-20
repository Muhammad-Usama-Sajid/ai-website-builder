// QUICK FULL TEST (work order 3 W3b G5, owner 3 Dec 2026): "One quick full test on the practice site (build a small
// page from a block list, check it), run after every tool change." (archive/owner-rules/feedback-build-method-3dec.md G5)
//
// PRACTICE SITE ONLY, page zz-full-test. Since W4 (3 Dec 2026) it runs THE ONE WAY a page is made:
//   1. the block list scripts/full-test/zz-full-test.json (W4 format, one section) is copied to the practice site's
//      design/layout/; scripts/design-from-layout.mjs makes its design (list check, fit check at 4 widths);
//   2. squarespace/build-from-layout.mjs builds the page from it (makes the page if missing, the save queue: try, save
//      check, save, read back; every picture / text / button shows on the live page; quick.mjs check at 1440 and 390);
//   3. CHECKED again here: the page document holds exactly the list (each block, its place, its words), 0 hidden
//      styling (code-rules.mjs hiddenStyling, the gate's own check), and the build said "no faults" at 1440 and 390.
//   4. the result -> data/full-test/last.json + runs.jsonl, with the FINGERPRINT of the tool code it ran on. A failed
//      run is told on the "Claude chat" card.
// "After every tool change": the git hook (.githooks/commit-msg, core.hooksPath) refuses a commit that changes tool code
// (squarespace/, scripts/, server/) unless the last run passed on exactly that code (or: unit tests + the batch note, below); the worker starts no session while
// the last run did not pass on the code it runs (auto-work.mjs blockReason).
//   node scripts/full-test.mjs                 run it (about 3-6 minutes; the shared browser must run)
//   node scripts/full-test.mjs --status        did the last run pass on the code as it is now?
//   node scripts/full-test.mjs --verify-commit <msg file> (the git hook) exit 1 when staged tool code may not be committed
import { pacedEval } from '../squarespace/site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'data', 'full-test');
export const LAST = path.join(DIR, 'last.json');
export const RUNS = path.join(DIR, 'runs.jsonl');
const LIST = path.join(ROOT, 'scripts', 'full-test', 'zz-full-test.json');
// the stored grid page the list is converted from (work order 6: every list comes from the converter)
const GRID = path.join(ROOT, 'scripts', 'full-test', 'zz-full-test.grid.html');
// the defaults the converter writes out (a line / button is centred, a button is a primary left one, an image's alt)
const BLOCK_DEFAULTS = { line: { dva: 'center', va: 'center' }, button: { dva: 'center', va: 'center', style: 'primary', align: 'left' }, image: { alt: '' } };
const blockSig = (b) => { const { key, about, ...r } = b; const d = BLOCK_DEFAULTS[b.type] ?? {}; return JSON.stringify(Object.keys({ ...d, ...r }).sort().map((k) => [k, r[k] ?? d[k]])); };
/** The differences of a converted list from the fixed one (pure; the stamp, key order and written-out defaults do not count). */
export function sameListFaults(made, want) {
  const out = []; const ms = made?.sections ?? []; const ws = want?.sections ?? [];
  if (ms.length !== ws.length) return [`${ms.length} sections, not ${ws.length}`];
  ws.forEach((w, i) => {
    const m = ms[i];
    for (const k of ['rows', 'theme', 'background']) if (JSON.stringify(m[k] ?? null) !== JSON.stringify(w[k] ?? null)) out.push(`s${i + 1} ${k}`);
    const mb = (m.blocks ?? []).map(blockSig); const wb = (w.blocks ?? []).map(blockSig);
    if (mb.length !== wb.length) out.push(`s${i + 1}: ${mb.length} blocks, not ${wb.length}`);
    else wb.forEach((s, j) => { if (s !== mb[j]) out.push(`s${i + 1} b${j + 1}: ${mb[j]} vs ${s}`); });
  });
  return out;
}
export const CODE_DIRS = ['squarespace', 'scripts', 'server'];
export const CODE_FILE = /\.(m?js|cjs|sh|py|json)$/;

/** Every tool code file (relative, forward slashes, sorted). */
export function codeFiles(root = ROOT) {
  const out = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) { if (!/^(node_modules|archive|__pycache__)$/.test(e.name)) walk(r); } else if (CODE_FILE.test(e.name)) out.push(r);
    }
  };
  for (const d of CODE_DIRS) if (fs.existsSync(path.join(root, d))) walk(d);
  return out.sort();
}
/** The fingerprint of the tool code as it is on disk (line ends ignored). */
export function codeFingerprint(root = ROOT) {
  const h = crypto.createHash('sha256');
  for (const f of codeFiles(root)) h.update(`${f}\0`).update(fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n')).update('\0');
  return h.digest('hex').slice(0, 16);
}
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
/** Did the last run pass on this code? -> { ok, why } */
export function lastPassed({ last = readJson(LAST), fingerprint = codeFingerprint() } = {}) {
  if (!last) return { ok: false, why: 'the quick full test has never run (node scripts/full-test.mjs)' };
  if (!last.ok) return { ok: false, why: `the last quick full test FAILED (${last.at}: ${String(last.why ?? '').slice(0, 120)})` };
  if (last.fingerprint !== fingerprint) return { ok: false, why: `the tool code changed after the last passed quick full test (${last.at}); run node scripts/full-test.mjs` };
  return { ok: true, why: null };
}
// SMALL CHANGES: UNIT TESTS ONLY (owner 9 Dec 2026): "No full test for these small changes: commit with the note 'unit
// tests pass; full test = next batch (owner's OK)'. From now on: small changes -> unit tests only; ONE full test per
// batch of changes (at most once a day, and always before worker ON). This also keeps the load on Squarespace low."
// A commit of tool code passes with a passed quick full test on its code, OR with the note in its message when the
// unit tests (npm test = scripts/unit-tests.mjs) passed on exactly this code and these tests. The worker still starts
// nothing without a passed quick full test on its code (auto-work.mjs testWhy).
export const UNIT_LAST = path.join(DIR, 'unit-last.json');
export const BATCH_NOTE = 'full test = next batch';
/** A fingerprint of the unit tests (test/*.js), so a unit record counts only for the tests it ran. */
export function testsFingerprint(root = ROOT) {
  const h = crypto.createHash('sha256'); const dir = path.join(root, 'test');
  let names = []; try { names = fs.readdirSync(dir).filter((n) => /\.(m?js|json)$/.test(n)).sort(); } catch { /* none */ }
  for (const n of names) h.update(`${n}\0`).update(fs.readFileSync(path.join(dir, n), 'utf8').replace(/\r\n/g, '\n')).update('\0');
  return h.digest('hex').slice(0, 16);
}
/** Why a commit is refused (pure), or null. staged = paths; message = the commit message. */
export function commitRefusal({ staged = [], message = '', last = readJson(LAST), unit = readJson(UNIT_LAST), fingerprint = null, tests = null } = {}) {
  const code = staged.filter(isToolCode);
  // RULE FILES ARE READ BY TESTS (9 Dec 2026: a CURRENT-METHODS change went over the owner's start-reading limit and was
  // committed, as only tool code was checked): a commit with rule files needs a PASSED npm test run after their last change
  const docs = staged.filter(isRuleFile);
  if (docs.length) {
    const newest = Math.max(...docs.map((p) => { try { return fs.statSync(path.join(ROOT, p)).mtimeMs; } catch { return 0; } }));
    if (!unit?.ok || !(Date.parse(unit.at ?? 0) >= newest)) return `COMMIT REFUSED: the rule files ${docs.slice(0, 3).join(', ')}${docs.length > 3 ? ' ...' : ''} are read by the tests; run npm test after the last change (${!unit ? 'no run recorded' : !unit.ok ? `the last npm test FAILED (${unit.at})` : `the last passed run (${unit.at}) is older than the change`})`;
  }
  if (!code.length) return null;
  const fp = fingerprint ?? codeFingerprint();
  const full = lastPassed({ last, fingerprint: fp });
  if (full.ok) return null;
  const files = `${code.slice(0, 5).join(', ')}${code.length > 5 ? ' ...' : ''}`;
  if (String(message).toLowerCase().includes(BATCH_NOTE)) {
    const tf = tests ?? testsFingerprint();
    if (unit?.ok && unit.fingerprint === fp && unit.tests === tf) return null;
    return `COMMIT REFUSED: the note "${BATCH_NOTE}" needs the unit tests passed on exactly this code and these tests (${!unit ? 'npm test has not recorded a run' : !unit.ok ? `the last npm test FAILED (${unit.at})` : 'the code or the tests changed after the last passed npm test'}): run npm test, then commit again. Tool files: ${files}`;
  }
  return `COMMIT REFUSED (owner 9 Dec 2026): tool code needs a passed quick full test on this code (${full.why}), or for a small change the passed unit tests (npm test) and the note "unit tests pass; ${BATCH_NOTE} (owner's OK)" in the commit message. Tool files: ${files}`;
}
/** Is a staged path a rule file the tests read (CLAUDE.md, knowledge/*.md, the map)? */
export const isRuleFile = (p) => p === 'CLAUDE.md' || (/^knowledge\//.test(p) && /\.(md|json)$/.test(p) && !/^knowledge\/(archive|design-study|work-orders)\//.test(p)
  && !/(STATUS|QUESTIONS-FOR-OWNER|CHECK-BACKLOG|tool-fix-progress|review-[\w-]+)\.md$/.test(p)); // (progress logs: no test reads them)
/** Is a staged path tool code? */
export const isToolCode = (p) => CODE_DIRS.some((d) => p.startsWith(`${d}/`)) && CODE_FILE.test(p);

// ------------------------------------------------------------------ the check of the result
const plain = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().toLowerCase();
/** The faults of the saved page document against the EXPANDED list (pure): [] = it holds exactly the list.
 *  builtOf = build-from-layout.mjs (a block of the list found once at its place). */
/** The block places the short-text fit wrote in THIS run (fit-short-texts.json, written after since): [{ id, d }]. */
export function fitWidenings(file, since = 0) {
  const j = readJson(file);
  if (!j || !(Date.parse(j.at) >= since)) return [];
  return (j.sections ?? []).flatMap((s) => (s.blocks ?? []).map((b) => ({ id: String(b.id), d: b.d })));
}
const bareId = (id) => String(id ?? '').replace(/^yui_3_17_2_1_/, '');
export function listFaults(doc, x, { builtOf, widened = [] }) {
  const out = [];
  const secs = (doc?.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
  // only GRID sections hold blocks (a native list section is counted apart: W5a)
  x.sections.filter((s) => !s.list).forEach((s, i) => {
    const blocks = secs[i]?.fluidEngineContext.gridContents ?? [];
    if (blocks.length !== s.blocks.length) out.push(`s${s.n}: ${blocks.length} blocks on the page, ${s.blocks.length} in the list`);
    for (const b of s.blocks) {
      let hit = builtOf(secs[i], b);
      // THE SHORT-TEXT FIT (owner's video rules, 14 Dec 2026) widens a block AFTER the build: that block counts at the
      // place the fit wrote for it (same block id, same rows), never at any other place (Q-FULLTEST-FIT, 14 Dec 2026)
      if (!hit && b.dvis !== false) for (const w of widened) {
        const h = builtOf(secs[i], { ...b, d: w.d });
        if (h && bareId(h.content?.value?.id) === bareId(w.id)) { hit = h; break; }
      }
      if (!hit) { out.push(`${b.at}: ${b.type} not found once at desktop ${b.d.join(',')}`); continue; }
      const v = hit.content.value.value ?? {};
      if (b.type === 'text' && !plain(v.html).includes(plain(b.words))) out.push(`${b.at}: other words on the page ("${plain(v.html).slice(0, 40)}")`);
      if (b.type === 'button' && plain(v.buttonText) !== plain(b.text)) out.push(`${b.at}: button "${v.buttonText}" instead of "${b.text}"`);
    }
  });
  return out;
}

// ------------------------------------------------------------------ run
function record(rec) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(LAST, `${JSON.stringify(rec, null, 1)}\n`);
  fs.appendFileSync(RUNS, `${JSON.stringify(rec)}\n`);
}

async function run() {
  const T0 = Date.now(); const at = new Date().toISOString();
  const fingerprint = codeFingerprint();
  const steps = [];
  const say = (m) => { steps.push(m); console.log(m); };
  const { assertNoHold } = await import('../squarespace/stop-tell.mjs');
  const fail = async (why) => {
    const rec = { at, ok: false, why, minutes: Math.round((Date.now() - T0) / 6000) / 10, fingerprint, steps };
    record(rec);
    const { writeCardComment } = await import('../squarespace/stop-tell.mjs');
    const card = readJson(path.join(ROOT, 'data', 'phone-app', 'chat.json'))?.cardId;
    writeCardComment(card, `QUICK FULL TEST FAILED (practice site, zz-full-test): ${why}. Tool changes are not committed and the worker starts nothing until it passes (owner rule G5).`);
    console.log(`QUICK FULL TEST: FAILED - ${why}`);
    process.exitCode = 1;
  };
  try {
    assertNoHold();
    const list = readJson(LIST);
    const cfg = readJson(path.join(ROOT, 'config.json'), {});
    const SITE = String(cfg.squarespace?.practiceSite?.url ?? '').replace(/\/$/, '');
    if (!SITE) return fail('no practice site in config.json');
    const CDP = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555';
    if (!(await fetch(`${CDP}/json/version`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok).catch(() => false))) return fail(`the shared browser (${CDP}) is not running: node squarespace/shared-browser.js 9555`);
    (await import('../squarespace/page-claim.mjs')).nameThisRun('full-test'); // its build + save queue = one chat
    const env = { ...process.env, SQSP_SITE_URL: SITE, SQSP_SHARED_CDP: CDP, MSYS_NO_PATHCONV: '1', SQSP_FULL_TEST: '1' };
    const node = (args, timeout = 900000) => execFileSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    const outOf = (e) => `${e.stdout ?? ''}${e.stderr ?? ''}${e.message ?? ''}`;

    // 1. the list in the practice site's layout folder, and its design (the list check + fit check run there)
    const client = list.client;
    const { readSite, layoutDir, expandPage, pageReader } = await import('../squarespace/layout-list.mjs');
    const site = readSite(client);
    if (String(site.site ?? '').replace(/\/$/, '') !== SITE) return fail(`the practice site in config.json (${SITE}) is not the site of ${client}'s site.json (${site.site})`);
    const runDir = path.join(DIR, at.replace(/[:.]/g, '-'));
    fs.mkdirSync(runDir, { recursive: true });
    // 0. THE NORMAL PATH (work order 6, owner 8 Dec 2026): the list is CONVERTED from the stored grid page by
    //    html-to-layout (it stamps the list; the builder refuses any other list), and must equal the fixed list
    const gridFile = path.join(ROOT, 'data', 'clients', client, 'design', `grid-${list.page}.html`);
    fs.copyFileSync(GRID, gridFile);
    let conv = ''; try { conv = node(['scripts/html-to-layout.mjs', client, gridFile, list.page, '--title', list.title, '--write'], 600000); } catch (e) { conv = outOf(e); }
    fs.writeFileSync(path.join(runDir, 'convert.log'), conv);
    if (!/^written: /m.test(conv)) return fail(`the converter did not write the list: ${conv.split('\n').filter((l) => /FAULT|NOT WRITTEN|Error/.test(l)).slice(0, 2).join(' | ').slice(0, 300)}`);
    const made = readJson(path.join(layoutDir(client), `${list.page}.json`));
    const diff = sameListFaults(made, list);
    if (diff.length) return fail(`the converted list is not the fixed list: ${diff.slice(0, 3).join('; ')}`);
    say('list converted from the stored grid page (stamped) = the fixed list');
    let design = ''; try { design = node(['scripts/design-from-layout.mjs', client, list.page, '--no-shots'], 900000); } catch (e) { design = outOf(e); }
    fs.writeFileSync(path.join(runDir, 'design.log'), design);
    if (!/^design: /m.test(design) || /FAULT|REFUSED|Error/.test(design)) return fail(`the design from the list failed: ${design.split('\n').filter((l) => /FAULT|REFUSED|Error|fault/.test(l)).slice(0, 2).join(' | ').slice(0, 300) || 'see data/full-test/<run>/design.log'}`);
    say('design made from the list (list check and fit check passed)');

    // 2. the page from the list, through the save queue
    let built = ''; try { built = node(['squarespace/build-from-layout.mjs', client, list.page], 1800000); } catch (e) { built = outOf(e); }
    fs.writeFileSync(path.join(runDir, 'build.log'), built);
    if (!/page saved and read back/.test(built) || !/record for the gate/.test(built)) return fail(`the build from the list did not finish: ${built.split('\n').filter((l) => /NOT SAVED|STOPPED|refused|REFUSED|Error|LIVE PAGE/i.test(l)).slice(0, 2).join(' | ').slice(0, 300) || 'see data/full-test/<run>/build.log'}`);
    say('built from the list through the save queue, read back, every block shows on the live page');

    // 3. the checks
    const { chromium } = await import('playwright-core');
    const { openSite, pageDoc } = await import('../squarespace/page-data-blocks.mjs');
    const { assertPageShape } = await import('../squarespace/stop-tell.mjs');
    const browser = await chromium.connectOverCDP(CDP, { timeout: 120000 });
    let after;
    try {
      const { tab, cid } = await openSite(browser.contexts()[0], SITE, list.page);
      try { const g = await pacedEval(tab, pageDoc, { id: cid }); if (g.status !== 200) throw new Error(`reading the page gave HTTP ${g.status}`); after = JSON.parse(g.text); assertPageShape(after, { where: `practice ${list.page}`, site: SITE }); } finally { await tab.close().catch(() => {}); }
    } finally { await browser.close().catch(() => {}); }
    const { builtOf } = await import('../squarespace/build-from-layout.mjs');
    const x = expandPage(list, site, { pageOf: pageReader(client) });
    const fitFile = path.join(ROOT, 'data', 'layout-edit', new URL(SITE).hostname.split('.')[0], list.page, 'fit-short-texts.json');
    const df = listFaults(after, x, { builtOf, widened: fitWidenings(fitFile, Date.parse(at)) });
    if (df.length) return fail(`the page does not hold the list: ${df.slice(0, 3).join('; ')}`);
    say(`the page holds the list: ${x.sections.reduce((a, s) => a + s.blocks.length, 0)} blocks at their places with their words`);
    const { hiddenStyling } = await import('../squarespace/code-rules.mjs');
    const hs = hiddenStyling({ doc: after, page: list.page });
    if (hs.length) return fail(`hidden styling on the page: ${hs.slice(0, 2).join(' | ').slice(0, 300)}`);
    say('hidden styling: 0');
    if (!/live page at 1440 and 390: no faults/.test(built)) return fail(`the live page has faults at 1440 / 390: ${built.split('\n').filter((l) => /live page faults/.test(l)).slice(0, 1).join('').slice(0, 300) || 'see data/full-test/<run>/build.log'}`);
    say(`live page at 1440 and 390: no faults (pictures: ${(/pictures: (.+)$/m.exec(built)?.[1] ?? 'data/quick/').trim()})`);
    // 4. THE OWNER'S W6 CHECKS (5 Dec 2026): no zz- proof page left on the practice site after a proof; the banned name
    //    nowhere in the tool's own texts (cards, knowledge, block lists)
    process.env.SQSP_SHARED_CDP ??= CDP; // the practice page list through the shared browser
    const { leftoverProofPages, practicePages, oldList, keptPages } = await import('./proof-pages.mjs');
    const left = leftoverProofPages(await practicePages(), { keep: keptPages(), old: oldList() });
    if (left.fresh.length) return fail(`zz- proof page(s) left on the practice site: ${left.fresh.join(', ')} (node scripts/proof-pages.mjs remove ...)`);
    say(`proof pages: none left (${left.old.length} old one(s) wait for the owner)`);
    const { bannedWords, scanBanned, scanSources } = await import('../squarespace/hard-rules.mjs');
    const banned = scanBanned(scanSources(), bannedWords());
    if (banned.length) return fail(`a banned word in ${banned.slice(0, 3).join(', ')} (node squarespace/hard-rules.mjs scan)`);
    say('banned words: none in the tool texts');
    const rec = { at, ok: true, why: null, minutes: Math.round((Date.now() - T0) / 6000) / 10, fingerprint, steps, run: path.relative(ROOT, runDir).replace(/\\/g, '/') };
    record(rec);
    console.log(`QUICK FULL TEST: PASSED in ${rec.minutes} min (code ${fingerprint})`);
  } catch (e) {
    return fail(String(e?.message ?? e).split('\n')[0].slice(0, 300));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--status')) {
    const s = lastPassed();
    console.log(s.ok ? `the last quick full test passed on this code (${readJson(LAST)?.at})` : s.why);
    process.exitCode = s.ok ? 0 : 1;
  } else if (process.argv.includes('--verify-commit')) {
    // the git hook .githooks/commit-msg passes the message file after the flag
    let staged = [];
    try { staged = execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: ROOT, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean); } catch { /* not a repo */ }
    const mf = process.argv[process.argv.indexOf('--verify-commit') + 1];
    let message = ''; try { message = mf ? fs.readFileSync(mf, 'utf8') : ''; } catch { /* no message file */ }
    const why = commitRefusal({ staged, message });
    if (why) { console.error(why); process.exitCode = 1; } else if (staged.some(isToolCode) && !lastPassed().ok) console.log('commit with unit tests only (owner 9 Dec 2026): the quick full test runs with the next batch, and before the worker starts');
  } else {
    // ONE HEAVY RUN PER SITE (owner 9 Dec 2026, site-pace.mjs): the full test waits for another heavy run on the practice
    // site (its own build children share its turn)
    const site = String(readJson(path.join(ROOT, 'config.json'), {})?.squarespace?.practiceSite?.url ?? '');
    const { heavyRun } = await import('../squarespace/site-pace.mjs');
    if (site) await heavyRun(site, 'full test', run); else await run();
    // the run gives its test page free when it ends (13 Dec 2026: the next run, another id, was refused for 15 min)
    if (site) { try { const { releasePage } = await import('../squarespace/page-claim.mjs'); releasePage(site, readJson(LIST)?.page ?? 'zz-full-test'); } catch { /* another chat holds it: keep */ } }
  }
}
