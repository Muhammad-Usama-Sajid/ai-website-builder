// RECIPE: TIGHTEN THE PHONE LAYOUT (30 Nov 2026, Harbor Health: Home was 19 963px tall on a phone, the design
// 11 468px - big empty bands between parts and text boxes far taller than their words, on every page).
// From the LIVE page at 390 (the same grid reader as phone-layout-fit.js):
//   1. every text / button block gets the rows its own content needs (never more, never fewer);
//   2. every run of EMPTY rows (no block on it; cards, shapes and full-section bands do not count) longer than
//      `keep` rows (default 2 = the owner's one empty row plus the grid gap) is cut down to `keep`;
//   3. every block is mapped through the same row map, so order, columns, cards around their words and pictures'
//      sizes stay; a section's rows shrink by the rows cut.
// The result is two quick.mjs jobs: <out>-1.json (phone places, rows unchanged) and <out>-2.json (the fewer rows),
// saved in that order (rows fewer than the lowest block is refused by Squarespace).
//   node squarespace/recipes/phone-compact.mjs <public page url> <page urlId> <out prefix> [--keep 2] [--sections 1,2]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { isMain } from './common.mjs';

/**
 * Pure (tested). blocks: [{ id, type, hidden, r1, r2, ownH }] on a grid of `rows` rows of `pitch` px (row + gap).
 * Returns { places: { id: [r1, r2] } (changed only), rows } .
 */
export function compactSection(blocks, rows, { pitch, keep = 2, gap = 0 } = {}) {
  const live = blocks.filter((b) => !b.hidden && b.r1 > 0 && b.r2 > b.r1);
  const end = new Map();
  for (const b of live) {
    let r2 = b.r2;
    if ((b.type === 'html' || b.type === 'button') && b.ownH > 0) {
      const need = Math.max(1, Math.ceil((b.ownH + gap) / pitch - 0.08));
      if (b.r2 - b.r1 > need) r2 = b.r1 + need;
    }
    end.set(b.id, r2);
  }
  // occupied rows: words, buttons, pictures, lines, small code (icons). Shapes and big bands are backgrounds.
  const span = (b) => b.r2 - b.r1;
  const background = (b) => b.type === 'shape' || (b.type === 'other' && span(b) > rows * 0.5);
  const busy = new Array(rows + 2).fill(false);
  for (const b of live) if (!background(b)) for (let r = b.r1; r < end.get(b.id); r++) busy[r] = true;
  // a card's own first and last rows stay (30 Nov: cards closed up and touched): its padding and the gap between two
  // cards are runs of their own, cut to `keep` like any other
  for (const b of live) if (b.type === 'shape' && span(b) < rows * 0.5) { busy[b.r1] = true; busy[b.r2 - 1] = true; }
  // row map: line number (1..rows+1) -> new line number; empty runs longer than `keep` are cut
  const map = new Array(rows + 2).fill(0);
  let next = 1; let run = 0;
  for (let r = 1; r <= rows + 1; r++) {
    map[r] = next;
    if (r === rows + 1) break;
    if (busy[r]) { run = 0; next++; } else { run++; if (run <= keep) next++; }
  }
  const places = {};
  for (const b of blocks) {
    if (b.hidden || !(b.r1 > 0)) continue;
    const r2 = end.get(b.id) ?? b.r2;
    const n1 = map[b.r1]; let n2 = map[Math.min(r2, rows + 1)];
    if (n2 <= n1) n2 = n1 + 1;
    if (n1 !== b.r1 || n2 !== b.r2) places[b.id] = [n1, n2];
  }
  return { places, rows: map[rows + 1] - 1 };
}

export async function measure(url) {
  const require = createRequire(`${process.cwd()}/package.json`);
  const { chromium } = require('playwright-core');
  const { readGrid } = await import('../phone-layout-fit.js');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const t = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
    await t.goto(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
    // a password-protected preview (visitor password 123): open it as a visitor, never measure the lock screen
    // (1 Dec 2026, Bloom About: section-finish plan crashed on the lock screen's missing sections)
    await (await import('../finish-page.mjs')).unlock(t, url);
    await t.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } scrollTo(0, 0); });
    await t.waitForTimeout(1200);
    return await t.evaluate(readGrid);
  } finally { await b.close(); }
}

if (isMain(import.meta.url)) {
  const a = process.argv.slice(2);
  const [url, page, out] = a;
  if (!out) { console.log('node squarespace/recipes/phone-compact.mjs <public page url> <page urlId> <out prefix> [--keep 2] [--sections 1,2]'); process.exit(2); }
  const keep = a.includes('--keep') ? Number(a[a.indexOf('--keep') + 1]) : 1;
  const only = a.includes('--sections') ? new Set(a[a.indexOf('--sections') + 1].split(',').map(Number)) : null;
  const secs = await measure(url);
  const moves = []; const shrink = []; let before = 0; let after = 0;
  secs.forEach((s, i) => {
    const n = i + 1;
    if (!s.grid || (only && !only.has(n))) return;
    const pitch = s.grid.base + s.grid.gap;
    const blocks = s.blocks.map((x) => ({ id: x.id.split('_').pop(), type: x.type, hidden: x.hidden, r1: x.cells.r1, r2: x.cells.r2, ownH: x.own?.h ?? 0 }));
    const r = compactSection(blocks, s.grid.rows, { pitch, keep, gap: s.grid.gap });
    before += s.grid.rows; after += r.rows;
    const cols = Object.fromEntries(s.blocks.map((x) => [x.id.split('_').pop(), [x.cells.c1, x.cells.c2]]));
    const bl = Object.entries(r.places).map(([id, [r1, r2]]) => ({ id, m: [cols[id][0], cols[id][1], r1, r2] }));
    if (bl.length) moves.push({ n, id: s.id.slice(0, 12), blocks: bl });
    if (r.rows < s.grid.rows) shrink.push({ n, id: s.id.slice(0, 12), mobileRows: r.rows });
    console.log(`section ${n}: ${s.grid.rows} -> ${r.rows} phone rows, ${bl.length} block(s) moved`);
  });
  // --compare <free-design html>: every job carries the design comparison of the sections it changes (quick.mjs refuses a
  // save without it: the owner's one-section method)
  const design = a.includes('--compare') ? a[a.indexOf('--compare') + 1] : null;
  const job = (sections) => ({ page, ...(design ? { compare: { design, sections: sections.map((s) => [s.n, s.n]), widths: [390] } } : {}), changes: { sections }, widths: [390], shots: [390] });
  fs.writeFileSync(`${out}-1.json`, JSON.stringify(job(moves), null, 1));
  fs.writeFileSync(`${out}-2.json`, JSON.stringify(job(shrink), null, 1));
  console.log(`phone rows ${before} -> ${after} (${Math.round((1 - after / Math.max(1, before)) * 100)}% fewer); jobs: ${out}-1.json, ${out}-2.json`);
}

// 1 Dec 2026 (Bloom Player Development s4: a photo band compacted 17 -> 8 phone rows = 330px vs the design 560px)
/** The design section's height from section-compare's text ("design height 560"), or 0. */
export const designHeightOf = (text) => Number((/design height (\d+)/.exec(String(text)) ?? [])[1] ?? 0);
/** The compacted phone result, or "no change" when it would make the section shorter than the design. */
export function phoneNotShorter(r, grid, designH, builtH = 0) {
  const pitch = (grid?.base ?? 0) + (grid?.gap ?? 0);
  // the new height: the built section (with its padding) minus the rows taken out; rows only when no built height
  const newH = builtH ? builtH - (grid.rows - r.rows) * pitch : r.rows * pitch;
  if (designH && pitch && r.rows < grid.rows && newH < designH) return { rows: grid.rows, places: {} };
  return r;
}
/** The built section's height from section-compare's text ("| built 758"), or 0. */
export const builtHeightOf = (text) => Number((/\| built (\d+)/.exec(String(text)) ?? [])[1] ?? 0);

