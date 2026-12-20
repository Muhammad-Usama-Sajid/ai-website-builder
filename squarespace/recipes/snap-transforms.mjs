// SNAP TRANSFORMS (2 Dec 2026, owner rule archive/owner-rules/feedback-no-transform-nudges.md: "no Design > Transforms nudges").
// A page built with native transforms (offset / scale on blocks) gets every block back to offset 0 / scale 100% and
// placed on the NEAREST grid rows and columns that show it where the transform showed it (desktop and phone):
//   - a block that was only moved (offset): the same size, shifted by the nearest whole rows / columns;
//   - a block that was scaled (shapes, photos, icon pictures): its seen box (cell + scale around the origin + offset)
//     snapped edge by edge to the nearest grid lines (at least 1 row / 1 column);
//   - opacity is kept (allowed); rotation / skew are set back to 0.
// Blocks thinner than THIN px after the transform (a 2px rule drawn by a scaled shape) cannot be placed by rows (a row
// is ~27px): they are listed as `thin` for the caller (a native line block, or a question to the owner).
// Grid at the reference widths (Squarespace fluid engine): desktop 1440 = 24 columns in 1280px + side gutters, rows of
// 2vw capped (measured 27.5px) + the section's row gap; phone 390 = 8 columns in 342px, rows 6vw (23.4px) + row gap.
//
//   node squarespace/recipes/snap-transforms.mjs <page doc.json> <job.json> [--page new-home]   (then quick.mjs run)
import fs from 'node:fs';
import { gridSections } from '../page-data-blocks.mjs';

export const REF = {
  desktop: { width: 1440, content: 1280, cols: 24, row: 27.5 },
  mobile: { width: 390, content: 342, cols: 8, row: 23.4 },
};
export const THIN = 8;
export const NEUTRAL = () => ({
  offset: { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: 0 } }, opacity: { unit: '%', value: 100 },
  origin: { x: { unit: '%', value: 50 }, y: { unit: '%', value: 0 } }, rotation: { z: { unit: 'deg', value: 0 } },
  scale: { x: { unit: '%', value: 100 }, y: { unit: '%', value: 100 } }, skew: { x: { unit: 'deg', value: 0 }, y: { unit: 'deg', value: 0 } },
});

const num = (x, d) => (typeof x?.value === 'number' ? x.value : d);
/** What a transform does: { ox, oy, sx, sy, gx, gy (origin 0-1), op, nudged }. */
export function readTransform(t) {
  const r = { ox: num(t?.offset?.x, 0), oy: num(t?.offset?.y, 0), sx: num(t?.scale?.x, 100) / 100, sy: num(t?.scale?.y, 100) / 100,
    gx: num(t?.origin?.x, 50) / 100, gy: num(t?.origin?.y, 50) / 100, op: num(t?.opacity, 100), rot: num(t?.rotation?.z, 0),
    skx: num(t?.skew?.x, 0), sky: num(t?.skew?.y, 0) };
  r.nudged = !!(r.ox || r.oy || r.sx !== 1 || r.sy !== 1 || r.rot || r.skx || r.sky);
  return r;
}

/** Column / row geometry of one section at one device: x of a column line, y of a row line (px from the grid's corner). */
export function geometry(device, colGap, rowGap) {
  const g = REF[device]; const side = (g.width - g.content) / 2; const pc = (g.content + colGap) / g.cols; const gut = side - colGap;
  const colLeft = (c) => (c <= 0 ? 0 : c > g.cols ? side + g.content + colGap : side + (c - 1) * pc);
  const colRight = (c) => (c <= 0 ? gut : c > g.cols ? g.width : side + (c - 1) * pc + pc - colGap);
  const pr = g.row + rowGap;
  return { pc, pr, cols: g.cols, colLeft, colRight, rowTop: (r) => r * pr, rowBottom: (r) => r * pr + g.row };
}

/** The box a block shows (px) from its layout and transform. */
export function seenBox(L, t, geo) {
  const x = geo.colLeft(L.start.x), r = geo.colRight(L.end.x), y = geo.rowTop(L.start.y), b = geo.rowBottom(L.end.y);
  const w = r - x, h = b - y; const W = w * t.sx, H = h * t.sy;
  const X = x + (w - W) * t.gx + t.ox, Y = y + (h - H) * t.gy + t.oy;
  return { x: X, y: Y, w: W, h: H };
}

const nearest = (vals, f) => vals.reduce((best, v) => (Math.abs(f(v)) < Math.abs(f(best)) ? v : best), vals[0]);
/** The layout (start / end cells) for a seen box: moved blocks keep their size, scaled blocks snap edge by edge. */
export function snapLayout(L, t, geo, shift = 0) {
  const maxC = geo.cols + 1; const cells = [...Array(maxC + 1).keys()];
  if (t.sx === 1 && t.sy === 1) {
    const dx = Math.round(t.ox / geo.pc), dy = Math.round(t.oy / geo.pr);
    let sx = L.start.x + dx, ex = L.end.x + dx; if (sx < 0) { ex -= sx; sx = 0; } if (ex > maxC) { sx -= ex - maxC; ex = maxC; }
    const sy = Math.max(0, L.start.y + dy); return { start: { x: sx, y: sy }, end: { x: ex, y: sy + (L.end.y - L.start.y) } };
  }
  const s = seenBox(L, t, geo); s.y += shift;
  // 2 Dec 2026 (Home try 1): snapping each edge on its own made a 47px icon 1 row (23px) and another 2 rows: the
  // SIZE is kept (whole rows / columns nearest the seen size), then the block is centred on the seen box
  const gapR = geo.pr - (geo.rowBottom(0) - geo.rowTop(0)); const nR = Math.max(1, Math.round((s.h + gapR) / geo.pr));
  const sy = Math.max(0, Math.round((s.y + s.h / 2 - (nR * geo.pr - gapR) / 2) / geo.pr));
  let sx, ex;
  if (s.x <= 1 || s.x + s.w >= geo.colRight(maxC) - 1) { sx = nearest(cells, (c) => geo.colLeft(c) - s.x); ex = Math.max(sx, nearest(cells, (c) => geo.colRight(c) - (s.x + s.w))); }
  else {
    const gapC = geo.pc - (geo.colRight(1) - geo.colLeft(1)); const nC = Math.max(1, Math.round((s.w + gapC) / geo.pc));
    sx = Math.min(Math.max(1, Math.round((s.x + s.w / 2 - geo.colLeft(1) - (nC * geo.pc - gapC) / 2) / geo.pc) + 1), geo.cols - nC + 1); ex = sx + nC - 1;
  }
  return { start: { x: sx, y: sy }, end: { x: ex, y: sy + nR - 1 } };
}

/**
 * An ICON picture (a FIT image block: the picture is drawn as the largest square that fits its cell, centred). The
 * cell is chosen by what is DRAWN: the square min(cell w, cell h) nearest the seen square, its centre nearest the seen
 * centre (Home save 4: cells chosen by their box made 58px tiles over the titles and pins 23px right of their text).
 */
export function snapIcon(L, t, geo, shift = 0) {
  const s = seenBox(L, t, geo); s.y += shift; const size = Math.min(s.w, s.h); const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const row = geo.rowBottom(0) - geo.rowTop(0); const r0 = Math.max(0, Math.floor(s.y / geo.pr) - 2); let best = null;
  for (let nC = 1; nC <= 4; nC++) for (let sx = 1; sx + nC - 1 <= geo.cols; sx++) {
    const x0 = geo.colLeft(sx), x1 = geo.colRight(sx + nC - 1); if (Math.abs((x0 + x1) / 2 - cx) > geo.pc) continue;
    for (let nR = 1; nR <= 4; nR++) for (let sy = r0; sy <= r0 + 5; sy++) {
      const y0 = geo.rowTop(sy), y1 = geo.rowBottom(sy + nR - 1); const d = Math.min(x1 - x0, y1 - y0);
      const cost = Math.abs(d - size) + Math.abs((x0 + x1) / 2 - cx) + Math.abs((y0 + y1) / 2 - cy) + nC * 0.5 + nR * 0.5;
      if (!best || cost < best.cost) best = { cost, start: { x: sx, y: sy }, end: { x: sx + nC - 1, y: sy + nR - 1 }, err: { size: Math.round(d - size), x: Math.round((x0 + x1) / 2 - cx), y: Math.round((y0 + y1) / 2 - cy) } };
    }
  }
  return best;
}

const VA = ['top', 'center', 'bottom'];
/** Content that fills its whole cell (a Fill button): more rows would make it taller, so it only moves by rows. */
export const fills = (m) => !!(m?.fe && m?.c && m.c[3] >= m.fe[3] - 2);
const base = (va, H, h) => (va === 'center' ? (H - h) / 2 : va === 'bottom' ? H - h : 0);
/**
 * A MOVED block (no scale) with its content measured on the built page ({ fe: [x,y,w,h] block box incl. the offset,
 * c: [x,y,w,h] content box }): the rows AND the native vertical alignment (top / center / bottom) that put the content
 * nearest to where the offset showed it. One extra row + "center" moves content by half a row, so the error is at most
 * ~a quarter row instead of half a row. Returns { start, end, va, err } or null.
 */
export function snapMoved(L, t, geo, m, gap, shift = 0, noGrow = false) {
  if (!m?.fe || !m?.c || !(m.fe[3] > 0) || !(m.c[3] > 0)) return null;
  const n = L.end.y - L.start.y + 1; const H0 = m.fe[3]; const row = (H0 - (n - 1) * gap) / n; const P = row + gap;
  const Hn = (k) => k * row + (k - 1) * gap; const h = m.c[3];
  const p = (m.c[1] - m.fe[1]) - base(L.verticalAlignment ?? 'top', H0, h);
  const T = m.c[1] + shift; const top0 = m.fe[1] - t.oy; let best = null;
  for (let k = -3; k <= 3; k++) for (let e = 0; e <= (noGrow ? 0 : 2); e++) for (const va of VA) {
    const nn = n + e; if ((!noGrow && Hn(nn) < h - 1) || L.start.y + k < 0 || (noGrow && va !== (L.verticalAlignment ?? 'top'))) continue;
    const y = top0 + k * P + base(va, Hn(nn), h) + p; const err = Math.abs(y - T);
    const cost = err + (e ? 0.6 * e : 0) + (va !== (L.verticalAlignment ?? 'top') ? 0.3 : 0) + Math.abs(k) * 0.1;
    if (!best || cost < best.cost) best = { cost, err, va, start: { x: L.start.x, y: L.start.y + k }, end: { x: L.end.x, y: L.start.y + k + nn - 1 } };
  }
  if (best && t.ox) {
    // keep the block inside the grid (Home save 3: wide pill texts moved 8 columns right ended at line 36 of 27: HTTP 400)
    const maxC = geo.cols + 1; let dx = Math.round(t.ox / geo.pc);
    if (best.end.x + dx > maxC) dx = maxC - best.end.x; if (best.start.x + dx < 0) dx = -best.start.x;
    best.start.x += dx; best.end.x += dx; best.clamped = dx !== Math.round(t.ox / geo.pc);
  }
  return best;
}

/** Reads `quick.mjs inspect ... --widths 1440,390` output: { <id end>: { desktop: { fe, c }, mobile: { fe, c } } }. */
export function readInspect(text) {
  const out = {}; let dev = null;
  for (const line of String(text).split('\n')) {
    const w = /^--- (\d+)px/.exec(line); if (w) { dev = +w[1] >= 1000 ? 'desktop' : 'mobile'; continue; }
    const m = /^(\d+)\s+(\S+) \[(-?[\d.]+),(-?[\d.]+) ([\d.]+)x([\d.]+)\]/.exec(line); if (!m || !dev) continue;
    const box = [+m[3], +m[4], +m[5], +m[6]]; const o = ((out[m[1]] ??= {})[dev] ??= {});
    if (m[2].startsWith('div.fe-block')) o.fe = box; else if (m[2] === 'div.sqs-block-content' && !o.c) o.c = box;
  }
  return out;
}

/**
 * A thin HORIZONTAL rule (a shape squeezed to 1-4px by a transform) as a NATIVE LINE block (owner: "line = native line
 * block"): Squarespace draws the line (1px, the section theme's line colour) in the middle of the block's content
 * (content = the hr with its margins, about 1 font size tall); the rows + vertical alignment that put the line nearest
 * the seen line's middle, the columns nearest its ends. Returns { cells: [c1,c2,r1,r2], va, err }.
 */
export function lineFor(seen, geo, device) {
  const hc = device === 'desktop' ? 18 : 17.6; const row = REF[device].row; const gap = geo.pr - row;
  const Hn = (k) => k * row + (k - 1) * gap; const target = seen.y + seen.h / 2; let best = null;
  const r0 = Math.max(0, Math.floor(target / geo.pr) - 2);
  for (let r = r0; r <= r0 + 4; r++) for (const n of [1, 2]) for (const va of VA) {
    const y = geo.rowTop(r) + base(va, Hn(n), hc) + hc / 2; const err = Math.abs(y - target) + (n === 2 ? 0.2 : 0);
    if (!best || err < best.err) best = { r, n, va, err };
  }
  const cells = [...Array(geo.cols + 2).keys()];
  const sx = nearest(cells, (c) => geo.colLeft(c) - seen.x); const ex = Math.max(sx, nearest(cells, (c) => geo.colRight(c) - (seen.x + seen.w)));
  return { cells: [sx + 1, ex + 2, best.r + 1, best.r + best.n + 1], va: best.va, err: Math.round(best.err) };
}
const alphaOf = (c) => c?.hslaValue?.alpha ?? c?.customColor?.hslaValue?.alpha ?? c?.sitePaletteColor?.alphaModifier ?? 1;

/** The job (quick.mjs / layout-changes.mjs) that un-nudges every block of the page. Returns { job, list, thin }.
 *  opts.lines: thin horizontal shapes become native line blocks (removed + added); thin VERTICAL ones are removed
 *  and listed in thin (no native vertical line: a question to the owner). */
export function snapPage(doc, page, measure = {}, opts = {}) {
  const job = { page, changes: { sections: [] } }; const list = []; const thin = [];
  gridSections(doc).forEach((s, i) => {
    const gs = s.fluidEngineContext.gridSettings; const cg = gs.columnGap?.value ?? 11, rg = gs.rowGap?.value ?? 11;
    const blocks = []; const remove = []; const add = []; const icons = {};
    // CARDS first (scaled shapes / photos at least 100px both ways): where they land. A block whose middle lies in a
    // card moves WITH that card (its top move, or its bottom move for a block in the card's lower half), so the
    // spaces inside the card stay (Home try 1: the cards went 15px down, their "01" numbers stayed and sat on the edge)
    const cards = { desktop: [], mobile: [] };
    for (const g of s.fluidEngineContext.gridContents) {
      const vv = g.content.value.value; const td = readTransform(vv.transforms); const mo = vv.breakpointOverrides?.system_mobile?.transforms; const tm = mo ? readTransform(mo) : td;
      for (const [dev, t] of [['desktop', td], ['mobile', tm]]) {
        const L = g.layout[dev]; if (!L?.start || L.visible === false) continue; const geo = geometry(dev, cg, rg); const seen = seenBox(L, t, geo);
        if (seen.w < 100 || seen.h < 100 || !/shape|image/.test(g.content.value.definitionName)) continue;
        const got = seenBox(t.nudged && (t.sx !== 1 || t.sy !== 1) ? snapLayout(L, t, geo) : L, readTransform(null), geo);
        if (!t.nudged) { got.x = seen.x; got.y = seen.y; got.w = seen.w; got.h = seen.h; }
        cards[dev].push({ id: g.content.value.id, seen, top: got.y - seen.y, bottom: got.y + got.h - seen.y - seen.h });
      }
    }
    const cardShift = (dev, seen, selfId) => {
      const cx = seen.x + seen.w / 2, cy = seen.y + seen.h / 2;
      const c = cards[dev].filter((k) => k.id !== selfId && cx >= k.seen.x && cx <= k.seen.x + k.seen.w && cy >= k.seen.y && cy <= k.seen.y + k.seen.h && k.seen.w * k.seen.h > seen.w * seen.h)
        .sort((a, b) => a.seen.w * a.seen.h - b.seen.w * b.seen.h)[0];
      // in proportion to the place in the card (Home save 4: a hero band that shrank moved its upper texts by its top
      // move and its lower texts by its bottom move: the trust rows ran into each other on phones)
      if (!c) return 0; const f = Math.min(1, Math.max(0, (cy - c.seen.y) / c.seen.h)); return c.top + (c.bottom - c.top) * f;
    };
    for (const g of s.fluidEngineContext.gridContents) {
      const v = g.content.value; const vv = v.value; const kind = String(v.definitionName).replace('website.components.', '');
      const td = readTransform(vv.transforms); const mo = vv.breakpointOverrides?.system_mobile?.transforms;
      const tm = mo ? readTransform(mo) : td;
      if (!td.nudged && !tm.nudged) continue;
      const id = String(v.id).split('_').pop(); const b = { id };
      const row = { n: i + 1, id: v.id, kind };
      if (opts.lines && kind === 'shape') {
        const seen = {}; for (const [dev, t] of [['desktop', td], ['mobile', tm]]) if (g.layout[dev]?.start) seen[dev] = seenBox(g.layout[dev], t, geometry(dev, cg, rg));
        const ss = Object.values(seen);
        if (ss.length && ss.every((x) => x.h < THIN && x.w >= 20)) {
          const moved = (dev) => seen[dev] && { ...seen[dev], y: seen[dev].y + cardShift(dev, seen[dev], v.id) };
          const ln = { desktop: lineFor(moved('desktop'), geometry('desktop', cg, rg), 'desktop'), mobile: lineFor(moved('mobile'), geometry('mobile', cg, rg), 'mobile') };
          const op = Math.max(10, Math.round(100 * alphaOf(vv.backgroundColor) * (td.op / 100)));
          remove.push(id); add.push({ type: 'line', d: ln.desktop.cells, m: ln.mobile.cells, dva: ln.desktop.va, va: ln.mobile.va, opacity: op, z: g.layout.desktop.zIndex ?? 30,
            dvis: g.layout.desktop.visible !== false, mvis: g.layout.mobile.visible !== false });
          list.push({ ...row, kind: 'shape->line', desktop: { dy: ln.desktop.err, dh: 0 }, mobile: { dy: ln.mobile.err, dh: 0 } }); continue;
        }
        if (ss.length && ss.every((x) => x.w < THIN)) { remove.push(id); thin.push({ n: i + 1, id: v.id, kind: 'VERTICAL shape removed (no native vertical line)', dev: 'both', seen: round(ss[0]) }); continue; }
      }
      for (const [dev, t, key] of [['desktop', td, 'd'], ['mobile', tm, 'm']]) {
        const L = g.layout[dev]; if (!L?.start) continue;
        const geo = geometry(dev, cg, rg); const seen = seenBox(L, t, geo);
        if (t.nudged) {
          const sh = cardShift(dev, seen, v.id);
          const mv = t.sx === 1 && t.sy === 1 ? snapMoved(L, t, geo, measure[id]?.[dev], rg, sh, fills(measure[id]?.[dev])) : null;
          const icon = !mv && kind === 'imageFluid' && Math.max(seen.w, seen.h) < 150 && seen.x > 1 ? snapIcon(L, t, geo, sh) : null;
          const nl = mv ?? icon ?? snapLayout(L, t, geo, sh); const got = seenBox(nl, readTransform(null), geo);
          b[key] = [nl.start.x + 1, nl.end.x + 2, nl.start.y + 1, nl.end.y + 2];
          if (mv && mv.va !== (L.verticalAlignment ?? 'top')) b[key === 'd' ? 'dva' : 'va'] = mv.va;
          if (icon) (icons[dev] ??= []).push({ b, key, seen: { ...seen, y: seen.y + sh }, geo, nl });
          row[dev] = icon ? { dy: icon.err.y, dh: icon.err.size, dx: icon.err.x, card: Math.round(sh) } : mv ? { dy: Math.round(mv.err), dh: 0, va: mv.va, card: Math.round(sh) } : { seen: round(seen), got: round(got), dy: Math.round(got.y - seen.y - sh), dh: Math.round(got.h - seen.h), card: Math.round(sh) };
          if (Math.min(seen.w, seen.h) < THIN) thin.push({ n: i + 1, id: v.id, kind, dev, seen: round(seen) });
        }
      }
      const keepOp = (t) => { const n = NEUTRAL(); n.opacity.value = t.op; return n; };
      const value = { transforms: keepOp(td) };
      if (mo) value.breakpointOverrides = { ...vv.breakpointOverrides, system_mobile: { ...vv.breakpointOverrides.system_mobile, transforms: keepOp(tm) } };
      b.value = value; blocks.push(b); list.push(row);
    }
    // A REPEATED COLUMN of icons (same seen size, same x, 3+): one cell shape for all and an even row step (Home s3:
    // list rows 117px apart = 3.04 grid rows; rounding each icon alone put two high, one small and two low)
    for (const dev of Object.keys(icons)) {
      const used = new Set();
      for (const a of icons[dev]) {
        if (used.has(a)) continue;
        const grp = icons[dev].filter((o) => Math.abs(o.seen.x - a.seen.x) <= 3 && Math.abs(o.seen.w - a.seen.w) <= 3 && Math.abs(o.seen.h - a.seen.h) <= 3).sort((p, q) => p.seen.y - q.seen.y);
        if (grp.length < 3) continue; grp.forEach((o) => used.add(o));
        const steps = grp.slice(1).map((o, k) => o.seen.y - grp[k].seen.y); const step = steps.reduce((x, y) => x + y, 0) / steps.length;
        if (steps.some((x) => Math.abs(x - step) > 6)) continue;
        const geo = a.geo; const k = Math.max(1, Math.round(step / geo.pr));
        const shapes = grp.map((o) => `${o.nl.end.x - o.nl.start.x},${o.nl.end.y - o.nl.start.y},${o.nl.start.x}`);
        const mode = shapes.sort((p, q) => shapes.filter((x) => x === q).length - shapes.filter((x) => x === p).length)[0].split(',').map(Number);
        const [dc, dr, sx] = mode; const H = geo.rowBottom(dr) - geo.rowTop(0);
        // the first row that puts the group's centres nearest on average
        const off = grp.reduce((acc, o, n) => acc + (o.seen.y + o.seen.h / 2 - n * k * geo.pr - H / 2), 0) / grp.length;
        const r0 = Math.max(0, Math.round(off / geo.pr));
        grp.forEach((o, n) => { o.b[o.key] = [sx + 1, sx + dc + 2, r0 + n * k + 1, r0 + n * k + dr + 2]; });
      }
    }
    // never past the section's last row (that would make the section taller): shift such a block up
    const bp = gs.breakpointSettings ?? {};
    for (const b of [...blocks, ...add]) for (const [k, dev] of [['d', 'desktop'], ['m', 'mobile']]) {
      const rows = bp[dev]?.rows; if (!b[k] || !rows) continue; const over = b[k][3] - (rows + 1);
      if (over > 0) { b[k] = [b[k][0], b[k][1], Math.max(1, b[k][2] - over), b[k][3] - over]; }
    }
    if (blocks.length || remove.length) job.changes.sections.push({ n: i + 1, id: s.id.slice(0, 12), blocks, ...(remove.length ? { remove, add } : {}) });
  });
  return { job, list, thin };
}
const round = (b) => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) });

if (process.argv[1]?.endsWith('snap-transforms.mjs')) {
  const [docFile, out] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!docFile || !out) { console.log('node squarespace/recipes/snap-transforms.mjs <page doc.json> <job.json> [--page new-x]'); process.exit(1); }
  const pi = process.argv.indexOf('--page'); const page = pi > 0 ? process.argv[pi + 1] : 'new-home';
  const mi = process.argv.indexOf('--measure'); const measure = mi > 0 ? readInspect(fs.readFileSync(process.argv[mi + 1], 'utf8')) : {};
  const { job, list, thin } = snapPage(JSON.parse(fs.readFileSync(docFile, 'utf8')), page, measure, { lines: process.argv.includes('--lines') });
  fs.writeFileSync(out, JSON.stringify(job, null, 1));
  for (const r of list) console.log(`s${r.n} ${r.kind.padEnd(16)} ${r.id.split('_').pop()}  d ${r.desktop ? `dy ${r.desktop.dy} dh ${r.desktop.dh}` : '-'}  m ${r.mobile ? `dy ${r.mobile.dy} dh ${r.mobile.dh}` : '-'}`);
  console.log(`${list.length} block(s) un-nudged -> ${out}; THIN (need a native line or a question): ${thin.length}`);
  for (const t of thin) console.log(`  THIN s${t.n} ${t.kind} ${t.id.split('_').pop()} ${t.dev} ${JSON.stringify(t.seen)}`);
}
