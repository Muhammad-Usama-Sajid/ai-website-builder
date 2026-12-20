// recipes/section-photo.mjs (30 Nov 2026): a section background counts only when the PAGE DATA has its picture id
// (update-design logged "uploaded" for heroes whose saved page had no background). Plain code only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
delete process.env.SQSP_SITE_URL;
const { backgroundOf } = await import('../squarespace/recipes/section-photo.mjs');
test('the background id is read from the right grid section', () => {
  const sec = (id, bg) => ({ id, ...(bg ? { backgroundImageId: bg } : {}), fluidEngineContext: { gridContents: [] } });
  const doc = { regions: [{ sections: [sec('a', null), { id: 'not-grid' }, sec('b', 'img123')] }] };
  assert.equal(backgroundOf(doc, 1), null);
  assert.equal(backgroundOf(doc, 2), 'img123');
  assert.equal(backgroundOf(doc, 3), null);
});
