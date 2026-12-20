// Click check: every visible link of a page must really receive a click at its centre (nothing on top of it).
// Works on local previews (file paths) or, read-only, on a site's pages through the editor preview.
//   node squarespace/click-check.mjs <preview.html> [...]                      local files
//   SQSP_SITE_URL=<site> node squarespace/click-check.mjs --site <urlId> [...]  live pages (read-only)
// Links off-screen by design (other slides, marquee copies) report "nothing" and are listed separately.
import path from 'node:path';
import { chromium } from 'playwright-core';

function test() {
  return (async () => {
    const blocked = []; const offscreen = [];
    for (const a of document.querySelectorAll('a[href]')) {
      const r0 = a.getBoundingClientRect(); if (r0.width < 4 || r0.height < 4) continue;
      const st = getComputedStyle(a); if (st.visibility === 'hidden' || st.display === 'none') continue;
      a.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 20));
      const r = a.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const label = (a.innerText || a.getAttribute('aria-label') || a.getAttribute('href') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      // A hit on the link's own ancestor means the link is clipped by it (a moving marquee, a slider),
      // not covered: off-screen by design, unless the link itself refuses clicks.
      const clipped = el && el !== a && el.contains(a) && st.pointerEvents !== 'none';
      if (!el || clipped) offscreen.push(label);
      else if (!(a === el || a.contains(el))) blocked.push(`"${label}" covered by ${el.tagName}.${String(el.className).split(' ')[0]}`);
    }
    return { blocked, offscreen: offscreen.length };
  })();
}

const args = process.argv.slice(2);
const site = args.includes('--site');
const targets = args.filter((a) => !a.startsWith('--'));
let bad = 0;
if (site) {
  const { practiceBrowser, openPracticePage, previewOf } = await import('./practice.js');
  const { hidden, ctx } = await practiceBrowser({ readOnly: true });
  try {
    for (const u of targets) for (const w of [1700, 640]) {
      const { page } = await openPracticePage(ctx, u);
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(5000);
      // The editor ignores scrolling from code, so the preview is made as tall as the whole page: every link
      // is then on screen and really tested.
      const h = await previewOf(page).evaluate(() => document.documentElement.scrollHeight);
      await (await previewOf(page).frameElement()).evaluate((e, hh) => { e.style.setProperty('height', `${hh}px`, 'important'); e.style.setProperty('max-height', 'none', 'important'); }, h);
      await page.waitForTimeout(3000);
      const r = await previewOf(page).evaluate(test);
      bad += r.blocked.length;
      console.log(`${u} @${w}: ${r.blocked.length ? r.blocked.length + ' BLOCKED: ' + r.blocked.join(' | ') : 'all clickable'} (${r.offscreen} off-screen by design)`);
      await page.close();
    }
  } finally { await hidden.close(); }
} else {
  const b = await chromium.launch({ channel: 'msedge' });
  for (const f of targets) for (const w of [1550, 390]) {
    const pg = await b.newPage({ viewport: { width: w, height: 900 } });
    await pg.emulateMedia({ reducedMotion: 'reduce' });
    await pg.goto('file:///' + path.resolve(f).replace(/\\/g, '/'), { waitUntil: 'load', timeout: 60000 }).catch(() => {});
    await pg.waitForTimeout(1500);
    const r = await pg.evaluate(test);
    bad += r.blocked.length;
    console.log(`${f} @${w}: ${r.blocked.length ? r.blocked.length + ' BLOCKED: ' + r.blocked.join(' | ') : 'all clickable'} (${r.offscreen} off-screen by design)`);
    await pg.close();
  }
  await b.close();
}
if (bad) process.exitCode = 1;
