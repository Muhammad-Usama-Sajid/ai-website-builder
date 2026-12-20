// SOFT PHOTOS BEFORE THE BUILD (root cause 9 Dec 2026, Stacy Services: 1600px-wide photos cropped to fill tall boxes
// were drawn ~1064px wide while Squarespace served its 500px file for the 477px box: x2.13, soft). The drawing uses the
// full local files, so it could not show it, and the LOADED PHOTO FILE check (squarespace/design-match.mjs) runs only
// after the build. This judges it from the list alone: each image block's box at 1440 and 390 (the grid's own sizes,
// layout-list.mjs gridBox), the photo file's size, and the file Squarespace serves for that box.
// (squarespace/photo-sharpness.mjs is the older read-only check of a LIVE page.)
//   node scripts/list-photo-sharpness.mjs <clientId> <page>     prints the SOFT PHOTO faults of the page's list
//   ... --write   cuts a crop for each soft photo and points site.json + the grid page at it (writeCrops below)
import fs from 'node:fs';
import { assertNotOwnerManaged } from '../squarespace/hard-rules.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gridBox, gridGeometry } from '../squarespace/layout-list.mjs';

/** Squarespace's image file widths (?format=<w>w). */
export const SERVED_WIDTHS = [100, 300, 500, 750, 1000, 1500, 2500];
export const SOFT_LIMIT = 1.3;
/** The file width Squarespace serves for a box (pure): the smallest variant at least the box width (x dpr), never more
 *  than the original. */
export const servedWidth = (boxW, naturalW, dpr = 1) => Math.min(naturalW, SERVED_WIDTHS.find((w) => w >= boxW * dpr) ?? SERVED_WIDTHS[SERVED_WIDTHS.length - 1]);
/** How much a photo is stretched in its box (pure): the width it is drawn at (cover = cropped to fill; fit = whole
 *  photo inside) / the served file's width. box { w, h }, natural { w, h }. null when a size is unknown. */
export function photoStretch(box, natural, { fit = 'cover', dpr = 1 } = {}) {
  if (!(box?.w > 0 && box?.h > 0 && natural?.w > 0 && natural?.h > 0)) return null;
  const ar = natural.w / natural.h;
  const drawnW = fit === 'fit' ? Math.min(box.w, box.h * ar) : Math.max(box.w, box.h * ar);
  const file = servedWidth(box.w, natural.w, dpr);
  return { drawnW: Math.round(drawnW), file, k: Math.round(((drawnW * dpr) / file) * 100) / 100 };
}
/** SOFT PHOTO faults of an expanded page (pure): every image block (and photo code part with an img) at 1440 (its d
 *  place) and 390 (its m place). sizes = { <picture name>: { w, h } } (unknown pictures are left out). */
export function softPhotoFaults(x, sizes, { widths = [1440, 390], limit = SOFT_LIMIT, geo = {} } = {}) {
  const out = [];
  for (const s of x?.sections ?? []) for (const b of s.blocks ?? []) {
    if (!b.img || !(b.type === 'image' || b.type === 'code')) continue;
    const nat = sizes?.[b.img]; if (!nat) continue;
    for (const W of widths) {
      const phone = W < 768; if (b[phone ? 'mvis' : 'dvis'] === false) continue;
      const box = gridBox(phone ? b.m : b.d, W, { ...geo, phone }); if (!box) continue;
      const r = photoStretch(box, nat, { fit: b.fit === 'fit' ? 'fit' : 'cover' }); if (!r || r.k <= limit) continue;
      out.push(`${b.at ?? '?'}: SOFT PHOTO ${W}px: "${b.img}" (${nat.w}x${nat.h}) is drawn ${r.drawnW}px wide in its ${Math.round(box.w)}x${Math.round(box.h)} box from Squarespace's ${r.file}px file: stretched x${r.k}; upload a crop of the box's shape about 2x the box width (${Math.round(box.w * 2)}x${Math.round(box.h * 2)}), centred on the focal point`);
    }
  }
  return out;
}

/** The soft photos as data (pure): [{ img, at, W, box: { w, h }, natural, k }] (the same judgement as softPhotoFaults). */
export function softPhotoBoxes(x, sizes, { widths = [1440, 390], limit = SOFT_LIMIT, geo = {} } = {}) {
  const out = [];
  for (const s of x?.sections ?? []) for (const b of s.blocks ?? []) {
    if (!b.img || !(b.type === 'image' || b.type === 'code')) continue;
    const nat = sizes?.[b.img]; if (!nat) continue;
    for (const W of widths) {
      const phone = W < 768; if (b[phone ? 'mvis' : 'dvis'] === false) continue;
      const box = gridBox(phone ? b.m : b.d, W, { ...geo, phone }); if (!box) continue;
      const r = photoStretch(box, nat, { fit: b.fit === 'fit' ? 'fit' : 'cover' }); if (!r || r.k <= limit) continue;
      out.push({ img: b.img, at: b.at ?? '?', W, box: { w: Math.round(box.w), h: Math.round(box.h) }, natural: nat, k: r.k });
    }
  }
  return out;
}
/**
 * THE CROP THAT CURES A SOFT PHOTO (owner method in CURRENT-METHODS "Crop / focal point": a fresh copy cut to the
 * design's crop; root cause 9 Dec 2026). Pure. natural { w, h }, focal [fx, fy] (0-1), boxes [{ w, h }] = every box the
 * photo is soft in. The crop takes the TALLEST box shape (in a wider box it is then drawn at the box width, so the file
 * Squarespace serves is never stretched), as big as the photo allows, centred on the focal point (kept inside the
 * photo), scaled down to about 2x the widest box (never up). -> { x, y, w, h, outW, outH, focal: [fx', fy'] } or
 * { error } when even the crop is narrower than a box (a bigger original is needed).
 */
export function cropPlan(natural, focal, boxes, { scale = 2 } = {}) {
  if (!(natural?.w > 0 && natural?.h > 0) || !boxes?.length) return { error: 'no size or no box' };
  const ar = Math.min(...boxes.map((b) => b.w / b.h));
  const w = Math.min(natural.w, Math.round(natural.h * ar)); const h = Math.min(natural.h, Math.round(w / ar));
  const [fx, fy] = Array.isArray(focal) ? focal : [0.5, 0.5];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const x = Math.round(clamp(fx * natural.w - w / 2, 0, natural.w - w)); const y = Math.round(clamp(fy * natural.h - h / 2, 0, natural.h - h));
  const maxW = Math.max(...boxes.map((b) => b.w));
  if (w < maxW) return { error: `the photo is only ${w}px wide in the box shape; the box is ${maxW}px: a bigger original is needed` };
  const outW = Math.min(w, Math.round(maxW * scale)); const outH = Math.round(outW / ar);
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return { x, y, w, h, outW, outH, focal: [r3(clamp((fx * natural.w - x) / w, 0, 1)), r3(clamp((fy * natural.h - y) / h, 0, 1))] };
}
/** Does a list's text use picture <name> (pure; "img": "<name>" with any spaces)? */
export const usesPicture = (text, name) => String(text).split(/"img"\s*:\s*"/).slice(1).some((t) => t.startsWith(`${name}"`));
/** The grid page with a photo's file changed (pure): every <img src="old"> and the --fp of its block.
 *  (19 Dec 2026, Northwind Contact: a --from-design grid page draws its photos as file:///<design>/img/<name>.jpg while
 *  site.json names img/contact/<name>.jpg (the same bytes); the plain match missed it, the grid kept the old photo
 *  and the next convert wrote the old file back into site.json, so the SOFT PHOTO stayed. Now a src ending in
 *  /<old file>, or in /img/<old file's name> (the flat design copy), is changed too; its prefix is kept.) */
export function gridPageWithPhoto(html, oldFile, newFile, focal) {
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fp = `--fp:${focal[0] * 100}% ${focal[1] * 100}%`;
  const base = String(oldFile).split('/').pop();
  const srcs = new Map([[oldFile, newFile]]);
  for (const [, v] of String(html).matchAll(/src="([^"]+)"/g)) {
    if (srcs.has(v)) continue;
    if (v.endsWith(`/${oldFile}`)) srcs.set(v, v.slice(0, -oldFile.length) + newFile);
    else if (v.endsWith(`/img/${base}`) || v === `img/${base}`) srcs.set(v, v.slice(0, v.length - `img/${base}`.length) + newFile);
  }
  let out = String(html);
  for (const [o, n] of srcs) {
    out = out.replace(new RegExp(`--fp:[^;"]*([;"][^>]*>)(<img src="${esc(o)}")`, 'g'), (m, mid, img) => `${fp}${mid}${img}`)
      .split(`src="${o}"`).join(`src="${n}"`);
  }
  return out;
}

/** A picture file's pixel size from its header (JPEG, PNG, WebP, GIF); null when unknown. */
export function imageSize(file) {
  let b; try { b = fs.readFileSync(file); } catch { return null; }
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') { const n = b.readUInt32LE(21); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i += 1; continue; }
      const m = b[i + 1]; const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  return null;
}
/** { <picture name>: { w, h } } of a site's pictures that have a local file (site.json images.<n>.file, in dir). */
export function photoSizesOf(site, dir) {
  const out = {};
  for (const [n, im] of Object.entries(site?.images ?? {})) { if (!im?.file) continue; const s = imageSize(path.join(dir, im.file)); if (s) out[n] = s; }
  return out;
}

/**
 * --write: each soft photo of the page gets a fresh crop (cropPlan) cut by Chrome's own decoder + canvas (the shared
 * headless browser, SQSP_SHARED_CDP or 9555; as the owner's crop example did), saved NEXT TO the original
 * (<name>-<page>-crop.jpg; the original stays). Then site.json images.<name> points at the crop (focal moved into the
 * crop; "uncropped" keeps the old file) and the grid page's <img src> + --fp follow, so the next round and the build
 * use it. Refused when another page's list uses the same picture (its boxes would change too). No site change: the
 * new file is uploaded by the next build / change job.
 */
async function writeCrops(client, page, x, site, geo) {
  assertNotOwnerManaged(client, page); // (owner-managed pages: never changed by the tool)
  const { designDir } = await import('../squarespace/layout-list.mjs');
  const dd = designDir(client); const layout = path.join(dd, 'layout'); const siteFile = path.join(layout, 'site.json');
  const boxes = softPhotoBoxes(x, photoSizesOf(site, dd), { geo });
  const byImg = new Map(); for (const b of boxes) (byImg.get(b.img) ?? byImg.set(b.img, []).get(b.img)).push(b);
  const others = fs.readdirSync(layout).filter((n) => n.endsWith('.json') && n !== 'site.json' && !n.startsWith(page) && !n.endsWith('.built.json'));
  const { chromium } = await import('playwright-core');
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  const raw = JSON.parse(fs.readFileSync(siteFile, 'utf8')); raw.images = raw.images ?? {}; const gf = path.join(dd, `grid-${page}.html`);
  let grid = fs.existsSync(gf) ? fs.readFileSync(gf, 'utf8') : null; let done = 0;
  try {
    for (const [img, list] of byImg) {
      // a picture of the round only (a fresh start's new name) is taken from the round's site view; site.json gets it
      const im = raw.images?.[img] ?? (site.images?.[img]?.file ? { file: site.images[img].file, ...(site.images[img].focal ? { focal: site.images[img].focal } : {}) } : null); if (!im?.file) { console.log(`  ${img}: no file in site.json: skipped`); continue; }
      const users = others.filter((n) => usesPicture(fs.readFileSync(path.join(layout, n), 'utf8'), img));
      if (users.length) { console.log(`  REFUSED ${img}: also used by ${users.join(', ')} (a crop would change those boxes too): give this page its own picture name first`); continue; }
      const plan = cropPlan(list[0].natural, im.focal, list.map((b) => b.box));
      if (plan.error) { console.log(`  ${img}: ${plan.error}`); continue; }
      const src = path.join(dd, im.file); const ext = path.extname(im.file);
      const rel = im.file.slice(0, -ext.length).replace(/-[a-z0-9-]+-crop$/, '') + `-${page}-crop.jpg`;
      const b64 = fs.readFileSync(src).toString('base64'); const mime = /png$/i.test(ext) ? 'image/png' : /webp$/i.test(ext) ? 'image/webp' : 'image/jpeg';
      const out = await tab.evaluate(async ({ b64, mime, p }) => {
        const im = new Image(); im.src = `data:${mime};base64,${b64}`; await im.decode();
        const c = document.createElement('canvas'); c.width = p.outW; c.height = p.outH; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.drawImage(im, p.x, p.y, p.w, p.h, 0, 0, p.outW, p.outH); return c.toDataURL('image/jpeg', 0.9).split(',')[1];
      }, { b64, mime, p: plan });
      fs.writeFileSync(path.join(dd, rel), Buffer.from(out, 'base64'));
      raw.images[img] = { ...im, file: rel, focal: plan.focal, uncropped: im.uncropped ?? im.file };
      if (grid) grid = gridPageWithPhoto(grid, im.file, rel, plan.focal);
      done += 1;
      console.log(`  ${img}: ${im.file} -> ${rel} (${plan.outW}x${plan.outH}, cut ${plan.w}x${plan.h} at ${plan.x},${plan.y}; focal ${plan.focal.join(', ')}) for ${list.map((b) => `${b.W}px ${b.box.w}x${b.box.h}`).join(', ')}`);
    }
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
  if (done) { fs.writeFileSync(siteFile, `${JSON.stringify(raw, null, 2)}\n`); if (grid != null) fs.writeFileSync(gf, grid); }
  console.log(`${done} crop(s) written${done ? ' (site.json + the grid page point at them; look at them next to the originals, then run the round again)' : ''}`);
}

/** Which list the command judges (pure but for file times): the last look round's (grid-rounds/<page>.list.json +
 *  grid-rounds/site.json) when newer than the saved layout/<page>.json, else the saved one. */
export function listSource(dd, page, { mtime = (f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0) } = {}) {
  const saved = path.join(dd, 'layout', `${page}.json`); const round = path.join(dd, 'grid-rounds', `${page}.list.json`); const rsite = path.join(dd, 'grid-rounds', 'site.json');
  // the page's OWN site view first (19 Dec 2026: parallel pages overwrite the shared grid-rounds/site.json)
  const psite = path.join(dd, 'grid-rounds', `${page}.site.json`);
  if (mtime(round) && mtime(psite) && mtime(round) > mtime(saved)) return { pageFile: round, siteFile: psite, why: 'the last look round (grid-rounds/, its own site view), newer than the saved list' };
  if (mtime(round) && mtime(rsite) && mtime(round) > mtime(saved)) return { pageFile: round, siteFile: rsite, why: 'the last look round (grid-rounds/), newer than the saved list' };
  return { pageFile: saved, siteFile: null, why: 'the saved list (layout/)' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [client, page] = process.argv.slice(2);
  if (!client || !page) { console.log('usage: node scripts/list-photo-sharpness.mjs <clientId> <page> [--write]'); process.exit(2); }
  const { readSite, readPage, expandPage, pageReader, designDir } = await import('../squarespace/layout-list.mjs');
  // THE PAGE AS IT IS NOW (9 Dec 2026, Stacy Services: after a fresh start the command read the OLD saved list and said
  // "no soft photos"): the last look round's list + site view (grid-rounds/, written by grid-design.mjs look) when it
  // is newer than the saved list, else the saved list
  const pick = listSource(designDir(client), page);
  console.log(`judged: ${pick.why}`);
  const site = readSite(client, { file: pick.siteFile }); const x = expandPage(readPage(client, page, { file: pick.pageFile }), site, { pageOf: pageReader(client) });
  let fd = null; try { fd = JSON.parse(fs.readFileSync(path.join(designDir(client), '..', 'foundation.json'), 'utf8')); } catch { /* none */ }
  const f = softPhotoFaults(x, photoSizesOf(site, designDir(client)), { geo: gridGeometry(fd) });
  if (process.argv.includes('--write') && f.length) { await writeCrops(client, page, x, site, gridGeometry(fd)); process.exit(0); }
  for (const l of f) console.log(`  FAULT ${l}`);
  console.log(f.length ? `${f.length} soft photo(s)` : 'no soft photos');
  process.exitCode = f.length ? 1 : 0;
}
