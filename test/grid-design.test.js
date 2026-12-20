// THE STARTER GRID PAGE + THE LOOK ROUNDS (owner, 6 Dec 2026): "a starter HTML page in the site's real shell and real
// grid (every block with its --d / --m places), the converter turns it into the list"; "at least 3 rounds ... write what
// you fixed each round. Only then convert to the list." Before: no starter page existed (W4-B left it undone), and a
// design could be converted with no look round at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockStarter, sectionGridCss, parseRounds, doneRefusal, starterCss, MIN_ROUNDS, titleOf } from '../scripts/grid-design.mjs';
import { gradientOf, siteImageOf, toList } from '../scripts/html-to-layout.mjs';
import { keptPages } from '../scripts/proof-pages.mjs';

const site = { colours: { palette: { ink: '#0E2A3B', ivory: '#FAF6EE', copper: '#BF602E', teal: '#163A3C' }, themes: { dark: { background: 'teal', heading: 'ivory', body: 'ivory', label: 'copper', line: 'copper' }, white: { background: 'ivory', heading: 'teal', body: 'ink', label: 'copper', line: 'copper' } }, pill: { fill: 'ivory', text: 'teal' } },
  images: { photo: { file: 'img/photo.jpg', focal: [0.3, 0.6] } }, look: { code: {} }, header: { items: [] } };

test('every block is ONE element with its desktop and phone places, in Squarespace\'s own text / button markup', () => {
  const t = blockStarter({ key: 'h', type: 'text', style: 'h2', words: '<em>Title</em>', d: [3, 14, 2, 5], m: [2, 10, 2, 5], dva: 'bottom' }, site);
  assert.match(t, /^<div class="fe-block b t h2" data-dv="b" style="--d:2\/3\/5\/14;--m:2\/2\/5\/10">/);
  assert.match(t, /<div class="sqs-html-content"><h2 style="white-space:pre-wrap;"[^>]*><em>Title<\/em><\/h2>/);
  const mono = blockStarter({ type: 'text', style: 'mono', words: 'Four pathways', card: { fill: 'ivory', radius: 3, pad: { d: 12 } }, d: [3, 5, 1, 2], m: [2, 4, 1, 2] }, site);
  assert.match(mono, /sqs-block-html sqs-background-enabled/, 'a pill = a text card (Background on)');
  assert.match(mono, /<pre style="background:#FAF6EE;border-radius:3px;padding:12%;"><code>Four pathways<\/code><\/pre>/, 'Monospace keeps its own words');
  const img = blockStarter({ type: 'image', img: 'photo', alt: 'A photo', href: '/x', radius: 12, gradient: 'card', overlayColor: '#0E2A3B', z: 12, d: [2, 8, 9, 23], m: [2, 10, 11, 21] }, site);
  assert.match(img, /^<a class="fe-block b img fill grad" href="\/x" aria-label="A photo" style="--d:9\/2\/23\/8;--m:11\/2\/21\/10;--z:2;--fp:30% 60%;--r:12px;--ovimg:linear-gradient/);
  const btn = blockStarter({ type: 'button', text: 'Book', href: '/book', style: 'secondary', align: 'center', d: [3, 9, 10, 12], m: [2, 10, 11, 13] }, site);
  assert.match(btn, /sqs-block-button-container--center[^>]*data-button-type="secondary"><a href="\/book" class="btn out sqs-block-button-element--medium sqs-button-element--secondary/);
  assert.match(blockStarter({ type: 'shape', fill: 'none', radius: 12, stroke: { color: 'ivory', alpha: 0.5, w: 1 }, d: [1, 2, 1, 2], m: [1, 2, 1, 2] }, site), /border:1px solid rgba\(250,246,238,0\.5\)/);
  // work order 6 (8 Dec 2026): the accordion is drawn now (its items in data-acc); a kind it cannot draw still STOPS and
  // names the fix: the tool for everyone, never a one-off script (changed because the accordion gap was closed)
  assert.match(blockStarter({ type: 'accordion', at: 's1 a', d: [1, 2, 1, 2], m: [1, 2, 1, 2], items: [{ title: 'Q', body: 'A' }] }, site), /class="fe-block b acc"[^>]*data-acc=/);
  assert.throws(() => blockStarter({ type: 'map', at: 's1 m', d: [1, 2, 1, 2], m: [1, 2, 1, 2] }, site), /cannot draw a map block yet: STOP and fix this tool for everyone/, 'never simplified: it stops');
});

test('the REAL grid: the shell\'s own grid CSS, its rows from --rd / --rm', () => {
  const css = '.fe-%%FEID%% { grid-template-rows: repeat(30,minmax(24px, auto)); }\n@media (min-width: 768px) { .fe-%%FEID%% { grid-template-rows: repeat(26,minmax(calc(var(--container-width) * 0.0215), auto)); } }';
  const g = sectionGridCss(css, 'L2');
  assert.match(g, /\.fe-L2 \{ grid-template-rows: repeat\(var\(--rm\),minmax\(24px/);
  assert.match(g, /repeat\(var\(--rd\),minmax\(calc\(var\(--container-width\) \* 0\.0215\)/);
  assert.match(starterCss(site), /\[data-section-theme="dark"\] \{ --ln: #BF602E; \}/, 'native lines in the plan\'s line colour');
});

test('the converter reads the starter page: theme by name, gradient, known pictures, hidden on a device', () => {
  assert.deepEqual(gradientOf('linear-gradient(160deg, rgb(22, 58, 60) 0%, rgb(14, 42, 59) 100%)'), { angle: 160, stops: ['#163A3C 0%', '#0E2A3B 100%'] });
  assert.equal(gradientOf('none'), null);
  assert.equal(siteImageOf(site, 'img/photo.jpg'), 'photo', 'a picture site.json has keeps its name (no copy)');
  const read = [{ theme: 'dark', bg: 'rgba(0, 0, 0, 0)', rd: 6, rm: 8, gradient: 'linear-gradient(160deg, rgb(22, 58, 60) 0%, rgb(14, 42, 59) 100%)', blocks: [
    { kind: 'image', cls: 'fe-block b img fill mh', tag: 'div', d: '1/2/6/12', m: '1/2/6/10', src: 'img/photo.jpg', alt: '', ovOp: 0, ovImg: 'none' }] }];
  const r = toList(read, site, { page: 'p', title: 'P' });
  assert.deepEqual(r.faults, []);
  assert.equal(r.list.sections[0].theme, 'dark');
  assert.deepEqual(r.list.sections[0].background, { gradient: { angle: 160, stops: ['#163A3C 0%', '#0E2A3B 100%'] } });
  assert.equal(r.list.sections[0].blocks[0].img, 'photo');
  assert.equal(r.list.sections[0].blocks[0].mvis, false);
  assert.deepEqual(r.images, {}, 'nothing copied');
});

test('convert only after at least 3 look rounds, each with what was fixed, the last with 0 faults on the page as it is', () => {
  const md = `# Look rounds\n\n## Round 1 (2026-12-06T01:00): 4 fault(s), page aaaaaaaaaaaa\nhero gap fixed\n- FAULT x\n\n## Round 2 (2026-12-06T01:10): 1 fault(s), page bbbbbbbbbbbb\ncards aligned\n\n## Round 3 (2026-12-06T01:20): 0 fault(s), page cccccccccccc\nline breaks\n`;
  const rounds = parseRounds(md);
  assert.deepEqual(rounds.map((r) => [r.n, r.faults, r.hash]), [[1, 4, 'aaaaaaaaaaaa'], [2, 1, 'bbbbbbbbbbbb'], [3, 0, 'cccccccccccc']]);
  assert.equal(MIN_ROUNDS, 3);
  assert.equal(doneRefusal(rounds, 'cccccccccccc'), null);
  assert.match(doneRefusal(rounds.slice(0, 2), 'bbbbbbbbbbbb'), /only 2 look round/);
  assert.match(doneRefusal(rounds, 'dddddddddddd'), /changed after round 3/);
  assert.match(doneRefusal([...rounds, { n: 4, faults: 2, hash: 'cccccccccccc', note: 'x' }], 'cccccccccccc'), /has 2 fault/);
  assert.match(doneRefusal(parseRounds(md.replace('line breaks', '(no note)')), 'cccccccccccc'), /only 2 look round/, 'a round without a note does not count');
});

test('zz- pages a current check uses are kept (shell samples, map trials)', () => {
  const k = keptPages();
  for (const p of ['zz-full-test', 'zz-layout-samples', 'zz-map-test']) assert.ok(k.includes(p), p);
});

test('a button\'s words are read as shown (6 Dec 2026: "Explore Root &amp; Rise" was escaped twice on the card)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../scripts/html-to-layout.mjs', import.meta.url), 'utf8');
  assert.match(src, /o\.kind = 'button'; o\.btnCls = a\?\.className \?\? ''; o\.text = a\?\.textContent \?\? ''; o\.href = a\?\.getAttribute\('href'\);/);
});

test('done without --title decodes the grid page title: "&amp;" becomes "&" (8 Dec 2026, Wellness Joint & Tissue)', () => {
  const html = '<html><head><title>Grid design: Joint &amp; Tissue Health (starter page, real shell)</title></head></html>';
  assert.equal(titleOf(html, 'joint'), 'Joint & Tissue Health');
  assert.equal(titleOf('<title>Grid design: Tom&#39;s &lt;Gym&gt; (starter page</title>', 'p'), "Tom's <Gym>");
  assert.equal(titleOf('<title>Other</title>', 'home'), 'home');
});
