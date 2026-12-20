// THE EMPTY PAGE WITH NO SECTION REGION (15 Dec 2026, practice site): /zz-empty-shell answered {"regions": []}. The
// builder read it through the page-shape check (G4), which called it a changed data shape and put EVERY site on hold,
// with the wrong page in the message ("zz-steps-row"). Now that read REFUSES this one build with the fix, and the
// shape stop names the page it really read. Fails on the old code (no shellRegionProblem; where: `${page}`).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shellRegionProblem, emptyShellProblem } from '../squarespace/page-rules.mjs';

test('an empty page with no region is a plain refusal for that build (not a stop of every site)', () => {
  const t = shellRegionProblem({ regions: [] }, 'zz-empty-shell');
  assert.match(t, /^REFUSED: the empty page \/zz-empty-shell .*no section region/);
  assert.match(t, /not a normal page \(e.g. a course page\) and NOT empty/);
  assert.match(emptyShellProblem({ regions: [] }), /no section region/); // a course page is not empty (it was: no blocks = empty)
  assert.equal(shellRegionProblem({ regions: [{ type: 'USER_PRIMARY', sections: [] }] }), null);
  assert.equal(shellRegionProblem({}), null); // no regions list at all = still the shape stop (G4), not this refusal
  assert.equal(emptyShellProblem({ regions: [{ sections: [{ id: 's', fluidEngineContext: { gridContents: [] } }] }] }), null);
});

test('the builder checks the region before the shape stop, only for the empty page it copies from', () => {
  const s = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(s, /R\.emptyShellProblem\(await readDocOf\(r\.site\.copyFrom, \{ shell: true \}\)\)/);
  assert.match(s, /const noRegion = shell && R\.shellRegionProblem\(doc, urlId\); if \(noRegion\) throw new Error\(noRegion\); assertPageShape\(doc, \{ where: `\$\{urlId\}`/);
});

test('empty-shell.mjs never reuses or copies a page with no section region (the practice course page)', async () => {
  const { shellDocProblems } = await import('../squarespace/empty-shell.mjs');
  assert.deepEqual(shellDocProblems({ regions: [] }), ['no section region (not a normal page, e.g. a course page)']);
  assert.deepEqual(shellDocProblems({ regions: [{ sections: [{ id: 's', fluidEngineContext: { gridContents: {} } }] }] }), []);
});
