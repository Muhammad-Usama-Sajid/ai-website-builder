// W4 (work order 3, owner 3 Dec 2026): ONE BLOCK LIST makes the design AND the page. Tests of the list (units, copied
// sections, phone copies), the checker (each refusal and an allowed list), the design (block CSS, the list hash, the
// dynamic header), the build (job parts, unit copies, the queue's refusal, the gate's record, focal points) and the two
// compare tools that measure a list-made design as Squarespace markup. Each fails on the old tool: none of this existed
// (a design was hand-written HTML, a page a hand-written job, and quick-queue.sh took any job).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expandPage, placeUnit, textHtml, alignOf, focalOf, listHash } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { blockCss, headerTheme, hashOfDesign, fillCss } from '../scripts/design-from-layout.mjs';
import { partOf, copyPartOf, jobFor, queueRefusal, expectedShows, showFaults, builtRecordOf, builtOf, focalMoveRefusal } from '../squarespace/build-from-layout.mjs';
import { repeatDriftItems } from '../squarespace/code-rules.mjs';
import { toLayout } from '../squarespace/layout-changes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SITE = {
  site: 'https://example.invalid',
  images: { a: { file: 'img/a.jpg', focal: [0.5, 0.3] }, b: { file: 'img/b.jpg' } },
  look: { css: [], code: { badge: 'look/code/badge.html' } },
  units: {
    card: {
      blocks: [
        { key: 'photo', type: 'image', img: 'a', d: [0, 7, 0, 6], m: [0, 8, 0, 6] },
        { key: 'title', type: 'text', style: 'h3', words: 'Title', d: [0, 7, 7, 9], m: [0, 8, 7, 8] },
      ],
    },
  },
};
const cardsSection = (copies, extra = {}) => ({ rows: { d: 20, m: 40 }, blocks: [
  { key: 'head', type: 'text', style: 'h2', words: 'Head', d: [2, 15, 1, 3], m: [2, 10, 1, 3] },
  { key: 'cards', unit: 'card', at: { d: [2, 4], m: [2, 4] }, step: { d: [8, 0], m: [0, 10] }, copies, ...extra },
] });
const three = [{ photo: { img: 'a' }, title: { words: 'One' } }, { photo: { img: 'b' }, title: { words: 'Two' } }, { title: { words: 'Three' } }];
const pageOf = (sections, page = 'zz-t') => ({ page, sections });

test('W4 list: a unit is placed N times with the SAME places, only words / pictures change', () => {
  const x = expandPage(pageOf([cardsSection(three)]), SITE);
  assert.deepEqual(x.problems, []);
  const titles = x.sections[0].blocks.filter((b) => b.unitKey === 'title');
  assert.deepEqual(titles.map((b) => b.d), [[2, 9, 11, 13], [10, 17, 11, 13], [18, 25, 11, 13]]);
  assert.deepEqual(titles.map((b) => b.m), [[2, 10, 11, 12], [2, 10, 21, 22], [2, 10, 31, 32]]);
  assert.deepEqual(titles.map((b) => b.words), ['One', 'Two', 'Three']);
  assert.ok(titles.every((b) => b.style === 'h3'));
  assert.equal(x.sections[0].blocks.find((b) => b.at === 's1 cards#2.photo').img, 'b');
  assert.equal(x.sections[0].blocks.find((b) => b.at === 's1 cards#3.photo').img, 'a', 'a copy without a change keeps the unit\'s picture');
});

test('W4 list: a copy that changes anything but words / picture / link is REPEAT DRIFT', () => {
  const r = placeUnit({ name: 'card', blocks: SITE.units.card.blocks }, { at: { d: [1, 1], m: [1, 1] }, copies: [{}, { title: { style: 'h2', words: 'x' } }] });
  assert.equal(r.drift.length, 1);
  assert.match(r.drift[0], /"style" may not change/);
  assert.equal(r.blocks.find((b) => b.copy === 1 && b.unitKey === 'title').style, 'h3', 'the drift is never applied');
  const x = expandPage(pageOf([cardsSection([{}, { title: { d: [0, 3, 0, 1] } }])]), SITE);
  assert.ok(x.problems.some((p) => /REPEAT DRIFT/.test(p)));
  assert.ok(checkExpanded(x, SITE).faults.some((f) => /REPEAT DRIFT/.test(f)));
});

test('W4 list: copyOf takes a section of another page of the same site, with only its words / pictures changed', () => {
  const other = pageOf([cardsSection(three)], 'zz-a');
  const list = pageOf([{ copyOf: { page: 'zz-a', section: 1 }, anchor: 'x', change: { head: { words: 'New head' }, 'cards#2.title': { words: 'Changed' }, 'cards#1.photo': { img: 'b' } } }], 'zz-b');
  const x = expandPage(list, SITE, { pageOf: (n) => (n === 'zz-a' ? other : null) });
  assert.deepEqual(x.problems, []);
  const bs = x.sections[0].blocks;
  assert.equal(x.sections[0].anchor, 'x');
  assert.equal(bs.find((b) => b.key === 'head').words, 'New head');
  assert.equal(bs.find((b) => b.at === 's1 cards#2.title').words, 'Changed');
  assert.equal(bs.find((b) => b.at === 's1 cards#1.photo').img, 'b');
  assert.equal(other.sections[0].blocks[1].copies[1].title.words, 'Two', 'the other page\'s list is not changed');
  const bad = expandPage(pageOf([{ copyOf: { page: 'zz-a', section: 1 }, change: { head: { style: 'h1' } } }]), SITE, { pageOf: () => other });
  assert.ok(bad.problems.some((p) => /"style" may not change in a copied section/.test(p)));
  assert.ok(expandPage(pageOf([{ copyOf: { page: 'zz-none', section: 1 } }]), SITE).problems.some((p) => /has no list/.test(p)));
});

test('W4 list: a phone copy is split in two (desktop only + phone only) and keeps its reason', () => {
  const x = expandPage(pageOf([{ rows: { d: 4, m: 6 }, blocks: [{ key: 't', type: 'text', style: 'h2', words: 'Long words', d: [2, 20, 1, 3], m: [2, 10, 1, 3], phoneCopy: { words: 'Short', m: [2, 10, 1, 2], why: 'the phone needs fewer words' } }] }]), SITE);
  const [d, m] = x.sections[0].blocks;
  assert.equal(d.mvis, false); assert.equal(m.dvis, false);
  assert.equal(m.words, 'Short'); assert.deepEqual(m.m, [2, 10, 1, 2]);
  assert.equal(m.phoneCopyWhy, 'the phone needs fewer words');
  assert.deepEqual(checkExpanded(x, SITE).faults, []);
});

test('W4 list: text html is ONE native style; align and focal defaults are one rule for design and build', () => {
  assert.match(textHtml({ style: 'h2', words: 'Hi <em>you</em>' }), /^<h2[^>]*>Hi <em>you<\/em><\/h2>$/);
  assert.match(textHtml({ style: 'mono', words: 'small &amp; label' }), /SMALL &amp; LABEL/);
  assert.match(textHtml({ style: 'p2', words: 'x', color: '#123456' }), /sqsrte-text-color--custom" style="color: #123456;">x</);
  assert.equal(alignOf({ type: 'line' }, 'd'), 'center');
  assert.equal(alignOf({ type: 'button' }, 'm'), 'center');
  assert.equal(alignOf({ type: 'text' }, 'd'), 'top');
  assert.equal(alignOf({ type: 'text', va: 'bottom' }, 'm'), 'bottom');
  assert.deepEqual(focalOf(SITE, 'a'), { x: 0.5, y: 0.3 });
  assert.deepEqual(focalOf(SITE, 'b'), { x: 0.5, y: 0.5 });
  assert.equal(listHash({ a: 1 }), listHash({ a: 1 }));
  assert.notEqual(listHash({ a: 1 }), listHash({ a: 2 }));
});

// ---- the checker: one refused case per rule, then an allowed list
const one = (b, rows = { d: 10, m: 10 }) => expandPage(pageOf([{ rows, blocks: [b] }]), SITE);
const faultsOf = (b, rows) => checkExpanded(one(b, rows), SITE, { exists: () => true }).faults;
const T = { type: 'text', style: 'p1', words: 'Words', d: [2, 10, 1, 3], m: [2, 10, 1, 3] };
for (const [name, b, re] of [
  ['hidden padding', { ...T, padding: 10 }, /HIDDEN PADDING/],
  ['a background on a block', { ...T, backgroundColor: '#fff' }, /HIDDEN PADDING/],
  ['combined text', { ...T, words: '<h2>A</h2><p>B</p>' }, /COMBINED TEXT/],
  ['a style outside the site\'s styles', { ...T, style: 'h5' }, /text style "h5"/],
  ['an inline style', { ...T, words: '<span style="font-size:40px">A</span>' }, /inline style/],
  ['off the grid on desktop', { ...T, d: [20, 30, 1, 3] }, /OFF THE GRID on desktop/],
  ['below the section rows on phone', { ...T, m: [2, 10, 9, 14] }, /OFF THE GRID on phone/],
  ['an offset without why', { ...T, offset: { d: [4, 0] } }, /needs its reason/],
  ['an offset over 20px', { ...T, offset: { d: [30, 0], why: 'x' } }, /over 20px/],
  ['scale in an offset', { ...T, offset: { d: [2, 0], why: 'x', scale: 1.2 } }, /only an Offset/],
  ['a phone copy without why', { ...T, phoneCopy: { words: 'Other' } }, /phone copy needs its reason/],
  ['a phone copy that is not needed', { ...T, phoneCopy: { why: 'x' } }, /PHONE COPY NOT NEEDED/],
  ['a code part not in the look kit', { type: 'code', part: 'nope', d: [2, 10, 1, 3], m: [2, 10, 1, 3] }, /not in the look kit/],
  ['a picture not in site.json', { type: 'image', img: 'zzz', d: [2, 10, 1, 3], m: [2, 10, 1, 3] }, /not in site.json images/],
  ['colour on monospace', { ...T, style: 'mono', color: '#111111' }, /no colour on Monospace/],
]) test(`W4 checker refuses: ${name}`, () => assert.ok(faultsOf(b).some((f) => re.test(f)), faultsOf(b).join(' | ')));

test('W4 checker refuses two texts on the same cells, and code over 25%', () => {
  const x = expandPage(pageOf([{ rows: { d: 10, m: 10 }, blocks: [T, { ...T, key: 'b2', d: [5, 12, 2, 4] }] }]), SITE);
  assert.ok(checkExpanded(x, SITE).faults.some((f) => /two texts on the same cells \(desktop\)/.test(f)));
  const code = { type: 'code', part: 'badge', d: [12, 14, 1, 2], m: [2, 4, 5, 6] };
  const y = expandPage(pageOf([{ rows: { d: 10, m: 10 }, blocks: [T, code, { ...code, d: [15, 17, 1, 2], m: [5, 7, 5, 6] }] }]), SITE);
  assert.ok(checkExpanded(y, SITE).faults.some((f) => /code blocks: 2 of 3 \(over 25%\)/.test(f)));
});

test('W4 checker allows a clean list (units, a small offset with why, a shape behind a card)', () => {
  const sec = cardsSection(three);
  sec.blocks.push({ key: 'bg', type: 'shape', fill: 'accent', z: 1, d: [2, 25, 4, 15], m: [2, 10, 4, 34] });
  sec.blocks.push({ key: 'note', type: 'text', style: 'p3', words: 'Note', d: [20, 26, 1, 2], m: [2, 10, 35, 36], offset: { d: [0, 6], why: 'sits on the photo edge, between two rows' } });
  const r = checkExpanded(expandPage(pageOf([sec]), SITE), SITE);
  assert.deepEqual(r.faults, []);
  assert.equal(r.counts.offsets, 1);
});

// ---- the design
test('W4 design: block CSS is phone first, desktop at 768, with the same align rule as the build', () => {
  const css = blockCss('x1', { type: 'line', d: [2, 5, 3, 4], m: [2, 4, 2, 3], z: 7, mvis: false });
  assert.match(css, /^\.fe-block-x1 \{ grid-area: 2\/2\/3\/4; z-index: 7; display: none;/);
  assert.match(css, /@media \(min-width: 768px\) \{\n\.fe-block-x1 \{ grid-area: 3\/2\/4\/5; z-index: 7; display: block;/);
  assert.match(css, /justify-content: center/, 'a line sits in the middle of its rows, as Squarespace makes it');
  assert.equal(fillCss('accent'), 'hsla(var(--accent-hsl), 1)');
  assert.equal(fillCss('#112233'), '#112233');
});

test('W4 design: a dynamic header takes the first section\'s theme (the live script does it); a fixed header keeps its own', () => {
  const dyn = '<body><header id="header" class=" dark header theme-col--primary " data-section-theme="dark" data-header-style="dynamic">x</header>';
  const out = headerTheme(dyn, 'light');
  assert.match(out, /class=" light header theme-col--primary "/);
  assert.match(out, /data-section-theme="light"/);
  const fixed = dyn.replace('dynamic', 'solid');
  assert.equal(headerTheme(fixed, 'light'), fixed);
});

test('W4 design: the list hash is read back from the design (the build refuses a design not made from its list)', () => {
  assert.equal(hashOfDesign('<head><meta name="layout-list" content="abc123"></head>'), 'abc123');
  assert.equal(hashOfDesign('<head></head>'), null, 'a hand-written design has no hash');
});

// ---- the build
const CTX = { img: { a: 'IMG_A', b: 'IMG_B' }, textCS: { backgroundEnabled: false }, nativeHtml: (h) => `N:${h}`, nativeColor: (c) => ({ c }), codeOf: () => '<div>code</div>' };
test('W4 build: each list block becomes ONE native add part, with no hidden padding', () => {
  const t = partOf({ ...T, at: 's1 t' }, CTX);
  assert.equal(t.type, 'text'); assert.equal(t.html, `N:${textHtml(T)}`);
  assert.deepEqual(t.value.containerStyles, { backgroundEnabled: false });
  assert.equal(t.dva, 'top');
  const im = partOf({ type: 'image', img: 'a', radius: 4, d: [1, 2, 1, 2], m: [1, 2, 1, 2], at: 's1 i' }, CTX);
  assert.equal(im.imageId, 'IMG_A'); assert.equal(im.value.stretch, true);
  assert.equal(im.value.borderRadii.topLeft.value, 4);
  assert.throws(() => partOf({ type: 'image', img: 'zz', d: [1, 2, 1, 2], m: [1, 2, 1, 2], at: 's1 i' }, CTX), /not in the site's library/);
  const bt = partOf({ type: 'button', text: 'Go', href: '/x', d: [1, 2, 1, 2], m: [1, 2, 1, 2] }, CTX);
  assert.deepEqual([bt.text, bt.href, bt.style, bt.dva], ['Go', '/x', 'primary', 'center']);
  const off = partOf({ ...T, offset: { d: [3, 0], m: [0, 2], why: 'w' }, at: 's1 o' }, CTX);
  assert.ok(off.value.containerStyles, 'an offset keeps the text without padding');
  // W5a (4 Dec 2026): the accordion is built now (it was refused with "W5" in W4); with no sample block on the
  // site it stops and names the shell capture. The built part is tested in test/w5a-layout.test.js.
  assert.throws(() => partOf({ type: 'accordion', at: 's1 a', d: [1, 2, 1, 2], m: [1, 2, 1, 2] }, CTX), /no sample accordion block/);
});

test('W4 build: a unit copy is made FROM the built first copy (text), a picture copy the proven picture way', () => {
  const first = { content: { value: { id: 'F1', definitionName: 'website.components.html' } } };
  const c = copyPartOf({ type: 'text', style: 'h3', words: 'Two', d: [10, 17, 1, 2], m: [2, 10, 20, 21] }, first, CTX);
  assert.equal(c.type, 'copy'); assert.equal(c.template, first); assert.match(c.html, /Two/);
  const p = copyPartOf({ type: 'image', img: 'b', d: [10, 17, 1, 2], m: [2, 10, 20, 21], at: 's1 c#2.photo' }, first, CTX);
  assert.equal(p.type, 'image'); assert.equal(p.imageId, 'IMG_B');
});

const docOf = (gcs) => ({ regions: [{ sections: [{ id: 'SEC1aaaaaaaaaaaa', fluidEngineContext: { gridContents: gcs } }] }] });
const gc = (id, kind, d, m, extra = {}) => ({ layout: { desktop: { ...toLayout(d), visible: extra.dvis !== false }, mobile: { ...toLayout(m), visible: true } }, content: { value: { id, definitionName: kind, value: extra.value ?? {} } } });
test('W4 build: the job is marked as made by the list; the first step builds only the first copies', () => {
  const x = expandPage(pageOf([cardsSection(three)]), SITE);
  const secs = [{ id: 'SEC1aaaaaaaaaaaa', blockIds: ['OLD1'], doc: docOf([]).regions[0].sections[0] }];
  const job = jobFor(x, SITE, { step: 'first', secs, ctx: CTX, designRel: '../d.html', client: 'c1' });
  assert.equal(job.madeBy, 'build-from-layout');
  assert.equal(queueRefusal(job), null);
  assert.deepEqual(job.changes.sections[0].remove, ['OLD1']);
  assert.equal(job.changes.sections[0].add.length, 3, 'head + the first card (photo, title)');
  assert.ok(job.compare.none, 'the first step is not compared with the whole design');
  assert.deepEqual(expectedShows(x, 'first'), [{ image: 1, text: 2, button: 0 }]);
  assert.deepEqual(expectedShows(x, 'copies'), [{ image: 3, text: 4, button: 0 }]);
  assert.deepEqual(showFaults([{ image: 3, text: 4, button: 0 }], [{ image: 1, text: 4, button: 0 }]), ['s1: 1 of 3 pictures show on the live page']);
});

test('W4 build: quick-queue.sh takes a job that adds blocks only from the list (or a marked revision)', () => {
  const job = { changes: { sections: [{ n: 1, add: [{ type: 'text' }] }] } };
  assert.match(queueRefusal(job), /only from squarespace\/build-from-layout\.mjs/);
  assert.equal(queueRefusal({ ...job, revision: true }), null);
  assert.equal(queueRefusal({ changes: { sections: [{ n: 1, remove: ['x'], add: [] }] } }), null, 'a job that only removes is no build');
  const sh = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick-queue.sh'), 'utf8');
  assert.match(sh, /build-from-layout\.mjs --queue-check/, 'the queue asks the builder before every save');
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TEMP ?? '/tmp'), 'w4-'));
  const f = path.join(dir, 'job.json'); fs.writeFileSync(f, JSON.stringify(job));
  let code = 0; try { execFileSync(process.execPath, ['squarespace/build-from-layout.mjs', '--queue-check', f], { cwd: ROOT, encoding: 'utf8' }); } catch (e) { code = e.status; }
  assert.equal(code, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('W4 build: the record for the gate lists the unit copies by block id, and REPEAT DRIFT then checks them', () => {
  const x = expandPage(pageOf([cardsSection(three.slice(0, 2))]), SITE);
  const bs = x.sections[0].blocks;
  const kind = { text: 'website.components.html', image: 'website.components.imageFluid' };
  const gcs = bs.map((b, i) => gc(`B${i}`, kind[b.type], b.d, b.m, { value: b.type === 'text' ? { html: textHtml(b) } : {} }));
  const rec = builtRecordOf(x, docOf(gcs));
  assert.deepEqual(rec.missing, []);
  assert.deepEqual(rec.units, [{ name: 's1 cards', copies: [['B1', 'B2'], ['B3', 'B4']] }]);
  assert.deepEqual(repeatDriftItems(docOf(gcs), rec.units), []);
  // a copy built one row lower inside its card = drift at the gate
  const moved = gcs.map((g, i) => (i === 4 ? { ...g, layout: { ...g.layout, desktop: { ...g.layout.desktop, start: { ...g.layout.desktop.start, y: g.layout.desktop.start.y + 1 }, end: { ...g.layout.desktop.end, y: g.layout.desktop.end.y + 1 } } } } : g));
  assert.ok(repeatDriftItems(docOf(moved), rec.units).some((i) => /repeat drift \[unit s1 cards, copy 2, block B4\]: differs from copy 1 in desktop place/.test(i)));
  assert.equal(builtOf(docOf(gcs).regions[0].sections[0], { ...bs[0], d: [3, 15, 1, 3] }), null, 'a block at another place is not taken');
});

test('W4 build: a focal point set by another tool or page is never moved by the build', () => {
  assert.equal(focalMoveRefusal('p', { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.3 }), null, 'the upload\'s middle may move');
  assert.equal(focalMoveRefusal('p', { x: 0.5, y: 0.3 }, { x: 0.5, y: 0.6 }, { x: 0.5, y: 0.3 }), null, 'a point the build set may move');
  assert.match(focalMoveRefusal('p', { x: 0.5, y: 0.35 }, { x: 0.5, y: 0.5 }), /set by another tool or page/);
});

test('W4 compare tools measure a list-made design as Squarespace markup (it IS the site\'s own markup)', () => {
  for (const f of ['squarespace/design-match.mjs', 'squarespace/section-compare.mjs']) {
    assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /meta\[name="layout-list"\]/, `${f} reads the list's meta`);
  }
});

// samleedesign Contact, 19 Dec 2026: a rose card and its gold offset frame are two shapes on the SAME cells; the record
// of the built page found neither ("2 list block(s) not found once"), so the build stopped after its save. Their layers
// (the list's z = the layout zIndex) tell them apart.
test('builtOf tells two blocks of one kind on the same cells apart by their layer', () => {
  const shape = (id, z) => ({ content: { value: { id, definitionName: 'website.components.shape' } }, layout: { desktop: { start: { x: 13, y: 3 }, end: { x: 24, y: 16 }, zIndex: z, visible: true }, mobile: { start: { x: 1, y: 23 }, end: { x: 8, y: 41 }, zIndex: z } } });
  const sec = { fluidEngineContext: { gridContents: [shape('card', 12), shape('frame', 18)] } };
  assert.equal(builtOf(sec, { type: 'shape', d: [14, 26, 4, 18], m: [2, 10, 24, 43], z: 12 })?.content.value.id, 'card');
  assert.equal(builtOf(sec, { type: 'shape', d: [14, 26, 4, 18], m: [2, 10, 24, 43], z: 18 })?.content.value.id, 'frame');
  assert.equal(builtOf(sec, { type: 'shape', d: [14, 26, 4, 18], m: [2, 10, 24, 43] }), null, 'no layer in the list: still not guessed');
});
