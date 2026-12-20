// TOOL FIX PHASE 7 (3 Dec 2026, knowledge/TOOL-FIX-PLAN.md): worker and AI use. Each test fails on the worker of
// 3 Dec before phase 7: parallel 6; a review CONTINUE line and re-checks on the main model; no alarm; no restart on a
// code change; a hand-written round-4 page line started; page-jobs only threw at round 4 (nobody asked the owner);
// no per-page record; "our card to Review" read as card "to"; --dry printed only "switched off" while the worker was off.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DEFAULTS, readConfig, parseInbox, planBatch, blockReason, jobKind, modelFor, stallOf, stallStep, alarmTick, alarmCard,
  codeFingerprint, slotsFree, MAX_ROUNDS, chatCardId,
} from '../scripts/auto-work.mjs';
import { tellOwnerPastRounds, pageJobLines, appendLines } from '../scripts/page-jobs.mjs';
import { pageMetrics, readUsage, usageSummary, pageOfSession } from '../scripts/page-metrics.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aw-p7-'));
const real = readConfig(path.join(ROOT, 'data', 'trello-sync', 'config.json'));
const W = 'mz9c1e90d286';
const PB = (slug, extra = '') => `2026-12-03T01:00 PAGE BUILD: "Harbor Health" (card ${W}) page ${slug} -> build (times UTC)${extra}`;

test('sessions at once: 3 by default, 5 in the config (owner 15 Dec); the kept settings stay (worker ON only with the owner\'s OK, one site, Bloom final, pageBatch 0)', () => {
  assert.equal(DEFAULTS.parallel, 3, 'was 6');
  assert.equal(real.parallel, 6, 'config autoWork.parallel: owner 20 Dec 2026 (too much AI; 3 is too slow) = 6 (was 0 = no limit: 15-26 sessions an hour hit the account limit)');
  // The worker stays OFF until the owner says yes; ON only with his "OK WORKER ON" written in the config
  // (12 Dec 2026: his board comment "OK WORKER ON" on the new laptop, config workerOnNote).
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'trello-sync', 'config.json'), 'utf8'));
  if (real.enabled !== false) assert.match(raw.workerOnNote ?? '', /OK WORKER ON/, 'the worker is ON without the owner\'s recorded OK');
  // one website at a time: ON, unless the owner's words turning it off are recorded (18 Dec 2026: "run as much as in
  // parallel no one website at a time", config oneSiteNote)
  if (real.oneSite !== true) assert.match(raw.autoWork?.oneSiteNote ?? '', /owner.*no one website at a time/);
  // Wellness stays in the order; another site goes first only with the owner's words recorded (13 Dec 2026: his card
  // comments made alexmorgan the top priority, config siteOrderNote)
  assert.ok(real.siteOrder.includes(W));
  if (real.siteOrder[0] !== W) assert.match(raw.autoWork?.siteOrderNote ?? '', /owner/);
  assert.ok(real.finalCards.includes('mz1bbc4de199') || /REMOVED .*by the owner/.test(raw.finalCardsWhy?.mz1bbc4de199 ?? ''), 'Bloom is never worked on, unless the owner lifted it (18 Dec 2026)');
  assert.equal(real.pageBatch, 0, 'owner 3 Dec: maximum pages; only parallel limits');
  assert.equal(real.alarmMinutes, 15);
});

test('routine work runs on the cheaper model: reviews (also a CONTINUE without a colon), re-checks, measuring, status', () => {
  const cont = '2026-12-03T02:00 CONTINUE: PAGE REVIEW "Harbor Health" (card mz9c1e90d286) page about (part 2) -> go on';
  assert.equal(jobKind(cont), 'page-review', 'the old jobKind wanted "PAGE REVIEW: " and gave this line the main model');
  assert.equal(modelFor({ text: cont }, real), 'sonnet');
  for (const t of ['2026-12-03T02:00 RE-CHECK: "W" (card c1) -> finish-page check on all pages',
    '2026-12-03T02:00 RECHECK: "W" (card c1) page home -> again',
    '2026-12-03T02:00 MEASURE: "W" (card c1) -> measure-site-grid',
    '2026-12-03T02:00 STATUS: "W" (card c1) -> counts',
    '2026-12-03T02:00 CONTINUE: (card c1) (part 2 of 5) -> the last session stopped. THE JOB: 2026-12-03T01:00 RE-CHECK: "W" (card c1) -> all (times UTC)']) {
    assert.equal(jobKind(t), 're-check', t);
    assert.equal(modelFor({ text: t }, real), 'sonnet', t);
  }
  // the stronger model keeps building, designing, whole-site jobs and the owner's requests
  assert.equal(modelFor({ text: PB('home') }, real), 'opus');
  assert.equal(modelFor({ text: '2026-12-03T02:00 BUILD: "W" (card c1) -> measure the grid, then build all pages' }, real), 'opus', 'a word inside the job is not its kind');
  assert.equal(modelFor({ text: '2026-12-03T02:00 DESIGN THE OTHER PAGES: "W" (card c1) -> design' }, real), 'opus');
  assert.equal(modelFor({ text: '2026-12-03T02:00 OWNER REQUEST: "x" -> our card mzfa1c379d36' }, real), 'opus');
});

test('"our card to Review" is not a card: a SITE END line waits for its own card\'s page lines', () => {
  const lines = parseInbox([
    `- [ ] ${PB('home')}`,
    `- [ ] 2026-12-03T01:05 SITE END: "Harbor Health" (card ${W}) -> header, publish, deliver-site.mjs (our card to Review) (times UTC)`,
    '- [ ] 2026-12-03T02:00 OWNER REQUEST: "x" -> our card mzfa1c379d36 (times UTC)',
  ].join('\n'));
  assert.equal(lines[1].card, W, 'was "to"');
  assert.equal(lines[2].card, 'mzfa1c379d36');
  const plan = planBatch(lines, { max: 3 });
  assert.ok(!plan.start.includes(lines[1]), 'the SITE END line must wait');
});

// ROUNDS NEVER WAIT (owner 16 Dec 2026: "No OK Round please"). Before: a line past round 6 was refused until his
// board comment "OK ROUND <n> <page>", and page-jobs.mjs wrote a question and NO line, so the page stood still.
test('round limit gone: a page line past round 6 starts by itself, with no OK ROUND', () => {
  const lines = parseInbox([`- [ ] ${PB('faq (round 7)')}`, `- [ ] ${PB('home (round 6)')}`].join('\n'));
  assert.equal(MAX_ROUNDS, 6);
  assert.equal(blockReason(lines[0], lines), null, 'round 7 starts (the old rule refused it)');
  assert.equal(blockReason(lines[1], lines), null);
  assert.deepEqual(planBatch(lines, { max: 3 }).start.map((l) => l.page), ['faq', 'home']);
});

test('round 7: page-jobs writes the round and TELLS the owner once on the card (no question)', () => {
  const dir = tmp(); const seen = path.join(dir, 'seen.txt'); const said = [];
  const six = parseInbox(appendLines('', [PB('faq'), PB('faq (round 2)'), PB('faq (round 3)'), PB('faq (round 4)'), PB('faq (round 5)'), PB('faq (round 6)')]).replace(/- \[ \]/g, '- [x]'));
  const made = pageJobLines({ id: W, slugs: ['faq'], review: true, existing: six });
  assert.match(made.add[0], /page faq \(round 7\) -> /); assert.match(made.add[1], /PAGE REVIEW: .*page faq \(round 7\)/);
  assert.deepEqual(made.past, [{ slug: 'faq', round: 7 }]);
  const comment = (id, text) => said.push([id, text]);
  assert.equal(tellOwnerPastRounds({ id: W, slug: 'faq', round: 7, seenFile: seen, comment }).told, true);
  assert.equal(tellOwnerPastRounds({ id: W, slug: 'faq', round: 7, seenFile: seen, comment }).told, false, 'once per page and round');
  assert.equal(said.length, 1); assert.match(said[0][1], /FOR YOUR INFO: .*round 7 by itself.*No answer is needed/); assert.doesNotMatch(said[0][1], /QUESTION/);
});

test('page-jobs.mjs CLI at round 7 writes the round lines into the inbox (temp files only)', () => {
  const dir = tmp();
  const inbox = path.join(dir, 'inbox.md');
  fs.writeFileSync(inbox, appendLines('# inbox', [PB('faq'), PB('faq (round 2)'), PB('faq (round 3)'), PB('faq (round 4)'), PB('faq (round 5)'), PB('faq (round 6)')]).replace(/- \[ \]/g, '- [x]'));
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'page-jobs.mjs'), W, 'faq', '--review', '--inbox', inbox, '--seen', path.join(dir, 'seen.txt'), '--no-comment'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(inbox, 'utf8'), /- \[ \] .*PAGE BUILD: .*page faq \(round 7\)/);
});

test('the alarm: open work and nothing running for 15 min = ONE comment per stall, with the reason', () => {
  const lines = parseInbox([`- [ ] ${PB('home')} -- claimed by auto-work 2026-12-03T01:00 (log a) -- auto-work STOPPED: stuck; NOT started again by itself`,
    `- [ ] 2026-12-03T01:05 SITE END: "Harbor Health" (card ${W}) -> header (times UTC)`].join('\n'));
  const plan = planBatch(lines, { max: 3 });
  assert.equal(plan.start.length, 0);
  const s = stallOf({ plan });
  assert.equal(s.stalled, true);
  assert.match(s.reason, /2 open line\(s\), nothing running/);
  assert.match(s.reason, /the worker ended \/ stopped it earlier/);
  assert.equal(stallOf({ plan, running: [{ pid: 1 }] }).stalled, false, 'a worker session runs');
  assert.equal(stallOf({ plan, starting: true }).stalled, false, 'the worker is starting');
  const chat = parseInbox(`- [ ] ${PB('home')} -- claimed by sqsp chat 2026-12-03T01:00`);
  assert.equal(stallOf({ plan: planBatch(chat, { max: 3 }) }).stalled, false, 'a chat works on it');
  const bloom = parseInbox('- [ ] 2026-12-01T09:00 FINISH BLOOM (card mz1bbc4de199) -> all pages');
  assert.equal(stallOf({ plan: planBatch(bloom, { max: 3, finalCards: ['mz1bbc4de199'] }) }).stalled, false, 'a final card is not open work');
  const t0 = Date.parse('2026-12-03T03:00:00Z');
  const a = stallStep({ stall: s, state: {}, now: t0 });
  assert.equal(a.alarm, false);
  const b = stallStep({ stall: s, state: a.state, now: t0 + 14 * 60e3 });
  assert.equal(b.alarm, false);
  const c = stallStep({ stall: s, state: b.state, now: t0 + 15 * 60e3 });
  assert.equal(c.alarm, true);
  assert.equal(stallStep({ stall: s, state: c.state, now: t0 + 60 * 60e3 }).alarm, false, 'once per stall');
  const reset = stallStep({ stall: { stalled: false }, state: c.state, now: t0 + 61 * 60e3 });
  assert.equal(reset.state.since, undefined, 'something ran: a new stall starts');
  // 18 Dec 2026: the last alarm is kept, so the SAME alarm comes at most once in ALARM_QUIET_HOURS (test/board-faults-18dec.test.js)
  assert.ok(reset.state.last, 'the last alarm is remembered');
  assert.equal(alarmCard(lines, { oneSite: true, siteOrder: [W] }), W, 'the focus card');
  assert.equal(alarmCard([], { oneSite: true }, 'chat1'), 'chat1', 'else the chat card');
  const chatFile = path.join(ROOT, 'data', 'phone-app', 'chat.json');
  if (fs.existsSync(chatFile)) assert.equal(chatCardId(), JSON.parse(fs.readFileSync(chatFile, 'utf8')).cardId, 'the chat card id comes from the board, not the code');
});

test('alarmTick (temp inbox + state): one card comment after 15 min; nothing while the worker is off', () => {
  const dir = tmp();
  const inboxFile = path.join(dir, 'inbox.md');
  const stateFile = path.join(dir, 'stall.json');
  fs.writeFileSync(inboxFile, `- [ ] ${PB('home')} -- claimed by auto-work 2026-12-03T01:00 (log a) -- auto-work ended without finishing (exit 1); NOT started again by itself\n`);
  const said = [];
  const comment = (card, text) => said.push([card, text]);
  const cfg = { ...DEFAULTS, enabled: true, oneSite: true, siteOrder: [W], finalCards: [] };
  const t0 = Date.parse('2026-12-03T03:00:00Z');
  const tick = (now, c = cfg) => alarmTick({ cfg: c, inboxFile, stateFile, now, comment, claims: {}, running: [] });
  assert.equal(tick(t0).alarm, false);
  assert.equal(tick(t0 + 10 * 60e3).alarm, false);
  const hit = tick(t0 + 16 * 60e3);
  assert.equal(hit.alarm, true);
  assert.equal(hit.done, true);
  assert.equal(tick(t0 + 40 * 60e3).alarm, false, 'once per stall');
  assert.equal(said.length, 1);
  assert.equal(said[0][0], W);
  assert.match(said[0][1], /^ALARM \(automatic worker\): open work but nothing running for 15 min\. 1 open line/);
  const off = tick(t0 + 50 * 60e3, { ...cfg, enabled: false });
  assert.equal(off.alarm, false);
  assert.equal(fs.existsSync(stateFile), false, 'off: the stall state is cleared');
  assert.equal(said.length, 1);
});

test('the worker restarts itself when its code changed: a new hash, no new session, running ones are never killed', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'a.mjs'), "import { b } from './b.mjs';\nexport const a = b;\n");
  fs.writeFileSync(path.join(dir, 'b.mjs'), "import './c.mjs';\nexport const b = 1;\n");
  fs.writeFileSync(path.join(dir, 'c.mjs'), 'export {};\n');
  const first = codeFingerprint(path.join(dir, 'a.mjs'));
  assert.equal(codeFingerprint(path.join(dir, 'a.mjs')), first, 'same code, same hash');
  // 15 Dec 2026 (owner: two sites in parallel): only the worker's own file and its DIRECT imports count; a tool file
  // deeper down (a site session's tool fix) no longer pauses new sessions for hours
  fs.writeFileSync(path.join(dir, 'c.mjs'), 'export const changed = true;\n');
  assert.equal(codeFingerprint(path.join(dir, 'a.mjs')), first, 'a file 2 steps down changed: not the worker\'s own code');
  fs.writeFileSync(path.join(dir, 'b.mjs'), "import './c.mjs';\nexport const b = 2;\n");
  assert.notEqual(codeFingerprint(path.join(dir, 'a.mjs')), first, 'a file it imports directly changed');
  assert.match(codeFingerprint(), /^[0-9a-f]{16}$/, 'the worker\'s own hash');
  assert.equal(slotsFree({ running: 1, max: 3, codeChanged: false }), 2);
  assert.equal(slotsFree({ running: 1, max: 3, codeChanged: true }), 0, 'no new session after a code change');
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'auto-work.mjs'), 'utf8');
  const dispatch = src.slice(src.indexOf('async function dispatch'), src.indexOf('async function runLine'));
  assert.match(dispatch, /codeFingerprint\(\) !== startPrint/);
  assert.match(dispatch, /if \(owner \|\| codeChanged\) break;/, 'it exits once its sessions are done');
  assert.doesNotMatch(dispatch, /killTree|taskkill/, 'never kills its own children on a code change');
  const main = src.slice(src.indexOf('async function main'), src.indexOf('async function dispatch'));
  assert.match(main, /const startPrint = codeFingerprint\(\)/);
  // 16 Dec 2026: it hands over at once (frees its own lock, starts the fresh worker) and only finishes its own sessions
  assert.match(dispatch, /releaseLock\(lock\); startFresh\(owner, false\)/);
  assert.match(main, /if \(end === 'code-changed'\) \{ if \(!handedOff \|\| !lockHeldByLive\(lock\)\) startFresh\(owner, false\); return; \}/);
});

test('page-metrics: rounds, sessions, clock minutes and cost per page, from the inbox and usage.csv (no AI)', () => {
  const lines = parseInbox([
    `- [x] ${PB('home')} -- claimed by auto-work 2026-12-03T01:01 (log data/trello-sync/auto-work/2026-12-03-01-01-${W}-home.log)`,
    `- [x] 2026-12-03T02:00 PAGE REVIEW: "Harbor Health" (card ${W}) page home -> review (times UTC) -- claimed by auto-work 2026-12-03T02:00 (log data/trello-sync/auto-work/2026-12-03-02-00-${W}-home.log)`,
    `- [ ] ${PB('home (round 2)')}`,
    `- [ ] ${PB('about')}`,
  ].join('\n'));
  const usage = readUsage(['finished,card,model,exit,cost_usd,turns,minutes,error,log',
    `2026-12-03T01:41:00.000Z,${W},opus,0,6.5,40,0,no,data/trello-sync/auto-work/2026-12-03-01-01-${W}-home.log`,
    `2026-12-03T02:10:00.000Z,${W},sonnet,0,0.3,10,9,no,data/trello-sync/auto-work/2026-12-03-02-00-${W}-home.log`,
    `2026-12-03T02:30:00.000Z,${W},opus,0,2,10,9,no,data/trello-sync/auto-work/2026-12-03-02-20-${W}-about-12345.log`,
    `2026-12-03T02:30:00.000Z,other,opus,0,9,10,9,no,data/trello-sync/auto-work/2026-12-03-02-20-other-home.log`].join('\n'));
  assert.equal(usage[0].minutes, 40, 'clock minutes from the log name to "finished" (the csv minutes said 0)');
  assert.deepEqual(pageOfSession(usage[2], lines), { page: 'about', job: null }, 'from the log name');
  const rec = pageMetrics({ id: W, lines, usage, now: new Date('2026-12-03T03:00:00Z') });
  const home = rec.pages.home;
  assert.equal(home.rounds, 2);
  assert.equal(home.sessions, 2);
  assert.equal(home.buildSessions, 1);
  assert.equal(home.reviewSessions, 1);
  assert.equal(home.sessionMinutes, 50);
  assert.equal(home.costUsd, 6.8);
  assert.deepEqual(home.models, { opus: 1, sonnet: 1 });
  assert.equal(home.clockMinutes, 70, '01:00 first line -> 02:10 last session');
  assert.equal(home.state, 'open');
  assert.equal(rec.pages.about.costUsd, 2);
  assert.match(rec.writtenBy, /no AI/);
  const sum = usageSummary(usage);
  assert.equal(sum.all.sessions, 4);
  assert.equal(sum.byModel.sonnet.avgUsd, 0.3);
});

test('page-metrics CLI writes only the file it is given', () => {
  const dir = tmp();
  const inbox = path.join(dir, 'inbox.md');
  const usage = path.join(dir, 'usage.csv');
  const out = path.join(dir, 'metrics.json');
  fs.writeFileSync(inbox, `- [ ] ${PB('home')}\n`);
  fs.writeFileSync(usage, 'finished,card,model,exit,cost_usd,turns,minutes,error,log\n');
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'page-metrics.mjs'), W, '--inbox', inbox, '--usage', usage, '--out', out]);
  const rec = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(rec.card, W);
  assert.equal(rec.pages.home.rounds, 1);
  assert.match(execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'page-metrics.mjs'), '--summary', '--usage', usage], { encoding: 'utf8' }), /all: 0 sessions/);
});

test('--dry shows the right plan for a SAMPLE inbox (test/fixtures), also while the worker is off; --inbox never runs live', () => {
  const sample = path.join(ROOT, 'test', 'fixtures', 'auto-work-sample-inbox.md');
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'auto-work.mjs'), '--dry', '--inbox', sample], { encoding: 'utf8' });
  assert.match(out, /SAMPLE INBOX: .*auto-work-sample-inbox\.md \(the real inbox is not read\)/);
  if (real.enabled === false) assert.match(out, /The worker is OFF/, 'the old --dry printed only "switched off"');
  else assert.doesNotMatch(out, /The worker is OFF/, 'the worker is on (owner OK 12 Dec 2026): the plan says nothing about off');
  assert.match(out, /Sessions at once: 6 \(config.json autoWork.parallel\)/); // owner 20 Dec 2026 (was: no fixed number)
  // 5 at once (owner 15 Dec 2026): the sample has 5 lines that may start (round 7 too since 16 Dec: no OK ROUND); fewer free slots when memory is low
  assert.match(out, /WOULD START IN PARALLEL \(\d+ of 6 free slots\)/); // owner 20 Dec 2026: 6 at once (was any number)
  const startPart = out.slice(out.indexOf('WOULD START'), out.indexOf('WAITING'));
  assert.match(startPart, /NEW REVISION/, 'a client revision first, beside the focus site');
  assert.match(startPart, /page zz-sample-a \(build\) \| new \| model opus \(page-build\)/);
  assert.match(startPart, /page zz-sample-b \(review\) \| new \| model sonnet \(page-review\)/);
  assert.doesNotMatch(startPart, /SITE END|RE-CHECK/);
  if (real.oneSite) assert.doesNotMatch(startPart, /Cobalt/);
  if (real.finalCards.includes('mz1bbc4de199')) assert.doesNotMatch(startPart, /FINISH BLOOM/);
  const why = (re) => out.split('\n').find((l) => re.test(l) && /\| /.test(l)) ?? '';
  assert.ok(/zz-sample-c \(build\) \| new/.test(startPart) || /no free slot now/.test(why(/zz-sample-c \(build\)/)), 'round 7 starts by itself (owner 16 Dec 2026: no OK ROUND) or waits only for a slot');
  if (real.finalCards.includes('mz1bbc4de199')) assert.match(why(/card mz1bbc4de199/), /FINAL card/);
  // with one website at a time OFF (owner 18 Dec 2026), Cobalt starts or waits only for a free slot
  if (real.oneSite) assert.match(why(/card mz9bcf1e1557/), /one website at a time: card mz9c1e90d286 first/);
  else assert.ok(/Cobalt/.test(startPart) || /no free slot now/.test(why(/card mz9bcf1e1557/)), 'all sites in parallel');
  assert.match(why(/inbox line 9 \|/), /card mz9c1e90d286 \| whole site \| page zz-sample-a of this card runs/, 'SITE END waits for its own pages');
  // 5 at once (owner 15 Dec 2026): the owner request starts in the 4th slot (was: no free slot at 3); with low memory it waits
  assert.ok(/inbox line 14 \|/.test(startPart) || /no free slot now/.test(why(/inbox line 14 \|/)), 'the owner request starts or waits only for a slot');
  assert.match(out, /Alarm: none \(the lines above would start\)/);
  const live = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'auto-work.mjs'), '--inbox', sample], { encoding: 'utf8' });
  assert.equal(live.status, 1);
  assert.match(live.stderr, /--inbox is only for --dry/);
});
