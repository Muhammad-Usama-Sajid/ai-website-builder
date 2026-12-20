// A LOGO FOR DARK BACKGROUNDS (owner, 6 Dec 2026, Wellness: "make the logo PNG and a separate logo for dark
// backgrounds"; her current logo has black and teal words that vanish on the dark teal header / footer). The reverse
// of logo-dark-parts.mjs: the logo's words (every pixel that is NOT the warm accent mark) are recoloured to a light ink,
// the accent mark (warm colours: reds, oranges, golds) keeps its own colours, transparency is kept. Same logo, no
// redesign. Writes logos/<name>-light-parts.png (on: dark) and logos/<name>-transparent.png (a clean copy, on: light),
// trimmed to the drawn pixels, and adds both to logos/logos.json. Uses a local headless Chrome (a canvas).
//   node squarespace/logo-light-parts.mjs <clientId> "<logo file name in logos/>" [#ink] [--keep-hues 0-65,330-360]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));

/** RGB (0-255) -> { h (0-360), s (0-1), l (0-1) } (pure). */
export function hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const l = (mx + mn) / 2; const d = mx - mn;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return { h: (h + 360) % 360, s, l };
}

/** Is this pixel part of the warm accent mark (kept)? hue in one of the ranges, clearly coloured (pure). */
export function isAccent(r, g, b, ranges = [[0, 65], [330, 360]], minSat = 0.3) {
  const { h, s, l } = hsl(r, g, b);
  return s >= minSat && l > 0.12 && ranges.some(([a, z]) => h >= a && h <= z);
}

/** The light-parts pixel (pure): the accent keeps its colour, everything else takes the ink; alpha kept. */
export function lightPixel([r, g, b, a], ink, ranges) {
  if (!a) return [r, g, b, a];
  return isAccent(r, g, b, ranges) ? [r, g, b, a] : [ink[0], ink[1], ink[2], a];
}

async function main() {
  const args = process.argv.slice(2); const ki = args.indexOf('--keep-hues');
  const ranges = ki >= 0 ? args.splice(ki, 2)[1].split(',').map((x) => x.split('-').map(Number)) : [[0, 65], [330, 360]];
  const [clientId, name, inkArg] = args;
  if (!clientId || !name) { console.log('Usage: node squarespace/logo-light-parts.mjs <clientId> "<logo file>" [#ink] [--keep-hues 0-65,330-360]'); process.exit(1); }
  const dir = path.join(HERE, '..', 'data', 'clients', clientId, 'logos');
  const src = path.join(dir, name); if (!fs.existsSync(src)) throw new Error(`no logo ${src}`);
  const ink = (inkArg ?? '#FBF7F0').replace('#', ''); const rgb = [0, 2, 4].map((k) => parseInt(ink.slice(k, k + 2), 16));
  const { chromium } = require('playwright-core');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage();
    await p.goto(pathToFileURL(src).href);
    const out = await p.evaluate(async ({ ink, ranges, isAccentSrc, hslSrc, lightSrc }) => {
      // the pure functions, the same text as in this module
      const hsl = new Function(`return ${hslSrc}`)(); const isAccent = new Function('hsl', `return ${isAccentSrc}`)(hsl); const lightPixel = new Function('isAccent', `return ${lightSrc}`)(isAccent);
      const img = document.querySelector('img'); await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height); const px = d.data;
      let x0 = c.width; let y0 = c.height; let x1 = 0; let y1 = 0;
      const plain = new Uint8ClampedArray(px);
      for (let i = 0; i < px.length; i += 4) {
        const [r, g, bb, a] = lightPixel([px[i], px[i + 1], px[i + 2], px[i + 3]], ink, ranges); px[i] = r; px[i + 1] = g; px[i + 2] = bb; px[i + 3] = a;
        if (a > 8) { const k = i / 4; const xx = k % c.width; const yy = Math.floor(k / c.width); x0 = Math.min(x0, xx); y0 = Math.min(y0, yy); x1 = Math.max(x1, xx); y1 = Math.max(y1, yy); }
      }
      const crop = (data) => { const t = document.createElement('canvas'); t.width = x1 - x0 + 1; t.height = y1 - y0 + 1; const full = document.createElement('canvas'); full.width = c.width; full.height = c.height; full.getContext('2d').putImageData(new ImageData(data, c.width, c.height), 0, 0); t.getContext('2d').drawImage(full, -x0, -y0); return t.toDataURL('image/png'); };
      return { light: crop(px), plain: crop(plain), w: x1 - x0 + 1, h: y1 - y0 + 1 };
    }, { ink: rgb, ranges, isAccentSrc: isAccent.toString(), hslSrc: hsl.toString(), lightSrc: lightPixel.toString() });
    const base = name.replace(/\.png$/i, '');
    const lightName = `${base}-light-parts.png`; const plainName = `${base}-transparent.png`;
    fs.writeFileSync(path.join(dir, lightName), Buffer.from(out.light.split(',')[1], 'base64'));
    fs.writeFileSync(path.join(dir, plainName), Buffer.from(out.plain.split(',')[1], 'base64'));
    const lj = path.join(dir, 'logos.json'); const list = fs.existsSync(lj) ? JSON.parse(fs.readFileSync(lj, 'utf8')) : [];
    const put = (row) => { const i = list.findIndex((x) => x.name === row.name); if (i >= 0) list[i] = row; else list.push(row); };
    put({ name: plainName, file: path.join(dir, plainName), what: `${name}, trimmed, transparent (for LIGHT backgrounds)`, on: 'light', transparent: true });
    put({ name: lightName, file: path.join(dir, lightName), what: `${name} for DARK backgrounds: the words in ${'#' + ink}, the accent mark in its own colours (logo-light-parts.mjs)`, on: 'dark', transparent: true });
    fs.writeFileSync(lj, `${JSON.stringify(list, null, 1)}\n`);
    console.log(`${plainName} and ${lightName}: ${out.w}x${out.h}px -> ${dir}`);
  } finally { await b.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exit(2); });
