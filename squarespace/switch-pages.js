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
async function moveNextTo(page, title, urlId, refTitle, refUrl, { below = true, group, at = null }) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ref = await rowOf(page, refTitle, refUrl); const rb = await ref.boundingBox();
    const me = await rowOf(page, title, urlId); const mb = await me.boundingBox();
    if (!rb || !mb) throw new Error('a row is not on screen');
    await drag(page, { x: mb.x + 60, y: mb.y + mb.height / 2 }, { x: rb.x + 60, y: rb.y + rb.height * (at ?? (below ? 0.85 : 0.2)) });
    const now = (await pageList(page)).find((p) => p.url === urlId);
    if (now?.group === group) return now;
    console.log(`  move of /${urlId} landed in ${now?.group}; trying again (${attempt})`);
  }
  throw new Error(`/${urlId} could not be moved to ${group}`);
}


// ---------------------------------------------------------------------------------------------------------
// SWITCH FOR A NEW SITE (24 Nov): the tool's pages ("New X" at /new-x, in Not linked) become the site's pages.
//   1. The template's own pages that hold a final address (e.g. its "Home" at /home) step aside:
//      title "<T> (template)", address "/<slug>-template"; they go to Not linked (nothing is deleted).
//   2. Each new page: title and address from the plan ("About", /about).
//   3. Main Navigation = the design's menu, in its order; the other pages stay in Not linked.
//   4. The plan's home page becomes the homepage.
//   SQSP_SITE_URL=<site> node squarespace/switch-pages.js <clientId> [--dry] [--from <step>]
// Every step is read back from the site's page list; pages are always found by ADDRESS.
async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  const from = args.includes('--from') ? Number(args[args.indexOf('--from') + 1]) : 1;
  const clientId = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a));
  const C = path.join(DATA, 'clients', clientId);
  const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(C, f), 'utf8')); } catch { return d; } };
  const build = readJ('build.json', {});
  const plan = readJ('design.json', {}).plan ?? {};
  const menu0 = readJ('menu.json', null); // [{ page, title }] in menu order
  // OWNER-MANAGED PAGES (owner, 9 Dec 2026: "the tool must NEVER save to, re-measure or change /services"): left out
  const managed = new Set(Object.keys((await import('./hard-rules.mjs')).ownerManagedPages()[clientId] ?? {}));
  // the pages build-from-layout built (design/layout/<page>.built.json): they sit at /<page> (or /<page>-new-build)
  const LD = path.join(C, 'design', 'layout');
  const built = (fs.existsSync(LD) ? fs.readdirSync(LD) : []).filter((f) => f.endsWith('.built.json')).map((f) => f.replace(/\.built\.json$/, ''))
    .filter((n) => { try { return JSON.parse(fs.readFileSync(path.join(LD, `${n}.built.json`), 'utf8')).madeBy === 'build-from-layout'; } catch { return false; } });
  // W6 hard rule (owner, 5 Dec 2026): switch / publish pages only with his OK = his board comment "OK PUBLISH <what>"
  if (!dry) { const why = (await import('./hard-rules.mjs')).publishRefusal(clientId); if (why) throw new Error(why); }
  // THE STANDING REHEARSAL (owner, Phase 5 item 19, 11 Dec 2026): a client publish only after build -> footer -> menu ->
  // publish -> delivery --dry passed on the practice site with this tool code (scripts/rehearsal.mjs)
  if (!dry) { const why = (await import('../scripts/rehearsal.mjs')).rehearsalRefusal(clientId); if (why) throw new Error(why); }
  const { hidden, ctx } = await practiceBrowser({ readOnly: dry });
  if (!dry) startRun('switch-pages', PRACTICE, { name: clientId });
  let result = 'stopped';
  const listNow = async () => { const pg = await openPages(ctx); const l = await pageList(pg); await pg.close(); return l; };
  let pages = []; let menu = [];
  try {
    const list = await listNow();
    // THE INPUTS MADE WHOLE (owner 9 Dec 2026: "create what's missing: the menu file, Contact in the site plan, and drop
    // the build record's old pages deleted on 7 Dec"; page-rules.mjs switchInputs): written with a copy of each old file
    const PR = await import('./page-rules.mjs');
    const header = (() => { try { return JSON.parse(fs.readFileSync(path.join(LD, 'site.json'), 'utf8')).header ?? null; } catch { return null; } })();
    const fix = PR.switchInputs({ plan, build, menu: menu0, built, sitePages: list, managed, header });
    // a DRY run writes nothing (Phase 5 rehearsal, 11 Dec 2026: it wrote design.json / build.json / menu.json)
    if (fix.changes.length && dry) { console.log('Inputs a real run would make whole (nothing written now):'); for (const x of fix.changes) console.log(`  ${x}`); }
    if (fix.changes.length && !dry) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      for (const f of ['design.json', 'build.json', 'menu.json']) if (fs.existsSync(path.join(C, f))) fs.copyFileSync(path.join(C, f), path.join(C, `${f}.before-switch-${stamp}`));
      const dj = readJ('design.json', {}); fs.writeFileSync(path.join(C, 'design.json'), `${JSON.stringify({ ...dj, plan: fix.plan }, null, 1)}\n`);
      fs.writeFileSync(path.join(C, 'build.json'), `${JSON.stringify(fix.build, null, 1)}\n`);
      fs.writeFileSync(path.join(C, 'menu.json'), `${JSON.stringify(fix.menu, null, 1)}\n`);
      console.log('Inputs made whole (old files kept as *.before-switch-*):'); for (const x of fix.changes) console.log(`  ${x}`);
    }
    // Every planned page: its built address now and its final title/address (page-rules.mjs switchPlan)
    const sp = PR.switchPlan({ plan: fix.plan, build: fix.build, menu: fix.menu, built, managed });
    ({ pages, menu } = sp);
    for (const n of sp.notes) console.log(`  ${n}`);
    // 30 Nov 2026 (owner: "these mistakes never again"): only pages that PASSED the parts check and were looked at go live.
    // (9 Dec 2026, owner: "Stacy publishes everything now as it is; faults are fixed later": a page with his board comment
    // "OK FAULTS <page>" goes live with its faults left)
    const { gatePassed } = await import('./parts-check.mjs');
    const { faultsOk } = await import('./approvals.mjs');
    const asIs = (p) => { const c = faultsOk(clientId, p.name); if (c) console.log(`  /${p.name}: AS IS (the owner's comment ${c.id ?? '?'}): goes live with its faults left`); return !!c; };
    const notDone = pages.filter((p) => !gatePassed(clientId, p.name) && !asIs(p));
    if (notDone.length) {
      const why = `${notDone.map((p) => p.name).join(', ')} not done (node squarespace/parts-check.mjs check / sign, or the owner's "OK FAULTS <page>")`;
      if (!dry) throw new Error(`refused: ${why}; nothing changed`);
      console.log(`  (a real switch would refuse: ${why})`);
    }
    const titleOf = (l, url) => l.find((x) => x.url === url)?.title;
    const blockers = list.filter((x) => pages.some((p) => p.slug === x.url && p.now !== x.url));
    console.log('Plan:');
    for (const b of blockers) console.log(`  template page "${b.title}" /${b.url} -> "${b.title} (template)" /${b.url}-template, Not linked`);
    for (const p of pages) console.log(`  "${titleOf(list, p.now) ?? '?'}" /${p.now} -> "${p.title}" /${p.slug}${menu.some((m) => m.page === p.name) ? ' (menu)' : ''}`);
    if (dry) { result = 'done'; return; }
    // 1. Template pages out of the way (their addresses are needed).
    if (from <= 1) for (const b of blockers) {
      const r = await renamePage(ctx, b.title, `${b.title} (template)`, b.url, `${b.url}-template`);
      if (!r.renamed) throw new Error(`the template page /${b.url} was not renamed`);
      console.log(`  template -> "${r.renamed.title}" /${r.renamed.url}`);
    }
    // 2. New pages: final titles and addresses.
    if (from <= 2) for (const p of pages) {
      const l0 = await listNow();
      if (l0.find((x) => x.url === p.slug && x.title === p.title)) { console.log(`  already "${p.title}" /${p.slug}`); continue; }
      const got = await renameByUrl(ctx, p.now, p.title, p.slug, [titleOf(l0, p.now), `New ${p.title}`]);
      console.log(`  "${got.title}" /${got.url}`);
      // The build record follows (every later step finds the page by this address); the old one is kept.
      const bf = path.join(C, 'build.json'); const bj = JSON.parse(fs.readFileSync(bf, 'utf8'));
      bj.pages[p.name] = { ...bj.pages[p.name], urlId: got.url, oldUrlId: p.now };
      fs.writeFileSync(bf, JSON.stringify(bj, null, 1));
    }
    // 3. Menu in the design's order; template pages to Not linked.
    let page = await openPages(ctx);
    await page.setViewportSize({ width: 1696, height: 2600 }); await sleep(2500);
    if (from <= 3) {
      // a) every menu page INTO Main Navigation (anywhere); b) the ORDER, made from the end, each move checked
      // (9 Dec 2026, Stacy: every "drop below" landed ABOVE its row and the menu came out reversed)
      const want = [];
      for (const m of menu) {
        const p = pages.find((q) => q.name === m.page);
        // (an owner-managed page, or one not built: it stays where it is)
        if (!p) { console.log(`  /${m.page}: left where it is (${managed.has(m.page) ? 'owner-managed' : 'no build record'})`); continue; }
        want.push(p);
        const l = await pageList(page);
        if (l.find((x) => x.url === p.slug)?.group === 'mainNav') { console.log(`  /${p.slug} already in the menu`); continue; }
        const ref = l.filter((x) => x.group === 'mainNav')[0];
        if (!ref) throw new Error('Main Navigation is empty: nothing to place the first page next to');
        await moveNextTo(page, p.title, p.slug, ref.title, ref.url, { below: true, group: 'mainNav' });
        console.log(`  /${p.slug} in the menu`);
      }
      const navNow = async () => (await pageList(page)).filter((x) => x.group === 'mainNav').map((x) => x.url);
      const { menuOrderMoves } = await import('./page-rules.mjs');
      const urls = want.map((p) => p.slug);
      for (const mv of menuOrderMoves(await navNow(), urls)) {
        const me = want.find((p) => p.slug === mv.url); const ref = want.find((p) => p.slug === mv.above);
        let ok = false;
        for (const y of [0.2, 0.05, 0.5, 0.85]) { // the drop point on the row below: the first that lands right
          const l = await pageList(page); const rr = l.find((x) => x.url === ref.slug); const mr = l.find((x) => x.url === me.slug);
          await moveNextTo(page, mr?.title ?? me.title, me.slug, rr?.title ?? ref.title, ref.slug, { below: false, at: y, group: 'mainNav' });
          const n = (await navNow()).filter((u) => urls.includes(u));
          if (n.indexOf(me.slug) + 1 === n.indexOf(ref.slug)) { ok = true; break; }
          console.log(`  /${me.slug} did not land just above /${ref.slug} (drop at ${y} of the row); trying another point`);
        }
        if (!ok) throw new Error(`/${me.slug} could not be placed just above /${ref.slug} in the menu`);
        console.log(`  /${me.slug} just above /${ref.slug}`);
      }
      const got = (await navNow()).filter((u) => urls.includes(u));
      if (got.join() !== urls.join()) throw new Error(`the menu order is ${got.join(', ')}, wanted ${urls.join(', ')}`);
      console.log(`  menu order checked: ${got.join(', ')}`);
      for (const x of (await pageList(page)).filter((q) => q.group === 'mainNav' && !managed.has(q.url) && !menu.some((m) => m.page === q.url || pages.find((p) => p.name === m.page)?.slug === q.url))) {
        const firstHidden = (await pageList(page)).filter((q) => q.group === '_hidden')[0];
        await moveNextTo(page, x.title, x.url, firstHidden.title, firstHidden.url, { below: false, group: '_hidden' });
        console.log(`  /${x.url} moved to Not linked`);
      }
    }
    // 4. Homepage (the owner asked for this switch, so the button is pressed here, for this page only).
    const home = pages.find((p) => p.name === 'home');
    if (from <= 4 && home) {
      const row = await rowOf(page, home.title, home.slug);
      await row.scrollIntoViewIfNeeded(); await row.hover(); await sleep(600);
      await row.locator('xpath=ancestor-or-self::*[@data-test="grouped-list-item"][1]').locator('[data-test="collection-settings"]').first().click({ timeout: 15000 });
      await sleep(3000);
      const set = page.getByText(/^set as homepage$/i).filter({ visible: true });
      if (await set.count()) {
        await set.first().click({ timeout: 10000 }); await sleep(2000);
        const ok = page.getByRole('button', { name: /^(confirm|set as homepage|ok|yes)$/i }).filter({ visible: true });
        if (await ok.count()) { await ok.last().click({ timeout: 8000 }); await sleep(3000); }
        console.log(`  /${home.slug} set as the homepage`);
      } else console.log(`  /${home.slug}: no "Set as homepage" button (it may already be the homepage)`);
      await page.keyboard.press('Escape'); await sleep(1500);
    }
    const final = await pageList(page);
    console.log('Menu now:', final.filter((x) => x.group === 'mainNav').map((x) => `${x.title} /${x.url}`).join(' | '));
    console.log('Not linked:', final.filter((x) => x.group === '_hidden').map((x) => `${x.title} /${x.url}`).join(' | '));
    result = 'done';
  } finally {
    if (!dry) endRun(result);
    await hidden.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'switch-pages.js') main().catch((e) => { console.error('Switch stopped:', e.message.split('\n')[0]); process.exitCode = 1; });
