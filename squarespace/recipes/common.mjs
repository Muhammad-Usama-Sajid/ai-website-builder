// RECIPES: shared small parts (29 Nov 2026, owner: "less AI use, same quality"). A recipe is ONE fixed command for a
// job that a helper once solved by hand. Every recipe that writes does: read -> backup -> change ONLY the named
// values -> save -> read back -> compare; any difference that was not asked for = the backup is put back.
// --dry shows the difference and writes nothing. See squarespace/recipes/README.md.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TOOL = path.join(HERE, '..', '..');

/** A log line with the time first (the same look as the other tools). */
export const say = (...m) => console.log(new Date().toTimeString().slice(0, 8), ...m);

/** The first line of an error, for a short plain message. */
export const firstLine = (e) => String(e?.message ?? e).split(String.fromCharCode(10))[0];

/** True when this file was started with "node <file>" (not imported by a test or another tool). */
export function isMain(metaUrl) {
  if (!process.argv[1]) return false;
  try { return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(metaUrl)); } catch { return false; }
}

/**
 * Reads command words. `values`: options that take a value (--background black); `bools`: options without one
 * (--dry). An option not in either list is an error, so a typing mistake never runs a different job.
 * Returns { pos: [words], opts: { name: value }, bools: Set }.
 */
export function parseArgs(argv, { values = [], bools = [] } = {}) {
  const pos = []; const opts = {}; const on = new Set();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const name = a.slice(2);
    if (bools.includes(name)) { on.add(name); continue; }
    if (values.includes(name)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`--${name} needs a value`);
      opts[name] = v; i++; continue;
    }
    throw new Error(`unknown option --${name}`);
  }
  return { pos, opts, bools: on };
}

/** The site's host first part, as the tool's folders use it (oakhillstudio.squarespace.com -> oakhillstudio). */
export function siteLabel(siteUrl) {
  const u = String(siteUrl).startsWith('http') ? siteUrl : `https://${siteUrl}`;
  return new URL(u).hostname.split('.')[0];
}

/** Grid lines "2,3,6,7" -> [2, 3, 6, 7] (four whole numbers, start before end). */
export function parseLines(text, what = 'place') {
  const n = String(text).split(',').map((x) => Number(x.trim()));
  if (n.length !== 4 || n.some((x) => !Number.isInteger(x) || x < 1)) throw new Error(`${what} must be 4 grid lines like 2,3,6,7 (got ${text})`);
  if (n[1] <= n[0] || n[3] <= n[2]) throw new Error(`${what}: the end line must be after the start line (got ${text})`);
  return n;
}

/** A quick.mjs job with the change list inside it (quick.mjs reads "changes" or "changesFile"). */
export function quickJob({ page, changes, widths = [1440, 1280, 1024, 390, 375, 360], shots = [1440, 390] }) {
  if (!page) throw new Error('the job needs a page (its URL slug, home = home)');
  return { page, changes, widths, shots };
}
