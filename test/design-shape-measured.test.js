// THE DESIGN CHECK SEES SHAPES (5 Dec 2026, Wellness Joint & Tissue Health cards): the design drew a shape without
// Squarespace's own outer shape box, so the one look measure (quick-measure.mjs, the same in design, save and gate)
// did not know it as a shape: cards were "empty space" (phone-space faults between cards), and the box-edge room and
// card rules never ran on a design. Fails on the old design-from-layout.mjs (no sqs-shape-block-outer-container).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blockHtml } from '../scripts/design-from-layout.mjs';

const SITE = { site: 'https://example.invalid', images: {}, look: { css: [], code: {} }, units: {} };
const html = (b) => blockHtml('x1', { key: 'card', type: 'shape', radius: 12, d: [2, 10, 1, 5], m: [2, 10, 1, 5], at: 's1 card', ...b },
  { samples: { blocks: {} }, site: SITE, codeOf: () => '' });

test('a design shape carries the class the look measure knows a shape by', () => {
  const src = readFileSync(new URL('../squarespace/quick-measure.mjs', import.meta.url), 'utf8');
  const sel = src.match(/const isShape = !!fe\.querySelector\('([^']+)'\)/);
  assert.ok(sel, 'the measure still finds shapes by a selector');
  const classes = sel[1].split(',').map((x) => x.trim()).filter((x) => /^\.[\w-]+$/.test(x)).map((x) => x.slice(1));
  for (const b of [{ fill: 'white' }, { fill: 'none', stroke: { color: 'white', alpha: 0.5, w: 1 } }]) {
    const h = html(b);
    assert.ok(classes.some((c) => new RegExp(`class="${c}[" ]`).test(h)), `shape ${JSON.stringify(b)} is seen by the measure`);
    assert.match(h, /class="sqs-shape-block-outer-container" style="display:block;/, 'the outer box is shown (no script in a design)');
    assert.equal((h.match(/<div/g) || []).length, (h.match(/<\/div>/g) || []).length, 'balanced markup');
  }
});
