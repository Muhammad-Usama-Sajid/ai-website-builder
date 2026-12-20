// 15 Dec 2026 (Northwind Delta Home): the phone drawing is 16707px tall, over Chrome's one-picture limit (~16384px);
// "page.screenshot: Unable to capture screenshot" stopped look round 23 and the design redraw. A taller page is now
// taken in pieces of at most 15000px and joined into one jpg (squarespace/tall-shot.mjs + stitch-tall.py). Fails on the
// old code (no tall-shot.mjs; the drawing took one fullPage picture).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pieceClips, PIECE } from '../squarespace/tall-shot.mjs';

test('pieceClips: a tall page in pieces under the limit, to the page end, no gap', () => {
  const c = pieceClips(390, 16707);
  assert.equal(PIECE, 15000);
  assert.deepEqual(c, [{ x: 0, y: 0, width: 390, height: 15000 }, { x: 0, y: 15000, width: 390, height: 1707 }]);
  assert.ok(c.every((p) => p.height <= 16000));
  assert.deepEqual(pieceClips(1440, 10629), [{ x: 0, y: 0, width: 1440, height: 10629 }]);
  assert.deepEqual(pieceClips(390, 30000).map((p) => p.y), [0, 15000]);
});

test('the drawing takes its page pictures with fullPageShot (not one fullPage screenshot)', () => {
  const d = fs.readFileSync(new URL('../scripts/design-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(d, /fullPageShot\(tab, path\.join\(dir, name\), \{ quality: 80 \}\)/);
  assert.doesNotMatch(d, /tab\.screenshot\(\{ path: path\.join\(dir, name\), fullPage: true/);
});

// first proof (round 23): a clip below the screen did not load a lazy picture (the book cover was an empty tile)
test('the pieces load every lazy picture first', () => {
  const t = fs.readFileSync(new URL('../squarespace/tall-shot.mjs', import.meta.url), 'utf8');
  assert.match(t, /i\.loading = 'eager'/);
  assert.ok(t.indexOf("i.loading = 'eager'") < t.indexOf('pieceClips(w, h).entries()'), 'the pictures load before the first piece');
});
