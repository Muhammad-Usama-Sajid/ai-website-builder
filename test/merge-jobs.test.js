// squarespace/merge-jobs.mjs (1 Dec 2026, owner: "make the tool faster"): jobs of one page are merged into ONE save,
// and the merged document equals the jobs applied one after another. The old quick-queue.sh saved every job alone.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { groupJobs, plan } from '../squarespace/merge-jobs.mjs';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';

const cell = (id, y) => ({ content: { value: { id: `aa_${id}`, definitionName: 'website.components.text', value: { html: `<p>${id}</p>` } } },
  layout: { desktop: { start: { x: 1, y }, end: { x: 10, y: y + 2 } }, mobile: { start: { x: 1, y }, end: { x: 8, y: y + 2 } } } });
const doc = () => ({ regions: [{ sections: [{ id: 'sec1abcdef', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: { rows: 40 }, desktop: { rows: 20 } } },
  gridContents: [cell('b1', 0), cell('b2', 4), cell('b3', 8)] } }] }] });
const job = (sec, extra = {}) => ({ page: 'new-home', compare: { design: 'D:/x/home.html', sections: [[2, 2]], widths: [1440, 390] }, changes: { sections: [{ n: 1, id: 'sec1', ...sec }] }, widths: [1440, 390], shots: [1440, 390], ...extra });

const A = job({ blocks: [{ id: 'b1', m: [2, 10, 1, 3] }, { id: 'b2', html: '<p>new</p>', value: { a: 1 } }] });
const B = job({ mobileRows: 30 });
const C = job({ remove: ['b3'], blocks: [{ id: 'b2', value: { b: 2 } }], add: [] });

test('three jobs of one page become ONE save (the old queue saved three)', () => {
  const g = groupJobs([A, B, C].map((j, i) => ({ file: `j${i}.json`, job: j })));
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].files, ['j0.json', 'j1.json', 'j2.json']);
});

test('the merged job gives the same page as the jobs one after another', () => {
  const seq = doc(); for (const j of [A, B, C]) applyLayoutChanges(seq, j.changes);
  const [g] = groupJobs([A, B, C].map((j, i) => ({ file: `j${i}.json`, job: j })));
  const one = doc(); applyLayoutChanges(one, g.job.changes);
  assert.deepEqual(one, seq);
  assert.equal(one.regions[0].sections[0].fluidEngineContext.gridSettings.breakpointSettings.mobile.rows, 30);
  assert.deepEqual(one.regions[0].sections[0].fluidEngineContext.gridContents[1].content.value.value, { html: '<p>new</p>', a: 1, b: 2 });
});

test('CSS jobs, other pages and changes to a removed block are never merged', () => {
  const css = { ...A, css: { add: 'x.css' } };
  const other = { ...B, page: 'about' };
  const late = job({ blocks: [{ id: 'b3', html: '<p>x</p>' }] }); // b3 is removed by C
  const g = groupJobs([A, css, B, other, C, late].map((j, i) => ({ file: `j${i}.json`, job: j })));
  assert.equal(g.length, 6); // nothing merged
  assert.ok(g[1].reasons[0].includes('CSS'));
  assert.ok(g[3].reasons[0].includes('another page'));
  assert.ok(g[5].reasons[0].includes('removes'));
});

test('plan writes the merged job and the list of its original files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-'));
  const files = [A, B].map((j, i) => { const f = path.join(dir, `p-s1-${'ab'[i]}.json`); fs.writeFileSync(f, JSON.stringify(j)); return f; });
  const r = plan(files, { dir: path.join(dir, 'out') });
  assert.equal(r.length, 1);
  assert.ok(r[0].run.includes(path.join(dir, 'out')));
  assert.deepEqual(fs.readFileSync(`${r[0].run}.files`, 'utf8').trim().split('\n'), files);
});

test('quick-queue.sh merges by default and keeps the old way only behind QUEUE_ONE_BY_ONE', () => {
  const sh = fs.readFileSync(new URL('../squarespace/quick-queue.sh', import.meta.url), 'utf8');
  assert.match(sh, /merge-jobs\.mjs/);
  assert.match(sh, /QUEUE_ONE_BY_ONE/);
  assert.match(sh, /\.files/); // a stopped merged save falls back to one by one
});

// 1 Dec 2026: "backgroundImageId": null (the section photo OFF, layout-changes.mjs) in a LATER job of the group must
// survive the merge; the old merge dropped every null, so the merged save kept the photo the second job took off.
test('a later job that takes the section photo off keeps that in the merged job', () => {
  const withPhoto = () => { const d = doc(); d.regions[0].sections[0].backgroundImageId = 'p1'; return d; };
  const D = job({ backgroundImageId: null });
  const seq = withPhoto(); for (const j of [A, D]) applyLayoutChanges(seq, j.changes);
  const [g] = groupJobs([A, D].map((j, i) => ({ file: `j${i}.json`, job: j })));
  const one = withPhoto(); applyLayoutChanges(one, g.job.changes);
  assert.equal('backgroundImageId' in one.regions[0].sections[0], false);
  assert.deepEqual(one, seq);
});
