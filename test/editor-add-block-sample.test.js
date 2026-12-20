// A sample BUTTON block needs its words (18 Dec 2026: the editor step typed undefined and failed twice on a blank site).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleBlock } from '../squarespace/editor-add-block.mjs';

test('a sample button gets words to type; other kinds only their type', () => {
  assert.equal(typeof sampleBlock('button').text, 'string');
  assert.ok(sampleBlock('button').text.length > 0);
  assert.deepEqual(sampleBlock('line'), { type: 'line' });
  assert.deepEqual(sampleBlock('accordion'), { type: 'accordion' });
});
