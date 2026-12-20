// SAFETY NET FOR LEFT-OVER TABS IN THE SHARED BROWSER (1 Dec 2026). (squarespace/tab-watchdog.mjs is the other net:
// it closes FROZEN tabs that no longer answer; a left-over robots.txt tab still answers, so it never closed them.) The shared browser (127.0.0.1:9555) had 37 tabs
// open, 34 of them "<site>/robots.txt" left by tools that were stopped (a timeout or a killed process never runs its
// finally); pages took over 120 s to load and the finish gate's steps could not run. Every tool closes its tab in a
// finally (test/tab-close.test.js); this closes what a killed tool leaves behind.
//
// The rule (staleTabs): a tab is closed when ALL of these hold
//   - it shows a site's robots.txt (the same-origin base the tools use) or about:blank - NEVER any other page
//     (the editor, a client page, ChatGPT, the board stay open whatever their age);
//   - it has been open 20+ minutes (a tool never needs one that long; a measurement lasts minutes);
//   - nothing loaded in it (no request in it or its frames, no navigation) for 10+ minutes, so a tool still working
//     in it keeps it; after 90 minutes it is closed even when something still loads in it;
//   - at least one tab stays open in the browser.
// It runs every 3 minutes inside shared-browser.js (always on; W3b G1 removed the switch). Closes go to the console and to
// data/builder/leftover-tabs.log.
//   node squarespace/leftover-tabs.mjs [cdpUrl]   (the same net from outside, for a shared browser that started
//                                                  before this existed; stops when that browser closes)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SPARE_MAX_AGE_MS = 20 * 60 * 1000;
export const SPARE_QUIET_MS = 10 * 60 * 1000;
export const SPARE_HARD_MAX_MS = 90 * 60 * 1000;
export const CHECK_EVERY_MS = 3 * 60 * 1000;

/** A tab a tool opens as its base: a site's robots.txt (any query) or about:blank. Nothing else is ever closed. */
export function isSpareTab(url) {
  if (url === 'about:blank') return true;
  try { const u = new URL(url); return (u.protocol === 'https:' || u.protocol === 'http:') && u.pathname === '/robots.txt'; } catch { return false; }
}

/**
 * Which tabs to close. tabs: [{ url, openedAt, lastActive }] (ms times); returns their indexes. When closing all of
 * them would leave fewer than `keep` tabs open, the most recently used ones stay.
 */
export function staleTabs(tabs, { now = Date.now(), maxAgeMs = SPARE_MAX_AGE_MS, quietMs = SPARE_QUIET_MS, hardMaxMs = SPARE_HARD_MAX_MS, keep = 1 } = {}) {
  let pick = tabs.map((t, i) => ({ t, i })).filter(({ t }) => {
    if (!isSpareTab(t.url)) return false;
    const age = now - t.openedAt; const quiet = now - (t.lastActive ?? t.openedAt);
    return age >= hardMaxMs || (age >= maxAgeMs && quiet >= quietMs);
  });
  const room = Math.max(0, tabs.length - keep);
  if (pick.length > room) pick = pick.sort((a, b) => (a.t.lastActive ?? a.t.openedAt) - (b.t.lastActive ?? b.t.openedAt)).slice(0, room); // the most recently used stay
  return pick.map((p) => p.i).sort((a, b) => a - b);
}

/**
 * Watches every tab of a Playwright context (the shared browser's default context) and closes the stale ones every
 * `every` ms. Returns { sweep, stop, info } (sweep() runs one check now).
 */
export function startTabWatchdog(ctx, { log = console.log, every = CHECK_EVERY_MS, logFile = null, clock = Date.now, ...rule } = {}) {
  const info = new Map();
  const track = (p) => {
    if (info.has(p)) return;
    const s = { openedAt: clock(), lastActive: clock() };
    info.set(p, s);
    const active = () => { s.lastActive = clock(); };
    p.on('request', active); p.on('requestfinished', active); p.on('requestfailed', active); p.on('framenavigated', active);
    p.on('close', () => info.delete(p));
  };
  for (const p of ctx.pages()) track(p);
  ctx.on('page', track);
  const say = (t) => { log(t); if (logFile) try { fs.appendFileSync(logFile, `${new Date().toISOString()} ${t}\n`); } catch { /* the log is a convenience */ } };
  const sweep = async () => {
    const pages = ctx.pages().filter((p) => !p.isClosed());
    for (const p of pages) track(p);
    const tabs = pages.map((p) => ({ url: p.url(), ...info.get(p) }));
    const now = clock();
    const close = staleTabs(tabs, { now, ...rule });
    for (const i of close) {
      const t = tabs[i];
      await pages[i].close({ runBeforeUnload: false }).catch(() => {});
      say(`LEFT-OVER TABS: closed a left-over tab ${t.url} (open ${Math.round((now - t.openedAt) / 60000)} min, quiet ${Math.round((now - t.lastActive) / 60000)} min); ${pages.length - close.length} tab(s) left`);
    }
    return close.length;
  };
  const timer = setInterval(() => { sweep().catch((e) => log(`LEFT-OVER TABS: check failed (${String(e?.message ?? e).split('\n')[0]})`)); }, every);
  return { sweep, stop: () => clearInterval(timer), info };
}

export const watchdogLogFile = (dataDir) => path.join(dataDir, 'builder', 'leftover-tabs.log');

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { chromium } = await import('playwright-core');
  const { DATA } = await import('../server/util.js');
  const cdpUrl = process.argv[2] ?? process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555';
  const browser = await chromium.connectOverCDP(cdpUrl, { timeout: 120000 });
  browser.on('disconnected', () => { console.log('LEFT-OVER TABS: the shared browser closed; stopping'); process.exit(0); });
  startTabWatchdog(browser.contexts()[0], { logFile: watchdogLogFile(DATA) });
  console.log(`LEFT-OVER TABS net on ${cdpUrl}: robots.txt / about:blank tabs open ${SPARE_MAX_AGE_MS / 60000}+ min and quiet ${SPARE_QUIET_MS / 60000}+ min are closed (checked every ${CHECK_EVERY_MS / 60000} min)`);
}
