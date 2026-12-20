// BOARD LIVE CHECK (30 Nov 2026), read only: node scripts/board-live-check.mjs [cardId]
// Opens a card (the given one, else the first open card) in an own tab of the shared browser, adds a fake reply to THIS TAB's copy of /api/jobs (same
// updatedAt, like a chat writing job.json) and reports how many seconds until the open card shows it. Expect <= 3.
// The old card.js (key on updatedAt) never showed it. Nothing is written to the board.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.connectOverCDP('http://127.0.0.1:9555', { timeout: 120000 });
const page = await browser.contexts()[0].newPage();
// 2 Dec 2026 (owner: no site-specific values in the tool): the card comes from the argument or the board itself.
const CARD = process.argv[2] ?? (await (await fetch('http://127.0.0.1:4317/api/jobs')).json()).find((j) => !j.archived && j.listId !== 'done')?.id;
if (!CARD) throw new Error('no open card to test with');
let inject = false;
await page.route('**/api/jobs', async (route) => {
  const r = await route.fetch(); const jobs = await r.json();
  if (inject) { const j = jobs.find((x) => x.id === CARD); j.comments.push({ id: 'livetest1', at: new Date().toISOString(), text: 'LIVE TEST REPLY 30NOV' }); }
  await route.fulfill({ response: r, json: jobs });
});
try {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`http://127.0.0.1:4317/app/#card=${CARD}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(4000);
  const before = await page.evaluate(() => document.querySelector('.cd-right')?.innerText.includes('LIVE TEST REPLY 30NOV'));
  inject = true;
  let seenAfter = null;
  for (let i = 1; i <= 8 && seenAfter === null; i++) { await sleep(1000); if (await page.evaluate(() => document.querySelector('.cd-right')?.innerText.includes('LIVE TEST REPLY 30NOV'))) seenAfter = i; }
  console.log(JSON.stringify({ before, shownAfterSeconds: seenAfter }));
} finally { await page.close(); await browser.close(); }
