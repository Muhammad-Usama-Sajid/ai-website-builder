// SHARED BROWSER HEALTH (16 Dec 2026, orla: the shared browser on 9555 answered /json/version, but every full connect
// hung for 60 s; the About, Contact and In Sync fix rounds each stopped with "shared browser 9555 hangs on connect" and
// were LEFT FOR the tool chat. Nothing could go on until a chat restarted it by hand). Now the worker checks it each
// minute (plain code): a real connect (the way every tool connects). TWO hung connects in a row = the SAFE restart
// (browser-restart.mjs: only when no save, build or heavy run is live; it holds the save lock), then the tab watchdog
// starts again. A browser that is simply not there is not this check's job (resume-all.ps1 starts it).
// State + log: data/builder/browser-health.json, data/builder/browser-health.log.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const HUNG_IN_A_ROW = 2;
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

/** One real connect (Playwright connectOverCDP, like the tools), closed at once. -> { ok, ms, why } */
export async function probeConnect(cdp, { timeoutMs = 60000 } = {}) {
  const t0 = Date.now();
  try {
    const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright-core');
    const b = await chromium.connectOverCDP(cdp, { timeout: timeoutMs });
    await b.close().catch(() => {}); // a CDP connection: this only disconnects
    return { ok: true, ms: Date.now() - t0 };
  } catch (e) { return { ok: false, ms: Date.now() - t0, why: String(e.message).split('\n')[0] }; }
}
const answers = (cdp) => fetch(`${cdp}/json/version`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok).catch(() => false);

/**
 * One health tick. -> 'ok' | 'down' (not there: not this check's job) | 'hung n' | 'restarted' | 'refused: <why>' | 'failed: <why>'
 * All parts can be given (tests): up(cdp), probe(cdp), restart(), refusal(), after() (e.g. start the tab watchdog).
 */
export async function healthTick({ data = DATA, cdp = null, up = answers, probe = probeConnect, restart = null, refusal = null, after = startWatchdog, now = () => new Date() } = {}) {
  const info = readJson(path.join(data, 'builder', 'shared-browser.json'), {}) ?? {};
  const url = cdp ?? `http://127.0.0.1:${Number(info.port ?? 9555)}`;
  const sf = path.join(data, 'builder', 'browser-health.json'); fs.mkdirSync(path.dirname(sf), { recursive: true });
  const st = readJson(sf, {}) ?? {};
  const log = (m) => { try { fs.appendFileSync(path.join(data, 'builder', 'browser-health.log'), `${now().toISOString()} ${m}\n`); } catch { /* only a log */ } };
  const save = (s) => fs.writeFileSync(sf, JSON.stringify({ ...s, at: now().toISOString() }));
  if (!(await up(url))) { save({ hung: 0 }); return 'down'; }
  const p = await probe(url);
  if (p.ok) { if (st.hung) log(`connect works again (${p.ms} ms) after ${st.hung} hung check(s)`); save({ hung: 0 }); return 'ok'; }
  const hung = (st.hung ?? 0) + 1; log(`HUNG: the browser answers, but a full connect failed after ${p.ms} ms (${p.why}); ${hung} in a row`);
  if (hung < HUNG_IN_A_ROW) { save({ hung }); return `hung ${hung}`; }
  const BR = (restart && refusal) ? null : await import('./browser-restart.mjs');
  const why = (refusal ?? (() => BR.restartRefusal(BR.restartFacts({ data }))))();
  if (why) { log(`no restart: ${why}`); save({ hung }); return `refused: ${why}`; }
  try {
    await (restart ?? (() => BR.restartBrowser({ log, data })))();
    log(`RESTARTED the shared browser after ${hung} hung connects (safe restart: no save, build or heavy run was live)`);
    try { after?.(url); } catch { /* the watchdog is extra */ }
    save({ hung: 0, lastRestart: now().toISOString() }); return 'restarted';
  } catch (e) { log(`restart failed: ${e.message}`); save({ hung }); return `failed: ${e.message}`; }
}

/** The tab watchdog for the (new) browser: it ends with its browser, so a restart starts it again. */
export function startWatchdog(cdp) {
  spawn(process.execPath, [path.join(ROOT, 'squarespace', 'tab-watchdog.mjs'), cdp], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  healthTick().then((r) => console.log(`shared browser: ${r}`));
}
