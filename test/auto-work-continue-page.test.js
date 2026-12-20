// 2 Dec 2026: 5 Wellness pages stood still for hours. Sessions wrote their next part as
// 'CONTINUE: PAGE BUILD "Site" (card x) page y (part 2)' (no colon after BUILD): the old worker read it as a whole-site
// line, it waited behind the page's own ENDED line (counted as "running"), and a page builder that ended itself
// (exit 0) was never continued. Every test here fails on the old code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInbox, planBatch, pageJobOf, reviveTimeCapLines } from '../scripts/auto-work.mjs';

const ENDED = ' -- claimed by auto-work 2026-12-02T03:29 (log data/x.log) -- auto-work ended without finishing (exit 0); NOT started again by itself';
const PB = (slug, extra = '') => `2026-12-02T03:01 PAGE BUILD: "Site" (card c1) page ${slug} -> build it (times UTC)${extra}`;
const CONT = (slug) => `2026-12-02T05:58 CONTINUE: PAGE BUILD "Site" (card c1) page ${slug} (part 2) -> do what is left (times UTC)`;

test('a session-written CONTINUE: PAGE BUILD line (no colon) is a page line of its page', () => {
  assert.deepEqual(pageJobOf(CONT('joint')), { job: 'build', page: 'joint' });
});

test('an ENDED page line blocks nothing: the CONTINUE lines of the same card start in parallel', () => {
  const lines = parseInbox(['# inbox', `- [ ] ${PB('hair', ENDED)}`, `- [ ] ${CONT('joint')}`, `- [ ] ${CONT('aging')}`].join('\n'));
  const { start } = planBatch(lines, { max: 6, claims: { bootMs: 0 } });
  assert.deepEqual(start.map((l) => l.page), ['joint', 'aging']);
});

test('a page builder that ended itself (exit 0) goes on: next part, or closed when a later CONTINUE exists', () => {
  const text = ['# inbox', `- [ ] ${PB('hair', ENDED)}`, `- [ ] ${PB('fda', ENDED)}`, `- [ ] ${CONT('fda')}`, ''].join('\n');
  const out = reviveTimeCapLines(text, { now: new Date('2026-12-02T09:30:00Z') });
  assert.ok(out, 'the inbox changed');
  const lines = parseInbox(out);
  assert.ok(lines.find((l) => l.page === 'hair' && !l.open), 'the ended hair line is closed');
  assert.ok(lines.find((l) => l.page === 'hair' && l.open && /CONTINUE: \(card c1\) \(part 2 of 5\)/.test(l.text)), 'hair goes on as part 2');
  assert.match(lines.find((l) => l.page === 'fda' && !l.open).raw, /continued in a later CONTINUE line/);
  assert.equal(lines.filter((l) => l.page === 'fda' && l.open).length, 1, 'no second CONTINUE for fda');
});

test('parts never circle: a "(part 5)" session line is not continued past 5 parts', () => {
  const p5 = `2026-12-02T05:58 CONTINUE: PAGE BUILD "Site" (card c1) page x (part 5) -> go on (times UTC)${ENDED}`;
  assert.equal(reviveTimeCapLines(`# inbox\n- [ ] ${p5}\n`), null);
});

test('nearest to finished first: page builders start by their open gate items, fewest first (old: inbox order)', () => {
  const lines = parseInbox(['# inbox', `- [ ] ${CONT('big')}`, `- [ ] ${CONT('mid')}`, `- [ ] ${CONT('small')}`].join('\n'));
  const open = { big: 132, mid: 16, small: 1 };
  const { start } = planBatch(lines, { max: 2, claims: { bootMs: 0, gateOpen: (card, page) => open[page] } });
  assert.deepEqual(start.map((l) => l.page), ['small', 'mid']);
});

test('THREE PAGES AT A TIME: only the batch pages run; the next page enters when a batch page has no open line left', async () => {
  const { pageBatchOf } = await import('../scripts/auto-work.mjs');
  const P = (slug, kind = 'BUILD') => `- [ ] 2026-12-02T12:00 PAGE ${kind}: "Site" (card c1) page ${slug} -> x (times UTC)`;
  const text = ['# inbox', P('gallery'), P('home'), P('about'), P('faq'), P('home', 'REVIEW'), P('contact')].join('\n');
  const opts = { max: 6, claims: { bootMs: 0 }, oneSite: true, siteOrder: ['c1'], pageBatch: 3, pageOrder: ['home', 'about'] };
  const plan = planBatch(parseInbox(text), opts);
  assert.deepEqual(plan.start.map((l) => l.page).sort(), ['about', 'gallery', 'home']);
  assert.match(plan.waiting.find((w) => w.line.page === 'faq').why, /3 pages at a time/);
  assert.deepEqual([...pageBatchOf(parseInbox(text), 'c1', { pageBatch: 3, pageOrder: ['home', 'about'] })], ['home', 'about', 'gallery']);
  const doneAbout = text.replace(P('about'), P('about').replace('- [ ]', '- [x]'));
  assert.ok(pageBatchOf(parseInbox(doneAbout), 'c1', { pageBatch: 3, pageOrder: ['home', 'about'] }).has('faq'), 'faq enters when about is done');
  assert.equal(pageBatchOf(parseInbox(text), 'c1', { pageBatch: 0 }), null, 'off by default');
});

test('a SITE STYLES line (themes the pages need) runs beside the page lines; other whole-site lines still wait', () => {
  const rows = ['# inbox',
    `- [ ] ${CONT('about')} -- claimed by auto-work 2026-12-02T13:17 (log x)`,
    '- [ ] 2026-12-02T13:18 SITE STYLES (themes): "Site" (card c1) -> copper-line themes (times UTC)',
    '- [ ] 2026-12-02T13:19 SITE END: "Site" (card c1) -> header and footer (times UTC)'];
  const { start, waiting } = planBatch(parseInbox(rows.join('\n')), { max: 3, claims: { bootMs: 0 } });
  assert.ok(start.some((l) => /SITE STYLES/.test(l.text)), 'themes start');
  assert.match(waiting.find((w) => /SITE END/.test(w.line.text)).why, /page/);
});
