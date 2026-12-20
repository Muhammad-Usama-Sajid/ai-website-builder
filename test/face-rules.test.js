// A FALSE FACE ON A LETTER PHOTO (14 Dec 2026, orla In Sync): YuNet found one "face" in author-letter.jpg (a coin at
// the top-left corner of a letter on a table), score 0.779, 0.35% of the picture; the build's live check listed a
// face-cut at 3 widths and the focal point was moved off the letter to clear it. Now a LONE small unsure face is no
// main face. Old code (quick.mjs mainFaces): the coin was a main face. Real values from data/faces/cache.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mainFaces } from '../squarespace/face-rules.mjs';

const LETTER = { w: 1000, h: 666, faces: [[0.0003, -0.002, 0.0401, 0.088, 0.779]] };

test('the coin on the letter photo is no main face (old: one face, cut at every width)', () => {
  for (const dh of [300, 600, 933]) assert.deepEqual(mainFaces(LETTER, dh), []);
});

test('real faces stay: a small lone sure face, a big lone unsure close-up, a small unsure face in a group', () => {
  // about-downing.jpg: lone, 0.31% of the picture, score 0.935
  assert.equal(mainFaces({ w: 1000, h: 1250, faces: [[0.3035, 0.4173, 0.0556, 0.0562, 0.935]] }, 1250).length, 1);
  // aes-injection.jpg: a close-up over the top edge, score 0.758, 32% of the picture
  assert.equal(mainFaces({ w: 1000, h: 563, faces: [[0.3908, -0.0756, 0.399, 0.8161, 0.758]] }, 563).length, 1);
  // two people: the rule is only for a lone face
  assert.equal(mainFaces({ w: 1000, h: 1000, faces: [[0.2, 0.2, 0.05, 0.06, 0.78], [0.6, 0.2, 0.05, 0.06, 0.9]] }, 1000).length, 2);
});
