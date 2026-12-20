// LOOK RULES + ORIGINAL vs BUILT (owner review of the Wellness build, 6 Dec 2026, part 6 "make it permanent": a check
// with a test for each general fault, so the finish gate catches it on ANY site). Each test uses the values found on
// the real Wellness pages that day (the bad case) and the site's levels (the good case).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shadowFaults, borderFaults, isGlow, docLookItems, cssShadowItems, SHADOW_LEVELS, shadowValue } from '../squarespace/look-rules.mjs';
import { originalDesignFile, cropContrast, hoverItems, lengthItems, lum } from '../scripts/design-vs-built.mjs';

const hsla = (lightness, alpha, saturation = 0.6) => ({ type: 'CUSTOM_COLOR', customColor: { hslaValue: { hue: 200, saturation, lightness, alpha } } });
const px = (value) => ({ unit: 'px', value });

test('SHADOW: the Wellness card shadow (dark teal 34%, distance 24.6) is a fault; the site levels pass', () => {
  const bad = { angle: 90, blur: px(43), distance: px(24.6), color: hsla(0.14, 0.34) };
  const f = shadowFaults(bad);
  assert.ok(f.some((x) => /too dark/.test(x)) && f.some((x) => /too far/.test(x)));
  for (const L of Object.values(SHADOW_LEVELS)) assert.deepEqual(shadowFaults({ angle: L.angle, blur: px(L.blur), distance: px(L.distance), color: hsla(0.31, L.alpha) }), []);
  assert.ok(shadowFaults({ blur: px(6), distance: px(4), color: hsla(0.3, 0.1) }).some((x) => /hard edge/.test(x)));
  assert.ok(shadowFaults({ blur: px(30), distance: px(8), color: hsla(0.05, 0.1, 0) }).some((x) => /grey/.test(x)));
  assert.deepEqual(shadowValue('lift', '#123456'), { angle: 90, distance: 14, blur: 44, color: '#123456', alpha: 0.14 });
});

test('BLUR: a glass (backdrop) blur on a panel is a fault; a glow (element blur 50-60px) is not', () => {
  const panel = { def: 'website.components.shape', v: { containerStyles: { blur: { enabled: true, filterType: 'backdrop', blurRadius: px(14) } }, transforms: { opacity: { value: 74 } } } };
  const glow = { containerStyles: { blur: { enabled: true, filterType: 'element', blurRadius: px(60) }, blendMode: 'screen' } };
  assert.equal(isGlow(panel.v), false);
  assert.equal(isGlow(glow), true);
  const doc = { a: { id: 'p', definitionName: panel.def, value: panel.v }, b: { id: 'g', definitionName: panel.def, value: glow } };
  const items = docLookItems(doc);
  assert.equal(items.filter((x) => /BLUR ON A NORMAL SHAPE/.test(x)).length, 1);
  assert.match(items[0], /block p/);
});

test('BORDER: a dark line is a fault; a light one (or a white line) is not', () => {
  assert.equal(borderFaults({ style: 'solid', thickness: px(1), color: hsla(0.4, 0.6) }).length, 1);
  assert.deepEqual(borderFaults({ style: 'solid', thickness: px(1), color: hsla(0.4, 0.2) }), []);
  assert.deepEqual(borderFaults({ style: 'solid', thickness: px(1), color: hsla(0.97, 1) }), []);
  assert.deepEqual(borderFaults({ style: 'none', thickness: px(2), color: hsla(0.1, 1) }), []);
});

test('CSS SHADOW: the list card shadow and the hard plum edge are faults; a soft level passes', () => {
  assert.ok(cssShadowItems('list', '.x{box-shadow:0 22px 44px -30px rgba(11,44,48,.35)}').length === 1);
  assert.ok(cssShadowItems('list', '.x{box-shadow:0 5px 0 0 #5A2849, 0 8px 28px rgba(120,72,40,.1)}').some((x) => /hard edge/.test(x)));
  assert.deepEqual(cssShadowItems('soft', '.x{box-shadow:0 8px 28px rgba(120,72,40,.10)}'), []);
  assert.equal(cssShadowItems('ring', '.x{box-shadow:inset 0 0 0 1px rgba(0,0,0,.6)}').length, 1);
});

test('ORIGINAL: the side-by-side uses the free design, never a grid redraw (-v2)', () => {
  const files = { '/d/free-design-home.html': '<html>design</html>', '/d/free-design-home-v2.html': '<meta name="layout-list" content="home-v2">' };
  const io = { names: (d) => Object.keys(files).filter((f) => f.startsWith(`${d.replace(/\\/g, '/')}/`) && !f.slice(d.length + 1).includes('/')).map((f) => f.slice(d.length + 1)), read: (f) => files[f.replace(/\\/g, '/')], mtime: () => 0 };
  assert.equal(originalDesignFile('/d', 'home-v2', io).replace(/\\/g, '/'), '/d/free-design-home.html');
  assert.equal(originalDesignFile('/d', 'home', io).replace(/\\/g, '/'), '/d/free-design-home.html');
  assert.equal(originalDesignFile('/d', 'about-v2', io), null);
});

test('HOVER: a hover that turns the link into a solid box (words gone) is a fault', () => {
  const box = Array(400).fill(lum(184, 90, 37)); // a copper box, copper words: one colour
  const words = [...Array(300).fill(lum(251, 247, 240)), ...Array(100).fill(lum(184, 90, 37))];
  assert.ok(cropContrast(box) < 1.1);
  assert.ok(cropContrast(words) > 3);
  const r = hoverItems([{ kind: 'text link', text: 'Read our Google Reviews →', before: cropContrast(words), after: cropContrast(box), changed: true },
    { kind: 'primary button', text: 'Book', before: 5.3, after: 4.6, changed: true }, { kind: 'text link', text: 'x', before: 4, after: 4, changed: false }]);
  assert.equal(r.items.length, 1); assert.match(r.items[0], /Google Reviews/);
  assert.equal(r.notes.length, 1);
});

test('LENGTH: a built page far shorter than the original design is an item', () => {
  assert.equal(lengthItems({ 1440: { design: 5665, built: 900 }, 390: { design: 7295, built: 7000 } }).length, 1);
});

import { accordionItems, accordionValue, accordionStyleVars, siteKitParts, kitColours, ACCORDION_STYLE } from '../squarespace/look-rules.mjs';
import { cssAddCheck } from '../squarespace/recipes/native-component-css.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';
import { levelShadow, designValue } from '../squarespace/design-options.mjs';

test('ACCORDION: the Wellness FAQ (rows 35.2px, lines 100%) is a fault; the site style passes and is what the build sets', () => {
  const bad = { a: { id: 'f', definitionName: 'website.components.accordion', value: { accordionItemPaddingTop: px(35.2), accordionItemPaddingBottom: px(35.2), isDividerEnabled: true, dividerOpacity: 1 } } };
  assert.equal(accordionItems(bad).length, 2);
  const good = { a: { id: 'g', definitionName: 'website.components.accordion', value: accordionValue() } };
  // the page data's wrapper around a block (no settings of its own) is not judged (it was read as lines 100%)
  assert.deepEqual(accordionItems({ w: { id: 'w', definitionName: 'website.components.accordion', value: { id: 'x', value: accordionValue() } } }), []);
  assert.deepEqual(accordionItems(good), []);
  assert.deepEqual(accordionValue().accordionItemPaddingTop, px(ACCORDION_STYLE.accordionItemPaddingTop));
  assert.match(accordionStyleVars('--accordion-item-padding-top: 35.2px;'), /--accordion-item-padding-top:\s*18px;/);
});

test('KIT: the button hover, pill and accordion icon parts pass the CSS guard; the text link hover never fills the box', () => {
  const site = { colours: { palette: { copper: '#B85A25', copperText: '#9A4A22', ivory: '#FBF7F0', peach: '#F2B48F' }, themes: { white: { background: 'ivory', label: 'copperText', button: 'copper' }, dark: { label: 'peach' } } } };
  const c = kitColours(site); assert.deepEqual(c, { accent: '#B85A25', accentText: '#9A4A22', light: '#FBF7F0', onDark: '#F2B48F' });
  // the colour plan's pill role wins (Wellness: deepTeal on ivory; the look check refuses a copper pill)
  const cp = kitColours({ colours: { ...site.colours, palette: { ...site.colours.palette, deepTeal: '#103B3F' }, pill: { fill: 'ivory', text: 'deepTeal' } } });
  assert.equal(cp.pillFill, '#FBF7F0'); assert.equal(cp.pillText, '#103B3F');
  assert.match(siteKitParts(cp).pill, /background: #FBF7F0/); assert.match(siteKitParts(cp).pill, /pre:only-child \* \{ color: #103B3F/);
  const k = siteKitParts(c);
  for (const t of Object.values(k)) assert.equal(cssAddCheck(t, { cssParts }).ok, true, t.slice(0, 80));
  assert.match(k.buttons, /--tertiary:hover \{ background-color: transparent !important/);
  assert.match(k.pill, /border-radius: 15px/);
});

test('SHADOW LEVELS in the design options: "soft" / { level, color } give the native level, tinted, with its alpha', () => {
  assert.equal(levelShadow('nope'), null);
  const v = designValue({ type: 'shape', design: { shadow: { level: 'soft', color: '#0B2C30' } } }, (c) => c);
  assert.equal(v.dropShadow.angle, 90); assert.equal(v.dropShadow.blur.value, 28); assert.equal(v.dropShadow.color, 'rgba(11,44,48,0.1)');
});

import { heroSpaceItems, pillItems, sideLineItems } from '../scripts/design-vs-built.mjs';

test('HERO SPACE: too little space below the hero (Biologic: 159px vs the design 225px) is an item; a match is not', () => {
  assert.equal(heroSpaceItems(1440, { heroBottom: 600, nextTop: 825 }, { heroBottom: 600, nextTop: 759 }).length, 1);
  assert.equal(heroSpaceItems(1440, { heroBottom: 600, nextTop: 825 }, { heroBottom: 600, nextTop: 810 }).length, 0);
  assert.match(heroSpaceItems(390, null, { heroBottom: 600, nextTop: 640 })[0], /TOO LITTLE/);
  assert.match(heroSpaceItems(1440, { heroBottom: 0, nextTop: 200 }, { heroBottom: 0, nextTop: 420 })[0], /TOO MUCH/);
});

test('PILL: the Biologic tags (68px boxes, 15px corners) and plain words are items; a 30px round pill passes', () => {
  const built = [{ text: 'prp', box: { h: 68, w: 100, radius: 15 } }, { text: 'before', box: null }, { text: 'after', box: { h: 30, w: 80, radius: 15 } }];
  const it = pillItems(1440, ['prp', 'before', 'after', 'not on page'], built);
  assert.equal(it.length, 2); assert.match(it[0], /NOT A NEAT PILL/); assert.match(it[1], /PILL MISSING/);
});

test('SIDE LINES: 267px lines are too long; uneven gaps are an item; short even lines pass', () => {
  assert.equal(sideLineItems(1440, [{ heading: 'H', w: 267, side: 'left', gap: 30 }, { heading: 'H', w: 267, side: 'right', gap: 30 }]).length, 2);
  assert.equal(sideLineItems(1440, [{ heading: 'H', w: 80, side: 'left', gap: 30 }, { heading: 'H', w: 80, side: 'right', gap: 60 }]).length, 1);
  assert.equal(sideLineItems(1440, [{ heading: 'H', w: 80, side: 'left', gap: 28 }, { heading: 'H', w: 80, side: 'right', gap: 32 }]).length, 0);
});

import { isAccent, lightPixel } from '../squarespace/logo-light-parts.mjs';
test('LOGO LIGHT PARTS: teal and black words take the light ink, the orange star keeps its colour, alpha kept', () => {
  const ink = [251, 247, 240];
  assert.deepEqual(lightPixel([22, 140, 140, 255], ink), [251, 247, 240, 255]); // teal word
  assert.deepEqual(lightPixel([10, 10, 10, 120], ink), [251, 247, 240, 120]); // black script, half see-through
  assert.equal(isAccent(232, 120, 30), true); // the orange star
  assert.deepEqual(lightPixel([232, 120, 30, 255], ink), [232, 120, 30, 255]);
  assert.deepEqual(lightPixel([0, 0, 0, 0], ink), [0, 0, 0, 0]);
});

import { listOptionFaults, listStyleOptions, listOptionsHtml, styleSizesOf, listJson } from '../squarespace/list-section-data.mjs';
test('LIST OPTIONS: the list title takes the list\'s OWN style (heading-4 + its size), never a CSS size; bad keys are faults', () => {
  assert.deepEqual(listOptionFaults({ titleFontSize: 'heading-4', titleAlignment: 'center', maxColumns: 5 }), []);
  assert.equal(listOptionFaults({ titleFontSize: 'huge' }).length, 1);
  assert.equal(listOptionFaults({ fontColor: 'red' }).length, 1);
  const sizes = styleSizesOf({ fonts: { headings: { px: { 'Heading 4': 25 } }, paragraphs: { px: { 'Paragraph 2': 17 } } } });
  assert.deepEqual(sizes, { 'heading-4': 1.563, 'paragraph-2': 1.063 });
  const uo = { layout: 'simple', simpleOptions: { titleFontSize: 'heading-2', customOptions: { customTitleFontSize: { value: 3, unit: 'rem' } } } };
  const out = listStyleOptions(uo, 'simple', { titleFontSize: 'heading-4', titleAlignment: 'left' }, sizes);
  assert.equal(out.simpleOptions.titleFontSize, 'heading-4'); assert.deepEqual(out.simpleOptions.customOptions.customTitleFontSize, { value: 1.563, unit: 'rem' });
  assert.equal(out.simpleOptions.titleAlignment, 'left');
  const jd = listJson({ userItemsListOptions: uo }, { layout: 'simple', items: [{ title: 'A' }], options: { titleFontSize: 'heading-4' } }, { sizes });
  assert.equal(jd.userItemsListOptions.simpleOptions.customOptions.customTitleFontSize.value, 1.563);
  const h = listOptionsHtml('.list-item-content__title {\n    font-size: 3rem;\n  }\n --title-font-size-value: 3; data-title-alignment="center"', { titleFontSize: 'heading-4', titleAlignment: 'left' }, sizes);
  assert.match(h, /font-size: 1\.563rem;/); assert.match(h, /--title-font-size-value: 1\.563;/); assert.match(h, /data-title-alignment="left"/);
});

import { gradientCardsJob } from '../squarespace/build-from-layout.mjs';
import { removeParts } from '../squarespace/css-parts.mjs';
test('GRADIENT CARDS through the save queue: the job replaces only its own page part and passes the CSS guard', () => {
  const j = gradientCardsJob('home-v2', 'home-v2-gradient-cards.css');
  assert.equal(j.page, 'home-v2'); assert.equal(j.css.add, 'home-v2-gradient-cards.css');
  const live = '/* home-v2 > gradient cards (block list) (start) */\n.fe-block-a .sqs-block-content{position:relative}\n/* end: home-v2 gradient cards (block list) */\n\n/* about-v2 > gradient cards (block list) (start) */\n.fe-block-b .sqs-block-content{position:relative}\n/* end: about-v2 gradient cards (block list) */\n';
  const r = removeParts(live, j.css.replace);
  assert.equal(r.removed.length, 2); assert.match(r.css, /about-v2 > gradient cards/); assert.doesNotMatch(r.css, /home-v2/);
  const part = '/* home-v2 > gradient cards (block list) (start) */\n.fe-block-a .sqs-block-content{position:relative}\n/* end: home-v2 gradient cards (block list) */';
  assert.equal(cssAddCheck(part, { cssParts }).ok, true);
});
