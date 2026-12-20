// Wellness Root & Rise build 6 (11 Dec 2026), two CSS faults:
// (a) the site's CSS compiler (LESS) worked "flex: 0 1 calc((100% - 44px) * 0.3333)" out itself (~18.7%, 5 cards in one
//     row) and the CSS guard let it through; (b) a rebuild in place keeps the section ids, so the old page's parts
//     ("... -v2 > gradients", "native component: list - ...-v2 s6") still hit the new page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lessCalcSafe, lessSafeCss, mixedCalc } from '../squarespace/layout-list.mjs';
import { cssSaveRefusal } from '../squarespace/code-rules.mjs';
import { removePartsNaming } from '../squarespace/css-parts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('(a) a calc() with mixed units is escaped for the site compiler; one unit or an escaped one stays', () => {
  assert.equal(lessCalcSafe('a { flex: 0 1 calc((100% - 44px) * 0.3333); }'), 'a { flex: 0 1 ~"calc((100% - 44px) * 0.3333)"; }');
  assert.equal(lessCalcSafe('a { width: calc(100% - 20%); }'), 'a { width: calc(100% - 20%); }');
  assert.equal(lessCalcSafe('a { width: ~"calc(100% - 4px)"; }'), 'a { width: ~"calc(100% - 4px)"; }');
  assert.equal(mixedCalc('calc(2 * 3px)'), false); assert.equal(mixedCalc('calc(100vw - 2rem)'), true);
  assert.match(lessSafeCss('a { flex: 0 1 calc((100% - 44px) * 0.3333); }'), /~"calc\(/, 'the tool\'s own LESS-safe step does it');
});

test('(a) the CSS save check refuses a new unescaped mixed calc(); an escaped one and an old one already live pass', () => {
  const bad = 'a { flex: 0 1 calc((100% - 44px) * 0.3333); }';
  assert.match(cssSaveRefusal('', bad), /^CSS NOT SAVED - 1 calc\(\) with mixed units/);
  assert.equal(cssSaveRefusal('', lessCalcSafe(bad)), null);
  assert.equal(cssSaveRefusal(bad, bad), null, 'already on the site: not judged again');
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  assert.ok(src.includes("grad ? lessSafeCss(grad) : ''"), 'the build makes its page parts compiler-safe too');
});

test('(b) a rebuild in place removes every older part naming only this page\'s sections; a shared part stays', () => {
  const css = ['/* site > buttons */', '.sqs-button-element--primary { color: red }',
    '/* page-v2 > gradients (block list) */', 'section[data-section-id="s1"] .section-background { background-image: none }',
    '/* native component: list - page-v2 s6 */', 'section[data-section-id="s6"] .list-item { padding: 0 }',
    '/* two pages > shared */', 'section[data-section-id="s1"] .x, section[data-section-id="other"] .x { opacity: 1 }'].join('\n');
  const r = removePartsNaming(css, ['s1', 's6']);
  assert.deepEqual(r.removed.map((p) => p.heading), ['page-v2 > gradients (block list)', 'native component: list - page-v2 s6']);
  assert.deepEqual(r.shared.map((p) => p.heading), ['two pages > shared']);
  assert.match(r.css, /site > buttons/); assert.match(r.css, /two pages > shared/); assert.doesNotMatch(r.css, /page-v2/);
  const b = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  assert.match(b, /if \(!changeOnly && step !== 'copies' && !cleanOnly && allIds\.length\) css = \{ \.\.\.\(css \?\? \{\}\), replaceSections: allIds \};/);
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(q, /removePartsNaming\(cssNew, job\.css\.replaceSections\)/); assert.match(q, /autoReplace\.push\(partHeadingRx\(p\.heading\)\)/);
});
