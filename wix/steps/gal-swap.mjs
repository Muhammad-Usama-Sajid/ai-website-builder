// CHANGE-ONLY photo swap INSIDE a Pro Gallery (run 6, 17 Dec 2026: bedrooms-01 had a crooked picture on the wall).
// Opens the gallery's Manage Media panel (as gal-fill.mjs), finds the item named <old>.jpg and gives it the new
// media (same place = same orderIndex, same name, alt kept). The panel service has no working item update, so: POST the new photo at the same orderIndex, then DELETE the old item
// (TESTED run 6: All 51 + Bedrooms 7, counts kept, read back OK). A gallery inside Tabs is shown first (Tabs defaultTabId = its tab), then the tab is set back.
//   node wix/studio-run.mjs <this> <compId> <oldName> <newMediaName> [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectOnCanvas } from './select.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const media = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'wix-media.json'), 'utf8')).files;

export default async ({ page, shot, args }) => {
  const [comp, oldN, newN] = args; const dry = args.includes('--dry'); const m = media[newN]; if (!m) throw new Error('unknown media ' + newN);
  await page.setViewportSize({ width: 1920, height: 1080 }).catch(() => {});
  const tab = await page.evaluate(async (comp) => { const { ds, wait } = window.YV; const p = { id: comp, type: 'DESKTOP' }; const t = ds.components.getContainer(p);
    if (ds.components.getType(t) !== 'wixui.SingleTab') return null; const tabs = ds.components.getContainer(t); const d = ds.components.data.get(tabs); const was = d.defaultTabId;
    ds.components.data.update(tabs, { defaultTabId: ds.components.data.get(t).tabId }); await wait(2500); return { tabs: tabs.id, was }; }, comp);
  try {
    if (!(await selectOnCanvas(page, comp))) { await shot('gal-swap-noselect'); throw new Error('could not select ' + comp); }
    await page.waitForTimeout(2500);
    let auth = null; let galUrl = null;
    page.context().on('request', (req) => { const u = req.url(); if (/pro-gallery-webapp\/v1\/galleries\/[0-9a-f-]+\?/.test(u) && req.headers().authorization) { auth = req.headers(); galUrl = u; } });
    const btn = page.getByText('Manage Media', { exact: true });
    if (!(await btn.count())) { await shot('gal-swap-no-manage'); throw new Error('no Manage Media button for ' + comp); }
    await btn.first().click(); await page.waitForTimeout(8000);
    if (!auth) throw new Error('no gallery request seen');
    const f = page.frames().find((x) => x.url().includes('pro-gallery-webapp/photos.html'));
    const gid = galUrl.match(/galleries\/([0-9a-f-]+)/)[1];
    const base = 'https://editor.wix.com/pro-gallery-webapp/v1/galleries/' + gid;
    const H = { authorization: auth.authorization, 'x-xsrf-token': auth['x-xsrf-token'] || '', commonconfig: auth.commonconfig, 'content-type': 'application/json', 'x-wix-brand': 'studio' };
    const get = () => f.evaluate(async ({ base, H }) => { const r = await fetch(base + '?offset=0&limit=100&state=SAVED', { headers: H }); const j = await r.json(); return j.gallery?.items || j.items || []; }, { base, H });
    const items = await get();
    if (args.includes('--probe')) { console.log(await f.evaluate(async ({ base, H }) => { const a = await fetch(base + '?offset=0&limit=2&state=SAVED', { headers: H }); const j = await a.json(); const g = j.gallery || j; return JSON.stringify(Object.fromEntries(Object.entries(g).filter(([k]) => k !== 'items'))).slice(0, 800); }, { base, H })); }
    const it = items.find((i) => i.name === oldN + '.jpg');
    console.log(comp, 'gallery', gid, 'items', items.length, 'item', JSON.stringify(it || null).slice(0, 700));
    if (it && !dry) {
      const item = { ...it, mediaUrl: m.url, photoMetadata: { ...(it.photoMetadata || {}), height: m.h, width: m.w } };
      const res = await f.evaluate(async ({ base, H, gid, item, oldId }) => { const out = []; const call = async (method, url, body) => { const r = await fetch(url, { method, headers: H, ...(body ? { body: JSON.stringify(body) } : {}) }); out.push(method + ' ' + url.split('/galleries/')[1].slice(0, 60) + ' ' + r.status + ' ' + (await r.text()).slice(0, 160)); return r.ok; };
        // TESTED run 6 (PATCH says "Revision cannot be 0", PUT 404): add the new photo at the SAME orderIndex, then remove the old item
        const add = { ...item }; delete add.id; delete add.createdDate; delete add.updatedDate; add.mediaOwner = 'Wix';
        if (!(await call('POST', base + '/items', { galleryId: gid, item: add, state: 'SAVED' }))) return out;
        if (!(await call('DELETE', base + '/items/' + oldId + '?state=SAVED'))) await call('DELETE', base + '/items/' + oldId);
        return out; }, { base, H, gid, item, oldId: it.id });
      console.log(res.join('\n'));
      const all2 = await get(); const same = all2.filter((i) => i.name === oldN + '.jpg'); console.log('items now', all2.length, 'named', oldN, same.length); const after = same.find((i) => i.mediaUrl === m.url) || same[0];
      console.log('READ BACK', after?.mediaUrl === m.url ? 'OK new media' : 'NOT CHANGED ' + after?.mediaUrl, 'orderIndex', after?.orderIndex, 'was', it.orderIndex);
    }
    await f.getByText('Done', { exact: true }).click().catch(() => {});
    await page.waitForTimeout(6000);
    await shot('gal-swap-' + comp);
  } finally {
    if (tab) await page.evaluate(async ({ tabs, was }) => { const { ds, wait } = window.YV; ds.components.data.update({ id: tabs, type: 'DESKTOP' }, { defaultTabId: was }); await wait(1500); }, tab);
  }
};
