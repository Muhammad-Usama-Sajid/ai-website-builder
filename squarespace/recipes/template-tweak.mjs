// RECIPE: ONE TEMPLATE TWEAK (29 Nov 2026; first done by hand on Northwind Delta: the phone logo size,
// data/revisions/northwind/2026-11-29-trello/REV-29NOV-LOGO.md + logo-29nov/set-mobile-logo.mjs).
// Template tweaks are the older "Site Styles" values that are not in the website-styles documents, for example
//   header-mobile-logo-max-height (Header > Logo > Mobile Logo Max Height), header-logo-height (desktop logo).
// The editor's own calls: read GET /api/template/GetTemplateTweakSettings?version=3 -> { tweakValues,
// siteThemeSettings, ... }; save POST /api/template/SetTemplateTweakSettings (form: tweakJson = ALL tweak values as
// JSON, siteThemeSettings = as read).
// set: read -> backup (data/copies/site-backups/<host>/tweaks-*.json) -> change ONLY that one value -> save ->
// read back -> compare every tweak; any other difference (or a refused save) = the backup values are put back.
//
//   node squarespace/recipes/template-tweak.mjs <siteUrl> get [<tweak name or part of it>]
//   SQSP_SITE_URL=<site> node squarespace/recipes/template-tweak.mjs <siteUrl> set <tweak> <value> [--expect <old>] [--dry]
//   SQSP_SITE_URL=<site> node squarespace/recipes/template-tweak.mjs <siteUrl> restore <backup.json> [--dry]
// A value with a unit keeps the unit (54 -> 54px when the old value is 77px); another unit is refused.
import fs from 'node:fs';
import { withSite, writeGuard, saveBackup, hostOf } from '../site-styles-data.mjs';
import { withSaveLock } from '../runtime.js';
import { parseArgs, say, firstLine, isMain } from './common.mjs';

export const READ = '/api/template/GetTemplateTweakSettings?version=3';
export const SAVE = '/api/template/SetTemplateTweakSettings';
export const USAGE = [
  'Usage: node squarespace/recipes/template-tweak.mjs <siteUrl> get [<tweak or part>]',
  '       SQSP_SITE_URL=<site> node squarespace/recipes/template-tweak.mjs <siteUrl> set <tweak> <value> [--expect <old>] [--dry]',
  '       SQSP_SITE_URL=<site> node squarespace/recipes/template-tweak.mjs <siteUrl> restore <backup.json> [--dry]',
].join('\n');

/** Reads the command words: { site, cmd, name, value, file, expect, dry }. */
export function parseTweakArgs(argv) {
  const { pos, opts, bools } = parseArgs(argv, { values: ['expect'], bools: ['dry'] });
  const [site, cmd, x, y] = pos;
  if (!site || !cmd) throw new Error('give the site address and get, set or restore');
  const dry = bools.has('dry');
  if (cmd === 'get') { if (pos.length > 3) throw new Error('get takes at most one name'); return { site, cmd, name: x ?? null, dry }; }
  if (cmd === 'set') {
    if (!x || y === undefined || pos.length !== 4) throw new Error('set needs a tweak name and a value');
    return { site, cmd, name: x, value: y, expect: opts.expect ?? null, dry };
  }
  if (cmd === 'restore') { if (!x || pos.length !== 3) throw new Error('restore needs one backup file'); return { site, cmd, file: x, dry }; }
  throw new Error(`unknown command "${cmd}" (get, set or restore)`);
}

const UNIT = /^(-?\d+(?:\.\d+)?)([a-z%]*)$/i;
/**
 * Checks a new value against the old one and gives it the same form: a unit is kept or added (77px + "54" ->
 * "54px"), another unit is refused, true/false stays true/false, a #colour stays a #colour. Throws on a bad value.
 */
export function checkTweakValue(name, old, value) {
  if (old === undefined) throw new Error(`there is no tweak "${name}" on this site: nothing sent`);
  const v = String(value).trim();
  if (typeof old === 'boolean' || /^(true|false)$/.test(String(old))) {
    if (!/^(true|false)$/.test(v)) throw new Error(`${name} is ${JSON.stringify(old)}: the new value must be true or false`);
    return typeof old === 'boolean' ? v === 'true' : v;
  }
  if (typeof old === 'number') {
    if (!Number.isFinite(Number(v)) || v === '') throw new Error(`${name} is a number (${old}): "${v}" is not a number`);
    return Number(v);
  }
  const o = String(old).match(UNIT);
  if (o) {
    const n = v.match(UNIT);
    if (!n) throw new Error(`${name} is ${old}: "${v}" is not a number with a unit`);
    if (n[2] && n[2].toLowerCase() !== o[2].toLowerCase()) throw new Error(`${name} is in "${o[2] || 'no unit'}" (${old}): "${v}" uses another unit`);
    return `${n[1]}${o[2]}`;
  }
  if (/^#[0-9a-f]{3,8}$/i.test(String(old)) && !/^#[0-9a-f]{3,8}$/i.test(v)) throw new Error(`${name} is a colour (${old}): "${v}" is not a #colour`);
  return v;
}

/** The tweak values that differ: ["name: old -> new"]. */
export function tweakDiffs(a, b) {
  return [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])]
    .filter((k) => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k]))
    .map((k) => `${k}: ${JSON.stringify(a?.[k])} -> ${JSON.stringify(b?.[k])}`);
}

/** Tweak names that contain `part` (for get and for a mistyped name). */
export const findTweaks = (tv, part) => Object.keys(tv).filter((k) => k.toLowerCase().includes(String(part).toLowerCase())).sort();

/** The tweak values in a backup file (a full GetTemplateTweakSettings answer, or only its tweakValues). */
export function backupValues(text) {
  const j = JSON.parse(text);
  const tv = j && typeof j === 'object' && j.tweakValues && typeof j.tweakValues === 'object' ? j.tweakValues : j;
  if (!tv || typeof tv !== 'object' || Array.isArray(tv) || !Object.keys(tv).length) throw new Error('the backup file holds no tweak values');
  return tv;
}

/**
 * The whole job with an open site tab. `lock`, `backup` and `readFile` are only swapped in tests.
 * Returns { cmd, planned: [lines], sent, ok, backup, value }.
 */
export async function tweakJob({ api, site, cmd, name = null, value, expect = null, file = null, dry = false, log = say,
  lock = withSaveLock, backup = saveBackup, readFile = (f) => fs.readFileSync(f, 'utf8') }) {
  const read = async () => {
    const r = await api(READ);
    if (r.status !== 200) throw new Error(`reading the template tweaks failed (HTTP ${r.status}): nothing sent`);
    const j = JSON.parse(r.text);
    if (!j.tweakValues || typeof j.tweakValues !== 'object') throw new Error('the answer has no tweakValues: nothing sent');
    return { text: r.text, tv: j.tweakValues, sts: j.siteThemeSettings };
  };
  const send = (tv, sts) => api(SAVE, { method: 'POST', form: { tweakJson: JSON.stringify(tv), siteThemeSettings: JSON.stringify(sts ?? {}) } });

  if (cmd === 'get') {
    const { tv } = await read();
    if (name && tv[name] !== undefined) { log(`${name} = ${JSON.stringify(tv[name])}`); return { cmd, value: tv[name] }; }
    const hits = name ? findTweaks(tv, name) : Object.keys(tv).sort();
    log(`${Object.keys(tv).length} tweak(s) on ${hostOf(site)}${name ? `; ${hits.length} with "${name}" in the name` : ''}:`);
    for (const k of hits) log(`  ${k} = ${JSON.stringify(tv[k])}`);
    return { cmd, value: undefined, names: hits };
  }

  const run = async () => {
    const before = await read();
    let want;
    if (cmd === 'set') {
      if (before.tv[name] === undefined) {
        const near = findTweaks(before.tv, name.split('-').slice(-2).join('-')).slice(0, 6);
        throw new Error(`there is no tweak "${name}" on this site${near.length ? ` (close names: ${near.join(', ')})` : ''}: nothing sent`);
      }
      if (expect !== null && String(before.tv[name]) !== String(expect)) throw new Error(`${name} is ${JSON.stringify(before.tv[name])}, not ${expect} as expected: nothing sent`);
      const v = checkTweakValue(name, before.tv[name], value);
      want = { ...before.tv, [name]: v };
    } else if (cmd === 'restore') {
      // a tweak the backup does not know (added later) keeps its value now: only the backup's own values go back
      want = { ...before.tv, ...backupValues(readFile(file)) };
      log(`restore from ${file}`);
    } else throw new Error(`unknown command ${cmd}`);
    const planned = tweakDiffs(before.tv, want);
    log(`differences${dry ? ' (dry run)' : ' to send'} (${planned.length}):`);
    for (const l of planned) log(`  ${l}`);
    if (dry) { log('dry run: nothing saved'); return { cmd, planned, sent: false, ok: true, backup: null }; }
    if (!planned.length) { log('nothing to change: the value is already set'); return { cmd, planned, sent: false, ok: true, backup: null }; }
    if (cmd === 'set' && planned.length !== 1) throw new Error(`not exactly 1 difference (${planned.length}): nothing sent`);
    const bfile = backup(site, 'tweaks', before.text);
    log(`backup: ${bfile}`);
    const post = await send(want, before.sts);
    log(`save: HTTP ${post.status} ${String(post.text ?? '').slice(0, 120)}`);
    const after = await read();
    const got = tweakDiffs(before.tv, after.tv);
    // a NEW site's read has no siteThemeSettings until its first save, which stores the {} sent: the same (12 Dec 2026)
    const stsSame = JSON.stringify(after.sts ?? {}) === JSON.stringify(before.sts ?? {});
    log(`read back vs backup: ${got.length} difference(s); siteThemeSettings ${stsSame ? 'the same' : 'CHANGED'}`);
    for (const l of got) log(`  ${l}`);
    const ok = post.status >= 200 && post.status < 300 && stsSame && JSON.stringify(got) === JSON.stringify(planned);
    if (!ok) {
      log('NOT as asked: putting the backup values back');
      const back = await send(before.tv, before.sts);
      const chk = await read();
      const left = tweakDiffs(before.tv, chk.tv);
      log(`put back: HTTP ${back.status}; read back vs backup: ${left.length} difference(s)${left.length ? ' - RESTORE BY HAND from the backup' : ' (as before)'}`);
      for (const l of left) log(`  ${l}`);
      return { cmd, planned, sent: true, ok: false, backup: bfile, left };
    }
    log('saved and read back: exactly the asked change');
    log(`to undo: SQSP_SITE_URL=https://${hostOf(site)} node squarespace/recipes/template-tweak.mjs https://${hostOf(site)} restore "${bfile}"`);
    return { cmd, planned, sent: true, ok: true, backup: bfile };
  };
  return dry ? run() : lock(run); // a dry run only reads: it does not wait for the save queue
}

if (isMain(import.meta.url)) {
  let a;
  try { a = parseTweakArgs(process.argv.slice(2)); } catch (e) { console.log(`${firstLine(e)}\n${USAGE}`); process.exit(2); }
  try {
    if (a.cmd !== 'get' && !a.dry) await writeGuard(a.site);
    say(`TEMPLATE TWEAK ${a.cmd.toUpperCase()}: ${hostOf(a.site)}${a.dry ? ' (dry run: nothing is saved)' : ''}`);
    const r = await withSite(a.site, ({ api }) => tweakJob({ api, ...a }), { log: say });
    if (r.ok === false) process.exitCode = 1;
  } catch (e) { say(`TEMPLATE TWEAK STOPPED: ${firstLine(e)}`); process.exitCode = 1; }
}
