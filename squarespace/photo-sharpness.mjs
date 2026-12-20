// PHOTO SHARPNESS CHECK (1 Dec 2026, owner: "I can see many pictures blurry, please improve them with ChatGPT").
// READ-ONLY on the site. For every photo of a page, at 1920 and 1440 (device scale 1) and 390 (device scale 3), it
// compares the ORIGINAL picture's size (Squarespace's data-image-dimensions="WxH"; for a code-block <img> the
// ?format=original file) with the size the photo is DRAWN at (object-fit cover/contain worked out, so a small photo
// in a tall card counts at the size it is really stretched to, not only the box width).
//   BLURRY = original narrower than 1.3x the drawn width on desktop, or than 2x on the phone.
// It saves a picture of each blurry photo as shown, so Claude LOOKS at it (a number for "softness" was tried on
// Wellness new-home and dropped: it follows the photo's content, not its sharpness).
// Output per photo: page, section, block id, original size, drawn size, served variant (?format=NNNw), the library
// address of the original, and which other pages of the site use the same picture (a shared library item must
// never be swapped: upload a fresh copy and set it on that block).
//
//   node squarespace/photo-sharpness.mjs <site> <clientId> <pages or new-*> [--widths 1920,1440,390] [--no-usage] [--no-shots]
//   node squarespace/photo-sharpness.mjs list <clientId>                       LIST.md again from photos.json + status.json
//   node squarespace/photo-sharpness.mjs download <clientId> [picture.jpg...]  originals of the BLURRY photos, full size, real JPG
//   node squarespace/photo-sharpness.mjs status <clientId> <picture.jpg> "<status>" [--sharp <file>]
// Files: data/clients/<id>/design/img/sharpen/ (LIST.md, photos.json, status.json, shots/, originals, <name>-sharp.*).
// Uses its OWN tab of the shared browser (http://127.0.0.1:9555), the page in a same-origin frame (never the editor),
// and closes it. Never saves anything to the site.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ the rules (pure, tested in test/photo-sharpness.test.js)
export const RULES = { desktopMin: 1.3, phoneMin: 2, phoneBelow: 600, phoneScale: 3, loadedMin: 0.87 };
export const DEFAULT_WIDTHS = [1920, 1440, 390];
export const isPhone = (width) => Number(width) < RULES.phoneBelow;
export const scaleFor = (width) => (isPhone(width) ? RULES.phoneScale : 1);

/** "2400x1600" -> { w: 2400, h: 1600 } (null when missing / broken). */
export function parseDims(s) {
  const m = String(s ?? '').match(/^\s*(\d+)\s*x\s*(\d+)\s*$/i);
  return m && +m[1] > 0 && +m[2] > 0 ? { w: +m[1], h: +m[2] } : null;
}

/**
 * The size the picture is really DRAWN at inside its box (CSS px). cover = scaled until the box is filled (part is cut
 * off), contain / scale-down = scaled until it fits, none = its own size, fill (and anything else) = the box.
 */
export function drawnSize({ boxW, boxH, origW, origH, fit = 'fill' }) {
  if (!(boxW > 0 && boxH > 0 && origW > 0 && origH > 0)) return { w: Math.max(0, boxW || 0), h: Math.max(0, boxH || 0) };
  if (fit === 'cover') { const s = Math.max(boxW / origW, boxH / origH); return { w: origW * s, h: origH * s }; }
  if (fit === 'contain') { const s = Math.min(boxW / origW, boxH / origH); return { w: origW * s, h: origH * s }; }
  if (fit === 'scale-down') { const s = Math.min(1, boxW / origW, boxH / origH); return { w: origW * s, h: origH * s }; }
  if (fit === 'none') return { w: origW, h: origH };
  return { w: boxW, h: boxH };
}

/** Original pixels per drawn CSS pixel (the smaller of both sides: a "fill" box can stretch one side more). */
export function sharpRatio({ origW, origH, drawnW, drawnH }) {
  const a = drawnW > 0 ? origW / drawnW : Infinity; const b = drawnH > 0 && origH ? origH / drawnH : Infinity;
  return Math.min(a, b);
}

/** BLURRY when the original is under 1.3x (desktop) / 2x (phone) the drawn size; else ok. */
export function verdict(ratio, width) {
  const need = isPhone(width) ? RULES.phoneMin : RULES.desktopMin;
  return ratio < need ? 'BLURRY' : 'ok';
}

/** One measured photo at one width -> its row (all numbers rounded). */
export function judge(m) {
  const dims = parseDims(m.dims);
  const d = dims ? drawnSize({ boxW: m.boxW, boxH: m.boxH, origW: dims.w, origH: dims.h, fit: m.fit }) : { w: m.boxW, h: m.boxH };
  const ratio = dims ? sharpRatio({ origW: dims.w, origH: dims.h, drawnW: d.w, drawnH: d.h }) : NaN;
  let v = dims ? verdict(ratio, m.width) : 'UNKNOWN SIZE';
  // gate batch 2 Dec 2026 (Wellness Root & Rise s5 1440: the browser loaded ?format=500w, 473px, for a photo drawn
  // 906px wide: x1.9 and soft, while the 1400px original said "ok"): the LOADED file (naturalWidth) against the drawn
  // size times the device scale; under 0.87 (stretched more than x1.15) = BLURRY (loaded file)
  // the loaded file's width: the ?format=NNNw variant (capped at the original); naturalWidth only without a srcset
  // (with one, Chrome divides it by the chosen density: Regen 390 showed 390 for a 500w file)
  let loadedRatio = null; let lw = null; let lh = null;
  const fw = /^(\d+)w$/.exec(String(m.served ?? ''));
  if (fw && dims) { lw = Math.min(+fw[1], dims.w); lh = Math.round((lw * dims.h) / dims.w); } else if (!m.srcset && m.loadedW > 0 && m.loadedH > 0) { lw = m.loadedW; lh = m.loadedH; }
  if (m.loadedW > 0 && lw > 0 && lh > 0 && d.w > 0 && d.h > 0) {
    const dl = drawnSize({ boxW: m.boxW, boxH: m.boxH, origW: lw, origH: lh, fit: m.fit });
    loadedRatio = Math.round(sharpRatio({ origW: lw, origH: lh, drawnW: dl.w * (m.dpr || 1), drawnH: dl.h * (m.dpr || 1) }) * 100) / 100;
    if (v === 'ok' && loadedRatio < RULES.loadedMin) v = 'BLURRY';
  }
  return { ...m, orig: dims ? `${dims.w}x${dims.h}` : null, drawn: `${Math.round(d.w)}x${Math.round(d.h)}`, box: `${Math.round(m.boxW)}x${Math.round(m.boxH)}`,
    ratio: Number.isFinite(ratio) ? Math.round(ratio * 100) / 100 : null, need: isPhone(m.width) ? RULES.phoneMin : RULES.desktopMin, verdict: v,
    ...(loadedRatio != null ? { loaded: `${lw}x${lh}`, loadedRatio, ...(v === 'BLURRY' && ratio >= (isPhone(m.width) ? RULES.phoneMin : RULES.desktopMin) ? { why: `the LOADED file ${lw}px (${m.served ?? '?'}) is stretched x${Math.round(100 / loadedRatio) / 100}: the original is big enough, the block loads a small variant` } : {}) } : {}) };
}

/** The library address of the original: the CDN file without ?format, always https. */
export function libraryAddress(url) {
  const s = String(url ?? '').trim().replace(/^\/\//, 'https://').split('#')[0].split('?')[0];
  return s.replace(/^http:/, 'https:');
}
/** The picture's file name (decoded, from its address). */
export const pictureName = (url) => decodeURIComponent(libraryAddress(url).split('/').pop() || 'picture');
/** The CDN key that names ONE library upload: content/v1/<site>/<upload id>/<file>. */
export const assetKey = (url) => (libraryAddress(url).match(/content\/v1\/[^/]+\/[^/]+\/[^/?#]+/) ?? [libraryAddress(url)])[0];

/** All library uploads named in a page's html. */
export function assetKeysIn(html) {
  return [...new Set([...String(html ?? '').matchAll(/content\/v1\/[A-Za-z0-9]+\/[A-Za-z0-9-]+\/[^"'\s?#)&<>]+/g)].map((m) => m[0]))];
}

/** usage { assetKey: [page,...] } from { page: html }. */
export function usageMap(htmlByPage) {
  const u = {};
  for (const [page, html] of Object.entries(htmlByPage)) for (const k of assetKeysIn(html)) (u[k] ??= []).includes(page) || u[k].push(page);
  return u;
}

/** Fresh rows replace the rows of the pages just checked; rows of other pages stay. */
export function mergeRows(old = [], fresh = [], pages = []) {
  const done = new Set(pages);
  return [...old.filter((r) => !done.has(r.page)), ...fresh];
}

/**
 * One line per photo PLACE (page + section + block) with its widths together. worst = the lowest ratio vs its need.
 * The status of a picture (status.json, keyed by library address) is carried on.
 */
export function placesOf(rows) {
  const by = new Map();
  for (const r of rows) {
    const k = `${r.page}|${r.n}|${r.blockId}|${r.address}`;
    const e = by.get(k) ?? { page: r.page, n: r.n, sectionId: r.sectionId, blockId: r.blockId, kind: r.kind, address: r.address, name: pictureName(r.address), orig: r.orig, alt: r.alt, widths: {}, blurry: false };
    e.widths[r.width] = { drawn: r.drawn, box: r.box, ratio: r.ratio, verdict: r.verdict, served: r.served, shot: r.shot, ...(r.why ? { why: r.why } : {}) };
    if (r.verdict === 'BLURRY') e.blurry = true;
    by.set(k, e);
  }
  return [...by.values()].sort((a, b) => a.page.localeCompare(b.page) || a.n - b.n || String(a.blockId).localeCompare(String(b.blockId)));
}

const cell = (v) => String(v ?? '').replace(/\|/g, '/').replace(/\n/g, ' ');
const pageList = (ps) => (ps?.length ? ps.join(', ') : 'none');

/** LIST.md: summary per page, the blurry photos with what to do, then every photo checked. */
export function renderList({ clientId, site, rows, usage = {}, status = {}, checkedAt = null, widths = DEFAULT_WIDTHS }) {
  const places = placesOf(rows);
  const pages = [...new Set(places.map((p) => p.page))];
  const blurry = places.filter((p) => p.blurry);
  const pics = new Map();
  for (const p of blurry) { const e = pics.get(p.address) ?? { ...p, places: [] }; e.places.push(p); pics.set(p.address, e); }
  const L = [];
  L.push(`# Blurry photos - ${clientId}`, '');
  L.push(`Site ${site ?? '?'}; checked ${checkedAt ?? '?'} by \`node squarespace/photo-sharpness.mjs\` (read-only).`);
  L.push(`Rule: BLURRY = the original is narrower than ${RULES.desktopMin}x the width it is DRAWN at on desktop (1920, 1440; scale 1), or than ${RULES.phoneMin}x on the phone (390, scale ${RULES.phoneScale}). "Drawn" = the photo's size after cover/contain in its box. Pictures of each blurry photo as shown: shots/.`);
  L.push('Never swap the picture of a library item that other pages use: upload a fresh copy and set it on that block.', '');
  L.push('## Summary per page', '', '| page | photos checked | blurry |', '|---|---|---|');
  for (const pg of pages) { const ps = places.filter((p) => p.page === pg); L.push(`| ${pg} | ${ps.length} | ${ps.filter((p) => p.blurry).length} |`); }
  L.push(`| **all** | **${places.length}** | **${blurry.length}** (${pics.size} different pictures) |`, '');
  L.push('## Blurry pictures: what to do (block id -> new file)', '');
  if (!pics.size) L.push('None.', '');
  for (const p of pics.values()) {
    const st = status[p.address] ?? {};
    L.push(`### ${p.name} (original ${p.orig ?? '?'})`, '');
    L.push(`- Library address: ${p.address}`);
    L.push(`- Used on (whole site): ${pageList(usage[assetKey(p.address)])}`);
    L.push(`- Status: **${st.status ?? 'to do'}**${st.note ? ` - ${st.note}` : ''}`);
    if (st.sharp) L.push(`- New file: \`${st.sharp}\``);
    L.push('', '| page | section | block id | worst width | drawn at | needs | -> new file |', '|---|---|---|---|---|---|---|');
    for (const q of p.places) {
      const worst = Object.entries(q.widths).filter(([, w]) => w.verdict === 'BLURRY').sort((a, b) => (a[1].ratio ?? 9) / (isPhone(a[0]) ? RULES.phoneMin : RULES.desktopMin) - (b[1].ratio ?? 9) / (isPhone(b[0]) ? RULES.phoneMin : RULES.desktopMin))[0];
      const [w, x] = worst;
      const needW = Math.ceil(parseInt(x.drawn, 10) * (isPhone(w) ? RULES.phoneMin : RULES.desktopMin));
      L.push(`| ${q.page} | ${q.n} | ${q.blockId} | ${w} (x${x.ratio}) | ${x.drawn} | ${needW}px wide | ${st.sharp ? `\`${path.basename(st.sharp)}\`` : (st.status ? cell(st.status.split(':')[0]) : '-')} |`);
    }
    L.push('');
  }
  L.push('## Every photo checked', '');
  L.push(`| page | s | block id | picture | original | ${widths.map((w) => `${w}: drawn (x ratio) served`).join(' | ')} | verdict | other pages |`);
  L.push(`|---|---|---|---|---|${widths.map(() => '---').join('|')}|---|---|`);
  for (const p of places) {
    const others = (usage[assetKey(p.address)] ?? []).filter((x) => x !== p.page);
    const ws = widths.map((w) => { const x = p.widths[w]; return x ? `${x.drawn} (x${x.ratio ?? '?'}) ${x.served ?? ''}${x.verdict === 'BLURRY' ? ' **BLURRY**' : ''}${x.why ? ` (${x.why})` : ''}` : 'hidden'; });
    L.push(`| ${p.page} | ${p.n} | ${p.blockId} | ${cell(p.name)} | ${p.orig ?? '?'} | ${ws.join(' | ')} | ${p.blurry ? '**BLURRY**' : 'ok'} | ${pageList(others)} |`);
  }
  L.push('');
  return L.join('\n');
}

/** Width x height of a JPG / PNG / WEBP file from its bytes (no library). */
export function imageSize(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), type: 'png' };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const c = buf.toString('ascii', 12, 16);
    if (c === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3), type: 'webp' };
    if (c === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, type: 'webp' };
    if (c === 'VP8L') { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff), type: 'webp' }; }
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 8) {
      if (buf[i] !== 0xff) { i++; continue; }
      const mk = buf[i + 1];
      if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5), type: 'jpg' };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

// ------------------------------------------------------------------ files
export const sharpenDir = (clientId) => path.join(DATA, 'clients', clientId, 'design', 'img', 'sharpen');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
function writeList(clientId) {
  const dir = sharpenDir(clientId);
  const data = readJson(path.join(dir, 'photos.json'), null);
  if (!data) throw new Error(`no photos.json in ${dir}: run the check first`);
  const md = renderList({ clientId, site: data.site, rows: data.rows, usage: data.usage, status: readJson(path.join(dir, 'status.json'), {}), checkedAt: data.checkedAt, widths: data.widths });
  fs.writeFileSync(path.join(dir, 'LIST.md'), md);
  return path.join(dir, 'LIST.md');
}

// ------------------------------------------------------------------ in the page (runs inside the frame)
function photosInPage() {
  const secs = [...document.querySelectorAll('section[data-section-id]')].filter((s) => !s.closest('header, footer, #footer-sections, .header'));
  const out = [];
  const seen = new Set();
  const add = (el, url, dims, kind) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width < 8 || r.height < 8 || cs.display === 'none' || cs.visibility === 'hidden') return;
    for (let a = el; a; a = a.parentElement) { const c = getComputedStyle(a); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0) return; }
    const sec = el.closest('section[data-section-id]');
    const fe = el.closest('.fe-block');
    const blockId = fe ? ([...fe.classList].find((c) => c.startsWith('fe-block-')) ?? '').slice(9) : (el.closest('.section-background') ? 'section-background' : (el.closest('[data-block-id]')?.getAttribute('data-block-id') ?? '?'));
    const key = `${url}|${blockId}|${Math.round(r.top)}`; if (seen.has(key)) return; seen.add(key);
    const cur = el.currentSrc || '';
    out.push({ kind, url, dims, n: secs.indexOf(sec) + 1, sectionId: sec?.getAttribute('data-section-id') ?? null, blockId,
      fit: kind === 'css-background' ? (cs.backgroundSize === 'cover' ? 'cover' : cs.backgroundSize === 'contain' ? 'contain' : 'fill') : cs.objectFit,
      boxW: r.width, boxH: r.height, served: (cur.match(/format=([0-9a-z]+)/i) ?? [null, cur ? 'original' : null])[1], alt: el.getAttribute('alt') ?? '',
      // the file really loaded (gate batch 2 Dec 2026): judged against the drawn size x device scale
      srcset: !!el.srcset, loadedW: el.tagName === 'IMG' && el.complete ? el.naturalWidth || null : null, loadedH: el.tagName === 'IMG' && el.complete ? el.naturalHeight || null : null });
  };
  for (const s of secs) {
    for (const img of s.querySelectorAll('img')) {
      const src = img.getAttribute('data-src') || img.getAttribute('data-image') || img.currentSrc || img.src || '';
      if (!/squarespace-cdn\.com|static1\.squarespace\.com/.test(src)) continue;
      add(img, src, img.getAttribute('data-image-dimensions'), img.closest('.section-background') ? 'section-background' : img.closest('.sqs-block-code, .code-block') ? 'code-block-img' : 'image');
    }
    for (const el of s.querySelectorAll('*')) {
      const bg = getComputedStyle(el).backgroundImage;
      const m = bg && bg !== 'none' && bg.match(/url\("?([^")]*squarespace-cdn\.com[^")]*)"?\)/);
      if (m) add(el, m[1], null, 'css-background');
    }
  }
  return out;
}

/** In the frame: the size of the original file, for a photo without data-image-dimensions (code-block / CSS photos). */
async function originalSizeInPage(url) {
  const base = url.replace(/^\/\//, 'https://').split('?')[0];
  return new Promise((res) => { const i = new Image(); i.onload = () => res(`${i.naturalWidth}x${i.naturalHeight}`); i.onerror = () => res(null); i.src = `${base}?format=original`; });
}

// ------------------------------------------------------------------ the check (browser)
async function check(site, clientId, pagesIn, { widths, usage: wantUsage, shots: wantShots }) {
  const require = createRequire(path.join(HERE, '..', 'package.json'));
  const { chromium } = require('playwright-core');
  const { ensureSignedIn } = await import('./site-signin.mjs');
  const { pagesOf } = await import('./pages-data.mjs');
  const ORIGIN = new URL(site).origin;
  const dir = sharpenDir(clientId); fs.mkdirSync(path.join(dir, 'shots'), { recursive: true });
  const build = readJson(path.join(DATA, 'clients', clientId, 'build.json'), {});
  const pages = pagesIn.flatMap((p) => (p === 'new-*' ? Object.values(build.pages ?? {}).map((x) => x.urlId).filter((u) => /^new-/.test(u ?? '')) : [p.replace(/^\//, '')]));
  if (!pages.length) throw new Error('no pages to check');
  let browser = null; // the shared browser can be slow to answer while other jobs use it: 3 tries, like quick.mjs
  for (let i = 0; i < 3 && !browser; i++) browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 }).catch((e) => { if (i === 2) throw e; console.log('  (shared browser slow to answer: trying again)'); return null; });
  const ctx = browser.contexts()[0];
  const tab = await ctx.newPage();
  const rows = []; const failed = [];
  let usage = {};
  const file = path.join(dir, 'photos.json');
  const save = (pageRows, donePages, newUsage = null) => { // after EVERY page: a later stop never loses the pages already measured
    const old = readJson(file, { rows: [], usage: {} });
    fs.writeFileSync(file, JSON.stringify({ site, clientId, checkedAt: new Date().toISOString(), widths, rows: mergeRows(old.rows, pageRows, donePages), usage: newUsage ?? old.usage ?? {} }, null, 1));
  };
  try {
    await tab.goto(`${ORIGIN}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    const s = await ensureSignedIn(ctx, tab, ORIGIN, { log: console.log });
    if (!s.ok) console.log(`  (not signed in, HTTP ${s.status}: hidden pages may not open)`);
    const cdp = await ctx.newCDPSession(tab);
    const measure = async (page, width) => {
        const out = [];
        const scale = scaleFor(width); const h = isPhone(width) ? 844 : 900;
        await tab.setViewportSize({ width, height: h });
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: scale, mobile: isPhone(width) });
        await tab.evaluate(({ src, w, h }) => {
          document.documentElement.innerHTML = '<head><style>html,body{margin:0;padding:0;overflow:hidden}</style></head><body></body>';
          const f = document.createElement('iframe'); f.id = 'v'; f.src = src; f.style.cssText = `border:0;display:block;width:${w}px;height:${h}px`; document.body.appendChild(f);
        }, { src: `${ORIGIN}/${page === 'home' ? '' : page}?nocache=${Date.now()}`, w: width, h });
        let frame = null;
        for (let i = 0; i < 120 && !frame; i++) { await sleep(500); frame = tab.frames().find((f) => f !== tab.mainFrame() && f.url().startsWith(`${ORIGIN}/${page === 'home' ? '' : page}`)); }
        if (!frame) throw new Error(`the page /${page} did not load`);
        await frame.waitForLoadState('load', { timeout: 90000 }).catch(() => {});
        await sleep(1500);
        // scroll the whole page so lazy photos load, then wait until the shown photos are complete
        const H = await frame.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < H; y += Math.round(h * 0.6)) { await frame.evaluate((yy) => scrollTo({ top: yy, behavior: 'instant' }), y); await sleep(180); }
        await frame.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await sleep(800);
        const dpr = await frame.evaluate(() => devicePixelRatio);
        // gate batch 2 Dec 2026: the LOADED file is judged too, so wait until every picture has finished loading
        await frame.waitForFunction(() => [...document.querySelectorAll('section img')].every((i) => i.complete || !i.getAttribute('src')), null, { timeout: 25000 }).catch(() => {});
        const found = await frame.evaluate(photosInPage);
        let blurryHere = 0;
        for (const f of found) {
          const dims = parseDims(f.dims) ? f.dims : await frame.evaluate(originalSizeInPage, f.url).catch(() => null);
          const row = judge({ ...f, dims, page, width, dpr, address: libraryAddress(f.url) });
          if (wantShots && row.verdict === 'BLURRY') {
            const shot = path.join(dir, 'shots', `${page}-s${row.n}-${String(row.blockId).replace(/[^a-z0-9_-]/gi, '')}-${width}.jpg`);
            const ok = await frame.evaluate(({ url, blockId }) => { // scroll the photo into view
              const el = [...document.querySelectorAll('img, *')].find((e) => (e.getAttribute?.('data-src') === url || e.getAttribute?.('src') === url) && (blockId === 'section-background' || e.closest(`.fe-block-${blockId}`)));
              if (!el) return false; el.scrollIntoView({ block: 'center', behavior: 'instant' }); return true;
            }, { url: f.url, blockId: row.blockId }).catch(() => false);
            if (ok) {
              await sleep(900);
              const r = await frame.evaluate(({ url, blockId }) => {
                const el = [...document.querySelectorAll('img, *')].find((e) => (e.getAttribute?.('data-src') === url || e.getAttribute?.('src') === url) && (blockId === 'section-background' || e.closest(`.fe-block-${blockId}`)));
                const b = el.getBoundingClientRect(); return { x: Math.max(0, b.left), y: Math.max(0, b.top), w: Math.min(b.width, innerWidth), h: Math.min(b.height, innerHeight) };
              }, { url: f.url, blockId: row.blockId }).catch(() => null);
              if (r && r.w > 4 && r.h > 4) { await tab.screenshot({ path: shot, type: 'jpeg', quality: 85, clip: { x: r.x, y: r.y, width: r.w, height: r.h } }).catch(() => {}); if (fs.existsSync(shot)) row.shot = path.relative(dir, shot).replace(/\\/g, '/'); }
            }
          }
          if (row.verdict === 'BLURRY') blurryHere++;
          out.push(row);
        }
        console.log(`  /${page} at ${width} (scale ${dpr}): ${found.length} photo(s), ${blurryHere} blurry`);
        return out;
    };
    for (const page of pages) {
      const pageRows = [];
      try {
        for (const width of widths) { // a page that does not load is tried once more after 20 s
          let got = null;
          for (let t = 1; t <= 2 && !got; t++) got = await measure(page, width).catch(async (e) => { console.log(`  /${page} at ${width}: ${e.message}${t === 1 ? ' - trying again in 20 s' : ''}`); if (t === 1) await sleep(20000); else throw e; return null; });
          pageRows.push(...got);
        }
        rows.push(...pageRows); save(pageRows, [page]);
      } catch (e) { failed.push(page); console.log(`  NOT CHECKED: /${page} (${e.message}); its earlier rows are kept`); }
    }
    await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
    if (wantUsage) {
      // which pages of the WHOLE site use each picture: every page's html, read as a visitor (?noredirect)
      const ctxData = await tab.evaluate(async () => { try { const r = await fetch('/api/context/website', { credentials: 'include', cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; } });
      const all = [...new Set([...(pagesOf(ctxData) ?? []).map((p) => String(p.url ?? '').replace(/^\//, '').replace(/\/$/, '')).filter((u) => u && !/^https?:/.test(u)), ...pages])];
      await tab.goto(`${ORIGIN}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
      const html = {};
      for (const u of all) html[u] = await tab.evaluate(async (u) => { try { const r = await fetch(`/${u}?noredirect&nocache=${Date.now()}`, { credentials: 'include', cache: 'no-store' }); return r.ok ? await r.text() : ''; } catch { return ''; } }, u).catch(() => '');
      usage = usageMap(html);
      console.log(`  usage: ${all.length} page(s) of the site read`);
    }
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
  if (wantUsage) save([], [], usage);
  const list = writeList(clientId);
  const places = placesOf(rows);
  console.log(`DONE: ${places.length} photo place(s) on ${pages.length - failed.length} page(s), ${places.filter((p) => p.blurry).length} BLURRY. List: ${list}${failed.length ? `. NOT CHECKED (did not load twice): ${failed.join(', ')}` : ''}`);
  if (failed.length) process.exitCode = 1;
}

// ------------------------------------------------------------------ download the originals (full size, real JPG)
async function download(clientId, names) {
  const dir = sharpenDir(clientId);
  const data = readJson(path.join(dir, 'photos.json'), null);
  if (!data) throw new Error('no photos.json: run the check first');
  const pics = new Map(placesOf(data.rows).filter((p) => p.blurry).map((p) => [p.address, p]));
  const want = names.length ? [...pics.values()].filter((p) => names.includes(p.name)) : [...pics.values()];
  for (const p of want) {
    const stem = p.name.replace(/\.(png|webp|jpe?g|gif)$/i, '');
    const have = ['jpg', 'png'].map((e) => path.join(dir, `${stem}.${e}`)).find((x) => fs.existsSync(x));
    if (have) { console.log(`  kept ${path.basename(have)} (already downloaded)`); continue; }
    const r = await fetch(`${p.address}?format=original`, { headers: { Accept: 'image/jpeg,image/png' } }); // never WEBP
    if (!r.ok) { console.log(`  FAILED ${p.name}: HTTP ${r.status}`); continue; }
    const buf = Buffer.from(await r.arrayBuffer());
    const sz = imageSize(buf);
    const out = path.join(dir, `${stem}.${sz?.type === 'png' ? 'png' : 'jpg'}`); // named by its REAL type (a PNG original comes as PNG)
    fs.writeFileSync(out, buf);
    console.log(`  ${path.basename(out)}: ${sz ? `${sz.w}x${sz.h} ${sz.type}` : 'unknown type'} (library ${p.orig})`);
  }
}

// ------------------------------------------------------------------ command line
if (process.argv[1] && path.basename(process.argv[1]) === 'photo-sharpness.mjs') {
  const argv = process.argv.slice(2);
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const pos = argv.filter((a, i) => !a.startsWith('--') && !['--widths', '--sharp'].includes(argv[i - 1]));
  const run = async () => {
    if (pos[0] === 'list') return console.log(writeList(pos[1]));
    if (pos[0] === 'download') return download(pos[1], pos.slice(2));
    if (pos[0] === 'status') {
      const [, clientId, name, status] = pos;
      const dir = sharpenDir(clientId); const data = readJson(path.join(dir, 'photos.json'), { rows: [] });
      const addr = [...new Set(data.rows.map((r) => r.address))].find((a) => pictureName(a) === name || a === name);
      if (!addr) throw new Error(`no checked picture named ${name}`);
      const st = readJson(path.join(dir, 'status.json'), {});
      st[addr] = { ...(st[addr] ?? {}), status, ...(opt('--sharp') ? { sharp: opt('--sharp') } : {}), at: new Date().toISOString() };
      fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify(st, null, 1));
      return console.log(`${name}: ${status}${opt('--sharp') ? ` -> ${opt('--sharp')}` : ''}; ${writeList(clientId)}`);
    }
    const [site, clientId, ...pages] = pos;
    if (!site || !clientId || !pages.length) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(11, 17).join('\n')); process.exitCode = 2; return; }
    const widths = (opt('--widths') ?? DEFAULT_WIDTHS.join(',')).split(',').map(Number).filter(Boolean);
    await check(site.replace(/\/$/, ''), clientId, pages, { widths, usage: !argv.includes('--no-usage'), shots: !argv.includes('--no-shots') });
  };
  run().catch((e) => { console.error('PHOTO SHARPNESS STOPPED:', e.message); process.exitCode = 1; });
}
