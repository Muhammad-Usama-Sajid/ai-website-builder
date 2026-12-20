// CHECK VERSION 13 (owner, 18 Dec 2026, inbox line 12:10: "the faults of my 26 orla screenshots must never happen on
// future sites. v12 checks only 6 of them. Make the other 8 real blocking checks"). From knowledge/CHECK-BACKLOG.md part
// "Check v13 ideas" and data/clients/mz3b4958f15b/pages/finish/owner-look-2026-12-17/LIST.md. Only for sites judged
// with v13 (a v8-v12 site is judged exactly as before; a running site moves only on the owner's word,
// check-version.mjs move). Like v12, every rule measures the BUILT PAGE itself (what the eye sees, v10 priority 1);
// the limits are the owner's numbers from the backlog. The pure rules below are sent into the page by quick-measure.mjs
// (each self-contained: no outside names); the cross-width and cross-page ones run in Node (quick.mjs).

/** The rules check version 13 adds (CHECKS.md "CHECK VERSION 13"; part of the fingerprint). */
export const V13_RULES = [
  'CUT PICTURE (pic-cut): a picture (not full width) whose drawn box runs past the page edge, on the phone also one that touches one page edge only; and a Fill crop on the phone that cuts over a fifth of the picture across (or down) where the computer shows it whole',
  'BUTTON INDENT (button-indent): the first button / link under a left-aligned text, in its column, with its drawn left edge more than 8px off the words\' left edge',
  'CARD WORDS FAR IN (card-inset): the words of a picture card (a card with its picture to both card sides) more than 32px in from the card edge on the phone, 64px on the computer',
  'LINK UNDERLINE COLOUR: the underline colour (as its own text colour, or another colour) is part of a link\'s look in "same kind, same look" (style-mismatch)',
  'ROOM ABOVE (room-above): the room above a picture, a card or a form (from the text above or the section top) over 1.5 x the page\'s usual room of that kind at that width AND 48px more',
  'FORM GAP (form-gap): the room from the words above a form to its first field over 1.5 x the page\'s usual gap between parts AND 48px more',
  'QUOTE CARD (quote-align): a short quote (a heading, italic or in quote marks, 1-2 lines) alone on its card (no picture, no button), set left: a quote card is centred',
  'SITE USUAL (site-gap): a gap between two stacked buttons / links under 3/4 of the site\'s usual (the median of the other pages, 3+ gaps) AND 8px less',
];

export const isV13 = (version) => Number(version) >= 13;

/** BUTTON INDENT (pure, self-contained): the button's drawn left edge vs the words' left edge above it. */
export function buttonIndented(off, max = 8) { return Number.isFinite(off) && Math.abs(off) > max; }

/** CARD WORDS FAR IN (pure, self-contained): the words' room from the picture card's edge. */
export function cardWordsFarIn(inset, phone) { return Number.isFinite(inset) && inset > (phone ? 32 : 64); }

/** QUOTE CARD (pure, self-contained): q = { quote (a heading / italic / quote marks / blockquote), lines, align, alone }. */
export function quoteNotCentred(q) { return !!q && !!q.quote && !!q.alone && q.lines >= 1 && q.lines <= 2 && /^(left|start|justify)$/.test(String(q.align)); }

/** ROOM ABOVE + FORM GAP (pure, self-contained): rooms = [{ sid, n, px, at: 'top' | 'inside', kind: 'picture' | 'card' |
 *  'form' | 'other', photo }] of one page at one width (px = the empty room above that part). The usual room = the
 *  median of the rooms of the same place (top / inside) that have room (3 needed; background-photo sections left out).
 *  A picture / card / form room over share x the usual AND extra more is returned with { usual }. */
export function roomAboveFaults(rooms, { share = 1.5, extra = 48 } = {}) {
  const seen = (rooms ?? []).filter((r) => r && !r.photo && Number.isFinite(r.px));
  const usualOf = (at) => { const has = seen.filter((r) => r.at === at).map((r) => r.px).filter((p) => p > 0).sort((x, y) => x - y); return has.length < 3 ? null : has[Math.floor((has.length - 1) / 2)]; };
  const usual = { top: usualOf('top'), inside: usualOf('inside') };
  return seen.filter((r) => /^(picture|card|form)$/.test(r.kind) && usual[r.at] != null && r.px > Math.max(share * usual[r.at], usual[r.at] + extra)).map((r) => ({ ...r, usual: usual[r.at] }));
}

/** CUT PICTURE, the crop (pure; Node, after all widths are measured): res = { [width]: { pics: [{ id, src, W, H, cL, cR,
 *  cT, cB, L, T, px, py, nw, nh }] } }. A picture on the PHONE (under 600px) whose crop shows under minShare of the
 *  picture across (or down) while the widest computer width shows the same picture (same block) at least wholeShare
 *  of it that way = a fault { w, id, px (the % cut), text }. Pictures without a natural size are left out. */
export function cropCutFaults(res, { minShare = 0.8, wholeShare = 0.95 } = {}) {
  const widths = Object.keys(res ?? {}).map(Number).filter((w) => res[w]?.pics);
  const wide = widths.filter((w) => w >= 600).sort((a, b) => b - a)[0];
  if (!wide) return [];
  const shares = (p) => {
    if (!(p?.nw > 0 && p?.nh > 0 && p.W > 0 && p.H > 0)) return null;
    const s = Math.max(p.W / p.nw, p.H / p.nh); const dw = p.nw * s; const dh = p.nh * s;
    return { x: Math.min(1, (Math.min(p.cR, p.L + p.W) - Math.max(p.cL, p.L)) / dw), y: Math.min(1, (Math.min(p.cB, p.T + p.H) - Math.max(p.cT, p.T)) / dh) };
  };
  const out = [];
  for (const w of widths.filter((x) => x < 600)) {
    for (const p of res[w].pics) {
      const big = res[wide].pics.find((q) => q.id === p.id && q.src === p.src); const a = shares(p); const b = big && shares(big);
      if (!a || !b) continue;
      for (const [k, side] of [['x', 'sides'], ['y', 'top / bottom']]) {
        if (a[k] < minShare && b[k] >= wholeShare) { out.push({ w, type: 'pic-cut', ids: p.id, px: Math.round((1 - a[k]) * 100), text: `the phone crop cuts ${Math.round((1 - a[k]) * 100)}% of the picture (its ${side}); ${wide}px shows it whole` }); break; }
      }
    }
  }
  return out;
}

/** SITE USUAL (pure; Node): mine = [{ a, c, px }] stacked button pairs of this page at one width; others = the gaps of
 *  the site's OTHER pages at that width. Under share x the median (3+ gaps) AND less px under it = a fault. */
export function siteGapFaults(mine, others, { share = 0.75, less = 8, min = 3 } = {}) {
  const has = (others ?? []).filter((g) => Number.isFinite(g) && g > 0).sort((x, y) => x - y);
  if (has.length < min) return [];
  const usual = has[Math.floor((has.length - 1) / 2)];
  return (mine ?? []).filter((p) => Number.isFinite(p?.px) && p.px < share * usual && usual - p.px >= less).map((p) => ({ ...p, usual }));
}

/** The look kinds v13 adds (all blocking LOOK items). */
export const V13_KINDS = /^(pic-cut|button-indent|card-inset|room-above|form-gap|quote-align|site-gap)$/;
