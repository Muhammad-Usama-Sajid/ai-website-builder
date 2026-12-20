// THE FREE-DESIGN PATH IS PROTECTED (owner, 6 Dec 2026, work order 5 CHANGE step 1: "free design comes back ... do NOT
// archive anything used by the free HTML design step ... If any of it is archived already, list it and bring it back,
// with tests"). Cleanup C1 batch 2 had archived attach-design-photos.mjs, batch 1 design-measure.mjs and side-by-side.py
// (stubs that stop); C1's later batches would have archived convert-card.sh, mockup-compare and space-compare.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FREE_DESIGN_PATH, PROTECTED_ROOTS } from '../scripts/usage-map.mjs';
import { attachDesignPhotos } from '../scripts/attach-design-photos.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('every file of the free-design path is real code (not an archive stub) and a protected root of the usage map', () => {
  for (const f of ['scripts/attach-design-photos.mjs', 'squarespace/design-measure.mjs', 'squarespace/side-by-side.py',
    'squarespace/convert-card.sh', 'scripts/mockup-compare.mjs', 'squarespace/space-compare.mjs', 'scripts/free-design-build.mjs',
    'server/design/from-free.js']) assert.ok(FREE_DESIGN_PATH.includes(f), `${f} in FREE_DESIGN_PATH`);
  for (const f of FREE_DESIGN_PATH) {
    const p = path.join(ROOT, f);
    assert.ok(fs.existsSync(p), `${f} exists`);
    assert.doesNotMatch(fs.readFileSync(p, 'utf8'), /archived: bring it back from archive/, `${f} is not a stub`);
    assert.ok(PROTECTED_ROOTS.includes(f), `${f} is protected`);
  }
});

test('the free design photos are attached to the card by the name the pages use, once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'free-photos-'));
  fs.mkdirSync(path.join(dir, 'design', 'img'), { recursive: true });
  for (const n of ['hero.jpg', 'team.png', 'notes.txt']) fs.writeFileSync(path.join(dir, 'design', 'img', n), n);
  fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify({ id: 'c1', attachments: [{ kind: 'file', name: 'TEAM.png' }] }));
  let i = 0;
  const r = attachDesignPhotos(dir, { now: new Date('2026-12-06T10:00:00Z'), makeId: () => `a${++i}` });
  assert.deepEqual(r, { added: 1, total: 2 }, 'team.png is there already (any case), notes.txt is no photo');
  const job = JSON.parse(fs.readFileSync(path.join(dir, 'job.json'), 'utf8'));
  assert.deepEqual(job.attachments[1], { id: 'a1', kind: 'file', name: 'hero.jpg', type: 'image/jpeg', size: 8, stored: 'a1-hero.jpg', addedAt: '2026-12-06T10:00:00.000Z' });
  assert.deepEqual(job.cover, { attachmentId: 'a1' });
  assert.equal(fs.readFileSync(path.join(dir, 'files', 'a1-hero.jpg'), 'utf8'), 'hero.jpg');
  assert.deepEqual(attachDesignPhotos(dir).added, 0, 'a second run adds nothing');
});
