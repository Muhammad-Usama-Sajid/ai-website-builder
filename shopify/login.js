// One-time Shopify sign-in for the site builder (owner, 2026-11-23: "let me log in, then work there").
//   node shopify/login.js [store-handle]
// Opens Chrome with the tool's OWN Shopify profile (data/shopify-profile; your everyday browser is not
// touched) on the store admin. You sign in yourself (email, password, two-step code), then close the window.
// The tool uses this sign-in for admin screens (settings with no API) and for pictures of previews.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { DATA, config } from '../server/util.js';

export const SHOPIFY_PROFILE = path.join(DATA, 'shopify-profile');

/** The tool's automated visits (later steps) reuse the sign-in saved in the profile. */
export async function openShopifySession({ headless = false } = {}) {
  const context = await chromium.launchPersistentContext(SHOPIFY_PROFILE, {
    channel: config.shopify?.browserChannel ?? config.squarespace?.chromeChannel ?? 'chrome',
    headless,
    viewport: headless ? { width: 1600, height: 1000 } : null,
    args: headless ? [] : ['--start-maximized'],
  });
  const page = context.pages()[0] ?? (await context.newPage());
  return { context, page };
}

// The sign-in itself runs in PLAIN Chrome with no automation flags: Shopify refuses to sign in a browser
// that Playwright drives (owner, 2026-11-23: "login is not working in this browser").
const CHROME_PATHS = [
  String.raw`C:\Program Files\Google\Chrome\Application\chrome.exe`,
  String.raw`C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`,
  path.join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
];

if (process.argv[1] && path.basename(process.argv[1]) === 'login.js') {
  const handle = (process.argv[2] ?? '').replace(/\.myshopify\.com$/i, '').trim();
  const chrome = CHROME_PATHS.find((p) => fs.existsSync(p));
  if (!chrome) { console.log('Google Chrome was not found on this PC.'); process.exit(1); }
  fs.mkdirSync(SHOPIFY_PROFILE, { recursive: true });
  const url = handle ? `https://admin.shopify.com/store/${handle}` : 'https://accounts.shopify.com/store-login';
  console.log("Sign in to Shopify in the Chrome window that opened (the tool's own window, not your everyday Chrome).");
  console.log('When you can see the store admin (Home), close that window. Your sign-in is saved for the site builder.');
  const child = spawn(chrome, [`--user-data-dir=${SHOPIFY_PROFILE}`, '--no-first-run', '--no-default-browser-check', '--new-window', url], { stdio: 'ignore' });
  await new Promise((resolve) => child.on('exit', resolve));
  console.log('Saved.');
}
