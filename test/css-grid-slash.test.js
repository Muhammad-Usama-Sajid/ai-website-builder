// 14 Dec 2026 (a new site's form): "grid-row: 1 / span 1" in a site-wide CSS part was saved by Squarespace's CSS compiler
// as "grid-row: 1 span 1" (invalid, dropped by the browser): the fix never showed. A new grid shorthand with "/" is now
// refused before the save (like a mixed-unit calc); the long-hand properties pass. Neutral made-up CSS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cssSaveRefusal, gridSlashRules } from '../squarespace/code-rules.mjs';

const part = (body) => `/* form: site-wide - a made-up part */\n.sqs-block-form .form-item > .x { ${body} }\n`;
test('a new grid-row / grid-column / grid-area with "/" is refused', () => {
  for (const body of ['grid-row: 1 / span 1 !important;', 'grid-column: 2 / 4;', 'grid-area: 1 / 1 / 2 / 2;']) assert.match(cssSaveRefusal('', part(body)) ?? '', /grid shorthand/, body);
});
test('the long-hand grid properties, a slash in a comment, and one already on the site pass', () => {
  assert.equal(cssSaveRefusal('', part('grid-row-start: 1 !important; grid-row-end: span 1 !important;')), null);
  assert.equal(cssSaveRefusal('', '/* form: site-wide - note: grid-row: 1 / 2 */\n.sqs-block-form .y { color: red; }\n'), null);
  const old = part('grid-row: 1 / span 1;'); assert.equal(cssSaveRefusal(old, old), null);
  assert.deepEqual(gridSlashRules('a{grid-row: 1 / span 1;font: 12px/1.5 serif}'), ['grid-row: 1 / span 1']);
});
