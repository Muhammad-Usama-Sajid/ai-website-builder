// 15 Dec 2026 (live-site page-only builds): grid-design.mjs on page new-<slug> writes design/layout/new-<slug>.json and
// the finish gate writes pages/finish/new-<slug>.json. finish-page.mjs "record" / live-check.mjs asked for <slug>.json
// ("no page list"), and auto-work gateOpenOf read only pages/finish/<slug>.json (null: a PAGE REVIEW started with the
// gate far above 0). Both fail on the old code. Neutral made-up data in a temp folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pageListFile } from '../squarespace/layout-list.mjs';
import { gateOpenOf } from '../scripts/auto-work.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'newslug-'));
const put = (f, j, t = null) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(j)); if (t) fs.utimesSync(f, t, t); };

test('the page list: <slug>.json missing, new-<slug>.json there -> new-<slug>.json', () => {
  const d = tmp(); put(path.join(d, 'new-team.json'), { sections: [] });
  assert.equal(pageListFile('x', 'team', d), path.join(d, 'new-team.json'));
});

test('the page list: <slug>.json there -> <slug>.json (unchanged)', () => {
  const d = tmp(); put(path.join(d, 'team.json'), {}); put(path.join(d, 'new-team.json'), {});
  assert.equal(pageListFile('x', 'team', d), path.join(d, 'team.json'));
  assert.equal(pageListFile('x', 'new-team', d), path.join(d, 'new-team.json'));
  assert.equal(pageListFile('x', 'none', d), path.join(d, 'none.json'));
});

test('gateOpenOf reads the gate file new-<slug>.json when <slug>.json is missing', () => {
  const c = tmp(); put(path.join(c, 'pages', 'finish', 'new-team.json'), { open: new Array(86).fill('x') });
  assert.equal(gateOpenOf(c, 'team'), 86);
});

test('gateOpenOf: both files -> the newer one counts', () => {
  const c = tmp(); const f = path.join(c, 'pages', 'finish');
  put(path.join(f, 'team.json'), { open: [] }, new Date('2026-12-10T00:00:00Z'));
  put(path.join(f, 'new-team.json'), { open: ['a', 'b'] }, new Date('2026-12-15T00:00:00Z'));
  assert.equal(gateOpenOf(c, 'team'), 2);
  put(path.join(f, 'team.json'), { open: [] }, new Date('2026-12-16T00:00:00Z'));
  assert.equal(gateOpenOf(c, 'team'), 0);
  assert.equal(gateOpenOf(tmp(), 'team'), null);
});
