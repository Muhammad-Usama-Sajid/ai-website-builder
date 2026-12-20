// Wellness Root & Rise, 11 Dec 2026: the list check, the look rounds and done accepted the list variant CSS; the build
// saved the sections, then the Custom CSS save refused the variant (a text size / font is never a standing permission,
// owner 8 Dec 2026, also not in a native component part) and the page was put back by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { variantSaveFaults } from '../scripts/layout-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the list check judges a list variant with the save\'s own CSS check, before any save', () => {
  const looks = 'SECTION .list-item { background: #FFFFFF; border-radius: 18px; }\nSECTION .list-item-media { width: 88px !important; }';
  assert.deepEqual(variantSaveFaults(looks, 'pg', 5, 's5'), [], 'card looks only: the save takes it');
  const sized = `${looks}\nSECTION .list-item-content__title { font-size: 33px !important; }`;
  const f = variantSaveFaults(sized, 'pg', 5, 's5');
  assert.ok(f.length > 0); assert.match(f[0], /^s5 variant: the CSS save would refuse it \(HIDDEN STYLING; a text size or font comes from the list's own title \/ body style/);
  assert.ok(variantSaveFaults('SECTION .list-item-content__title { font-family: Georgia; }', 'pg', 5, 's5').length > 0, 'a font too');
});

test('a build that fails after its section step puts the page back by itself (restore-page-data.mjs, the step\'s backup)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  assert.match(src, /if \(res\.saved && res\.backup\) stepOneBackup = res\.backup;/);
  const put = src.indexOf("if (!/page saved/.test(out) && stepOneBackup)"); const thr = src.indexOf("if (!/page saved/.test(out)) throw new Error(`the save queue did not save the page");
  assert.ok(put > 0 && thr > put, 'put back before the failure is thrown');
  assert.match(src.slice(put, thr), /'squarespace\/restore-page-data\.mjs', 'restore', SITE, page, stepOneBackup, '--write'/);
});
