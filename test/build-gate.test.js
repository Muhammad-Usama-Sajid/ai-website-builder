// THE GATE (owner 9 Dec 2026, "ROOT CAUSES FIRST"): Services was test-built at "0 basic faults" with 411 faults left,
// among them the hero button at x 0 instead of 140, the pale numbers drawn dark and in another font, the narrow phone
// buttons, the grey band and the seal in a tall card. The grid check had found most of them; only BASIC faults blocked.
// Now the real design faults block a test build (grid-design.mjs blockingFault), a TEST list whose record still has
// them is refused by the builder, a round is never called "clean" with faults, a round drawn in an old shell / kit
// is too old, and the drawing paints the theme colours as Squarespace does (foundation alpha roles), keeps spills,
// and flags a shape drawn under a code part on the same cells. Inline lines only: no client data is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockingFault, blockingFaults, testBuildRefusal, testRecordRefusal, honestNote, parseRounds, staleShellRefusal, shellHashOf, doneRefusal } from '../scripts/grid-design.mjs';
import { designRoomFaults, doubleDrawingFaults, foundationRoleVars, colourPlanCss } from '../scripts/design-from-layout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// real line formats (copied from a look round and a test record)
const BLOCK = [
  '- FAULT DESIGN 1440px s1 PLACE button "book a free consultation": design x 140, grid x 0 (under half a grid step: 28px)',
  '- FAULT DESIGN 1440px s4 PLACE text "emotional reassurance throughout labor": design x 225, grid x 272 (under half a grid step: 28px)',
  '- FAULT DESIGN 1440px s3 COLOUR text "01": design #F2DADF, grid #2B2622',
  '- FAULT DESIGN 1440px s8 COLOUR button "call 617 905 9861": design #6E2A43, grid #2B2622',
  '- FAULT DESIGN 1440px s2 FONT text "01": design 400 italic, grid 500',
  '- FAULT DESIGN 390px s1 SIZE button "book a free consultation": design 346x62, grid 266x60 (under one grid step: 40x35px)',
  '- FAULT DESIGN 1440px s7 TEXT SIZE text "compassionate nonjudgmental support for ": design 22px, grid 29px (+-2px)',
  '- FAULT DESIGN 1440px s2 SECTION HEIGHT: design 176px, grid 265px (under one grid row: 36px)',
  '- FAULT DESIGN 390px s1 CENTRE button "book a free consultation": centred in the design, its middle 156px in the grid (the section\'s middle 195px)',
  '- FAULT DESIGN 390px s7 MISSING shape 346x394 at 22,833: in the approved design, not in the grid drawing',
  '- FAULT DESIGN 1440px s3 MISSING line 480x1 at 140,600: in the approved design, not in the grid drawing',
  '- FAULT DESIGN 1440px s6 SECTION COLOUR: design #E7EEE3, grid #E9EAE5',
  '- FAULT 1440px: s7 b8: the text does not fit its 1 row(s) (needs 69px, the rows give 25px): more rows or fewer words in the list',
  '- FAULT 390px: LOOK 0px box-edge "Emotional reassurance througho" 0px from its box\'s edge: one empty grid row in the LIST (rows), never a hidden gap',
  '- FAULT 1440px: LOOK 0px box-edge "MassHealth" 0px from its box\'s edge: one empty grid row in the LIST (rows), never a hidden gap',
  '- FAULT 1024px: LOOK 12px spill "MassHealth approved": one empty grid row in the LIST (rows), never a hidden gap',
  '- FAULT DESIGN 1440px s1 BASIC OVERLAP text "a" + text "b": 12px',
  '- FAULT DESIGN 1440px s6 DOUBLE DRAWING a shape under the code part "seal"',
  'DESIGN 1440px LOOK 0px box-edge "Emotional reassurance througho" 0px from its box\'s edge: one empty grid row', // record format
  'DESIGN 390px s3 b3: the text does not fit its 2 row(s) (needs 91px, the rows give 59px): more rows', // record format
];
const NOTE = [
  '- FAULT DESIGN 1440px s1 ALIGN text "home services" + button "book a free consultation": the same left line in the design (140px), 140px and 0px in the grid',
  '- FAULT DESIGN 1440px s2 GAP above text "prenatal support": design 3px, grid 31px (under half a grid step: 18px)',
  '- FAULT DESIGN 1440px s3 SPACE BELOW the last element: design 121px, grid 73px (under half a grid step: 18px)',
  '- FAULT DESIGN 1440px s1 LINE HEIGHT text "personalized prenatal": design 32.3px, grid 28.9px (+-2px)',
  '- FAULT DESIGN 1440px s2 LINE BREAKS text "labor birth support": design 1 line(s), grid 2',
  '- FAULT DESIGN 1440px s3 SHAPE picture nursery.jpg 495x583 corners: design 0/200/0/200px, grid drawn by a mask (its corners cannot be measured: draw them as corners)',
  '- FAULT DESIGN 1440px s3 SIZE shape 595x583 at 705,355: design 595x583, grid 574x633 (under one grid step: 56x36px)',
  '- FAULT DESIGN 390px s3 PLACE text "before birth": design x 90, grid x 112 (under half a grid step: 20px)',
  '- FAULT DESIGN 1440px s2 TEXT SIZE text "01": design 26px, grid 29px (+-2px)',
  '- FAULT DESIGN 390px s1 SECTION HEIGHT: design 991px, grid 1067px (under one grid row: 35px)',
  '- FAULT DESIGN 1440px s7 JOINED CARD shape 580x492 at 140,366 + shape 580x492 at 720,366: one card of two parts in the design, apart in the grid',
  '- FAULT 1440px: s4 b4: the text does not fit its 5 row(s) (needs 172px, the rows give 169px): more rows or fewer words in the list',
  '- FAULT 1440px: LOOK 1px one-word-line "x / y": one word alone on the last line',
  // (the 390px phone-space line moved to the PHONE LAYOUT test below: owner, Phase 2 item 10, it blocks now)
  '- FAULT 1440px: LOOK 26px button-gap "a" over the button "b" (one empty grid row in the LIST (rows), never a hidden gap',
  '- FAULT 1440px: LOOK 14px box-edge "card words" 14px from its box\'s edge: one empty grid row in the LIST (rows), never a hidden gap',
  '- FAULT DESIGN 1440px s2 COLOUR text "missing words": design #2B2622, grid #2D2824', // under the colour tolerance
];

test('the gate blocks the real design faults (place, colour, font, size, height, fit, missing, spill, card edge)', () => {
  for (const l of BLOCK) assert.ok(blockingFault(l), `should block: ${l}`);
  assert.equal(blockingFault(BLOCK[0]), 'PLACE');
  assert.equal(blockingFault(BLOCK[4]), 'FONT');
  assert.equal(blockingFault(BLOCK[12]), 'TEXT DOES NOT FIT');
  assert.equal(blockingFault(BLOCK[15]), 'LOOK spill');
});

test('the noise kinds stay notes (align, gap, line breaks, small misses under the rule)', () => {
  for (const l of NOTE) assert.equal(blockingFault(l), null, `should be a note: ${l}`);
  assert.deepEqual(blockingFaults([...NOTE, BLOCK[0]]), [BLOCK[0]]);
});

// PHASE 2 item 10 (owner, 10 Dec 2026): "PHONE LAYOUT (the real weak point): vertical alignment and spacing between
// blocks: real faults, not notes, when they're clearly off" (old code: every one of these was a note)
test('phone layout: a phone gap / align line / space below off by a phone row or more, and phone block-gap / phone-space / button-gap, block; small misses and the desktop stay notes', () => {
  const blocks = [
    '- FAULT 390px: LOOK 105px phone-space section 2, above the first part: 105px (one empty row = 35px): phone rows',
    '- FAULT 390px: LOOK 6px block-gap "a" over "b"',
    '- FAULT 390px: LOOK 4px button-gap "a" over the button "b"',
    '- FAULT DESIGN 390px s2 GAP above text "prenatal support": design 16px, grid 64px (under half a grid step: 18px)',
    '- FAULT DESIGN 390px s1 ALIGN text "a" + text "b": the same left line in the design (24px), 24px and 60px in the grid',
    '- FAULT DESIGN 390px s3 SPACE BELOW the last element: design 40px, grid 100px (under half a grid step: 18px)'];
  assert.deepEqual(blocks.map(blockingFault), ['PHONE LOOK phone-space', 'PHONE LOOK block-gap', 'PHONE LOOK button-gap', 'PHONE GAP', 'PHONE ALIGN', 'PHONE SPACE BELOW']);
  for (const l of ['- FAULT DESIGN 390px s2 GAP above text "x": design 16px, grid 30px (x)', '- FAULT DESIGN 390px s1 ALIGN text "a" + text "b": the same left line in the design (24px), 24px and 40px in the grid', '- FAULT 1440px: LOOK 105px phone-space section 2', '- FAULT DESIGN 1440px s2 GAP above text "x": design 3px, grid 90px (x)']) assert.equal(blockingFault(l), null, l);
});

test('a test build is refused while the last round has a blocking fault; notes alone pass', () => {
  const md = (lines) => `## Round 3 (2026-12-09T10:00): ${lines.length} fault(s), page abcdefabcdef\nfixed things\n${lines.join('\n')}\n`;
  const r1 = parseRounds(md([...NOTE, BLOCK[0], BLOCK[2]]));
  assert.match(testBuildRefusal(r1, 'abcdefabcdef'), /2 blocking fault\(s\): 1 PLACE, 1 COLOUR/);
  assert.equal(testBuildRefusal(parseRounds(md(NOTE)), 'abcdefabcdef'), null);
  // the old rule still holds: basic and conversion faults block
  assert.match(testBuildRefusal(parseRounds(md(['- FAULT CONVERSION s1: no way'])), 'abcdefabcdef'), /CONVERSION/);
});

test('a round with faults is never written "clean"', () => {
  assert.match(honestNote('test build: clean round after the re-measure', 411), /NOT CLEAN.*411 fault/);
  assert.equal(honestNote('clean round', 0), 'clean round');
  assert.equal(honestNote('fixed the hero', 3), 'fixed the hero');
});

test('a round drawn in an older shell or kit is too old (hash, or the time for old rounds)', () => {
  const h1 = shellHashOf('<html>a</html>', '{}', '.kit{}'); const h2 = shellHashOf('<html>a</html>', '{}', '.kit{color:red}');
  assert.notEqual(h1, h2);
  const md = `## Round 4 (2026-12-08T19:09): 0 fault(s), page abcdefabcdef, shell ${h1}\nnote\n`;
  const [r] = parseRounds(md);
  assert.equal(r.shell, h1); assert.equal(r.hash, 'abcdefabcdef');
  assert.equal(staleShellRefusal(r, h1), null);
  assert.match(staleShellRefusal(r, h2), /shell or the kit changed after round 4/);
  // an old round (no shell hash): the shell taken again at 20:44 is newer than the round at 19:09
  const [old] = parseRounds('## Round 24 (2026-12-08T19:09): 0 fault(s), page abcdefabcdef\nnote\n');
  assert.equal(old.shell, undefined);
  assert.match(staleShellRefusal(old, h1, Date.parse('2026-12-08T20:44:00Z')), /changed after round 24/);
  assert.equal(staleShellRefusal(old, h1, Date.parse('2026-12-08T18:00:00Z')), null);
  // done still parses the rounds (the shell part does not break the old rules)
  assert.equal(doneRefusal(parseRounds(`${md}## Round 5 (2026-12-08T19:10): 0 fault(s), page abcdefabcdef, shell ${h1}\nn2\n## Round 6 (2026-12-08T19:11): 0 fault(s), page abcdefabcdef, shell ${h1}\nn3\n`), 'abcdefabcdef'), null);
});

test('the builder refuses a TEST list whose record still has blocking faults (record format)', () => {
  const rec = { byKind: { ALIGN: { count: 1, why: [NOTE[0].slice(8)] }, PLACE: { count: 1, why: [BLOCK[0].slice(8)] } }, drawingFaults: { count: 1, byKind: { LOOK: { count: 1, why: [BLOCK[18]] } } } };
  assert.match(testRecordRefusal(rec), /2 blocking fault\(s\): 1 PLACE, 1 LOOK box-edge.*fix them in the grid first/);
  assert.equal(testRecordRefusal({ byKind: { ALIGN: { count: 1, why: [NOTE[0].slice(8)] } } }), null);
  assert.match(testRecordRefusal(null), /no fault record/);
  // the builder calls it before anything is saved (after the method stamp, before the design hash check)
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  const gate = src.indexOf('testRecordRefusal('); const hashCheck = src.indexOf('is not made from this list'); const save = src.indexOf('assertNoHold();', gate);
  assert.ok(gate > 0 && gate < hashCheck && gate < save, 'the gate runs before the saves');
  assert.match(src, /REFUSED \(TEST BUILD\)/);
});

test('the drawing keeps spills and card overflows as faults (the seal spilled at 1024 / 1280)', () => {
  const out = designRoomFaults([{ type: 'spill', ids: 'b1', px: 14, text: 'MassHealth approved' }, { type: 'card-overflow', ids: 'c1', px: 9, text: 'Good to know' }, { type: 'big-text', ids: 'x', px: 1, text: 'n' }]);
  assert.deepEqual(out, ['LOOK 14px spill MassHealth approved', 'LOOK 9px card-overflow Good to know']);
  // a text that needs more rows at 1024 / 360 stays a warning (Squarespace grows the rows; full test 9 Dec 2026)
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'design-from-layout.mjs'), 'utf8');
  assert.match(src, /\(main \? faults : warnings\)\.push\(`\$\{w\}px: \$\{f\.at\}: the text does not fit/);
  assert.match(src, /\.\.\.doubleDrawingFaults\(r\.x\.sections\)/);
});

test('DOUBLE DRAWING: a shape on the same cells as a code part is a fault; a card with a small icon is not', () => {
  const seal = [{ n: 6, blocks: [{ type: 'shape', at: 's6 b1', fill: 'cream', d: [2, 6, 5, 11], m: [1, 6, 3, 8] }, { type: 'code', part: 'seal', d: [2, 6, 5, 11], m: [1, 6, 3, 8] }] }];
  const f = doubleDrawingFaults(seal);
  assert.equal(f.length, 2); assert.match(f[0], /^1440px: s6 DOUBLE DRAWING .*"seal".*100%/); assert.match(f[1], /^390px: s6 DOUBLE DRAWING/);
  assert.equal(blockingFault(f[0]), 'DOUBLE DRAWING');
  const card = [{ n: 2, blocks: [{ type: 'shape', d: [2, 12, 2, 20], m: [1, 9, 2, 20] }, { type: 'code', part: 'icon', d: [3, 5, 3, 5], m: [2, 4, 3, 5] }] }];
  assert.deepEqual(doubleDrawingFaults(card), []);
});

test('the drawing paints the theme colours as Squarespace does: the foundation slot with its alpha', () => {
  const foundation = {
    palette: ['#FFFDF9', '#FAF5EE', '#9C3D5E', '#41594A', '#2B2622'],
    themeRoles: {
      note: 'x',
      primaryButtonBackgroundColor: { color: 'lightAccent', alpha: 1, themes: ['black-bold'] },
      'white-bold': { note: 'light sage = deep sage at 11.5%', siteBackgroundColor: { color: 'darkAccent', alpha: 0.115 }, paragraphMediumColor: { color: 'black', alpha: 0.71 } },
    },
  };
  const v = foundationRoleVars(foundation, ['white-bold', 'black-bold', 'light']);
  assert.deepEqual(v['white-bold'], ['--siteBackgroundColor: rgba(65, 89, 74, 0.115);', '--paragraphMediumColor: rgba(43, 38, 34, 0.71);']);
  assert.deepEqual(v['black-bold'], ['--primaryButtonBackgroundColor: #FAF5EE;']);
  assert.equal(v.light, undefined);
  const colours = { palette: { sageLight: '#E7EEE3', ink: '#2B2622' }, themes: { 'white-bold': { background: 'sageLight', heading: 'ink', body: 'ink' } } };
  const css = colourPlanCss(colours, foundation);
  const rule = /\[data-section-theme="white-bold"\] \{([^}]*)\}/.exec(css)[1];
  // the plan's hex first, the real paint last (it wins): the band is drawn as the site paints it
  assert.ok(rule.indexOf('--siteBackgroundColor: #E7EEE3;') < rule.indexOf('--siteBackgroundColor: rgba(65, 89, 74, 0.115);'));
  // no foundation: as before
  assert.doesNotMatch(colourPlanCss(colours), /rgba/);
});

test('THE DRAWING DRAWS FILL: a phone Fill button is drawn full width on the phone only', async () => {
  const D = await import('../scripts/design-from-layout.mjs');
  assert.equal(D.buttonFillCss('x', { type: 'button' }), '');
  const m = D.buttonFillCss('x', { type: 'button', mfill: true });
  assert.match(m, /max-width:767px\)\{[^@]*\.fe-block-x \.sqs-block-button-element\{display:flex;[^}]*width:100%;height:100%;[^}]*padding-top:0!important;padding-bottom:0!important/, 'a Fill button fills its block both ways, no top / bottom padding (Squarespace static.css .sqs-stretched; 14 Dec 2026)');
  assert.match(m, /min-width:768px\)\{\.fe-block-x \.sqs-block-button-element\{display:inline-block;width:auto/);
  assert.match(D.buttonFillCss('x', { type: 'button', fill: true }), /min-width:768px\)\{[^@]*width:100%;height:100%/);
  assert.equal(D.buttonFillCss('x', { type: 'text', fill: true }), '');
});

test('a text that needs more rows blocks at 1440 / 390, not at 1024 / 360 (Squarespace grows the rows there)', async () => {
  const { blockingFault } = await import('../scripts/grid-design.mjs');
  const at = (w) => `- FAULT ${w}px: s1 b4: the text does not fit its 5 row(s) (needs 173px, the rows give 139px)`;
  assert.equal(blockingFault(at(1440)), 'TEXT DOES NOT FIT');
  assert.equal(blockingFault(at(390)), 'TEXT DOES NOT FIT');
  assert.equal(blockingFault(at(1024)), null);
  assert.equal(blockingFault(at(360)), null);
});

test('A ROUND THAT STOPS EARLY IS NOT PASSED: it says why, and the line blocks every build (Stacy round 2, 9 Dec 2026)', async () => {
  const G = await import('../scripts/grid-design.mjs');
  assert.equal(G.stoppedEarlyLine({ converted: true, drawn: true, compared: true }), null);
  const l = G.stoppedEarlyLine({ converted: true, drawn: false, compared: false, why: 'the drawing stopped: SOFT PHOTO s1 b2' });
  assert.match(l, /^STOPPED EARLY: the page was not drawn, not compared with the approved design \(the drawing stopped: SOFT PHOTO s1 b2\); this round is NOT passed/);
  assert.match(G.stoppedEarlyLine({ converted: false, why: 'the grid page did not convert' }), /not converted, not drawn/);
  assert.equal(G.blockingFault(`- FAULT ${l}`), 'STOPPED EARLY');
  assert.equal(G.faultKind(`- FAULT ${l}`), 'STOPPED EARLY');
  const rounds = [{ n: 2, hash: 'h', note: `## Round 2\n- FAULT LIST the list check: SOFT PHOTO\n- FAULT ${l}` }];
  assert.match(G.testBuildRefusal(rounds, 'h'), /STOPPED EARLY/);
  // the look round adds it whenever it did not convert, draw and compare (source rule)
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'grid-design.mjs'), 'utf8');
  assert.match(src, /const st = stoppedEarlyLine\(ran\); if \(st\) faults\.push\(st\);/);
  assert.match(src, /faults\.push\(\.\.\.m\.faults\); ran\.drawn = true;/);
  assert.match(src, /ran\.compared = true;/);
});
