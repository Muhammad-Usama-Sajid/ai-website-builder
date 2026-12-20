// THE NO-AI AUTO-FIX FOR LOOK ROUNDS (owner-approved plan 19 Dec 2026, data/trello-sync/line-notes/
// 2026-12-19T1950-ai-saving-autopilot-plan.md; built 20 Dec 2026). About 85% of look-round faults are plain NUMBER
// faults that name the number to change (GAP, text does not fit its rows, PLACE, SECTION HEIGHT, SPACE BELOW, ALIGN,
// SIZE, LINE BREAKS ...). This script applies the grid edit each one implies with the SAME edit functions as
// `grid-design.mjs edit / rows` (scripts/grid-edit.mjs editBlock / editRows: the grid format is not reinvented), checks
// again with the SAME look check (grid-design.mjs look, a trial that writes no round), and KEEPS a change only when the
// faults go DOWN (blocking first, then all faults; never one blocking fault more, never a round that stops early);
// else it is undone. Kinds it does not know (colour, font, missing, text size, line height, box edges ...) are left for
// the AI and listed. Every kept edit is logged in design/grid-rounds/<page>-edits.jsonl ("by": "auto-fix"), so a fresh
// start replays it like a hand edit.
//
//   node scripts/auto-fix.mjs plan <id> <page>        what it WOULD do from the newest round (no check, nothing written)
//   node scripts/auto-fix.mjs fix <id> <page>         one pass: per kind apply -> check -> keep / undo
//   node scripts/auto-fix.mjs autopilot <id> <page>   the fixed chain: fix -> check -> fix while the faults go down
//                                                    (max 3 passes), then ONE recorded look round + one short report
//   node scripts/auto-fix.mjs card <id> <page>        the short page card pages/finish/<page>-card.md (done / open /
//                                                    the newest new-or-changed faults / the last round)
//   node scripts/auto-fix.mjs replay [<id> ...]       OFFLINE: over the real rounds records, the share of fault lines it
//                                                    handles with no AI and the lines the new/changed filter removes
// Options: --passes <n> (3), --checks <n> (trial checks per pass, 14). AUTO_FIX=0 = the old way (no autopilot hint, the
// look round prints every fault).
// Records: data/auto-fix/runs.jsonl (one line per run), data/auto-fix/kinds.json (per kind: fixed, tried, left for the
// AI = what it should learn next), data/auto-fix/footer-seen.json (footer faults shown once per site).
// Pure parts (tests: test/auto-fix.test.js): parseFault, stepsOf, planFix, applyBatch, betterThan, roundDiff, lookPrint.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGrid, editBlock, editRows } from './grid-edit.mjs';
// (NO static import of grid-design.mjs: its look round imports this file while its own top-level await runs, and a
// static import back would never finish = the CLI exits with "unsettled top-level await". Its functions come in by
// loadGrid(), which every entry point calls; tests call it once.)
const G = {};
export async function loadGrid() { if (!G.faultKind) Object.assign(G, await import('./grid-design.mjs')); return G; }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const AF_DIR = path.join(ROOT, 'data', 'auto-fix');

// ---------------------------------------------------------------------------------------------------------------
// 1. READING A FAULT LINE (pure)
// ---------------------------------------------------------------------------------------------------------------
/** The widths whose faults the grid page's own places decide: 1440 = desktop (d), 390 = phone (m). 1024 / 360 follow
 *  them (Squarespace grows rows there), so a fault seen only there is left for the AI. */
export const DEV_OF = { 1440: 'd', 390: 'm' };
/** One grid step at a width when the round's lines do not say it (col = a column + gap, row = a row + gap). */
export const DEFAULT_STEPS = { 1440: { col: 56, row: 37 }, 390: { col: 40, row: 35 } };
export const FOOTER = /^(?:DESIGN )?\d+px:? footer s\d+\b/;
const norm = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const TGT = String.raw`(?:(text|button) "([^"]*)"|picture (\S+) (\d+)x(\d+))`;
const tgtOf = (m, i) => (m[i] ? { type: m[i], words: norm(m[i + 1]) } : m[i + 2] ? { type: 'picture', file: m[i + 2] } : null);
const strip = (line) => String(line ?? '').replace(/^\s*-?\s*FAULT\s+/, '').trim();

/** One look-round fault line -> { line, kind, width, dev, footer, fix, ... } (pure). fix = the auto-fix kind it
 *  belongs to, or null (left for the AI). The numbers the line names are kept (design / grid / rows ...). */
export function parseFault(raw) {
  const s = strip(raw);
  const width = +(/^(?:DESIGN )?(\d+)px/.exec(s)?.[1] ?? 0);
  const o = { line: s, kind: G.faultKind(s), width, dev: DEV_OF[width] ?? null, footer: FOOTER.test(s), fix: null };
  if (o.footer) return o; // the site footer: SITE END work (build-footer.mjs), never a page fix
  let m;
  if ((m = /^(\d+)px: s(\d+) b(\d+): the text does not fit its (\d+) row\(s\) \(needs (\d+)px, the rows give (\d+)px\)/.exec(s)))
    return { ...o, fix: 'FIT', section: +m[2], target: { s: +m[2], b: +m[3] }, rows: +m[4], need: +m[5], give: +m[6] };
  if ((m = new RegExp(String.raw`^DESIGN (\d+)px s(\d+) GAP above ${TGT}: design (-?\d+)px, grid (-?\d+)px(?:.*?one empty row above a button (\d+)px)?`).exec(s)))
    return { ...o, fix: 'GAP', section: +m[2], target: tgtOf(m, 3), design: +m[8], grid: +m[9], minGap: m[10] ? +m[10] : null };
  if ((m = new RegExp(String.raw`^DESIGN (\d+)px s(\d+) PLACE ${TGT}: design ([xy]) (-?\d+), grid [xy] (-?\d+)`).exec(s)))
    return { ...o, fix: 'PLACE', section: +m[2], target: tgtOf(m, 3), axis: m[8], design: +m[9], grid: +m[10] };
  if ((m = /^DESIGN (\d+)px s(\d+) SECTION HEIGHT: design (\d+)px, grid (\d+)px/.exec(s)))
    return { ...o, fix: 'SECTION HEIGHT', section: +m[2], design: +m[3], grid: +m[4] };
  if ((m = /^DESIGN (\d+)px s(\d+) SPACE BELOW the last element: design (-?\d+)px, grid (-?\d+)px/.exec(s)))
    return { ...o, fix: 'SPACE BELOW', section: +m[2], design: +m[3], grid: +m[4] };
  if ((m = new RegExp(String.raw`^DESIGN (\d+)px s(\d+) ALIGN ${TGT} \+ ${TGT}: the same (top|bottom|left|right) line in the design \((-?\d+)px\), (-?\d+)px and (-?\d+)px in the grid`).exec(s)))
    return { ...o, fix: 'ALIGN', section: +m[2], target: tgtOf(m, 3), other: tgtOf(m, 8), edge: m[13], design: +m[14], a: +m[15], b: +m[16] };
  if ((m = new RegExp(String.raw`^DESIGN (\d+)px s(\d+) SIZE ${TGT}: design (\d+)x(\d+), grid (\d+)x(\d+)`).exec(s)) && m[3] !== 'text')
    return { ...o, fix: 'SIZE', section: +m[2], target: tgtOf(m, 3), dw: +m[8], dh: +m[9], gw: +m[10], gh: +m[11] };
  if ((m = /^DESIGN (\d+)px s(\d+) LINE BREAKS text "([^"]*)": design (\d+) line\(s\), grid (\d+)/.exec(s)))
    return { ...o, fix: 'LINE BREAKS', section: +m[2], target: { type: 'text', words: norm(m[3]) }, design: +m[4], grid: +m[5] };
  if ((m = /^(\d+)px: LOOK (\d+)px button-gap "([^"]*)" over the button "([^"]*)" \(one empty row = (\d+)px\)/.exec(s)))
    return { ...o, fix: 'BUTTON GAP', section: null, target: { type: 'button', words: norm(m[4]) }, gap: +m[2], oneRow: +m[5] };
  if ((m = /^(\d+)px: LOOK (\d+)px phone-space section (\d+), under the last part: (\d+)px \(one empty row = (\d+)px\)/.exec(s)))
    return { ...o, fix: 'PHONE SPACE', section: +m[3], space: +m[4], oneRow: +m[5] };
  return o;
}

/** The grid step at each width, read from the round's own lines ("one grid row: 37px", "one grid step: 56x37px",
 *  "half a grid step: 28px"), else DEFAULT_STEPS (pure) -> { 1440: { col, row }, 390: { col, row } }. */
export function stepsOf(lines) {
  const out = JSON.parse(JSON.stringify(DEFAULT_STEPS)); const seen = {};
  for (const raw of lines ?? []) {
    const s = strip(raw); const w = +(/^(?:DESIGN )?(\d+)px/.exec(s)?.[1] ?? 0); if (!out[w]) continue;
    const set = (k, v, rank) => { if (v > 4 && (seen[`${w}${k}`] ?? 0) < rank) { out[w][k] = v; seen[`${w}${k}`] = rank; } };
    let m;
    if ((m = /one grid step: (\d+)x(\d+)px/.exec(s))) { set('col', +m[1], 3); set('row', +m[2], 2); }
    if ((m = /one grid row: (\d+)px/.exec(s))) set('row', +m[1], 3);
    if ((m = /half a grid step: (\d+)px/.exec(s))) { if (/ PLACE .*design x /.test(s)) set('col', 2 * +m[1], 1); else if (/ (?:GAP|SPACE BELOW) |design y /.test(s)) set('row', 2 * +m[1], 1); }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// 2. FINDING THE BLOCK AND PLANNING THE EDIT (pure)
// ---------------------------------------------------------------------------------------------------------------
function gridWithBodies(html) {
  const g = readGrid(html);
  for (const sec of g) sec.blocks.forEach((b, j) => { const end = sec.blocks[j + 1]?.at ?? html.indexOf('</section>', b.at); b.body = html.slice(b.at, end > b.at ? end : b.at + b.tag.length + 4000); b.norm = norm(b.words); });
  return g;
}
const isBtn = (b) => /\bbtn-b\b|\bbtn\b/.test(b.tag);
const isText = (b) => /class="fe-block b t\b/.test(b.tag) || (!isBtn(b) && !/\b(img|shape|line)\b/.test(b.tag.split('"')[1] ?? ''));
/** The grid block a fault names -> { s, b } (0-based) or { why } (pure). Section first, then the whole page; a name
 *  that fits two blocks is never guessed. */
export function findTarget(grid, section, t) {
  if (!t) return { why: 'the fault names no block' };
  if (t.s) { const s = t.s - 1; const b = t.b - 1; return grid[s]?.blocks[b] ? { s, b } : { why: `no block s${t.s} b${t.b}` }; }
  const fits = (blk) => (t.type === 'picture' ? blk.body.includes(t.file) : t.type === 'button' ? isBtn(blk) && blk.norm.includes(t.words) : isText(blk) && !isBtn(blk) && t.words && blk.norm.includes(t.words));
  const look = (secs) => secs.flatMap((s) => (grid[s]?.blocks ?? []).map((blk, b) => ({ s, b, blk })).filter((x) => fits(x.blk)));
  let hits = section ? look([section - 1]) : [];
  if (!hits.length) hits = look(grid.map((_, i) => i));
  if (hits.length > 1) { const exact = hits.filter((x) => x.blk.norm.startsWith(t.words ?? '\u0000')); if (exact.length === 1) hits = exact; }
  if (hits.length === 1) return { s: hits[0].s, b: hits[0].b };
  return { why: hits.length ? `${hits.length} blocks fit ${t.type} "${t.words ?? t.file}"` : `no block for ${t.type} "${t.words ?? t.file}"` };
}

const overlap = (p, q) => p && q && p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3];
const colsMeet = (p, q) => p && q && p[0] < q[1] && q[0] < p[1];
/** Pairs of blocks that overlap at one device (pure): "s.j.k". */
function overlapsOf(sec, dev) { const o = new Set(); sec.blocks.forEach((a, j) => sec.blocks.forEach((b, k) => { if (j < k && overlap(a[dev], b[dev])) o.add(`${j}.${k}`); })); return o; }
/** A section's blocks with new places at one device: no NEW overlap (one the page had stays) (pure). */
function noNewOverlap(sec, dev, places) {
  const before = overlapsOf(sec, dev);
  const blocks = sec.blocks.map((b, j) => ({ ...b, [dev]: places[j] ?? b[dev] }));
  for (const k of overlapsOf({ blocks }, dev)) if (!before.has(k)) return false;
  return true;
}
const lastRow = (sec, dev, places = {}) => Math.max(1, ...sec.blocks.map((b, j) => ((places[j] ?? b[dev])?.[3] ?? 2) - 1));

/**
 * The edits one fault implies (pure) -> { edits: [{ cmd, s, b?, dev, args }], note } or { why } (not fixable here).
 * html = the grid page now; steps = stepsOf(the round's lines). An edit is one `grid-design.mjs edit` / `rows` command
 * (move / size: relative columns + rows; rows: the section's row count).
 */
export function planFix(f, html, steps = DEFAULT_STEPS, grid = gridWithBodies(html)) {
  if (!f?.fix) return { why: 'not a number fault the auto-fix knows' };
  if (!f.dev) return { why: `${f.width}px follows the ${f.width > 480 ? 'desktop' : 'phone'} places (only 1440 and 390 are edited)` };
  const dev = f.dev; const st = steps[f.width] ?? DEFAULT_STEPS[f.width]; const rnd = (v) => Math.round(v);
  const rowsEdit = (s, n) => { const sec = grid[s]; const need = lastRow(sec, dev); const to = Math.max(need, n); return to === sec.rows[dev] ? null : { cmd: 'rows', s, dev, args: [to] }; };
  if (['SECTION HEIGHT', 'SPACE BELOW', 'PHONE SPACE'].includes(f.fix)) {
    const s = f.section - 1; const sec = grid[s]; if (!sec) return { why: `no section ${f.section}` };
    const d = f.fix === 'PHONE SPACE' ? -rnd((f.space - f.oneRow) / st.row) : rnd((f.design - f.grid) / st.row);
    if (!d) return { why: 'under one grid row' };
    const e = rowsEdit(s, sec.rows[dev] + d); return e ? { edits: [e], key: `r${s}.${dev}`, note: `s${f.section} ${dev} rows ${sec.rows[dev]} -> ${e.args[0]}` } : { why: 'the blocks need these rows' };
  }
  const at = findTarget(grid, f.section, f.target); if (at.why) return { why: at.why };
  const sec = grid[at.s]; const blk = sec.blocks[at.b]; const p = blk[dev]; if (!p) return { why: `the block has no ${dev === 'm' ? 'phone' : 'desktop'} place` };
  const key = `${at.s}.${at.b}.${dev}`;
  // MOVE ONE BLOCK (and, with `below`, the blocks under it in its columns: a gap fix keeps the gaps after it; the space
  // under the section's last block stays the same): the largest step up to dr that adds no overlap
  const shift = (dc, dr, below) => {
    const inside = (q) => q[0] <= p[0] && q[1] >= p[1] && q[2] <= p[2] && q[3] >= p[3]; // a card around it stays
    const movers = sec.blocks.map((b, j) => j).filter((j) => { const q = sec.blocks[j][dev]; return j === at.b || (below && q && q[2] >= p[2] && colsMeet(q, p) && !inside(q)); });
    for (let k = Math.abs(dr || dc); k >= 1; k -= 1) {
      const sc = dc ? Math.sign(dc) * k : 0; const sr = dr ? Math.sign(dr) * k : 0;
      const places = Object.fromEntries(movers.map((j) => { const q = sec.blocks[j][dev]; return [j, [q[0] + sc, q[1] + sc, q[2] + sr, q[3] + sr]]; }));
      if (Object.values(places).some((q) => q[0] < 1 || q[1] > (dev === 'm' ? 11 : 27) || q[2] < 1)) continue;
      if (!noNewOverlap(sec, dev, places)) continue;
      const edits = movers.map((j) => ({ cmd: 'move', s: at.s, b: j, dev, args: [sc, sr] }));
      // the section's rows: the space under its last block stays the same when that block moves with a gap fix
      let to = sec.rows[dev];
      if (below && sr && movers.some((j) => sec.blocks[j][dev][3] - 1 === lastRow(sec, dev))) to += sr;
      to = Math.max(to, lastRow(sec, dev, places));
      if (to !== sec.rows[dev]) { const e = { cmd: 'rows', s: at.s, dev, args: [to] }; if (to > sec.rows[dev]) edits.unshift(e); else edits.push(e); } // (editRows checks the blocks: shrink last)
      return { edits, key, note: `s${at.s + 1} b${at.b + 1} ${dev} ${sc ? `${sc > 0 ? '+' : ''}${sc} col` : ''}${sr ? `${sr > 0 ? '+' : ''}${sr} row` : ''}${movers.length > 1 ? ` (+${movers.length - 1} under it)` : ''}` };
    }
    return { why: 'every step adds an overlap or leaves the grid' };
  };
  if (f.fix === 'FIT') {
    const k = Math.ceil((f.need - f.give) / st.row); if (k < 1) return { why: 'fits' };
    // first: the rows under it are free -> the block grows; else the blocks under it in its columns move down with it
    const grown = { [at.b]: [p[0], p[1], p[2], p[3] + k] };
    if (noNewOverlap(sec, dev, grown)) {
      const edits = [{ cmd: 'size', s: at.s, b: at.b, dev, args: [0, k] }]; const need = lastRow(sec, dev, grown); if (need > sec.rows[dev]) edits.unshift({ cmd: 'rows', s: at.s, dev, args: [need] });
      return { edits, key, note: `s${at.s + 1} b${at.b + 1} ${dev} +${k} row(s) (free rows under it)` };
    }
    const movers = sec.blocks.map((b, j) => j).filter((j) => j !== at.b && sec.blocks[j][dev] && sec.blocks[j][dev][2] >= p[3] && colsMeet(sec.blocks[j][dev], p));
    const boxes = sec.blocks.map((b, j) => j).filter((j) => j !== at.b && sec.blocks[j][dev] && sec.blocks[j][dev][2] <= p[2] && sec.blocks[j][dev][3] >= p[3] && sec.blocks[j][dev][0] <= p[0] && sec.blocks[j][dev][1] >= p[1]); // a card around it grows too
    const places = { ...grown };
    for (const j of movers) { const q = sec.blocks[j][dev]; places[j] = [q[0], q[1], q[2] + k, q[3] + k]; }
    for (const j of boxes) { const q = sec.blocks[j][dev]; places[j] = [q[0], q[1], q[2], q[3] + k]; }
    if (!noNewOverlap(sec, dev, places)) return { why: `growing it by ${k} row(s) overlaps a block beside it` };
    const bottom = lastRow(sec, dev); const need = lastRow(sec, dev, places);
    const to = Math.max(need, sec.rows[dev] + (need > bottom ? need - bottom : 0));
    const edits = [...(to !== sec.rows[dev] ? [{ cmd: 'rows', s: at.s, dev, args: [to] }] : []), ...movers.map((j) => ({ cmd: 'move', s: at.s, b: j, dev, args: [0, k] })), ...boxes.map((j) => ({ cmd: 'size', s: at.s, b: j, dev, args: [0, k] })), { cmd: 'size', s: at.s, b: at.b, dev, args: [0, k] }];
    return { edits, key, note: `s${at.s + 1} b${at.b + 1} ${dev} +${k} row(s), ${movers.length} block(s) under it down${boxes.length ? `, ${boxes.length} card(s) taller` : ''}` };
  }
  if (f.fix === 'GAP') {
    let dr = rnd((f.design - f.grid) / st.row);
    if (f.minGap != null) while (dr < 0 && f.grid + dr * st.row < f.minGap) dr += 1; // (the owner's one empty row above a button)
    return dr ? shift(0, dr, true) : { why: 'under one grid row' };
  }
  if (f.fix === 'PLACE') { const d = f.design - f.grid; const n = rnd(d / (f.axis === 'x' ? st.col : st.row)); return n ? shift(f.axis === 'x' ? n : 0, f.axis === 'y' ? n : 0, false) : { why: 'under one grid step' }; }
  if (f.fix === 'BUTTON GAP') { const dr = Math.max(1, Math.ceil((f.oneRow - f.gap) / st.row)); return shift(0, dr, true); }
  if (f.fix === 'ALIGN') {
    // the member farther from the design's line moves onto the other's line (whole grid steps)
    const ot = findTarget(grid, f.section, f.other); if (ot.why) return { why: ot.why };
    const farA = Math.abs(f.a - f.design) >= Math.abs(f.b - f.design);
    const move = farA ? at : ot; const delta = farA ? f.b - f.a : f.a - f.b;
    const n = rnd(delta / (/top|bottom/.test(f.edge) ? st.row : st.col)); if (!n) return { why: 'under one grid step' };
    const mp = grid[move.s].blocks[move.b][dev]; if (!mp) return { why: 'no place' };
    return planFix({ ...f, fix: 'PLACE', target: { s: move.s + 1, b: move.b + 1 }, axis: /top|bottom/.test(f.edge) ? 'y' : 'x', design: 0, grid: -n * (/top|bottom/.test(f.edge) ? st.row : st.col) }, html, steps, grid);
  }
  if (f.fix === 'SIZE') {
    const dc = rnd((f.dw - f.gw) / st.col); const dr = f.target.type === 'button' ? 0 : rnd((f.dh - f.gh) / st.row);
    if (!dc && !dr) return { why: 'under one grid step' };
    const q = [p[0], p[1] + dc, p[2], p[3] + dr]; if (q[1] <= q[0] || q[3] <= q[2] || q[1] > (dev === 'm' ? 11 : 27)) return { why: 'the size leaves the grid' };
    if (!noNewOverlap(sec, dev, { [at.b]: q })) return { why: 'the new size overlaps a block' };
    const edits = [{ cmd: 'size', s: at.s, b: at.b, dev, args: [dc, dr] }]; const need = lastRow(sec, dev, { [at.b]: q }); if (need > sec.rows[dev]) edits.unshift({ cmd: 'rows', s: at.s, dev, args: [need] });
    return { edits, key, note: `s${at.s + 1} b${at.b + 1} ${dev} size ${dc} col ${dr} row` };
  }
  if (f.fix === 'LINE BREAKS') {
    // fewer lines than the design = the block is too wide (one column narrower); more lines = one column wider. On the
    // phone a text is only ever widened (Phase 2 item 9: as wide as the grid allows, the words wrap)
    const dc = f.grid < f.design ? -1 : 1; if (dev === 'm' && dc < 0) return { why: 'a phone text is never narrowed' };
    for (const q of dc > 0 ? [[p[0], p[1] + 1, p[2], p[3]], [p[0] - 1, p[1], p[2], p[3]]] : [[p[0], p[1] - 1, p[2], p[3]]]) {
      if (q[0] < 1 || q[1] > (dev === 'm' ? 11 : 27) || q[1] - q[0] < 1) continue;
      if (!noNewOverlap(sec, dev, { [at.b]: q })) continue;
      const left = q[0] !== p[0];
      return { edits: [left ? { cmd: 'move', s: at.s, b: at.b, dev, args: [-1, 0] } : null, { cmd: 'size', s: at.s, b: at.b, dev, args: [left ? 1 : dc, 0] }].filter(Boolean), key, note: `s${at.s + 1} b${at.b + 1} ${dev} ${dc > 0 ? 'one column wider' : 'one column narrower'}` };
    }
    return { why: 'no free column beside it' };
  }
  return { why: 'not planned' };
}

/** Does the line name a number that is at least one whole grid step (grid-free; the offline replay) (pure)? */
export function clearNumber(f, steps = DEFAULT_STEPS) {
  if (!f?.fix || !f.dev || f.footer) return false; const st = steps[f.width] ?? DEFAULT_STEPS[f.width]; const r = (v) => Math.round(v) !== 0;
  switch (f.fix) {
    case 'FIT': return f.need > f.give;
    case 'GAP': case 'SECTION HEIGHT': case 'SPACE BELOW': return r((f.design - f.grid) / st.row);
    case 'PHONE SPACE': return r((f.space - f.oneRow) / st.row);
    case 'PLACE': return r((f.design - f.grid) / (f.axis === 'x' ? st.col : st.row));
    case 'ALIGN': return !/^(?:line|shape)/.test(f.other?.type ?? '') && r((f.a - f.b) / (/top|bottom/.test(f.edge) ? st.row : st.col));
    case 'SIZE': return r((f.dw - f.gw) / st.col) || (f.target?.type !== 'button' && r((f.dh - f.gh) / st.row));
    case 'LINE BREAKS': return !(f.dev === 'm' && f.grid < f.design);
    case 'BUTTON GAP': return f.gap < f.oneRow;
    default: return false;
  }
}

/** The edits applied to the grid page (pure) -> { html, log: [edit-log entries], done: [notes], skipped: [notes] }.
 *  plans = [{ f, plan }]; one block is edited once per device per batch (a second fault on it waits for the next check). */
export function applyBatch(html, faults, steps) {
  let h = html; const log = []; const done = []; const skipped = []; const touched = new Set();
  for (const f of faults) {
    const plan = planFix(f, h, steps);
    if (plan.why) { skipped.push({ f, why: plan.why }); continue; }
    const mainKey = plan.key ?? JSON.stringify(plan.edits[0]);
    if (touched.has(`${mainKey}.${f.fix}`)) { skipped.push({ f, why: 'its block was edited for this kind already' }); continue; }
    let h2 = h; const entries = [];
    try {
      for (const e of plan.edits) {
        if (e.cmd === 'rows') { const r = editRows(h2, e.s + 1, e.dev, e.args[0]); h2 = r.html; entries.push({ cmd: 'rows', section: e.s + 1, dev: e.dev, args: [e.args[0]] }); continue; }
        const r = editBlock(h2, `s${e.s + 1} b${e.b + 1}`, e.cmd, e.dev, e.args); h2 = r.html;
        entries.push({ cmd: e.cmd, block: `s${e.s + 1} b${e.b + 1}`, ref: r.ref, dev: e.dev, args: e.args.map(String) });
      }
    } catch (err) { skipped.push({ f, why: err.message }); continue; }
    h = h2; log.push(...entries); done.push({ f, note: plan.note }); touched.add(`${mainKey}.${f.fix}`);
  }
  return { html: h, log, done, skipped };
}

// ---------------------------------------------------------------------------------------------------------------
// 3. THE GATE: keep only when the faults go down (pure)
// ---------------------------------------------------------------------------------------------------------------
const STOPS = /^(?:CONVERSION|LIST|STOPPED EARLY)\b/;
/** { blocking, total, stops } of a round's fault lines (the footer is site-end work: not counted) (pure). */
export function scoreOf(lines, { version } = {}) {
  const own = (lines ?? []).map(strip).filter((l) => !FOOTER.test(l));
  const kinds = {}; for (const l of own) { const k = G.blockingFault(l, { version }); if (k) kinds[k] = (kinds[k] ?? 0) + 1; }
  return { blocking: Object.values(kinds).reduce((a, v) => a + v, 0), total: own.length, stops: own.filter((l) => STOPS.test(l)).length, kinds };
}
/** KEEP-ONLY-IF-FEWER: after is better than before when it has fewer blocking faults, or as many and fewer faults in
 *  all; never with a new stop (a list / conversion fault or a round that stopped early) and never with MORE of any one
 *  blocking kind (20 Dec 2026, the practice proof: narrower buttons traded 3 BUTTON WIDTH faults for 3 new WRAPPED
 *  BUTTON faults; a trade is not the same quality) (pure). */
export function betterThan(after, before) {
  if (after.stops > before.stops) return false;
  if (after.kinds && before.kinds && Object.entries(after.kinds).some(([k, v]) => v > (before.kinds[k] ?? 0))) return false;
  if (after.blocking !== before.blocking) return after.blocking < before.blocking;
  return after.total < before.total;
}

// ---------------------------------------------------------------------------------------------------------------
// 4. ONLY NEW OR CHANGED FAULTS (pure)
// ---------------------------------------------------------------------------------------------------------------
/** A fault's identity without its measured numbers: the width, then the line with every free number as # (block and
 *  section names like s2 b6 stay) (pure). */
export function faultKey(line) {
  const s = strip(line); const w = /^(?:DESIGN )?(\d+)px/.exec(s)?.[1] ?? '';
  return `${w}|${s.replace(/^(?:DESIGN )?\d+px:?/, '').replace(/(?<![a-z])-?\d+(?:\.\d+)?/gi, '#')}`;
}
/**
 * This round's faults against the last round's (pure) -> { fresh: [{ line, how: 'new'|'changed', was? }],
 * unchanged: [lines], footer: { shown: [lines], hidden: n, keys: [new footer keys] } }.
 * Unchanged = the same line in the last round; changed = the same fault with other numbers; the site footer's lines are
 * shown once per site (footerSeen = the keys shown already on this site).
 */
export function roundDiff(prevLines, curLines, { footerSeen = new Set() } = {}) {
  const prev = new Map(); for (const l of (prevLines ?? []).map(strip)) prev.set(l, (prev.get(l) ?? 0) + 1);
  const prevKeys = new Map(); for (const l of (prevLines ?? []).map(strip)) if (!prevKeys.has(faultKey(l))) prevKeys.set(faultKey(l), l);
  const fresh = []; const unchanged = []; const footer = { shown: [], hidden: 0, keys: [] }; const seen = new Set(footerSeen);
  for (const l of (curLines ?? []).map(strip)) {
    if (FOOTER.test(l)) { const k = faultKey(l); if (seen.has(k)) footer.hidden += 1; else { seen.add(k); footer.keys.push(k); footer.shown.push(l); } continue; }
    if (prev.get(l)) { prev.set(l, prev.get(l) - 1); unchanged.push(l); continue; }
    const was = prevKeys.get(faultKey(l));
    fresh.push(was ? { line: l, how: 'changed', was } : { line: l, how: 'new' });
  }
  return { fresh, unchanged, footer };
}
/** The look round's print for the AI (pure): new / changed faults in full, blocking ones first; the unchanged ones as
 *  one count line; the footer once per site. -> { lines, footerKeys } */
export function lookPrint(prevLines, faults, { footerSeen = new Set(), version, hasPrev = (prevLines ?? []).length > 0, autopilot = null, blocking = G.blockingFault } = {}) {
  const d = roundDiff(prevLines, faults, { footerSeen });
  const blk = (l) => !!blocking?.(l, { version });
  const fresh = [...d.fresh].sort((a, b) => Number(blk(b.line)) - Number(blk(a.line)));
  const out = [];
  if (hasPrev) out.push(`  ${faults.length} fault(s): ${d.fresh.filter((x) => x.how === 'new').length} new, ${d.fresh.filter((x) => x.how === 'changed').length} changed, ${d.unchanged.length} unchanged since the last round (every line is in the rounds note)`);
  for (const x of fresh) out.push(`  FAULT${x.how === 'changed' ? ' (changed)' : hasPrev ? ' (new)' : ''} ${x.line}`);
  if (d.unchanged.length) out.push(`  ${d.unchanged.length} unchanged fault(s) not repeated here (${d.unchanged.filter(blk).length} blocking; the full list: the rounds note)`);
  for (const l of d.footer.shown) out.push(`  FAULT (site footer, shown once per site) ${l}`);
  if (d.footer.hidden) out.push(`  ${d.footer.hidden} site footer fault(s) not repeated (site end work: squarespace/build-footer.mjs)`);
  if (autopilot) out.push(`  ${autopilot}`);
  return { lines: out, footerKeys: d.footer.keys };
}
const FOOTER_SEEN = path.join(AF_DIR, 'footer-seen.json');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, j) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `${JSON.stringify(j, null, 1)}\n`); };
/** The print for lookRound (grid-design.mjs): lookPrint + the site's footer-seen record (data/auto-fix/footer-seen.json). */
export function lookPrintFor(client, page, prevLines, faults, { version, blocking } = {}) {
  const seen = readJson(FOOTER_SEEN, {});
  const hint = autopilotDefault() && faults.length ? `NEXT (the default, 20 Dec 2026): node scripts/auto-fix.mjs autopilot ${client} ${page} fixes the plain number faults with no AI; then fix only what it leaves (AUTO_FIX=0 = the old way)` : null;
  const r = lookPrint(prevLines, faults, { footerSeen: new Set(seen[client] ?? []), version, autopilot: hint, blocking });
  if (r.footerKeys.length) { seen[client] = [...(seen[client] ?? []), ...r.footerKeys]; try { writeJson(FOOTER_SEEN, seen); } catch { /* the print still works */ } }
  return r.lines;
}
/** Is the autopilot the default? (only after the practice proof: AUTOPILOT_PROVEN below; AUTO_FIX=0 = the old way) */
export const AUTOPILOT_PROVEN = false;
export const autopilotDefault = () => AUTOPILOT_PROVEN && process.env.AUTO_FIX !== '0';

// ---------------------------------------------------------------------------------------------------------------
// 5. THE PASS: per kind apply -> check -> keep / undo (the check is injected: tests use a fake one)
// ---------------------------------------------------------------------------------------------------------------
/** The order the kinds are tried in (fit first: it blocks; rows last: gap fixes change the heights). */
export const FIX_ORDER = ['FIT', 'GAP', 'PLACE', 'ALIGN', 'SIZE', 'LINE BREAKS', 'BUTTON GAP', 'ROWS'];
const groupOf = (fix) => (['SECTION HEIGHT', 'SPACE BELOW', 'PHONE SPACE'].includes(fix) ? 'ROWS' : fix);
/** The faults of one group to try now (pure): ROWS takes one line per section and device (space below first). */
export function groupFaults(parsed, group) {
  const g = parsed.filter((f) => f.fix && f.dev && groupOf(f.fix) === group);
  if (group !== 'ROWS') return g;
  const pick = new Map(); const rank = { 'SPACE BELOW': 0, 'SECTION HEIGHT': 1, 'PHONE SPACE': 2 };
  for (const f of g) { const k = `${f.section}.${f.dev}`; if (!pick.has(k) || rank[f.fix] < rank[pick.get(k).fix]) pick.set(k, f); }
  return [...pick.values()];
}

/**
 * One auto-fix pass (state in, state out; the check and the file writes are injected).
 *  io = { read(): html, write(html), check(html): Promise<fault lines>, logEdits(entries), log(text) }
 *  start = the fault lines of the page as it is now. -> { faults, kept: [...], rejected: [...], checks, byKind }
 */
export async function autoFixPass(io, start, { version, maxChecks = 14, log = () => {} } = {}) {
  let faults = start; let score = scoreOf(faults, { version }); let checks = 0;
  const kept = []; const rejected = []; const byKind = {};
  const bump = (k, f, n = 1) => { (byKind[k] ??= { tried: 0, fixed: 0, skipped: 0 })[f] += n; };
  for (const group of FIX_ORDER) {
    const steps = stepsOf(faults);
    const todo = groupFaults(faults.map(parseFault), group); if (!todo.length) continue;
    // a batch that does not make it better is split in halves (while trial checks are left)
    const queue = [todo];
    let first = true;
    while (queue.length && checks < maxChecks) {
      const batch = queue.shift(); const html = io.read();
      const a = applyBatch(html, batch, steps);
      if (first) for (const x of a.skipped) bump(x.f.kind, 'skipped');
      first = false;
      if (!a.done.length || a.html === html) continue;
      io.write(a.html); checks += 1;
      let after; try { after = await io.check(a.html); } catch (e) { io.write(html); log(`  check failed (${e.message.split('\n')[0]}): undone`); rejected.push({ group, n: a.done.length, why: 'the check failed' }); break; }
      const s2 = scoreOf(after, { version });
      for (const x of a.done) bump(x.f.kind, 'tried');
      if (betterThan(s2, score)) {
        const before = faults;
        const cnt = (ls) => { const o = {}; for (const l of ls) { const k = G.faultKind(l); o[k] = (o[k] ?? 0) + 1; } return o; };
        const b0 = cnt(before.filter((l) => !FOOTER.test(strip(l)))); const b1 = cnt(after.filter((l) => !FOOTER.test(strip(l))));
        for (const k of new Set(a.done.map((x) => x.f.kind))) bump(k, 'fixed', Math.max(0, (b0[k] ?? 0) - (b1[k] ?? 0)));
        io.logEdits(a.log);
        kept.push({ group, n: a.done.length, edits: a.log.length, notes: a.done.map((x) => x.note), before: score, after: s2 });
        log(`  KEPT ${group}: ${a.done.length} fault(s) edited (${a.log.length} edit(s)); blocking ${score.blocking} -> ${s2.blocking}, faults ${score.total} -> ${s2.total}`);
        faults = after; score = s2;
        // (the places moved: the next kinds are read again from the new faults; one more go at this kind next pass)
        break;
      }
      io.write(html);
      log(`  undone ${group} (${a.done.length} fault(s)): blocking ${score.blocking} -> ${s2.blocking}, faults ${score.total} -> ${s2.total}`);
      rejected.push({ group, n: a.done.length, before: score, after: s2 });
      if (batch.length > 1) { const h = Math.ceil(batch.length / 2); queue.push(batch.slice(0, h), batch.slice(h)); }
    }
  }
  return { faults, score, kept, rejected, checks, byKind };
}

// ---------------------------------------------------------------------------------------------------------------
// 6. FILES, CHECK, RECORDS, AUTOPILOT, CARD
// ---------------------------------------------------------------------------------------------------------------
const clientDir = (client) => path.join(ROOT, 'data', 'clients', client);
function newestRound(client, page) {
  const rf = G.roundsFile(client, page); const rounds = fs.existsSync(rf) ? G.parseRounds(fs.readFileSync(rf, 'utf8')) : [];
  return { rounds, last: rounds[rounds.length - 1] ?? null, prev: rounds[rounds.length - 2] ?? null };
}
async function realCheck(client, page) {
  const G = await import('./grid-design.mjs');
  const r = await G.look(client, page, { round: 'autofix', record: false, log: () => {} }); // a trial: no round written
  return r.faults;
}
function fileIo(client, page, log) {
  const file = G.gridFile(client, page);
  return {
    read: () => fs.readFileSync(file, 'utf8'),
    write: (h) => fs.writeFileSync(file, h),
    check: () => realCheck(client, page),
    logEdits: (entries) => { const lf = G.editLogFile(client, page); fs.mkdirSync(path.dirname(lf), { recursive: true }); for (const e of entries) fs.appendFileSync(lf, `${JSON.stringify({ at: new Date().toISOString(), by: 'auto-fix', ...e })}\n`); },
    log,
  };
}
function record(run) {
  fs.mkdirSync(AF_DIR, { recursive: true });
  fs.appendFileSync(path.join(AF_DIR, 'runs.jsonl'), `${JSON.stringify(run)}\n`);
  const kf = path.join(AF_DIR, 'kinds.json'); const k = readJson(kf, { note: 'per fault kind: tried / fixed by the auto-fix, left for the AI (scripts/auto-fix.mjs; the next script rules come from the big "leftToAI" kinds)', kinds: {} });
  for (const [kind, v] of Object.entries(run.byKind ?? {})) { const o = (k.kinds[kind] ??= { tried: 0, fixed: 0, skipped: 0, leftToAI: 0 }); o.tried += v.tried; o.fixed += v.fixed; o.skipped += v.skipped; }
  for (const [kind, n] of Object.entries(run.left ?? {})) (k.kinds[kind] ??= { tried: 0, fixed: 0, skipped: 0, leftToAI: 0 }).leftToAI += n;
  writeJson(kf, k);
}
const leftByKind = (faults) => { const o = {}; for (const l of faults.map(strip).filter((x) => !FOOTER.test(x))) { const k = G.faultKind(l); o[k] = (o[k] ?? 0) + 1; } return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1])); };

async function guard(client, page) {
  await loadGrid();
  const { assertNotOwnerManaged } = await import('../squarespace/hard-rules.mjs'); assertNotOwnerManaged(client, page);
  const { assertNoOpenQuestion } = await import('../squarespace/stop-tell.mjs'); assertNoOpenQuestion(client, page);
  const { kitRefusal } = await import('./site-kit.mjs'); const why = kitRefusal(client, page); if (why) throw new Error(why);
  if (!fs.existsSync(G.gridFile(client, page))) throw new Error(`no grid page ${path.relative(ROOT, G.gridFile(client, page))} (grid-design.mjs start first)`);
}
/** The faults of the page as it is now: the newest round when it is of this page and shell, else one trial check. */
async function startFaults(client, page, io, log) {
  const { last } = newestRound(client, page); const G = await import('./grid-design.mjs');
  if (last && last.hash === G.pageHash(io.read()) && (!last.shell || last.shell === G.shellNow(client).hash)) { log(`  start: round ${last.n} (${last.faults} fault(s); the page is unchanged since)`); return G.roundFaultLines(last); }
  log('  start: the page changed after the last round: one trial check'); return io.check(io.read());
}

/** One pass on a real page (CLI fix). */
export async function fixPage(client, page, { log = console.log, maxChecks = 14 } = {}) {
  await guard(client, page); const { judgeVersion } = await import('../squarespace/check-version.mjs'); const version = judgeVersion(client);
  const io = fileIo(client, page, log); const file = G.gridFile(client, page); const t0 = Date.now();
  const backup = `${file}.before-auto-fix-${Date.now()}.bak`; fs.copyFileSync(file, backup); log(`  backup: ${path.relative(ROOT, backup)}`);
  const start = await startFaults(client, page, io, log); const s0 = scoreOf(start, { version });
  const r = await autoFixPass(io, start, { version, maxChecks, log });
  const run = { at: new Date().toISOString(), client, page, mode: 'fix', before: s0, after: r.score, checks: r.checks, seconds: Math.round((Date.now() - t0) / 1000), kept: r.kept, rejected: r.rejected, byKind: r.byKind, left: leftByKind(r.faults), backup: path.relative(ROOT, backup) };
  record(run); return { ...run, faults: r.faults };
}

/** AUTOPILOT: fix passes while the faults go down (max `passes`), then ONE recorded look round with a note of what it
 *  did, and one short report. No AI. */
export async function autopilot(client, page, { log = console.log, passes = 3, maxChecks = 14 } = {}) {
  await guard(client, page); const { judgeVersion } = await import('../squarespace/check-version.mjs'); const version = judgeVersion(client);
  const io = fileIo(client, page, () => {}); const file = G.gridFile(client, page); const t0 = Date.now();
  const backup = `${file}.before-auto-fix-${Date.now()}.bak`; fs.copyFileSync(file, backup);
  let faults = await startFaults(client, page, io, () => {}); const s0 = scoreOf(faults, { version });
  const all = { kept: [], rejected: [], checks: 0, byKind: {} }; let n = 0;
  for (; n < passes; n += 1) {
    const r = await autoFixPass(io, faults, { version, maxChecks, log: () => {} });
    all.kept.push(...r.kept); all.rejected.push(...r.rejected); all.checks += r.checks;
    for (const [k, v] of Object.entries(r.byKind)) { const o = (all.byKind[k] ??= { tried: 0, fixed: 0, skipped: 0 }); o.tried += v.tried; o.fixed += v.fixed; o.skipped += v.skipped; }
    faults = r.faults; if (!r.kept.length) { n += 1; break; }
  }
  const s1 = scoreOf(faults, { version });
  let round = null;
  if (all.kept.length) {
    // ONE recorded look round of the page as the autopilot left it (the rounds note + pictures, as a hand round)
    const { last } = newestRound(client, page); round = (last?.n ?? 0) + 1; const G = await import('./grid-design.mjs');
    const fixedTxt = Object.entries(all.byKind).filter(([, v]) => v.fixed).map(([k, v]) => `${v.fixed} ${k}`).join(', ') || 'none counted';
    const r = await G.look(client, page, { round, note: `autopilot (scripts/auto-fix.mjs, no AI): ${all.kept.reduce((a, k) => a + k.edits, 0)} grid edit(s) kept in ${all.kept.length} batch(es), ${all.rejected.length} undone; fixed: ${fixedTxt}`, log: () => {} });
    faults = r.faults;
  } else fs.rmSync(backup, { force: true });
  const s2 = scoreOf(faults, { version }); const left = leftByKind(faults);
  const run = { at: new Date().toISOString(), client, page, mode: 'autopilot', passes: n, before: s0, after: s2, trialAfter: s1, checks: all.checks, seconds: Math.round((Date.now() - t0) / 1000), round, kept: all.kept, rejected: all.rejected, byKind: all.byKind, left, backup: all.kept.length ? path.relative(ROOT, backup) : null };
  record(run);
  const report = [
    `AUTOPILOT ${client} ${page}: ${s0.total} fault(s) (${s0.blocking} blocking) -> ${s2.total} (${s2.blocking} blocking) in ${run.seconds}s, ${all.checks} trial check(s), ${n} pass(es), no AI`,
    `  kept: ${all.kept.length ? all.kept.map((k) => `${k.group} ${k.n}`).join(', ') : 'nothing (no change made the faults go down)'}; undone: ${all.rejected.length}`,
    `  fixed by kind: ${Object.entries(all.byKind).filter(([, v]) => v.fixed).map(([k, v]) => `${k} ${v.fixed}`).join(', ') || 'none'}`,
    `  left for the AI: ${Object.entries(left).slice(0, 10).map(([k, v]) => `${v} ${k}`).join(', ') || 'nothing'}`,
    round ? `  recorded: look round ${round} (${path.relative(ROOT, G.roundsFile(client, page))}); backup ${run.backup}` : '  nothing changed, no round written',
    `  card: node scripts/auto-fix.mjs card ${client} ${page}`,
  ];
  for (const l of report) log(l);
  return { ...run, faults, report };
}

/** THE PAGE CARD (pure text): what is done, what is open, the newest new / changed faults, the last round. */
export function cardText({ client, page, rounds, progressTail = [], runs = [], version, footerSeen = new Set() }) {
  const last = rounds[rounds.length - 1]; const prev = rounds[rounds.length - 2];
  const lines = last ? G.roundFaultLines(last) : []; const sc = scoreOf(lines, { version });
  const d = roundDiff(prev ? G.roundFaultLines(prev) : [], lines, { footerSeen });
  const bk = {}; for (const l of lines.map(strip)) { const k = G.blockingFault(l, { version }); if (k) bk[k] = (bk[k] ?? 0) + 1; }
  const out = [`# Page card: ${page} (client ${client})`, `Written ${new Date().toISOString().slice(0, 16)} by scripts/auto-fix.mjs card. Read THIS file first; the full lists stay in design/grid-rounds/${page}-rounds.md.`, ''];
  out.push('## Last round', last ? `Round ${last.n} (${last.at}): ${last.faults} fault(s), ${sc.blocking} blocking; page ${last.hash}. Note: ${String(last.note).split('\n')[0].slice(0, 200)}` : 'No look round yet.', `Rounds so far: ${rounds.length}.`, '');
  out.push('## Done');
  if (runs.length) for (const r of runs.slice(-3)) out.push(`- ${r.at.slice(0, 16)} ${r.mode}: ${r.before.total} -> ${r.after.total} fault(s) (${r.before.blocking} -> ${r.after.blocking} blocking), ${r.kept?.length ?? 0} batch(es) kept`);
  for (const l of progressTail) out.push(`- ${l}`);
  if (!runs.length && !progressTail.length) out.push('- (no record yet)');
  out.push('', '## Open');
  out.push(Object.keys(bk).length ? `Blocking: ${Object.entries(bk).map(([k, v]) => `${v} ${k}`).join(', ')}` : 'Blocking: none.');
  out.push(`Notes by kind: ${Object.entries(leftByKind(lines)).slice(0, 12).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}`, '');
  out.push(`## New or changed in round ${last?.n ?? '-'} (${d.fresh.length}; ${d.unchanged.length} unchanged not repeated${d.footer.hidden + d.footer.shown.length ? `; ${d.footer.hidden + d.footer.shown.length} site footer line(s) = site end work` : ''})`);
  for (const x of d.fresh.slice(0, 60)) out.push(`- ${x.how === 'changed' ? '(changed) ' : ''}${x.line}`);
  if (d.fresh.length > 60) out.push(`- ... ${d.fresh.length - 60} more in the rounds note`);
  out.push('', '## Next', autopilotDefault() ? `node scripts/auto-fix.mjs autopilot ${client} ${page} first (no AI), then fix only what it leaves; look again with --round ${(last?.n ?? 0) + 1}.` : `Fix the faults above, then node scripts/grid-design.mjs look ${client} ${page} --round ${(last?.n ?? 0) + 1} --note "...".`);
  return `${out.join('\n')}\n`;
}
export async function card(client, page) {
  await loadGrid();
  const { rounds } = newestRound(client, page); const { judgeVersion } = await import('../squarespace/check-version.mjs');
  const pf = path.join(clientDir(client), 'pages', 'finish', `${page}-progress.md`);
  const progressTail = fs.existsSync(pf) ? fs.readFileSync(pf, 'utf8').split('\n').filter((l) => /^- /.test(l)).slice(-5).map((l) => l.replace(/^- /, '').slice(0, 220)) : [];
  const runs = fs.existsSync(path.join(AF_DIR, 'runs.jsonl')) ? fs.readFileSync(path.join(AF_DIR, 'runs.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((r) => r && r.client === client && r.page === page) : [];
  const text = cardText({ client, page, rounds, progressTail, runs, version: judgeVersion(client) });
  const out = path.join(clientDir(client), 'pages', 'finish', `${page}-card.md`); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, text);
  return out;
}

/** OFFLINE REPLAY over real rounds records (no browser): per round, the fault lines the auto-fix would edit with no AI
 *  (a known kind at 1440 / 390 whose block is found and whose number gives a whole grid step, planned on the page as it
 *  is now: an estimate) vs left for the AI, and the lines the new / changed filter takes out of what the AI reads. */
export function replayStats(clients) {
  const t = { rounds: 0, lines: 0, footer: 0, known: 0, clear: 0, planned: 0, printed: 0, unchanged: 0, byKind: {}, perRound: [] };
  for (const client of clients) {
    const dir = path.join(clientDir(client), 'design', 'grid-rounds'); if (!fs.existsSync(dir)) continue;
    const seen = new Set();
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('-rounds.md'))) {
      const page = f.replace(/-rounds\.md$/, ''); const gf = G.gridFile(client, page); const html = fs.existsSync(gf) ? fs.readFileSync(gf, 'utf8') : null;
      const rounds = G.parseRounds(fs.readFileSync(path.join(dir, f), 'utf8')); let grid = null; try { grid = html ? gridWithBodies(html) : null; } catch { grid = null; }
      rounds.forEach((r, i) => {
        const lines = G.roundFaultLines(r).map(strip); t.rounds += 1; t.lines += lines.length;
        const d = roundDiff(i ? G.roundFaultLines(rounds[i - 1]) : [], lines, { footerSeen: seen }); for (const k of d.footer.keys) seen.add(k);
        t.printed += d.fresh.length + d.footer.shown.length; t.unchanged += d.unchanged.length + d.footer.hidden;
        const steps = stepsOf(lines); let c = 0;
        for (const l of lines) {
          const p = parseFault(l); const o = (t.byKind[p.footer ? 'FOOTER' : p.kind] ??= { lines: 0, known: 0, planned: 0 }); o.lines += 1;
          if (p.footer) { t.footer += 1; continue; }
          if (!p.fix || !p.dev) continue; t.known += 1; o.known += 1; if (clearNumber(p, steps)) { t.clear += 1; o.clear = (o.clear ?? 0) + 1; c += 1; }
          if (grid && html) { try { const pl = planFix(p, html, steps, grid); if (!pl.why) { t.planned += 1; o.planned += 1; } } catch { /* not plannable */ } }
        }
        t.perRound.push({ client, page, n: r.n, lines: lines.length, clear: c, printed: d.fresh.length + d.footer.shown.length });
      });
    }
  }
  return t;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const pos = args.filter((a, i) => !a.startsWith('--') && !['--passes', '--checks'].includes(args[i - 1]));
  const [cmd, client, page] = pos;
  const pct = (a, b) => `${b ? Math.round((1000 * a) / b) / 10 : 0}%`;
  // (no top-level await here: the look round imports this file, and a module still in its top-level await never
  // finishes loading = "unsettled top-level await"; the CLI runs in a function)
  (async () => { await loadGrid();
  try {
    if (cmd === 'replay') {
      const clients = pos.slice(1).length ? pos.slice(1) : fs.readdirSync(path.join(ROOT, 'data', 'clients')).filter((c) => fs.existsSync(path.join(ROOT, 'data', 'clients', c, 'design', 'grid-rounds')));
      const t = replayStats(clients); const own = t.lines - t.footer;
      console.log(`OFFLINE REPLAY (${clients.join(', ')}): ${t.rounds} rounds, ${t.lines} fault lines (${t.footer} site footer lines)`);
      console.log(`  a known number kind at 1440 / 390: ${t.known} of ${own} page lines (${pct(t.known, own)}); with a block found and a whole grid step on the page as it is now: ${t.planned} (${pct(t.planned, own)})`);
      console.log(`  with a clear number (at least one whole grid step) = handled with no AI: ${t.clear} (${pct(t.clear, own)}); left for the AI: ${own - t.clear} (${pct(own - t.clear, own)})`);
      const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
      console.log(`  per round (median): ${med(t.perRound.map((x) => x.lines))} fault lines, ${med(t.perRound.map((x) => x.clear))} handled with no AI, ${med(t.perRound.map((x) => x.printed))} printed by the new / changed filter`);
      console.log(`  the new / changed filter: the AI reads ${t.printed} of ${t.lines} lines (${pct(t.lines - t.printed, t.lines)} fewer; ${t.unchanged} unchanged or repeated footer lines become count lines)`);
      for (const [k, v] of Object.entries(t.byKind).sort((a, b) => b[1].lines - a[1].lines).slice(0, 25)) console.log(`  ${String(v.lines).padStart(6)} ${k}: known ${v.known}, clear number ${v.clear ?? 0}, planned now ${v.planned}`);
      process.exit(0);
    }
    if (!cmd || !client || !page) { console.log('usage: node scripts/auto-fix.mjs plan|fix|autopilot|card <id> <page>  |  replay [<id> ...]'); process.exit(2); }
    if (cmd === 'plan') {
      const { last } = newestRound(client, page); if (!last) throw new Error('no look round yet');
      const html = fs.readFileSync(G.gridFile(client, page), 'utf8'); const lines = G.roundFaultLines(last); const steps = stepsOf(lines); let n = 0; const left = {};
      console.log(`round ${last.n}: ${lines.length} fault(s)${last.hash !== G.pageHash(html) ? ' (the page changed since: the numbers may be old)' : ''}; steps ${JSON.stringify(steps)}`);
      for (const l of lines) { const f = parseFault(l); if (!f.fix || !f.dev || f.footer) { const k = f.footer ? 'site footer' : f.kind; left[k] = (left[k] ?? 0) + 1; continue; } const p = planFix(f, html, steps); if (p.why) { console.log(`  skip ${f.fix}: ${p.why} | ${f.line.slice(0, 110)}`); left[f.kind] = (left[f.kind] ?? 0) + 1; } else { n += 1; console.log(`  ${f.fix}: ${p.note} | ${f.line.slice(0, 110)}`); } }
      console.log(`planned ${n}; left for the AI: ${Object.entries(left).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`).join(', ')}`);
    } else if (cmd === 'fix') {
      const r = await fixPage(client, page, { maxChecks: +opt('--checks', 14) });
      console.log(`auto-fix ${client} ${page}: ${r.before.total} -> ${r.after.total} fault(s), blocking ${r.before.blocking} -> ${r.after.blocking}, ${r.checks} check(s), ${r.seconds}s (no round written: look again to record it)`);
    } else if (cmd === 'autopilot') {
      const r = await autopilot(client, page, { passes: +opt('--passes', 3), maxChecks: +opt('--checks', 14) }); process.exitCode = r.after.blocking ? 1 : 0;
    } else if (cmd === 'card') console.log(`card: ${path.relative(ROOT, await card(client, page))}`);
    else { console.log(`unknown command ${cmd}`); process.exit(2); }
  } catch (e) { console.log(`refused: ${e.message}`); process.exit(1); }
  })();
}
