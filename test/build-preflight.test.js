// Owner 8 Dec 2026 (after the Stacy Services build): SIGN-IN PRE-FLIGHT before a build makes anything, and a build that
// stopped part way continues on the same page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preflightProblem, buildNeedMs } from '../squarespace/site-signin.mjs';
import { ownPageOf } from '../squarespace/build-from-layout.mjs';
import { rebuildRefusal } from '../squarespace/page-rules.mjs';

const SITE = 'https://example-site.squarespace.com';
const now = Date.UTC(2026, 11, 8, 12);
const cookie = (hours, domain = 'example-site.squarespace.com') => ({ domain, name: 'member-session', expires: hours < 0 ? -1 : now / 1000 + hours * 3600 });

test('pre-flight: signed in, steady and long enough passes; anything else stops before the build makes anything', () => {
  assert.equal(preflightProblem({ status: 200, ms: 800, cookies: [cookie(600)], site: SITE, now }), null);
  assert.equal(preflightProblem({ status: 200, ms: 800, cookies: [cookie(-1)], site: SITE, now }), null, 'a browser-session sign-in');
  assert.match(preflightProblem({ status: 401, cookies: [cookie(600)], site: SITE, now }), /SIGN-IN PRE-FLIGHT: example-site\.squarespace\.com answered HTTP 401.*nothing was made/);
  assert.match(preflightProblem({ status: 200, ms: 144000, cookies: [cookie(600)], site: SITE, now }), /took 144 s.*not steady/);
  assert.match(preflightProblem({ status: 200, ms: 500, cookies: [cookie(600, 'other.squarespace.com')], site: SITE, now }), /no sign-in of example-site/);
  assert.match(preflightProblem({ status: 200, ms: 500, cookies: [cookie(0.5)], site: SITE, now, needMs: buildNeedMs(8) }), /ends in 30 min, the build needs about 60 min/);
  assert.equal(buildNeedMs(8), 60 * 60000); assert.equal(buildNeedMs(20), 100 * 60000);
});

test('a build that stopped part way continues on the page the tool made (own pages), never on a page it did not make', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'own-')), 'own-pages.json');
  fs.writeFileSync(f, JSON.stringify([{ urlId: 'services', title: 'Services', site: SITE, by: 'pages-data' }]));
  assert.equal(ownPageOf('services', SITE, f), true);
  assert.equal(ownPageOf('services', 'https://another.squarespace.com', f), false);
  const base = { page: 'services', title: 'Services', pages: [{ url: 'services', title: 'Services' }], pageExists: true, empty: false };
  assert.equal(rebuildRefusal({ ...base, madeByTool: ownPageOf('services', SITE, f) }), null, 'half built by the tool: continue');
  assert.match(rebuildRefusal({ ...base, madeByTool: ownPageOf('about', SITE, f) }), /was not built by this tool/);
  assert.match(rebuildRefusal({ ...base, madeByTool: true, finished: true }), /is finished/);
});

test('the pre-flight closes left-over EDITOR tabs of the build\'s own site only (Stacy Services 9 Dec: they made every call slow or 503)', async () => {
  const { closeSiteEditorTabs } = await import('../squarespace/site-signin.mjs');
  const targets = [
    { id: 'a', type: 'page', url: 'https://example-site.squarespace.com/config/?frameUrl=%2F' },
    { id: 'b', type: 'page', url: 'https://other.squarespace.com/config/' },
    { id: 'c', type: 'page', url: 'https://example-site.squarespace.com/robots.txt' },
    { id: 'd', type: 'iframe', url: 'https://example-site.squarespace.com/config/x' }];
  const closed = [];
  const fetchFn = async (u) => { if (u.endsWith('/json/list')) return { json: async () => targets }; closed.push(u.split('/').pop()); return {}; };
  assert.equal(await closeSiteEditorTabs('http://127.0.0.1:9555', SITE, { fetchFn }), 1);
  assert.deepEqual(closed, ['a']);
  assert.equal(await closeSiteEditorTabs('http://127.0.0.1:9555', SITE, { fetchFn: async () => { throw new Error('no browser'); } }), 0);
});

// Stacy Services try 8 (9 Dec 2026): the pre-flight got 401 and spent the run's ONE sign-in handshake; the build saved and
// the next 401, 7 min later, was a hold. Her site's editor was open in the tool browser (port 9333) all the time.
test('the pre-flight stops before making anything when it needed the handshake, or when the site editor is open in the tool browser', async () => {
  const { signInPreflight, siteEditorTabsIn } = await import('../squarespace/site-signin.mjs');
  const SITE = 'https://example-site.squarespace.com';
  const ctx = { cookies: async () => [{ domain: 'example-site.squarespace.com', name: 'member-session', expires: -1 }] };
  const common = { log: () => {}, sleepFn: async () => {}, statusFn: async () => 200, fastMs: 50 };
  // the handshake brought the sign-in back and it STAYS (Root & Rise build 4, 11 Dec 2026: a one-off 401): the build goes
  // on with a fresh handshake, as a restart would (owner 12 Dec 2026); the log says plainly it was a one-off
  const { ensureSignedIn } = await import('../squarespace/site-signin.mjs');
  const said = []; const slept = [];
  const r = await signInPreflight(ctx, {}, SITE, { ...common, log: (s) => said.push(s), sleepFn: async (ms) => slept.push(ms), steadyMs: 20000, signIn: async () => ({ status: 200, refreshed: true, ms: 10000 }) });
  assert.equal(r.ok, true);
  assert.deepEqual(slept, [20000], 'waits once before the steady check');
  assert.ok(said.some((s) => /a one-off 401, not a lost sign-in/.test(s)), said.join('\n'));
  // with the REAL handshake: after the steady pre-flight the build has ONE handshake again (as a restart), not more
  const tell = (what, why) => new Error(`${what}: ${why}`);
  const hsCtx = { newPage: async () => ({ route: async () => {}, goto: async () => {}, close: async () => {} }) };
  const tabOf = (codes) => ({ evaluate: async () => codes.shift() ?? 200 });
  const S2 = 'https://reset-site.squarespace.com';
  const ctx2 = { cookies: async () => [{ domain: 'reset-site.squarespace.com', name: 'member-session', expires: -1 }] };
  const realSignIn = (c, t, origin) => ensureSignedIn(hsCtx, tabOf([401, 200]), origin, { tell, noHold: () => {}, waitMs: 2000 });
  assert.equal((await signInPreflight(ctx2, {}, S2, { ...common, signIn: realSignIn })).ok, true);
  assert.equal((await ensureSignedIn(hsCtx, tabOf([401, 200]), S2, { tell, noHold: () => {}, waitMs: 2000 })).refreshed, true, 'the build\'s own handshake');
  await assert.rejects(ensureSignedIn(hsCtx, tabOf([401]), S2, { tell, noHold: () => {} }), /again after its sign-in handshake/, 'a third 401 = stop (G4)');
  // back but NOT steady (401 again, or slow, at the second check): stop, nothing made
  let n = 0;
  await assert.rejects(signInPreflight(ctx, {}, 'https://flaky-site.squarespace.com', { ...common, statusFn: async () => (++n > 3 ? 401 : 200), signIn: async () => ({ status: 200, refreshed: true, ms: 10000 }) }),
    /flaky-site\.squarespace\.com had lost its sign-in; the handshake brought it back \(10 s\) but it is not steady \(then 401 .*nothing was made/);
  // signed in from the start: the build goes on
  assert.equal((await signInPreflight(ctx, {}, SITE, { ...common, signIn: async () => ({ status: 200, refreshed: false }) })).ok, true);
  // the site's editor open in the tool browser: stop and say which tab; the tool closes nothing there
  const closed = [];
  const fetchFn = async (u) => { if (/\/json\/close\//.test(u)) closed.push(u); return { json: async () => (/9333/.test(u) ? [{ id: 'T1', type: 'page', url: `${SITE}/config/pages` }, { id: 'T2', type: 'page', url: 'https://other.squarespace.com/config/pages' }] : []) }; };
  assert.equal(await siteEditorTabsIn('http://127.0.0.1:9333', SITE, { fetchFn }), 1);
  await assert.rejects(signInPreflight(ctx, {}, SITE, { ...common, signIn: async () => ({ status: 200 }), toolCdp: 'http://127.0.0.1:9333', cdp: 'http://127.0.0.1:9555', fetchFn }),
    /the editor of example-site\.squarespace\.com is open in the tool browser .* Close that tab .*nothing was made/);
  assert.deepEqual(closed.filter((u) => /9333/.test(u)), [], 'never a tab of the tool browser closed');
  // another site's editor there does not stop this build; a tool browser that does not answer counts as none
  assert.equal(await siteEditorTabsIn('http://127.0.0.1:9333', 'https://third.squarespace.com', { fetchFn }), 0);
  assert.equal(await siteEditorTabsIn('http://127.0.0.1:9333', SITE, { fetchFn: async () => { throw new Error('down'); } }), 0);
});

// 14 Dec 2026 (owner, alexmorgan: "why it stuck again" / "it was just view only, I never clicked Edit"): the wait for
// his /config tab was SILENT. Now the card says it, once an hour: close the tab, look at the site at its normal address.
test('the site open at /config in the owner\'s browser: the card says so (FOR YOU, once an hour), the tab is never closed (fails on the old code: nothing was told)', async () => {
  const { signInPreflight, tellEditorOpen, editorOpenText } = await import('../squarespace/site-signin.mjs');
  const { boardWorthy } = await import('../squarespace/board-quiet.mjs');
  const SITE = 'https://told-site.squarespace.com';
  const told = [];
  const fetchFn = async () => ({ json: async () => [{ id: 'T1', type: 'page', url: `${SITE}/config/` }] });
  await assert.rejects(signInPreflight({}, {}, SITE, { clientId: 'cardX', toolCdp: 'http://127.0.0.1:9333', cdp: 'http://127.0.0.1:9555', fetchFn, tellCard: (c, t) => told.push([c, t]) }), /is open in the tool browser/);
  assert.equal(told.length, 1, 'one card line');
  assert.equal(told[0][0], 'cardX');
  assert.match(told[0][1], /^FOR YOU: .*WAITING.*even if you only look and never press Edit.*close that tab.*https:\/\/told-site\.squarespace\.com\/ /);
  assert.ok(boardWorthy(told[0][1]), 'it reaches the card (not only the activity log)');
  // the next try minutes later: no second line (in this run, or when the card already has it)
  assert.equal(tellEditorOpen('cardX', 'told-site.squarespace.com', SITE, (c, t) => told.push([c, t])), false);
  const now = Date.now();
  assert.equal(tellEditorOpen('cardY', 'h', SITE, () => {}, now, [{ at: new Date(now - 600e3).toISOString(), text: editorOpenText('h', SITE) }]), false, 'already on the card 10 min ago');
  assert.equal(tellEditorOpen('cardZ', 'h', SITE, () => {}, now, [{ at: new Date(now - 7200e3).toISOString(), text: editorOpenText('h', SITE) }]), true, 'two hours later: told again');
});
