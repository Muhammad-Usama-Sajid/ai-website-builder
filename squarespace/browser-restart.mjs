// SAFE RESTART OF THE SHARED BROWSER (owner 9 Dec 2026, after the Stacy Services build: Squarespace answered in 35-121 s
// and with 503 while several chats used the shared browser). It restarts ONLY when no chat is mid-save or mid-run:
//   - no save in progress (the cross-process save lock data/builder/save.lock, runtime.js withSaveLock),
//   - no live build lock (data/builder/lock-*.json of a running process),
//   - no live heavy run on any site (site-pace.mjs: a build, the full test, a finish check, a map probe).
// While it restarts it HOLDS the save lock, so no save can start. Closing the browser never saves anything.
//
//   node squarespace/browser-restart.mjs --check     only say whether a restart is safe now (and why not)
//   node squarespace/browser-restart.mjs             restart it when safe (else: refused, nothing done)
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { liveHeavyRuns } from './site-pace.mjs';
import { buildRunning } from './probe-page-calls.mjs';
import { withFileLock } from './runtime.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** Why a restart is NOT safe now (pure), or null. saveLockAgeMs = age of the save lock (null = none). */
export function restartRefusal({ saveLockAgeMs = null, build = null, heavy = [] } = {}) {
  const why = [];
  if (saveLockAgeMs != null && saveLockAgeMs < 180000) why.push(`a save is in progress (the save lock is ${Math.round(saveLockAgeMs / 1000)} s old)`);
  if (build) why.push(`a build is running (${build.file ?? 'lock'}, pid ${build.pid}, since ${build.at})`);
  for (const h of heavy) why.push(`${h.name} works on ${h.host} (pid ${h.pid}, since ${h.at})`);
  return why.length ? `BROWSER RESTART REFUSED (nothing done): ${why.join('; ')}. Try again when they are finished.` : null;
}

/** The facts the refusal is made from (reads data/builder). */
export function restartFacts({ data = DATA } = {}) {
  const lock = path.join(data, 'builder', 'save.lock');
  let saveLockAgeMs = null; try { saveLockAgeMs = Date.now() - fs.statSync(lock).mtimeMs; } catch { /* no save running */ }
  return { saveLockAgeMs, build: buildRunning({ dir: path.join(data, 'builder') }), heavy: liveHeavyRuns({ data }) };
}

const up = (cdp) => fetch(`${cdp}/json/version`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok).catch(() => false);

async function closeChrome(cdp) {
  try {
    const { webSocketDebuggerUrl } = await (await fetch(`${cdp}/json/version`, { signal: AbortSignal.timeout(5000) })).json();
    const ws = new WebSocket(webSocketDebuggerUrl);
    await new Promise((res) => { ws.onopen = () => { ws.send(JSON.stringify({ id: 1, method: 'Browser.close' })); setTimeout(res, 500); }; ws.onerror = () => res(); setTimeout(res, 5000); });
  } catch { /* already gone */ }
  for (let i = 0; i < 30 && (await up(cdp)); i++) await sleep(500);
}

export async function restartBrowser({ log = console.log, data = DATA } = {}) {
  const info = readJson(path.join(data, 'builder', 'shared-browser.json'), {}) ?? {};
  const port = Number(info.port ?? 9555); const cdp = `http://127.0.0.1:${port}`;
  const why = restartRefusal(restartFacts({ data }));
  if (why) throw new Error(why);
  // hold the save lock: no save can start while the browser is down
  return withFileLock('save', async () => {
    const again = restartRefusal({ ...restartFacts({ data }), saveLockAgeMs: null });
    if (again) throw new Error(again);
    log(`closing the shared browser on ${cdp} (pid ${info.pid ?? '?'}; nothing is saved by closing)`);
    await closeChrome(cdp);
    if (info.pid && alive(info.pid)) { try { process.kill(info.pid); } catch { /* gone */ } }
    const out = fs.openSync(path.join(data, 'builder', 'shared-browser.log'), 'a');
    const child = spawn(process.execPath, [path.join(ROOT, 'squarespace', 'shared-browser.js'), String(port)], { cwd: ROOT, detached: true, stdio: ['ignore', out, out], env: { ...process.env, ...(info.headed ? { SHARED_HEADED: '1' } : {}) }, windowsHide: true });
    child.unref();
    for (let i = 0; i < 120; i++) { if (await up(cdp)) { log(`the shared browser is back on ${cdp} (pid ${child.pid}); its sign-in comes from the tool browser`); return { ok: true, pid: child.pid }; } await sleep(500); }
    throw new Error(`the shared browser did not come back on ${cdp} in 60 s: see data/builder/shared-browser.log`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) { const why = restartRefusal(restartFacts()); console.log(why ?? 'a restart is safe now: no save, build or heavy run is live'); process.exitCode = why ? 1 : 0; }
  else restartBrowser().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
