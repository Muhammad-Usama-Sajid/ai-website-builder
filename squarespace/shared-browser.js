// ONE shared hidden Chrome for several page workers (2026-11-24): separate browsers each hold their own
// sign-in and Squarespace refuses their saves ("Couldn't Save Information"); tabs of ONE browser share the
// session. Workers connect to it with SQSP_SHARED_CDP=http://127.0.0.1:<port> (practice.js practiceBrowser),
// open their own tabs, and save one at a time through the cross-process save lock (runtime.js).
//   node squarespace/shared-browser.js [port]      (keeps running; stop it to close the browser)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { DATA } from '../server/util.js';
import { toolCookies, clockProblem } from './browser.js';
import { startTabWatchdog, watchdogLogFile } from './leftover-tabs.mjs';

const port = Number(process.argv[2] ?? 9555);
// SHARED_HEADED=1: a real (visible) window. A hidden Chrome stopped laying out the editor's pictures and new
// blocks (25 Nov: every add 'found 0', pictures 0px), a visible one renders them.
// (11 Dec 2026, Wellness Root & Rise: a visible window shows a 15px scrollbar, so a 390px phone page was laid out and
// measured at 375; --hide-scrollbars keeps every width exact, as the hidden Chrome has it)
const headed = process.env.SHARED_HEADED === '1';
const browser = await chromium.launch({ channel: 'chrome', headless: !headed, args: [`--remote-debugging-port=${port}`, ...(headed ? ['--hide-scrollbars', '--window-position=0,0', '--window-size=1720,1080', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] : [])] });
// The default context is the one CDP clients see: sign in there.
const cdp = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const ctx = cdp.contexts()[0];
await ctx.addCookies(await toolCookies());
fs.writeFileSync(path.join(DATA, 'builder', 'shared-browser.json'), JSON.stringify({ port, pid: process.pid, at: new Date().toISOString(), headed }));
// The clock warning goes on the "ready" line itself: complete-site*.sh logs that line into complete.log.
const clock = await clockProblem();
console.log(`shared browser ready on http://127.0.0.1:${port} (pid ${process.pid})${clock ? ` | ${clock}` : ''}`);
// SAFETY NET (1 Dec 2026: 37 tabs open, 34 of them left-over "<site>/robots.txt", pages took 120+ s): every 3 minutes
// a robots.txt / about:blank tab open 20+ min and quiet 10+ min is closed; never another page, never the last tab.
// Always on (the TAB_WATCHDOG=0 switch is removed, W3b G1).
startTabWatchdog(ctx, { logFile: watchdogLogFile(DATA) });
const stop = async () => { try { await browser.close(); } catch { /* closed */ } process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
setInterval(() => {}, 1 << 30);
