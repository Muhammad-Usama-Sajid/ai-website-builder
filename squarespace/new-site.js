// Creates a NEW Squarespace website for a client card (the owner asks for it on the card), from the
// account's "Blank template", and records it as one of the tool's OWN sites. The builder may write
// only to the practice site and to sites on this list (data/builder/own-sites.json).
//
//   node squarespace/new-site.js <clientId>        create the site (once per card) and print its address
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { DATA, readJson } from '../server/util.js';
import { toolCookies } from './browser.js';

const OWN_SITES = path.join(DATA, 'builder', 'own-sites.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const ownSites = () => readJson(OWN_SITES, []);

// DEFAULT since 1 Dec 2026 (Stacy Doula Services): the site is made in a new tab of the SHARED signed-in browser
// (data/builder/shared-browser.json). A separate Chrome with copied cookies stopped on "Setting things up..." for
// 3 minutes, twice (hidden and visible); the shared browser opened the new site's editor at once
// (rowan-delta-j7b6). (The OLD_NEW_SITE switch is removed, W3b G1.)
export function sharedBrowserCdp(env = process.env, info = readJson(path.join(DATA, 'builder', 'shared-browser.json'), null)) {
  if (env.SQSP_SHARED_CDP) return env.SQSP_SHARED_CDP;
  return info?.port ? `http://127.0.0.1:${info.port}` : null;
}

/** The new site's editor address among the pages opened by this run (never a tab another job had open). */
export function newSiteUrl(urls) {
  return urls.find((u) => /^https:\/\/[a-z0-9-]+\.squarespace\.com\/config/.test(u) && !/^https:\/\/(account|www|login)\./.test(u)) ?? '';
}

export async function createSite(clientId, title) {
  const statusFile = path.join(DATA, 'clients', clientId, 'build.json');
  const status = readJson(statusFile, { pages: {} });
  if (status.site?.url) return status.site; // one site per card, never a second
  const shots = path.join(DATA, 'clients', clientId, 'new-site');
  fs.mkdirSync(shots, { recursive: true });
  const cdp = sharedBrowserCdp();
  const browser = cdp ? await chromium.connectOverCDP(cdp, { timeout: 120000 }) : await chromium.launch({ channel: 'chrome', headless: process.env.SHOW !== '1' });
  let before = new Set();
  let ctx;
  try {
    if (cdp) { ctx = browser.contexts()[0]; before = new Set(ctx.pages()); console.log(`Shared browser ${cdp}`); }
    else { ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } }); await ctx.addCookies(await toolCookies()); }
    const page = await ctx.newPage();
    const shot = (n) => page.screenshot({ path: path.join(shots, `${n}.jpg`), type: 'jpeg', quality: 55 }).catch(() => {});
    await page.goto('https://www.squarespace.com/templates/blank-fluid-demo', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await sleep(6000);
    await shot('1-template');
    const start = page.getByText(/start with this design/i).filter({ visible: true }).first();
    await start.click({ timeout: 20000 });
    // The new site opens in its editor (address <name>.squarespace.com/config...), sometimes after
    // a short set-up screen. Wait for it.
    let url = '';
    for (let i = 0; i < 120; i++) {
      await sleep(2000);
      const all = ctx.pages().filter((p) => !before.has(p)).map((p) => p.url());
      url = newSiteUrl(all);
      if (url) break;
      if (i % 10 === 5) { await shot(`2-waiting-${i}`); console.log('waiting at', all.join(' | ')); }
    }
    await shot('3-after-start');
    if (!url) {
      const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 1200)).catch(() => '');
      throw new Error(`the new site did not open its editor; the page shows: ${text.slice(0, 400)} (pictures in ${shots})`);
    }
    const host = new URL(url).origin;
    const site = { url: host, title, clientId, kind: 'created', createdAt: new Date().toISOString() };
    fs.writeFileSync(OWN_SITES, JSON.stringify([...ownSites().filter((s) => s.url !== host), site], null, 1));
    status.site = site;
    fs.writeFileSync(statusFile, JSON.stringify(status, null, 1));
    console.log(`New site: ${host}`);
    return site;
  } finally {
    // Shared browser: close only the tabs this run opened, then disconnect (the browser keeps running).
    if (cdp && ctx) for (const p of ctx.pages()) if (!before.has(p)) await p.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'new-site.js') {
  const id = process.argv[2];
  const job = readJson(path.join(DATA, 'clients', id ?? '-', 'job.json'));
  if (!job) { console.log('Usage: node squarespace/new-site.js <clientId>'); process.exit(1); }
  createSite(id, job.brief.businessName).catch((e) => { console.error('Stopped:', e.message.split('\n')[0]); process.exitCode = 1; });
}
