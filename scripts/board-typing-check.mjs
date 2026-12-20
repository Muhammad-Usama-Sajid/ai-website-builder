// BOARD TYPING CHECK (30 Nov 2026), read only: node scripts/board-typing-check.mjs
// Types in the Moms On Duty comment box while THIS TAB's copy of the card changes every poll (like a busy worker).
// Expect typedOk true and after.open true. The old card.js closed the box (owner: 'it kept getting disabled').
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.connectOverCDP('http://127.0.0.1:9555', { timeout: 120000 });
const page = await browser.contexts()[0].newPage();
// 2 Dec 2026 (owner: no site-specific values in the tool): the card comes from the argument or the board itself.
const CARD = process.argv[2] ?? (await (await fetch('http://127.0.0.1:4317/api/jobs')).json()).find((j) => !j.archived && j.listId !== 'done')?.id;
if (!CARD) throw new Error('no open card to test with');
let n = 0;
await page.route('**/api/jobs', async (route) => {
  const r = await route.fetch(); const jobs = await r.json();
  const j = jobs.find((x) => x.id === CARD); n++;
  j.comments.push({ id: `fake${n}`, at: new Date().toISOString(), text: `FAKE WORKER NOTE ${n}` }); // the card changes every poll
  await route.fulfill({ response: r, json: jobs });
});
try {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`http://127.0.0.1:4317/app/#card=${CARD}`, { waitUntil: 'domcontentloaded' });
  await sleep(3500);
  await page.click('#comment-draft');
  const text = 'Typing a long comment slowly while the worker changes the card';
  for (const ch of text) { await page.keyboard.type(ch); await sleep(120); }
  const during = await page.evaluate(() => ({ value: document.getElementById('comment-draft')?.value, open: document.querySelector('.comment-box')?.classList.contains('open'), focused: document.activeElement?.id }));
  await page.click('.cd-band', { position: { x: 5, y: 5 } }).catch(() => {}); // leave the box
  await sleep(3500);
  const after = await page.evaluate(() => ({ value: document.getElementById('comment-draft')?.value, open: document.querySelector('.comment-box')?.classList.contains('open'), latest: [...document.querySelectorAll('.cd-right')].map((e) => (e.innerText.match(/FAKE WORKER NOTE \d+/g) || []).length)[0] }));
  console.log(JSON.stringify({ typedOk: during.value === text, during, after }));
} finally { await page.close(); await browser.close(); }
