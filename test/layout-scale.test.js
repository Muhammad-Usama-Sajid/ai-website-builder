// OWNER'S VIDEO RULE 11 (14 Dec 2026): "something sticks out a little: use the block's Scale (Design tab)". On
// alexmorgan the Home stats divider could not get its Scale: an in-place change list (layout-edit.mjs apply) had no
// field for it and the save refused the transform as UNDECLARED. Now "scale" sets it and DECLARES it. These tests fail
// on the old tool (no setBlockScale, no "declared" in the result, the save refused).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyLayoutChanges, setBlockScale } from '../squarespace/layout-changes.mjs';
import { pageSaveRefusal } from '../squarespace/code-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const blk = (id, def, value) => ({ content: { value: { id, definitionName: `website.components.${def}`, value } }, layout: { desktop: { start: { x: 0, y: 0 }, end: { x: 4, y: 2 } }, mobile: {} } });
const page = () => ({ regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: [blk('yui_1_divider', 'shape', { shape: 'rectangle' })] } }] }] });

test('scale: sets the block Scale (desktop + phone) and returns its signature', () => {
  const v = {};
  const sig = setBlockScale(v, { d: [100, 92], m: [100, 95], why: 'the divider passes the lines' });
  assert.equal(v.transforms.scale.y.value, 92);
  assert.equal(v.breakpointOverrides.system_mobile.transforms.scale.y.value, 95);
  assert.equal(sig, "o0,0 r0 s100,92 k0,0|o0,0 r0 s100,95 k0,0");
  assert.throws(() => setBlockScale({}, { d: [100, 30], why: 'x' }), /between 50 and 150/);
  assert.throws(() => setBlockScale({}, { d: [100, 92] }), /needs "why"/);
});

test('scale in a change list is DECLARED, so the save accepts it (and still refuses an undeclared one)', () => {
  const before = page(); const after = structuredClone(before);
  const r = applyLayoutChanges(after, { sections: [{ n: 0, blocks: [{ id: 'divider', scale: { d: [100, 92], why: 'divider passes the lines' } }] }] });
  assert.equal(r.declared.length, 1);
  assert.match(pageSaveRefusal(before, after) ?? '', /HIDDEN STYLING: NOT SAVED.*block transform/, 'undeclared = refused (as before)');
  assert.equal(pageSaveRefusal(before, after, { reasons: { designs: r.declared } }), null, 'declared = saved');
});

test('layout-edit.mjs passes the declared Scale to the save and to the built record', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'layout-edit.mjs'), 'utf8');
  assert.match(src, /reasons, clientId,/);
  assert.match(src, /recordReasons\(clientId, urlId, \{ designs: reasons\.designs \}\)/);
});

// 14 Dec 2026 (alexmorgan Home stats divider): the 1px divider is a shape at Scale x 3% from its build. Only its
// height may change; the old tool refused every list ("between 50 and 150"), so the fix could never be saved.
test('scale: an axis given as null keeps the block\'s own value (the 3% divider gets only a new height)', () => {
  const pct = (x) => ({ unit: '%', value: x });
  const t = (x, off) => ({ offset: { x: { unit: 'px', value: off }, y: { unit: 'px', value: 0 } }, opacity: pct(100), origin: { x: pct(50), y: pct(50) }, rotation: { z: { unit: 'deg', value: 0 } }, scale: { x: pct(x), y: pct(100) }, skew: { x: { unit: 'deg', value: 0 }, y: { unit: 'deg', value: 0 } } });
  const v = { transforms: t(3, -3), breakpointOverrides: { system_mobile: { transforms: t(3, -22) } } };
  setBlockScale(v, { d: [null, 95], m: [null, 95], why: 'the divider passes the lines' });
  assert.equal(v.transforms.scale.x.value, 3);
  assert.equal(v.transforms.scale.y.value, 95);
  assert.equal(v.transforms.offset.x.value, -3, 'offset kept');
  assert.equal(v.breakpointOverrides.system_mobile.transforms.scale.x.value, 3);
  assert.equal(v.breakpointOverrides.system_mobile.transforms.scale.y.value, 95);
  assert.equal(v.breakpointOverrides.system_mobile.transforms.offset.x.value, -22, 'phone offset kept');
  assert.throws(() => setBlockScale({}, { d: [null, null], why: 'x' }), /between 50 and 150/);
  assert.throws(() => setBlockScale({}, { d: [3, 95], why: 'x' }), /between 50 and 150/, 'a new x outside 50-150 is still refused');
});

test('quick.mjs declares a Scale the same way (14 Dec report: its save refused a declared Scale)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(src, /declared = x\.declared \?\? \[\]/);
  assert.match(src, /reasons: saveReasons/);
  assert.doesNotMatch(src, /withSaveLock, reasons: job\.reasons \?\? \{\}, clientId/, 'the old save without the declared Scale');
});
