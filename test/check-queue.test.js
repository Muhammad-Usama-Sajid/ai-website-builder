// THE CHECK QUEUE (plan A, owner OK 16 Dec 2026: "no AI waits"; quality must not drop). Before: a PAGE REVIEW session
// ran the finish check itself and waited in the site's heavy-run line (up to 92 min), and one review judged from a
// finish check of the DAY BEFORE (its own wait script failed). Now plain code checks the page, and the review starts
// only with a check NEWER than the page's last save. Neutral made-up data only (BAD-HABITS 18).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { notePage, noteSave, lastSaveOf } from '../squarespace/save-stamp.mjs';
import { checkState, request, requestsOf, checkOne, ensureChecks, queueOn, sheetName, reviewCheckNote, resultFile, MAX_FAILS, runHost } from '../scripts/check-queue.mjs';
import { blockReason, parseInbox, queueMode } from '../scripts/auto-work.mjs';

const SITE = 'https://example-practice.squarespace.com';
const HOST = 'example-practice.squarespace.com';
const ID = 'zzcard000001';
const tmp = () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'cq-'));
  fs.mkdirSync(path.join(data, 'clients', ID, 'pages', 'finish'), { recursive: true });
  fs.writeFileSync(path.join(data, 'clients', ID, 'job.json'), JSON.stringify({ build: { siteUrl: SITE } }));
  return data;
};
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const writeResult = (data, page, r) => fs.writeFileSync(resultFile(path.join(data, 'clients', ID), page), JSON.stringify(r));
const goodResult = (startedAt) => ({ page: 'about', startedAt, finishedAt: new Date(Date.parse(startedAt) + 60000).toISOString(), finish: { ran: true, file: 'f.md', checkedAt: startedAt, open: 3, pageOpen: 2 }, sheet: { ran: true, name: 'about', file: 's.md', at: startedAt, off: 4 } });

test('the last save of a page: its own saves (slug and new-<slug>), the site-wide CSS, the build time; newest wins', () => {
  const data = tmp();
  assert.equal(lastSaveOf(SITE, 'about', { data }), null, 'nothing known yet');
  notePage(SITE, 'new-about', 'cid-about', { data }); notePage(SITE, 'contact', 'cid-contact', { data });
  noteSave(SITE, { cid: 'cid-about', at: ago(30), data });
  noteSave(SITE, { cid: 'cid-contact', at: ago(5), data });
  assert.match(lastSaveOf(SITE, 'about', { data }).from, /new-about/, 'the hidden new-about page counts for about');
  assert.ok(Date.parse(lastSaveOf(SITE, 'about', { data }).at) < Date.now() - 25 * 60000, "another page's save does not count");
  noteSave(SITE, { kind: 'site', at: ago(2), data });
  assert.equal(lastSaveOf(SITE, 'about', { data }).kind, 'site', 'the site-wide CSS can change any page');
  fs.mkdirSync(path.join(data, 'clients', ID, 'design', 'layout'), { recursive: true });
  fs.writeFileSync(path.join(data, 'clients', ID, 'design', 'layout', 'about.built.json'), JSON.stringify({ at: ago(1) }));
  assert.equal(lastSaveOf(SITE, 'about', { data, clientId: ID }).kind, 'build');
  // an older save (before the record existed): the backup each save makes first
  const d2 = tmp(); const b = path.join(d2, 'layout-edit', 'example-practice', 'about', 'backups'); fs.mkdirSync(b, { recursive: true }); fs.writeFileSync(path.join(b, 'x.json'), '{}');
  assert.match(lastSaveOf(SITE, 'about', { data: d2 }).from, /backup/);
});

test('a check is fresh only when it STARTED after the last save (the About review judged from a check of the day before)', () => {
  const data = tmp();
  assert.equal(checkState(ID, 'about', { data }).fresh, false, 'no queue check yet');
  writeResult(data, 'about', goodResult(ago(60)));
  assert.equal(checkState(ID, 'about', { data }).fresh, true, 'no save after it');
  notePage(SITE, 'about', 'cid-a', { data }); noteSave(SITE, { cid: 'cid-a', at: ago(10), data });
  const st = checkState(ID, 'about', { data });
  assert.equal(st.fresh, false); assert.match(st.why, /saved at .* after the last check started/);
  writeResult(data, 'about', goodResult(ago(5)));
  assert.equal(checkState(ID, 'about', { data }).fresh, true);
  // a check that did not run both tools is never fresh
  writeResult(data, 'about', { ...goodResult(ago(4)), sheet: { ran: false } });
  assert.equal(checkState(ID, 'about', { data }).fresh, false);
});

test(`after ${MAX_FAILS} failed queue runs since the last save the review measures itself (never a dead end)`, () => {
  const data = tmp();
  writeResult(data, 'about', { fails: [{ at: ago(3) }, { at: ago(2) }] });
  assert.equal(checkState(ID, 'about', { data }).gaveUp, false);
  writeResult(data, 'about', { fails: [{ at: ago(3) }, { at: ago(2) }, { at: ago(1) }] });
  assert.equal(checkState(ID, 'about', { data }).gaveUp, true);
  assert.match(reviewCheckNote(checkState(ID, 'about', { data })).join(' '), /measure it yourself/);
});

const inbox = (extra = '') => parseInbox([
  `- [x] 2026-12-16T03:21 PAGE BUILD: "Zz Site" (card ${ID}) page about -> fix the review faults (times UTC) -- DONE`,
  `- [ ] 2026-12-16T03:21 PAGE REVIEW: "Zz Site" (card ${ID}) page about -> SEPARATE REVIEW (times UTC)`,
  `- [ ] 2026-12-16T03:22 PAGE REVIEW: "Zz Site" (card ${ID}) page contact -> SEPARATE REVIEW (times UTC) -- LEFT FOR owner: PAUSED`,
  `- [ ] 2026-12-16T03:22 PAGE REVIEW: "Other" (card zzcard000002) page home -> SEPARATE REVIEW (times UTC)`,
  extra].join('\n'));

test('the worker starts a queue card\'s review only with a fresh check; other cards as before', () => {
  const lines = inbox();
  const about = lines.find((l) => l.page === 'about' && l.job === 'review');
  const other = lines.find((l) => l.card === 'zzcard000002');
  const waiting = { checkWhy: (id) => (id === ID ? 'waits for the check queue (plain code, no AI): no check by the queue yet' : null) };
  assert.match(blockReason(about, lines, waiting), /waits for the check queue/);
  assert.equal(blockReason(about, lines, { checkWhy: () => null }), null, 'a fresh check: it starts');
  assert.equal(blockReason(other, lines, waiting), null, 'a card without the queue starts as before');
  assert.equal(blockReason(about, lines, {}), null, 'no queue configured: as before');
});

test('the tick requests a check for each ready review of a queue card (not paused lines, not other cards) and starts a runner', () => {
  const data = tmp(); let kicked = 0;
  const cfg = { checkQueue: { cards: [ID] } };
  assert.equal(queueOn(cfg, ID), true); assert.equal(queueOn(cfg, 'zzcard000002'), false); assert.equal(queueOn({}, ID), false);
  const out = ensureChecks(inbox(), { cfg, data, kick: () => { kicked++; } });
  assert.deepEqual(out.map((o) => `${o.page}:${o.state}`), ['about:queued']);
  assert.equal(kicked, 1);
  assert.deepEqual(requestsOf(HOST, { data }).map((r) => r.page), ['about']);
  assert.equal(request(ID, 'about', { data }), 'already queued', 'never twice');
  assert.deepEqual(ensureChecks(inbox(), { cfg, data, reviewReady: () => false, kick: () => {} }), [], 'a review that waits for something else gets no check yet');
  assert.deepEqual(requestsOf(HOST, { data }), [], 'and its queued check is dropped (a fix round of the page comes first; its save would make the check old)');
});

test('one queue run: the gate, then the review sheet under the name the gate checked (new-<page>); the result has both times', async () => {
  const data = tmp(); const calls = [];
  const fin = path.join(data, 'clients', ID, 'pages', 'finish');
  const tools = async (args) => {
    calls.push(`${path.basename(args[0])} ${/finish/.test(args[0]) ? args[4] : args[3]}`);
    if (/finish-page/.test(args[0])) { fs.writeFileSync(path.join(fin, 'about.json'), JSON.stringify({ url: `${SITE}/new-about`, checkedAt: new Date().toISOString(), open: [1, 2], pageOpen: 1 })); return { code: 1, ms: 1000, out: '' }; }
    fs.writeFileSync(path.join(fin, 'new-about-review-sheet.md'), '# sheet'); return { code: 0, ms: 2000, out: 'OFF lines: 7' };
  };
  request(ID, 'about', { data });
  await runHost(HOST, { data, tools, afterEach: null });
  assert.deepEqual(calls, ['finish-page.mjs about', 'review-page.mjs new-about']);
  const r = JSON.parse(fs.readFileSync(resultFile(path.join(data, 'clients', ID), 'about'), 'utf8'));
  assert.equal(r.finish.open, 2); assert.equal(r.sheet.off, 7); assert.equal(r.sheet.name, 'new-about'); assert.ok(r.finishedAt);
  assert.equal(checkState(ID, 'about', { data }).fresh, true);
  assert.deepEqual(requestsOf(HOST, { data }), [], 'the request is done');
  const ev = fs.readFileSync(path.join(data, 'builder', 'check-queue', 'events.jsonl'), 'utf8');
  assert.match(ev, /"kind":"request"/); assert.match(ev, /"kind":"start"/); assert.match(ev, /"kind":"done"/);
});

test('a failed gate run is recorded as a fail (no sheet run, not fresh)', async () => {
  const data = tmp(); const calls = [];
  const tools = async (args) => { calls.push(args[0]); return { code: 2, ms: 10, out: 'SITE BUSY' }; };
  const r = await checkOne({ id: ID, page: 'about', site: SITE, at: ago(1) }, { data, tools });
  assert.equal(calls.length, 1, 'the sheet is not made without a gate');
  assert.equal(r.fails.length, 1); assert.equal(checkState(ID, 'about', { data }).fresh, false);
});

test('sheetName: the address the gate checked', () => {
  assert.equal(sheetName({ url: `${SITE}/new-about` }, 'about'), 'new-about');
  assert.equal(sheetName({ url: `${SITE}/about` }, 'about'), 'about');
  assert.equal(sheetName({ url: `${SITE}/other` }, 'about'), 'about');
});

test('queueMode: a review reads the fresh check and cannot run the tools; a fix round leaves the checks to the queue', () => {
  const cfg = { checkQueue: { cards: [ID] } };
  const [about] = inbox().filter((l) => l.page === 'about' && l.job === 'review');
  const build = inbox().find((l) => l.job === 'build');
  const fresh = () => ({ fresh: true, result: goodResult(ago(5)), lastSave: { at: ago(9) } });
  const m = queueMode(about, cfg, false, { state: fresh });
  assert.deepEqual(m.env, { CHECK_QUEUE_ONLY: ID }); assert.match(m.note.join(' '), /DO NOT run finish-page\.mjs check/);
  const old = queueMode(about, cfg, false, { state: () => ({ fresh: false, gaveUp: true, why: 'x' }) });
  assert.equal(old.env, null, 'the queue gave up: the review measures itself');
  assert.deepEqual(queueMode(build, cfg, false).env, { CHECK_QUEUE_ONLY: ID });
  assert.equal(queueMode(about, {}, false), null, 'no queue: as before');
  assert.equal(queueMode(about, cfg, true), null, 'the reply worker: never');
  assert.equal(queueMode({ ...about, page: null }, cfg, false), null, 'a whole-site line (site end) checks as before');
});

test('in a queue session the two measuring tools refuse and do nothing', () => {
  const env = { ...process.env, CHECK_QUEUE_ONLY: ID }; delete env.CHECK_QUEUE_RUNNER;
  const fp = spawnSync(process.execPath, ['squarespace/finish-page.mjs', 'check', SITE, ID, 'about'], { env, encoding: 'utf8', timeout: 60000 });
  assert.equal(fp.status, 3); assert.match(fp.stdout, /REFUSED \(check queue/);
  const rp = spawnSync(process.execPath, ['squarespace/review-page.mjs', SITE, ID, 'about'], { env, encoding: 'utf8', timeout: 60000 });
  assert.equal(rp.status, 3); assert.match(rp.stdout, /REFUSED \(check queue/);
});
