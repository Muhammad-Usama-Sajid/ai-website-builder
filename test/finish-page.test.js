// finish-page.mjs: ONE command with every check, and the gate that stops signing / delivery (owner, 1 Dec 2026, after
// Harbor Health: 13 signed pages were far from the design - old header and footer, labels, phone spacing).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FIXES, fixHint, quickDir, lookItems, matchItems, partsItems, sitePartItems, linkItems, finishOk, notFinished, pageNamesOf, splitItems, acceptedFor, designHasHover, isLockScreen, unlock, LOCKED } from '../squarespace/finish-page.mjs';
import { CHECK_VERSION, startSite } from '../squarespace/check-version.mjs';

// a fake page for unlock(): a lock screen that opens (or not) with the visitor password
const fakeSite = (rightPassword) => {
  const s = { locked: true, typed: '', gotos: 0 };
  const page = {
    locator: (sel) => ({
      count: async () => (sel.includes('password') ? (s.locked ? 1 : 0) : (s.locked ? 0 : 9)),
      first: () => ({ fill: async (v) => { s.typed = v; }, press: async () => { if (s.typed === rightPassword) s.locked = false; } }),
    }),
    waitForTimeout: async () => {}, goto: async () => { s.gotos += 1; },
  };
  return { s, page };
};

test('a password-protected site is opened as a visitor, never measured as the lock screen (Bloom Home 1 Dec: 115 false items)', async () => {
  assert.equal(isLockScreen(1, 0), true);
  assert.equal(isLockScreen(1, 9), false); // a page that has its own password field (a form) is not a lock screen
  assert.equal(isLockScreen(0, 0), false);
  const ok = fakeSite('123');
  assert.equal(await unlock(ok.page, 'https://x/new-home', '123'), 'unlocked');
  assert.equal(ok.s.gotos, 1, 'the page is loaded again after the password');
  const open = fakeSite('123'); open.s.locked = false;
  assert.equal(await unlock(open.page, 'https://x/', '123'), 'open');
  const bad = fakeSite('other');
  await assert.rejects(() => unlock(bad.page, 'https://x/', '123'), (e) => e.message === LOCKED, 'ONE clear error, not 100 false items');
  for (const f of ['../squarespace/finish-page.mjs', '../squarespace/parts-check.mjs']) {
    assert.match(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), /await unlock\(|= await unlock\(/, `${f} unlocks the built page`);
  }
});

const DESIGN = '<header><a>Harbor Health</a><nav><a>Home</a><a>About</a><a class="btn">Book a Consultation</a></nav></header>'
  + '<main><section>x</section></main><footer><p>Practice</p><a>About</a><p>401-599-1202</p></footer>';

test('the OLD header and footer of a live site are items (Wellness 1 Dec: the parts check never looked at them)', () => {
  const old = sitePartItems(DESIGN, { headerText: 'Harbor Health Home Root Cause Medicine Payment Options Schedule Consultation', footerText: 'Harbor Health DBA THE BEAUTY NP Location 1', headerLinks: ['Home', 'Root Cause Medicine', 'Payment Options'] });
  assert.ok(old.some((t) => /^SITE HEADER: .*missing.*About.*Book a Consultation/.test(t)), old.join('\n'));
  assert.ok(old.some((t) => /^SITE HEADER: 2 menu item\(s\) not in the design.*Root Cause Medicine/.test(t)), old.join('\n'));
  assert.ok(old.some((t) => /^SITE FOOTER: .*missing.*Practice/.test(t)), old.join('\n'));
  const good = sitePartItems(DESIGN, { headerText: 'Harbor Health  Home  About  Book a Consultation', footerText: 'Practice About 401-599-1202', headerLinks: ['Home', 'About', 'Book a Consultation'] });
  assert.deepEqual(good, []);
  assert.ok(sitePartItems(DESIGN, { headerText: '', footerText: 'x' })[0].includes('no header at all'));
});

test('the quick.mjs report folder is found with or without the pictures note (first real run failed on it)', () => {
  assert.equal(quickDir('x\n[20s] done: C:\\q\\new-home\\2026-11-30T23-47-49-238Z (3 pictures)\n'), 'C:\\q\\new-home\\2026-11-30T23-47-49-238Z');
  assert.equal(quickDir('[13s] done: C:\\q\\new-home\\T1'), 'C:\\q\\new-home\\T1');
  assert.equal(quickDir('crashed'), null);
});

test('look faults of every width and marked spaces become items', () => {
  const items = lookItems({ 1024: { faults: [{ type: 'broken-word', ids: 'yui_3_17_2_1_1_106288', px: 2, text: 'Aesthetics' }] }, 390: { faults: [] } });
  assert.deepEqual(items, ['LOOK 1024px broken-word 2px "Aesthetics" [106288]']);
  // the spacing now comes from design-match.mjs ("ITEM ..." lines; 1 Dec 2026)
  const m = matchItems('=== home at 390px\n  s3 Care ...\nITEM SPACE HEIGHT 390px s3 "Care": design 200px, built 420px (+220px; allowed 24px)\nACCEPTED CODE s7 "Words" (90% code) is coded by the owner\'s word: x\nSECTIONS 9\nitems: 1');
  assert.deepEqual(m.items, ['SPACE HEIGHT 390px s3 "Care": design 200px, built 420px (+220px; allowed 24px)']);
  assert.equal(m.sections, 9); assert.equal(m.accepted.length, 1);
  // parts faults keep the width they were found at
  assert.deepEqual(partsItems('home desktop: 1 FAULT(S) (x)\n  - TEXT STYLE big: 1 text(s)\nhome phone: 1 FAULT(S) (x)\n  - TEXT STYLE big: 2 text(s)\nPARTS CHECK FAILED'),
    ['PARTS TEXT STYLE big: 1 text(s) [at 1440px]', 'PARTS TEXT STYLE big: 2 text(s) [at 390px]']);
});

test('a link to another site must open in a new tab; a broken own link is an item', () => {
  const items = linkItems([
    { href: 'https://my.practicebetter.io/#/x', text: 'Book a Consultation', target: '' },
    { href: 'https://my.practicebetter.io/#/y', text: 'Book', target: '_blank' },
    { href: 'https://www.harborhealth.example/new-about', text: 'About', target: '', status: 200 },
    { href: 'https://www.harborhealth.example/new-gone', text: 'Gone', target: '', status: 404 },
    { href: 'tel:+14015991202', text: '401', target: '' }], 'www.harborhealth.example');
  assert.equal(items.length, 2, items.join('\n'));
  assert.match(items[0], /another site opens in the same tab: "Book a Consultation"/);
  assert.match(items[1], /broken \(HTTP 404\)/);
});

test('accepted marks are kept apart (with their reason) and do not count', () => {
  const { open, ok } = splitItems(['LOOK 1440px block-gap 7px "Featured"', 'SITE HEADER: x'], acceptedFor([{ pattern: 'block-gap 7px "Featured"', reason: 'the design has it', widths: [1440] /* gate batch 2 Dec: an entry names its widths */ }, { pattern: 'SITE', page: 'about', reason: 'other page' }], 'home'));
  assert.deepEqual(open, ['SITE HEADER: x']); assert.equal(ok.length, 1);
  // PHASE 2 (3 Dec 2026): a SPILL (cut / overlapping text) is ALWAYS-FAIL now: the same kind of entry no longer hides it (old: accepted)
  assert.deepEqual(splitItems(['LOOK 1440px spill 7px "Featured"'], acceptedFor([{ pattern: 'spill 7px "Featured"', reason: 'the design overlaps', widths: [1440] }], 'home')).open, ['LOOK 1440px spill 7px "Featured"']);
});

test('THE GATE: open items, a step that did not run, or no look after the check = not finished', () => {
  const base = { open: [], steps: [{ name: 'look', ran: true }], checkVersion: CHECK_VERSION, checkedAt: '2026-12-01T05:00:00Z', lookedAt: '2026-12-01T05:10:00Z' };
  assert.equal(finishOk(base), true);
  assert.equal(finishOk({ ...base, open: ['SITE HEADER: old menu'] }), false);
  assert.equal(finishOk({ ...base, steps: [{ name: 'space', ran: false }] }), false);
  assert.equal(finishOk({ ...base, lookedAt: undefined }), false);
  assert.equal(finishOk({ ...base, lookedAt: '2026-12-01T04:00:00Z' }), false);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-'));
  const f = path.join(data, 'clients', 'c1', 'pages', 'finish', 'home.json'); fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(base));
  startSite('c1', { data }); // PHASE 2: the site's check version (a report counts only with it)
  assert.deepEqual(pageNamesOf(['new-home:Home', '/new-about:About', ':Home']), ['home', 'about', 'home']);
  assert.deepEqual(notFinished('c1', ['new-home:Home', 'new-about:About'], { data }), ['about']);
});

test('deliver-site.mjs refuses before anything is sent when a page is not finished (no flag skips it)', () => {
  const src = fs.readFileSync(new URL('../scripts/deliver-site.mjs', import.meta.url), 'utf8');
  const gate = src.indexOf('notFinished(jobId, pages)');
  assert.ok(gate > 0, 'the finish gate is in deliver-site.mjs');
  assert.ok(gate < src.indexOf('// 1. password'), 'the gate comes before the password, videos and the Trello message');
  assert.match(src, /NOT DELIVERED: every page needs a clean finish check/);
  const sign = fs.readFileSync(new URL('../squarespace/parts-check.mjs', import.meta.url), 'utf8');
  assert.match(sign, /refused: the page has no clean FINISH check/);
});

test('every kind of item names the tool that fixes it, and that tool exists (the tool knows what it has)', () => {
  const samples = ['SITE HEADER: 14 design text(s) missing', 'SITE FOOTER: 20 design text(s) missing', 'SPACE 390px 3 Care << height', 'LOOK 1440px face-cut 12px',
    'LOOK 1024px box-edge 0px "Family"', 'LOOK 1024px broken-word 2px "Aesthetics"', 'LOOK 1024px block-gap 11px', 'LOOK 1440px spill 7px', 'PARTS TEXT COLOUR x', 'PARTS MISSING text',
    'LINK to another site opens in the same tab: "Book"', 'LINK broken (HTTP 404): "x"', 'LINK not clickable (something on top): x', 'HOVER the design has hover effects', 'STEP look DID NOT RUN (x)'];
  for (const s of samples) assert.ok(fixHint(s).length > 20, `no fix hint for: ${s}`);
  // the small details (1 Dec) each name their OWN fixer, not the general "part missing" hint
  assert.match(fixHint('PARTS TEXT STYLE capitals: 14 text(s) are CAPITALS in the design'), /meta-labels-style\.mjs/);
  assert.match(fixHint('PARTS TEXT STYLE tight: 4 text(s) have TIGHTER lines'), /set-heading-lineheight\.mjs/);
  assert.match(fixHint('PARTS TEXT STYLE big: 10 text(s) are much BIGGER'), /site-styles-data\.mjs/);
  // 3 Dec 2026 (owner rule NO HIDDEN CODE): the default fix of a size is the NEAREST NATIVE style (recipes/native-text.mjs),
  // never the design's size inline (recipes/text-style.mjs: the editor ignores it) and never a code block ("Lead paragraph")
  assert.match(fixHint('PARTS TEXT STYLE small: 7 text(s) are SMALLER'), /recipes\/native-text\.mjs/);
  assert.doesNotMatch(fixHint('PARTS TEXT STYLE small: 7 text(s) are SMALLER'), /inline on the NATIVE|designStyle/);
  assert.doesNotMatch(fixHint('PARTS TEXT STYLE tight: 4 text(s) have TIGHTER lines'), /text-style\.mjs designStyle/);
  assert.doesNotMatch(fixHint('TEXT SIZE 1440px s1: 2 text(s)'), /exact size inline/);
  assert.match(fixHint('CODE RULE inline text style [block b1]: font-size -> native'), /native-text\.mjs/);
  assert.doesNotMatch(fixHint('PARTS TEXT STYLE tight: 4 text(s) have TIGHTER lines'), /code block with the design/);
  // 2 Dec 2026 (owner: no code blocks for lines): a thin native shape / line block, never a code block rule
  assert.match(fixHint('PARTS SHORT LINES: the design has 6 short line(s)'), /NATIVE SHAPE block/);
  assert.doesNotMatch(fixHint('PARTS SHORT LINES: the design has 6 short line(s)'), /a code block rule/);
  assert.match(fixHint('PARTS BUTTON ARROWS: the design has 19'), /arrow/);
  const root = new URL('../', import.meta.url);
  // a hint names squarespace/<tool> (or recipes/<tool>, or the bare name), or scripts/<tool> when it says so
  for (const [, hint] of FIXES) for (const m of hint.matchAll(/(scripts\/|squarespace\/)?((?:recipes\/)?[a-z0-9-]+\.(?:mjs|js|py))(?![a-z])/g)) {
    const dir = m[1] === 'scripts/' ? 'scripts' : 'squarespace';
    assert.ok(fs.existsSync(new URL(`${dir}/${m[2]}`, root)), `the fix hint names a tool that does not exist: ${m[1] ?? ''}${m[2]}`);
  }
});

test('hover effects in the design make the hover step ask for a check', () => {
  assert.equal(designHasHover('.card:hover{transform:translateY(-4px)}'), true);
  assert.equal(designHasHover('a:hover{color:red}'), false);
});

// 1 Dec 2026 (Lumo's Home 1440: 9 photos empty in the whole-page picture): the picture waits for every shown photo.
import { settleImages } from '../squarespace/finish-page.mjs';
test('whole-page pictures wait until every shown photo has loaded', () => {
  const img = (o) => ({ offsetWidth: 300, offsetHeight: 200, complete: true, naturalWidth: 800, src: 'https://x/a.jpg', currentSrc: 'https://x/a.jpg', ...o });
  const run = (images) => { globalThis.document = { images }; globalThis.getComputedStyle = () => ({ visibility: 'visible' }); try { return settleImages(); } finally { delete globalThis.document; delete globalThis.getComputedStyle; } };
  assert.equal(run([img(), img()]), true);
  assert.equal(run([img(), img({ complete: false })]), false, 'a photo still loading');
  assert.equal(run([img({ src: 'data:image/gif;base64,R0', currentSrc: '' })]), false, 'a lazy placeholder');
  assert.equal(run([img({ complete: false, offsetWidth: 0 })]), true, 'a hidden photo does not block');
});

// 1 Dec 2026 (Bloom Home 390, Lumo's Home 1440): ONE wait for lazy photos, used by the pictures AND the parts count.
import { settlePage } from '../squarespace/finish-page.mjs';
test('settlePage scrolls screen by screen, waits for the photos, retries the unloaded ones; both checks use it', async () => {
  const log = { scrolls: [], waits: 0, retries: 0 };
  let loadedAfterRetry = false;
  const page = {
    viewportSize: () => ({ width: 390, height: 800 }),
    evaluate: async (fn, v) => { if (typeof v === 'number') { log.scrolls.push(v); return 2400; } if (/scrollIntoView/.test(String(fn))) { log.retries += 1; loadedAfterRetry = true; } return undefined; },
    waitForTimeout: async () => { log.waits += 1; },
    waitForFunction: async () => { if (!loadedAfterRetry) throw new Error('timeout'); },
  };
  assert.equal(await settlePage(page, { maxMs: 10 }), true);
  assert.deepEqual(log.scrolls.slice(0, 4), [0, 640, 1280, 1920], 'steps of 80% of the screen height');
  assert.ok(log.scrolls.at(-1) >= 2400, 'down to the end of the page');
  assert.equal(log.retries, 1, 'unloaded photos are brought into view once more');
  const never = { ...page, waitForFunction: async () => { throw new Error('timeout'); } };
  loadedAfterRetry = false;
  assert.equal(await settlePage(never, { maxMs: 10 }), false);
  for (const f of ['../squarespace/finish-page.mjs', '../squarespace/parts-check.mjs']) {
    assert.match(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), /settlePage\((p|tab)\)/, `${f} waits with settlePage`);
  }
});

// 1 Dec 2026 (Bloom chat): a crashed step said only "Node.js v24.21.0"; a page-load timeout under CPU load left a
// step unrun. Now: the first error line, and every step is tried once more.
test('whyFailed gives the first error line, not Node\'s version line', async () => {
  const { whyFailed } = await import('../squarespace/finish-page.mjs');
  const err = 'file:///x.mjs:12\n  throw e;\n  ^\n\nTypeError: Cannot read properties of undefined (reading \'x\')\n    at f (x.mjs:12:3)\n\nNode.js v24.21.0';
  assert.equal(whyFailed({ err, out: '' }), "TypeError: Cannot read properties of undefined (reading 'x')");
  assert.equal(whyFailed({ err: '', out: 'loading\nSTOPPED: page.goto: Timeout 90000ms exceeded.' }), 'STOPPED: page.goto: Timeout 90000ms exceeded.');
  assert.equal(whyFailed({ err: '\nNode.js v24.21.0', out: 'last real line' }), 'last real line');
});

test('a failed finish step is tried once more', () => {
  const src = fs.readFileSync(new URL('../squarespace/finish-page.mjs', import.meta.url), 'utf8');
  assert.match(src, /trying again once/);
  assert.doesNotMatch(src, /\(r\.err \|\| r\.out\)\.trim\(\)\.split\('\n'\)\.pop\(\)/);
});

// 1 Dec 2026 (Lumo's footer): design texts with &bull; / &copy; are compared as the signs the page shows.
import { textsOf } from '../squarespace/finish-page.mjs';
test('design texts are decoded (&bull; &copy;) before the header/footer compare', () => {
  assert.deepEqual(textsOf('<footer><p>Coffee &bull; Gelato</p><span>&copy; 2026 Lumo&#39;s NYC</span></footer>'), ['Coffee • Gelato', "© 2026 Lumo's NYC"]);
  const items = sitePartItems('<footer><p>Coffee &bull; Gelato</p><span>&copy; 2026 Lumo\'s NYC</span></footer>', { headerText: 'x', footerText: "COFFEE • GELATO © 2026 Lumo's NYC" });
  assert.deepEqual(items, []);
});
