// READ-ONLY (28 Nov 2026): compare a design file with the client's mockup picture, section by section, at the same
// scale. For each section: the mockup band (scaled to the design width) on top, the design section below, one picture.
//   node scripts/mockup-compare.mjs <design.html> <mockup.png> <width> <mockupX0> <mockupX1> <y-bands> <outDir> [tag]
//   y-bands: mockup y boundaries "0,49,381,..." (n+1 numbers for n parts; header first, then sections, then footer).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { pythonPath } from './local-tools.mjs';

const [file, mock, wArg, x0, x1, bandsArg, outDir, tag = ''] = process.argv.slice(2);
const width = Number(wArg);
const bands = bandsArg.split(',').map(Number);
fs.mkdirSync(outDir, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true });
const parts = [];
try {
  const phone = width < 600;
  const ctx = await b.newContext({ viewport: { width, height: 900 }, isMobile: phone, hasTouch: phone });
  const t = await ctx.newPage();
  await t.goto(pathToFileURL(path.resolve(file)).href, { waitUntil: 'networkidle' });
  await t.waitForTimeout(600);
  const rects = await t.evaluate(() => [...document.querySelectorAll('body > header, body > section, body > footer')].map((e) => { const r = e.getBoundingClientRect(); return { y: r.top + scrollY, h: r.height, name: e.className || e.tagName.toLowerCase() }; }));
  const full = path.join(outDir, `_full${tag}.png`);
  await t.screenshot({ path: full, fullPage: true });
  for (let i = 0; i < rects.length && i < bands.length - 1; i++) parts.push({ ...rects[i], m0: bands[i], m1: bands[i + 1] });
  fs.writeFileSync(path.join(outDir, `_parts${tag}.json`), JSON.stringify({ full, mock: path.resolve(mock), width, x0: Number(x0), x1: Number(x1), parts }, null, 1));
} finally { await b.close(); }
// stitching in Python (OpenCV)
execFileSync(pythonPath(), ['-I', path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), 'mockup-compare-stitch.py'), path.join(outDir, `_parts${tag}.json`), outDir, tag], { stdio: 'inherit' });
