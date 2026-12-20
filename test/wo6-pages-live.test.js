// WORK ORDER 6 (owner, 8 Dec 2026): pages and the live check, each failing on the old way.
// Stacy 6-7 Dec: every new page copied from a FULL page with the same title ("Home" 3 times in Pages), samples (an
// accordion, 2 forms) dropped on top of old page content, 10 CSS rules for 5 looks, the gate never compared places, a
// page counted "done" without a gate after its build, the site kit switched off, no method stamp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { emptyShellProblem, parsePageList, baseTitle, titleClash, samePageCopies, addToSwitchList } from '../squarespace/page-rules.mjs';
import { liveCheckFaults, colourSpanFaults } from '../squarespace/live-check.mjs';
import { mergeSameRules } from '../squarespace/build-from-layout.mjs';
import { buildRecordItems, builtAfterCheck } from '../squarespace/finish-page.mjs';
import { addBlockRefusal } from '../squarespace/editor-add-block.mjs';

const grid = (n) => ({ fluidEngineContext: { gridContents: Array.from({ length: n }, () => ({})) } });
const doc = (...secs) => ({ regions: [{ sections: secs }] });

test('a new page is copied only from an EMPTY page (Stacy: /new-home with 130 blocks)', () => {
  assert.equal(emptyShellProblem(doc()), null, 'no sections');
  assert.equal(emptyShellProblem(doc(grid(0), grid(0))), null, 'empty sections');
  assert.match(emptyShellProblem(doc(grid(8), grid(122))), /holds 130 block\(s\)/);
  assert.match(emptyShellProblem(doc({ id: 'list' })), /1 other section/);
});

test('one page per page: a same title is refused; older copies are found for the switch list', () => {
  const pages = parsePageList('mainNav\t/home\tHome\tA\n_hidden\t/new-home\tHome (old 1 Dec, switch list)\tB\n_hidden\t/home-v2\tHome (new build)\tC\n');
  assert.equal(pages.length, 3);
  assert.equal(titleClash(pages, 'Home', 'home-v3')?.url, 'home', 'a second "Home" (Stacy had 3)');
  assert.equal(titleClash(pages, 'Home (new build)', 'home-v3')?.url, 'home-v2');
  assert.equal(titleClash(pages, 'Home (new build)', 'home-v2'), null, 'the page itself');
  assert.equal(baseTitle('MassHealth (old 1 Dec, switch list)'), 'MassHealth');
  assert.deepEqual(samePageCopies(pages, 'Home (new build)', 'home-v3').map((p) => p.url), ['home', 'new-home', 'home-v2']);
});

test('the switch list: an old copy is added once, never deleted by the tool', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sw-')), 'switch-list.json');
  assert.equal(addToSwitchList(f, { site: 's', url: 'new-home', title: 'Home (old)', why: 'older copy' }), true);
  assert.equal(addToSwitchList(f, { site: 's', url: '/new-home', title: 'Home (old)', why: 'again' }), false);
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.equal(j.laterRemove.length, 1); assert.match(j.about, /NEVER deletes a client page/);
});

test('samples only on an EMPTY section of the samples page (Stacy: accordion and forms on old content)', () => {
  assert.match(addBlockRefusal('new-home', doc(grid(0)), 1), /not the samples page/);
  assert.match(addBlockRefusal('zz-layout-samples', doc(grid(3)), 1), /already holds 3 block/);
  assert.match(addBlockRefusal('zz-layout-samples', doc(grid(0)), 2), /no section 2/);
  assert.equal(addBlockRefusal('zz-layout-samples', doc(grid(0)), 1), null);
  assert.equal(addBlockRefusal('zz-proof', doc(grid(0)), 1, { practice: true }), null, 'a practice proof page');
  assert.match(addBlockRefusal('zz-proof', doc(grid(0)), 1, { practice: false }), /not the samples page/);
});

const blk = (kind, D, M = D, extra = {}) => {
  const value = kind === 'text' ? { html: extra.html ?? '<p>Hello</p>' } : kind === 'shape' ? { shape: { type: 'rectangle' } } : kind === 'image' ? { imageId: extra.img ?? 'i1' } : kind === 'button' ? { buttonText: 'Go', buttonLink: '/x' } : {};
  const r = (q) => ({ start: { x: q[0], y: q[2] }, end: { x: q[1], y: q[3] }, visible: true });
  return { layout: { desktop: r(D), mobile: r(M) }, content: { value: { value } } };
};
const sec = (...bs) => ({ fluidEngineContext: { gridContents: bs } });

test('the live check: stacked, doubled, partly overlapping blocks and a wrong block count fail; a card under its words passes', () => {
  const list = [{ blocks: [{ type: 'shape' }, { type: 'text', words: 'Hello' }] }];
  // (phone cells 1-8: the phone grid has 8 columns + its two edge columns 0 and 9; Phase 2 item 8 judges them now)
  const card = sec(blk('shape', [1, 10, 1, 10], [1, 8, 1, 10]), blk('text', [2, 9, 2, 4], [2, 7, 2, 4]));
  assert.deepEqual(liveCheckFaults([card], list), [], 'a card fill with its words wholly inside = a layer');
  const stacked = sec(blk('shape', [1, 5, 3, 3], [1, 5, 1, 2]), blk('shape', [1, 5, 3, 3], [2, 6, 3, 4]));
  assert.match(liveCheckFaults([stacked], [{ blocks: [{ type: 'shape' }, { type: 'shape' }] }]).join(' '), /on the same desktop place/);
  const doubled = sec(blk('text', [1, 5, 1, 2]), blk('text', [1, 5, 4, 5]));
  assert.match(liveCheckFaults([doubled], [{ blocks: [{ type: 'text', words: 'Hello' }, { type: 'line' }] }]).join(' '), /the same block 2 times/);
  const partly = sec(blk('text', [2, 6, 11, 14]), blk('shape', [5, 9, 10, 13]));
  assert.match(liveCheckFaults([partly], [{ blocks: [{ type: 'text', words: 'x' }, { type: 'shape' }] }]).join(' '), /lies partly over/);
  assert.match(liveCheckFaults([card], [{ blocks: [{ type: 'text', words: 'Hello' }] }]).join(' '), /2 blocks on the page, 1 in the list/);
  assert.match(liveCheckFaults([card, card], list).join(' '), /2 grid sections on the page, 1 in the list/);
});

// PHASE 2 (owner, 10 Dec 2026), read from the SAVED page: item 8 no block in the page's edge columns (desktop cells 0 /
// 25, phone 0 / 9; Squarespace's own data: the inner cells are 1-24 and 1-8), item 11 a block on a photo lies above it
test('the live check (Phase 2): a block in an edge column and a photo over a block fail; inside the margins and a seal above its photo pass', () => {
  const list = (n) => [{ blocks: Array.from({ length: n }, () => ({ type: 'shape' })) }];
  const z = (g, d) => { g.layout.desktop.zIndex = d; g.layout.mobile.zIndex = d; return g; };
  const ok = sec(blk('shape', [1, 24, 1, 10], [1, 8, 1, 10]));
  assert.deepEqual(liveCheckFaults([ok], list(1)), []);
  assert.match(liveCheckFaults([sec(blk('shape', [0, 24, 1, 10], [1, 8, 1, 10]))], list(1)).join(' '), /OUTSIDE THE GRID MARGINS on desktop/);
  assert.match(liveCheckFaults([sec(blk('text', [2, 12, 1, 3], [1, 9, 1, 3]))], [{ blocks: [{ type: 'text', words: 'Hello' }] }]).join(' '), /text \[1,9,1,3\] OUTSIDE THE GRID MARGINS on phone/);
  const photo = z(blk('image', [2, 12, 1, 12], [1, 8, 1, 12]), 30); const seal = z(blk('shape', [9, 11, 2, 4], [6, 8, 2, 4]), 30);
  assert.match(liveCheckFaults([sec(photo, seal)], list(2)).join(' '), /LAYER ORDER shape \[9,11,2,4\] lies on a photo \[2,12,1,12\] on desktop but its layer 30 is not above the photo's 30/);
  assert.deepEqual(liveCheckFaults([sec(z(blk('image', [2, 12, 1, 12], [1, 8, 1, 12]), 20), seal)], list(2)), [], 'photos 20, the seal 30: right');
});

test('the live check: a site colour stored as a code and an unapproved extra colour fail; a palette class passes', () => {
  const slots = { accent: '#9C3D5E' };
  assert.match(colourSpanFaults('<p><span class="sqsrte-text-color--custom" style="color: #9c3d5e;">x</span></p>', { slots })[0], /write it by name: "accent"/);
  assert.match(colourSpanFaults('<p><span class="sqsrte-text-color--custom" style="color: #6A605B;">x</span></p>', { slots })[0], /not approved/);
  assert.deepEqual(colourSpanFaults('<p><span class="sqsrte-text-color--custom" style="color: #6A605B;">x</span></p>', { slots, extra: new Set(['#6A605B']) }), []);
  assert.deepEqual(colourSpanFaults('<p><span class="sqsrte-text-color--accent">x</span></p>', { slots }), []);
});

test('one CSS rule per look (Stacy: 10 rules for 5 looks)', () => {
  const r = mergeSameRules(['section[data-section-id="a"] .section-background { background-image: linear-gradient(180deg, #6E2A43 0%, #6E2A43 100%); }',
    'section[data-section-id="b"] .section-background { background-image: linear-gradient(180deg, #E7EEE3 0%, #E7EEE3 100%); }',
    'section[data-section-id="c"] .section-background {  background-image: linear-gradient(180deg, #6E2A43 0%, #6E2A43 100%);  }',
    'x { a: 1 } y { b: 2 }']);
  assert.equal(r.length, 3);
  assert.match(r[0], /^section\[data-section-id="a"\] \.section-background,\nsection\[data-section-id="c"\] \.section-background \{/);
});

test('the gate: no method stamp, the kit off or waiting, a failed live check at the build are open items', () => {
  assert.deepEqual(buildRecordItems(null), []);
  assert.match(buildRecordItems({ madeBy: 'build-from-layout' })[0], /NO METHOD STAMP/);
  assert.match(buildRecordItems({ madeBy: 'build-from-layout', stamp: { kit: 'off' } })[0], /SITE KIT OFF/);
  assert.match(buildRecordItems({ madeBy: 'build-from-layout', stamp: { kit: { except: ['font: Great Vibes'] } } })[0], /SITE KIT PART WAITING: "font: Great Vibes"/);
  assert.match(buildRecordItems({ madeBy: 'build-from-layout', stamp: { kit: 'on', liveCheck: { passed: false, items: ['LIVE CHECK s1: stacked'] } } })[0], /LIVE CHECK FAILED AT THE BUILD/);
  assert.deepEqual(buildRecordItems({ madeBy: 'build-from-layout', stamp: { kit: 'on', liveCheck: { passed: true } } }), []);
});

test('"done" only with a passed gate NEWER than the last build', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'done-'));
  const d = path.join(data, 'clients', 'c1', 'design', 'layout'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'home-v2.built.json'), JSON.stringify({ madeBy: 'build-from-layout', at: '2026-12-08T10:00:00.000Z' }));
  assert.equal(builtAfterCheck('c1', 'home-v2', { checkedAt: '2026-12-08T09:00:00.000Z' }, { data }), true, 'built again after its check');
  assert.equal(builtAfterCheck('c1', 'home-v2', { checkedAt: '2026-12-08T11:00:00.000Z' }, { data }), false);
});

test('the tool never deletes a page on a client site (also not a -v2 copy it made); the practice site only', async () => {
  const { deleteSiteRefusal } = await import('../squarespace/practice.js');
  assert.equal(deleteSiteRefusal('https://maple-river-k3d1.squarespace.com/', 'https://maple-river-k3d1.squarespace.com'), null);
  assert.match(deleteSiteRefusal('https://rowan-delta-j7b6.squarespace.com', 'https://maple-river-k3d1.squarespace.com'), /never deletes a page on a client site .*switch-list\.json/);
  assert.match(deleteSiteRefusal('', 'https://maple-river-k3d1.squarespace.com'), /never deletes/);
});

test('a delete the OWNER approved: only named, hidden, tool-made pages; never the menu, the samples page or the empty shell; once', async () => {
  const { approvedDeletes } = await import('../squarespace/page-rules.mjs');
  const pages = parsePageList('mainNav\t/home\tHome\tA\n_hidden\t/new-home\tHome (old)\tB\n_hidden\t/home-v2\tHome (new build)\tC\n_hidden\t/zz-layout-samples\tZZ Layout Samples\tD\n_hidden\t/zz-empty-shell\tZZ Empty Shell\tE\n_hidden\t/client-page\tHer page\tF\n');
  const own = ['new-home', 'home-v2', 'zz-layout-samples', 'zz-empty-shell'];
  const sw = { deleteApproved: { by: 'owner', at: '2026-12-08T03:00:00Z', words: 'OK to delete the old hidden build pages', pages: ['/new-home', '/home-v2', '/home', '/zz-layout-samples', '/zz-empty-shell', '/client-page', '/gone'] } };
  const r = approvedDeletes(sw, pages, { own, copyFrom: 'zz-empty-shell' });
  assert.deepEqual(r.del.map((p) => p.url), ['new-home', 'home-v2']);
  assert.deepEqual(Object.fromEntries(r.refused.map((x) => [x.url, x.why])), { home: 'in the menu (never deleted)', 'zz-layout-samples': 'the samples page (her forms live there)', 'zz-empty-shell': 'the empty page new pages are copied from', 'client-page': 'not made by the tool', gone: 'not on the site (already gone?)' });
  assert.match(approvedDeletes({}, pages).why, /no delete approved by the owner/);
  assert.match(approvedDeletes({ deleteApproved: { ...sw.deleteApproved, usedAt: '2026-12-08T04:00:00Z' } }, pages).why, /once only/);
  assert.match(approvedDeletes({ deleteApproved: { ...sw.deleteApproved, by: 'claude' } }, pages).why, /no delete approved by the owner/);
});

test('the live check: a number text on its native circle shape (owner method 4) is not "stacked"; on a rectangle it still is', () => {
  const circle = (D, M = D) => { const b = blk('shape', D, M); b.content.value.value = { shape: 'circle', backgroundColor: '#9C3D5E' }; return b; };
  const list = [{ blocks: [{ type: 'shape' }, { type: 'text', words: 'Hello' }] }];
  const onCircle = sec(circle([1, 3, 1, 3], [1, 3, 1, 3]), blk('text', [1, 3, 1, 3], [1, 3, 1, 3]));
  assert.ok(!liveCheckFaults([onCircle], list).some((t) => /on the same (desktop|phone) place/.test(t)), liveCheckFaults([onCircle], list).join(' | '));
  const onRect = sec(blk('shape', [1, 3, 1, 3]), blk('text', [1, 3, 1, 3]));
  assert.match(liveCheckFaults([onRect], list).join(' '), /on the same desktop place/);
});
