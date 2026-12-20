// 14 Dec 2026 (owner, alexmorgan: "why it rebuilds again and again, and even after my approved design it asks me again
// and again to write OK REBUILD home, OK REBUILD about ..."). Four tool faults made the loop; each test fails on the
// old code:
//   1. a bare "OK REBUILD" answering the tool's own question naming the pages was not read (asked 3 times, 12 h lost);
//   2. after his design approval every redraw still said "NOT ready for approval" on the card (9 times);
//   3. a review waited for 0 open items although he wrote "OK FAULTS all" (Services 556 ... waited a day);
//   4. a PAGE REVIEW shared the page's 90 minutes with its BUILD, so the Home review could never start.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rebuildApproval, faultsApproval, askedPages } from '../squarespace/approvals.mjs';
import { parseInbox, planBatch } from '../scripts/auto-work.mjs';
import { budgetTypeOf, jobTypeOf } from '../scripts/page-limit.mjs';
import { approvedRedrawComment } from '../scripts/design-from-layout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const owner = (at, text) => ({ id: `o${at}`, at, text, by: 'owner', from: 'board' });
const tool = (at, text) => ({ id: `t${at}`, at, text });

test('a bare "OK REBUILD" answers the tool question that named the pages (alexmorgan 12 Dec 23:15)', () => {
  const q = tool('2026-12-12T23:13:00Z', 'QUESTION (build): the site has the template\'s own demo pages: Home, About, Contact. Please write 3 lines here: OK REBUILD home / OK REBUILD about / OK REBUILD contact. Meanwhile I build the NEW pages.');
  const ack = tool('2026-12-12T23:15:01Z', 'Got your comment. Claude is reading it and answers here in a few minutes.');
  const comments = [q, owner('2026-12-12T23:15:00Z', 'OK REBUILD'), ack];
  assert.deepEqual(askedPages(q.text, 'REBUILD'), ['home', 'about', 'contact']);
  for (const p of ['home', 'about', 'contact']) assert.ok(rebuildApproval(comments, p), p);
  assert.equal(rebuildApproval(comments, 'services'), null, 'a page the question did not name is NOT covered');
  // lower case and "okay" are the same answer
  assert.ok(rebuildApproval([q, owner('2026-12-12T23:16:00Z', 'Okay rebuild')], 'about'));
  // no question naming pages before it (or older than 24 h): a bare OK covers nothing
  assert.equal(rebuildApproval([owner('2026-12-12T23:15:00Z', 'OK REBUILD')], 'home'), null);
  assert.equal(rebuildApproval([q, owner('2026-12-14T00:00:00Z', 'OK REBUILD')], 'home'), null);
  // the NEWEST request naming pages decides
  const q2 = tool('2026-12-12T23:14:00Z', 'QUESTION: please write OK REBUILD faq');
  assert.equal(rebuildApproval([q, q2, owner('2026-12-12T23:15:00Z', 'OK REBUILD')], 'home'), null);
  assert.ok(rebuildApproval([q, q2, owner('2026-12-12T23:15:00Z', 'OK REBUILD')], 'faq'));
  // the full form still works as before
  assert.ok(rebuildApproval([owner('2026-12-13T11:29:00Z', 'OK REBUILD home OK REBUILD about OK REBUILD contact')], 'contact'));
});

test('a bare "OK FAULTS" answers the tool question "OK FAULTS all"', () => {
  const q = tool('2026-12-13T02:31:00Z', 'QUESTION (build, all 5 pages): I need ONE short comment from you to start building: OK FAULTS all');
  assert.ok(faultsApproval([q, owner('2026-12-13T02:40:00Z', 'OK FAULTS')], 'contact'));
  assert.equal(faultsApproval([owner('2026-12-13T02:40:00Z', 'OK FAULTS')], 'contact'), null);
});

test('after the owner approved the design, a redraw never asks for approval on the card', () => {
  const t = approvedRedrawComment('home', 42);
  assert.doesNotMatch(t, /approval|approve\b|NOT ready/i);
  assert.match(t, /APPROVED, nothing to do/);
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'design-from-layout.mjs'), 'utf8');
  assert.match(src, /const redraw = !!d\.approved && !first;/, 'cardPictures must treat a redraw after approval as a fitting round');
  assert.match(src, /if \(!redraw && \(boardWorthy\(t\)/, 'a redraw after approval goes to the activity log, not the card');
});

test('with "OK FAULTS <page>" a review starts although the finish gate still has open items', () => {
  const lines = parseInbox(['# inbox',
    '- [x] 2026-12-13T17:22 PAGE BUILD: "alexmorgan" (card c1) page contact -> build (times UTC)',
    '- [ ] 2026-12-13T20:37 PAGE REVIEW: "alexmorgan" (card c1) page contact -> review (times UTC)'].join('\n'));
  const claims = (ok) => ({ bootMs: 0, gateOpen: () => 273, faultsOk: () => ok });
  assert.match(planBatch(lines, { claims: claims(false) }).waiting[0].why, /finish gate of contact is at 273/);
  assert.deepEqual(planBatch(lines, { claims: claims(true) }).start.map((l) => `${l.page}:${l.job}`), ['contact:review']);
});

test('a PAGE REVIEW has its own budget, not the minutes of the page BUILD', () => {
  assert.equal(budgetTypeOf('2026-12-13T21:38 PAGE REVIEW: "alexmorgan" (card c1) page home -> review'), 'review');
  assert.equal(budgetTypeOf('- [ ] 2026-12-13T21:38 PAGE REVIEW: "x" (card c1) page home -> y'), 'review');
  assert.equal(budgetTypeOf('2026-12-13T17:22 PAGE BUILD: "x" (card c1) page home -> y'), 'build');
  assert.equal(jobTypeOf('2026-12-13T21:38 PAGE REVIEW: "x" (card c1) page home -> y'), 'build', 'the job FILE stays the build file');
});

test('owner 14 Dec 2026: no OK REBUILD for a new site\'s template pages; a built page is never built again from scratch', async () => {
  const { rebuildRefusal } = await import('../squarespace/page-rules.mjs');
  const PAGES = [{ url: 'home', title: 'Home' }, { url: 'about', title: 'About' }];
  const demo = { page: 'about', title: 'About', pages: PAGES, pageExists: true };
  // the old rule asked for "OK REBUILD about" here (alexmorgan 12 Dec 23:13)
  assert.equal(rebuildRefusal({ ...demo, newSiteDemo: true }), null, 'a template demo page of a NEW site gets its design with no OK');
  assert.match(rebuildRefusal({ ...demo, newSiteDemo: false }), /not built by this tool/, 'a client page (revision card) is still fixed in place');
  // built once: never from scratch again, only change-only (the old rule rebuilt an own unfinished page)
  assert.match(rebuildRefusal({ ...demo, madeByTool: true, built: true }), /built already.*never built again from scratch.*--change-only/);
  assert.match(rebuildRefusal({ ...demo, newSiteDemo: true, madeByTool: true, built: true }), /built already/);
  assert.equal(rebuildRefusal({ ...demo, madeByTool: true }), null, 'a build that stopped part way (no record) continues');
  assert.equal(rebuildRefusal({ ...demo, madeByTool: true, built: true, approved: true }), null, 'his own OK REBUILD still works');
  for (const t of [rebuildRefusal({ ...demo }), rebuildRefusal({ ...demo, madeByTool: true, built: true })]) assert.match(t, /Never ask the owner for "OK REBUILD"/);
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  assert.match(src, /built: fs\.existsSync\(A\.builtFile\(client, page\)\), newSiteDemo: newSiteCard\(client\)/);
});

test('the strict check sees a LIVE shape block (SVG card + its drop-shadow) and a design form drawn as <div data-native="css:form"> (real Chrome)', async () => {
  const { chromium } = await import('playwright-core');
  const { measureElements } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    // the live Squarespace shape block of alexmorgan Contact: the card is an SVG path, its shadow a filter on .fe-block
    const live = `<div class="fe-block" style="position:absolute;left:120px;top:100px;width:393px;height:357px;filter:drop-shadow(rgba(11,27,46,0.12) 0px 18px 40px)">
      <div class="sqs-block"><div class="sqs-shape-block-container" data-shape-name="rectangle" style="width:393px;height:357px">
      <svg width="393" height="357" viewBox="0 0 393 357"><path fill="rgb(11, 27, 46)" d="M196.5,0 H369 A24,24 0 0 1 393,24 V333 A24,24 0 0 1 369,357 H24 A24,24 0 0 1 0,333 V24 A24,24 0 0 1 24,0 Z"></path></svg>
      </div></div></div>
      <h3 style="position:absolute;left:150px;top:140px;margin:0;color:#fff">Book a shoot</h3>`;
    const form = `<div class="form" data-native="css:form" style="position:absolute;left:700px;top:100px;width:500px"><label>Name</label><input><label>Company</label><input></div>`;
    await p.setContent(`<body style="margin:0"><section style="position:relative;height:600px">${live}${form}</section></body>`);
    const m = await p.evaluate(measureElements);
    const els = m.sections[0].els;
    const card = els.find((e) => e.kind === 'shape' && e.w === 393 && e.h === 357);
    assert.ok(card, 'the old check found no shape here (the card was "MISSING shape 383x296")');
    assert.deepEqual(card.fill.slice(0, 3), [11, 27, 46]);
    assert.equal(card.radius, 24);
    assert.match(card.shadow, /drop-shadow/);
    const labels = els.filter((e) => e.kind === 'text' && /^(name|company)$/i.test(e.text));
    assert.ok(labels.length === 2 && labels.every((e) => e.inForm), 'the old check compared the form labels one by one ("MISSING text name")');
    assert.ok((m.sections[0].groups ?? []).some((g) => g.kind === 'form'), 'the design form is a form group');
  } finally {
    await b.close();
  }
});
