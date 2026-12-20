// One-time Wix sign-in for the site builder (owner, 15 Dec 2026: "I want to add Wix as well").
//   node wix/login.js
// Opens plain Chrome with the tool's OWN Wix profile (data/wix-profile; your everyday browser is not touched)
// on the Wix sign-in page. You sign in yourself (email, password, two-step code), then close the window.
// The tool uses this sign-in later for the Wix editor and for pictures of the site.
// Same way as shopify/login.js: the sign-in runs in PLAIN Chrome with no automation flags (sites refuse
// to sign in a browser that Playwright drives).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { DATA, config } from '../server/util.js';

export const WIX_PROFILE = path.join(DATA, 'wix-profile');

/** The tool's automated visits (later steps) reuse the sign-in saved in the profile. */
export async function openWixSession({ headless = false } = {}) {
  const context = await chromium.launchPersistentContext(WIX_PROFILE, {
    channel: config.wix?.browserChannel ?? config.squarespace?.chromeChannel ?? 'chrome',
    headless,
    viewport: headless ? { width: 1600, height: 1000 } : null,
    args: headless ? [] : ['--start-maximized'],
  });
  const page = context.pages()[0] ?? (await context.newPage());
  return { context, page };
}

const CHROME_PATHS = [
  String.raw`C:\Program Files\Google\Chrome\Application\chrome.exe`,
  String.raw`C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`,
  path.join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
];

if (process.argv[1] && path.basename(process.argv[1]) === 'login.js') {
  const chrome = CHROME_PATHS.find((p) => fs.existsSync(p));
  if (!chrome) { console.log('Google Chrome was not found on this PC.'); process.exit(1); }
  fs.mkdirSync(WIX_PROFILE, { recursive: true });
  const url = 'https://users.wix.com/signin?postLogin=https%3A%2F%2Fmanage.wix.com%2Faccount%2Fsites';
  console.log("Sign in to Wix in the Chrome window that opened (the tool's own window, not your everyday Chrome).");
  console.log('When you can see your list of sites, close that window. Your sign-in is saved for the site builder.');
  const child = spawn(chrome, [`--user-data-dir=${WIX_PROFILE}`, '--no-first-run', '--no-default-browser-check', '--new-window', url], { stdio: 'ignore' });
  await new Promise((resolve) => child.on('exit', resolve));
  console.log('Saved.');
}
