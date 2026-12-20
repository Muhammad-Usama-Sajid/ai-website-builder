// SITE SOCIAL LINKS (Settings > Website > Social Links) THROUGH THE EDITOR'S OWN CALLS (17 Dec 2026, orla:
// tested on the practice site maple-river first). The header's social icons (header showSocial) and every
// native Social Links block show the site's social accounts whose "Show Social Icon" is on, in the list's order.
//   GET  /api/rest/social-accounts                 -> { results: [account...] }
//   POST /api/config/CreateNonOAuthAccount          form service=<id>&profileUrl=<url>&username=<Name>  (adds one)
//   PUT  /api/rest/social-accounts/<accountId>      the whole account JSON (profileUrl, iconEnabled ...)  (edits one)
//   THE ORDER = settings.socialAccountDisplayOrder (account ids; an id not in it goes last). A PUT /api/settings of
//   the GET document is REFUSED (HTTP 400: the editor sends its own shape), so the order is set the editor's own
//   way: the row is DRAGGED to the top of the Social Links list in a tab of the shared browser (the editor then
//   saves PUT /api/settings itself); read back from GET /api/settings.
// Nothing is ever removed: an account that is not wanted is HIDDEN (iconEnabled false, --hide-others).
// Every write: inside the save queue: GET -> backup (data/copies/site-backups/<host>/social-accounts-*.json and
// settings-*.json) -> change -> GET -> compare with the wish (a difference = error, the backup names what was there).
//
//   node squarespace/social-links.mjs read <siteUrl>
//   node squarespace/social-links.mjs set  <siteUrl> --links "instagram=https://www.instagram.com/,tiktok=...,youtube=..." [--hide-others] [--dry]
//        (adds / edits / hides, then puts the icons in the order of --links)
// Writes only when SQSP_SITE_URL names the same site and no editor tab of that site is open (writeGuard).
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withSite, writeGuard, saveBackup, hostOf } from './site-styles-data.mjs';
import { withSaveLock } from './runtime.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const CDP = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Squarespace's service numbers (read from CreateNonOAuthAccount, 17 Dec 2026). */
export const SERVICES = {
  instagram: { id: 64, name: 'Instagram' }, tiktok: { id: 82, name: 'TikTok' }, youtube: { id: 69, name: 'YouTube' },
  facebook: { id: 60, name: 'Facebook' }, x: { id: 85, name: 'X' },
};

/** "instagram=https://..,tiktok=https://.." -> [{ key, id, name, url }] (pure). */
export function parseLinks(text) {
  const out = [];
  for (const part of String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const i = part.indexOf('='); if (i < 1) throw new Error(`"${part}" is not network=url`);
    const key = part.slice(0, i).trim().toLowerCase(); const url = part.slice(i + 1).trim();
    const s = SERVICES[key]; if (!s) throw new Error(`unknown network "${key}" (known: ${Object.keys(SERVICES).join(', ')})`);
    if (!/^https?:\/\//.test(url)) throw new Error(`${key}: the address must start with https://`);
    out.push({ key, id: s.id, name: s.name, url });
  }
  return out;
}

/**
 * The steps that make the accounts match the wish (pure). accounts = GET results.
 * Wanted network with an account: edit it (address, icon on) when different; without: add it.
 * hideOthers: every other account with its icon on gets the icon off (never removed).
 */
export function planSocial(accounts, wanted, { hideOthers = false } = {}) {
  const steps = []; const used = new Set();
  for (const w of wanted) {
    const same = accounts.filter((a) => a.serviceId === w.id);
    const acc = same.find((a) => a.profileUrl === w.url) ?? same[0];
    if (!acc) { steps.push({ op: 'add', w }); continue; }
    used.add(acc.id);
    if (acc.profileUrl !== w.url || acc.iconEnabled !== true) steps.push({ op: 'edit', id: acc.id, acc: { ...acc, profileUrl: w.url, iconEnabled: true }, w });
  }
  if (hideOthers) for (const a of accounts) if (!used.has(a.id) && a.iconEnabled) steps.push({ op: 'hide', id: a.id, acc: { ...a, iconEnabled: false } });
  return steps;
}

/** The ids of the wanted accounts in the wanted order (pure). */
export function wantedIds(accounts, wanted) {
  const ids = [];
  for (const w of wanted) {
    const a = accounts.find((x) => x.serviceId === w.id && x.profileUrl === w.url) ?? accounts.find((x) => x.serviceId === w.id);
    if (a && !ids.includes(a.id)) ids.push(a.id);
  }
  return ids;
}

/** The order the site shows (pure): the ids in displayOrder first, then the others in the list's order. */
export function shownOrder(accounts, displayOrder = []) {
  const ids = displayOrder.filter((id) => accounts.some((a) => a.id === id));
  for (const a of accounts) if (!ids.includes(a.id)) ids.push(a.id);
  return ids;
}

/** True when the wanted ids come first, in their order (pure). */
export const orderRight = (order, ids) => ids.every((id, i) => order[i] === id);

const list = async (api) => {
  const r = await api('/api/rest/social-accounts');
  if (r.status !== 200) throw new Error(`reading the social links failed (HTTP ${r.status}: ${r.text.slice(0, 120)})`);
  return { text: r.text, accounts: JSON.parse(r.text).results ?? [] };
};
const settings = async (api) => {
  const r = await api('/api/settings');
  if (r.status !== 200) throw new Error(`reading /api/settings failed (HTTP ${r.status})`);
  return { text: r.text, obj: JSON.parse(r.text) };
};
const line = (a) => `${a.iconEnabled ? 'SHOWN ' : 'hidden'} ${String(a.serviceName).padEnd(28)} ${a.profileUrl}  (${a.id})`;

/**
 * Drags each wanted row to the top of the editor's Social Links list, the last wanted first, so the wanted rows
 * end up on top in their order (the editor saves the order itself). Rows are found by their address text.
 */
async function dragOrder(siteUrl, urls, { log = console.log } = {}) {
  const { chromium } = require('playwright-core');
  const browser = await chromium.connectOverCDP(CDP, { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  try {
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.goto(`https://${hostOf(siteUrl)}/config/settings/website/social-links`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await sleep(8000);
    const rows = () => tab.evaluate(() => [...document.querySelectorAll('div')]
      .filter((e) => e.children.length === 0 && /^[a-z0-9.-]+\.[a-z]{2,}\/.{0,60}$/.test(e.textContent.trim()))
      .map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), x: r.x, y: r.y, h: r.height }; })
      .sort((a, b) => a.y - b.y));
    const short = (u) => u.replace(/^https?:\/\/(www\.)?/, '');
    for (const u of [...urls].reverse()) {
      const now = await rows();
      const a = now.find((r) => r.t === short(u)) ?? now.find((r) => r.t.startsWith(short(u)));
      if (!a) throw new Error(`the Social Links list has no row "${short(u)}" (rows: ${now.map((r) => r.t).join(' | ')})`);
      if (a === now[0]) continue;
      const sx = a.x - 40; const sy = a.y + a.h / 2; const ty = now[0].y - 25;
      await tab.mouse.move(sx, sy); await tab.mouse.down(); await sleep(300);
      for (let k = 1; k <= 15; k++) { await tab.mouse.move(sx, sy + ((ty - sy) * k) / 15); await sleep(60); }
      await sleep(300); await tab.mouse.up(); await sleep(5000);
      log(`  dragged ${short(u)} to the top`);
    }
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
}

export async function readSocial(siteUrl, { log = console.log } = {}) {
  return withSite(siteUrl, async ({ api }) => {
    const { accounts } = await list(api); const order = shownOrder(accounts, (await settings(api)).obj.socialAccountDisplayOrder);
    return order.map((id) => accounts.find((a) => a.id === id));
  }, { log });
}

export async function setSocial(siteUrl, wanted, { hideOthers = false, dry = false, log = console.log } = {}) {
  if (!dry) await writeGuard(siteUrl);
  return withSite(siteUrl, async ({ api }) => (dry ? (f) => f() : withSaveLock)(async () => {
    const before = await list(api);
    const backup = dry ? null : saveBackup(siteUrl, 'social-accounts', before.text);
    const steps = planSocial(before.accounts, wanted, { hideOthers });
    for (const s of steps) log(`  ${dry ? 'would ' : ''}${s.op} ${s.w ? `${s.w.name} ${s.w.url}` : line(s.acc)}`);
    if (!dry) {
      for (const s of steps) {
        const r = s.op === 'add'
          ? await api('/api/config/CreateNonOAuthAccount', { method: 'POST', form: { service: String(s.w.id), profileUrl: s.w.url, username: s.w.name } })
          : await api(`/api/rest/social-accounts/${s.id}`, { method: 'PUT', json: JSON.stringify(s.acc) });
        if (r.status < 200 || r.status >= 300) throw new Error(`${s.op} ${s.w?.name ?? s.id} refused (HTTP ${r.status}: ${r.text.slice(0, 160)}); backup ${backup}`);
      }
    }
    const after = dry ? before.accounts : (await list(api)).accounts;
    const wrong = [];
    if (!dry) {
      for (const w of wanted) if (!after.some((a) => a.serviceId === w.id && a.profileUrl === w.url && a.iconEnabled === true)) wrong.push(`${w.name} not shown with ${w.url}`);
      if (hideOthers) for (const a of after) if (a.iconEnabled && !wanted.some((w) => w.id === a.serviceId && w.url === a.profileUrl)) wrong.push(`${a.serviceName} still shown`);
      if (wrong.length) throw new Error(`read back differs: ${wrong.join('; ')} (backup ${backup})`);
    }
    // The order (the editor's drag; GET /api/settings read back).
    const ids = wantedIds(after, wanted);
    const s0 = await settings(api);
    let order = shownOrder(after, s0.obj.socialAccountDisplayOrder);
    let settingsBackup = null;
    if (orderRight(order, ids)) log('  order already right');
    else if (dry) log(`  would put the icons in this order: ${wanted.map((w) => w.name).join(', ')} (drag in the editor's list)`);
    else {
      settingsBackup = saveBackup(siteUrl, 'settings', s0.text);
      await dragOrder(siteUrl, wanted.map((w) => w.url), { log });
      const s1 = await settings(api);
      const changed = Object.keys({ ...s0.obj, ...s1.obj }).filter((k) => k !== 'socialAccountDisplayOrder' && JSON.stringify(s0.obj[k]) !== JSON.stringify(s1.obj[k]));
      order = shownOrder(after, s1.obj.socialAccountDisplayOrder);
      if (!orderRight(order, ids)) throw new Error(`the order is still wrong after the drag (backup ${settingsBackup})`);
      if (changed.length) log(`  NOTE: other settings changed at the same time: ${changed.join(', ')} (backup ${settingsBackup})`);
    }
    return { steps, backup, settingsBackup, accounts: order.map((id) => after.find((a) => a.id === id)) };
  }), { log });
}

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
if (process.argv[1] && /social-links\.mjs$/.test(process.argv[1])) {
  const [cmd, site] = process.argv.slice(2);
  try {
    if (cmd === 'read' && site) {
      for (const a of await readSocial(site)) console.log(line(a));
    } else if (cmd === 'set' && site) {
      const wanted = parseLinks(arg('--links'));
      if (!wanted.length) throw new Error('--links is empty');
      const dry = process.argv.includes('--dry');
      const r = await setSocial(site, wanted, { hideOthers: process.argv.includes('--hide-others'), dry });
      if (r.backup) console.log(`backup: ${r.backup}${r.settingsBackup ? ` + ${r.settingsBackup}` : ''}`);
      for (const a of r.accounts) console.log(line(a));
      console.log(`${hostOf(site)}: ${r.steps.length} link step(s) ${dry ? 'planned (dry)' : 'done, read back OK (order as listed above)'}`);
    } else {
      console.log('usage: node squarespace/social-links.mjs read <siteUrl> | set <siteUrl> --links "instagram=URL,tiktok=URL,youtube=URL" [--hide-others] [--dry]');
      process.exitCode = 2;
    }
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exitCode = 1; }
}
