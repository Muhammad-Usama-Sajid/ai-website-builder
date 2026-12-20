// MAIN NAVIGATION ORDER (25 Nov 2026): puts the menu's pages in the given order by mouse drag in the Pages panel
// (the panel has no keyboard move), one page at a time, each move read back from the site's page list.
// Pages are named by ADDRESS (urlId; the homepage by its own urlId, e.g. "home"); titles are only labels.
// Nothing is renamed, hidden or deleted; pages not named keep their place after the named ones.
//   SQSP_SITE_URL=<site> node squarespace/menu-order.js <urlId> <urlId> ... [--dry]
import path from 'node:path';
import { practiceBrowser, openPages, pageList, PRACTICE } from './practice.js';
import { startRun, endRun } from './runtime.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dry = process.argv.includes('--dry');
if (want.length < 2) { console.log('Usage: node squarespace/menu-order.js <urlId> <urlId> ... [--dry]'); process.exit(1); }

const menuOf = async (page) => (await pageList(page)).filter((x) => x.group === 'mainNav');
/** The Pages-panel row of the page with this address: rows with its title, checked by the preview's address. */
async function rowOf(page, title, urlId) {
  const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const items = page.locator('[data-test="pages-panel-item"]').filter({ hasText: new RegExp(`^\\s*${esc}\\s*$`) });
  const n = await items.count();
  if (n === 1) return items.first();
  for (let i = 0; i < n; i++) {
    const it = items.nth(i);
    await it.scrollIntoViewIfNeeded(); await it.click({ timeout: 10000 });
    for (let w = 0; w < 10; w++) {
      await sleep(900);
      const f = page.frames().find((x) => x !== page.mainFrame() && x.url().startsWith(`${PRACTICE}/`) && !x.url().includes('/config'));
      if (f && new URL(f.url()).pathname.replace(/^\/|\/$/g, '') === urlId) return it;
    }
  }
  throw new Error(`no row "${title}" for /${urlId} in the Pages panel`);
}
async function drag(page, from, to) {
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
  await page.mouse.move(from.x, from.y); await sleep(200);
  await page.mouse.down(); await sleep(250);
  await page.mouse.move(from.x + 2, from.y + 8, { steps: 5 }); await sleep(300);
  await page.mouse.move(to.x, to.y, { steps: 35 }); await sleep(700);
  await page.mouse.move(to.x, to.y + 2, { steps: 3 }); await sleep(400);
  await page.mouse.up(); await sleep(3500);
}

const { hidden, ctx } = await practiceBrowser({ readOnly: dry });
let result = 'stopped'; let started = false;
try {
  if (!dry) { startRun('menu-order', PRACTICE, { order: want.join(' ') }); started = true; }
  const page = await openPages(ctx);
  await page.setViewportSize({ width: 1696, height: 2600 }); await sleep(2500); // the whole panel on screen
  let menu = await menuOf(page);
  console.log(`menu now: ${menu.map((x) => `${x.title} (/${x.url})`).join(', ')}`);
  for (const u of want) if (!menu.some((x) => x.url === u)) throw new Error(`/${u} is not in the main navigation`);
  // Place each named page right below the one before it (the first stays where it is when it is already first).
  for (let k = 1; k < want.length && !dry; k++) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      menu = await menuOf(page);
      const order = menu.map((x) => x.url);
      if (order.indexOf(want[k]) === order.indexOf(want[k - 1]) + 1) break;
      const me = menu.find((x) => x.url === want[k]); const ref = menu.find((x) => x.url === want[k - 1]);
      const rb = await (await rowOf(page, ref.title, ref.url)).boundingBox(); const mb = await (await rowOf(page, me.title, me.url)).boundingBox();
      if (!rb || !mb) throw new Error('a row is not on screen');
      // Below the reference row. Moving DOWN: drop on the reference row's lower part. Moving UP: a drop on the
      // reference row's lower part landed ABOVE it (25 Nov, every time); drop on the top part of the row under it.
      await drag(page, { x: mb.x + 60, y: mb.y + mb.height / 2 }, { x: rb.x + 60, y: rb.y + rb.height * (mb.y > rb.y ? 1.2 : 0.85) });
      const after = (await menuOf(page)).map((x) => x.url);
      console.log(`  /${me.url} below /${ref.url} (try ${attempt}): ${after.map((x) => `/${x}`).join(' ')}`);
      if (attempt === 3 && after.indexOf(want[k]) !== after.indexOf(want[k - 1]) + 1) throw new Error(`/${me.url} could not be placed below /${ref.url}`);
    }
  }
  menu = await menuOf(page);
  const got = menu.map((x) => x.url);
  const ok = want.every((u, i) => got[i] === u);
  console.log(`menu after: ${menu.map((x) => `${x.title} (/${x.url})`).join(', ')}${ok ? ' (as wanted)' : ' (NOT as wanted)'}`);
  if (!ok && !dry) process.exitCode = 1;
  result = ok || dry ? 'done' : 'failed';
  await page.close();
} finally {
  if (started) endRun(result);
  await hidden.close();
}
