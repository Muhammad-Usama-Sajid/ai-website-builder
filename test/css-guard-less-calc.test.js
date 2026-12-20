// CSS GUARD: the site Custom CSS is LESS; calc() with MIXED units is worked out at save time (3 Dec 2026, Wellness
// Healthy Aging: "width:calc(100vw - 92px)" became 8vw and the s3 phone button was 60px wide). The guard refuses it.
import test from 'node:test';
import assert from 'node:assert';
const lib = process.env.CSS_GUARD_LIB ?? '../squarespace/recipes/native-component-css.mjs';
const parts = (t) => [{ heading: t.split('\n')[0].replace(/^\/\* | \*\/$/g, ''), text: t }];
test('a page part with calc(100vw - 92px) is refused', async () => {
  const { cssAddCheck } = await import(lib);
  const css = '/* New Page > section gradients like the design (3 Dec 2026: a page part may not restyle buttons, so a ::after shade) */\n@media (max-width:767px){section[data-section-id="abc"] .section-background::after{width:calc(100vw - 92px) !important}}';
  const r = cssAddCheck(css, { cssParts: parts });
  assert.strictEqual(r.ok, false);
  assert.match(r.parts[0].why, /LESS/);
});
test('one unit, or an escaped calc, passes', async () => {
  const { cssAddCheck, lessCalcs } = await import(lib);
  const css = '/* New Page > section gradients like the design (3 Dec 2026: a page part may not restyle buttons, so a ::after shade) */\n@media (max-width:767px){section[data-section-id="abc"] .section-background::after{width:76.41vw !important;top:calc(-1 * 20px);left:~"calc(100vw - 9px)"}}';
  assert.deepStrictEqual(lessCalcs(css), []);
  assert.strictEqual(cssAddCheck(css, { cssParts: parts }).ok, true);
});
