// THE GENERAL DESIGN OPTIONS + the 6 section / block looks (owner, 6 Dec 2026): every block's Design options (opacity,
// rotate, scale, offset, skew, blur, blend, border line, drop shadow, corners) and the looks "glows, section divider,
// photo + gradient, turned / faint lines, list section variant, gradient card", in the block list, the design drawing,
// the builder and the save check. These tests fail on the code before (no such fields; every transform refused).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designFaults, designValue, declaredSig, transformSig, designCss, dividerFaults, dividerValue, dividerSvg, photoGradientCss, shapeGradientCss, gradientFaults, listVariantCss, variantFaults, variantHeading } from '../squarespace/design-options.mjs';
import { codeRuleItems, pageCssFaults, siteWidePart } from '../squarespace/code-rules.mjs';
import { componentPartCheck } from '../squarespace/recipes/native-component-css.mjs';
import { expandPage } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { partOf, jobFor, gradientPart, designSigs } from '../squarespace/build-from-layout.mjs';

const nativeColor = (c) => (typeof c === 'object' ? { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: c.palette, alphaModifier: c.alpha ?? 1 } } : { type: 'CUSTOM', hex: c });

test('design options: each block kind takes only its own Design tab options; the phone only transforms', () => {
  assert.deepEqual(designFaults({ blur: 40, blend: 'screen', opacity: 60 }, 'g', { type: 'shape' }), []);
  assert.deepEqual(designFaults({ rotate: 90, opacity: 35 }, 'l', { type: 'line' }), []);
  assert.match(designFaults({ blur: 10 }, 'l', { type: 'line' }).join(), /not in a line block's Design tab/);
  assert.match(designFaults({ blend: 'glow' }, 'g', { type: 'shape' }).join(), /blend "glow"/);
  assert.match(designFaults({ blur: 5 }, 'l', { type: 'line', phone: true }).join(), /phone design option "blur"/);
  assert.match(designFaults({ rotate: 9 }, 'a', { type: 'accordion' }).join(), /not in a accordion block's Design tab/);
  assert.match(designFaults({ opacity: 140 }, 'x', { type: 'shape' }).join(), /opacity 0-100/);
});

test('page data: transforms (and the phone\'s own), blur, blend, stroke, drop shadow, corners as the editor stores them', () => {
  const line = { type: 'line', design: { rotate: 90, opacity: 35 }, mdesign: { rotate: 0 } };
  const v = designValue(line, nativeColor);
  assert.equal(v.transforms.rotation.z.value, 90); assert.equal(v.transforms.opacity.value, 35);
  assert.equal(v.breakpointOverrides.system_mobile.transforms.rotation.z.value, 0);
  assert.equal(v.breakpointOverrides.system_mobile.transforms.opacity.value, 35, 'the phone keeps the desktop opacity unless it says its own');
  const glow = designValue({ type: 'shape', design: { blur: { px: 46 }, blend: 'screen', radius: 999, shadow: { angle: 90, distance: 4, blur: 10, color: 'black', alpha: 0.3 } } }, nativeColor);
  assert.deepEqual(glow.containerStyles.blur, { enabled: true, filterType: 'element', blurRadius: { unit: 'px', value: 46 } });
  assert.equal(glow.containerStyles.blendMode, 'screen');
  assert.equal(glow.borderRadii.topLeft.value, 999);
  assert.equal(glow.showDropShadow, true); assert.equal(glow.dropShadow.distance.value, 4);
  assert.equal(designValue({ type: 'shape', design: { blur: { px: 14, mode: 'backdrop' } } }, nativeColor).containerStyles.blur.filterType, 'backdrop');
  // a border line with transparency goes to the save as rgba() (6 Dec 2026: "#B85A258c" was refused by nativeColor)
  const seen = []; designValue({ type: 'shape', design: { stroke: { w: 1, color: '#B85A25/0.55' } } }, (c) => (seen.push(c), c));
  assert.ok(seen.includes('rgba(184,90,37,0.55)'), seen.join(' | '));
});

test('the save lets a transform pass ONLY when the list declared exactly it (no pixel nudges by the back door)', () => {
  const b = { type: 'shape', design: { rotate: 12, scale: 110 } };
  const v = designValue(b, nativeColor);
  const sig = transformSig(v.transforms, v.breakpointOverrides?.system_mobile?.transforms);
  assert.equal(sig, declaredSig(b), 'the declared signature = the built page data\'s');
  const entry = { id: 'blk1', transform: 'desktop rotate 12°', tfaults: ['desktop rotate 12°', 'desktop scale x 110%'], sig };
  assert.equal(codeRuleItems([entry], {}).length, 1, 'undeclared: refused as before');
  assert.equal(codeRuleItems([entry], { reasons: { designs: [sig] } }).length, 0, 'declared: passes');
  const other = { ...entry, sig: transformSig({ ...v.transforms, rotation: { z: { unit: 'deg', value: 13 } } }) };
  assert.equal(codeRuleItems([other], { reasons: { designs: [sig] } }).length, 1, 'a different value is still refused');
  assert.equal(declaredSig({ type: 'shape', design: { blur: 20 } }), '', 'blur / blend alone declare no transform');
});

test('the design drawing draws the options like Squarespace (transform per device, blend, blur)', () => {
  const css = designCss('L1-2', { design: { rotate: 90, opacity: 40, blend: 'screen', blur: 30 }, mdesign: { rotate: 0 } });
  assert.match(css, /\.fe-block\.fe-block-L1-2\{opacity:0\.4;\}/);
  assert.match(css, /@media \(min-width:768px\)\{\.fe-block\.fe-block-L1-2\{transform:rotate\(90deg\);opacity:0\.4;\}\}/);
  assert.match(css, /mix-blend-mode:screen/); assert.match(css, /filter:blur\(30px\)/);
});

test('a phone-only Offset is drawn on the phone only, never at desktop widths (16 Dec 2026)', () => {
  const css = designCss('L1-4', { mdesign: { offset: [-20, 0] } });
  assert.match(css, /@media \(max-width:767px\)\{\.fe-block\.fe-block-L1-4\{transform:translate\(-20px,0px\);\}\}/);
  assert.doesNotMatch(css.replace(/@media[^{]*\{[^{}]*\{[^{}]*\}\}/g, ''), /translate/, 'no transform outside the phone rule');
});

test('section divider: the native divider data, its checks, and its drawing in the next section\'s colour', () => {
  assert.deepEqual(dividerFaults({ type: 'rounded', height: 2, flipY: true }, 's1'), []);
  assert.match(dividerFaults({ type: 'wave' }, 's1').join(), /divider type "wave"/);
  const v = dividerValue({ height: 2, flipY: true });
  assert.equal(v.enabled, true); assert.equal(v.type, 'rounded'); assert.equal(v.height.value, 2); assert.equal(v.isFlipY, true);
  assert.deepEqual(dividerValue(null), { enabled: false });
  assert.match(dividerSvg({ height: 2, flipY: true }, 'red'), /height:2vw[\s\S]*fill="red"/);
});

test('photo + gradient, gradient card, list variant: page CSS the guard allows (no hidden styling)', () => {
  const g = { layers: [{ type: 'radial', at: 'ellipse 44% 70% at 50% 52%', stops: ['#0B2C30/0.9 0%', '#0B2C30/0.2 100%'] }, { type: 'linear', angle: 180, stops: ['black/0.3 0%', 'black/0 40%'] }], m: { layers: [{ type: 'linear', angle: 180, stops: ['black/0.7 0%', 'black/0.95 100%'] }] } };
  assert.deepEqual(gradientFaults(g, 's1'), []);
  const photo = photoGradientCss('section[data-section-id="abc"]', g);
  assert.match(photo, /\.section-background::after\{content:""/); assert.match(photo, /radial-gradient\(ellipse 44% 70% at 50% 52%,rgba\(11,44,48,0\.9\) 0%/);
  assert.match(photo, /@media screen and \(max-width:767px\)/);
  assert.deepEqual(pageCssFaults(photo), [], 'the gradient over the photo is allowed page CSS');
  const card = shapeGradientCss('.fe-block-x1', { angle: 105, stops: ['#4A1F3D 0%', '#B8665E 100%'] }, 22);
  assert.match(card, /::before\{[^}]*border-radius:22px 22px 22px 22px;background-image:linear-gradient\(105deg/);
  assert.deepEqual(pageCssFaults(card), [], 'the gradient card is allowed page CSS');
  assert.ok(siteWidePart(variantHeading('home', 5)), 'a list variant part follows the owner\'s component-variant pattern (LOOK-KIT row 20)');
  assert.equal(listVariantCss('SECTION .list-item{border-radius:12px}', 'section[data-section-id="s5"]'), 'section[data-section-id="s5"] .list-item{border-radius:12px}');
  assert.equal(listVariantCss('/* a note */\nSECTION .a{x:1}\n\n/* another */\nSECTION .b{y:2}', 'S'), 'S .a{x:1}\nS .b{y:2}', 'the file\'s comments never become part headings');
  assert.match(variantFaults('.list-item{color:red}', 'v').join(), /must start with SECTION/);
  assert.match(variantFaults('SECTION .a{font:600 11px/1.4 Inter}', 'v').join(), /divided by the site's LESS/, 'a "/" the LESS would divide');
  assert.deepEqual(variantFaults('SECTION .a{font-size:11px;line-height:1.4;background:url(a/b.png);grid-column:~"1 / -1"}', 'v'), []);
  // the save's CSS guard: a variant part passes only for ONE section and inside the list component
  const S = 'section[data-section-id="6b14cdef29f9ba586c3c1954"]';
  const part = (body) => `/* ${variantHeading('home', 6)} */\n${body}`;
  assert.equal(componentPartCheck(part(listVariantCss('SECTION .list-item{x:1}\nSECTION .user-items-list-simple{y:2}', S))).ok, true);
  assert.equal(componentPartCheck(part(`${S} .header-nav{x:1}`)).ok, false, 'outside the component');
  assert.equal(componentPartCheck(part(`${S} .list-item{x:1}\nsection[data-section-id="aaaaaaaaaaaaaaaaaaaaaaaa"] .list-item{x:1}`)).ok, false, 'two sections');
  assert.equal(componentPartCheck(part('.list-item{x:1}')).ok, false, 'not scoped to its section');
  // the site-wide HEADER part (owner 6 Dec 2026 overnight order): only the header's own classes
  assert.equal(componentPartCheck('/* native component: header */\n.header-nav-list > a{border:1px solid}').ok, true);
  assert.equal(componentPartCheck('/* native component: header */\n.footer a{x:1}').ok, false);
  const gp = gradientPart({ page: 'p', sections: [{ n: 1, list: { variant: 'v.css' } }, { n: 2, blocks: [{ type: 'image', gradient: 'card', img: 'a' }] }] }, ['S1', 'S2'], { readLook: () => 'SECTION .list-item{x:1}', images: {} });
  assert.ok(gp.indexOf('native component: list') > gp.lastIndexOf('fe-block:has'), 'the variant is its own part after the gradient part');
  assert.match(gradientFaults({ layers: [{ type: 'radial', at: 'x', stops: ['white 0%', 'white 100%'] }] }, 's1').join(), /radial "at"/);
});

test('the block list takes the new fields; the builder merges them into the blocks, the job and the CSS part', () => {
  const site = { units: {}, look: { css: [], code: {} }, images: { p: { file: 'img/p.jpg' } } };
  const list = { page: 'p', sections: [
    { theme: 'black', rows: { d: 8, m: 8 }, divider: { type: 'rounded', height: 2, flipY: true },
      background: { img: 'p', overlay: 0, gradient: { angle: 180, stops: ['black/0.5 0%', 'black/0 60%'] } },
      blocks: [
        { key: 'g', type: 'shape', fill: 'accent', d: [2, 8, 1, 4], m: [2, 6, 1, 3], design: { blur: 40, blend: 'screen', opacity: 70 } },
        { key: 'l', type: 'line', d: [10, 12, 2, 5], m: [2, 10, 4, 5], design: { rotate: 90, opacity: 35 }, mdesign: { rotate: 0 } },
        { key: 'c', type: 'shape', fill: 'none', radius: 22, d: [14, 26, 1, 8], m: [2, 10, 5, 8], gradient: { angle: 105, stops: ['#4A1F3D 0%', '#B8665E 100%'] } },
        { key: 't', type: 'text', style: 'p1', words: 'hello', d: [2, 10, 6, 7], m: [2, 10, 6, 7] }] }] };
  const x = expandPage(list, site);
  assert.deepEqual(checkExpanded(x, site, { words: [] }).faults, []);
  const bad = expandPage({ ...list, sections: [{ ...list.sections[0], blocks: [{ ...list.sections[0].blocks[1], design: { blur: 3 } }] }] }, site);
  assert.match(checkExpanded(bad, site, { words: [] }).faults.join(), /not in a line block's Design tab/);
  const ctx = { img: { p: 'IMG1' }, textCS: { padding: {} }, nativeHtml: (h) => h, nativeColor };
  const [g, l, c] = x.sections[0].blocks.map((b) => partOf(b, ctx));
  assert.equal(g.value.containerStyles.blendMode, 'screen'); assert.equal(g.value.containerStyles.blur.blurRadius.value, 40);
  assert.equal(l.value.transforms.rotation.z.value, 90); assert.equal(l.value.breakpointOverrides.system_mobile.transforms.rotation.z.value, 0);
  assert.equal(c.value.backgroundColor.sitePaletteColor.alphaModifier, 0, 'a gradient card has no native fill');
  const job = jobFor(x, site, { step: 'all', secs: [{ id: 'SEC1abcdef12345', blockIds: [], doc: {} }], ctx, client: 'c', designRel: 'd.html' });
  assert.equal(job.changes.sections[0].divider.isFlipY, true);
  assert.deepEqual(job.reasons.designs, designSigs(x)); assert.equal(job.reasons.designs.length, 1, 'only the turned line declares a transform');
  assert.match(gradientPart(x, ['SEC1abcdef12345'], site), /section\[data-section-id="SEC1abcdef12345"\] \.section-background::after/);
});
