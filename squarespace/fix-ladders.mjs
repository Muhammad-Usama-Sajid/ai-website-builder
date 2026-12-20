// THE FIX LADDERS FOR CARD SPACE, EMPTY GAPS AND CENTRING (PLAN step 8; owner's video rules 7, 9 and 12, 14 Dec 2026:
// "equal space above and below inside a card: move a grid row until equal", "no big empty gaps the design does not ask
// for: move the blocks up", "not centred = a fault: centre it"). When the eye check finds one of these faults, the
// PROGRAM tries the native repairs in order (grid rows, grid columns, the text's own Align) at every width (desktop
// layout 1440 / 1024 / 768, phone layout 390) and keeps the first that fixes it with nothing worse; the AI only when
// the ladder ends (a "NEEDS A LOOK" line, never a stop). The model is fit-short-texts.mjs: pure option generators (this
// file's exports, tested on plain grid data), a try of each option in the browser (inline grid places on the real
// page, measured), the kept places saved with layout-edit.mjs apply (backup -> save -> read back).
//
//   node squarespace/fix-ladders.mjs <siteUrl> <urlId> [--only card,gap,centre]          -> list + change list
//   node squarespace/fix-ladders.mjs <siteUrl> <urlId> --write                           -> and saves it
// Default after every page build (build-from-layout.mjs, after fit-short-texts); FIX_LADDERS=0 turns it off.
//
// Real cases (alexmorgan, 14 Dec 2026, fixed by hand that day; the tests replay them):
//   CARD SPACE  Services hero cards on the phone, space above / below 35 / 51px: the title one row shorter (the text
//               sets the height) + the card one row shorter, the cards under it moved up (35 / 35).
//   EMPTY GAP   Services "Social Media Management" text -> button 124px at 1440: the step list next to it was too
//               long for its rows and stretched them; the list 4 rows longer, its card as far under it as above it (62px).
//   CENTRING    Home "SERVICES" label with a dash on each side: 5 columns can never sit in the middle of 24 (25px off);
//               the label one column wider on the left, the left dash with it.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cardPaddingRows, textPairs, pairSections } from './design-match.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WIDTHS = { d: [1440, 1024, 768], m: [390] };
/** The widths a site's CHECK VERSION judges (owner 15 Dec 2026, F2: 1440 and 390, 1000 only for line breaks; v8-v10
 *  keep the old ones). -> { widths: { d, m }, breakOnly: [w] } */
export function widthsOfVersion(version) {
  return Number(version) >= 11 ? { widths: { d: [1440, 1000], m: [390] }, breakOnly: [1000] } : { widths: WIDTHS, breakOnly: [] };
}
export const layoutOf = (w) => (w < 768 ? 'm' : 'd');
export const CONTENT = { d: [2, 26], m: [2, 10] }; // grid lines of the content width
export const GRID = { d: [1, 27], m: [1, 11] };    // grid lines a block may use at all
export const TOL_PX = 8;        // the owner's tolerance for gaps / places (RULE-BOOK C2)
export const MAX_OPTIONS = 10;  // options tried per fault
export const MAX_FIXES = 25;    // faults handled per layout and page
export const KINDS = ['gap', 'card', 'centre']; // the order the ladders run (a stretched row changes the card space)

// ----- grid helpers (pure); an area = [c1, c2, r1, r2] in editor grid lines
export const sameArea = (a, b) => a.every((v, i) => v === b[i]);
export const overlap = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];
export const holds = (o, a) => o[0] <= a[0] && o[1] >= a[1] && o[2] <= a[2] && o[3] >= a[3];
const colsMeet = (a, b) => a[0] < b[1] && b[0] < a[1];
const rowsMeet = (a, b) => a[2] < b[3] && b[2] < a[3];
const isShape = (b) => b.kind === 'shape';
const isImage = (b) => /^image/.test(b.kind);
/** a TEXT CARD = a text block with its own fill (the list's "card" on a text): what is drawn is the whole block, its
 *  words sit inside it (first live run, 15 Dec 2026: the gap ladder measured to the WORDS and cut the card's rows) */
const isTextCard = (b) => b.kind === 'text' && !!b.fill;
const edge = (b) => (isTextCard(b) ? b.box : b.vis);
/** a pill = a shape on exactly the place of a text / button (it is part of that text, never a card) */
const isPill = (s, blocks) => isShape(s) && blocks.some((o) => o !== s && !isShape(o) && sameArea(o.area, s.area));
/** a CARD = a shape (not a pill) that holds at least one block that is not a shape */
export const isCard = (s, blocks) => isShape(s) && !isPill(s, blocks) && blocks.some((o) => o !== s && !isShape(o) && holds(s.area, o.area));
/** the blocks inside a card (its pills and inner shapes too) */
export const cardInside = (c, blocks) => blocks.filter((o) => o !== c && holds(c.area, o.area) && !(isShape(o) && sameArea(o.area, c.area)));
/** the smallest card that holds a block, or null */
export function holderOf(b, blocks) {
  return blocks.filter((s) => s !== b && isCard(s, blocks) && holds(s.area, b.area) && !sameArea(s.area, b.area))
    .sort((x, y) => (x.area[1] - x.area[0]) * (x.area[3] - x.area[2]) - (y.area[1] - y.area[0]) * (y.area[3] - y.area[2]))[0] ?? null;
}
/** the blocks with the changed places (pure) */
export const withAreas = (blocks, changes = {}) => blocks.map((b) => (changes[b.id] ? { ...b, area: changes[b.id] } : b));

/**
 * The changed places keep the page sound (pure): every block stays on the grid, two blocks apart before stay apart, a
 * card keeps every block it held, nothing ends below the section's last row. Returns null (fine) or why not.
 */
export function layoutProblem(blocks, changes, { cols = GRID.d, rows = Infinity } = {}) {
  const A = (b) => changes[b.id] ?? b.area;
  for (const b of blocks) {
    const a = A(b);
    if (a[0] < cols[0] || a[1] > cols[1] || a[2] < 1 || a[0] >= a[1] || a[2] >= a[3] || a[3] > rows + 1) return `${b.id} would leave the grid [${a.join(',')}]`;
  }
  for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
    const x = blocks[i]; const y = blocks[j];
    if (!changes[x.id] && !changes[y.id]) continue;
    for (const [p, q] of [[x, y], [y, x]]) if (isShape(p) && holds(p.area, q.area) && !holds(A(p), A(q))) return `${p.id} would no longer hold ${q.id}`;
    if (!overlap(x.area, y.area) && overlap(A(x), A(y))) return `${x.id} would run into ${y.id}`;
  }
  return null;
}

/** the section's rows after a change (pure): the empty rows under the lowest block stay as many as before */
export function rowsAfter(blocks, changes, rows) {
  const max = (f) => Math.max(...blocks.map((b) => f(b)[3]));
  return rows + max((b) => changes[b.id] ?? b.area) - max((b) => b.area);
}

/**
 * Moves the blocks that start at or below `fromLine` by k rows (k < 0 = up), in the columns `cols` and every block
 * below that shares columns with one already moving; the shapes above the line that hold a moved block (or one of
 * `skip`, the blocks the option changes itself) get k rows longer / shorter at the bottom. Pure: -> changes.
 */
export function shiftBelow(blocks, areas, fromLine, k, cols, skip = new Set()) {
  const A = (b) => areas[b.id] ?? b.area;
  const zone = new Set(); const spans = [cols];
  for (let grew = true; grew;) {
    grew = false;
    for (const b of blocks) {
      if (skip.has(b.id) || zone.has(b.id)) continue;
      const a = A(b);
      if (a[2] >= fromLine && spans.some((s) => colsMeet(s, a))) { zone.add(b.id); spans.push(a); grew = true; }
    }
  }
  const ch = {};
  for (const b of blocks) if (zone.has(b.id)) { const a = A(b); ch[b.id] = [a[0], a[1], a[2] + k, a[3] + k]; }
  for (const h of blocks) {
    if (!isShape(h) || zone.has(h.id) || skip.has(h.id)) continue;
    const a = A(h);
    if (a[2] >= fromLine || a[3] < fromLine) continue;
    if (blocks.some((b) => b !== h && (zone.has(b.id) || skip.has(b.id)) && holds(h.area, b.area))) ch[h.id] = [a[0], a[1], a[2], a[3] + k];
  }
  return ch;
}

const finish = (blocks, list, { cols, rows }) => {
  const seen = new Set(); const out = [];
  for (const o of list) {
    const r = rowsAfter(blocks, o.changes, rows);
    if (layoutProblem(blocks, o.changes, { cols, rows: r })) continue;
    const sig = JSON.stringify([Object.entries(o.changes).sort(), o.align ?? {}]);
    if (seen.has(sig)) continue; seen.add(sig);
    out.push({ ...o, ...(r !== rows ? { rows: r } : {}) });
  }
  return out.slice(0, MAX_OPTIONS);
};

// ===================================================================== 1. CARD SPACE (owner video rule 7)
/**
 * Cards whose space above the first block and below the last block differ by more than TOL_PX (pure). sec = one
 * measured section ({ blocks: [{ id, kind, area, box: {t,b,l,r}, vis: {t,b,l,r} }] }). A picture at the card's top or
 * bottom edge is the design (a photo filling its card, check v3) and is left alone.
 */
export function cardFaults(sec, { tol = TOL_PX } = {}) {
  const bl = sec.blocks.filter((b) => b.vis); const out = [];
  // THE DESIGN'S OWN ROOM (15 Dec 2026, Northwind collaboration s3: 2 cards of one row, short words in card 1, so the
  // design's own space is 42 / 100px; the ladder made them "equal" and put the icon and title 0-2px under the card top,
  // twice). sec.design.cards[id] = { top, bottom } = the design's space in this measure (designRooms): the fault is the
  // space AGAINST THE DESIGN (above and below off by different amounts), never the design's own uneven space.
  const room = (id) => sec.design?.cards?.[id] ?? null;
  const fault = (c, top, bottom, extra) => {
    const r = room(c.id);
    const diff = r ? (bottom - r.bottom) - (top - r.top) : bottom - top; const excess = Math.abs(diff) - tol;
    if (excess > 0) out.push({ kind: 'card', key: `card ${c.id}`, card: c.id, top, bottom, diff, excess, fault: true, ...(r ? { design: r } : {}), ...extra });
  };
  for (const c of bl) {
    const sp = cardSpace(c, bl); if (!sp) continue;
    fault(c, sp.top, sp.bottom, { inside: sp.inside });
  }
  for (const c of bl.filter(isTextCard)) {
    const top = Math.round(c.vis.t - c.box.t); const bottom = Math.round(c.box.b - c.vis.b);
    if (top < 0 || bottom < 0) continue;
    fault(c, top, bottom, { textCard: true, inside: [c.id] });
  }
  return out;
}

/** The space above the first and under the last block inside a card (pure; what is drawn); null when it is no card,
 *  something sticks out (the spill check's) or a picture fills it to its edge (the design). -> { top, bottom, inside } */
export function cardSpace(c, bl) {
  if (!c.vis || !isCard(c, bl)) return null;
  const ins = cardInside(c, bl).filter((o) => o.vis); if (!ins.length) return null;
  const t = Math.min(...ins.map((o) => o.vis.t)); const b = Math.max(...ins.map((o) => o.vis.b));
  const top = Math.round(t - c.box.t); const bottom = Math.round(c.box.b - b);
  if (top < 0 || bottom < 0) return null;
  if ((top <= 2 && ins.some((o) => isImage(o) && o.vis.t <= t + 1)) || (bottom <= 2 && ins.some((o) => isImage(o) && o.vis.b >= b - 1))) return null;
  return { top, bottom, inside: ins.map((o) => o.id) };
}

/**
 * The TEXT CARD ladder (pure; 15 Dec 2026): a text with its own fill has its words at the top of its rows, so the space
 * under them grows with every extra row. Options: the block 1-3 rows shorter (more space below) or 1-2 rows longer
 * (more above); the repeated text cards of the same row (same rows, same width) ALWAYS together, so they stay equal;
 * the blocks under them move with them first, else not.
 */
export function textCardOptions(f, sec, lay = 'd') {
  const bl = sec.blocks; const card = bl.find((b) => b.id === f.card); if (!card) return [];
  const rows = sec.rows?.length ?? Infinity; const cols = GRID[lay];
  const group = [card, ...bl.filter((s) => s !== card && isTextCard(s) && s.area[2] === card.area[2] && s.area[3] === card.area[3] && s.area[1] - s.area[0] === card.area[1] - card.area[0])];
  const span = [Math.min(...group.map((u) => u.area[0])), Math.max(...group.map((u) => u.area[1]))];
  const out = [];
  const ks = f.diff > 0 ? [-1, -2, -3] : [1, 2];
  for (const k of ks) {
    if (card.area[3] + k <= card.area[2]) continue;
    const ch = Object.fromEntries(group.map((u) => [u.id, [u.area[0], u.area[1], u.area[2], u.area[3] + k]]));
    for (const along of [true, false]) {
      const all = { ...ch };
      if (along) Object.assign(all, shiftBelow(bl, ch, card.area[3], k, span, new Set(Object.keys(ch))));
      out.push({ why: `the text card ${Math.abs(k)} row(s) ${k < 0 ? 'shorter' : 'longer'}${group.length > 1 ? ` (all ${group.length} cards of the row)` : ''}${along ? `, the blocks under it ${k < 0 ? 'up' : 'down'} as much` : ''}`, changes: all });
    }
  }
  return finish(bl, out, { cols, rows });
}

/** the cards of the same row (same rows, same width, the same rows inside) are changed together (pure) */
function cardUnits(card, blocks) {
  const unit = (c) => { const ins = cardInside(c, blocks); return { card: c, ins, top: Math.min(...ins.map((o) => o.area[2])), bot: Math.max(...ins.map((o) => o.area[3])) }; };
  const me = unit(card);
  const sibs = blocks.filter((s) => s !== card && isCard(s, blocks) && s.area[2] === card.area[2] && s.area[3] === card.area[3] && s.area[1] - s.area[0] === card.area[1] - card.area[0])
    .map(unit).filter((u) => u.ins.length && u.top - u.card.area[2] === me.top - card.area[2] && u.card.area[3] - u.bot === card.area[3] - me.bot);
  return [me, ...sibs];
}

/**
 * The card ladder (pure): f = a cardFaults item, sec = the measured section, lay = 'd' | 'm'. Options, first rung
 * first; each { why, changes: { id: area }, rows? }:
 *  more space BELOW: (1) the last block 1-2 rows shorter (its text sets the height) and the card as much shorter,
 *  (2) the card 1-2 rows shorter, (3) the content 1-2 rows down; MORE ABOVE: (1) the content 1-2 rows up, (2) the
 *  card's top 1-2 rows lower, (3) the card 1-2 rows longer. A card that gets shorter / longer moves the blocks under
 *  it with it (first; the stack keeps its rhythm), else alone. The cards of the same row change together first.
 */
export function cardOptions(f, sec, lay = 'd') {
  if (f.textCard) return textCardOptions(f, sec, lay);
  const bl = sec.blocks; const card = bl.find((b) => b.id === f.card); if (!card) return [];
  const rows = sec.rows?.length ?? Infinity; const cols = GRID[lay];
  const units = cardUnits(card, bl);
  const set = (b, a) => [b.id, a];
  const gen = [];
  if (f.diff > 0) {
    for (const j of [1, 2]) gen.push({ why: `the last block ${j} row(s) shorter (its text sets the height) and the card ${j} row(s) shorter`, move: -j, unit: (u) => {
      const last = u.ins.filter((o) => o.area[3] === u.bot);
      if (last.some((o) => o.area[3] - j <= o.area[2])) return null;
      return Object.fromEntries([...last.map((o) => set(o, [o.area[0], o.area[1], o.area[2], o.area[3] - j])), set(u.card, [u.card.area[0], u.card.area[1], u.card.area[2], u.card.area[3] - j])]);
    } });
    for (const k of [1, 2]) gen.push({ why: `the card ${k} row(s) shorter`, move: -k, unit: (u) => (u.bot <= u.card.area[3] - k ? { [u.card.id]: [u.card.area[0], u.card.area[1], u.card.area[2], u.card.area[3] - k] } : null) });
    for (const k of [1, 2]) gen.push({ why: `the content ${k} row(s) down`, move: 0, unit: (u) => (u.bot + k <= u.card.area[3] ? Object.fromEntries(u.ins.map((o) => set(o, [o.area[0], o.area[1], o.area[2] + k, o.area[3] + k]))) : null) });
  } else {
    // ONE ROW OF ROOM STAYS ABOVE THE CONTENT (15 Dec 2026, Northwind collaboration s3: "the content 1 row up" put the icon
    // and the title on the card's first row, 0-2px from its top: gate box-edge x4, rule D6): a card whose content
    // starts a row or more under its top keeps at least one row there
    const keep = (u) => (u.top > u.card.area[2] ? 1 : 0);
    for (const k of [1, 2]) gen.push({ why: `the content ${k} row(s) up`, move: 0, unit: (u) => (u.top - k >= u.card.area[2] + keep(u) ? Object.fromEntries(u.ins.map((o) => set(o, [o.area[0], o.area[1], o.area[2] - k, o.area[3] - k]))) : null) });
    for (const k of [1, 2]) gen.push({ why: `the card's top ${k} row(s) lower`, move: 0, unit: (u) => (u.card.area[2] + k <= u.top - keep(u) ? { [u.card.id]: [u.card.area[0], u.card.area[1], u.card.area[2] + k, u.card.area[3]] } : null) });
    for (const k of [1, 2]) gen.push({ why: `the card ${k} row(s) longer`, move: k, unit: (u) => ({ [u.card.id]: [u.card.area[0], u.card.area[1], u.card.area[2], u.card.area[3] + k] }) });
  }
  const out = [];
  for (const g of gen) {
    for (const group of units.length > 1 ? [units, [units[0]]] : [units]) {
      const ch = {}; let ok = true;
      for (const u of group) { const c = g.unit(u); if (!c) { ok = false; break; } Object.assign(ch, c); }
      if (!ok) continue;
      const span = [Math.min(...group.map((u) => u.card.area[0])), Math.max(...group.map((u) => u.card.area[1]))];
      const ways = g.move < 0 ? [true, false] : g.move > 0 ? [false, true] : [false];
      for (const along of ways) {
        const all = { ...ch };
        if (along) Object.assign(all, shiftBelow(bl, ch, card.area[3], g.move, span, new Set(Object.keys(ch))));
        out.push({ why: `${g.why}${group.length > 1 ? ` (all ${group.length} cards of the row)` : ''}${along ? `, the blocks under it ${g.move < 0 ? 'up' : 'down'} as much` : ''}`, changes: all });
      }
    }
  }
  return finish(bl, out, { cols, rows });
}

// ===================================================================== 2. EMPTY GAPS (owner video rule 9, rule D3)
/**
 * Big empty gaps between a text and the next block under it in the same column (pure). The gap the grid places ask
 * for: the empty rows between them at the section's own row size (at least ONE empty row, the owner's minimum, rule
 * D3); a gap is a FAULT when it is more than one row step beyond that (above a button: half a step, rule D3 says one
 * empty row above a button), and it is FIXED when it is at most half a row step beyond it. Each item names the
 * blocks that STRETCH the rows between them (a text too long for its rows makes Squarespace's rows taller) and the
 * empty rows inside the upper text's block under its words.
 */
/** The text -> next block pairs the gap ladder looks at (pure): [{ a, b, key, px }] (px = what is drawn between them). */
export function gapPairsOf(sec) {
  const bl = sec.blocks.filter((b) => b.vis); const out = [];
  for (const a of bl) {
    if (a.kind !== 'text') continue;
    const h = holderOf(a, bl);
    const below = bl.filter((b) => b !== a && !isShape(b) && colsMeet(a.area, b.area) && b.area[2] >= a.area[3] && holderOf(b, bl) === h);
    if (!below.length) continue;
    const r1 = Math.min(...below.map((b) => b.area[2]));
    const b = below.filter((x) => x.area[2] === r1).sort((x, y) => edge(x).t - edge(y).t)[0];
    out.push({ a, b, key: `gap ${a.id}>${b.id}`, px: Math.round(edge(b).t - edge(a).b) });
  }
  return out;
}

export function gapFaults(sec) {
  const bl = sec.blocks.filter((b) => b.vis); const out = [];
  const tracks = sec.rows ?? []; if (!tracks.some((t) => t > 0)) return out;
  const base = Math.min(...tracks.filter((t) => t > 0)); const gap = sec.rowGap ?? 0; const step = base + gap; const one = step + gap;
  for (const { a, b, px } of gapPairsOf(sec)) {
    const e = b.area[2] - a.area[3]; const btn = b.kind === 'button';
    // THE DESIGN'S OWN GAP (15 Dec 2026, Northwind collaboration: the design keeps 79px above "Explore opportunities" and
    // 90px above "View my CV"; the ladder took them to one row, 49 / 51px): sec.design.gaps[key] = the design's gap in
    // this measure (designRooms) is the target, never under the owner's one empty row (rule D3)
    const dg = sec.design?.gaps?.[`gap ${a.id}>${b.id}`];
    const target = dg ? Math.max(dg.px, one) : btn ? one : Math.max(e * step + gap, one);
    const fixAt = target + step / 2; const faultAt = btn ? fixAt : target + step;
    if (px <= fixAt) continue;
    const stretched = []; for (let t = a.area[2] - 1; t <= b.area[2] - 2; t++) if (tracks[t] > base + 2) stretched.push(t);
    const stretchers = bl.filter((s) => s !== a && s !== b && !isShape(s) && stretched.some((t) => t >= s.area[2] - 1 && t <= s.area[3] - 2))
      .map((s) => { const n = s.area[3] - s.area[2]; const over = (s.vis.b - s.box.t) - (n * base + (n - 1) * gap); return { id: s.id, over: Math.round(over), needRows: Math.ceil(over / step) }; })
      .filter((s) => s.over > 2);
    out.push({ kind: 'gap', key: `gap ${a.id}>${b.id}`, a: a.id, b: b.id, px, target: Math.round(target), fixAt: Math.round(fixAt), excess: Math.round(px - fixAt), fault: px > faultAt, ...(dg ? { design: dg.px } : {}), stretchers, slackRows: isTextCard(a) ? 0 : Math.max(0, Math.floor((a.box.b - a.vis.b) / step)) });
  }
  return out;
}

/**
 * The gap ladder (pure): f = a gapFaults item. Options, first rung first:
 *  (1) THE CAUSE: a block that stretches the rows gets the rows its words need (1 more as the 2nd try); the card it
 *      sits in ends as far under it as the card's top is above its first block (else: as much longer as the block);
 *      the blocks under the card move down as much;
 *  (2) MOVE UP: the lower block and everything under it in its columns 1-4 rows up (the upper text's empty rows under
 *      its words go first), keeping order, nothing overlapping; the cards around them and the section as many rows
 *      shorter (the space under the last block stays).
 */
export function gapOptions(f, sec, lay = 'd') {
  const bl = sec.blocks; const by = new Map(bl.map((b) => [b.id, b]));
  const a = by.get(f.a); const b = by.get(f.b); if (!a || !b) return [];
  const rows = sec.rows?.length ?? Infinity; const cols = GRID[lay]; const out = [];
  for (const s0 of [...(f.stretchers ?? [])].sort((x, y) => y.over - x.over)) {
    const s = by.get(s0.id); if (!s) continue;
    const h = holderOf(s, bl); const hHoldsA = h && holds(h.area, a.area);
    for (const k of [s0.needRows, s0.needRows + 1]) {
      if (k < 1) continue;
      const sa = [s.area[0], s.area[1], s.area[2], s.area[3] + k];
      const ends = [];
      if (h && !hHoldsA) {
        const ins = cardInside(h, bl); const topGap = Math.min(...ins.map((o) => o.area[2])) - h.area[2];
        const lowest = Math.max(sa[3], ...ins.filter((o) => o !== s).map((o) => o.area[3]));
        for (const end of [lowest + topGap, h.area[3] + k]) if (end >= lowest && !ends.includes(end)) ends.push(end);
      } else ends.push(null);
      for (const end of ends) {
        const ch = { [s.id]: sa };
        const who = end != null ? h : s; const grow = end != null ? end - h.area[3] : k;
        if (end != null) ch[h.id] = [h.area[0], h.area[1], h.area[2], end];
        if (grow > 0) Object.assign(ch, shiftBelow(bl, ch, who.area[3], grow, [who.area[0], who.area[1]], new Set(Object.keys(ch))));
        out.push({ why: `"${s0.id}" stretches the rows (${s0.over}px more than its ${s.area[3] - s.area[2]} rows): ${k} row(s) longer${end != null ? `, its card to row line ${end}` : ''}`, changes: ch });
      }
    }
  }
  const e = b.area[2] - a.area[3];
  // the blocks that start on b's row in b's card move WITH it (first live run, 15 Dec 2026: only the Kitchens card of
  // three went up and the row was no longer level)
  const hb = holderOf(b, bl); const row = bl.filter((o) => o.area[2] === b.area[2] && holderOf(o, bl) === hb && !(hb && o === hb));
  const mates = [Math.min(...row.map((o) => o.area[0])), Math.max(...row.map((o) => o.area[1]))];
  for (let k = 1; k <= Math.min(4, e + (f.slackRows ?? 0)); k++) {
    const ch = {};
    if (k > e) { const cut = k - e; if (a.area[3] - cut <= a.area[2]) break; ch[a.id] = [a.area[0], a.area[1], a.area[2], a.area[3] - cut]; }
    const moved = shiftBelow(bl, ch, b.area[2], -k, mates, new Set(Object.keys(ch)));
    out.push({ why: `the block under it and everything under that ${k} row(s) up${k > e ? `, the text block ${k - e} row(s) shorter (empty rows under its words)` : ''}`, changes: { ...ch, ...moved } });
    // the same without changing the cards around them (a card that also holds other blocks may not shrink)
    const plain = Object.fromEntries(Object.entries(moved).filter(([id]) => !isShape(by.get(id)) || by.get(id).area[2] >= b.area[2]));
    out.push({ why: `the block under it and everything under that ${k} row(s) up (the cards around them unchanged)`, changes: { ...ch, ...plain } });
  }
  return finish(bl, out, { cols, rows });
}

// ===================================================================== 3. CENTRING (owner video rule 12, rule D10)
/**
 * Blocks meant to be centred that sit off the middle (pure). A GROUP = a text or button, its pill and the dashes
 * (lines) right next to it on its rows. Its container = the card it sits in, else the section's content width. It is
 * MEANT to be centred when it is alone on its rows in that container and (a) its words are centred (Align centre) and
 * its columns are at most 2 off the middle, or (b) its columns are at most 1.5 off the middle and the block right
 * above or under it is a centred text. A card alone on its rows, at most one column off the middle, too. FAULT: its
 * middle (what is drawn) more than TOL_PX from the container's middle. lay = 'd' | 'm'.
 */
export function centreFaults(sec, lay = 'd', { tol = TOL_PX } = {}) {
  const bl = sec.blocks.filter((b) => b.vis); const out = [];
  const midOf = (h) => (h ? (h.box.l + h.box.r) / 2 : (sec.feL + sec.feR) / 2);
  const colsOf = (h) => (h ? [h.area[0], h.area[1]] : CONTENT[lay]);
  const push = (key, ids, h, extra = {}) => {
    const g = ids.map((id) => bl.find((b) => b.id === id));
    const l = Math.min(...g.map((x) => edge(x).l)); const r = Math.max(...g.map((x) => edge(x).r));
    const off = Math.round((l + r) / 2 - midOf(h));
    if (Math.abs(off) > tol) out.push({ kind: 'centre', key, t: ids[0], group: ids, holder: h?.id ?? null, off, excess: Math.abs(off) - tol, fault: true, ...extra });
  };
  for (const t of bl) {
    if (t.kind !== 'text' && t.kind !== 'button') continue;
    const h = holderOf(t, bl);
    const group = [t, ...bl.filter((o) => o !== t && ((isShape(o) && sameArea(o.area, t.area)) || (o.kind === 'horizontalrule' && rowsMeet(o.area, t.area) && o.area[2] >= t.area[2] && o.area[3] <= t.area[3] && (o.area[1] === t.area[0] || o.area[0] === t.area[1]))))];
    const gr = [t.area[2], t.area[3]];
    const alone = !bl.some((o) => !group.includes(o) && o !== h && !isShape(o) && holderOf(o, bl) === h && o.area[2] < gr[1] && o.area[3] > gr[0]);
    if (!alone) continue;
    const [k1, k2] = colsOf(h); const g1 = Math.min(...group.map((o) => o.area[0])); const g2 = Math.max(...group.map((o) => o.area[1]));
    const sumOff = g1 + g2 - (k1 + k2);
    const near = (dir) => bl.filter((o) => o !== t && !isShape(o) && !group.includes(o) && holderOf(o, bl) === h && colsMeet(o.area, t.area) && (dir > 0 ? o.area[2] >= t.area[3] : o.area[3] <= t.area[2]))
      .sort((x, y) => (dir > 0 ? x.area[2] - y.area[2] : y.area[3] - x.area[3]))[0];
    // (16 Dec 2026, Northwind Home s8: a centred "01" in its circle at the card's left made the phone FRAMEWORK labels
    // "meant centred"; the Align then centred them at every width) a centred neighbour counts only when it sits in the
    // middle of the same container itself
    const centredNext = [near(-1), near(1)].some((o) => o?.kind === 'text' && o.align === 'center' && Math.abs(o.area[0] + o.area[1] - (k1 + k2)) <= 3);
    const meant = (t.kind === 'text' && t.align === 'center' && Math.abs(sumOff) <= 4) || (Math.abs(sumOff) <= 3 && centredNext);
    if (meant) push(`centre ${t.id}`, group.map((o) => o.id), h, { sumOff });
  }
  for (const c of bl) {
    if (!isCard(c, bl) || holderOf(c, bl)) continue;
    const ins = cardInside(c, bl);
    if (bl.some((o) => o !== c && !ins.includes(o) && !isShape(o) && rowsMeet(o.area, c.area))) continue;
    const sumOff = c.area[0] + c.area[1] - (CONTENT[lay][0] + CONTENT[lay][1]);
    if (sumOff !== 0 && Math.abs(sumOff) <= 2) push(`centre ${c.id}`, [c.id], null, { card: true, sumOff, moveWith: ins.map((o) => o.id) });
  }
  return out;
}

/**
 * The centring ladder (pure): f = a centreFaults item. Options, first rung first: (1) the text's own Align centre (a
 * lone text whose block already sits in the middle); (2) when the columns can never be in the middle (an odd number
 * off): the text one column wider / narrower on one side, its dash on that side with it; (3) the group moved by whole
 * columns: the move that puts its columns in the middle, then 1 and 2 columns towards the middle. Never out of the
 * card's one-column inner space (rule D6), never onto another block.
 */
export function centreOptions(f, sec, lay = 'd') {
  const bl = sec.blocks; const by = new Map(bl.map((b) => [b.id, b]));
  const t = by.get(f.t); if (!t) return [];
  const h = f.holder ? by.get(f.holder) : null;
  const rows = sec.rows?.length ?? Infinity; const cols = GRID[lay];
  const members = [...f.group, ...(f.moveWith ?? [])].map((id) => by.get(id)).filter(Boolean);
  const own = f.group.map((id) => by.get(id)).filter(Boolean);
  const [k1, k2] = h ? [h.area[0], h.area[1]] : CONTENT[lay];
  const g1 = Math.min(...own.map((o) => o.area[0])); const g2 = Math.max(...own.map((o) => o.area[1]));
  // the room: inside a card one column from its edges (or as near as it is today), else the content width (or wider when it already is)
  const lo = Math.min(g1, h ? k1 + 1 : k1); const hi = Math.max(g2, h ? k2 - 1 : k2);
  const inRoom = (ch) => own.every((o) => { const a = ch[o.id] ?? o.area; return a[0] >= lo && a[1] <= hi; });
  const out = [];
  if (t.kind === 'text' && t.align !== 'center' && own.length === 1 + own.filter((o) => isShape(o)).length && g1 + g2 === k1 + k2) out.push({ why: "the text's own Align: centre", changes: {}, align: { [t.id]: 'center' } });
  const s0 = (k1 + k2 - (g1 + g2)) / 2; const toward = f.off > 0 ? -1 : 1;
  if (!Number.isInteger(s0) && !f.card) {
    const left = own.filter((o) => o !== t && o.area[1] <= t.area[0] && !isShape(o)); const right = own.filter((o) => o !== t && o.area[0] >= t.area[1] && !isShape(o));
    const pill = own.filter((o) => isShape(o) && sameArea(o.area, t.area));
    const side = (dc1, dc2, why) => {
      const a = [t.area[0] + dc1, t.area[1] + dc2, t.area[2], t.area[3]]; if (a[1] - a[0] < 1) return;
      const ch = { [t.id]: a }; for (const p of pill) ch[p.id] = a;
      for (const o of dc1 ? left : []) ch[o.id] = [o.area[0] + dc1, o.area[1] + dc1, o.area[2], o.area[3]];
      for (const o of dc2 ? right : []) ch[o.id] = [o.area[0] + dc2, o.area[1] + dc2, o.area[2], o.area[3]];
      out.push({ why, changes: ch });
    };
    if (g1 + g2 > k1 + k2) { side(-1, 0, 'one column wider on the left (its dash with it)'); side(0, -1, 'one column narrower on the right (its dash with it)'); }
    else { side(0, 1, 'one column wider on the right (its dash with it)'); side(1, 0, 'one column narrower on the left (its dash with it)'); }
  }
  const shifts = [...new Set([Number.isInteger(s0) ? s0 : null, toward, 2 * toward, Math.floor(s0), Math.ceil(s0)].filter((s) => s && Math.abs(s) <= 3))];
  for (const s of shifts) out.push({ why: `moved ${Math.abs(s)} column(s) ${s < 0 ? 'left' : 'right'}${f.card ? ' (the card with everything on it)' : ''}`, changes: Object.fromEntries(members.map((o) => [o.id, [o.area[0] + s, o.area[1] + s, o.area[2], o.area[3]]])) });
  return finish(bl, out.filter((o) => inRoom(o.changes)), { cols, rows });
}

// ===================================================================== judging a try
/** two drawn parts (not shapes) that now cover each other (pure) */
export function overlapFaults(sec) {
  const bl = sec.blocks.filter((b) => b.vis && !isShape(b) && b.kind !== 'horizontalrule'); const out = [];
  for (let i = 0; i < bl.length; i++) for (let j = i + 1; j < bl.length; j++) {
    const p = bl[i].vis; const q = bl[j].vis;
    const dx = Math.min(p.r, q.r) - Math.max(p.l, q.l); const dy = Math.min(p.b, q.b) - Math.max(p.t, q.t);
    if (dx > 2 && dy > 2) out.push({ kind: 'overlap', key: `overlap ${[bl[i].id, bl[j].id].sort().join('/')}`, excess: Math.round(Math.min(dx, dy)), fault: false });
  }
  return out;
}

/** every eye fault of one measured section at one width (pure) */
export function sectionFaults(sec, lay = 'd', only = KINDS) {
  return [...(only.includes('card') ? cardFaults(sec) : []), ...(only.includes('gap') ? gapFaults(sec) : []), ...(only.includes('centre') ? centreFaults(sec, lay) : []), ...overlapFaults(sec)];
}
/** what the judge needs of one section at one width (pure) */
export const lookOf = (sec, lay, only = KINDS) => ({ faults: sec ? sectionFaults(sec, lay, KINDS) : [], lines: Object.fromEntries((sec?.blocks ?? []).filter((b) => b.kind === 'text').map((b) => [b.id, b.lines ?? 0])), only });

/**
 * Is a tried option kept? (pure) before / after = { [width]: lookOf(...) } of the section. The fault `key` must get
 * smaller at no width and smaller in all; any OTHER item may not appear or grow by more than 2px, and no text may get
 * more lines. -> { ok, fixedAll, gain, why }
 */
export function judge(before, after, key, { breakOnly = [] } = {}) {
  let fixedAll = true; let gain = 0;
  for (const w of Object.keys(before)) {
    const b = before[w]; const a = after[w]; if (!a) return { ok: false, why: `${w}: not measured` };
    if (breakOnly.includes(Number(w))) { for (const [id, n] of Object.entries(a.lines ?? {})) if (b.lines?.[id] != null && n > b.lines[id]) return { ok: false, why: `${w}px: a text gets more lines (${id})` }; continue; }
    const was = b.faults.find((x) => x.key === key)?.excess ?? 0; const now = a.faults.find((x) => x.key === key)?.excess ?? 0;
    if (now > was + 2) return { ok: false, why: `${w}px: worse (${was} -> ${now}px)` };
    if (now > 0) fixedAll = false; gain += Math.max(0, was) - Math.max(0, now);
    for (const x of a.faults) {
      if (x.key === key) continue;
      const y = b.faults.find((z) => z.key === x.key);
      if (!y || x.excess > y.excess + 2) return { ok: false, why: `${w}px: ${x.key} ${y ? 'worse' : 'new'}` };
    }
    for (const [id, n] of Object.entries(a.lines ?? {})) if (b.lines?.[id] != null && n > b.lines[id]) return { ok: false, why: `${w}px: a text gets more lines (${id})` };
  }
  return { ok: gain > 0, fixedAll, gain, why: gain > 0 ? '' : 'no better' };
}

/** the options of one fault (pure) */
export const optionsFor = (f, sec, lay) => (f.kind === 'card' ? cardOptions(f, sec, lay) : f.kind === 'gap' ? gapOptions(f, sec, lay) : f.kind === 'centre' ? centreOptions(f, sec, lay) : []);

/**
 * The next fault to work on (pure): looks = { [width]: [section, ...] } of one layout; tried = keys already tried.
 * Ladders in KINDS order (gap, card, centre), then the biggest first. -> { key, n, w, f } or null
 */
export function nextFault(looks, lay, tried = new Set(), only = KINDS) {
  let best = null;
  for (const [w, secs] of Object.entries(looks)) for (const sec of secs) for (const f of sectionFaults(sec, lay, only)) {
    if (!f.fault || tried.has(`s${sec.n} ${f.key}`)) continue;
    const rank = [KINDS.indexOf(f.kind), -f.excess];
    if (!best || rank[0] < best.rank[0] || (rank[0] === best.rank[0] && rank[1] < best.rank[1])) best = { key: `s${sec.n} ${f.key}`, n: sec.n, w: Number(w), f, rank };
  }
  return best;
}

/** the try state with one more option (pure): state = { map: { id: area }, rows: { n: count }, align: { id: 'center' } } */
export const withOption = (state, o, n) => ({ map: { ...state.map, ...o.changes }, rows: o.rows != null ? { ...state.rows, [n]: o.rows } : { ...state.rows }, align: { ...state.align, ...(o.align ?? {}) } });

/**
 * The change list for layout-edit.mjs apply (pure): states = { d: state, m: state } (the kept places of each layout),
 * secOf = { id: section n }. Block ids lose Squarespace's "yui_3_17_2_1_" start (layout-edit matches the end).
 */
export function ladderChangeList(states, secOf) {
  const secs = new Map(); const sec = (n) => { if (!secs.has(n)) secs.set(n, { n, blocks: new Map() }); return secs.get(n); };
  const blk = (n, id) => { const s = sec(n); const k = id.replace(/^yui_3_17_2_1_/, ''); if (!s.blocks.has(k)) s.blocks.set(k, { id: k }); return s.blocks.get(k); };
  for (const lay of ['d', 'm']) {
    const st = states[lay]; if (!st) continue;
    for (const [id, a] of Object.entries(st.map ?? {})) if (secOf[id]) blk(secOf[id], id)[lay] = a;
    for (const [n, count] of Object.entries(st.rows ?? {})) sec(Number(n))[lay === 'd' ? 'desktopRows' : 'mobileRows'] = count;
    for (const [id, v] of Object.entries(st.align ?? {})) if (secOf[id]) blk(secOf[id], id).talign = v;
  }
  return { sections: [...secs.values()].sort((a, b) => a.n - b.n).map((s) => ({ ...s, blocks: [...s.blocks.values()] })) };
}

// ===================================================================== the design's own spaces
/**
 * THE DESIGN'S OWN CARD ROOM AND GAPS, in the ladder's own measure (pure; 15 Dec 2026, Northwind collaboration: the ladder
 * judged against "equal" and "one row" and undid the approved design twice). lad = measureLadder() of the page as built
 * (no try on it), D / B = measureSections() of the design file (the one the review compares with) and of the built page,
 * at the same width. Per card and per text -> block gap of the ladder: the built-vs-design error measured on the TEXTS
 * (design-match cardPaddingRows / textPairs, like the review sheet), taken off the ladder's own number, so a try is
 * judged in the ladder's own measure. Only what is found on both pages gets a design number (the rest: as before).
 * -> { [section n]: { cards: { id: { top, bottom } }, gaps: { key: { px } } } }
 */
export function designRooms(lad, D, B, width) {
  const out = {}; const pair = pairSections(D, B);
  const pg = (s, r) => ({ t: s.y + r.t, b: s.y + r.b, l: r.l, r: r.r }); // a measured part in page places
  const near = (p, q, tol = 6) => Math.abs(p.t - q.t) <= tol && Math.abs(p.b - q.b) <= tol && Math.abs(p.l - q.l) <= tol && Math.abs(p.r - q.r) <= tol;
  const within = (p, q, tol = 3) => p.l >= q.l - tol && p.r <= q.r + tol && p.t >= q.t - tol && p.b <= q.b + tol;
  const secAt = (box) => B.findIndex((s) => box.t >= s.y - 2 && box.t < s.y + s.h);
  const cache = new Map();
  const partsOf = (i) => {
    if (!cache.has(i)) { const j = pair[i]; const d = j >= 0 ? D[j] : null; cache.set(i, d ? { pads: cardPaddingRows(d, B[i], width), texts: new Map(textPairs(d, B[i]).map(([x, y]) => [y, x])) } : null); }
    return cache.get(i);
  };
  for (const sec of lad) {
    const bl = sec.blocks.filter((b) => b.vis); const room = { cards: {}, gaps: {} };
    for (const c of bl) {
      const sp = cardSpace(c, bl) ?? (isTextCard(c) ? { top: Math.round(c.vis.t - c.box.t), bottom: Math.round(c.box.b - c.vis.b) } : null); if (!sp) continue;
      const i = secAt(c.box); const P = i >= 0 ? partsOf(i) : null; if (!P) continue;
      const p = P.pads.find((r) => near(pg(B[i], r.y), c.box)); if (!p) continue;
      room.cards[c.id] = { top: sp.top - (p.bt - p.dt), bottom: sp.bottom - (p.bb - p.db) };
    }
    for (const { a, b, key, px } of gapPairsOf(sec)) {
      const i = secAt(a.box); const P = i >= 0 ? partsOf(i) : null; if (!P) continue;
      const ins = (blk) => (B[i].texts ?? []).filter((t) => P.texts.has(t) && within(pg(B[i], t), blk.box));
      const up = ins(a).sort((x, y) => y.b - x.b)[0]; const dn = ins(b).sort((x, y) => x.t - y.t)[0];
      if (!up || !dn || up === dn) continue;
      const du = P.texts.get(up); const dd = P.texts.get(dn); if (dd.t < du.b - 2) continue;
      room.gaps[key] = { px: px - ((dn.t - up.b) - (dd.t - du.b)) };
    }
    if (Object.keys(room.cards).length || Object.keys(room.gaps).length) out[sec.n] = room;
  }
  return out;
}

// ----- browser part (runs inside the page)
/** every block of every grid section (not header / footer) with its place, its box and what is DRAWN of it (vis) */
export function measureLadder() {
  const lineCount = (rects) => { const ls = []; for (const x of rects.filter((q) => q.width > 1).sort((a, b) => a.top - b.top)) { const mid = (x.top + x.bottom) / 2; const l = ls.find((q) => mid >= q.top && mid <= q.bottom); if (l) { l.top = Math.min(l.top, x.top); l.bottom = Math.max(l.bottom, x.bottom); } else ls.push({ top: x.top, bottom: x.bottom }); } return ls.length; };
  const rect = (r) => ({ t: r.top + scrollY, b: r.bottom + scrollY, l: r.left, r: r.right });
  const union = (rs) => (rs.length ? { t: Math.min(...rs.map((q) => q.t)), b: Math.max(...rs.map((q) => q.b)), l: Math.min(...rs.map((q) => q.l)), r: Math.max(...rs.map((q) => q.r)) } : null);
  const fes = [...document.querySelectorAll('.fluid-engine')].filter((fe) => !fe.closest('footer, header'));
  return fes.map((fe, i) => {
    const cs = getComputedStyle(fe); const fr = fe.getBoundingClientRect();
    const cols = cs.gridTemplateColumns.split(' ').map(parseFloat).filter((x) => x > 0).sort((x, y) => x - y);
    const sec = { n: i + 1, w: innerWidth, feL: fr.left, feR: fr.right, rows: cs.gridTemplateRows.split(' ').map(parseFloat).filter(Number.isFinite), rowGap: parseFloat(cs.rowGap) || 0, colW: cols[Math.floor(cols.length / 2)] ?? 0, blocks: [] };
    for (const b of fe.querySelectorAll(':scope > .fe-block')) {
      const bs = getComputedStyle(b); const r = b.getBoundingClientRect();
      if (bs.display === 'none' || bs.visibility === 'hidden' || r.width < 1 || r.height < 1) continue;
      const id = ([...b.classList].find((c) => c.startsWith('fe-block-')) ?? '').slice(9);
      const area = [+bs.gridColumnStart, +bs.gridColumnEnd, +bs.gridRowStart, +bs.gridRowEnd];
      if (!area.every(Number.isFinite)) continue;
      const tb = b.querySelector('.sqs-html-content');
      const types = [...(b.querySelector('.sqs-block')?.classList ?? [])].filter((c) => /^sqs-block-/.test(c) && c !== 'sqs-block-website-component');
      const kind = tb ? 'text' : types.length ? types[0].slice(10) : 'shape';
      const rec = { id, area, kind, box: rect(r), vis: rect(r) };
      if (tb) {
        const els = [...tb.querySelectorAll('p, h1, h2, h3, h4, pre, li')].filter((e) => e.textContent.trim() && !e.querySelector('p'));
        const rs = []; let lines = 0;
        for (const e of els) { const rg = document.createRange(); rg.selectNodeContents(e); const q = [...rg.getClientRects()].filter((x) => x.width > 1); lines += lineCount(q); rs.push(...q.map(rect)); }
        rec.vis = union(rs) ?? rec.box; rec.lines = lines;
        rec.text = tb.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
        rec.align = getComputedStyle(els[0] ?? tb).textAlign.replace('start', 'left').replace('end', 'right');
        // a TEXT CARD: its painted edge = the block (15 Dec 2026); a PILL is a text card made SEE-THROUGH (the pill is drawn on
        // its words, squarespace/pill-variants.mjs and the kit's pill part): no card, its room is the pill's own (15 Dec 2026,
        // Northwind collaboration: the card-space ladder made every pill a row shorter and lifted the blocks under it)
        const tcard = b.querySelector('.sqs-block.sqs-background-enabled');
        if (tcard && !/rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(tcard).backgroundColor)) rec.fill = true;
      } else if (kind === 'button') { const a = b.querySelector('a, button'); if (a) rec.vis = rect(a.getBoundingClientRect()); rec.text = (a?.textContent ?? '').trim().slice(0, 40); }
      else if (kind === 'horizontalrule') { const hr = b.querySelector('hr'); if (hr) rec.vis = rect(hr.getBoundingClientRect()); }
      sec.blocks.push(rec);
    }
    return sec;
  });
}

/** puts a try state on the page (inline grid places, section rows, text Align); every earlier try is taken off first */
export function setLadderState({ map = {}, rows = {}, align = {} } = {}) {
  const fes = [...document.querySelectorAll('.fluid-engine')].filter((fe) => !fe.closest('footer, header'));
  for (const el of document.querySelectorAll('[data-ladder]')) { el.style.gridColumn = ''; el.style.gridRow = ''; el.removeAttribute('data-ladder'); }
  for (const el of document.querySelectorAll('[data-ladder-rows]')) { el.style.gridTemplateRows = ''; el.removeAttribute('data-ladder-rows'); }
  for (const el of document.querySelectorAll('[data-ladder-align]')) { el.style.textAlign = ''; el.removeAttribute('data-ladder-align'); }
  // each section's own row size, read BEFORE a block moves past its last row (empty extra rows are 0px)
  const bases = fes.map((fe) => Math.min(...getComputedStyle(fe).gridTemplateRows.split(' ').map(parseFloat).filter((x) => x > 0)));
  for (const [id, a] of Object.entries(map)) {
    const el = document.querySelector(`.fe-block-${CSS.escape(id)}`); if (!el) continue;
    el.style.gridColumn = `${a[0]} / ${a[1]}`; el.style.gridRow = `${a[2]} / ${a[3]}`; el.setAttribute('data-ladder', '1');
  }
  for (const [n, count] of Object.entries(rows)) {
    const fe = fes[Number(n) - 1]; if (!fe) continue;
    fe.style.gridTemplateRows = `repeat(${count}, minmax(${bases[Number(n) - 1]}px, auto))`; fe.setAttribute('data-ladder-rows', '1');
  }
  for (const [id, v] of Object.entries(align)) {
    for (const p of document.querySelectorAll(`.fe-block-${CSS.escape(id)} .sqs-html-content :is(p, h1, h2, h3, h4, pre)`)) { p.style.textAlign = v; p.setAttribute('data-ladder-align', '1'); }
  }
}

function faultLine(n, f, w) {
  if (f.kind === 'card') return `section ${n} card ${f.card} at ${w}px: space above ${f.top}px, below ${f.bottom}px${f.design ? ` (the design ${f.design.top} / ${f.design.bottom}px)` : ''}`;
  if (f.kind === 'gap') return `section ${n} gap ${f.a} -> ${f.b} at ${w}px: ${f.px}px (${f.design != null ? `the design ${f.design}px` : `the grid asks ${f.target}px`})`;
  return `section ${n} ${f.card ? 'card' : 'block'} ${f.t} at ${w}px: ${Math.abs(f.off)}px ${f.off > 0 ? 'right' : 'left'} of the middle`;
}

/**
 * THE LADDER LOOP (the browser part, written once for the real page and the test page): at(width, state) puts a try
 * state on the page and returns its measured sections. For each layout (desktop, phone): the next fault, its options
 * tried one by one at every width of that layout, the first that fixes it with nothing worse kept (else the one that
 * helps most, with a NEEDS A LOOK line); the kept state is the base of the next fault. -> { states, secOf, report }
 */
export async function runLadders({ at: atRaw, only = KINDS, say = console.log, trace = null, widths = WIDTHS, breakOnly = [], rooms = null } = {}) {
  // rooms = { [width]: designRooms(...) }: every measured section carries the design's own spaces (sec.design)
  const at = async (w, st) => { const secs = await atRaw(w, st); if (rooms) for (const s of secs) s.design = rooms[w]?.[s.n] ?? null; return secs; };
  const judged = (looks) => Object.fromEntries(Object.entries(looks).filter(([w]) => !breakOnly.includes(Number(w))));
  const report = []; const states = { d: { map: {}, rows: {}, align: {} }, m: { map: {}, rows: {}, align: {} } }; const secOf = {};
  const tell = (l) => { report.push(l); say(l); };
  for (const lay of ['d', 'm']) {
    const look = async (st) => { const out = {}; for (const w of widths[lay]) out[w] = await at(w, st); return out; };
    let base = await look(states[lay]);
    for (const secs of Object.values(base)) for (const s of secs) for (const b of s.blocks) secOf[b.id] = s.n;
    const tried = new Set();
    for (let i = 0; i < MAX_FIXES; i++) {
      const todo = nextFault(judged(base), lay, tried, only); if (!todo) break;
      tried.add(todo.key);
      // the options of this fault as measured at EVERY width of the layout (the worst width first): a stretched row
      // needs other rows at 1024 than at 1440, and the smaller change may be the one that suits all widths
      const opts = []; const seen = new Set();
      for (const w of [todo.w, ...widths[lay].filter((x) => x !== todo.w && !breakOnly.includes(x))]) {
        const sec = base[w]?.find((s) => s.n === todo.n); const f = sec && sectionFaults(sec, lay, only).find((x) => x.key === todo.f.key);
        for (const o of f ? optionsFor(f, sec, lay) : []) { const sig = JSON.stringify([o.changes, o.align ?? {}, o.rows ?? null]); if (!seen.has(sig)) { seen.add(sig); opts.push(o); } }
      }
      const per = (looks) => Object.fromEntries(Object.entries(looks).map(([w, secs]) => [w, lookOf(secs.find((s) => s.n === todo.n), lay)]));
      const before = per(base); let best = null; const why = [];
      for (const o of opts) {
        const st = withOption(states[lay], o, todo.n);
        const after = await look(st);
        const j = judge(before, per(after), todo.key.replace(/^s\d+ /, ''), { breakOnly });
        trace?.(`  try "${o.why}": ${j.ok ? (j.fixedAll ? 'fixes it' : `helps ${j.gain}px`) : j.why}`);
        if (!j.ok) { why.push(j.why); continue; }
        if (!best || (j.fixedAll && !best.j.fixedAll) || (!best.j.fixedAll && !j.fixedAll && j.gain > best.j.gain)) best = { o, j, st, after };
        if (j.fixedAll) break;
      }
      const what = faultLine(todo.n, todo.f, todo.w);
      if (best) {
        states[lay] = best.st; base = best.after;
        tell(`${what} -> ${best.o.why}${best.j.fixedAll ? '' : ' (better, not all the way: NEEDS A LOOK)'}`);
      } else tell(`${what} -> ${opts.length ? `none of ${opts.length} option(s) fixes it with nothing worse` : 'no native option (no free rows / columns)'} (NEEDS A LOOK)${why.length ? `; first refusal: ${why[0]}` : ''}`);
    }
  }
  await at(WIDTHS.d[0], { map: {}, rows: {}, align: {} }); // the page as it was
  return { states, secOf, report };
}

/** The design's own spaces at each width (the design file the review compares with, in its own headless Chrome; the
 *  built page in the ladder's view, no try on it). No design file / a failure = null (the ladders judge as before). */
async function designRoomsOf({ cid, urlId, sv, at, widths }) {
  let browser = null;
  try {
    const { designFileFor } = await import('./design-file.mjs');
    const { measureSections } = await import('./design-match.mjs');
    const { pathToFileURL } = await import('node:url');
    const file = await designFileFor(cid, urlId);
    const { createRequire } = await import('node:module');
    const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright-core');
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const out = {}; let cards = 0; let gaps = 0;
    for (const w of widths) {
      const phone = w < 600;
      const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone });
      const dp = await ctx.newPage(); await dp.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 120000 }); await dp.waitForTimeout(1000);
      const D = (await dp.evaluate(measureSections, { built: false })).sections; await ctx.close();
      const lad = await at(w, { map: {}, rows: {}, align: {} });
      const B = (await sv.frame.evaluate(measureSections, { built: true })).sections;
      out[w] = designRooms(lad, D, B, w);
      for (const r of Object.values(out[w])) { cards += Object.keys(r.cards).length; gaps += Object.keys(r.gaps).length; }
    }
    console.log(`the design's own spaces (${path.basename(file)}): ${cards} card room(s) and ${gaps} gap(s) found on both pages at ${widths.join(', ')}`);
    return out;
  } catch (e) {
    console.log(`the design's own spaces: not measured (${String(e.message).split('\n')[0].slice(0, 160)}); the ladders judge without them`);
    return null;
  } finally { await browser?.close().catch(() => {}); }
}

async function main() {
  const [siteUrl, urlId] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const write = process.argv.includes('--write');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? (process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null);
  const only = onlyArg ? onlyArg.split(',').map((x) => x.trim().replace(/^center$/, 'centre')).filter((x) => KINDS.includes(x)) : KINDS;
  if (!siteUrl || !urlId) { console.log('usage: fix-ladders.mjs <siteUrl> <urlId> [--only card,gap,centre] [--write]'); process.exit(2); }
  const { signedInView } = await import('./finish-page.mjs');
  // the site's check version picks the widths (v11: 1440 + 390, 1000 only for line breaks)
  const { clientOfSite } = await import('./code-rules.mjs'); const { siteVersion } = await import('./check-version.mjs');
  const cid = (() => { const i = process.argv.indexOf('--client'); return i > 0 ? process.argv[i + 1] : clientOfSite(siteUrl); })();
  const version = cid ? siteVersion(cid)?.version ?? null : null; const ladderWidths = widthsOfVersion(version);
  console.log(`widths: ${[...ladderWidths.widths.d, ...ladderWidths.widths.m].join(', ')}${ladderWidths.breakOnly.length ? ` (${ladderWidths.breakOnly.join(', ')} only for line breaks)` : ''} (check version ${version ?? 'none'})`);
  const origin = new URL(siteUrl).origin;
  const sv = await signedInView(`${origin}/${urlId}`, { width: 1440 });
  let res;
  try {
    const at = async (w, st) => {
      await sv.setWidth(w); await sv.view.setViewportSize({ width: w, height: w < 600 ? 844 : 900 }); await sv.view.waitForTimeout(600);
      return sv.frame.evaluate(({ st: s, setFn, fn }) => { (0, eval)(`(${setFn})`)(s); return (0, eval)(`(${fn})`)(); }, { st, setFn: setLadderState.toString(), fn: measureLadder.toString() });
    };
    const rooms = cid ? await designRoomsOf({ cid, urlId, sv, at, widths: [...ladderWidths.widths.d, ...ladderWidths.widths.m].filter((w) => !ladderWidths.breakOnly.includes(w)) }) : null;
    res = await runLadders({ at, only, ...ladderWidths, rooms });
  } finally { await sv.close(); }
  const { states, secOf, report } = res;
  const list = ladderChangeList(states, secOf);
  const host = new URL(siteUrl).hostname.split('.')[0];
  const dir = path.join(ROOT, 'data', 'layout-edit', host, urlId); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'fix-ladders.json');
  fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), report, ...list }, null, 2));
  const n = list.sections.reduce((s, x) => s + x.blocks.length, 0);
  console.log(`${n} block(s) to change; change list: ${file}`);
  if (write && n) execFileSync(process.execPath, ['squarespace/layout-edit.mjs', 'apply', urlId, file, '--write'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, SQSP_SITE_URL: origin } });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
