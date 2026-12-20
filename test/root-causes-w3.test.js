// ROOT CAUSES (owner 9 Dec 2026, Stacy Services): phone buttons Fit instead of Fill; the kit's berry copied into the
// list; one script colour for every theme (berry on the dark green hero); 01/02/03 made the script font by <em>; the
// MassHealth seal drawn twice and spilling its block; soft photos that only the live page showed. No client data read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buttonAlignValue, gridBox, gridGeometry, codeSizeOf, codeBoxFaults, codeDrawsBackground, doubleDrawingFaults, codeHtml, expandPage } from '../squarespace/layout-list.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { toList, fillOf, withPhoneButtons } from '../scripts/html-to-layout.mjs';
import { checkExpanded, codeBlockBoxFaults } from '../scripts/layout-check.mjs';
import { scriptWordsPart, scriptLinePart, themeColourRules, themeBackgrounds } from '../scripts/site-kit.mjs';
import { photoStretch, servedWidth, softPhotoFaults, imageSize } from '../scripts/list-photo-sharpness.mjs';

const site = { colours: { palette: { ink: '#2B2622', ivory: '#FFFDF9', berry: '#9C3D5E', green: '#24382C' }, themes: { white: { background: 'ivory', heading: 'ink', body: 'ink', label: 'ink', button: 'ink', buttonText: 'ivory', overlay: 'ink' } }, photoOverlay: 'ink' }, images: {} };
const btn = (o) => ({ kind: 'button', cls: 'fe-block b btn-b', tag: 'div', d: '1/2/2/8', m: '1/2/2/10', btnCls: 'btn pri sqs-button-element--primary', text: 'Book', href: '/contact', justify: 'flex-start', ...o });
const txt = (o) => ({ kind: 'text', cls: 'fe-block b t', tag: 'div', d: '1/2/2/12', m: '1/2/2/10', kids: 1, tagIn: 'p', inner: 'Compassionate care', kidCls: 'p2', color: 'rgb(156, 61, 94)', align: 'left', ...o });
const one = (b) => toList([{ theme: 'white', bg: 'rgba(0, 0, 0, 0)', rd: 8, rm: 10, blocks: [b] }], site, { page: 'p', title: 'P' });

test('FILL: the list says Fill (desktop / phone), the builder writes Squarespace\'s own stretchedToFill, the check takes it', () => {
  assert.deepEqual(buttonAlignValue('left'), { buttonAlignment: 'left', containerStyles: { stretchedToFill: false } });
  assert.equal(buttonAlignValue('left', { fill: true }).containerStyles.stretchedToFill, true);
  const m = buttonAlignValue('left', { mfill: true });
  assert.equal(m.containerStyles.stretchedToFill, false, 'desktop stays Fit');
  assert.deepEqual(m.breakpointOverrides, { system_mobile: { containerStyles: { stretchedToFill: true } } });
  assert.equal(buttonAlignValue('center', { fill: true, mfill: false }).breakpointOverrides.system_mobile.containerStyles.stretchedToFill, false);
  const p = partOf({ type: 'button', at: 's1 b1', d: [2, 8, 1, 2], m: [2, 10, 1, 2], text: 'Book', href: '/contact', align: 'left', mfill: true }, { nativeColor: () => ({}) });
  assert.equal(p.value.breakpointOverrides.system_mobile.containerStyles.stretchedToFill, true);
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const f = (extra) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 4, m: 4 }, blocks: [{ key: 'b', type: 'button', d: [2, 8, 1, 2], m: [2, 10, 1, 2], text: 'Book', href: '/contact', ...extra }] }] }, s2), s2).faults.filter((t) => /fill|field/i.test(t));
  assert.deepEqual(f({ fill: false, mfill: true }), []);
  assert.ok(f({ mfill: 'yes' }).some((t) => /mfill must be true/.test(t)));
});

test('FILL: the converter reads data-fill / a button drawn >= 90% of its block, at 1440 and at 390', () => {
  assert.equal(fillOf('true', 0.2), true); assert.equal(fillOf('false', 1), false); assert.equal(fillOf(null, 0.95), true); assert.equal(fillOf(null, 0.6), null);
  const read = withPhoneButtons([{ theme: 'white', bg: 'rgba(0, 0, 0, 0)', rd: 8, rm: 10, blocks: [btn({ btnRatio: 0.4 })] }], [[0.97]]);
  const b = toList(read, site, { page: 'p', title: 'P' }).list.sections[0].blocks[0];
  assert.equal(b.fill, undefined); assert.equal(b.mfill, true, 'a 346px phone button in a 350px column = Fill');
  assert.equal(one(btn({ btnRatio: 0.95, mBtnRatio: 0.95 })).list.sections[0].blocks[0].fill, true);
  assert.equal(one(btn({ btnRatio: 0.95, mBtnRatio: 0.95 })).list.sections[0].blocks[0].mfill, undefined, 'the phone takes the desktop Fill');
});

test('CONVERTER COLOURS: a colour only the kit gives is not the list\'s; the design\'s own colour is', () => {
  // the kit made the script line berry; switched off, the line is the theme's heading ink: no colour in the list
  const kitOnly = one(txt({ inner: 'Before birth', kidCls: 'h4', color: 'rgb(156, 61, 94)', ownColor: 'rgb(43, 38, 34)' })).list.sections[0].blocks[0];
  assert.equal(kitOnly.color, undefined);
  const own = one(txt({ inner: 'Before birth', kidCls: 'h4', color: 'rgb(156, 61, 94)', ownColor: 'rgb(156, 61, 94)' })).list.sections[0].blocks[0];
  assert.equal(own.color, '#9C3D5E', 'the design\'s own colour stays');
  // parts: each part's own colour
  const parts = one(txt({ kids: 2, parts: [{ tag: 'H3', cls: '', inner: 'A', color: 'rgb(156, 61, 94)', own: 'rgb(43, 38, 34)', align: 'left' }, { tag: 'P', cls: '', inner: 'B', color: 'rgb(43, 38, 34)', own: 'rgb(43, 38, 34)', align: 'left' }] })).list.sections[0].blocks[0];
  assert.equal(parts.parts[0].color, undefined);
});

test('ITALIC AS DRAWN: a step number is italic only when drawn so and italics are not the script font; an italic paragraph = <em>', () => {
  const n = (o) => one(txt({ kidCls: 'num', inner: '01', ...o })).list.sections[0].blocks[0];
  assert.equal(n({ italic: false }).words, '01', 'upright number: no <em> (it was the script font through the kit)');
  assert.equal(n({ italic: true, kitEm: true }).words, '01', 'italic heading words = script font on this site: none');
  assert.equal(n({ italic: true, kitEm: false }).words, '<em>01</em>');
  assert.equal(one(txt({ italic: true })).list.sections[0].blocks[0].words, '<em>Compassionate care</em>');
  const r = one(txt({ kidCls: 'h3', italic: true, kitEm: true }));
  assert.ok(r.faults.some((f) => /ITALIC H3/.test(f)), 'an italic heading on a script-words site is a conversion fault');
});

test('KIT COLOUR PER THEME: the script colour on a dark theme is a readable site colour (a variable, no colour code)', () => {
  const palette = ['#FFFDF9', '#F2DADF', '#9C3D5E', '#24382C', '#2B2622'];
  const themes = themeBackgrounds({ palette: { ivory: '#FFFDF9', green: '#24382C' }, themes: { white: { background: 'ivory' }, dark: { background: 'green' } } });
  assert.deepEqual(themes, { white: '#FFFDF9', dark: '#24382C' });
  const sw = { font: 'Great Vibes', color: '#9C3D5E', ratio: 1, line: 1 };
  const line = scriptLinePart(sw, 'Cormorant Garamond', palette, themes);
  assert.match(line, /\.sqs-html-content h4 \{[^}]*color: hsla\(var\(--accent-hsl\), 1\);/);
  assert.match(line, /\[data-section-theme="dark"\] \.sqs-html-content h4 \{ color: hsla\(var\(--lightAccent-hsl\), 1\); \}/, 'the nearest readable colour: the pale pink');
  assert.doesNotMatch(line, /data-section-theme="white"/, 'berry is readable on ivory');
  const words = scriptWordsPart(sw, palette, themes);
  assert.match(words, /\[data-section-theme="dark"\] \.sqs-html-content h1 em, \[data-section-theme="dark"\] \.sqs-html-content h2 em/);
  assert.doesNotMatch(line + words, /#9C3D5E|#F2DADF/i);
  assert.equal(themeColourRules(['h4'], '#9C3D5E', null, themes), '', 'no palette: nothing');
  assert.equal(scriptLinePart(sw, 'Cormorant Garamond', palette), scriptLinePart(sw, 'Cormorant Garamond', palette, {}), 'no themes: as before');
});

const SEAL = `<div class="sd-seal" role="img"><div><b>MassHealth</b></div></div>
<style>
.sd-seal { position: relative; width: {{size|168}}px; height: {{size|168}}px; border-radius: 50%; background: #FAF5EE; }
.sd-seal::before { content: ""; inset: 8px; }
@media (max-width: 767px) { .sd-seal { width: {{msize|132}}px; height: {{msize|132}}px; } }
</style>`;

test('CODE BOX: the grid box of a place (the shell\'s own sizes) and a badge that must fit its block at every width', () => {
  assert.equal(gridBox([2, 6, 1, 2], 1024).w, 147.8); assert.equal(gridBox([2, 6, 1, 2], 1440).w, 211.6);
  assert.equal(gridBox([2, 12, 1, 2], 1440, gridGeometry({ spacing: { 'Page Width (Max)': '1160px', 'Site Margin': '9.722vw' } })).w, 476.9, 'Stacy: 1160px page, 140px margin');
  const size = codeSizeOf(codeHtml(SEAL));
  assert.deepEqual(size, { root: 'sd-seal', d: { w: 168, h: 168 }, m: { w: 132, h: 132 } });
  assert.deepEqual(codeSizeOf(codeHtml(SEAL, { size: 140, msize: 120 })).d, { w: 140, h: 140 }, 'vars size / msize per page');
  const b = { at: 's1 b2', part: 'seal', d: [2, 6, 5, 11], m: [3, 9, 5, 11] };
  const f = codeBoxFaults(b, size, { widths: [1440, 1024] });
  assert.ok(f.some((l) => /CODE BOX 1024px: .*168px wide, its block 147.8px: it spills/.test(l)), f.join(' | '));
  assert.ok(f.some((l) => l.includes('make the part shrink with its block (its root width: min(168px, 100%)')), 'a fixed part that spills at 1024 is told to shrink with its block');
  assert.ok(!f.some((l) => /1440px: .*wide/.test(l)), '4 columns at 1440 (212px) hold it');
  assert.ok(codeBoxFaults({ ...b, d: [2, 12, 5, 11] }, size, { widths: [1440] }).some((l) => /more than one cell bigger/.test(l)), 'a 10-column block = an empty card around it');
  assert.deepEqual(codeBoxFaults(b, null), [], 'a part that fills its block has no fixed size');
});

test('DOUBLE DRAWING: a shape under a code part that draws its own background', () => {
  assert.equal(codeDrawsBackground(codeHtml(SEAL)), true);
  assert.equal(codeDrawsBackground('<div class="month"><b>{{n|1}}</b></div><style>.month { font-size: 40px; color: #333; }</style>'), false);
  const blocks = [{ at: 's1 b1', type: 'shape', d: [2, 6, 5, 11], m: [2, 6, 5, 11] }, { at: 's1 b2', type: 'code', part: 'seal', d: [2, 6, 5, 11], m: [2, 6, 5, 11] }];
  assert.ok(doubleDrawingFaults(blocks, () => true)[0].includes('DOUBLE DRAWING'));
  assert.deepEqual(doubleDrawingFaults(blocks, () => false), [], 'a text-only code part on its card shape is fine');
  assert.deepEqual(doubleDrawingFaults([blocks[0], { ...blocks[1], d: [10, 14, 5, 11], m: [6, 10, 20, 26] }], () => true), []);
  // through the list check: the part's text read from the site's look files
  const look = { code: { seal: 'look/code/seal.html' } };
  const all = codeBlockBoxFaults(blocks, look, () => SEAL);
  assert.ok(all.some((l) => /DOUBLE DRAWING/.test(l)) && all.some((l) => /CODE BOX/.test(l)));
});

test('SOFT PHOTO: the file Squarespace serves for the box against the width the photo is drawn at', () => {
  assert.equal(servedWidth(477, 1600), 500); assert.equal(servedWidth(546, 1600), 750); assert.equal(servedWidth(900, 800), 800);
  const r = photoStretch({ w: 477, h: 598 }, { w: 1600, h: 900 });
  assert.equal(r.file, 500); assert.equal(r.k, 2.13, 'the Services nursery photo: x2.13');
  assert.equal(photoStretch({ w: 343, h: 339 }, { w: 1600, h: 900 }).k, 1.21);
  const geo = gridGeometry({ spacing: { 'Page Width (Max)': '1160px', 'Site Margin': '9.722vw' } });
  const x = { sections: [{ blocks: [{ at: 's3 b5', type: 'image', img: 'nursery', d: [2, 12, 11, 27], m: [2, 10, 13, 23] }, { at: 's3 b6', type: 'image', img: 'wide', d: [2, 12, 11, 14], m: [2, 10, 13, 16] }] }] };
  const f = softPhotoFaults(x, { nursery: { w: 1600, h: 900 }, wide: { w: 2400, h: 900 } }, { geo });
  assert.equal(f.length, 1, f.join(' | ')); assert.match(f[0], /s3 b5: SOFT PHOTO 1440px: "nursery" .* stretched x2/);
  assert.match(f[0], /upload a crop of the box's shape about 2x the box width/);
});

test('SOFT PHOTO: picture sizes from the file header (PNG, JPEG)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'w3-img-'));
  const png = Buffer.alloc(33); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(1600, 16); png.writeUInt32BE(900, 20);
  fs.writeFileSync(path.join(dir, 'a.png'), png);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0x84, 0x06, 0x40, 0x03, 0, 0, 0, 0, 0, 0]);
  fs.writeFileSync(path.join(dir, 'b.jpg'), jpg);
  assert.deepEqual(imageSize(path.join(dir, 'a.png')), { w: 1600, h: 900 });
  assert.deepEqual(imageSize(path.join(dir, 'b.jpg')), { w: 1600, h: 900 });
  assert.equal(imageSize(path.join(dir, 'none.jpg')), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('FILL + PHONE TRANSFORM: a phone Fill button with a phone Scale keeps its Fill (the phone styles are merged)', () => {
  const p = partOf({ type: 'button', at: 's1 b1', d: [2, 8, 1, 2], m: [2, 10, 1, 2], text: 'Book', href: '/contact', align: 'left', mfill: true, mdesign: { scale: [90, 90] } }, { nativeColor: () => ({}) });
  const pm = p.value.breakpointOverrides.system_mobile;
  assert.equal(pm.containerStyles?.stretchedToFill, true, JSON.stringify(pm));
  assert.ok(JSON.stringify(pm).includes('90') || JSON.stringify(pm).includes('0.9'), `the phone scale is still there: ${JSON.stringify(pm)}`);
});

test('SOFT PHOTO CURE: the crop plan (tallest box shape, focal centred, ~2x the box) and the grid page pointer', async () => {
  const M = await import('../scripts/list-photo-sharpness.mjs');
  const p = M.cropPlan({ w: 1600, h: 1067 }, [0.5, 0.6], [{ w: 477, h: 598 }]);
  assert.deepEqual([p.w, p.h, p.x, p.y, p.outW], [851, 1067, 375, 0, 851]);
  assert.ok(M.photoStretch({ w: 477, h: 598 }, { w: p.outW, h: p.outH }).k <= 1, 'the crop is not stretched in its box');
  const edge = M.cropPlan({ w: 1600, h: 1067 }, [0.02, 0.5], [{ w: 477, h: 598 }]);
  assert.equal(edge.x, 0, 'the crop stays inside the photo'); assert.ok(edge.focal[0] < 0.1);
  const two = M.cropPlan({ w: 2400, h: 1600 }, [0.5, 0.5], [{ w: 477, h: 598 }, { w: 350, h: 300 }]);
  assert.equal(Math.round((two.outW / two.outH) * 100) / 100, Math.round((477 / 598) * 100) / 100, 'the tallest box shape');
  assert.equal(two.outW, 954, 'about 2x the widest box, never the whole 1276');
  assert.match(M.cropPlan({ w: 400, h: 300 }, [0.5, 0.5], [{ w: 477, h: 598 }]).error, /bigger original/);
  const html = '<div class="b img fill" style="--d:1/2/3/4;--fp:50% 60%;--r:4px"><img src="img/n.jpg" alt=""></div><img src="img/other.jpg">';
  const out = M.gridPageWithPhoto(html, 'img/n.jpg', 'img/n-services-crop.jpg', [0.5, 0.5]);
  assert.match(out, /--fp:50% 50%;--r:4px"><img src="img\/n-services-crop\.jpg"/); assert.match(out, /img\/other\.jpg/);
  // 19 Dec 2026 (Northwind Contact): a --from-design grid page names the photo file:///<design>/img/<name>; site.json img/contact/<name>
  const abs = '<div class="b img" style="--d:1/2/3/4;--fp:50% 50%"><img src="file:///D:/x/design/img/canal.jpg" alt=""></div><img src="file:///D:/x/design/img/canal-2.jpg">';
  const out2 = M.gridPageWithPhoto(abs, 'img/contact/canal.jpg', 'img/contact/canal-contact-crop.jpg', [0.5, 0.4]);
  assert.match(out2, /--fp:50% 40%"><img src="file:\/\/\/D:\/x\/design\/img\/contact\/canal-contact-crop\.jpg"/, 'the absolute src follows the crop');
  assert.match(out2, /design\/img\/canal-2\.jpg/, 'another photo stays');
  assert.equal(M.usesPicture('{"img" : "svc-nursery", "x": 1}', 'svc-nursery'), true);
  assert.equal(M.usesPicture('{"img":"svc-nursery-2"}', 'svc-nursery'), false);
});

test('A FRESH START KEEPS THE PAGE\'S CROPS AND CODE VARS; the crop command judges the latest look round', async () => {
  const G = await import('../scripts/grid-design.mjs');
  const site = { images: { 'svc-nursery': { file: 'img/nursery-services-crop.jpg', focal: [0.5, 0.4], uncropped: 'img/nursery.jpg' }, other: { file: 'img/x-home-crop.jpg', uncropped: 'img/x.jpg' } } };
  const sections = [{ blocks: [{ type: 'code', part: 'seal' }, { type: 'image', img: 'services-nursery' }] }];
  const old = { sections: [{ blocks: [{ type: 'code', part: 'seal', vars: { size: 190, msize: 150 } }] }] };
  const k = G.keepFromEarlier(sections, { 'services-nursery': './img/nursery.jpg', 'services-x': 'img/x.jpg' }, site, old, 'services');
  assert.deepEqual(k.images['services-nursery'], { file: 'img/nursery-services-crop.jpg', focal: [0.5, 0.4] }, 'the crop of THIS page');
  assert.deepEqual(k.images['services-x'], { file: 'img/x.jpg' }, 'another page\'s crop is not taken');
  assert.deepEqual(sections[0].blocks[0].vars, { size: 190, msize: 150 }, 'the seal keeps its per-page size');
  const S = await import('../scripts/list-photo-sharpness.mjs');
  const t = { 'D/layout/services.json': 1, 'D/grid-rounds/services.list.json': 2, 'D/grid-rounds/site.json': 2 };
  const mtime = (f) => t[f.split(path.sep).join('/')] ?? 0;
  assert.match(S.listSource('D', 'services', { mtime }).pageFile.split(path.sep).join('/'), /grid-rounds\/services\.list\.json$/);
  assert.match(S.listSource('D', 'services', { mtime }).siteFile.split(path.sep).join('/'), /grid-rounds\/site\.json$/, 'no own site view: the shared one');
  t['D/grid-rounds/services.site.json'] = 2;
  assert.match(S.listSource('D', 'services', { mtime }).siteFile.split(path.sep).join('/'), /grid-rounds\/services\.site\.json$/, 'the page\'s own site view first (parallel pages overwrite the shared one)');
  t['D/layout/services.json'] = 3;
  assert.equal(S.listSource('D', 'services', { mtime }).siteFile, null, 'the saved list when it is newer');
});

// 19 Dec 2026, Brightleaf Contact phone: a text link drawn nearly as wide as its narrow block got Fill and lost the space
// under its words (LOOK style-mismatch vs the other card links). A text link takes Fill only from data-fill.
test('a text link (tertiary) never gets Fill from its drawn width', () => {
  assert.equal(fillOf(null, 0.95, 'tertiary'), null);
  assert.equal(fillOf('true', 0.2, 'tertiary'), true);
  const ter = btn({ btnCls: 'btn ter sqs-button-element--tertiary', btnRatio: 0.95, mBtnRatio: 0.97 });
  const b = toList([{ theme: 'white', bg: 'rgba(0, 0, 0, 0)', rd: 8, rm: 10, blocks: [ter] }], site, { page: 'p', title: 'P' }).list.sections[0].blocks[0];
  assert.equal(b.fill, undefined); assert.equal(b.mfill, undefined);
});
