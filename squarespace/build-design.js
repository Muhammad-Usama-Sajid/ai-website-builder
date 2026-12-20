// Builds a client's DESIGN (made on the board, data/clients/<id>/design.json) on the practice site,
// several pages at the same time. No model calls.
//
//   node squarespace/build-design.js <clientId> [--parallel 3] [--pages home,about] [--no-phone]
//   node squarespace/build-design.js <clientId> --restore-styles     put the practice site's own fonts and palette back
//
// 1. Site Styles: the design's palette and fonts (the practice site's own are written down first).
// 2. One page per design page ("ZZ <business> <page>", made one after another: the pages panel is shared).
// 3. The design converter writes each page's build plan (data/copies/d-<id>-<page>/source.json),
//    with client photos from the card's attachments and a labelled stand-in for each stock photo.
// 4. Every page runs build -> phone -> desktop repair in its OWN hidden browser, up to --parallel pages
//    at once (each one only edits its own page).
// 5. A read-only check and a picture of every page.
// Progress is written to data/clients/<id>/build.json (the board shows it) and each page's log to
// data/copies/d-<id>-<page>/run.log. A stopped run carries on where it stopped.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { DATA, readJson } from '../server/util.js';
import { prepareForBuild } from '../server/design/themes.js';
import { siteCss } from '../server/design/treatments.js';
import { pageToSource, footerToSource } from './design-to-source.js';
import { setHeaderButton, headerStyles, buildFooter, footerPhone } from './site-parts.js';
import { saveNow } from './builder.js';
import * as guard from './site-guard.js';
import { practiceBrowser, createBlankPage, renamePage, renameOwnPage, ownPages, enterEdit, setPalette, setSiteFont, PRACTICE } from './practice.js';
import { build as buildStage, phone as phoneStage, settings as repairStage } from './copy-page.js';
import { startRun, endRun, runInTab } from './runtime.js';
import { siteFor } from './site-for.js';
import { applySiteStyles } from './site-styles-data.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STOP = path.join(DATA, 'builder', 'STOP');
const arg = (n, d = null) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : d);
const slugName = (slug) => (slug === '/' ? 'home' : String(slug).replace(/^\//, '').replace(/[^a-z0-9-]+/gi, '-').toLowerCase());
const stamp = () => new Date().toISOString();

const clientId = process.argv[2];
if (!clientId || clientId.startsWith('--')) { console.log('Usage: node squarespace/build-design.js <clientId> [--parallel 3] [--pages home,about] [--no-phone] [--restore-styles]'); process.exit(1); }
const CLIENT = path.join(DATA, 'clients', clientId);
const job = readJson(path.join(CLIENT, 'job.json'));
const design = readJson(path.join(CLIENT, 'design.json'));
if (!job) throw new Error(`no client ${clientId}`);
if (!design?.plan) throw new Error('this card has no design yet: press "Design the site" on the card first');

const STATUS_FILE = path.join(CLIENT, 'build.json');
const status = readJson(STATUS_FILE, { pages: {}, styles: null });
const saveStatus = () => fs.writeFileSync(STATUS_FILE, JSON.stringify({ ...status, updatedAt: stamp() }, null, 1));
const log = (m) => { console.log(m); status.log = [...(status.log ?? []), `${stamp().slice(11, 19)} ${m}`].slice(-80); saveStatus(); };

const plan = prepareForBuild(structuredClone(design.plan));
const business = String(job.brief?.businessName ?? 'Client').replace(/[^\w &'-]/g, '').trim().slice(0, 30) || 'Client';
const short = business.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || clientId;
const only = arg('--pages') ? arg('--pages').split(',').map((s) => s.trim().toLowerCase()) : null;
const pages = plan.pages.map((pg, i) => ({ pg, i, name: slugName(pg.slug) })).filter((p) => !only || only.includes(p.name));
// Pages of ONE site are built one after another: tested 2026-11-21, two editors saving on the same
// site at once get "Couldn't Save Information" from Squarespace (each editor holds the site's version,
// so the other's save is refused). Fix (2026-11-23): tabs of ONE browser (one sign-in) build pages at the
// same time and the save queue (runtime.js withSaveLock) sends their saves one after another.
const ON_PRACTICE = !process.env.SQSP_SITE_URL;
// GUARD (owner, 2026-11-23: the Bloom card said "new" and its pages were built on the practice site,
// because build-design.js was started directly instead of build-card.js). A card that names its own
// site (an address, or "new") is never built on the practice site. Start it with build-card.js,
// which creates or opens the card's site. --practice-test overrides, for tests only.
if (ON_PRACTICE && !process.argv.includes('--practice-test') && !process.argv.includes('--restore-styles')) {
  const where = siteFor(job);
  if (where.kind !== 'practice') {
    console.log(`Refused: this card builds on ${where.kind === 'new' ? 'its own NEW website' : where.url}, not the practice site. Run: node squarespace/build-card.js ${clientId} [options]`);
    process.exit(2);
  }
}
const PARALLEL = Math.max(1, Math.min(10, Number(arg('--parallel', 1)) || 1)); // all pages of a site at once as tabs; their saves are queued

/** A labelled stand-in picture for a stock photo still to be chosen (made once per search phrase). */
async function stockStandIns(queries) {
  const dir = path.join(DATA, 'copies', '_assets');
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (q) => path.join(dir, `stock-${q.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)}.jpg`);
  const missing = [...new Set(queries)].filter((q) => !fs.existsSync(fileOf(q)));
  if (missing.length) {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
      for (const q of missing) {
        await page.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh;background:linear-gradient(135deg,#d9d6cf,#bdb8ad);font:600 44px system-ui;color:#4a463f;text-align:center"><div>Stock photo<br><span style="font-weight:400;font-size:34px">${q.replace(/[<>&]/g, '')}</span></div></body>`);
        await page.screenshot({ path: fileOf(q), type: 'jpeg', quality: 80 });
      }
    } finally { await browser.close(); }
  }
  return fileOf;
}

/** Runs one copy-page.js stage for one page in its own process; resolves with the exit code. */
function runStage(key, stage) {
  return new Promise((resolve) => {
    const out = fs.openSync(path.join(DATA, 'copies', key, 'run.log'), 'a');
    fs.writeSync(out, `\n===== ${stage} ${stamp()} =====\n`);
    const child = spawn(process.execPath, [path.join(HERE, 'copy-page.js'), stage, key], {
      env: { ...process.env, LOCK_SCOPE: key }, stdio: ['ignore', out, out], windowsHide: true,
    });
    child.on('exit', (code) => { fs.closeSync(out); resolve(code ?? 1); });
    child.on('error', () => { fs.closeSync(out); resolve(1); });
  });
}

// TABS mode (--parallel 2 or more): every page works in its own TAB of ONE hidden browser, the way a
// person opens pages side by side. All tabs share one sign-in session, so the security token Squarespace
// renews while editing reaches every tab. (Separate browsers each held their own copy of the sign-in,
// and a save from one was refused: "Couldn't Save Information", 2026-11-21.)
const pageLog = new AsyncLocalStorage();
function routeLogsByPage() {
  const base = console.log;
  console.log = (...a) => {
    const at = pageLog.getStore();
    if (at) fs.appendFileSync(at.file, `${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);
    else base(...a);
  };
}
async function runStageInTab(shared, key, stage) {
  const file = path.join(DATA, 'copies', key, 'run.log');
  fs.appendFileSync(file, `\n===== ${stage} ${stamp()} (tab in the shared browser) =====\n`);
  // runInTab: a refused save stops only this tab, not the other pages building beside it.
  return pageLog.run({ file }, () => runInTab(async () => {
    try {
      await ({ build: buildStage, phone: phoneStage, settings: repairStage })[stage](key, { shared });
      return 0;
    } catch (e) {
      console.log(`Stopped: ${e.message.split('\n')[0]}`);
      return 1;
    }
  }));
}

/** The last useful line of a page's log (shown on the board). */
const lastLine = (key) => {
  try { return fs.readFileSync(path.join(DATA, 'copies', key, 'run.log'), 'utf8').trim().split('\n').filter((l) => l && !l.startsWith('=====')).pop()?.slice(0, 200) ?? ''; } catch { return ''; }
};

async function restoreStyles() {
  const before = status.styles?.before;
  if (!before) throw new Error('no saved styles to put back');
  const { hidden, ctx } = await practiceBrowser();
  try {
    const home = status.pages[pages[0].name]?.urlId;
    if (!home) throw new Error('no page of this build to open the site styles from');
    let page = await enterEdit(ctx, home);
    const back = await setPalette(page, before.palette); await page.close();
    if (!back.after.every((c, i) => c === String(before.palette[i]).toUpperCase())) throw new Error(`the palette did not come back (${back.after.join(' ')})`);
    page = await enterEdit(ctx, home); await setSiteFont(page, 'Headings', before.headings); await page.close();
    page = await enterEdit(ctx, home); await setSiteFont(page, 'Paragraphs', before.paragraphs); await page.close();
    status.styles.applied = false; saveStatus();
    console.log('The practice site has its own fonts and palette again.');
  } finally { await hidden.close(); }
}

async function main() {
  if (process.argv.includes('--restore-styles')) return restoreStyles();
  if (fs.existsSync(STOP)) fs.unlinkSync(STOP); // a fresh run starts un-stopped
  status.status = 'running'; status.startedAt = stamp(); status.finishedAt = null; status.parallel = PARALLEL; status.pid = process.pid;
  status.siteUrl = PRACTICE;
  let shared = null; // tabs mode: the ONE browser all pages (and checks) of this site share
  // The site's lock for the WHOLE run: no other tool browser may open this site's editor meanwhile
  // (a second session breaks saving); this run's own page steps work under it.
  startRun('build-design', PRACTICE, { client: clientId, pages: pages.length, tabs: PARALLEL });
  log(`Building ${pages.length} page(s) of "${business}" on ${ON_PRACTICE ? 'the practice site' : PRACTICE}, ${PARALLEL} at a time`);

  // 1 + 2: styles and pages, one after another (both use the shared site panels).
  const { hidden, ctx } = await practiceBrowser();
  try {
    for (const { pg, name } of pages) {
      // On the practice site pages are marked "ZZ"; on the client's own (or new) site they get their
      // real names, starting "New", so they can never be mistaken for a page the site already has.
      const st = (status.pages[name] ??= ON_PRACTICE
        ? { title: `ZZ ${business} ${pg.title}`, address: `zz-${short}-${name}`, key: `d-${clientId}-${name}`, stage: 'waiting' }
        : { title: `New ${pg.title}`, address: `new-${name}`, key: `d-${clientId}-${name}`, stage: 'waiting' });
      if (!st.urlId) {
        log(`Creating page "${st.title}"`);
        const made = await createBlankPage(ctx, st.title);
        // A page that already had this name is used only if the tool made it.
        if (made.existed && !ownPages().some((o) => o.urlId === made.created?.url)) throw new Error(`the site already has a page called "${st.title}" that the tool did not make; nothing was changed`);
        st.urlId = made.added?.[0]?.url ?? made.named?.url ?? made.created?.url;
        await made.page?.close().catch(() => {});
        if (!st.urlId) throw new Error(`the new page for ${pg.title} was not found`);
        st.named = !!made.existed || !!made.named; // the name typed while creating stuck: nothing to rename
        saveStatus();
      }
      if (!st.named) {
        // A rename that fails (the Page Settings window can be slow to show its fields) must not stop
        // every page of the run: the page builds under its "New Page" name and is renamed next run.
        try {
          const r = await renamePage(ctx, 'New Page', st.title, st.urlId, st.address);
          const before = st.urlId;
          st.urlId = r.renamed?.url ?? st.urlId;
          renameOwnPage(before, st.urlId);
          st.named = true;
        } catch (e) {
          log(`${st.title}: rename failed (${e.message.split('\n')[0]}); building it as "New Page" (/${st.urlId}), renamed on the next run`);
          await Promise.all(ctx.pages().filter((p) => p.url().includes('/config')).map((p) => p.close().catch(() => {})));
        }
        saveStatus();
      }
    }
    // Site Styles after the pages exist: they are opened through one of the tool's own pages.
    const stylePage = status.pages[pages[0].name].urlId;
    // An existing client site (a URL on the card) keeps its live styles: changing them would change
    // every page the visitors see at once. They are set when the new pages replace the old ones.
    if (process.env.SQSP_SITE_KIND === 'card-url' && !status.styles?.applied) {
      if (!status.styles?.skipped) log(`Site Styles left as they are on ${PRACTICE} (a live client site); the design's colours and fonts: ${Object.values(plan.styles.palette).join(' ')}, ${plan.styles.fonts.heading} / ${plan.styles.fonts.body}`);
      status.styles = { ...(status.styles ?? {}), skipped: true };
    } else if (!status.styles?.applied && readJson(path.join(CLIENT, 'foundation.json'))) {
      // THE DEFAULT (CURRENT-METHODS "New site", 1 Dec 2026): site styles by PAGE DATA from foundation.json
      // (site-styles-data.mjs), never the editor's Colors / Fonts panels. Usually already applied in the
      // site-styles step: then nothing differs and nothing is saved. Stacy Doula 1 Dec: the old editor step
      // stopped the base build ("opening Colors: Timeout") on a site whose styles were already set by data.
      const values = readJson(path.join(CLIENT, 'foundation.json'));
      const sizes = readJson(path.join(CLIENT, 'foundation-status.json'))?.sizes ?? null;
      const r = await applySiteStyles(PRACTICE, values, { sizes, log: (...m) => log(m.join(' ')) });
      log(`Site Styles by page data (foundation.json): ${['styles', 'fonts', 'colors'].map((k) => `${k} ${r[k].diffs.length} change(s)`).join(', ')}`);
      status.styles = { ...(status.styles ?? {}), applied: true, by: 'page data', at: stamp() };
      saveStatus();
    } else if (!status.styles?.applied) {
      const p = plan.styles.palette;
      const colours = [p.lightest, p.light, p.accent, p.dark, p.darkest];
      log(`Site Styles: palette ${colours.join(' ')}, fonts ${plan.styles.fonts.heading} / ${plan.styles.fonts.body}`);
      let page = await enterEdit(ctx, stylePage);
      const pal = await setPalette(page, colours); await page.close();
      page = await enterEdit(ctx, stylePage);
      const headBefore = await setSiteFont(page, 'Headings', plan.styles.fonts.heading); await page.close();
      page = await enterEdit(ctx, stylePage);
      const bodyBefore = await setSiteFont(page, 'Paragraphs', plan.styles.fonts.body); await page.close();
      status.styles = { before: status.styles?.before ?? { palette: pal.before, headings: headBefore, paragraphs: bodyBefore }, applied: true, at: stamp() };
      saveStatus();
    }
  } finally { await hidden.close(); }

  // A new build can save its generated shared button CSS. An existing stylesheet needs review.
  const siteCssFile = path.join(CLIENT, 'site.css');
  if (plan.styles.treatments?.buttonArrow && fs.existsSync(siteCssFile) && process.env.SQSP_SITE_KIND !== 'card-url' && !status.siteCss?.applied) {
    if (fs.readFileSync(siteCssFile, 'utf8').trim() !== siteCss(plan.styles).trim()) {
      log('Custom CSS: existing stylesheet needs review. Shared button CSS is pending.');
    } else {
      log('Custom CSS: shared button treatment');
      const code = await new Promise((resolve) => {
        const child = spawn(process.execPath, [path.join(HERE, 'custom-css.js'), siteCssFile], { stdio: 'inherit', env: process.env });
        child.on('close', resolve);
        child.on('error', () => resolve(1));
      });
      if (code === 0) { status.siteCss = { applied: true, at: stamp() }; saveStatus(); }
      else log('Shared button CSS could not be saved. See the CSS log.');
    }
  }

  // Site-wide settings guard: write down every site-wide value now (after the tool's own style changes),
  // so a stray drag that changes the whole site is caught after the step that did it.
  const guardPage = status.pages[pages[0].name].urlId;
  await guard.baseline(clientId, guardPage).then((v) => log(`Site-wide settings saved for the guard (max width ${v.vars['--sqs-site-max-width'] ?? '?'})`)).catch((e) => log(`Guard baseline not saved (${e.message.split(String.fromCharCode(10))[0]})`));
  const guardCheck = async (after) => {
    // In tabs mode the check opens a TAB in the build's own browser (a second browser breaks saving).
    const ch = await guard.check(clientId, guardPage, shared).catch(() => []);
    if (!ch.length) return true;
    status.siteChanged = { after, changes: ch.slice(0, 20), at: stamp() };
    log(`STOPPED: site-wide settings changed during "${after}": ${guard.describe(ch)}. Put them back in Site Styles (or ask the tool), then run again.`);
    fs.writeFileSync(STOP, 'site-wide settings changed');
    return false;
  };

  // 3: build plans (links point at the new pages; photos from the card).
  const addressOf = Object.fromEntries(plan.pages.map((pg) => [pg.slug, status.pages[slugName(pg.slug)]?.urlId]).filter(([, u]) => u));
  const linkFor = (l) => (addressOf[l] ? `/${addressOf[l]}` : l);
  const files = (job.attachments ?? []).filter((a) => a.kind === 'file');
  // A client photo from the card, else one of the card's cleaned logos (logos/logos.json, transparent PNGs) —
  // the design step offers both (compose.js photoFileFor); before 23 Nov the builder only looked at photos.
  const logoList = readJson(path.join(CLIENT, 'logos', 'logos.json'), []);
  const photoFile = (n) => {
    const a = files.find((x) => x.name === n) ?? files.find((x) => x.name.toLowerCase() === String(n).toLowerCase());
    if (a) return path.join(CLIENT, 'files', a.stored);
    const l = logoList.find((x) => x.name.toLowerCase() === String(n).toLowerCase());
    return l && fs.existsSync(l.file) ? l.file : null;
  };
  const queries = pages.flatMap(({ pg }) => pg.sections.flatMap((s) => s.blocks.filter((b) => b.type === 'image' && !(b.source !== 'stock' && b.file && photoFile(b.file))).map((b) => b.query || b.alt || 'photo')));
  const stockFile = await stockStandIns(queries);
  for (const { i, name } of pages) {
    const st = status.pages[name];
    const dir = path.join(DATA, 'copies', st.key);
    fs.mkdirSync(dir, { recursive: true });
    const src = pageToSource(plan, i, { photoFile, stockFile, linkFor });
    // The builder's own record of this page (kept between runs: it knows which sections are done).
    const stateFile = path.join(dir, 'state.json');
    const state = readJson(stateFile, { sections: [] });
    // Sections already built keep the plan they were built with (the builder may have made room for
    // taller text there); only sections still to build take the design's plan.
    const before = readJson(path.join(dir, 'source.json'));
    if (before?.design) src.sections = src.sections.map((sec, k) => (state.sections?.[k]?.done && before.sections?.[k] ? before.sections[k] : sec));
    fs.writeFileSync(path.join(dir, 'source.json'), JSON.stringify({ design: true, client: clientId, page: name, address: st.urlId, name: st.key, readAt: stamp(), sections: src.sections }, null, 1));
    Object.assign(state, { title: st.title, address: st.address, urlId: st.urlId, named: true });
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 1));
    st.notes = src.notes;
    st.sections = src.sections.length;
  }
  saveStatus();

  // 4: every page through its stages, several pages at once.
  // --build-only (owner 30 Nov 2026: "can't we use quick.mjs early?"): only the page-data build; the slow EDITOR
  // stages (phone, settings) are skipped - they held the editor open for hours and every quick.mjs save waited.
  // The page is then finished section by section with quick.mjs (archive/owner-rules/feedback-section-workflow-97.md).
  const stages = process.argv.includes('--build-only') ? ['build']
    : process.argv.includes('--no-phone') ? ['build', 'settings'] : ['build', 'phone', 'settings'];
  // A page whose BUILD FAILED in an earlier run is half-built: it is NOT built again by itself (owner, 28 Nov 2026
  // 23:35: chains that ran build-card.js again and again put WRK HRD's hero on New Home 3 times). Claude looks at the
  // page first; HALF_BUILT_OK=1 then builds it again ONLY with the owner's board comment "OK SWITCH HALF_BUILT_OK"
  // (W3b G1, squarespace/rule-switches.mjs; the duplicate guard still checks every section).
  const halfBuilt = pages.map((p) => p.name).filter((n) => status.pages[n].stage === 'failed' && !status.pages[n].done?.includes('build'));
  const halfOk = halfBuilt.length > 0 && (await import('./rule-switches.mjs')).useSwitch('HALF_BUILT_OK', { asked: process.env.HALF_BUILT_OK === '1', clientId, log });
  if (halfBuilt.length && !halfOk) {
    const msg = `NOT BUILT AGAIN BY ITSELF: ${halfBuilt.map((n) => status.pages[n].title ?? n).join(', ')} (the build failed in an earlier run, so the page may be half-built). Claude looks at it first; a new build of it needs the owner's board comment "OK SWITCH HALF_BUILT_OK" and HALF_BUILT_OK=1.`;
    log(msg);
    (await import('./fast-methods.mjs')).cardComment(clientId, msg);
  }
  const queue = pages.map((p) => p.name).filter((n) => status.pages[n].stage !== 'done' && (halfOk || !halfBuilt.includes(n)));
  const tabs = PARALLEL > 1;
  if (tabs) {
    shared = await practiceBrowser();
    routeLogsByPage();
    log(`Tabs mode: ${PARALLEL} pages at a time in one browser`);
  }
  const run = (key, stage) => (tabs ? runStageInTab(shared, key, stage) : runStage(key, stage));
  const timer = setInterval(() => { for (const n of Object.keys(status.pages)) { const st = status.pages[n]; if (st.stage && !['done', 'waiting', 'failed'].includes(st.stage)) st.now = lastLine(st.key); } saveStatus(); }, 15000);
  const worker = async () => {
    while (queue.length) {
      if (fs.existsSync(STOP)) return;
      const name = queue.shift();
      const st = status.pages[name];
      st.startedAt = stamp(); st.error = null;
      for (const stage of stages) {
        if (st.done?.includes(stage)) continue;
        if (fs.existsSync(STOP)) { st.stage = 'stopped'; saveStatus(); return; }
        st.stage = stage; saveStatus();
        log(`${st.title}: ${stage}`);
        let code = await run(st.key, stage);
        // NO AUTOMATIC RETRY OF A HALF-BUILT PAGE (owner, 28 Nov 2026 23:35: WRK HRD New Home got its hero 3 times after
        // 4 runs). A stopped BUILD stage is reported, never run again by itself: Claude looks at the page first. (The
        // page-data steps inside the build already try again up to 3 times.) Phone and settings change no blocks: they
        // still get one more try.
        if (code !== 0 && stage === 'build' && !fs.existsSync(STOP)) {
          const msg = `${st.title}: the build stopped (${lastLine(st.key)}); NOT tried again by itself (a half-built page is never retried automatically). Claude looks at the page first.`;
          log(msg);
          (await import('./fast-methods.mjs')).cardComment(clientId, msg);
        } else if (code !== 0 && !fs.existsSync(STOP)) { log(`${st.title}: ${stage} stopped (${lastLine(st.key)}); trying once more`); code = await run(st.key, stage); }
        if (code !== 0) {
          st.error = `${stage}: ${lastLine(st.key)}`;
          log(`${st.title}: ${stage} FAILED, ${st.error}`);
          if (stage === 'build') { st.stage = 'failed'; saveStatus(); break; }
          continue; // a failed phone or repair pass still leaves a built page: go on
        }
        st.done = [...new Set([...(st.done ?? []), stage])];
        saveStatus();
        if (!(await guardCheck(`${st.title}: ${stage}`))) { st.stage = 'stopped'; saveStatus(); return; }
      }
      if (st.stage !== 'failed' && !fs.existsSync(STOP)) { st.stage = 'done'; st.finishedAt = stamp(); log(`${st.title}: built`); }
      saveStatus();
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
  } finally {
    clearInterval(timer);
    if (shared) { await shared.hidden.close(); shared = null; }
  }

  // 4b: the parts every page shares, on the card's own site only (never the practice site's header and
  // footer): the header button (text + link to the contact page) and the footer.
  // On a LIVE client site (a URL on the card) the header and footer are site-wide: they change every page the
  // visitors see, so they are set at the END with the site styles, after a backup (owner, 2026-11-25).
  if (process.env.SQSP_SITE_KIND === 'card-url' && !ON_PRACTICE) log('Header button and footer left as they are on this live site; they are changed at the end, with the site styles, after a backup');
  if (!ON_PRACTICE && process.env.SQSP_SITE_KIND !== 'card-url' && !fs.existsSync(STOP)) {
    const homeUrl = status.pages[pages[0].name]?.urlId;
    if (plan.headerButton?.text && !status.header?.done && homeUrl) {
      const want = { text: plan.headerButton.text, link: linkFor(plan.headerButton.link) };
      log(`Header button: "${want.text}" -> ${want.link}`);
      // FAST PATH (default, data/builder/fast-methods-approved): the header through the site's own call (header-footer-data
      // setHeader: one verified save, read back); the editor below only when it fails or is switched off.
      let fastDone = false;
      const fm = await import('./fast-methods.mjs');
      if (fm.fastOn('styles')) {
        // RETRY, THEN THE EDITOR FOR THAT ONE TASK (owner, 28 Nov 2026 23:35): the site's own header call is tried up to
        // 3 times (each reads the header again); only if it still fails, the editor below sets the header button (one
        // task), logged as "EDITOR FOR ONE TASK" and put on the card. OLD_METHOD_ALLOWED=1: one try, then the editor.
        const hf = await import('./header-footer-data.mjs');
        const r = await fm.retryPageData('header button', () => hf.setHeader(PRACTICE, { buttonText: want.text, buttonHref: want.link, showButton: true, log }), { log, tries: fm.oldMethodAllowed() ? 1 : fm.PAGE_DATA_TRIES });
        if (r.ok) { status.header = { done: true, shows: `${want.text} -> ${want.link}`, at: stamp(), by: 'page data' }; log('Header button set (site data, read back)'); fastDone = true; }
        else if (fm.oldMethodAllowed()) log(`Header button by site data FAILED (${r.why}): the editor sets it (OLD_METHOD_ALLOWED=1)`);
        else fm.editorForOneTask('site header', `the header button "${want.text}"`, r.why, { clientId, log });
      }
      const b = fastDone ? null : await practiceBrowser();
      if (b) try {
        let page = await enterEdit(b.ctx, homeUrl);
        await setHeaderButton(page, want);
        await saveNow(page);
        await page.close();
        page = await enterEdit(b.ctx, homeUrl);
        const hs = await headerStyles(page);
        await page.close();
        const ok = hs?.action?.buttonText === want.text && hs?.action?.href === want.link;
        status.header = { done: ok, shows: `${hs?.action?.buttonText} -> ${hs?.action?.href}`, at: stamp() };
        log(ok ? 'Header button set' : `Header button NOT as planned (shows ${status.header.shows})`);
      } catch (e) { log(`Header button not set (${e.message.split(String.fromCharCode(10))[0]})`); } finally { await b.hidden.close(); }
    }
    const foot = footerToSource(plan, { linkFor });
    if (foot && !status.footer?.done && homeUrl) {
      log(`Footer: ${foot.section.blocks.length} blocks`);
      const b = await practiceBrowser(); // a browser of its own: footer mode changes how sections are found
      try {
        const r = await buildFooter(b.ctx, homeUrl, foot.section, { log: (m) => fs.appendFileSync(path.join(DATA, 'copies', status.pages[pages[0].name].key, 'run.log'), `[footer] ${m}
`) });
        // ONE global footer (owner, 2026-11-24): exactly one footer section, holding the design's footer.
        // On a site the tool created, footer content it did not build is the template's, not the design's.
        const created = process.env.SQSP_SITE_KIND === 'created';
        const problem = r.skipped ? (created ? `the new site's footer already had content (${r.skipped}); the design's footer was NOT built` : null)
          : r.sections > 1 ? `the site footer has ${r.sections} sections; only ONE footer section is allowed` : null;
        status.footer = { done: !problem && (!!r.skipped || r.blocks >= r.expected), problem, ...r, at: stamp() };
        log(problem ? `Footer PROBLEM: ${problem}` : r.skipped ? `Footer: ${r.skipped}` : `Footer built: ${r.blocks} of ${r.expected} blocks, 1 footer section`);
        if (!r.skipped) await footerPhone(clientId, homeUrl, foot.section).then(() => log('Footer phone layout set')).catch((e) => log(`Footer phone layout NOT set (${e.message.split(String.fromCharCode(10))[0]})`));
      } catch (e) { log(`Footer not built (${e.message.split(String.fromCharCode(10))[0]})`); } finally { await b.hidden.close(); }
    }
    saveStatus();
    if (status.header || status.footer) await guardCheck('header and footer');
  }

  // 5: read-only check and a picture of each built page (one at a time: they are quick).
  for (const { name } of pages) {
    const st = status.pages[name];
    if (st.stage !== 'done' || fs.existsSync(STOP)) continue;
    st.check = (await runStage(st.key, 'check')) === 0 ? 'done' : `failed: ${lastLine(st.key)}`;
    const c = readJson(path.join(DATA, 'copies', st.key, 'check.json'));
    st.differences = c ? c.sections.reduce((n, s) => n + (s.desktop?.length ?? 0) + (s.phone?.length ?? 0), 0) : null;
    // A page with problems left after the repair is NOT done: the owner sees the list on the card.
    st.problems = c ? c.sections.flatMap((x) => [...(x.desktop ?? []).map((d) => `section ${x.section} desktop: ${d}`), ...(x.phone ?? []).map((d) => `section ${x.section} phone: ${d}`)]).slice(0, 40) : [];
    if (st.differences) log(`${st.title}: ${st.differences} problem(s) left after the repair, e.g. ${st.problems.slice(0, 3).join(' | ')}`);
    st.picture = fs.existsSync(path.join(DATA, 'copies', st.key, 'copy-desktop.jpg')) ? `copies/${st.key}/copy-desktop.jpg` : null;
    saveStatus();
  }
  const stopped = fs.existsSync(STOP);
  const done = pages.filter((p) => status.pages[p.name].stage === 'done').length;
  const withProblems = pages.filter((p) => status.pages[p.name].differences > 0).length;
  status.status = stopped ? 'stopped' : done === pages.length && !withProblems && !status.siteChanged ? 'done' : 'attention';
  status.finishedAt = stamp();
  log(stopped ? 'Stopped by you; run it again to carry on' : `${done} of ${pages.length} page(s) built`);
  endRun(status.status);
}

main().catch((e) => { endRun('failed'); status.status = 'attention'; status.finishedAt = stamp(); log(`Build stopped: ${e.message.split('\n')[0]}`); process.exitCode = 1; });
