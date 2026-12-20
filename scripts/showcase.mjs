// THE HOME SHOWCASE PICTURE FOR THE PARTNER (owner, tool chat, 19 Dec 2026: "whenever you deliver to the partner, make
// the Home page screenshot nice, the way we made it for the Wix website; only the Home page; and the message as before").
// The Wix way (Yap Vista, 17 Dec 2026, data/clients/mz81b7a72162/files/screenshots/yap-vista-showcase.jpg): a
// Dribbble-style picture: the site's own dark colour as the canvas with a soft glow of its accent colour; LEFT = the top
// of the Home page, large, in a frame with round top corners; RIGHT = a later part of the page, smaller, to the bottom.
//   node scripts/showcase.mjs <clientId> --site <url> [--password 123] [--out <jpg>] [--from <full-page png/jpg>]
// Writes data/clients/<id>/delivery/home-showcase.jpg (and home-1440.jpg, the full Home picture it was made from).
// deliver-site.mjs makes it in step 1 and attaches it to the partner's card in step 2 (with the message, as before).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'package.json'));

// The canvas 1600 x 1200 (shot at 1.5x = 2400 x 1800, as the Wix one); the two frames' place and size.
export const CANVAS = { w: 1600, h: 1200 };
export const LEFT = { x: 60, y: 70, w: 905, h: 1130 };
export const RIGHT = { x: 996, y: 0, w: 545, h: 1200 };

/** '#0F3B2E' -> { r, g, b } (null when not a colour). */
export function hexRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim()); if (!m) return null;
  const n = parseInt(m[1], 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
const lum = ({ r, g, b }) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const chroma = ({ r, g, b }) => Math.max(r, g, b) - Math.min(r, g, b);
const toHex = ({ r, g, b }) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });

/** The showcase colours from the site palette (pure). canvas = the darkest COLOURED site colour (a near-black is
 *  skipped when a dark colour exists: Brightleaf green, not its black), a little darker; light = the canvas a little
 *  lighter (the soft top-left light); glow = the most colourful light-to-middle colour (the accent: gold). */
export function showcaseColours(palette) {
  const cols = (palette ?? []).map((h) => ({ h, c: hexRgb(h) })).filter((x) => x.c);
  if (!cols.length) return { canvas: '#14201a', light: '#24382d', glow: 'rgba(201,161,90,.20)' };
  const dark = cols.filter((x) => lum(x.c) < 90).sort((a, b) => lum(a.c) - lum(b.c));
  const pick = dark.find((x) => chroma(x.c) >= 25) ?? dark[0] ?? [...cols].sort((a, b) => lum(a.c) - lum(b.c))[0];
  const base = pick.c; const black = { r: 0, g: 0, b: 0 }; const white = { r: 255, g: 255, b: 255 };
  const accent = [...cols].filter((x) => x !== pick && lum(x.c) > 60 && lum(x.c) < 210).sort((a, b) => chroma(b.c) - chroma(a.c))[0]?.c ?? { r: 201, g: 161, b: 90 };
  return { canvas: toHex(mix(base, black, 0.18)), light: toHex(mix(base, white, 0.1)), glow: `rgba(${accent.r},${accent.g},${accent.b},.20)` };
}

/** Where the two frames cut the page (pure). pageW / pageH = the full picture's size in px; sectionTops = the section
 *  tops in the same px. The left frame shows the top (from topCrop); the right frame starts at the first section top
 *  at or after the left frame's end (a clean section start), or right after it, and never so low that it runs out of page. */
export function showcaseCuts({ pageW, pageH, sectionTops = [], topCrop = 0 }) {
  const leftEnd = topCrop + LEFT.h * pageW / LEFT.w;
  const rightH = RIGHT.h * pageW / RIGHT.w;
  const maxStart = Math.max(0, pageH - rightH);
  const next = [...sectionTops].sort((a, b) => a - b).find((t) => t >= leftEnd - 40 && t <= maxStart);
  const rightStart = Math.round(Math.min(next ?? leftEnd, maxStart));
  return { topCrop: Math.round(topCrop), rightStart, leftEnd: Math.round(leftEnd), rightH: Math.round(rightH) };
}

/** The showcase page (pure): the HTML a browser draws at CANVAS size. src = a data: or file: address of the full picture. */
export function showcaseHtml({ src, colours, cuts, pageW }) {
  const { canvas, light, glow } = colours;
  return `<!doctype html><html><head><style>
  html,body{margin:0;width:${CANVAS.w}px;height:${CANVAS.h}px;overflow:hidden;background:${canvas}}
  body{background:radial-gradient(circle at 18% 8%, ${light} 0, transparent 45%), radial-gradient(circle at 90% 95%, ${light} 0, transparent 50%), ${canvas};}
  .p{position:absolute;overflow:hidden;background:#fff;box-shadow:0 40px 80px -30px rgba(0,0,0,.65), 0 0 0 1px rgba(255,255,255,.06)}
  .p img{position:absolute;left:0;width:100%}
  .l{left:${LEFT.x}px;top:${LEFT.y}px;width:${LEFT.w}px;height:${LEFT.h}px;border-radius:14px 14px 0 0}
  .r{left:${RIGHT.x}px;top:${RIGHT.y}px;width:${RIGHT.w}px;height:${RIGHT.h}px}
  .glow{position:absolute;width:520px;height:520px;border-radius:50%;left:-160px;top:-180px;background:radial-gradient(circle, ${glow}, transparent 65%)}
</style></head><body><div class="glow"></div>
  <div class="p l"><img id="a" src="${src}" style="top:${(-cuts.topCrop * LEFT.w / pageW).toFixed(1)}px"></div>
  <div class="p r"><img id="b" src="${src}" style="top:${(-cuts.rightStart * RIGHT.w / pageW).toFixed(1)}px"></div>
</body></html>`;
}

/** The full Home picture at 1440 (a clean browser; the visitor password typed when the lock screen shows; every lazy
 *  picture and scroll animation shown first). -> { file, pageW, pageH, sectionTops } */
export async function homeShot(site, file, { password = '123', width = 1440 } = {}) {
  const { chromium } = require('playwright-core');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width, height: 900 } })).newPage();
    await p.goto(site, { waitUntil: 'load', timeout: 90000 });
    const box = p.locator('input[type=password]').first();
    if (await box.count()) { await box.fill(String(password)); await box.press('Enter'); await p.waitForLoadState('load'); await p.waitForTimeout(4000); }
    // scroll down and back, slowly: lazy pictures load and the scroll animations play (else half the page is blank)
    await p.evaluate(async () => { const H = document.documentElement.scrollHeight; for (let y = 0; y < H; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 180)); } window.scrollTo(0, 0); });
    await p.evaluate(async () => { await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; setTimeout(r, 8000); })))); });
    await p.addStyleTag({ content: '*{animation-delay:0s!important;transition:none!important} [data-animation-role],.preFade,.preSlide,.preScale,.preClip{opacity:1!important;transform:none!important;clip-path:none!important}' });
    await p.waitForTimeout(1500);
    const info = await p.evaluate(() => ({ pageW: document.documentElement.clientWidth, sectionTops: [...document.querySelectorAll('section[data-section-id], footer, #footer-sections')].map((s) => Math.round(s.getBoundingClientRect().top + window.scrollY)) }));
    const { fullPageShot } = await import('../squarespace/tall-shot.mjs');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await fullPageShot(p, file, { quality: 90 });
    const pageH = await p.evaluate(() => Math.ceil(Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)));
    return { file, pageW: info.pageW, pageH, sectionTops: info.sectionTops };
  } finally { await b.close(); }
}

/** Draws the showcase jpg from a full picture. -> out */
export async function drawShowcase({ from, out, palette, pageW, pageH, sectionTops = [] }) {
  const { chromium } = require('playwright-core');
  const mime = /\.png$/i.test(from) ? 'image/png' : 'image/jpeg';
  const src = `data:${mime};base64,${fs.readFileSync(from).toString('base64')}`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: CANVAS.w, height: CANVAS.h }, deviceScaleFactor: 1.5 });
    if (!pageW || !pageH) { // the size of the picture itself (a --from picture without a page)
      await p.setContent(`<img id="i" src="${src}">`); await p.waitForFunction(() => document.getElementById('i').complete);
      ({ pageW, pageH } = await p.evaluate(() => ({ pageW: document.getElementById('i').naturalWidth, pageH: document.getElementById('i').naturalHeight })));
    }
    const cuts = showcaseCuts({ pageW, pageH, sectionTops });
    await p.setContent(showcaseHtml({ src, colours: showcaseColours(palette), cuts, pageW }));
    await p.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
    await p.waitForTimeout(300);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await p.screenshot({ path: out, type: 'jpeg', quality: 92 });
    return out;
  } finally { await b.close(); }
}

/** The site palette of a card (data/clients/<id>/foundation.json palette), [] when none. */
export function cardPalette(clientId, { root = ROOT } = {}) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'data', 'clients', clientId, 'foundation.json'), 'utf8')).palette ?? []; } catch { return []; }
}

/** The whole step: the Home picture, then the showcase. -> the showcase file */
export async function makeShowcase(clientId, { site, password = '123', out = null, from = null, root = ROOT } = {}) {
  const dir = path.join(root, 'data', 'clients', clientId, 'delivery');
  const target = out ?? path.join(dir, 'home-showcase.jpg');
  if (from) return drawShowcase({ from, out: target, palette: cardPalette(clientId, { root }) });
  if (!site) throw new Error('showcase: --site <url> is needed (or --from <full-page picture>)');
  const shot = await homeShot(site, path.join(dir, 'home-1440.jpg'), { password });
  return drawShowcase({ from: shot.file, out: target, palette: cardPalette(clientId, { root }), pageW: shot.pageW, pageH: shot.pageH, sectionTops: shot.sectionTops });
}

if (process.argv[1] && path.basename(process.argv[1]) === 'showcase.mjs') {
  const a = process.argv.slice(2); const opt = (n, d = null) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
  const id = a[0];
  if (!id || id.startsWith('--')) { console.log('usage: node scripts/showcase.mjs <clientId> --site <url> [--password 123] [--out <jpg>] [--from <full-page picture>]'); process.exit(2); }
  const f = await makeShowcase(id, { site: opt('--site'), password: opt('--password', '123'), out: opt('--out'), from: opt('--from') });
  console.log(`showcase: ${path.relative(ROOT, f)}`);
}
