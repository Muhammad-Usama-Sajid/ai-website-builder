// READ-ONLY: measures a Squarespace site's real Fluid Engine grid on one of its PUBLIC pages (no editor, no save)
// and writes it as foundation-status.json "grid" for exact-place.js. For a LIVE client site whose styles change only
// at the end (feedback-live-site-order.md): exact placement needs the grid, but foundation.js would change his
// spacing first. Same numbers as foundation.js measureGrid (content left/width after the gutter column, row, gaps).
//   node scripts/measure-site-grid.mjs <clientId> <pageUrl> [--write]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { CLIENTS } from '../server/util.js';

const [id, url] = process.argv.slice(2);
const write = process.argv.includes('--write');
if (!id || !url) throw new Error('usage: measure-site-grid.mjs <clientId> <pageUrl> [--write]');
// A clean browser that is NOT signed in: the shared one is, and a signed-in visit opens the site's editor.
const b = await chromium.launch({ channel: 'chrome', headless: true });
const t = await b.newPage();
try {
  await t.route('**/*', (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) ? r.continue() : r.abort()));
  await t.setViewportSize({ width: 1440, height: 1000 });
  await t.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await t.waitForTimeout(1500);
  // A trial site with a visitor password (1 Dec 2026, Stacy Doula Services): type it on the lock screen (POST is
  // the lock form's own visitor request; nothing is saved), then open the page again.
  const lock = t.locator('input[type=password]').first();
  if (await lock.count()) {
    await t.unroute('**/*');
    await lock.fill(process.env.SITE_PASSWORD || '123'); await lock.press('Enter');
    await t.waitForTimeout(5000);
    await t.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
    await t.waitForTimeout(1500);
    if (await t.locator('input[type=password]').count()) throw new Error('the visitor password did not open the site (SITE_PASSWORD)');
    console.log('lock screen: opened with the visitor password');
  }
  const g = await t.evaluate(() => {
    const el = [...document.querySelectorAll('section[data-section-id] .fluid-engine')].find((x) => !x.closest('header, footer'));
    if (!el) return null;
    const cs = getComputedStyle(el);
    const cols = cs.gridTemplateColumns.split(' ').map(parseFloat);
    const gap = parseFloat(cs.columnGap);
    const left = el.getBoundingClientRect().left + cols[0] + gap;
    const width = cols.slice(1, -1).reduce((a, x) => a + x, 0) + gap * (cols.length - 3);
    const row = parseFloat(cs.gridTemplateRows.split(' ')[0]);
    // how far the FIRST section's grid starts below its top (the header's room), for exact-place.js on a site whose
    // pages are not built yet (29 Nov 2026); null when the first grid is not in the first section
    const first = [...document.querySelectorAll('section[data-section-id]')].find((s) => !s.closest('header, footer'));
    const headerPad = first && el.closest('section[data-section-id]') === first ? Math.round(el.getBoundingClientRect().top - first.getBoundingClientRect().top) : null;
    return { left: +left.toFixed(1), width: +width.toFixed(1), row: +row.toFixed(2), rowGap: parseFloat(cs.rowGap), colGap: gap, vw: innerWidth, page: document.documentElement.clientWidth, columns: cols.length - 2, headerPad };
  });
  if (!g) throw new Error('no Fluid Engine section on that page');
  console.log(`grid at ${g.vw}px: content ${g.left}px from the left, ${g.width}px wide, ${g.columns} columns; rows ${g.row}px + ${g.rowGap}px gap`);
  if (write) {
    const file = path.join(CLIENTS, id, 'foundation-status.json');
    const st = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    st.grid = { ...g, measuredOn: url, measuredAt: new Date().toISOString(), readOnly: true };
    fs.writeFileSync(file, JSON.stringify(st, null, 1));
    console.log(`written: ${file}`);
  }
} finally {
  await t.close();
  await b.close().catch(() => {});
}
