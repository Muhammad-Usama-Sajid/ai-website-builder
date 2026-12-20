// PHASE 3, THE PROCESS (owner's 5-phase plan, 10 Dec 2026; knowledge/tool-fix-progress.md) + the tool faults inbox
// items that fit it. Neutral made-up data only (no client folder is read).
//  13 a block kind beyond the plain ones only after a logged knowledge search (the starter logs its own)
//  14 the design step refuses a section colour outside the palette; the design rules are written
//  15 BAD-HABITS lesson 19 (beginner mistakes = hand-made native things)
//  inbox: a page claim across chats; a try without "compare" says so at once; the Scheduling block's real rows
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { searchFaults, logSearch, readSearchLog, PLAIN_KINDS } from '../scripts/knowledge.mjs';
import { sectionPaletteFaults } from '../scripts/type-scale.mjs';
import { noCompareMessage } from '../squarespace/quick-compare.mjs';
import { claimPage, releasePage, otherClaim, chatId, CLAIM_TTL_MS } from '../squarespace/page-claim.mjs';
import { schedulingRows, SCHEDULING_HEIGHT } from '../scripts/design-grid-match.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'p3-'));
const list = (...types) => ({ sections: [{ blocks: types.map((t, i) => ({ key: `b${i}`, type: t })) }] });

test('13: a block kind beyond the plain ones needs a logged search "kind: <kind>"; the plain kinds do not', () => {
  assert.deepEqual(PLAIN_KINDS.slice(0, 5), ['text', 'image', 'button', 'line', 'shape']);
  assert.deepEqual(searchFaults(list('text', 'image', 'button', 'line', 'shape'), {}, []), []);
  const f = searchFaults(list('text', 'accordion', 'scheduling', 'accordion'), {}, []);
  assert.equal(f.length, 2, f.join('\n'));
  assert.match(f[0], /^NO KNOWLEDGE SEARCH: block kind "accordion" was chosen without a logged search for it .* --for "kind: accordion"/);
  assert.deepEqual(searchFaults(list('accordion', 'scheduling'), {}, [{ for: 'kind: accordion' }, { for: 'kind: scheduling' }]), []);
  assert.equal(searchFaults(list('form'), {}, [{ for: 'css: form' }]).length, 1, 'a CSS search is not a kind search');
});

test('13: the starter logs its own search (logSearch appends to the client log, read back)', () => {
  const root = tmp();
  const e = logSearch('c1', 'scheduling', 'kind: scheduling', { root, by: 'grid-design start home', result: { map: [{ id: 'block-type.scheduling' }], files: [{}, {}] } });
  assert.equal(e.for, 'kind: scheduling'); assert.deepEqual(e.mapRows, ['block-type.scheduling']); assert.equal(e.lines, 2);
  const log = readSearchLog('c1', { root });
  assert.equal(log.length, 1); assert.equal(log[0].by, 'grid-design start home');
  assert.deepEqual(searchFaults(list('scheduling'), {}, log), []);
});

test('14: a section colour outside the palette is refused before approval; a palette colour or a photo background passes', () => {
  const palette = { paper: '#FFFDF9', cream: '#FAF5EE', rose: '#9C3D5E', forest: '#41594A', ink: '#2B2622' };
  const m = { sections: [
    { w: 1440, h: 600, bg: [250, 245, 238, 1], els: [] },
    { w: 1440, h: 600, bg: [215, 217, 214, 1], els: [] },
    { w: 1440, h: 600, bg: [10, 10, 200, 1], els: [{ kind: 'image', w: 1440, h: 600 }] },
    { w: 1440, h: 600, bg: [66, 90, 75, 1], els: [] },
  ] };
  const f = sectionPaletteFaults(m, palette);
  assert.equal(f.length, 1, f.join('\n'));
  assert.match(f[0], /^SECTION COLOUR OUTSIDE THE PALETTE s2: #D7D9D6 is none of the site's 5 colours \(nearest "cream" #FAF5EE, 35 apart\)/);
  assert.match(sectionPaletteFaults(m, {})[0], /no colour plan/);
  // the rules are written in the design job
  const job = fs.readFileSync(new URL('../knowledge/jobs/design.md', import.meta.url), 'utf8');
  for (const w of ['SECTION COLOURS', 'MONO LABELS', 'QUOTES', 'VERTICAL CONNECTOR', 'BEFORE / AFTER PICTURES']) assert.ok(job.includes(w), w);
});

test('15: BAD-HABITS lesson 19: beginner mistakes = a hand-made version of something native; search first', () => {
  const t = fs.readFileSync(new URL('../knowledge/BAD-HABITS.md', import.meta.url), 'utf8');
  assert.match(t, /^19\. BEGINNER MISTAKES = a hand-made version of something Squarespace has natively/m);
  assert.ok(t.indexOf('\n18. ') < t.indexOf('\n19. '));
});

test('inbox: a try of a change job without "compare" warns at once; the save stops', () => {
  const job = { page: 'home', changes: [{ op: 'x' }] };
  assert.match(noCompareMessage(job), /^WARNING: this job has no "compare" .* --write will be REFUSED/);
  assert.match(noCompareMessage(job, true), /^STOPPED: this job has no "compare"/);
  assert.equal(noCompareMessage({ ...job, compare: { design: 'd.html' } }), null);
  assert.equal(noCompareMessage({ ...job, compare: { none: 'a site-wide change' } }, true), null);
  assert.equal(noCompareMessage({ page: 'home', css: {} }), null, 'no page changes: no compare needed');
});

test('inbox: a page claim across chats: another chat is refused for 15 min; the same chat may save again', () => {
  const dir = tmp(); const site = 'https://example-site.squarespace.com'; const t0 = Date.parse('2026-12-10T10:00:00Z');
  claimPage(site, 'home', { by: 'chat-a', what: 'quick.mjs a.json', now: t0, dir });
  assert.throws(() => claimPage(site, 'home', { by: 'chat-b', now: t0 + 5000, dir }), /PAGE CLAIMED: \/home on example-site\.squarespace\.com is being changed by another chat \(quick\.mjs a\.json, 5 s ago/);
  assert.doesNotThrow(() => claimPage(site, 'contact', { by: 'chat-b', now: t0 + 5000, dir }), 'another page is free');
  assert.doesNotThrow(() => claimPage(site, 'home', { by: 'chat-a', now: t0 + 60000, dir }), 'the same chat');
  assert.doesNotThrow(() => claimPage(site, 'home', { by: 'chat-b', now: t0 + 60000 + CLAIM_TTL_MS + 1, dir }), 'after the time');
  assert.throws(() => releasePage(site, 'home', { by: 'chat-a', now: t0 + 60000 + CLAIM_TTL_MS + 2, dir }), /claimed by another chat/);
  assert.equal(releasePage(site, 'home', { by: 'chat-b', now: t0 + 60000 + CLAIM_TTL_MS + 2, dir }), true);
  assert.equal(otherClaim(site, 'home', { by: 'chat-a', dir }), null);
  assert.equal(chatId({ SQSP_CHAT: 'website' }), 'website'); assert.equal(chatId({ CLAUDE_CODE_SESSION_ID: 's-1' }), 's-1');
});

test('inbox: the Scheduling block gets rows for its real height; the blocks under it move down', () => {
  const geo = { pitch: 35 }; const b = { type: 'scheduling', d: [2, 14, 3, 10] };
  const under = { type: 'text', d: [2, 14, 11, 13] }; const beside = { type: 'text', d: [15, 26, 11, 13] };
  const n = schedulingRows(b, [b, under, beside], 'd', geo);
  const want = Math.ceil(SCHEDULING_HEIGHT.d / 35);
  assert.deepEqual(b.d, [2, 14, 3, 3 + want]);
  assert.deepEqual(under.d, [2, 14, 11 + want - 7, 13 + want - 7]); assert.deepEqual(beside.d, [15, 26, 11, 13], 'a block beside it stays');
  assert.match(n[0], new RegExp(`the Scheduling block gets ${want} desktop rows .*1 block\\(s\\) under it move down ${want - 7} rows`));
  assert.deepEqual(schedulingRows({ type: 'scheduling', d: [2, 14, 1, 60] }, [], 'd', geo), [], 'tall enough: unchanged');
});
