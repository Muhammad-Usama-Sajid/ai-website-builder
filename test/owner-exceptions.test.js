// Owner 8 Dec 2026 (tool consolidation item 20): "Owner-approved EXCEPTIONS per client: a client file (e.g.
// site.json "exceptions") where approved exceptions are listed (e.g. a seal and a badge on a photo seam, the lines touching text
// in the 2 four-column strips, the Contact card over the hero edge with Offset). The checks accept a listed exception and
// still fail on everything else." squarespace/exceptions.mjs; used by layout-check, quick.mjs, build-from-layout and the
// finish gate. An entry counts only with his board comment "OK ACCEPT <name>".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exceptionProblems, approveExceptions, applyExceptions, readExceptions, neverExcept } from '../squarespace/exceptions.mjs';

const owner = (id, text) => ({ id, from: 'board', by: 'owner', text });
const COMMENTS = [owner('k1', 'OK ACCEPT home seal on the seam'), owner('k2', 'OK ACCEPT strip lines touching text'), owner('k3', 'OK ACCEPT contact card offset')];
const LIST = [
  { name: 'home seal on the seam', page: 'home', match: 'overlap .*s1 seal', why: 'approved design: the seal sits half over the photo seam', commentId: 'k1' },
  { name: 'strip lines touching text', page: 'home-v2', match: 's4 line[123]: a turned line next to or over', why: 'a free column does not fit 24 columns', commentId: 'k2' },
  { name: 'contact card offset', page: 'contact', match: 's1 card.*offset', why: 'the card sits over the hero edge, as approved', commentId: 'k3' },
  { name: 'not approved yet', page: 'home', match: 's2 badge overlap', why: 'asked', commentId: 'k9' },
];

test('a listed, approved exception is accepted; everything else still fails', () => {
  const ex = approveExceptions(LIST, COMMENTS);
  assert.deepEqual(ex.map((e) => e.approved), [true, true, true, false]);
  const faults = [
    '1440px overlap s1 seal on s1 photo 42px',
    's4 line2: a turned line next to or over s4 t2 (desktop): use a thin 1-column shape there',
    's4 t9: a text block holds 2 parts (one style per block)',
    '390px overlap s2 badge on s2 photo 12px',
    '1440px overlap s3 seal on s3 photo 10px',
  ];
  const r = applyExceptions(faults, ex, { page: 'home-v2' });
  assert.deepEqual(r.accepted.map((a) => a.name), ['home seal on the seam', 'strip lines touching text'], '"home" also covers its build copy home-v2');
  assert.deepEqual(r.kept, [faults[2], faults[3], faults[4]], 'another fault, an unapproved entry and another block stay faults');
  assert.deepEqual(applyExceptions(faults, ex, { page: 'services' }).kept, faults, 'another page: nothing accepted');
  const c = applyExceptions(['CODE RULE offset 40/0px is more than 20px [block s1 card offset]', 's1 card offset: hidden styling font-size'], ex, { page: 'contact' });
  assert.equal(c.accepted.length, 1, 'the Offset of the Contact card is accepted');
  assert.deepEqual(c.kept, ['s1 card offset: hidden styling font-size'], 'hidden styling never');
  for (const t of ['CODE SHARE 31%', 'CODE RULE script in s1 card offset', 'CHANGE-ONLY FAULT: 1 block(s)', 'CODE RULE block transform [block x]: desktop scale 1.2', 'CODE RULE hidden styling [block x]: font-size']) assert.ok(neverExcept(t), t);
  for (const t of ['CODE RULE block transform [block s1card]: desktop offset 40/0px is more than 20px -> Scale / Skew never (...)', 'CODE TEXT [block s1card]: "Call us" in a code block']) assert.equal(neverExcept(t), false, t);
  const card = applyExceptions(['CODE RULE block transform [block s1card]: desktop offset 40/0px is more than 20px -> Scale / Skew never', 'CODE TEXT s1 card offset: "Visit us"'], approveExceptions([{ ...LIST[2], match: 's1 ?card' }], COMMENTS), { page: 'contact' });
  assert.deepEqual([card.accepted.length, card.kept.length], [2, 0], 'the Contact card: its offset and its code text');
  // the try / after-save check passes fault objects: the words are matched
  const fmt = (f) => `${f.w}px ${f.type} ${f.ids} ${f.px}px ${f.text ?? ''}`;
  const q = applyExceptions([{ w: 1440, type: 'overlap', ids: 's1 seal on s1 photo', px: 42 }, { w: 390, type: 'overlap', ids: 'x on y', px: 3 }], ex, { page: 'home-v2', text: fmt });
  assert.deepEqual([q.accepted.length, q.kept.length], [1, 1]);
});

test('a bad entry is named and accepts nothing: no page, "*", too broad, no OK comment, a comment for another name', () => {
  const p = exceptionProblems([{ name: 'a', match: 'overlap .*s1 seal', why: 'w', commentId: 'k' }, { name: 'b', page: '*', match: 's1 seal overlap', why: 'w', commentId: 'k' }, { name: 'c', page: 'home', match: '.*', why: 'w', commentId: 'k' }, { name: 'd', page: 'home', match: 's1 seal overlap', why: 'w' }]).join('\n');
  assert.match(p, /\[0\] "a": needs "page"/);
  assert.match(p, /\[1\] "b": ONE page per exception/);
  assert.match(p, /\[2\] "c": match "\.\*" is too broad/);
  assert.match(p, /\[3\] "d": needs "commentId", his board comment "OK ACCEPT d"/);
  const wrong = approveExceptions([{ ...LIST[0], commentId: 'k2' }], COMMENTS)[0];
  assert.equal(wrong.approved, false); assert.match(wrong.refusedWhy, /does not name/);
  const trello = approveExceptions([LIST[0]], [{ id: 'k1', from: 'trello', text: 'OK ACCEPT home seal on the seam' }])[0];
  assert.equal(trello.approved, false, 'only his own board comment');
});

test('read from the client site.json and the card; wired into the list check, the try, the build and the gate', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'exc-'));
  fs.mkdirSync(path.join(data, 'clients', 'c1', 'design', 'layout'), { recursive: true });
  fs.writeFileSync(path.join(data, 'clients', 'c1', 'design', 'layout', 'site.json'), JSON.stringify({ exceptions: LIST.slice(0, 1) }));
  fs.writeFileSync(path.join(data, 'clients', 'c1', 'job.json'), JSON.stringify({ comments: COMMENTS }));
  assert.equal(readExceptions('c1', { data })[0].approved, true);
  fs.rmSync(data, { recursive: true, force: true });
  const src = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(src('scripts/layout-check.mjs'), /applyExceptions\(\[\.\.\.r\.faults, \.\.\.ft\.faults, \.\.\.colourFaults\], ex, \{ page: x\.page \?\? page \}\)/);
  assert.match(src('squarespace/quick.mjs'), /EXC = \{ list: .*readExceptions\(job\.client \?\? clientOfSite\(SITE\)\)/);
  assert.match(src('squarespace/quick.mjs'), /const ap = applyExceptions\(r\.fresh, EXC\.list, \{ page: EXC\.page, text: fmt \}\)/);
  assert.match(src('squarespace/build-from-layout.mjs'), /applyExceptions\(liveAll, readExceptions\(client, \{ site: r\.site \}\), \{ page \}\)/);
  const g = src('squarespace/finish-page.mjs');
  assert.ok(g.indexOf('applyExceptions(codeText.open') > 0 && g.indexOf('applyExceptions(codeText.open') < g.indexOf('splitItems(exAp.kept'), 'the gate: before its always-fail list');
});

// 15 Dec 2026 (Northwind mz9f2b3d909e, live page-only site): every exception names the hidden build page "new-<page>"; the
// finish gate runs as "<page>", so none counted there (the approved delta behind the call button stayed an open item).
// Fails on the old code (basePage kept the "new-" start).
test('exceptions: an entry for the hidden build page new-<page> also counts for <page> (the gate) and back', async () => {
  const { applyExceptions } = await import('../squarespace/exceptions.mjs');
  const list = [{ name: 'd', page: 'new-exploration-in-action', re: /overlap .*"\(media\)" x "EXPLORE COLLABORATION/i, approved: true }];
  const f = 'LOOK 1440px overlap 51px ""(media)" x "EXPLORE COLLABORATION →""';
  assert.equal(applyExceptions([f], list, { page: 'exploration-in-action' }).accepted.length, 1);
  assert.equal(applyExceptions([f], list, { page: 'new-exploration-in-action' }).accepted.length, 1);
  assert.equal(applyExceptions([f], list, { page: 'collaboration' }).accepted.length, 0, 'another page: no');
});
