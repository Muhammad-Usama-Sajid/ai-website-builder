// Owner 9 Dec 2026: "Stacy publishes everything now as it is; faults are fixed later. Don't block it: allow the build
// and publish with remaining faults on the owner's card comment." = his board comment "OK FAULTS <page>" (or "all").
// The hard rules stay: publishing still needs "OK PUBLISH"; an owner-managed page is never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { faultsApproval, okComment } from '../squarespace/approvals.mjs';
import { doneRefusal } from '../scripts/grid-design.mjs';

const c = (text, o = {}) => ({ id: 'c1', from: 'board', text, ...o });

test('OK FAULTS: only the owner\'s board comment, naming the page (or "all"), approves building and publishing with faults left', () => {
  assert.deepEqual(okComment('OK FAULTS contact'), { kind: 'FAULTS', what: 'contact' });
  assert.ok(faultsApproval([c('OK FAULTS contact')], 'contact'));
  assert.ok(faultsApproval([c('OK FAULTS contact, home and masshealth')], 'home'));
  assert.ok(faultsApproval([c('OK FAULTS contact, home and masshealth')], 'masshealth'));
  assert.ok(faultsApproval([c('OK FAULTS all')], 'masshealth'));
  assert.ok(faultsApproval([c('OK FAULTS masshealth')], 'masshealth-v2'), 'a -vN copy of the named page');
  assert.equal(faultsApproval([c('OK FAULTS home')], 'contact'), null, 'another page');
  assert.equal(faultsApproval([c('OK FAULTS contact', { from: 'chat' })], 'contact'), null, 'never a chat\'s own word');
  assert.equal(faultsApproval([c('OK PUBLISH contact')], 'contact'), null, 'OK PUBLISH is not OK FAULTS');
});

test('done: the last round\'s faults refuse, unless the owner\'s OK FAULTS (the rounds and a fresh look still count)', () => {
  const rounds = [1, 2, 3].map((n) => ({ n, note: 'fixed things', faults: n === 3 ? 17 : 5, hash: 'abc' }));
  assert.match(doneRefusal(rounds, 'abc'), /has 17 fault\(s\).*OK FAULTS <page>/);
  assert.equal(doneRefusal(rounds, 'abc', { asIs: true }), null);
  assert.match(doneRefusal(rounds, 'xyz', { asIs: true }), /changed after round 3/);
  assert.match(doneRefusal(rounds.slice(0, 2), 'abc', { asIs: true }), /at least 3/);
});

test('the builder and the switch read OK FAULTS; the switch never renames, moves or hides an owner-managed page; OK PUBLISH stays', () => {
  const sw = fs.readFileSync(new URL('../squarespace/switch-pages.js', import.meta.url), 'utf8');
  assert.match(sw, /PR\.switchInputs\(\{ plan, build, menu: menu0, built, sitePages: list, managed, header \}\)/);
  assert.match(sw, /PR\.switchPlan\(\{ plan: fix\.plan, build: fix\.build, menu: fix\.menu, built, managed \}\)/);
  assert.ok(sw.indexOf('publishRefusal(clientId)') < sw.indexOf('practiceBrowser({ readOnly: dry })'), 'OK PUBLISH is checked before the browser opens');
  assert.match(sw, /!gatePassed\(clientId, p\.name\) && !asIs\(p\)/);
  assert.match(sw, /q\.group === 'mainNav' && !managed\.has\(q\.url\)/);
  assert.match(sw, /if \(!p\) \{ console\.log\(`  \/\$\{m\.page\}: left where it is/);
  assert.match(sw, /publishRefusal\(clientId\)/, 'OK PUBLISH is still needed');
  const b = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(b, /if \(asIs\) log\(`AS IS[\s\S]{0,200}else \(await import\('\.\/stop-tell\.mjs'\)\)\.assertNoOpenQuestion\(client, page\)/);
  assert.match(b, /assertNotOwnerManaged\(client, page\)/);
});

test('two OKs in ONE comment both count (Stacy\'s card: "OK FAULTS all OK PUBLISH home, masshealth, contact"); a free "Ok publish" does not', async () => {
  const { okComments, commentApproval } = await import('../squarespace/approvals.mjs');
  const { publishRefusal } = await import('../squarespace/hard-rules.mjs');
  const text = 'OK FAULTS all\nOK PUBLISH home, masshealth, contact';
  assert.deepEqual(okComments(text), [{ kind: 'FAULTS', what: 'all' }, { kind: 'PUBLISH', what: 'home, masshealth, contact' }]);
  assert.deepEqual(okComments('OK FAULTS all OK PUBLISH home'), [{ kind: 'FAULTS', what: 'all' }, { kind: 'PUBLISH', what: 'home' }]);
  assert.deepEqual(okComments('please OK PUBLISH home'), [], 'a comment that does not start with an OK');
  assert.deepEqual(okComments('Ok publish'), []);
  const now = Date.parse('2026-12-09T11:00:00Z'); const at = '2026-12-09T10:29:34Z';
  const cs = [c(text, { at })];
  assert.ok(faultsApproval(cs, 'home')); assert.ok(faultsApproval(cs, 'contact'));
  assert.equal(publishRefusal('x', { comments: cs, now }), null);
  assert.match(publishRefusal('x', { comments: [c('Ok publish', { at })], now }), /refused/);
  // a comment with several ACCEPTs approves each name (no longer one long "what")
  const acc = [{ id: 'a1', from: 'board', text: 'OK ACCEPT home seal on seam\nOK ACCEPT masshealth badge on seam' }];
  assert.equal(commentApproval(acc, 'a1', { kind: 'ACCEPT', name: 'masshealth badge on seam' }).ok, true);
  assert.equal(commentApproval(acc, 'a1', { kind: 'ACCEPT', name: 'contact form' }).ok, false);
  assert.equal(commentApproval(cs, 'c1', { kind: 'PUBLISH', name: 'masshealth' }).ok, true);
});

test('the switch\'s pages from the NEW build records: /<page> built by build-from-layout, a <page>-new-build beside the old page, a built page not in the plan; no menu.json = the plan order; owner-managed left out', async () => {
  const { switchPlan } = await import('../squarespace/page-rules.mjs');
  const plan = { pages: [{ slug: '/', title: 'Home' }, { slug: '/services', title: 'Services' }, { slug: '/masshealth', title: 'Masshealth' }] };
  const build = { pages: { home: { urlId: 'new-home' }, masshealth: { urlId: 'new-masshealth' } } };
  const r = switchPlan({ plan, build, menu: null, built: ['masshealth', 'contact', 'contact-v2', 'home-v2', 'zz-full-test', 'home-new-build'], managed: new Set(['services']) });
  assert.deepEqual(r.pages, [
    { name: 'home', now: 'home-new-build', title: 'Home', slug: 'home' },
    { name: 'masshealth', now: 'masshealth', title: 'Masshealth', slug: 'masshealth' },
    { name: 'contact', now: 'contact', title: 'contact', slug: 'contact' }]);
  assert.deepEqual(r.menu.map((m) => m.page), ['home', 'services', 'masshealth', 'contact']);
  assert.ok(r.notes.some((n) => /services: owner-managed/.test(n)) && r.notes.some((n) => /menu\.json missing/.test(n)) && r.notes.some((n) => /contact: built .* not in the design plan: added/.test(n)));
  const menu = [{ page: 'home', title: 'Home' }, { page: 'services', title: 'Services' }, { page: 'masshealth', title: 'MassHealth' }, { page: 'contact', title: 'Contact' }];
  const r2 = switchPlan({ plan, build, menu, built: ['masshealth', 'contact', 'home'], managed: new Set(['services']) });
  assert.deepEqual(r2.pages.map((p) => `${p.now}>${p.slug} ${p.title}`), ['home>home Home', 'masshealth>masshealth MassHealth', 'contact>contact Contact'], 'menu.json titles win; /home built in place');
  assert.deepEqual(switchPlan({ plan, build: {}, built: [] }).pages, [], 'nothing built: nothing switched');
});

test('the switch makes its inputs whole: a built page joins the plan, old pages no longer on the site leave build.json (kept under "dropped"), no menu.json = the approved header\'s links; /home built in place is not moved aside', async () => {
  const { switchInputs, switchPlan } = await import('../squarespace/page-rules.mjs');
  const plan = { pages: [{ slug: '/', title: 'Home' }, { slug: '/services', title: 'Services' }, { slug: '/masshealth', title: 'Masshealth' }] };
  const build = { pages: { home: { urlId: 'new-home' }, services: { urlId: 'new-services' }, masshealth: { urlId: 'new-masshealth' } } };
  const header = { items: [{ title: 'Home', href: '/' }, { title: 'Services', href: '/services' }, { title: 'MassHealth', href: '/masshealth' }, { title: 'Contact', href: '/contact' }, { title: 'Out', href: 'https://x.com' }] };
  const sitePages = [{ url: 'home' }, { url: 'services' }, { url: 'masshealth' }, { url: 'contact' }];
  const now = new Date('2026-12-09T12:00:00Z');
  const r = switchInputs({ plan, build, menu: null, built: ['masshealth', 'contact', 'home', 'contact-v2'], sitePages, managed: new Set(['services']), header, now });
  assert.deepEqual(r.plan.pages.map((p) => `${p.slug} ${p.title}`), ['/ Home', '/services Services', '/masshealth Masshealth', '/contact Contact']);
  assert.deepEqual(Object.keys(r.build.pages), []); assert.deepEqual(Object.keys(r.build.dropped), ['home', 'services', 'masshealth']);
  assert.deepEqual(r.menu, [{ page: 'home', title: 'Home' }, { page: 'services', title: 'Services' }, { page: 'masshealth', title: 'MassHealth' }, { page: 'contact', title: 'Contact' }]);
  assert.equal(r.changes.length, 5, r.changes.join('\n'));
  const sp = switchPlan({ plan: r.plan, build: r.build, menu: r.menu, built: ['masshealth', 'contact', 'home'], managed: new Set(['services']) });
  assert.deepEqual(sp.pages.map((p) => `${p.now}>${p.slug} ${p.title}`), ['home>home Home', 'masshealth>masshealth MassHealth', 'contact>contact Contact'], 'each page at its own address: no template move for /home');
  assert.deepEqual(switchInputs({ plan: r.plan, build: r.build, menu: r.menu, built: ['masshealth', 'contact', 'home'], sitePages, managed: new Set(['services']), header }).changes, [], 'whole inputs: nothing to write');
});

test('the builder under OK FAULTS: the live check\'s faults after the save are logged AS IS, not a BUILD FAILED (Stacy Contact); without it they still fail', () => {
  const b = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(b, /if \(live\.length && asIs\) log\(`AS IS[^\n]*\n\s*else if \(live\.length\) \{[\s\S]{0,300}throw new Error\(`BUILD FAILED - the live check/);
});

test('the menu order is made from the end, each page just above the next, and checked (Stacy: the menu came out reversed)', async () => {
  const { menuOrderMoves } = await import('../squarespace/page-rules.mjs');
  assert.deepEqual(menuOrderMoves(['contact', 'masshealth', 'home'], ['home', 'masshealth', 'contact']), [{ url: 'masshealth', above: 'contact' }, { url: 'home', above: 'masshealth' }]);
  assert.deepEqual(menuOrderMoves(['home', 'masshealth', 'contact'], ['home', 'masshealth', 'contact']), [], 'already in order: no move');
  assert.deepEqual(menuOrderMoves(['home', 'services', 'masshealth', 'contact'], ['home', 'masshealth', 'contact']), [], 'an owner-managed page between does not count');
  assert.deepEqual(menuOrderMoves(['masshealth', 'home', 'contact'], ['home', 'masshealth', 'contact']), [{ url: 'masshealth', above: 'contact' }], 'one move is enough');
  // every planned move, done on the list, gives the wanted order
  for (const nav of [['contact', 'masshealth', 'home'], ['masshealth', 'contact', 'home'], ['home', 'contact', 'masshealth']]) {
    const cur = [...nav]; for (const mv of menuOrderMoves(nav, ['home', 'masshealth', 'contact'])) { cur.splice(cur.indexOf(mv.url), 1); cur.splice(cur.indexOf(mv.above), 0, mv.url); }
    assert.deepEqual(cur, ['home', 'masshealth', 'contact'], nav.join());
  }
  const sw = fs.readFileSync(new URL('../squarespace/switch-pages.js', import.meta.url), 'utf8');
  assert.match(sw, /if \(got\.join\(\) !== urls\.join\(\)\) throw new Error\(`the menu order is/);
});
