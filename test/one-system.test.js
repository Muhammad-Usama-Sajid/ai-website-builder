// ONE SYSTEM, parts 2, 4 and 5 (owner, 28 Nov 2026 23:35). Plain code only: no browser, no Squarespace, no card of
// the board is written (comments go to a stub or a temporary folder).
//   part 2: a refused page-data step is tried again (up to 3 times), then the editor does THAT ONE task;
//   part 4: the duplicate guard stops a build that would add blocks to a section holding blocks it did not record;
//   part 5: exact placement measures from the design + the site grid when no page of the site has a section yet.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { retryPageData, editorForOneTask, wholeThenParts, cardComment, isStop, OldMethodStop, retryWait, PAGE_DATA_TRIES } from '../squarespace/fast-methods.mjs';
import { saveDocument } from '../squarespace/page-data-blocks.mjs';
import { recordedIds, blockIds, unrecordedBlocks, guardSections, DuplicateGuardStop } from '../squarespace/duplicate-guard.mjs';
import { measurePages, noSectionError, pathOf, siteFromDesign, siteCache } from '../server/design/site-measure.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const noWait = { sleep: async () => {}, wait: () => 0 };
const quiet = () => {};

test('a page-data step is tried again up to 3 times; it re-runs (re-reads) each time', async () => {
  let n = 0; const said = [];
  const r = await retryPageData('page home, blocks', async () => { n++; if (n < 3) throw new Error(`HTTP 400 on try ${n}`); return { added: 4 }; }, { ...noWait, log: (m) => said.push(m) });
  assert.deepEqual([r.ok, r.tries, r.value.added, n], [true, 3, 4, 3]);
  assert.match(said[0], /page home, blocks: try 1 of 3 failed \(HTTP 400 on try 1\); the document is read again/);
  assert.match(said.at(-1), /worked on try 3 of 3/);
  // never more than 3 tries; a plain failure is returned, not thrown
  let m = 0;
  const bad = await retryPageData('x', async () => { m++; throw new Error('refused'); }, { ...noWait, log: quiet });
  assert.deepEqual([bad.ok, bad.tries, bad.why, m], [false, PAGE_DATA_TRIES, 'refused', 3]);
  // a result with faults left counts as a failed try
  let k = 0;
  const faults = await retryPageData('places', async () => ({ left: ++k < 2 ? [2] : [] }), { ...noWait, log: quiet, accept: (v) => (v.left.length ? `faults in section ${v.left}` : null) });
  assert.deepEqual([faults.ok, faults.tries], [true, 2]);
  // the wait between tries is short (2-5 s) and the caller may wait longer for a lost sign-in
  assert.ok(retryWait(1) >= 2000 && retryWait(2) <= 5000);
  const waits = [];
  await retryPageData('x', async () => { throw new Error('HTTP 500'); }, { log: quiet, sleep: async () => {}, wait: (t, why) => { waits.push([t, why]); return 0; } });
  assert.deepEqual(waits, [[1, 'HTTP 500'], [2, 'HTTP 500']]);
  // CHANGED W3b G4 (3 Dec 2026, owner: "lost sign-in: stop at once ... no retry loops"): a lost sign-in ("no crumb
  // cookie") used to be waited out between the tries; now it is NOT tried again: one try, then a stop
  let c = 0;
  await assert.rejects(retryPageData('x', async () => { c++; throw new Error('no crumb cookie'); }, { log: quiet, sleep: async () => {}, tell: (k, w) => Object.assign(new Error(w), { name: 'SignInStop' }) }), (e) => e.name === 'SignInStop');
  assert.equal(c, 1);
});

test('a stop is never tried again', async () => {
  let n = 0;
  await assert.rejects(retryPageData('x', async () => { n++; throw new OldMethodStop('STOPPED (latest method only): x'); }, { ...noWait, log: quiet }), /STOPPED/);
  assert.equal(n, 1);
  await assert.rejects(retryPageData('x', async () => { n++; throw new DuplicateGuardStop('DUPLICATE GUARD: page home section 1 already has 3 blocks from an earlier run - not adding again'); }, { ...noWait, log: quiet }), /DUPLICATE GUARD/);
  assert.equal(n, 2);
  assert.equal(isStop(new Error('HTTP 400')), false);
});

test('EDITOR FOR ONE TASK: one clear line, put on the card when the client is known', () => {
  const posted = []; const said = [];
  const line = editorForOneTask('page d-x-home', 'places of section 3', 'overlap faults left in section 3', { clientId: 'card1', log: (m) => said.push(m), comment: (id, t) => posted.push([id, t]) });
  assert.equal(line, 'EDITOR FOR ONE TASK: page d-x-home, places of section 3: the page data failed after 3 tries (overlap faults left in section 3)');
  assert.deepEqual(said, [line]);
  assert.deepEqual(posted, [['card1', line]]);
  editorForOneTask('site styles', 'the custom CSS save', 'HTTP 500', { clientId: null, log: quiet, comment: () => posted.push('no') });
  assert.equal(posted.length, 1, 'no card: nothing posted');
  // the card comment is the same write as scripts/card-comment.mjs
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-'));
  fs.mkdirSync(path.join(dir, 'c1'));
  fs.writeFileSync(path.join(dir, 'c1', 'job.json'), JSON.stringify({ id: 'c1', comments: [] }));
  // a QUIET BOARD (owner, 8 Dec 2026): this routine line goes to the activity log, not the card (changed for that rule)
  assert.equal(cardComment('c1', line, { dir }), false);
  assert.match(fs.readFileSync(path.join(dir, 'c1', 'activity.log'), 'utf8'), /EDITOR FOR ONE TASK: page d-x-home/);
  assert.equal(cardComment('c1', line, { dir, quiet: false }), true, 'the write itself (quiet off) is still the card-comment write');
  const job = JSON.parse(fs.readFileSync(path.join(dir, 'c1', 'job.json'), 'utf8'));
  assert.equal(job.comments[0].text, line);
  assert.equal(cardComment('missing', 'QUESTION q: x', { dir }), false, 'best effort: a missing card is no error');
});

test('whole step first, then each part; only the part that still fails goes to the editor', async () => {
  const calls = []; const posted = [];
  const res = await wholeThenParts({
    label: 'page home, blocks', page: 'page home', clientId: 'card1', parts: [1, 2, 3], taskOf: (n) => `the blocks of section ${n}`,
    whole: async () => { calls.push('whole'); throw new Error('HTTP 400 <html>'); },
    one: async (n) => { calls.push(n); if (n === 2) throw new Error('refused'); return { added: n }; },
    log: quiet, comment: (id, t) => posted.push(t), ...noWait,
  });
  assert.equal(res.ok, false);
  assert.deepEqual(calls, ['whole', 'whole', 'whole', 1, 2, 2, 2, 3]);
  assert.deepEqual(res.editorParts, [{ part: 2, why: 'refused' }]);
  assert.deepEqual(res.done.map((d) => d.part), [1, 3]);
  assert.deepEqual(posted, ['EDITOR FOR ONE TASK: page home, the blocks of section 2: the page data failed after 3 tries (refused)']);
  // the whole step working on a later try: no part runs, no editor
  let t = 0;
  const ok = await wholeThenParts({ label: 'x', page: 'p', parts: [1], whole: async () => { if (++t < 2) throw new Error('400'); return 'v'; }, one: async () => assert.fail('no part'), log: quiet, ...noWait });
  assert.deepEqual([ok.ok, ok.value, ok.editorParts.length], [true, 'v', 0]);
});

/** A fake tab: the page document on a fake server; PUT answers come from a list. */
function fakeTab(doc, puts) {
  const srv = { text: JSON.stringify(doc), gets: 0, puts: 0, sent: [] };
  srv.tab = {
    evaluate: async (_fn, { body }) => {
      if (body == null) { srv.gets++; return { status: 200, text: srv.text, crumb: true }; }
      srv.puts++; srv.sent.push(body);
      const answer = puts.shift() ?? 200;
      if (answer === 200) { srv.text = body; return { status: 200, text: '{}' }; }
      if (answer === 'changed') { srv.text = JSON.stringify({ ...doc, other: 'someone else' }); return { status: 409, text: 'conflict' }; }
      return { status: answer, text: '<html><head><style>x{}</style></head><body><h1>Bad Request</h1></body></html>' };
    },
  };
  return srv;
}
const lock = (f) => f();
const doc0 = () => ({ regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: [] } }] }] });

test('saveDocument sends a refused save again (re-reading the page first) and change() runs once', async () => {
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'save-'));
  const srv = fakeTab(doc0(), [400, 200]);
  let changes = 0; const said = [];
  const r = await saveDocument(srv.tab, 'cid', {
    backupDir, withSaveLock: lock, log: (m) => said.push(m), retryWaitMs: 0, sleep: async () => {},
    change: (d) => { changes++; d.regions[0].sections[0].fluidEngineContext.gridContents.push({ content: { value: { id: 'b1' } } }); return { changed: 1 }; },
    check: () => null,
  });
  assert.equal(r.saved, true);
  assert.equal(changes, 1);
  assert.equal(srv.puts, 2);
  assert.equal(srv.sent[0], srv.sent[1], 'the same change is sent again');
  assert.match(said.join('\n'), /the save was refused \(HTTP 400: Bad Request\), try 1 of 3; the page document is read again/);
  assert.match(said.join('\n'), /the save went through on try 2 of 3/);
});

test('saveDocument refused 3 times: the page is unchanged and the step fails (the caller then tries again)', async () => {
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'save-'));
  const srv = fakeTab(doc0(), [400, 400, 400]);
  await assert.rejects(saveDocument(srv.tab, 'cid', { backupDir, withSaveLock: lock, log: quiet, retryWaitMs: 0, sleep: async () => {}, change: () => ({ changed: 1 }), check: () => null }), /the save was refused 3 times \(HTTP 400: Bad Request\); the page is unchanged/);
  assert.equal(srv.puts, 3);
  // a page that changed meanwhile is never overwritten by a resend: the backup is put back and the step fails
  const srv2 = fakeTab(doc0(), ['changed', 200]);
  await assert.rejects(saveDocument(srv2.tab, 'cid', { backupDir, withSaveLock: lock, log: quiet, retryWaitMs: 0, sleep: async () => {}, change: () => ({ changed: 1 }), check: () => null }), /refused \(HTTP 409: conflict\) but the page changed \(fields other\); the page document from before was put back/);
  assert.equal(srv2.puts, 2, 'the change was NOT sent again: only the backup was put back');
  assert.deepEqual(JSON.parse(srv2.text), doc0());
});

/** A fake page document: sections with blocks of the given ids. */
const page = (...sections) => ({ regions: [{ sections: sections.map((ids, k) => ({ id: `s${k}`, fluidEngineContext: { gridContents: ids.map((id) => ({ content: { value: { id } } })) } })) }] });
const grid = (d) => d.regions.flatMap((r) => r.sections);

test('DUPLICATE GUARD: a section holding blocks the build did not record stops the page', () => {
  const state = { sections: [{ done: true, ids: { d0b0: 'pic1' } }, { done: true, ids: {} }] };
  const pairs = { '0:1': 'txt1', '0:2': 'btn1' };
  const rec = recordedIds(state, pairs);
  assert.deepEqual([...rec].sort(), ['btn1', 'pic1', 'txt1']);
  // section 1: only recorded blocks -> fine; section 2: 3 blocks from an earlier run (WRK HRD's hero three times)
  const d = page(['pic1', 'txt1', 'btn1'], ['old1', 'old2', 'old3']);
  assert.deepEqual(blockIds(grid(d)[1]), ['old1', 'old2', 'old3']);
  assert.deepEqual(unrecordedBlocks(grid(d), [0], rec), []);
  assert.deepEqual(unrecordedBlocks(grid(d), [0, 1], rec), [{ si: 1, unrecorded: 3, total: 3 }]);
  const said = [];
  assert.throws(() => guardSections('page d-x-home', grid(d), [1], rec, { env: {}, log: (m) => said.push(m) }),
    (e) => e instanceof DuplicateGuardStop && isStop(e) && /^DUPLICATE GUARD: page d-x-home section 2 already has 3 blocks from an earlier run - not adding again/.test(e.message));
  assert.equal(said[0], 'DUPLICATE GUARD: page d-x-home section 2 already has 3 blocks from an earlier run - not adding again');
  // a fresh empty section (what the page-data section step makes) passes
  assert.deepEqual(guardSections('p', grid(page([])), [0], rec, { env: {}, log: quiet }), []);
  // DUPLICATE_OK=1 WITH the owner's board comment "OK SWITCH DUPLICATE_OK" (CHANGED W3b G1: the switch alone no longer
  // works, test/rule-switches.test.js): logged, not stopped
  const okc = [{ id: 'c1', at: new Date().toISOString(), text: 'OK SWITCH DUPLICATE_OK', from: 'board' }];
  const ok = guardSections('p', grid(d), [1], rec, { env: { DUPLICATE_OK: '1', SQSP_CLIENT_ID: 'x' }, comments: okc, log: (m) => said.push(m) });
  assert.equal(ok.length, 1);
  assert.match(said.at(-1), /DUPLICATE_OK=1: adding anyway/);
});

test('the build uses the guard and a stopped build is not run again by itself', () => {
  const read = (f) => fs.readFileSync(path.join(HERE, '..', f), 'utf8');
  const cp = read('squarespace/copy-page.js');
  assert.match(cp, /addBlocksByData\(name, \{ real: true, guard: true/);
  const bd = read('squarespace/build-design.js');
  assert.match(bd, /stage === 'build'[\s\S]{0,200}NOT tried again by itself/);
  assert.doesNotMatch(bd, /^\s*if \(code !== 0 && !fs\.existsSync\(STOP\)\) \{ log\(.*trying once more/m, 'the old retry of every stage (the build too) is gone');
  assert.match(bd, /\} else if \(code !== 0 && !fs\.existsSync\(STOP\)\) \{ log\(.*trying once more/, 'phone and settings keep one more try');
  // a page whose build failed in an earlier run is not queued again unless HALF_BUILT_OK=1 AND the owner's board comment
  // "OK SWITCH HALF_BUILT_OK" (CHANGED W3b G1: the switch alone was enough before)
  assert.match(bd, /stage === 'failed'[\s\S]{0,400}useSwitch\('HALF_BUILT_OK'[\s\S]{0,900}\(halfOk \|\| !halfBuilt\.includes\(n\)\)/);
});

test('exact placement without a built page: measured from the design + the site grid', () => {
  const fx = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'one-system', 'site-measure.json'), 'utf8'));
  const g = fx.foundationStatus.grid;
  // where to measure: the page, the other built pages, then the public page the grid was measured on
  assert.deepEqual(measurePages(null, [], g), ['about']);
  assert.deepEqual(measurePages('new-home', ['new-home', 'new-about', null], g), ['new-home', 'new-about', 'about']);
  assert.deepEqual(measurePages(null, [], { ...g, measuredOn: 'https://x.squarespace.com/' }), ['']);
  assert.deepEqual(measurePages(null, [], { left: 1 }), []);
  assert.equal(pathOf('not a url'), null);
  assert.ok(noSectionError(new Error('no page of the site has a section to measure in')));
  assert.ok(!noSectionError(new Error('Target closed')));
  // no section anywhere: the design's own text boxes, the grid from measure-site-grid, header offset from the grid
  const s = siteFromDesign(fx.texts, { grid: g });
  assert.deepEqual(s.grid, { left: 72, width: 1296, row: 39.17, rowGap: 11 });
  assert.equal(s.headerPad, 96);
  assert.equal(s.from, 'design');
  assert.deepEqual(s.texts, [{ h: 151.2, natW: 604.4, natH: 151.2 }, { h: 22, natW: 230, natH: 22 }, { h: 96, natW: 380.3, natH: 96 }]);
  assert.deepEqual(s.buttons, {});
  // a real measurement made earlier on this site wins for the header offset and the button fills
  const c = siteFromDesign(fx.texts, { grid: g, cache: fx.cache });
  assert.equal(c.headerPad, 104);
  assert.equal(c.buttons.white.primary, 'rgb(20, 20, 20)');
  assert.equal(siteFromDesign([], { grid: { ...g, headerPad: null } }).headerPad, 0);
  assert.throws(() => siteFromDesign(fx.texts, { grid: null }), /measure-site-grid\.mjs/);
  assert.deepEqual(Object.keys(siteCache(c, 'now')), ['headerPad', 'buttons', 'grid', 'vw', 'at']);
});
