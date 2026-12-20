// Owner 8 Dec 2026 ("Slow look rounds: use local copies of photos for drawings (no remote loading), one look round at a
// time"): a drawing's web photos are served from local files; look rounds run one at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { localPhotos, isWebPicture, pictureName, cacheFile } from '../scripts/local-photos.mjs';
import { oneLookAtATime } from '../scripts/grid-design.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('web pictures: which addresses, their file name, their cache file (pure)', () => {
  assert.ok(isWebPicture('https://images.squarespace-cdn.com/content/v1/a/b/v2-crib.jpg?format=1500w'));
  assert.ok(isWebPicture('https://images.squarespace-cdn.com/content/v1/a/b/noext'), 'the Squarespace picture host, with no file type');
  assert.ok(!isWebPicture('https://example.com/site.css') && !isWebPicture('file:///d:/x.jpg'));
  assert.equal(pictureName('https://x.com/a/V2%20Crib.JPG?format=750w'), 'v2 crib.jpg');
  const cf = cacheFile('https://x.com/a/b.webp', 'C'); assert.equal(path.dirname(cf), 'C'); assert.match(path.basename(cf), /^[0-9a-f]{20}[.]webp$/);
});

test('a drawing loads no web photo: its own local photo of the same name, else the photo cache (real Chrome, no network)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-')); const own = path.join(tmp, 'design', 'img'); fs.mkdirSync(own, { recursive: true });
  fs.writeFileSync(path.join(own, 'v2-crib.png'), PNG);
  const cache = path.join(tmp, 'cache'); fs.mkdirSync(cache); const other = 'https://cdn.example.invalid/photos/other.png';
  fs.writeFileSync(cacheFile(other, cache), PNG);
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext()).newPage();
    const n = await localPhotos(p, { dirs: [path.join(tmp, 'design')], cache });
    await p.setContent(`<img id="a" src="https://images.squarespace-cdn.com/content/v1/x/y/v2-crib.png?format=1500w"><img id="b" src="${other}">`, { waitUntil: 'load' });
    const sizes = await p.evaluate(() => ['a', 'b'].map((id) => document.getElementById(id).naturalWidth));
    assert.deepEqual(sizes, [1, 1], 'both pictures shown');
    assert.deepEqual(n, { local: 1, cached: 1, fetched: 0, failed: 0 });
  } finally { await b.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('one look round at a time: a second round waits; a lock of a process that is gone is taken over', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'll-')); const lock = path.join(tmp, 'look.lock'); const said = []; const log = (x) => said.push(x);
  try {
    const seen = []; const run = (k) => oneLookAtATime(k, async () => { seen.push(`${k} in`); await new Promise((r) => setTimeout(r, 120)); seen.push(`${k} out`); return k; }, { lock, log, wait: 20 });
    assert.deepEqual(await Promise.all([run('a'), run('b')]), ['a', 'b']);
    assert.deepEqual(seen, ['a in', 'a out', 'b in', 'b out'], 'never two at once');
    assert.ok(said.some((x) => /waiting: the look round of a runs/.test(x)), said.join('\n'));
    assert.ok(!fs.existsSync(lock), 'the lock is gone after the round');
    fs.writeFileSync(lock, JSON.stringify({ pid: 2147483646, what: 'old/page', at: new Date().toISOString() }));
    assert.equal(await oneLookAtATime('c', async () => 'c', { lock, log, wait: 20 }), 'c');
    assert.ok(said.some((x) => /the look lock of old\/page, process 2147483646, is stale: taken over/.test(x)));
    // a round that fails still frees the lock
    await assert.rejects(oneLookAtATime('d', async () => { throw new Error('boom'); }, { lock, log, wait: 20 }), /boom/);
    assert.ok(!fs.existsSync(lock));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// The Stacy chat (8 Dec 2026): a frame copy with scroll-behavior:smooth on <html> -> the drawing's scroll-through never
// reached the bottom, a lazy picture far down never loaded, and the picture wait never ended (Home hung 20 min).
test('the drawing scroll-through: instant under smooth scrolling, and the picture wait has a time limit (real Chrome)', async () => {
  const { scrollThroughPage } = await import('../scripts/design-from-layout.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    // a lazy picture 6000px down (served locally) and one that never answers
    await p.route('https://pics.example.invalid/**', (r) => (r.request().url().endsWith('slow.png') ? null : r.fulfill({ body: PNG, contentType: 'image/png' })));
    await p.setContent(`<html style="scroll-behavior:smooth"><body style="margin:0"><div style="height:6000px"></div>
      <img id="far" loading="lazy" src="https://pics.example.invalid/far.png" width="10" height="10"><img id="slow" src="https://pics.example.invalid/slow.png" width="10" height="10"></body></html>`, { waitUntil: 'domcontentloaded' });
    const t0 = Date.now(); const left = await p.evaluate(scrollThroughPage, 1500); const took = Date.now() - t0;
    assert.ok(took < 6000, `the wait ended (${took}ms)`);
    assert.equal(await p.evaluate(() => document.getElementById('far').naturalWidth), 1, 'the lazy picture far down loaded');
    assert.equal(left, 1, 'the picture that never answers is counted, not waited for');
  } finally { await b.close(); }
});
