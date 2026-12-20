// THE BLOCKS PROVEN BY PRACTICE SAVES (native survey, owner 9 Dec 2026: video, search, scrolling text; evidence
// data/sqsp-map/evidence/block-type.*-practice-proof.json: saved on the practice page, read back the same, shown live,
// removed): the list, the check, the grid page round trip, the drawing and the builder. Neutral made-up data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { youtubeId, videoValue, searchValue, scrollingValue, expandPage } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { buildBlock, MADE_KINDS } from '../squarespace/page-data-blocks.mjs';
import { blockStarter, sectionStarter } from '../scripts/grid-design.mjs';
import { toList, readDesign } from '../scripts/html-to-layout.mjs';

const VID = 'https://youtu.be/aqz-KE-bpKQ';
const blocks = [
  { key: 'v', type: 'video', url: VID, d: [2, 14, 1, 9], m: [2, 10, 1, 7] },
  { key: 's', type: 'search', theme: 'light', d: [2, 10, 10, 12], m: [2, 10, 8, 10] },
  { key: 'w', type: 'scrolling', words: ['CALM', 'CARE'], style: 'h1', direction: 'right', d: [2, 26, 13, 15], m: [1, 11, 11, 13] },
];

test('the value of each block is the one proven on the practice site', () => {
  assert.equal(youtubeId('https://www.youtube.com/watch?v=aqz-KE-bpKQ'), 'aqz-KE-bpKQ'); assert.equal(youtubeId('https://vimeo.com/1'), null);
  const v = videoValue(VID); assert.equal(v.url, VID); assert.equal(v.providerName, 'YouTube'); assert.match(v.html, /youtube\.com\/embed\/aqz-KE-bpKQ/);
  assert.throws(() => videoValue('https://vimeo.com/1'), /YouTube link/);
  assert.equal(searchValue({ theme: 'light' }).theme, 'light'); assert.equal(searchValue({}).theme, 'dark');
  const w = scrollingValue(blocks[2]); assert.deepEqual(w.marqueeItems.map((x) => x.text), ['CALM', 'CARE']); assert.equal(w.textStyle, 'heading-1'); assert.equal(w.animationDirection, 'right');
});

test('the list check takes them and refuses a wrong value', () => {
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const f = (bs) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 16, m: 14 }, blocks: bs }] }, s2), s2).faults.filter((l) => /video|search|scrolling|field|type/.test(l));
  assert.deepEqual(f(blocks), []);
  assert.ok(f([{ ...blocks[0], url: 'https://vimeo.com/1' }]).some((l) => /YouTube link/.test(l)));
  assert.ok(f([{ ...blocks[2], words: [] }]).some((l) => /scrolling words/.test(l)));
});

test('the builder: the proven value, and a block entry even on a page with no such block (a copy of any entry, made that kind)', () => {
  const p = partOf(blocks[0], { nativeColor: () => null }); assert.equal(p.type, 'video'); assert.equal(p.value.url, VID);
  assert.deepEqual([...MADE_KINDS].sort(), ['embed', 'scheduling', 'scrolling', 'search', 'video']); // (embed: 14 Dec 2026) // (scheduling: practice proof 10 Dec 2026)
  const doc = { regions: [{ sections: [{ fluidEngineContext: { gridContents: [{ layout: { desktop: { start: { x: 1, y: 0 }, end: { x: 4, y: 1 } }, mobile: { start: { x: 1, y: 0 }, end: { x: 4, y: 1 } } }, content: { value: { id: 'a', type: 1337, definitionName: 'website.components.html', value: { html: '<p>x</p>' } } } }] } }] }] };
  const g = buildBlock(doc, { type: 'search', d: [2, 10, 1, 3], col: [2, 10], row: [1, 3] }, { z: 5, mobileAt: 1 });
  assert.ok(g, 'made'); assert.equal(g.g?.content?.value?.definitionName ?? g.content?.value?.definitionName, 'website.components.search');
});

test('the grid page draws them and the converter reads them back (real Chrome round trip)', async () => {
  const site = { colours: { palette: { paper: '#FFFDF9', ink: '#2B2622' }, themes: { white: { background: 'paper', heading: 'ink', body: 'ink', label: 'ink' } } } };
  for (const b of blocks) assert.match(blockStarter(b, site), /data-(video|search|scroll)=/);
  const br = await chromium.launch({ channel: 'chrome', headless: true }); let read;
  try {
    const p = await br.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(`<!doctype html><head><style>.fe{display:grid;grid-template-columns:repeat(26,48px);grid-template-rows:repeat(16,30px)}.fe>.b{grid-area:var(--d);position:relative}</style></head><body>${sectionStarter({ theme: 'white', rows: { d: 16, m: 14 }, blocks }, 1, { samples: { gridCss: '', section: '<section class="page-section %%THEMECLS%%" data-section-theme="%%THEME%%" data-section-id="%%SID%%" id="%%ANCHOR%%">%%BG%%<div class="content-wrapper"><div class="content">%%FE%%</div></div></section>' }, site, codeOf: () => '' })}</body>`);
    read = await p.evaluate(readDesign);
  } finally { await br.close(); }
  const got = toList(read, site, { page: 'p', title: 'P' }).list.sections.flatMap((s) => s.blocks);
  const by = (t) => got.find((x) => x.type === t);
  assert.equal(by('video').url, VID); assert.equal(by('search').theme, 'light');
  assert.deepEqual(by('scrolling').words, ['CALM', 'CARE']); assert.equal(by('scrolling').style, 'h1'); assert.equal(by('scrolling').direction, 'right');
});
