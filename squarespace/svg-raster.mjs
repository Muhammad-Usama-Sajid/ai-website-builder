// AN SVG PICTURE BECOMES A PNG BEFORE THE UPLOAD (13 Dec 2026, alexmorgan Services build: "UPLOAD FAILED: not a
// picture file (jpg, png, gif, webp): icon-retainer.svg"). Squarespace's library takes only jpg / png / gif / webp, but
// the owner's rule says an icon = the SVG / picture in a NATIVE image block, and free designs draw icons as SVG files.
// So the builder uploads a sharp PNG made from the SVG: transparent background (no box behind the icon), the SVG's own
// proportions (viewBox, else width/height). Its long side (15 Dec 2026, Northwind new-home s5: an 800x700 delta drawing
// drawn 768x700 loaded a 512px file, gate "LOADED PHOTO FILE ... stretched x1.56") = max(512, the SVG's own long side),
// at most 2000: an icon stays 512 (crisp on a phone at 3x up to ~170 px), a big drawing gets its own size.
// The PNG is written next to the SVG as <name>.svg.png and made again when the SVG is newer OR the PNG is smaller than
// that size (an old 512px PNG of a big SVG); rasterTooSmall tells the builder to upload such a picture again.
//   import { uploadFileFor } from './svg-raster.mjs';  const file = await uploadFileFor(svgOrPicturePath);
//   node squarespace/svg-raster.mjs <file.svg>        writes <file.svg>.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RASTER_PX = 512;
export const RASTER_MAX_PX = 2000;

export const isSvg = (file) => /\.svg$/i.test(String(file));

/** The PNG's path for an SVG (next to it). Pure. */
export const rasterPath = (svgFile) => `${svgFile}.png`;

/** The SVG's proportions from its viewBox (else width / height; else square). Pure. */
export function svgRatio(text) {
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (vb && +vb[1] > 0 && +vb[2] > 0) return +vb[1] / +vb[2];
  const w = /\swidth\s*=\s*["']\s*([\d.]+)/i.exec(text); const h = /\sheight\s*=\s*["']\s*([\d.]+)/i.exec(text);
  if (w && h && +w[1] > 0 && +h[1] > 0) return +w[1] / +h[1];
  return 1;
}

/** The SVG's own long side in px: its width / height (px numbers, not %), else its viewBox; 0 when none. Pure. */
export function svgOwnLong(text) {
  const head = /<svg\b[^>]*>/i.exec(String(text))?.[0] ?? '';
  const dim = (k) => { const m = new RegExp(`\\s${k}\\s*=\\s*["']\\s*([\\d.]+)\\s*(px)?\\s*["']`, 'i').exec(head); return m ? +m[1] : 0; };
  const w = dim('width'); const h = dim('height');
  if (w > 0 || h > 0) return Math.max(w, h);
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(head);
  return vb ? Math.max(+vb[1], +vb[2]) : 0;
}

/** The PNG's long side for this SVG: max(RASTER_PX, its own long side), at most RASTER_MAX_PX. Pure. */
export const rasterPx = (text) => Math.min(RASTER_MAX_PX, Math.max(RASTER_PX, Math.round(svgOwnLong(text))));

/** A PNG file's width x height from its header, or null (not a PNG). */
export function pngSize(file) {
  try {
    const b = fs.readFileSync(file);
    if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.toString('latin1', 12, 16) !== 'IHDR') return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  } catch { return null; }
}

/** True when the SVG's PNG is missing, not a PNG, or smaller than rasterPx (an old 512px PNG of a big drawing). */
export function rasterTooSmall(svgFile, pngFile = rasterPath(svgFile)) {
  const sz = pngSize(pngFile); if (!sz) return true;
  return Math.max(sz.width, sz.height) < rasterPx(fs.readFileSync(svgFile, 'utf8'));
}

/** The PNG size: px (default RASTER_PX) on the long side. Pure. */
export function rasterSize(ratio, px = RASTER_PX) {
  return ratio >= 1 ? { width: px, height: Math.max(1, Math.round(px / ratio)) } : { width: Math.max(1, Math.round(px * ratio)), height: px };
}

/** True when the PNG must be made (missing or older than the SVG). */
export function needsRaster(svgFile, pngFile = rasterPath(svgFile)) {
  if (!fs.existsSync(pngFile)) return true;
  return fs.statSync(pngFile).mtimeMs < fs.statSync(svgFile).mtimeMs || rasterTooSmall(svgFile, pngFile);
}

/** Draws the SVG in a headless browser, transparent, at its size; writes the PNG. `launch` can be handed in (tests). */
export async function rasterize(svgFile, { px, launch } = {}) {
  const text = fs.readFileSync(svgFile, 'utf8');
  px ??= rasterPx(text);
  const { width, height } = rasterSize(svgRatio(text), px);
  const go = launch ?? (async () => (await import('playwright-core')).chromium.launch({ channel: 'chrome', headless: true }));
  const b = await go();
  try {
    const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const src = `data:image/svg+xml;base64,${Buffer.from(text).toString('base64')}`;
    await p.setContent(`<html><body style="margin:0;background:transparent"><img src="${src}" style="display:block;width:${width}px;height:${height}px"></body></html>`);
    await p.waitForFunction(() => document.images[0]?.complete);
    const out = rasterPath(svgFile);
    await p.screenshot({ path: out, omitBackground: true, clip: { x: 0, y: 0, width, height } });
    return { file: out, width, height };
  } finally { await b.close(); }
}

/** The file to upload: the picture itself, or for an SVG its PNG (made when missing or older). */
export async function uploadFileFor(file, opts = {}) {
  if (!isSvg(file)) return file;
  if (needsRaster(file)) await rasterize(file, opts);
  return rasterPath(file);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const f = process.argv[2];
  if (!f || !isSvg(f)) { console.log('Usage: node squarespace/svg-raster.mjs <file.svg>'); process.exit(1); }
  rasterize(f).then((r) => console.log(`PNG ${r.width}x${r.height}: ${r.file}`)).catch((e) => { console.log(`FAILED: ${e.message}`); process.exitCode = 1; });
}
