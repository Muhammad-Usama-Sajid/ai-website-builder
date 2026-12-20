// SITE SOCIAL LINKS (17 Dec 2026, orla: owner "add social icons in header and footer"). squarespace/social-links.mjs
// adds / edits / hides the site's social accounts (never removes) and sets their order with the editor's own drag
// (a PUT /api/settings of the GET document is refused with HTTP 400). Tested live on the practice site, then orla.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseLinks, planSocial, wantedIds, shownOrder, orderRight } from '../squarespace/social-links.mjs';

const acc = (id, serviceId, profileUrl, iconEnabled = true) => ({ id, serviceId, profileUrl, iconEnabled });

test('links are read in the given order; unknown networks and plain words are refused', () => {
  const w = parseLinks('instagram=https://www.instagram.com/, tiktok=https://www.tiktok.com/,youtube=https://www.youtube.com/');
  assert.deepEqual(w.map((x) => x.key), ['instagram', 'tiktok', 'youtube']);
  assert.equal(w[0].id, 64);
  assert.throws(() => parseLinks('myspace=https://x'), /unknown network/);
  assert.throws(() => parseLinks('instagram=www.instagram.com'), /https/);
});

test('plan: add the missing, edit the wrong, hide the others; never a remove step', () => {
  const wanted = parseLinks('instagram=https://www.instagram.com/,tiktok=https://www.tiktok.com/');
  const accounts = [acc('a', 64, 'https://old.example/', false), acc('x', 85, 'https://x.com/squarespace'), acc('f', 60, 'https://fb/', false)];
  const steps = planSocial(accounts, wanted, { hideOthers: true });
  assert.deepEqual(steps.map((s) => s.op).sort(), ['add', 'edit', 'hide']);
  assert.ok(steps.every((s) => ['add', 'edit', 'hide'].includes(s.op)), 'nothing is removed');
  const edit = steps.find((s) => s.op === 'edit');
  assert.equal(edit.acc.profileUrl, 'https://www.instagram.com/'); assert.equal(edit.acc.iconEnabled, true);
  assert.equal(steps.find((s) => s.op === 'hide').id, 'x', 'an already hidden account is left alone');
  assert.deepEqual(planSocial([acc('a', 64, 'https://www.instagram.com/')], wanted.slice(0, 1)), [], 'already right: no step');
});

test('order: the wanted ids must come first, in the wanted order', () => {
  const accounts = [acc('t', 82, 'https://www.tiktok.com/'), acc('y', 69, 'https://www.youtube.com/'), acc('i', 64, 'https://www.instagram.com/')];
  const ids = wantedIds(accounts, parseLinks('instagram=https://www.instagram.com/,tiktok=https://www.tiktok.com/,youtube=https://www.youtube.com/'));
  assert.deepEqual(ids, ['i', 't', 'y']);
  assert.equal(orderRight(shownOrder(accounts, []), ids), false, 'the list order alone (TikTok first, the orla fault) is wrong');
  assert.equal(orderRight(shownOrder(accounts, ['i', 't', 'y']), ids), true);
  assert.deepEqual(shownOrder(accounts, ['y', 'gone']), ['y', 't', 'i'], 'ids not in the display order go last; unknown ids are dropped');
});

test('the tool never deletes an account and never PUTs the whole settings document itself', () => {
  const src = fs.readFileSync(new URL('../squarespace/social-links.mjs', import.meta.url), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(src, /method:\s*['"]DELETE['"]/);
  assert.doesNotMatch(src, /['"]PUT['"][^\n]*\/api\/settings|\/api\/settings['"][^\n]*['"]PUT['"]/);
});
