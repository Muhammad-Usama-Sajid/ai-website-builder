// THE EMBED WRITER (owner 14 Dec 2026: "videos on the website are never playable"). A video link becomes a native
// Squarespace Embed block holding ONE player iframe; before, the builder could not write an Embed block at all and put
// a flat picture of the video. A made-up page: no client data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { embedValue, embedRefusal } from '../squarespace/embed-value.mjs';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
import { gridSections, KINDDEF } from '../squarespace/page-data-blocks.mjs';

const doc = () => ({ regions: [{ sections: [{ id: 'sec1aaaaaaaaaaaa', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: { rows: 10 }, desktop: { rows: 10 } } }, gridContents: [] } }] }] });

test('embed-value: a TikTok link, a bare TikTok id, YouTube and Vimeo links each give one player iframe', () => {
  const t = embedValue('https://www.tiktok.com/@someone/video/7675839655354338582');
  assert.equal(t.providerName, 'TikTok');
  assert.match(t.html, /^<iframe src="https:\/\/www\.tiktok\.com\/player\/v1\/7675839655354338582/);
  assert.equal(embedValue('7675839655354338582').html, t.html);
  assert.match(embedValue('https://youtu.be/dQw4w9WgXcQ').html, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
  assert.match(embedValue('https://vimeo.com/76979871').html, /player\.vimeo\.com\/video\/76979871/);
  assert.equal(embedValue('https://example.com/clip.mp4'), null);
  for (const v of [t, embedValue('https://youtu.be/dQw4w9WgXcQ'), embedValue('https://vimeo.com/76979871')]) assert.equal(embedRefusal(v), null);
});

test('embed-value: a script, a second tag, a strange host or http is refused', () => {
  assert.match(embedRefusal({ html: '<script src="https://www.tiktok.com/embed.js"></script>' }), /script/);
  assert.match(embedRefusal({ html: '<iframe src="https://www.tiktok.com/player/v1/1"></iframe><img src="x">' }), /exactly one/);
  assert.match(embedRefusal({ html: '<iframe src="https://evil.example/p"></iframe>' }), /not a known video player/);
  assert.match(embedRefusal({ html: '<iframe src="http://player.vimeo.com/video/1"></iframe>' }), /https/);
  assert.match(embedRefusal({ html: '<iframe src="https://player.vimeo.com/video/1" onload="x()"></iframe>' }), /event handler/);
});

test('layout-changes: "type": "embed" adds a native Embed block (fails on the old code: embed was not a kind)', () => {
  assert.equal(KINDDEF.embed, 'website.components.embed');
  const d = doc();
  applyLayoutChanges(d, { sections: [{ n: 1, add: [{ type: 'text', html: '<p>x</p>', d: [2, 10, 1, 2], m: [1, 8, 1, 2] }, { type: 'embed', value: embedValue('7675839655354338582'), d: [2, 8, 3, 9], m: [1, 8, 3, 9] }] }] });
  const e = gridSections(d)[0].fluidEngineContext.gridContents.find((g) => g.content.value.definitionName === 'website.components.embed');
  assert.ok(e, 'an Embed block was added');
  assert.equal(e.content.value.value.providerName, 'TikTok');
  assert.match(e.content.value.value.html, /player\/v1\/7675839655354338582/);
  assert.throws(() => applyLayoutChanges(doc(), { sections: [{ n: 1, add: [{ type: 'embed', value: { html: '<script>x</script>' }, d: [2, 8, 3, 9], m: [1, 8, 3, 9] }] }] }), /script/);
});

test('the layout list: an "embed" block (TikTok link) becomes a native Embed block in the build, the design draws the same player, a bad link is a list fault', async () => {
  const { BLOCK_TYPES } = await import('../squarespace/layout-list.mjs');
  assert.ok(BLOCK_TYPES.includes('embed'), 'embed is a list block type (old code: a video could only be a flat picture)');
  const { partOf } = await import('../squarespace/build-from-layout.mjs');
  const p = partOf({ type: 'embed', url: 'https://www.tiktok.com/@alex/video/7675839655354338582', d: [2, 8, 1, 12], m: [1, 8, 1, 12], at: 's1' }, { textCS: {}, nativeHtml: (h) => h });
  assert.equal(p.type, 'embed');
  assert.equal(embedRefusal(p.value), null);
  assert.match(p.value.html, /player\/v1\/7675839655354338582/);
  assert.throws(() => partOf({ type: 'embed', url: 'https://example.com/x.mp4', d: [2, 8, 1, 12], m: [1, 8, 1, 12], at: 's1' }, { textCS: {}, nativeHtml: (h) => h }), /TikTok/);
});

test('the grid page draws an "embed" block as the same player and the converter reads it back as "embed" (old code: the grid page threw "cannot draw a embed block", the converter knew only data-video = YouTube Video)', async () => {
  const { blockStarter } = await import('../scripts/grid-design.mjs');
  const url = 'https://www.tiktok.com/@alex/video/7675839655354338582';
  const h = blockStarter({ type: 'embed', url, at: 's3 m1', d: [2, 9, 10, 26], m: [2, 10, 16, 33] }, { colours: { palette: {} } });
  assert.match(h, /data-embed="https:\/\/www\.tiktok\.com\/@alex\/video\/7675839655354338582"/);
  assert.match(h, /<iframe src="https:\/\/www\.tiktok\.com\/player\/v1\/7675839655354338582/);
  assert.throws(() => blockStarter({ type: 'embed', url: 'https://example.com/x.mp4', at: 's3 m1', d: [2, 9, 10, 26], m: [2, 10, 16, 33] }, { colours: { palette: {} } }), /TikTok/);
  const { toList } = await import('../scripts/html-to-layout.mjs');
  const read = [{ cls: 'sec', id: 'work', label: 'Work', bg: 'rgb(255, 255, 255)', rd: 30, rm: 40, top: 0, bgImg: null,
    blocks: [{ kind: 'embed', embed: url, cls: 'b embed fill', d: '10/2/26/9', m: '16/2/33/10', z: '', dv: null, mv: null, box: { x: 0, y: 0, w: 400, h: 700 }, display: 'block' }] }];
  const r = toList(read, { colours: { palette: { white: '#FFFFFF' }, themes: {} } }, { page: 'p', title: 'P' });
  const b = r.list.sections[0].blocks[0];
  assert.equal(b.type, 'embed'); assert.equal(b.url, url); assert.deepEqual(b.d, [2, 9, 10, 26]);
});

test('the list check knows an "embed" block (old code: checkPage crashed, FIELDS had no embed)', async () => {
  const { checkExpanded } = await import('../scripts/layout-check.mjs');
  const { expandPage } = await import('../squarespace/layout-list.mjs');
  const site = { colours: { palette: { white: '#FFFFFF', ink: '#0B1B2E' }, themes: { white: { background: 'white', heading: 'ink', body: 'ink', label: 'ink', line: 'ink', button: 'ink', buttonText: 'white' } } } };
  const page = { page: 'p', title: 'P', sections: [{ theme: 'white', rows: { d: 30, m: 30 }, blocks: [{ key: 'b1', type: 'embed', url: 'https://www.tiktok.com/@alex/video/7675839655354338582', d: [2, 9, 2, 20], m: [2, 10, 2, 20] }] }] };
  const faults = checkExpanded(expandPage(page, site), site).faults;
  assert.deepEqual(faults.filter((f) => /not in the format|type "embed"/.test(f)), []);
});

test('the try HOLDS the cells of an added block it cannot draw (old code: an added Embed was not drawn, the removed pictures were hidden, and the save was refused for a false empty phone space)', async () => {
  const { trialExtras } = await import('../squarespace/layout-changes.mjs');
  const d = doc(); d.regions[0].sections[0].fluidEngineContext.id = 'fe0123';
  const x = trialExtras(d, { sections: [{ n: 1, add: [{ type: 'embed', value: embedValue('7675839655354338582'), d: [2, 9, 10, 29], m: [2, 10, 16, 36] }] }] });
  assert.deepEqual(x.holds, [{ fe: 'fe0123', type: 'embed', d: [2, 9, 10, 29], m: [2, 10, 16, 36], dvis: true, mvis: true }]);
  const q = (await import('node:fs')).readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(q, /extras\?\.holds/, 'the try draws the held cells');
});

test('the live wait counts a native Embed block that has not drawn yet as its whole block (old code: code blocks only)', async () => {
  const { chromium } = await import('playwright-core');
  const { embedsCall } = await import('../squarespace/quick-measure.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage();
    await p.setContent('<div class="fe-block fe-block-e" style="height:500px"><div class="sqs-block embed-block sqs-block-embed"><div class="sqs-block-content"></div></div></div><div class="fe-block fe-block-t"><div class="sqs-block sqs-block-html"><p>Text</p></div></div>');
    assert.equal(await p.evaluate(embedsCall(true)), 1);
    assert.equal(await p.evaluate(() => document.querySelector('.fe-block-e').getAttribute('data-quick-embed')), '1');
  } finally { await b.close(); }
});
