// PAGE CSS SCOPED TO ITS PAGE (owner, 11 Dec 2026, Root & Rise): the build's rules were scoped by section id only and also
// hit the old page (a rebuild keeps the section ids, a page copy too, and the site's Custom CSS stays when a page is put
// back). Every selector naming a section or a block now starts with the page's own body id, #collection-<id>.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scopeToPage } from '../squarespace/build-from-layout.mjs';
import { cssFaultKeys } from '../squarespace/code-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('every section / block selector gets the page id, in media rules and selector lists too', () => {
  const css = '/* p > gradients (block list) */\nsection[data-section-id="a"] .section-background { background-image: linear-gradient(180deg, #FFF 0%, #000 100%) }\nsection[data-section-id="a"] .y,\nsection[data-section-id="b"] .z { opacity: 1 }\n@media (max-width: 767px) {\n  section[data-section-id="a"] .x { opacity: 1 }\n}\n.fe-block-123 .sqs-block-content{position:relative}';
  const out = scopeToPage(css, 'C1');
  const sels = out.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+(?=\{)/g).flatMap((x) => x.split(',')).map((x) => x.trim()).filter((x) => x && !x.startsWith('@'));
  assert.equal(sels.length, 5); assert.ok(sels.every((x) => x.startsWith('#collection-C1 ')), sels.join(' | '));
  assert.equal(scopeToPage(css, null), css, 'no page id: unchanged');
  assert.equal(cssFaultKeys(out).faults.size, cssFaultKeys(css).faults.size, 'the save check judges it the same');
});

test('the build scopes both page CSS parts with the page id', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  assert.ok(src.includes('scopeToPage(gradientPart(r.x, allIds,') && src.includes("'utf8') }), doc._cid);"), 'the page part');
  assert.match(src, /scopeToPage\(shapeGradientPart\(r\.x, gs\(docNow\), page\), docNow\._cid\)/);
});
