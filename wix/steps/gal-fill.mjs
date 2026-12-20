// Fills a Pro Gallery on Home through the editor's own "Organize your gallery" panel service (the same POST the panel
// sends when a photo is added). Selects the gallery itself (scroll + click on the canvas, select.mjs), opens Manage Media, reads the
// panel's token in memory only (never printed or saved). The panel shows items by orderIndex, SMALLEST FIRST.
//   node wix/studio-run.mjs <this> [look|reset|fill] [--comp <compId>] [--set all|villa|views|bedrooms|living|verandas|baths|details]
// default: fill the FIRST Pro Gallery on Home with set "all" (10 picks, then every photo by category).
// A missing photo is put right after its neighbour in the set (orderIndex of the one before it + 1), so adding
// views-10 later does not move the others (run 3, 16 Dec 2026).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const media = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'wix-media.json'), 'utf8')).files;
export const CATS = [['villa', 'The Villa', 16], ['views', 'Views & Rooftop', 10], ['bedrooms', 'Bedrooms', 7], ['living', 'Living & Kitchens', 6],
  ['verandas', 'Verandas & Patio', 4], ['baths', 'Bathrooms', 3], ['details', 'Details', 5]];
const NAME = Object.fromEntries(CATS.map(([k, n]) => [k, n]));
const list = (k, n) => Array.from({ length: n }, (_, i) => `${k}-${String(i + 1).padStart(2, '0')}`);
const ALL = CATS.flatMap(([k, , n]) => list(k, n));
const PICKS = ['villa-01', 'views-01', 'views-03', 'baths-01', 'living-01', 'bedrooms-01', 'views-02', 'villa-04', 'verandas-03', 'villa-06'];
export const ORDER = [...PICKS, ...ALL.filter((x) => !PICKS.includes(x))];
export const SET = (s) => (s === 'all' ? ORDER : list(s, CATS.find(([k]) => k === s)[2]));
import { selectOnCanvas } from './select.mjs';
const PG = '14271d6f-ba62-d045-549b-ab972ae1f70e';

export default async ({ page, shot, args }) => {
  const mode = ['look', 'reset', 'fill'].includes(args[0]) ? args[0] : 'fill';
  const opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
  const set = SET(opt('--set') || 'all');
  const comp = await page.evaluate(({ id, PG }) => { const { ds, api } = window.YV;
    const all = ds.components.getAllComponents().filter((p) => ds.components.getType(p) === 'wysiwyg.viewer.components.tpapps.TPAWidget' && ds.components.getPage(p)?.id === 'c1dmp' && ds.components.data.get(p)?.appDefinitionId === PG);
    const w = id ? all.find((p) => p.id === id) : all[0]; if (!w) return null;
    return w.id; }, { id: opt('--comp'), PG });
  if (!comp) throw new Error('no Pro Gallery ' + (opt('--comp') || 'on Home'));
  if (!(await selectOnCanvas(page, comp))) throw new Error('could not select ' + comp);
  await page.waitForTimeout(2500);
  let auth = null; let galUrl = null;
  page.context().on('request', (req) => { const u = req.url(); if (/pro-gallery-webapp\/v1\/galleries\/[0-9a-f-]+\?/.test(u) && req.headers().authorization) { auth = req.headers(); galUrl = u; } });
  const btn = page.getByText('Manage Media', { exact: true });
  if (!(await btn.count())) { await shot('gal-no-manage'); throw new Error('no Manage Media button for ' + comp); }
  await btn.first().click(); await page.waitForTimeout(8000);
  if (!auth) throw new Error('no gallery request seen');
  const f = page.frames().find((x) => x.url().includes('pro-gallery-webapp/photos.html'));
  const gid = galUrl.match(/galleries\/([0-9a-f-]+)/)[1];
  const base = 'https://editor.wix.com/pro-gallery-webapp/v1/galleries/' + gid;
  const H = { authorization: auth.authorization, 'x-xsrf-token': auth['x-xsrf-token'] || '', commonconfig: auth.commonconfig, 'content-type': 'application/json', 'x-wix-brand': 'studio' };
  const now = await f.evaluate(async ({ base, H }) => { const r = await fetch(base + '?offset=0&limit=100&state=SAVED', { headers: H }); return r.json(); }, { base, H });
  const items = now.gallery?.items || now.items || [];
  const have = new Map(items.map((i) => [i.name, i.orderIndex]));
  const sorted = [...items].sort((a, b) => a.orderIndex - b.orderIndex).map((i) => i.name.replace(/\.jpg$/, ''));
  console.log(comp, 'gallery', gid, 'items now', items.length, sorted.join(','));
  if (mode === 'look') { await f.getByText('Done', { exact: true }).click().catch(() => {}); await page.waitForTimeout(3000); return; }
  if (mode === 'reset') { await f.getByText('Select All', { exact: true }).click(); await page.waitForTimeout(1500); await f.getByText('Delete', { exact: true }).first().click(); await page.waitForTimeout(4000); have.clear(); }
  const t0 = 1800000000000; let added = 0;
  for (let i = 0; i < set.length; i++) {
    const id = set[i]; if (have.has(id + '.jpg')) continue;
    const m = media[id]; if (!m) { console.log('NO MEDIA', id); continue; }
    let prev = null; for (let j = i - 1; j >= 0 && prev == null; j--) if (have.has(set[j] + '.jpg')) prev = have.get(set[j] + '.jpg');
    const orderIndex = have.size ? (prev != null ? prev + 1 : Math.min(...have.values()) - 1000) : t0 + i * 1000;
    const item = { secure: false, orderIndex, title: '', alt: `${NAME[id.split('-')[0]]} at the client site`, mediaUrl: m.url, dataType: 'Photo',
      photoMetadata: { height: m.h, width: m.w }, name: id + '.jpg', tags: [], mediaOwner: 'Wix' };
    const r = await f.evaluate(async ({ base, H, gid, item }) => { const r = await fetch(base + '/items', { method: 'POST', headers: H, body: JSON.stringify({ galleryId: gid, item, state: 'SAVED' }) }); return r.status; }, { base, H, gid, item });
    if (r !== 200) console.log(id, 'status', r); else { added++; have.set(id + '.jpg', orderIndex); }
  }
  console.log('added', added, 'now', have.size);
  await page.waitForTimeout(3000);
  await f.getByText('Done', { exact: true }).click().catch(() => {});
  await page.waitForTimeout(6000);
  await shot('gal-filled-' + comp);
};
