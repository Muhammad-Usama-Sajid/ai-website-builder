// Owner 8 Dec 2026 (tool consolidation item 26): "The gate's design reference = the LATEST approved design per page, never
// an older version." Before, the gate took free-design-<page>.html (the oldest version), and a list drawing could
// overwrite an approved design under the same name (seen 8 Dec 06:15).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { originalDesignFile, designChoice } from '../scripts/design-vs-built.mjs';
import { drawingPath, drawingOf, pageDesignFile, assertNotApproved } from '../squarespace/design-file.mjs';

const DRAWING = '<html><head><meta name="layout-list" content="x"></head></html>';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'latest-design-'));
const put = (f, h, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, h); if (t) fs.utimesSync(f, t, t); };

test('the gate takes the HIGHEST real design of the page, never an older one, and a real design before a drawing', () => {
  const d = tmp();
  put(path.join(d, 'free-design-about.html'), '<html>about v1</html>');
  put(path.join(d, 'free-design-about-v2.html'), '<html>about v2</html>');
  put(path.join(d, 'free-design-about-v3.html'), DRAWING); // the v3 list drawing is not a design
  for (const p of ['about', 'about-v2', 'about-v3']) assert.equal(path.basename(originalDesignFile(d, p)), 'free-design-about-v2.html', p);
  assert.equal(originalDesignFile(d, 'contact'), null);
});

test('APPROVED DESIGNS ARE READ-ONLY (owner 8 Dec 2026): the drawing has its own name; the approved file never changes', () => {
  const d = tmp(); const f = path.join(d, 'free-design-home.html');
  put(f, '<html>approved home</html>'); const before = fs.readFileSync(f); const t0 = fs.statSync(f).mtimeMs;
  assert.equal(path.basename(drawingPath(d, 'home')), 'drawing-home.html');
  assert.throws(() => assertNotApproved(f), /APPROVED DESIGN IS READ-ONLY/);
  assert.equal(assertNotApproved(drawingPath(d, 'home')), drawingPath(d, 'home'), 'no drawing yet: free to write');
  assert.equal(drawingOf(d, 'home'), null); assert.equal(pageDesignFile(d, 'home'), f);
  put(drawingPath(d, 'home'), DRAWING);
  assert.equal(drawingOf(d, 'home'), drawingPath(d, 'home')); assert.equal(pageDesignFile(d, 'home'), drawingPath(d, 'home'));
  assert.equal(assertNotApproved(drawingPath(d, 'home')), drawingPath(d, 'home'), 'a drawing may be drawn again');
  // the approved design is still the gate's original, unchanged, and nothing was made in design/approved/
  assert.equal(originalDesignFile(d, 'home'), f);
  assert.ok(fs.readFileSync(f).equals(before)); assert.equal(fs.statSync(f).mtimeMs, t0);
  assert.equal(fs.existsSync(path.join(d, 'approved')), false);
  // an OLDER page: its drawing under the old name is still found (read only)
  const d2 = tmp(); put(path.join(d2, 'free-design-old.html'), DRAWING); assert.equal(path.basename(drawingOf(d2, 'old')), 'free-design-old.html');
});

test('no tool code writes, moves or deletes in design/approved/ or keeps the old move (approved designs are read-only)', () => {
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const READ_ONLY = new Set(['scripts/design-vs-built.mjs', 'scripts/site-kit.mjs']);
  const hits = [];
  for (const dir of ['scripts', 'squarespace', 'server']) for (const n of fs.readdirSync(path.join(ROOT, dir))) {
    if (!/\.(mjs|js)$/.test(n)) continue; const rel = `${dir}/${n}`; const src = fs.readFileSync(path.join(ROOT, dir, n), 'utf8');
    if (/keepApprovedDesign/.test(src)) hits.push(`${rel}: keepApprovedDesign`);
    if (/path\.join\([^)]*'approved'/.test(src) && !READ_ONLY.has(rel)) hits.push(`${rel}: a path into design/approved/`);
  }
  assert.deepEqual(hits, []);
});

test('a site designed as grid pages (every design is a list drawing): the drawing of the LATEST version', () => {
  const d = tmp();
  put(path.join(d, 'free-design-joint.html'), DRAWING, new Date('2026-12-08T06:15:00Z')); // an older copy under the base name
  put(path.join(d, 'free-design-joint-v2.html'), DRAWING);
  put(path.join(d, 'free-design-joint-v3.html'), DRAWING, new Date('2026-12-08T05:09:00Z'));
  for (const p of ['joint', 'joint-v2', 'joint-v3']) assert.equal(path.basename(originalDesignFile(d, p)), 'free-design-joint-v3.html', p);
});

test('the owner\'s pick in site.json "approvedDesign" wins; a newer drawing next to a real design is named', () => {
  const d = tmp();
  put(path.join(d, 'free-design-home.html'), '<html>approved home</html>');
  put(path.join(d, 'free-design-home-v3.html'), DRAWING);
  const c = designChoice(d, 'home-v3');
  assert.equal(path.basename(c.file), 'free-design-home.html', 'a real design before a drawing');
  assert.equal(path.basename(c.newerDrawing), 'free-design-home-v3.html');
  put(path.join(d, 'layout', 'site.json'), JSON.stringify({ approvedDesign: { home: 'free-design-home-v3.html' } }));
  assert.equal(path.basename(originalDesignFile(d, 'home-v3')), 'free-design-home-v3.html');
  put(path.join(d, 'layout', 'site.json'), JSON.stringify({ approvedDesign: { home: 'free-design-home-v9.html' } }));
  assert.equal(designChoice(d, 'home').file, null, 'a pick that is not there is never replaced by a guess');
});

test('the same version in two places: the newer file wins', () => {
  const d = tmp();
  put(path.join(d, 'free-design-home.html'), '<html>old</html>', new Date('2026-12-01'));
  put(path.join(d, 'approved', 'free-design-home.html'), '<html>newer</html>', new Date('2026-12-07'));
  assert.equal(path.relative(d, originalDesignFile(d, 'home')).replace(/\\/g, '/'), 'approved/free-design-home.html');
});
