// QUICK.MJS FAULT COMPARE (1 Dec 2026, moved out of quick.mjs so it is tested). A fault is NEW when it was not there
// before, or when it got WORSE by more than 2px. "Worse" depends on the kind (Lumo's Menu, 1 Dec 2026: a card text
// moved from 2px to 12px off its card edge was counted as a new fault and the good save was refused):
//   - room kinds (a text INSIDE a box N px from its edge, two blocks N px apart, text N px from the section edge):
//     a SMALLER number is worse;
//   - every other kind (overlap, spill, a text sitting ACROSS a box edge, page width ...): a BIGGER number is worse.
export const keyOf = (w, f) => `${w}|${f.type}|${f.ids}`;

/** Is px the room left (bigger = better) for this fault? */
export const isRoom = (f) => f.type === 'block-gap' || f.type === 'button-gap' || f.type === 'section-edge' || (f.type === 'box-edge' && / in /.test(String(f.ids)));

/** before / after: { <width>: { faults: [{ type, ids, px, text }] } } -> { fresh, fixed, still } */
export function compareFaults(before, after) {
  const bk = new Map(); const ak = new Map();
  for (const [w, r] of Object.entries(before)) for (const f of r.faults) bk.set(keyOf(w, f), { w, ...f });
  for (const [w, r] of Object.entries(after)) for (const f of r.faults) ak.set(keyOf(w, f), { w, ...f });
  const worse = (f, b) => (isRoom(f) ? f.px < b.px - 2 : f.px > b.px + 2);
  const fresh = [...ak].filter(([k, f]) => !bk.has(k) || worse(f, bk.get(k))).map(([, f]) => f);
  const fixed = [...bk].filter(([k]) => !ak.has(k)).map(([, f]) => f);
  return { fresh, fixed, still: [...ak.values()].length - fresh.length };
}

// W3 C (work order 3, 3 Dec 2026, zz-proof2 round 1): a PHOTO THAT FILLS ITS CARD TO THE CARD'S EDGE (the top of a card,
// flush on the top and both sides, as the design draws it) is the design, not a "box-edge" fault. Before W3 the look
// check called it "(media) 0px from its box's edge" once the card grew at 1024px (the photo under 40% of the card), and
// the builder took the card out of the design to pass. Still a fault: a photo NEAR an edge (more than 2px, less than
// the room) on any side - that looks like a slip, not a choice. Pure and self-contained: quick.mjs sends its source
// into the page with measureInPage, so the browser and the tests run the same rule.
// a = the content box { L, R, T, B, hasText }, s = the card box { L, R, T, B }, room = 20 (phone 16) px.
export function mediaFillsCard(a, s, room) {
  if (!a || !s || a.hasText) return false;
  const gaps = [a.L - s.L, s.R - a.R, a.T - s.T, s.B - a.B];
  const flush = gaps.filter((g) => Math.abs(g) <= 2).length;
  return flush >= 2 && !gaps.some((g) => g > 2 && g < room);
}

// A NUMBER CIRCLE (owner method 4, 9 Dec 2026: a native circle shape + its number centred on top as a text block;
// Wellness Root & Rise 11 Dec 2026: "2" was "16px from its box's edge" in its 62x62 circle, blocking at 390 / 360): a
// short number (3 signs at most) centred on a small shape is the design, not a box-edge fault. With Stretch OFF the
// circle is drawn in the middle of its block, as wide as the block's shorter side (Root & Rise at 390: a 78x59 block,
// a 59px circle): the number's box lies inside that circle; the block at most 160px tall / wide and 2x as wide as tall.
// Pure and self-contained (sent into the page like mediaFillsCard).
// a = the content box { L, R, T, B, hasText, text }, s = the shape box { L, R, T, B }.
export function numberOnCircle(a, s) {
  if (!a || !s || !a.hasText || String(a.text ?? '').replace(/\s+/g, '').length > 3) return false;
  const sw = s.R - s.L; const sh = s.B - s.T; const d = Math.min(sw, sh);
  if (d <= 0 || Math.max(sw, sh) > 160 || Math.max(sw, sh) > 2 * d) return false;
  const cx = (s.L + s.R) / 2; const cy = (s.T + s.B) / 2;
  if (Math.abs((a.L + a.R) / 2 - cx) > 6 || Math.abs((a.T + a.B) / 2 - cy) > 8) return false;
  return [[a.L, a.T], [a.R, a.T], [a.L, a.B], [a.R, a.B]].every(([x, y]) => Math.hypot(x - cx, y - cy) <= d / 2 + 2);
}

// A NUMBER IN ITS OWN RING (16 Dec 2026, Northwind Home review round 2: "01".."04" in their gold rings were "8px from its
// box's edge" at 1440). NATIVE-PLAYBOOK "lone number circle": a Stretch OFF circle shape is drawn at the TOP of a tall
// block, so its number on the same grid cell is Align TOP; the check took the ring's whole block as a CARD. A ring is
// not a card (D6 is for card texts): a text lying inside a SMALL round shape block (s.ring = the block's shape is a
// circle / oval: live data-shape-name, drawing data-shape; at most 160px each side) is no box-edge fault. A big circle
// (a round card holding words) is still checked; a text sitting ACROSS the ring's block edge is still a fault.
// Pure and self-contained (sent into the page like numberOnCircle).
export function textInRing(a, s) {
  if (!a || !s || !s.ring || !a.hasText) return false;
  if (s.R - s.L > 160 || s.B - s.T > 160) return false;
  return a.L >= s.L - 2 && a.R <= s.R + 2 && a.T >= s.T - 2 && a.B <= s.B + 2;
}

// THREE LOOK RULES THE CHECKS MISSED (owner look review of zz-test-home / zz-test-inner, 4 Dec 2026). Pure and
// self-contained like mediaFillsCard: quick-measure.mjs sends their source into the page, so the browser (design check,
// save try, gate) and the tests run the same code.
//  a. ONE WORD ALONE: a paragraph whose last line holds a single word ("... the size of the / wall.").
//     tops = the line top (px) of each word of ONE paragraph, in reading order.
export function aloneOnLastLine(tops) {
  const lines = [];
  for (const t of tops ?? []) { const last = lines[lines.length - 1]; if (last && Math.abs(last.t - t) < 4) last.n += 1; else lines.push({ t, n: 1 }); }
  return lines.length >= 2 && lines[lines.length - 1].n === 1;
}
//  b. BUTTON TOO CLOSE: less than one empty row between a text and the button under it (also inside a card and in a
//     native list item). row = one grid row + its gap (the page's own grid at that width), in px.
export function buttonTooClose(gap, row) { return Number.isFinite(gap) && Number.isFinite(row) && row > 0 && gap < row - 1; }
//  c. PHONE SPACE: in a section on phone, an empty gap (above the first part, between parts, under the last part) more
//     than about 2 times the normal gap. The normal gap = ONE EMPTY GRID ROW (a row and its two gaps: 46px on the
//     practice site), so a section where every gap is too big is caught too. gaps = [{ at, px, ... }], unit in px.
export function phoneSpaceFaults(gaps, unit, factor = 1.9) {
  if (!Number.isFinite(unit) || unit <= 0) return [];
  return (gaps ?? []).filter((g) => g.px > factor * unit);
}

/** A change job WITHOUT "compare" (tool faults inbox, 10 Dec 2026: the TRY passed, then --write refused "this job has no
 *  compare"): the message, said at the START of a try too (pure). null = the job may save. */
export function noCompareMessage(job, write = false) {
  const changes = !!(job?.changes ?? job?.changesFile);
  if (!changes || job?.compare?.design || job?.compare?.none) return null;
  return write
    ? 'STOPPED: this job has no "compare" (design file + [designSec, builtSec] pairs + widths [1440, 390]); the owner\'s section method needs it - nothing saved'
    : 'WARNING: this job has no "compare" (design file + [designSec, builtSec] pairs + widths [1440, 390], or { "none": "<reason>" }): the TRY runs, but --write will be REFUSED; add it now';
}
