// A logo whose WHITE parts must show on a LIGHT background (owner's review, 25 Nov: "the logo's white part sits
// on a white background, so the logo is broken"): the near-white pixels are recoloured to the design's ink,
// transparency and colours are kept. Writes logos/<name>-dark-parts.png and adds it to logos/logos.json (on: light).
// Uses one tab of the shared Chrome (a canvas), closed at the end.
//   node squarespace/logo-dark-parts.mjs <clientId> "<logo file name in logos/>" [#ink]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const { chromium } = require('playwright-core');
const [clientId, name, inkArg] = process.argv.slice(2);
if (!clientId || !name) { console.log('Usage: node squarespace/logo-dark-parts.mjs <clientId> "<logo file>" [#ink]'); process.exit(1); }
const dir = path.join(HERE, '..', 'data', 'clients', clientId, 'logos');
const src = path.join(dir, name);
// The name "<logo>-dark-parts.png" is what exact-place.js (LOGO CONTRAST) looks for: do not change it.
const outName = name.replace(/\.png$/i, '') + '-dark-parts.png';
const ink = (inkArg ?? '#0A0A0A').replace('#', '');
const rgb = [0, 2, 4].map((k) => parseInt(ink.slice(k, k + 2), 16));
const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
let tab = null;
try {
  tab = await browser.contexts()[0].newPage();
  await tab.goto('about:blank');
  const data = `data:image/png;base64,${fs.readFileSync(src).toString('base64')}`;
  const r = await tab.evaluate(async ({ data, rgb }) => {
    const img = new Image(); img.src = data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height); const p = d.data; let n = 0; let seen = 0;
    for (let i = 0; i < p.length; i += 4) {
      if (p[i + 3] < 8) continue;
      seen++;
      const mx = Math.max(p[i], p[i + 1], p[i + 2]); const mn = Math.min(p[i], p[i + 1], p[i + 2]);
      // near-white or light grey (no colour): the lighter it is, the more of the ink it takes
      if (mx - mn < 48 && mn > 120) { const t = Math.min(1, (mn - 120) / 80); p[i] = Math.round(p[i] + (rgb[0] - p[i]) * t); p[i + 1] = Math.round(p[i + 1] + (rgb[1] - p[i + 1]) * t); p[i + 2] = Math.round(p[i + 2] + (rgb[2] - p[i + 2]) * t); n++; }
    }
    g.putImageData(d, 0, 0);
    return { png: c.toDataURL('image/png'), width: c.width, height: c.height, changed: n, seen };
  }, { data, rgb });
  fs.writeFileSync(path.join(dir, outName), Buffer.from(r.png.split(',')[1], 'base64'));
  const indexFile = path.join(dir, 'logos.json');
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  const base = index.find((l) => l.name === name);
  const entry = { ...(base ?? {}), name: outName, file: path.join(dir, outName), what: `${base?.what ?? name} White parts recoloured to ink (#${ink}) for LIGHT backgrounds.`, on: 'light', transparent: true, width: r.width, height: r.height, variantOf: name };
  const k = index.findIndex((l) => l.name === outName);
  if (k >= 0) index[k] = entry; else index.push(entry);
  fs.writeFileSync(indexFile, JSON.stringify(index, null, 1));
  console.log(`${outName}: ${r.changed} of ${r.seen} visible pixels recoloured to #${ink}; ${r.width}x${r.height}; added to logos.json (on: light)`);
} finally { await tab?.close().catch(() => {}); await browser.close().catch(() => {}); }
