// FIT SHORT TEXTS ON LAPTOP WIDTHS (owner's videos, 14 Dec 2026, alexmorgan Home in the editor at a smaller window:
// "the label went onto two lines ... the fix: make just this block one or two boxes wider, nothing is next to it ...
// these things you should know yourself"). A SHORT text (a label, pill, card title, list line, number, e-mail) that is
// ONE line at 1440 must stay one line at 1000 and a word never breaks in the middle there (owner 15 Dec 2026: 1000 is
// the one safety width; before: 1024 and 900, words 768 and up). The fix is native: the block gets 1-3 more grid columns of FREE space (no other block there,
// inside its card when it sits on one; a centred text grows on both sides). Every widening is tried in the browser
// first (inline grid column on the real page) and only a widening that really fixes it is written, through
// layout-edit.mjs apply (backup -> save -> read back).
//
//   node squarespace/fit-short-texts.mjs <siteUrl> <urlId>            -> list + data/layout-edit/<host>/<urlId>/fit-short-texts.json
//   node squarespace/fit-short-texts.mjs <siteUrl> <urlId> --write    -> and saves the change list with layout-edit.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// owner 15 Dec 2026 (F2): "1440 = desktop, 390 = mobile. These are the real checks. 1000 is only a safety check" (was
// [1024, 900] and [1024, 900, 800, 768])
export const LAPTOP_WIDTHS = [1000];
export const WORD_WIDTHS = [1000];
export const SHORT_CHARS = 60;
export const LABEL_CHARS = 24; // a small label, pill or list line: one line at EVERY desktop width, also 1440
export const LABEL_PX = 22;    // ... when its letters are this size or smaller (a big heading may wrap as designed)
export const MAX_GROW = 3;
export const CONTENT = [2, 26]; // desktop grid lines of the content width (layout-edit.mjs)

/** Which paragraphs of a block must stay on one line (pure): els = [{ t, lines, px }] at 1440. A small one (px <=
 *  LABEL_PX) of up to LABEL_CHARS letters always; one of up to SHORT_CHARS letters when it is one line at 1440. */
export function oneLineParts(els = []) {
  return els.map((e, i) => ((e.t.length <= LABEL_CHARS && (e.px ?? 0) <= LABEL_PX) || (e.t.length <= SHORT_CHARS && e.lines === 1) ? i : -1)).filter((i) => i >= 0);
}

/** Words that break in the middle (pure): a word split at its own hyphen is fine. */
export const realBreaks = (words = []) => words.filter((w) => !/-/.test(w));

/**
 * The grid places a block may grow to (pure). area = [c1, c2, r1, r2] (editor lines), others = areas of the other
 * blocks of its section (with kind), align = left | center | right. Returns the list of candidate areas, smallest first.
 * A shape that holds the whole block is its card: the block stays inside it with the same inner gap as on its start side.
 */
export const sameArea = (a, b) => a.every((v, i) => v === b[i]);
export function growOptions(area, others, align = 'left', { max = MAX_GROW, content = CONTENT } = {}) {
  const [c1, c2, r1, r2] = area;
  const pill = others.some((o) => o.kind === 'shape' && sameArea(o.area, area));
  others = others.filter((o) => !(o.kind === 'shape' && sameArea(o.area, area))); // its own pill grows with it
  // a centred text grows on both sides; a pill (text on its own shape) may also grow to one side (its words stay
  // centred in the pill); a left text grows to the right, a right text to the left
  const ways = align === 'center' ? (pill ? ['both', 'right', 'left'] : ['both']) : align === 'right' ? ['left'] : ['right'];
  for (const way of ways) { const got = growWay(area, others, way, { max, content }); if (got.length) return got; }
  return [];
}
/**
 * THE NEXT RUNG (alexmorgan report 14 Dec 2026: "6.6k", "80,000+", "Conferences" broke and the tool stopped at "no free
 * grid space next to it"): BORROW 1-2 columns from the TEXT block right next to it (same rows, the facing side). The
 * neighbour gets narrower by the same columns and keeps at least 2. Tried only when no free space works; the try
 * keeps a borrow only when the neighbour has no more lines than today at every width. Pure.
 * -> [{ area: [c1,c2,r1,r2], neighbour: { id, area } }]
 */
export function borrowOptions(area, others, align = 'left', { max = 2, minKeep = 2 } = {}) {
  const [c1, c2, r1, r2] = area; const out = [];
  const rowsMeet = (o) => o.area[2] < r2 && o.area[3] > r1;
  // the CARD it sits on (alexmorgan fix round 14 Dec 2026 ~18:00, Case Studies s2: the heading [10,17] borrowed to
  // [10,18] = onto the dark card's right edge, card [2,18]): it stays ONE column inside the card (rule D6), or where it is
  const card = others.filter((o) => o.kind === 'shape' && !sameArea(o.area, area) && o.area[0] <= c1 && o.area[1] >= c2 && o.area[2] <= r1 && o.area[3] >= r2)
    .sort((a, b) => (a.area[1] - a.area[0]) - (b.area[1] - b.area[0]))[0];
  const lo = card ? Math.min(c1, card.area[0] + 1) : -Infinity; const hi = card ? Math.max(c2, card.area[1] - 1) : Infinity;
  const sides = align === 'right' ? ['left'] : align === 'center' ? ['right', 'left'] : ['right'];
  for (const side of sides) {
    const n = others.filter((o) => o.kind === 'text' && rowsMeet(o) && (side === 'right' ? o.area[0] >= c2 && o.area[0] <= c2 + 1 : o.area[1] <= c1 && o.area[1] >= c1 - 1))
      .sort((a, b) => (side === 'right' ? a.area[0] - b.area[0] : b.area[1] - a.area[1]))[0];
    if (!n) continue;
    // only the facing neighbour may be in the way: nothing else on these rows between them
    for (let k = 1; k <= max; k++) {
      const mine = side === 'right' ? [c1, c2 + k] : [c1 - k, c2];
      const theirs = side === 'right' ? [Math.max(n.area[0], c2 + k), n.area[1]] : [n.area[0], Math.min(n.area[1], c1 - k)];
      if (theirs[1] - theirs[0] < minKeep || mine[0] < lo || mine[1] > hi) break;
      const clash = others.some((o) => o !== n && rowsMeet(o) && o.kind !== 'shape' && o.area[0] < mine[1] && o.area[1] > mine[0]);
      if (clash) break;
      out.push({ area: [mine[0], mine[1], r1, r2], neighbour: { id: n.id, area: [theirs[0], theirs[1], n.area[2], n.area[3]] } });
    }
  }
  return out;
}

function growWay(area, others, way, { max, content }) {
  const [c1, c2, r1, r2] = area; const align = way === 'both' ? 'center' : way === 'left' ? 'right' : 'left';
  const rowsMeet = (o) => o.area[2] < r2 && o.area[3] > r1;
  const holds = (o) => o.kind === 'shape' && o.area[0] <= c1 && o.area[1] >= c2 && o.area[2] <= r1 && o.area[3] >= r2;
  const card = others.filter(holds).sort((a, b) => (a.area[1] - a.area[0]) - (b.area[1] - b.area[0]))[0];
  let lo = content[0]; let hi = content[1];
  if (card) { // the same inner gap on both sides as on the side the text starts from
    const gap = align === 'right' ? card.area[1] - c2 : c1 - card.area[0];
    lo = card.area[0] + gap; hi = card.area[1] - gap;
  }
  const free = (a, b) => others.every((o) => o === card || holds(o) || !rowsMeet(o) || o.area[1] <= a || o.area[0] >= b);
  const out = [];
  for (let k = 1; k <= max; k++) {
    const cand = align === 'center' ? [c1 - k, c2 + k] : align === 'right' ? [c1 - k, c2] : [c1, c2 + k];
    if (cand[0] < lo || cand[1] > hi) break;
    const extra = align === 'center' ? [[cand[0], c1], [c2, cand[1]]] : align === 'right' ? [[cand[0], c1]] : [[c2, cand[1]]];
    if (!extra.every(([a, b]) => free(a, b))) break;
    out.push([cand[0], cand[1], r1, r2]);
  }
  return out;
}

/** What is wrong with a block at the measured widths (pure): [] = fine. b = the block at 1440 ({ els: [{ t, lines }],
 *  broken }); m = { [width]: the same block there }. Width 1440 itself counts for the label rule. */
export function shortFaults(b, m, keep = oneLineParts(b.els)) {
  const out = [];
  for (const w of [1440, ...LAPTOP_WIDTHS]) {
    const at = w === 1440 ? b : m[w]; if (!at) continue;
    for (const i of keep) { const e = at.els?.[i]; if (e && e.lines > 1) out.push(`${w} "${e.t.slice(0, 30)}" on ${e.lines} lines`); }
  }
  for (const w of [1440, ...WORD_WIDTHS]) { const br = realBreaks((w === 1440 ? b : m[w])?.broken); if (br.length) out.push(`${w} broken word "${br[0]}"`); }
  return out;
}

/** ONE WORD ALONE ON THE LAST LINE at 1440 (16 Dec 2026, orla The Book s3: a widening for 1000 left "to:" alone on
 *  the last line at 1440; the save queue refused it, and the build's own fit pass made the same widening again). The
 *  paragraphs of the tried place that END with one word alone and did not before (pure): before / after = blocks
 *  ({ els: [{ t, alone }] }) -> [text]. A try with any is refused, like a label on 2 lines. */
export function newAloneLines(before, after) {
  const was = new Set((before?.els ?? []).filter((e) => e.alone).map((e) => e.t));
  return (after?.els ?? []).filter((e) => e.alone && !was.has(e.t)).map((e) => e.t);
}

/** The change list for layout-edit.mjs apply (pure): fixes = [{ n, id, area }]. */
export function changeList(fixes) {
  const by = new Map();
  for (const f of fixes) { if (!by.has(f.n)) by.set(f.n, []); by.get(f.n).push({ id: f.id, d: f.area, ...(f.fill ? { fill: true } : {}) }); }
  return { sections: [...by.entries()].sort((a, b) => a[0] - b[0]).map(([n, blocks]) => ({ n, blocks })) };
}

/**
 * BUTTONS SIDE BY SIDE (owner's video, 14 Dec 2026: "you always leave so much space between the buttons; one grid box
 * or a very small gap is enough"). blocks = one section's blocks at 1440 ({ id, area, kind, btn: { l, r, lines },
 * left }), colW = one grid column in px. For a pair of LEFT-aligned buttons on the same rows whose gap is more than
 * 1.25 columns: the candidate places, closest first (the first block shrinks to its button, the second keeps its width
 * and moves left). Pure.
 */
export function buttonPairOptions(blocks, colW) {
  const out = [];
  const btns = blocks.filter((b) => b.kind === 'button' && b.btn && b.btn.l - b.left <= 4);
  for (const b1 of btns) for (const b2 of btns) {
    if (b1 === b2 || b2.area[0] < b1.area[1] || !(b2.area[2] < b1.area[3] && b2.area[3] > b1.area[2])) continue;
    if (btns.some((x) => x !== b1 && x !== b2 && x.area[0] >= b1.area[1] && x.area[1] <= b2.area[0] && x.area[2] < b1.area[3] && x.area[3] > b1.area[2])) continue;
    // NOT A PAIR: each button closes its OWN card / column (19 Dec 2026, Brightleaf Home s4: the 4 service cards' "Learn
    // more" links were read as pairs and set to Fill; the grid check then found them 267-323px wide, the design 120px):
    // both have their own content right above them (a block within 3 rows above, in the button's columns, not reaching
    // the other button's columns). A hero's two buttons share one text above: still a pair.
    const ownAbove = (b, o2) => blocks.some((o) => o.kind !== 'button' && o.area[3] <= b.area[2] && o.area[3] >= b.area[2] - 3 && o.area[0] < b.area[1] && o.area[1] > b.area[0] && (o.area[1] <= o2.area[0] || o.area[0] >= o2.area[1]));
    if (ownAbove(b1, b2) && ownAbove(b2, b1)) continue;
    const gap = b2.btn.l - b1.btn.r;
    if (gap <= 1.25 * colW) continue;
    const between = blocks.filter((o) => o !== b1 && o !== b2 && o.area[2] < b2.area[3] && o.area[3] > b2.area[2] && o.area[1] > b1.area[1] && o.area[0] < b2.area[0]);
    if (between.length) continue;
    const need = Math.max(1, Math.ceil((b1.btn.r - b1.left + 4) / colW));
    const w2 = b2.area[1] - b2.area[0]; const options = [];
    for (let c = b1.area[0] + need; c < b2.area[0]; c++) options.push({ b1: [b1.area[0], Math.min(b1.area[1], c), b1.area[2], b1.area[3]], b2: [c, c + w2, b2.area[2], b2.area[3]] });
    // THE NEXT RUNG OF THE LADDER (alexmorgan report 14 Dec 2026: "every place with a one-column gap at 1440 makes the
    // buttons touch at 1024", 3 pairs left wide): the FIRST button set to Squarespace's own Fill (map row button.fit-fill),
    // so it grows and shrinks WITH its columns and the gap stays the same at every width. The block is the smallest
    // number of columns that holds the button (never more than 2 columns over it); the second block starts right after
    // it (gutter only) or one column later. Tried only when no plain place works (PRIORITY: the owner's small-gap rule
    // over the design's button width, check v10).
    const fillOptions = [];
    // FIRST: Fill on the first button and NO block moves (alexmorgan fix round 14 Dec 2026 ~18:00: the fix done by hand
    // on Home, Services x2 and About; the old rung only tried moved places), when the blocks are at most one column apart
    if (b2.area[0] - b1.area[1] <= 1) fillOptions.push({ b1: [...b1.area], b2: [...b2.area], fill: true });
    const own = Math.max(1, Math.ceil((b1.btn.r - b1.btn.l) / colW));
    for (let k = own; k <= own + 2; k++) for (const skip of [0, 1]) {
      const c = b1.area[0] + k + skip; if (c >= b2.area[0]) continue;
      fillOptions.push({ b1: [b1.area[0], b1.area[0] + k, b1.area[2], b1.area[3]], b2: [c, c + w2, b2.area[2], b2.area[3]], fill: true });
    }
    if (options.length || fillOptions.length) out.push({ b1, b2, gap: Math.round(gap), options, fillOptions });
  }
  return out;
}

/** A tried place of 2 buttons is fine at one width (pure): one line each (or not more than today), not touching (a gap
 *  of at least MIN_BUTTON_GAP, or not less than today's where today is already tighter) and, when the column width is
 *  known (r[0].colW), a gap of at most 1.25 columns (the owner's rule D1: one column or less). r = [first, second].
 *  alexmorgan fix round 14 Dec 2026 ~18:00: the old 12px minimum refused EVERY Fill pair (their gap is the grid
 *  gutter, 11px at 1440): "also not with Fill" on all 4 pairs. */
export const MIN_BUTTON_GAP = 8;
export function buttonPlaceOk(r, today = { lines: 1, gap: 12 }) {
  if (!r?.[0]?.btn || !r?.[1]?.btn) return false;
  const lines = Math.max(r[0].btn.lines, r[1].btn.lines); const gap = r[1].btn.l - r[0].btn.r;
  const colW = r[0].colW ?? r[1].colW;
  return lines <= Math.max(1, today.lines) && gap >= Math.min(MIN_BUTTON_GAP, today.gap) && !(colW > 0 && gap > 1.25 * colW);
}

// ----- browser part -----
function measureIn() {
  /* runs in the page: every text block of the page (not header / footer) with its grid place and lines */
  // lines = rectangles grouped by height: a mark or a bigger word on the same line is the same line
  const lineCount = (rects) => { const ls = []; for (const x of rects.filter((q) => q.width > 1).sort((a, b) => a.top - b.top)) { const mid = (x.top + x.bottom) / 2; const l = ls.find((q) => mid >= q.top && mid <= q.bottom); if (l) { l.top = Math.min(l.top, x.top); l.bottom = Math.max(l.bottom, x.bottom); } else ls.push({ top: x.top, bottom: x.bottom }); } return ls.length; };
  const fes = [...document.querySelectorAll('.fluid-engine')].filter((fe) => !fe.closest('footer, header'));
  const out = [];
  fes.forEach((fe, i) => {
    for (const b of fe.querySelectorAll(':scope > .fe-block')) {
      const id = ([...b.classList].find((c) => c.startsWith('fe-block-')) ?? '').slice(9);
      const cs = getComputedStyle(b);
      const area = [+cs.gridColumnStart, +cs.gridColumnEnd, +cs.gridRowStart, +cs.gridRowEnd];
      const tb = b.querySelector('.sqs-html-content');
      // a shape block carries no type of its own (sqs-block-website-component only); a line is sqs-block-horizontalrule
      const types = [...(b.querySelector('.sqs-block')?.classList ?? [])].filter((c) => /^sqs-block-/.test(c) && c !== 'sqs-block-website-component');
      const kind = tb ? 'text' : types.length ? types[0].slice(10) : 'shape';
      const rec = { n: i + 1, id, area, kind };
      if (tb) {
        const els = [...tb.querySelectorAll('p, h1, h2, h3, h4, pre')].filter((e) => e.textContent.trim());
        const broken = []; const parts = [];
        for (const e of els) {
          const r = document.createRange(); r.selectNodeContents(e);
          // alone = the paragraph's last line holds ONE word (word tops grouped by line, 4px; quick-compare aloneOnLastLine)
          const tops = []; const ww = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
          for (let t = ww.nextNode(); t; t = ww.nextNode()) { const re = /\S+/g; let mm; while ((mm = re.exec(t.data))) { const rr = document.createRange(); rr.setStart(t, mm.index); rr.setEnd(t, mm.index + mm[0].length); const q = [...rr.getClientRects()].find((x) => x.width > 0); if (q) tops.push(q.top); } }
          const wl = []; for (const tp of tops) { const last = wl[wl.length - 1]; if (last && Math.abs(last.t - tp) < 4) last.n += 1; else wl.push({ t: tp, n: 1 }); }
          parts.push({ t: e.textContent.replace(/\s+/g, ' ').trim(), lines: lineCount([...r.getClientRects()]), px: Math.round(parseFloat(getComputedStyle(e).fontSize)), alone: wl.length >= 2 && wl[wl.length - 1].n === 1 });
          const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
          for (let t = walk.nextNode(); t; t = walk.nextNode()) {
            const re = /\S{3,}/g; let mm;
            while ((mm = re.exec(t.data))) { const rr = document.createRange(); rr.setStart(t, mm.index); rr.setEnd(t, mm.index + mm[0].length);
              if (lineCount([...rr.getClientRects()]) > 1) broken.push(mm[0]); }
          }
        }
        rec.text = tb.textContent.replace(/\s+/g, ' ').trim(); rec.els = parts; rec.broken = broken;
        rec.align = getComputedStyle(els[0] ?? tb).textAlign.replace('start', 'left').replace('end', 'right');
      }
      const be = kind === 'button' ? b.querySelector('a, button') : null;
      if (be) { const r = be.getBoundingClientRect(); const rr = document.createRange(); rr.selectNodeContents(be);
        rec.btn = { l: r.left, r: r.right, lines: lineCount([...rr.getClientRects()]) }; rec.left = b.getBoundingClientRect().left;
        const tracks = getComputedStyle(fe).gridTemplateColumns.split(' ').map(parseFloat).filter((x) => x > 0).sort((x, y) => x - y);
        rec.colW = tracks[Math.floor(tracks.length / 2)]; }
      out.push(rec);
    }
  });
  return out;
}

async function main() {
  const [siteUrl, urlId] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const write = process.argv.includes('--write');
  if (!siteUrl || !urlId) { console.log('usage: fit-short-texts.mjs <siteUrl> <urlId> [--write]'); process.exit(2); }
  const { signedInView } = await import('./finish-page.mjs');
  const origin = new URL(siteUrl).origin;
  const sv = await signedInView(`${origin}/${urlId}`, { width: 1440 });
  const fixes = []; const report = [];
  try {
    const at = async (w) => { await sv.setWidth(w); await sv.view.setViewportSize({ width: w, height: 900 }); await sv.view.waitForTimeout(1200); return sv.frame.evaluate(measureIn); };
    const base = await at(1440);
    const byW = {};
    for (const w of WORD_WIDTHS) byW[w] = new Map((await at(w)).map((x) => [x.id, x]));
    const texts = base.filter((b) => b.kind === 'text');
    const todo = [];
    for (const b of texts) {
      const m = Object.fromEntries(WORD_WIDTHS.map((w) => [w, byW[w].get(b.id)]));
      const f = shortFaults(b, m);
      if (f.length) todo.push({ b, f });
    }
    for (const { b, f } of todo) {
      const others = base.filter((o) => o.n === b.n && o.id !== b.id);
      const opts = growOptions(b.area, others, b.align);
      let chosen = null;
      for (const a of opts) {
        let ok = true;
        for (const w of [1440, ...WORD_WIDTHS]) {
          await sv.setWidth(w); await sv.view.setViewportSize({ width: w, height: 900 }); await sv.view.waitForTimeout(500);
          const r = await sv.frame.evaluate(({ id, a, fn, pills }) => {
            const els = [id, ...pills].map((x) => document.querySelector(`.fe-block-${CSS.escape(x)}`)); for (const el of els) el.style.gridColumn = `${a[0]} / ${a[1]}`;
            const got = (0, eval)(`(${fn})`)().find((x) => x.id === id); for (const el of els) el.style.gridColumn = ''; return got;
          }, { id: b.id, a, fn: measureIn.toString(), pills: others.filter((o) => o.kind === 'shape' && sameArea(o.area, b.area)).map((o) => o.id) });
          const keep = oneLineParts(b.els);
          const left = (w === 1440 ? shortFaults(r, {}, keep) : shortFaults({ ...b, broken: [] }, { [w]: r }, keep)).filter((x) => x.startsWith(`${w} `));
          if (left.length || (w === 1440 && newAloneLines(b, r).length)) { ok = false; break; }
        }
        if (ok) { chosen = a; break; }
      }
      let borrowed = null;
      if (!chosen) {
        for (const o of borrowOptions(b.area, others, b.align)) {
          let ok = true;
          for (const w of [1440, ...WORD_WIDTHS]) {
            await sv.setWidth(w); await sv.view.setViewportSize({ width: w, height: 900 }); await sv.view.waitForTimeout(500);
            const got = await sv.frame.evaluate(({ ids, areas, fn }) => {
              const els = ids.map((x) => document.querySelector(`.fe-block-${CSS.escape(x)}`)); els.forEach((el, i) => { if (el) el.style.gridColumn = `${areas[i][0]} / ${areas[i][1]}`; });
              const all = (0, eval)(`(${fn})`)(); els.forEach((el) => { if (el) el.style.gridColumn = ''; }); return ids.map((x) => all.find((y) => y.id === x));
            }, { ids: [b.id, o.neighbour.id], areas: [o.area, o.neighbour.area], fn: measureIn.toString() });
            const keep = oneLineParts(b.els);
            const left = (w === 1440 ? shortFaults(got[0], {}, keep) : shortFaults({ ...b, broken: [] }, { [w]: got[0] }, keep)).filter((x) => x.startsWith(`${w} `));
            const nToday = w === 1440 ? base.find((x) => x.id === o.neighbour.id) : byW[w].get(o.neighbour.id);
            const linesOf = (x) => (x?.els ?? []).reduce((s, e) => s + e.lines, 0);
            if (left.length || (w === 1440 && (newAloneLines(b, got[0]).length || newAloneLines(nToday, got[1]).length)) || !got[1] || linesOf(got[1]) > linesOf(nToday) || (got[1].broken ?? []).length > (nToday?.broken ?? []).length) { ok = false; break; }
          }
          if (ok) { borrowed = o; chosen = o.area; break; }
        }
      }
      const line = `section ${b.n} "${b.text.slice(0, 40)}" [${b.area.join(',')}] ${b.align}: ${f.join('; ')} -> ${borrowed ? `widen to [${chosen.join(',')}], the text next to it to [${borrowed.neighbour.area.join(',')}] (borrowed)` : chosen ? `widen to [${chosen.join(',')}]` : opts.length ? `no widening up to ${opts.length} columns fixes it (NEEDS A LOOK)` : 'no free grid space next to it (NEEDS A LOOK)'}`;
      report.push(line); console.log(line);
      if (chosen) {
        fixes.push({ n: b.n, id: b.id.replace(/^yui_3_17_2_1_/, ''), area: chosen });
        for (const o of others) if (o.kind === 'shape' && sameArea(o.area, b.area)) fixes.push({ n: b.n, id: o.id.replace(/^yui_3_17_2_1_/, ''), area: chosen });
        if (borrowed) fixes.push({ n: b.n, id: borrowed.neighbour.id.replace(/^yui_3_17_2_1_/, ''), area: borrowed.neighbour.area });
      }
    }
    // pass 2: buttons side by side
    await sv.setWidth(1440); await sv.view.setViewportSize({ width: 1440, height: 900 }); await sv.view.waitForTimeout(800);
    for (const n of [...new Set(base.map((b) => b.n))]) {
      const sec = base.filter((b) => b.n === n); const colW = sec.find((b) => b.colW)?.colW; if (!colW) continue;
      for (const pr of buttonPairOptions(sec, colW)) {
        let chosen = null;
        // today's pair at every width: a closer place may never be worse than today (a tablet width may already be tight)
        const today = {};
        for (const w of [1440, ...WORD_WIDTHS]) {
          await sv.setWidth(w); await sv.view.setViewportSize({ width: w, height: 900 }); await sv.view.waitForTimeout(500);
          const all = await sv.frame.evaluate(measureIn); const a = all.find((y) => y.id === pr.b1.id); const b = all.find((y) => y.id === pr.b2.id);
          today[w] = { lines: Math.max(a?.btn?.lines ?? 1, b?.btn?.lines ?? 1), gap: (b?.btn?.l ?? 0) - (a?.btn?.r ?? 0) };
        }
        for (const o of [...pr.options, ...(pr.fillOptions ?? [])]) {
          let ok = true;
          for (const w of [1440, ...WORD_WIDTHS]) {
            await sv.setWidth(w); await sv.view.setViewportSize({ width: w, height: 900 }); await sv.view.waitForTimeout(500);
            const r = await sv.frame.evaluate(({ ids, areas, fn, fill }) => {
              const els = ids.map((x) => document.querySelector(`.fe-block-${CSS.escape(x)}`)); els.forEach((el, i) => { el.style.gridColumn = `${areas[i][0]} / ${areas[i][1]}`; });
              // Fill = the button as wide as its block (the editor's Fill); only for the try, taken off again
              const fb = fill ? els[0]?.querySelector('a, button') : null; const was = fb ? [fb.style.width, fb.style.boxSizing, fb.style.display] : null;
              if (fb) { fb.style.width = '100%'; fb.style.boxSizing = 'border-box'; fb.style.display = 'block'; }
              const all = (0, eval)(`(${fn})`)(); els.forEach((el) => { el.style.gridColumn = ''; }); if (fb) [fb.style.width, fb.style.boxSizing, fb.style.display] = was; return ids.map((x) => all.find((y) => y.id === x));
            }, { ids: [pr.b1.id, pr.b2.id], areas: [o.b1, o.b2], fn: measureIn.toString(), fill: !!o.fill });
            if (!buttonPlaceOk(r, today[w])) { ok = false; break; }
          }
          if (ok) { chosen = o; break; }
        }
        const line = `section ${n} buttons [${pr.b1.area.join(',')}] + [${pr.b2.area.join(',')}]: gap ${pr.gap}px (more than one column, ${Math.round(colW)}px) -> ${chosen ? `[${chosen.b1.join(',')}] + [${chosen.b2.join(',')}]` : 'no closer place keeps both buttons on one line, also not with Fill (NEEDS A LOOK)'}${chosen?.fill ? ' (first button Fill)' : ''}`;
        report.push(line); console.log(line);
        if (chosen) { fixes.push({ n, id: pr.b1.id.replace(/^yui_3_17_2_1_/, ''), area: chosen.b1, ...(chosen.fill ? { fill: true } : {}) }, { n, id: pr.b2.id.replace(/^yui_3_17_2_1_/, ''), area: chosen.b2 }); }
      }
    }
  } finally { await sv.close(); }
  const host = new URL(siteUrl).hostname.split('.')[0];
  const dir = path.join(ROOT, 'data', 'layout-edit', host, urlId); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'fit-short-texts.json');
  fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), report, ...changeList(fixes) }, null, 2));
  console.log(`${fixes.length} block place(s) to change; change list: ${file}`);
  if (write && fixes.length) {
    execFileSync(process.execPath, ['squarespace/layout-edit.mjs', 'apply', urlId, file, '--write'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, SQSP_SITE_URL: origin } });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
