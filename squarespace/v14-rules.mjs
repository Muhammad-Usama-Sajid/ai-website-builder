// CHECK VERSION 14 (owner, 19 Dec 2026, tool chat, after his own look at Northwind 2 and Brightleaf: "mostly spacing and
// alignment issues ... on the phone many spacing and alignment errors ... next time these issues must not come again").
// His screenshots: data/clients/mzafcb0430ab/owner-feedback-2026-12-19/ (Northwind 2) and
// data/clients/mz8a2f58b69b/owner-feedback-2026-12-19/ (Brightleaf); rule book D1, D9, D13-D16, F5.
// Every rule judges the BUILT page's layout facts (squarespace/layout-facts.mjs: each block's box and its drawn part)
// at one width, in Node (pure; no browser here). The two sites' pages as he saw them are the test data
// (test/fixtures/v14/*.json): each rule FAILS on them (test/check-v14.test.js). Only for sites judged with v14
// (a v8-v13 site is judged exactly as before; a running site moves only on the owner's word, check-version.mjs move).
//
// WHY THE OLD CHECKS MISSED THEM (measured on the live pages, 19 Dec 2026):
// - phone-space (v4) sweeps every block INCLUDING the card shapes: a shape covers its whole card, so an empty band
//   inside a card or before a button on a card is never a gap (Northwind Collaboration img11 / img13).
// - D1 (one column between two buttons) was only a FIXER after the first build (fit-short-texts.mjs); the later
//   change-only rounds run with FIT_SHORT_TEXTS=0 and the gate had no D1 check, so a 107-171px pair gap passed.
// - the hero place (D13), equal rows (D14) and centring (D16) had no check at all: design-number compares are notes
//   since v10, and the design itself had the place.

/** The rules check version 14 adds (CHECKS.md "CHECK VERSION 14"; part of the fingerprint). */
export const V14_RULES = [
  'PHONE GAP (phone-gap): at a phone width, an empty band between two parts (the WORDS, buttons, pictures and lines; a card shape is only its top and bottom edge) over 2 x the page\'s usual gap at that width AND 48px more; in a card or an item framed by two lines across, the room under its last part over 1.6 x the room above its first part AND 40px more',
  'UNEQUAL ROW (row-unequal): 3 or more pictures / cards side by side on one line (same top and height) whose widths or gaps differ by more than 6px, or a row over 3/5 of the content width that is not centred on the content (its side rooms differ by more than half a column)',
  'HERO PLACE (hero-place): a page\'s first section with a side photo: the photo is the RIGHT half (left edge within half a column of the page middle, to the right page edge, the full hero height) and the words start ONE grid column in from the content edge (within 8px), centred up and down (within 32px)',
  'CENTRED SECTION (centre-off / text-past): a button or a centred text (alone on its line) under a centred heading (alone on its line) more than 8px off the heading\'s middle; a text or button whose words run past the page edge or more than 4px past the content edge',
  'BUTTON PAIR (pair-gap): two buttons side by side (not each closing its own card) with more than ONE empty grid column between them, or of heights that differ by more than 4px',
  'PHONE INDENT (phone-indent): at a phone width, the first words under a picture (not at the page edge) set more than 8px in from the picture\'s left edge (less than half its width; centred words do not count)',
  'PHONE CUT (cut-off): at a phone width, a picture or shape cut by its section edge (its drawn box more than 4px past the section top or bottom)',
];

export const isV14 = (version) => Number(version) >= 14;
/** The look kinds v14 adds (all blocking LOOK items). */
export const V14_KINDS = /^(phone-gap|row-unequal|hero-place|centre-off|text-past|pair-gap|phone-indent|cut-off)$/;

const CONTENT = /^(text|button|picture|code|form|line)$/;
const mid = (q) => (q[0] + q[2]) / 2;
const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const short = (b) => (b?.text ? `"${String(b.text).slice(0, 24)}"` : b?.k === 'line' ? 'a line' : b?.k === 'picture' ? 'a picture' : b?.k ?? '?');
const inside = (q, c, tol = 2) => q[0] >= c[0] - tol && q[2] <= c[2] + tol && q[1] >= c[1] - tol && q[3] <= c[3] + tol;
/** The cards of a section: shapes (not rings, not lines) holding at least one part. */
const cardsOf = (s) => s.blocks.filter((b) => b.k === 'shape' && !b.ring && b.ink[3] - b.ink[1] >= 60 && s.blocks.some((o) => CONTENT.test(o.k) && inside(o.ink, b.ink)));

/** The empty bands of one section at one width (pure). Parts = the drawn parts; a card is its two edges. */
export function sectionGaps(s) {
  const items = s.blocks.filter((b) => CONTENT.test(b.k)).map((b) => ({ T: b.ink[1], B: b.ink[3], b }));
  for (const c of cardsOf(s)) items.push({ T: c.ink[1], B: c.ink[1], b: c, edge: 'top' }, { T: c.ink[3], B: c.ink[3], b: c, edge: 'bottom' });
  items.sort((x, y) => x.T - y.T || x.B - y.B);
  const gaps = []; let end = null; let last = null;
  for (const it of items) {
    if (end != null && it.T > end + 0.5) gaps.push({ px: Math.round(it.T - end), upper: last, lower: it });
    if (end == null || it.B >= end) { end = it.B; last = it; }
  }
  return gaps;
}

/** (a) PHONE GAP (pure): facts = one width's layout facts. -> faults */
export function phoneGapFaults(facts, { share = 2, extra = 48, cardShare = 1.6, cardExtra = 40 } = {}) {
  if (!facts || facts.VW >= 600) return [];
  const all = facts.sections.map((s) => ({ s, gaps: sectionGaps(s) }));
  const usual = median(all.flatMap((x) => x.gaps.map((g) => g.px)).filter((p) => p > 0));
  const out = [];
  if (usual != null) {
    const limit = Math.max(share * usual, usual + extra);
    for (const { s, gaps } of all) for (const g of gaps) {
      if (g.px <= limit) continue;
      const lo = g.lower.b; const up = g.upper.b;
      const where = g.lower.edge === 'bottom' ? `under ${short(up)} inside its card` : g.upper.edge === 'top' ? `above ${short(lo)} inside its card` : lo.k === 'button' ? `before the button ${short(lo)}` : up.head && lo.k === 'text' ? `between the heading ${short(up)} and its text` : `between ${short(up)} and ${short(lo)}`;
      out.push({ type: 'phone-gap', ids: `${up.id ?? ''} / ${lo.id ?? ''}`, px: g.px, text: `section ${s.n}: ${g.px}px empty ${where} (the page's usual gap ${Math.round(usual)}px)` });
    }
  }
  // a CARD (a shape) or an item FRAMED by two lines across (Northwind Collaboration img11: "No. 05" with ~27px above and
  // ~77-135px under its words): the room under the last part far over the room above the first part
  for (const s of facts.sections) {
    const lines = s.blocks.filter((o) => o.k === 'line' && o.ink[2] - o.ink[0] >= 0.5 * facts.VW && o.ink[3] - o.ink[1] <= 6).sort((p, q) => p.ink[1] - q.ink[1]);
    const frames = [...cardsOf(s).map((c) => ({ id: c.id, T: c.ink[1], B: c.ink[3], L: c.ink[0], R: c.ink[2], what: 'a card' })),
      ...lines.slice(1).map((l, i) => ({ id: `${lines[i].id} ${l.id}`, T: lines[i].ink[3], B: l.ink[1], L: Math.min(l.ink[0], lines[i].ink[0]), R: Math.max(l.ink[2], lines[i].ink[2]), what: 'an item between two lines' }))];
    for (const c of frames) {
      const parts = s.blocks.filter((o) => CONTENT.test(o.k) && o.k !== 'line' && inside(o.ink, [c.L, c.T, c.R, c.B]));
      if (!parts.length) continue;
      const top = Math.min(...parts.map((p) => p.ink[1])) - c.T; const bottom = c.B - Math.max(...parts.map((p) => p.ink[3]));
      if (bottom > Math.max(cardShare * top, top + cardExtra)) out.push({ type: 'phone-gap', ids: c.id, px: Math.round(bottom), text: `section ${s.n}: ${c.what} with ${Math.round(bottom)}px empty under its last part and ${Math.round(top)}px above its first` });
    }
  }
  return out;
}

/** (b) UNEQUAL ROW (pure, computer widths): -> faults */
export function unequalRowFaults(facts, { tol = 6 } = {}) {
  if (!facts || facts.VW < 600) return [];
  const out = [];
  for (const s of facts.sections) {
    const cand = s.blocks.filter((b) => (b.k === 'picture' || (b.k === 'shape' && !b.ring)) && b.ink[2] - b.ink[0] >= 60 && b.ink[3] - b.ink[1] >= 80);
    const used = new Set();
    for (const a of cand) {
      if (used.has(a)) continue;
      const h = a.ink[3] - a.ink[1];
      const row = cand.filter((b) => b.k === a.k && Math.abs(b.ink[1] - a.ink[1]) <= 8 && Math.abs((b.ink[3] - b.ink[1]) - h) <= Math.max(8, 0.1 * h)).sort((x, y) => x.ink[0] - y.ink[0]);
      if (row.length < 3 || row.some((b, i) => i && b.ink[0] < row[i - 1].ink[2] - 1)) continue;
      row.forEach((b) => used.add(b));
      const ws = row.map((b) => Math.round(b.ink[2] - b.ink[0])); const gs = row.slice(1).map((b, i) => Math.round(b.ink[0] - row[i].ink[2]));
      const what = `${row.length} ${a.k === 'picture' ? 'pictures' : 'cards'} in a row`;
      const ids = row.map((b) => b.id).join(' ');
      if (Math.max(...ws) - Math.min(...ws) > tol || (gs.length > 1 && Math.max(...gs) - Math.min(...gs) > tol)) out.push({ type: 'row-unequal', ids, px: Math.max(Math.max(...ws) - Math.min(...ws), gs.length > 1 ? Math.max(...gs) - Math.min(...gs) : 0), text: `section ${s.n}: ${what} (${Math.round(a.ink[1] - s.box[1])}px down) not equal: widths ${ws.join('/')}px, gaps ${gs.join('/')}px` });
      const g = s.grid;
      if (g?.L != null && g.colW) {
        const L = row[0].ink[0]; const R = row[row.length - 1].ink[2]; const left = L - g.L; const right = g.R - R;
        // the row shares its line with other parts (tabs on the left, a search box on the right): not a centred row
        const beside = s.blocks.some((o) => !row.includes(o) && o.k !== 'line' && Math.min(o.ink[3], row[0].ink[3]) - Math.max(o.ink[1], row[0].ink[1]) > 4 && (o.ink[2] <= L + 2 || o.ink[0] >= R - 2));
        if (!beside && R - L >= 0.6 * (g.R - g.L) && Math.abs(left - right) > g.colW / 2 + g.gap) out.push({ type: 'row-unequal', ids, px: Math.round(Math.abs(left - right)), text: `section ${s.n}: ${what} not centred on the content: ${Math.round(left)}px room left, ${Math.round(right)}px right` });
      }
    }
  }
  return out;
}

/** (c) HERO PLACE (pure, computer widths; the page's FIRST section with a side photo): -> faults */
export function heroPlaceFaults(facts, { wordsTol = 8, upDownTol = 32 } = {}) {
  if (!facts || facts.VW < 1000) return [];
  const s = facts.sections[0]; if (!s?.grid?.cols?.length || s.grid.cols.length < 3) return [];
  const VW = facts.VW; const sT = Math.max(s.box[1], facts.header > s.box[1] && facts.header < s.box[3] ? facts.header : s.box[1]); const sB = s.box[3];
  const pic = s.blocks.filter((b) => b.k === 'picture' && b.ink[3] - b.ink[1] >= 0.6 * (sB - sT) && b.ink[2] - b.ink[0] >= 0.3 * VW && b.ink[2] - b.ink[0] <= 0.8 * VW).sort((x, y) => (y.ink[2] - y.ink[0]) - (x.ink[2] - x.ink[0]))[0];
  if (!pic) return [];
  const out = []; const g = s.grid; const half = VW / 2; const tolX = g.colW / 2 + g.gap;
  const p = pic.ink; const off = [];
  if (Math.abs(p[0] - half) > tolX) off.push(`its left edge at ${Math.round(p[0])}px, the page middle ${Math.round(half)}px`);
  if (p[2] < VW - 2) off.push(`it stops ${Math.round(VW - p[2])}px before the right page edge`);
  if (p[1] > sT + 4 || p[3] < sB - 4) off.push(`not the full hero height (${Math.round(p[1] - sT)}px from the top, ${Math.round(sB - p[3])}px from the bottom)`);
  if (mid(p) < half) off.push('it is on the LEFT side');
  if (off.length) out.push({ type: 'hero-place', ids: pic.id, px: Math.round(Math.abs(p[0] - half)), text: `the hero photo is not the right half: ${off.join('; ')}` });
  const words = s.blocks.filter((b) => /^(text|button|code)$/.test(b.k) && b.ink[2] <= p[0] + 2);
  if (words.length) {
    const L = Math.min(...words.map((b) => b.ink[0])); const want = g.cols[1][0];
    if (Math.abs(L - want) > wordsTol) out.push({ type: 'hero-place', ids: words.map((b) => b.id).join(' '), px: Math.round(Math.abs(L - want)), text: `the hero words start at ${Math.round(L)}px, one grid column in is ${Math.round(want)}px` });
    const T = Math.min(...words.map((b) => b.ink[1])); const B = Math.max(...words.map((b) => b.ink[3]));
    const d = (T + B) / 2 - (sT + sB) / 2;
    if (Math.abs(d) > upDownTol) out.push({ type: 'hero-place', ids: words.map((b) => b.id).join(' '), px: Math.round(Math.abs(d)), text: `the hero words are not centred up and down: ${Math.round(Math.abs(d))}px too ${d > 0 ? 'low' : 'high'}` });
  }
  return out;
}

/** (d) CENTRED SECTION + TEXT PAST (pure): -> faults */
export function centredFaults(facts, { tol = 8, past = 4, wordsPast = 10 } = {}) {
  if (!facts) return [];
  const out = []; const VW = facts.VW;
  for (const s of facts.sections) {
    const g = s.grid;
    for (const b of s.blocks.filter((x) => /^(text|button)$/.test(x.k))) {
      const q = b.ink; const over = Math.max(-q[0], q[2] - VW);
      const overC = g?.L != null && b.col?.[0] > 1 && b.col?.[1] <= (g.cols.length + 2) ? Math.max(g.L - q[0], q[2] - g.R) : 0;
      if (over > 1) out.push({ type: 'text-past', ids: b.id, px: Math.round(over), text: `section ${s.n}: ${short(b)} runs ${Math.round(over)}px past the page edge` });
      else if (overC > (b.k === 'text' ? wordsPast : past)) out.push({ type: 'text-past', ids: b.id, px: Math.round(overC), text: `section ${s.n}: ${short(b)} runs ${Math.round(overC)}px past the content edge` });
    }
    if (VW < 600) continue;
    // a part ALONE on its line (no other part beside it): a row of step titles / numbers is no centred heading
    const alone = (b) => !s.blocks.some((o) => o !== b && CONTENT.test(o.k) && o.k !== 'line' && Math.min(o.ink[3], b.ink[3]) - Math.max(o.ink[1], b.ink[1]) > 4);
    const heads = s.blocks.filter((x) => x.k === 'text' && x.head && x.align === 'center' && alone(x));
    for (const b of s.blocks.filter((x) => (x.k === 'button' || (x.k === 'text' && x.align === 'center' && !x.head)) && alone(x))) {
      // its centred heading = the nearest one above it whose middle lies over the part's block
      const h = heads.filter((x) => x !== b && b.ink[1] >= x.ink[3] - 2 && b.box[0] < mid(x.ink) && b.box[2] > mid(x.ink)).sort((p, q) => q.ink[3] - p.ink[3])[0];
      if (h) {
        const cx = mid(h.ink); const d = mid(b.ink) - cx;
        if (Math.abs(d) > tol) out.push({ type: 'centre-off', ids: `${h.id} / ${b.id}`, px: Math.round(Math.abs(d)), text: `section ${s.n}: ${b.k === 'button' ? 'the button' : 'the text'} ${short(b)} is ${Math.round(Math.abs(d))}px ${d > 0 ? 'right' : 'left'} of the centred heading's middle` });
      }
    }
    // BUTTONS ON ONE LINE under a centred heading (Brightleaf img10 "the buttons are not aligned, not centred"): the group
    // (from the first button's left to the last one's right) is centred on the heading; buttons that each close their
    // own card / column (a part of their own between them and the heading) are no group
    const btns = s.blocks.filter((x) => x.k === 'button').sort((p, q) => p.ink[0] - q.ink[0]);
    const done = new Set();
    for (const b of btns) {
      if (done.has(b)) continue;
      const grp = btns.filter((o) => Math.min(o.ink[3], b.ink[3]) - Math.max(o.ink[1], b.ink[1]) > 4); grp.forEach((o) => done.add(o));
      if (grp.length < 2) continue;
      const gL = Math.min(...grp.map((o) => o.ink[0])); const gR = Math.max(...grp.map((o) => o.ink[2])); const gT = Math.min(...grp.map((o) => o.ink[1])); const gB = Math.max(...grp.map((o) => o.ink[3]));
      if (s.blocks.some((o) => !grp.includes(o) && CONTENT.test(o.k) && o.k !== 'line' && Math.min(o.ink[3], gB) - Math.max(o.ink[1], gT) > 4)) continue; // other parts on the line
      const h = heads.filter((x) => gT >= x.ink[3] - 2 && mid(x.ink) > gL && mid(x.ink) < gR).sort((p, q) => q.ink[3] - p.ink[3])[0];
      if (!h) continue;
      const between = s.blocks.filter((o) => o !== h && CONTENT.test(o.k) && o.k !== 'line' && o.ink[1] >= h.ink[3] - 2 && o.ink[3] <= gT + 2 && o.ink[0] < gR && o.ink[2] > gL);
      if (between.some((o) => !alone(o))) continue; // each button closes its own column
      const d = (gL + gR) / 2 - mid(h.ink);
      if (Math.abs(d) > tol) out.push({ type: 'centre-off', ids: `${h.id} / ${grp.map((o) => o.id).join(' ')}`, px: Math.round(Math.abs(d)), text: `section ${s.n}: the ${grp.length} buttons ${grp.map(short).join(' + ')} on one line are ${Math.round(Math.abs(d))}px ${d > 0 ? 'right' : 'left'} of the centred heading's middle` });
    }
  }
  return out;
}

/** (e) BUTTON PAIR (pure): two buttons side by side. -> faults */
export function pairGapFaults(facts, { heightTol = 4 } = {}) {
  if (!facts) return [];
  const out = [];
  for (const s of facts.sections) {
    const g = s.grid; if (!g?.colW) continue;
    const limit = g.colW + 2 * g.gap + 2;
    const bs = s.blocks.filter((b) => b.k === 'button').sort((x, y) => x.ink[0] - y.ink[0]);
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i]; const b = bs[j]; const ha = a.ink[3] - a.ink[1]; const hb = b.ink[3] - b.ink[1];
      if (b.ink[0] < a.ink[2] || Math.min(a.ink[3], b.ink[3]) - Math.max(a.ink[1], b.ink[1]) < 0.5 * Math.min(ha, hb)) continue;
      const between = s.blocks.some((o) => o !== a && o !== b && CONTENT.test(o.k) && o.k !== 'line' && o.ink[0] >= a.ink[2] - 2 && o.ink[2] <= b.ink[0] + 2 && Math.min(o.ink[3], a.ink[3]) - Math.max(o.ink[1], a.ink[1]) > 0);
      if (between) continue;
      // NOT A PAIR: each button closes its OWN card / column: the nearest part above it (in its columns) does not reach
      // over the other button (Brightleaf Home: 4 service cards, each with its "Learn more"; a hero's two buttons share one text)
      const ownAbove = (x, y) => { const above = s.blocks.filter((o) => o !== x && o.k !== 'button' && CONTENT.test(o.k) && o.k !== 'line' && o.ink[3] <= x.ink[1] + 2 && o.ink[0] < x.ink[2] && o.ink[2] > x.ink[0]).sort((p, q) => q.ink[3] - p.ink[3])[0];
        return !!above && !(above.ink[0] < y.ink[2] && above.ink[2] > y.ink[0]); };
      if (ownAbove(a, b) && ownAbove(b, a)) continue;
      const gap = Math.round(b.ink[0] - a.ink[2]);
      if (gap > limit) out.push({ type: 'pair-gap', ids: `${a.id} / ${b.id}`, px: gap, text: `section ${s.n}: ${gap}px between the buttons ${short(a)} and ${short(b)} (one empty grid column = ${Math.round(g.colW + 2 * g.gap)}px)` });
      if (Math.min(ha, hb) >= 36 && Math.abs(ha - hb) > heightTol) out.push({ type: 'pair-gap', ids: `${a.id} / ${b.id}`, px: Math.round(Math.abs(ha - hb)), text: `section ${s.n}: the buttons ${short(a)} and ${short(b)} side by side are not the same height (${Math.round(ha)} / ${Math.round(hb)}px)` });
      break; // only the nearest button to the right makes a pair
    }
  }
  return out;
}

/** PHONE INDENT (pure): on the phone, the first words under a picture (a card label, a caption) set in from the
 *  picture's left edge (Northwind Research Library img17: the labels 44px in from the card photo). A picture at the page
 *  edge (full width) or words left of the picture do not count. -> faults */
export function phoneIndentFaults(facts, { tol = 8, below = 80 } = {}) {
  if (!facts || facts.VW >= 600) return [];
  const out = [];
  for (const s of facts.sections) for (const p of s.blocks.filter((b) => b.k === 'picture' && b.ink[2] - b.ink[0] >= 120 && b.ink[0] > 2 && b.ink[2] < facts.VW - 2)) {
    const next = s.blocks.filter((b) => /^(text|button)$/.test(b.k) && b.ink[1] >= p.ink[3] - 2 && b.ink[1] <= p.ink[3] + below && b.ink[0] < p.ink[2] && b.ink[2] > p.ink[0]).sort((x, y) => x.ink[1] - y.ink[1])[0];
    if (!next || next.align === 'center') continue;
    const d = next.ink[0] - p.ink[0];
    if (d > tol && d < (p.ink[2] - p.ink[0]) / 2) out.push({ type: 'phone-indent', ids: `${p.id} / ${next.id}`, px: Math.round(d), text: `section ${s.n}: ${short(next)} starts ${Math.round(d)}px in from the left edge of the picture above it` });
  }
  return out;
}

/** PHONE CUT (pure): a picture / shape cut by its section's top or bottom edge on the phone. -> faults */
export function phoneCutFaults(facts, { tol = 4 } = {}) {
  if (!facts || facts.VW >= 600) return [];
  const out = [];
  for (const s of facts.sections) for (const b of s.blocks.filter((x) => x.k === 'picture' || (x.k === 'shape' && x.ring))) {
    const up = s.box[1] - b.box[1]; const down = b.box[3] - s.box[3];
    if (Math.max(up, down) > tol) out.push({ type: 'cut-off', ids: b.id, px: Math.round(Math.max(up, down)), text: `section ${s.n}: ${b.ring ? 'a circle' : 'a picture'} cut ${Math.round(Math.max(up, down))}px by the section's ${up > down ? 'top' : 'bottom'} edge` });
  }
  return out;
}

/** The facts without parts that draw nothing (a button hidden on the phone keeps a 0 x 0 box at the page corner). */
export function drawnOnly(facts) {
  if (!facts?.sections) return facts;
  return { ...facts, sections: facts.sections.map((s) => ({ ...s, blocks: (s.blocks ?? []).filter((b) => Array.isArray(b.ink) && b.ink[2] - b.ink[0] > 0.5 && b.ink[3] - b.ink[1] > 0.5) })) };
}

/** All v14 faults of one width's facts (pure). */
export function v14Faults(raw) {
  const facts = drawnOnly(raw); const seen = new Set();
  return [...phoneGapFaults(facts), ...unequalRowFaults(facts), ...heroPlaceFaults(facts), ...centredFaults(facts), ...pairGapFaults(facts), ...phoneIndentFaults(facts), ...phoneCutFaults(facts)]
    .filter((f) => { const k = `${f.type} ${f.ids} ${f.text}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** At 1000 (the line-break width of v11+) only the words past an edge count (Brightleaf img10: the services text ran
 *  past both screen edges on a narrower computer screen); every other width keeps all v14 kinds. Pure. */
export const V14_AT_1000 = /^text-past$/;
export const v14AtWidth = (faults, w) => (Number(w) === 1000 ? (faults ?? []).filter((f) => V14_AT_1000.test(f.type)) : [...(faults ?? [])]);
