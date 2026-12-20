// The tool's Shopify ADMIN lane: settings with no API on a store's plan (checkout colours on Basic,
// Online Store > Preferences, payments …). Shopify blocks browsers that Playwright launches (sign-in
// refused, Cloudflare checks), so this starts PLAIN Chrome with the tool's own profile
// (data/shopify-profile, where the owner signs in) and a local debugging port, then connects to it.
//   const { browser, page } = await adminBrowser(); ... await browser.close() (leaves Chrome running)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { SHOPIFY_PROFILE } from './login.js';

export const ADMIN_PORT = 9334;
const CHROME_PATHS = [
  String.raw`C:\Program Files\Google\Chrome\Application\chrome.exe`,
  String.raw`C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`,
  path.join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
];

const isOpen = async () => {
  try { return (await fetch(`http://127.0.0.1:${ADMIN_PORT}/json/version`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; }
};

/** Opens (or reuses) the tool's Shopify Chrome window and connects to it. */
export async function adminBrowser(startUrl = 'https://admin.shopify.com/') {
  if (!(await isOpen())) {
    const chrome = CHROME_PATHS.find((p) => fs.existsSync(p));
    if (!chrome) throw new Error('Google Chrome was not found on this PC');
    fs.mkdirSync(SHOPIFY_PROFILE, { recursive: true });
    const child = spawn(chrome, [`--user-data-dir=${SHOPIFY_PROFILE}`, `--remote-debugging-port=${ADMIN_PORT}`, '--remote-debugging-address=127.0.0.1', '--no-first-run', '--no-default-browser-check', '--new-window', startUrl], { detached: true, stdio: 'ignore' });
    child.unref();
    for (let i = 0; i < 40 && !(await isOpen()); i++) await new Promise((r) => setTimeout(r, 500));
    if (!(await isOpen())) throw new Error('The Shopify Chrome window did not start');
  }
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${ADMIN_PORT}`);
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => /shopify\.com/.test(p.url())) ?? ctx.pages()[0] ?? (await ctx.newPage());
  return { browser, ctx, page };
}

/** True when the page shows the store admin (signed in), false on a login or check page. */
export async function signedInAdmin(page, handle) {
  const url = page.url();
  return url.includes(`/store/${handle}`) && !/accounts\.shopify\.com|\/login/.test(url);
}
