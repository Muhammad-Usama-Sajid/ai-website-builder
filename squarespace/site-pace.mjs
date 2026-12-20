// SITE PACE (owner 9 Dec 2026, after the Stacy Services build failed 4 times: Squarespace answered in 35-121 s and with
// 503, from several chats calling the same site at once through the shared browser). Shared by ALL processes:
//   - paceWait / paced: calls to one site start at least MIN_GAP_MS apart (across chats), and after a 503 / 429 / no
//     answer / a slow answer every caller backs off (5 s, doubling, at most 2 min) until the site answers fast again;
//   - heavyRun: ONE heavy run per site at a time (a build, the full test, a finish check, a map probe); another waits
//     its turn (default up to 20 min) or stops with "try later" BEFORE it does anything.
// State: data/builder/pace/<host>.json (times) and <host>.heavy.json (the heavy run: pid, name, at).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DATA } from '../server/util.js';

export const MIN_GAP_MS = 400;
export const SLOW_MS = 8000;
export const BACKOFF_FIRST_MS = 5000;
export const BACKOFF_MAX_MS = 120000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const paceDir = (data = DATA) => path.join(data, 'builder', 'pace');
export const hostOf = (site) => { try { return new URL(String(site).startsWith('http') ? site : `https://${site}`).host; } catch { return String(site); } };
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** When the process with this pid started (ms), or null when unknown. Windows reuses pids: a lock whose pid now
 *  belongs to a process that started AFTER the lock was written is an old lock (alexmorgan Contact, 13 Dec 2026: the
 *  dead Home build's pid went to a new chat and every build of the site waited 3 h). */
export function processStartMs(pid) {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${Number(pid)} -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o')`], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
      const t = Date.parse(out.trim()); return Number.isFinite(t) ? t : null;
    }
    const out = execFileSync('ps', ['-o', 'lstart=', '-p', String(Number(pid))], { encoding: 'utf8', timeout: 15000 });
    const t = Date.parse(out.trim()); return Number.isFinite(t) ? t : null;
  } catch { return null; }
}
/** The lock's pid is still the process that wrote it (alive and started before the lock time; 60 s slack). */
export function holderAlive(h, { isAlive = alive, startedAt = processStartMs } = {}) {
  if (!isAlive(h.pid)) return false;
  const t = startedAt(h.pid);
  return !(t != null && t > Date.parse(h.at) + 60000);
}

/** A short cross-process lock (a directory: creating it is atomic; stale after 10 s). */
function locked(dir, name, fn) {
  const d = path.join(dir, `${name}.lock`); fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  for (;;) {
    try { fs.mkdirSync(d); break; } catch {
      try { if (Date.now() - fs.statSync(d).mtimeMs > 10000) { fs.rmSync(d, { recursive: true, force: true }); continue; } } catch { /* gone */ }
      if (Date.now() - t0 > 15000) break; // never hang on a broken lock
      const until = Date.now() + 25; while (Date.now() < until) { /* a short spin: the lock is held for microseconds */ }
    }
  }
  try { return fn(); } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

/** The pace state after one answer (pure): a 503 / 429 / 0 / 5xx or a slow answer doubles the back-off; a fast 2xx ends it. */
export function afterAnswer(state, { status, ms }, now = Date.now()) {
  const s = { nextAt: 0, backoffMs: 0, backoffUntil: 0, ...(state ?? {}) };
  const bad = status === 0 || status === 429 || status >= 500 || ms > SLOW_MS;
  if (bad) { s.backoffMs = Math.min(BACKOFF_MAX_MS, s.backoffMs ? s.backoffMs * 2 : BACKOFF_FIRST_MS); s.backoffUntil = now + s.backoffMs; s.last = { at: new Date(now).toISOString(), status, ms, slow: true }; }
  else if (status >= 200 && status < 400 && ms < SLOW_MS / 4) { s.backoffMs = 0; s.last = { at: new Date(now).toISOString(), status, ms }; }
  return s;
}
/** When the next call may start (pure): after the gap since the last start and after any back-off. */
export const nextStart = (state, now = Date.now()) => Math.max(now, Number(state?.nextAt ?? 0), Number(state?.backoffUntil ?? 0));

/** Waits for this site's turn (across processes). Returns the ms waited. */
export async function paceWait(site, { data = DATA, minGapMs = MIN_GAP_MS, log = null } = {}) {
  const dir = paceDir(data); const host = hostOf(site); const f = path.join(dir, `${host}.json`);
  const start = locked(dir, host, () => { const s = readJson(f, {}); const at = nextStart(s); s.nextAt = at + minGapMs; fs.writeFileSync(f, JSON.stringify(s)); return at; });
  const wait = start - Date.now();
  if (wait > 3000 && log) log(`  (site pace: ${host} is slow or busy; waiting ${Math.round(wait / 1000)} s before the next call)`);
  if (wait > 0) await sleep(wait);
  return Math.max(0, wait);
}
/** Records one answer of the site (status, ms) for every process. */
export function paceAfter(site, answer, { data = DATA } = {}) {
  const dir = paceDir(data); const host = hostOf(site); const f = path.join(dir, `${host}.json`);
  return locked(dir, host, () => { const s = afterAnswer(readJson(f, {}), answer); fs.writeFileSync(f, JSON.stringify(s)); return s; });
}
/** Runs fn (a call to the site that returns { status } or a number) in the site's pace. */
export async function paced(site, fn, opts = {}) {
  await paceWait(site, opts);
  const t0 = Date.now(); let r; let status = 0;
  try { r = await fn(); status = typeof r === 'number' ? r : Number(r?.status ?? 200); return r; }
  finally { paceAfter(site, { status, ms: Date.now() - t0 }, opts); }
}
/** tab.evaluate(fn, arg) in the pace of the tab's site. */
export function pacedEval(tab, fn, arg, opts = {}) {
  let origin = null; try { const u = new URL(tab.url()); if (/^https?:$/.test(u.protocol)) origin = u.origin; } catch { /* no address */ }
  if (!origin || process.env.NODE_TEST_CONTEXT) return tab.evaluate(fn, arg); // a test's fake tab, a file page: no site to pace
  return paced(origin, () => tab.evaluate(fn, arg), opts);
}

/** The heavy run holding the site now (another live process), or null. */
export function heavyHolder(site, { data = DATA, isAlive = alive, startedAt = processStartMs, now = Date.now(), pid = process.pid, ppid = process.ppid, inherited = process.env.SITE_HEAVY_HOLDER } = {}) {
  const h = readJson(path.join(paceDir(data), `${hostOf(site)}.heavy.json`), null);
  // a child process of the holder (any depth: the holder's env goes down to its children) works in the holder's turn
  if (!h?.pid || h.pid === pid || h.pid === ppid || String(inherited ?? '').split(';').includes(`${hostOf(site)}:${h.pid}`) || now - Date.parse(h.at) > 3 * 3600e3 || !holderAlive(h, { isAlive, startedAt })) return null;
  return h;
}
// THE LINE (19 Dec 2026, samleedesign Contact: 7 pages of one site waited for the same turn; whoever polled first won,
// so the Contact finish check stopped "SITE BUSY" twice after 20 min each while newer runs went first). Waiting heavy
// runs stand in a line, <host>.waiting.json [{ pid, name, since, seen, left? }]: when the site is free, only the one
// that waits LONGEST takes it. A waiter counts while it polls (seen < LINE_SEEN_MS ago) and its process lives. One that
// stopped ("SITE BUSY" or killed) keeps its place for KEEP_PLACE_MS: the next run with the SAME name gets its old place.
export const LINE_SEEN_MS = 2 * 60000;
export const KEEP_PLACE_MS = 30 * 60000;
const inLine = (e, now, isAlive) => !e.left && now - Number(e.seen ?? 0) < LINE_SEEN_MS && isAlive(e.pid);
/** The line after one poll of `me` ({ pid, name }) (pure but for isAlive): drops old entries, adds or refreshes me. */
export function joinLine(line, me, { now = Date.now(), isAlive = alive } = {}) {
  let l = (Array.isArray(line) ? line : []).filter((e) => e?.pid && (inLine(e, now, isAlive) || now - Number(e.left ?? e.seen ?? 0) < KEEP_PLACE_MS));
  const mine = l.find((e) => e.pid === me.pid && !e.left);
  if (mine) { mine.seen = now; return l; }
  const kept = l.filter((e) => e.name === me.name && !inLine(e, now, isAlive)).sort((a, b) => a.since - b.since)[0];
  l = l.filter((e) => e !== kept);
  return [...l, { pid: me.pid, name: me.name, since: kept ? kept.since : now, seen: now }];
}
/** The live waiter that is before `pid` in the line (it waits longer), or null (pure but for isAlive). */
export function aheadInLine(line, pid, { now = Date.now(), isAlive = alive } = {}) {
  const mine = (line ?? []).find((e) => e.pid === pid && !e.left); if (!mine) return null;
  return (line ?? []).filter((e) => e.pid !== pid && inLine(e, now, isAlive) && (e.since < mine.since || (e.since === mine.since && e.pid < pid)))
    .sort((a, b) => a.since - b.since)[0] ?? null;
}
/** The line after `pid` stops waiting: took the turn (gone) or stopped (keeps its place for KEEP_PLACE_MS). Pure. */
export const leaveLine = (line, pid, { took = false, now = Date.now() } = {}) =>
  (line ?? []).flatMap((e) => (e.pid !== pid || e.left ? [e] : took ? [] : [{ ...e, left: now }]));

/** ONE heavy run per site: waits for another to end (polls every 15 s, up to waitMs), then runs fn holding the site.
 *  Waiting runs take the site in the order they came (THE LINE above). */
export async function heavyRun(site, name, fn, { data = DATA, waitMs = 20 * 60000, log = console.log, pollMs = 15000, isAlive = alive } = {}) {
  const dir = paceDir(data); const host = hostOf(site); const f = path.join(dir, `${host}.heavy.json`); const wf = path.join(dir, `${host}.waiting.json`);
  const me = { pid: process.pid, name };
  const t0 = Date.now(); let told = false;
  for (;;) {
    const got = locked(dir, `${host}-heavy`, () => {
      const now = Date.now(); const take = () => fs.writeFileSync(f, JSON.stringify({ pid: process.pid, name, at: new Date().toISOString() }));
      const h = heavyHolder(site, { data });
      // a child of the holder (or the holder itself) works in the holder's turn, outside the line (as before)
      if (!h && readJson(f, null)?.pid && heavyHolder(site, { data, pid: -1, ppid: -1, inherited: '' })) { take(); return null; }
      const line = joinLine(readJson(wf, []), me, { now, isAlive });
      const first = h ? null : aheadInLine(line, process.pid, { now, isAlive });
      if (h || first) { fs.writeFileSync(wf, JSON.stringify(line)); return h ?? { pid: first.pid, name: `${first.name} (waits longer, first in the line)`, at: new Date(first.since).toISOString() }; }
      fs.writeFileSync(wf, JSON.stringify(leaveLine(line, process.pid, { took: true }))); take(); return null;
    });
    if (!got) break;
    if (Date.now() - t0 >= waitMs) {
      locked(dir, `${host}-heavy`, () => fs.writeFileSync(wf, JSON.stringify(leaveLine(readJson(wf, []), process.pid))));
      throw new Error(`SITE BUSY: ${got.name} (pid ${got.pid}, since ${got.at}) works on ${host}; ${name} did not start (nothing was done): try later (it keeps its place in the line for ${Math.round(KEEP_PLACE_MS / 60000)} min)`);
    }
    if (!told) { log(`  (site pace: ${got.name} works on ${host}; ${name} waits its turn, up to ${Math.round(waitMs / 60000)} min)`); told = true; }
    await sleep(pollMs);
  }
  const before = process.env.SITE_HEAVY_HOLDER; process.env.SITE_HEAVY_HOLDER = [before, `${host}:${process.pid}`].filter(Boolean).join(';');
  try { return await fn(); } finally { if (before == null) delete process.env.SITE_HEAVY_HOLDER; else process.env.SITE_HEAVY_HOLDER = before; locked(dir, `${host}-heavy`, () => { const h = readJson(f, null); if (h?.pid === process.pid) fs.rmSync(f, { force: true }); }); }
}
/** Every heavy run that is live now (for the browser restart): [{ host, pid, name, at }]. */
export function liveHeavyRuns({ data = DATA, isAlive = alive, startedAt = processStartMs, now = Date.now() } = {}) {
  let names = []; try { names = fs.readdirSync(paceDir(data)).filter((n) => n.endsWith('.heavy.json')); } catch { /* none */ }
  return names.map((n) => ({ host: n.replace(/\.heavy\.json$/, ''), ...readJson(path.join(paceDir(data), n), {}) }))
    .filter((h) => h.pid && now - Date.parse(h.at) < 3 * 3600e3 && holderAlive(h, { isAlive, startedAt }));
}
