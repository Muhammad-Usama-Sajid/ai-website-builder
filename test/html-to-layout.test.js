// THE BLOCK LIST IS MADE FROM THE DESIGN (owner, 5 Dec 2026, work order 4 W4-B): scripts/html-to-layout.mjs turns an
// html design made by eye on the real grid into the block list. Before: lists were written by hand first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gridPlace, hexOf, toList, differences, imageName } from '../scripts/html-to-layout.mjs';
import { checkPage } from '../scripts/layout-check.mjs';

const site = {
  colours: { palette: { ink: '#0F2A3B', ivory: '#F7F6F2', copper: '#B68A70', teal: '#263C3B', mist: '#D8DDD3' },
    themes: { dark: { background: 'ink', heading: 'ivory', body: 'mist', label: 'copper', line: 'copper', button: 'copper', buttonText: 'ivory', overlay: 'ink' } }, photoOverlay: 'ink' },
  header: { items: [{ title: 'Joint & Tissue Health', href: '/joint' }], button: { text: 'Book a Consultation', href: 'https://book.example.com' } },
};
const block = (o) => ({ d: '2/3/4/10', m: '2/2/4/10', z: '', dv: null, mv: null, box: { x: 0, y: 0, w: 100, h: 50 }, display: 'block', ...o });
const read = [{ cls: 'sec', id: 'top', label: 'Hero', bg: 'rgb(15, 42, 59)', rd: 10, rm: 12, top: 0, bgImg: null, blocks: [
  block({ kind: 'text', cls: 'b t h1', kids: 1, inner: '<em>Title</em>', kidCls: '', color: 'rgb(247, 246, 242)', align: 'start' }),
  block({ kind: 'text', cls: 'b t p2', kids: 1, inner: 'Body', kidCls: '', color: 'rgb(38, 60, 59)', align: 'center' }),
  block({ kind: 'image', cls: 'b fill img', tag: 'a', href: '#', aria: 'Joint and Tissue Health', src: 'img/a.jpg', alt: '', radius: 12, ovImg: 'none', ovBg: 'rgb(15, 42, 59)', ovOp: 0.12 }),
  block({ kind: 'button', cls: 'b btn-b', btnCls: 'btn pri', text: 'Book a Consultation', href: '#', justify: 'normal' }),
  block({ kind: 'line', cls: 'b fill line', lineColor: 'rgb(182, 138, 112)' }),
] }];

test('grid places: the html "row1 / col1 / row2 / col2" -> the list [c1, c2, r1, r2]', () => {
  assert.deepEqual(gridPlace('5/3/10/13'), [3, 13, 5, 10]);
  assert.equal(gridPlace('5/3'), null);
  assert.deepEqual(hexOf('rgba(216, 221, 211, 0.22)'), { hex: '#D8DDD3', a: 0.22 });
});

test('a block list from the read design: theme from the background, styles, colours off the plan only, links, overlay colour', () => {
  const r = toList(read, site, { page: 'p', title: 'P' });
  assert.deepEqual(r.faults, []);
  const s = r.list.sections[0];
  assert.equal(s.theme, 'dark'); assert.equal(s.anchor, 'top'); assert.deepEqual(s.rows, { d: 10, m: 12 });
  const [h, p, img, btn, line] = s.blocks;
  assert.deepEqual(h, { key: 'b1', d: [3, 10, 2, 4], m: [2, 10, 2, 4], type: 'text', style: 'h1', words: '<em>Title</em>' }, 'the theme heading colour is not written');
  assert.equal(p.color, '#263C3B', 'a colour other than the theme role is written'); assert.equal(p.align, 'center');
  assert.equal(img.href, '/joint', 'a "#" link = the page of that name in the planned header');
  assert.equal(img.overlay, 12); assert.equal(img.overlayColor, '#0F2A3B'); assert.equal(img.img, imageName('p', 'img/a.jpg'));
  assert.equal(btn.href, 'https://book.example.com'); assert.equal(btn.style, 'primary');
  assert.equal(line.type, 'line');
});

test('what cannot be converted stops the list (never simplified): unknown kinds, small buttons, colours off the plan', () => {
  const bad = structuredClone(read);
  bad[0].blocks.push(block({ kind: 'unknown', cls: 'b weird' }), block({ kind: 'button', cls: 'b btn-b', btnCls: 'btn out sm', text: 'Portal', href: '/p', justify: 'normal' }),
    block({ kind: 'text', cls: 'b t p1', kids: 1, inner: 'x', kidCls: '', color: 'rgb(255, 0, 0)', align: 'start' }));
  bad[0].bg = 'rgb(1, 2, 3)';
  const f = toList(bad, site, { page: 'p', title: 'P' }).faults.join('\n');
  assert.match(f, /block kind unknown/); assert.match(f, /a SMALL button/); assert.match(f, /text colour #FF0000 is not in the colour plan/);
  assert.match(f, /background #010203 is no colour theme/);
});

test('differences over the owner\'s tolerances (places 8px, sizes 16px) are listed', () => {
  const made = { 's1 b1': { x: 0, y: 0, w: 100, h: 50, color: 'rgb(247, 246, 242)', shown: true }, 's1 b2': { x: 9, y: 0, w: 100, h: 70, color: 'rgb(38, 60, 59)', shown: true } };
  const d = differences(read, made, 1440).join('\n');
  assert.doesNotMatch(d, /s1 b1/);
  assert.match(d, /s1 b2 \(text\): place off by x 9px/); assert.match(d, /s1 b2 \(text\): size off by width 0px, height 20px/);
  assert.match(d, /s1 b3 \(image\): not in the design made from the list/);
});

test('the list check knows the new picture parts: overlay colour and the card gradient (look kit 17)', async () => {
  const { checkExpanded } = await import('../scripts/layout-check.mjs');
  const { expandPage } = await import('../squarespace/layout-list.mjs');
  const s2 = { units: {}, look: { css: [], code: {} }, images: { a: { file: 'a.jpg' } } };
  const pic = (o) => ({ key: 'pic', type: 'image', img: 'a', d: [2, 10, 1, 4], m: [2, 10, 1, 4], ...o });
  const faultsOf = (b) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 6, m: 6 }, blocks: [b] }] }, s2), s2).faults.join('\n');
  assert.doesNotMatch(faultsOf(pic({ overlay: 12, overlayColor: '#0F2A3B' })), /overlay|gradient|not in the format/);
  assert.doesNotMatch(faultsOf(pic({ gradient: 'card', overlayColor: '#0F2A3B' })), /gradient|not in the format/);
  assert.match(faultsOf(pic({ overlayColor: 'ink' })), /overlayColor must be #rrggbb/);
  assert.match(faultsOf(pic({ gradient: 'radial' })), /gradient "radial"/);
  assert.match(faultsOf(pic({ gradient: 'card', overlay: 20 })), /an overlay OR the card gradient/);
  assert.equal(typeof checkPage, 'function');
});

test('a PILL (owner W4B-1): Monospace in a text card takes its colour from the look kit part, never its own', async () => {
  const { checkExpanded, checkColours } = await import('../scripts/layout-check.mjs');
  const { expandPage } = await import('../squarespace/layout-list.mjs');
  const pill = { key: 'pill', type: 'text', style: 'mono', words: '01', card: { fill: '#F7F6F2', radius: 3, pad: { d: 10, m: 10 } }, d: [2, 6, 1, 2], m: [2, 6, 1, 2] };
  const s0 = { units: {}, images: {}, look: { css: [], code: {} } };
  const x = expandPage({ page: 'p', sections: [{ rows: { d: 4, m: 4 }, blocks: [pill] }] }, s0);
  assert.match(checkExpanded(x, s0).faults.join('\n'), /needs the site-wide look kit part "\/\* native component: pill/);
  const s1 = { ...s0, look: { css: ['pill.css'], code: {} } };
  assert.doesNotMatch(checkExpanded(x, s1, { exists: () => true, read: () => '/* native component: pill */ x{}' }).faults.join('\n'), /pill|Monospace/);
  const x2 = expandPage({ page: 'p', sections: [{ rows: { d: 4, m: 4 }, blocks: [{ ...pill, color: '#263C3B' }] }] }, s1);
  assert.match(checkExpanded(x2, s1, { exists: () => true, read: () => '/* native component: pill */' }).faults.join('\n'), /no colour on Monospace .*or a PILL/);
  const plan = { palette: { a: '#F7F6F2', b: '#263C3B', c: '#EEEEEE' }, themes: {}, photoOverlay: 'b', pill: { fill: 'a', text: 'b' } };
  assert.ok(checkColours({ colours: plan }).contrast.find((k) => k.theme === 'pill').ratio >= 4.5);
  assert.match(checkColours({ colours: { ...plan, pill: { fill: 'a', text: 'c' } } }).faults.join('\n'), /colours\.pill: text c on a = [\d.]+:1 contrast/);
});

test('the focal point a design draws (object-position) goes with the picture; the middle is not written (Wellness 7 Dec)', () => {
  const withFp = [{ ...read[0], bgImg: { src: 'img/bg.jpg', op: 0, ov: null, fp: '62% 40%' }, blocks: [
    block({ kind: 'image', cls: 'b fill img', tag: 'div', src: 'img/b.jpg', alt: '', radius: 0, ovImg: 'none', ovBg: 'rgb(15, 42, 59)', ovOp: 0, fp: '45% 35%' }),
    block({ kind: 'image', cls: 'b fill img', tag: 'div', src: 'img/c.jpg', alt: '', radius: 0, ovImg: 'none', ovBg: 'rgb(15, 42, 59)', ovOp: 0, fp: '50% 50%' })] }];
  const r = toList(withFp, site, { page: 'p', title: 'P' });
  assert.deepEqual(r.focal[imageName('p', 'img/bg.jpg')], [0.62, 0.4]);
  assert.deepEqual(r.focal[imageName('p', 'img/b.jpg')], [0.45, 0.35]);
  assert.equal(imageName('p', 'img/c.jpg') in r.focal, false);
  // (19 Dec 2026, Northwind About s7) a picture DRAWN at the centre is listed, so an older site.json focal point goes;
  // one drawn with a point, or with no place at all, is not
  assert.deepEqual(r.centred, [imageName('p', 'img/c.jpg')]);
  const noFp = [{ ...read[0], bgImg: null, blocks: [block({ kind: 'image', cls: 'b fill img', tag: 'div', src: 'img/d.jpg', alt: '', radius: 0, ovImg: 'none', ovBg: 'rgb(15, 42, 59)', ovOp: 0 })] }];
  assert.deepEqual(toList(noFp, site, { page: 'p', title: 'P' }).centred, []);
});

test('one picture used twice with different focal points is a conversion fault (one library item = one crop; Wellness 7 Dec)', () => {
  const imgB = (src, fp) => block({ kind: 'image', cls: 'b fill img dh', tag: 'div', src, alt: '', radius: 0, ovImg: 'none', ovBg: 'rgb(15, 42, 59)', ovOp: 0, fp });
  const twice = [{ ...read[0], bgImg: { src: 'img/hero.jpg', op: 0, ov: null, fp: '100% 6%' }, blocks: [imgB('img/hero.jpg', '50% 20%')] }];
  assert.match(toList(twice, site, { page: 'p', title: 'P' }).faults.join('\n'), /picture .*hero.* used twice with different focal points \(1,0\.06 and 0\.5,0\.2\)/);
  const same = [{ ...read[0], bgImg: { src: 'img/hero.jpg', op: 0, ov: null, fp: '100% 6%' }, blocks: [imgB('img/hero.jpg', '100% 6%')] }];
  assert.doesNotMatch(toList(same, site, { page: 'p', title: 'P' }).faults.join('\n'), /used twice/);
  const copy = [{ ...read[0], bgImg: { src: 'img/hero.jpg', op: 0, ov: null, fp: '100% 6%' }, blocks: [imgB('img/hero-phone.jpg', '50% 20%')] }];
  assert.doesNotMatch(toList(copy, site, { page: 'p', title: 'P' }).faults.join('\n'), /used twice/);
});

// WORK ORDER 6 (owner, 8 Dec 2026): the normal path can express what the Stacy page scripts went around
test('work order 6: a real list in one text block, a site colour by NAME, a code part with vars', () => {
  const s2 = JSON.parse(JSON.stringify(site));
  Object.defineProperty(s2, '__slots', { value: { white: '#F7F6F2', lightAccent: '#D8DDD3', accent: '#B68A70', darkAccent: '#263C3B', black: '#0F2A3B' } });
  const r2 = [{ ...read[0], blocks: [
    block({ kind: 'text', cls: 'b t p3', kids: 1, tagIn: 'ul', inner: '', items: ['Birth planning', 'Comfort <em>techniques</em>'], ordered: false, kidCls: 'sqsrte-small', color: 'rgb(216, 221, 211)', align: 'start' }),
    block({ kind: 'text', cls: 'b t p2', kids: 1, inner: 'Accent words', kidCls: '', color: 'rgb(182, 138, 112)', align: 'start' }),
    block({ kind: 'code', cls: 'b code', part: 'step', vars: '{"n":"2"}', code: '<div class="step"><span>2</span></div>' }),
  ] }];
  const r = toList(r2, s2, { page: 'p', title: 'P' });
  assert.deepEqual(r.faults, []);
  const [list, accent, code] = r.list.sections[0].blocks;
  assert.deepEqual(list.items, ['Birth planning', 'Comfort <em>techniques</em>']); assert.equal(list.words, undefined); assert.equal(list.style, 'p3');
  assert.equal(accent.color, 'accent', 'a site colour is written by its name');
  assert.deepEqual(code.vars, { n: '2' }); assert.deepEqual(r.codes, {}, 'with vars the part file stays the template');
});

// A FULL-BLEED SECTION PHOTO with a file:/// address (Northwind 2 Home, 19 Dec 2026: the converter joined it to the design
// folder, "design\file:\D:\...", and `grid-design.mjs done` stopped): both kinds of src give the real local file
test('imageSourceFile: a relative src and a file:/// src both give the local photo file', async () => {
  const { imageSourceFile } = await import('../scripts/html-to-layout.mjs');
  const path = await import('node:path'); const { pathToFileURL } = await import('node:url');
  const grid = path.resolve('data', 'x', 'design', 'grid-home.html');
  const photo = path.resolve('data', 'x', 'design', 'img', 'hero.jpg');
  assert.equal(imageSourceFile(grid, 'img/hero.jpg'), photo);
  assert.equal(imageSourceFile(grid, pathToFileURL(photo).href), photo);
});
