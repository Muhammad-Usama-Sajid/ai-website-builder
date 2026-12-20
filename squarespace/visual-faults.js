// BLOCK-LEVEL FAULTS A PERSON SEES (owner, 25 Nov 2026: "97% the same does not mean you leave a block messed up.
// We can compromise a bit on spacing and alignment. No block-level issue is accepted.").
// The position checks compared top-left corners only: a paragraph lying ON a heading, an orange paragraph, a word
// broken mid-word, two buttons on top of each other and a card torn from its photo all scored "within 8px" or
// were not looked at. These pure functions turn the measured boxes of a section into fault lines; the desktop
// check (finish-section.js) and the phone check (phone-check.js) print them under their "section N" header as
// "  KEYWORD label: ...", count each as a problem, and the loop's gate refuses every one of them.
//   OVERLAP  two blocks overlap on the page where the design keeps them apart (or the reverse: a card the design
//            lays over a photo is apart on the page), or a text lies behind a shape / picture
//   COLOUR   a text or fill colour visibly different from the design's, or a text that cannot be read on its ground
//   WRAP     a text on another number of lines than the design, or a word broken mid-word
//   SIZE     a block whose width or height differs by more than the tolerance, or that runs off its section
//   ORDER    blocks in another vertical order than the design (phones)
//   MISSING  a design element with no block on the page

export const rgbOf = (v) => (String(v ?? '').match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
export const alphaOf = (v) => { const m = String(v ?? '').match(/[\d.]+/g) ?? []; return m.length >= 4 ? Number(m[3]) : 1; };
/** Two colours a person tells apart: more than `lim` apart in rgb, or clearly another opacity. */
export const colourFar = (u, v, lim = 60) => { const a = rgbOf(u); const c = rgbOf(v); return a.length === 3 && c.length === 3 && (Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) > lim || Math.abs(alphaOf(u) - alphaOf(v)) > 0.15); };
const short = (v) => { const a = rgbOf(v); const al = alphaOf(v); return a.length === 3 ? `rgb(${a.map((n) => Math.round(n)).join(',')})${al < 1 ? ` at ${Math.round(al * 100)}%` : ''}` : String(v); };
export const colourName = short;

const inter = (a, b) => ({ w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) });
const area = (r) => Math.max(0, r.w) * Math.max(0, r.h);
const px = (r) => `${Math.round(r.w)}x${Math.round(r.h)}px`;
const textual = (b) => b.type === 'text' || b.type === 'button';

/**
 * OVERLAPS of one section. Every entry: { name, type, built: {x,y,w,h}, design: {x,y,w,h}, ghost, z, solid }.
 * built and design are each in their own coordinates (only boxes of the same side are compared with each other).
 * ghost: an outlined or nearly transparent text (the only text a design lays over another text).
 * z: stacking order on the page ([z-index, order in the page]); solid: a picture or a shape with an opaque fill.
 * A deliberate overlap of the design (a card over a photo, words on a card) is allowed, and REQUIRED.
 */
export function overlapFaults(list, min = 8) {
  const out = [];
  const above = (a, b) => (a.z?.[0] ?? 0) > (b.z?.[0] ?? 0) || ((a.z?.[0] ?? 0) === (b.z?.[0] ?? 0) && (a.z?.[1] ?? 0) > (b.z?.[1] ?? 0));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const A = list[i]; const B = list[j];
    if (!A.built || !B.built || !A.design || !B.design || A.type === 'line' || B.type === 'line') continue;
    const bi = inter(A.built, B.built); const di = inter(A.design, B.design);
    const onPage = bi.w > min && bi.h > min; const inDesign = di.w > min && di.h > min;
    if (onPage && !inDesign) { out.push(`OVERLAP ${A.name} and ${B.name}: they overlap by ${px(bi)} on the page, the design keeps them apart`); continue; }
    if (onPage && inDesign) {
      // two readable texts: never more on top of each other than the design has them
      // (readable words never lie on other readable words: an overlap of a text line or more is a fault even when
      // the PLAN's boxes overlap as much, because then the plan's box of one of them is wrong; 25 Nov: a paragraph's
      // design box had been joined with a word of the heading above it, and the check saw "the same overlap")
      if (textual(A) && textual(B) && !A.ghost && !B.ghost && (bi.h > di.h + min || bi.h >= 24)) { out.push(`OVERLAP ${A.name} and ${B.name}: they overlap by ${px(bi)} on the page (${bi.h > di.h + min ? `${px(di)} in the design` : 'the plan boxes overlap too: one of them is not the block\'s own part of the design'})`); continue; }
      // words on a card or photo must lie ON it, never behind it
      const [t, s] = textual(A) && !textual(B) ? [A, B] : textual(B) && !textual(A) ? [B, A] : [null, null];
      if (t && s.solid && t.z && s.z && above(s, t) && area(bi) >= 0.5 * area(t.built)) out.push(`OVERLAP ${t.name} and ${s.name}: the ${t.type} lies BEHIND the ${s.type} on the page`);
      continue;
    }
    // the design lays one over the other; on the page they do not touch at all
    if (inDesign && (bi.w <= 0 || bi.h <= 0) && di.w >= 16 && di.h >= 16) {
      const share = area(di) / (Math.min(area(A.design), area(B.design)) || 1);
      if (share >= (textual(A) || textual(B) ? 0.5 : 0.15)) out.push(`OVERLAP ${A.name} and ${B.name}: the design lays one over the other (${px(di)}), on the page they are apart`);
    }
  }
  return out;
}

/**
 * ORDER of one section (phones). Every entry: { name, built: {y,h}, design: {y,h} }. A pair is out of order when
 * the design has A wholly above B and the page has B wholly above A. The block with the most such pairs is named
 * first (one line per misplaced block, never one line per pair).
 */
export function orderFaults(list, slack = 4) {
  const out = [];
  const items = list.filter((q) => q.built && q.design);
  const wrong = (a, b) => (a.design.y + a.design.h <= b.design.y + slack && b.built.y + b.built.h <= a.built.y + slack) || (b.design.y + b.design.h <= a.design.y + slack && a.built.y + a.built.h <= b.built.y + slack);
  const left = new Set(items);
  for (let guard = 0; guard < items.length; guard++) {
    let worst = null; let most = 0; let withWhom = null;
    for (const a of left) { const bad = [...left].filter((b) => b !== a && wrong(a, b)); if (bad.length > most) { most = bad.length; worst = a; withWhom = bad[0]; } }
    if (!worst) break;
    const higher = worst.built.y < withWhom.built.y;
    out.push(`ORDER ${worst.name}: on the page it is ${higher ? 'above' : 'below'} ${withWhom.name}${most > 1 ? ` and ${most - 1} more` : ''}, in the design ${higher ? 'below' : 'above'}`);
    left.delete(worst);
  }
  return out;
}

/**
 * SIZE of one block: null, or the words after "SIZE <name>: ". kind: text | button | image | shape; fit: a logo
 * shown whole; line: the text's body line height (ONE line more or less in a text is spacing, not a fault).
 */
export function sizeFault(kind, built, design, { fit = false, line = 0, tight = false } = {}) {
  const dw = built.w - design.w; const dh = built.h - design.h;
  const say = (what, b, d) => `${what} ${Math.round(b)}px, design ${Math.round(d)}px`;
  if (kind === 'text') return Math.abs(dh) > Math.max(16, design.h * 0.12, (line || 0) * 1.25) ? say('height', built.h, design.h) : null;
  if (kind === 'button') return Math.abs(dh) > 16 ? say('height', built.h, design.h) : Math.abs(dw) > Math.max(24, design.w * 0.15) ? say('width', built.w, design.w) : null;
  // A PHOTO is drawn at its design size (finish-section sizes its frame): more than 10px (or 3%) off is a fault (25 Nov: a
  // photo 14px taller than the design ran into the gap above the next row and passed the old 32px / 8% limit).
  const lim = (v) => (fit ? Math.max(32, v * 0.5) : kind === 'image' && tight ? Math.max(10, v * 0.03) : Math.max(32, v * 0.08));
  return Math.abs(dh) > lim(design.h) ? say('height', built.h, design.h) : Math.abs(dw) > lim(design.w) ? say('width', built.w, design.w) : null;
}

/** Gallery captions and accent must match the design at the viewport being checked. */
export function galleryDetailFaults(actual, { width, inset, tolerance = 8 }) {
  const faults = [];
  if (Math.abs(actual.width - width) >= 2) faults.push(`viewport ${actual.width}px instead of ${width}px`);
  if (!actual.goldLine || actual.darkRuleVisible) faults.push('expected one visible native gold accent line');
  for (const pill of actual.pills) {
    if (!pill.inside || !pill.singleBackground) faults.push(`${pill.text}: expected one visible pill entirely inside its photo`);
    if (pill.text !== pill.text.toUpperCase() || pill.lines !== 1) faults.push(`${pill.text}: expected uppercase on one line`);
    if (Math.abs(pill.left - inset) > tolerance || Math.abs(pill.bottom - inset) > tolerance) faults.push(`${pill.text}: insets ${pill.left}/${pill.bottom}px, design ${inset}/${inset}px`);
  }
  return faults;
}
