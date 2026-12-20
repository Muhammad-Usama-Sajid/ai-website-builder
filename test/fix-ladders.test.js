// THE FIX LADDERS for card space, empty gaps and centring (PLAN step 8; owner's video rules 7, 9, 12, 14 Dec 2026).
// Old tool: these faults were found (or not) and fixed BY HAND; no program tried the native repairs. The three real
// cases of 14 Dec 2026 are replayed here on plain grid data (made-up block ids, the real grid places).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  cardFaults, cardOptions, cardInside, withAreas, gapFaults, gapOptions, centreFaults, centreOptions, judge,
  ladderChangeList, layoutProblem, shiftBelow, rowsAfter, nextFault, withOption,
} from '../squarespace/fix-ladders.mjs';
import { textAlignHtml, applyLayoutChanges } from '../squarespace/layout-changes.mjs';

// a measured section on a plain grid: tracks (px per row), row gap, columns of colW + colGap starting at x0
function grid({ rows, base, gap = 11, tall = {}, colW = 46, colGap = 11, x0 = 60 }) {
  const tracks = Array.from({ length: rows }, (_, i) => tall[i] ?? base);
  const y = (L) => tracks.slice(0, L - 1).reduce((s, t) => s + t + gap, 0);
  const x = (L) => x0 + (L - 2) * (colW + colGap);
  const box = (a) => ({ t: y(a[2]), b: y(a[3]) - gap, l: x(a[0]), r: x(a[1]) - colGap });
  return { tracks, y, x, box, sec: (blocks) => ({ n: 1, rows: tracks, rowGap: gap, feL: x(2), feR: x(26) - colGap, blocks }) };
}
const blk = (g, id, kind, area, extra = {}) => { const box = g.box(area); return { id, kind, area, box, vis: { ...box, ...(extra.vis ?? {}) }, ...extra, ...(extra.vis ? { vis: { ...box, ...extra.vis } } : {}) }; };

// ---------------------------------------------------------------- 1. CARD SPACE
// Real case: Services hero cards on the phone, space above / below 35 / 51px; fixed by hand 14 Dec: the title 1 row
// shorter (its text sets the height), the card 1 row shorter, the cards under it moved up; section rows 43 -> 40.
const PHONE_S1 = [
  ['line', 'horizontalrule', [2, 3, 3, 4]], ['label', 'text', [3, 6, 3, 5]], ['head', 'text', [2, 10, 5, 14]],
  ['btn1', 'button', [2, 8, 14, 16]], ['btn2', 'button', [2, 6, 16, 18]], ['panel', 'shape', [2, 10, 19, 41]],
  ['card1', 'shape', [3, 9, 20, 26]], ['icon1', 'image', [4, 5, 21, 22]], ['kick1', 'text', [4, 9, 22, 23]], ['title1', 'text', [4, 9, 23, 25]],
  ['card2', 'shape', [3, 9, 27, 33]], ['icon2', 'image', [4, 5, 28, 29]], ['kick2', 'text', [4, 9, 29, 30]], ['title2', 'text', [4, 9, 30, 32]],
  ['card3', 'shape', [3, 9, 34, 40]], ['icon3', 'image', [4, 5, 35, 36]], ['kick3', 'text', [4, 9, 36, 37]], ['title3', 'text', [4, 8, 37, 39]],
];
const HAND_FIX_390 = { mobileRows: 40, panel: [2, 10, 19, 38], card1: [3, 9, 20, 25], title1: [4, 9, 23, 24], card2: [3, 9, 26, 31], icon2: [4, 5, 27, 28], kick2: [4, 9, 28, 29], title2: [4, 9, 29, 30], card3: [3, 9, 32, 37], icon3: [4, 5, 33, 34], kick3: [4, 9, 34, 35], title3: [4, 8, 35, 36] };

test('card space: a card with 35px above and 51px below its words is a fault, an even one is not', () => {
  const g = grid({ rows: 43, base: 23.4 });
  const blocks = PHONE_S1.map(([id, kind, a]) => blk(g, id, kind, a, /^title/.test(id) ? { vis: { b: g.y(a[2]) + 41 } } : {}));
  const f = cardFaults(g.sec(blocks));
  const c1 = f.find((x) => x.card === 'card1');
  assert.ok(c1, 'card1 is found');
  assert.equal(c1.top, 34); assert.equal(c1.bottom, 51); assert.ok(c1.diff > 8);
  assert.ok(!f.some((x) => x.card === 'panel'), 'the panel (35 / 35 around its cards) is even');
  // the same card with its title filling its rows is even: no fault
  const even = PHONE_S1.map(([id, kind, a]) => blk(g, id, kind, a));
  assert.deepEqual(cardFaults(g.sec(even)), []);
});

test('card space ladder replays the owner-approved hand fix of 14 Dec exactly (3 cards, first rung each time)', () => {
  let blocks = PHONE_S1.map(([id, kind, area]) => ({ id, kind, area }));
  let rows = 43;
  for (const id of ['card1', 'card2', 'card3']) {
    const card = blocks.find((b) => b.id === id);
    const f = { kind: 'card', card: id, inside: cardInside(card, blocks).map((b) => b.id), diff: 16 };
    const opts = cardOptions(f, { rows: Array(rows).fill(23.4), blocks }, 'm');
    assert.match(opts[0].why, /last block 1 row\(s\) shorter .* the blocks under it up/);
    blocks = withAreas(blocks, opts[0].changes); rows = opts[0].rows ?? rows;
  }
  assert.equal(rows, HAND_FIX_390.mobileRows);
  for (const [id, a] of Object.entries(HAND_FIX_390)) if (id !== 'mobileRows') assert.deepEqual(blocks.find((b) => b.id === id).area, a, id);
});

test('card space: more space above = the content up first; the cards of one row change together', () => {
  const blocks = [{ id: 'c', kind: 'shape', area: [2, 10, 2, 10] }, { id: 't', kind: 'text', area: [3, 9, 4, 8] }];
  const up = cardOptions({ card: 'c', inside: ['t'], diff: -30 }, { rows: Array(12).fill(20), blocks }, 'd');
  assert.deepEqual(up[0].changes, { t: [3, 9, 3, 7] });
  const row = [{ id: 'a', kind: 'shape', area: [2, 10, 2, 8] }, { id: 'at', kind: 'text', area: [3, 9, 3, 6] },
    { id: 'b', kind: 'shape', area: [10, 18, 2, 8] }, { id: 'bt', kind: 'text', area: [11, 17, 3, 6] }];
  const both = cardOptions({ card: 'a', inside: ['at'], diff: 20 }, { rows: Array(10).fill(20), blocks: row }, 'd');
  assert.match(both[0].why, /all 2 cards of the row/);
  assert.deepEqual(both[0].changes.b, [10, 18, 2, 7]);
});

// ---------------------------------------------------------------- 2. EMPTY GAPS
// Real case: Services "Social Media Management": text -> button 124px at 1440 (one empty grid row in the grid places).
// The step list next to it [15,25,5,22] was too long for its rows and stretched them; fixed by hand 14 Dec: the list to
// row line 26, its card [14,26,3,24] to 27 (as far under the list as above its first block), 62px.
const DESK_S2 = [
  ['pill', 'shape', [2, 6, 3, 4]], ['tag', 'text', [2, 6, 3, 4]], ['copy', 'text', [2, 11, 4, 11]], ['apply', 'button', [2, 8, 12, 14]],
  ['ask', 'text', [2, 8, 14, 15]], ['photo', 'image', [2, 12, 16, 27]], ['card', 'shape', [14, 26, 3, 24]],
  ['steps-head', 'text', [15, 23, 4, 5]], ['steps', 'text', [15, 25, 5, 22]],
];
function stretchedS2() {
  const tall = {}; for (let i = 4; i <= 20; i++) tall[i] = 37.2; // 140px more than 17 rows of 28.8, spread by Squarespace
  const g = grid({ rows: 29, base: 28.8, tall });
  return g.sec(DESK_S2.map(([id, kind, a]) => {
    const extra = id === 'copy' ? { vis: { b: g.box(a).b - 45 } } : id === 'apply' ? { vis: { t: g.box(a).t + 12 } } : {};
    return blk(g, id, kind, a, extra);
  }));
}

test('empty gap: a text -> button gap of more than one empty row is a fault, and the stretching list is named', () => {
  const sec = stretchedS2();
  const f = gapFaults(sec).find((x) => x.a === 'copy' && x.b === 'apply');
  assert.ok(f && f.fault, 'found');
  assert.ok(f.px > 100, `${f.px}px`);
  assert.deepEqual(f.stretchers.map((s) => [s.id, s.needRows]), [['steps', 4]]);
  // the same page with rows of the grid's own size: no fault
  const g = grid({ rows: 29, base: 28.8 });
  const calm = g.sec(DESK_S2.map(([id, kind, a]) => blk(g, id, kind, a, id === 'apply' ? { vis: { t: g.box(a).t + 12 } } : {})));
  assert.ok(!gapFaults(calm).some((x) => x.a === 'copy' && x.fault));
});

test('empty gap ladder: the first option is the owner-approved hand fix (the list 4 rows longer, its card to 27)', () => {
  const sec = stretchedS2();
  const f = gapFaults(sec).find((x) => x.a === 'copy' && x.b === 'apply');
  const opts = gapOptions(f, sec, 'd');
  assert.deepEqual(opts[0].changes, { steps: [15, 25, 5, 26], card: [14, 26, 3, 27] });
  assert.equal(opts[0].rows, undefined, 'the section rows stay 29 (the photo is still the lowest block)');
  // the next rung: the button and everything under it in its columns up (photo too), the section one row shorter
  const up = opts.find((o) => /1 row\(s\) up/.test(o.why));
  assert.deepEqual(up.changes, { apply: [2, 8, 11, 13], ask: [2, 8, 13, 14], photo: [2, 12, 15, 26] });
  assert.equal(up.rows, 28);
});

test('move up never runs into a block that stays and never leaves a card without what it held', () => {
  const blocks = [{ id: 'a', kind: 'text', area: [2, 10, 2, 4] }, { id: 'b', kind: 'button', area: [2, 6, 6, 8] }, { id: 'side', kind: 'text', area: [5, 14, 4, 6] }];
  assert.equal(layoutProblem(blocks, { b: [2, 6, 5, 7] }), 'b would run into side');
  const card = [{ id: 'c', kind: 'shape', area: [2, 10, 2, 9] }, { id: 't', kind: 'text', area: [3, 9, 3, 8] }];
  assert.equal(layoutProblem(card, { c: [2, 10, 2, 7] }), 'c would no longer hold t');
  assert.deepEqual(shiftBelow(card, {}, 8, -1, [3, 9]), {});
  assert.equal(rowsAfter(card, { c: [2, 10, 2, 8] }, 10), 9);
});

// ---------------------------------------------------------------- 3. CENTRING
// Real case: Home "SERVICES" label [13,16] with a dash on each side [12,13] + [16,17] = 5 columns: never in the middle of
// 24 (the check: its middle 745px, design 720px). The fix: the label one column wider on the left, the left dash with it.
function homeS6() {
  const g = grid({ rows: 23, base: 28.8 });
  const label = blk(g, 'label', 'text', [13, 16, 4, 5], { align: 'center' });
  const mid = (label.box.l + label.box.r) / 2; label.vis = { ...label.vis, l: mid - 45, r: mid + 45 };
  return g.sec([blk(g, 'dashL', 'horizontalrule', [12, 13, 4, 5]), label, blk(g, 'dashR', 'horizontalrule', [16, 17, 4, 5]), blk(g, 'title', 'text', [7, 21, 5, 7], { align: 'center' })]);
}

test('centring: a centred label 5 columns wide with its dashes is half a column off the middle: a fault', () => {
  const f = centreFaults(homeS6(), 'd');
  const x = f.find((y) => y.t === 'label');
  assert.ok(x, 'found'); assert.deepEqual(x.group.sort(), ['dashL', 'dashR', 'label']);
  assert.ok(x.off > 20 && x.off < 35, `${x.off}px right`);
  assert.ok(!f.some((y) => y.t === 'title'), 'the title (columns 7-21) is in the middle');
});

test('centring ladder: one column wider on the left with its dash first, then whole-column moves', () => {
  const sec = homeS6(); const f = centreFaults(sec, 'd').find((y) => y.t === 'label');
  const opts = centreOptions(f, sec, 'd');
  assert.deepEqual(opts[0].changes, { label: [12, 16, 4, 5], dashL: [11, 12, 4, 5] });
  assert.ok(opts.some((o) => o.changes.label?.[0] === 12 && o.changes.dashR?.[0] === 15), 'a move one column left');
});

test('centring: a lone left-aligned text in a centred block next to a centred title gets its own Align centre first', () => {
  const g = grid({ rows: 12, base: 28.8 });
  const t = blk(g, 't', 'text', [8, 20, 3, 4], { align: 'left' }); t.vis = { ...t.vis, r: t.vis.l + 150 };
  const sec = g.sec([t, blk(g, 'h', 'text', [6, 22, 4, 6], { align: 'center' })]);
  const f = centreFaults(sec, 'd').find((y) => y.t === 't');
  assert.ok(f, 'found');
  const opts = centreOptions(f, sec, 'd');
  assert.deepEqual(opts[0], { why: "the text's own Align: centre", changes: {}, align: { t: 'center' } });
});

test('centring stays one column inside its card (rule D6)', () => {
  const g = grid({ rows: 12, base: 28.8 });
  const c = blk(g, 'c', 'shape', [2, 10, 2, 10]);
  const t = blk(g, 't', 'text', [4, 9, 4, 5], { align: 'center' });
  const sec = g.sec([c, t]);
  const f = centreFaults(sec, 'd').find((y) => y.t === 't');
  assert.ok(f && f.holder === 'c');
  for (const o of centreOptions(f, sec, 'd')) { const a = o.changes.t ?? t.area; assert.ok(a[0] >= 3 && a[1] <= 9, JSON.stringify(a)); }
});

// ---------------------------------------------------------------- the try and the save
test('judge: kept only when the fault shrinks and nothing else appears, grows or wraps', () => {
  const before = { 1440: { faults: [{ key: 'card c', excess: 10 }, { key: 'gap a>b', excess: 4 }], lines: { t: 1 } }, 1024: { faults: [{ key: 'card c', excess: 6 }], lines: { t: 1 } } };
  const fixed = { 1440: { faults: [{ key: 'gap a>b', excess: 4 }], lines: { t: 1 } }, 1024: { faults: [], lines: { t: 1 } } };
  assert.deepEqual(judge(before, fixed, 'card c'), { ok: true, fixedAll: true, gain: 16, why: '' });
  assert.equal(judge(before, { ...fixed, 1024: { faults: [{ key: 'overlap a/b', excess: 5 }], lines: { t: 1 } } }, 'card c').ok, false, 'a new overlap');
  assert.equal(judge(before, { ...fixed, 1024: { faults: [], lines: { t: 2 } } }, 'card c').ok, false, 'a text on 2 lines');
  assert.equal(judge(before, { ...fixed, 1440: { faults: [{ key: 'gap a>b', excess: 9 }], lines: { t: 1 } } }, 'card c').ok, false, 'another gap grew');
  const half = judge(before, { 1440: { faults: [{ key: 'card c', excess: 3 }, { key: 'gap a>b', excess: 4 }], lines: {} }, 1024: { faults: [], lines: {} } }, 'card c');
  assert.equal(half.ok, true); assert.equal(half.fixedAll, false);
});

test('the ladders run gap first, then card, then centre, the biggest first; a tried fault is not tried again', () => {
  const sec = stretchedS2(); const looks = { 1440: [sec] };
  const first = nextFault(looks, 'd');
  assert.equal(first.f.kind, 'gap');
  assert.notEqual(nextFault(looks, 'd', new Set([first.key]))?.key, first.key);
  assert.deepEqual(withOption({ map: { a: [1, 2, 1, 2] }, rows: {}, align: {} }, { changes: { b: [2, 3, 1, 2] }, rows: 9 }, 4), { map: { a: [1, 2, 1, 2], b: [2, 3, 1, 2] }, rows: { 4: 9 }, align: {} });
});

test('the change list for layout-edit.mjs: desktop / phone places, section rows, the text Align', () => {
  const list = ladderChangeList({ d: { map: { yui_3_17_2_1_17_aa: [2, 5, 1, 3] }, rows: { 2: 28 }, align: { yui_3_17_2_1_17_bb: 'center' } }, m: { map: { yui_3_17_2_1_17_aa: [2, 10, 4, 6] }, rows: {}, align: {} } }, { yui_3_17_2_1_17_aa: 2, yui_3_17_2_1_17_bb: 2 });
  assert.deepEqual(list, { sections: [{ n: 2, desktopRows: 28, blocks: [{ id: '17_aa', d: [2, 5, 1, 3], m: [2, 10, 4, 6] }, { id: '17_bb', talign: 'center' }] }] });
});

test('"talign" sets the text block\'s own Align in its html, as Squarespace stores it', () => {
  assert.equal(textAlignHtml('<p class="" style="white-space:pre-wrap;">A</p><h2>B</h2>', 'center'), '<p class="" style="text-align:center;white-space:pre-wrap;">A</p><h2 style="text-align:center;">B</h2>');
  assert.equal(textAlignHtml('<pre style="text-align:left;"><code>X</code></pre>', 'center'), '<pre style="text-align:center;"><code>X</code></pre>');
  assert.throws(() => textAlignHtml('<p>A</p>', 'middle'));
  const doc = { regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 4 }, mobile: { rows: 4 } } },
    gridContents: [{ content: { value: { id: 'yui_1_tx', definitionName: 'website.components.html', value: { html: '<pre><code>LET\'S TALK</code></pre>', source: '<pre><code>LET\'S TALK</code></pre>' } } }, layout: { desktop: { start: { x: 1, y: 0 }, end: { x: 4, y: 1 } }, mobile: { start: { x: 1, y: 0 }, end: { x: 4, y: 1 } } } }] } }] }] };
  const r = applyLayoutChanges(doc, { sections: [{ n: 1, blocks: [{ id: 'tx', talign: 'center' }] }] });
  const v = doc.regions[0].sections[0].fluidEngineContext.gridContents[0].content.value.value;
  assert.equal(v.html, '<pre style="text-align:center;"><code>LET\'S TALK</code></pre>'); assert.equal(v.source, v.html);
  assert.equal(r.touched[0].html, v.html, 'the try shows the new html');
});

test('every page build runs the fix ladders by default, after the short-text fit, before the build record (old: never)', () => {
  const src = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  const lad = src.indexOf("'squarespace/fix-ladders.mjs', SITE, page, '--write'");
  assert.ok(lad > 0, 'build-from-layout.mjs runs fix-ladders.mjs --write');
  assert.ok(lad > src.indexOf("'squarespace/fit-short-texts.mjs', SITE, page, '--write'"), 'after the short-text fit');
  assert.ok(lad < src.lastIndexOf('await writeBuiltRecord(client, page, r.x, recordDoc'), 'before the build record');
  assert.ok(/laddersOn = process\.env\.FIX_LADDERS !== '0'/.test(src) && /if \(laddersOn\) \{\s*try \{ log\(\(await oneMoreTry\(async \(\) => \{ try \{ return node\(\['squarespace\/fix-ladders\.mjs'/.test(src), 'FIX_LADDERS=0 turns it off');
  // the records step after BOTH (the fit and the ladders), so a later change-only does not see the ladders' saves as foreign
  assert.ok(src.indexOf('await fitIntoRecords(') > lad, 'the records are written after the ladders');
});

// THE TRY IN A REAL BROWSER (own headless Chrome): a page built like Squarespace's grid (rows that grow when a text is
// too long for them), the phone hero cards of the real case. The whole ladder loop (measure, try, judge, keep) ends
// with exactly the owner-approved hand fix of 14 Dec.
test('the ladder loop on a real page reproduces the hand fix of the phone hero cards (real Chrome)', async () => {
  const { chromium } = await import('playwright-core');
  const { runLadders, setLadderState, measureLadder } = await import('../squarespace/fix-ladders.mjs');
  const ga = (a) => `${a[2]} / ${a[0]} / ${a[3]} / ${a[1]}`;
  let css = 'body{margin:0;font:16px/1.4 Arial} p,h2{margin:0} .fluid-engine{display:grid;row-gap:11px;column-gap:11px;margin:40px 0;grid-template-columns:minmax(4vw,1fr) repeat(24,minmax(0,50px)) minmax(4vw,1fr);grid-template-rows:repeat(17,minmax(2vw,auto))} @media (max-width:767px){.fluid-engine{grid-template-columns:6vw repeat(8,1fr) 6vw;grid-template-rows:repeat(43,minmax(6vw,auto))}} .fe-block{min-width:0} .sqs-block{height:100%} .sqs-block-button{display:flex;align-items:center} .sqs-block-button a{padding:12px 20px;white-space:nowrap} .sqs-block-image{background:#cdd}\n';
  let html = '';
  const D = { line: [2, 3, 4, 5], label: [3, 7, 4, 5], head: [2, 14, 5, 13], btn1: [2, 8, 14, 16], btn2: [8, 13, 14, 16], panel: [15, 26, 3, 17] };
  [1, 2, 3].forEach((k) => { const r = 4 + (k - 1) * 4; Object.assign(D, { [`card${k}`]: [16, 25, r, r + 4], [`icon${k}`]: [17, 18, r + 1, r + 2], [`kick${k}`]: [18, 24, r + 1, r + 2], [`title${k}`]: [18, 24, r + 2, r + 3] }); });
  const inner = (id, kind) => (kind === 'text' ? `<div class="sqs-block sqs-block-html"><div class="sqs-html-content">${/^title/.test(id) ? '<p style="line-height:1.3">Social Media<br>Management</p>' : /^head/.test(id) ? '<h2>Three ways to grow</h2>' : '<p style="font-size:12px">MONTHLY</p>'}</div></div>`
    : kind === 'button' ? '<div class="sqs-block sqs-block-button"><a href="#">Book</a></div>' : kind === 'image' ? '<div class="sqs-block sqs-block-image"></div>'
    : kind === 'horizontalrule' ? '<div class="sqs-block sqs-block-horizontalrule"><hr></div>' : '<div class="sqs-block sqs-block-website-component" style="background:#eee"></div>');
  for (const [id, kind, m] of PHONE_S1) { css += `@media (min-width:768px){.fe-block-${id}{grid-area:${ga(D[id])}}} @media (max-width:767px){.fe-block-${id}{grid-area:${ga(m)}}}\n`; html += `<div class="fe-block fe-block-${id}">${inner(id, kind)}</div>`; }
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<!doctype html><html><head><style>${css}</style></head><body><section><div class="fluid-engine">${html}</div></section></body></html>`);
    const at = async (w, st) => { await p.setViewportSize({ width: w, height: w < 600 ? 844 : 900 }); return p.evaluate(({ st: s, setFn, fn }) => { (0, eval)(`(${setFn})`)(s); return (0, eval)(`(${fn})`)(); }, { st, setFn: setLadderState.toString(), fn: measureLadder.toString() }); };
    const res = await runLadders({ at, only: ['card'], say: () => {} });
    assert.deepEqual(res.states.d.map, {}, 'the desktop cards are even: nothing changes there');
    assert.equal(res.states.m.rows[1], HAND_FIX_390.mobileRows);
    for (const [id, a] of Object.entries(HAND_FIX_390)) if (id !== 'mobileRows') assert.deepEqual(res.states.m.map[id] ?? PHONE_S1.find((x) => x[0] === id)[2], a, id);
    assert.equal(res.report.filter((l) => / -> the last block 1 row/.test(l)).length, 3, res.report.join('\n'));
  } finally { await b.close(); }
});

// ---------------------------------------------------------------- TEXT CARDS (first live run, 15 Dec 2026)
// The list's "card" on a text = a text block with its own fill (Squarespace: .sqs-block.sqs-background-enabled). The
// first live run (practice /zz-ladders) measured gaps to the card's WORDS: a heading -> card gap counted the card's
// inner padding (a false NEEDS A LOOK) and on the phone the empty rows under the words of a card were cut as "slack",
// which made 2 of 3 repeated cards shorter than the third.
test('text cards: a gap is measured to the painted card edge, not to its words', () => {
  const g = grid({ rows: 24, base: 36 });
  const head = blk(g, 'head', 'text', [2, 20, 2, 5]);
  const card = blk(g, 'card', 'text', [2, 10, 6, 12], { fill: true, vis: { t: g.y(6) + 60, b: g.y(6) + 120 } });
  assert.deepEqual(gapFaults(g.sec([head, card])).filter((x) => x.fault), [], 'one empty row to the card edge = no fault');
  const plain = { ...card, fill: undefined };
  assert.ok(gapFaults(g.sec([head, plain])).some((x) => x.fault), 'measured to the words (the old way) it is a fault');
});

test('text cards: the empty rows under the words of a stacked card are card space, never cut as slack', () => {
  const g = grid({ rows: 30, base: 23.4 });
  const c1 = blk(g, 'c1', 'text', [2, 10, 5, 12], { fill: true, vis: { t: g.y(5) + 30, b: g.y(5) + 90 } });
  const c2 = blk(g, 'c2', 'text', [2, 10, 13, 18], { fill: true, vis: { t: g.y(13) + 30, b: g.y(13) + 90 } });
  const f = gapFaults(g.sec([c1, c2]));
  assert.ok(!f.some((x) => x.fault), 'two stacked cards one row apart: no gap fault');
  for (const x of f) for (const o of gapOptions(x, g.sec([c1, c2]), 'm')) assert.doesNotMatch(o.why, /text block .* shorter/);
});

test('text cards: more space under the words than above is a card fault; the repeated cards of the row change together', () => {
  const g = grid({ rows: 24, base: 36 });
  const mk = (id, c) => blk(g, id, 'text', [c, c + 8, 10, 16], { fill: true, vis: { t: g.y(10) + 30, b: g.y(10) + 110 } });
  const cards = [mk('k', 2), mk('w', 10), mk('b', 18)];
  const below = blk(g, 'next', 'text', [2, 26, 18, 20]);
  const sec = g.sec([...cards, below]);
  const f = cardFaults(sec).filter((x) => x.textCard);
  assert.equal(f.length, 3); assert.ok(f[0].diff > 8);
  const o = cardOptions(f[0], sec, 'd');
  assert.match(o[0].why, /text card 1 row\(s\) shorter \(all 3 cards of the row\), the blocks under it up/);
  for (const id of ['k', 'w', 'b']) assert.deepEqual(o[0].changes[id].slice(2), [10, 15], id);
  assert.deepEqual(o[0].changes.next.slice(2), [17, 19]);
});

test('the measure marks a text card (native background on the block)', () => {
  const src = fs.readFileSync(new URL('../squarespace/fix-ladders.mjs', import.meta.url), 'utf8');
  assert.match(src, /const tcard = b\.querySelector\('\.sqs-block\.sqs-background-enabled'\);/); // (a painted one only: test below)
});

test('a gap move takes the whole row of cards with it, so the row stays level (live run 15 Dec: only Kitchens moved)', () => {
  const g = grid({ rows: 24, base: 36 });
  const head = blk(g, 'head', 'text', [2, 20, 2, 5]);
  const cards = [['k', 2], ['w', 10], ['b', 18]].map(([id, c]) => blk(g, id, 'text', [c, c + 8, 10, 16], { fill: true }));
  const f = { kind: 'gap', a: 'head', b: 'k', slackRows: 0 };
  const o = gapOptions(f, g.sec([head, ...cards]), 'd');
  assert.ok(o.length);
  for (const opt of o) { const r = ['k', 'w', 'b'].map((id) => (opt.changes[id] ?? cards.find((c) => c.id === id).area)[2]); assert.equal(new Set(r).size, 1, `${opt.why}: rows ${r}`); }
});

test('the ladders judge at the widths of the site\'s check version (v11: 1440 + 390, 1000 only for line breaks)', async () => {
  const { widthsOfVersion } = await import('../squarespace/fix-ladders.mjs');
  assert.deepEqual(widthsOfVersion(11), { widths: { d: [1440, 1000], m: [390] }, breakOnly: [1000] });
  assert.deepEqual(widthsOfVersion(10).widths, { d: [1440, 1024, 768], m: [390] });
  assert.deepEqual(widthsOfVersion(null).breakOnly, []);
  // at a break-only width a new card fault does not refuse a fix; a text that gets more lines does
  const before = { 1440: { faults: [{ key: 'card x', excess: 20 }], lines: { t: 2 } }, 1000: { faults: [], lines: { t: 2 } } };
  const after = { 1440: { faults: [], lines: { t: 2 } }, 1000: { faults: [{ key: 'card y', excess: 9 }], lines: { t: 2 } } };
  assert.equal(judge(before, after, 'card x', { breakOnly: [1000] }).ok, true);
  assert.equal(judge(before, after, 'card x').ok, false, 'without the rule (the old judge) 1000 refused it');
  assert.equal(judge(before, { ...after, 1000: { faults: [], lines: { t: 3 } } }, 'card x', { breakOnly: [1000] }).ok, false);
});

// ---------------------------------------------------------------- THE DESIGN'S OWN SPACES (15 Dec 2026)
// Real case (a live page-only build): 2 cards in one row, design 226px with the words one row in; short words in the
// first card, so the DESIGN's own space is 42 / 100px. Old ladder: "unequal" -> the cards 1 row shorter, then the
// content 1 row up: the icon and the title 0-2px from the card top (gate box-edge x4), twice. And a text -> button gap
// of 79px in the design was cut to one row (49px). Now the design's own spaces are the target.
function twoCardRow() {
  const g = grid({ rows: 25, base: 28.8 });
  const short = (a) => ({ vis: { b: g.box(a).b - 60 } }); // the words end 60px over the block's bottom
  return g.sec([
    blk(g, 'cardA', 'shape', [2, 14, 10, 16]), blk(g, 'iconA', 'image', [3, 4, 11, 12]), blk(g, 'textA', 'text', [4, 13, 11, 15], short([4, 13, 11, 15])),
    blk(g, 'cardB', 'shape', [14, 26, 10, 16]), blk(g, 'iconB', 'image', [15, 16, 11, 12]), blk(g, 'textB', 'text', [16, 25, 11, 15]),
  ]);
}

test('card space: the design\'s own uneven space (short words, 42 / 100px) is no fault; without the design it was', () => {
  const sec = twoCardRow();
  const old = cardFaults(sec).find((f) => f.card === 'cardA');
  assert.ok(old && old.bottom - old.top > 50, 'the old rule (equal space) calls the design a fault');
  sec.design = { cards: { cardA: { top: 42, bottom: 100 }, cardB: { top: 42, bottom: 42 } }, gaps: {} };
  assert.deepEqual(cardFaults(sec), [], 'against the design: nothing to fix');
  // a card that differs from the design's room (the build put the words 2 rows lower) is still a fault
  sec.design.cards.cardA = { top: 42, bottom: 42 };
  assert.ok(cardFaults(sec).some((f) => f.card === 'cardA' && f.design));
});

test('card space ladder never moves the content onto the card\'s top row (0-2px from its top, rule D6)', () => {
  const blocks = twoCardRow().blocks.map(({ id, kind, area }) => ({ id, kind, area }));
  const opts = cardOptions({ card: 'cardA', diff: -40 }, { rows: Array(25).fill(28.8), blocks }, 'd');
  for (const o of opts) {
    for (const [id, a] of Object.entries(o.changes)) {
      const card = /A$/.test(id) ? 'cardA' : 'cardB'; if (id === card) continue;
      const top = (o.changes[card] ?? blocks.find((b) => b.id === card).area)[2];
      assert.ok(a[2] > top, `${o.why}: ${id} starts on the card's top row`);
    }
    assert.doesNotMatch(o.why, /content 1 row\(s\) up|card's top 1 row\(s\) lower/);
  }
});

test('empty gap: the design\'s own room above a button (79px) is kept; the old target (one row) cut it', () => {
  const g = grid({ rows: 25, base: 28.8 });
  const a = [2, 14, 5, 13]; const sec = g.sec([blk(g, 'copy', 'text', a, { vis: { b: g.box(a).b - 21 } }), blk(g, 'go', 'button', [2, 10, 14, 16])]);
  const old = gapFaults(sec).find((f) => f.b === 'go');
  assert.ok(old?.fault, `the old target: one row (${old?.target}px) for ${old?.px}px`);
  sec.design = { cards: {}, gaps: { 'gap copy>go': { px: 79 } } };
  assert.ok(!gapFaults(sec).some((f) => f.b === 'go' && f.fault), 'the design asks 79px: no fault');
});

test('designRooms: the design\'s card room and gaps in the ladder\'s own measure (texts paired as in the review)', async () => {
  const { designRooms } = await import('../squarespace/fix-ladders.mjs');
  const lad = [{ n: 1, rows: Array(16).fill(28.8), rowGap: 11, blocks: [
    { id: 'h', kind: 'text', area: [2, 14, 2, 6], box: { t: 1010, b: 1150, l: 100, r: 700 }, vis: { t: 1010, b: 1129, l: 100, r: 650 } },
    { id: 'btn', kind: 'button', area: [2, 8, 7, 8], box: { t: 1200, b: 1240, l: 100, r: 400 }, vis: { t: 1200, b: 1240, l: 100, r: 300 } },
    { id: 'card', kind: 'shape', area: [2, 14, 10, 16], box: { t: 1300, b: 1526, l: 100, r: 700 }, vis: { t: 1300, b: 1526, l: 100, r: 700 } },
    { id: 'tx', kind: 'text', area: [4, 13, 11, 15], box: { t: 1340, b: 1500, l: 160, r: 650 }, vis: { t: 1340, b: 1426, l: 160, r: 600 } },
  ] }];
  const T = (k, t, b, l, r) => ({ k, text: k, t, b, l, r });
  const B = [{ y: 1000, h: 600, words: ['heading', 'go', 'card'], texts: [T('heading', 10, 129, 100, 650), T('go', 212, 228, 120, 280), T('card text', 340, 426, 160, 600)], cards: [{ t: 300, b: 526, l: 100, r: 700 }] }];
  const D = [{ y: 0, h: 600, words: ['heading', 'go', 'card'], texts: [T('heading', 10, 129, 100, 650), T('go', 220, 236, 120, 280), T('card text', 342, 426, 160, 600)], cards: [{ t: 300, b: 526, l: 100, r: 700 }] }];
  const r = designRooms(lad, D, B, 1440);
  assert.deepEqual(r[1].cards.card, { top: 42, bottom: 100 });
  assert.deepEqual(r[1].gaps['gap h>btn'], { px: 79 });
});

test('the ladder loop judges against the design when it has its rooms (no try on the design\'s own space)', async () => {
  const { runLadders } = await import('../squarespace/fix-ladders.mjs');
  const at = async () => [structuredClone(twoCardRow())];
  const widths = { d: [1440], m: [] };
  const plain = await runLadders({ at, only: ['card'], widths, say: () => {} });
  assert.ok(plain.report.some((l) => /card cardA/.test(l)), 'old: the design\'s own space was a fault');
  const rooms = { 1440: { 1: { cards: { cardA: { top: 42, bottom: 100 } }, gaps: {} } } };
  const withDesign = await runLadders({ at, only: ['card'], widths, rooms, say: () => {} });
  assert.deepEqual(withDesign.report, []);
  assert.deepEqual(withDesign.states.d.map, {});
  const src = fs.readFileSync(new URL('../squarespace/fix-ladders.mjs', import.meta.url), 'utf8');
  assert.ok(/const rooms = cid \? await designRoomsOf\(/.test(src) && /runLadders\(\{ at, only, \.\.\.ladderWidths, rooms \}\)/.test(src), 'the real run measures the design first, by default');
});

test('the grid edits log names the tool that moved a block (fit-short-texts or fix-ladders)', async () => {
  const src = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("by: `${f.by ?? 'fit-short-texts'} after the build`"));
  assert.ok(/'fit-short-texts'\), by\(fitSaved\(readJson\(ladFile, null\), after, since\), 'fix-ladders'\)/.test(src));
});

// A PILL IS NO CARD (15 Dec 2026): a pill is a text card (Background on) made see-through, the pill drawn on its words.
// The old measure marked every text card as a filled card, so the card-space ladder made each pill a row shorter and
// lifted the blocks under it. Fails on the old tool: the measure did not look at the card's painted colour.
test('the ladder measure counts a text card as a card only when its background is painted', async () => {
  const { measureLadder } = await import('../squarespace/fix-ladders.mjs');
  const src = measureLadder.toString();
  assert.match(src, /const tcard = b\.querySelector\('\.sqs-block\.sqs-background-enabled'\);/);
  assert.match(src, /if \(tcard && !\/rgba\\\(0, 0, 0, 0\\\)\|transparent\/\.test\(getComputedStyle\(tcard\)\.backgroundColor\)\) rec\.fill = true;/);
});
