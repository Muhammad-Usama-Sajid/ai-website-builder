// 15 Dec 2026 (Miss Coincidence Home build, the save try): a new button the try cannot draw is HELD over its whole grid
// cells (quick.mjs holds, data-quick-embed). A left-aligned card button placed to the card's last column then "touched"
// the card edge ("(media) 0px from its box's edge") and the try refused a good save, though the real button is ~200px
// narrow. Now the try marks a held button (data-quick-hold="button") and drops ITS "in <card>" box-edge items from the
// try only (layout-changes.mjs withoutHeldButtonEdges); the measure (locked check set v11) is unchanged and the live check
// after the save measures the real button. Fails on the old code (no withoutHeldButtonEdges, no mark).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withoutHeldButtonEdges, heldFitButton } from '../squarespace/layout-changes.mjs';

test('the try: a held button\'s box-edge room item is dropped; others stay', () => {
  const faults = [
    { type: 'box-edge', ids: 'quick-trial-hold-51 in quick-trial-hold-48', px: 0 },
    { type: 'box-edge', ids: 'quick-trial-hold-23 on quick-trial-hold-22', px: 24 },
    { type: 'box-edge', ids: 'quick-trial-hold-9 in quick-trial-hold-8', px: 0 },
    { type: 'phone-space', ids: 'quick-trial-hold-51', px: 200 },
  ];
  const kept = withoutHeldButtonEdges(faults, new Set(['quick-trial-hold-51', 'quick-trial-hold-23']));
  assert.deepEqual(kept.map((f) => f.ids), ['quick-trial-hold-23 on quick-trial-hold-22', 'quick-trial-hold-9 in quick-trial-hold-8', 'quick-trial-hold-51']);
  assert.deepEqual(withoutHeldButtonEdges(faults, new Set()), faults);
});

test('the try marks held buttons and uses the filter; the locked measure has no such skip', () => {
  const q = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(q, /h\.type === 'button'\) el\.setAttribute\('data-quick-hold', 'button'\)/);
  assert.match(q, /withoutHeldButtonEdges\(res\[w\]\.faults, held, fitHeld\)/);
  assert.match(q, /h\.type === 'button' && h\.fit\) el\.setAttribute\('data-quick-fit', '1'\)/);
  assert.doesNotMatch(fs.readFileSync(new URL('../squarespace/quick-measure.mjs', import.meta.url), 'utf8'), /data-quick-hold/);
});

// 19 Dec 2026 (samleedesign Book, the first build): a centred FIT button spans its card's columns; the card's offset gold
// frame is moved 12px (phone 8px), so the button held over its WHOLE cells "sat across" the frame's edge (68px at 1440)
// and the try refused the build. A held Fit button's "on <box>" items are dropped from the try too; a FILLED held button
// keeps them (its real box is its cells). Fails on the old code (no heldFitButton, no third argument).
test('the try: a held FIT button does not sit across a box edge; a filled one still does', () => {
  const fitBtn = { type: 'button', value: { buttonAlignment: 'center', containerStyles: { stretchedToFill: false } } };
  const fillBtn = { type: 'button', value: { containerStyles: { stretchedToFill: true } } };
  const phoneFill = { type: 'button', value: { containerStyles: { stretchedToFill: false }, breakpointOverrides: { system_mobile: { containerStyles: { stretchedToFill: true } } } } };
  assert.equal(heldFitButton(fitBtn), true);
  assert.equal(heldFitButton(fillBtn), false);
  assert.equal(heldFitButton(phoneFill), false);
  assert.equal(heldFitButton({ type: 'shape', value: { containerStyles: { stretchedToFill: false } } }), false);
  const faults = [
    { type: 'box-edge', ids: 'quick-trial-hold-18 on quick-trial-hold-13', px: 68 },
    { type: 'box-edge', ids: 'quick-trial-hold-30 on quick-trial-hold-13', px: 20 },
    { type: 'box-edge', ids: 'quick-trial-hold-15 on quick-trial-hold-13', px: 10 },
  ];
  const held = new Set(['quick-trial-hold-18', 'quick-trial-hold-30']);
  const kept = withoutHeldButtonEdges(faults, held, new Set(['quick-trial-hold-18']));
  assert.deepEqual(kept.map((f) => f.ids), ['quick-trial-hold-30 on quick-trial-hold-13', 'quick-trial-hold-15 on quick-trial-hold-13']);
});

test('the try holds: a Fit button is marked fit, a filled one is not (layout-changes.mjs trialExtras)', () => {
  const src = fs.readFileSync(new URL('../squarespace/layout-changes.mjs', import.meta.url), 'utf8');
  assert.match(src, /\.\.\.\(heldFitButton\(a\) \? \{ fit: true \} : \{\}\)/);
});
