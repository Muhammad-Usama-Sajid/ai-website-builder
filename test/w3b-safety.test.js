// W3b (work order 3, owner 3 Dec 2026): G3 hard limit per page, G4 stop on a lost sign-in / changed page data, G5 the
// quick full test after every tool change, G6 the daily summary. Each test fails on the old tool (none of this existed:
// a lost sign-in was waited out up to 10 x 30 s, no page limit, no full test, no summary). All files go to temp folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageShapeFaults, signInTrouble, stopAndTell, activeHold, assertNoHold, holdFile, stopsLog, SignInStop } from '../squarespace/stop-tell.mjs';
import { retryPageData, isStop } from '../squarespace/fast-methods.mjs';
import { ensureSignedIn } from '../squarespace/site-signin.mjs';
import { lineTime, limitOf, limitWhy, overLimit, pageUse, okLimitSince, liveOver, tokenCounter, tellLimit, suggest } from '../scripts/page-limit.mjs';
import { logTokens, readUsage } from '../scripts/page-metrics.mjs';
import { blockReason, parseInbox } from '../scripts/auto-work.mjs';
import { lastPassed, isToolCode, listFaults, fitWidenings } from '../scripts/full-test.mjs';
import { expandPage, textHtml } from '../squarespace/layout-list.mjs';
import { builtOf } from '../squarespace/build-from-layout.mjs';
import { toLayout } from '../squarespace/layout-changes.mjs';
import { transcriptTokens, openQuestions, summaryText, daysToPost, dailyTick, dayWindow } from '../scripts/daily-summary.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'w3b-'));
const board = (id, text, at) => ({ id, at, text, from: 'board' });
/** a temp data folder with one card (job.json) and the chat card */
function dataDir() {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'clients', 'card1'), { recursive: true });
  fs.writeFileSync(path.join(d, 'clients', 'card1', 'job.json'), JSON.stringify({ id: 'card1', comments: [] }));
  fs.mkdirSync(path.join(d, 'phone-app'), { recursive: true });
  fs.writeFileSync(path.join(d, 'phone-app', 'chat.json'), JSON.stringify({ cardId: 'card1' }));
  return d;
}
const comments = (d) => JSON.parse(fs.readFileSync(path.join(d, 'clients', 'card1', 'job.json'), 'utf8')).comments;

// ---------------------------------------------------------------- G4
const goodDoc = () => ({ regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: [{ content: { value: { id: 'b1', definitionName: 'website.components.html', value: {} } }, layout: { desktop: { start: { x: 1, y: 1 }, end: { x: 5, y: 3 } } } }] } }, { id: 's2', fluidEngineContext: null }] }] });
test('G4: the page shape check knows the real page documents and finds a changed one', () => {
  assert.deepEqual(pageShapeFaults(goodDoc()), []);
  assert.match(pageShapeFaults({ sections: [] })[0], /no "regions"/);
  const d = goodDoc(); d.regions[0].sections[0].fluidEngineContext.gridContents[0].layout.desktop = { from: [1, 1] };
  assert.match(pageShapeFaults(d)[0], /no layout.desktop start/);
  const e = goodDoc(); e.regions[0].sections[0].fluidEngineContext = { blocks: [] };
  assert.match(pageShapeFaults(e)[0], /no "gridContents"/);
  // every page backup the save step kept (real Squarespace documents) has the known shape: no false stop
  const dir = path.join(ROOT, 'data', 'layout-edit');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).flatMap((s) => { try { return fs.readdirSync(path.join(dir, s)).flatMap((p) => { try { return fs.readdirSync(path.join(dir, s, p, 'backups')).map((f) => path.join(dir, s, p, 'backups', f)); } catch { return []; } }); } catch { return []; } }).slice(-60) : [];
  for (const f of files) assert.deepEqual(pageShapeFaults(JSON.parse(fs.readFileSync(f, 'utf8'))), [], f);
});

test('G4: only a 401 / 403 / missing crumb is a lost sign-in (a timeout or a 500 is not)', () => {
  for (const t of ['reading the page document failed (HTTP 401)', 'HTTP 403', 'no crumb cookie in this tab (not signed in?)']) assert.equal(signInTrouble(t), true, t);
  for (const t of ['page.goto: Timeout 90000ms exceeded', 'the save was refused (HTTP 500)', 'net::ERR_ABORTED']) assert.equal(signInTrouble(t), false, t);
});

test('G4: a stop puts a hold on, tells the board ONCE, and only the owner\'s "OK RESUME" ends it', () => {
  const d = dataDir();
  const e1 = stopAndTell('sign-in lost', 'x answered HTTP 401', { site: 'https://x.squarespace.com', clientId: 'card1', data: d, log: () => {}, now: new Date('2026-12-03T10:00:00Z') });
  assert.ok(e1 instanceof SignInStop && isStop(e1));
  stopAndTell('sign-in lost', 'again', { clientId: 'card1', data: d, log: () => {}, now: new Date('2026-12-03T10:01:00Z') });
  assert.equal(comments(d).length, 1, 'one board comment per hold');
  assert.match(comments(d)[0].text, /STOPPED \(sign-in lost\).*OK RESUME/);
  assert.equal(fs.readFileSync(stopsLog(d), 'utf8').trim().split('\n').length, 2);
  assert.throws(() => assertNoHold({ data: d }), /on hold since 2026-12-03T10:00:00/);
  // a script's comment, or an OK written BEFORE the stop, does not end it
  assert.ok(activeHold({ data: d, comments: [{ id: 'a', at: '2026-12-03T11:00:00Z', text: 'OK RESUME' }, board('b', 'OK RESUME', '2026-12-03T09:00:00Z')] }));
  assert.equal(activeHold({ data: d, comments: [board('c', 'OK RESUME signed in again', '2026-12-03T11:00:00Z')] }), null);
  assert.equal(fs.existsSync(holdFile(d)), false);
});

test('G4: a lost sign-in in a page-data step is NOT tried again (was: 3 tries with waits)', async () => {
  let tries = 0; const told = [];
  const tell = (kind, what) => { told.push(kind); return new SignInStop(what); };
  await assert.rejects(retryPageData('page x, places', async () => { tries++; throw new Error('reading the page document failed (HTTP 401)'); }, { log: () => {}, sleep: async () => {}, tell }), (e) => e.name === 'SignInStop');
  assert.equal(tries, 1); assert.deepEqual(told, ['sign-in lost']);
  // any other failure keeps its tries
  tries = 0;
  const r = await retryPageData('x', async () => { tries++; throw new Error('Timeout 30000ms exceeded'); }, { log: () => {}, sleep: async () => {}, tell });
  assert.equal(r.ok, false); assert.equal(tries, 3);
});

test('G4: ensureSignedIn does ONE handshake; not back, or lost again in the same run = STOP', async () => {
  const told = [];
  const tell = (kind, what) => { told.push(what); return new SignInStop(what); };
  const ctx = { newPage: async () => ({ route: async () => {}, goto: async () => {}, close: async () => {} }) };
  const tab = (statuses) => ({ evaluate: async () => statuses.shift() ?? 401 });
  // back after the handshake
  assert.equal((await ensureSignedIn(ctx, tab([401, 200]), 'https://a.example', { tell, noHold: () => {}, waitMs: 2000 })).ok, true);
  // the same site loses it again in this run: stop at once (no second handshake)
  await assert.rejects(ensureSignedIn(ctx, tab([401]), 'https://a.example', { tell, noHold: () => {} }), /again after its sign-in handshake/);
  // not back after the one handshake: stop
  await assert.rejects(ensureSignedIn(ctx, tab([403, 403, 403]), 'https://b.example', { tell, noHold: () => {}, waitMs: 2000 }), /did not bring it back/);
  // no answer at all (the tab did not load) is a plain failure, no stop
  await assert.rejects(ensureSignedIn(ctx, tab([0]), 'https://c.example', { tell, noHold: () => {} }), /did not answer the sign-in check \(HTTP 0\)/);
  assert.equal(told.length, 2);
});

test('G4: the waiting loops are gone from the tool (no "waiting 30s" on a lost sign-in)', () => {
  for (const f of ['squarespace/site-styles-data.mjs', 'squarespace/focal-points.mjs', 'squarespace/remove-leftover-section.mjs', 'squarespace/form-fields.mjs', 'squarespace/settings-data.js']) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.doesNotMatch(s, /signed out of the site: waiting 30s|a sign-in drop \(401\) is waited out/, f);
    assert.match(s, /stopAndTell\('sign-in lost'/, f);
  }
  const pdb = fs.readFileSync(path.join(ROOT, 'squarespace', 'page-data-blocks.mjs'), 'utf8');
  assert.match(pdb, /assertPageShape\(doc/);
});

// ---------------------------------------------------------------- G3
const usageRow = (card, page, minutes, tokens, startedAt) => ({ card, finished: new Date(startedAt + minutes * 60000).toISOString(), startedAt, minutes, tokens, log: `data/trello-sync/auto-work/2026-12-03-10-00-${card}-${page}.log` });
test('G3: no limit is used until the owner decides the numbers', () => {
  assert.deepEqual(limitOf({}), { minutes: null, tokens: null, per: 'page' }); // W6: + per (page or card)
  assert.deepEqual(limitOf({ pageLimit: { minutes: null, tokens: null } }), { minutes: null, tokens: null, per: 'page' });
  const usage = [usageRow('c', 'home', 900, 9e8, Date.parse('2026-12-03T10:00:00Z'))];
  assert.equal(limitWhy('c', 'home', { cfg: {}, usage, lines: [], comments: [] }), null);
});

test('G3: a page at its limit is not started; "OK LIMIT <page>" gives it a new budget', () => {
  const cfg = { pageLimit: { minutes: 90, tokens: 30e6 } };
  const t0 = Date.parse('2026-12-03T08:00:00Z');
  const usage = [usageRow('c', 'home', 50, 10e6, t0), usageRow('c', 'home', 45, 5e6, t0 + 3 * 3600e3), usageRow('c', 'about', 200, 1e6, t0)];
  assert.deepEqual(pageUse({ card: 'c', page: 'home', usage, lines: [] }), { sessions: 2, minutes: 95, tokens: 15e6 });
  assert.match(limitWhy('c', 'home', { cfg, usage, lines: [], comments: [] }), /PAGE LIMIT: page home used 95 of 90 minutes/);
  assert.equal(overLimit({ minutes: 10, tokens: 31e6 }, limitOf(cfg)), '31.0M of 30.0M AI tokens');
  // his board comment after the first session: only the later session counts
  const ok = [board('k', 'OK LIMIT home', new Date(t0 + 3600e3).toISOString())];
  assert.equal(okLimitSince(ok, 'home'), t0 + 3600e3);
  assert.equal(limitWhy('c', 'home', { cfg, usage, lines: [], comments: ok }), null);
  // a script comment is no OK
  assert.match(limitWhy('c', 'home', { cfg, usage, lines: [], comments: [{ id: 'z', at: new Date(t0 + 3600e3).toISOString(), text: 'OK LIMIT home' }] }), /PAGE LIMIT/);
  // the worker does not start it (blockReason)
  const [line] = parseInbox('- [ ] 2026-12-03T09:00 PAGE BUILD: "X" (card c) page home -> build it (times UTC)\n');
  assert.match(blockReason(line, [line], { limitWhy: () => 'PAGE LIMIT: page home used 95 of 90 minutes' }), /PAGE LIMIT/);
});

test('G3: during a session the page limit counts live minutes and tokens; tokens are counted once per message', () => {
  const lim = limitOf({ pageLimit: { minutes: 60, tokens: 20e6 } });
  assert.equal(liveOver({ prior: { minutes: 30, tokens: 1e6 }, elapsedMin: 20, liveTokens: 1e6, lim }), null);
  assert.match(liveOver({ prior: { minutes: 30, tokens: 1e6 }, elapsedMin: 31, liveTokens: 1e6, lim }), /over the page limit: 61 of 60 minutes/);
  const feed = tokenCounter();
  const msg = (id, n) => JSON.stringify({ type: 'assistant', message: { id, usage: { input_tokens: n, cache_creation_input_tokens: 0, cache_read_input_tokens: n, output_tokens: 0 } } });
  feed(msg('m1', 100)); feed(msg('m1', 100)); feed('not json');
  assert.equal(feed(msg('m2', 50)), 300);
  assert.equal(logTokens(['{"type":"assistant"}', JSON.stringify({ type: 'result', usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 3, output_tokens: 4 } })].join('\n')), 10);
  const rows = readUsage('finished,card,model,exit,cost_usd,turns,minutes,error,log\n2026-12-03T10:30:00Z,c,opus,0,1,2,3,no,data/x/2026-12-03-10-00-c-home.log\n', { tokensOf: () => 1234 });
  assert.equal(rows[0].tokens, 1234);
});

test('G3: past the limit the owner is told ONCE (card comment + question with NO default)', () => {
  const d = tmp(); const said = [];
  const o = { comment: (c, t) => said.push([c, t]), stateFile: path.join(d, 's.json'), questionsFile: path.join(d, 'q.md'), comments: [] };
  assert.equal(tellLimit('c', 'home', '95 of 90 minutes', o).told, true);
  assert.equal(tellLimit('c', 'home', '96 of 90 minutes', o).told, false);
  assert.equal(said.length, 1);
  assert.match(said[0][1], /STOPPED \(page limit\).*OK LIMIT home/);
  assert.match(fs.readFileSync(path.join(d, 'q.md'), 'utf8'), /PAGE LIMIT: card c page home.*NO DEFAULT/);
  assert.equal(suggest([{ minutes: 10, tokens: 1 }, { minutes: 20, tokens: 2 }, { minutes: 30, tokens: 3 }]).minutes.median, 20);
});

// ---------------------------------------------------------------- G5
test('G5: the quick full test must have passed on the code as it is now', () => {
  assert.equal(lastPassed({ last: null, fingerprint: 'a' }).ok, false);
  assert.match(lastPassed({ last: { ok: false, at: 't', why: 'faults' }, fingerprint: 'a' }).why, /FAILED/);
  assert.match(lastPassed({ last: { ok: true, at: 't', fingerprint: 'b' }, fingerprint: 'a' }).why, /code changed/);
  assert.equal(lastPassed({ last: { ok: true, at: 't', fingerprint: 'a' }, fingerprint: 'a' }).ok, true);
  assert.equal(isToolCode('squarespace/quick.mjs'), true); assert.equal(isToolCode('scripts/full-test/list.json'), true);
  assert.equal(isToolCode('knowledge/STATUS.md'), false); assert.equal(isToolCode('test/x.test.js'), false);
  assert.match(fs.readFileSync(path.join(ROOT, '.githooks', 'commit-msg'), 'utf8'), /node scripts\/full-test\.mjs --verify-commit "\$1"/);
  assert.equal(fs.existsSync(path.join(ROOT, '.githooks', 'pre-commit')), false, 'the commit-msg hook replaced it (owner 9 Dec 2026)');
  // the worker starts nothing while the test is not green on its code
  const [line] = parseInbox('- [ ] 2026-12-03T09:00 PAGE BUILD: "X" (card c) page home -> build it (times UTC)\n');
  assert.match(blockReason(line, [line], { testWhy: () => 'QUICK FULL TEST (owner rule G5): never run' }), /QUICK FULL TEST/);
});

test('G5 (W4): the full test builds its block list THE ONE WAY, and the saved page is checked block by block against it', () => {
  const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'full-test', 'zz-full-test.json'), 'utf8'));
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'full-test.mjs'), 'utf8');
  assert.match(src, /scripts\/design-from-layout\.mjs/); assert.match(src, /squarespace\/build-from-layout\.mjs/);
  assert.ok(!/'run', jobFile/.test(src), 'no own job any more: the list scripts make the page');
  const site = { images: { 'about-workshop-crop': { file: 'x.jpg' } } };
  const x = expandPage(list, site);
  assert.deepEqual(x.problems, []);
  assert.ok(!JSON.stringify(list.sections).match(/offset|scale|"code"|padding/));
  // a saved page that holds the list: no fault; a moved block, other words or an extra block: faults
  const KIND = { text: 'website.components.html', button: 'website.components.button', line: 'website.components.horizontalrule', image: 'website.components.imageFluid' };
  const page = (blocks) => ({ regions: [{ sections: [{ id: 's', fluidEngineContext: { gridContents: blocks } }] }] });
  const bs = x.sections[0].blocks;
  const real = bs.map((b, i) => ({ content: { value: { id: `b${i}`, definitionName: KIND[b.type], value: { html: b.words ? textHtml(b) : '', buttonText: b.text } } }, layout: { desktop: { ...toLayout(b.d), visible: true }, mobile: toLayout(b.m) } }));
  assert.deepEqual(listFaults(page(real), x, { builtOf }), []);
  const moved = structuredClone(real); moved[3].layout.desktop.start.x += 1;
  assert.ok(listFaults(page(moved), x, { builtOf }).some((f) => /not found once at desktop/.test(f)));
  const words = structuredClone(real); words[4].content.value.value.html = '<p>other words</p>';
  assert.ok(listFaults(page(words), x, { builtOf }).some((f) => /other words on the page/.test(f)));
  assert.ok(listFaults(page([...real, { ...real[1], content: { value: { ...real[1].content.value, id: 'extra' } } }]), x, { builtOf }).some((f) => /7 blocks on the page/.test(f)));
  // Q-FULLTEST-FIT (14 Dec 2026): the short-text fit widened a text block after the build -> it counts at the fit's
  // place (same id) only; the old check failed the full test on it ("s1 eyebrow: text not found once at desktop")
  const k = bs.findIndex((b) => b.type === 'text'); const wd = [...bs[k].d]; wd[1] += 2;
  const wide = structuredClone(real); wide[k].layout.desktop = { ...toLayout(wd), visible: true };
  assert.ok(listFaults(page(wide), x, { builtOf }).some((f) => /not found once at desktop/.test(f)), 'without the fit record: a fault');
  assert.deepEqual(listFaults(page(wide), x, { builtOf, widened: [{ id: `b${k}`, d: wd }] }), []);
  assert.ok(listFaults(page(wide), x, { builtOf, widened: [{ id: 'other', d: wd }] }).some((f) => /not found once/.test(f)), 'another block id: still a fault');
  const fd = tmp(); const ff = path.join(fd, 'fit-short-texts.json');
  fs.writeFileSync(ff, JSON.stringify({ at: '2026-12-14T05:42:34.800Z', sections: [{ n: 1, blocks: [{ id: 'b0', d: [3, 12, 5, 7] }] }] }));
  assert.deepEqual(fitWidenings(ff, Date.parse('2026-12-14T05:40:00Z')), [{ id: 'b0', d: [3, 12, 5, 7] }]);
  assert.deepEqual(fitWidenings(ff, Date.parse('2026-12-14T06:00:00Z')), [], 'an older fit record (another run) is not used');
});

// ---------------------------------------------------------------- G6
test('G6: the daily summary counts AI tokens of the day once per message, and lists what waits', () => {
  const win = dayWindow('2026-12-03');
  const row = (id, ts, n) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, usage: { input_tokens: n, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 } } });
  const inDay = new Date(win[0] + 3600e3).toISOString(); const before = new Date(win[0] - 3600e3).toISOString();
  assert.equal(transcriptTokens([[row('a', inDay, 10), row('a', inDay, 10), row('b', inDay, 5), row('c', before, 99)].join('\n')], win), 15);
  const q = ['G3. (Added by you.) Which numbers? NO DEFAULT.', 'IG. Use this line? ... ANSWERED 3 Dec: YES', 'AP. (Information, no answer needed.) list', 'LK. Is something missing?'].join('\n');
  assert.deepEqual(openQuestions(q), ['G3', 'LK']);
  const text = summaryText({ day: '2026-12-03', sessions: [{ card: 'c', page: 'home', exit: '1', error: 'no', minutes: 40, tokens: 2e6, cost: 3 }], tokensAll: 5e6, saves: { site: 4 }, commits: ['W3b'], fullTests: [{ ok: true }], stops: [{ kind: 'sign-in lost', site: 'https://x' }], hold: { at: 't', kind: 'sign-in lost', card: 'c' }, limits: [], questions: ['G3'] });
  for (const part of ['- Ran: 1 worker session', '4 page save', '1 tool change', 'quick full test: 1 run(s), 1 passed', '- Minutes: 40', '- AI tokens: 5.0M', "worker's part 2.0M", '- Failed: worker c home (exit 1); STOP sign-in lost', '- Waits for you: HOLD', 'G3']) assert.ok(text.includes(part), part);
  assert.ok(text.split('\n').length <= 10);
});

test('G6: ONE summary a day, at the first sync at or after 21:00; a missed day comes the next day', () => {
  const at = (h, d = 3) => new Date(2026, 11, d, h, 5).getTime();
  assert.deepEqual(daysToPost(at(20), { '2026-12-01': 'x', '2026-12-02': 'x' }), []);
  assert.deepEqual(daysToPost(at(21), { '2026-12-01': 'x', '2026-12-02': 'x' }), ['2026-12-03']);
  assert.deepEqual(daysToPost(at(9, 4), { '2026-12-02': 'x' }), ['2026-12-03']);
  const d = tmp(); const posts = [];
  const o = { stateFile: path.join(d, 'state.json'), card: 'card1', post: (c, t) => posts.push([c, t]), make: (day) => `summary ${day}` };
  assert.deepEqual(dailyTick({ ...o, now: at(10) }), []); // the first run ever starts with today, posts nothing before 21:00
  assert.deepEqual(dailyTick({ ...o, now: at(21) }), ['2026-12-03']);
  assert.deepEqual(dailyTick({ ...o, now: at(22) }), []);
  assert.deepEqual(posts, [['card1', 'summary 2026-12-03']]);
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'trello-sync.mjs'), 'utf8'), /dailyTick\(\)/);
});

test('G3 answered (owner 3 Dec 2026, answer A; raised 15 Dec "Raise the limits"): the worker config holds 180 minutes and 80M AI tokens per page', () => {
  // Fails on the old state (no pageLimit = no limit). The owner may change the numbers after W5; then change them here.
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'trello-sync', 'config.json'), 'utf8')).autoWork;
  assert.deepEqual(limitOf(cfg), { minutes: 180, tokens: 80_000_000, per: 'page', from: Date.parse('2026-12-04T12:55:00Z') }); // W6: + per // CHANGED: + countFrom (owner, old way does not count); CHANGED 4 Dec: Wellness restart = fresh budget (owner)
  assert.match(overLimit({ minutes: 181, tokens: 0 }, limitOf(cfg)) ?? '', /181 of 180 minutes/);
});

test('G3 old way (owner 3 Dec 2026): an old line past the limit stays blocked and never asks for OK LIMIT; old use does not count for a new line', () => {
  const cfg = { pageLimit: { minutes: 90, tokens: 40_000_000, countFrom: '2026-12-03T16:16:00Z' } };
  const T = (iso) => Date.parse(iso);
  const usage = [{ card: 'c1', log: 'data/x/2026-12-02-10-00-c1-p1.log', startedAt: T('2026-12-02T10:00:00Z'), minutes: 400, tokens: 90e6 }];
  const oldLine = { text: '2026-12-02T03:01 PAGE REVIEW: "S" (card c1) page p1 -> REVIEW', index: 0 };
  const newLine = { text: '2026-12-04T09:00 PAGE BUILD: "S" (card c1) page p1 -> BUILD', index: 1 };
  const lines = [{ ...oldLine, card: 'c1', page: 'p1' }];
  const ok = [{ id: 'o', at: '2026-12-03T17:00:00Z', text: 'OK LIMIT p1', from: 'board' }];
  const old = limitWhy('c1', 'p1', { cfg, usage, lines, comments: [], line: oldLine });
  assert.match(old ?? '', /^OLD LINE/);
  assert.doesNotMatch(old, /OK LIMIT/); // never asks him
  assert.match(limitWhy('c1', 'p1', { cfg, usage, lines, comments: ok, line: oldLine }) ?? '', /^OLD LINE/); // his OK does not free it
  assert.equal(limitWhy('c1', 'p1', { cfg, usage, lines, comments: [], line: newLine }), null); // the old use does not count
  // without countFrom the same new line was blocked by the old use until 15 Dec 2026; since then each job line counts
  // from its own time (owner: "I cant always check and ask to continue"; page-limit.mjs lineSince)
  assert.equal(limitWhy('c1', 'p1', { cfg: { pageLimit: { minutes: 90, tokens: 40e6 } }, usage, lines, comments: [], line: newLine }), null);
  // a session after countFrom counts for the new budget
  const later = [...usage, { card: 'c1', log: 'data/x/2026-12-04-10-00-c1-p1.log', startedAt: T('2026-12-04T10:00:00Z'), minutes: 95, tokens: 1e6 }];
  assert.match(limitWhy('c1', 'p1', { cfg, usage: later, lines, comments: [], line: newLine }) ?? '', /95 of 90 minutes/);
  assert.equal(lineTime('no time here'), null);
});

// Owner 9 Dec 2026: "small changes -> unit tests only; ONE full test per batch of changes (at most once a day, and
// always before worker ON)". A commit of tool code passes with a passed full test on its code, or with the batch note
// when npm test passed on exactly this code and these tests. The worker rule (G5 testWhy) is unchanged.
test('a small change commits with unit tests + the batch note; never without a passed npm test on that code', async () => {
  const { commitRefusal, BATCH_NOTE } = await import('../scripts/full-test.mjs');
  const note = `Fix x.\n\nunit tests pass; ${BATCH_NOTE} (owner's OK)\n`;
  const base = { staged: ['squarespace/quick.mjs'], fingerprint: 'c1', tests: 't1', last: { ok: true, at: 'a', fingerprint: 'c0' } };
  const unitOk = { ok: true, at: 'u', fingerprint: 'c1', tests: 't1' };
  assert.equal(commitRefusal({ ...base, staged: ['knowledge/STATUS.md', 'test/x.test.js'], unit: null }), null, 'no tool code: no rule');
  assert.equal(commitRefusal({ ...base, last: { ok: true, at: 'a', fingerprint: 'c1' }, unit: null }), null, 'a passed full test on this code');
  assert.equal(commitRefusal({ ...base, message: note, unit: unitOk }), null, 'the note + npm test passed on this code');
  assert.match(commitRefusal({ ...base, message: 'Fix x.', unit: unitOk }), /COMMIT REFUSED .*the note "unit tests pass; full test = next batch/);
  assert.match(commitRefusal({ ...base, message: note, unit: null }), /npm test has not recorded a run/);
  assert.match(commitRefusal({ ...base, message: note, unit: { ...unitOk, ok: false } }), /FAILED/);
  assert.match(commitRefusal({ ...base, message: note, unit: { ...unitOk, fingerprint: 'c0' } }), /changed after the last passed npm test/);
  assert.match(commitRefusal({ ...base, message: note, unit: { ...unitOk, tests: 't0' } }), /changed after the last passed npm test/);
  // npm test is the recording runner; the worker still needs the full test
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.test, 'node scripts/unit-tests.mjs');
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'auto-work.mjs'), 'utf8'), /lastPassed\(\)/);
});

test('a commit of rule files the tests read needs a PASSED npm test after their last change (9 Dec 2026: a rule file went over a tested limit unseen)', async () => {
  const { commitRefusal, isRuleFile } = await import('../scripts/full-test.mjs');
  assert.equal(isRuleFile('knowledge/CURRENT-METHODS.md'), true); assert.equal(isRuleFile('CLAUDE.md'), true); assert.equal(isRuleFile('knowledge/squarespace-map.json'), true);
  for (const p of ['knowledge/STATUS.md', 'knowledge/tool-fix-progress.md', 'knowledge/QUESTIONS-FOR-OWNER.md', 'knowledge/archive/x.md', 'scripts/a.mjs']) assert.equal(isRuleFile(p), false, p);
  const staged = ['knowledge/BAD-HABITS.md'];
  assert.match(commitRefusal({ staged, unit: { ok: false, at: new Date().toISOString() } }) ?? '', /the last npm test FAILED/);
  assert.match(commitRefusal({ staged, unit: { ok: true, at: '2000-01-01T00:00:00Z' } }) ?? '', /older than the change/);
  assert.equal(commitRefusal({ staged, unit: { ok: true, at: new Date(Date.now() + 60000).toISOString() } }), null, 'a passed run after the change');
});
