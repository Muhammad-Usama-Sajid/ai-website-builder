// The finish gate on a PRIVATE site (2 Dec 2026, TEST SITE Quillmoor on the practice site: a visitor password needs a
// paid upgrade, so a visitor sees only "Private Site"; the parts and site steps measured that screen: 50 parts items,
// "the built page has no header / footer"). Now the page is read SIGNED IN in the shared browser, in its own frame
// (header and footer included), only when the visitor view is the private screen, and the report says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { unlock, isPrivateScreen, PRIVATE_NOTE, LOCKED } from '../squarespace/finish-page.mjs';

// a fake page: a lock box first; after the password the site shows `after` ('private' | 'page' | 'lock')
const fakeSite = (after) => {
  const s = { stage: 'lock', typed: '' };
  const page = {
    locator: (sel) => ({
      count: async () => (sel.includes('password') ? (s.stage === 'lock' ? 1 : 0) : (s.stage === 'page' ? 9 : 0)),
      first: () => ({ fill: async (v) => { s.typed = v; }, press: async () => { s.stage = after; } }),
    }),
    evaluate: async () => (s.stage === 'private' ? 'Private Site\nThis site is currently private. If you’re the owner or contributor, log in.' : ''),
    waitForTimeout: async () => {}, goto: async () => {},
  };
  return page;
};

test('the private-site screen is told apart from a page and from the password lock box', () => {
  assert.equal(isPrivateScreen('Private Site\nThis site is currently private. If you’re the owner or contributor, log in.', 0), true);
  assert.equal(isPrivateScreen('Private Site', 0), true);
  assert.equal(isPrivateScreen('', 0), false, 'the lock box alone (no text) is the password screen');
  assert.equal(isPrivateScreen('This site is currently private.', 6), false, 'a page with sections is a page, whatever it says');
  assert.equal(isPrivateScreen('Our private site tours', 0), false);
});

test('unlock() says "private" for the Private Site screen (the old code returned "unlocked" and the screen was measured)', async () => {
  assert.equal(await unlock(fakeSite('private'), 'https://x/zz-page', '123'), 'private');
  assert.equal(await unlock(fakeSite('page'), 'https://x/zz-page', '123'), 'unlocked');
  await assert.rejects(() => unlock(fakeSite('lock'), 'https://x/zz-page', '123'), (e) => e.message === LOCKED, 'a wrong visitor password stays ONE clear item');
});

test('the parts and site steps read a private site signed in, header and footer in the frame, and say so', () => {
  const fp = fs.readFileSync(new URL('../squarespace/finish-page.mjs', import.meta.url), 'utf8');
  const pc = fs.readFileSync(new URL('../squarespace/parts-check.mjs', import.meta.url), 'utf8');
  assert.equal(PRIVATE_NOTE, '(read signed in: private site)');
  // finish-page readBuilt: only when unlock() said private; header / footer / links / nav read from that frame
  assert.match(fp, /if \(out\.lock === 'private'\) \{[\s\S]*?signedInView\(url[\s\S]*?T = sv\.frame/);
  assert.match(fp, /await T\.evaluate\((\(\)|\(\{ roots, marker \}\)) => \{\s*const h = document\.querySelector\('header'\); const f = document\.querySelector\('footer, #footer-sections'\)/);
  assert.match(fp, /T\.evaluate\(clickTest\)/); assert.match(fp, /T\.evaluate\(navRows\)/);
  assert.match(fp, /stitchFrame\(sv\.view, sv\.frame\)/, 'the built whole-page pictures come from the signed-in frame');
  assert.match(fp, /notes\.parts = PRIVATE_NOTE/); assert.match(fp, /notes\.site = PRIVATE_NOTE/);
  // the signed-in view is the same-origin frame design-match.mjs / quick.mjs use
  assert.match(fp, /robots\.txt`[\s\S]{0,800}createElement\('iframe'\)/);
  // parts-check: the same, only for 'private'
  assert.match(pc, /const lock = await unlock\(b, url\);[\s\S]*?if \(lock === 'private'\) \{[\s\S]*?signedInView\(url, \{ width \}\)[\s\S]*?sv\.frame\.evaluate\(inventory\)/);
  assert.match(pc, /console\.log\(`\$\{page\} \$\{view\}: \$\{PRIVATE_NOTE\}`\)/);
});
