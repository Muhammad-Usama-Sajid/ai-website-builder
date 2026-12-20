// The conversion prompt carries the patterns that went wrong on Harbor Health (30 Nov 2026): image cards, gradient
// bands, one accordion only, no gap strips, small breadcrumbs, glass cards. The old prompt had none of them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
test('the converter is told the 30 Nov patterns', () => {
  const src = fs.readFileSync(new URL('../server/design/from-free.js', import.meta.url), 'utf8');
  for (const w of ['IMAGE CARD', 'OWN background is a CSS gradient', 'ONE accordion block only', 'NO "gap strip" shapes', 'A breadcrumb is ONE small paragraph', 'OUTLINED glass']) assert.ok(src.includes(w), `missing: ${w}`);
});

// CHANGED in phase 3 (3 Dec 2026, no code by design): the converter's plan has no code blocks any more (dropCodeBlocks),
// so the gradient-band fix of 30 Nov is gone with them; the gap strip fix stays.
test('after a conversion: code blocks are taken out, gap strip shapes beside cards go (Lumo, 30 Nov)', async () => {
  const { fixPlanPatterns, dropCodeBlocks } = await import('../server/design/from-free.js');
  const plan = { pages: [{ slug: '/menu', sections: [{ blocks: [
    { type: 'code', component: 'html', col: [1, 27], row: [1, 23], html: '<div class="matcha-bg"><style>.matcha-bg{position:absolute;inset:0;background:linear-gradient(#EEF2DC,#FBF1DC)}</style></div>' },
    { type: 'shape', col: [11, 15], row: [4, 19] },
    { type: 'shape', col: [15, 16], row: [4, 19] },
    { type: 'shape', col: [3, 25], row: [20, 21] },
  ] }] }] };
  const changes = [...dropCodeBlocks(plan), ...fixPlanPatterns(plan)];
  const b = plan.pages[0].sections[0].blocks;
  assert.ok(!b.some((x) => x.type === 'code'), 'no code block by design');
  assert.equal(b.length, 2, 'gap strip not removed');
  assert.ok(b.some((x) => x.col[0] === 3 && x.col[1] === 25), 'a 1-row rule must stay');
  assert.equal(changes.length, 2);
});
