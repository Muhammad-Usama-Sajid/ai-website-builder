// READ-ONLY (28 Nov 2026): is ChatGPT signed in? Opens one tab, takes a picture, closes it.
//   node scripts/chatgpt-check.mjs <out.jpg>
// CHANGED 4 Dec 2026: it looks in the tool's SHOPIFY Chrome window (shopify/admin-browser.js, port 9334), where the
// owner's ChatGPT is signed in and where shopify/chatgpt-edit.js works (archive/owner-rules/feedback-chatgpt-access.md).
// Before, it looked in the Squarespace shared browser (9555): there ChatGPT only showed Cloudflare "Verifying...", so
// the check said "not working" while chatgpt-edit.js worked (Wellness, 4 Dec 2026).
import { adminBrowser } from '../shopify/admin-browser.js';

const { browser: b, ctx } = await adminBrowser();
const t = await ctx.newPage();
try {
  await t.setViewportSize({ width: 1280, height: 800 });
  await t.goto('https://chatgpt.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await t.waitForTimeout(8000);
  const s = await t.evaluate(() => ({ title: document.title, login: !!document.querySelector('[data-testid="login-button"]'), prompt: !!document.querySelector('#prompt-textarea'), text: document.body.innerText.slice(0, 300) }));
  console.log(JSON.stringify(s));
  await t.screenshot({ path: process.argv[2], type: 'jpeg', quality: 60 });
} finally { await t.close().catch(() => {}); await b.close().catch(() => {}); }
