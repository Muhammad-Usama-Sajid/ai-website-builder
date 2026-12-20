// Learns the Squarespace editor on the practice site only (config.json squarespace.practiceSite).
// Every step is: do one thing, map what appeared, take a screenshot. Writes are allowed only to
// the practice site; any write to another site is blocked at the network level.
//
//   node squarespace/practice.js explore-add-page   click "add page" in Not Linked, map the menu, then Escape (creates nothing)
//
// Output: data/editor-map/practice-<step>.json and .jpg
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { DATA, readJson } from '../server/util.js';
import { connectBrowser, toolCookies } from './browser.js';
import { writesAllowed, siteBusy, withSaveLock } from './runtime.js';

const CONFIG = readJson(path.join(DATA, '..', 'config.json'), {});
// The site this process works on: the practice site, or (SQSP_SITE_URL, set by the design builder)
// a site the owner chose on the card: one the tool created for it, or the URL the owner gave. Any other
// site is refused, so a client site can never be edited by mistake.
function targetSite() {
  const fromEnv = String(process.env.SQSP_SITE_URL ?? '').replace(/\/+$/, '');
  if (!fromEnv) return CONFIG.squarespace?.practiceSite?.url;
  // the practice site named in SQSP_SITE_URL is the practice site (8 Dec 2026: the empty-shell Blank page step was
  // refused on it, while the save step needs SQSP_SITE_URL to name it)
  if (fromEnv === String(CONFIG.squarespace?.practiceSite?.url ?? '').replace(/\/+$/, '')) return fromEnv;
  const allowed = readJson(path.join(DATA, 'builder', 'own-sites.json'), []).map((s) => String(s.url).replace(/\/+$/, ''));
  if (!allowed.includes(fromEnv) && !registerCardSite(fromEnv)) throw new Error(`refused: ${fromEnv} is not a site the owner chose for a card (data/builder/own-sites.json, or a card's site field)`);
  return fromEnv;
}
/** A site written in a card's SITE FIELD (job.build.siteUrl) is a site the owner chose for that card: it is added to
 *  own-sites.json the same way build-card.js adds it, so the steps BEFORE the build (measure-site-grid, exact-place,
 *  exact-phone) work too (29 Nov 2026: they were refused on a new card because only the build added the site).
 *  Only the site field counts here, never an address found in the card's text. */
export function registerCardSite(url, dataDir = DATA) {
  const want = String(url).replace(/\/+$/, '');
  const dir = path.join(dataDir, 'clients');
  let ids = []; try { ids = fs.readdirSync(dir); } catch { return false; }
  for (const id of ids) {
    const job = readJson(path.join(dir, id, 'job.json'), null);
    const field = String(job?.build?.siteUrl ?? '').trim().match(/https?:\/\/[^\s"'<>]+/i)?.[0];
    if (!field) continue;
    let origin; try { origin = new URL(field).origin; } catch { continue; }
    if (origin !== want) continue;
    const f = path.join(dataDir, 'builder', 'own-sites.json');
    const list = readJson(f, []);
    if (!list.some((s) => String(s.url).replace(/\/+$/, '') === want)) {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, JSON.stringify([...list, { url: want, title: job.brief?.businessName ?? id, clientId: id, kind: 'card-url', addedAt: new Date().toISOString(), by: 'practice.js (card site field)' }], null, 1));
    }
    return true;
  }
  return false;
}
export const PRACTICE = targetSite();
const OUT = path.join(DATA, 'editor-map');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs in the page: the visible controls. */
function controls() {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  return [...document.querySelectorAll('button, a[href], [role="button"], [role="menuitem"], [role="option"], [role="tab"], [role="dialog"], input, select, textarea, [data-test], [data-testid]')]
    .filter(vis)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        label: el.getAttribute('aria-label') || el.getAttribute('title') || null,
        test: el.getAttribute('data-test') || el.getAttribute('data-testid') || null,
        role: el.getAttribute('role'),
        box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      };
    })
    .filter((c) => c.text || c.label || c.test)
    .slice(0, 500);
}

/** A hidden browser signed in like the Site Builder browser, allowed to write to the practice site only. */
export async function practiceBrowser({ readOnly = false } = {}) {
  if (!PRACTICE) throw new Error('No practice site in config.json (squarespace.practiceSite.url)');
  // SHARED MODE (SQSP_SHARED_CDP): several workers use tabs of ONE shared Chrome (one sign-in session, so
  // Squarespace accepts all their saves); saves go one at a time through the cross-process save lock.
  // Each worker sees and closes only its OWN tabs; the shared browser is never closed by a worker.
  if (process.env.SQSP_SHARED_CDP) {
    // Connecting attaches to EVERY open tab of the shared browser; with many tabs under load this took longer than
    // Playwright's 30s default and whole check runs crashed ("0 of 1 blocks", 25 Nov). Longer wait + 3 tries.
    let browser = null; let lastErr = null;
    for (let t = 1; t <= 3 && !browser; t++) {
      browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP, { timeout: 120000 }).catch((e) => { lastErr = e; return null; });
      if (!browser && t < 3) { console.log(`  (shared browser connection try ${t} failed: ${String(lastErr?.message ?? '').split('\n')[0]}; trying again)`); await new Promise((r) => setTimeout(r, 15000)); }
    }
    if (!browser) throw lastErr;
    const base = browser.contexts()[0];
    const mine = new Set();
    // Init scripts (e.g. the footer mode) go on THIS worker's tabs only: on the shared context they would run
    // in every other build's tabs too (a context's init scripts cannot be removed again).
    const inits = [];
    const ctx = new Proxy(base, { get(t, k) {
      if (k === 'newPage') return async () => { const p = await t.newPage(); mine.add(p); p.on('close', () => mine.delete(p)); for (const s of inits) await p.addInitScript(s); await p.setViewportSize({ width: 1696, height: 1000 }); guardSelectAll(p); return p; };
      if (k === 'addInitScript') return async (s) => { inits.push(s); for (const p of mine) if (!p.isClosed()) await p.addInitScript(s); };
      if (k === 'pages') return () => [...mine].filter((p) => !p.isClosed());
      const v = t[k]; return typeof v === 'function' ? v.bind(t) : v;
    } });
    // close(): this worker's tabs, then DISCONNECT (else the open connection keeps the process alive forever).
    const hidden = { close: async () => { for (const p of mine) await p.close().catch(() => {}); await browser.close().catch(() => {}); }, contexts: () => [ctx], newContext: async () => ctx };
    return { hidden, ctx };
  }
  // One editor session per site at a time: another session (even one that only reads) makes the
  // running build's saves fail with "Couldn't Save Information". The parallel tab runner shares ONE
  // browser, so its pages never open a second session.
  const busy = siteBusy(PRACTICE);
  if (busy) throw new Error(`refused: a build (${busy.kind}, started ${busy.at}) is working on ${new URL(PRACTICE).hostname}; opening its editor now would break that build's saves. Wait until it ends.`);
  const practiceHost = new URL(PRACTICE).hostname;
  // The sign-in cookies, read straight from the tool browser (fast even with many tabs open);
  // the older way (attach to the browser) only if that fails.
  let cookies;
  try { cookies = await toolCookies(); } catch {
    const { browser, context } = await connectBrowser();
    cookies = await context.cookies();
    await browser.close();
  }
  // Hidden by default: nothing on the owner's screen can disturb it (minimising a real window stops
  // Chrome drawing, and the builder drags with the mouse). Watch it at http://127.0.0.1:4317/live.
  // SHOW=1 opens a real window instead.
  const show = process.env.SHOW === '1';
  const hidden = await chromium.launch({ channel: 'chrome', headless: !show, slowMo: show ? 60 : 0, args: show ? ['--window-size=1720,1080', '--window-position=0,0'] : [] });
  const ctx = await hidden.newContext({ viewport: { width: 1696, height: 1000 } });
  await ctx.addCookies(cookies);
  await ctx.route('**/*', (route) => {
    const req = route.request();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return route.continue();
    const host = new URL(req.url()).hostname;
    // Writes: only to the practice site itself (and Squarespace's own logging/sign-in endpoints).
    // Read-only mode (for inspecting the owner's real pages in the editor): no save of any kind gets out.
    // POSTs that only READ (the editor loads each block's editing context with one); never a save.
    const readsOnly = /\/api\/1\/website-component\/context(\?|$)/.test(req.url()) || /^tracing\.squarespace\.com$/.test(host);
    if (readOnly && !readsOnly && /squarespace.com$/.test(host) && !/^(events|northfield-events)./.test(host) && !/log|metric|track|analytics|beacon|census|insights|pixel|auth|login|oauth|token|session/i.test(req.url())) {
      if (process.env.SHOW_BLOCKED === '1') console.log(`Read-only blocked: ${req.method()} ${req.url().slice(0, 140)}`);
      return route.abort();
    }
    if (host === practiceHost || writesAllowed(host)) return route.continue();
    if (/^(events|northfield-events)\.squarespace\.com$/.test(host)) return route.continue(); // usage logging only
    if (/squarespace\.com$/.test(host) && host !== practiceHost && /\/api\//.test(req.url()) && !/log|metric|track|analytics|beacon|census|insights|pixel|auth|login|oauth|token|session/i.test(req.url())) {
      console.log(`Blocked a write to another site: ${req.method()} ${req.url().slice(0, 120)}`);
      return route.abort();
    }
    return route.continue();
  });
  if (!show) startLiveView(hidden, ctx);
  for (const p of ctx.pages()) guardSelectAll(p);
  ctx.on('page', guardSelectAll);
  return { hidden, ctx };
}

/**
 * Ctrl+A guard. In the Fluid Engine editor Ctrl+A selects EVERY block of the section (Squarespace
 * keyboard shortcuts), and the Delete that usually follows would remove them all. So Ctrl+A is only
 * sent when the cursor is inside a text field, text editor or code editor; otherwise it throws.
 */
export function guardSelectAll(page) {
  if (!page || page.__selectAllGuard) return;
  page.__selectAllGuard = true;
  const press = page.keyboard.press.bind(page.keyboard);
  const isField = () => {
    const el = document.activeElement;
    if (!el || el === document.body) return { field: false, frame: false };
    if (el.tagName === 'IFRAME') return { field: false, frame: true };
    const field = !!(el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.closest('.cm-content, [contenteditable="true"], [data-test="rte-input"]'));
    return { field, frame: false };
  };
  page.keyboard.press = async (key, opts) => {
    if (/^(Control|Meta)\+a$/i.test(key)) {
      let r = await page.mainFrame().evaluate(isField).catch(() => ({ field: false, frame: false }));
      if (r.frame) r = await (previewOf(page) ?? page.mainFrame()).evaluate(isField).catch(() => ({ field: false }));
      if (!r.field) throw new Error('Ctrl+A refused: the cursor is not inside a text or code field (in the editor Ctrl+A selects every block of the section, and Delete would remove them all)');
    }
    return press(key, opts);
  };
}

/**
 * Live view: every 2 seconds, a picture of what the hidden browser shows and the latest progress
 * lines go to data/editor-map/live.jpg and live.json, which http://127.0.0.1:4317/live displays.
 */
function startLiveView(browser, ctx) {
  const dir = OUT;
  fs.mkdirSync(dir, { recursive: true });
  const statusFile = path.join(dir, 'live.json');
  const lines = [];
  let hasFrame = false;
  const write = (running) => fs.writeFileSync(statusFile, JSON.stringify({ running, updatedAt: new Date().toISOString(), hasFrame, lines: lines.slice(-60) }));
  const original = console.log;
  console.log = (...args) => {
    original(...args);
    const text = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    if (!/^Blocked a write/.test(text)) { lines.push(`${new Date().toTimeString().slice(0, 8)}  ${text}`); write(true); }
  };
  // EVERY open tab gets its own picture, one tab per tick in turn (owner, 2026-11-24: "I want to see all
  // pages currently in progress"): live-tab-<n>.jpg plus live-tabs.json, shown side by side by
  // data/editor-map/live-all.html. live.jpg stays the newest tab, for the board's /live page.
  let busy = false;
  let turn = 0;
  const tabsFile = path.join(dir, 'live-tabs.json');
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const open = ctx.pages().filter((p) => !p.isClosed());
      if (open.length) {
        const i = turn % open.length; turn++;
        const page = open[i];
        await page.screenshot({ path: path.join(dir, `live-tab-${i + 1}.jpg`), type: 'jpeg', quality: 45, timeout: 5000 });
        if (i === open.length - 1) fs.copyFileSync(path.join(dir, `live-tab-${i + 1}.jpg`), path.join(dir, 'live.jpg'));
        let tabs = [];
        try { tabs = JSON.parse(fs.readFileSync(tabsFile, 'utf8')).tabs ?? []; } catch { /* first picture */ }
        tabs = tabs.slice(0, open.length);
        tabs[i] = { n: i + 1, url: page.url(), at: new Date().toISOString() };
        fs.writeFileSync(tabsFile, JSON.stringify({ count: open.length, updatedAt: new Date().toISOString(), tabs }));
        hasFrame = true; write(true);
      }
    } catch { /* the page was busy or closing; try again next time */ }
    busy = false;
  }, 1500);
  const close = browser.close.bind(browser);
  browser.close = async () => { clearInterval(timer); console.log = original; lines.push(`${new Date().toTimeString().slice(0, 8)}  Finished.`); write(false); return close(); };
  lines.push(`${new Date().toTimeString().slice(0, 8)}  Started.`);
  write(true);
}

async function snapshot(page, name) {
  fs.mkdirSync(OUT, { recursive: true });
  const map = { url: page.url(), at: new Date().toISOString(), controls: await page.evaluate(controls) };
  fs.writeFileSync(path.join(OUT, `practice-${name}.json`), JSON.stringify(map, null, 1));
  await page.screenshot({ path: path.join(OUT, `practice-${name}.jpg`), type: 'jpeg', quality: 60, animations: 'disabled' });
  return map;
}

async function exploreAddPage() {
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await ctx.newPage();
    await page.goto(`${PRACTICE}/config/pages`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('[data-test="pages-panel"]', { timeout: 60000 });
    await sleep(4000);
    if (new URL(page.url()).hostname !== new URL(PRACTICE).hostname) throw new Error(`Not on the practice site: ${page.url()}`);
    const before = await snapshot(page, 'pages-before');
    console.log(`Before: ${before.controls.length} controls.`);
    const add = page.getByRole('button', { name: 'Add a new page to the "Not Linked" navigation group' });
    await add.hover();
    await add.click({ timeout: 15000 });
    await sleep(6000);
    const after = await snapshot(page, 'add-page-menu');
    const known = new Set(before.controls.map((c) => `${c.text}|${c.label}|${c.test}`));
    const appeared = after.controls.filter((c) => !known.has(`${c.text}|${c.label}|${c.test}`));
    console.log(`After clicking "add page" in Not Linked, ${appeared.length} new controls appeared:`);
    for (const c of appeared.slice(0, 60)) console.log(`  ${c.tag} | ${c.text} | ${c.label ?? ''} | ${c.test ?? ''} | ${c.role ?? ''}`);
    await page.keyboard.press('Escape');
    await sleep(1500);
    await snapshot(page, 'after-escape');
  } finally {
    await hidden.close();
  }
}

/** Opens the practice site's pages panel, ready for the next step. */
export async function openPages(ctx) {
  // Squarespace is sometimes very slow: up to 3 tries, each in a fresh tab, before giving up.
  let page;
  for (let attempt = 1; attempt <= 3; attempt++) {
    page = await ctx.newPage();
    try {
      await page.goto(`${PRACTICE}/config/pages`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.waitForSelector('[data-test="pages-panel"]', { timeout: 90000 });
      break;
    } catch (e) {
      await page.close().catch(() => {});
      if (attempt === 3) throw e;
      await sleep(5000);
    }
  }
  await sleep(4000);
  if (new URL(page.url()).hostname !== new URL(PRACTICE).hostname) throw new Error(`Not on the practice site: ${page.url()}`);
  return page;
}

/** Diff of controls between two snapshots, printed. */
function printNew(before, after, title) {
  const known = new Set(before.controls.map((c) => `${c.text}|${c.label}|${c.test}`));
  const appeared = after.controls.filter((c) => !known.has(`${c.text}|${c.label}|${c.test}`));
  console.log(`${title}: ${appeared.length} new controls`);
  for (const c of appeared.slice(0, 60)) console.log(`  ${c.tag} | ${c.text} | ${c.label ?? ''} | ${c.test ?? ''} | ${c.role ?? ''}`);
}

async function exploreAddBlank() {
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await openPages(ctx);
    await page.getByRole('button', { name: 'Add a new page to the "Not Linked" navigation group' }).click({ timeout: 15000 });
    await page.waitForSelector('[data-test="catalog-dialog"]', { timeout: 20000 });
    await sleep(2000);
    const before = await snapshot(page, 'catalog');
    await page.locator('[data-test="add-blank-options-button"]').click({ timeout: 15000 });
    await sleep(5000);
    const after = await snapshot(page, 'add-blank');
    printNew(before, after, 'After "Add Blank"');
    await page.keyboard.press('Escape');
    await sleep(1500);
  } finally {
    await hidden.close();
  }
}

/** The practice site's page list, from the editor's own data (to check that an action worked). */
export async function pageList(page) {
  const res = await page.request.get(`${PRACTICE}/api/context/website`, { timeout: 45000 });
  if (!res.ok()) throw new Error(`could not read the page list (HTTP ${res.status()})`);
  const w = await res.json();
  return (w.siteLayout ?? []).flatMap((l) => (l.links ?? []).flatMap(function all(x) { return [{ group: l.identifier, title: x.title ?? x.collectionTitle, url: x.urlId ?? x.fullUrl ?? null, id: x.collectionId ?? x.id ?? null }, ...(x.children ?? []).flatMap(all)]; }));
}

/** The list of pages the tool itself made (only these may ever be deleted). */
const OWN_PAGES = path.join(DATA, 'builder', 'own-pages.json');
export function ownPages(file = OWN_PAGES) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; } }
// PER SITE (29 Nov 2026): two sites can both have a "new-home". The list used to be keyed by the address only, so a
// rename on one site (WRK HRD new-home -> zz-old-new-home) moved the entry of the other site's page too, and the
// tool then refused to update a page it had made. Entries carry their site now; old entries without a site are
// only used when no entry of this site exists.
const sameSite = (e, site) => String(e.site ?? '').replace(/\/+$/, '') === String(site ?? '').replace(/\/+$/, '');
/** A tool page got a new address (renamed): keep the own-pages list in step, or deleting it is refused. */
export function renameOwnPage(oldUrl, newUrl, { site = PRACTICE, file = OWN_PAGES } = {}) {
  const list = ownPages(file);
  const e = list.find((p) => p.urlId === oldUrl && sameSite(p, site)) ?? list.find((p) => p.urlId === oldUrl && !p.site);
  if (e && newUrl && oldUrl !== newUrl) { e.urlId = newUrl; e.renamedFrom = oldUrl; if (!e.site && site) e.site = site; fs.writeFileSync(file, JSON.stringify(list, null, 1)); }
}

export function rememberOwnPage(urlId, title, { site = PRACTICE, file = OWN_PAGES } = {}) {
  const list = ownPages(file);
  if (!list.some((p) => p.urlId === urlId && sameSite(p, site))) { list.push({ urlId, title, site, createdAt: new Date().toISOString() }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(list, null, 1)); }
}

/** Creates a blank page in the Not Linked group and names it. Checks the result from the editor's data. */
// the editor's controls for Squarespace's own Blank page (Pages > Not Linked > + > blank options > Blank page)
export const BLANK = { add: 'Add a new page to the "Not Linked" navigation group', dialog: '[data-test="catalog-dialog"]', options: '[data-test="add-blank-options-button"]', blank: '[data-test="blank-page-option"]' };
/** READ-ONLY PROBE (owner 8 Dec 2026, tool consolidation item 11: the Blank page path was only proven on the practice
 *  site): on the site this process works on, opens Not Linked > + > the blank options, checks the "Blank page" option
 *  is there, then closes the dialog WITHOUT choosing it; the page list is read before and after (nothing may be added). */
export async function probeBlankPage(ctx) {
  const page = await openPages(ctx);
  const steps = { add: false, dialog: false, options: false, blank: false, added: 0 };
  try {
    const before = await pageList(page);
    try {
      await page.getByRole('button', { name: BLANK.add }).click({ timeout: 15000 }); steps.add = true;
      await page.waitForSelector(BLANK.dialog, { timeout: 20000 }); steps.dialog = true;
      await page.locator(BLANK.options).click({ timeout: 15000 }); steps.options = true;
      steps.blank = await page.locator(BLANK.blank).first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
      await snapshot(page, 'blank-probe');
    } finally {
      for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape').catch(() => {}); await sleep(800); }
    }
    await sleep(2000);
    const after = await pageList(page);
    steps.added = after.filter((p) => !before.some((b) => b.id === p.id)).length;
    return steps;
  } finally { await page.close().catch(() => {}); }
}
/** A page address from a title: "ZZ Empty Shell" -> "zz-empty-shell" (pure). */
export const slugOf = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** The pages that appeared since `before`, polled every 2 s for at most ms (8 Dec 2026: no fixed long waits). */
export async function waitNewPages(page, before, { ms = 40000, every = 2000, list = pageList } = {}) {
  const t0 = Date.now(); let fresh = [];
  while (Date.now() - t0 < ms) {
    const now = await list(page).catch(() => null);
    fresh = (now ?? []).filter((p) => !before.some((b) => b.id === p.id));
    if (fresh.length) return fresh;
    await sleep(every);
  }
  return fresh;
}
/** The inline title field Squarespace focuses after "Blank page" (an input or editable text), or null after ms. */
export async function titleFieldWait(page, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const f = await page.evaluate(() => { const a = document.activeElement; if (!a || a === document.body) return null; const tag = a.tagName.toLowerCase(); return ['input', 'textarea'].includes(tag) || a.isContentEditable ? { tag, value: a.value ?? a.textContent ?? '' } : null; }).catch(() => null);
    if (f) return f;
    await sleep(500);
  }
  return null;
}
export async function createBlankPage(ctx, name) {
  const page = await openPages(ctx);
  const before = await pageList(page);
  if (before.some((p) => p.title === name)) return { page, created: before.find((p) => p.title === name), existed: true };
  await page.getByRole('button', { name: BLANK.add }).click({ timeout: 15000 });
  await page.waitForSelector(BLANK.dialog, { timeout: 20000 });
  await page.locator(BLANK.options).click({ timeout: 15000 });
  await page.locator(BLANK.blank).click({ timeout: 15000 });
  // 8 Dec 2026 (owner, item 11: "the blank page step left Squarespace's default name and timed out"): after "Blank
  // page" Squarespace shows an inline title field ("New Page", selected) and saves the page only when that name is
  // confirmed. So: wait for that field (at most 15 s), type the name + Enter, THEN find the page in the page list
  // (polled, at most 40 s, never a fixed long wait); a wrong title is fixed through the page data (renamePageData).
  const field = await titleFieldWait(page, 15000);
  if (field) { await page.keyboard.press('Control+A'); await page.keyboard.type(name, { delay: 20 }); await page.keyboard.press('Enter'); }
  await waitNewPages(page, before, { ms: 40000 });
  const after = await snapshot(page, 'blank-page-created');
  let list = await pageList(page);
  const added = list.filter((p) => !before.some((b) => b.id === p.id));
  for (const a of added) rememberOwnPage(a.url, name); // the tool's own page from this moment on
  if (added.length === 1 && added[0].title !== name) {
    const { renamePageData } = await import('./pages-data.mjs');
    const slug = slugOf(name);
    await renamePageData(page, { page: added[0].id ?? added[0].url, title: name, slug }, { site: PRACTICE });
    list = await pageList(page);
    const now = list.find((p) => p.id === added[0].id);
    console.log(`blank page named through the page data: "${added[0].title}" -> "${now?.title}" (/${now?.url})`);
  }
  await snapshot(page, 'blank-page-named');
  return { page, added: list.filter((p) => !before.some((b) => b.id === p.id)), named: list.find((p) => p.title === name) ?? null, controls: after.controls.length };
}

async function createPracticePage() {
  const name = process.argv[3] ?? 'ZZ Practice 1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const r = await createBlankPage(ctx, name);
    if (r.existed) { console.log(`"${name}" already exists:`, JSON.stringify(r.created)); return; }
    console.log('New pages in the editor data:', JSON.stringify(r.added));
    console.log(r.named ? `CHECK OK: "${name}" exists in group ${r.named.group}, address /${r.named.url}` : `CHECK FAILED: no page named "${name}" in the editor data`);
  } finally {
    await hidden.close();
  }
}

/** Renames a page through its Page settings, and checks the result from the editor's data. */
export async function renamePage(ctx, oldTitle, newTitle, id = null, slug = null) {
  const page = await openPages(ctx);
  // Several pages can share a name, so the right one is found by its id: clicking a page in the
  // list opens it, and its id then shows in the address.
  const items = page.locator('[data-test="pages-panel-item"]').filter({ hasText: new RegExp(`^\\s*${oldTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) });
  let item = null;
  for (let i = 0; i < await items.count(); i++) {
    const it = items.nth(i);
    await it.click({ timeout: 10000 });
    // Wait for the preview to show the clicked page (it can take a few seconds).
    let frameUrl = '';
    for (let w = 0; w < 10; w++) {
      await sleep(1000);
      frameUrl = page.frames().find((f) => f !== page.mainFrame() && f.url().startsWith(`${PRACTICE}/`) && !f.url().includes('/config'))?.url() ?? '';
      if (frameUrl && (!id || new URL(frameUrl).pathname.replace(/\/$/, '') === `/${id}`)) break;
    }
    console.log(`  clicked "${oldTitle}" #${i + 1}: address ${page.url()} | preview ${frameUrl}`);
    // The id may be the page's collection id or its address (urlId); either can show here.
    if (!id || page.url().includes(id) || new URL(frameUrl || 'http://x/').pathname.replace(/\/$/, '') === `/${id}`) { item = it; break; }
  }
  if (!item) throw new Error(`no page "${oldTitle}" with id ${id} in the pages panel`);
  console.log('Selected page:', page.url());
  await item.hover();
  await item.locator('xpath=ancestor-or-self::*[@data-test="grouped-list-item"][1]').locator('[data-test="collection-settings"]').first().click({ timeout: 15000 });
  await sleep(4000);
  const map = await snapshot(page, 'page-settings');
  const inputs = map.controls.filter((c) => c.tag === 'input' || c.tag === 'textarea');
  console.log('Fields in Page settings:', inputs.map((c) => `${c.label ?? c.test ?? '?'}="${c.text}"`).join(' | '));
  // The "Page Title" field by its exact name (the Navigation Title field holds the same text).
  const field = page.getByRole('textbox', { name: 'Page Title', exact: true }).first();
  await field.click({ timeout: 10000 });
  await field.fill(newTitle);
  await sleep(800);
  const typed = await field.inputValue();
  if (typed !== newTitle) throw new Error(`the Page Title field shows "${typed}" after typing`);
  // The pages panel and the page list show the Navigation Title, a separate field: set it too.
  const nav = page.getByRole('textbox', { name: 'Navigation Title', exact: true }).first();
  if (await nav.count()) { await nav.click({ timeout: 10000 }); await nav.fill(newTitle); await sleep(800); }
  // The page's address, when asked for (e.g. zz-lumen-about).
  if (slug) {
    const box = page.getByRole('textbox', { name: 'URL Slug', exact: true }).first();
    await box.click({ timeout: 10000 });
    await page.keyboard.press('Control+A');
    await page.keyboard.type(slug.replace(/^\//, ''), { delay: 20 });
    await sleep(800);
  }
  const after = await snapshot(page, 'page-settings-filled');
  // The Save of this Page Settings window (there are other Save buttons on the page).
  const dialog = page.locator('div').filter({ has: page.getByText('Page Settings', { exact: true }) }).filter({ has: page.getByRole('button', { name: /^save$/i }) }).last();
  const save = dialog.getByRole('button', { name: /^save$/i }).first();
  const visibleSaves = await page.getByRole('button', { name: /^save$/i }).evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }));
  console.log('Visible Save buttons at:', JSON.stringify(visibleSaves));
  // The window shows SAVE while a change is unsaved, and CLOSE once it has saved by itself.
  if (await save.isVisible().catch(() => false)) await save.click({ timeout: 10000 });
  else await page.getByRole('button', { name: /^close$/i }).filter({ visible: true }).first().click({ timeout: 10000 });
  await page.getByText('Page Settings', { exact: true }).waitFor({ state: 'hidden', timeout: 20000 }).catch(() => console.log('The settings window did not close.'));
  let renamed = null;
  for (let i = 0; i < 6 && !renamed; i++) {
    await sleep(2500);
    renamed = (await pageList(page)).find((p) => p.title === newTitle) ?? null;
  }
  await snapshot(page, 'page-settings-saved');
  return { renamed, buttons: after.controls.filter((c) => c.tag === 'button').map((c) => c.text || c.label).filter(Boolean).slice(-15) };
}

/** The editor's site preview frame. */
export function previewOf(page) {
  return page.frames().find((f) => f !== page.mainFrame() && f.url().startsWith(`${PRACTICE}/`) && !f.url().includes('/config')) ?? null;
}

/**
 * The editor's DESKTOP size. 2 Dec 2026 (TEST SITE Quillmoor form, "no Add Block button"): a tab opened on the RAW
 * shared-browser context (not practiceBrowser's, which sizes its tabs) took the shared window's size, 762x484; under
 * 768px Squarespace edits the PHONE layout, where the section menu has no "Add Block" (only Edit Section, a greyed
 * View Layouts, move, Remove and the layers button). Every editor tab is now set to this size, whoever opened it.
 */
export const EDITOR_VIEWPORT = { width: 1696, height: 1000 };
export const PHONE_EDITOR_BELOW = 768;

/** Opens one page of the practice site in the editor, found by its address (urlId), not its name. */
export async function openPracticePage(ctx, urlId, attempt = 1) {
  const page = await ctx.newPage();
  await page.setViewportSize(EDITOR_VIEWPORT);
  await page.goto(`${PRACTICE}/config/?frameUrl=${encodeURIComponent(`/${urlId}`)}`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  for (let i = 0; i < (attempt === 1 ? 75 : 120); i++) {
    const f = previewOf(page);
    // The home page's address is "/" (empty once the trailing slash is dropped).
    if (f && new URL(f.url()).pathname.replace(/\/$/, '') === (urlId ? `/${urlId}` : '')) { await f.waitForLoadState('load').catch(() => {}); await sleep(3000); return { page, frame: f }; }
    await sleep(1000);
  }
  // Squarespace is sometimes slow: try once more, more patiently, before giving up.
  await page.close().catch(() => {});
  if (attempt === 1) return openPracticePage(ctx, urlId, 2);
  throw new Error(`the editor did not show /${urlId} (tried twice)`);
}

/** Runs in the preview frame: its visible controls (edit mode adds them inside the page). */
function frameControls() {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  return [...document.querySelectorAll('button, [role="button"], [role="menuitem"], [data-test], [data-testid], [contenteditable="true"]')]
    .filter(vis)
    .map((el) => { const r = el.getBoundingClientRect(); return { tag: el.tagName.toLowerCase(), text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80), label: el.getAttribute('aria-label') || el.getAttribute('title'), test: el.getAttribute('data-test') || el.getAttribute('data-testid'), box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] }; })
    .filter((c) => c.text || c.label || c.test).slice(0, 400);
}

async function exploreEdit() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const { page, frame } = await openPracticePage(ctx, urlId);
    const before = await snapshot(page, 'page-view');
    await page.getByRole('button', { name: /^edit$/i }).first().click({ timeout: 15000 });
    await sleep(6000);
    const after = await snapshot(page, 'page-edit');
    printNew(before, after, 'Editor after pressing Edit');
    const f = previewOf(page) ?? frame;
    const inFrame = await f.evaluate(frameControls);
    fs.writeFileSync(path.join(OUT, 'practice-page-edit-frame.json'), JSON.stringify(inFrame, null, 1));
    console.log(`Inside the page in edit mode: ${inFrame.length} controls`);
    for (const c of inFrame.slice(0, 50)) console.log(`  ${c.tag} | ${c.text} | ${c.label ?? ''} | ${c.test ?? ''} | ${JSON.stringify(c.box)}`);
  } finally {
    await hidden.close(); // nothing was changed, so closing leaves the page as it was
  }
}

/** Leaves edit mode without saving (discarding anything unsaved). */
export async function exitWithoutSaving(page) {
  await page.locator('[data-test="frameToolbarCancel"]').click({ timeout: 10000 }).catch(() => {});
  await sleep(1500);
  const discard = page.getByRole('button', { name: /discard|don.t save|exit without saving/i });
  if (await discard.count()) { await discard.first().click({ timeout: 5000 }).catch(() => {}); await sleep(1500); }
}

export async function enterEdit(ctx, urlId, attempt = 1) {
  const { page } = await openPracticePage(ctx, urlId);
  try {
    await page.getByRole('button', { name: /^edit$/i }).first().click({ timeout: 15000 });
    await page.locator('[data-test="frameToolbarSave"]').waitFor({ timeout: 90000 }); // pages with many code blocks open slowly
  } catch (e) {
    // Squarespace is sometimes slow to switch to edit mode: try once more on a fresh tab.
    await page.close().catch(() => {});
    if (attempt === 1) return enterEdit(ctx, urlId, 2);
    throw e;
  }
  await sleep(3000);
  return page;
}

async function exploreAddSection() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const before = await snapshot(page, 'edit-before-add-section');
    const frame = previewOf(page);
    await frame.getByRole('button', { name: /^add section$/i }).first().click({ timeout: 15000 });
    await sleep(5000);
    const after = await snapshot(page, 'add-section-menu');
    printNew(before, after, 'After ADD SECTION (editor)');
    const inFrame = await previewOf(page).evaluate(frameControls);
    console.log(`Inside the page: ${inFrame.length} controls`);
    for (const c of inFrame.filter((c) => /section|blank|add|layout/i.test(`${c.text} ${c.label} ${c.test}`)).slice(0, 30)) console.log(`  [frame] ${c.tag} | ${c.text} | ${c.label ?? ''} | ${c.test ?? ''}`);
    await page.keyboard.press('Escape');
    await sleep(1000);
    await exitWithoutSaving(page);
  } finally {
    await hidden.close();
  }
}

/**
 * Brings something on the page into view the way a person does: with the mouse wheel over the
 * page (in edit mode Squarespace runs its own scrolling, so scrolling from code does nothing).
 * `measure` runs in the page and returns { top, bottom } of the target, or null.
 */
export async function wheelIntoView(page, measure, arg, findFrame = previewOf) {
  // A wheel that moves NOTHING twice in a row ends the search (25 Nov: a block at the very top of the page, or
  // a frame the wheel does not scroll, cost 25 wheels x 0.5s+ on EVERY grab; the phone stage crawled for 40 min).
  let last = null; let still = 0;
  for (let i = 0; i < 25; i++) {
    const frame = findFrame(page);
    const fbox = await (await frame.frameElement()).boundingBox();
    const r = await frame.evaluate(measure, arg);
    if (!r) return null;
    if (last && Math.abs(r.top - last.top) < 1 && Math.abs(r.bottom - last.bottom) < 1) { if (++still >= 2) return r; } else still = 0;
    last = r;
    const view = { top: 70, bottom: fbox.height - 40 };
    const middle = (r.top + Math.min(r.bottom, r.top + fbox.height * 0.6)) / 2;
    if (r.top >= view.top - 5 && middle <= view.bottom) return r;
    const delta = Math.max(-1500, Math.min(1500, middle - fbox.height / 2));
    await page.mouse.move(fbox.x + fbox.width * 0.5, fbox.y + fbox.height * 0.5);
    await page.mouse.wheel(0, Math.abs(delta) < 40 ? Math.sign(delta) * 40 : delta);
    await sleep(500);
  }
  return findFrame(page).evaluate(measure, arg);
}

/**
 * A full-page picture of the site preview at a NORMAL window size: it scrolls with the mouse wheel,
 * takes one picture per screen and joins them. (Making the window as tall as the page instead makes
 * sections sized "by window height" balloon.) Saves a JPEG to `file`.
 */
export async function stitchedShot(page, file, { maxHeight = 12000 } = {}) {
  const frame = previewOf(page);
  const fbox = await (await frame.frameElement()).boundingBox();
  const shots = [];
  let lastTop = null;
  // Back to the top first.
  for (let i = 0; i < 40; i++) {
    const y = await previewOf(page).evaluate(() => -document.documentElement.getBoundingClientRect().top || window.scrollY || 0);
    if (y <= 0) break;
    await page.mouse.move(fbox.x + fbox.width / 2, fbox.y + fbox.height / 2);
    await page.mouse.wheel(0, -2000);
    await sleep(300);
  }
  for (let i = 0; i < 40; i++) {
    const f = previewOf(page);
    const top = await f.evaluate(() => Math.max(window.scrollY || 0, -document.documentElement.getBoundingClientRect().top || 0));
    if (lastTop !== null && Math.abs(top - lastTop) < 2) break; // reached the bottom
    await sleep(600);
    const buf = await page.screenshot({ type: 'jpeg', quality: 70, animations: 'disabled', clip: { x: fbox.x, y: fbox.y, width: fbox.width, height: fbox.height } });
    shots.push({ top, buf });
    lastTop = top;
    if (top + fbox.height >= maxHeight) break;
    await page.mouse.move(fbox.x + fbox.width / 2, fbox.y + fbox.height / 2);
    await page.mouse.wheel(0, Math.round(fbox.height * 0.9));
    await sleep(700);
  }
  // Join the pictures on a blank page, each at its scroll position.
  const total = Math.round(Math.min(maxHeight, shots[shots.length - 1].top + fbox.height));
  const joiner = await page.context().newPage();
  await joiner.setViewportSize({ width: Math.round(fbox.width), height: 800 });
  await joiner.setContent(`<body style="margin:0;position:relative;width:${Math.round(fbox.width)}px;height:${total}px">${shots.map((s) => `<img src="data:image/jpeg;base64,${s.buf.toString('base64')}" style="position:absolute;left:0;top:${Math.round(s.top)}px;width:${Math.round(fbox.width)}px">`).join('')}</body>`, { waitUntil: 'load' });
  await joiner.screenshot({ path: file, type: 'jpeg', quality: 60, fullPage: true });
  await joiner.close();
  return { screens: shots.length, height: total };
}

/** Runs in the page: where content section `i` is (top/bottom in the page's own view). */
export function sectionRect(i) {
  const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i < 0 ? document.querySelectorAll('section[data-section-id]').length : i]
    ?? [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header')).pop();
  if (!sec) return null;
  const r = sec.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom };
}

/** Runs in the page: its sections and blocks, the way the study reads them. */
function pageSections() {
  return [...document.querySelectorAll('section[data-section-id]')].filter((s) => !s.closest('footer') && !s.parentElement.closest('section[data-section-id]')).map((s) => ({
    id: s.getAttribute('data-section-id'),
    fluid: !!s.querySelector('.fluid-engine'),
    height: Math.round(s.getBoundingClientRect().height),
    blocks: [...s.querySelectorAll('.sqs-block')].filter((b) => !b.parentElement.closest('.sqs-block')).map((b) => {
      const fe = b.closest('.fe-block');
      const cs = fe ? getComputedStyle(fe) : null;
      return { type: (b.getAttribute('data-definition-name') || '').replace('website.components.', ''), text: (b.innerText || '').trim().slice(0, 60), col: cs ? `${cs.gridColumnStart}/${cs.gridColumnEnd}` : null, row: cs ? `${cs.gridRowStart}/${cs.gridRowEnd}` : null };
    }),
  }));
}

/** Saves the page and checks the saved result by reading the page fresh in the editor. */
export async function saveAndRead(ctx, page, urlId) {
  const save = page.locator('[data-test="frameToolbarSave"]');
  if (await save.isEnabled().catch(() => false)) {
    // One save at a time across tabs (the save queue in runtime.js).
    await withSaveLock(async () => {
      await save.click({ timeout: 15000 });
      // Squarespace keeps the page in edit mode after saving; the Save button just greys out.
      for (let i = 0; i < 20 && (await save.isEnabled().catch(() => false)); i++) await sleep(1000);
    });
  } else {
    console.log('Nothing to save (Save is greyed out).');
  }
  await sleep(2000);
  const { page: fresh, frame } = await openPracticePage(ctx, urlId);
  const sections = await frame.evaluate(pageSections);
  await fresh.close();
  return sections;
}

async function addBlankSection() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const startCount = (await previewOf(page).evaluate(pageSections)).length;
    await previewOf(page).getByRole('button', { name: /^add section$/i }).first().click({ timeout: 15000 });
    await page.waitForSelector('[data-test="catalog-dialog"]', { timeout: 20000 });
    const before = await snapshot(page, 'section-catalog');
    await page.locator('[data-test="catalog-dialog"] [data-test="add-blank-options-button"]').click({ timeout: 15000 });
    await sleep(3000);
    const after = await snapshot(page, 'section-add-blank');
    printNew(before, after, 'After "Add Blank" in the section window');
    const options = page.locator('[data-test="blank-section-option"]'); // "Section" = Fluid Engine (the other option is Classic Editor)
    const names = await options.allInnerTexts();
    console.log('Blank section options:', JSON.stringify(names));
    if (!names.length) throw new Error('no blank section options appeared');
    await options.first().click({ timeout: 10000 });
    await sleep(5000);
    const now = await previewOf(page).evaluate(pageSections);
    console.log(`Sections on the page before: ${startCount}, after adding: ${now.length}`);
    await snapshot(page, 'section-added');
    if (now.length <= startCount) { await exitWithoutSaving(page); throw new Error('the section did not appear, nothing saved'); }
    const saved = await saveAndRead(ctx, page, urlId);
    console.log(`After saving and reopening: ${saved.length} sections`, JSON.stringify(saved.map((s) => ({ fluid: s.fluid, height: s.height, blocks: s.blocks.length }))));
    console.log(saved.length > startCount ? 'CHECK OK: the blank section is saved on the page' : 'CHECK FAILED: the section is not on the saved page');
  } finally {
    await hidden.close();
  }
}

async function exploreAddBlock() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const frame = previewOf(page);
    // Clicking into a section shows the editor's section toolbar (ADD BLOCK, EDIT SECTION, ...).
    const box = await (await frame.frameElement()).boundingBox();
    const sec = await frame.locator('section[data-section-id]:not(footer section):not(header section)').first().boundingBox();
    await page.mouse.click(sec.x + sec.width * 0.9, sec.y + sec.height * 0.85); // an empty spot, not on a block
    await sleep(2000);
    const addBlock = page.getByRole('button', { name: /^add block$/i }).first();
    if (!(await addBlock.count())) throw new Error('no "Add Block" button after clicking the section');
    const before = await snapshot(page, 'before-add-block');
    const beforeFrame = await frame.evaluate(frameControls);
    await addBlock.click({ timeout: 10000 });
    await sleep(4000);
    const after = await snapshot(page, 'add-block-menu');
    printNew(before, after, 'After "Add Block" (editor)');
    const afterFrame = await previewOf(page).evaluate(frameControls);
    const known = new Set(beforeFrame.map((c) => `${c.text}|${c.label}|${c.test}`));
    const appeared = afterFrame.filter((c) => !known.has(`${c.text}|${c.label}|${c.test}`));
    console.log(`After "Add Block" (inside the page): ${appeared.length} new controls`);
    for (const c of appeared.slice(0, 60)) console.log(`  [frame] ${c.tag} | ${c.text} | ${c.label ?? ''} | ${c.test ?? ''}`);
    fs.writeFileSync(path.join(OUT, 'practice-add-block-frame.json'), JSON.stringify(appeared, null, 1));
    await page.keyboard.press('Escape');
    await exitWithoutSaving(page);
  } finally {
    await hidden.close();
  }
}

/** Clicks into the first section and opens the block menu. Returns the preview frame. */
export async function openBlockMenu(page, sectionIndex = 0, { viaBlock = false } = {}) {
  // the PHONE layout has no Add Block: an editor narrower than 768px is set to the desktop size first
  const fw = await previewOf(page)?.evaluate(() => innerWidth).catch(() => null);
  if (fw != null && fw < PHONE_EDITOR_BELOW) {
    console.log(`  NOTE: the editor showed the PHONE layout (page ${fw}px wide): set to ${EDITOR_VIEWPORT.width}x${EDITOR_VIEWPORT.height} (desktop layout, where "Add Block" is)`);
    await page.setViewportSize(EDITOR_VIEWPORT); await sleep(2500);
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    const frame = previewOf(page);
    const fbox = await (await frame.frameElement()).boundingBox();
    await wheelIntoView(page, sectionRect, sectionIndex); // a section below the window can't be clicked
    // An empty spot in the visible part of the section: nothing under it but the section itself.
    const spots = await frame.evaluate((i) => {
      const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i];
      const r = sec.getBoundingClientRect();
      const vt = Math.max(r.top, 80); const vb = Math.min(r.bottom, innerHeight - 40);
      const out = [];
      for (const fy of [0.5, 0.3, 0.7, 0.2, 0.8]) for (const fx of [0.6, 0.75, 0.45, 0.85, 0.3, 0.15, 0.92]) {
        const x = r.left + r.width * fx; const y = vt + (vb - vt) * fy;
        const el = document.elementFromPoint(x, y);
        if (el && sec.contains(el) && !el.closest('.fe-block, button, a, [role="button"]')) out.push({ x, y });
      }
      return out.length ? out : [{ x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 }];
    }, sectionIndex);
    // The spot must also be free in the EDITOR window: a block panel left open (e.g. after a stock
    // photo was added) floats over the page, and a click there would land on the panel instead.
    const spot = (await page.evaluate(({ list, fx, fy }) => list.find((s) => document.elementFromPoint(fx + s.x, fy + s.y)?.tagName === 'IFRAME'), { list: spots, fx: fbox.x, fy: fbox.y })) ?? spots[0];
    await page.mouse.click(fbox.x + spot.x, fbox.y + spot.y);
    await sleep(1500);
    // Several sections can show an "Add Block" button: use the one inside this section.
    const secBox = await frame.evaluate((i) => { const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i]; const r = sec.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }, sectionIndex);
    const buttons = page.getByRole('button', { name: /^add block$/i });
    let add = null;
    const visible = [];
    for (let k = 0; k < await buttons.count(); k++) {
      const bb = await buttons.nth(k).boundingBox().catch(() => null);
      if (!bb || bb.width === 0) continue;
      visible.push(buttons.nth(k));
      if (bb.y >= fbox.y + secBox.top - 5 && bb.y <= fbox.y + secBox.bottom) { add = buttons.nth(k); break; }
    }
    // The toolbar can be pinned to the top of the window, above its section: if there is only one
    // Add Block button, it belongs to the section just selected.
    // Not when retrying a block that went into the wrong section: the lone button was the OTHER section's.
    if (!add && visible.length === 1 && !viaBlock) add = visible[0];
    // A section fully covered by a block (a full-bleed photo, Bloom hero 2026-11-23) has no empty spot to
    // click: select the section THROUGH a block instead (focus the block, Escape -> its section is selected).
    if (!add) {
      await previewOf(page).evaluate((i) => {
        const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i];
        const b = sec?.querySelector('.fe-block'); if (b) { b.scrollIntoView({ block: 'center' }); b.focus(); }
      }, sectionIndex).catch(() => {});
      await sleep(800);
      await page.keyboard.press('Escape');
      await sleep(1200);
      const again = page.getByRole('button', { name: /^add block$/i });
      const shown = [];
      for (let k = 0; k < await again.count(); k++) { const bb = await again.nth(k).boundingBox().catch(() => null); if (bb && bb.width) shown.push({ b: again.nth(k), y: bb.y }); }
      const box2 = await previewOf(page).evaluate((i) => { const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i]; const r = sec.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }, sectionIndex);
      add = (shown.find((s) => s.y >= fbox.y + box2.top - 5 && s.y <= fbox.y + box2.bottom) ?? (shown.length === 1 ? shown[0] : null))?.b ?? null;
    }
    if (add) {
      await add.click({ timeout: 10000 });
      await previewOf(page).locator('[data-test="insert-block-menu"]').waitFor({ timeout: 15000 });
      await sleep(1000);
      return previewOf(page);
    }
    await page.keyboard.press('Escape');
    await sleep(1000);
  }
  // Keep evidence: a screenshot and where the buttons and the section were.
  const frame = previewOf(page);
  const fbox = await (await frame.frameElement()).boundingBox();
  const sec = await frame.evaluate((i) => { const x = [...document.querySelectorAll('section[data-section-id]')].filter((y) => !y.closest('footer, header'))[i]; const r = x?.getBoundingClientRect(); return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), blocks: x.querySelectorAll('.fe-block').length } : null; }, sectionIndex);
  const btns = await page.getByRole('button', { name: /^add block$/i }).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width)]; }));
  await page.screenshot({ path: path.join(OUT, 'fail-add-block.jpg'), type: 'jpeg', quality: 60 });
  throw new Error(`the section toolbar with "Add Block" did not appear after 3 tries (section ${sectionIndex + 1} at ${JSON.stringify(sec)} in a frame at y ${Math.round(fbox.y)}; Add Block buttons at ${JSON.stringify(btns)}; screenshot data/editor-map/fail-add-block.jpg)`);
}

async function addTextBlock() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const words = process.argv[4] ?? 'ZZ practice text block';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const startBlocks = (await previewOf(page).evaluate(pageSections))[0]?.blocks.length ?? 0;
    const frame = await openBlockMenu(page);
    await pickBlockType(frame, 'Text');
    await sleep(3000);
    await snapshot(page, 'text-block-added');
    // A new text block starts with placeholder text, selected for typing.
    const focusOf = () => previewOf(page).evaluate(() => { const a = document.activeElement; return a ? { tag: a.tagName, editable: a.isContentEditable, text: (a.innerText || '').slice(0, 60) } : null; });
    let focus = await focusOf();
    if (!focus?.editable) {
      // A selected text block starts typing through its toolbar's "Write" (Aa) button.
      // (Clicking, double-clicking or Enter only select it or open its Design panel.)
      await page.getByRole('button', { name: 'Write', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
      await sleep(1500);
      focus = await focusOf();
    }
    console.log('Focus before typing:', JSON.stringify(focus));
    if (focus?.editable) {
      await page.keyboard.press('Control+A');
      await page.keyboard.type(words, { delay: 25 });
      await sleep(800);
    } else {
      console.log('The new text block is not ready for typing; it keeps its placeholder text.');
    }
    await page.keyboard.press('Escape');
    await sleep(1500);
    const now = (await previewOf(page).evaluate(pageSections))[0];
    console.log(`Blocks in the section before: ${startBlocks}, now: ${now?.blocks.length}`, JSON.stringify(now?.blocks));
    await snapshot(page, 'text-block-typed');
    const saved = await saveAndRead(ctx, page, urlId);
    const blocks = saved[0]?.blocks ?? [];
    console.log('After saving and reopening:', JSON.stringify(blocks));
    const ok = blocks.some((b) => /text|html/.test(b.type) && b.text.includes(words));
    console.log(ok ? `CHECK OK: a text block with "${words}" is saved, at grid column ${blocks.find((b) => b.text.includes(words)).col}, row ${blocks.find((b) => b.text.includes(words)).row}` : 'CHECK FAILED: the saved page does not have that text block');
  } finally {
    await hidden.close();
  }
}

/** Runs in the page: where each Fluid Engine grid line is (in the page's own pixels). */
export function gridLines(sectionIndex) {
  // The same section list as every other helper (closest('footer, header')), so footer mode works here too.
  const fe = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[sectionIndex]?.querySelector('.fluid-engine');
  const r = fe.getBoundingClientRect();
  const cs = getComputedStyle(fe);
  // Track sizes can come back as non-pixel values (e.g. minmax/auto); fill those with the typical size.
  const clean = (list) => {
    const ok = list.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
    const typical = ok.length ? ok[Math.floor(ok.length / 2)] : NaN;
    return list.map((v) => (Number.isFinite(v) && v > 0 ? v : typical));
  };
  const cols = clean(cs.gridTemplateColumns.split(' ').map(parseFloat));
  const rows = clean(cs.gridTemplateRows.split(' ').map(parseFloat));
  const colGap = parseFloat(cs.columnGap) || 0;
  const rowGap = parseFloat(cs.rowGap) || 0;
  const xs = [r.left]; for (const w of cols) xs.push(xs[xs.length - 1] + w + colGap);
  const ys = [r.top]; for (const h of rows) ys.push(ys[ys.length - 1] + h + rowGap);
  return { xs, ys, colGap, rowGap, columns: cols.length, rows: rows.length, raw: cs.gridTemplateRows.slice(0, 160), sections: document.querySelectorAll('section[data-section-id] .fluid-engine').length };
}

/**
 * Drags a block so its top-left corner lands on grid line (col, row): the same numbers the
 * study reads back (e.g. col 14 = "14/..."). `which` picks the block by its text.
 */
export async function moveBlock(page, { text, col, row, sectionIndex = 0 }) {
  // Drop, read where it landed, and aim again by the difference (grid snapping can be off by one).
  let aim = { col, row };
  let r = null;
  for (let i = 0; i < 4; i++) {
    r = await dragTo(page, { text, sectionIndex, aim });
    const got = { col: Number(r.now.col.split('/')[0]), row: Number(r.now.row.split('/')[0]) };
    if (got.col === col && got.row === row) break;
    aim = { col: aim.col + (col - got.col), row: aim.row + (row - got.row) };
  }
  return r;
}

async function dragTo(page, { text, sectionIndex, aim }) {
  const { col, row } = aim;
  const frame = previewOf(page);
  const fbox = await (await frame.frameElement()).boundingBox();
  const block = text
    ? frame.locator('section[data-section-id]:not(footer section):not(header section) .fe-block').filter({ hasText: text }).first()
    : frame.locator('section[data-section-id]:not(footer section):not(header section) .fe-block').last();
  const b = await block.boundingBox();
  const g = await frame.evaluate(gridLines, sectionIndex);
  // Grab the block near its top-left (inside it), and keep that offset at the target.
  const grab = { x: Math.round(b.width / 2), y: Math.round(b.height / 2) }; // the middle: near the edges a drag resizes instead
  const from = { x: b.x + grab.x, y: b.y + grab.y };
  // Grid lines beyond the last one are extended at the same spacing (the grid grows as blocks move down).
  const line = (arr, i) => (i < arr.length ? arr[i] : arr[arr.length - 1] + (i - arr.length + 1) * (arr[arr.length - 1] - arr[arr.length - 2]));
  const to = { x: fbox.x + line(g.xs, Math.max(0, col - 1)) + grab.x + 2, y: fbox.y + line(g.ys, Math.max(0, row - 1)) + grab.y + 2 };
  await page.mouse.click(from.x, from.y);
  await sleep(800);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 5, from.y + 5, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 25 });
  await sleep(500);
  await page.mouse.up();
  await sleep(1500);
  const now = await frame.evaluate((t) => {
    const el = [...document.querySelectorAll('section[data-section-id]:not(footer section):not(header section) .fe-block')].find((x) => !t || x.innerText.includes(t));
    const cs = getComputedStyle(el);
    return { col: `${cs.gridColumnStart}/${cs.gridColumnEnd}`, row: `${cs.gridRowStart}/${cs.gridRowEnd}` };
  }, text ?? null);
  return { grid: { columns: g.columns, rows: g.rows }, now };
}

/** Where a block sits on the grid now, as numbers. */
async function blockSpan(frame, text) {
  return frame.evaluate((t) => {
    const el = [...document.querySelectorAll('section[data-section-id]:not(footer section):not(header section) .fe-block')].find((x) => !t || x.innerText.includes(t));
    const cs = getComputedStyle(el);
    return { c1: Number(cs.gridColumnStart), c2: Number(cs.gridColumnEnd), r1: Number(cs.gridRowStart), r2: Number(cs.gridRowEnd) };
  }, text ?? null);
}

/**
 * Resizes a block by dragging its bottom-right corner so it ends at grid lines (colEnd, rowEnd),
 * then reads it back and corrects, like moveBlock.
 */
export async function resizeBlock(page, { text, colEnd, rowEnd, sectionIndex = 0 }) {
  let aim = { colEnd, rowEnd };
  let span = null;
  for (let i = 0; i < 4; i++) {
    const frame = previewOf(page);
    const fbox = await (await frame.frameElement()).boundingBox();
    const block = frame.locator('section[data-section-id]:not(footer section):not(header section) .fe-block').filter({ hasText: text }).first();
    const b = await block.boundingBox();
    const g = await frame.evaluate(gridLines, sectionIndex);
    const line = (arr, k) => (k < arr.length ? arr[k] : arr[arr.length - 1] + (k - arr.length + 1) * (arr[arr.length - 1] - arr[arr.length - 2]));
    await page.mouse.click(b.x + Math.min(30, b.width / 3), b.y + Math.min(12, b.height / 3));
    await sleep(800);
    // The corner handle sits on the block's bottom-right corner.
    const from = { x: b.x + b.width, y: b.y + b.height };
    const to = { x: fbox.x + line(g.xs, aim.colEnd - 1) - g.colGap / 2, y: fbox.y + line(g.ys, aim.rowEnd - 1) - g.rowGap / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 3, from.y + 3, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 25 });
    await sleep(400);
    await page.mouse.up();
    await sleep(1500);
    span = await blockSpan(previewOf(page), text);
    if (span.c2 === colEnd && span.r2 === rowEnd) break;
    aim = { colEnd: aim.colEnd + (colEnd - span.c2), rowEnd: aim.rowEnd + (rowEnd - span.r2) };
  }
  return span;
}

async function resizeTextBlock() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const [colEnd, rowEnd] = [Number(process.argv[4] ?? 26), Number(process.argv[5] ?? 7)];
  const text = 'ZZ practice text block';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const before = await blockSpan(previewOf(page), text);
    const span = await resizeBlock(page, { text, colEnd, rowEnd });
    console.log(`Before: columns ${before.c1}/${before.c2}, rows ${before.r1}/${before.r2}. After: columns ${span.c1}/${span.c2}, rows ${span.r1}/${span.r2} (asked to end at ${colEnd}, ${rowEnd})`);
    await snapshot(page, 'block-resized');
    const saved = await saveAndRead(ctx, page, urlId);
    const blk = (saved[0]?.blocks ?? []).find((b) => b.text.includes(text));
    const ok = blk && Number(blk.col.split('/')[1]) === colEnd && Number(blk.row.split('/')[1]) === rowEnd;
    console.log(ok ? `CHECK OK: saved at column ${blk.col}, row ${blk.row}` : `CHECK FAILED: saved at column ${blk?.col}, row ${blk?.row}`);
  } finally {
    await hidden.close();
  }
}

/**
 * Removes the empty text blocks the tool itself left on its test page. Only blocks with no
 * text are touched, and only on the practice site.
 */
async function removeEmptyBlocks() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const keep = 'ZZ practice text block';
    await moveBlock(page, { text: keep, col: 14, row: 5 });
    // Ask the page itself for empty blocks in the page content (never the header or footer).
    const emptyBoxes = async () => {
      const f = previewOf(page);
      const fbox = await (await f.frameElement()).boundingBox();
      const rects = await f.evaluate(() => [...document.querySelectorAll('section[data-section-id] .fe-block')]
        .filter((el) => !el.closest('footer, header') && !(el.innerText || '').trim())
        .map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
      return rects.map((r) => ({ ...r, x: r.x + fbox.x, y: r.y + fbox.y }));
    };
    let removed = 0;
    for (let i = 0; i < 10; i++) {
      const boxes = await emptyBoxes();
      if (!boxes.length) break;
      const b = boxes[boxes.length - 1];
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await sleep(1000);
      await page.getByRole('button', { name: 'Remove', exact: true }).first().click({ timeout: 10000 });
      await sleep(1500);
      removed += 1;
    }
    const left = (await emptyBoxes()).length;
    console.log(`Removed ${removed} empty blocks; ${left} empty left.`);
    const saved = await saveAndRead(ctx, page, urlId);
    const blocks = saved[0]?.blocks ?? [];
    console.log('Saved page now:', JSON.stringify(blocks));
    console.log(blocks.length === 1 && blocks[0].text.includes(keep) ? 'CHECK OK: only the text block is left' : 'CHECK FAILED: the page is not as expected');
  } finally {
    await hidden.close();
  }
}

/** Clicks a block type in the block menu: the button-like item with an icon, not a group heading of the same name. */
export async function pickBlockType(frame, name) {
  const matches = frame.locator('[data-test="insert-block-menu"]').getByText(name, { exact: true });
  for (let i = 0; i < await matches.count(); i++) {
    const m = matches.nth(i);
    const isItem = await m.evaluate((el) => {
      for (let n = el; n && n.tagName !== 'BODY'; n = n.parentElement) {
        if (n.querySelector('svg') && n.getBoundingClientRect().height >= 30 && n.getBoundingClientRect().height <= 70) return true;
      }
      return false;
    });
    if (isItem) { await m.scrollIntoViewIfNeeded(); await m.click({ timeout: 10000 }); return; }
  }
  throw new Error(`no "${name}" item in the block menu`);
}

/**
 * Adds a Code block to a section and puts `html` in it. The code goes in with insertText (not
 * key-by-key typing), so the code editor's auto-closing of tags cannot change it.
 */
export async function addCode(page, html, sectionIndex = 0) {
  const frame = await openBlockMenu(page, sectionIndex);
  await pickBlockType(frame, 'Code');
  await sleep(3000);
  // The new block is selected; its Edit button opens the code editor (CodeMirror).
  await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
  const cm = page.locator('.cm-content').first();
  await cm.waitFor({ timeout: 15000 });
  await cm.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(html);
  await sleep(1000);
  const inEditor = await cm.innerText();
  await page.keyboard.press('Escape');
  await sleep(1500);
  return { inEditor };
}

async function addCodeBlockStep() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const marker = 'zz-practice-code';
  const html = `<div class="${marker}" style="padding:12px 18px;border-radius:999px;background:#eee;display:inline-flex;gap:8px;align-items:center;font:600 13px/1 system-ui"><span style="width:8px;height:8px;border-radius:50%;background:#2f5a43"></span>ZZ practice code block</div>`;
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const r = await addCode(page, html);
    console.log(`The code editor holds ${r.inEditor.length} characters; same as sent: ${r.inEditor.replace(/\s+/g, '') === html.replace(/\s+/g, '')}`);
    await snapshot(page, 'code-filled');
    const saved = await saveAndRead(ctx, page, urlId);
    const { page: fresh, frame } = await openPracticePage(ctx, urlId);
    const live = await frame.evaluate((m) => { const el = document.querySelector(`.${m}`); return el ? { text: el.innerText.trim(), radius: getComputedStyle(el).borderRadius } : null; }, marker);
    await fresh.close();
    console.log('Blocks on the saved page:', JSON.stringify(saved[0]?.blocks.map((b) => `${b.type} ${b.col} ${b.row}`)));
    console.log(live ? `CHECK OK: the code is live on the saved page ("${live.text}", rounded ${live.radius})` : 'CHECK FAILED: the code is not on the saved page');
  } finally {
    await hidden.close();
  }
}

/**
 * Puts two library components on the test page (a new section): the eyebrow pill with the
 * breathing dot (CSS only) and the count-up stats (JavaScript), then checks on the saved page
 * whether each shows, animates, and whether its script ran.
 */
async function addComponentsStep() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { renderComponent } = await import('../server/design/components.js');
  const { DEMO_THEMES } = await import('../server/design/demo.js');
  const theme = DEMO_THEMES.joinery;
  const eyebrow = renderComponent('eyebrow', { text: 'ZZ practice eyebrow', align: 'left', variant: 'soft', dot: true }, theme, { tone: 'light', key: 'kx-zz1' });
  const stats = renderComponent('stats', { variant: 'divided', items: [{ value: 2014, plain: true, label: 'Building since' }, { value: 120, suffix: '+', label: 'Projects' }, { value: 5, suffix: '-year', label: 'Guarantee' }] }, theme, { tone: 'light', key: 'kx-zz2' });
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    await addCode(page, eyebrow);
    await addCode(page, stats);
    const saved = await saveAndRead(ctx, page, urlId);
    console.log('Blocks on the saved page:', JSON.stringify(saved[0]?.blocks.map((b) => `${b.type} ${b.col} ${b.row}`)));
    const { page: view, frame } = await openPracticePage(ctx, urlId);
    await sleep(1500);
    await frame.evaluate(() => window.scrollTo(0, 400));
    await sleep(3500);
    const result = await frame.evaluate(() => {
      const eb = document.querySelector('.kx-zz1');
      const dot = eb?.querySelector('[class*="dot"]');
      const st = document.querySelector('.kx-zz2');
      return {
        eyebrow: eb ? { text: eb.innerText.trim(), dotAnimation: dot ? getComputedStyle(dot).animationName : null } : null,
        stats: st ? { values: [...st.querySelectorAll('[data-to]')].map((e) => e.textContent.trim()), scriptRan: st.classList.contains('kx-anim') || !!st.querySelector('.is-in') || st.classList.contains('is-in') } : null,
        scriptNotice: /javascript/i.test(document.body.innerText) && /disabled|not supported|premium/i.test(document.body.innerText),
      };
    });
    await view.screenshot({ path: path.join(OUT, 'practice-components.jpg'), type: 'jpeg', quality: 60 });
    await view.close();
    console.log('Eyebrow:', JSON.stringify(result.eyebrow));
    console.log('Stats:', JSON.stringify(result.stats));
    console.log('Squarespace "scripts are off" notice on the page:', result.scriptNotice);
  } finally {
    await hidden.close();
  }
}

/** Runs in the editor: visible input fields with their labels (for panels like a button's settings). */
export function inputFields() {
  const labelOf = (el) => el.getAttribute('aria-label') || el.closest('label')?.innerText || (el.id && document.querySelector(`label[for="${el.id}"]`)?.innerText) || el.getAttribute('placeholder') || el.previousElementSibling?.innerText || '';
  return [...document.querySelectorAll('input, textarea, [contenteditable="true"]')]
    .filter((e) => e.getBoundingClientRect().width > 0 && !e.closest('[data-test="pages-panel"]'))
    .map((e) => ({ tag: e.tagName.toLowerCase(), type: e.getAttribute('type'), label: labelOf(e).replace(/\s+/g, ' ').trim().slice(0, 40), value: (e.value ?? e.innerText ?? '').slice(0, 40) }));
}

async function addButtonStep() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const [label, link] = ['ZZ Practice Button', '/contact'];
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const frame = await openBlockMenu(page);
    await pickBlockType(frame, 'Button');
    await sleep(3000);
    await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
    await sleep(2500);
    const fields = await page.evaluate(inputFields);
    console.log('Fields in the button panel:', JSON.stringify(fields));
    await snapshot(page, 'button-panel');
    const textField = page.locator('input').filter({ hasNot: page.locator('[type="checkbox"]') });
    const byLabel = async (re) => {
      const all = await page.evaluate(inputFields);
      const i = all.findIndex((f) => re.test(f.label));
      return i < 0 ? null : page.locator('input, textarea, [contenteditable="true"]').filter({ visible: true }).nth(i);
    };
    const t = await byLabel(/text|label/i);
    if (t) { await t.click(); await page.keyboard.press('Control+A'); await page.keyboard.insertText(label); }
    const l = await byLabel(/link|url|clickthrough/i);
    if (l) { await l.click(); await page.keyboard.press('Control+A'); await page.keyboard.insertText(link); await page.keyboard.press('Enter'); }
    console.log(`Filled: text field ${t ? 'found' : 'NOT found'}, link field ${l ? 'found' : 'NOT found'}`);
    await sleep(1000);
    await snapshot(page, 'button-filled');
    await page.keyboard.press('Escape');
    await sleep(1200);
    await saveAndRead(ctx, page, urlId);
    const { page: v, frame: vf } = await openPracticePage(ctx, urlId);
    const btn = await vf.evaluate((txt) => { const a = [...document.querySelectorAll('section[data-section-id] a')].find((x) => !x.closest('footer, header') && x.innerText.trim() === txt); return a ? { text: a.innerText.trim(), href: a.getAttribute('href') } : null; }, label);
    await v.close();
    console.log(btn ? `CHECK ${btn.href?.includes(link) ? 'OK' : 'PARTLY'}: button "${btn.text}" links to ${btn.href}` : 'CHECK FAILED: no such button on the saved page');
    void textField;
  } finally {
    await hidden.close();
  }
}

/** Clicks the middle of the content block whose text is `text` (never header/footer) to select it. */
export async function selectBlockByText(page, text) {
  const f = previewOf(page);
  const fbox = await (await f.frameElement()).boundingBox();
  const r = await f.evaluate((t) => {
    const el = [...document.querySelectorAll('section[data-section-id] .fe-block')].filter((e) => !e.closest('footer, header')).find((e) => (e.innerText || '').trim().includes(t));
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, text);
  if (!r) throw new Error(`no block with "${text}" on the page`);
  await page.mouse.click(fbox.x + r.x, fbox.y + r.y);
  await sleep(1200);
}

async function setButtonLinkStep() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const [label, link] = ['ZZ Practice Button', '/contact'];
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    await selectBlockByText(page, label);
    await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
    await sleep(2000);
    const before = await snapshot(page, 'button-before-link');
    await page.getByRole('button', { name: /attach link/i }).filter({ visible: true }).first().click({ timeout: 10000 });
    await sleep(2500);
    const after = await snapshot(page, 'button-link-editor');
    printNew(before, after, 'After "Attach link"');
    console.log('Fields now:', JSON.stringify((await page.evaluate(inputFields)).filter((f) => f.type !== 'checkbox')));
    const url = page.locator('input[type="text"], input[type="url"], input:not([type])').filter({ visible: true }).last();
    await url.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText(link);
    await sleep(800);
    await snapshot(page, 'button-link-typed');
    const apply = page.getByRole('button', { name: /^(apply|save|done|ok)$/i }).filter({ visible: true });
    if (await apply.count()) await apply.last().click({ timeout: 8000 }); else await page.keyboard.press('Enter');
    await sleep(1500);
    await page.keyboard.press('Escape');
    await sleep(1000);
    await saveAndRead(ctx, page, urlId);
    const { page: v, frame: vf } = await openPracticePage(ctx, urlId);
    const btn = await vf.evaluate((txt) => { const a = [...document.querySelectorAll('section[data-section-id] a')].find((x) => !x.closest('footer, header') && x.innerText.trim() === txt); return a ? { text: a.innerText.trim(), href: a.getAttribute('href') } : null; }, label);
    await v.close();
    console.log(btn?.href?.includes(link) ? `CHECK OK: button "${btn.text}" links to ${btn.href}` : `CHECK FAILED: button links to "${btn?.href}"`);
  } finally {
    await hidden.close();
  }
}

/**
 * Adds an Image block and uploads a local picture into it (the way client photos and logos go
 * in), then checks the saved page shows an image from Squarespace's image server.
 */
async function addImageStep() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const file = process.argv[4];
  if (!file || !fs.existsSync(file)) throw new Error('give a picture file: practice.js add-image new-page-1 <file.jpg>');
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const countImages = () => previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id] .fe-block img')].filter((i) => !i.closest('footer, header')).length);
    const before = await countImages();
    const frame = await openBlockMenu(page);
    await pickBlockType(frame, 'Image');
    await sleep(3000);
    await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
    await sleep(2500);
    const panel = await snapshot(page, 'image-panel');
    console.log('Image panel buttons:', JSON.stringify(panel.controls.filter((c) => c.tag === 'button' && (c.text || c.label)).map((c) => c.text || c.label).slice(-20)));
    // Squarespace may use a hidden file input or open a file chooser from a button.
    const input = page.locator('input[type="file"]');
    if (await input.count()) {
      await input.first().setInputFiles(file);
    } else {
      const chooser = page.waitForEvent('filechooser', { timeout: 15000 });
      await page.getByRole('button', { name: /upload|add image|replace|add an image|select/i }).filter({ visible: true }).first().click({ timeout: 10000 });
      await (await chooser).setFiles(file);
    }
    console.log('Picture sent, waiting for the upload…');
    for (let i = 0; i < 30; i++) {
      const has = await previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id] .fe-block img')].some((im) => !im.closest('footer, header') && /squarespace-cdn|images\.squarespace|static1/.test(im.currentSrc || im.src || im.dataset.src || '')));
      if (has) break;
      await sleep(2000);
    }
    await snapshot(page, 'image-uploaded');
    await page.keyboard.press('Escape');
    await sleep(1200);
    await saveAndRead(ctx, page, urlId);
    const { page: v, frame: vf } = await openPracticePage(ctx, urlId);
    const imgs = await vf.evaluate(() => [...document.querySelectorAll('section[data-section-id] .fe-block img')].filter((i) => !i.closest('footer, header')).map((i) => (i.currentSrc || i.src || i.dataset.src || '').slice(0, 90)));
    await v.close();
    console.log(`Images in the page content: before ${before}, after saving ${imgs.length}`, JSON.stringify(imgs));
    console.log(imgs.some((s) => /squarespace-cdn|images\.squarespace|static1/.test(s)) ? 'CHECK OK: the uploaded picture is on the saved page' : 'CHECK FAILED: no uploaded picture on the saved page');
  } finally {
    await hidden.close();
  }
}

/** Opens the section's settings panel (EDIT SECTION) for the first content section. */
// A button that is drawn but covered (the first section's EDIT SECTION sits under the site header) makes a
// normal click wait until it times out: after a short try it is clicked directly on the element.
async function clickCovered(loc) {
  try { await loc.click({ timeout: 4000 }); } catch { await loc.evaluate((el) => el.click()); }
}

export async function openSectionSettings(page, sectionIndex = 0) {
  const frame = previewOf(page);
  const fbox = await (await frame.frameElement()).boundingBox();
  await wheelIntoView(page, sectionRect, sectionIndex); // a section below the window can't be clicked
  const spot = await frame.evaluate((i) => {
    const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i];
    const r = sec.getBoundingClientRect();
    const vt = Math.max(r.top, 80); const vb = Math.min(r.bottom, innerHeight - 40);
    for (const fy of [0.5, 0.3, 0.7, 0.2, 0.8]) for (const fx of [0.6, 0.75, 0.45, 0.85]) {
      const el = document.elementFromPoint(r.left + r.width * fx, vt + (vb - vt) * fy);
      if (el && sec.contains(el) && !el.closest('.fe-block, button, a')) return { x: r.left + r.width * fx, y: vt + (vb - vt) * fy };
    }
    // A section full of blocks: its side margins (outside the grid's last line) are always empty.
    for (const fy of [0.5, 0.3, 0.7]) for (const x of [r.right - 6, r.left + 6]) {
      const el = document.elementFromPoint(x, vt + (vb - vt) * fy);
      if (el && sec.contains(el) && !el.closest('.fe-block, button, a')) return { x, y: vt + (vb - vt) * fy };
    }
    return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 };
  }, sectionIndex);
  await page.mouse.click(fbox.x + spot.x, fbox.y + spot.y);
  await sleep(1500);
  // The selected section shows an "EDIT SECTION" button beside it; other sections' settings buttons
  // can also count as visible, so that labelled button is preferred.
  // Several ways in, each CONFIRMED by the settings panel being open (its Background tab or Row Count field):
  // a button that vanishes between finding and clicking it must not end the step (24 Nov: rows not set).
  const opened = async () => (await page.getByRole('tab', { name: /^Background$/i }).or(page.getByRole('textbox', { name: 'Row Count' })).filter({ visible: true }).count().catch(() => 0)) > 0;
  const editSection = () => page.getByRole('button', { name: /^edit section$/i }).filter({ visible: true });
  const settings = () => page.locator('[data-test="toolbar-button-settings"]').filter({ visible: true }).first();
  const tries = [
    async () => { if (await editSection().count()) await clickCovered(editSection().last()); },
    async () => { if (await settings().count()) await clickCovered(settings()); },
    // The click selected a block: Escape selects that block's section, whose EDIT SECTION then shows.
    async () => { await page.keyboard.press('Escape'); await sleep(1200); if (await editSection().count()) await clickCovered(editSection().last()); else if (await settings().count()) await clickCovered(settings()); },
    // Every section also has its own "Open Section Settings" button, in page order.
    async () => { await page.mouse.move(fbox.x + spot.x, fbox.y + spot.y); await sleep(600); await clickCovered(page.getByRole('button', { name: 'Open Section Settings' }).nth(sectionIndex)); },
  ];
  let last = null;
  for (const t of tries) {
    try { await t(); } catch (e) { last = e; }
    await sleep(1500);
    if (await opened()) { await sleep(1000); return; }
  }
  throw last ?? new Error(`the settings of section ${sectionIndex + 1} did not open`);
}


async function sectionThemeStep() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const want = process.argv[4] ?? 'dark';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const themeNow = () => previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[0]?.getAttribute('data-section-theme'));
    console.log('Section colour theme now:', await themeNow());
    const before = await snapshot(page, 'section-settings-before');
    await openSectionSettings(page);
    const panel = await snapshot(page, 'section-settings');
    printNew(before, panel, 'Section settings panel');
    // Colours are usually on their own tab.
    const colorsTab = page.getByRole('button', { name: /^colou?rs?$/i }).or(page.getByRole('tab', { name: /^colou?rs?$/i })).or(page.getByText(/^colou?rs?$/i)).filter({ visible: true }).first();
    if (await colorsTab.count()) { await colorsTab.click({ timeout: 8000 }); await sleep(2000); }
    const colors = await snapshot(page, 'section-colors');
    printNew(panel, colors, 'Colours tab');
    // Theme cards carry the same names the study records (white, light, bright, dark, black, and -bold versions).
    const choice = page.locator(`[data-test="theme-card-${want.toLowerCase()}"]`).first();
    if (!(await choice.count())) throw new Error(`no "${want}" theme card in the section colours`);
    await choice.click({ timeout: 8000 });
    await sleep(2000);
    console.log('Section colour theme after choosing:', await themeNow());
    await page.keyboard.press('Escape');
    await sleep(1000);
    await saveAndRead(ctx, page, urlId);
    const { page: v, frame: vf } = await openPracticePage(ctx, urlId);
    const saved = await vf.evaluate(() => [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[0]?.getAttribute('data-section-theme'));
    await v.close();
    console.log(saved === want.toLowerCase() ? `CHECK OK: the saved section's colour theme is "${saved}"` : `CHECK FAILED: the saved section's colour theme is "${saved}"`);
  } finally {
    await hidden.close();
  }
}

/** Maps the Site Styles panel and its first-level sections. Changes nothing. */
async function exploreSiteStyles() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const before = await snapshot(page, 'styles-before');
    await page.getByRole('button', { name: 'Toggle Site Styles editing' }).first().click({ timeout: 10000 });
    await sleep(3000);
    const panel = await snapshot(page, 'styles-panel');
    printNew(before, panel, 'Site Styles panel');
    // Open each top-level entry (Fonts, Colors, ...) in turn, map it, and go back.
    const names = ['Fonts', 'Colors', 'Buttons', 'Animations', 'Spacing', 'Images'];
    for (const name of names) {
      const entry = page.getByRole('button', { name: new RegExp(`^${name}`, 'i') }).or(page.getByText(new RegExp(`^${name}$`, 'i'))).filter({ visible: true }).first();
      if (!(await entry.count())) { console.log(`(no "${name}" entry)`); continue; }
      const pre = await snapshot(page, `styles-pre-${name.toLowerCase()}`);
      await entry.click({ timeout: 8000 }).catch(() => {});
      await sleep(2500);
      const sub = await snapshot(page, `styles-${name.toLowerCase()}`);
      printNew(pre, sub, `Site Styles > ${name}`);
      const back = page.getByRole('button', { name: /^back$/i }).filter({ visible: true }).first();
      if (await back.count()) await back.click().catch(() => {}); else await page.keyboard.press('Escape');
      await sleep(1500);
    }
    await exitWithoutSaving(page);
  } finally {
    await hidden.close(); // nothing was saved
  }
}

/** Maps Site Styles > Fonts > Customize and Colors > Customize. Changes nothing. */
async function exploreStylesCustomize() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    await page.getByRole('button', { name: 'Toggle Site Styles editing' }).first().click({ timeout: 10000 });
    await sleep(3000);
    for (const name of ['Fonts', 'Colors']) {
      await page.locator(`[data-test="${name}-popover-trigger"]`).click({ timeout: 8000 });
      await sleep(2000);
      const pre = await snapshot(page, `custom-pre-${name.toLowerCase()}`);
      await page.getByRole('button', { name: /^customize$/i }).filter({ visible: true }).first().click({ timeout: 8000 });
      await sleep(3000);
      const sub = await snapshot(page, `custom-${name.toLowerCase()}`);
      printNew(pre, sub, `${name} > Customize`);
      console.log(`  fields: ${JSON.stringify((await page.evaluate(inputFields)).filter((f) => f.type !== 'checkbox').slice(0, 20))}`);
      // Back to the Site Styles list (the header's back button), without changing anything.
      await page.locator('[data-test="menuHeader-back"]').first().click({ timeout: 8000 }).catch(() => {});
      await sleep(2000);
    }
    await exitWithoutSaving(page);
  } finally {
    await hidden.close(); // nothing was saved
  }
}

/**
 * Adds a text block and pastes HTML into it (headings, paragraphs, bold, links), the way a
 * person pastes formatted text. The editor turns it into its own heading and paragraph styles.
 */
export async function addRichText(page, html, sectionIndex = 0) {
  const frame = await openBlockMenu(page, sectionIndex);
  await pickBlockType(frame, 'Text');
  await sleep(2500);
  await page.getByRole('button', { name: 'Write', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
  await sleep(1200);
  const ok = await previewOf(page).evaluate((h) => {
    const el = document.activeElement;
    if (!el || !el.isContentEditable) return false;
    const dt = new DataTransfer();
    dt.setData('text/html', h);
    dt.setData('text/plain', h.replace(/<[^>]+>/g, ' '));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return true;
  }, html);
  await sleep(1200);
  await page.keyboard.press('Escape');
  await sleep(1200);
  return ok;
}

async function addRichTextStep() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const html = '<h2>ZZ practice heading</h2><p>A paragraph with <strong>bold words</strong> and a <a href="/contact">contact link</a>.</p>';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const pasted = await addRichText(page, html);
    console.log('Pasted into a text editor:', pasted);
    await saveAndRead(ctx, page, urlId);
    const { page: v, frame: vf } = await openPracticePage(ctx, urlId);
    const r = await vf.evaluate(() => {
      const h = [...document.querySelectorAll('section[data-section-id] h2')].find((x) => !x.closest('footer, header') && x.innerText.includes('ZZ practice heading'));
      const p = h?.closest('.sqs-block')?.querySelector('p');
      return h ? { heading: `${h.tagName}: ${h.innerText}`, bold: !!p?.querySelector('strong'), link: p?.querySelector('a')?.getAttribute('href') ?? null } : null;
    });
    await v.close();
    console.log(r ? `CHECK OK: ${r.heading}; bold kept: ${r.bold}; link: ${r.link}` : 'CHECK FAILED: no such heading on the saved page');
  } finally {
    await hidden.close();
  }
}

/** Opens Site Styles > Fonts > Customize > Headings and maps the font picker. Changes nothing. */
async function exploreFontPicker() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    await page.getByRole('button', { name: 'Toggle Site Styles editing' }).first().click({ timeout: 10000 });
    await sleep(2500);
    await page.locator('[data-test="Fonts-popover-trigger"]').click({ timeout: 8000 });
    await sleep(1500);
    await page.getByRole('button', { name: /^customize$/i }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(2500);
    const pre = await snapshot(page, 'fonts-customize');
    await page.getByText('Headings', { exact: true }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(2500);
    const sub = await snapshot(page, 'fonts-headings');
    printNew(pre, sub, 'Fonts > Customize > Headings');
    console.log('  fields:', JSON.stringify((await page.evaluate(inputFields)).filter((x) => x.type !== 'checkbox').slice(0, 12)));
    // The font name button opens the font list.
    const fontBtn = page.getByRole('button', { name: /^(Inter|[A-Z][\w ]+)$/ }).filter({ visible: true }).filter({ hasNotText: /^(Fonts|Save|Exit|Undo|Redo|SUBSCRIBE|Close)$/ }).first();
    const sub2pre = await snapshot(page, 'fonts-headings-2');
    await page.getByText('Inter', { exact: true }).filter({ visible: true }).first().click({ timeout: 8000 }).catch(async () => fontBtn.click({ timeout: 8000 }));
    await sleep(2500);
    const list = await snapshot(page, 'fonts-family-list');
    printNew(sub2pre, list, 'Font list');
    console.log('  fields:', JSON.stringify((await page.evaluate(inputFields)).filter((x) => x.type !== 'checkbox').slice(0, 6)));
    await page.keyboard.press('Escape');
    await sleep(1000);
    await exitWithoutSaving(page);
  } finally {
    await hidden.close(); // nothing was saved
  }
}

/**
 * In an OPEN font list (after clicking a font picker), searches for `font` and picks it, then closes the list.
 * The results are pictures of each font's name: Squarespace's font catalogue (/api/web-fonts) gives each
 * font's real name and the address of its picture, so the right row is the one showing that picture.
 */
export async function pickFontInOpenList(page, font) {
  const search = page.getByPlaceholder(/search all fonts/i).first();
  await search.click({ timeout: 8000 });
  await page.keyboard.type(font, { delay: 60 }); // real key presses: the search reacts to typing
  await sleep(3500);
  await snapshot(page, 'font-search');
  const catalogue = await (await page.request.get(`${PRACTICE}/api/web-fonts`, { timeout: 45000 })).json();
  const fonts = (Array.isArray(catalogue) ? catalogue : catalogue.fonts ?? catalogue.webFonts ?? Object.values(catalogue).find(Array.isArray) ?? []);
  const entry = fonts.find((x) => String(x.displayName).toLowerCase() === font.toLowerCase());
  if (!entry) {
    const close = fonts.filter((x) => String(x.displayName).toLowerCase().includes(font.toLowerCase().split(' ')[0])).map((x) => x.displayName).slice(0, 8);
    throw new Error(`Squarespace has no font called "${font}"${close.length ? ` (similar: ${close.join(', ')})` : ''}`);
  }
  const asset = (String(entry.previewUrl).match(/assets\/([0-9a-f-]{36})/) ?? [])[1];
  // Click the whole result row that holds that picture (the picture itself does not take clicks).
  const option = page.locator('[data-test="infinite-scroll-ListItem"]').filter({ has: page.locator(`img[src*="${asset}"]`) });
  if (!asset || !(await option.count())) throw new Error(`"${font}" is in the catalogue but not among the search results`);
  await option.last().click({ timeout: 8000 });
  await sleep(2500);
  await page.keyboard.press('Escape');
  await sleep(800);
}

/**
 * Sets a Site Styles font (`role` = 'Headings' or 'Paragraphs') to `font` and saves.
 * Returns the font name the panel showed before, so a test can put it back.
 */
export async function setSiteFont(page, role, font) {
  await page.getByRole('button', { name: 'Toggle Site Styles editing' }).first().click({ timeout: 10000 });
  await sleep(2500);
  await page.locator('[data-test="Fonts-popover-trigger"]').click({ timeout: 8000 });
  await sleep(1500);
  await page.getByRole('button', { name: /^customize$/i }).filter({ visible: true }).first().click({ timeout: 8000 });
  await sleep(2000);
  await page.getByText(role, { exact: true }).filter({ visible: true }).first().click({ timeout: 8000 });
  await sleep(2000);
  // The font dropdown sits under the "Font" label; its text is the current font.
  const before = await page.evaluate(() => {
    const label = [...document.querySelectorAll('*')].find((e) => e.childElementCount === 0 && e.textContent.trim() === 'Font' && e.getBoundingClientRect().width > 0);
    const box = label?.getBoundingClientRect();
    const btn = [...document.querySelectorAll('button, [role="button"], [role="combobox"]')].find((b) => { const r = b.getBoundingClientRect(); return box && r.top > box.bottom - 2 && r.top < box.bottom + 80 && r.width > 100; });
    return btn ? { name: btn.innerText.trim(), x: btn.getBoundingClientRect().x + 20, y: btn.getBoundingClientRect().y + 15 } : null;
  });
  if (!before) throw new Error('the font dropdown was not found');
  await page.mouse.click(before.x, before.y);
  await sleep(1500);
  await pickFontInOpenList(page, font);
  const save = page.locator('[data-test="frameToolbarSave"]');
  if (await save.isEnabled().catch(() => false)) {
    // Site Styles saves also go through the save queue (one save at a time across tabs and processes).
    await withSaveLock(async () => {
      await save.click({ timeout: 15000 });
      for (let i = 0; i < 20 && (await save.isEnabled().catch(() => false)); i++) await sleep(1000);
    });
  }
  return before.name;
}

async function setFontStep() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const font = process.argv[4] ?? 'Cormorant Garamond';
  const { hidden, ctx } = await practiceBrowser();
  const headingFont = async () => {
    const { page: v, frame } = await openPracticePage(ctx, urlId);
    const fam = await frame.evaluate(() => { const h = [...document.querySelectorAll('h1, h2')].find((x) => !x.closest('header, footer')); return h ? getComputedStyle(h).fontFamily : null; });
    await v.close();
    return fam;
  };
  try {
    console.log('Heading font on the page now:', await headingFont());
    let page = await enterEdit(ctx, urlId);
    const original = await setSiteFont(page, 'Headings', font);
    await page.close();
    console.log(`Set headings to "${font}" (was "${original}").`);
    const after = await headingFont();
    console.log(after?.includes(font) ? `CHECK OK: headings now use ${after}` : `CHECK FAILED: headings use ${after}`);
    // Put the practice site back as it was.
    page = await enterEdit(ctx, urlId);
    await setSiteFont(page, 'Headings', original);
    await page.close();
    const back = await headingFont();
    console.log(back?.includes(original) ? `RESTORED: headings use ${back} again` : `RESTORE CHECK FAILED: headings use ${back} (should be ${original})`);
  } finally {
    await hidden.close();
  }
}

/** Opens Site Styles > Colors > Customize > Edit Palette and maps it. Changes nothing. */
async function explorePalette() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    await page.getByRole('button', { name: 'Toggle Site Styles editing' }).first().click({ timeout: 10000 });
    await sleep(2500);
    await page.locator('[data-test="Colors-popover-trigger"]').click({ timeout: 8000 });
    await sleep(1500);
    await page.getByRole('button', { name: /^customize$/i }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(2000);
    const pre = await snapshot(page, 'palette-pre');
    await page.locator('[data-test="palette-preview"]').first().click({ timeout: 8000 });
    await sleep(2500);
    const sub = await snapshot(page, 'palette-edit');
    printNew(pre, sub, 'Edit Palette');
    console.log('  fields:', JSON.stringify((await page.evaluate(inputFields)).filter((x) => x.type !== 'checkbox').slice(0, 14)));
    // Open the first colour to see how a colour is entered.
    const swatches = sub.controls.filter((c) => !pre.controls.some((p) => p.text === c.text && p.label === c.label && p.test === c.test) && (c.tag === 'button' || c.role === 'button'));
    if (swatches[0]) {
      const b = swatches[0].box;
      await page.mouse.click(b[0] + b[2] / 2, b[1] + b[3] / 2);
      await sleep(2000);
      const picker = await snapshot(page, 'palette-colour');
      printNew(sub, picker, `After clicking "${swatches[0].text || swatches[0].label}"`);
      console.log('  fields:', JSON.stringify((await page.evaluate(inputFields)).filter((x) => x.type !== 'checkbox').slice(0, 10)));
    }
    await page.keyboard.press('Escape');
    await sleep(800);
    await exitWithoutSaving(page);
  } finally {
    await hidden.close(); // nothing was saved
  }
}

const PALETTE_SLOTS = ['Light', 'Light accent', 'Accent', 'Dark accent', 'Dark'];

/** hsl(h, s%, l%) or #rrggbb -> #RRGGBB */
function toHex(v) {
  const s = String(v).trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
  const m = s.match(/hsla?\(\s*([\d.]+)[ ,]+([\d.]+)%[ ,]+([\d.]+)%/i);
  if (!m) return null;
  const [h, sat, l] = [Number(m[1]) / 360, Number(m[2]) / 100, Number(m[3]) / 100];
  const f = (n) => { const k = (n + h * 12) % 12; const a = sat * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** #rrggbb -> [hue 0-360, saturation %, lightness %], rounded */
function hexToHsl(hexv) {
  const n = parseInt(hexv.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const l = (max + min) / 2;
  let h = 0; let sat = 0;
  if (max !== min) {
    const d = max - min;
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  return [Math.round(h * 360), Math.round(sat * 100), Math.round(l * 100)];
}

/**
 * Sets the 5 Site Styles palette colours (slots Light, Light accent, Accent, Dark accent, Dark) to the
 * given hex values and saves. Returns the colours that were there before, so they can be put back.
 */
export async function setPalette(page, colours) {
  await page.getByRole('button', { name: 'Toggle Site Styles editing' }).first().click({ timeout: 10000 }).catch((e) => { throw new Error('opening Site Styles: ' + e.message.split('\n')[0]); });
  await sleep(2500);
  await page.locator('[data-test="Colors-popover-trigger"]').click({ timeout: 8000 }).catch((e) => { throw new Error('opening Colors: ' + e.message.split('\n')[0]); });
  await sleep(1500);
  await page.getByRole('button', { name: /^customize$/i }).filter({ visible: true }).first().click({ timeout: 8000 }).catch((e) => { throw new Error('pressing Customize: ' + e.message.split('\n')[0]); });
  await sleep(2000);
  await page.locator('[data-test="palette-preview"]').first().click({ timeout: 8000 }).catch((e) => { throw new Error('opening Edit Palette: ' + e.message.split('\n')[0]); });
  await sleep(2000);
  const samples = page.locator('[data-test="palette-sample"]');
  const before = [];
  for (let i = 0; i < 5; i++) {
    const label = (await samples.nth(i).getAttribute('aria-label')) ?? '';
    before.push(toHex(label.replace(PALETTE_SLOTS[i], '')) ?? null);
  }
  for (let i = 0; i < 5; i++) {
    const want = colours[i];
    if (!want || want.toUpperCase() === before[i]) continue;
    await samples.nth(i).check({ force: true }); // the slots are hidden radio buttons
    await sleep(800);
    // Each slot keeps its own colour format; switch it to Hex, then type the hex value.
    if (!(await page.locator('[data-test="ColorPicker.Input.HEX"]').count())) {
      await page.locator('[data-test="ColorPicker.Input.Type"]').first().click({ timeout: 8000 });
      await sleep(700);
      await page.getByText('Hex', { exact: true }).filter({ visible: true }).last().click({ timeout: 8000 });
      await sleep(700);
    }
    const hexBox = page.locator('[data-test="ColorPicker.Input.HEX"]').first();
    await hexBox.evaluate((el) => { el.focus(); el.select?.(); });
    await page.keyboard.press('Control+A');
    await page.keyboard.type(`#${want.replace('#', '')}`, { delay: 30 }); // the box expects the leading #
    await page.keyboard.press('Enter');
    await sleep(1200);
  }
  const after = [];
  for (let i = 0; i < 5; i++) after.push(toHex(((await samples.nth(i).getAttribute('aria-label')) ?? '').replace(PALETTE_SLOTS[i], '')));
  // Leave the panel the way a person does (Escape does not close it): back, then Close, then Save.
  await page.locator('[data-test="menuHeader-back"]').filter({ visible: true }).first().click({ timeout: 8000 }).catch(() => {});
  await sleep(1200);
  await page.locator('[data-test="menuHeader-close"]').filter({ visible: true }).first().click({ timeout: 8000 }).catch(() => {});
  await sleep(1500);
  const save = page.locator('[data-test="frameToolbarSave"]');
  if (await save.isEnabled().catch(() => false)) {
    // Site Styles saves also go through the save queue (one save at a time across tabs and processes).
    await withSaveLock(async () => {
      await save.click({ timeout: 15000 });
      for (let i = 0; i < 20 && (await save.isEnabled().catch(() => false)); i++) await sleep(1000);
    });
  }
  return { before, after };
}

async function setPaletteStep() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const colours = (process.argv[4] ?? '#F6F2EA,#EBE5D8,#2F5A43,#5A645D,#17261E').split(',');
  const { hidden, ctx } = await practiceBrowser();
  try {
    let page = await enterEdit(ctx, urlId);
    const r = await setPalette(page, colours);
    await page.close();
    console.log('Palette before:', r.before.join(' '), '| after:', r.after.join(' '));
    const near = (x, y) => { if (!x || !y) return false; const p = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)); const [a1, b1] = [p(x), p(y)]; return a1.every((v, k) => Math.abs(v - b1[k]) <= 4); };
    const ok = r.after.every((c, i) => !colours[i] || near(c, colours[i].toUpperCase()));
    console.log(ok ? 'CHECK OK: the palette shows the new colours' : 'CHECK FAILED: the palette does not show the new colours');
    // Put the practice site back.
    page = await enterEdit(ctx, urlId);
    const back = await setPalette(page, r.before);
    await page.close();
    console.log(back.after.every((c, i) => near(c, r.before[i])) ? `RESTORED: ${back.after.join(' ')}` : `RESTORE CHECK FAILED: ${back.after.join(' ')}`);
  } finally {
    await hidden.close();
  }
}

/**
 * Sets a section's grid Row Count (Section settings > Design > Grid). Sections grow when a block
 * gets tall and never shrink by themselves, which leaves empty space; this takes it back.
 */
export async function setSectionRows(page, sectionIndex, rows) {
  // WHICH section's settings opened is checked (24 Nov: an EDIT SECTION button left from another section
  // opened the hero's settings and the hero got section 3's 33 rows): every section's rendered rows are read
  // before and after; if ANOTHER section changed, its old value is put back and the step fails (retried).
  const rowsAll = () => previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('header, footer')).map((s) => { const g = s.querySelector('.fluid-engine'); return g ? getComputedStyle(g).gridTemplateRows.split(' ').length : 0; })).catch(() => null);
  const before = await rowsAll();
  await openSectionSettings(page, sectionIndex);
  const design = page.getByRole('button', { name: /^design$/i }).or(page.getByRole('tab', { name: /^design$/i })).filter({ visible: true }).first();
  if (await design.count()) { await design.click({ timeout: 8000 }).catch(() => {}); await sleep(1200); }
  const box = page.getByRole('textbox', { name: 'Row Count' }).or(page.getByLabel('Row Count')).filter({ visible: true }).first();
  // The panel's current value must be THIS section's rows (when they are known and differ from the others').
  const shown = Number(await box.inputValue().catch(() => NaN));
  if (before && Number.isFinite(shown) && before[sectionIndex] && shown !== before[sectionIndex] && before.some((r, k) => k !== sectionIndex && r === shown)) {
    await page.keyboard.press('Escape'); await sleep(800);
    throw new Error(`the settings that opened show ${shown} rows: not section ${sectionIndex + 1} (${before[sectionIndex]} rows)`);
  }
  // The field applies every keystroke at once ("2" -> raised to the minimum, then "0" -> 190), so
  // the whole number goes in as ONE input, then it is read back.
  for (let attempt = 1; attempt <= 3; attempt++) {
    await box.click({ timeout: 8000 });
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText(String(rows));
    await page.keyboard.press('Enter');
    await sleep(1500);
    const now = Number(await box.inputValue().catch(() => NaN));
    if (now === rows) break;
    if (attempt === 3) throw new Error(`Row Count reads ${now}, wanted ${rows}`);
  }
  const after = await rowsAll();
  const wrong = before && after ? after.findIndex((r, k) => k !== sectionIndex && r !== before[k]) : -1;
  if (wrong >= 0 && after[sectionIndex] === before[sectionIndex]) {
    // Another section took the value: put its own back (the open panel is that section's), then fail.
    await box.click({ timeout: 8000 }).catch(() => {}); await page.keyboard.press('Control+A'); await page.keyboard.insertText(String(before[wrong])); await page.keyboard.press('Enter'); await sleep(1500);
    await page.keyboard.press('Escape'); await sleep(800);
    throw new Error(`the rows went to section ${wrong + 1}, not ${sectionIndex + 1} (put back to ${before[wrong]})`);
  }
  await page.keyboard.press('Escape');
  await sleep(1000);
}

/**
 * Deletes ONE page the tool made, on the practice site only, found by its address. Refuses any
 * page not on the tool's own list. Page Settings > DELETE PAGE, then the confirmation.
 */
/** Why the tool may not delete a page on this site (pure): null = the practice site. Work order 6 (owner, 8 Dec 2026):
 *  the tool NEVER deletes a page on a client site, also not a page it made (Stacy / Wellness -v2 copies): old copies
 *  go on the client's switch-list.json and the owner decides each one at the switch. */
export function deleteSiteRefusal(site, practiceUrl = CONFIG.squarespace?.practiceSite?.url) {
  const n = (u) => String(u ?? '').replace(/\/+$/, '').toLowerCase();
  return n(site) && n(site) === n(practiceUrl) ? null : `the tool never deletes a page on a client site (${site}): put it on the client's switch-list.json; the owner decides at the switch`;
}
export async function deleteToolPage(ctx, urlId, ownList, { approvedBy = null } = {}) {
  // a client site ONLY with the owner's delete approval that names this page, unused (page-rules.mjs approvedDeletes
  // checked the page kinds first; owner 8 Dec 2026: once, by name)
  const approved = approvedBy?.by === 'owner' && !approvedBy.usedAt && (approvedBy.pages ?? []).map((u) => String(u).replace(/^\//, '')).includes(urlId);
  const siteWhy = approved ? null : deleteSiteRefusal(PRACTICE);
  if (siteWhy) throw new Error(`refused: /${urlId}: ${siteWhy}`);
  if (!ownList.includes(urlId)) throw new Error(`refused: /${urlId} is not on the list of pages the tool made`);
  const page = await openPages(ctx);
  const before = await pageList(page);
  const entry = before.find((p) => p.url === urlId);
  if (!entry) { await page.close(); return { deleted: false, note: 'already gone' }; }
  // Select the page by its address, then open ITS settings.
  const items = page.locator('[data-test="pages-panel-item"]').filter({ hasText: entry.title });
  let item = null;
  for (let i = 0; i < await items.count(); i++) {
    await items.nth(i).click({ timeout: 10000 });
    for (let w = 0; w < 10; w++) {
      await sleep(1000);
      const fu = previewOf(page)?.url() ?? '';
      if (fu && new URL(fu).pathname.replace(/\/$/, '') === `/${urlId}`) { item = items.nth(i); break; }
    }
    if (item) break;
  }
  if (!item) throw new Error(`could not select /${urlId} in the pages panel`);
  await item.hover();
  await item.locator('xpath=ancestor-or-self::*[@data-test="grouped-list-item"][1]').locator('[data-test="collection-settings"]').first().click({ timeout: 15000 });
  await sleep(3000);
  // The settings must be for this page: its URL Slug field shows the address.
  const slug = await page.getByRole('textbox', { name: 'URL Slug', exact: true }).first().inputValue().catch(() => '');
  if (slug.replace(/^\//, '') !== urlId) throw new Error(`refused: the open settings are for "${slug}", not /${urlId}`);
  await page.getByRole('button', { name: /^delete page$/i }).filter({ visible: true }).first().click({ timeout: 10000 });
  await sleep(1500);
  const confirm = await snapshot(page, 'delete-confirm');
  console.log('  confirm dialog buttons:', JSON.stringify(confirm.controls.filter((c) => c.tag === 'button' && /delete|confirm|cancel|ok/i.test(`${c.text} ${c.label}`)).map((c) => c.text || c.label)));
  await page.getByRole('button', { name: /^(delete|confirm|yes, delete|ok)$/i }).filter({ visible: true }).last().click({ timeout: 10000 });
  await sleep(3000);
  const after = await pageList(page);
  await page.close();
  return { deleted: !after.some((p) => p.url === urlId) };
}

/** Adds a Shape block to the first section of a tool-made page and maps its Edit panel. Not saved. */
async function exploreShape() {
  const urlId = process.argv[3] ?? 'zz-lumen-home';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const frame = await openBlockMenu(page, 0);
    await pickBlockType(frame, 'Shape');
    await sleep(3000);
    const before = await snapshot(page, 'shape-added');
    await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
    await sleep(2500);
    const panel = await snapshot(page, 'shape-panel');
    printNew(before, panel, 'Shape block Edit panel');
    console.log('  fields:', JSON.stringify((await page.evaluate(inputFields)).filter((x) => x.type !== 'checkbox').slice(0, 14)));
    // The Design tab usually holds colour, stroke and corners.
    const design = page.getByRole('tab', { name: /^design$/i }).or(page.getByRole('button', { name: /^design$/i })).filter({ visible: true }).first();
    if (await design.count()) {
      await design.click().catch(() => {});
      await sleep(2000);
      const d = await snapshot(page, 'shape-design');
      printNew(panel, d, 'Shape block Design tab');
      console.log('  fields:', JSON.stringify((await page.evaluate(inputFields)).filter((x) => x.type !== 'checkbox').slice(0, 14)));
    }
    await page.keyboard.press('Escape');
    await exitWithoutSaving(page);
  } finally {
    await hidden.close(); // nothing was saved
  }
}

async function addCodeBlock() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const marker = 'zz-practice-code';
  const html = `<div class="${marker}" style="padding:14px 18px;border-radius:999px;background:#eee;display:inline-flex;gap:8px;align-items:center;font:600 13px/1 system-ui"><span style="width:8px;height:8px;border-radius:50%;background:#2f5a43"></span>ZZ practice code block</div>`;
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const before = await snapshot(page, 'before-code');
    const frame = await openBlockMenu(page);
    await pickBlockType(frame, 'Code');
    await sleep(4000);
    const after = await snapshot(page, 'code-added');
    printNew(before, after, 'After adding a Code block (editor)');
    // Where can the code be typed? Look for a code editor or text area in the editor and in the page.
    const where = async (c) => c.evaluate(() => [...document.querySelectorAll('textarea, .cm-content, .CodeMirror, [contenteditable="true"], .monaco-editor')]
      .filter((e) => e.getBoundingClientRect().width > 0)
      .map((e) => ({ tag: e.tagName.toLowerCase(), cls: String(e.className).slice(0, 60), label: e.getAttribute('aria-label') })));
    // Select the new code block and open it with the toolbar's Edit (pencil) button.
    const f = previewOf(page);
    const fbox = await (await f.frameElement()).boundingBox();
    const r = await f.evaluate(() => {
      const el = [...document.querySelectorAll('section[data-section-id] .fe-block')].filter((e) => !e.closest('footer, header')).find((e) => e.querySelector('[data-definition-name="website.components.code"], .sqs-block-code'));
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    });
    console.log('Code block on the page:', JSON.stringify(r));
    if (r) {
      await page.mouse.click(fbox.x + r.x + r.width / 2, fbox.y + r.y + r.height / 2);
      await sleep(1200);
      const labels = await page.evaluate(() => [...document.querySelectorAll('button')].filter((x) => x.getBoundingClientRect().width > 0 && x.getAttribute('aria-label')).map((x) => x.getAttribute('aria-label')).slice(-14));
      console.log('Toolbar now:', JSON.stringify(labels));
      await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 }).catch((e) => console.log('Edit button:', e.message.split('\n')[0]));
      await sleep(2500);
      await snapshot(page, 'code-editor-open');
      console.log('Code inputs after Edit (editor):', JSON.stringify(await where(page)));
      console.log('Code inputs after Edit (page):', JSON.stringify(await where(previewOf(page))));
    }
    await page.keyboard.press('Escape');
    await exitWithoutSaving(page);
  } finally {
    await hidden.close();
  }
}

async function moveTextBlock() {
  const urlId = process.argv[3] ?? 'new-page-1';
  const [col, row] = [Number(process.argv[4] ?? 14), Number(process.argv[5] ?? 4)];
  const text = 'ZZ practice text block';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const page = await enterEdit(ctx, urlId);
    const r = await moveBlock(page, { text, col, row });
    console.log(`Grid: ${r.grid.columns} columns, ${r.grid.rows} rows. Block now at column ${r.now.col}, row ${r.now.row} (asked for ${col}, ${row})`);
    await snapshot(page, 'block-moved');
    const saved = await saveAndRead(ctx, page, urlId);
    const blk = (saved[0]?.blocks ?? []).find((b) => b.text.includes(text));
    const ok = blk && Number(blk.col.split('/')[0]) === col && Number(blk.row.split('/')[0]) === row;
    console.log(ok ? `CHECK OK: saved at column ${blk.col}, row ${blk.row}` : `CHECK FAILED: saved at column ${blk?.col}, row ${blk?.row}`);
  } finally {
    await hidden.close();
  }
}

async function renamePracticePage() {
  const [from, to] = [process.argv[3], process.argv[4]];
  const { hidden, ctx } = await practiceBrowser();
  try {
    const r = await renamePage(ctx, from, to, process.argv[5] ?? null);
    console.log('Buttons near the end of the settings panel:', r.buttons.join(' | '));
    console.log(r.renamed ? `CHECK OK: renamed to "${to}" (/${r.renamed.url})` : `CHECK FAILED: no page named "${to}" in the editor data`);
  } finally {
    await hidden.close();
  }
}

const STEPS = { 'explore-add-page': exploreAddPage, 'explore-add-blank': exploreAddBlank, 'create-page': createPracticePage, rename: renamePracticePage, 'explore-edit': exploreEdit, 'explore-add-section': exploreAddSection, 'add-blank-section': addBlankSection, 'explore-add-block': exploreAddBlock, 'add-text': addTextBlock, 'move-text': moveTextBlock, 'resize-text': resizeTextBlock, 'remove-empty': removeEmptyBlocks, 'explore-code': addCodeBlock, 'add-code': addCodeBlockStep, 'add-components': addComponentsStep, 'add-button': addButtonStep, 'button-link': setButtonLinkStep, 'add-image': addImageStep, 'section-theme': sectionThemeStep, 'explore-fonts': exploreFontPicker, 'explore-palette': explorePalette, 'explore-shape': exploreShape, 'set-palette': setPaletteStep, 'set-font': setFontStep, 'explore-styles': exploreSiteStyles, 'explore-customize': exploreStylesCustomize, 'add-rich-text': addRichTextStep };
if (process.argv[1] && path.basename(process.argv[1]) === 'practice.js') {
  const step = STEPS[process.argv[2]];
  if (!step) console.log(`Steps: ${Object.keys(STEPS).join(', ')}`);
  else step().catch((e) => { console.error('Practice step failed:', e.message.split('\n')[0]); process.exitCode = 1; });
}

/**
 * MOBILE VIEW: sets section `sectionIndex`'s PHONE Row Count and returns the rows the section then has.
 * Measured 25 Nov: in Mobile View every section shows its own "Open Section Settings" button at once, in page
 * order, so "the first visible one" is section 1's (rows went to the wrong section, or the step failed after
 * 22 s). Here the section is scrolled into view (Mobile View scrolls like a normal page), ITS button is
 * pressed by index, and the panel must show this section's current rows before anything is typed. The field is
 * focused in the page (a click on it timed out while the panel slid in). About 5 s.
 * Returns the row count reached (the editor keeps the rows its blocks need, so it can be more than asked).
 */
export async function setPhoneRows(page, sectionIndex, rows) {
  const rowsAll = () => previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('header, footer')).map((s) => { const g = s.querySelector('.fluid-engine'); return g ? getComputedStyle(g).gridTemplateRows.split(' ').length : 0; })).catch(() => null);
  const before = await rowsAll();
  if (!before || before[sectionIndex] == null) throw new Error(`section ${sectionIndex + 1} is not on the page`);
  if (before[sectionIndex] === rows) return rows;
  if ((await previewOf(page).evaluate(() => innerWidth).catch(() => 9999)) > 600) throw new Error('not in Mobile View: the phone Row Count is not touched');
  const close = async () => { await page.keyboard.press('Escape').catch(() => {}); await sleep(700); };
  await previewOf(page).evaluate((i) => [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i].scrollIntoView({ block: 'start' }), sectionIndex);
  await sleep(700);
  const btns = page.locator('[data-test="toolbar-button-settings"]');
  const n = await btns.count();
  if (n !== before.length) throw new Error(`Mobile View shows ${n} section settings buttons for ${before.length} sections: the section cannot be told by its index`);
  await btns.nth(sectionIndex).evaluate((el) => el.click());
  const box = page.getByRole('textbox', { name: 'Row Count' }).or(page.getByLabel('Row Count')).filter({ visible: true }).first();
  let shown = NaN;
  for (let k = 0; k < 40 && !Number.isFinite(shown); k++) {
    if (await box.count().catch(() => 0)) shown = Number(await box.inputValue().catch(() => NaN));
    if (Number.isFinite(shown)) break;
    if (k === 8 || k === 20) { const design = page.getByRole('button', { name: /^design$/i }).or(page.getByRole('tab', { name: /^design$/i })).filter({ visible: true }).first(); if (await design.count().catch(() => 0)) await design.evaluate((el) => el.click()).catch(() => {}); }
    await sleep(250);
  }
  if (!Number.isFinite(shown)) { await close(); throw new Error(`the settings of section ${sectionIndex + 1} did not show a Row Count field`); }
  if (shown !== before[sectionIndex]) { await close(); throw new Error(`the settings that opened show ${shown} rows: not section ${sectionIndex + 1} (${before[sectionIndex]} rows); nothing typed`); }
  let now = shown;
  for (let attempt = 1; attempt <= 3 && now !== rows; attempt++) {
    await box.evaluate((el) => { el.focus(); el.select(); });
    await sleep(150);
    await page.keyboard.insertText(String(rows));
    await page.keyboard.press('Enter');
    await sleep(1300);
    now = Number(await box.inputValue().catch(() => NaN));
  }
  const after = await rowsAll();
  const wrong = after ? after.findIndex((r, k) => k !== sectionIndex && r !== before[k]) : -1;
  if (wrong >= 0) {
    // Another section took the value: its own rows go back (the open panel is that section's), then this fails.
    await box.evaluate((el) => { el.focus(); el.select(); }).catch(() => {}); await page.keyboard.insertText(String(before[wrong])); await page.keyboard.press('Enter'); await sleep(1300);
    await close();
    throw new Error(`the rows went to section ${wrong + 1}, not ${sectionIndex + 1} (put back to ${before[wrong]})`);
  }
  await close();
  return after?.[sectionIndex] ?? now;
}
