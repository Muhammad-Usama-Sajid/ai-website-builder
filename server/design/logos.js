// The client's logos, cleaned for the web by the tool itself (no model): a plain black or white
// background around a logo becomes transparent ("colour to alpha", so anti-aliased edges stay clean),
// the empty margin is trimmed, and each logo is marked for the sections it reads on.
// Owner, 2026-11-23: "he sent me some logos, they need work, they need to be transparent" and
// "use the logos": the design used the business name as plain text instead.
//   prepareLogos(job) -> [{ name, file, what, on: 'dark'|'light'|'any', transparent, width, height }]
// Names look like "logo-bloom logo.png"; image blocks use them like client photos (source "client").
import fs from 'node:fs';
import path from 'node:path';
import { jobDir, readArtifact } from '../store.js';

const IMAGE = /\.(jpe?g|png|webp)$/i;
const LOGO_WORDS = /logo|wordmark|monogram|emblem|crest|badge/i;
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

function walk(dir) {
  const out = [];
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '__MACOSX') out.push(...walk(p)); } else if (IMAGE.test(e.name)) out.push(p);
  }
  return out;
}

/** The logo pictures on a card: files the card step marked as logos, or files named like a logo. */
export function logoSources(job) {
  const card = readArtifact(job.id, 'card');
  const marked = (card?.pictures ?? []).filter((p) => p.kind === 'logo');
  const dir = jobDir(job.id);
  const files = [...walk(path.join(dir, 'files')), ...walk(path.join(dir, 'unpacked'))];
  const out = [];
  const seen = new Set();
  for (const file of files) {
    const base = path.basename(file).replace(/^[a-z0-9]{12}-/, ''); // stored attachments start with their id
    const pic = marked.find((p) => String(p.name ?? '').toLowerCase().startsWith(base.toLowerCase()));
    if (!pic && !LOGO_WORDS.test(base)) continue;
    const size = fs.statSync(file).size;
    const key = `${base.toLowerCase()}:${size}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ file, base, what: pic?.what ?? '' });
  }
  return out;
}

// Runs in the page: one picture in, the cleaned PNG and what was found out.
const CLEAN = async ({ src, max }) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(img.naturalWidth * k));
  cv.height = Math.max(1, Math.round(img.naturalHeight * k));
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  const w = cv.width, h = cv.height;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const data = cx.getImageData(0, 0, w, h);
  const px = data.data;
  const dist = (i, c) => Math.max(Math.abs(px[i] - c[0]), Math.abs(px[i + 1] - c[1]), Math.abs(px[i + 2] - c[2]));
  let box = [0, 0, w - 1, h - 1]; // the part still holding the logo
  // The background just inside the box's edge: plain black or plain white, or nothing to remove.
  const detect = () => {
    const [x0, y0, x1, y1] = box;
    const band = Math.max(2, Math.round(Math.min(x1 - x0, y1 - y0) * 0.02));
    const ring = [];
    let total = 0;
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) {
      if (x >= x0 + band && x <= x1 - band && y >= y0 + band && y <= y1 - band) continue;
      const i = (y * w + x) * 4;
      total++;
      if (px[i + 3] > 250) ring.push(i);
    }
    if (ring.length < 20 || ring.length < total * 0.6) return null;
    const mid = (o) => ring.map((i) => px[i + o]).sort((a, b) => a - b)[ring.length >> 1];
    const bg = [mid(0), mid(1), mid(2)];
    if (ring.filter((i) => dist(i, bg) < 40).length / ring.length < 0.8) return null;
    return Math.max(...bg) < 45 ? { kind: 'black', bg } : Math.min(...bg) > 210 ? { kind: 'white', bg } : null;
  };
  // Remove ONLY the background that touches the box's edge (flood fill), so a logo's own white
  // lettering inside a black box survives a white frame being removed. Edge pixels get partial alpha.
  const peel = ({ kind, bg }, enclosed) => {
    const [x0, y0, x1, y1] = box;
    const seen = new Uint8Array(w * h);
    const stack = [];
    for (let x = x0; x <= x1; x++) stack.push(y0 * w + x, y1 * w + x);
    for (let y = y0; y <= y1; y++) stack.push(y * w + x0, y * w + x1);
    const clear = (p) => {
      const i = p * 4;
      // Alpha from the distance to the real background colour (a "black" box is often #1C1C1C, not #000).
      const a = Math.min(1, dist(i, bg) / 170);
      if (a < 0.08) { px[i + 3] = 0; return; }
      if (a < 1) for (let o = 0; o < 3; o++) px[i + o] = Math.max(0, Math.min(255, Math.round(bg[o] + (px[i + o] - bg[o]) / a)));
      px[i + 3] = Math.round(a * px[i + 3]);
    };
    while (stack.length) {
      const p = stack.pop();
      if (seen[p]) continue;
      seen[p] = 1;
      const i = p * 4;
      if (px[i + 3] === 0) { /* already clear: keep walking */ } else if (dist(i, bg) < 90) clear(p); else continue;
      const x = p % w, y = (p - x) / w;
      if (dist(i, bg) >= 40 && px[i + 3] > 0) continue; // an anti-aliased edge: soften it, do not walk past it
      if (x > x0) stack.push(p - 1); if (x < x1) stack.push(p + 1); if (y > y0) stack.push(p - w); if (y < y1) stack.push(p + w);
    }
    // The innermost background also fills the holes inside letters (counters), not only the outside.
    if (enclosed) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = y * w + x; if (!seen[p] && px[p * 4 + 3] > 0 && dist(p * 4, bg) < 24) clear(p); }
  };
  const tighten = () => {
    let [a0, b0, a1, b1] = [w, h, -1, -1];
    for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) if (px[(y * w + x) * 4 + 3] >= 40) { if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y; }
    if (a1 >= 0) box = [a0, b0, a1, b1];
  };
  const removed = [];
  const first = detect();
  if (first) {
    peel(first, false);
    tighten();
    removed.push(first.kind);
    const second = detect(); // e.g. a black logo box inside a white screenshot frame
    if (second && second.kind !== first.kind) {
      // The thin blended line where the frame met the inner box would survive as a hairline: drop
      // the outer 3 px of the inner box (it is all background) before removing it.
      const [x0, y0, x1, y1] = box;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x < x0 + 3 || x > x1 - 3 || y < y0 + 3 || y > y1 - 3) px[(y * w + x) * 4 + 3] = 0;
      box = [x0 + 3, y0 + 3, x1 - 3, y1 - 3];
      peel(second, true); tighten(); removed.push(second.kind);
    } else peel(first, true);
  }
  cx.putImageData(data, 0, 0);
  // Where it reads: count light and dark ink in what is left.
  let light = 0, dark = 0, ink = 0;
  for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) {
    const i = (y * w + x) * 4;
    if (px[i + 3] < 40) continue;
    ink++;
    const lum = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    if (lum > 205) light++; else if (lum < 60) dark++;
  }
  const m = Math.round(Math.max(box[2] - box[0], box[3] - box[1]) * 0.03);
  const tx = Math.max(0, box[0] - m), ty = Math.max(0, box[1] - m);
  const tw = Math.min(w, box[2] + m + 1) - tx, th = Math.min(h, box[3] + m + 1) - ty;
  const out = document.createElement('canvas');
  out.width = tw; out.height = th;
  out.getContext('2d').drawImage(cv, tx, ty, tw, th, 0, 0, tw, th);
  const share = (n) => (ink ? n / ink : 0);
  // White parts vanish on white sections, black parts on black ones.
  const on = share(light) > 0.08 && share(dark) > 0.08 ? 'mid' : share(light) > 0.08 ? 'dark' : share(dark) > 0.08 ? 'light' : 'any';
  return { png: out.toDataURL('image/png'), width: tw, height: th, removed: removed.join(' + ') || null, on };
};

/** Clean every logo on the card into data/clients/<id>/logos (done again only when a source changes). */
export async function prepareLogos(job, { log = () => {} } = {}) {
  const sources = logoSources(job);
  const dir = path.join(jobDir(job.id), 'logos');
  const indexFile = path.join(dir, 'logos.json');
  let index = [];
  try { index = JSON.parse(fs.readFileSync(indexFile, 'utf8')); } catch { /* first run */ }
  const sig = (s) => `${s.base}:${fs.statSync(s.file).size}`;
  if (sources.length && index.length === sources.length && sources.every((s) => index.some((x) => x.sig === sig(s) && fs.existsSync(x.file)))) return index;
  if (!sources.length) return [];
  fs.mkdirSync(dir, { recursive: true });
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const out = [];
  try {
    const page = await browser.newPage();
    for (const s of sources) {
      try {
        const src = `data:${MIME[path.extname(s.file).toLowerCase()] ?? 'image/png'};base64,${fs.readFileSync(s.file).toString('base64')}`;
        const r = await page.evaluate(CLEAN, { src, max: 1600 });
        const name = `logo-${s.base.replace(/\.[a-z]+$/i, '').replace(/[^\w .-]+/g, ' ').trim()}.png`;
        const file = path.join(dir, name);
        fs.writeFileSync(file, Buffer.from(r.png.split(',')[1], 'base64'));
        out.push({ name, file, what: s.what, on: r.on === 'mid' ? 'dark' : r.on, transparent: Boolean(r.removed), removed: r.removed, width: r.width, height: r.height, sig: sig(s) });
      } catch (err) {
        log(`Logo ${s.base} not cleaned (${err.message.split('\n')[0]})`);
      }
    }
  } finally { await browser.close(); }
  fs.writeFileSync(indexFile, JSON.stringify(out, null, 1));
  log(`Logos cleaned: ${out.map((l) => `${l.name}${l.transparent ? ` (${l.removed} background removed)` : ''}`).join(', ')}`);
  return out;
}

/** The cleaned logos already on disk (no browser): for the mockup and the build. */
export function readLogos(jobId) {
  try { return JSON.parse(fs.readFileSync(path.join(jobDir(jobId), 'logos', 'logos.json'), 'utf8')).filter((l) => fs.existsSync(l.file)); } catch { return []; }
}

/** name -> file for a cleaned logo, or null. */
export const logoFile = (jobId, name) => readLogos(jobId).find((l) => l.name.toLowerCase() === String(name ?? '').trim().toLowerCase())?.file ?? null;
