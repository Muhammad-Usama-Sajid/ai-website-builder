// RECIPE carousel-autoplay.mjs (29 Nov 2026): the code block that makes a List carousel slide by itself, and the
// quick.mjs job that adds it. Plain code only: the script runs in a small fake page (node:vm) with a fake clock.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { test } from 'node:test';
import { html, flagName, existingAutoplay, findHost, freeCell, planAutoplay, cli } from '../squarespace/recipes/carousel-autoplay.mjs';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';

const LIST = '6b0aec5ee71d60cdb225cf6c';
const HOST = '6b06d6b01f5b2876819a378b';
const lay = (x1, y1, x2, y2) => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, verticalAlignment: 'top', visible: true, zIndex: 2 });
const block = (id, kind, d, m, h = '<p>x</p>') => ({ layout: { desktop: d, mobile: m }, content: { value: { id, type: 1337, definitionName: `website.components.${kind}`, value: { html: h } } } });
const grid = (id, blocks, rows = { d: 10, m: 9 }) => ({ id, styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: { rows: rows.m, columns: 8 }, desktop: { rows: rows.d, columns: 24 } } }, gridContents: blocks } });
/** The About page of Umbrella Temple in short: hero, intro, the "Recent reviews" heading, the carousel, more. */
function aboutDoc({ layout = 'carousel' } = {}) {
  return { regions: [{ sections: [
    grid('6b06c31a9bf8e7354c0830d1', [block('yui_1_1', 'html', lay(1, 0, 24, 5), lay(1, 0, 8, 5))]),
    grid('6b06c855ebf3c86bf61ad36b', [block('yui_1_2', 'html', lay(1, 0, 24, 3), lay(1, 0, 8, 3))]),
    // heading over desktop x 3..22 rows 4..7, a code line x 7..18 row 3; phone: heading x 1..8 rows 4..7, code row 3
    grid(HOST, [block('yui_3_17_2_1_1795610274102_3642', 'html', lay(3, 4, 22, 7), lay(1, 4, 8, 7)),
      block('yui_3_17_2_1_1795803837179_944776', 'code', lay(7, 3, 18, 3), lay(1, 3, 8, 3), '<div>line</div>')]),
    { id: LIST, sectionDefinitionName: 'user-items-list', jsonData: { userItems: [{ title: 'Ari' }], userItemsListOptions: { layout } } },
    grid('6b06d7a83b3c0873bfd2bc12', [block('yui_1_5', 'html', lay(1, 0, 24, 2), lay(1, 0, 8, 2))]),
  ] }] };
}

/** Runs the block's script in a fake page; returns controls to move the clock and change the visitor's state. */
function fakePage(code, { reduced = false } = {}) {
  const script = code.replace(/^<script>/, '').replace(/<\/script>$/, '');
  let now = 1000000; let tick = null; const listen = {}; const wlisten = {};
  const st = { clicks: 0, focus: false, hidden: false };
  const arrow = { offsetParent: {}, click: () => { st.clicks++; } };
  const sec = {
    addEventListener: (n, f) => { listen[n] = f; },
    querySelector: (q) => (q === ':focus-visible' && st.focus ? {} : null),
    querySelectorAll: (q) => (/arrow-button--right/.test(q) ? [arrow] : []),
    contains: () => false,
  };
  const g = {
    Date: { now: () => now },
    document: { readyState: 'complete', get hidden() { return st.hidden; }, querySelector: (q) => (q.includes(LIST) ? sec : null), addEventListener: () => {} },
    matchMedia: (q) => ({ matches: reduced && /reduce/.test(q) }),
    addEventListener: (n, f) => { wlisten[n] = f; },
    getComputedStyle: () => ({ visibility: 'visible' }),
    setInterval: (f, ms) => { assert.equal(ms, 250); tick = f; return 1; },
  };
  g.window = g;
  vm.runInNewContext(script, g);
  const run = (ms) => { for (let t = 0; t < ms; t += 250) { now += 250; tick?.(); } };
  return { st, g, run, listen, wlisten, started: () => !!tick };
}

test('carousel-autoplay: the html is a script only, with every pause built in', () => {
  const h = html({ section: LIST, seconds: 5 });
  assert.match(h, /^<script>[\s\S]*<\/script>$/);
  assert.equal((h.match(/<script>/g) ?? []).length, 1);
  assert.doesNotMatch(h, /<style|<div|<span|<img/, 'nothing is shown');
  for (const part of ['prefers-reduced-motion: reduce', 'pointerenter', 'pointerleave', 'touchstart', 'touchend', ':focus-visible',
    'document.hidden', 'user-items-list-carousel__arrow-button--right', 'mobile-arrow-button--right', `section[data-section-id="' + SECTION + '"]`, 'EVERY = 5000']) {
    assert.ok(h.includes(part), `has ${part}`);
  }
  assert.ok(h.includes(flagName(LIST)));
  assert.ok(html({ section: LIST, seconds: 7.5 }).includes('EVERY = 7500'));
  assert.throws(() => html({ section: "x'];alert(1)//", seconds: 5 }), /letters and digits/);
  assert.throws(() => html({ section: LIST, seconds: 1 }), /from 2 to 60/);
  assert.throws(() => html({ section: LIST, seconds: 'soon' }), /from 2 to 60/);
});

test('carousel-autoplay: in a page it presses Next every N s and waits while the visitor is busy', () => {
  const p = fakePage(html({ section: LIST, seconds: 5 }));
  assert.ok(p.started());
  p.run(4750); assert.equal(p.st.clicks, 0, 'not before 5 s');
  p.run(500); assert.equal(p.st.clicks, 1, 'once after 5 s');
  p.run(5000); assert.equal(p.st.clicks, 2, 'again 5 s later');
  // mouse over the section: waits; after leaving, a full 5 s again
  p.listen.pointerenter({ pointerType: 'mouse' }); p.run(20000); assert.equal(p.st.clicks, 2, 'paused on hover');
  p.listen.pointerleave({ pointerType: 'mouse' }); p.run(4500); assert.equal(p.st.clicks, 2); p.run(1000); assert.equal(p.st.clicks, 3);
  // a finger on the section
  p.listen.pointerdown({ pointerType: 'touch' }); p.run(20000); assert.equal(p.st.clicks, 3, 'paused on touch');
  p.wlisten.pointerup({}); p.run(5250); assert.equal(p.st.clicks, 4);
  // keyboard focus inside, and a hidden tab
  p.st.focus = true; p.run(20000); assert.equal(p.st.clicks, 4, 'paused on keyboard focus'); p.st.focus = false;
  p.st.hidden = true; p.run(20000); assert.equal(p.st.clicks, 4, 'paused in a hidden tab'); p.st.hidden = false;
  p.run(5250); assert.equal(p.st.clicks, 5);
  // the visitor's own click: a full 5 s again
  p.run(3000); p.listen.click({ isTrusted: true }); p.run(4500); assert.equal(p.st.clicks, 5); p.run(1000); assert.equal(p.st.clicks, 6);
  // the flag stops a second copy
  assert.equal(p.g[flagName(LIST)], 'on');
});

test('carousel-autoplay: nothing moves when the visitor asked for reduced motion', () => {
  const p = fakePage(html({ section: LIST, seconds: 5 }), { reduced: true });
  p.run(60000); assert.equal(p.st.clicks, 0);
});

test('carousel-autoplay: host section and an empty cell of rows already used', () => {
  const doc = aboutDoc();
  assert.deepEqual(findHost(doc, LIST), { n: 3, id: HOST, where: 'above' });
  const s = doc.regions[0].sections[2];
  assert.deepEqual(freeCell(s, 'desktop'), [2, 3, 4, 5], 'desktop: left of the code line, a row already used');
  // phone: every content cell of the used rows is taken, so the first free cell of the section's own rows
  assert.deepEqual(freeCell(s, 'mobile'), [2, 3, 1, 2]);
  assert.throws(() => findHost(aboutDoc({ layout: 'simple' }), LIST), /not a carousel/);
  assert.throws(() => findHost(doc, 'ffffffffffffffffffffffff'), /no section/);
  const full = grid('x', [block('a', 'html', lay(1, 0, 24, 9), lay(1, 0, 8, 8))]);
  assert.throws(() => freeCell(full, 'desktop'), /no empty cell.*--d/);
  // a List section first on the page: the grid section below holds the block
  const first = { regions: [{ sections: [doc.regions[0].sections[3], doc.regions[0].sections[4]] }] };
  assert.equal(findHost(first, LIST).where, 'below');
});

test('carousel-autoplay: the quick.mjs job adds ONE code block and layout-changes accepts it', () => {
  const doc = aboutDoc();
  const r = planAutoplay({ doc, page: 'about', section: LIST, seconds: 5 });
  assert.equal(r.job.page, 'about');
  assert.deepEqual(r.job.widths, [1440, 1280, 1024, 390, 375, 360]);
  const sc = r.job.changes.sections;
  assert.equal(sc.length, 1); assert.equal(sc[0].n, 3); assert.equal(sc[0].id, HOST);
  assert.equal(sc[0].add.length, 1); assert.equal(sc[0].add[0].type, 'code'); assert.equal(sc[0].add[0].z, 1);
  // the real change-list code adds it to a copy of the page (no site)
  const copy = structuredClone(doc);
  const before = copy.regions[0].sections[2].fluidEngineContext.gridContents.length;
  applyLayoutChanges(copy, r.job.changes, { log: () => {} });
  const after = copy.regions[0].sections[2].fluidEngineContext.gridContents;
  assert.equal(after.length, before + 1);
  const added = after.at(-1);
  assert.equal(added.content.value.value.html, r.html);
  assert.deepEqual(added.layout.desktop.start, { x: 1, y: 3 });
  // a second job for the same carousel is refused
  assert.deepEqual(existingAutoplay(copy, LIST), [String(added.content.value.id)]);
  assert.throws(() => planAutoplay({ doc: copy, page: 'about', section: LIST }), /already has an autoplay block/);
  // the hand-made Umbrella block (another flag name) is found too
  const hand = aboutDoc(); hand.regions[0].sections[2].fluidEngineContext.gridContents.push(block('yui_9', 'code', lay(1, 5, 1, 5), lay(1, 4, 1, 4), `<script>var SECTION = '${LIST}'; setInterval(function(){}, 250);</script>`));
  assert.deepEqual(existingAutoplay(hand, LIST), ['yui_9']);
});

test('carousel-autoplay: the command reads a page file and prints the job and the next steps', async () => {
  const written = {};
  const lines = await cli(['job', 'https://oakhillstudio.squarespace.com', 'about', LIST, '--seconds', '6', '--d', '2,3,6,7', '--m', '2,3,5,6', '--doc', 'C:/fake/doc.json', '--out', 'job.json'],
    { readFile: () => JSON.stringify(aboutDoc()), writeFile: (f, t) => { written[f] = t; }, withSiteFn: () => assert.fail('a --doc run opens no browser') });
  const job = JSON.parse(written['job.json']);
  assert.deepEqual(job.changes.sections[0].add[0].d, [2, 3, 6, 7]);
  assert.deepEqual(job.changes.sections[0].add[0].m, [2, 3, 5, 6]);
  assert.ok(job.changes.sections[0].add[0].html.includes('EVERY = 6000'));
  assert.ok(lines.some((l) => l.startsWith('try:  node squarespace/quick.mjs https://oakhillstudio.squarespace.com run job.json')));
  assert.ok(lines.some((l) => /--write/.test(l)));
  await assert.rejects(cli(['job', 'https://x.squarespace.com', 'about', LIST, '--d', '3,2,1,2', '--doc', 'f'], { readFile: () => JSON.stringify(aboutDoc()) }), /end line/);
  await assert.rejects(cli(['job', 'https://x.squarespace.com', 'about', 'bad id!'], { withSiteFn: () => assert.fail('checked before any read') }), /letters and digits/);
  assert.match((await cli(['html', LIST]))[0], /^<script>/);
});

test('carousel-autoplay: without --doc the LIVE page document is read (read only) and a copy is kept', async () => {
  const calls = []; const kept = [];
  const api = async (u, o = {}) => {
    calls.push([o.method ?? 'GET', u]);
    if (u === '/about?format=json') return { status: 200, text: JSON.stringify({ collection: { id: 'c123' } }) };
    if (u === '/api/pages/by-collection-id/c123') return { status: 200, text: JSON.stringify(aboutDoc()) };
    throw new Error(`unexpected ${u}`);
  };
  const withSiteFn = async (site, fn) => fn({ api });
  const lines = await cli(['job', 'https://oakhillstudio.squarespace.com', 'about', LIST], { withSiteFn, saveCopy: (site, page, text) => { kept.push([site, page, text.length]); return 'C:/fake/doc-copy.json'; } });
  assert.ok(calls.every(([m]) => m === 'GET'), 'only reads');
  assert.equal(kept.length, 1); assert.equal(kept[0][1], 'about');
  assert.ok(lines[0].includes('the live page (copy kept: C:/fake/doc-copy.json)'));
  const job = JSON.parse(lines[lines.indexOf('quick.mjs job (save it as a .json file):') + 1]);
  assert.equal(job.changes.sections[0].n, 3);
  // the live page already has the autoplay block: refused, nothing printed as a job
  const withBlock = aboutDoc();
  withBlock.regions[0].sections[2].fluidEngineContext.gridContents.push(block('yui_8', 'code', lay(1, 5, 1, 5), lay(1, 4, 1, 4), html({ section: LIST })));
  const api2 = async (u) => (u.endsWith('format=json') ? { status: 200, text: '{"collection":{"id":"c1"}}' } : { status: 200, text: JSON.stringify(withBlock) });
  await assert.rejects(cli(['job', 'https://u.squarespace.com', 'about', LIST], { withSiteFn: async (s, fn) => fn({ api: api2 }), saveCopy: () => 'x' }), /already has an autoplay block/);
  const api3 = async () => ({ status: 404, text: '<html>' });
  await assert.rejects(cli(['job', 'https://u.squarespace.com', 'abuot', LIST], { withSiteFn: async (s, fn) => fn({ api: api3 }), saveCopy: () => 'x' }), /no collection id/);
});
