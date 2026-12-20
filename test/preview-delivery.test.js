// Owner, 1 Dec 2026: "started orders: put them to Preview is Ready on the partner's Trello". Before, a finished
// build waited: the worker had no step to deliver the preview, and the only message was for a not-live site.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { deliveryMessage, pageLinks } from '../scripts/delivery-message.mjs';
import { promptFor } from '../scripts/auto-work.mjs';

// The owner changed this rule the same day (1 Dec 2026 evening): the finished site goes to HIS board for approval
// first; the partner gets it only after he moves the card to Done (test/delivery-approval.test.js has the rest).
test('the worker asks for the owner\'s approval when the build is finished; the partner comes after it', () => {
  const p = promptFor({ text: '2026-12-01T10:00 BUILD: "x" (card c1) (times UTC)' });
  assert.match(p, /deliver-site\.mjs[\s\S]*READY FOR YOUR APPROVAL[\s\S]*--approved[\s\S]*Preview is Ready/);
  assert.doesNotMatch(p, /PREVIEW GOES TO THE PARTNER AT ONCE \(owner/);
  assert.match(p, /LIVE site[\s\S]*--live[\s\S]*NEVER a password on a live site/);
  assert.match(p, /DELIVER PREVIEW/, 'an unfinished session leaves a line so the delivery is never forgotten');
});

test('a live site gets the page links and no password; a new site keeps the usual message', () => {
  const pages = ['new-home:Home', 'new-menu:Menu'];
  assert.equal(pageLinks('https://www.lumosnyc.com/', pages), '1. Home: https://www.lumosnyc.com/new-home\n2. Menu: https://www.lumosnyc.com/new-menu');
  const live = deliveryMessage({ live: true, business: "Lumo's", site: 'https://www.lumosnyc.com', pages, videoLine: ' The two videos are attached.' });
  assert.match(live, /https:\/\/www\.lumosnyc\.com\/new-menu/);
  assert.match(live, /current website stays exactly as it is/);
  assert.doesNotMatch(live, /password|\{\{/i);
  const fresh = deliveryMessage({ business: 'Moms On Duty', site: 'https://juniper-echo-c8m1.squarespace.com', password: '123', videoLine: '' });
  assert.match(fresh, /Password: 123/);
  assert.doesNotMatch(fresh, /\{\{/);
});

test('no videos (owner 1 Dec: "No videos needed"): the message never speaks of videos', () => {
  const pages = ['new-home:Home'];
  for (const live of [true, false]) {
    const m = deliveryMessage({ live, business: 'Harbor Health', site: 'https://www.harborhealth.example', pages, video: false, videoLine: ' The two videos are attached to this card.' });
    assert.doesNotMatch(m, /video/i);
    assert.doesNotMatch(m, /\n{3,}/);
    assert.match(m, /This is the first draft/);
  }
  const withVideo = deliveryMessage({ live: true, business: 'X', site: 'https://x.com', pages, videoLine: ' The two videos are attached to this card.' });
  assert.match(withVideo, /Video walkthrough/);
  const src = fs.readFileSync(new URL('../scripts/deliver-site.mjs', import.meta.url), 'utf8');
  assert.match(src, /deliveryMessage\(\{[^}]*\bvideo\b/, 'deliver-site passes video: false when there are no videos');
});

test('deliver-site.mjs never sets a password with --live and refuses --live without page links', () => {
  const src = fs.readFileSync(new URL('../scripts/deliver-site.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(!no\('password'\) && !live\)/);
  assert.match(src, /--live needs --pages/);
});

// 1 Dec 2026 (Lumo's delivery): the message said "The two videos are attached" but deliver-site.mjs attached nothing.
test('deliver-site.mjs attaches the two videos to the partner card and only then says so', async () => {
  const src = fs.readFileSync(new URL('../scripts/deliver-site.mjs', import.meta.url), 'utf8');
  assert.match(src, /attachFile\(trelloCard, f\)/, 'the videos are put on the Trello card');
  assert.match(src, /attached === 2 \? ' The two videos are attached to this card\.'/);
  assert.match(src, /'--limit', '9'/, 'the -web copies fit Trello (10 MB per file; 13 MB was refused with HTTP 413)');
  assert.ok(src.indexOf('attachFile(trelloCard') < src.indexOf('const message = deliveryMessage'), 'attach before the message is written');
  const { videoCandidates } = await import('../scripts/trello.mjs');
  const have = new Set(['/v/X-website-desktop.mp4', '/v/X-website-desktop-web.mp4', '/v/X-website-phone-web.mp4'].map((f) => f.replace(/\//g, path.sep)));
  const c = videoCandidates('/v', 'X-website', (f) => have.has(f));
  assert.equal(c.length, 2);
  assert.deepEqual(c.map((l) => l.length), [2, 1], 'good copy first, then the -web copy; a missing file is skipped');
  assert.match(c[0][0], /desktop\.mp4$/);
  assert.match(c[1][0], /phone-web\.mp4$/);
});

// 1 Dec 2026: the client's real to-dos (content to send) go in the delivery message as one paragraph.
test('the delivery message carries the client to-do paragraph before "This is the first draft"', () => {
  const pages = ['new-home:Home'];
  const plain = deliveryMessage({ live: true, business: 'X', site: 'https://x.com', pages, videoLine: '' });
  const withTodo = deliveryMessage({ live: true, business: 'X', site: 'https://x.com', pages, videoLine: '', todo: 'To finish, please send: the prices.\n' });
  assert.doesNotMatch(plain, /To finish/);
  assert.match(withTodo, /To finish, please send: the prices\.\n\n[^\n]*This is the first draft/);
  const fresh = deliveryMessage({ business: 'Y', site: 'https://y.squarespace.com', todo: 'Please send the logo.' });
  assert.match(fresh, /Please send the logo\./, 'never lost, also on the not-live message');
  const src = fs.readFileSync(new URL('../scripts/deliver-site.mjs', import.meta.url), 'utf8');
  assert.match(src, /--todo-file/);
});
