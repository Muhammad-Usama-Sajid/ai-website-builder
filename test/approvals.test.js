// WORK ORDER 3, W2 F (owner D7, 3 Dec 2026): REAL APPROVALS. An approval counts only by the approved-design snapshot or
// by the owner's BOARD comment "OK <KIND> <name>" (marked from: 'board' by server/board.js only). Free words in a list
// ("ownerDecision" / "ownerOk" / a typed "OWNER OK") approve nothing new. Entries that existed before W2 keep working at
// the gate for parts already on a page (approvals-before-w2.json, written once).
// Before W2 none of this existed (no approvals.mjs): every test here failed on the old tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  okComment, commentApproval, entryApproval, entryHash, entryOk, writeLegacy, legacyHashes, storeSnapshot, readSnapshot,
  snapshotCssOk, snapshotCodeOk, roundApproval, cssPartsApproval, approvedEntries, approvalReport, approvalLine,
  recordReasons, readBuilt,
} from '../squarespace/approvals.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'w2-appr-'));
const board = (id, text) => ({ id, at: '2026-12-03T10:00:00Z', text, by: 'owner', from: 'board' });
const chat = (id, text) => ({ id, at: '2026-12-03T10:00:00Z', text });
const put = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); };

test('an "OK" comment: kind and name must match, and only a BOARD comment of the owner counts', () => {
  assert.deepEqual(okComment('OK CODE gradient heading'), { kind: 'CODE', what: 'gradient heading' });
  assert.equal(okComment('ok code x'), null, 'the kind is written in capitals');
  assert.equal(okComment('OK MAYBE x'), null, 'an unknown kind');
  const cm = [board('k1', 'OK CODE gradient heading'), chat('k2', 'OK CODE gradient heading')];
  assert.equal(commentApproval(cm, 'k1', { kind: 'CODE', name: 'gradient heading' }).ok, true);
  assert.match(commentApproval(cm, 'k2', { kind: 'CODE', name: 'gradient heading' }).why, /not written by the owner on the board/);
  assert.match(commentApproval(cm, 'k1', { kind: 'CSS', name: 'gradient heading' }).why, /approves "CODE", not "CSS"/);
  assert.match(commentApproval(cm, 'k1', { kind: 'CODE', name: 'icon circle' }).why, /does not name/);
  assert.match(commentApproval(cm, 'k9', { kind: 'CODE' }).why, /not on the card/);
  assert.match(commentApproval(cm, null, { kind: 'CODE' }).why, /no commentId/);
});

test('a list entry: a board comment approves it; free words alone do not; an entry from before W2 works only at the gate', () => {
  const words = { kind: 'code', match: 'zz-ic', name: 'icon circle', ownerDecision: 'owner 3 Dec: icons may be code' };
  const cm = [board('k1', 'OK CODE icon circle')];
  const viaComment = entryApproval({ ...words, commentId: 'k1' }, { file: 'allowed-code.json', comments: cm });
  assert.equal(viaComment.via, 'comment'); assert.equal(viaComment.commentId, 'k1');
  const free = entryApproval(words, { file: 'allowed-code.json', comments: cm });
  assert.equal(free.via, null); assert.match(free.why, /needs "commentId".*OK CODE icon circle/);
  const legacy = entryApproval(words, { file: 'allowed-code.json', legacy: new Set([entryHash('allowed-code.json', words)]) });
  assert.equal(legacy.via, 'legacy');
  assert.equal(entryOk({ ...words, _approval: legacy }, 'gate'), true, 'gate: a part already on a page');
  assert.equal(entryOk({ ...words, _approval: legacy }, 'save'), false, 'save: approves nothing NEW');
  assert.equal(entryOk({ ...words, _approval: viaComment }, 'save'), true);
  assert.equal(entryOk({ ...words, _approval: free }, 'gate'), false);
});

test('approvals-before-w2.json is written ONCE; a later entry is not in it', () => {
  const data = tmp(); const af = path.join(data, 'clients', 'c1', 'pages', 'finish', 'accepted.json');
  const old = { page: 'home', pattern: '^LOOK 390px', reason: 'old' };
  put(af, [old]);
  assert.equal(writeLegacy('c1', { data }).written, true);
  const later = { page: 'home', pattern: '^WRAP', reason: 'new' };
  put(af, [old, later]);
  assert.equal(writeLegacy('c1', { data }).kept, true, 'never changed');
  const h = legacyHashes('c1', data);
  assert.ok(h.has(entryHash('accepted.json', old))); assert.ok(!h.has(entryHash('accepted.json', later)));
  // the gate counts the old entry, not the new one without a comment; with his "OK ACCEPT" comment it counts
  let r = approvedEntries('c1', 'accepted.json', { data, comments: [] });
  assert.deepEqual(r.ok.map((e) => e.pattern), ['^LOOK 390px']);
  assert.equal(r.refused.length, 1); assert.match(r.refused[0].why, /OK ACCEPT/);
  put(af, [old, { ...later, commentId: 'k5' }]);
  r = approvedEntries('c1', 'accepted.json', { data, comments: [board('k5', 'OK ACCEPT ^WRAP')] });
  assert.equal(r.ok.length, 2);
  put(path.join(data, 'clients', 'c1', 'job.json'), { comments: [board('k5', 'OK ACCEPT ^WRAP')] });
  const lines = approvalReport('c1', { data }).map(approvalLine);
  assert.ok(lines.some((l) => /^APPROVAL legacy: accepted\.json "\^LOOK 390px"/.test(l)), lines.join('\n'));
  assert.ok(lines.some((l) => /^APPROVAL comment comment k5 2026-12-03T10:00: accepted\.json "\^WRAP"/.test(l)), lines.join('\n'));
});

test('the approved-design snapshot: the same CSS / code text passes, a changed one does not', () => {
  const data = tmp(); const d = path.join(data, 'clients', 'c2', 'design');
  put(path.join(d, 'look', 'buttons.css'), '/* Buttons site-wide */\n.sqs-button-element--primary { border-radius: 99px; }\n');
  put(path.join(d, 'look', 'code', 'gradient-heading.html'), '<h2 class="gh">Hello</h2><style>.gh{background:linear-gradient(red,blue);-webkit-background-clip:text}</style>');
  put(path.join(d, 'layout', 'home.json'), '{"sections":[]}');
  storeSnapshot('c2', { data });
  const snap = readSnapshot('c2', data);
  assert.equal(Object.keys(snap.lists).length, 1); assert.equal(snap.css.length, 1); assert.equal(snap.code.length, 1);
  assert.equal(snapshotCssOk('/* Buttons site-wide */ .sqs-button-element--primary { border-radius: 99px; }', snap), true, 'the whole part, as cssParts gives it');
  assert.equal(snapshotCssOk('/* Buttons site-wide */ .sqs-button-element--primary { border-radius: 4px; }', snap), false);
  assert.equal(snapshotCodeOk('<div><h2 class="gh">Hello</h2><style>.gh{background:linear-gradient(red,blue);-webkit-background-clip:text}</style></div>', snap), true);
  assert.equal(snapshotCodeOk('<h2 class="gh">Hello</h2><style>.gh{color:red}</style>', snap), false);
  // the CSS guard: a refused part passes by the snapshot or by an "OK CSS" board comment, never by free words
  const part = { heading: 'header: site-wide menu', text: '.header-nav a { letter-spacing: 2px; }' };
  assert.equal(cssPartsApproval([part], { client: 'c2', data, commentId: null, comments: [] }).ok, false);
  assert.equal(cssPartsApproval([part], { client: 'c2', data, commentId: 'k3', comments: [board('k3', 'OK CSS header')] }).ok, true);
  assert.equal(cssPartsApproval([part], { client: 'c2', data, commentId: 'k3', comments: [chat('k3', 'OK CSS header')] }).ok, false);
});

test('a round past 3 needs his board comment "OK ROUND <n> <page>"', () => {
  assert.equal(roundApproval([board('k1', 'OK ROUND 4 faq')], { round: 4, page: 'faq' }).ok, true);
  assert.equal(roundApproval([board('k1', 'OK ROUND 4 faq')], { round: 5, page: 'faq' }).ok, false);
  assert.equal(roundApproval([chat('k1', 'OK ROUND 4 faq')], { round: 4, page: 'faq' }).ok, false);
  assert.equal(roundApproval([board('k1', 'OWNER OK: go on')], { round: 4, page: 'faq' }).ok, false);
});

test('the reasons of a save are recorded for the gate (a newer reason of a block replaces the older one)', () => {
  const data = tmp();
  assert.equal(recordReasons('c3', 'new-home', {}, { data }), null, 'nothing to record');
  recordReasons('c3', 'new-home', { offsets: { b1: 'label on the photo edge' } }, { data });
  recordReasons('c3', 'home', { phoneCopies: { t1: 'shorter words on the phone' }, offsets: { b1: 'newer why' } }, { data });
  assert.deepEqual(readBuilt('c3', 'home', { data }).reasons, { offsets: { b1: 'newer why' }, phoneCopies: { t1: 'shorter words on the phone' }, designs: [] });
});

// 13 Dec 2026 (a built page): the build record keeps the transforms the block list DECLARES (reasons.designs); the gate
// read the record without them, so every declared Scale (~90% for even inner space in a card) was a CODE RULE item
test('the declared transforms (designs) of the record reach the gate and survive a later save; the newest list wins', () => {
  const data = tmp(); const sig = 'o0,0 r0 s90,90 k0,0|o0,0 r0 s90,90 k0,0';
  recordReasons('c4', 'services', { designs: [sig] }, { data });
  assert.deepEqual(readBuilt('c4', 'services', { data }).reasons.designs, [sig]);
  recordReasons('c4', 'services', { offsets: { b2: 'why' } }, { data });
  assert.deepEqual(readBuilt('c4', 'services', { data }).reasons.designs, [sig], 'a save without designs keeps them');
  recordReasons('c4', 'services', { designs: [] }, { data });
  assert.deepEqual(readBuilt('c4', 'services', { data }).reasons.designs, [], 'a newer list without the Scale drops it');
});

test('only the board marks a comment as the owner\'s: no script or chat tool writes from: \'board\' / by: \'owner\'', () => {
  const files = []; const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(m?js)$/.test(f.name)) files.push(p); } };
  for (const d of ['squarespace', 'scripts', 'server']) walk(path.join(ROOT, d));
  const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').split(/\r?\n/).map((l) => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');
  const marks = files.filter((f) => /from:\s*['"]board['"]|by:\s*['"]owner['"]/.test(code(fs.readFileSync(f, 'utf8')))).map((f) => path.relative(ROOT, f).replace(/\\/g, '/'));
  // + scripts/owner-said.mjs (owner, tool chat, 19 Dec 2026: "if I tell you here, I do not need to say it on the card"):
  // the TOOL CHAT writes his chat words (from: 'chat', his words kept); the worker sessions' hook refuses it
  assert.deepEqual(marks.sort(), ['scripts/owner-said.mjs', 'server/board.js'], 'only addComment (byOwner, from the board page) and the tool chat\'s owner-said.mjs set the mark');
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'owner-said.mjs'), 'utf8'), /from: 'chat', said:/);
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'worker-hooks', 'no-archive.mjs'), 'utf8'), /ownerWordsRef/);
  const cc = fs.readFileSync(path.join(ROOT, 'scripts', 'card-comment.mjs'), 'utf8');
  assert.doesNotMatch(cc, /from:\s*['"]board|by:\s*['"]owner/);
  // the server sets the mark only for a POST that the board page sends (from: 'board'), and the design approval stores
  // the snapshot
  const idx = fs.readFileSync(path.join(ROOT, 'server', 'index.js'), 'utf8');
  assert.match(idx, /addComment\(job, body\.text, \{ byOwner: body\.from === 'board' \}\)/);
  assert.match(idx, /storeSnapshot\(/);
});
