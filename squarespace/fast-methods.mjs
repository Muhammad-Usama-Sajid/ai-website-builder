// THE FAST METHODS ARE ALWAYS ON (owner, 26 Nov 2026: "build every fast method"; 28 Nov 2026 night: "completely remove
// the old slow method for now"). The page-data methods (blocks, places, settings, phone, CSS, site styles) run for
// every part, always. The old switches that forced the editor back (FAST_OFF=1, BLOCKS_KEYS=1, SETTINGS_KEYS=1,
// PHONE_KEYS=1, PLACE_KEYS=1, CSS_KEYS=1, STYLES_KEYS=1, a part's *_DATA=0) and OLD_METHOD_ALLOWED=1 are REMOVED
// (work order 3 W3b G1, 3 Dec 2026: "remove each switch that turns a rule off"; squarespace/rule-switches.mjs). The old
// file is in archive/old-slow-method/backup-2026-11-28/squarespace/fast-methods.mjs.
//
// A whole stage or page that the page data cannot do is NOT handed to the editor any more: stopInsteadOfEditor()
// stops the run with a clear message (which page or section, and why). Editor steps that are a normal part of the
// latest method (things the page data cannot do: a text refill, a picture not in the library, button styles, forms)
// stay; they are not the old method.
//
// RETRY, THEN THE EDITOR FOR THAT ONE TASK (owner, 28 Nov 2026 23:35: "try again; if nothing works, use the editor
// for only that specific task"): a refused page-data step is tried again up to 3 times (it re-reads the document
// each time, 2-5 s apart: retryPageData). Only when it still fails, the editor does THAT ONE task (one section's
// blocks, one section's places or phone layout, one style part, the CSS save, the header button), never a whole
// stage. Each such task is logged as "EDITOR FOR ONE TASK: <page>, <task>: <why>" and put on the card
// (editorForOneTask). Where a builder has no per-task editor step, stopInsteadOfEditor() still stops the run.
import fs from 'node:fs';
import path from 'node:path';
import { CLIENTS, newId } from '../server/util.js';
import { signInTrouble, stopAndTell } from './stop-tell.mjs'; // (util.js also sets the shared browser, SQSP_SHARED_CDP)
import { postOnBoard, logInstead } from './board-quiet.mjs';

/** The old editor method is REMOVED (W3b G1): always false. Kept as a function until W6 archives its callers' old paths. */
export const oldMethodAllowed = () => false;

/** Is the fast (page-data) method on for this part? Always (no switch turns it off any more, W3b G1). */
export function fastOn() { return true; }

/** A stop instead of the old editor method. Its name contains "Stop", so the builders' catch blocks pass it on. */
export class OldMethodStop extends Error {
  constructor(message) {
    super(message);
    this.name = 'OldMethodStop';
  }
}

/**
 * Where the old code switched a whole stage or page to the editor: STOP with a clear message instead (always; the
 * OLD_METHOD_ALLOWED switch is removed, W3b G1).
 */
export function stopInsteadOfEditor(where, why, log = console.log) {
  const message = `STOPPED (latest method only): ${where}: ${why}. The old editor method is switched off (owner, 28 Nov 2026), so nothing was handed to the editor. Fix the cause and run again.`;
  log(message);
  throw new OldMethodStop(message);
}

/** How many times a page-data step is tried before the editor does that one task (owner, 28 Nov 2026). */
export const PAGE_DATA_TRIES = 3;
const firstLine = (e) => String(e?.message ?? e).split(String.fromCharCode(10))[0];
/** A stop (OldMethodStop, DUPLICATE GUARD, a "Stopped" run ...) is passed on at once, never tried again. */
export const isStop = (e) => /Stop/.test(String(e?.name ?? '')) || /^(STOPPED|DUPLICATE GUARD)/.test(String(e?.message ?? ''));
/** The wait before try k+1: 2 s, then 4 s (the work order: a short wait of 2-5 s). A caller's wait(k, why) may wait
 *  longer for a lost sign-in (the places step waits 90 s then, as before). */
export const retryWait = (k) => Math.min(5000, 2000 * k);

/**
 * Runs a page-data step up to `tries` times. tryOnce(k) must read the page document again itself (every page-data
 * step here starts with a GET). accept(value) returns null when the result is good, else the reason (e.g. faults
 * left), and the step is tried again. A stop is thrown on at once. A plain failure is never thrown: the result is
 * { ok, value, why, tries }, so the caller can hand THAT ONE task to the editor.
 */
export async function retryPageData(label, tryOnce, { tries = PAGE_DATA_TRIES, accept = () => null, log = console.log, wait = retryWait, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), tell = stopAndTell } = {}) {
  let why = null; let value;
  for (let k = 1; k <= tries; k++) {
    try {
      value = await tryOnce(k);
      why = accept(value);
      if (!why) { if (k > 1) log(`PAGE DATA: ${label}: worked on try ${k} of ${tries}`); return { ok: true, value, why: null, tries: k }; }
    } catch (e) {
      if (isStop(e)) throw e;
      why = firstLine(e); value = undefined;
      // W3b G4: a lost sign-in is never tried again: stop at once and tell the board (stop-tell.mjs)
      if (signInTrouble(why)) throw tell('sign-in lost', `${label}: ${why}`, { clientId: process.env.SQSP_CLIENT_ID || null, site: process.env.SQSP_SITE_URL || null, log });
    }
    if (k < tries) { const ms = wait(k, why); log(`PAGE DATA: ${label}: try ${k} of ${tries} failed (${why}); the document is read again and it is tried again in ${Math.round(ms / 1000)}s`); await sleep(ms); }
  }
  log(`PAGE DATA: ${label}: failed ${tries} times (${why})`);
  return { ok: false, value, why, tries };
}

/** Adds a comment to a card (the same write as scripts/card-comment.mjs; the board shows it within 2 s). Best effort. */
export function cardComment(clientId, text, { dir = CLIENTS, quiet = true } = {}) {
  // A QUIET BOARD (owner, 8 Dec 2026): routine lines go to the client's activity log (squarespace/board-quiet.mjs)
  // (14 Dec 2026: a reply to his latest board comment always reaches the card, whatever its words.)
  const file = path.join(dir, clientId, 'job.json');
  let job = null; try { job = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* no card file */ }
  if (quiet && !postOnBoard(text, job?.comments)) return logInstead(dir, clientId, text);
  try {
    if (!job) return false;
    const at = new Date().toISOString();
    job.comments = [...(job.comments ?? []), { id: newId(), at, text }];
    job.updatedAt = at;
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(job, null, 2));
    fs.renameSync(`${file}.tmp`, file);
    return true;
  } catch { return false; }
}

/**
 * The page data failed for one task after its tries: the editor does THAT ONE task. Logs one clear line and puts it
 * on the card when the client id is known (SQSP_CLIENT_ID is set by build-card.js). Returns the line.
 */
export function editorForOneTask(page, task, why, { tries = PAGE_DATA_TRIES, clientId = process.env.SQSP_CLIENT_ID || null, log = console.log, comment = cardComment } = {}) {
  const line = `EDITOR FOR ONE TASK: ${page}, ${task}: the page data failed after ${tries} tries (${String(why ?? 'no reason given').slice(0, 300)})`;
  log(line);
  if (clientId) comment(clientId, line);
  return line;
}

/**
 * The whole step first (tried up to 3 times); if it still fails, each part on its own (each tried up to 3 times);
 * the parts that still fail go to the editor, one task each (logged and put on the card). whole() / one(part) return
 * a value; accept / acceptOne judge it (null = good). Returns { ok, value, why, editorParts: [{ part, why }],
 * done: [{ part, value }] }.
 */
export async function wholeThenParts({ label, parts, whole, one, accept = () => null, acceptOne = accept, page, taskOf = (p) => String(p), clientId = process.env.SQSP_CLIENT_ID || null, log = console.log, sleep, wait, comment } = {}) {
  const opt = { log, ...(sleep ? { sleep } : {}), ...(wait ? { wait } : {}) };
  const w = await retryPageData(label, whole, { ...opt, accept });
  if (w.ok) return { ok: true, value: w.value, why: null, editorParts: [], done: [] };
  log(`PAGE DATA: ${label}: the whole step failed ${w.tries} times; each part is now tried on its own`);
  const editorParts = []; const done = [];
  for (const part of parts) {
    const r = await retryPageData(`${label}, ${taskOf(part)}`, () => one(part), { ...opt, accept: acceptOne });
    if (r.ok) { done.push({ part, value: r.value }); continue; }
    editorParts.push({ part, why: r.why });
    editorForOneTask(page, taskOf(part), r.why, { tries: r.tries, clientId, log, ...(comment ? { comment } : {}) });
  }
  return { ok: false, value: w.value, why: w.why, editorParts, done };
}
