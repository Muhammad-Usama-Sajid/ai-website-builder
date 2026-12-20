// ONE SYSTEM, part 1 (29 Nov 2026): pages through the page data (create, duplicate, rename). Plain code only: a fake
// site answers like Squarespace did in the recorded calls (data/clients/mz1bbc4de199/pages/delivery-28nov/); no
// browser, no site, no card is written (comments go to a stub), backups and lists go to a temporary folder.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  renamePageData, createPageData, duplicatePageData, settingsBody, collectionDiffs, pagesOf, fillRecipe, recipeFromCall,
  createRoute, allowedSite, PageDataStop, FEATURES, SAVE_SETTINGS, COPY_COLLECTION,
} from '../squarespace/pages-data.mjs';
import { isStop } from '../squarespace/fast-methods.mjs';
import { pickCreateCall, buildRunning, NOISE } from '../squarespace/probe-page-calls.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FX = path.join(HERE, 'fixtures', 'pages-data');
const fx = (f) => JSON.parse(fs.readFileSync(path.join(FX, f), 'utf8'));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pages-data-'));
const quiet = () => {};
const ABOUT = '6b04766dd93296538285b6aa'; // "New About" /new-about (the recorded collection)

/** A fake site: the recorded page list and page settings; the answers of the save / create calls come from lists. */
function fakeSite({ saveAnswers = [], createAnswers = [] } = {}) {
  const ctx = fx('context-website.json'); const tmpl = fx('collection-GET.json');
  const cols = {}; const groups = {};
  for (const l of ctx.siteLayout) {
    groups[l.identifier] = { name: l.name, ids: l.links.map((x) => x.collectionId) };
    for (const x of l.links) cols[x.collectionId] = { ...tmpl, id: x.collectionId, title: x.title, navigationTitle: x.title, urlId: x.urlId, fullUrl: `/${x.urlId}` };
  }
  cols[ABOUT] = { ...tmpl }; groups._hidden.ids.push(ABOUT);
  const srv = { cols, groups, saves: [], creates: 0, calls: [] };
  let n = 0;
  const context = () => ({ website: ctx.website, homepageCollectionId: ctx.homepageCollectionId, siteLayout: Object.entries(groups).map(([identifier, g]) => ({ identifier, name: g.name, links: g.ids.map((id) => ({ title: cols[id].navigationTitle, urlId: cols[id].urlId, collectionId: id, typeName: 'page' })) })) });
  const ans = (status, data) => ({ status, text: typeof data === 'string' ? data : JSON.stringify(data), crumb: true });
  srv.makePage = (title = 'New Page') => {
    const id = `6c0000000000000000000a${String(++n).padStart(2, '0')}`; const urlId = n > 1 ? `new-page-${n}` : 'new-page';
    cols[id] = { ...tmpl, id, title, navigationTitle: title, urlId, fullUrl: `/${urlId}`, ordering: 0 }; groups._hidden.ids.unshift(id); return id;
  };
  srv.tab = {
    evaluate: async (_fn, q) => {
      srv.calls.push(q);
      const u = new URL(q.url, 'https://site.test'); const m = q.method ?? 'GET';
      if (m === 'GET' && u.pathname === '/api/context/website') {
        // 'late': the page made by an error answer shows in the list only one read later
        if (srv.late != null) { if (srv.late === 0) { srv.makePage(); srv.late = null; } else srv.late--; }
        return ans(200, context());
      }
      if (m === 'GET' && u.pathname === '/api/commondata/GetCollection') { const c = cols[u.searchParams.get('collectionId')]; return c ? ans(200, c) : ans(404, 'not found'); }
      if (m === 'POST' && u.pathname === SAVE_SETTINGS) {
        const a = saveAnswers.shift() ?? 200; srv.saves.push(q.json);
        if (a === 'html400') return ans(400, '<html><head><style>x{}</style></head><body><h1>Bad Request</h1></body></html>');
        if (typeof a === 'number' && a !== 200) return ans(a, 'error');
        const { password: _p, collectionId: cid, ...fields } = q.json.collectionData; const c = cols[cid];
        const next = { ...c, ...fields, fullUrl: `/${fields.urlId}`, updatedOn: (c.updatedOn ?? 0) + 1 };
        const d = { ...fields, collectionId: cid };
        if (a === 'slug-1') { next.urlId = `${d.urlId}-1`; next.fullUrl = `/${next.urlId}`; }
        if (a === 'side-effect') next.enabled = false;
        cols[d.collectionId] = next; return ans(200, {});
      }
      if (m === 'POST' && u.pathname === '/api/test/create-page') {
        srv.creates++; const a = createAnswers.shift() ?? 200;
        if (a === 'made-but-500') { srv.makePage(); return ans(500, '<h1>Server Error</h1>'); }
        if (a === 'late-500') { srv.late = 1; return ans(500, '<h1>Server Error</h1>'); }
        if (a === 'two') { srv.makePage(); srv.makePage(); return ans(200, {}); }
        if (a !== 200) return ans(a, 'refused');
        return ans(200, { id: srv.makePage() });
      }
      if (m === 'POST' && u.pathname === COPY_COLLECTION) { srv.creates++; const src = cols[q.form.collectionId]; return ans(200, { id: srv.makePage(`${src.title} (Copy)`) }); }
      return ans(404, 'unknown call');
    },
  };
  return srv;
}

const recipe = (proven = false) => ({ createBlankPage: { method: 'POST', path: '/api/test/create-page?websiteId={{websiteId}}', contentType: 'application/json', body: '{"title":"{{title}}","websiteId":"{{websiteId}}"}', proven } });
/** Options for every call: no waits, a pass-through lock (counted), temporary files, no card. */
function opts(extra = {}) {
  const d = tmp(); const said = []; const locks = { n: 0 };
  const ownFile = path.join(d, 'own-pages.json'); fs.writeFileSync(ownFile, JSON.stringify([{ urlId: 'new-about', title: 'New About', createdAt: 'x' }]));
  return { said, locks, ownFile, dir: d, o: { site: 'https://spruce-orbit-n9d2.squarespace.com', lock: (f) => { locks.n++; return f(); }, backupDir: path.join(d, 'backups'), ownFile, recipeFile: path.join(d, 'page-calls.json'), log: (m) => said.push(m), sleep: async () => {}, wait: () => 0, clientId: null, ...extra } };
}

test('rename: the proven Page Settings call, only title / nav title / slug change, backup and read back', async () => {
  const srv = fakeSite(); const { o, said, locks, ownFile } = opts();
  const r = await renamePageData(srv.tab, { page: 'new-about', title: 'About', slug: 'about' }, o);
  assert.deepEqual([r.ok, r.via, r.cid, r.tries], [true, 'page data', ABOUT, 1]);
  assert.equal(srv.saves.length, 1);
  // the body is the one the editor sent (calls-rename-*.json): the collection + features + password "" + collectionId
  const before = fx('collection-GET.json');
  assert.deepEqual(srv.saves[0], { collectionData: { ...before, title: 'About', navigationTitle: 'About', urlId: 'about', features: FEATURES, password: '', collectionId: ABOUT }, memberAreaData: {} });
  assert.deepEqual(settingsBody(before).collectionData.features, FEATURES);
  assert.equal(srv.cols[ABOUT].urlId, 'about');
  assert.deepEqual(JSON.parse(fs.readFileSync(r.backup, 'utf8')), before, 'the settings from before are backed up');
  assert.equal(locks.n, 1, 'the write runs inside the save queue');
  assert.match(said.join('\n'), /renamed through the page data: HTTP 200; read back "About" \/about; nothing else changed/);
  assert.deepEqual(JSON.parse(fs.readFileSync(ownFile, 'utf8'))[0], { urlId: 'about', title: 'New About', createdAt: 'x', renamedFrom: 'new-about' }, 'the own-pages list follows');
  // already named: nothing is sent
  const again = await renamePageData(srv.tab, { page: 'about', title: 'About', slug: 'about' }, o);
  assert.deepEqual([again.ok, again.already, srv.saves.length], [true, true, 1]);
  // fields that move by themselves are not differences; any other is
  assert.deepEqual(collectionDiffs(before, { ...before, updatedOn: 9, fullUrl: '/x', features: FEATURES }), []);
  assert.deepEqual(collectionDiffs(before, { ...before, enabled: false }), ['enabled']);
});

test('rename: a refused save is tried again (the settings are read again first)', async () => {
  const srv = fakeSite({ saveAnswers: ['html400', 200] }); const { o, said } = opts();
  const r = await renamePageData(srv.tab, { page: ABOUT, title: 'About', slug: 'about' }, o);
  assert.deepEqual([r.ok, r.tries, srv.saves.length], [true, 2, 2]);
  assert.match(said.join('\n'), /try 1 of 3 failed \(the save was refused \(HTTP 400: Bad Request\); the page is unchanged\); the document is read again/);
  assert.match(said.join('\n'), /worked on try 2 of 3/);
});

test('rename: a save with side effects is undone; after 3 tries the editor does THAT ONE rename', async () => {
  const srv = fakeSite({ saveAnswers: ['side-effect', 200, 'side-effect', 200, 'slug-1', 200] }); const { o, said } = opts();
  const asked = [];
  const r = await renamePageData(srv.tab, { page: 'new-about', title: 'About', slug: 'about' }, {
    ...o, editor: async (t) => { asked.push(t.cid); srv.cols[t.cid] = { ...srv.cols[t.cid], title: t.title, navigationTitle: t.title, urlId: t.slug }; },
  });
  // each try: the save, then the settings from before sent back
  assert.equal(srv.saves.length, 6);
  assert.equal(srv.saves[1].collectionData.urlId, 'new-about');
  assert.equal(srv.saves[1].collectionData.enabled, true);
  assert.match(said.join('\n'), /other fields changed: enabled\); the settings from before were sent back/);
  assert.match(said.join('\n'), /read back "About" \/about-1\); the settings from before were sent back/);
  assert.deepEqual(asked, [ABOUT]);
  assert.deepEqual([r.ok, r.via], [true, 'editor']);
  assert.match(r.editorLine, /^EDITOR FOR ONE TASK: page \/new-about, rename to "About" \/about: the page data failed after 3 tries \(the page settings are not as wanted/);
  // no editor given: the caller is told (exit code 2 in the CLI), the page is unchanged
  const srv2 = fakeSite({ saveAnswers: [500, 500, 500] });
  const r2 = await renamePageData(srv2.tab, { page: 'new-about', title: 'About', slug: 'about' }, opts().o);
  assert.deepEqual([r2.ok, r2.via, srv2.cols[ABOUT].urlId], [false, null, 'new-about']);
  assert.match(r2.why, /refused \(HTTP 500/);
});

test('rename: an address another page uses is a stop (never tried again, never sent)', async () => {
  const srv = fakeSite(); const { o } = opts();
  await assert.rejects(renamePageData(srv.tab, { page: 'new-about', title: 'Join', slug: 'new-join' }, o),
    (e) => e instanceof PageDataStop && isStop(e) && /^STOPPED \(page data\): the address \/new-join is already used by "New Join"/.test(e.message));
  assert.equal(srv.saves.length, 0);
  await assert.rejects(renamePageData(srv.tab, { page: 'new-about', title: 'About', slug: 'About Us' }, o), /not a page address/);
  await assert.rejects(renamePageData(srv.tab, { page: 'nope', title: 'X', slug: 'x' }, o), /no page \/nope/);
});

test('create: no recorded create call yet -> PROBE NEEDED, the editor makes that one page', async () => {
  const srv = fakeSite(); const { o, said, ownFile } = opts({ recipes: null });
  const r0 = await createPageData(srv.tab, { title: 'New Home', slug: 'new-home' }, o);
  assert.deepEqual([r0.ok, r0.via, r0.probeNeeded, srv.creates], [false, null, true, 0]);
  assert.match(r0.editorLine, /^EDITOR FOR ONE TASK: site spruce-orbit-n9d2\.squarespace\.com, create the page "New Home" \/new-home: .*PROBE NEEDED: the editor's create-page call is not recorded yet/);
  const r = await createPageData(srv.tab, { title: 'New Home', slug: 'new-home' }, { ...o, editor: async ({ title, slug }) => { const id = srv.makePage(); srv.cols[id] = { ...srv.cols[id], title, navigationTitle: title, urlId: slug }; } });
  assert.deepEqual([r.ok, r.via], [true, 'editor']);
  assert.ok(JSON.parse(fs.readFileSync(ownFile, 'utf8')).some((p) => p.urlId === 'new-home'));
  assert.match(said.join('\n'), /PROBE NEEDED/);
  // an unproven recipe runs only where tryUnproven is set (the practice site)
  assert.match(createRoute({ recipes: recipe(false) }).why, /not proven yet/);
  assert.equal(createRoute({ recipes: recipe(false), tryUnproven: true }).route, 'recipe');
  assert.equal(createRoute({ recipes: recipe(true) }).route, 'recipe');
  assert.match(createRoute({ copyFrom: 'x', recipes: null }).why, /CopyCollection\) is not proven yet/);
});

test('create with the recorded call: made once, named, in Not Linked, recorded; the recipe is marked proven', async () => {
  const srv = fakeSite(); const { o, said, ownFile } = opts();
  fs.writeFileSync(o.recipeFile, JSON.stringify(recipe(false)));
  const r = await createPageData(srv.tab, { title: 'New "Home"', slug: 'new-home' }, { ...o, tryUnproven: true });
  assert.deepEqual([r.ok, r.via, r.route, r.inNotLinked, r.group, srv.creates], [true, 'page data', 'recipe', true, '_hidden', 1]);
  const call = srv.calls.find((q) => q.url.startsWith('/api/test/create-page'));
  assert.equal(call.url, '/api/test/create-page?websiteId=6b04762823343c0c4ed1c1a5');
  assert.deepEqual(JSON.parse(call.raw), { title: 'New "Home"', websiteId: '6b04762823343c0c4ed1c1a5' }, 'the title is escaped for a JSON body');
  assert.equal(srv.cols[r.cid].urlId, 'new-home');
  assert.equal(srv.cols[r.cid].title, 'New "Home"');
  const own = JSON.parse(fs.readFileSync(ownFile, 'utf8')).find((p) => p.urlId === 'new-home');
  assert.equal(own.renamedFrom, 'new-page', 'recorded the moment it existed, then followed the rename');
  const rec = JSON.parse(fs.readFileSync(o.recipeFile, 'utf8')).createBlankPage;
  assert.equal(rec.proven, true);
  assert.equal(rec.provenOn, o.site);
  assert.match(said.join('\n'), /PROVEN: the page-data create worked/);
  // the same page again: it exists, nothing is made
  const again = await createPageData(srv.tab, { title: 'New "Home"', slug: 'new-home' }, o);
  assert.deepEqual([again.ok, again.existed, srv.creates], [true, true, 1]);
  // dry: nothing sent
  const dry = await createPageData(srv.tab, { title: 'X', slug: 'x-page' }, { ...o, dry: true });
  assert.deepEqual([dry.dry, dry.route, srv.creates], [true, 'recipe', 1]);
});

test('create: a page made by a try that answered an error is used, never made twice; two new pages stop', async () => {
  // the page is there although the call answered 500: it is used at once
  const srv0 = fakeSite({ createAnswers: ['made-but-500'] }); const o0 = opts({ recipes: recipe(true) });
  const r0 = await createPageData(srv0.tab, { title: 'New Teams', slug: 'new-teams' }, o0.o);
  assert.deepEqual([r0.ok, srv0.creates, r0.rename.via], [true, 1, 'page data']);
  assert.match(o0.said.join('\n'), /made through the page data \(recipe\): HTTP 500; new page \/new-page/);
  // the page shows only later: the next try finds it and does NOT send the create call again
  const srv = fakeSite({ createAnswers: ['late-500'] }); const { o, said } = opts({ recipes: recipe(true) });
  const r = await createPageData(srv.tab, { title: 'New Teams', slug: 'new-teams' }, o);
  assert.deepEqual([r.ok, srv.creates, srv.cols[r.cid].urlId], [true, 1, 'new-teams']);
  assert.match(said.join('\n'), /try 1 of 3 failed \(the create call answered HTTP 500 \(Server Error\) but no new page/);
  assert.match(said.join('\n'), /a page made by an earlier try is used: \/new-page/);
  const srv2 = fakeSite({ createAnswers: ['two'] });
  await assert.rejects(createPageData(srv2.tab, { title: 'New Teams', slug: 'new-teams' }, opts({ recipes: recipe(true) }).o), (e) => isStop(e) && /2 new pages appeared/.test(e.message));
  // a refused create (nothing appeared) is tried 3 times, then the editor's one task
  const srv3 = fakeSite({ createAnswers: [400, 400, 400] });
  const r3 = await createPageData(srv3.tab, { title: 'New Teams', slug: 'new-teams' }, opts({ recipes: recipe(true) }).o);
  assert.deepEqual([r3.ok, srv3.creates], [false, 3]);
  assert.match(r3.editorLine, /create the page "New Teams" \/new-teams: the page data failed after 3 tries \(the create call answered HTTP 400/);
  // an earlier run's page (resume) is only named
  const srv4 = fakeSite(); const id = srv4.makePage();
  const r4 = await createPageData(srv4.tab, { title: 'New Teams', slug: 'new-teams' }, { ...opts({ recipes: null }).o, resumeCid: id });
  assert.deepEqual([r4.ok, r4.route, srv4.creates, srv4.cols[id].urlId], [true, 'resume', 0, 'new-teams']);
});

test('duplicate: CopyCollection of the page (form collectionId), then named', async () => {
  const srv = fakeSite(); const { o } = opts({ recipes: null });
  const blocked = await duplicatePageData(srv.tab, { from: 'new-about', title: 'About (Redesign)', slug: 'about-redesign' }, o);
  assert.deepEqual([blocked.ok, blocked.probeNeeded, srv.creates], [false, true, 0], 'not proven: not run off the practice site');
  const r = await duplicatePageData(srv.tab, { from: 'new-about', title: 'About (Redesign)', slug: 'about-redesign' }, { ...o, tryUnproven: true });
  assert.deepEqual([r.ok, r.route, srv.creates], [true, 'copy', 1]);
  assert.deepEqual(srv.calls.find((q) => q.url === COPY_COLLECTION).form, { collectionId: ABOUT });
  assert.equal(srv.cols[r.cid].title, 'About (Redesign)');
  assert.equal(JSON.parse(fs.readFileSync(o.recipeFile, 'utf8')).copyCollection.proven, true);
});

test('recipes: a recorded call becomes a recipe for any site and is filled again', () => {
  const call = { method: 'POST', url: 'https://maple-river-k3d1.squarespace.com/api/x/new?crumb=abc&websiteId=W1', contentType: 'application/x-www-form-urlencoded', body: 'websiteId=W1&title=New%20Page&typeName=page' };
  const rec = recipeFromCall(call, { websiteId: 'W1', title: 'New%20Page', site: 'https://maple-river-k3d1.squarespace.com', at: 't' });
  assert.deepEqual(rec, { method: 'POST', path: '/api/x/new?websiteId={{websiteId}}', contentType: 'application/x-www-form-urlencoded', body: 'websiteId={{websiteId}}&title={{title}}&typeName=page', recordedOn: 'https://maple-river-k3d1.squarespace.com', at: 't', proven: false });
  const q = fillRecipe(rec, { websiteId: 'W2', title: 'A & B' });
  assert.deepEqual(q, { url: '/api/x/new?websiteId=W2', method: 'POST', raw: 'websiteId=W2&title=A%20%26%20B&typeName=page', contentType: 'application/x-www-form-urlencoded' });
  assert.deepEqual(fillRecipe({ method: 'POST', path: '/api/y', body: null }, { websiteId: 'W' }), { url: '/api/y', method: 'POST' });
  // the page list is read like practice.js pageList (children too)
  assert.deepEqual(pagesOf({ siteLayout: [{ identifier: 'mainNav', links: [{ title: 'F', urlId: 'f', collectionId: '1', children: [{ title: 'C', urlId: 'c', collectionId: '2' }] }] }] }),
    [{ group: 'mainNav', title: 'F', url: 'f', id: '1' }, { group: 'mainNav', title: 'C', url: 'c', id: '2' }]);
});

test('only the practice site or an own site; the probe finds the create call and never runs beside a build', () => {
  const config = { squarespace: { practiceSite: { url: 'https://p.squarespace.com/' } } };
  assert.deepEqual(allowedSite('https://p.squarespace.com', { config, ownSites: [] }), { ok: true, practice: true });
  assert.deepEqual(allowedSite('https://c.squarespace.com', { config, ownSites: [{ url: 'https://c.squarespace.com/' }] }), { ok: true, practice: false });
  assert.equal(allowedSite('https://other.squarespace.com', { config, ownSites: [] }).ok, false);
  const site = 'https://p.squarespace.com';
  const calls = [
    { method: 'POST', url: 'https://northfield-events.squarespace.com/api/v1/clanker/events', answer: '' },
    { method: 'POST', url: `${site}/api/v1/events`, answer: '' },
    { method: 'POST', url: `${site}/api/commondata/Something`, answer: '{"id":"zz"}' },
    { method: 'POST', url: `${site}/api/collections/new`, answer: '{"id":"6c01","urlId":"new-page"}' },
  ];
  assert.ok(NOISE.test(calls[0].url) && NOISE.test(calls[1].url));
  assert.equal(pickCreateCall(calls, ['6c01'], site).url, `${site}/api/collections/new`);
  assert.equal(pickCreateCall(calls, ['none'], site), null, 'two candidates and no id: nothing is guessed');
  assert.equal(pickCreateCall(calls.slice(0, 3), [], site).url, `${site}/api/commondata/Something`);
  const d = tmp();
  fs.writeFileSync(path.join(d, 'lock-x.squarespace.com.json'), JSON.stringify({ pid: 4242, at: new Date().toISOString() }));
  assert.equal(buildRunning({ dir: d, alive: () => true }).pid, 4242);
  assert.equal(buildRunning({ dir: d, alive: () => false }), null);
  assert.equal(buildRunning({ dir: d, alive: () => true, now: Date.now() + 4 * 3600e3 }), null, 'an old lock does not count');
});
