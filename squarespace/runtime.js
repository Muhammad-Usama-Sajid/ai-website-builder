// The builder's safety layer: its rules (dos and don'ts), error handling, memory, run journal,
// lock and stop switch. Every editor step goes through `step()`.
//
//   data/builder/memory.json   what the tool has learned: each step's successes, failures, timings, lessons
//   data/builder/runs/*.json   one journal per run: every step, how long it took, what went wrong
//   data/builder/evidence/     screenshot + notes for each failure
//   data/builder/STOP          create this file (or press Stop on the Live view) to stop a run safely
import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { DATA } from '../server/util.js';

const DIR = path.join(DATA, 'builder');
const MEMORY = path.join(DIR, 'memory.json');
const STOP = path.join(DIR, 'STOP');
fs.mkdirSync(path.join(DIR, 'runs'), { recursive: true });
fs.mkdirSync(path.join(DIR, 'evidence'), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };

// ---------------------------------------------------------------- rules (dos and don'ts)

/**
 * The rules the tool works by. The "never" rules are enforced in code (below and in the route
 * guards); the "always" rules describe how each step is written. Shown on the Live view.
 */
export const RULES = {
  never: [
    'Write to any site other than the one this run is allowed to change (the practice site, or the client site named for the build).',
    'Press Delete Page, Set as Homepage, Publish, or change the domain or billing.',
    'Edit the site header or footer, or blocks the tool did not create in this run.',
    'Change Site Styles without first writing down the current values so they can be put back.',
    'Keep going after something unexpected: stop, keep the evidence, leave unsaved work unsaved.',
    'Run two builds on the same site at the same time.',
    'Press DELETE in the picture/asset library (it removes the file from the whole site); only tick a picture and press its add button.',
  ],
  always: [
    'Track every block by its own Squarespace id, never by guessing from the screen.',
    'Place and size a text or code block while it is empty, then fill it (full blocks resize to their content).',
    'Scroll with the mouse wheel in edit mode (the editor ignores scrolling from code).',
    'Click a block only where it is on top (other blocks can overlap it).',
    'Save after every section, and check the saved page against the plan.',
    'Retry slow steps (Squarespace is sometimes slow) before calling them failures.',
    'Choose an image block\'s picture before sizing it (an empty image block does not grow taller).',
    'Close every pop-up (library, menus, panels) before the next step; an open one blocks Add Block.',
  ],
};

/** Button names the tool must never press (checked by `guardClick`). */
const FORBIDDEN = [/delete page/i, /set as homepage/i, /^publish/i, /remove section/i, /delete site/i, /transfer/i, /billing/i, /domain/i, /edit site (header|footer)/i, /^delete$/i];

/** Throws if a control's name is one the tool must never press, unless `allow` names the exception. */
export function guardClick(name, allow = null) {
  const hit = FORBIDDEN.find((re) => re.test(String(name)));
  if (hit && !(allow && allow.test(String(name)))) throw new RuleError(`refused to press "${name}" (a "never" rule)`);
}

/** Hosts this run may change. Everything else is read-only (enforced by the route guard). */
let allowedHosts = new Set();
export function allowWrites(...hosts) { allowedHosts = new Set(hosts.filter(Boolean).map((h) => new URL(h.startsWith('http') ? h : `https://${h}`).hostname)); }
export function writesAllowed(host) { return allowedHosts.has(host); }

export class RuleError extends Error {}
export class StoppedError extends Error {}
/**
 * Squarespace refused to save ("Couldn't Save Information"): another editor session on the same site
 * (another tool browser, even a read-only one, or the owner's own editor tab) took over. Everything
 * not yet saved is lost. Never retried in place: the stage must end and start again in a FRESH editor.
 * Learned 2026-11-21: the tool did not notice the dialog and kept working under it, so every later
 * click failed ("covered everywhere") and nothing more was saved.
 */
export class SaveRefusedError extends Error {}
// A refused save marks only the tab (page) it happened in: in tabs mode the other pages keep building.
// Outside a tab (one page per process) the whole run is marked, as before.
const tabScope = new AsyncLocalStorage();
const runState = { refused: null };
const refusedState = () => tabScope.getStore() ?? runState;
/** Runs fn as one tab: its own "save refused" mark. */
export const runInTab = (fn) => tabScope.run({ refused: null }, fn);

// SAVE QUEUE (owner, 2026-11-23: "first save one then other then other"): several tabs build pages at
// the same time, but their saves go to Squarespace ONE AFTER ANOTHER, the way two people editing
// different pages of one site never press Save at the same moment. Each save waits for the one
// before it to finish, plus a short pause so Squarespace has settled the site's version.
/** A lock shared by all processes (a directory: creating it is atomic). Stale after 3 minutes. */
export async function withFileLock(name, fn) {
  const dir = path.join(DATA, 'builder', `${name}.lock`);
  const t0 = Date.now();
  for (;;) {
    try { fs.mkdirSync(dir); break; } catch {
      try { if (Date.now() - fs.statSync(dir).mtimeMs > 180000) { fs.rmSync(dir, { recursive: true, force: true }); continue; } } catch { /* gone */ }
      await sleep(300);
    }
  }
  // Delay log (owner: note what causes delays): a wait of more than 5s for a shared lock is printed.
  const waited = Date.now() - t0; if (waited > 5000) console.log(`  (waited ${Math.round(waited / 1000)}s for the ${name} queue)`);
  try { return await fn(); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

let saveChain = Promise.resolve();
export function withSaveLock(fn) {
  // Shared browser: the queue spans all worker processes.
  if (process.env.SQSP_SHARED_CDP) return withFileLock('save', async () => { const r = await fn(); await sleep(1500); return r; });
  const run = saveChain.then(() => fn());
  saveChain = run.catch(() => {}).then(() => sleep(1500));
  return run;
}

/** Looks for Squarespace's "Couldn't Save Information" dialog; closes it and marks the run. */
export async function checkSaveRefused(page) {
  const st = refusedState();
  if (st.refused) throw new SaveRefusedError(st.refused);
  if (!page || page.isClosed()) return;
  const box = page.getByText("Couldn't Save Information", { exact: false }).filter({ visible: true });
  if (!(await box.count().catch(() => 0))) return;
  await page.getByRole('button', { name: /^ok$/i }).filter({ visible: true }).first().click({ timeout: 4000 }).catch(() => {});
  st.refused = "Squarespace refused to save (Couldn't Save Information): another editor session was open on this site. Unsaved changes are lost; this step starts again in a fresh editor.";
  learn('Two editor sessions on one site break saving, even when one of them only reads: never open the editor of a site while a build runs there (2026-11-21).');
  throw new SaveRefusedError(st.refused);
}

// ---------------------------------------------------------------- memory

function loadMemory() {
  return readJson(MEMORY, { createdAt: new Date().toISOString(), steps: {}, lessons: [], fonts: null });
}
function saveMemory(m) {
  m.updatedAt = new Date().toISOString();
  fs.writeFileSync(MEMORY, JSON.stringify(m, null, 1));
}

/** Records how a step went: counts, timing, the last error. Timings tune the waits over time. */
export function remember(name, ok, ms, error = null) {
  const m = loadMemory();
  const s = (m.steps[name] ??= { ok: 0, failed: 0, retried: 0, avgMs: null });
  if (ok) { s.ok += 1; s.lastOk = new Date().toISOString(); s.avgMs = s.avgMs == null ? ms : Math.round(s.avgMs * 0.8 + ms * 0.2); }
  else { s.failed += 1; s.lastFail = new Date().toISOString(); s.lastError = String(error ?? '').slice(0, 300); }
  saveMemory(m);
}

/** Adds a lesson (once): something learned about Squarespace that future runs should know. */
export function learn(lesson, source = 'builder') {
  const m = loadMemory();
  if (!m.lessons.some((l) => l.text === lesson)) { m.lessons.push({ text: lesson, source, at: new Date().toISOString() }); saveMemory(m); }
}

/** How long a step usually takes (ms), to size its timeout: never below `min`. */
export function usualTime(name, min) {
  const avg = loadMemory().steps[name]?.avgMs;
  return Math.max(min, avg ? avg * 3 : min);
}

export function memory() { return loadMemory(); }
export function cacheFonts(list) { const m = loadMemory(); m.fonts = { at: new Date().toISOString(), names: list }; saveMemory(m); }

// ---------------------------------------------------------------- journal, lock, stop

let journal = null;

/** Starts a run: takes the site's lock, opens a journal. Call `endRun` when finished. */
export function startRun(kind, site, details = {}) {
  const host = new URL(site.startsWith('http') ? site : `https://${site}`).hostname;
  // LOCK_SCOPE (set by the parallel page runner) gives each page its own lock: builds on DIFFERENT
  // pages of one site may run together, two on the same page never. A whole-site run still blocks all.
  // Shared browser (parallel pages): the runner gives each page ONE worker, so a step never takes the
  // whole-site lock (24 Nov: one page's phone step held it for 28 min and every CSS save was refused).
  const scope = String(process.env.LOCK_SCOPE ?? (process.env.SQSP_SHARED_CDP ? `shared-${kind}-${process.pid}` : '')).replace(/[^a-z0-9-]/gi, '');
  const siteLock = path.join(DIR, `lock-${host}.json`);
  const lock = scope ? path.join(DIR, `lock-${host}--${scope}.json`) : siteLock;
  for (const f of new Set([lock, siteLock])) {
    const held = readJson(f, null);
    // The build runner's own page steps (its child processes) work under the runner's lock.
    if (held && Date.now() - Date.parse(held.at) < 3 * 3600e3 && held.pid !== process.pid && held.pid !== process.ppid && isAlive(held.pid)) {
      throw new RuleError(`another build is already working on ${host}${f === lock && scope ? ` (${scope})` : ''} (started ${held.at}); two builds must not edit the same page`);
    }
  }
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), kind }));
  // A fresh run starts un-stopped; a page run started by the parallel runner leaves the switch alone
  // (the runner clears it once at its own start, so Stop reaches every page at once).
  if (!scope && fs.existsSync(STOP)) fs.unlinkSync(STOP);
  const id = new Date().toISOString().replace(/[:.]/g, '-');
  journal = { id, kind, site: host, details, startedAt: new Date().toISOString(), steps: [], result: null, file: path.join(DIR, 'runs', `${id}-${kind}.json`), lock };
  writeJournal();
  return journal;
}

/**
 * Another LIVE build working on this site right now (a lock held by another running process), or null.
 * Opening the site's editor in another browser while it runs makes its saves fail, so every tool
 * browser asks this first (2026-11-21).
 */
export function siteBusy(site) {
  const host = new URL(site.startsWith('http') ? site : `https://${site}`).hostname;
  for (const name of fs.readdirSync(DIR).filter((n) => n.startsWith(`lock-${host}`) && n.endsWith('.json'))) {
    const held = readJson(path.join(DIR, name), null);
    if (held && held.pid !== process.pid && held.pid !== process.ppid && Date.now() - Date.parse(held.at) < 3 * 3600e3 && isAlive(held.pid)) return { ...held, file: name };
  }
  return null;
}

export function endRun(result) {
  if (!journal) return;
  journal.result = result;
  journal.finishedAt = new Date().toISOString();
  writeJournal();
  try { fs.unlinkSync(journal.lock); } catch { /* already gone */ }
  journal = null;
}

function writeJournal() { if (journal) fs.writeFileSync(journal.file, JSON.stringify({ ...journal, file: undefined, lock: undefined }, null, 1)); }

function isAlive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }

/** Throws if the owner asked the run to stop (the STOP file, or Stop on the Live view). */
export function checkStop() {
  if (fs.existsSync(STOP)) throw new StoppedError('stopped by the owner');
  const st = refusedState();
  if (st.refused) throw new SaveRefusedError(st.refused);
}

// ---------------------------------------------------------------- error handling

/** Errors worth trying again: Squarespace being slow, a frame being rebuilt, a button not shown yet. */
const TRANSIENT = /timeout|timed out|detached|target closed|not visible|did not appear|did not show|went away|not ready|navigation|net::|ERR_/i;

/**
 * Runs one named step with the safety layer: checks the stop switch, retries transient errors
 * (with growing pauses), records the result in memory and the journal, and on a final failure keeps
 * evidence (a screenshot of `page` and the error) before passing the error on in plain words.
 */
export async function step(name, fn, { page = null, retries = 2, label = name } = {}) {
  checkStop();
  await checkSaveRefused(page);
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const started = Date.now();
    try {
      const out = await fn(attempt);
      remember(name, true, Date.now() - started);
      journal?.steps.push({ step: label, ok: true, ms: Date.now() - started, attempt });
      if (attempt > 0) learn(`"${name}" can fail on the first try and succeed when tried again (Squarespace slow).`);
      writeJournal();
      return out;
    } catch (e) {
      lastError = e;
      if (e instanceof SaveRefusedError) throw e; // the stage must start again in a fresh editor
      if (e instanceof RuleError || e instanceof StoppedError) break; // never retried
      await checkSaveRefused(page); // a refused save under this failure: stop now (it throws)
      const transient = TRANSIENT.test(e.message);
      journal?.steps.push({ step: label, ok: false, ms: Date.now() - started, attempt, error: e.message.split('\n')[0] });
      writeJournal();
      if (!transient || attempt === retries) break;
      const m = loadMemory();
      (m.steps[name] ??= { ok: 0, failed: 0, retried: 0, avgMs: null }).retried += 1;
      saveMemory(m);
      await sleep(2000 * (attempt + 1));
    }
  }
  remember(name, false, 0, lastError?.message);
  const evidence = await keepEvidence(name, page, lastError).catch(() => null);
  const err = new Error(`${label} failed: ${lastError?.message?.split('\n')[0]}${evidence ? ` (evidence: ${evidence})` : ''}`);
  err.cause = lastError;
  throw err;
}

async function keepEvidence(name, page, error) {
  const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${name.replace(/\W+/g, '-')}`;
  const base = path.join(DIR, 'evidence', id);
  fs.writeFileSync(`${base}.json`, JSON.stringify({ step: name, error: String(error?.stack ?? error).slice(0, 4000), at: new Date().toISOString() }, null, 1));
  if (page && !page.isClosed()) await page.screenshot({ path: `${base}.jpg`, type: 'jpeg', quality: 55, timeout: 8000 });
  return path.relative(DATA, `${base}.jpg`).replace(/\\/g, '/');
}
