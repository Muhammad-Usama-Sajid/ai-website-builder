// Owner, 29 Nov 2026 night: when the partner's card says "request updated" the work starts by itself. The old sync read
// only comments and list moves, so a new request written into the card DESCRIPTION was missed (these tests fail there).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_FILTER, readAction, listCameBack, isOwnAttachment } from '../scripts/trello-work.mjs';
import { noWaitAction } from '../scripts/no-wait-approve.mjs';
import { promptFor } from '../scripts/auto-work.mjs';

// Owner, 30 Nov 2026 (CORRECTS the 29 Nov night "never wait" approvals): "you should wait for my approval: Home first,
// the other pages after I approve, a build only when I press Approve and build". Moms On Duty had been approved and
// queued for building without him. These tests fail on the 29 Nov code.
test('the worker never approves a design for the owner; it stops for his approval at each step', () => {
  const p = promptFor({ text: 'NEW TODO: "x"' });
  assert.match(p, /THE OWNER APPROVES EVERY DESIGN HIMSELF/);
  assert.match(p, /design ONLY the Home page[\s\S]*FINISH[\s\S]*Only\s+after HE approves the Home[\s\S]*Build in Squarespace ONLY from a BUILD line his own click made/);
  assert.doesNotMatch(p, /run node scripts\/no-wait-approve\.mjs <clientId>/);
});

test('the automatic approval script refuses without the explicit old flag', async () => {
  const { execFileSync } = await import('node:child_process');
  let out = ''; let code = 0;
  try { out = execFileSync(process.execPath, ['scripts/no-wait-approve.mjs', 'mze2565aaa05'], { encoding: 'utf8' }); } catch (e) { out = e.stdout; code = e.status; }
  assert.equal(code, 2);
  assert.match(out, /SWITCHED OFF \(owner, 30 Nov 2026\)/);
  assert.equal(noWaitAction({ design: {} }), null); // the pure step reader stays (the --old-auto-approve flag is removed, W3b G1)
});

const WL = ['Urgent', 'Todo', 'Revision'];
const by = (username) => ({ username });

test('the sync reads description edits, checklists and moves from other boards', () => {
  for (const t of ['updateCard:desc', 'createCheckItem', 'addChecklistToCard', 'moveCardToBoard', 'commentCard', 'updateCard:idList']) {
    assert.ok(ACTION_FILTER.split(',').includes(t), t);
  }
});

test('an updated description from the partner is new work, with the new text (logins hidden)', () => {
  const a = { type: 'updateCard', date: '2026-11-30T08:00:00Z', memberCreator: by('abdulmoiz30'),
    data: { old: { desc: 'old brief' }, card: { name: 'wrkhrd1', desc: 'Request updated: bigger logo. password: Secret1' } } };
  const r = readAction(a, { workLists: WL, hide: (t) => t.replace(/password: \S+/, 'password: [hidden]') });
  assert.equal(r.work, true);
  assert.match(r.note, /REQUEST UPDATED/);
  assert.match(r.note, /bigger logo/);
  assert.doesNotMatch(r.note, /Secret1/);
});

test('the action may lack the new text: the card description now is used', () => {
  const a = { type: 'updateCard', date: '2026-11-30T08:00:00Z', memberCreator: by('eshaanwar'), data: { old: { desc: '' }, card: { name: 'x' } } };
  assert.equal(readAction(a, { workLists: WL, currentDesc: 'Please change the hero photo' }).work, true);
});

test('an emptied description, a rename and our own edits are not work', () => {
  const emptied = { type: 'updateCard', memberCreator: by('abdulmoiz30'), data: { old: { desc: 'brief' }, card: { desc: '' } } };
  assert.equal(readAction(emptied, { workLists: WL }).work, false);
  const renamed = { type: 'updateCard', memberCreator: by('abdulmoiz30'), data: { old: { name: 'a' }, card: { name: 'b' } } };
  assert.equal(readAction(renamed, { workLists: WL }).work, false);
  const ours = { type: 'updateCard', memberCreator: by('icynexis_technologies'), data: { old: { desc: '' }, card: { desc: 'x' } } };
  assert.equal(readAction(ours, { workLists: WL }), null);
  assert.equal(readAction({ type: 'commentCard', memberCreator: by('icynexis_technologies'), data: { text: 'hi' } }), null);
});

test('comments, moves into a work list and new checklist items are work; other moves are not', () => {
  assert.equal(readAction({ type: 'commentCard', memberCreator: by('abdulmoiz30'), data: { text: 'request updated' } }, { workLists: WL }).work, true);
  assert.equal(readAction({ type: 'updateCard', memberCreator: by('abdulmoiz30'), data: { listAfter: { name: 'Revision' } } }, { workLists: WL }).work, true);
  assert.equal(readAction({ type: 'updateCard', memberCreator: by('abdulmoiz30'), data: { listAfter: { name: 'Completed' } } }, { workLists: WL }).work, false);
  assert.equal(readAction({ type: 'createCheckItem', memberCreator: by('abdulmoiz30'), data: { checkItem: { name: 'fix footer' } } }, { workLists: WL }).work, true);
});

test('a finished card that comes back into a work list (from another board) is work', () => {
  assert.equal(listCameBack('Preview is Ready', 'Revision', WL), true);
  assert.equal(listCameBack('Revision', 'Revision', WL), false);
  assert.equal(listCameBack(null, 'Todo', WL), false);
  assert.equal(listCameBack('Todo', 'Preview is Ready', WL), false);
});

// 1 Dec 2026 (Lumo's): the two preview videos WE attached on delivery made a false "WORK on" line. Our own files are
// not client work; files the partner or client adds still are. Fails on the old code (no isOwnAttachment, every new
// attachment counted as work), and the sync must ask Trello who added the file.
test('a file we attached ourselves is not new client work', async () => {
  assert.equal(isOwnAttachment({ name: 'site-desktop.mp4', idMember: 'ME' }, 'ME'), true);
  assert.equal(isOwnAttachment({ name: 'logo.png', idMember: 'PARTNER' }, 'ME'), false);
  assert.equal(isOwnAttachment({ name: 'logo.png', idMember: 'ME' }, ''), false); // unknown id: never hide a file
  const fs = await import('node:fs');
  const sync = fs.readFileSync(new URL('../scripts/trello-sync.mjs', import.meta.url), 'utf8');
  assert.match(sync, /fields: '[^']*idMember/);
  assert.ok(sync.includes('isOwnAttachment(att, me)'));
});
