// PILL VARIANTS BY NAME (15 Dec 2026, TOOL FIX "LIVE-SITE PAGE-ONLY pills"): an approved design with 3 pill looks side by
// side (white photo labels, a FILLED status pill in a second colour, OUTLINE tags in a thin frame) had no writer: the
// converter refused every pill whose fill was not colours.pill (ONE fill), and an outline pill could not be told from a
// plain Monospace label. Each test fails on the old tool (no squarespace/pill-variants.mjs; html-to-layout refused the
// second fill; no data-pill; layout-check knew no "pill" field). Neutral made-up data only (BAD-HABITS 18).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pillVariantsOf, pillVariantFaults, filledVariantOf, pillVariantRules, drawingPillCss, pillVariantsPart, pillVariantsHeading } from '../squarespace/pill-variants.mjs';
import { toList } from '../scripts/html-to-layout.mjs';
import { blockStarter } from '../scripts/grid-design.mjs';
import { scopeCss, unLess, asPageKitPart, pageKitFaults, mergePageKit, pageKitOf } from '../squarespace/live-page-only.mjs';

const PAL = { snow: '#FFFFFF', sand: '#F4EFE6', gold: '#D9B45A', plum: '#402A4E', coal: '#1C1A22', fog: '#DAD4DC' };
const PILL = { fill: 'snow', text: 'plum', variants: { status: { fill: 'gold', text: 'coal' }, tag: { outline: 'plum', text: 'plum', alpha: 0.3 }, frame: { outline: 'gold', text: 'plum', mark: 'gold' } } };
const site = (more = {}) => ({ colours: { palette: PAL, themes: { white: { background: 'snow', heading: 'coal', body: 'coal', label: 'plum', line: 'fog', button: 'coal', buttonText: 'snow', overlay: 'coal' } }, photoOverlay: 'coal', pill: PILL }, ...more });
const rgb = (h) => `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')})`;
const mono = (words, { bg, color, pill = null, d = '2/3/3/8' } = {}) => ({ kind: 'text', cls: 'b t mono', kids: 1, inner: words, kidCls: '', color: rgb(color), align: 'start', d, m: d, z: '', dv: null, mv: null, box: { x: 0, y: 0, w: 120, h: 30 }, display: 'block', blockW: 200, pill, card: { bg: bg ? rgb(bg) : 'rgba(0, 0, 0, 0)', radius: 15, padX: 14, color: rgb(color) } });
const read = (blocks) => [{ cls: 'sec', id: 'work', label: 'Work', bg: rgb(PAL.snow), rd: 6, rm: 6, top: 0, bgImg: null, blocks }];

test('colours.pill: the default + variants by name; each variant is checked (names, fill OR outline, contrast)', () => {
  const v = pillVariantsOf(site());
  assert.deepEqual(Object.keys(v), ['default', 'status', 'tag', 'frame']);
  assert.equal(v.status.kind, 'fill'); assert.equal(v.status.hex.fill, '#D9B45A');
  assert.equal(v.tag.kind, 'outline'); assert.equal(v.tag.hex.outline, '#402A4E'); assert.equal(v.tag.alpha, 0.3);
  assert.deepEqual(pillVariantFaults(site().colours), []);
  const bad = pillVariantFaults({ palette: PAL, pill: { fill: 'snow', text: 'plum', variants: { default: { fill: 'gold', text: 'coal' }, Two: { fill: 'gold', text: 'coal' }, both: { fill: 'gold', outline: 'plum', text: 'coal' }, pale: { fill: 'gold', text: 'snow' }, nofield: { text: 'coal' }, off: { fill: 'teal', text: 'coal' }, a: { fill: 'gold', text: 'coal', alpha: 0.5 } } } }).join('\n');
  assert.match(bad, /variants\.default: a variant name/); assert.match(bad, /variants\.Two: a variant name/);
  assert.match(bad, /both: a pill is filled OR outlined/); assert.match(bad, /pale: text snow on gold = [\d.]+:1 contrast/);
  assert.match(bad, /nofield: fill .* or outline .* is missing/); assert.match(bad, /off: fill "teal" is not a name/); assert.match(bad, /variants\.a: alpha .* OUTLINE frame only/);
});

test('the converter: a SECOND filled pill colour is its variant (no fault); an outline pill (data-pill) is a card with the frame colour', () => {
  const r = toList(read([
    mono('PHOTO LABEL', { bg: PAL.snow, color: PAL.plum }),
    mono('ONGOING', { bg: PAL.gold, color: PAL.coal, d: '4/3/5/8' }),
    mono('EEG', { bg: null, color: PAL.plum, pill: 'tag', d: '6/3/7/8' }),
  ]), site(), { page: 'p', title: 'P' });
  assert.deepEqual(r.faults, [], 'the old tool refused the gold status pill: "is not the colour plan\'s pill"');
  const [def, status, tag] = r.list.sections[0].blocks;
  assert.equal(def.pill, undefined, 'the default pill has no name (the kit part draws it)');
  assert.equal(status.pill, 'status'); assert.equal(status.card.fill, '#D9B45A');
  assert.equal(tag.pill, 'tag'); assert.equal(tag.card.fill, '#402A4E', 'an outline pill keeps a card (its frame colour) so the editor shows a pill');
  assert.equal(status.color, undefined); assert.equal(tag.color, undefined);
});

test('the converter: a named pill variant\'s card pads nothing (the pill CSS pads its words); the default pill keeps its padding', () => {
  const r = toList(read([
    mono('PHOTO LABEL', { bg: PAL.snow, color: PAL.plum }),
    mono('ONGOING', { bg: PAL.gold, color: PAL.coal, d: '4/3/5/8' }),
    mono('EEG', { bg: null, color: PAL.plum, pill: 'tag', d: '6/3/7/8' }),
  ]), site(), { page: 'p', title: 'P' });
  const [def, status, tag] = r.list.sections[0].blocks;
  assert.deepEqual(def.card.pad, { d: 7, m: 7 }, 'the default pill: its padding 14px of a 200px block');
  assert.deepEqual(status.card.pad, { d: 0, m: 0 }, 'the old tool padded the card with the pill\'s own 14px again (7%)');
  assert.deepEqual(tag.card.pad, { d: 0, m: 0 });
});

test('the converter: a pill in no plan colours names the variants; a wrong data-pill is a fault; data-pill on a plain label is a fault', () => {
  const f = (b) => toList(read([b]), site(), { page: 'p', title: 'P' }).faults.join('\n');
  assert.match(f(mono('X', { bg: PAL.fog, color: PAL.coal })), /not the colour plan's pill \(plum on snow; variants: status = coal on gold, tag = plum on a plum frame/);
  assert.match(f(mono('X', { bg: null, color: PAL.plum, pill: 'nope' })), /pill variant "nope" \(data-pill\) is not in site\.json colours\.pill\.variants/);
  assert.match(f(mono('X', { bg: PAL.gold, color: PAL.plum, pill: 'status' })), /a "status" pill #402A4E on #D9B45A is not that variant \(status = coal on gold\)/);
  const plain = { ...mono('LABEL', { color: PAL.plum, pill: 'tag' }), card: null };
  assert.match(f(plain), /data-pill="tag" is on a block that is no Monospace text card/);
});

test('the drawing: data-pill on the block; the variant CSS draws on .fe-block[data-pill] with the same rules the build writes', () => {
  const h = blockStarter({ type: 'text', style: 'mono', words: 'EEG', card: { fill: '#402A4E', radius: 15, pad: { d: 4, m: 4 } }, pill: 'tag', d: [3, 8, 2, 3], m: [3, 8, 2, 3] }, site());
  assert.match(h, /data-pill="tag"/);
  assert.match(h, /sqs-background-enabled/);
  const css = drawingPillCss(site());
  assert.match(css, /\.fe-block\[data-pill="tag"\] \.sqs-html-content > pre \{ background: transparent !important; box-shadow: inset 0 0 0 1px rgba\(64,42,78,0\.3\) !important; \}/);
  assert.match(css, /\.fe-block\[data-pill="status"\] \.sqs-html-content > pre \{ background: #D9B45A !important;/);
  assert.match(css, /\.fe-block\[data-pill="frame"\] \.sqs-html-content > pre::before \{ content: ""; .*background: #D9B45A; transform: rotate\(45deg\)/);
  assert.doesNotMatch(css, /data-pill="default"/, 'the default pill is the kit part');
  assert.equal(drawingPillCss({ colours: { palette: PAL, pill: { fill: 'snow', text: 'plum' } } }), '', 'no variants = no drawing CSS (the shell hash stays)');
  assert.equal(pillVariantRules('.x', pillVariantsOf(site()).status), pillVariantRules('.x', pillVariantsOf(site()).status), 'one rule source');
});

test('the build: the variants by the REAL block id, scoped to the page, a clean page kit part; an unknown name or a lost block throws', () => {
  const CID = '0123456789abcdef01234567';
  const part = pillVariantsPart([{ pill: 'status', id: 'aaa111' }, { pill: 'tag', id: 'bbb222' }, { pill: 'default', id: 'ccc333' }, { pill: null, id: 'ddd444' }], site(), 'new-work');
  assert.match(part, new RegExp(`^/\\* ${pillVariantsHeading('new-work').replace(/[()>]/g, '\\$&')} \\(start\\) \\*/`));
  assert.match(part, /\.fe-block-aaa111 \.sqs-html-content > pre \{ \/\* pill status: block aaa111 \*\/ background: #D9B45A !important;/);
  assert.match(part, /\.fe-block-bbb222 \.sqs-html-content > pre \{ \/\* pill tag: block bbb222 \*\/ background: transparent !important;/);
  assert.doesNotMatch(part, /ccc333|ddd444/);
  const scoped = scopeCss(unLess(asPageKitPart(part)), CID);
  assert.deepEqual(pageKitFaults(scoped, { collection: CID }), [], 'every selector names the page; the part is headed "page kit:"');
  const merged = mergePageKit('<script>client()</script>', scoped);
  assert.match(merged, /^<script>client\(\)<\/script>/, "the client's own code stays");
  const again = mergePageKit(merged, scoped);
  assert.equal(pageKitOf(again).inner.split('pill variants (block list) (start)').length - 1, 1, 'a second save replaces the part, never a copy');
  assert.match(mergePageKit(merged, '', { replace: [pillVariantsHeading('new-work')] }), /^<script>client\(\)<\/script>$/, 'a list with no variant any more drops the part');
  assert.equal(pillVariantsPart([{ pill: 'default', id: 'x' }], site(), 'p'), '');
  assert.throws(() => pillVariantsPart([{ pill: 'nope', id: 'x' }], site(), 'p'), /not in site\.json colours\.pill\.variants/);
  assert.throws(() => pillVariantsPart([{ pill: 'status', id: null }], site(), 'p'), /not found once on the saved page/);
});

test('the list check: "pill" is a text field for a Monospace card; a named variant only on a live page-only site (the pills permission is site-wide)', async () => {
  const { checkExpanded } = await import('../scripts/layout-check.mjs');
  const { expandPage } = await import('../squarespace/layout-list.mjs');
  const b = { key: 'tag', type: 'text', style: 'mono', words: 'EEG', card: { fill: '#402A4E', radius: 15, pad: { d: 4, m: 4 } }, pill: 'tag', d: [2, 6, 1, 2], m: [2, 6, 1, 2] };
  const kit = { exists: () => true, read: () => '/* native component: pill */ x{}' };
  const run = (s, blk = b) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 4, m: 4 }, blocks: [blk] }] }, s), s, kit).faults.join('\n');
  const s1 = { ...site(), look: { css: ['pill.css'], code: {} } };
  assert.doesNotMatch(run(s1), /not in the format|field "pill"/, 'the field is known');
  assert.match(run(s1), /PILL VARIANT "tag" on a site-wide CSS site: .*Q-PILL-VARIANTS-SITEWIDE/);
  const live = { ...s1, liveSite: { pageOnly: true } };
  assert.doesNotMatch(run(live), /PILL VARIANT|pill variant/);
  assert.match(run(live, { ...b, pill: 'nope' }), /pill variant "nope" is not in site\.json colours\.pill\.variants \(status, tag, frame\)/);
  assert.match(run(live, { ...b, card: undefined }), /"pill": "tag" is for Monospace in a text card/);
  assert.equal(filledVariantOf(site(), { text: '#1c1a22', fill: '#d9b45a' }), 'status');
  assert.equal(filledVariantOf(site(), { text: '#402A4E', fill: '#FFFFFF' }), 'default');
});

test('round trip in a browser: drawn default + status + outline pills (kit part + variant CSS) -> the converter -> the same list', async () => {
  const { chromium } = await import('playwright-core');
  const { readDesign } = await import('../scripts/html-to-layout.mjs');
  const { siteKitParts, kitColours } = await import('../squarespace/look-rules.mjs');
  const s = site(); const card = (fill) => ({ fill, radius: 15, pad: { d: 4, m: 4 } });
  const blocks = [
    { type: 'text', style: 'mono', words: 'LABEL', card: card('#FFFFFF'), d: [2, 8, 1, 2], m: [2, 8, 1, 2] },
    { type: 'text', style: 'mono', words: 'ONGOING', card: card('#D9B45A'), pill: 'status', d: [2, 8, 3, 4], m: [2, 8, 3, 4] },
    { type: 'text', style: 'mono', words: 'EEG', card: card('#402A4E'), pill: 'tag', d: [2, 8, 5, 6], m: [2, 8, 5, 6] },
  ];
  const kit = `${Object.values(siteKitParts(kitColours(s))).join('\n')}\n${drawingPillCss(s)}`;
  const html = `<!doctype html><style id="look-kit">${kit}</style><style>.fe{display:grid;grid-template-columns:repeat(24,50px);grid-auto-rows:40px}.b{grid-area:var(--d)}</style><section class="sec" data-section-theme="white" style="background:#fff"><div class="fe">${blocks.map((b) => blockStarter(b, s)).join('')}</div></section>`;
  const br = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await br.newPage(); await p.setContent(html);
    const tag = await p.evaluate(() => { const e = document.querySelectorAll('pre')[2]; const c = getComputedStyle(e); return { bg: c.backgroundColor, ring: c.boxShadow }; });
    assert.equal(tag.bg, 'rgba(0, 0, 0, 0)', 'the outline pill is see-through'); assert.match(tag.ring, /rgba\(64, 42, 78, 0\.3\) 0px 0px 0px 1px inset/);
    const r = toList(await p.evaluate(readDesign), s, { page: 'p', title: 'P' });
    assert.deepEqual(r.faults, []);
    assert.deepEqual(r.list.sections[0].blocks.map((b) => [b.pill ?? null, b.card.fill]), [[null, '#FFFFFF'], ['status', '#D9B45A'], ['tag', '#402A4E']]);
  } finally { await br.close(); }
});

test('the live read-back keeps the pill names: the build part marks each block, live-back gives the name back by block id', async () => {
  const { pillNamesOf } = await import('../squarespace/pill-variants.mjs');
  const { blockOf } = await import('../squarespace/live-back.mjs');
  const { nativeColor } = await import('../squarespace/recipes/section-parts.mjs');
  const part = scopeCss(unLess(asPageKitPart(pillVariantsPart([{ pill: 'status', id: 'aaa111' }, { pill: 'tag', id: 'bbb222' }], site(), 'new-work'))), '0123456789abcdef01234567');
  assert.deepEqual(pillNamesOf(part), { aaa111: 'status', bbb222: 'tag' });
  const g = { content: { value: { id: 'bbb222', definitionName: 'website.components.html', value: { html: '<pre><code>EEG</code></pre>', containerStyles: { backgroundEnabled: true, backgroundColor: nativeColor('#402A4E'), padding: { top: 4, right: 4, bottom: 4, left: 4 } } } } }, layout: { desktop: { start: { x: 1, y: 0 }, end: { x: 4, y: 1 } }, mobile: { start: { x: 1, y: 0 }, end: { x: 4, y: 1 } } } };
  assert.equal(blockOf(g, { pillOf: (id) => pillNamesOf(part)[id] ?? null }).block.pill, 'tag');
  assert.equal(blockOf(g, {}).block.pill, undefined);
});

test('a grid page started before the variants gets the current variant CSS in its kit style (replaced, never twice; none = out)', async () => {
  const { withPillsPart } = await import('../squarespace/pill-variants.mjs');
  const page = '<html><head><style id="look-kit">/* kit */ .a{}\n</style></head><body></body></html>';
  const css = drawingPillCss(site());
  const one = withPillsPart(page, css);
  assert.match(one, /\/\* kit \*\/ \.a\{\}\n\/\* drawing: pill variants by name/);
  assert.equal(withPillsPart(one, css), one, 'the same part again = no change (no backup, no new copy)');
  const changed = withPillsPart(one, drawingPillCss({ colours: { ...site().colours, pill: { ...PILL, variants: { status: { fill: 'plum', text: 'snow' } } } } }));
  assert.equal(changed.split('drawing: pill variants by name').length - 1, 2, 'one part (start + end marker), replaced');
  assert.match(changed, /background: #402A4E !important/); assert.doesNotMatch(changed, /data-pill="tag"/);
  assert.equal(withPillsPart(one, ''), page.replace('\n</style>', '\n</style>'), 'no variants any more = the part is taken out');
  assert.equal(withPillsPart(page, ''), page);
});
