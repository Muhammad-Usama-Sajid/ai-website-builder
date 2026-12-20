// 1 Dec 2026 (owner): "when a chat crashes, its PARALLEL helpers (one per page) stop. The worker takes over stopped
// work, but only ONE line at a time. Make it resume and run work IN PARALLEL." The old worker had no page lines, no
// batch, no per-page take-over and no final-card guard: every test here fails on it (missing exports or one line only).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  parseInbox, pickNext, pickBatch, planBatch, pageJobOf, staleClaim, lastPageWorkMs, readConfig, readRunning,
  dryReport, promptFor, DEFAULTS, continuationLine, gateOpenOf,
} from '../scripts/auto-work.mjs';
import { pageJobLines, appendLines, roundOf, MAX_ROUNDS } from '../scripts/page-jobs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aw-par-'));
const L = (rest, done = false) => `- [${done ? 'x' : ' '}] ${rest}`;
const PB = (card, slug, extra = '') => `2026-12-01T10:00 PAGE BUILD: "Site" (card ${card}) page ${slug} -> build it (times UTC)${extra}`;
const PR = (card, slug, extra = '') => `2026-12-01T10:00 PAGE REVIEW: "Site" (card ${card}) page ${slug} -> review it (times UTC)${extra}`;
const SITE = (card, extra = '') => `2026-12-01T10:00 BUILD: "Site" (card ${card}) -> all pages (times UTC)${extra}`;
const inbox = (...rows) => parseInbox(['# inbox', ...rows].join('\n'));
const cfg = { ...DEFAULTS, finalCards: ['mz1bbc4de199'] };

test('page lines are read with their page and kind; a CONTINUE of a page line keeps its page', () => {
  const [b, r, s] = inbox(L(PB('c1', 'new-about')), L(PR('c1', 'home')), L(SITE('c1')));
  assert.deepEqual([b.card, b.page, b.job], ['c1', 'about', 'build']);
  assert.deepEqual([r.page, r.job], ['home', 'review']);
  assert.deepEqual([s.page, s.job], [null, null]);
  const cont = continuationLine(`${PB('c1', 'about')} -- claimed by auto-work 2026-12-01T10:01 (log x)`, 'over the time cap of 3 h', { rel: 'y' });
  assert.deepEqual(pageJobOf(cont), { job: 'build', page: 'about' });
  assert.equal(pageJobOf('BUILD: "A page site" (card c1) -> x'), null, 'a whole-site line is no page line');
});

test('page lines of the SAME card run side by side (up to N); the old worker started one line only', () => {
  const lines = inbox(L(PB('c1', 'home')), L(PB('c1', 'about')), L(PB('c1', 'contact')), L(PB('c1', 'faq')));
  const batch = pickBatch(lines, { max: 3 });
  assert.deepEqual(batch.map((l) => l.page), ['home', 'about', 'contact']);
  assert.equal(pickBatch(lines, { max: 1 }).length, 1);
  assert.equal(pickNext(lines).page, 'home', 'pickNext = the first of the batch');
});

test('a review waits while the page finish gate is not at 0, even with its PAGE BUILD line [x] (2 Dec, Stacy Home)', () => {
  const lines = inbox(L(PB('c1', 'home'), true), L(PR('c1', 'home')));
  const at = (n) => ({ gateOpen: (card, slug) => (card === 'c1' && slug === 'home' ? n : null) });
  assert.equal(pickNext(lines, { claims: at(83) }), null, 'gate at 83: the review must not start');
  assert.match(planBatch(lines, { claims: at(83) }).waiting[0].why, /finish gate of home is at 83 open items/);
  assert.equal(pickNext(lines, { claims: at(0) }).job, 'review', 'gate at 0: the review starts');
  assert.equal(pickNext(lines, { claims: at(null) }).job, 'review', 'no report yet: the reviewer runs the check itself');
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'pages', 'finish'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'pages', 'finish', 'home.json'), JSON.stringify({ open: ['a', 'b'] }));
  assert.equal(gateOpenOf(dir, 'home'), 2);
  assert.equal(gateOpenOf(dir, 'about'), null);
});

test('never two lines of the same page; the review waits for its page build, even before the build starts', () => {
  const lines = inbox(L(PB('c1', 'home')), L(PR('c1', 'home')), L(PR('c1', 'about')));
  assert.deepEqual(pickBatch(lines, { max: 3 }).map((l) => `${l.page}:${l.job}`), ['home:build', 'about:review']);
  const done = inbox(L(PB('c1', 'home'), true), L(PR('c1', 'home')));
  assert.equal(pickNext(done).job, 'review', 'after the build is [x] the review starts');
  const running = inbox(L(PB('c1', 'home', ' -- claimed by auto-work 2026-12-01T10:05 (log a)')), L(PR('c1', 'home')), L(PB('c1', 'about')));
  assert.deepEqual(pickBatch(running, { max: 3 }).map((l) => l.page), ['about']);
});

test('a whole-site line runs alone on its card: it waits for the open page lines, and page lines wait for it', () => {
  const lines = inbox(L(SITE('c1')), L(PB('c1', 'home')), L(PB('c1', 'about')), L(SITE('c2')));
  const plan = planBatch(lines, { max: 3 });
  assert.deepEqual(plan.start.map((l) => `${l.card}:${l.page ?? 'site'}`), ['c1:home', 'c1:about', 'c2:site']);
  assert.match(plan.waiting.find((w) => w.line.card === 'c1' && !w.line.page).why, /page home of this card runs/);
  assert.match(planBatch(lines, { max: 0 }).waiting[0].why, /waits until the card's open page lines are done/, 'even before they start');
  const siteRuns = inbox(L(SITE('c1', ' -- claimed by auto-work 2026-12-01T10:05 (log a)')), L(PB('c1', 'home')), L(PB('c2', 'home')));
  assert.deepEqual(pickBatch(siteRuns, { max: 3 }).map((l) => l.card), ['c2']);
  const twoSites = inbox(L(SITE('c3')), L(`2026-12-01T11:00 NEW REVISION: "x" -> our card c3 (https://trello.com/c/z) (times UTC)`));
  assert.equal(pickBatch(twoSites, { max: 3 }).length, 1, 'two whole-site lines of one card: one at a time');
});

test('"(card <id>; ...)" is read as the card (the real FINISH WELLNESS line had no card before); "(card to Review" is not', () => {
  const [w, x] = inbox(L('2026-12-01T05:15 FINISH HARBOR HEALTH (card mz9c1e90d286; 13 pages, delivery NOT sent): all -- claimed by sqsp chat 2026-12-01T13:50 UTC'),
    L('2026-12-01T10:21 BUILD: "S" (card mz636d12c7be) -> Home first, then home-built.mjs (card to Review for the owner) (times UTC)'));
  assert.equal(w.card, 'mz9c1e90d286');
  assert.equal(x.card, 'mz636d12c7be');
  const T = Date.parse('2026-12-01T16:00:00Z');
  const quiet = { bootMs: Date.parse('2026-12-01T00:00:00Z'), now: T, cardChangedMs: () => T - 100 * 60e3 };
  assert.match(pickNext([w], { claims: quiet })?.text ?? '', /FINISH WELLNESS/, 'its chat stopped: taken over');
});

test('at most N sessions at once (config parallel, default 3)', () => {
  const lines = inbox(...['a1', 'a2', 'a3', 'a4', 'a5'].map((c) => L(SITE(c))));
  // CHANGED 3 Dec 2026 (tool fix phase 7, plan: "sessions at once: default 3; the owner may raise it"): was 6.
  assert.equal(DEFAULTS.parallel, 3, 'tool fix phase 7: default 3 (the owner may raise config autoWork.parallel)');
  assert.equal(pickBatch(lines, { max: 3 }).length, 3);
  const plan = planBatch(lines, { max: 3 });
  assert.equal(plan.waiting.filter((w) => /no free slot/.test(w.why)).length, 2);
});

test('a FINAL card (config.json finalCards) is never worked on: not new lines, not take-overs', () => {
  const T = Date.parse('2026-12-01T14:00:00Z');
  const claims = { bootMs: Date.parse('2026-12-01T00:00:00Z'), now: T, cardChangedMs: () => T - 100 * 60e3 };
  const lines = inbox(L('2026-12-01T09:00 FINISH BLOOM (card mz1bbc4de199) -> all pages'),
    L(PB('mz1bbc4de199', 'home', ' -- claimed by bloom chat 2026-12-01T10:00')), L(SITE('c9')));
  assert.deepEqual(pickBatch(lines, { max: 3, claims, finalCards: cfg.finalCards }).map((l) => l.card), ['c9']);
  assert.equal(pickNext(lines.slice(0, 2), { claims, finalCards: cfg.finalCards }), null);
  assert.match(planBatch(lines, { max: 3, claims, finalCards: cfg.finalCards }).waiting[0].why, /FINAL card/);
  const real = readConfig(path.join(ROOT, 'data', 'trello-sync', 'config.json'));
  // Bloom stays final unless the config records the owner's words that lifted it (18 Dec 2026: "OK BLOOM revision")
  const why = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'trello-sync', 'config.json'), 'utf8')).finalCardsWhy?.mz1bbc4de199 ?? '';
  assert.ok(real.finalCards.includes('mz1bbc4de199') || /REMOVED .*by the owner/.test(why), 'Bloom is in the real config (or the owner lifted it)');
  assert.equal(real.parallel, 6, 'owner 20 Dec 2026 (too much AI; 3 is too slow): 6 at once (was 0 = no limit)');
  assert.equal(real.maxCpu, 80);
});

test('a config that cannot be read switches the worker off (the final-cards guard is never lost)', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'config.json'), '{ broken');
  const c = readConfig(path.join(dir, 'config.json'));
  assert.equal(c.enabled, false);
  assert.match(c.why, /could not be read/);
});

test('TAKE-OVER PER PAGE: a page is quiet when ITS OWN files are quiet; several stopped pages are taken over together', () => {
  const T = Date.parse('2026-12-01T14:00:00Z');
  const claim = ' -- claimed by sqsp chat helper 2026-12-01T11:00';
  const lines = inbox(L(PB('c1', 'home', claim)), L(PB('c1', 'about', claim)), L(PB('c1', 'contact', claim)));
  const changed = { home: T - 100 * 60e3, about: T - 10 * 60e3, contact: T - 120 * 60e3 };
  const claims = { bootMs: Date.parse('2026-12-01T00:00:00Z'), now: T, cardChangedMs: () => T - 5 * 60e3, pageChangedMs: (c, p) => changed[p] };
  const batch = pickBatch(lines, { max: 3, claims });
  assert.deepEqual(batch.map((l) => l.page), ['home', 'contact'], 'about is still worked on (10 min ago); the card itself is busy, but each page counts alone');
  assert.equal(staleClaim(lines[1], claims), false);
  assert.equal(staleClaim(lines[0], { ...claims, pageChangedMs: undefined }), false, 'without page facts: the busy card decides, as before');
});

test('a page with no files yet falls back to the card; a running worker page is never taken over', () => {
  const T = Date.parse('2026-12-01T14:00:00Z');
  const claims = { bootMs: Date.parse('2026-12-01T00:00:00Z'), now: T, cardChangedMs: () => T - 100 * 60e3, pageChangedMs: () => null };
  const lines = inbox(L(PB('c1', 'home', ' -- claimed by chat 2026-12-01T11:00')), L(PB('c1', 'faq', ' -- claimed by auto-work 2026-12-01T11:00 (log z)')));
  assert.deepEqual(pickBatch(lines, { max: 3, claims }).map((l) => l.page), ['home']);
});

test('a worker page line cut off by a PC restart (no end note) is taken over; an ended one is not', () => {
  const T = Date.parse('2026-12-01T14:00:00Z');
  const claims = { bootMs: Date.parse('2026-12-01T12:00:00Z'), now: T, cardChangedMs: () => T - 100 * 60e3, pageChangedMs: () => T - 100 * 60e3 };
  const cut = inbox(L(PB('c1', 'home', ' -- claimed by auto-work 2026-12-01T10:00 (log a)')));
  assert.equal(pickNext(cut, { claims })?.page, 'home');
  const ended = inbox(L(PB('c1', 'home', ' -- claimed by auto-work 2026-12-01T10:00 (log a) -- auto-work STOPPED: no new step for 25 min (stuck); NOT started again by itself')));
  assert.equal(pickNext(ended, { claims }), null);
});

test('the page files: finish/<slug>.* + review / progress / pictures, and the page backups; other pages do not count', () => {
  const dir = tmp();
  const fin = path.join(dir, 'client', 'pages', 'finish');
  fs.mkdirSync(fin, { recursive: true });
  const set = (f, ms) => { fs.writeFileSync(f, 'x'); fs.utimesSync(f, ms / 1000, ms / 1000); };
  const base = Date.parse('2026-12-01T10:00:00Z');
  set(path.join(fin, 'home.md'), base);
  set(path.join(fin, 'home-review.json'), base + 60e3);
  set(path.join(fin, 'home-native.json'), base + 9e6); // not the page's own finish file name
  set(path.join(fin, 'about.md'), base + 8e6);
  assert.equal(lastPageWorkMs(path.join(dir, 'client'), 'home'), base + 60e3);
  const layout = path.join(dir, 'layout', 'new-home');
  fs.mkdirSync(path.join(layout, 'backups'), { recursive: true });
  set(path.join(layout, 'backups', '2026-12-01T12-00.json'), base + 7200e3);
  assert.equal(lastPageWorkMs(path.join(dir, 'client'), 'home', [layout, path.join(dir, 'layout', 'home')]), base + 7200e3);
  assert.equal(lastPageWorkMs(path.join(dir, 'client'), 'contact'), null);
});

test('session lock files: one per session; files of a worker that is gone are removed', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'c1-home-1.json'), JSON.stringify({ pid: 11, card: 'c1', page: 'home' }));
  fs.writeFileSync(path.join(dir, 'c1-about-2.json'), JSON.stringify({ pid: 99, card: 'c1', page: 'about' }));
  const live = readRunning(dir, (pid) => pid === 11);
  assert.deepEqual(live.map((r) => r.page), ['home']);
  assert.equal(fs.existsSync(path.join(dir, 'c1-about-2.json')), false);
});

test('--dry lists everything it would start in parallel and why the rest waits', () => {
  const lines = inbox(L(PB('c1', 'home')), L(PB('c1', 'about')), L(PR('c1', 'home')), L(SITE('mz1bbc4de199')));
  const out = dryReport({ lines, cfg, running: [], lockPid: null, freeGb: 9 });
  // CHANGED 3 Dec 2026 (tool fix phase 7): the default is 3 at once (was 6), so 3 free slots
  assert.match(out, /WOULD START IN PARALLEL \(2 of 3 free slots\)/);
  assert.match(out, /page home \(build\) \| new/);
  assert.match(out, /FINAL card/);
  assert.match(out, /waits for the PAGE BUILD of home|page home of this card runs/);
  const old = dryReport({ lines, cfg, running: [], lockPid: 43172 });
  assert.match(old, /OLD one-line-at-a-time code/);
  assert.match(old, /2 of 2 free slots/);
});

test('the prompts: a page builder never reviews its own page; the reviewer is a separate session that changes nothing', () => {
  const b = promptFor(inbox(L(PB('c1', 'home')))[0]);
  assert.match(b, /THE BUILDER NEVER REVIEWS ITS OWN PAGE/);
  assert.match(b, /-progress\.md/);
  assert.match(b, /SEPARATE REVIEWER/);
  assert.match(b, /change NOTHING/);
  assert.match(b, /up to 3/); // CHANGED 3 Dec 2026 (tool fix phase 7): default 3 at once (was 6)
  assert.match(promptFor({ text: 'x' }, { final: true }), /THIS CARD IS FINAL/);
  assert.doesNotMatch(promptFor({ text: 'x' }), /THIS CARD IS FINAL/);
});

test('page-jobs.mjs: one line per page, a review line after each build, rounds, no duplicates, final cards refused', () => {
  const now = new Date('2026-12-01T15:00:00Z');
  const { add } = pageJobLines({ id: 'c1', site: 'Wellness "Today"', slugs: ['home', 'new-about'], review: true, then: 'header, footer, publish', now });
  assert.equal(add.length, 5);
  assert.match(add[0], /^2026-12-01T15:00 PAGE BUILD: "Wellness 'Today'" \(card c1\) page home -> .* \(times UTC\)$/);
  assert.match(add[1], /PAGE REVIEW: .* page home -> SEPARATE REVIEW/);
  assert.match(add[3], /page about -> /);
  assert.match(add[4], /SITE END: .* \(card c1\) -> after the page lines/);
  const written = parseInbox(appendLines('# inbox', add));
  assert.deepEqual(pickBatch(written, { max: 3 }).map((l) => `${l.page}:${l.job}`), ['home:build', 'about:build'], 'the worker runs the two builds side by side');
  // the reviewer found faults: a new round while its own review line is still open
  const after = parseInbox(`- [x] ${add[0]}\n- [ ] ${add[1]}\n`); // build 1 done, the reviewer's line still open
  const r2 = pageJobLines({ id: 'c1', site: 'S', slugs: ['home'], review: true, existing: after, now });
  assert.deepEqual(r2.add.map(roundOf), [2, 2]);
  assert.equal(pageJobLines({ id: 'c1', slugs: ['home'], review: true, existing: parseInbox(appendLines('', [add[0], add[1]])), now }).add.length, 0, 'open build + open review of round 1: nothing new');
  assert.throws(() => pageJobLines({ id: 'mz1bbc4de199', slugs: ['home'], finalCards: ['mz1bbc4de199'] }), /FINAL/);
  const r3 = parseInbox(appendLines('', [add[0], ...[2, 3, 4, 5, 6].map((n) => add[0].replace('page home', `page home (round ${n})`))]).replace(/- \[ \]/g, '- [x]'));
  assert.deepEqual(pageJobLines({ id: 'c1', slugs: ['home'], existing: r3 }).past, [{ slug: 'home', round: MAX_ROUNDS + 1 }], 'owner 16 Dec 2026: past the limit the round is written; he is only told');
});

test('page-jobs.mjs CLI writes only the inbox it is given (a temp inbox here), and refuses Bloom', () => {
  const dir = tmp();
  const file = path.join(dir, 'inbox.md');
  fs.writeFileSync(file, '# inbox\n');
  const run = (...a) => execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'page-jobs.mjs'), ...a, '--inbox', file], { encoding: 'utf8' });
  run('mz9c1e90d286', 'home', 'about', '--review');
  const lines = parseInbox(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(lines.map((l) => `${l.page}:${l.job}`), ['home:build', 'home:review', 'about:build', 'about:review']);
  assert.ok(lines.every((l) => l.card === 'mz9c1e90d286' && l.open && !l.claimed));
  run('mz9c1e90d286', 'home', '--dry');
  assert.equal(parseInbox(fs.readFileSync(file, 'utf8')).length, 4, '--dry writes nothing');
  // refused while Bloom is final in the real config (the owner lifted it on 18 Dec 2026)
  if (readConfig(path.join(ROOT, 'data', 'trello-sync', 'config.json')).finalCards.includes('mz1bbc4de199')) {
    assert.throws(() => execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'page-jobs.mjs'), 'mz1bbc4de199', 'home', '--inbox', file], { stdio: 'pipe' }));
    assert.equal(parseInbox(fs.readFileSync(file, 'utf8')).length, 4);
  }
});

// Owner, 18 Dec 2026 (tool chat): "no max 5 I am saying as many as work it can handle". The old code read parallel 0 as 1.
test('parallel 0 = no fixed number of sessions; the PC room decides, one new session a minute', async () => {
  const { sessionsMax, startsThisRound, maxText, promptFor } = await import('../scripts/auto-work.mjs');
  assert.equal(sessionsMax({ parallel: 0 }), Infinity, 'the old Math.max(1, 0 || 1) made it ONE session');
  assert.equal(sessionsMax({ parallel: 5 }), 5);
  assert.equal(sessionsMax({}), 1);
  assert.equal(startsThisRound(4, Infinity), 1, 'never several new sessions in the same second without a cap');
  assert.equal(startsThisRound(4, 5), 4);
  assert.match(maxText(Infinity), /no fixed number/);
  assert.match(promptFor({ text: 'BUILD: "X" (card c1) -> 7 approved pages' }, { parallel: 0 }), /up to no fixed number/);
});

test('a BUILD hands the other pages out as one line each after Home (owner 18 Dec 2026)', async () => {
  const { promptFor } = await import('../scripts/auto-work.mjs');
  const { BUILD_CHAIN } = await import('../server/latest-method.js');
  const p = promptFor({ text: 'BUILD: "X" (card c1) -> 7 approved pages' });
  assert.match(p, /THE OTHER PAGES SIDE BY SIDE[\s\S]*page-jobs\.mjs <id> <their slugs> --review --then/, 'the old build did every page in one session');
  assert.match(BUILD_CHAIN, /other pages side by side, one line each \(page-jobs\.mjs/);
});
