// A section's ROW GAP set by a quick.mjs job (1 Dec 2026, Wellness Regenerative Medicine review: the phone cards had
// 11px gaps (the design 18px) and were 8-9px taller: with the 11px gap no row count fits the design). layout-changes
// "rowGap": N sets gridSettings.rowGap (both devices); merge-jobs keeps it when jobs are merged (the old merge left a
// job with an unknown key alone, and the old layout-changes ignored it).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
import { groupJobs, soloReason } from '../squarespace/merge-jobs.mjs';

const doc = () => ({ regions: [{ sections: [{ id: 'sec1abcdef', styles: {}, fluidEngineContext: {
  gridSettings: { rowGap: { unit: 'px', value: 11 }, columnGap: { unit: 'px', value: 24 }, breakpointSettings: { mobile: { rows: 40 }, desktop: { rows: 20 } } }, gridContents: [] } }] }] });

test('layout-changes sets the section row gap in px and keeps the other grid settings', () => {
  const d = doc(); applyLayoutChanges(d, { sections: [{ n: 1, rowGap: 13 }] });
  const gs = d.regions[0].sections[0].fluidEngineContext.gridSettings;
  assert.deepEqual(gs.rowGap, { unit: 'px', value: 13 });
  assert.equal(gs.columnGap.value, 24);
});

test('merge-jobs merges a job with rowGap and keeps the gap', () => {
  const j = (sec) => ({ page: 'p', changes: { sections: [sec] } });
  const a = j({ n: 1, id: 'sec1', rowGap: 13, blocks: [] }); const b = j({ n: 1, id: 'sec1', desktopRows: 23 });
  assert.equal(soloReason(a), null);
  const [g] = groupJobs([a, b].map((x, i) => ({ file: `j${i}.json`, job: x })));
  const merged = g.job ?? g.merged ?? g;
  const s = (merged.changes ?? merged.job?.changes).sections[0];
  assert.equal(s.rowGap, 13); assert.equal(s.desktopRows, 23);
});
