// quick.mjs's TRY shows a block's VERTICAL ALIGNMENT (14 Dec 2026, a services hero job: texts centred inside compact
// cards). Before, "va" / "dva" were "not shown in the try": the try drew the texts at the top of their rows, so a good
// job showed false box-edge faults at the card top and was refused. Squarespace draws the alignment with its own grid
// CSS: ".fe-block-<id> .sqs-block { justify-content }" + ".sqs-block-alignment-wrapper { align-items }" (phone = the
// base rule, desktop inside min-width 768px). These tests fail on the old code (no trialAlignCss, no va / dva on touched,
// va / dva listed as unseen).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyLayoutChanges, trialAlignCss } from '../squarespace/layout-changes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const g = (id) => ({ content: { value: { id, value: { html: '<p>x</p>' } } }, layout: { desktop: { start: { x: 1, y: 1 }, end: { x: 5, y: 2 }, verticalAlignment: 'top' }, mobile: { start: { x: 1, y: 1 }, end: { x: 5, y: 2 }, verticalAlignment: 'top' } } });
const docOf = () => ({ regions: [{ sections: [{ id: 's1', fluidEngineContext: { id: 'fe1', gridSettings: { breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 12 } } }, gridContents: [g('yui_1_a'), g('yui_1_b')] } }] }] });

test('touched blocks carry their new vertical alignment (phone va, desktop dva)', () => {
  const doc = docOf();
  const r = applyLayoutChanges(doc, { sections: [{ n: 1, blocks: [{ id: 'a', d: [2, 6, 2, 4], dva: 'center', m: [2, 6, 2, 4], va: 'bottom' }, { id: 'b', d: [2, 6, 4, 5] }] }] });
  const a = r.touched.find((t) => t.id === 'yui_1_a'); const b = r.touched.find((t) => t.id === 'yui_1_b');
  assert.equal(a.dva, 'center'); assert.equal(a.va, 'bottom');
  assert.equal(b.dva, null); assert.equal(b.va, null);
  assert.equal(doc.regions[0].sections[0].fluidEngineContext.gridContents[0].layout.desktop.verticalAlignment, 'center');
});

test('trialAlignCss writes the same rules Squarespace draws, phone base + desktop media', () => {
  const css = trialAlignCss({ id: 'yui_3_17_2_1_9_939384', va: 'bottom', dva: 'center' });
  assert.match(css, /@media screen and \(max-width: 767px\) \{ \.fe-block-yui_3_17_2_1_9_939384 \.sqs-block \{ justify-content: flex-end !important; \}/);
  assert.match(css, /max-width: 767px\) \{[^\n]*\.sqs-block-alignment-wrapper \{ align-items: flex-end !important; \}/);
  assert.match(css, /@media screen and \(min-width: 768px\) \{ \.fe-block-yui_3_17_2_1_9_939384 \.sqs-block \{ justify-content: center !important; \}/);
  assert.equal(trialAlignCss({ id: 'x' }), '');
  assert.match(trialAlignCss({ id: 'x', va: 'top' }), /flex-start/);
  assert.equal(trialAlignCss({ id: 'x', dva: 'middle' }).includes('justify-content: center'), true);
  assert.throws(() => trialAlignCss({ id: 'x', va: 'side' }));
});

test('quick.mjs uses it in the try and no longer lists va / dva as "not shown in the try"', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace/quick.mjs'), 'utf8');
  assert.match(src, /alignCss: trialAlignCss\(t\)/);
  assert.match(src, /if \(t\.alignCss\) places \+= t\.alignCss;/);
  assert.match(src, /\['id', 'html', 'd', 'm', 'mvis', 'va', 'dva'\]/);
});
