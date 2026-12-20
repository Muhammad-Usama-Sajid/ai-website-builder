// recipes/tidy-cards.mjs (30 Nov 2026): gap strips and icon squares go, light-coloured text cards turn white.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tidyChanges } from '../squarespace/recipes/tidy-cards.mjs';
const L = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const pal = (c, a = 1) => ({ backgroundColor: { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: c, alphaModifier: a } } });
const g = (id, k, d, v = {}) => ({ content: { value: { id: `yui_${id}`, definitionName: `website.components.${k}`, value: v } }, layout: { desktop: L(...d) } });
test('strips, icon squares and light cards', async () => {
  const doc = { regions: [{ sections: [{ id: 'abcdef1234567890', styles: { sectionTheme: 'light' }, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 20 }, mobile: { rows: 30 } } }, gridContents: [
    g('card', 'shape', [2, 10, 8, 20], pal('lightAccent')), g('txt', 'html', [3, 9, 10, 14], { html: '<p>x</p>' }),
    g('strip', 'shape', [9, 10, 8, 20], pal('lightAccent')), g('sq', 'shape', [3, 4, 8, 10], pal('lightAccent')), g('ic', 'code', [3, 5, 8, 10], { html: '<div></div>' }),
    g('photo', 'shape', [12, 20, 8, 20], pal('white', 0)) ] } }] }] };
  const { sections, css, heading } = tidyChanges(doc, { closing: 1, page: 'x' });
  const s = sections[0];
  assert.deepEqual(s.remove.sort(), ['sq', 'strip']);
  assert.deepEqual(s.blocks.map((b) => b.id), ['card']);
  // CHANGED in phase 3 (3 Dec 2026, no code by design): the closing gradient is ONE page CSS part, not a code block
  assert.equal(s.add, undefined, 'old way: a full-width code block was added');
  assert.equal(heading, 'New x > section gradients');
  assert.match(css, /section\[data-section-id="abcdef1234567890"\] \.section-background::after/);
  const { pageCssFaults } = await import('../squarespace/code-rules.mjs');
  assert.deepEqual(pageCssFaults(css), [], 'only gradient / overlay properties: allowed page CSS');
});
