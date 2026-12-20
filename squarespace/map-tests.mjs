// SQUARESPACE MAP TESTS (phase 1B, 3 Dec 2026; work order knowledge/archive/work-orders/squarespace-map-work-order.md 3.2-3.4).
// PRACTICE SITE ONLY, ONE reused page: zz-map-test. Nothing else is written.
//
// One run = one "test board":
//   1. zz-map-test gets SECTIONS_NEEDED sections (server-made, add-section-data.mjs; only when missing).
//   2. ONE page-data save (page-data-blocks.mjs saveDocument: backup, hidden-styling refusal, read back) rebuilds
//      section 1 as a board: one CONTROL block per kind (all defaults) + one block per test with ONE setting changed;
//      sections 2..6 get the section tests. The value of every test is then read back from the saved page.
//   3. The LIVE page (a clean visitor Chrome, no sign-in) and the EDITOR (edit mode, shared signed-in browser) are
//      measured at desktop and phone width: a small "look" of every test block / section (computed styles of fixed
//      parts) + a picture of each block and of the whole page.
//   4. Judged per test: saved (value read back the same), seen live (the look differs from the control / meets the
//      test's own expectation), editorMatchesLive (the editor shows the same change).
// Results: data/sqsp-map/tests/<date>/results.json + pictures; scripts/sqsp-map.mjs apply writes them into the map.
//   node squarespace/map-tests.mjs run [--only <rowId,rowId>] [--no-editor] [--reuse data/sqsp-map/tests/<stamp>]
//     --reuse: measure the board of that earlier run again, without a new save
//   npm run map:verify   (= node scripts/sqsp-map.mjs verify: this run for every proven-data row, then compares)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { templateFor, newId, saveDocument, canon, gridSections, ROOT } from './page-data-blocks.mjs';
import { openSiteTab } from './upload-image-data.mjs';
import { collectionOf, addSection } from './add-section-data.mjs';
import { withSaveLock } from './runtime.js';
import { buildRunning } from './probe-page-calls.mjs';
import { MAP_PAGE } from './map-probe.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the practice site from config.json (never a site address in the tool code)
export const PRACTICE_SITE = String(JSON.parse(fs.readFileSync(path.join(HERE, '..', 'config.json'), 'utf8')).squarespace?.practiceSite?.url ?? '').replace(/\/$/, '');
const PRACTICE_HOST = (() => { try { return new URL(PRACTICE_SITE).hostname; } catch { return 'practice-site'; } })();
export const TEST_IMAGE = '6b0f2abf2b3ce74d31f04f31'; // a picture already in the practice site's library (zz-quillmoor-home)
export const SECTIONS_NEEDED = 6;
export const EDITOR_PHONE = { width: 600, height: 1000 };
const DEF = { text: 'website.components.html', shape: 'website.components.shape', button: 'website.components.button', line: 'website.components.horizontalrule', image: 'website.components.imageFluid' };
export const pal = (colorName, alphaModifier = 1) => ({ type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName, alphaModifier } });
export const px = (value) => ({ unit: 'px', value });
export const radii = (n) => ({ bottomLeft: px(n), bottomRight: px(n), topLeft: px(n), topRight: px(n) });
export const P = (t, cls = '') => `<p${cls ? ` class="${cls}"` : ''} style="white-space:pre-wrap;" data-rte-preserve-empty="true">${t}</p>`;
export const H = (n, t) => `<h${n} style="white-space:pre-wrap;" data-rte-preserve-empty="true">${t}</h${n}>`;
const uuid = () => crypto.randomUUID();
const HOVER = () => ({ trigger: 'hover', triggerElement: 'self', transforms: [
  { opacity: { value: 100, unit: '%' }, rotation: { z: { value: 0, unit: 'deg' } }, scale: { x: { value: 110, unit: '%' }, y: { value: 110, unit: '%' } }, offset: { x: { value: 0, unit: 'px' }, y: { value: 0, unit: 'px' } }, skew: { x: { value: 0, unit: 'deg' }, y: { value: 0, unit: 'deg' } } },
  { opacity: { value: 100, unit: '%' }, rotation: { z: { value: 0, unit: 'deg' } }, scale: { x: { value: 100, unit: '%' }, y: { value: 100, unit: '%' } }, offset: { x: { value: 0, unit: 'px' }, y: { value: 0, unit: 'px' } }, skew: { x: { value: 0, unit: 'deg' }, y: { value: 0, unit: 'deg' } } },
], duration: { value: 0.4, unit: 's' }, delay: { value: 0, unit: 's' }, ease: 'linear', customEase: '0.22,0.61,0.36,1', bounce: 0.5, alternate: false, threshold: 0, appearPoint: 'top', replay: false, iterations: 1, rangeStart: 0, rangeEnd: 100, invert: false, radius: 0, smoothing: 1, snapBack: true, action: 'scrolls', insetTop: 0, insetBottom: 0, startPoint: 'top', endPoint: 'bottom', id: uuid() });

/**
 * BLOCK TESTS. kind = the block kind; set(v, g) changes ONE setting of a fresh default block (v = content value,
 * g = the grid entry with layout); field(v, g) = what must read back the same; html = the block's text (text kind);
 * view = where the change shows ('desktop' | 'phone' | 'both'); hover = the look is taken while the mouse is on it;
 * expect(look, control) (optional) = the test's own live check instead of "differs from the control".
 */
export const BLOCK_TESTS = [
  // block toolbar / layout (any block; a text block 6 rows tall)
  { row: 'block.toolbar.align-vertically', note: 'Align Vertically = Middle', kind: 'text', html: P('Middle'), set: (v, g) => { g.layout.desktop.verticalAlignment = 'center'; g.layout.mobile.verticalAlignment = 'center'; }, field: (v, g) => [g.layout.desktop.verticalAlignment, g.layout.mobile.verticalAlignment], view: 'both' },
  { row: 'block.toolbar.align-vertically', note: 'Align Vertically = Bottom', kind: 'text', html: P('Bottom'), set: (v, g) => { g.layout.desktop.verticalAlignment = 'bottom'; g.layout.mobile.verticalAlignment = 'bottom'; }, field: (v, g) => [g.layout.desktop.verticalAlignment, g.layout.mobile.verticalAlignment], view: 'both' },
  { row: 'block.toolbar.pin', kind: 'text', html: P('Pinned'), set: (v, g) => { g.layout.desktop.stickyScroll = { enabled: true, position: 'top', offset: px(0) }; }, field: (v, g) => g.layout.desktop.stickyScroll, view: 'desktop', expect: (l) => /sticky/.test(l.fe?.position ?? '') },
  { row: 'block.layers.order', note: 'z-index 40', kind: 'text', html: P('Layer 40'), set: (v, g) => { g.layout.desktop.zIndex = 40; g.layout.mobile.zIndex = 40; }, field: (v, g) => [g.layout.desktop.zIndex, g.layout.mobile.zIndex], view: 'both', expect: (l) => String(l.fe?.zIndex) === '40' },
  // W2 C: two decoration blocks, each hidden on one screen; their words share nothing so they are not read as a phone copy
  { row: 'block.layers.hide-on-phone', kind: 'text', html: P('Seen on desktop'), set: (v, g) => { g.layout.mobile.visible = false; }, field: (v, g) => g.layout.mobile.visible, view: 'phone', expect: (l) => l.hidden === true },
  { row: 'block.layers.hide-on-desktop', kind: 'text', html: P('Phone test'), set: (v, g) => { g.layout.desktop.visible = false; }, field: (v, g) => g.layout.desktop.visible, view: 'desktop', expect: (l) => l.hidden === true },
  { row: 'block.design.opacity', note: 'Design > Transforms > Opacity 40%', kind: 'text', html: P('Opacity 40'), set: (v) => { v.transforms.opacity = { unit: '%', value: 40 }; }, field: (v) => v.transforms.opacity, view: 'both' },
  { row: 'block.design.background', note: 'background colour (palette accent) + corner radius 16 + padding', kind: 'text', html: P('Background'), set: (v) => { Object.assign(v.containerStyles, { backgroundEnabled: true, backgroundColor: pal('accent'), borderRadii: radii(16) }); }, field: (v) => [v.containerStyles.backgroundEnabled, v.containerStyles.backgroundColor, v.containerStyles.borderRadii], view: 'both' },
  { row: 'block.design.stroke', note: 'solid 2px', kind: 'text', html: P('Stroke'), set: (v) => { v.containerStyles.stroke = { ...v.containerStyles.stroke, style: 'solid', thickness: px(2), color: pal('black') }; }, field: (v) => v.containerStyles.stroke, view: 'both' },
  { row: 'block.design.stroke', note: 'dashed', kind: 'text', html: P('Dashed'), set: (v) => { v.containerStyles.stroke = { ...v.containerStyles.stroke, style: 'dashed', thickness: px(2), color: pal('black'), dashLength: px(6), gapLength: px(4), linecap: 'square' }; }, field: (v) => v.containerStyles.stroke, view: 'both' },
  { row: 'block.design.blend-mode', note: 'multiply, with a background', kind: 'text', html: P('Multiply'), set: (v) => { Object.assign(v.containerStyles, { backgroundEnabled: true, backgroundColor: pal('accent'), blendMode: 'multiply' }); }, field: (v) => v.containerStyles.blendMode, view: 'both', expect: (l) => /multiply/.test(JSON.stringify(l)) },
  { row: 'block.design.blur', note: 'backdrop blur 8px, with a background', kind: 'text', html: P('Blur'), set: (v) => { Object.assign(v.containerStyles, { backgroundEnabled: true, backgroundColor: pal('white', 0.5), blur: { blurRadius: px(8), enabled: true, filterType: 'backdrop' } }); }, field: (v) => v.containerStyles.blur, view: 'both', expect: (l) => /blur\(8px\)/.test(l.effect?.backdrop ?? '') },
  { row: 'block.animations.on-hover', note: 'hover zoom 110%', kind: 'image', set: (v) => { v.animations = [HOVER()]; }, field: (v) => v.animations.map((a) => a.trigger), view: 'desktop', hover: true, expect: (l) => /matrix\(1\.0[5-9]|matrix\(1\.1/.test(JSON.stringify(l)) },
  // text block
  // one test block per style, so each style is measured on its own (several native styles in one block are allowed
  // since 8 Dec 2026, owner; the test keeps one block per style for a clean measure)
  ...[[H(1, 'H1'), 'h1'], [H(2, 'H2'), 'h2'], [H(3, 'H3'), 'h3'], [H(4, 'H4'), 'h4'], [P('P1', 'sqsrte-large'), 'p'], [P('P2'), 'p'], [P('P3', 'sqsrte-small'), 'p'], ['<pre><code>Mono</code></pre>', 'pre']]
    .map(([html, tag], k) => ({ row: 'text.formats', note: ['Heading 1', 'Heading 2', 'Heading 3', 'Heading 4', 'Paragraph 1', 'Paragraph 2', 'Paragraph 3', 'Monospace'][k], kind: 'text', html, set: () => {}, field: (v) => v.html, view: 'both', expect: (l) => (l.text?.tags ?? []).join(',') === tag && (l.text?.sizes ?? []).length >= 1 })),
  { row: 'text.align', note: 'center', kind: 'text', html: '<p style="text-align:center;white-space:pre-wrap;" data-rte-preserve-empty="true">Centred</p>', set: () => {}, field: (v) => v.html, view: 'both', expect: (l) => l.text?.align === 'center' },
  { row: 'text.colour', note: 'palette colour accent', kind: 'text', html: P('<span class="sqsrte-text-color--accent">Accent</span>'), set: () => {}, field: (v) => v.html, view: 'both' },
  { row: 'text.lists', kind: 'text', html: '<ul data-rte-list="default"><li><p style="white-space:pre-wrap;">One</p></li><li><p style="white-space:pre-wrap;">Two</p></li></ul>', set: () => {}, field: (v) => v.html, view: 'both', expect: (l) => (l.text?.tags ?? []).includes('ul') },
  { row: 'text.quote', kind: 'text', html: '<blockquote><p style="white-space:pre-wrap;">Quote</p></blockquote>', set: () => {}, field: (v) => v.html, view: 'both', expect: (l) => (l.text?.tags ?? []).includes('blockquote') },
  { row: 'text.highlight', note: 'Underline highlight, accent colour', kind: 'text', html: null, set: (v) => { const id = uuid(); const h = P(`<span class="sqsrte-text-highlight" data-text-attribute-id="${id}">Underlined</span>`); v.html = h; v.source = h; v.textAttributes = [{ shape: 'underline', isFront: false, isAnimationEnabled: false, animation: 'draw', duration: 0.5, direction: 'right', color: pal('accent'), thickness: { unit: 'em', value: 0.1 }, linecap: 'square', type: 'highlight', id }]; }, field: (v) => v.textAttributes.map((a) => [a.shape, a.type]), view: 'both', expect: (l) => !!l.text?.highlight },
  { row: 'text.scale-text', kind: 'text', html: '<div class="sqsrte-scaled-text-container"><span class="sqsrte-scaled-text"><h2 style="white-space:pre-wrap;" data-rte-preserve-empty="true">Scaled heading</h2></span></div>', set: () => {}, field: (v) => v.html, view: 'both', expect: (l) => l.text?.scaled != null },
  // shape block
  { row: 'shape.corner-radius', note: '24px', kind: 'shape', set: (v) => { v.borderRadii = radii(24); }, field: (v) => v.borderRadii, view: 'both' },
  { row: 'shape.colour', note: 'palette accent', kind: 'shape', set: (v) => { v.backgroundColor = pal('accent'); }, field: (v) => v.backgroundColor, view: 'both' },
  { row: 'shape.colour', note: 'custom colour (hsla)', kind: 'shape', set: (v) => { v.backgroundColor = { type: 'CUSTOM_COLOR', customColor: { userFormat: 'rgb', hslaValue: { hue: 200, saturation: 0.6, lightness: 0.45, alpha: 1 } } }; }, field: (v) => v.backgroundColor, view: 'both' },
  { row: 'shape.stroke', note: 'solid 3px', kind: 'shape', set: (v) => { v.backgroundColor = pal('white', 0); v.containerStyles.stroke = { ...v.containerStyles.stroke, style: 'solid', thickness: px(3), color: pal('black') }; }, field: (v) => v.containerStyles.stroke, view: 'both' },
  { row: 'shape.stroke', note: 'dotted / dashed (dash 6, gap 4)', kind: 'shape', set: (v) => { v.backgroundColor = pal('white', 0); v.containerStyles.stroke = { ...v.containerStyles.stroke, style: 'dashed', thickness: px(3), color: pal('black'), dashLength: px(6), gapLength: px(4) }; }, field: (v) => v.containerStyles.stroke, view: 'both' },
  { row: 'shape.drop-shadow', note: 'angle 90, distance 8, blur 12, black', kind: 'shape', set: (v) => { v.showDropShadow = true; v.dropShadow = { angle: 90, blur: px(12), color: pal('black', 0.5), distance: px(8) }; }, field: (v) => [v.showDropShadow, v.dropShadow], view: 'both', expect: (l) => /drop-shadow\(.*0px 8px 12px\)/.test(l.effect?.filter ?? '') },
  { row: 'shape.type', note: 'circle', kind: 'shape', set: (v) => { v.shape = 'circle'; }, field: (v) => v.shape, view: 'both' },
  { row: 'shape.type', note: 'arched-window', kind: 'shape', set: (v) => { v.shape = 'arched-window'; }, field: (v) => v.shape, view: 'both' },
  // button block
  { row: 'button.type', note: 'Secondary (buttonSize large)', kind: 'button', set: (v) => { v.buttonSize = 'large'; }, field: (v) => v.buttonSize, view: 'both' },
  { row: 'button.type', note: 'Tertiary (buttonSize small)', kind: 'button', set: (v) => { v.buttonSize = 'small'; }, field: (v) => v.buttonSize, view: 'both' },
  { row: 'button.fit-fill', note: 'Fit (stretchedToFill false)', kind: 'button', set: (v) => { v.containerStyles = { ...v.containerStyles, stretchedToFill: false }; }, field: (v) => v.containerStyles.stretchedToFill, view: 'both' },
  { row: 'button.alignment', note: 'right (with Fit)', kind: 'button', set: (v) => { v.containerStyles = { ...v.containerStyles, stretchedToFill: false }; v.buttonAlignment = 'right'; }, field: (v) => v.buttonAlignment, view: 'both' },
  { row: 'block.mobile-design', note: 'button: Tertiary on phone only (breakpointOverrides.system_mobile.buttonSize)', kind: 'button', set: (v) => { v.breakpointOverrides = { system_mobile: { buttonSize: 'small' } }; }, field: (v) => v.breakpointOverrides, view: 'phone' },
  // line block
  { row: 'line.rotate-90', note: 'owner rule: the one allowed transform', kind: 'line', set: (v) => { v.transforms.rotation = { z: { unit: 'deg', value: 90 } }; }, field: (v) => v.transforms.rotation, view: 'both' },
  { row: 'line.opacity', note: '15%', kind: 'line', set: (v) => { v.transforms.opacity = { unit: '%', value: 15 }; }, field: (v) => v.transforms.opacity, view: 'both' },
  // image block
  { row: 'image.fit-fill', note: 'Fit (stretch false)', kind: 'image', set: (v) => { v.stretch = false; }, field: (v) => [v.imageCropType, v.stretch], view: 'both' },
  { row: 'image.shape-mask', note: 'circle (imageCropType mask)', kind: 'image', set: (v) => { v.imageCropType = 'mask'; v.imageMask = 'circle'; }, field: (v) => [v.imageCropType, v.imageMask], view: 'both' },
  { row: 'image.corner-radius', note: '24px', kind: 'image', set: (v) => { v.borderRadii = radii(24); }, field: (v) => v.borderRadii, view: 'both' },
  { row: 'image.overlay', note: 'black 48%', kind: 'image', set: (v) => { v.imageOverlay = { enabled: true, blendMode: 'normal', color: pal('black', 0.48) }; }, field: (v) => v.imageOverlay, view: 'both' },
  { row: 'block.mobile-design', note: 'image: Fill on desktop, Fit on phone (breakpointOverrides.system_mobile)', kind: 'image', set: (v) => { v.stretch = true; v.breakpointOverrides = { system_mobile: { imageCropType: 'css_styles', stretch: false } }; }, field: (v) => v.breakpointOverrides, view: 'phone' },
];

/** SECTION TESTS: section n (2..6) gets set(section); field(section) must read back; expect(look) on the live page. */
export const SECTION_TESTS = [
  { row: 'section.theme', section: 2, note: 'dark', set: (s) => { s.styles.sectionTheme = 'dark'; }, field: (s) => s.styles.sectionTheme, expect: (l) => l.theme === 'dark' },
  { row: 'section.background-image', section: 2, set: (s) => { s.backgroundImageId = TEST_IMAGE; s.styles.backgroundMode = 'image'; }, field: (s) => [s.backgroundImageId, s.styles.backgroundMode], expect: (l) => !!l.bgImage },
  { row: 'section.overlay-opacity', section: 2, note: '0.6', set: (s) => { s.styles.imageOverlayOpacity = 0.6; }, field: (s) => s.styles.imageOverlayOpacity, expect: (l) => Math.abs(Number(l.overlayOpacity) - 0.6) < 0.05 },
  { row: 'section.anchor-link', section: 2, note: 'customId "map-anchor"', set: (s) => { s.customId = 'map-anchor'; }, field: (s) => s.customId, expect: (l) => l.anchor === 'map-anchor' },
  { row: 'section.gap', section: 3, note: 'custom: row 30px, column 40px', set: (s) => { s.fluidEngineContext.gridSettings.rowGap = px(30); s.fluidEngineContext.gridSettings.columnGap = px(40); }, field: (s) => [s.fluidEngineContext.gridSettings.rowGap, s.fluidEngineContext.gridSettings.columnGap], expect: (l) => Math.abs(l.colGapPx - 40) <= 2 && Math.abs(l.rowGapPx - 30) <= 2 },
  { row: 'section.row-count', section: 3, note: 'desktop 10, phone 7', set: (s) => { s.fluidEngineContext.gridSettings.breakpointSettings.desktop.rows = 10; s.fluidEngineContext.gridSettings.breakpointSettings.mobile.rows = 7; }, field: (s) => [s.fluidEngineContext.gridSettings.breakpointSettings.desktop.rows, s.fluidEngineContext.gridSettings.breakpointSettings.mobile.rows], expect: (l, w) => (w === 'desktop' ? l.rows === 10 : l.rows === 7) },
  { row: 'section.height', section: 4, note: 'Large', set: (s) => { s.styles.sectionHeight = 'section-height--large'; }, field: (s) => s.styles.sectionHeight, expect: (l) => l.height > 500 },
  { row: 'section.vertical-alignment', section: 4, note: 'bottom (with Large height)', set: (s) => { s.styles.verticalAlignment = 'vertical-alignment--bottom'; }, field: (s) => s.styles.verticalAlignment, expect: (l) => l.contentBottomGap != null && l.contentBottomGap < l.contentTopGap },
  { row: 'section.background-width', section: 5, note: 'Inset, with a background photo (with only a theme colour the inset is not visible, 3 Dec 2026)', set: (s) => { s.styles.backgroundWidth = 'background-width--inset'; s.styles.sectionTheme = 'light'; s.backgroundImageId = TEST_IMAGE; s.styles.backgroundMode = 'image'; }, field: (s) => s.styles.backgroundWidth, expect: (l) => l.bgInset === true },
  { row: 'section.divider', section: 5, note: 'rounded, 6vw', set: (s) => { s.divider = { enabled: true, type: 'rounded', width: { unit: 'vw', value: 100 }, height: { unit: 'vw', value: 6 }, isFlipX: false, isFlipY: false, offset: px(0), stroke: { style: 'none', color: { type: 'THEME_COLOR' }, thickness: px(6), dashLength: px(5), gapLength: px(15), linecap: 'square' } }; }, field: (s) => s.divider, expect: (l) => !!l.divider },
  { row: 'section.background-art', section: 6, note: 'Art: gradient (backgroundMode generative)', set: (s) => { s.styles.backgroundMode = 'generative'; s.styles.sectionTheme = 'dark'; s.styles.generative = { type: 'gradient', startColor: { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { id: 'accent', alpha: 1 } }, endColor: { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { id: 'darkAccent', alpha: 1 } } }; }, field: (s) => [s.styles.backgroundMode, s.styles.generative?.type], expect: () => false /* 3 Dec 2026: the picture showed ONE flat colour, no gradient: never proven by this board; test it in the editor */ },
];

// ------------------------------------------------------------------ the board (pure, tested)
const CELL = { w: 6, h: 6, mob: 4 }; // desktop: 4 cells per row (x 1-6, 7-12, 13-18, 19-24), 6 rows tall; phone: 4 rows each
export const CONTROL_KINDS = ['text', 'shape', 'button', 'line', 'image'];
export const testId = (t, i) => `${t.row}#${i}`;

export function freshBlock(doc, kind) {
  const g = templateFor(doc, DEF[kind]); if (!g) throw new Error(`no template for a ${kind} block`);
  g.content.value.id = newId();
  const v = g.content.value.value;
  v.animations = []; v.breakpointOverrides = {};
  if (v.transforms) v.transforms = { offset: { x: px(0), y: px(0) }, opacity: { unit: '%', value: 100 }, origin: { x: { unit: '%', value: 50 }, y: { unit: '%', value: 50 } }, rotation: { z: { unit: 'deg', value: 0 } }, scale: { x: { unit: '%', value: 100 }, y: { unit: '%', value: 100 } }, skew: { x: { unit: 'deg', value: 0 }, y: { unit: 'deg', value: 0 } } };
  if (kind === 'text') { const h = P('Control'); v.html = h; v.source = h; v.textAttributes = []; v.containerStyles = { backgroundColor: { type: 'THEME_COLOR' }, backgroundEnabled: false, blendMode: 'normal', blur: { blurRadius: px(15), enabled: false, filterType: 'backdrop' }, borderRadii: radii(0), padding: { bottom: { unit: '%', value: 6 }, left: { unit: '%', value: 6 }, right: { unit: '%', value: 6 }, top: { unit: '%', value: 6 } }, stroke: { color: pal('black'), style: 'none', thickness: px(2) } }; }
  if (kind === 'shape') { v.shape = 'rectangle'; v.backgroundColor = pal('lightAccent'); v.borderRadii = radii(0); v.showDropShadow = false; v.containerStyles = { ...(v.containerStyles ?? {}), blendMode: 'normal', stroke: { ...(v.containerStyles?.stroke ?? {}), style: 'none' } }; }
  if (kind === 'button') { v.buttonText = 'Button'; v.buttonLink = '#'; v.newWindow = false; v.buttonSize = 'medium'; v.buttonAlignment = 'center'; v.containerStyles = { stretchedToFill: true }; }
  if (kind === 'image') { Object.assign(v, { imageId: TEST_IMAGE, imageCropType: 'css_styles', stretch: true, imageMask: 'circle', borderRadii: radii(0), altText: 'map test', imageLink: 'none', linkTo: null, lightbox: false, imageOverlay: { blendMode: 'normal', color: { type: 'THEME_COLOR' }, enabled: false }, imageEffect: null }); if ('filename' in v) v.filename = ''; }
  const lay = (L) => ({ ...L, verticalAlignment: kind === 'text' ? 'top' : 'center', visible: true, stickyScroll: { enabled: false, position: 'top', offset: px(0) }, isLocked: false, zIndex: 1 });
  g.layout = { desktop: lay(g.layout?.desktop ?? {}), mobile: lay(g.layout?.mobile ?? g.layout?.desktop ?? {}) };
  return g;
}
function place(g, i) {
  const c = i % 4; const r = Math.floor(i / 4);
  Object.assign(g.layout.desktop, { start: { x: 1 + c * CELL.w, y: r * CELL.h }, end: { x: c * CELL.w + CELL.w, y: r * CELL.h + CELL.h - 1 } });
  Object.assign(g.layout.mobile, { start: { x: 1, y: i * CELL.mob }, end: { x: 8, y: i * CELL.mob + CELL.mob - 1 } });
}
const label = (doc, text, d, m) => { const g = freshBlock(doc, 'text'); const h = P(text, 'sqsrte-small'); g.content.value.value.html = h; g.content.value.value.source = h; Object.assign(g.layout.desktop, d); Object.assign(g.layout.mobile, m); return g; };

/**
 * Changes a page document into the test board (pure: tests use it). Returns { changed, blocks: [{ id, test, kind,
 * control }], sections: [{ id, n, tests }] }.
 */
export function buildBoard(doc, { blockTests = BLOCK_TESTS, sectionTests = SECTION_TESTS } = {}) {
  const secs = (doc.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext);
  const needed = Math.max(1, ...sectionTests.map((t) => t.section));
  if (secs.length < needed) throw new Error(`zz-map-test has ${secs.length} sections; ${needed} needed`);
  const blocks = []; const grid = [];
  const all = [...CONTROL_KINDS.map((kind) => ({ control: true, kind })), ...blockTests.map((t, i) => ({ test: t, i, kind: t.kind }))];
  all.forEach((x, i) => {
    const g = freshBlock(doc, x.kind); place(g, i);
    const v = g.content.value.value;
    if (x.test?.html != null) { v.html = x.test.html; v.source = x.test.html; }
    if (x.test) x.test.set(v, g);
    grid.push(g);
    blocks.push({ id: g.content.value.id, kind: x.kind, control: !!x.control, test: x.test ? testId(x.test, x.i) : null, row: x.test?.row ?? null, note: x.test?.note ?? null, written: x.test ? canon(x.test.field(v, g)) : null });
  });
  const s1 = secs[0];
  s1.fluidEngineContext.gridContents = grid;
  const rowsD = Math.ceil(all.length / 4) * CELL.h; const rowsM = all.length * CELL.mob;
  Object.assign(s1.fluidEngineContext.gridSettings, { rowGap: px(11), columnGap: px(11) });
  s1.fluidEngineContext.gridSettings.breakpointSettings.desktop.rows = rowsD;
  s1.fluidEngineContext.gridSettings.breakpointSettings.mobile.rows = rowsM;
  Object.assign(s1.styles, { sectionTheme: 'white', sectionHeight: 'section-height--custom', customSectionHeight: 0, backgroundMode: 'image', imageOverlayOpacity: 0.15, backgroundWidth: 'background-width--full-bleed', verticalAlignment: 'vertical-alignment--middle' });
  delete s1.backgroundImageId;
  const sections = [];
  for (let n = 2; n <= needed; n++) {
    const s = secs[n - 1]; const tests = sectionTests.filter((t) => t.section === n);
    // a known base first (so each run starts the same), then the tests of this section
    Object.assign(s.styles, { sectionTheme: 'white', sectionHeight: 'section-height--custom', customSectionHeight: 0, backgroundMode: 'image', imageOverlayOpacity: 0.15, backgroundWidth: 'background-width--full-bleed', verticalAlignment: 'vertical-alignment--middle' });
    delete s.styles.generative; delete s.backgroundImageId; delete s.customId;
    if (s.divider) s.divider = { ...s.divider, enabled: false };
    const gs = s.fluidEngineContext.gridSettings; Object.assign(gs, { rowGap: px(11), columnGap: px(11) }); gs.breakpointSettings.desktop.rows = 4; gs.breakpointSettings.mobile.rows = 6;
    const text = `Section ${n}: ${tests.map((t) => t.row.replace('section.', '')).join(', ')}`;
    s.fluidEngineContext.gridContents = [
      label(doc, text, { start: { x: 1, y: 0 }, end: { x: 6, y: 1 } }, { start: { x: 1, y: 0 }, end: { x: 8, y: 1 } }),
      label(doc, 'B', { start: { x: 7, y: 0 }, end: { x: 12, y: 1 } }, { start: { x: 1, y: 2 }, end: { x: 4, y: 3 } }),
      label(doc, 'C', { start: { x: 1, y: 2 }, end: { x: 6, y: 3 } }, { start: { x: 5, y: 2 }, end: { x: 8, y: 3 } }),
    ];
    for (const t of tests) t.set(s);
    sections.push({ id: s.id, n, tests: tests.map((t) => ({ row: t.row, note: t.note ?? null, written: canon(t.field(s)) })), labels: s.fluidEngineContext.gridContents.map((g) => g.content.value.id) });
  }
  return { changed: 1, blocks, sections };
}

/** Read-back: which test values came back the same (pure). */
export function readBack(saved, board, { blockTests = BLOCK_TESTS, sectionTests = SECTION_TESTS } = {}) {
  const byId = new Map(); for (const s of gridSections(saved)) for (const g of s.fluidEngineContext.gridContents) byId.set(g.content?.value?.id, g);
  const secById = new Map((saved.regions ?? []).flatMap((r) => r.sections ?? []).map((s) => [s.id, s]));
  const out = {};
  for (const b of board.blocks.filter((x) => x.test)) {
    const t = blockTests[Number(b.test.split('#')[1])]; const g = byId.get(b.id);
    const got = g ? canon(t.field(g.content.value.value, g)) : null;
    out[b.test] = { saved: !!g && JSON.stringify(got) === JSON.stringify(b.written), written: b.written, read: got };
  }
  for (const s of board.sections) for (const w of s.tests) {
    const t = sectionTests.find((x) => x.row === w.row && x.section === s.n); const sec = secById.get(s.id);
    const got = sec ? canon(t.field(sec)) : null;
    out[`${w.row}@s${s.n}`] = { saved: !!sec && JSON.stringify(got) === JSON.stringify(w.written), written: w.written, read: got };
  }
  return out;
}

// ------------------------------------------------------------------ looks (run in the page / the editor frame)
/** The look of blocks and sections: fixed parts, computed styles. Runs in a page. */
/** Waits (max 5 s) until every text highlight on the page is drawn (Squarespace adds its svg a moment later). */
export async function waitHighlights() {
  for (let i = 0; i < 25; i++) { const hs = [...document.querySelectorAll('.sqsrte-text-highlight')]; if (hs.every((h) => h.closest('.fe-block')?.querySelector('svg'))) return true; await new Promise((r) => setTimeout(r, 200)); }
  return false;
}
export function lookIn({ ids, secIds, hoverId = null }) {
  const cs = (el, keys) => { if (!el) return null; const s = getComputedStyle(el); const o = {}; for (const k of keys) o[k] = s[k]; return o; };
  const rel = (el, base) => { if (!el || !base) return null; const a = el.getBoundingClientRect(); const b = base.getBoundingClientRect(); if (!b.width || !b.height) return null; const f = (n) => Math.round(n * 50) / 50; return { x: f((a.left - b.left) / b.width), y: f((a.top - b.top) / b.height), w: f(a.width / b.width), h: f(a.height / b.height) }; };
  const BOX = ['backgroundColor', 'borderTopLeftRadius', 'borderTopWidth', 'borderTopStyle', 'boxShadow', 'filter', 'backdropFilter', 'mixBlendMode', 'opacity', 'transform'];
  const blocks = {};
  for (const id of ids) {
    const fe = document.querySelector(`.fe-block-${id}`) ?? document.getElementById(`block-${id}`)?.closest('.fe-block');
    if (!fe) { blocks[id] = { hidden: true, missing: true }; continue; }
    const fr = fe.getBoundingClientRect(); const fs = getComputedStyle(fe);
    if (fs.display === 'none' || fs.visibility === 'hidden' || !fr.width || !fr.height) { blocks[id] = { hidden: true }; continue; }
    const blk = fe.querySelector('.sqs-block'); const content = fe.querySelector('.sqs-block-content');
    const html = fe.querySelector('.sqs-html-content');
    const look = { fe: { ...cs(fe, ['position', 'zIndex', 'opacity', 'transform', 'mixBlendMode']), rect: { w: Math.round(fr.width), h: Math.round(fr.height) } }, block: cs(blk, BOX), content: cs(content, BOX) };
    // the block's own filter / backdrop (drop shadow, blur): on the grid item LIVE, on its inner wrapper
    // (.fluid-engine-block-contents) in the EDITOR (3 Dec 2026): the first one that is set
    const wraps = [fe, fe.querySelector(':scope > .fluid-engine-block-contents'), fe.firstElementChild].filter(Boolean);
    look.effect = { filter: wraps.map((e) => getComputedStyle(e).filter).find((v) => v && v !== 'none') ?? 'none', backdrop: wraps.map((e) => getComputedStyle(e).backdropFilter).find((v) => v && v !== 'none') ?? 'none' };
    const bg = fe.querySelector('.sqs-background-enabled, [class*="block-background"], .sqs-block-background');
    if (bg) look.background = cs(bg, BOX);
    if (html) {
      // every text part, wherever the editor wraps it (edit mode puts its own wrappers around the same tags)
      const kids = [...html.querySelectorAll('h1,h2,h3,h4,p,pre')].filter((e) => !e.closest('li, blockquote') && !e.parentElement.closest('pre'));
      look.text = { tags: kids.map((e) => e.tagName.toLowerCase()), sizes: kids.map((e) => getComputedStyle(e).fontSize), align: kids[0] ? getComputedStyle(kids[0]).textAlign : null, pos: rel(html, fe), colour: (() => { const s = html.querySelector('[class*="sqsrte-text-color"]'); return s ? getComputedStyle(s).color : null; })() };
      // a highlight is DRAWN by Squarespace's script (an svg in the text block, 3 Dec 2026), not a style of the span
      const hl = html.querySelector('.sqsrte-text-highlight'); if (hl) { const svg = fe.querySelector('.TextShape-node svg, svg'); /* drawn by Squarespace in a .TextShape-node (3 Dec 2026) */ look.text.highlight = svg ? { svg: true, stroke: getComputedStyle(svg.querySelector('path') ?? svg).stroke } : null; }
      const sc = html.querySelector('.sqsrte-scaled-text'); if (sc) look.text.scaled = getComputedStyle(sc).fontSize;
      look.text.blocks = [...html.querySelectorAll('ul,ol,blockquote')].map((e) => e.tagName.toLowerCase());
      if (look.text.blocks.length) look.text.tags = [...new Set([...look.text.tags, ...look.text.blocks])];
    }
    const svg = fe.querySelector('svg'); const path = svg?.querySelector('path, rect, ellipse, circle');
    if (svg && !html) look.shape = { svg: cs(svg, ['filter', 'overflow']), path: cs(path, ['fill', 'stroke', 'strokeWidth', 'strokeDasharray']), d: (path?.getAttribute('d') ?? '').slice(0, 40), pathRect: rel(path, fe) };
    const a = fe.querySelector('a.sqs-button-element--primary, a.sqs-button-element--secondary, a.sqs-button-element--tertiary, a[class*="sqs-button-element"], .sqs-block-button-element');
    if (a) look.button = { cls: (a.className.match(/sqs-button-element--(primary|secondary|tertiary)/) ?? [])[1] ?? null, ...cs(a, ['backgroundColor', 'color', 'borderTopLeftRadius', 'fontSize']), pos: rel(a, fe) };
    const img = fe.querySelector('img');
    if (img) { const fig = img.closest('.fluid-image-container, .sqs-image, figure') ?? img.parentElement; look.image = { img: cs(img, ['objectFit', 'transform']), frame: cs(fig, ['borderTopLeftRadius', 'clipPath', 'maskImage', 'webkitMaskImage', 'overflow']), maskSvg: !!fe.querySelector('mask, clipPath'), overlay: (() => { const o = fe.querySelector('[class*="verlay"]'); return o ? cs(o, ['backgroundColor', 'opacity', 'mixBlendMode']) : null; })(), pos: rel(img, fe) }; if (id === hoverId) look.image.hoverTransform = [img, img.parentElement, fig].map((e) => getComputedStyle(e).transform).join(' | '); }
    const hr = fe.querySelector('hr, .horizontalrule-block, [class*="horizontalrule"]');
    if (hr && !html) look.line = { ...cs(hr, ['borderTopWidth', 'backgroundColor', 'opacity', 'transform']), pos: rel(hr, fe) };
    blocks[id] = look;
  }
  const sections = {};
  for (const sid of secIds ?? []) {
    const s = document.querySelector(`section[data-section-id="${sid}"]`); if (!s) { sections[sid] = { missing: true }; continue; }
    const r = s.getBoundingClientRect(); const fe = s.querySelector('.fluid-engine'); const fs = fe ? getComputedStyle(fe) : null;
    const bgEl = s.querySelector('.section-background'); const ov = s.querySelector('.section-background-overlay');
    const items = [...s.querySelectorAll('.fe-block')].map((b) => b.getBoundingClientRect()).filter((b) => b.width);
    const [A, B, C] = items; // labels: A (top-left), B (beside A), C (under A) on desktop
    const content = s.querySelector('.content-wrapper, .section-border + .content-wrapper') ?? fe;
    const cr = fe?.getBoundingClientRect();
    sections[sid] = {
      theme: s.getAttribute('data-section-theme'), anchor: s.id || s.getAttribute('data-anchor') || null, height: Math.round(r.height),
      bgImage: !!s.querySelector('.section-background img, .section-background-content img, [data-section-background-image]'),
      overlayOpacity: ov ? getComputedStyle(ov).opacity : null, overlayColour: ov ? getComputedStyle(ov).backgroundColor : null,
      rows: fs ? fs.gridTemplateRows.split(' ').length - 0 : null, gridRows: fs?.gridTemplateRows?.slice(0, 120) ?? null,
      colGapPx: A && B && Math.abs(A.top - B.top) < 4 ? Math.round(B.left - A.right) : null, rowGapPx: A && C && Math.abs(A.left - C.left) < 4 ? Math.round(C.top - A.bottom) : null,
      contentTopGap: cr ? Math.round(cr.top - r.top) : null, contentBottomGap: cr ? Math.round(r.bottom - cr.bottom) : null,
      bgInset: bgEl ? (() => { const b = bgEl.getBoundingClientRect(); return b.left - r.left > 4 || r.right - b.right > 4; })() : null,
      divider: !!s.querySelector('.section-divider-display, .section-divider-svg, [class*="section-divider"] svg, .section-border svg'),
      art: !!s.querySelector('canvas, .section-background-canvas, [class*="generative"], [class*="art-"]'),
      contentWidth: content ? Math.round(content.getBoundingClientRect().width) : null,
    };
  }
  return { blocks, sections, width: innerWidth };
}

/** The difference between a test block's look and its control's look (pure). Keys = "part.prop". */
export function lookDiff(a, b) {
  const flat = (o, p = '', out = {}) => { for (const [k, v] of Object.entries(o ?? {})) { if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, `${p}${k}.`, out); else out[`${p}${k}`] = JSON.stringify(v); } return out; };
  const A = flat(a); const B = flat(b);
  const keys = new Set([...Object.keys(A), ...Object.keys(B)]);
  const d = {};
  for (const k of keys) if (A[k] !== B[k] && !/^fe\.rect\./.test(k)) d[k] = [B[k] ?? null, A[k] ?? null];
  return d;
}

/** Judges one test from its looks in each view (pure). views = { live: {desktop, phone}, editor: {desktop, phone} } of
 * { look, control }. Returns { seenLive, editorMatchesLive, liveDiff, editorDiff }. */
export function judge(test, views) {
  const wants = test.view === 'both' ? ['desktop', 'phone'] : [test.view ?? 'desktop'];
  const seen = (v, w) => { const x = v?.[w]; if (!x?.look) return null; return test.expect ? !!test.expect(x.look, x.control, w) : Object.keys(lookDiff(x.look, x.control)).length > 0; };
  const liveSeen = wants.map((w) => seen(views.live, w));
  // the editor does not play hover animations (edit mode): an animation row is judged on the live page only
  const edSeen = wants.map((w) => (test.hover ? null : seen(views.editor, w)));
  const seenLive = liveSeen.every((s) => s === true);
  const editorKnown = edSeen.some((s) => s !== null);
  const editorMatchesLive = !editorKnown ? null : wants.every((w, i) => edSeen[i] === null || edSeen[i] === liveSeen[i]);
  return { seenLive, liveSeen: Object.fromEntries(wants.map((w, i) => [w, liveSeen[i]])), editorSeen: Object.fromEntries(wants.map((w, i) => [w, edSeen[i]])), editorMatchesLive, liveDiff: Object.fromEntries(wants.map((w) => [w, views.live?.[w]?.look ? (test.expect ? null : lookDiff(views.live[w].look, views.live[w].control)) : null])) };
}

// ------------------------------------------------------------------ the live run
const TOOL = path.join(HERE, '..');
const relPath = (f) => path.relative(TOOL, f).replace(/\\/g, '/');

/** The LIVE page as a visitor sees it. The practice site has a site password, so (as shot-private-page.mjs) the page
 * is opened in a same-origin frame of a signed-in robots.txt tab of the shared browser, at the real width. */
export async function liveLooks(board, dir) {
  const out = {};
  for (const [w, width] of [['desktop', 1440], ['phone', 390]]) {
    const { tab: host, close } = await openSiteTab(PRACTICE_SITE);
    try {
      await host.setViewportSize({ width: width + 40, height: 1000 });
      await host.evaluate(({ u, W }) => { document.body.innerHTML = ''; document.body.style.margin = '0'; const f = document.createElement('iframe'); f.id = 'v'; f.src = `/${u}?nocache=${Date.now()}`; f.style.cssText = `width:${W}px;height:1000px;border:0;display:block`; document.body.appendChild(f); }, { u: MAP_PAGE, W: width });
      const tab = await (await host.waitForSelector('#v')).contentFrame();
      await tab.waitForLoadState('load', { timeout: 90000 }).catch(() => {});
      await sleep(3000);
      const h = await tab.evaluate(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo({ top: y, behavior: 'instant' }); await s(150); } scrollTo({ top: 0, behavior: 'instant' }); for (const im of document.querySelectorAll('img[data-src]')) if (!im.src) im.src = im.dataset.src; await s(1500); return document.documentElement.scrollHeight; });
      // the frame as tall as the page: every block is on screen for its picture
      await host.evaluate((H) => { document.getElementById('v').style.height = `${H}px`; }, Math.min(h, 16000));
      await host.setViewportSize({ width: width + 40, height: Math.min(h, 16000) });
      await sleep(3000);
      const ids = board.blocks.map((x) => x.id); const secIds = board.sections.map((s) => s.id);
      await tab.evaluate(waitHighlights).catch(() => {});
      const look = await tab.evaluate(lookIn, { ids, secIds });
      // hover tests: the look is taken with the mouse on the block
      for (const bl of board.blocks.filter((x) => x.test && BLOCK_TESTS[Number(x.test.split('#')[1])].hover)) {
        if (w === 'phone') continue;
        // the mouse on the block: up to 2 tries (one hover was sometimes missed, 3 Dec 2026)
        const loc = tab.locator(`.fe-block-${bl.id}`);
        for (let k = 0; k < 2; k++) {
          await host.mouse.move(0, 0); await sleep(300);
          await loc.hover({ force: true, timeout: 5000 }).catch(() => {}); await sleep(1500);
          look.blocks[bl.id] = (await tab.evaluate(lookIn, { ids: [bl.id], secIds: [], hoverId: bl.id })).blocks[bl.id];
          if (/matrix\(1\.(0[5-9]|1)/.test(JSON.stringify(look.blocks[bl.id]))) break;
        }
        await host.mouse.move(0, 0); await sleep(300);
      }
      if (look.blocks && Object.values(look.blocks).every((b) => b.missing)) throw new Error(`the live page showed none of the ${board.blocks.length} board blocks (password page? picture ${relPath(path.join(dir, `live-${w}.jpg`))})`);
      const full = path.join(dir, `live-${w}.jpg`);
      await (await host.$('#v')).screenshot({ path: full, type: 'jpeg', quality: 60, timeout: 30000 }).catch(() => {});
      const clips = {};
      const clip = async (sel, f) => (await tab.locator(sel).first().screenshot({ path: f, type: 'jpeg', quality: 70, timeout: 4000 }).then(() => true).catch(() => false)) ? relPath(f) : null;
      for (const bl of board.blocks) {
        const f = path.join(dir, 'blocks', `live-${w}-${bl.test ? bl.test.replace(/[^a-z0-9#.-]/gi, '_').replace('#', '-') : `control-${bl.kind}`}.jpg`);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        const r = await clip(`.fe-block-${bl.id}`, f); if (r) clips[bl.id] = r;
      }
      for (const s of board.sections) { const r = await clip(`section[data-section-id="${s.id}"]`, path.join(dir, 'blocks', `live-${w}-section-${s.n}.jpg`)); if (r) clips[s.id] = r; }
      out[w] = { look, full: relPath(full), clips };
    } finally { await close(); }
  }
  return out;
}

export async function editorLooks(board, dir) {
  const { practiceBrowser, enterEdit, previewOf, exitWithoutSaving, EDITOR_VIEWPORT } = await import('./practice.js');
  process.env.SQSP_SHARED_CDP ||= 'http://127.0.0.1:9555';
  const { hidden, ctx } = await practiceBrowser();
  const out = {};
  try {
    const page = await enterEdit(ctx, MAP_PAGE);
    // desktop at 1440 (as the live view); phone at 600: under 768 the editor shows the PHONE layout, but at 390 its
    // frame stayed 1440 wide and showed nothing (3 Dec 2026)
    for (const [w, vp] of [['desktop', { width: 1440, height: 1000 }], ['phone', EDITOR_PHONE]]) {
      await page.setViewportSize(vp); await sleep(4000);
      const f = previewOf(page);
      await f.evaluate(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); const h = document.body.scrollHeight; for (let y = 0; y < h; y += 400) { scrollTo(0, y); await s(120); } scrollTo(0, 0); await s(1200); }).catch(() => {});
      await f.evaluate(waitHighlights).catch(() => {});
      const look = await f.evaluate(lookIn, { ids: board.blocks.map((x) => x.id), secIds: board.sections.map((s) => s.id) });
      const full = path.join(dir, `editor-${w}.jpg`);
      await page.screenshot({ path: full, type: 'jpeg', quality: 60 }).catch(() => {});
      const clips = {};
      for (const bl of board.blocks) {
        const fpath = path.join(dir, 'blocks', `editor-${w}-${bl.test ? bl.test.replace(/[^a-z0-9#.-]/gi, '_').replace('#', '-') : `control-${bl.kind}`}.jpg`);
        const loc = f.locator(`.fe-block-${bl.id}`);
        await loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
        const ok = await loc.screenshot({ path: fpath, type: 'jpeg', quality: 70, timeout: 4000 }).then(() => true).catch(() => false);
        if (ok) clips[bl.id] = relPath(fpath);
      }
      for (const s of board.sections) {
        const fpath = path.join(dir, 'blocks', `editor-${w}-section-${s.n}.jpg`);
        const loc = f.locator(`section[data-section-id="${s.id}"]`);
        await loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
        const ok = await loc.screenshot({ path: fpath, type: 'jpeg', quality: 60, timeout: 4000 }).then(() => true).catch(() => false);
        if (ok) clips[s.id] = relPath(fpath);
      }
      out[w] = { look, full: relPath(full), clips, frameWidth: look.width };
    }
    await page.setViewportSize(EDITOR_VIEWPORT);
    await exitWithoutSaving(page);
  } finally { await hidden.close(); }
  return out;
}

/** The whole run. Returns the results object (also written to data/sqsp-map/tests/<stamp>/results.json). */
export async function runBoard({ only = null, editor = true, reuse = null, log = console.log } = {}) {
  const busy = buildRunning(); if (busy) throw new Error(`a build holds a site lock (${busy.file}): not now`);
  process.env.SQSP_SHARED_CDP ||= 'http://127.0.0.1:9555';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(DATA, 'sqsp-map', 'tests', stamp); fs.mkdirSync(path.join(dir, 'blocks'), { recursive: true });
  const pick = (t) => !only || only.includes(t.row);
  const blockTests = BLOCK_TESTS.filter(pick); const sectionTests = SECTION_TESTS.filter(pick);
  const started = Date.now();
  let board; let saved; let back;
  if (reuse) { // measure again WITHOUT saving (the board of an earlier run, still on the page)
    const r = JSON.parse(fs.readFileSync(path.join(TOOL, reuse, 'board.json'), 'utf8')); board = r.board; back = r.back;
  } else {
  const { tab, close } = await openSiteTab(PRACTICE_SITE);
  try {
    const cid = await collectionOf(tab, MAP_PAGE);
    // the sections the tests need (server-made ids; add-section-data.mjs takes the save lock itself)
    const doc0 = JSON.parse((await tab.evaluate(async (id) => (await fetch(`/api/pages/by-collection-id/${id}`, { credentials: 'include', cache: 'no-store' })).text(), cid)));
    const have = (doc0.regions ?? []).flatMap((r) => r.sections ?? []).length;
    for (let k = have; k < SECTIONS_NEEDED; k++) { log(`  adding section ${k + 1} of ${SECTIONS_NEEDED} to /${MAP_PAGE}`); await addSection(PRACTICE_SITE, cid, { tab, page: MAP_PAGE, log: () => {} }); }
    const res = await saveDocument(tab, cid, {
      change: (doc) => (board = buildBoard(doc, { blockTests: BLOCK_TESTS, sectionTests: SECTION_TESTS })),
      check: (before, now) => { saved = now; const n = gridSections(now)[0]?.fluidEngineContext?.gridContents?.length ?? 0; return n === board.blocks.length ? null : `the board came back with ${n} blocks, ${board.blocks.length} written`; },
      backupDir: path.join(DATA, 'copies', 'site-backups', PRACTICE_HOST, 'zz-map-test'),
      log, withSaveLock,
    });
    log(`  board saved: ${board.blocks.length} blocks, ${board.sections.length} test sections (${res.saved ? 'saved' : 'NOT saved'})`);
  } finally { await close(); }
  back = readBack(saved, board, { blockTests: BLOCK_TESTS, sectionTests: SECTION_TESTS });
  fs.writeFileSync(path.join(dir, 'board.json'), JSON.stringify({ board, back }, null, 1));
  }
  await sleep(4000); // the live page needs a moment after a save
  const live = await liveLooks(board, dir);
  const ed = editor ? await editorLooks(board, dir).catch((e) => { log(`  EDITOR looks not taken: ${String(e.message).split('\n')[0]}`); return null; }) : null;
  const controlOf = (kind) => board.blocks.find((b) => b.control && b.kind === kind).id;
  const results = [];
  for (const b of board.blocks.filter((x) => x.test)) {
    const t = BLOCK_TESTS[Number(b.test.split('#')[1])]; if (!pick(t)) continue;
    const view = (src) => (src ? Object.fromEntries(['desktop', 'phone'].map((w) => [w, { look: src[w]?.look?.blocks?.[b.id], control: src[w]?.look?.blocks?.[controlOf(b.kind)] }])) : null);
    const j = judge(t, { live: view(live), editor: view(ed) });
    results.push({ test: b.test, row: t.row, note: t.note ?? null, kind: t.kind, blockId: b.id, ...back[b.test], ...j,
      evidence: [live.desktop.full, live.phone.full, ...(ed ? [ed.desktop.full, ed.phone.full] : []), ...['desktop', 'phone'].flatMap((w) => [live[w]?.clips?.[b.id], ed?.[w]?.clips?.[b.id]]).filter(Boolean)],
      looks: { live: view(live), editor: view(ed) } });
  }
  for (const s of board.sections) for (const w of s.tests) {
    const t = SECTION_TESTS.find((x) => x.row === w.row && x.section === s.n); if (!pick(t)) continue;
    const seen = (src, vw) => { const l = src?.[vw]?.look?.sections?.[s.id]; return l ? !!t.expect(l, vw) : null; };
    const lv = { desktop: seen(live, 'desktop'), phone: seen(live, 'phone') };
    const ev = ed ? { desktop: seen(ed, 'desktop'), phone: seen(ed, 'phone') } : null;
    const k = `${w.row}@s${s.n}`;
    results.push({ test: k, row: t.row, note: t.note ?? null, kind: 'section', sectionId: s.id, ...back[k], seenLive: lv.desktop === true, liveSeen: lv, editorSeen: ev, editorMatchesLive: ev ? (ev.desktop === null ? null : ev.desktop === lv.desktop) : null,
      evidence: [live.desktop.full, live.phone.full, ...(ed ? [ed.desktop.full, ed.phone.full] : []), live.desktop.clips[s.id], live.phone.clips[s.id], ed?.desktop?.clips?.[s.id], ed?.phone?.clips?.[s.id]].filter(Boolean),
      looks: { live: { desktop: live.desktop.look.sections[s.id], phone: live.phone.look.sections[s.id] }, editor: ed ? { desktop: ed.desktop.look.sections[s.id], phone: ed.phone.look.sections[s.id] } : null } });
  }
  const out = { at: new Date().toISOString(), page: `${PRACTICE_SITE}/${MAP_PAGE}`, minutes: Math.round((Date.now() - started) / 6000) / 10, saves: reuse ? 0 : 1, reusedBoard: reuse, dir: relPath(dir), editorFrame: ed ? { desktop: ed.desktop.frameWidth, phone: ed.phone.frameWidth } : null, results };
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(out, null, 1));
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const opt = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
  if (cmd === 'run') {
    runBoard({ only: opt('--only') ? opt('--only').split(',') : null, editor: !rest.includes('--no-editor'), reuse: opt('--reuse') }).then((r) => {
      for (const x of r.results) console.log(`${x.saved ? 'SAVED' : 'NOT SAVED'} | live ${x.seenLive ? 'SEEN' : 'not seen'} ${JSON.stringify(x.liveSeen)} | editor=live ${x.editorMatchesLive} | ${x.test} ${x.note ?? ''}`);
      console.log(`results: ${r.dir}/results.json (${r.minutes} min, ${r.saves} save)`);
    }).catch((e) => { console.error(`STOPPED: ${e.message}`); process.exitCode = 1; });
  } else { console.log('Usage: node squarespace/map-tests.mjs run [--only <rowId,...>] [--no-editor]'); process.exitCode = 1; }
}
