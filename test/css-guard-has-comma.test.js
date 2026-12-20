// CSS GUARD: a scoped page part whose selector holds a comma INSIDE :has() is scoped (3 Dec 2026, Wellness Research
// s2 card photos: "section[data-section-id=x] .fe-block:has(img[src*=a],img[data-src*=a])" was refused).
import test from 'node:test';
import assert from 'node:assert';
const lib = process.env.CSS_GUARD_LIB ?? '../squarespace/recipes/native-component-css.mjs';
test('a comma inside :has() does not split the selector', async () => {
  const { unscopedSelectors } = await import(lib);
  const css = 'section[data-section-id="abc"] .fe-block:has(img[src*="re-go-"],img[data-src*="re-go-"]){pointer-events:none}';
  assert.deepStrictEqual(unscopedSelectors(css, 'page photo treatments'), []);
});
test('a real unscoped selector in a list is still found', async () => {
  const { unscopedSelectors } = await import(lib);
  const css = 'section[data-section-id="abc"] .x, .fe-block:has(img[src*="a"],img[data-src*="a"]) img{opacity:1}';
  assert.deepStrictEqual(unscopedSelectors(css, 'page photo treatments').length, 1);
});
