// THE DRAWING MEASURES LIKE THE SAVE CHECK (W5) also for check version 10's thin line shapes (15 Dec 2026): quick.mjs
// sets setThinShapes for a v10+ site, the drawing (design-from-layout.mjs) did not, so a grid look round refused an
// approved thin vertical line on the phone ("phone-space 180px above the first part") that the live gate allows.
// Old code: no drawingThinShapes export and no setThinShapes call in the drawing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { drawingThinShapes } from '../scripts/design-from-layout.mjs';

test('v10 and later count thin line shapes in the drawing; v9 and older not', () => {
  assert.equal(drawingThinShapes(10), true);
  assert.equal(drawingThinShapes(11), true);
  assert.equal(drawingThinShapes(9), false);
  assert.equal(drawingThinShapes(null), false);
});

test('the drawing sets the measure switch before it measures', () => {
  const src = fs.readFileSync(new URL('../scripts/design-from-layout.mjs', import.meta.url), 'utf8');
  const at = src.indexOf('async function makeDesignOf');
  assert.ok(at > 0);
  const body = src.slice(at, at + 2500);
  assert.match(body, /setThinShapes\(drawingThinShapes\(v\)\)/);
  assert.ok(body.indexOf('setThinShapes') < body.indexOf('measureCall') || body.indexOf('measureCall') < 0);
});
