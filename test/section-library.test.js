// PHASE 3 (3 Dec 2026, TOOL-FIX-PLAN): the section library (squarespace/recipes/section-parts.mjs) makes NATIVE parts
// only. The old library (archive/phase3-2026-12-03/section-parts-OLD-code-and-scale.mjs, its test in
// archive/phase3-2026-12-03/old-tests/) placed parts with small code blocks and Design > Transforms; these tests fail on
// it: a page built from the library must have 0 hidden-styling items (code-rules.mjs, the save step's check).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../squarespace/recipes/section-parts.mjs';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
import { docFaultKeys, pageSaveRefusal, hiddenStyling } from '../squarespace/code-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const G = { d: { g0: 0, pitch: 38.5, gap: 11 }, m: { g0: 0, pitch: 35, gap: 11 } };
const section = (id) => ({ id, fluidEngineContext: { gridContents: [], gridSettings: { breakpointSettings: { desktop: { rows: 20 }, mobile: { rows: 30 } } } } });
const emptyDoc = () => ({ regions: [{ id: 'r1', sections: [section('s1aaaaaaaaaa'), section('s2bbbbbbbbbb'), section('s3cccccccccc'), section('s4dddddddddd')] }] });

/** A test page from the library: a hero, a card row, a quote, a closing band (the phase 3 proof's sections). */
export function libraryPage() {
  const hero = [
    // W2 (3 Dec 2026): ONE text block for desktop and phone (before: textTwins, a desktop and a phone copy)
    P.text({ grid: G, dc: [2, 15], mc: [2, 10], d: { t: 120, b: 260 }, m: { t: 100, b: 240 }, html: '<h1 style="white-space:pre-wrap;">A calm place to <em>begin</em></h1>' }),
    P.text({ grid: G, dc: [2, 14], mc: [2, 10], d: { t: 280, b: 340 }, m: { t: 260, b: 340 }, html: '<p class="sqsrte-large" style="white-space:pre-wrap;">Native text in the site text styles.</p>' }),
    P.button({ grid: G, dc: [2, 8], mc: [2, 8], d: { t: 370, b: 420 }, m: { t: 360, b: 410 }, text: 'Book a visit', href: '/contact' }),
  ];
  const cards = [0, 1, 2].flatMap((i) => [
    P.shape({ grid: G, dc: [2 + i * 8, 9 + i * 8], mc: [2, 10], d: { t: 80, b: 400 }, m: { t: 60 + i * 340, b: 380 + i * 340 }, fill: '#FAFAF8', radius: 16, ...(i === 1 ? { edge: P.edgeShadow({ side: 'top', px: 4, color: '#BF602E' }) } : { shadow: { blur: 30, distance: 12 } }) }),
    // one block per style here (several native styles in one block are allowed too, owner 8 Dec 2026)
    P.text({ grid: G, dc: [3 + i * 8, 8 + i * 8], mc: [3, 9], d: { t: 110, b: 150 }, m: { t: 90 + i * 340, b: 130 + i * 340 }, html: '<h3 style="white-space:pre-wrap;">Card title</h3>' }),
    P.text({ grid: G, dc: [3 + i * 8, 8 + i * 8], mc: [3, 9], d: { t: 160, b: 200 }, m: { t: 140 + i * 340, b: 180 + i * 340 }, html: '<p style="white-space:pre-wrap;">Short card text.</p>' }),
    P.text({ grid: G, dc: [3 + i * 8, 8 + i * 8], mc: [3, 9], d: { t: 330, b: 370 }, m: { t: 310 + i * 340, b: 350 + i * 340 }, html: P.textLink({ text: 'Read more', href: '/more' }) }),
  ]);
  const quote = [
    P.verticalLine({ dc: [3, 6], mc: [2, 4], d: [4, 5], m: [3, 4] }),
    P.text({ grid: G, dc: [6, 22], mc: [3, 10], d: { t: 100, b: 260 }, m: { t: 80, b: 300 }, html: '<h3 style="white-space:pre-wrap;"><em>"A quote in the site\'s own style."</em></h3>' }),
    P.line({ grid: G, dc: [2, 26], mc: [2, 10], yd: 320, ym: 340 }),
  ];
  const closing = [
    P.text({ grid: G, dc: [5, 23], mc: [2, 10], d: { t: 100, b: 130 }, m: { t: 80, b: 110 }, html: '<pre><code>NEXT STEP</code></pre>' }),
    P.text({ grid: G, dc: [5, 23], mc: [2, 10], d: { t: 140, b: 200 }, m: { t: 120, b: 200 }, html: '<h2 style="text-align:center;white-space:pre-wrap;">Ready when you are</h2>' }),
    P.button({ grid: G, dc: [11, 17], mc: [3, 9], d: { t: 230, b: 280 }, m: { t: 230, b: 280 }, text: 'Get in touch', href: '/contact', style: 'secondary' }),
  ];
  return [hero, cards, quote, closing];
}
const job = (secs) => ({ sections: secs.map((parts, i) => ({ n: i + 1, add: parts.map((p) => p.e) })) });

test('every library part is native: no code block, no transform but a line\'s quarter turn, no inline text style', () => {
  const parts = libraryPage().flat();
  assert.ok(parts.length >= 15);
  for (const p of parts) {
    assert.notEqual(p.e.type, 'code', 'no code block by design');
    const t = p.e.value?.transforms;
    if (t) { assert.equal(p.e.type, 'line'); assert.equal(t.rotation.z.value, 90); assert.equal(t.offset.y.value, 0); assert.equal(t.scale.y.value, 100); }
  }
  // the old makers are gone (they drew with code blocks or Design > Transforms)
  for (const old of ['codeAt', 'hairAt', 'edgeHair', 'shadowAt', 'arrowLink', 'quoteBar', 'surplusSplit', 'phoneFiller', 'exactShape', 'cardPhoto', 'withTop', 'twinStyle', 'padTop', 'topMargin']) assert.equal(P[old], undefined, old);
});

test('a page built from the library has 0 hidden-styling items, and the save step lets it through', () => {
  const doc = emptyDoc(); const before = JSON.stringify(doc);
  applyLayoutChanges(doc, job(libraryPage()));
  assert.equal([...docFaultKeys(doc).keys()].length, 0);
  assert.deepEqual(hiddenStyling({ doc }), []);
  assert.equal(pageSaveRefusal(before, doc), null);
  const kinds = doc.regions[0].sections.flatMap((s) => s.fluidEngineContext.gridContents.map((g) => g.content.value.definitionName.split('.').pop()));
  assert.ok(kinds.includes('button') && kinds.includes('shape') && kinds.includes('horizontalrule') && kinds.includes('html'), kinds.join(','));
  // native shadow and the 0-blur coloured edge are the shape's own settings
  const shapes = doc.regions[0].sections[1].fluidEngineContext.gridContents.filter((g) => /shape/.test(g.content.value.definitionName)).map((g) => g.content.value.value);
  assert.equal(shapes[1].dropShadow.blur.value, 0); assert.equal(shapes[1].dropShadow.angle, 270, 'a TOP edge (practice site 3 Dec 2026: angle 0 drew a LEFT edge)'); assert.equal(shapes[1].dropShadow.distance.value, 4);
  assert.equal(shapes[0].showDropShadow, true); assert.ok(shapes[0].dropShadow.blur.value > 0);
});

test('a hidden style cannot come in through the library: inline sizes and unapproved code parts throw', () => {
  assert.throws(() => P.text({ grid: G, dc: [2, 10], mc: [2, 10], d: { t: 0, b: 50 }, m: { t: 0, b: 50 }, html: '<h2 style="font-size:50px">x</h2>' }), /inline/);
  const icon = '<div class="zz-ic"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg></div><style>.zz-ic{width:48px}</style>';
  assert.throws(() => P.approvedCode({ grid: G, dc: [2, 4], mc: [2, 4], d: { t: 0, b: 50 }, m: { t: 0, b: 50 }, html: icon }), /not on the owner's list/);
  const ok = P.approvedCode({ grid: G, dc: [2, 4], mc: [2, 4], d: { t: 0, b: 50 }, m: { t: 0, b: 50 }, html: icon, page: 'x', allowed: [{ match: 'zz-ic', ownerDecision: 'owner 3 Dec 2026: icons may be code blocks' }] });
  assert.equal(ok.e.type, 'code');
});

test('rows: nearest whole grid rows; a line on the row whose middle is nearest the design y', () => {
  // 80px -> row line 3 (77px); 320px tall -> 9 rows (335.5px, 15.5 off) beats 8 rows (297px, 23 off)
  assert.deepEqual(P.nearRows(G.d, 80, 400), [3, 12]);
  // row 9's middle is 321.75px (8 x 38.5 + 27.5 / 2)
  assert.equal(P.lineRow(G.d, 320), 9);
  const l = P.line({ grid: G, dc: [2, 26], mc: [2, 10], yd: 320, ym: 340 });
  assert.deepEqual(l.e.d, [2, 26, 9, 10]);
});

// CHANGED 6 Dec 2026: the library guide (knowledge/archive/work-orders/native-section-library.md) was deleted with the
// archive (owner's yes); it is in git history, and its test went with it.

// 3 Dec 2026, phase 3 proof (practice site, editor vs live pictures): a colour span inside Monospace showed live but
// NOT in the editor. The library refuses it; a coloured label is Paragraph 3 (the editor shows that span).
test('no colour span inside Monospace (the editor does not show it); in a paragraph it is fine', () => {
  const G2 = { d: { g0: 0, pitch: 38.5, gap: 11 }, m: { g0: 0, pitch: 35, gap: 11 } };
  const box = { grid: G2, dc: [2, 10], mc: [2, 10], d: { t: 0, b: 30 }, m: { t: 0, b: 30 } };
  assert.throws(() => P.text({ ...box, html: `<pre><code>${P.colorSpan('LABEL', '#F4EFE6')}</code></pre>` }), /Monospace/);
  assert.equal(P.text({ ...box, html: `<p class="sqsrte-small" style="white-space:pre-wrap;">${P.colorSpan('LABEL', '#F4EFE6')}</p>` }).e.type, 'text');
});
