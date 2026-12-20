// Custom CSS saved by several builders at the same time (1 Dec 2026, Harbor Health: builders of different pages
// add their own "New <Page> > ..." parts while the others run). A quick.mjs job reads the CSS, tries for minutes and
// then saves; the old save sent the copy it read at the start and wiped any part another builder saved meanwhile.
// Now the job's own part edits are done again on the CSS read fresh inside the save lock (rebaseCssEdit + the
// saveCustomCss `rebase` option).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rebaseCssEdit } from '../squarespace/css-parts.mjs';
import { saveCustomCss, SITE_BACKUPS } from '../squarespace/site-styles-data.mjs';

const SITE = 'https://css-rebase-test.invalid';
after(() => fs.rmSync(path.join(SITE_BACKUPS, 'css-rebase-test.invalid'), { recursive: true, force: true }));

const A = '/* Home > gradients */\n.a{color:red}\n';
const OTHER = '/* New About > gradients */\n.b{color:blue}\n';
const MINE_OLD = '/* New Regen > gradients */\n.c{color:green}\n';
const MINE = '/* New Regen > gradients */\n.c{color:gold}\n';

test('unchanged CSS: the tried CSS is saved as it is', () => {
  const edited = `${A}\n${MINE}`;
  assert.equal(rebaseCssEdit(A, { read: A, edited, add: MINE }), edited);
});

test('another builder added a part meanwhile: it is kept and my part is replaced', () => {
  const read = `${A}\n${MINE_OLD}`;
  const fresh = `${read}\n${OTHER}`;
  const css = rebaseCssEdit(fresh, { read, edited: `${A}\n${MINE}`, remove: ['New Regen >'], add: MINE });
  assert.ok(css.includes('.b{color:blue}'), 'the other builder\'s part is kept');
  assert.ok(css.includes('.c{color:gold}') && !css.includes('.c{color:green}'), 'my part replaced once');
  assert.ok(css.includes('.a{color:red}'));
});

test('other edits (dropLines / groups / keepOnly) on a changed CSS cannot be redone: null', () => {
  assert.equal(rebaseCssEdit(`${A}\n${OTHER}`, { read: A, edited: A, other: true }), null);
});

/** A fake site: GET /api/context/website returns the live CSS, the POST sets it. */
function fakeSite(start) {
  let css = start; const posts = [];
  const api = async (u, o = {}) => {
    if (u === '/api/context/website') return { status: 200, text: JSON.stringify({ templateInstallation: { customCss: css, customCssVersion: 1 } }) };
    if (u === '/api/template/SetTemplateCustomCss') { css = o.form.css; posts.push(css); return { status: 200, text: '{}' }; }
    throw new Error(`unexpected ${u}`);
  };
  return { api, set: (c) => { css = c; }, get: () => css, posts };
}

test('saveCustomCss with rebase keeps a part saved by another builder after my read (the old save wiped it)', async () => {
  const site = fakeSite(A);
  const read = site.get(); const edited = `${A.trimEnd()}\n\n${MINE.trim()}\n`;
  site.set(`${A}\n${OTHER}`); // another builder saves while my job is trying
  const rebase = (fresh) => rebaseCssEdit(fresh, { read, edited, add: MINE });
  await saveCustomCss(site.api, SITE, edited, { log: () => {}, rebase });
  assert.ok(site.get().includes('.b{color:blue}'), 'the other builder\'s part survived');
  assert.ok(site.get().includes('.c{color:gold}'), 'my part saved');
});

test('saveCustomCss with rebase = null result stops without saving', async () => {
  const site = fakeSite(A);
  site.set(`${A}\n${OTHER}`);
  await assert.rejects(saveCustomCss(site.api, SITE, A, { log: () => {}, rebase: () => null }), /CUSTOM CSS NOT SAVED/);
  assert.equal(site.posts.length, 0);
});

// quick-queue.sh: a CSS-only job prints "CSS saved and read back", never "page saved"; the old queue took that as a
// failed save and stopped before the page jobs (1 Dec 2026, Wellness Regenerative Medicine).
test('quick-queue.sh goes on after a CSS-only save and still stops on a refused one', async () => {
  const { execFileSync } = await import('node:child_process');
  const sh = fs.readFileSync(new URL('../squarespace/quick-queue.sh', import.meta.url), 'utf8');
  const line = sh.split('\n').find((l) => l.includes('queue stopped at'));
  const cond = line.trim().replace(/^if /, '').split('; then')[0];
  const run = (out) => execFileSync('sh', ['-c', `out='${out}'; if ${cond}; then echo STOP; else echo GO; fi`], { encoding: 'utf8' }).trim();
  assert.equal(run('[106s] CSS saved and read back\n[106s] after save: 0 new fault(s)'), 'GO');
  assert.equal(run('[90s] page saved and read back'), 'GO');
  assert.equal(run('[50s] NOT SAVED: the try shows 2 new fault(s)'), 'STOP');
});
