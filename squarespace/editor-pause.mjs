// EDITOR PAUSE BETWEEN PAGES (30 Nov 2026, Harbor Health v2). page-data saves (quick.mjs, site styles) are refused
// while ANY editor tab of the site is open (an open editor can save its old copy over them), and a chain of
// update-design / build-card runs opens the next page's editor within seconds: tested fixes waited 30+ minutes.
// A PAUSE FILE makes the NEXT page wait before it opens the editor; the page that runs now finishes normally:
//   node squarespace/editor-pause.mjs on <site>     the next page waits (the file: data/builder/editor-pause-<host>.txt)
//   node squarespace/editor-pause.mjs off <site>    the chain goes on
// A pause older than 2 hours is ignored (a forgotten file never stops a chain for good).
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';

export const MAX_PAUSE_MS = 2 * 3600 * 1000;
const hostOf = (site) => String(site ?? '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase();
export const pauseFile = (site, dir = path.join(DATA, 'builder')) => path.join(dir, `editor-pause-${hostOf(site)}.txt`);

/** True while a fresh pause file for the site exists. */
export function paused(site, { dir, now = Date.now() } = {}) {
  const f = pauseFile(site, dir);
  try { return now - fs.statSync(f).mtimeMs < MAX_PAUSE_MS; } catch { return false; }
}

/** Waits (checking every `every` ms) while the site is paused. Returns the ms waited. */
export async function waitIfPaused(site, { log = console.log, every = 15000, dir, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const t0 = Date.now(); let said = false;
  while (paused(site, { dir })) {
    if (!said) { log(`EDITOR PAUSE: ${pauseFile(site, dir)} exists; this page waits before opening the editor`); said = true; }
    await sleep(every);
  }
  if (said) log(`EDITOR PAUSE over after ${Math.round((Date.now() - t0) / 1000)}s`);
  return Date.now() - t0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const [cmd, site] = process.argv.slice(2);
  if (!['on', 'off'].includes(cmd) || !site) { console.log('node squarespace/editor-pause.mjs on|off <site>'); process.exit(2); }
  const f = pauseFile(site);
  if (cmd === 'on') { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `paused ${new Date().toISOString()}\n`); console.log(`paused: ${f}`); }
  else { fs.rmSync(f, { force: true }); console.log(`pause off: ${f}`); }
}
