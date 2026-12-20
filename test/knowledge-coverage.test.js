// KNOWLEDGE MUST BE USED (owner, Phase 2 point 16b b, 10 Dec 2026): every playbook row marked "writes" has a small
// test design that comes out as that native setting, or a reason it is no design element, or stands on the starter's
// not-yet list (point c). A NEW "writes" row on none of them fails here (the tidy test). Neutral made-up data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements, designSections } from '../scripts/design-grid-match.mjs';
import { STARTER_CASES, coverageFaults, casePage, caseSite, CASE_GEO, CASE_STYLES, playbookRows } from '../scripts/knowledge-coverage.mjs';
import fs from 'node:fs';

test('16b b: every "writes" row of the playbook is on exactly one list (a new row without a test design fails)', () => {
  assert.deepEqual(coverageFaults(), []);
  // a new "writes" row with no test design and no reason fails
  const text = fs.readFileSync(new URL('../knowledge/NATIVE-PLAYBOOK.md', import.meta.url), 'utf8').replace('```playbook\n', '```playbook\nblock.new-thing | newField | newToken | writes\n');
  assert.match(coverageFaults(text).join('\n'), /^block\.new-thing: a "writes" row with no starter test design/m);
  assert.ok(playbookRows(text).some((r) => r.id === 'block.new-thing'));
});

test('16b b: each starter test design comes out as its native setting (real Chrome, the starter)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    const bad = [];
    for (const c of STARTER_CASES) {
      await p.setContent(casePage(c.body));
      const m = await p.evaluate(measureElements);
      const r = designSections(m, null, { d: CASE_GEO, m: CASE_GEO }, { d: CASE_STYLES, m: CASE_STYLES }, caseSite(c.site));
      const why = c.expect(r);
      if (why) bad.push(`${c.rows.join(', ')}: ${why}`);
    }
    assert.deepEqual(bad, []);
  } finally { await b.close(); }
});
