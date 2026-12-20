// LOOK-ROUND EDITS BY COMMAND (owner 9 Dec 2026, item 6: "proper commands for look-round edits, so drawing edits work
// the same on every site"): a block of the grid page (design/grid-<page>.html) is moved, sized, placed or widened, or a
// section's row count set, by command instead of by hand; every edit is LOGGED (design/grid-rounds/<page>-edits.jsonl)
// so a fresh start can REPLAY them (the Stacy chat, 9 Dec 2026: a new start lost 5 hand edits).
//   node scripts/grid-design.mjs edit <id> <page> "<block>" move  d|m <columns> <rows>      (+ right / down, - left / up)
//   node scripts/grid-design.mjs edit <id> <page> "<block>" size  d|m <columns> <rows>      (its right / bottom edge)
//   node scripts/grid-design.mjs edit <id> <page> "<block>" place d|m <c1> <c2> <r1> <r2>  (grid lines, as the list)
//   node scripts/grid-design.mjs edit <id> <page> "<block>" widen d|m <columns> [right|left|both]   (a button: more room)
//   node scripts/grid-design.mjs rows <id> <page> <section> d|m <rows>                     (the section's row count)
//   node scripts/grid-design.mjs replay <id> <page>          (after a fresh start: the logged edits again, in order)
//   node scripts/grid-design.mjs part <id> <new part> --from <part> --var <setting> --value <value>   ONE kit code part
//        with a setting ({{n}}) made from an existing one (e.g. the step circles: mh-step from mh-step-1, value 1)
// "<block>" = "s3 b5" (section 3, its 5th block in the grid page), "s3 Book a free" (words of a block in section 3) or
// "Book a free" (words of exactly one block on the page). d = desktop, m = phone. Places are grid lines [c1, c2, r1, r2]
// (lines 1-27 desktop, 1-11 phone; rows from 1). Pure functions + the CLI part in grid-design.mjs; tests:
// test/grid-edit.test.js.

const FE = /<div class="fluid-engine[^"]*\bfe"\s+style="([^"]*)">/g;
const BLOCK = /<div class="fe-block b[^"]*"[^>]*>/g;
// grid LINES: desktop 1-27 (26 columns; a full-width band ends at line 27), phone 1-11 (10 columns). 15 Dec 2026: d was
// 26, so a full-width picture band (1/27) could not be moved or placed.
const MAXC = { d: 27, m: 11 };

/** The words of a piece of grid page markup (pure): no comments, no tags, no style / script text. */
export const wordsOf = (html) => String(html ?? '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
/** "r1/c1/r2/c2" -> [c1, c2, r1, r2] (pure). */
const placeOf = (s) => { const n = String(s ?? '').split('/').map((x) => Number(x.trim())); return n.length === 4 && n.every(Number.isFinite) ? [n[1], n[3], n[0], n[2]] : null; };
const areaOf = ([c1, c2, r1, r2]) => `${r1}/${c1}/${r2}/${c2}`;

/** The grid page's sections and blocks (pure): [{ at, rows: { d, m }, blocks: [{ at, tag, d, m, words }] }]. */
export function readGrid(html) {
  const fes = [...String(html).matchAll(FE)].map((m) => ({ at: m.index, tag: m[0], style: m[1] }));
  return fes.map((fe, i) => {
    // (a section ends at its </section>: the last block's words never run into the next section or the footer)
    const close = html.indexOf('</section>', fe.at); const end = Math.min(fes[i + 1]?.at ?? html.length, close >= 0 ? close : html.length); const body = html.slice(fe.at, end);
    const rows = { d: Number(/--rd:\s*(\d+)/.exec(fe.style)?.[1] ?? NaN), m: Number(/--rm:\s*(\d+)/.exec(fe.style)?.[1] ?? NaN) };
    const tags = [...body.matchAll(BLOCK)].map((m) => ({ at: fe.at + m.index, tag: m[0] }));
    const blocks = tags.map((t, j) => {
      const style = /\sstyle="([^"]*)"/.exec(t.tag)?.[1] ?? '';
      return { at: t.at, tag: t.tag, d: placeOf(/--d:\s*([^;"]+)/.exec(style)?.[1]), m: placeOf(/--m:\s*([^;"]+)/.exec(style)?.[1]), words: wordsOf(html.slice(t.at + t.tag.length, tags[j + 1]?.at ?? end)) };
    });
    return { at: fe.at, tag: fe.tag, rows, blocks };
  });
}

/** The block a reference names (pure) -> { s, b, block } or throws with the choices. */
export function findBlock(grid, ref) {
  const r = String(ref ?? '').trim();
  const idx = /^s(\d+)\s+b(\d+)$/i.exec(r);
  if (idx) { const s = +idx[1] - 1; const b = +idx[2] - 1; const block = grid[s]?.blocks[b]; if (!block) throw new Error(`no block "${r}" (section ${s + 1} has ${grid[s]?.blocks.length ?? 0} block(s))`); return { s, b, block }; }
  const sm = /^s(\d+)\s+(.+)$/i.exec(r); const secs = sm ? [+sm[1] - 1] : grid.map((_, i) => i); const w = (sm ? sm[2] : r).toLowerCase();
  const hits = secs.flatMap((s) => (grid[s]?.blocks ?? []).map((block, b) => ({ s, b, block })).filter((x) => x.block.words.toLowerCase().includes(w)));
  if (hits.length === 1) return hits[0];
  if (!hits.length) throw new Error(`no block with the words "${sm ? sm[2] : r}"${sm ? ` in section ${sm[1]}` : ''}`);
  throw new Error(`${hits.length} blocks have the words "${w}": ${hits.map((x) => `s${x.s + 1} b${x.b + 1} "${x.block.words.slice(0, 30)}"`).join(', ')} (name one: "s<n> b<n>")`);
}

/** A block's new place for one edit (pure). p = [c1, c2, r1, r2]; -> the new place or throws why not. */
export function editPlace(p, cmd, args, dev) {
  if (!p) throw new Error(`the block has no ${dev === 'm' ? 'phone' : 'desktop'} place`);
  const n = args.map(Number); let q;
  if (cmd === 'move') q = [p[0] + n[0], p[1] + n[0], p[2] + (n[1] || 0), p[3] + (n[1] || 0)];
  else if (cmd === 'size') q = [p[0], p[1] + n[0], p[2], p[3] + (n[1] || 0)];
  else if (cmd === 'place') q = n.slice(0, 4);
  else if (cmd === 'widen') { const side = args[1] ?? 'right'; q = [p[0] - (side === 'left' || side === 'both' ? n[0] : 0), p[1] + (side === 'right' || side === 'both' ? n[0] : 0), p[2], p[3]]; }
  else throw new Error(`unknown edit "${cmd}" (move, size, place, widen)`);
  if (q.some((x) => !Number.isInteger(x))) throw new Error(`whole grid lines only (${q.join(', ')})`);
  if (q[0] < 1 || q[1] > MAXC[dev] || q[0] >= q[1]) throw new Error(`columns ${q[0]}-${q[1]} are outside 1-${MAXC[dev]} (${dev === 'm' ? 'phone' : 'desktop'}) or empty`);
  if (q[2] < 1 || q[2] >= q[3]) throw new Error(`rows ${q[2]}-${q[3]} start before row 1 or are empty`);
  return q;
}

const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pairOf = (v) => (Array.isArray(v) ? [v[0], v[1]] : typeof v === 'number' ? [v, v] : null);
/** A block tag's data-design / data-mdesign (pure) -> {} when it has none. */
export function designOf(tag, dev) {
  const m = new RegExp(`\\sdata-${dev === 'm' ? 'm' : ''}design="([^"]*)"`).exec(tag); if (!m) return {};
  try { return JSON.parse(unesc(m[1])); } catch { throw new Error(`the block's data-${dev === 'm' ? 'm' : ''}design is not JSON`); }
}
function withDesign(tag, dev, d) {
  const attr = `data-${dev === 'm' ? 'm' : ''}design`; const rx = new RegExp(`\\s${attr}="[^"]*"`);
  const v = Object.keys(d).length ? ` ${attr}="${escAttr(JSON.stringify(d))}"` : '';
  return rx.test(tag) ? tag.replace(rx, v) : tag.replace(/\sstyle="/, `${v} style="`);
}
function withVars(tag, vars) { // vars = { '--dsx': '0.9' | null }
  return tag.replace(/\sstyle="([^"]*)"/, (m, st) => {
    let parts = st.split(';').map((x) => x.trim()).filter(Boolean);
    for (const [k, v] of Object.entries(vars)) { parts = parts.filter((p) => !p.startsWith(`${k}:`)); if (v != null) parts.push(`${k}:${v}`); }
    return ` style="${parts.join(';')}"`;
  });
}
/** SCALE EDIT (owner, Phase 4 item 16, 11 Dec 2026; Stacy: "card texts Scale 90 to 85 by hand"): a block's Scale in
 *  percent (Design > Scale), desktop (d) or phone (m), written where the list takes it (data-design / data-mdesign
 *  "scale") and drawn at once (--dsx / --dsy, --msx / --msy). args = [x] or [x, y] (1-1000). Desktop 100 = no Scale;
 *  a phone value equal to the desktop's = the phone follows the desktop. A text is never Scaled for the phone (Phase 2
 *  item 9): its phone Scale stays the desktop's (a desktop edit takes the phone along). Pure -> { html, before, after, ref, note }. */
export function editScale(html, ref, dev, args) {
  if (!['d', 'm'].includes(dev)) throw new Error('d (desktop) or m (phone)');
  const n = (args ?? []).slice(0, 2).map(Number); if (!n.length || args.length > 2) throw new Error('scale <x %> [<y %>]');
  if (n.length === 1) n.push(n[0]);
  if (!n.every((v) => Number.isFinite(v) && v >= 1 && v <= 1000)) throw new Error(`scale 1-1000 (%), got ${args.join(' ')}`);
  const grid = readGrid(html); const { s, b, block } = findBlock(grid, ref);
  const text = /class="fe-block b t\b/.test(block.tag);
  const dd = designOf(block.tag, 'd'); const md = designOf(block.tag, 'm');
  const dNow = pairOf(dd.scale) ?? [100, 100]; const mNow = pairOf(md.scale) ?? dNow;
  const want = n[0] === n[1] ? n[0] : [n[0], n[1]]; let note = null;
  let tag = block.tag;
  if (dev === 'm') {
    if (text && (n[0] !== dNow[0] || n[1] !== dNow[1])) throw new Error(`PHONE SCALE on a text: Squarespace has no phone text size, never Scale a text for the phone (Phase 2 item 9): widen its phone block as far as the grid allows and let it wrap (its desktop Scale is ${dNow.join(' x ')}%)`);
    const m2 = { ...md }; if (n[0] === dNow[0] && n[1] === dNow[1]) delete m2.scale; else m2.scale = want;
    tag = withVars(withDesign(tag, 'm', m2), { '--msx': m2.scale ? `${n[0] / 100}` : null, '--msy': m2.scale ? `${n[1] / 100}` : null });
  } else {
    const d2 = { ...dd }; if (n[0] === 100 && n[1] === 100) delete d2.scale; else d2.scale = want;
    tag = withVars(withDesign(tag, 'd', d2), { '--dsx': d2.scale ? `${n[0] / 100}` : null, '--dsy': d2.scale ? `${n[1] / 100}` : null });
    if (text && md.scale != null) { const m2 = { ...md }; delete m2.scale; tag = withVars(withDesign(tag, 'm', m2), { '--msx': null, '--msy': null }); note = 'its phone Scale follows the desktop (a text)'; }
  }
  return { html: html.slice(0, block.at) + tag + html.slice(block.at + block.tag.length), before: dev === 'm' ? mNow : dNow, after: n, ref: { section: s + 1, block: b + 1, words: block.words.slice(0, 60) }, note };
}

/** The grid's column lines in px from the page's left at one width (pure; the maths of layout-list.mjs gridBox):
 *  line 1 = the page edge, line 2 = the content's left, ..., the last line = the right page edge. geo = layout-list
 *  gridGeometry(foundation) ({ maxW, gutter }). -> { lines: [x of line 1, ...], col, gap, phone } */
export function gridLines(width, { phone = width < 768, maxW = 1500, gutter = 4, mgutter = 6, gap = 11 } = {}) {
  const cols = phone ? 8 : 24; const W = Number(width);
  const container = Math.min(maxW, W - (2 * W * (phone ? mgutter : gutter)) / 100);
  const col = (container - gap * (cols - 1)) / cols; const left = (W - container) / 2;
  const r = (v) => Math.round(v * 10) / 10;
  const lines = [0]; for (let k = 0; k <= cols; k += 1) lines.push(left + k * (col + gap)); // (line k = where column k starts)
  lines.push(W);
  return { lines: lines.map(r), col: r(col), gap, phone, cols };
}
/** "COLUMN X" (owner, Phase 4 item 16; Stacy s6: a button seam's column was guessed, 2 wrong rounds): which grid line a
 *  measured x (px from the page's left) is, for a block STARTING there (c1) and for one ENDING there (c2: a block ends
 *  one gap before its end line; the edge lines have no gap). Pure -> { x, width, inside: [k, k+1], start: {line, at},
 *  end: {line, at} }. */
export function columnAt(x, width, geo = {}) {
  const g = gridLines(width, geo); const L = g.lines; const X = Number(x);
  if (!Number.isFinite(X) || X < 0 || X > Number(width)) throw new Error(`x ${x} is outside the page (0-${width}px)`);
  const endAt = (k) => (k === 1 || k === L.length ? L[k - 1] : L[k - 1] - g.gap); // where a block ending at line k ends
  let inside = 1; for (let k = 1; k < L.length; k += 1) if (L[k - 1] <= X) inside = k;
  const near = (at) => { let best = 1; for (let k = 1; k <= L.length; k += 1) if (Math.abs(at(k) - X) < Math.abs(at(best) - X)) best = k; return best; };
  const s = near((k) => L[k - 1]); const e = Math.max(2, near(endAt));
  return { x: X, width: Number(width), ...g, inside: [inside, Math.min(inside + 1, L.length)], start: { line: s, at: L[s - 1] }, end: { line: e, at: Math.round(endAt(e) * 10) / 10 } };
}
/** The "column x" print (pure): one x, or (x = null) every line of the width. blocks = readGrid(...) of the grid page
 *  (optional): the blocks that start / end on the line found. -> lines of text */
export function columnPrint(x, width, geo = {}, grid = null) {
  const g = gridLines(width, geo); const dev = g.phone ? 'm' : 'd';
  const head = `${width}px (${g.phone ? 'phone' : 'desktop'}): ${g.cols} columns of ${g.col}px, gaps ${g.gap}px; lines 1-${g.lines.length} (1 and ${g.lines.length} = the page edges)`;
  if (x == null || x === '') return [head, ...g.lines.map((v, i) => `  line ${i + 1}: x ${v}px${i > 0 && i < g.lines.length - 1 ? ` (a block ending here ends at ${Math.round((v - (i === g.lines.length - 1 ? 0 : g.gap)) * 10) / 10}px)` : ''}`)];
  const c = columnAt(x, width, geo);
  const out = [head, `x ${c.x}px is inside column ${c.inside[0]}-${c.inside[1]} (line ${c.inside[0]} at ${c.lines[c.inside[0] - 1]}px, line ${c.inside[1]} at ${c.lines[c.inside[1] - 1]}px)`,
    `  a block STARTING at x ${c.x}: c1 = ${c.start.line} (starts at ${c.start.at}px, ${Math.round((c.start.at - c.x) * 10) / 10}px off)`,
    `  a block ENDING at x ${c.x}: c2 = ${c.end.line} (ends at ${c.end.at}px, ${Math.round((c.end.at - c.x) * 10) / 10}px off)`];
  for (const [si, sec] of (grid ?? []).entries()) for (const [bi, blk] of sec.blocks.entries()) {
    const p = blk[dev]; if (!p) continue;
    if (p[0] === c.start.line) out.push(`  s${si + 1} b${bi + 1} "${blk.words.slice(0, 40)}" starts on line ${p[0]}`);
    if (p[1] === c.end.line) out.push(`  s${si + 1} b${bi + 1} "${blk.words.slice(0, 40)}" ends on line ${p[1]}`);
  }
  return out;
}

/** One block edit on the grid page markup (pure) -> { html, before, after, ref } (ref = how a replay finds it again). */
export function editBlock(html, ref, cmd, dev, args) {
  if (cmd === 'scale') return editScale(html, ref, dev, args);
  if (!['d', 'm'].includes(dev)) throw new Error('d (desktop) or m (phone)');
  const grid = readGrid(html); const { s, b, block } = findBlock(grid, ref);
  const before = block[dev]; const after = editPlace(before, cmd, args, dev);
  const key = dev === 'm' ? '--m' : '--d';
  const tag = block.tag.replace(new RegExp(`${key}:\\s*[^;"]+`), `${key}:${areaOf(after)}`);
  return { html: html.slice(0, block.at) + tag + html.slice(block.at + block.tag.length), before, after, ref: { section: s + 1, block: b + 1, words: block.words.slice(0, 60) } };
}

/** A section's row count (pure) -> { html, before, after }. */
export function editRows(html, section, dev, rows) {
  if (!['d', 'm'].includes(dev)) throw new Error('d (desktop) or m (phone)');
  const grid = readGrid(html); const sec = grid[Number(section) - 1]; if (!sec) throw new Error(`no section ${section} (the page has ${grid.length})`);
  const n = Number(rows); if (!Number.isInteger(n) || n < 1) throw new Error('rows: a whole number from 1');
  const last = Math.max(1, ...sec.blocks.map((x) => (x[dev]?.[3] ?? 2) - 1));
  if (n < last) throw new Error(`section ${section} needs at least ${last} row(s) ${dev === 'm' ? 'on the phone' : 'on desktop'} (its last block ends there)`);
  const key = dev === 'm' ? '--rm' : '--rd'; const tag = sec.tag.replace(new RegExp(`${key}:\\s*\\d+`), `${key}:${n}`);
  return { html: html.slice(0, sec.at) + tag + html.slice(sec.at + sec.tag.length), before: sec.rows[dev], after: n };
}

/** The logged edits again (pure): each block found by its section and words (a fresh start renumbers blocks). ->
 *  { html, done: [notes], skipped: [notes] }. A relative edit (move / size / widen) is done again from the block's new
 *  place; place / rows set the same values. */
export function replayEdits(html, log) {
  let h = html; const done = []; const skipped = [];
  for (const e of log ?? []) {
    try {
      if (e.cmd === 'rows') { const r = editRows(h, e.section, e.dev, e.args[0]); h = r.html; done.push(`rows s${e.section} ${e.dev} ${r.before} -> ${r.after}`); continue; }
      const ref = e.ref?.words ? `s${e.ref.section} ${e.ref.words.slice(0, 40)}` : e.block;
      const r = editBlock(h, ref, e.cmd, e.dev, e.args); h = r.html; done.push(`${e.cmd} ${ref} ${e.dev} ${r.before.join(',')} -> ${r.after.join(',')}`);
    } catch (err) { skipped.push(`${e.cmd} ${e.block ?? `s${e.section}`} ${e.dev}: ${err.message}`); }
  }
  return { html: h, done, skipped };
}

/**
 * ONE PART WITH A SETTING (the Stacy chat, 9 Dec 2026: 4 copies mh-step-1..4 were refused, "the same style: ONE part with
 * vars", and a website chat may only edit its grid page): a new code part made from an existing one, its literal value
 * (the words between two tags, e.g. the "1" of <span>1</span>) turned into {{name}}; the old part's name in its comment
 * becomes the new name. Pure; throws when the value is not there. -> the new part's text
 */
export function partWithVar(text, value, name, { from = null, to = null } = {}) {
  const v = String(value ?? '').trim(); if (!v || !/^[a-z][\w-]*$/i.test(String(name))) throw new Error('a value and a setting name (letters, digits, - or _) are needed');
  const lit = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp(`>(\\s*)${lit(v)}(\\s*)<`, 'g');
  if (!new RegExp(rx.source).test(text)) throw new Error(`the part has no "${v}" between two tags`);
  let out = String(text).replace(rx, (m, a, b) => `>${a}{{${name}}}${b}<`);
  if (from && to) out = out.replace(new RegExp(`(["'])${lit(from)}\\1`, 'g'), `$1${to}$1`);
  return out;
}
