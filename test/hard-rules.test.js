// W6 (owner, 5 Dec 2026): "Mechanical rules: make sure a check enforces each one (write the missing checks, with
// tests)". The hard rules of CLAUDE.md that had no check before: Bloom never touched, publish / switch only with his OK,
// never the video editor's name, at most 2 code sections a page; and his two small checks: parts that overlap at 1024
// are a real fault, zz- proof pages are removed after each proof (test/proof-pages.test.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { recentOk, bloomRefusal, publishRefusal, bannedWords, bannedHits, assertNoBanned, scanBanned, finalCards } from '../squarespace/hard-rules.mjs';

const BLOOM_CARD = finalCards()[0]; // the final card of config.json (Bloom)
import { assertPageSave, assertCssSave } from '../squarespace/code-rules.mjs';
import { checkExpanded, isCodeSection } from '../scripts/layout-check.mjs';
import { expandPage } from '../squarespace/layout-list.mjs';
import { designRoomFaults } from '../scripts/design-from-layout.mjs';

const now = Date.parse('2026-12-05T20:00:00Z');
const own = (text, hoursAgo = 1) => ({ id: `c${hoursAgo}`, at: new Date(now - hoursAgo * 3600e3).toISOString(), text, by: 'owner', from: 'board' });

test('Bloom: every change refused without the owner\'s recent "OK BLOOM" board comment', () => {
  if (!BLOOM_CARD) return; // no final card now: the owner lifted Bloom's final mark (18 Dec 2026, config finalCardsWhy)
  assert.match(bloomRefusal(BLOOM_CARD, { comments: [], now }), /this site is FINAL/);
  assert.ok(BLOOM_CARD, 'config.json finalCards holds the Bloom card');
  assert.equal(bloomRefusal(BLOOM_CARD, { comments: [own('OK BLOOM fix the footer link')], now }), null, 'his word within 24 hours');
  assert.match(bloomRefusal(BLOOM_CARD, { comments: [own('OK BLOOM old', 30)], now }), /this site is FINAL/, 'an OK older than 24 hours does not count');
  assert.match(bloomRefusal(BLOOM_CARD, { comments: [{ ...own('OK BLOOM x'), by: undefined, from: undefined }], now }), /this site is FINAL/, 'only his own board comment counts');
  assert.equal(bloomRefusal('mz9c1e90d286', { comments: [], now }), null, 'other cards are not touched by this rule');
  // the save step itself refuses while the real Bloom card has no recent "OK BLOOM" comment (18 Dec 2026: the owner
  // wrote "OK BLOOM revision"; for 24 hours the save is his to allow, so the test checks the refusal only without it)
  if (bloomRefusal(BLOOM_CARD) !== null) {
    assert.throws(() => assertPageSave('{}', '{}', { clientId: BLOOM_CARD }), /this site is FINAL/);
    assert.throws(() => assertCssSave('', '', { clientId: BLOOM_CARD }), /this site is FINAL/);
  }
});

test('publish / switch pages only with the owner\'s "OK PUBLISH" (switch-pages.js asks before it opens the browser)', () => {
  assert.match(publishRefusal('a', { comments: [], now }), /OK PUBLISH/);
  assert.equal(publishRefusal('a', { comments: [own('OK PUBLISH all pages')], now }), null);
  assert.equal(recentOk([own('OK SWITCH x')], 'PUBLISH', { now }), null, 'another kind of OK is not this one');
  const src = fs.readFileSync(new URL('../squarespace/switch-pages.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(src.indexOf('publishRefusal(clientId)') > 0 && src.indexOf('publishRefusal(clientId)') < src.indexOf("const { hidden, ctx } = await practiceBrowser({ readOnly: dry });\n  if (!dry) startRun('switch-pages'"), 'checked before anything opens');
});

test('the banned name: read from data/private, whole words in any case, refused without repeating it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banned-'));
  const file = path.join(dir, 'banned-words.txt');
  fs.writeFileSync(file, '# the owner fills this\nFoo Cut\nzed\n');
  const words = bannedWords({ file });
  assert.deepEqual(words, ['Foo Cut', 'zed']);
  assert.deepEqual(bannedWords({ file: path.join(dir, 'none.txt') }), [], 'no file = nothing banned');
  assert.deepEqual(bannedHits('made with foo   cut today', words), ['Foo Cut']);
  assert.deepEqual(bannedHits('zedoary, Zed.', words), ['zed'], 'a whole word only');
  assert.deepEqual(bannedHits('zedoary', words), []);
  assert.throws(() => assertNoBanned('ZED', 'the Trello comment', { words }), (e) => /the Trello comment holds 1 banned word/.test(e.message) && !/zed/i.test(e.message));
  assert.doesNotThrow(() => assertNoBanned('fine words', 'x', { words }));
  assert.deepEqual(scanBanned([{ where: 'a', text: 'Foo cut' }, { where: 'b', text: 'ok' }], words), ['a']);
  assert.deepEqual(scanBanned([{ where: 'a', text: 'Foo cut' }], []), [], 'empty list: nothing to scan');
  // every outgoing path uses it
  for (const [f, rx] of [['../scripts/trello.mjs', /assertNoBanned\(text, 'the Trello comment'\)/], ['../server/board.js', /assertNoBanned\(body, 'the board comment'\)/], ['../squarespace/code-rules.mjs', /'the page save'\)/]]) {
    assert.match(fs.readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), rx, f);
  }
  const site = { units: {}, look: { css: [], code: {} }, images: {} };
  const x = expandPage({ page: 'p', sections: [{ rows: { d: 4, m: 4 }, blocks: [{ key: 't', type: 'text', style: 'p1', words: 'by zed', d: [2, 10, 1, 2], m: [2, 10, 1, 2] }] }] }, site);
  assert.match(checkExpanded(x, site, { words }).faults.join('\n'), /banned word/);
  assert.doesNotMatch(checkExpanded(x, site, { words: [] }).faults.join('\n'), /banned word/);
});

// 6 Dec 2026 (owner): "Small code blocks are allowed, in medium numbers (a few per page) ... The max 2 code sections
// rule is only for whole sections made in code." A code section = code covering at least half the section (desktop).
test('at most 2 WHOLE sections made in code a page; small code blocks are not code sections', () => {
  const site = { units: {}, look: { css: [], code: { a: 'look/code/a.html' } }, images: {} };
  const sec = (k, code) => ({ rows: { d: 6, m: 6 }, blocks: [
    { key: `t${k}`, type: 'text', style: 'p1', words: 'words', d: [2, 10, 1, 2], m: [2, 10, 1, 2] },
    { key: `t2${k}`, type: 'text', style: 'p1', words: 'more', d: [2, 10, 3, 4], m: [2, 10, 3, 4] },
    { key: `t3${k}`, type: 'text', style: 'p1', words: 'more', d: [12, 20, 6, 7], m: [2, 10, 5, 6] },
    { key: `c${k}`, type: 'code', part: 'a', d: code, m: [2, 10, 4, 5] }] });
  const small = [12, 20, 1, 2]; const whole = [2, 26, 2, 6];
  const smallThree = expandPage({ page: 'p', sections: [sec(1, small), sec(2, small), sec(3, small)] }, site);
  assert.doesNotMatch(checkExpanded(smallThree, site, { words: [] }).faults.join('\n'), /code sections/, 'small code blocks in 3 sections are allowed');
  const two = expandPage({ page: 'p', sections: [sec(1, whole), sec(2, whole), sec(3, small)] }, site);
  const three = expandPage({ page: 'p', sections: [sec(1, whole), sec(2, whole), sec(3, whole)] }, site);
  assert.doesNotMatch(checkExpanded(two, site, { words: [] }).faults.join('\n'), /code sections/);
  assert.match(checkExpanded(three, site, { words: [] }).faults.join('\n'), /code sections: 3 \(s1, s2, s3\); at most 2 whole sections made in code/);
  assert.equal(isCodeSection({ rows: { d: 6 }, blocks: [{ type: 'code', d: whole }] }), true);
  assert.equal(isCodeSection({ rows: { d: 6 }, blocks: [{ type: 'code', d: small }] }), false);
});

test('parts that overlap (at 1024 too) are a design fault, the same rule as the gate\'s LOOK', () => {
  assert.deepEqual(designRoomFaults([{ type: 'overlap', ids: 'a x b', px: 12, text: '"Book" x "Read more"' }]), ['LOOK 12px overlap "Book" x "Read more"']);
  const src = fs.readFileSync(new URL('../scripts/design-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(src, /for \(const w of \[1440, 1024, 390, 360\]\)/, 'the design is measured at 1024');
});

test('zz- proof pages: a page left after a proof fails the quick full test; kept and old pages do not; only zz- tool pages are removed', async () => {
  const { leftoverProofPages, removeRefusal, KEEP } = await import('../scripts/proof-pages.mjs');
  const pages = [{ url: 'zz-full-test' }, { url: 'zz-layout-samples' }, { url: 'zz-w4b-proofs' }, { url: 'zz-new-proof' }, { url: 'about' }];
  assert.deepEqual(leftoverProofPages(pages, { old: ['zz-w4b-proofs'] }), { fresh: ['zz-new-proof'], old: ['zz-w4b-proofs'] });
  assert.ok(KEEP.includes('zz-full-test'));
  assert.match(removeRefusal('about', ['about']), /no zz- proof page/);
  assert.match(removeRefusal('zz-full-test', ['zz-full-test']), /kept/);
  assert.match(removeRefusal('zz-x', []), /not on the list of pages the tool made/);
  assert.equal(removeRefusal('zz-x', ['zz-x']), null);
  const ft = fs.readFileSync(new URL('../scripts/full-test.mjs', import.meta.url), 'utf8');
  assert.match(ft, /zz- proof page\(s\) left on the practice site/, 'the quick full test fails on a left proof page');
  assert.match(ft, /scanBanned\(scanSources\(\), bannedWords\(\)\)/, 'and on the banned name');
});

test('limits per job type: design / build 50M per page (owner 15 Dec, was 25M), revision 10M / delivery 5M per card (owner W6)', async () => {
  const { jobTypeOf, limitOf, limitWhy, pageUse } = await import('../scripts/page-limit.mjs');
  assert.equal(jobTypeOf('- [ ] 2026-12-04T22:57 DESIGN THE OTHER PAGES: "W" (card c)'), 'design');
  assert.equal(jobTypeOf('2026-12-04T22:57 START NEW SITE: x'), 'design');
  assert.equal(jobTypeOf('2026-12-04T22:57 PAGE BUILD: x'), 'build');
  assert.equal(jobTypeOf('2026-12-04T22:57 NEW REVISION: x'), 'revision');
  assert.equal(jobTypeOf('2026-12-04T22:57 DELIVER PREVIEW: x'), 'delivery');
  const cfg = JSON.parse(fs.readFileSync(new URL('../data/trello-sync/config.json', import.meta.url), 'utf8')).autoWork;
  assert.deepEqual(['design', 'build', 'revision', 'delivery'].map((t) => [limitOf(cfg, t).tokens, limitOf(cfg, t).per]), [[50e6, 'page'], [50e6, 'page'], [10e6, 'card'], [5e6, 'card']], 'the owner\'s numbers are in the config');
  const t0 = Date.parse('2026-12-05T08:00:00Z');
  const row = (page, tokens, log) => ({ card: 'c', finished: new Date(t0 + 60000).toISOString(), startedAt: t0, minutes: 1, tokens, log });
  const lines = [{ card: 'c', page: null, text: '2026-12-05T07:00 NEW REVISION: (card c) (log a.log)' }, { card: 'c', page: null, text: '2026-12-05T07:10 NEW REVISION: (card c) (log b.log)' }, { card: 'c', page: 'home', text: '2026-12-05T07:20 PAGE BUILD: (card c) (log d.log)' }];
  const usage = [row(null, 6e6, 'a.log'), row(null, 5e6, 'b.log'), row('home', 20e6, 'd.log')];
  assert.equal(pageUse({ card: 'c', page: null, usage, lines, type: 'revision' }).tokens, 11e6, 'a revision counts the whole card, only its revision sessions');
  const rev = { text: '2026-12-05T09:00 NEW REVISION: more (card c)' };
  assert.match(limitWhy('c', null, { cfg, usage, lines, comments: [], line: rev }), /JOB LIMIT: the revision of this card used 11\.0M of 10\.0M/);
  assert.equal(limitWhy('c', null, { cfg, usage, lines, comments: [{ id: 'o', at: new Date(t0 + 3600e3).toISOString(), text: 'OK LIMIT revision', by: 'owner', from: 'board' }], line: rev }), null, 'his OK LIMIT revision frees it');
  assert.equal(limitWhy('c', 'home', { cfg, usage, lines, comments: [], line: { text: '2026-12-05T09:00 PAGE BUILD: home (card c)' } }), null, 'a build page under 25M goes on');
});

// 9 Dec 2026: the full test printed PASSED and never ended (killed by its timeout twice): the practice page list kept
// its connection to the shared browser open (it skipped close() in shared mode; that close() only closes its own tabs
// and disconnects, squarespace/practice.js).
test('the practice page list always lets go of the shared browser (the full test ends)', () => {
  const src = fs.readFileSync(new URL('../scripts/proof-pages.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /if \(!process\.env\.SQSP_SHARED_CDP\) await hidden/);
  assert.equal((src.match(/await hidden\?\.close\?\.\(\)/g) ?? []).length, 2);
});

test('OWNER-MANAGED PAGES: a page the owner finishes himself is refused by every tool step (its copies and trial names too)', async () => {
  const { ownerManagedRefusal } = await import('../squarespace/hard-rules.mjs');
  const managed = { clientA: { offers: 'the owner finishes it himself' } };
  for (const p of ['offers', '/offers', 'offers-v2', 'zztrial-offers']) assert.match(ownerManagedRefusal('clientA', p, { managed }) ?? '', /OWNER-MANAGED/, p);
  for (const p of ['home', 'offers-old', 'special-offers']) assert.equal(ownerManagedRefusal('clientA', p, { managed }), null, p);
  assert.equal(ownerManagedRefusal('clientB', 'offers', { managed }), null, 'another site');
});
