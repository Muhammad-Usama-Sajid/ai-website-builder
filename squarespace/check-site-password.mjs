// READ-ONLY (28 Nov 2026): does a visitor get in with this password? A clean browser (not signed in) opens the site,
// types the password on the lock screen and checks that the real page shows.
//   SITE_PASSWORD=... node squarespace/check-site-password.mjs <siteUrl>
// 1 Dec 2026 (Stacy Doula Services, a NEW blank site): the lock screen gone + the site's own page = OK, even with 0
// sections. The old test also asked for sections, so a new site (blank Home) was "NOT OK" although 123 opened it.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/** OK when the password box is gone and the page is not the lock page ("... — Secure"). */
export function passwordVerdict({ still, secs, title = '' }) {
  const ok = !still && !/\bSecure\s*$/i.test(String(title).trim());
  return { ok, text: ok ? `OK: the password opens the site (${secs} sections on the home page${secs ? '' : ': a new, blank page'})` : 'NOT OK: the password did not open the site' };
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && path.basename(process.argv[1]) === 'check-site-password.mjs') {
  const require = createRequire(path.join(HERE, '..', 'package.json'));
  const { chromium } = require('playwright-core');
  const site = process.argv[2]; const pw = process.env.SITE_PASSWORD;
  if (!site || !pw) { console.log('Usage: SITE_PASSWORD=... node squarespace/check-site-password.mjs <siteUrl>'); process.exit(2); }
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext()).newPage();
    await p.goto(site, { waitUntil: 'load', timeout: 90000 });
    const box = p.locator('input[type=password]').first();
    if (!(await box.count())) { console.log('no lock screen: the site is open to everyone'); process.exit(0); }
    await box.fill(pw); await box.press('Enter');
    await p.waitForTimeout(5000);
    const v = passwordVerdict({ secs: await p.locator('section[data-section-id]').count(), still: await p.locator('input[type=password]').count(), title: await p.title() });
    console.log(v.text);
    if (!v.ok) process.exitCode = 1;
  } finally { await b.close(); }
}
