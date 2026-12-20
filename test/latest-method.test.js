// The latest method is the only path the board starts (owner, 28 Nov 2026 night). Plain code only: no server, no
// browser, no Trello, no Squarespace. The inbox lines go to a temporary file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  isRevisionWork, newClientInput, kindFromTrello, kindOf, oldRouteRefusal, setKind, siteFromText, startWork, buildInboxLine, openBuildLine,
} from '../server/latest-method.js';
import { dropEffect } from '../server/board.js';
import { buildAskedNote, kindLine, newSiteStart, panelFor, revisionPanel, stepLine } from '../extension/js/latest.js';
import { fastOn, stopInsteadOfEditor } from '../squarespace/fast-methods.mjs';
import { kindFor } from '../scripts/set-card-kinds.mjs';

const tmpInbox = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-')), 'inbox.md');
const card = (extra = {}) => ({ id: 'tcard1', brief: { businessName: 'Test Co' }, comments: [], labels: [], listId: 'new', status: 'new', build: { siteUrl: '' }, description: '', ...extra });
const lists = (role) => ({ id: role });

test('card kind from the Trello list, labels and new work', () => {
  assert.equal(kindFromTrello({ list: 'Revision' }), 'revision');
  assert.equal(kindFromTrello({ list: 'In Progress' }), 'new-site');
  assert.equal(kindFromTrello({ list: 'Todo' }), 'new-site');
  assert.equal(kindFromTrello({ list: 'Urgent', labels: [{ name: 'Revision' }] }), 'revision');
  assert.equal(kindFromTrello({ list: 'Preview is Ready', wasDone: true }), 'revision', 'new client work on a finished card is a revision');
  assert.equal(kindFromTrello({ list: 'In Progress', current: 'revision' }), 'revision', 'a revision stays a revision');
  assert.equal(kindFromTrello({ list: 'Revision', current: 'shopify' }), 'shopify');
  assert.equal(kindFromTrello({ list: 'Revisions Completed' }), 'new-site', 'a finished list alone says nothing');
  assert.equal(siteFromText('Squarespace: https://Hazel-Summit-W1c4.squarespace.com/config/ (login)'), 'https://hazel-summit-w1c4.squarespace.com');
  assert.equal(siteFromText('no address'), '');
});

test('new client input after the design approval stops a build until Claude has read it (Cobalt & Co, 30 Nov)', () => {
  const at = (t, text) => ({ at: t, text });
  const job = card({
    design: { free: true, approved: true, approvedAt: '2026-11-29T14:22:38.071Z' },
    comments: [
      at('2026-11-28T10:00:00Z', 'Trello comment (abdulmoiz30, 2026-11-28 10:00):\nold, before the approval'),
      at('2026-11-30T10:32:30Z', 'Trello comment (icynexis_technologies, 2026-11-30 10:32):\nAwaiting for styles access'),
      at('2026-11-30T10:41:38Z', 'Access works now (30 Nov): build started'),
      at('2026-11-30T11:24:09Z', 'Trello comment (abdulmoiz30, 2026-11-30 11:01):\nWebsite Brief'),
      at('2026-11-30T11:24:10Z', 'New files/links from Trello: Website briefing document.docx'),
    ],
  });
  const fresh = newClientInput(job);
  assert.deepEqual(fresh.map((c) => c.at), ['2026-11-30T11:24:09Z', '2026-11-30T11:24:10Z'], 'only client input after the approval; our own comments are not input');
  assert.deepEqual(newClientInput({ ...job, design: { ...job.design, inputReadAt: '2026-11-30T11:30:00Z' } }), [], 'read by Claude');
  assert.deepEqual(newClientInput(card({ comments: [] })), []);
});

test('a comment on a new site waiting in "Awaiting Info" is not revision work (Cobalt & Co, 30 Nov)', () => {
  const activeLists = ['Urgent', 'Todo', 'In Progress', 'Revision', 'Awaiting Info'];
  assert.equal(isRevisionWork({ list: 'Awaiting Info', work: true, activeLists }), false, 'the old rule made this a revision');
  assert.equal(isRevisionWork({ list: 'Todo', work: true, activeLists }), false);
  assert.equal(isRevisionWork({ list: 'Revision', work: false, activeLists }), true);
  assert.equal(isRevisionWork({ list: 'Preview is Ready', work: true, activeLists }), true, 'new work on a finished card');
  assert.equal(isRevisionWork({ list: 'Preview is Ready', work: false, activeLists }), false);
});

test('setKind keeps job.shopify in step; a card without a kind gets a sensible one', () => {
  const j = card();
  assert.equal(kindOf(j), 'new-site');
  setKind(j, 'revision');
  assert.deepEqual([j.kind, j.shopify.platform, j.shopify.kind], ['revision', 'squarespace', 'revision']);
  setKind(j, 'shopify');
  assert.deepEqual([j.kind, j.shopify.platform], ['shopify', 'shopify']);
  assert.equal(kindOf(card({ labels: ['revision'] })), 'revision');
  assert.equal(kindOf(card({ shopify: { platform: 'shopify' } })), 'shopify');
  assert.throws(() => setKind(card(), 'generate'), /Unknown kind/);
});

test('the migration gives the right kinds (Umbrella Temple is a revision)', () => {
  assert.equal(kindFor({ id: 'mzc9f81920a0', labels: [] }), 'revision');
  assert.equal(kindFor({ id: 'x', labels: [] }, 'Revision'), 'revision');
  assert.equal(kindFor({ id: 'x', labels: [], design: { free: true } }, 'In Progress'), 'new-site');
  assert.equal(kindFor({ id: 'x', labels: [], shopify: { platform: 'shopify', kind: 'revision' } }), 'shopify');
});

test('Start on a new-site card: free design Home first, a comment, the Building list and ONE inbox line', () => {
  const file = tmpInbox();
  const j = card({ kind: 'new-site', description: 'Squarespace: https://abc-def.squarespace.com/config', design: { materialReadAt: '2026-11-28T21:00:00Z' } });
  const r = startWork(j, { now: new Date('2026-11-28T22:00:00Z'), file, roleList: lists });
  assert.equal(r.step, 'design-home');
  assert.equal(j.work.method, 'latest');
  assert.equal(j.work.kind, 'new-site');
  assert.equal(j.work.requestedAt, '2026-11-28T22:00:00.000Z');
  assert.equal(j.listId, 'building');
  assert.equal(j.comments.length, 1);
  assert.match(j.comments[0].text, /designs the Home page freely first/);
  const text = fs.readFileSync(file, 'utf8');
  // CHANGED 6 Dec 2026 (work order 5 CHANGE, "free design comes back"): a free HTML design + its build plan, never grid numbers
  assert.match(text, /- \[ \] 2026-11-28T22:00 START NEW SITE: "Test Co" \(card tcard1\) -> free design Home first/);
  assert.match(text, /scripts\/free-design-build\.mjs\) \+ its build plan/);
  assert.doesNotMatch(text, /design-from-layout|LAYOUT-LIST/);
  // CHANGED W6 (owner 5 Dec 2026, "each job only its own"): the line points to the design job file; the ambition rule
  // lives in knowledge/DESIGN-GUIDE.md
  assert.match(text, /START NEW SITE: .*JOB design: knowledge\/jobs\/design\.md \+ knowledge\/DESIGN-GUIDE\.md only/);
  assert.match(text, /limit 25M AI tokens per page/);
  assert.doesNotMatch(text, /build-from-layout|deliver-site/, 'no build or delivery text in a design line');
  assert.match(fs.readFileSync(new URL('../knowledge/DESIGN-GUIDE.md', import.meta.url), 'utf8'), /changes only the limits, never the ambition/);
  // Pressed twice: the open line is not written again.
  startWork(j, { file, roleList: lists });
  assert.equal(fs.readFileSync(file, 'utf8').split('START NEW SITE').length - 1, 1);
});

test('Start with unread client material ORDERS the read first; the design tool refuses until it is read (owner, 5 Dec + 12 Dec 2026)', async () => {
  const { unreadClientMaterial, askDesignChanges, readFirstRefusal } = await import('../server/latest-method.js');
  const { markRead } = await import('../scripts/client-material-read.mjs');
  const file = tmpInbox();
  const at = (t, text) => ({ at: t, text });
  const j = card({ kind: 'new-site', createdAt: '2026-12-05T08:00:00Z', description: 'New website, 6 pages, mockup attached' });
  // 12 Dec 2026: Start is never a dead end for the owner (it used to answer "read the client material first")
  const r0 = startWork(j, { file, roleList: lists });
  assert.equal(r0.step, 'design-home');
  assert.equal(j.work.readFirst, 1, 'the card keeps that the read was ordered');
  const line0 = fs.readFileSync(file, 'utf8');
  assert.match(line0, /START NEW SITE: "Test Co" \(card tcard1\) -> READ THE CLIENT MATERIAL FIRST \(1 unread: the card text/);
  assert.match(line0, /client-material-read\.mjs tcard1; ONLY THEN: free design Home first/);
  assert.match(j.comments.at(-1).text, /^First Claude reads all the client material \(1 not read yet\)/);
  // the design tool's guard: refused while unread, for this card only
  assert.match(readFirstRefusal(j), /REFUSED \(read the client material first\): 1 unread on card tcard1/);
  assert.equal(readFirstRefusal({ ...j, work: undefined }), null, 'a card without the ordered read is not stopped');
  // marking read needs the written list design/client-input-<date>.md
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'material-'));
  assert.throws(() => markRead(j, dir), /client-input/);
  fs.mkdirSync(path.join(dir, 'design'));
  fs.writeFileSync(path.join(dir, 'design', 'client-input-2026-12-05.md'), '- mockup.png: her Home mockup (Home)');
  markRead(j, dir, { now: new Date('2026-12-05T09:00:00Z') });
  assert.deepEqual(unreadClientMaterial(j), []);
  assert.equal(readFirstRefusal(j), null, 'read and listed: the design may be built');
  // CHANGED W6: "client material first" is the first step of the design job file
  assert.match(line0, /knowledge\/jobs\/design\.md/);
  assert.match(fs.readFileSync(new URL('../knowledge/jobs/design.md', import.meta.url), 'utf8'), /1\. \*\*Client material\.\*\*/);
  // a NEW client comment or file after the read: the next step's line orders the read again; our own comments do not
  j.design = { ...j.design, free: true, freePages: ['home'] };
  j.comments.push(at('2026-12-05T10:00:00Z', 'Trello comment (icynexis_technologies, 2026-12-05 10:00):\nworking on it'));
  assert.deepEqual(unreadClientMaterial(j), [], 'our own Trello comment is not client material');
  j.comments.push(at('2026-12-05T11:00:00Z', 'New files/links from Trello: about-mockup.pdf'));
  const file2 = tmpInbox();
  assert.equal(startWork(j, { file: file2, roleList: lists }).step, 'design-rest');
  assert.match(fs.readFileSync(file2, 'utf8'), /DESIGN THE OTHER PAGES: "Test Co" \(card tcard1\) -> READ THE CLIENT MATERIAL FIRST \(1 unread: New files/);
  assert.match(readFirstRefusal(j), /1 unread/);
  askDesignChanges(j, 'Bigger logo', { file: file2 });
  assert.match(fs.readFileSync(file2, 'utf8'), /DESIGN CHANGES: "Test Co" \(card tcard1\) -> READ THE CLIENT MATERIAL FIRST .*owner asks: "Bigger logo"/);
  markRead(j, dir, { now: new Date('2026-12-05T11:30:00Z') });
  assert.equal(readFirstRefusal(j), null);
  const file3 = tmpInbox();
  startWork(j, { file: file3, roleList: lists });
  assert.doesNotMatch(fs.readFileSync(file3, 'utf8'), /READ THE CLIENT MATERIAL FIRST/, 'all read: a plain line');
});

test('Start on a card with only the Home design approves Home and orders the other pages', () => {
  const file = tmpInbox();
  const j = card({ kind: 'new-site', design: { free: true, freePages: ['home'] } });
  const r = startWork(j, { file, roleList: lists });
  assert.equal(r.step, 'design-rest');
  assert.ok(j.design.homeApprovedAt);
  assert.match(fs.readFileSync(file, 'utf8'), /DESIGN THE OTHER PAGES: .*card tcard1/);
  // Owner 5 Dec 2026 (PERMANENT): "in the Home style" was read as "as simple as Home" (Wellness inner pages too plain).
  // Every design line carries the design ambition rule; the old words are gone.
  const rest = fs.readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.includes('DESIGN THE OTHER PAGES'));
  // CHANGED W6: the rule text lives in the design guide; the line names the job file
  assert.match(rest, /JOB design: knowledge\/jobs\/design\.md/);
  const guide = fs.readFileSync(new URL('../knowledge/DESIGN-GUIDE.md', import.meta.url), 'utf8');
  assert.match(guide, /details behind cards or native accordions/);
  assert.match(guide, /"In the Home style"\*\* = Home's colours, type, look kit and approved sections\. It does NOT mean Home's\s+simplicity/);
  assert.doesNotMatch(rest, /in the Home style/);
  assert.throws(() => startWork(card({ design: { free: true, freePages: ['home', 'about'] } }), { file }), /Approve design and start the build/);
  const approved = card({ design: { free: true, freePages: ['home', 'about'], approved: true } });
  assert.ok(buildInboxLine(approved, { file }).includes('BUILD: "Test Co" (card tcard1) -> 2 approved pages; latest: each page from its block list: build-from-layout.mjs'));
});

test('an asked-for build shows on the card: when, and who has it (not the same button again)', () => {
  const file = tmpInbox();
  const approved = card({ design: { free: true, freePages: ['home', 'about'], approved: true } });
  assert.equal(openBuildLine(approved, { file }), null, 'nothing asked yet');
  buildInboxLine(approved, { file, now: new Date('2026-11-29T14:22:00Z') });
  assert.deepEqual(openBuildLine(approved, { file }), { at: '2026-11-29T14:22', claim: '' });
  assert.match(buildAskedNote(openBuildLine(approved, { file })), /Build asked for 2026-11-29 14:22 \(UTC\)\. The next free Claude session starts it/);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\(times UTC\)\n/, '(times UTC) -- claimed by a chat: waits for <access>\n'));
  const asked = openBuildLine(approved, { file });
  assert.equal(asked.claim, 'a chat: waits for <access>');
  assert.match(buildAskedNote(asked), /A Claude chat has it: a chat: waits for &lt;access&gt;/);
  assert.equal(openBuildLine(card({ id: 'other' }), { file }), null, 'another card has no line');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('- [ ]', '- [x]'));
  assert.equal(openBuildLine(approved, { file }), null, 'a done line is not asked any more');
  assert.equal(buildAskedNote(null), '');
});

test('Start on a revision card: checklist + backups + quick edits in the inbox', () => {
  const file = tmpInbox();
  const j = card({ kind: 'revision', build: { siteUrl: 'https://oakhillstudio.squarespace.com' } });
  const r = startWork(j, { file, roleList: lists });
  assert.equal(r.step, 'revision');
  assert.equal(j.work.kind, 'revision');
  assert.match(j.comments[0].text, /checklist of every point/);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /START REVISION: "Test Co" \(card tcard1\) -> checklist data\/revisions\/oakhillstudio\/checklist\.md/);
  assert.match(text, /squarespace\/quick\.mjs/);
  assert.throws(() => startWork(card({ kind: 'shopify' }), { file }), /Shopify panel/);
});

test('the old method routes answer 410 with a plain message', () => {
  for (const action of ['generate', 'design', 'approve', 'copy', 'brand', 'site-revision']) {
    const e = oldRouteRefusal('POST', action);
    assert.equal(e?.status, 410, action);
    assert.match(e.message, /old method is switched off/);
  }
  assert.equal(oldRouteRefusal('GET', 'site-revision')?.status, 410);
  for (const [m, a] of [['POST', 'start'], ['POST', 'design-approve'], ['POST', 'sqsp-build'], ['GET', 'design'], ['PATCH', undefined]]) {
    assert.equal(oldRouteRefusal(m, a), null, `${m} ${a}`);
  }
  // Dropping a card on Generating (or a review card on Building) starts nothing.
  assert.equal(dropEffect({ status: 'new' }, { role: 'generating' }), null);
  assert.equal(dropEffect({ status: 'review' }, { role: 'building' }), null);
});

test('a revision card gets the revision panel; a new-site card gets ONE start button', () => {
  const rev = card({ kind: 'revision', description: 'https://oakhillstudio.squarespace.com' });
  assert.equal(panelFor(rev), 'revision');
  const html = revisionPanel(rev);
  assert.match(html, /Revision \(checklist \+ backups \+ quick edits\)/);
  assert.match(html, /data-site="start">Start revision</);
  assert.match(html, /oakhillstudio\.squarespace\.com/);
  assert.doesNotMatch(html, /Read the changes|Generate|site-plan/);
  assert.equal(kindLine(rev), 'Revision - latest method: checklist -> quick edits');
  assert.match(revisionPanel({ ...rev, work: { step: 'revision', requestedAt: '2026-11-28T22:00:00Z' } }), /Ask again/);

  const fresh = card({ kind: 'new-site' });
  assert.equal(panelFor(fresh), 'new-site');
  assert.equal(kindLine(fresh), 'New website - latest method: free design -> page-data build');
  assert.match(newSiteStart(fresh), /data-site="start">Start: free design \(Home first\)</);
  assert.doesNotMatch(newSiteStart(fresh), /Generate/);
  assert.match(newSiteStart(card({ design: { free: true, freePages: ['home'] } })), /Approve Home, design the other pages/);
  assert.equal(newSiteStart(card({ design: { free: true, freePages: ['home', 'about'] } })), '', 'all pages: the design block has the approve button');
  assert.equal(stepLine(card({ listId: 'building', design: { free: true, freePages: ['home', 'about'], approved: true } })), 'Design approved: building (page data)');
  assert.equal(panelFor(card({ shopify: { platform: 'shopify' } })), 'shopify');
});

// CHANGED W3b G1 (3 Dec 2026, owner: "remove each switch that turns a rule off"): OLD_METHOD_ALLOWED=1 used to bring
// the old editor method back (fastOn false, stopInsteadOfEditor false). The switch is removed: now it changes nothing.
test('the builders never switch to the old editor method (no switch brings it back)', () => {
  const keep = { FAST_OFF: process.env.FAST_OFF, BLOCKS_KEYS: process.env.BLOCKS_KEYS, OLD: process.env.OLD_METHOD_ALLOWED };
  try {
    process.env.FAST_OFF = '1';
    process.env.BLOCKS_KEYS = '1';
    process.env.OLD_METHOD_ALLOWED = '1';
    assert.equal(fastOn('blocks', () => {}), true);
    assert.equal(fastOn('phone', () => {}), true);
    assert.throws(() => stopInsteadOfEditor('page home, phone layout', 'blocks not found', () => {}), (e) => e.name === 'OldMethodStop' && /STOPPED \(latest method only\): page home, phone layout: blocks not found/.test(e.message));
  } finally {
    for (const [k, v] of [['FAST_OFF', keep.FAST_OFF], ['BLOCKS_KEYS', keep.BLOCKS_KEYS], ['OLD_METHOD_ALLOWED', keep.OLD]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

// NEW Shopify store (owner, 29 Nov 2026, Kestrel): the design flow shows and starts on a Shopify card too. The old
// board refused every Shopify card ("use the Shopify panel") and hid the design, so these tests fail on it.
test('new Shopify store: free design flow (Home first, approval, other pages), Shopify build line', async () => {
  const { isShopifyNew: isNewFront } = await import('../extension/js/latest.js');
  const file = tmpInbox();
  const shopCard = (design) => card({ kind: 'shopify', shopify: { platform: 'shopify', kind: 'new', store: 'abc.myshopify.com' }, ...(design ? { design } : {}) });
  const a = shopCard();
  assert.equal(isNewFront(a), true);
  assert.equal(startWork(a, { file }).step, 'design-home');
  assert.match(a.comments.at(-1).text, /Shopify/);
  const b = shopCard({ free: true, freePages: ['home'], shots: [] });
  assert.match(stepLine(b), /Home designed/);
  assert.match(newSiteStart(b), /Approve Home, design the other pages/);
  assert.equal(startWork(b, { file }).step, 'design-rest');
  const c = shopCard({ free: true, freePages: ['home', 'product'], approved: true });
  const line = buildInboxLine(c, { file });
  assert.match(line, /hidden theme copy/);
  assert.doesNotMatch(line, /build-card\.js/);
  assert.match(kindLine(c), /New Shopify store/);
  // A Shopify REVISION keeps the Shopify panel.
  assert.throws(() => startWork(card({ kind: 'shopify', shopify: { platform: 'shopify', kind: 'revision' } }), { file }), /Shopify panel/);
});

// "Ask for design changes" (owner, 29 Nov 2026): the request reaches Claude's inbox. Before, a card comment was the
// only way and it never reached Claude, so this fails on the old board (no askDesignChanges).
test('design changes asked on the board go on the card AND into the inbox, one line per request', async () => {
  const { askDesignChanges } = await import('../server/latest-method.js');
  const file = tmpInbox();
  const j = card({ kind: 'shopify', shopify: { platform: 'shopify', kind: 'new' }, design: { free: true, freePages: ['home'] } });
  assert.throws(() => askDesignChanges(j, '   ', { file }), /Write what should change/);
  const l1 = askDesignChanges(j, 'Bigger logo\nlighter "background"', { file });
  const l2 = askDesignChanges(j, 'Another hero photo', { file });
  assert.match(l1, /DESIGN CHANGES: .*Bigger logo lighter 'background'/);
  assert.ok(l2, 'a second request is its own line');
  assert.equal(fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.startsWith('- [ ]') && l.includes('DESIGN CHANGES')).length, 2);
  assert.equal(j.design.changeRequests.length, 2);
  assert.match(j.comments.at(-1).text, /Design changes asked for: Another hero photo/);
  assert.throws(() => askDesignChanges(card(), 'x', { file }), /no design/);
});

test('approving a new Shopify store design says Shopify, not Squarespace (Kestrel, 29 Nov)', async () => {
  const { approveFreeDesign } = await import('../server/free-design.js');
  const j = card({ kind: 'shopify', shopify: { platform: 'shopify', kind: 'new' }, design: { free: true, freePages: ['home', 'shop'] } });
  approveFreeDesign(j);
  assert.match(j.comments.at(-1).text, /hidden Shopify theme/i);
  assert.doesNotMatch(j.comments.at(-1).text, /Squarespace/);
});

// A ONE-PAGE site (owner, 1 Dec 2026: the test site Quillmoor, "one landing page with 5 sections"). Its one designed
// page is the whole design. The old board treated every 1-page design as "Home first": it showed "Approve Home, design
// the other pages" and that button queued DESIGN THE OTHER PAGES for a site that has no other pages (a dead end).
test('one-page site (design.onePage): the next step is the owner\'s Approve, never "design the other pages"', async () => {
  const { designStep } = await import('../server/latest-method.js');
  const one = card({ kind: 'new-site', design: { free: true, onePage: true, freePages: ['home'], shots: [] } });
  assert.equal(designStep(one), 'approve');
  assert.equal(newSiteStart(one), '', 'the design block has the Approve button');
  assert.equal(stepLine(one), 'Design ready: waiting for your approval');
  assert.throws(() => startWork(one, { file: tmpInbox() }), /Approve design and start the build/);
  // Home-first sites keep the old flow.
  const homeFirst = card({ kind: 'new-site', design: { free: true, freePages: ['home'], shots: [] } });
  assert.equal(designStep(homeFirst), 'design-rest');
  assert.match(newSiteStart(homeFirst), /Approve Home, design the other pages/);
});

// 15 Dec 2026 (owner, Northwind Delta): a revision card whose client wants NEW pages got a Home design, but the board
// showed only the revision panel (no Design part, no approve button) and Start would have started a revision again.
test('new pages on a revision card: while the design waits, the design panel and the design steps; approved = revision again', () => {
  const waiting = card({ kind: 'revision', description: 'https://cedar-lantern-p8f2.squarespace.com', design: { free: true, freePages: ['home'] } });
  assert.equal(panelFor(waiting), 'new-site', 'the Design part with Approve Home is shown');
  assert.match(newSiteStart(waiting), /Approve Home, design the other pages/);
  const file = tmpInbox();
  const r = startWork(waiting, { file, roleList: lists });
  assert.equal(r.step, 'design-rest', 'Approve Home designs the other pages, it does not start a revision');
  assert.match(fs.readFileSync(file, 'utf8'), /DESIGN THE OTHER PAGES/);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /START REVISION/);

  // approved and its build asked for (Northwind 15 Dec 01:37): the design stays shown, Start asks for the build again
  const building = card({ kind: 'revision', listId: 'building', design: { free: true, freePages: ['home', 'about'], approved: true }, work: { step: 'build' } });
  assert.equal(panelFor(building), 'new-site', 'the design and the build note stay on the card while it is built (no Start revision)');
  assert.equal(startWork(building, { file: tmpInbox(), roleList: lists }).step, 'build');
  // delivered (marker) or an old approved design without a build asked: the revision flow
  const delivered = card({ kind: 'revision', design: { free: true, freePages: ['home', 'about'], approved: true }, work: { step: 'build' }, deliveryReview: { deliveredAt: '2026-12-09T15:38:29Z' } });
  assert.equal(panelFor(delivered), 'revision');
  assert.equal(startWork(delivered, { file: tmpInbox(), roleList: lists }).step, 'revision', 'Start never builds a delivered site again');
  const old = card({ kind: 'revision', design: { free: true, freePages: ['home', 'about'], approved: true } });
  assert.equal(panelFor(old), 'revision');
  assert.equal(startWork(old, { file: tmpInbox(), roleList: lists }).step, 'revision');
  assert.equal(panelFor(card({ kind: 'revision' })), 'revision');
});
