// W5 part 2 (owner, 4 Dec 2026): a block-list design goes through his normal board flow, exactly like real work:
// the design on the card (desktop + phone pictures), a revision from his comment posts the UPDATED design on the card,
// his approvals, then "Approve and build" builds from the block lists and never starts the old build-card.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { designComment } from '../scripts/design-from-layout.mjs';

test('the card gets a comment each time a block-list design is made (a revision too), with its fault count', () => {
  assert.match(designComment('home', true, 0), /^Design of home made from its block list .*; 0 design faults\.$/);
  assert.match(designComment('home', false, 0), /^Design of home made again from its changed block list/, 'a revision posts the updated design');
  assert.match(designComment('home', false, 3), /3 design fault\(s\) still open: NOT ready for approval/);
});

test('Home pictures of a block-list design sit under "/" where the board looks for them', async () => {
  const { shotPage } = await import('../scripts/design-from-layout.mjs');
  assert.equal(shotPage('home'), '/');
  assert.equal(shotPage('book-a-class'), '/book-a-class');
  const fs = await import('node:fs');
  const w = fs.readFileSync(new URL('../extension/js/website.js', import.meta.url), 'utf8');
  assert.ok(w.includes("const page = slug === 'home' ? '/' : `/${slug}`;"), 'the board reads Home at "/"');
});

test('"Approve and build" / "Build in Squarespace" NEVER starts build-card.js for a block-list design', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const { isBlockListDesign } = await import('../server/free-design.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-'));
  fs.mkdirSync(path.join(dir, 'c1', 'design', 'layout'), { recursive: true }); fs.writeFileSync(path.join(dir, 'c1', 'design', 'layout', 'site.json'), '{}');
  fs.mkdirSync(path.join(dir, 'c2', 'design'), { recursive: true });
  assert.equal(isBlockListDesign('c1', { clients: dir }), true);
  assert.equal(isBlockListDesign('c2', { clients: dir }), false, 'an old grid-plan card');
  assert.equal(isBlockListDesign('', { clients: dir }), false);
  assert.equal(isBlockListDesign('mz03a56740cf'), true, 'the practice card is a block-list card');
  // the route: the block-list test comes BEFORE the only place that spawns build-card.js, and sends it to the inbox
  const src = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  const route = src.slice(src.indexOf("if (action === 'sqsp-build')"), src.indexOf('return send(res, 202, { started: true'));
  const guard = route.indexOf('if (job.design?.free || isBlockListDesign(job.id)) {');
  assert.ok(guard > 0, 'the build route checks for a block-list design');
  assert.ok(guard < route.indexOf("'build-card.js'"), 'before build-card.js');
  assert.ok(route.slice(guard, route.indexOf("'build-card.js'")).includes('buildInboxLine(job)') && route.slice(guard, route.indexOf("'build-card.js'")).includes('return send(res, 200, { inbox: true'), 'it orders the build in the inbox and returns');
  const { BUILD_CHAIN } = await import('../server/latest-method.js');
  assert.match(BUILD_CHAIN, /build-from-layout\.mjs/); assert.doesNotMatch(BUILD_CHAIN, /build-card\.js/);
});
