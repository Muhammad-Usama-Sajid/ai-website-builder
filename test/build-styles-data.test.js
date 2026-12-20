// squarespace/build-design.js: the base build sets Site Styles by PAGE DATA (site-styles-data.mjs applySiteStyles,
// from foundation.json), not with the editor's Colors / Fonts panels (1 Dec 2026, Stacy Doula Services: the old
// editor step stopped the Home build with "opening Colors: Timeout 8000ms exceeded" although the styles were
// already set by data). The editor step stays only for an old card without foundation.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../squarespace/build-design.js', import.meta.url), 'utf8');

test('build-design imports the page-data site styles writer', () => {
  assert.match(src, /import \{ applySiteStyles \} from '\.\/site-styles-data\.mjs'/);
});

test('with foundation.json the page-data branch comes BEFORE the editor palette step', () => {
  const data = src.indexOf("readJson(path.join(CLIENT, 'foundation.json'))) {");
  const editor = src.indexOf('await setPalette(page, colours)');
  assert.ok(data > 0, 'the page-data branch is missing (old code: the editor Colors panel only)');
  assert.ok(editor > data, 'the editor palette step must be only the fallback after the page-data branch');
  assert.match(src.slice(data, editor), /applySiteStyles\(PRACTICE, values/);
});
