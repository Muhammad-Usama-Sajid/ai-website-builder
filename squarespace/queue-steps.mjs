// THE SAVE QUEUE'S STEPS (owner, 4 Dec 2026, after the W5a quick full test hung twice): "Every step of the save queue
// gets a time limit. Past it: stop, write one clear comment on the card (what step, which page, how long), never wait
// forever." quick-queue.sh runs every step under `timeout` with the limit below and calls `over` when one passes it.
//
// THE EDITOR CHECK counts only real TABS (CDP type "page") at <site>/config. 4 Dec 2026: the shell check counted
// every target, and a SERVICE WORKER the editor leaves behind (<site>/config/metrics/_/service_worker/.../sw.js, alive
// for hours) made it wait for an editor that was not open: the queue waited forever, twice. The node helpers already
// counted pages only (close-editor-tabs.mjs editorTabs, site-styles-data.mjs editorTabsOn).
//
//   node squarespace/queue-steps.mjs editor-open <site>                  exit 0 = an editor tab of the site is open
//   node squarespace/queue-steps.mjs over <site> <step> <job> <seconds>  the card comment of a step past its limit
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { editorTabs } from './close-editor-tabs.mjs';

/** Each step's limit in seconds (quick-queue.sh has the same numbers; QUEUE_LIMIT_<STEP> overrides one). */
export const QUEUE_LIMITS = { start: 120, check: 300, merge: 300, editorWait: 900, save: 900 };
/** How long a caller waits for the WHOLE queue (ms): the sum of every step's limit (QUEUE_LIMIT_<STEP> counted) + 5 min.
 *  13 Dec 2026 (alexmorgan Home): build-from-layout waited a fixed 30 min while QUEUE_LIMIT_SAVE=2400 let the save run
 *  40 min; the builder killed only the shell, the save went on alone and the build failed with no live check. */
export function queueTotalMs(env = process.env) {
  const s = Object.entries(QUEUE_LIMITS).reduce((a, [k, v]) => { const n = Number(env[`QUEUE_LIMIT_${k.toUpperCase()}`]); return a + (Number.isFinite(n) && n > 0 ? n : v); }, 0);
  return (s + 300) * 1000;
}
export const STEP_NAMES = {
  start: 'start (the editor pause on)',
  check: 'job check (only block-list jobs may add blocks)',
  merge: 'merge of the jobs of one page',
  editorWait: 'wait for the editor tabs of the site to close',
  save: 'save (quick.mjs: try, save, read back, check)',
};

/** Is an editor TAB of host open among the CDP targets? (pages only: a service worker or a frame is no editor) */
export const editorTabOpen = (targets, host) => editorTabs(targets ?? [], host).length > 0;

const hostOf = (site) => { try { return new URL(String(site)).host; } catch { return String(site ?? '').replace(/^https?:\/\//, '').replace(/\/.*$/, ''); } };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

/** The page and the card of a job file: the job's own "page" / "client", else the file name / the site's card. */
export function jobInfo(file) {
  const j = readJson(file) ?? {};
  return { page: j.page ?? path.basename(String(file ?? ''), '.json'), client: j.client ?? null };
}

/** The one card comment of a step past its limit (pure). */
export function limitComment({ step, page, seconds, site, limit = QUEUE_LIMITS[step] }) {
  const s = Math.round(Number(seconds) || 0);
  const took = s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
  const hint = step === 'editorWait' ? ' An editor tab of the site stayed open: close it (or the session that holds it), then save again.' : '';
  return `SAVE QUEUE STOPPED (time limit): step "${STEP_NAMES[step] ?? step}" of page "${page}" (site ${hostOf(site)}) ran ${took}; its limit is ${Math.round(limit / 60) || 1} min. The queue stopped there and tried nothing more (it never waits forever: owner, 4 Dec 2026).${hint}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, site, step, job, seconds] = process.argv.slice(2);
  if (cmd === 'editor-open' && site) {
    const cdp = process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555';
    let targets = [];
    try { targets = await (await fetch(`${cdp}/json/list`, { signal: AbortSignal.timeout(15000) })).json(); } catch { /* no browser: no editor tab */ }
    process.exit(editorTabOpen(targets, hostOf(site)) ? 0 : 1);
  } else if (cmd === 'over' && site && step) {
    const { cardFor, writeCardComment } = await import('./stop-tell.mjs');
    const { page, client } = jobInfo(job);
    const limit = Number(process.env[`QUEUE_LIMIT_${step.toUpperCase()}`] ?? QUEUE_LIMITS[step]);
    const text = limitComment({ step, page, seconds, site, limit });
    // QUEUE_COMMENT_DATA: another data folder, ONLY under node --test
    const data = process.env.NODE_TEST_CONTEXT ? process.env.QUEUE_COMMENT_DATA : null;
    const card = cardFor({ clientId: client, site, ...(data ? { data } : {}) });
    const told = writeCardComment(card, text, data ? { data } : {});
    console.log(`${text}${told ? ` (comment on card ${card})` : ' (NO card found for the comment)'}`);
  } else {
    console.log('node squarespace/queue-steps.mjs editor-open <site> | over <site> <step> <job> <seconds>');
    process.exit(2);
  }
}
