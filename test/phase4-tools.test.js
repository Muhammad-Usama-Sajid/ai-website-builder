// PHASE 4, THE TOOLS (owner's 5-phase plan, 10 Dec 2026; the owner's order of 11 Dec 2026) + the tool faults inbox
// item 4. Neutral made-up data only (no client folder is read).
//  inbox 4: a change-only job run from a list OLDER than the live page STOPS before saving (squarespace/live-seen.mjs)
//  16 a Scale edit command (logged, replayed after a fresh start) and a "column x" print (scripts/grid-edit.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { liveFingerprint, staleListCheck, savedRecord, writeLiveRecord, readLiveRecord, liveRecordFile } from '../squarespace/live-seen.mjs';
import { editScale, editBlock, replayEdits, readGrid, designOf, gridLines, columnAt, columnPrint } from '../scripts/grid-edit.mjs';
import { gridBox } from '../squarespace/layout-list.mjs';
import { designVarsOf } from '../scripts/grid-design.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const block = (id, html, d = [2, 8, 1, 3]) => ({ content: { value: { id, definitionName: 'website.components.html', value: { html } } }, layout: { desktop: { start: { x: d[0], y: d[2] }, span: { x: d[1] - d[0], y: d[3] - d[2] } } } });
const doc = (...secs) => ({ regions: [{ sections: secs.map((blocks, i) => ({ id: `s${i}`, fluidEngineContext: { gridContents: blocks } })) }] });

// ---------------------------------------------------------------- inbox 4: the stale list stop
test('the live fingerprint: the same blocks give the same print (ids and order do not count); a change gives another', () => {
  const a = liveFingerprint(doc([block('x1', '<p>Hello</p>'), block('x2', '<p>World</p>', [8, 14, 1, 3])]));
  const b = liveFingerprint(doc([block('y2', '<p>World</p>', [8, 14, 1, 3]), block('y1', '<p>Hello</p>')]));
  assert.equal(a, b, 'new ids and another order: the same page');
  assert.notEqual(a, liveFingerprint(doc([block('x1', '<p>Hello there</p>'), block('x2', '<p>World</p>', [8, 14, 1, 3])])), 'a hand edit of the words');
  assert.notEqual(a, liveFingerprint(doc([block('x1', '<p>Hello</p>', [2, 8, 2, 4]), block('x2', '<p>World</p>', [8, 14, 1, 3])])), 'a block moved by hand');
  assert.match(a, /^[0-9a-f]{16}$/);
});

test('a change-only from a list OLDER than the live page STOPS; from the list of the last save, or a newer list, it goes on', () => {
  const T = Date.parse('2026-12-11T10:00:00Z'); const live = 'aaaa'; const list = 'L1';
  // no record of the live page: the tool cannot know what was changed by hand
  let v = staleListCheck(null, { live, list, listAt: T - 1000, now: T });
  assert.match(v.stop, /no record of the live page/); assert.equal(v.record.fingerprint, live); assert.equal(v.record.list, null);
  // ... the list converted again after that (newer than what was seen): goes on
  assert.equal(staleListCheck(v.record, { live, list: 'L2', listAt: T + 5000, now: T + 9000 }).stop, null);
  // the last save came from this very list (the change-only's own save, or the build): goes on
  const built = { fingerprint: live, at: new Date(T).toISOString(), by: 'quick.mjs zz-all-job.json', list };
  assert.equal(staleListCheck(built, { live, list, listAt: T - 60000, now: T + 1000 }).stop, null);
  // a quick change (no list) AFTER the list was saved: the list does not know it -> STOP (the Stacy calendar case)
  const quick = { fingerprint: live, at: new Date(T).toISOString(), by: 'quick.mjs calendar.json', list: null };
  v = staleListCheck(quick, { live, list, listAt: T - 60000, now: T + 1000 });
  assert.match(v.stop, /LIST OLDER THAN THE LIVE PAGE/); assert.match(v.stop, /quick\.mjs calendar\.json/); assert.equal(v.record, null);
  // ... the list saved after that quick change: goes on
  assert.equal(staleListCheck(quick, { live, list: 'L3', listAt: T + 60000, now: T + 90000 }).stop, null);
  // the live blocks differ from the tool's last save = a hand edit: STOP, even from the list of that save
  v = staleListCheck(built, { live: 'bbbb', list, listAt: T + 60000, now: T + 90000 });
  assert.match(v.stop, /LIVE PAGE CHANGED/); assert.equal(v.record.fingerprint, 'bbbb'); assert.equal(v.record.at, new Date(T + 90000).toISOString());
  // ... and the next run from the same (unconverted) list still stops; a list converted after it goes on
  assert.match(staleListCheck(v.record, { live: 'bbbb', list, listAt: T + 60000, now: T + 99000 }).stop, /LIST OLDER/);
  assert.equal(staleListCheck(v.record, { live: 'bbbb', list: 'L4', listAt: T + 95000, now: T + 99000 }).stop, null);
});

test('the live record file: written after a save, read back', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-'));
  const rec = savedRecord(doc([block('x1', '<p>Hi</p>')]), { by: 'quick.mjs job.json', list: 'L9', now: Date.parse('2026-12-11T00:00:00Z') });
  const f = writeLiveRecord('zzclient', 'zz-page', rec, root);
  assert.equal(f, liveRecordFile('zzclient', 'zz-page', root)); assert.match(f.replace(/\\/g, '/'), /data\/clients\/zzclient\/design\/layout\/build\/zz-page-live\.json$/);
  assert.deepEqual(readLiveRecord('zzclient', 'zz-page', root), rec); assert.equal(readLiveRecord('zzclient', 'other', root), null);
});

test('the stop sits BEFORE the save in build-from-layout (also said by --dry); quick.mjs writes the record after a page save', () => {
  const b = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  const stop = b.indexOf('LS.staleListCheck('); const save = b.indexOf("execFileSync('sh', ['squarespace/quick-queue.sh', SITE, jobFile]");
  assert.ok(stop > 0 && save > stop, 'the check runs before the save queue');
  assert.ok(b.indexOf('CHANGE-ONLY STOPPED') > stop && b.indexOf('--dry: a real run would STOP here') > stop);
  assert.match(b, /job\.fromList = stamp\.listFingerprint/);
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  const saved = q.indexOf("log('page saved and read back')"); const rec = q.indexOf('LS.writeLiveRecord(');
  assert.ok(saved > 0 && rec > saved, 'the record is written after the page save'); assert.match(q, /list: job\.fromList \?\? null/);
});

// ---------------------------------------------------------------- 16: the Scale edit command
const PAGE = `<html><body>
<section><div class="fluid-engine fe-L1 fe" style="--rd:12;--rm:20">
  <div class="fe-block b t p2" style="--d:2/2/5/14;--m:2/2/6/11"><div class="sqs-html-content"><p>Card words here</p></div></div>
  <div class="fe-block b shape fill" style="--d:6/2/8/7;--m:7/2/9/11"><div class="shape">Card</div></div>
</div></section>
</body></html>`;

test('Scale edit: desktop and phone written where the list takes them (data-design / data-mdesign) and drawn at once', () => {
  let r = editScale(PAGE, 's1 Card words', 'd', ['90']);
  assert.deepEqual(r.before, [100, 100]); assert.deepEqual(r.after, [90, 90]);
  let b = readGrid(r.html)[0].blocks[0];
  assert.deepEqual(designOf(b.tag, 'd'), { scale: 90 }); assert.match(b.tag, /--dsx:0\.9;--dsy:0\.9/);
  // the same vars the starter draws from a list's design (scripts/grid-design.mjs designVarsOf)
  assert.ok(designVarsOf({ design: { scale: 90 } }).every((v) => b.tag.includes(v)));
  r = editScale(r.html, 's1 Card words', 'd', ['85']); b = readGrid(r.html)[0].blocks[0];
  assert.deepEqual(r.before, [90, 90]); assert.deepEqual(designOf(b.tag, 'd'), { scale: 85 }); assert.equal((b.tag.match(/--dsx/g) ?? []).length, 1);
  // 100 = no Scale: the field and the vars go
  r = editScale(r.html, 's1 Card words', 'd', ['100']); b = readGrid(r.html)[0].blocks[0];
  assert.doesNotMatch(b.tag, /data-design|--dsx/);
  // a shape: its own phone Scale, x and y apart
  r = editScale(PAGE, 's1 b2', 'm', ['120', '80']); b = readGrid(r.html)[0].blocks[1];
  assert.deepEqual(designOf(b.tag, 'm'), { scale: [120, 80] }); assert.match(b.tag, /--msx:1\.2;--msy:0\.8/);
  assert.throws(() => editScale(PAGE, 's1 b2', 'd', ['0']), /1-1000/); assert.throws(() => editScale(PAGE, 's1 b2', 'x', ['90']), /desktop|phone/);
});

test('Scale edit: a text is never Scaled for the phone (Phase 2 item 9); a desktop edit takes its phone along', () => {
  assert.throws(() => editScale(PAGE, 's1 Card words', 'm', ['85']), /PHONE SCALE on a text/);
  // a text page that had an old phone Scale: the desktop edit drops it (the phone follows the desktop)
  const old = PAGE.replace('class="fe-block b t p2"', 'class="fe-block b t p2" data-mdesign="{&quot;scale&quot;:80}"').replace('--m:2/2/6/11"', '--m:2/2/6/11;--msx:0.8;--msy:0.8"');
  const r = editScale(old, 's1 Card words', 'd', ['90']); const b = readGrid(r.html)[0].blocks[0];
  assert.deepEqual(designOf(b.tag, 'm'), {}); assert.doesNotMatch(b.tag, /--msx|data-mdesign/); assert.match(r.note, /follows the desktop/);
  // the phone set to the desktop's value is allowed (no difference)
  assert.doesNotThrow(() => editScale(r.html, 's1 Card words', 'm', ['90']));
});

test('Scale edit: logged like every edit and REPLAYED after a fresh start (the block found by its words)', () => {
  const r = editBlock(PAGE, 's1 Card words', 'scale', 'd', ['85']);
  const log = [{ cmd: 'scale', block: 's1 Card words', ref: r.ref, dev: 'd', args: ['85'] }, { cmd: 'scale', block: 's1 b2', ref: { section: 1, block: 2, words: 'Card' }, dev: 'm', args: ['110'] }];
  // a fresh start: the page drawn again without the edits, and with another block first (renumbered)
  const fresh = PAGE.replace('<div class="fe-block b t p2"', '<div class="fe-block b line fill" style="--d:2/2/3/4;--m:2/2/3/4"></div>\n  <div class="fe-block b t p2"');
  const re = replayEdits(fresh, log);
  assert.equal(re.skipped.length, 1, 'a ref by words that match 2 blocks is not guessed'); assert.equal(re.done.length, 1);
  const g = readGrid(re.html)[0];
  assert.deepEqual(designOf(g.blocks[1].tag, 'd'), { scale: 85 });
});

// ---------------------------------------------------------------- 16: the "column x" print
test('"column x": the grid lines at one width match the grid box widths of layout-list (desktop and phone)', () => {
  for (const [W, geo] of [[1440, {}], [1440, { maxW: 1160, gutter: 9.722 }], [1024, {}], [390, {}]]) {
    const g = gridLines(W, geo); const L = g.lines; const n = L.length;
    assert.equal(n, W < 768 ? 11 : 27); assert.equal(L[0], 0); assert.equal(L[n - 1], W);
    for (const [c1, c2] of [[2, 3], [2, n - 1], [3, 7], [1, n]]) {
      const box = gridBox([c1, c2, 1, 2], W, { ...geo, phone: W < 768 }).w;
      const ends = c2 === n ? L[c2 - 1] : L[c2 - 1] - g.gap;
      assert.ok(Math.abs(ends - L[c1 - 1] - box) <= 0.3, `${W} [${c1}, ${c2}]: ${ends - L[c1 - 1]} vs ${box}`);
    }
  }
});

test('"column x": a measured x gives the line for a block starting there and for one ending there; the print names the blocks', () => {
  const g = gridLines(1440); const L = g.lines;
  const c = columnAt(L[14] + 3, 1440); // just right of line 15
  assert.deepEqual(c.inside, [15, 16]); assert.equal(c.start.line, 15);
  const e = columnAt(L[15] - g.gap + 2, 1440); assert.equal(e.end.line, 16, 'a block ending at x ends one gap before line 16');
  assert.throws(() => columnAt(-5, 1440), /outside the page/);
  const grid = readGrid(PAGE.replace('--d:2/2/5/14', '--d:2/15/5/16'));
  const out = columnPrint(L[14] + 3, 1440, {}, grid).join('\n');
  assert.match(out, /c1 = 15/); assert.match(out, /s1 b1 "Card words here" starts on line 15/);
  const all = columnPrint(null, 390); assert.equal(all.length, 12); assert.match(all[0], /390px \(phone\): 8 columns/);
});

// ---------------------------------------------------------------- inbox (11 Dec 2026): the old script words part stays
test('a site from before Phase 2 (check version 5 or older) keeps its OLD heading script words part (h1-h4); new sites the new one', async () => {
  const { scriptWordsPart, scriptH3Of, SCRIPT_H3_UNTIL } = await import('../scripts/site-kit.mjs');
  const sw = { font: 'Any Script', color: '#884422' };
  assert.match(scriptWordsPart(sw), /h1 em, \.sqs-html-content h2 em, \.sqs-html-content h4 em \{/, 'new: no h3');
  assert.match(scriptWordsPart(sw, null, null, { h3: true }), /h2 em, \.sqs-html-content h3 em, \.sqs-html-content h4 em \{/, 'old: with h3');
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'p4kit-')); const dir = path.join(site, 'design'); fs.mkdirSync(dir);
  assert.equal(scriptH3Of(dir), false, 'no record = a new site');
  for (const [v, want] of [[4, true], [SCRIPT_H3_UNTIL, true], [6, false], [7, false]]) {
    fs.writeFileSync(path.join(site, 'check-version.json'), JSON.stringify({ version: v }));
    assert.equal(scriptH3Of(dir), want, `check version ${v}`);
  }
});
