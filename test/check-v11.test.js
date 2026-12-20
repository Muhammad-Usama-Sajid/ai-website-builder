// CHECK VERSION 11 (owner 14 Dec 2026: "finish all in one please"): every gate check that waited for a new version, in
// ONE version. The old tool (v10) had no video-spot item in the finish gate: a picture with a "TikTok 1" label under it
// passed the gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CHECK_VERSION, JUDGES, VERSIONS, checkSetFingerprint } from '../squarespace/check-version.mjs';
import { v11GateItems, V11_RULES, isV11 } from '../squarespace/v11-rules.mjs';
import { pageSpotItems } from '../squarespace/video-spots.mjs';

// a live client page s4 at 1440 (read 14 Dec 2026 with spotBlocksInPage): 3 players, a label under each
const LIVE_S4 = [
  { id: 'e1', kind: 'embed', d: [120, 462, 2399, 3004] }, { id: 'e2', kind: 'embed', d: [574, 916, 2399, 3004] }, { id: 'e3', kind: 'embed', d: [978, 1320, 2399, 3004] },
  { id: 't1', kind: 'text', d: [120, 462, 3015, 3115], text: 'TIKTOK 1@creator' }, { id: 't2', kind: 'text', d: [574, 916, 3015, 3115], text: 'TIKTOK 2@creator' }, { id: 't3', kind: 'text', d: [978, 1320, 3015, 3115], text: 'TIKTOK 3@creator' },
];
// the same section as it was built before the fix: pictures in the players' places
const AS_PICTURES = LIVE_S4.map((b) => (b.kind === 'embed' ? { ...b, kind: 'image' } : b));

test('v11 is still judged (v12 is the tool\'s version since 17 Dec 2026, test/check-v12.test.js); v8, v9, v10 sites too; its fingerprint row stays', async () => {
  assert.ok(CHECK_VERSION >= 11);
  assert.deepEqual(JUDGES.slice(0, 4), [8, 9, 10, 11]);
  assert.equal(VERSIONS[11], 'ca56c5a2c40e', 'a recorded row is never edited');
  assert.equal(await checkSetFingerprint(), VERSIONS[CHECK_VERSION]);
  assert.ok(V11_RULES.length >= 1 && isV11(11) && !isV11(10));
});

test('finish gate v11: pictures with TikTok labels under them and no player = 3 blocking items; the live players = none', () => {
  const items = v11GateItems({ spotSections: [[], [], [], AS_PICTURES] }, { version: 11 });
  assert.equal(items.length, 3);
  assert.match(items[0], /^VIDEO SPOT IS A PICTURE s4 \[e1\]: .*"TIKTOK 1@creator"/);
  assert.deepEqual(v11GateItems({ spotSections: [[], [], [], LIVE_S4] }, { version: 11 }), []);
  assert.equal(pageSpotItems([AS_PICTURES]).length, 3);
});

test('finish gate: a v10 / v9 / v8 site gets no v11 item (judged as before); a page not read = DID NOT RUN on v11', () => {
  for (const version of [8, 9, 10]) assert.deepEqual(v11GateItems({ spotSections: [AS_PICTURES] }, { version }), []);
  assert.match(v11GateItems({}, { version: 11 })[0], /^DID NOT RUN: video spots/);
});

test('the finish gate reads the page\'s blocks and adds the v11 items', () => {
  const src = fs.readFileSync('squarespace/finish-page.mjs', 'utf8');
  assert.match(src, /out\.spotSections = await T\.evaluate\(spotBlocksInPage\)/);
  assert.match(src, /open\.push\(\.\.\.v11GateItems\(built, \{ version: ver \}\)\)/);
});

test('BASIC SQUASHED BUTTON blocks in the finish gate only from v11 (a v10 site keeps its old judgement)', async () => {
  const { v11Filter } = await import('../squarespace/v11-rules.mjs');
  const item = 'ORIGINAL STRICT 1440px s1 BASIC SQUASHED BUTTON button "Book": 24px high, the design 50px';
  assert.deepEqual(v11Filter([item, 'LOOK 1440px overlap 4px'], { version: 10 }), ['LOOK 1440px overlap 4px']);
  assert.deepEqual(v11Filter([item], { version: 11 }), [item]);
  assert.match(fs.readFileSync('squarespace/finish-page.mjs', 'utf8'), /v10Split\(v11Filter\(native\.open, \{ version: ver \}\)/);
});
