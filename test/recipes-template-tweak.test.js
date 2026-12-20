// RECIPE template-tweak.mjs (29 Nov 2026): one template tweak (e.g. the phone logo size). Plain code only: a fake
// site keeps the tweak values in memory and answers the editor's own read and save calls; no browser, no site.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTweakArgs, checkTweakValue, tweakDiffs, findTweaks, backupValues, tweakJob, READ, SAVE } from '../squarespace/recipes/template-tweak.mjs';

const SITE = 'https://cedar-lantern-p8f2.squarespace.com';
const TWEAKS = () => ({ 'header-mobile-logo-max-height': '77px', 'header-logo-height': '90px', 'show-cart': 'false', 'site-title-font': 'Barlow' });

/** The fake site. misbehave: 'extra' = the save also changes another tweak; 'refuse' = HTTP 500, nothing kept. */
function fakeSite({ misbehave = null, sts = { a: 1 }, keepSts = false } = {}) {
  const s = { tv: TWEAKS(), sts, posts: [] };
  s.api = async (u, o = {}) => {
    if (u === READ && !o.method) return { status: 200, text: JSON.stringify({ tweakValues: s.tv, siteThemeSettings: s.sts, other: 1 }) };
    if (u === SAVE && o.method === 'POST') {
      const tv = JSON.parse(o.form.tweakJson); s.posts.push(tv);
      if (misbehave === 'refuse') return { status: 500, text: 'error' };
      s.tv = { ...tv };
      if (keepSts) s.sts = JSON.parse(o.form.siteThemeSettings);
      if (misbehave === 'extra' && s.posts.length === 1) s.tv['header-logo-height'] = '80px';
      return { status: 200, text: '{"success": true}' };
    }
    throw new Error(`unexpected call ${o.method ?? 'GET'} ${u}`);
  };
  return s;
}
const quiet = { log: () => {}, lock: (fn) => fn(), backup: () => 'C:/fake/tweaks-backup.json' };

test('template-tweak: the command words', () => {
  assert.deepEqual(parseTweakArgs([SITE, 'get']), { site: SITE, cmd: 'get', name: null, dry: false });
  assert.deepEqual(parseTweakArgs([SITE, 'set', 'header-mobile-logo-max-height', '54px', '--expect', '77px', '--dry']),
    { site: SITE, cmd: 'set', name: 'header-mobile-logo-max-height', value: '54px', expect: '77px', dry: true });
  assert.deepEqual(parseTweakArgs([SITE, 'restore', 'b.json']), { site: SITE, cmd: 'restore', file: 'b.json', dry: false });
  assert.throws(() => parseTweakArgs([SITE, 'set', 'x']), /tweak name and a value/);
  assert.throws(() => parseTweakArgs([SITE, 'put', 'x', '1']), /unknown command/);
  assert.throws(() => parseTweakArgs([SITE, 'set', 'x', '1', '--force']), /unknown option --force/);
  assert.throws(() => parseTweakArgs([SITE]), /get, set or restore/);
});

test('template-tweak: a new value keeps the form of the old one', () => {
  assert.equal(checkTweakValue('h', '77px', '54'), '54px');
  assert.equal(checkTweakValue('h', '77px', '54px'), '54px');
  assert.equal(checkTweakValue('h', '1.2em', '1.5'), '1.5em');
  assert.throws(() => checkTweakValue('h', '77px', '3em'), /another unit/);
  assert.throws(() => checkTweakValue('h', '77px', 'big'), /not a number/);
  assert.equal(checkTweakValue('c', 'false', 'true'), 'true');
  assert.throws(() => checkTweakValue('c', 'false', 'yes'), /true or false/);
  assert.equal(checkTweakValue('b', true, 'false'), false);
  assert.equal(checkTweakValue('n', 3, '4'), 4);
  assert.throws(() => checkTweakValue('col', '#ffffff', 'red'), /#colour/);
  assert.equal(checkTweakValue('f', 'Barlow', 'Inter'), 'Inter');
  assert.throws(() => checkTweakValue('nope', undefined, '1'), /no tweak "nope"/);
});

test('template-tweak: differences, names, backup files', () => {
  assert.deepEqual(tweakDiffs({ a: '1', b: '2' }, { a: '1', b: '3', c: '4' }), ['b: "2" -> "3"', 'c: undefined -> "4"']);
  assert.deepEqual(findTweaks(TWEAKS(), 'LOGO'), ['header-logo-height', 'header-mobile-logo-max-height']);
  assert.deepEqual(backupValues(JSON.stringify({ tweakValues: { a: '1' }, siteThemeSettings: {} })), { a: '1' });
  assert.deepEqual(backupValues(JSON.stringify({ a: '1' })), { a: '1' });
  assert.throws(() => backupValues('{}'), /no tweak values/);
});

test('template-tweak: get reads one value, or the names with a part', async () => {
  const s = fakeSite();
  assert.equal((await tweakJob({ api: s.api, site: SITE, cmd: 'get', name: 'header-logo-height', ...quiet })).value, '90px');
  assert.deepEqual((await tweakJob({ api: s.api, site: SITE, cmd: 'get', name: 'logo', ...quiet })).names, ['header-logo-height', 'header-mobile-logo-max-height']);
  assert.equal(s.posts.length, 0);
});

test('template-tweak: --dry shows the one difference and writes nothing (no backup either)', async () => {
  const s = fakeSite(); let backups = 0; let locked = 0;
  const r = await tweakJob({ api: s.api, site: SITE, cmd: 'set', name: 'header-mobile-logo-max-height', value: '54', dry: true,
    log: () => {}, lock: (fn) => { locked++; return fn(); }, backup: () => { backups++; return 'x'; } });
  assert.deepEqual(r.planned, ['header-mobile-logo-max-height: "77px" -> "54px"']);
  assert.equal(r.sent, false); assert.equal(s.posts.length, 0); assert.equal(backups, 0); assert.equal(locked, 0);
});

test('template-tweak: set changes ONLY that value, sends all values back, reads back exact', async () => {
  const s = fakeSite();
  const r = await tweakJob({ api: s.api, site: SITE, cmd: 'set', name: 'header-mobile-logo-max-height', value: '54px', expect: '77px', ...quiet });
  assert.equal(r.ok, true); assert.equal(r.sent, true); assert.equal(r.backup, 'C:/fake/tweaks-backup.json');
  assert.equal(s.posts.length, 1);
  assert.deepEqual(s.posts[0], { ...TWEAKS(), 'header-mobile-logo-max-height': '54px' });
  assert.equal(s.tv['header-logo-height'], '90px', 'the desktop logo is not touched');
});

test('template-tweak: a NEW site (no siteThemeSettings before its first save, {} after) is saved as asked (12 Dec 2026)', async () => {
  const s = fakeSite({ sts: null, keepSts: true }); // the read has no theme settings yet
  const r = await tweakJob({ api: s.api, site: SITE, cmd: 'set', name: 'header-logo-height', value: '66px', expect: '90px', ...quiet });
  assert.equal(r.ok, true, 'none and {} are the same theme settings: no put-back');
  assert.equal(s.posts.length, 1); assert.equal(s.tv['header-logo-height'], '66px');
});

test('template-tweak: refusals before any save (wrong old value, unknown name, wrong unit)', async () => {
  const s = fakeSite();
  await assert.rejects(tweakJob({ api: s.api, site: SITE, cmd: 'set', name: 'header-mobile-logo-max-height', value: '54px', expect: '60px', ...quiet }), /not 60px as expected/);
  await assert.rejects(tweakJob({ api: s.api, site: SITE, cmd: 'set', name: 'header-mobile-logo-height', value: '54px', ...quiet }), /no tweak "header-mobile-logo-height".*close names/);
  await assert.rejects(tweakJob({ api: s.api, site: SITE, cmd: 'set', name: 'header-mobile-logo-max-height', value: '3em', ...quiet }), /another unit/);
  assert.equal(s.posts.length, 0);
});

test('template-tweak: a read back with another difference puts the backup values back', async () => {
  const s = fakeSite({ misbehave: 'extra' });
  const r = await tweakJob({ api: s.api, site: SITE, cmd: 'set', name: 'header-mobile-logo-max-height', value: '54px', ...quiet });
  assert.equal(r.ok, false);
  assert.equal(s.posts.length, 2, 'the change, then the backup values');
  assert.deepEqual(s.posts[1], TWEAKS());
  assert.deepEqual(s.tv, TWEAKS(), 'the site is as before');
  assert.deepEqual(r.left, []);
});

test('template-tweak: a refused save also puts the backup values back', async () => {
  const s = fakeSite({ misbehave: 'refuse' });
  const r = await tweakJob({ api: s.api, site: SITE, cmd: 'set', name: 'header-mobile-logo-max-height', value: '54px', ...quiet });
  assert.equal(r.ok, false); assert.deepEqual(s.tv, TWEAKS());
});

test('template-tweak: restore puts a backup file back (tweaks it does not know keep their value)', async () => {
  const s = fakeSite();
  s.tv = { ...TWEAKS(), 'header-mobile-logo-max-height': '54px', 'new-tweak': 'x' };
  const file = JSON.stringify({ tweakValues: TWEAKS(), siteThemeSettings: { a: 1 } });
  const dry = await tweakJob({ api: s.api, site: SITE, cmd: 'restore', file: 'b.json', dry: true, readFile: () => file, ...quiet });
  assert.deepEqual(dry.planned, ['header-mobile-logo-max-height: "54px" -> "77px"']);
  assert.equal(s.posts.length, 0);
  const r = await tweakJob({ api: s.api, site: SITE, cmd: 'restore', file: 'b.json', readFile: () => file, ...quiet });
  assert.equal(r.ok, true);
  assert.deepEqual(s.tv, { ...TWEAKS(), 'new-tweak': 'x' });
});
