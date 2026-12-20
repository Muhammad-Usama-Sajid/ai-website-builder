// BEFORE THE STACY SERVICES BUILD (owner 8 Dec 2026), two steps for every site:
// 1. THE COLOUR STEP: "APPLY the client's OWNER-DECISIONS.md colour rules while measuring (not only read them) ... a
//    colour outside the site palette -> the decided mapping, or the nearest site colour that reads on that background."
// 2. ARCH PHOTOS: the image block's native Shape if it has that shape; else "do NOT put photos in code blocks (the
//    client can't swap the photo there). Use a NATIVE image block + block CSS for the corners ... CSS selectors that
//    survive a rebuild (the dead-CSS check must pass)."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colourRules, textColourTo, photoShapeOf, shapeGap, PHOTO_MASKS, maskCss, designSections } from '../scripts/design-grid-match.mjs';
import { cornersCss, photoCornersRules, expandPage } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { blockStarter } from '../scripts/grid-design.mjs';
import { toList } from '../scripts/html-to-layout.mjs';
import { partOf, photoCornerPart, photoCornerHeading } from '../squarespace/build-from-layout.mjs';
import { ownerCssPermission, parsePermissions } from '../squarespace/owner-permissions.mjs';
import { deadCssItems } from '../squarespace/code-rules.mjs';

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const SITE = () => {
  const s = { colours: { palette: { paper: '#FFFDF9', cream: '#FAF5EE', rose: '#9C3D5E', forest: '#41594A', ink: '#2B2622', grey: '#6A605B', mint: '#9DB49A', pink: '#F2DADF', mustard: '#EBC15A' },
    themes: { white: { background: 'paper', heading: 'ink', body: 'ink' }, dark: { background: 'forest', heading: 'paper', body: 'cream' } } }, images: { p1: { file: 'images/p1.jpg', focal: [0.5, 0.4] } }, look: { css: [], code: {} }, units: {} };
  Object.defineProperty(s, '__slots', { value: { white: '#FFFDF9', lightAccent: '#FAF5EE', accent: '#9C3D5E', darkAccent: '#41594A', black: '#2B2622' }, enumerable: false });
  return s;
};

test('colour rules: the decision text -> a mapping by the site list\'s colour names; backgrounds are not text colours', () => {
  const s = SITE();
  const r = colourRules(['Colours: no extra colour codes. Grey paragraphs -> the theme\'s paragraph colour (ink at ~72%); section backgrounds (pink, mint) -> colour THEMES; mint, mustard and pink word colours -> the nearest site colour. No CSS.', 'Buttons: rose fill.', 'Labels #EBC15A -> rose'], s.colours.palette, s.__slots);
  assert.deepEqual([...r].sort(), [['#EBC15A', 'rose'], ['grey', 'theme'], ['mint', 'nearest'], ['mustard', 'nearest'], ['pink', 'nearest']]);
});

test('a text colour outside the site\'s 5: the decision, a muted grey = the theme colour, else the nearest readable site colour', () => {
  const s = SITE(); const rules = colourRules(['grey paragraphs -> the theme\'s paragraph colour', 'mint -> the nearest site colour'], s.colours.palette, s.__slots);
  assert.equal(textColourTo(rgb('#2B2622'), { theme: 'white', site: s, rules }), null, 'one of the 5: as before');
  assert.deepEqual(textColourTo(rgb('#6A605B'), { theme: 'white', site: s, rules }), { to: 'theme', why: "the client's decision" });
  assert.deepEqual(textColourTo(rgb('#9DB49A'), { theme: 'dark', site: s, rules }), { to: 'cream', hex: '#FAF5EE', why: "the client's decision" }, 'mint on the dark section: cream (reads; white is farther)');
  // no decision: a grey between the text colour and the background = the theme colour; a strong colour = the nearest
  // site colour that READS (mustard on white: rose, not cream)
  assert.equal(textColourTo(rgb('#6A605B'), { theme: 'white', site: s }).to, 'theme');
  assert.deepEqual(textColourTo(rgb('#EBC15A'), { theme: 'white', site: s }), { to: 'rose', hex: '#9C3D5E', why: 'the nearest site colour that reads on the section' });
  // in the measure: no colour of its own / the site colour by name, and a mapped line (no "not one of the 5" question)
  const T = (k, hx, y) => ({ kind: 'text', k, tag: 'p', text: `t${k}`, html: `t${k}`, x: 140, y, w: 400, h: 30, lines: 1, align: 'left', color: rgb(hx), font: { family: 'karla', size: 17, weight: 400 } });
  const geo = { lines: [0, 140, 189, 238, 287, 336, 385, 434, 483], colGap: 11, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };
  const st = { p2: { family: 'Karla', size: 17, weight: 400 } };
  const r = designSections({ sections: [{ w: 1440, h: 300, bg: [255, 253, 249], els: [T(1, '#6A605B', 40), T(2, '#EBC15A', 120)] }] }, null, { d: geo, m: geo }, { d: st, m: st }, s, { decisions: ['grey paragraphs -> the theme\'s paragraph colour'] });
  const [b1, b2] = r.sections[0].blocks;
  assert.equal(b1.color, undefined); assert.equal(b2.color, 'rose');
  assert.ok(!r.notes.some((x) => /not one of the site's 5/.test(x)), r.notes.join('\n'));
  assert.ok(r.mapped.some((x) => /colour #6A605B: no colour of its own, the section theme's text colour \(the client's decision\)/.test(x)));
});


const ARCH = { d: [220, 220, 0, 0], m: [160, 160, 0, 0] }; const LEAF = { d: [0, 200, 0, 200], m: [0, 120, 0, 120] };

test('photo shapes: FIRST the image block\'s own corner radius per corner, then a native mask, both within 8px at 1440 and 390; else the photo\'s corners by CSS (a native image block)', () => {
  // owner 8 Dec 2026: "first check the image block's own Design settings. If Squarespace lets you set each corner
  // separately there, use that (fully native, no CSS)". ONE px value per corner at every width: the browser scales the
  // corners down when they do not fit, so 250px on a 346px phone photo draws 173px, exactly as this design's phone
  assert.deepEqual(photoShapeOf({ radii: [250, 250, 0, 0], w: 500, h: 750 }, { radii: [173, 173, 0, 0], w: 346, h: 519 }), { radii: [250, 250, 0, 0] });
  assert.deepEqual(photoShapeOf({ radii: [0, 40, 0, 40], w: 400, h: 300 }, { radii: [0, 40, 0, 40], w: 346, h: 260 }), { radii: [0, 40, 0, 40] });
  assert.deepEqual(photoShapeOf({ radii: [0, 0, 0, 400], w: 400, h: 400 }), { radii: [0, 0, 0, 400] });
  // the Stacy Services photos: smaller corners on the phone than the browser's scaling gives (arch 160px, not 173px;
  // leaf 120px, not 200px): no native setting meets both widths -> the photo corners CSS
  assert.deepEqual(photoShapeOf({ radii: [220, 220, 0, 0], w: 491, h: 470 }, { radii: [160, 160, 0, 0], w: 346, h: 320 }), { corners: ARCH });
  assert.deepEqual(photoShapeOf({ radii: [0, 200, 0, 200], w: 495, h: 583 }, { radii: [0, 120, 0, 120], w: 346, h: 340 }), { corners: LEAF });
  assert.equal(photoShapeOf({ radii: [24, 24, 24, 24], w: 400, h: 300 }), null, 'even corners: the native corner radius');
  assert.equal(shapeGap(PHOTO_MASKS.ellipse.inside, PHOTO_MASKS.ellipse.inside, 100, 80), 0);
  assert.equal(maskCss('vertical-oval'), '50%'); assert.equal(maskCss('arched-window'), '50% 50% 0 0 / 33.3% 33.3% 0 0');
  // the drawing's value = the design's own formula; the BUILT rules: one unit per value (LESS-safe), the vw share below
  // the width where min() switches (200px / 30.8vw = 649px), so the same corners at every width
  assert.equal(cornersCss(LEAF), '0 min(200px,30.8vw) 0 min(200px,30.8vw)');
  assert.deepEqual(photoCornersRules('S .f', LEAF), [
    'S .f { border-top-left-radius: 0px !important; border-top-right-radius: 200px !important; border-bottom-right-radius: 0px !important; border-bottom-left-radius: 200px !important; overflow: hidden !important; }',
    '@media screen and (max-width: 649px) { S .f { border-top-right-radius: 30.8vw !important; border-bottom-left-radius: 30.8vw !important; } }']);
  assert.ok(!/min\(|calc\(/.test(photoCornersRules('S .f', ARCH).join(' ')));
});

test('arch photos stay NATIVE image blocks (the client can swap the photo): list check, drawing, converter, build, CSS checks', () => {
  const s = SITE();
  const arch = { key: 'a', type: 'image', img: 'p1', alt: '', corners: ARCH, d: [9, 14, 1, 8], m: [2, 10, 9, 16] };
  const masked = { key: 'm', type: 'image', img: 'p1', alt: '', mask: 'arched-window', d: [2, 8, 1, 8], m: [2, 10, 1, 8] };
  const page = (blocks) => expandPage({ page: 'services', sections: [{ rows: { d: 9, m: 17 }, blocks }] }, s);
  const f = (blocks) => checkExpanded(page(blocks), s).faults.filter((t) => /mask|corners|radius|field/.test(t));
  assert.deepEqual(f([arch, masked]), []);
  assert.ok(f([{ ...masked, mask: 'leaf' }]).some((t) => /mask "leaf" \(the image block's native Shape/.test(t)));
  assert.ok(f([{ ...arch, corners: { d: [1, 2] } }]).some((t) => /corners \{ d: \[tl, tr, br, bl\]/.test(t)));
  assert.ok(f([{ ...arch, radius: 12 }]).some((t) => /one of mask, radius or corners/.test(t)));
  // the drawing: an image block with the corners (and the shape in data-* for the look rounds)
  const h = blockStarter({ ...arch, at: 's1 a' }, s);
  assert.match(h, /class="fe-block b img fill"/); assert.match(h, /--r:min\(220px,41vw\) min\(220px,41vw\) 0 0/); assert.match(h, /data-corners="\{&quot;d&quot;:\[220,220,0,0\]/);
  assert.match(blockStarter({ ...masked, at: 's1 m' }, s), /data-mask="arched-window"[^>]*--r:50% 50% 0 0 \/ 33\.3% 33\.3% 0 0/);
  // the converter keeps the shape
  const sec = (o) => [{ theme: 'white', bg: 'rgba(0, 0, 0, 0)', rd: 9, rm: 17, blocks: [{ kind: 'image', cls: 'fe-block b img fill', tag: 'div', d: '1/2/8/8', m: '1/2/8/10', src: 'images/p1.jpg', alt: '', radius: 220, ...o }] }];
  assert.deepEqual(toList(sec({ corners: JSON.stringify(ARCH) }), s, { page: 'services', title: 'S' }).list.sections[0].blocks[0].corners, ARCH);
  assert.equal(toList(sec({ mask: 'arched-window' }), s, { page: 'services', title: 'S' }).list.sections[0].blocks[0].mask, 'arched-window');
  // the build: a native image (no code), its own corners 0; the native Shape for a mask
  const ctx = { img: { p1: 'abc123' }, site: s, nativeColor: (c) => c, textCS: {} };
  const [pa, pm] = page([arch, masked]).sections[0].blocks.map((b) => partOf({ ...b, at: 's1' }, ctx));
  assert.equal(pa.type, 'image'); assert.equal(pa.imageId, 'abc123'); assert.equal(pa.value.borderRadii.topLeft.value, 0);
  assert.equal(pm.value.imageCropType, 'mask'); assert.equal(pm.value.imageMask, 'arched-window');
  // THE IMAGE BLOCK'S OWN CORNER RADIUS, EACH CORNER (owner 8 Dec 2026, fully native, no CSS): radius [tl, tr, br, bl]
  const own = { key: 'r', type: 'image', img: 'p1', alt: '', radius: [250, 250, 0, 0], d: [2, 8, 1, 8], m: [2, 10, 1, 8] };
  assert.deepEqual(f([own]), []);
  assert.ok(f([{ ...own, radius: [1, 2, 3] }]).some((t) => /radius = whole px, or \[tl, tr, br, bl\]/.test(t)));
  assert.match(blockStarter({ ...own, at: 's1 r' }, s), /--r:250px 250px 0px 0px/);
  assert.deepEqual(toList(sec({ radii: [250, 250, 0, 0] }), s, { page: 'services', title: 'S' }).list.sections[0].blocks[0].radius, [250, 250, 0, 0]);
  const pr = partOf({ ...page([own]).sections[0].blocks[0], at: 's1' }, ctx);
  assert.deepEqual(Object.fromEntries(Object.entries(pr.value.borderRadii).map(([k, v]) => [k, v.value])), { topLeft: 250, topRight: 250, bottomLeft: 0, bottomRight: 0 });
  assert.equal(photoCornerPart({ page: 'services', sections: [{ blocks: [own] }] }, ['aaa111'], {}), '', 'no CSS for a native one');
  // THE PAGE'S PHOTO CORNERS PART: by section id (written at every build), never a block id; a section whose photos all
  // share the shape = every image block there (a swapped photo keeps it); else the photo by its file name
  const x = { page: 'services', sections: [{ blocks: [arch] }, { blocks: [{ ...arch, img: 'nursery', corners: LEAF }, { key: 'c', type: 'image', img: 'p1', alt: '' }] }] };
  const part = photoCornerPart(x, ['aaa111', 'bbb222'], { images: { nursery: { file: 'images/nursery.jpg' } } });
  assert.ok(part.startsWith(`/* ${photoCornerHeading('services')} */`));
  assert.match(part, /section\[data-section-id="aaa111"\] \.sqs-block-image \.fluid-image-container \{ border-top-left-radius: 220px !important;/);
  assert.match(part, /@media screen and \(max-width: 536px\) \{ section\[data-section-id="aaa111"\] \.sqs-block-image \.fluid-image-container \{ border-top-left-radius: 41vw !important;/);
  assert.match(part, /section\[data-section-id="bbb222"\] \.sqs-block-image:has\(img\[data-src\*="nursery"\]\) \.fluid-image-container,/);
  assert.ok(!/#block-|\.fe-block-|min\(|calc\(/.test(part), 'no block id, no min() / calc() for LESS');
  assert.deepEqual(deadCssItems([{ heading: photoCornerHeading('services'), text: part }], { ids: { sections: ['aaa111', 'bbb222'], blocks: [] }, page: 'services' }), [], 'the dead-CSS check passes on the page it was built for');
  // its kind as the owner's permissions file would list it: allowed, section scope (the row is the owner's to add)
  const perms = parsePermissions('```permissions\ncss | photo corners | photo corners, arch photos, leaf photos | .sqs-block-image\n```');
  assert.equal(ownerCssPermission(photoCornerHeading('services'), part, perms).ok, true, ownerCssPermission(photoCornerHeading('services'), part, perms).why);
});

// Stacy Services finish check, 9 Dec 2026: "PHOTO CORNERS s1: 1 photo has 220px corners, the design 0px". Every client's
// sample image block (the site's own markup) has no corner styles, so the list's arch / leaf corners never reached the
// drawing. Now the corners go on the image container, the element the build's photo corners CSS rounds.
test('the drawing draws the arch / leaf corners of the list even when the site image template has no corner slot', async () => {
  const { blockHtml } = await import('../scripts/design-from-layout.mjs');
  const tpl = '<div class="fe-block fe-block-%%ID%%"><div class="sqs-block sqs-block-image"><div class="fluid-image-container sqs-image-content"><img data-src="%%SRC%%" src="%%SRC%%" alt="%%ALT%%" style="object-position: %%FOCAL%%"></div></div></div>';
  const site = { images: { hero: { file: 'img/hero.jpg' } }, focal: {} };
  const html = (b, t = tpl) => blockHtml('b1', { type: 'image', img: 'hero', at: 's1', ...b }, { samples: { blocks: { image: { html: t } } }, site, codeOf: () => '' });
  assert.match(html({ corners: ARCH }), /style="border-radius: min\(220px,[\d.]+vw\) min\(220px,[\d.]+vw\) 0 0;overflow:hidden" class="fluid-image-container/);
  assert.match(html({ corners: LEAF }), /style="border-radius: 0 min\(200px,[\d.]+vw\) 0 min\(200px,[\d.]+vw\);overflow:hidden" class="fluid-image-container/);
  assert.doesNotMatch(html({}), /overflow:hidden/, 'a square photo: nothing added');
  // a template WITH the slot keeps using it (no second style)
  const withSlot = tpl.replace('class="fluid-image-container', 'style="%%RADIUS%%" class="fluid-image-container');
  assert.equal((html({ corners: ARCH }, withSlot).match(/style="border-radius/g) ?? []).length, 1);
});

test('a photo as big as the section with words on it = the SECTION background + overlay, not an image block under the words (Stacy Home closing band); the grid page draws it in the section background', async () => {
  const { sectionStarter } = await import('../scripts/grid-design.mjs');
  const T = (k, y) => ({ kind: 'text', k, tag: 'p', text: `t${k}`, html: `t${k}`, x: 140, y, w: 400, h: 30, lines: 1, align: 'left', color: rgb('#FFFDF9'), font: { family: 'karla', size: 17, weight: 400 } });
  const geo = { lines: [0, 140, 189, 238, 287, 336, 385, 434, 483], colGap: 11, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };
  const st = { p2: { family: 'Karla', size: 17, weight: 400 } };
  const photo = { kind: 'image', k: 1, x: 0, y: 0, w: 1440, h: 400, url: 'images/end-feet.jpg', radius: 0 };
  const r = designSections({ sections: [{ w: 1440, h: 400, bg: [43, 38, 34], overlay: { pct: 72, color: [88, 66, 70] }, els: [photo, T(2, 120)] }] }, null, { d: geo, m: geo }, { d: st, m: st }, SITE());
  const sec = r.sections[0];
  assert.deepEqual(sec.background, { img: 'm1-bg', overlay: 72 }, 'the overlay MEASURED from the design (owner, Phase 1 item 5: no fixed 40%)');
  assert.equal(r.images['m1-bg'], 'images/end-feet.jpg');
  assert.ok(!sec.blocks.some((b) => b.type === 'image'), JSON.stringify(sec.blocks));
  assert.ok(r.mapped.some((x) => /s1 photo 1440x400 -> the SECTION background/.test(x)), r.mapped.join('\n'));
  // a photo beside the words (half the section) stays an image block
  const half = designSections({ sections: [{ w: 1440, h: 400, bg: [255, 253, 249], els: [{ ...photo, w: 700 }, T(2, 120)] }] }, null, { d: geo, m: geo }, { d: st, m: st }, SITE());
  assert.equal(half.sections[0].background, undefined); assert.ok(half.sections[0].blocks.some((b) => b.type === 'image'));
  // the grid page draws it as the section's own background picture + overlay
  const s = SITE(); s.images['m1-bg'] = { file: 'images/end-feet.jpg' };
  const html = sectionStarter({ ...sec, blocks: [] }, 1, { samples: { section: '<section data-section-id="%%SID%%" class="%%THEMECLS%%"><div class="section-background">%%BG%%</div></section>' }, site: s, codeOf: () => null });
  assert.match(html, /<img src="images\/end-feet\.jpg"[^>]*><div class="section-background-overlay" style="opacity:0\.72">/);
});

// owner 11 Dec 2026 ("do the gradients"; Wellness Root & Rise: the plum hero and its wave edge were set by hand)
test('a gradient section: the list gets its gradient in site colours + the native divider; the grid page draws both', async () => {
  const { sectionStarter } = await import('../scripts/grid-design.mjs');
  const { sectionGradientOf, sectionDividerOf } = await import('../scripts/design-grid-match.mjs');
  const pal = SITE().colours.palette;
  // stops near site colours take them; one far off is named for the owner, never silently
  const g = sectionGradientOf({ angle: 110, stops: [{ c: [158, 61, 94, 1], at: 0 }, { c: [65, 89, 74, 1], at: 60 }, { c: [10, 120, 250, 1], at: null }] }, pal, 's1');
  assert.deepEqual(g.gradient, { angle: 110, stops: ['#9C3D5E 0%', '#41594A 60%', '#9DB49A 100%'] });
  assert.equal(g.notes.length, 1); assert.match(g.notes[0], /^NOT A SITE COLOUR s1: gradient stop #0A78FA -> the nearest site colour/);
  assert.equal(sectionGradientOf({ angle: 180, stops: [{ c: [255, 253, 249, 0.6], at: 0 }, { c: [255, 253, 249, 0], at: 100 }] }, pal, 's2').gradient, null, 'see-through: no gradient');
  assert.deepEqual(sectionDividerOf({ h: 26, w: 1440, up: true }), { type: 'rounded', height: 1.8, flipY: true });
  // the starter: gradient + divider on the section; the wave svg is no icon note
  const geo = { lines: [0, 140, 189, 238, 287, 336, 385, 434, 483], colGap: 11, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };
  const st = { p2: { family: 'Karla', size: 17, weight: 400 } };
  const T = { kind: 'text', k: 2, tag: 'p', text: 'words', html: 'words', x: 140, y: 120, w: 400, h: 30, lines: 1, align: 'left', color: rgb('#FFFDF9'), font: { family: 'karla', size: 17, weight: 400 } };
  const wave = { kind: 'icon', k: 3, x: 0, y: 374, w: 1440, h: 26, edge: true };
  const r = designSections({ sections: [{ w: 1440, h: 400, bg: [100, 70, 80, 1], gradient: { angle: 110, stops: [{ c: [156, 61, 94, 1], at: 0 }, { c: [65, 89, 74, 1], at: 100 }] }, divider: { h: 26, w: 1440, up: true, fill: [255, 253, 249, 1] }, els: [T, wave] }] }, null, { d: geo, m: geo }, { d: st, m: st }, SITE());
  const sec = r.sections[0];
  assert.deepEqual(sec.background, { gradient: { angle: 110, stops: ['#9C3D5E 0%', '#41594A 100%'] } });
  assert.deepEqual(sec.divider, { type: 'rounded', height: 1.8, flipY: true });
  assert.ok(!r.notes.some((n) => /an icon 1440x26/.test(n)), r.notes.join('\n'));
  const html = sectionStarter({ ...sec, blocks: [] }, 1, { samples: { section: '<section data-section-id="%%SID%%" class="%%THEMECLS%%"><div class="section-background">%%BG%%</div>%%FE%%</section>' }, site: SITE(), codeOf: () => null });
  assert.match(html, /<section data-divider="\{&quot;type&quot;:&quot;rounded&quot;,&quot;height&quot;:1\.8,&quot;flipY&quot;:true\}"/);
  assert.match(html, /section\[data-section-id="L1"\] \.section-background \{ background-image: linear-gradient\(110deg, #9C3D5E 0%, #41594A 100%\); \}/);
});

// Wellness Root & Rise, 11 Dec 2026 (owner review, REPEAT: "the round photo turns oval at other widths"): a CIRCLE photo
// takes Fit (Squarespace's stretch off), so the square picture keeps its proportions; the grid page cuts the circle on
// the fitted picture and carries data-fit for the converter
test('a round photo = the native circle with Fit: a true circle at every width', async () => {
  const { blockStarter: bs } = await import('../scripts/grid-design.mjs');
  const geo = { lines: [0, 140, 189, 238, 287, 336, 385, 434, 483], colGap: 11, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };
  const st = { p2: { family: 'Karla', size: 17, weight: 400 } };
  const pic = (w, h) => ({ kind: 'image', k: 1, x: 140, y: 40, w, h, url: 'images/p1.jpg', radius: Math.min(w, h) / 2, radii: [w / 2, w / 2, w / 2, w / 2], round: true });
  const one = (e) => designSections({ sections: [{ w: 1440, h: 500, bg: [255, 253, 249], els: [e] }] }, null, { d: geo, m: geo }, { d: st, m: st }, SITE()).sections[0].blocks.find((b) => b.type === 'image');
  const c = one(pic(334, 334)); assert.equal(c.mask, 'circle'); assert.equal(c.fit, 'fit');
  const o = one(pic(400, 260)); assert.equal(o.mask, 'horizontal-oval'); assert.equal(o.fit, undefined, 'an oval keeps Fill (it follows its box)');
  const h = bs({ ...c, img: 'p1', d: [2, 6, 1, 8], m: [2, 6, 1, 8] }, SITE());
  assert.match(h, /class="fe-block b img fit[^"]*" data-fit="fit" data-mask="circle"/);
});

test('a photo corner ROUNDER on the phone than on the desktop (15 Dec 2026): drawing switches at 767px, build adds a phone rule', () => {
  const CARD = { d: [18, 0, 0, 18], m: [18, 18, 18, 18] };
  // the old writers dropped the phone corners (desktop 0 = '0' / no rule): the phone photo stayed square on its right side
  assert.equal(cornersCss(CARD), '18px clamp(0px,(768px - 100vw) * 1000,18px) clamp(0px,(768px - 100vw) * 1000,18px) 18px');
  const rules = photoCornersRules('S .f', CARD);
  assert.equal(rules[0], 'S .f { border-top-left-radius: 18px !important; border-top-right-radius: 0px !important; border-bottom-right-radius: 0px !important; border-bottom-left-radius: 18px !important; overflow: hidden !important; }');
  assert.equal(rules.at(-1), '@media screen and (max-width: 767px) { S .f { border-top-right-radius: 18px !important; border-bottom-right-radius: 18px !important; } }');
  assert.ok(!/min\(|calc\(|clamp\(/.test(rules.join(' ')));
});
