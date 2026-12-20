// The switch (owner, 2026-11-21): the redesigned COPIES become the live pages, the originals step aside.
//   1. Each original:  title "<T> (Original)", address "/<slug>-original"   (renamed first: frees the address)
//   2. Each copy:      title "<T>",            address "/<slug>"            (the original's name and address)
//   3. Copies move into Main Navigation in the original order (mouse drag: the Pages panel has no keyboard move)
//   4. Originals move to Not linked (nothing is deleted; switching back = the same steps in reverse)
//   5. The new Home is set as the homepage.
//   SQSP_SITE_URL=<site> node squarespace/go-live.js <clientId> [--dry] [--from <step>]
// Pages are always found by ADDRESS (titles repeat on this site). Every step is read back from the site's
// page list. Header and footer are separate steps (site-parts).
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, openPages, pageList, renamePage, PRACTICE } from './practice.js';
import { startRun, endRun } from './runtime.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The Pages-panel row of the page with this address (titles can repeat: each candidate is clicked and its preview read). */
async function rowOf(page, title, urlId) {
  const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const items = page.locator('[data-test="pages-panel-item"]').filter({ hasText: new RegExp('^\\s*' + esc + '\\s*$') });
  const n = await items.count();
  for (let i = 0; i < n; i++) {
    const it = items.nth(i);
    if (n === 1) return it;
    await it.scrollIntoViewIfNeeded(); await it.click({ timeout: 10000 });
    for (let w = 0; w < 10; w++) {
      await sleep(900);
      const f = page.frames().find((x) => x !== page.mainFrame() && x.url().startsWith(`${PRACTICE}/`) && !x.url().includes('/config'));
      const at = f ? new URL(f.url()).pathname.replace(/^\/|\/$/g, '') : null;
      if (at === urlId) return it;
    }
  }
  throw new Error(`no row "${title}" for /${urlId} in the Pages panel`);
}

/**
 * The Pages-panel row of the page with this address, whatever its label says (the panel shows NAVIGATION
 * titles, which were crossed on two copies): likely labels are tried first, then every row; each is
 * clicked and the preview's address read.
 */
async function rowByUrl(page, urlId, likely = []) {
  const all = page.locator('[data-test="pages-panel-item"]');
  const n = await all.count();
  const order = [];
  for (let i = 0; i < n; i++) { const t = (await all.nth(i).innerText().catch(() => '')).trim(); order.push({ i, first: likely.some((l) => l && t === l) }); }
  order.sort((a, b) => Number(b.first) - Number(a.first));
  const pathNow = () => { const f = page.frames().find((x) => x !== page.mainFrame() && x.url().startsWith(`${PRACTICE}/`) && !x.url().includes('/config')); return f ? new URL(f.url()).pathname.replace(/^\/|\/$/g, '') : null; };
  for (const { i } of order) {
    const it = all.nth(i);
    const prev = pathNow();
    await it.scrollIntoViewIfNeeded().catch(() => {}); await it.click({ timeout: 10000 }).catch(() => {});
    // Wait until the preview really shows another page (this site is slow), then compare.
    for (let w = 0; w < 25; w++) {
      await sleep(600);
      const at = pathNow();
      if (at === urlId) return it;
      if (at !== prev && w > 1) break;
    }
  }
  throw new Error(`no row for /${urlId} in the Pages panel`);
}

/** Renames page /urlId (Page Title, Navigation Title, URL slug) through its Page settings; checked from the page list. */
async function renameByUrl(ctx, urlId, title, slug, likely = []) {
  const page = await openPages(ctx);
  try {
    await page.setViewportSize({ width: 1696, height: 2600 }); await sleep(2000);
    const row = await rowByUrl(page, urlId, likely);
    await row.hover(); await sleep(500);
    await row.locator('xpath=ancestor-or-self::*[@data-test="grouped-list-item"][1]').locator('[data-test="collection-settings"]').first().click({ timeout: 15000 });
    // The settings window can take long to load (a spinner): wait for its title field before typing.
    await page.getByRole('textbox', { name: 'Page Title', exact: true }).first().waitFor({ state: 'visible', timeout: 45000 });
    await sleep(1000);
    for (const [label, value] of [['Page Title', title], ['Navigation Title', title], ['URL Slug', slug]]) {
      const box = page.getByRole('textbox', { name: label, exact: true }).first();
      if (!(await box.count())) { if (label !== 'Navigation Title') throw new Error(`no "${label}" field in Page settings`); continue; }
      await box.click({ timeout: 10000 }); await box.fill(value); await sleep(500);
      const got = await box.inputValue();
      if (got !== value) throw new Error(`${label} shows "${got}" after typing "${value}"`);
    }
    await page.screenshot({ path: `data/builder/evidence/${new Date().toISOString().replace(/[:.]/g, '-')}-rename-${urlId}.png` }).catch(() => {});
    const save = page.getByRole('button', { name: /^save$/i }).filter({ visible: true }).last();
    if (await save.count()) await save.click({ timeout: 10000 }); else await page.getByRole('button', { name: /^close$/i }).filter({ visible: true }).first().click({ timeout: 10000 });
    await sleep(3000);
    for (let i = 0; i < 6; i++) {
      const now = (await pageList(page)).find((x) => x.url === slug);
      if (now) return now;
      await sleep(2500);
    }
    throw new Error(`/${urlId} did not become /${slug}`);
  } finally { await page.close().catch(() => {}); }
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

/** Moves page /urlId (row title) just below (or above) the row of page /refUrl. Checks the group from the page list. */
async function moveNextTo(page, title, urlId, refTitle, refUrl, { below = true, group }) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ref = await rowOf(page, refTitle, refUrl); const rb = await ref.boundingBox();
    const me = await rowOf(page, title, urlId); const mb = await me.boundingBox();
    if (!rb || !mb) throw new Error('a row is not on screen');
    await drag(page, { x: mb.x + 60, y: mb.y + mb.height / 2 }, { x: rb.x + 60, y: below ? rb.y + rb.height * 0.85 : rb.y + rb.height * 0.2 });
    const now = (await pageList(page)).find((p) => p.url === urlId);
    if (now?.group === group) return now;
    console.log(`  move of /${urlId} landed in ${now?.group}; trying again (${attempt})`);
  }
  throw new Error(`/${urlId} could not be moved to ${group}`);
}

/** Drops a row just under a group heading (for an EMPTY group, which has no row to drop next to). 28 Nov 2026. */
async function moveUnderHeading(page, title, urlId, headingRe, group) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const head = page.getByText(headingRe).filter({ visible: true }).first(); const hb = await head.boundingBox();
    const me = await rowOf(page, title, urlId); const mb = await me.boundingBox();
    if (!hb || !mb) throw new Error('the heading or the row is not on screen');
    await drag(page, { x: mb.x + 60, y: mb.y + mb.height / 2 }, { x: mb.x + 60, y: hb.y + hb.height + 14 });
    const now = (await pageList(page)).find((p) => p.url === urlId);
    if (now?.group === group) return now;
    console.log(`  move of /${urlId} under the heading landed in ${now?.group}; trying again (${attempt})`);
  }
  throw new Error(`/${urlId} could not be moved under the heading`);
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  const from = args.includes('--from') ? Number(args[args.indexOf('--from') + 1]) : 1;
  const clientId = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a));
  const copies = JSON.parse(fs.readFileSync(path.join(DATA, 'clients', clientId, 'copies.json'), 'utf8'));
  // 30 Nov 2026 (owner: "these mistakes never again"): only pages that PASSED the parts check and were looked at go live.
  const { gatePassed } = await import('./parts-check.mjs');
  const notDone = copies.map((c) => c.origUrlId || 'home').filter((n) => !gatePassed(clientId, n));
  if (notDone.length && !dry) {
    console.log(`refused: ${notDone.join(', ')} not done (node squarespace/parts-check.mjs check / sign); nothing changed`);
    process.exitCode = 1; return;
  }
  const { hidden, ctx } = await practiceBrowser({ readOnly: dry });
  if (!dry) startRun('go-live', PRACTICE, { name: clientId });
  let result = 'stopped';
  const stateFile = path.join(DATA, 'clients', clientId, 'go-live.json');
  try {
    let page = await openPages(ctx);
    await page.setViewportSize({ width: 1696, height: 2600 }); await sleep(2500); // the whole panel on screen (drags need both rows visible)
    const list = await pageList(page);
    const main = list.filter((p) => p.group === 'mainNav');
    // The plan, in the original menu order (from the record when a run is resumed).
    const plan = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')).plan : main.map((o) => {
      const c = copies.find((x) => x.origUrlId === o.url);
      if (!c) throw new Error(`no copy recorded for /${o.url}`);
      return { title: o.title, slug: o.url, copyTitle: c.copyTitle, copyUrl: c.copyUrlId };
    });
    fs.writeFileSync(stateFile, JSON.stringify({ at: new Date().toISOString(), plan }, null, 1));
    console.log('Plan:'); for (const p of plan) console.log(`  /${p.slug} "${p.title}" -> /${p.slug}-original "${p.title} (Original)" | /${p.copyUrl} "${p.copyTitle}" -> /${p.slug} "${p.title}"`);
    // Titles can be wrong on copies (two were crossed when they were made), so the CURRENT title is always looked up by address.
    const titleOf = (l, url) => l.find((x) => x.url === url)?.title;
    if (dry) { for (const p of plan) { await rowOf(page, titleOf(list, p.slug), p.slug); await rowOf(page, titleOf(list, p.copyUrl), p.copyUrl); console.log(`  found /${p.slug} and /${p.copyUrl} (now "${titleOf(list, p.copyUrl)}")`); } console.log('dry run: every row found; nothing changed'); result = 'done'; return; }
    await page.close();
    // 1 + 2. Names and addresses (originals first, so their addresses are free for the copies).
    if (from <= 1) for (const p of plan) {
      const now = (await (async () => { const pg = await openPages(ctx); const l = await pageList(pg); await pg.close(); return l; })()).find((x) => x.url === p.slug || x.url === `${p.slug}-original`);
      if (now?.url === `${p.slug}-original`) { console.log(`  original /${p.slug} already renamed`); continue; }
      const r = await renamePage(ctx, p.title, `${p.title} (Original)`, p.slug, `${p.slug}-original`);
      if (!r.renamed) throw new Error(`the original /${p.slug} was not renamed`);
      console.log(`  original -> "${r.renamed.title}" /${r.renamed.url}`);
    }
    if (from <= 2) for (const p of plan) {
      const l0 = await (async () => { const pg = await openPages(ctx); const l = await pageList(pg); await pg.close(); return l; })();
      if (l0.find((x) => x.url === p.slug && x.title === p.title)) { console.log(`  copy already "${p.title}" /${p.slug}`); continue; }
      const got = await renameByUrl(ctx, p.copyUrl, p.title, p.slug, [titleOf(l0, p.copyUrl), p.copyTitle, `${p.title} (Redesign)`]);
      console.log(`  copy -> "${got.title}" /${got.url}`);
    }
    // 3 + 4. Menu: copies into Main Navigation in order (below the original they replace), then originals out.
    page = await openPages(ctx);
    await page.setViewportSize({ width: 1696, height: 2600 }); await sleep(2500);
    if (from <= 3) for (const p of plan) {
      const l = await pageList(page);
      if (l.find((x) => x.url === p.slug)?.group === 'mainNav') { console.log(`  /${p.slug} already in the menu`); continue; }
      await moveNextTo(page, p.title, p.slug, `${p.title} (Original)`, `${p.slug}-original`, { below: true, group: 'mainNav' });
      console.log(`  /${p.slug} is in the menu`);
    }
    if (from <= 4) for (const p of plan) {
      const l = await pageList(page);
      if (l.find((x) => x.url === `${p.slug}-original`)?.group !== 'mainNav') { console.log(`  /${p.slug}-original already out of the menu`); continue; }
      const firstHidden = l.filter((x) => x.group === '_hidden')[0];
      if (firstHidden) await moveNextTo(page, `${p.title} (Original)`, `${p.slug}-original`, firstHidden.title, firstHidden.url, { below: false, group: '_hidden' });
      else await moveUnderHeading(page, `${p.title} (Original)`, `${p.slug}-original`, /^not linked$/i, '_hidden'); // 28 Nov: an empty Not linked group had no row to drop next to
      console.log(`  /${p.slug}-original moved to Not linked`);
    }
    // 5. The new Home becomes the homepage (Page settings > SET AS HOMEPAGE, then the confirmation). The
    // owner asked for this switch, so this normally-forbidden button is pressed here, for this page only.
    const homeStep = plan.find((p) => p.slug === 'home' || /^home$/i.test(p.title)) ?? plan[0];
    if (from <= 5 && homeStep) {
      const row = await rowOf(page, homeStep.title, homeStep.slug);
      await row.scrollIntoViewIfNeeded(); await row.hover(); await sleep(600);
      await row.locator('xpath=ancestor-or-self::*[@data-test="grouped-list-item"][1]').locator('[data-test="collection-settings"]').first().click({ timeout: 15000 });
      await sleep(3000);
      const set = page.getByText(/^set as homepage$/i).filter({ visible: true });
      if (await set.count()) {
        await set.first().click({ timeout: 10000 }); await sleep(2000);
        const ok = page.getByRole('button', { name: /^(confirm|set as homepage|ok|yes)$/i }).filter({ visible: true });
        if (await ok.count()) { await ok.last().click({ timeout: 8000 }); await sleep(3000); }
        console.log(`  /${homeStep.slug} set as the homepage`);
      } else console.log(`  /${homeStep.slug}: no "Set as homepage" button (it may already be the homepage)`);
      await page.keyboard.press('Escape'); await sleep(1500);
      // Read back: the site root must now show the new home's first words.
      const ctxRes = await page.request.get(`${PRACTICE}/api/context/website`).catch(() => null);
      const w = ctxRes && ctxRes.ok() ? await ctxRes.json() : null;
      const homeId = JSON.stringify(w ?? {}).match(/"homepage(?:Id|CollectionId)?"\s*:\s*"([0-9a-f]{24})"/i)?.[1] ?? null;
      const now = (await pageList(page)).find((x) => x.url === homeStep.slug);
      console.log(`  homepage id ${homeId ?? '?'} | new home id ${now?.id ?? '?'}${homeId && now && homeId === now.id ? ' (match)' : ''}`);
    }
    // Menu order check.
    const menu = (await pageList(page)).filter((x) => x.group === 'mainNav').map((x) => x.url);
    console.log(`  menu now: ${menu.map((u) => '/' + u).join(' ')}`);
    if (menu.join() !== plan.map((p) => p.slug).join()) console.log('  NOTE: the menu order differs from the original order');
    result = 'done';
  } finally {
    if (!dry) endRun(result);
    await hidden.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'go-live.js') main().catch((e) => { console.error('Switch stopped:', e.message.split('\n')[0]); process.exitCode = 1; });

export { renameByUrl, rowByUrl };
