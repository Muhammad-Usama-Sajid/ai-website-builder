// form-block-data.mjs copyProblems (3 Dec 2026, tool fix phase 8): a form copied with POST /api/rest/forms/copy/<id>
// has no storage, and Squarespace then shows NO form on the live page (zz-quillmoor-v2 / zz-phase8-hard: an empty box).
// The old copy step printed "NEW FORM ID" for such a copy; now it says the copy is not usable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { copyProblems } from '../squarespace/form-block-data.mjs';

const field = (t) => JSON.stringify({ id: `text-${t}`, type: 'text', title: t });
const source = { id: 'a', fields: ['Name', 'Phone'].map(field), connectedBackends: [{ backendType: 3, backendId: 'owner@example.com', connected: true }] };

test('a copy without storage is not usable (the measured case of 3 Dec 2026)', () => {
  const copy = { id: 'b', fields: source.fields, connectedBackends: [] };
  assert.equal(copyProblems(source, copy).length, 1);
  assert.match(copyProblems(source, copy)[0], /no storage/);
});

test('a copy with storage and the same fields is usable', () => {
  assert.deepEqual(copyProblems(source, { ...source, id: 'c' }), []);
});

test('the copy step no longer prints NEW FORM ID without the check', () => {
  const src = fs.readFileSync(new URL('../squarespace/form-block-data.mjs', import.meta.url), 'utf8');
  assert.match(src, /copyProblems\(JSON\.parse\(src\.text\), JSON\.parse\(b\.text\)\)/);
  assert.match(src, /COPY NOT USABLE/);
});
