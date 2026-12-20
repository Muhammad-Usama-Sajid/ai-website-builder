// Owner, 2 Dec 2026: "why are you consuming too much AI?" -> routine jobs use the cheaper model; building and judgment
// keep the main one. The old worker used cfg.model for every job.
import test from 'node:test';
import assert from 'node:assert/strict';
import { jobKind, modelFor, runConfig } from '../scripts/auto-work.mjs';

test('routine kinds use the cheaper model, building keeps the main model', () => {
  const cfg = { model: 'opus', routineModel: 'sonnet', routineKinds: ['owner-comment'] };
  const owner = { text: '2026-12-02T08:00 OWNER COMMENT on "X": "status?" -> our card c1' };
  const build = { text: '2026-12-02T08:00 PAGE BUILD: "X" (card c1) page home -> build' };
  const review = { text: '2026-12-02T08:00 PAGE REVIEW: "X" (card c1) page home -> review' };
  assert.equal(jobKind(owner.text), 'owner-comment');
  assert.equal(jobKind(review.text), 'page-review');
  assert.equal(modelFor(owner, cfg), 'sonnet');
  assert.equal(modelFor(build, cfg), 'opus');
  assert.equal(modelFor(review, cfg), 'opus', 'a kind not listed keeps the main model');
  assert.equal(modelFor(review, { ...cfg, routineKinds: ['owner-comment', 'page-review'] }), 'sonnet');
  assert.equal(runConfig(cfg, false, owner).model, 'sonnet');
  assert.equal(modelFor(build, { model: 'opus' }), 'opus');
});

// 2 Dec 2026: squarespace/review-page.mjs does the measuring, so the PAGE REVIEW runs on the cheaper model by default
// (fails on the config before: routineKinds was ["owner-comment"] only)
test('the default config runs page reviews on the routine model; page builds stay on the main model', async () => {
  const fs = await import('node:fs');
  const cfg = JSON.parse(fs.readFileSync(new URL('../data/trello-sync/config.json', import.meta.url), 'utf8')).autoWork;
  // CHANGED 3 Dec 2026 (tool fix phase 7): 're-check' added (re-checks, measuring, status on the cheaper model)
  assert.deepEqual(cfg.routineKinds, ['owner-comment', 'page-review', 're-check']);
  assert.equal(cfg.routineModel, 'sonnet');
  assert.equal(modelFor({ text: '2026-12-02T08:00 PAGE REVIEW: "X" (card c1) page home -> review' }, cfg), 'sonnet');
  assert.equal(modelFor({ text: '2026-12-02T08:00 PAGE BUILD: "X" (card c1) page home -> build' }, cfg), cfg.model);
});

// the builder checks its own page with the review tool before the hand-over; the reviewer reads the sheet (fewer rounds)
test('the worker prompt sends builders and reviewers to review-page.mjs', async () => {
  const { promptFor } = await import('../scripts/auto-work.mjs');
  const t = promptFor({ text: 'x' });
  assert.match(t, /BEFORE THE HAND-OVER[\s\S]*review-page\.mjs/);
  assert.match(t, /PAGE REVIEW line[\s\S]*Do NOT write your own measuring[\s\S]*review-page\.mjs[\s\S]*review-sheet\.md/);
});
