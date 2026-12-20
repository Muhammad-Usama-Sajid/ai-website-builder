// OWNER G2 (3 Dec 2026, added to work order 3 W3): "Every page save goes through the save check, including
// restore-page-data.mjs". Checked 3 Dec: restore-page-data.mjs saves a page through page-data-blocks.mjs saveDocument
// (which calls assertPageSave); its line 142 PUTs only a picture's focal point (/api/content-items), not page data.
// This guard keeps it so: every file of the tool that WRITES page data (/api/pages/by-collection-id) calls the save
// check right before each write. The only writes without it put back the page's own text from just before (a failed
// save rolled back: before.text / b1.text), which adds nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// files that READ page data but WRITE something else (checked 3 Dec 2026): the form's own fields and a picture's focal point
const OTHER_WRITES = { 'squarespace/form-fields.mjs': /url = `\/api\/rest\/forms\/\$\{formId\}`/, 'squarespace/focal-points.mjs': /api\(`\/api\/content-items\/\$\{id\}`, 'PUT'/ };
const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['node_modules', 'archive'].includes(e.name) ? [] : files(path.join(d, e.name))) : /\.(m?js)$/.test(e.name) ? [path.join(d, e.name)] : [])) : []);

test('G2: every page-data write of the tool runs the save check (assertPageSave) right before it', () => {
  const writers = []; const bad = [];
  for (const f of ['squarespace', 'scripts', 'server'].flatMap((d) => files(path.join(ROOT, d)))) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/pages\/by-collection-id/.test(src) || !/'PUT'/.test(src)) continue;
    const rel = path.relative(ROOT, f).replace(/\\/g, '/');
    if (OTHER_WRITES[rel]) { assert.match(src, OTHER_WRITES[rel], `${rel}: its write is not the one named here any more: look again`); continue; }
    writers.push(rel);
    const lines = src.split(/\r?\n/);
    lines.forEach((l, i) => {
      // a call that sends a page document: evaluate(pageDoc | call, { ... body ... }) or go({ url: docUrl, method: 'PUT' ... })
      if (!/evaluate\((pageDoc|call), \{[^}]*\bbody\b/.test(l) && !/go\(\{ url: docUrl, method: 'PUT'/.test(l)) return;
      if (/body: (before|b1)\.text/.test(l)) return; // the page's own text from just before (roll back)
      // the check before the write, in the same save step (page-data-blocks.mjs: the check, the backup, then up to 3 tries)
      const near = lines.slice(Math.max(0, i - 16), i + 1).join('\n');
      if (!/assertPageSave\(/.test(near)) bad.push(`${rel}:${i + 1}`);
    });
    if (!/assertPageSave|saveDocument\(/.test(src)) bad.push(`${rel}: writes page data and never runs the save check`);
  }
  assert.ok(writers.includes('squarespace/page-data-blocks.mjs'), 'the scan finds the page writers');
  assert.deepEqual(bad, []);
});

test('G2: restore-page-data.mjs restores a page only through saveDocument (the save check inside)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'restore-page-data.mjs'), 'utf8');
  assert.match(src, /const res = await saveDocument\(tab, o\.cid, \{/);
  const pdb = fs.readFileSync(path.join(ROOT, 'squarespace', 'page-data-blocks.mjs'), 'utf8');
  // W5 (4 Dec 2026): the job's own client goes into the check too (test/save-job-client.test.js)
  assert.match(pdb, /assertPageSave\(before\.text, doc, \{ site: siteOf\(tab\), clientId, reasons \}\)/);
  // its only other write is a picture's focal point (a library item), not page data
  const puts = src.split(/\r?\n/).filter((l) => /method: 'PUT'/.test(l));
  assert.equal(puts.length, 1);
  assert.match(src, /api\(`\/api\/content-items\/\$\{it\.id\}`, JSON\.stringify\(it\)\)/);
});
