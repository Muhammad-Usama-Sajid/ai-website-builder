// VIDEO SPOTS BUILT AS PICTURES (owner 14 Dec 2026, alexmorgan: "few videos are still not actual videos").
// The old tool had no check: a picture with a "TikTok 1" label under it passed every list and build check.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { videoSpots, listSpotItems, docSpotItems } from '../squarespace/video-spots.mjs';

const pic = (key, d) => ({ key, type: 'image', d });
const txt = (key, d, words) => ({ key, type: 'text', d, words });

test('a picture with a TikTok label under it and no player = a video spot (list check fault)', () => {
  const list = { sections: [{ blocks: [txt('b1', [2, 24, 1, 3], 'Results'), pic('b5', [2, 9, 4, 14]), txt('b6', [2, 9, 14, 15], 'TikTok 1'), pic('b7', [10, 17, 4, 14]), txt('b8', [10, 17, 15, 16], 'TikTok 2')] }] };
  const items = listSpotItems(list);
  assert.equal(items.length, 2);
  assert.match(items[0], /^VIDEO SPOT IS A PICTURE s1 \[b5\]: .*"TikTok 1".*native Embed/);
});

test('no spot when the section has a player, or the label is NEXT TO the picture, or is not a video word', () => {
  assert.equal(listSpotItems({ sections: [{ blocks: [pic('b1', [2, 9, 4, 14]), txt('b2', [2, 9, 14, 15], 'TikTok'), { key: 'b3', type: 'embed', d: [10, 17, 4, 14] }] }] }).length, 0);
  assert.equal(listSpotItems({ sections: [{ blocks: [pic('b1', [2, 9, 4, 14]), txt('b2', [10, 20, 4, 6], 'TikTok - one year')] }] }).length, 0);
  assert.equal(listSpotItems({ sections: [{ blocks: [pic('b1', [2, 9, 4, 14]), txt('b2', [2, 9, 14, 15], 'Our studio')] }] }).length, 0);
  assert.deepEqual(videoSpots([]), []);
});

test('a saved page: the picture block with a video label under it is found (after-build NEEDS A LOOK)', () => {
  const g = (id, def, x1, x2, y1, y2, html) => ({ content: { value: { id: `a_${id}`, definitionName: `website.components.${def}`, ...(html ? { value: { html } } : {}) } }, layout: { desktop: { start: { x: x1, y: y1 }, end: { x: x2, y: y2 } } } });
  const doc = { sections: [{ fluidEngineContext: { gridContents: [g('971310', 'image', 1, 7, 3, 12), g('22', 'html', 1, 7, 13, 13, '<p>TikTok</p>')] } }] };
  const items = docSpotItems(doc);
  assert.equal(items.length, 1);
  assert.match(items[0], /\[971310\]/);
});

test('the list check and the page build both call the video-spot check', () => {
  assert.match(fs.readFileSync('scripts/layout-check.mjs', 'utf8'), /r\.faults\.push\(\.\.\.listSpotItems\(list\)\)/);
  assert.match(fs.readFileSync('squarespace/build-from-layout.mjs', 'utf8'), /docSpotItems\(await oneMoreTry\(readDoc, \{ what: 'video spots', log \}\)\)[\s\S]{0,80}NEEDS A LOOK/);
});
