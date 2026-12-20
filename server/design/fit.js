// Fits a design plan to its REAL content, measured in the rendered mockup (no model, no estimates).
// Owner, 2026-11-23: "spacing is bad". The plan's rows came from estimated text heights, padded by the
// auto-fixer, and every padded row showed as empty space: holes in cards, buttons far under their text.
// Here each text, button and code block gets exactly the rows its measured content needs; everything
// below it in the same columns moves up (or down) by the same amount, keeping the designer's own gaps;
// a card (shape) ends one inset under its content, and cards side by side stay the same height.
import { DESKTOP, GAP, rowPitch } from './grid.js';

const rowsFor = (px) => Math.max(1, Math.ceil((px + GAP) / rowPitch(DESKTOP)));
const colsMeet = (a, b) => a.col[0] < b.col[1] && b.col[0] < a.col[1];
const meets = (a, b) => colsMeet(a, b) && a.row[0] < b.row[1] && b.row[0] < a.row[1];
const placed = (b) => Array.isArray(b?.col) && Array.isArray(b?.row);
const GROWS = new Set(['text', 'button', 'code']);

/** One section: `heights` = { blockIndex: px }. Returns the number of blocks whose rows changed. */
export function fitSection(blocks, heights = {}) {
  const list = blocks.map((b, i) => ({ b, i })).filter(({ b }) => placed(b));
  if (!list.length) return 0;
  const orig = new Map(list.map(({ b }) => [b, { row: [...b.row], col: [...b.col] }]));
  // The shape a block sits on: the last shape listed before it that it overlaps (as in checks.js).
  const host = new Map();
  for (const { b, i } of list) {
    if (b.type === 'shape') continue;
    const s = blocks.slice(0, i).filter((x) => x.type === 'shape' && placed(x) && meets(orig.get(x), orig.get(b))).pop();
    if (s) host.set(b, s);
  }
  const hosted = (s) => list.filter(({ b }) => host.get(b) === s).map(({ b }) => b);
  // Cards side by side (same planned rows) end together.
  const rowGroup = (s) => list.filter(({ b }) => b.type === 'shape' && b.row !== undefined && orig.get(b).row[0] === orig.get(s).row[0] && orig.get(b).row[1] === orig.get(s).row[1]).map(({ b }) => b);

  const span = new Map();
  for (const { b, i } of list) {
    const o = orig.get(b);
    const px = heights[i];
    span.set(b, GROWS.has(b.type) && Number.isFinite(px) && px > 0 ? rowsFor(px) : o.row[1] - o.row[0]);
  }
  const top = new Map();
  const end = (x) => {
    if (x.type !== 'shape' || !hosted(x).length) return top.get(x) + span.get(x);
    // A panel or card: one inset under its lowest content, the same for every card in its row.
    const rawEnd = (s) => {
      const inner = hosted(s);
      if (!inner.length || inner.some((h) => !top.has(h))) return top.get(s) + span.get(s);
      const o = orig.get(s);
      const inset = Math.max(1, o.row[1] - Math.max(...inner.map((h) => orig.get(h).row[1])));
      return Math.max(...inner.map((h) => top.get(h) + span.get(h))) + inset;
    };
    return Math.max(...rowGroup(x).filter((s) => top.has(s)).map(rawEnd));
  };

  // Top to bottom, shapes before what sits on them.
  const order = [...list].sort((x, y) => orig.get(x.b).row[0] - orig.get(y.b).row[0] || (y.b.type === 'shape') - (x.b.type === 'shape') || x.i - y.i);
  for (const { b } of order) {
    const o = orig.get(b);
    const at = [];
    const h = host.get(b);
    // What sits above it in its columns (a plain decorative shape does not count).
    const above = list.map((x) => x.b).filter((j) => {
      if (j === b || j === h || !top.has(j)) return false;
      const oj = orig.get(j);
      if (!colsMeet(oj, o) || oj.row[1] > o.row[0]) return false;
      return !(j.type === 'shape' && hosted(j).length === 0 && b.type !== 'shape');
    });
    // Only the NEAREST blocks above keep their gap: a far one (a logo several blocks up) is ignored.
    const between = [...above, ...(h ? [h] : [])];
    const nearest = above.filter((j) => !between.some((k) => k !== j && colsMeet(orig.get(k), orig.get(j)) && orig.get(k).row[0] >= orig.get(j).row[1]));
    for (const j of nearest) at.push(end(j) + (o.row[0] - orig.get(j).row[1]));
    // The first block on a card keeps its distance from the card's top.
    if (h && top.has(h) && !nearest.some((j) => host.get(j) === h)) at.push(top.get(h) + (o.row[0] - orig.get(h).row[0]));
    top.set(b, at.length ? Math.max(1, ...at) : o.row[0]);
  }

  let changed = 0;
  for (const { b } of list) {
    const r0 = top.get(b);
    const r1 = b.type === 'shape' ? end(b) : r0 + span.get(b);
    if (r0 !== b.row[0] || r1 !== b.row[1]) changed++;
    b.row = [r0, Math.max(r0 + 1, r1)];
  }
  return changed;
}

/** The whole plan, with `measured` from screenshotMockup: { slug: { sectionNumber: { blockIndex: px } } }. */
export function fitPlan(input, measured = {}) {
  const plan = JSON.parse(JSON.stringify(input));
  const changes = [];
  for (const page of plan.pages ?? []) {
    const m = measured[page.slug];
    if (!m) continue;
    (page.sections ?? []).forEach((sec, si) => {
      const n = fitSection(sec.blocks ?? [], m[si + 1]);
      if (n) changes.push(`${page.title || page.slug} > section ${si + 1}: ${n} block(s) fitted to their real content`);
    });
  }
  const home = measured[plan.pages?.[0]?.slug];
  if (plan.footer?.blocks?.length && home?.[100]) {
    const n = fitSection(plan.footer.blocks, home[100]);
    if (n) changes.push(`footer: ${n} block(s) fitted to their real content`);
  }
  return { plan, changes };
}
