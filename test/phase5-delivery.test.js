// PHASE 5 of the owner's 5-phase plan (11 Dec 2026): publish + delivery.
//  17 deliver-site.mjs: step 2 honours --dry (D1), the Trello card comes from the job, step 1 refuses without one (D2);
//  18 site-backup.mjs works on password / private (trial) sites;
//  19 the standing end-to-end rehearsal on the practice site (scripts/rehearsal.mjs) before every client publish.
// Neutral made-up data only (BAD-HABITS 18).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deliveryOptions, trelloKey } from '../server/delivery-approval.js';
import { isLockPage, chooseReader, backupSite, pageUrl } from '../squarespace/site-backup.mjs';
import { rehearsalPassed, rehearsalRefusal, stepVerdict, practiceInputs } from '../scripts/rehearsal.mjs';
import { switchPlan } from '../squarespace/page-rules.mjs';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const job = (extra = {}) => ({ id: 'c1', trello: { cardId: 'x1', shortLink: 'AbC123', url: 'https://trello.com/c/AbC123' }, ...extra });

// ---------------------------------------------------------------- 17 delivery
test('D1: step 2 (--approved) honours --dry from the command line (it ran for real before)', () => {
  const j = job({ deliveryReview: { argv: ['--site', 'https://s.example', '--pages', 'home:Home'], requestedAt: 't0' } });
  const dry = deliveryOptions(j, ['c1', '--approved', '--dry']);
  assert.equal(dry.dry, true);
  assert.ok(dry.argv.includes('--dry'));
  assert.ok(dry.argv.includes('--approved') && dry.argv.includes('--site'));
  const real = deliveryOptions(j, ['c1', '--approved']);
  assert.equal(real.dry, false);
  // a --dry kept from step 1 never makes step 2 dry by itself, and never sticks
  const kept = deliveryOptions(job({ deliveryReview: { argv: ['--site', 'https://s.example', '--dry'] } }), ['c1', '--approved']);
  assert.equal(kept.dry, false);
});

test('D2: the Trello card comes from the job; a wrong card and no card are refused; --no-trello is a choice', () => {
  const s1 = deliveryOptions(job(), ['c1', '--site', 'https://s.example']);
  assert.equal(s1.trello, 'AbC123'); assert.equal(s1.refusal, null);
  // step 2 after a step 1 that had no --trello: the job's card (Stacy, 9 Dec: "NOT posted")
  const s2 = deliveryOptions(job({ deliveryReview: { argv: ['--site', 'https://s.example'], trello: null } }), ['c1', '--approved']);
  assert.equal(s2.trello, 'AbC123'); assert.equal(s2.refusal, null);
  // a card address = its short link
  assert.equal(trelloKey('https://trello.com/c/AbC123/42-some-name'), 'AbC123');
  assert.equal(deliveryOptions(job(), ['c1', '--trello', 'https://trello.com/c/AbC123/x']).refusal, null);
  assert.match(deliveryOptions(job(), ['c1', '--trello', 'Zzz999']).refusal, /not this card's Trello card/);
  const none = deliveryOptions({ id: 'c2' }, ['c2', '--site', 'https://s.example']);
  assert.equal(none.trello, null); assert.match(none.refusal, /no Trello card known/);
  assert.equal(deliveryOptions({ id: 'c2' }, ['c2', '--no-trello']).refusal, null);
  assert.equal(deliveryOptions({ id: 'c2' }, ['c2', '--trello', 'Qq1']).trello, 'Qq1', 'a given card when the job has none');
});

test('deliver-site.mjs uses the options and refuses BEFORE the password, the videos and the board', () => {
  const src = read('../scripts/deliver-site.mjs');
  assert.match(src, /deliveryOptions\(job, argv0\)/);
  assert.doesNotMatch(src, /job\.deliveryReview\.argv \?\? \[\]\), '--approved', '--no-password', '--no-video'\]/, 'the old argv that dropped --dry');
  const refuse = src.indexOf('NOT SENT: ${refusal}');
  assert.ok(refuse > 0 && refuse < src.indexOf('// 1. password') && refuse < src.indexOf('requestReview(job'), 'refused before anything runs');
  assert.match(src, /DRY: a real run would REFUSE here/);
});

// ---------------------------------------------------------------- 18 backup of password / trial sites
const LOCK = '<html><head><title>Some Site &mdash; Secure</title></head><body><script>visitorFormContext</script><input type="password"></body></html>';
const PAGE = (body = '') => `<html><head><title>Home &mdash; Some Site</title><link rel="stylesheet" type="text/css" href="https://static.example/static/versioned-site-css/a/b/site.css?nocustom=true"></head><body class="primary-button-style-solid"><script>Static.SQUARESPACE_CONTEXT = {"templateId":"t1","website":{"siteTitle":"Some Site"},"tweakJSON":{"header-logo-height":"40px"}};</script><header class="header" id="header" data-section-theme="white"><div class="header-display-desktop"><div class="header-nav-item"><a href="/about">About</a></div></div></header><section data-section-id="s1">${body}</section><footer class="sections" id="footer-sections"><section data-section-id="f1"><div class="fe-block x">Footer words</div></section></footer></body></html>`;
const CSS = ':root{--white-hsl:0,0%,100%;--black-hsl:0,0%,0%;--heading-font-size:4rem}.white,[data-section-theme="white"]{--siteBackgroundColor:hsla(var(--white-hsl),1)}';

test('the lock screen is known: 401, a "— Secure" title, the private-site screen; a real page is not', () => {
  assert.equal(isLockPage(401, LOCK), true);
  assert.equal(isLockPage(200, LOCK), true);
  assert.equal(isLockPage(200, '<title>X</title><body>This site is currently private.</body>'), true);
  assert.equal(isLockPage(200, PAGE()), false);
  assert.equal(pageUrl('https://s.example/', 'home'), 'https://s.example/');
  assert.equal(pageUrl('https://s.example', 'about'), 'https://s.example/about');
});

test('the backup reader takes the first way that shows the real page (public -> password -> signed in)', async () => {
  const opened = [];
  const way = (how, answer) => ({ how, open: async () => { opened.push(how); return { get: async () => answer, close: () => opened.push(`close ${how}`) }; } });
  const r = await chooseReader('https://s.example', [way('public', { status: 401, text: LOCK }), way('password', { status: 200, text: LOCK }), way('signed in', { status: 200, text: PAGE() })]);
  assert.equal(r.how, 'signed in');
  assert.deepEqual(r.tried.map((t) => t.how), ['public', 'password']);
  assert.ok(opened.includes('close public') && opened.includes('close password'), 'the ways that failed are closed');
  // the public way first when the site is open: nothing else opened
  opened.length = 0;
  const open = await chooseReader('https://s.example', [way('public', { status: 200, text: PAGE() }), way('password', { status: 200, text: PAGE() })]);
  assert.equal(open.how, 'public'); assert.deepEqual(opened, ['public']);
  // no way shows it: a clear stop, never a backup of the lock screen
  await assert.rejects(chooseReader('https://s.example', [way('public', { status: 401, text: LOCK }), way('password', { status: 200, text: LOCK })]), /NO BACKUP: no way read the real page/);
});

test('backupSite writes the same files through any reader (and the read way), and refuses a lock screen', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
  const get = async (u) => (/site\.css/.test(u) ? CSS : PAGE('<p>words</p>'));
  const s = await backupSite({ site: 'https://s.example', out, list: 'home,about', get, how: 'signed in', log: () => {} });
  assert.equal(s.pages, 2); assert.equal(s.footerSections, 1); assert.equal(s.menu, 1);
  for (const f of ['pages/home.html', 'pages/about.html', 'site.css', 'site-context.json', 'site-styles.json', 'header.json', 'footer.html', 'footer.json', 'read-how.json']) assert.ok(fs.existsSync(path.join(out, f)), f);
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'read-how.json'), 'utf8')).how, 'signed in');
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'site-styles.json'), 'utf8')).palette.white.hex, '#FFFFFF');
  const out2 = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
  await assert.rejects(backupSite({ site: 'https://s.example', out: out2, list: 'home', get: async () => LOCK, log: () => {} }), /lock screen came back/);
  assert.equal(fs.existsSync(path.join(out2, 'pages', 'home.html')), false);
});

// ---------------------------------------------------------------- 19 the standing rehearsal
test('the rehearsal counts only when it passed on this tool code', () => {
  assert.match(rehearsalPassed({ last: null, fingerprint: 'f1' }).why, /never run/);
  assert.match(rehearsalPassed({ last: { ok: false, at: 't', why: 'footer' }, fingerprint: 'f1' }).why, /FAILED/);
  assert.match(rehearsalPassed({ last: { ok: true, at: 't', fingerprint: 'f0' }, fingerprint: 'f1' }).why, /code changed/);
  assert.equal(rehearsalPassed({ last: { ok: true, at: 't', fingerprint: 'f1' }, fingerprint: 'f1' }).ok, true);
});

test('a REAL client publish refuses without a passed rehearsal; the practice site itself is the rehearsal', () => {
  const bad = { last: null, fingerprint: 'f1', practice: 'practice1' };
  assert.match(rehearsalRefusal('client1', bad), /needs a passed end-to-end rehearsal/);
  assert.equal(rehearsalRefusal('practice1', bad), null);
  assert.equal(rehearsalRefusal('client1', { last: { ok: true, at: 't', fingerprint: 'f1' }, fingerprint: 'f1', practice: 'practice1' }), null);
  const src = read('../squarespace/switch-pages.js');
  const at = src.indexOf('rehearsalRefusal(clientId)');
  assert.ok(at > 0 && at < src.indexOf('practiceBrowser({'), 'checked before the browser opens');
  assert.match(src.slice(at - 200, at), /if \(!dry\)/, 'a dry switch is never refused by it');
});

test('a DRY switch writes nothing (it wrote design.json / build.json / menu.json before)', () => {
  const src = read('../squarespace/switch-pages.js');
  assert.match(src, /if \(fix\.changes\.length && !dry\) \{\s*const stamp/);
  assert.match(src, /Inputs a real run would make whole \(nothing written now\)/);
});

test('the practice inputs put the full test page in the switch plan and the menu (a zz- page by plan, not by guess)', () => {
  const inp = practiceInputs({ page: 'zz-sample', title: 'ZZ Sample' });
  const sp = switchPlan({ plan: inp['design.json'].plan, menu: inp['menu.json'], built: ['zz-sample', 'zz-other'] });
  assert.deepEqual(sp.pages.map((p) => [p.name, p.now, p.slug]), [['zz-sample', 'zz-sample', 'zz-sample']]);
  assert.deepEqual(sp.menu, [{ page: 'zz-sample', title: 'ZZ Sample' }]);
  assert.deepEqual(inp['photos-skipped.json'], { skipped: [] });
});

test('a rehearsal step passes only on exit 0 with the words it must show', () => {
  assert.equal(stepVerdict({ code: 0, out: 'DRY RUN (nothing saved): ok' }, [/DRY RUN \(nothing saved\)/]).ok, true);
  assert.match(stepVerdict({ code: 1, out: 'a\nSwitch stopped: x' }).why, /exit 1/);
  assert.match(stepVerdict({ code: 0, out: 'done' }, [/Plan:/]).why, /missing/);
  assert.match(stepVerdict({ code: 0, out: 'Plan:\nSwitch stopped' }, [/Plan:/], [/Switch stopped/]).why, /shows/);
});

// practice rehearsal, 11 Dec 2026: a real footer save put a 6-block plan over the 13-block approved footer; the compare
// ran only after the save. Now the PLAN is compared first. Owner 14 Dec 2026 ("Remove this rule OK FAULTS footer"): a
// difference is a NOTE, it never stops the save or the rehearsal and never asks for "OK FAULTS footer"
const ROOT_F = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('the footer plan is compared BEFORE a save; a difference is a note (no OK FAULTS footer, no rehearsal stop)', () => {
  const src = fs.readFileSync(path.join(ROOT_F, 'squarespace', 'build-footer.mjs'), 'utf8');
  const pre = src.indexOf('planFooterItems(client)'); const save = src.indexOf('await buildFooter(client, { write })');
  assert.ok(pre > 0 && save > pre, 'the plan check runs before the save');
  assert.doesNotMatch(src, /NOT SAVED: fix the footer plan/, 'the old stop is gone');
  assert.doesNotMatch(src, /faultsOk\(client, 'footer'\)/, 'no OK FAULTS footer is asked');
  assert.match(src, /NOTE: fix these in the footer plan/);
  const reh = fs.readFileSync(path.join(ROOT_F, 'scripts', 'rehearsal.mjs'), 'utf8');
  assert.ok(!reh.includes('[/a real run would REFUSE/]))) return record(false, `footer'), 'the rehearsal does not stop on a footer difference');
});
