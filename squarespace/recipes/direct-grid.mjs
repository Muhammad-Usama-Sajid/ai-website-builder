// RECIPE: THE FLUID-ENGINE GRID FOR A PAGE BUILT STRAIGHT FROM THE DESIGN (no base build).
// 2 Dec 2026, moved out of the pilot's job writer (data/clients/zz-pilot-direct/build/about-direct-jobs.mjs) for the
// TEST SITE Quillmoor (card mz03a56740cf), so every "direct" job writer uses the same proven pieces:
//   - columns: desktop 24 columns in the site's content box, phone 8 columns between 6vw margins (the pilot measured
//     23.4..366.6 at 390; it first assumed the site margin and phone texts came out 3px narrower);
//   - the grid lines AROUND the design box (`around`). W2 A (work order 3, owner D5, 3 Dec 2026): the text is NOT moved
//     in by padding any more (that was a see-through background with padding = hidden padding); a difference up to the
//     tolerance is accepted, a bigger one takes other columns or an Offset as the last choice;
//   - a ROW GAP per section chosen so the section's whole rows fit the design height at 1440 AND 390 (`bestRowGap`);
//   - rows of a text from its line box (`rowsFrom`: the row above + a top margin inside), and a box at exact
//     top / bottom by a native scale (`exactRows`).
// Pure functions, no browser. Test: test/direct-grid.test.js.
export const COL_GAP = 11;

/** Desktop columns of a site: content box left / width at `vw` (e.g. foundation.json spacing._content). */
export const desktopCols = ({ left, width, vw = 1440, n = 24 }) => ({ left, width, n, vw });
/** Phone columns: 8 columns between 6vw margins (measured on the built pilot page, 1 Dec 2026). */
export const phoneCols = (vw = 390) => ({ left: Math.round(vw * 0.06 * 100) / 100, width: Math.round(vw * 0.88 * 100) / 100, n: 8, vw });

const geo = (c) => { const cw = (c.width - (c.n - 1) * COL_GAP) / c.n; return { cw, p: cw + COL_GAP }; };
/** x of grid line k (2 = the content's left edge). */
export const lineX = (c, k) => c.left + (k - 2) * geo(c).p;
/** right edge of the column before line k. */
export const lineEnd = (c, k) => lineX(c, k) - COL_GAP;
// the margin columns count too: line 1 = the screen's left edge, the end line n+3 = its right edge
const lineX2 = (c, k) => (k === 1 ? 0 : lineX(c, k));
const lineEnd2 = (c, k) => (k === c.n + 3 ? c.vw : lineEnd(c, k));

/** The nearest grid lines for a box l..r (start, end), inside the content columns. */
export function colLines(c, l, r) {
  const { p } = geo(c);
  const c1 = Math.max(2, Math.min(c.n + 1, 2 + Math.round((l - c.left) / p)));
  const c2 = Math.max(c1 + 1, Math.min(c.n + 2, 2 + Math.round((r - c.left + COL_GAP) / p)));
  return [c1, c2];
}

/**
 * The grid lines AROUND l..r (start at or left of l, end at or right of r; the margin columns may be used).
 * W2 A: no side paddings (before: padL / padR in % of the block's width put the text exactly at l..r).
 */
export function around(c, l, r) {
  let c1 = 1; for (let k = 2; k <= c.n + 1; k++) if (lineX(c, k) <= l + 0.5) c1 = k;
  let c2 = c.n + 3; for (let k = c.n + 2; k > c1; k--) if (lineEnd2(c, k) >= r - 0.5) c2 = k;
  const x0 = lineX2(c, c1); const W = lineEnd2(c, c2) - x0;
  return { cols: [c1, c2], W, x0 };
}

/**
 * The row gap (px, min..max) for one section so that whole rows fit its design height on desktop AND phone
 * (rows of `rowD` / `rowM` px). Ties go to the site's default gap 11.
 */
export function bestRowGap(Hd, Hm, rowD, rowM, { min = 4, max = 18 } = {}) {
  const fit = (H, row, g) => { const N = Math.round((H + g) / (row + g)); return Math.abs(N * row + (N - 1) * g - H); };
  let best = null;
  for (let g = min; g <= max; g++) { const e = Math.max(fit(Hd, rowD, g), fit(Hm, rowM, g)) + Math.abs(g - COL_GAP) * 0.01; if (!best || e < best.e) best = { g, e }; }
  return best.g;
}

/** The section's row count for its design height H (grid starts g0 px into the section). */
export const sectionRows = ({ g0 = 0, pitch, gap }, H) => Math.round((H - g0 + gap) / pitch);

/** Rows [from, to) of a part from design y `top`: from the row line at or above it + `off` px inside. */
export function rowsFrom({ g0 = 0, pitch, gap }, top, bot, spare = 0) {
  const r = Math.max(0, Math.floor((top - g0) / pitch));
  const k = Math.max(1, Math.ceil((bot - (g0 + r * pitch) + gap) / pitch - 1e-6));
  return { rows: [r + 1, r + 1 + k + spare], off: Math.round((top - g0 - r * pitch) * 10) / 10 };
}

/** Rows of a box at EXACT top / bottom: the rows around it, then a native y scale (%) with its origin (%). */
export function exactRows({ g0 = 0, pitch, gap }, top, bot) {
  const r = Math.max(0, Math.floor((top - g0) / pitch)); const T0 = g0 + r * pitch;
  let k = Math.max(1, Math.ceil((bot - T0 + gap) / pitch - 1e-6)); let H = k * pitch - gap;
  if (H - (bot - top) < 1) { k += 1; H = k * pitch - gap; }
  const f = (bot - top) / H; const o = (top - T0) / (H - (bot - top));
  return { rows: [r + 1, r + 1 + k], scaleY: Math.round(f * 100000) / 1000, originY: Math.round(o * 100000) / 1000 };
}
