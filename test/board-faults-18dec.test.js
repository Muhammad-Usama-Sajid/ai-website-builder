// 18 Dec 2026 (owner: "there are errors on the card please check"): faults found on the cards and fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInbox, planBatch, stallStep, ALARM_QUIET_HOURS, promptFor, isOwnerJob } from '../scripts/auto-work.mjs';

test('Northwind: a whole-site line is not held by page lines that ENDED or were LEFT FOR the owner', () => {
  const lines = parseInbox([
    '- [ ] 2026-12-15T23:23 PAGE REVIEW: "N" (card mtestnorthwind1) page home (round 2) -> review (times UTC) -- claimed by auto-work 2026-12-15T23:30 (log a.log) -- auto-work ended without finishing (exit 0); NOT started again by itself',
    '- [ ] 2026-12-16T01:40 PAGE BUILD: "N" (card mtestnorthwind1) page about (round 2) -> fix (times UTC) -- LEFT FOR owner: paused',
    '- [ ] 2026-12-18T10:50 OWNER REQUEST: "N: build it as a NEW website" -> our card mtestnorthwind1 (times UTC)',
  ].join('\n'));
  const { start, waiting } = planBatch(lines, { max: 3 });
  assert.deepEqual(start.map((l) => l.index), [2], waiting.map((w) => w.why).join(' | '));
  // a page line that can still run still holds it
  const live = parseInbox(['- [ ] 2026-12-16T01:40 PAGE BUILD: "N" (card mtestnorthwind1) page about (round 2) -> fix (times UTC)',
    '- [ ] 2026-12-18T10:50 OWNER REQUEST: "N: build it as a NEW website" -> our card mtestnorthwind1 (times UTC)'].join('\n'));
  assert.match(planBatch(live, { max: 3 }).waiting.find((w) => w.line.index === 1).why, /whole-site line: waits|page about of this card runs/);
});

test('the same ALARM is posted at most once in 6 hours, also across short starts', () => {
  const t0 = Date.parse('2026-12-17T22:00:00Z'); const m = 60e3;
  const stall = { stalled: true, reason: '18 open line(s), nothing running. 10 line(s): one website at a time' };
  let s = stallStep({ stall, state: {}, now: t0 }).state;
  let r = stallStep({ stall, state: s, now: t0 + 16 * m }); assert.equal(r.alarm, true);
  r = stallStep({ stall: { stalled: false }, state: r.state, now: t0 + 20 * m }); // something started and ended
  s = stallStep({ stall: { ...stall, reason: stall.reason.replace('18', '20') }, state: r.state, now: t0 + 30 * m }).state;
  r = stallStep({ stall: { ...stall, reason: stall.reason.replace('18', '20') }, state: s, now: t0 + 50 * m });
  assert.equal(r.alarm, false, 'the same alarm again within the quiet hours');
  s = stallStep({ stall: { stalled: false }, state: r.state, now: t0 + 60 * m }).state;
  s = stallStep({ stall, state: s, now: t0 + ALARM_QUIET_HOURS * 60 * m }).state;
  assert.equal(stallStep({ stall, state: s, now: t0 + (ALARM_QUIET_HOURS * 60 + 20) * m }).alarm, true, 'after the quiet hours it alarms again');
  s = stallStep({ stall: { stalled: false }, state: {}, now: t0 }).state; assert.deepEqual(s, {});
});

test('a FINAL card: the owner\'s clear request is his OK, never a special phrase', () => {
  const p = promptFor({ text: '2026-12-18T10:57 OWNER COMMENT on "Bloom": "OK BLOOM revision" -> our card cC (times UTC)', card: 'cC' }, { final: true });
  assert.doesNotMatch(p, /ask him to say "remove it from the final list"/);
  assert.match(p, /THAT IS HIS OK/);
});

test('all sites in parallel: the owner\'s own request takes a free slot before older new-order lines', () => {
  const lines = parseInbox([
    '- [ ] 2026-12-13T16:24 NEW TODO: "Old A" -> our card mtestoldaaa1 (times UTC)',
    '- [ ] 2026-12-13T17:24 NEW TODO: "Old B" -> our card mtestoldbbb1 (times UTC)',
    '- [ ] 2026-12-18T10:50 OWNER REQUEST: "Northwind: build it as a NEW website" -> our card mtestnorthwind1 (times UTC)',
  ].join('\n'));
  assert.deepEqual(planBatch(lines, { max: 1 }).start.map((l) => l.card), ['mtestnorthwind1']);
  // then his siteOrder before other cards
  assert.deepEqual(planBatch(lines.slice(0, 2), { max: 1, siteOrder: [['mtestoldbbb1']] }).start.map((l) => l.card), ['mtestoldbbb1']);
});

test('a CONTINUE of the owner\'s request is his request too: not held by dead page lines, first slot (18 Dec 2026)', () => {
  const lines = parseInbox([
    '- [ ] 2026-12-15T23:23 PAGE REVIEW: "N" (card mtestnorthwind1) page home (round 2) -> review (times UTC) -- claimed by auto-work 2026-12-15T23:30 (log a.log) -- auto-work ended without finishing (exit 0); NOT started again by itself',
    '- [ ] 2026-12-16T01:40 PAGE BUILD: "N" (card mtestnorthwind1) page about (round 2) -> fix (times UTC) -- LEFT FOR owner: paused',
    '- [ ] 2026-12-18T09:00 SITE END: "O" (card mtestother01) header -> fix (times UTC)',
    '- [ ] 2026-12-18T12:16 CONTINUE: (card mtestnorthwind1) (fresh start 1 of 8) -> the last session handed over. THE JOB: 2026-12-18T10:50 OWNER REQUEST: "N: build it as a NEW website" -> our card mtestnorthwind1 (times UTC)',
  ].join('\n'));
  assert.equal(isOwnerJob(lines[3].text), true);
  assert.equal(isOwnerJob(lines[2].text), false);
  const { start, waiting } = planBatch(lines, { max: 1 });
  assert.deepEqual(start.map((l) => l.index), [3], waiting.map((w) => w.why).join(' | '));
});
