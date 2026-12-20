// THE PAGE'S OWN LIST LOOK (15 Dec 2026, TOOL FIX inbox line 04:00; squarespace/page-bullets.mjs). A design list with its
// own marks (small diamonds, a thin line between points, its own space per point) had no writer on a LIVE PAGE-ONLY site:
// the drawing showed plain dots and the build saved nothing. These tests fail on the old tool: no page-bullets.mjs, the
// drawing's look (drawingLookText) has no page part, the build's page CSS (pageKitCss) takes no page.
// Neutral made-up data only (knowledge/BAD-HABITS.md 18).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { designPageOf, pageLooksOf, pageBulletsCss, pageBulletsFromDir, withBulletsPart, cssColour, bulletsHeading } from '../squarespace/page-bullets.mjs';
import { pageKitCssOf } from '../squarespace/live-page-only.mjs';
import { pageKitFaults, siteWidePart } from '../squarespace/code-rules.mjs';
import { drawingLookText, drawingBulletsPart } from '../scripts/site-kit.mjs';
import { cssAddCheck, componentPartCheck } from '../squarespace/recipes/native-component-css.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CID = 'a1b2c3d4e5f6a7b8c9d0e1f2';
// a made-up design list: 8px gold-ish diamonds 4px in, a 1px grey line between points and above the first, 18px above
// and below the words, the words 34px in; on the phone 14px above / below
const point = (over = {}) => ({ tag: 'ul', points: 5, text: 'First made-up point', words: { left: 34, top: 18, bottom: 18, lineHeight: 26, size: 17 }, gap: 0,
  mark: { text: null, w: 8, h: 8, left: 4, top: 25, background: 'rgb(200, 160, 90)', borderW: 0, borderColor: 'rgb(0, 0, 0)', radius: '0px', rotate: 45, color: 'rgb(30, 30, 30)', size: 17 },
  lines: { between: { w: 1, color: 'rgb(210, 210, 220)' }, first: { w: 1, color: 'rgb(210, 210, 220)' }, last: { w: 1, color: 'rgb(210, 210, 220)' } }, ...over });
const MEASURE = { 1440: [point()], 390: [point({ words: { left: 30, top: 14, bottom: 14, lineHeight: 24, size: 16 } })] };

test('the design page of a build page: new-<slug> and -v2 read the design of <slug>', () => {
  assert.equal(designPageOf('new-sample-page'), 'sample-page');
  assert.equal(designPageOf('sample-page-v2'), 'sample-page');
  assert.equal(bulletsHeading('new-sample-page'), 'native component: bullets - sample-page');
});

test('colours: rgb -> #hex, see-through -> rgba, none -> null', () => {
  assert.equal(cssColour('rgb(200, 160, 90)'), '#C8A05A');
  assert.equal(cssColour('rgba(10, 20, 30, 0.5)'), 'rgba(10, 20, 30, 0.5)');
  assert.equal(cssColour('rgba(0, 0, 0, 0)'), null);
});

test('one look per list kind; a second different look of the same kind is a note, not written', () => {
  const other = point({ text: 'Another made-up list', points: 3, mark: { ...point().mark, rotate: 0, radius: '50%' } });
  const r = pageLooksOf({ 1440: [point(), other], 390: [point()] });
  assert.equal(r.looks.length, 1);
  assert.equal(r.looks[0].text, 'First made-up point');
  assert.ok(r.looks[0].phone, 'the phone measure of the same list is kept');
  assert.equal(r.notes.length, 1);
  assert.match(r.notes[0], /a second ul look/);
  assert.deepEqual(pageLooksOf({ 1440: [], 390: [] }).looks, []);
});

test('a list in a section of ANOTHER theme (gold marks on dark) gets its own look, scoped to that theme (19 Dec 2026)', () => {
  // the old tool kept one ul look per page: the dark-section list got the light look (dark marks on a dark section)
  const light = point({ theme: 'light' });
  const dark = point({ text: 'Made-up dark point', theme: 'dark', mark: { ...point().mark, background: 'rgb(220, 180, 100)' }, lines: { between: { w: 1, color: 'rgb(220, 180, 100)' }, first: { w: 1, color: 'rgb(220, 180, 100)' }, last: null } });
  const r = pageLooksOf({ 1440: [light, dark], 390: [light, dark] });
  assert.equal(r.looks.length, 2);
  assert.equal(r.looks[1].theme, 'dark');
  assert.ok(r.looks[1].phone, 'the phone measure of the dark list is kept');
  assert.equal(r.notes.length, 0);
  const css = pageBulletsCss(r.looks, 'sample-page');
  assert.match(css, /\[data-section-theme="dark"\] \.sqs-html-content ul\[data-rte-list\] > li > \*:first-child::before \{[^}]*background: #DCB464/);
  assert.match(css, /\n\.sqs-html-content ul\[data-rte-list\] > li > \*:first-child::before \{[^}]*background: #C8A05A/);
  // the same theme with another look stays a note (one look per kind and theme)
  const r2 = pageLooksOf({ 1440: [light, { ...dark, theme: 'light' }], 390: [] });
  assert.equal(r2.looks.length, 1); assert.equal(r2.notes.length, 1);
  // the site CSS guard and the page-only page kit check take the theme look (the old guard refused it)
  const scoped = pageBulletsCss(r.looks, 'sample-page', { scope: `#collection-${CID} #page ` });
  assert.equal(componentPartCheck(scoped).ok, true, JSON.stringify(componentPartCheck(scoped)));
  assert.deepEqual(pageKitFaults(pageKitCssOf({ cid: CID, site: {}, lookText: '', extra: [css] }), { collection: CID }), []);
});

test('the CSS: the design\'s diamond marks, the line between points, the space per point, desktop + phone', () => {
  const { looks } = pageLooksOf(MEASURE);
  const css = pageBulletsCss(looks, 'new-sample-page');
  assert.match(css, /^\/\* native component: bullets - sample-page /);
  assert.match(css, /\/\* end native component: bullets - sample-page \*\/$/);
  assert.match(css, /\.sqs-html-content ul\[data-rte-list\] > li > \*:first-child::before \{ content: "" !important; position: absolute; left: 4px; top: 25px; width: 8px; height: 8px;[^}]*background: #C8A05A;[^}]*transform: rotate\(45deg\)/);
  assert.match(css, /ul\[data-rte-list\] > li \{ position: relative; margin: 0 0 0px 0 !important; padding: 18px 0 18px 34px !important; border-top: 0; border-bottom: 1px solid #D2D2DC; \}/);
  assert.match(css, /ul\[data-rte-list\] > li:first-child \{ border-top: 1px solid #D2D2DC; \}/);
  assert.match(css, /@media \(max-width: 767px\) \{[\s\S]*padding: 14px 0 14px 30px !important/);
  assert.doesNotMatch(css, /calc\(|~"|@import/);
  assert.equal(pageBulletsCss([], 'x'), '');
});

test('on a page-only site the part goes into the page CSS, scoped to the page, and the page kit check accepts it', () => {
  const part = pageBulletsCss(pageLooksOf(MEASURE).looks, 'sample-page');
  const css = pageKitCssOf({ cid: CID, site: {}, lookText: '', extra: [part] });
  assert.match(css, /\/\* page kit: native component: bullets - sample-page/);
  assert.match(css, new RegExp(`#collection-${CID} #page \\.sqs-html-content ul\\[data-rte-list\\] > li > \\*:first-child::before`));
  assert.deepEqual(pageKitFaults(css, { collection: CID }), []);
});

test('the grid page / drawing kit style: the part is put in, replaced, taken out; the rest stays', () => {
  const html = '<head><style id="look-kit">\n/* page kit: buttons */\n.a { color: red; }\n</style></head>';
  const part = pageKitCssOf({ cid: CID, lookText: '', extra: [pageBulletsCss(pageLooksOf(MEASURE).looks, 'sample-page')] });
  const one = withBulletsPart(html, part, 'new-sample-page');
  assert.match(one, /\.a \{ color: red; \}\n\/\* page kit: native component: bullets - sample-page/);
  assert.equal(withBulletsPart(one, part, 'sample-page'), one, 'the same part again: no change');
  const two = withBulletsPart(one, part.replace('#C8A05A', '#112233'), 'sample-page');
  assert.equal((two.match(/native component: bullets - sample-page -/g) ?? []).length, 1);
  assert.match(two, /#112233/);
  assert.equal(withBulletsPart(two, '', 'sample-page'), '<head><style id="look-kit">\n/* page kit: buttons */\n.a { color: red; }\n</style></head>');
  assert.equal(withBulletsPart(html, '', 'sample-page'), html, 'nothing to do: the same text');
});

test('the DRAWING of a page-only page shows its list look (the old tool drew plain dots); a normal site and another page do not', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-bullets-'));
  try {
    fs.mkdirSync(path.join(dir, 'layout', 'shell'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'layout', 'shell', 'shell.html'), `<html><body id="collection-${CID}"></body></html>`);
    fs.mkdirSync(path.join(dir, 'page-look'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'page-look', 'sample-page-bullets.json'), JSON.stringify({ page: 'sample-page', looks: pageLooksOf(MEASURE).looks, notes: [] }));
    assert.match(pageBulletsFromDir(dir, 'new-sample-page'), /rotate\(45deg\)/);
    const live = { liveSite: { pageOnly: true } };
    const d = drawingLookText(live, dir, 'new-sample-page');
    assert.match(d, new RegExp(`#collection-${CID} #page \\.sqs-html-content ul\\[data-rte-list\\] > li > \\*:first-child::before \\{ content: ""`));
    assert.doesNotMatch(drawingLookText(live, dir, 'another-page'), /native component: bullets/);
    assert.doesNotMatch(drawingLookText(live, dir), /native component: bullets/);
    assert.match(drawingBulletsPart(live, dir, 'new-sample-page'), /page kit: native component: bullets - sample-page/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a NORMAL site (a full new site) draws and saves the page\'s list look too (19 Dec 2026: the old tool gave it plain dots)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-bullets-'));
  try {
    fs.mkdirSync(path.join(dir, 'layout', 'shell'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'layout', 'shell', 'shell.html'), `<html><body id="collection-${CID}"></body></html>`);
    fs.mkdirSync(path.join(dir, 'page-look'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'page-look', 'sample-page-bullets.json'), JSON.stringify({ page: 'sample-page', looks: pageLooksOf(MEASURE).looks, notes: [] }));
    const part = drawingBulletsPart({}, dir, 'sample-page');
    assert.match(part, /^\/\* native component: bullets - sample-page/);
    assert.match(part, new RegExp(`#collection-${CID} #page \\.sqs-html-content ul\\[data-rte-list\\] > li > \\*:first-child::before \\{ content: ""`));
    assert.match(drawingLookText({}, dir, 'sample-page'), /native component: bullets - sample-page/);
    assert.doesNotMatch(drawingLookText({}, dir, 'another-page'), /native component: bullets/);
    assert.equal(drawingBulletsPart({}, dir, 'another-page'), '');
    // the site Custom CSS guard takes it as the owner-allowed page variant (scoped to the page)
    const g = cssAddCheck(part, { cssParts }); assert.equal(g.ok, true, JSON.stringify(g));
    // a sign mark the size of the words has no font-size (the save's hidden-styling check: sizes are native only)
    const sign = pageBulletsCss([{ tag: 'ul', text: 'x', desktop: point({ mark: { ...point().mark, text: '\u2726', size: 17 } }), phone: null }], 'sample-page', { scope: `#collection-${CID} #page ` });
    assert.doesNotMatch(sign, /font-size/);
    assert.match(pageBulletsCss([{ tag: 'ul', text: 'x', desktop: point({ mark: { ...point().mark, text: '\u2726', size: 24 } }), phone: null }], 'sample-page'), /font-size: 24px/);
    assert.equal(siteWidePart(cssParts(sign)[0].heading, sign), true);
    // the component check itself (the real save refused "#collection-<id> #page ..." on 19 Dec 2026): #page only narrows
    assert.equal(componentPartCheck(part).ok, true, JSON.stringify(componentPartCheck(part)));
    assert.equal(componentPartCheck(`/* native component: bullets - sample-page - x */\n#collection-${CID} #page .fe-block-abc { color: red; }`).ok, false);
    // the build writes it into the site CSS on a normal site
    assert.match(fs.readFileSync(path.join(ROOT, 'squarespace/build-from-layout.mjs'), 'utf8'), /!pageOnly && step !== 'copies' && doc\._cid \? \(await import\('\.\/page-bullets\.mjs'\)\)\.pageBulletsPart\(client, page, \{ scope: `#collection-\$\{doc\._cid\} #page ` \}\)/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the wiring: the build, the drawing, the grid start / look round and a CSS-only job carry the page', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  assert.match(read('squarespace/build-from-layout.mjs'), /pageKitCss\(client, doc\._cid, \{ extra: grad \? \[grad\] : \[\], page \}\)/);
  assert.match(read('squarespace/live-page-only.mjs'), /export async function pageKitCss\(client, cid, \{ extra = \[\], page = null \} = \{\}\)[\s\S]*pageBulletsPart\(client, page/);
  assert.match(read('scripts/design-from-layout.mjs'), /drawingLookText\(r\.site, dir, page\)/);
  const g = read('scripts/grid-design.mjs');
  assert.match(g, /measureBullets\(client, page, \{ tab: t, log \}\)/);
  assert.match(g, /withBulletsPart\(starterHtml\(/);
  assert.match(g, /PB\.withBulletsPart\(h0, drawingBulletsPart\(st0, designDir\(client\), page\), page\)/);
  assert.match(read('squarespace/quick.mjs'), /job\.pageCss\.scope \? scopeCss\(unLess\(asPageKitPart\(add0\)\), pcid\) : add0/);
});

test('a design list with NO marks (list-style none) is a look: no native bullets, no indent (19 Dec 2026)', () => {
  // the old tool skipped such a list ("the browser's own marks"): the built page showed native bullets 40px in
  const src = fs.readFileSync(path.join(ROOT, 'squarespace/page-bullets.mjs'), 'utf8');
  assert.match(src, /listStyleType === 'none'/, 'the measure keeps a list-style none list');
  const plain = point({ text: 'Made-up link point', points: 6, mark: null, lines: { between: null, first: null, last: null }, noMarks: true, words: { left: 0, top: 9, bottom: 9, lineHeight: 26, size: 17 } });
  const r = pageLooksOf({ 1440: [plain], 390: [plain] });
  assert.equal(r.looks.length, 1);
  const css = pageBulletsCss(r.looks, 'sample-page');
  assert.match(css, /list-style: none !important/);
  assert.match(css, /padding-left: 0 !important/);
  assert.match(css, /::before \{ content: none !important; \}/);
  assert.match(css, /no marks, no indent/);
  // a page with real marked lists AND a plain link list: the marked look wins, even with fewer points
  const both = pageLooksOf({ 1440: [{ ...plain, points: 11 }, point({ points: 3 })], 390: [] });
  assert.equal(both.looks[0].text, 'First made-up point');
  assert.equal(both.notes.length, 1);
});
