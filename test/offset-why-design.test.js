// AN OFFSET'S REASON NEXT TO A DESIGN-TAB OFFSET (16 Dec 2026): a grid page writes a native Offset as
// data-mdesign {"offset":[0,12]}; it had no way to give its "why", so the gate's "Last choices" said NO REASON and
// code-audit said "CODE RULE offset without a reason" (owner D6 / D11: an Offset is the last choice, with a why).
// Now data-mdesign {"offset":[0,12],"why":"..."}: the list check accepts it and the build record reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { designFaults, offsetWhyOf, designValue } from '../squarespace/design-options.mjs';

test('a why next to a Design offset is no "not in the Design tab" fault', () => {
  assert.deepEqual(designFaults({ offset: [0, 12], why: 'no row or Align reaches the place' }, 'b1', { type: 'text', phone: true }), []);
  assert.deepEqual(designFaults({ offset: [0, 12], why: 'reason' }, 'b1', { type: 'shape' }), []);
});

test('a why without an offset, or an empty why, is a fault', () => {
  assert.equal(designFaults({ scale: 90, why: 'x' }, 'b1', { type: 'text' }).length, 1);
  assert.equal(designFaults({ offset: [0, 12], why: ' ' }, 'b1', { type: 'text', phone: true }).length, 1);
});

test('offsetWhyOf reads the list offset first, then the Design offsets', () => {
  assert.equal(offsetWhyOf({ offset: { m: [0, 4], why: 'list' }, mdesign: { offset: [0, 12], why: 'design' } }), 'list');
  assert.equal(offsetWhyOf({ mdesign: { offset: [0, 12], why: 'phone design' } }), 'phone design');
  assert.equal(offsetWhyOf({ design: { offset: [0, 8], why: 'desktop design' } }), 'desktop design');
  assert.equal(offsetWhyOf({ mdesign: { offset: [0, 12] } }), '');
  assert.equal(offsetWhyOf({ mdesign: { scale: 90, why: 'not an offset' } }), '');
  assert.equal(offsetWhyOf({}), '');
});

test('the why never reaches the saved page data', () => {
  const v = designValue({ type: 'text', mdesign: { offset: [0, 12], why: 'reason' } }, (c) => c);
  assert.ok(!JSON.stringify(v).includes('reason'));
  assert.equal(v.breakpointOverrides.system_mobile.transforms.offset.y.value, 12);
});

// (code-audit passing the build record's reasons: test/code-audit-gate-args.test.js)
test('the build record uses the reason (not only the list offset)', () => {
  const build = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(build, /reasons\.offsets\[id\] = offsetWhyOf\(b\)/);
});
