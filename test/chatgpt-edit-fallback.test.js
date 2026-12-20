// ChatGPT pictures when other tabs of the Shopify Chrome window hang (1 Dec 2026, Wellness blurry photos): the
// whole-window connect timed out and the first ChatGPT tab never showed its prompt box, so every picture job failed.
// shopify/chatgpt-edit.js now falls back to ONE chatgpt.com tab that still answers, and only when nothing was sent.
// The old file had no fallback (runEdit / pickTab did not exist), so these tests fail on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTab, runEdit } from '../shopify/chatgpt-edit.js';

test('the first ChatGPT tab that ANSWERS is used; hung tabs and other sites are skipped', async () => {
  const tabs = [
    { id: 'a', type: 'page', url: 'https://chatgpt.com/' }, // hung
    { id: 'cf', type: 'page', url: 'https://dash.cloudflare.com/' },
    { id: 'f', type: 'iframe', url: 'https://chatgpt.com/x' },
    { id: 'b', type: 'page', url: 'https://chatgpt.com/' },
  ];
  const probe = async (t) => { if (t.id === 'a') throw new Error('timeout'); return t.id === 'b'; };
  assert.equal((await pickTab(tabs, probe)).id, 'b');
  assert.equal(await pickTab(tabs.slice(0, 3), probe), null);
});

test('fallback only when the normal way failed BEFORE sending (never asks ChatGPT twice)', async () => {
  const calls = [];
  const fallback = async () => { calls.push('fallback'); return 'out.png'; };
  const log = () => {};
  // connect timed out / prompt box missing: nothing sent -> fallback
  assert.equal(await runEdit('in.jpg', 'out.png', 'x', { primary: async () => { throw new Error('connectOverCDP: Timeout 30000ms exceeded'); }, fallback, log }), 'out.png');
  assert.deepEqual(calls, ['fallback']);
  // sent, then no picture: no second try
  await assert.rejects(runEdit('in.jpg', 'out.png', 'x', { primary: async () => { throw Object.assign(new Error('ChatGPT did not return a picture in time'), { sent: true }); }, fallback, log }), /did not return/);
  assert.deepEqual(calls, ['fallback']);
  // normal way works: no fallback
  assert.equal(await runEdit('in.jpg', 'o2.png', 'x', { primary: async () => 'o2.png', fallback, log }), 'o2.png');
  assert.deepEqual(calls, ['fallback']);
});
