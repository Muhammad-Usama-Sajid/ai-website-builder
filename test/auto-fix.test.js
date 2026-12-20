// THE NO-AI AUTO-FIX FOR LOOK ROUNDS (owner-approved plan 19 Dec 2026, built 20 Dec 2026): scripts/auto-fix.mjs on a
// made-up grid page and made-up fault lines in the look round's own wording (neutral data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readGrid } from '../scripts/grid-edit.mjs';
import { loadGrid, parseFault, stepsOf, planFix, applyBatch, scoreOf, betterThan, roundDiff, lookPrint, faultKey, autoFixPass, groupFaults, clearNumber, cardText } from '../scripts/auto-fix.mjs';

await loadGrid();

const PAGE = `<html><body>
<section><div class="fluid-engine fe-L1 fe" style="--rd:12;--rm:20">
  <div class="fe-block b t h2" style="--d:2/2/3/14;--m:2/2/3/11"><div class="sqs-html-content"><h2>A calm start here</h2></div></div>
  <div class="fe-block b t p1" style="--d:4/2/6/14;--m:4/2/7/11"><div class="sqs-html-content"><p>Some words under the heading.</p></div></div>
  <div class="fe-block b btn-b" style="--d:8/2/10/8;--m:9/2/11/11"><a class="btn">Book a call</a></div>
  <div class="fe-block b img fill" style="--d:2/16/11/26;--m:12/2/19/11"><img src="img/oak-table.jpg" alt=""></div>
</div></section>
<section><div class="fluid-engine fe-L2 fe" style="--rd:10;--rm:12">
  <div class="fe-block b t h3" style="--d:2/2/4/12;--m:2/2/4/11"><div class="sqs-html-content"><h3>Second part</h3></div></div>
</div></section>
</body></html>`;
const steps = { 1440: { col: 56, row: 37 }, 390: { col: 40, row: 35 } };

test('fault lines are read per kind, with the numbers they name', () => {
  let f = parseFault('- FAULT 1440px: s1 b2: the text does not fit its 2 row(s) (needs 90px, the rows give 63px): more rows or fewer words in the list');
  assert.equal(f.fix, 'FIT'); assert.equal(f.dev, 'd'); assert.deepEqual(f.target, { s: 1, b: 2 }); assert.equal(f.need, 90); assert.equal(f.give, 63);
  f = parseFault('DESIGN 390px s1 GAP above button "book a call": design 41px, grid 99px (under half a grid step: 20px; the owner\'s one empty row above a button 51px)');
  assert.equal(f.fix, 'GAP'); assert.equal(f.dev, 'm'); assert.deepEqual(f.target, { type: 'button', words: 'book a call' }); assert.equal(f.design, 41); assert.equal(f.grid, 99); assert.equal(f.minGap, 51);
  f = parseFault('DESIGN 1440px s1 PLACE picture oak-table.jpg 600x640: design x 840, grid x 726 (under half a grid step: 28px)');
  assert.equal(f.fix, 'PLACE'); assert.equal(f.axis, 'x'); assert.deepEqual(f.target, { type: 'picture', file: 'oak-table.jpg' });
  f = parseFault('DESIGN 1440px s2 SECTION HEIGHT: design 300px, grid 370px (under one grid row: 37px)');
  assert.equal(f.fix, 'SECTION HEIGHT'); assert.equal(f.section, 2);
  f = parseFault('DESIGN 1440px s1 SPACE BELOW the last element: design 128px, grid 189px (under half a grid step: 20px)');
  assert.equal(f.fix, 'SPACE BELOW');
  f = parseFault('DESIGN 1440px s1 ALIGN text "a calm start here" + button "book a call": the same left line in the design (100px), 113px and 58px in the grid');
  assert.equal(f.fix, 'ALIGN'); assert.equal(f.edge, 'left'); assert.equal(f.other.type, 'button');
  f = parseFault('DESIGN 1440px s1 SIZE picture oak-table.jpg 600x640: design 600x640, grid 715x651 (under one grid step: 56x37px)');
  assert.equal(f.fix, 'SIZE'); assert.equal(f.dw, 600); assert.equal(f.gw, 715);
  f = parseFault('DESIGN 1440px s1 LINE BREAKS text "some words under the heading": design 2 line(s), grid 1');
  assert.equal(f.fix, 'LINE BREAKS');
  f = parseFault('1440px: LOOK 12px button-gap "Some words under the" over the button "BOOK A CALL" (one empty row = 37px): one empty grid row in the LIST (rows), never a hidden gap');
  assert.equal(f.fix, 'BUTTON GAP'); assert.equal(f.target.words, 'book a call');
  f = parseFault('390px: LOOK 110px phone-space section 2, under the last part: 110px (one empty row = 46px): phone rows in the LIST');
  assert.equal(f.fix, 'PHONE SPACE'); assert.equal(f.section, 2);
  // left for the AI: not a number fault, the footer, a width the places do not decide
  assert.equal(parseFault('DESIGN 1440px s1 COLOUR text "x": design #111111, grid #EEEEEE').fix, null);
  assert.equal(parseFault('DESIGN 1440px s1 TEXT SIZE text "x": design 64px, grid 67.8px (+-2px)').fix, null);
  const foot = parseFault('1440px: footer s1 work: the text does not fit its 4 row(s) (needs 147px, the rows give 136px): more rows');
  assert.equal(foot.footer, true); assert.equal(foot.fix, null);
  assert.equal(parseFault('DESIGN 1024px s1 GAP above text "x": design 40px, grid 90px (under half a grid step: 18px)').dev, null);
});

test('the grid step comes from the round\'s own lines, else the defaults', () => {
  const s = stepsOf(['DESIGN 1440px s1 SECTION HEIGHT: design 640px, grid 680px (under one grid row: 40px)', 'DESIGN 390px s1 SIZE picture a.jpg 1x1: design 1x1, grid 1x1 (under one grid step: 44x35px)']);
  assert.equal(s[1440].row, 40); assert.equal(s[1440].col, 56); assert.equal(s[390].col, 44); assert.equal(s[390].row, 35);
});

test('kind -> edit: each number fault gives the grid edit it names (whole grid steps; the edit commands of grid-edit)', () => {
  const at = (h, s, b, dev) => readGrid(h)[s].blocks[b][dev];
  // FIT: 27px short at 37px a row = 1 row more; the rows under it are free -> the block grows
  let p = planFix(parseFault('1440px: s1 b2: the text does not fit its 2 row(s) (needs 90px, the rows give 63px): more rows'), PAGE, steps);
  assert.deepEqual(p.edits, [{ cmd: 'size', s: 0, b: 1, dev: 'd', args: [0, 1] }]);
  // FIT where the block under it sits right below: it moves down with it (phone)
  let r = applyBatch(PAGE, [parseFault('390px: s1 b1: the text does not fit its 1 row(s) (needs 50px, the rows give 24px): more rows')], steps);
  assert.deepEqual(at(r.html, 0, 0, 'm'), [2, 11, 2, 4], 'the heading grows 1 row'); assert.deepEqual(at(r.html, 0, 1, 'm'), [2, 11, 4, 7], 'the free row under it is used');
  r = applyBatch(PAGE, [parseFault('390px: s1 b1: the text does not fit its 1 row(s) (needs 100px, the rows give 24px): more rows')], steps);
  assert.deepEqual(at(r.html, 0, 0, 'm'), [2, 11, 2, 6], '3 rows more'); assert.deepEqual(at(r.html, 0, 1, 'm'), [2, 11, 7, 10], 'the text under it moved down 3 rows');
  assert.deepEqual(at(r.html, 0, 3, 'm'), [2, 11, 15, 22], 'and the picture under it'); assert.equal(readGrid(r.html)[0].rows.m, 23, 'the section 3 rows taller');
  // GAP: the grid gap is 58px too big at 37px a row = the button and what is under it 2 rows up (never under the owner's 51px)
  r = applyBatch(PAGE, [parseFault('DESIGN 1440px s1 GAP above button "book a call": design 41px, grid 99px (under half a grid step: 20px)')], steps);
  assert.deepEqual(at(r.html, 0, 2, 'd'), [2, 8, 6, 8]);
  r = applyBatch(PAGE, [parseFault('DESIGN 1440px s1 GAP above button "book a call": design 41px, grid 99px (under half a grid step: 20px; the owner\'s one empty row above a button 51px)')], steps);
  assert.deepEqual(at(r.html, 0, 2, 'd'), [2, 8, 7, 9], 'one row up only: 62px stays above the owner\'s 51px');
  // PLACE x: 114px to the right = 2 columns
  r = applyBatch(PAGE, [parseFault('DESIGN 1440px s1 PLACE picture oak-table.jpg 400x640: design x 940, grid x 826 (under half a grid step: 28px)')], steps);
  assert.deepEqual(at(r.html, 0, 3, 'd'), [17, 27, 2, 11], '2 columns would leave the grid (line 27 is the edge): the largest step that fits, 1');
  // SECTION HEIGHT: 70px too tall = 2 rows fewer
  r = applyBatch(PAGE, [parseFault('DESIGN 1440px s2 SECTION HEIGHT: design 300px, grid 370px (under one grid row: 37px)')], steps);
  assert.equal(readGrid(r.html)[1].rows.d, 8); assert.equal(r.log[0].cmd, 'rows');
  // never fewer rows than the blocks need
  r = applyBatch(PAGE, [parseFault('DESIGN 1440px s2 SECTION HEIGHT: design 10px, grid 370px (under one grid row: 37px)')], steps);
  assert.equal(readGrid(r.html)[1].rows.d, 3);
  // SIZE of a picture: 2 columns narrower
  r = applyBatch(PAGE, [parseFault('DESIGN 1440px s1 SIZE picture oak-table.jpg 560x333: design 448x333, grid 560x333 (under one grid step: 56x37px)')], steps);
  assert.deepEqual(at(r.html, 0, 3, 'd'), [16, 24, 2, 11]);
  // LINE BREAKS: fewer lines than the design = one column narrower; on the phone never narrower
  r = applyBatch(PAGE, [parseFault('DESIGN 1440px s1 LINE BREAKS text "some words under the heading": design 2 line(s), grid 1')], steps);
  assert.deepEqual(at(r.html, 0, 1, 'd'), [2, 13, 4, 6]);
  assert.match(planFix(parseFault('DESIGN 390px s1 LINE BREAKS text "some words under the heading": design 2 line(s), grid 1'), PAGE, steps).why, /never narrowed/);
  // a name that fits no block, or two, is never guessed
  assert.match(planFix(parseFault('DESIGN 1440px s1 PLACE text "nothing like this": design x 100, grid x 300 (x)'), PAGE, steps).why, /no block/);
  // the edit log entries are the grid-design edit commands (replayable)
  r = applyBatch(PAGE, [parseFault('DESIGN 1440px s1 PLACE text "a calm start here": design x 240, grid x 128 (under half a grid step: 28px)')], steps);
  assert.deepEqual(r.log[0], { cmd: 'move', block: 's1 b1', ref: { section: 1, block: 1, words: 'A calm start here' }, dev: 'd', args: ['2', '0'] });
});

test('a block move never makes a new overlap: the largest step that fits, or left for the AI', () => {
  // the heading 3 rows down would land on the text under it -> not done
  const p = planFix(parseFault('DESIGN 1440px s1 PLACE text "a calm start here": design y 200, grid y 89 (under half a grid step: 18px)'), PAGE, steps);
  assert.ok(p.why || p.edits.every((e) => e.args[1] < 3), 'no step onto the block under it');
});

test('KEEP-ONLY-IF-FEWER: the gate keeps a change only when the faults go down (blocking first), never with a new stop', () => {
  const b = (n) => Array.from({ length: n }, (_, i) => `DESIGN 1440px s1 MISSING text "w${i}": in the approved design, not in the grid drawing`);
  const n = (k) => Array.from({ length: k }, (_, i) => `DESIGN 1440px s1 GAP above text "n${i}": design 10px, grid 60px (under half a grid step: 18px)`);
  assert.equal(scoreOf(b(2)).blocking, 2); assert.equal(scoreOf(n(3)).blocking, 0, 'a desktop gap is a note');
  assert.equal(betterThan(scoreOf([...b(1), ...n(9)]), scoreOf([...b(2), ...n(1)])), true, 'one blocking fewer wins');
  assert.equal(betterThan(scoreOf([...b(2), ...n(1)]), scoreOf([...b(1), ...n(9)])), false, 'one blocking more never');
  assert.equal(betterThan(scoreOf([...b(1), ...n(2)]), scoreOf([...b(1), ...n(3)])), true, 'as many blocking, fewer notes');
  assert.equal(betterThan(scoreOf([...b(1), ...n(3)]), scoreOf([...b(1), ...n(3)])), false, 'the same is not better');
  assert.equal(betterThan(scoreOf(['STOPPED EARLY: the page was not drawn']), scoreOf([...b(5), ...n(40)])), false, 'a round that stopped early is never better');
  const wrap = 'DESIGN 1440px s3 BASIC WRAPPED BUTTON button "ask": breaks onto two lines';
  assert.equal(betterThan(scoreOf([wrap, ...b(1)]), scoreOf([...b(5)])), false, 'fewer blocking in all, but a NEW blocking kind (a trade) is never kept');
  assert.equal(scoreOf(['1440px: footer s1 work: the text does not fit its 4 row(s) (needs 147px, the rows give 136px)']).total, 0, 'the footer is site end work');
});

test('the pass with a fake check: a kind that makes it better is kept (and logged), one that makes it worse is undone', async () => {
  const start = [
    'DESIGN 1440px s2 SECTION HEIGHT: design 300px, grid 370px (under one grid row: 37px)',
    'DESIGN 1440px s1 PLACE text "a calm start here": design x 240, grid x 128 (under half a grid step: 28px)',
    'DESIGN 1440px s1 MISSING text "x": in the approved design, not in the grid drawing',
  ];
  let html = PAGE; const logged = []; const checked = [];
  const io = {
    read: () => html, write: (h) => { html = h; }, logEdits: (e) => logged.push(...e),
    // the fake check: the rows fix removes its fault; the place fix ADDS a blocking fault (an overlap) -> undone
    check: async (h) => { const g = readGrid(h); checked.push(1); const out = [start[2]]; if (g[1].rows.d !== 8) out.push(start[0]); if (g[0].blocks[0].d[0] !== 2) out.push(start[1], 'DESIGN 1440px s1 BASIC OVERLAP text "a calm start here" over text "b"'); else out.push(start[1]); return out; },
  };
  const r = await autoFixPass(io, start, {});
  assert.equal(readGrid(html)[1].rows.d, 8, 'the rows fix is kept');
  assert.equal(readGrid(html)[0].blocks[0].d[0], 2, 'the place fix made it worse: undone');
  assert.equal(r.kept.length, 1); assert.equal(r.kept[0].group, 'ROWS'); assert.equal(r.rejected.length, 1);
  assert.deepEqual(logged.map((e) => e.cmd), ['rows'], 'only kept edits go to the edit log');
  assert.equal(r.score.total, 2); assert.equal(r.byKind['SECTION HEIGHT'].fixed, 1);
});

test('rows: one line per section and device, the space below first', () => {
  const g = groupFaults(['DESIGN 1440px s1 SECTION HEIGHT: design 300px, grid 370px (x)', 'DESIGN 1440px s1 SPACE BELOW the last element: design 10px, grid 80px (x)', 'DESIGN 390px s1 SECTION HEIGHT: design 300px, grid 370px (x)'].map(parseFault), 'ROWS');
  assert.deepEqual(g.map((f) => `${f.fix} ${f.dev}`).sort(), ['SECTION HEIGHT m', 'SPACE BELOW d']);
});

test('ONLY NEW OR CHANGED FAULTS: the AI reads new and changed lines; unchanged ones are one count line (fails on the old full print)', () => {
  const prev = [
    'DESIGN 1440px s1 GAP above text "a": design 10px, grid 60px (under half a grid step: 18px)',
    'DESIGN 1440px s1 PLACE text "b": design x 120, grid x 171 (under half a grid step: 28px)',
    '1440px: s2 b6: the text does not fit its 1 row(s) (needs 28px, the rows give 26px): more rows',
  ];
  const cur = [prev[0], prev[2], 'DESIGN 1440px s1 PLACE text "b": design x 120, grid x 227 (under half a grid step: 28px)', 'DESIGN 390px s3 MISSING text "c": in the approved design, not in the grid drawing'];
  const d = roundDiff(prev, cur);
  assert.equal(d.unchanged.length, 2); assert.deepEqual(d.fresh.map((x) => x.how), ['changed', 'new']);
  assert.match(d.fresh[0].was, /grid x 171/);
  const out = lookPrint(prev, cur, { blocking: () => null }).lines;
  const faultLines = out.filter((l) => /^\s*FAULT/.test(l));
  assert.equal(faultLines.length, 2, 'the old print showed all 4 fault lines; now only the new and the changed one');
  assert.ok(!faultLines.some((l) => l.includes(prev[0])), 'an unchanged fault is not printed again');
  assert.ok(out.some((l) => /2 unchanged fault\(s\) not repeated/.test(l)), 'the unchanged ones are one count line');
  // the first round: everything is printed (nothing to compare with)
  assert.equal(lookPrint([], cur, { blocking: () => null }).lines.filter((l) => /^\s*FAULT/.test(l)).length, 4);
  // the same fault at another width is another fault; s2 b6 keeps its numbers in the key
  assert.notEqual(faultKey('1440px: s2 b6: the text does not fit'), faultKey('390px: s2 b6: the text does not fit'));
  assert.notEqual(faultKey('1440px: s2 b6: x (needs 28px)'), faultKey('1440px: s2 b7: x (needs 28px)'));
});

test('the site footer faults are shown once per site', () => {
  const foot = '1440px: footer s1 work: the text does not fit its 4 row(s) (needs 147px, the rows give 136px): more rows';
  const first = lookPrint([], [foot], { blocking: () => null });
  assert.equal(first.lines.filter((l) => l.includes('footer s1 work')).length, 1); assert.equal(first.footerKeys.length, 1);
  const again = lookPrint([], [foot], { blocking: () => null, footerSeen: new Set(first.footerKeys) });
  assert.equal(again.lines.filter((l) => l.includes('footer s1 work')).length, 0, 'another page of the same site: not again');
  assert.ok(again.lines.some((l) => /1 site footer fault\(s\) not repeated/.test(l)));
});

test('the offline count: a known kind with at least one whole grid step', () => {
  assert.equal(clearNumber(parseFault('DESIGN 1440px s1 GAP above text "a": design 10px, grid 60px (x)')), true);
  assert.equal(clearNumber(parseFault('DESIGN 1440px s1 GAP above text "a": design 10px, grid 25px (x)')), false, 'under half a row: nothing to move');
  assert.equal(clearNumber(parseFault('DESIGN 1440px s1 COLOUR text "a": design #111111, grid #EEEEEE')), false);
});

test('the page card: last round, open blocking kinds, the new / changed list', () => {
  const rounds = [
    { n: 1, at: '2026-12-20T01:00', faults: 1, hash: 'aaaaaaaaaaaa', note: 'first\n- FAULT DESIGN 1440px s1 GAP above text "a": design 10px, grid 60px (x)' },
    { n: 2, at: '2026-12-20T02:00', faults: 2, hash: 'bbbbbbbbbbbb', note: 'second\n- FAULT DESIGN 1440px s1 GAP above text "a": design 10px, grid 60px (x)\n- FAULT DESIGN 1440px s1 MISSING text "z": in the approved design, not in the grid drawing' },
  ];
  const t = cardText({ client: 'c1', page: 'p1', rounds, progressTail: ['did a thing'] });
  assert.match(t, /Round 2 \(2026-12-20T02:00\): 2 fault\(s\), 1 blocking/);
  assert.match(t, /Blocking: 1 MISSING/);
  assert.match(t, /## New or changed in round 2 \(1; 1 unchanged not repeated\)/);
  assert.match(t, /- DESIGN 1440px s1 MISSING text "z"/);
  assert.match(t, /did a thing/);
});
