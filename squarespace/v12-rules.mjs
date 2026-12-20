// CHECK VERSION 12 (owner, 17 Dec 2026, after his orla look review of 26 screenshots: "Yes fix orla but these kind
// of faults never happens again"). Every fault he showed had passed the checks: a red label line over the label's words at
// 1024 on all 5 pages (the overlap rule needs 2px each way, a 1px line never counts; and at 1000 only line breaks were
// kept), a link drawn 10% smaller by a block Scale (the same-look rule read the font size only), a phone button pair with
// almost no room between, a button and a link side by side not level, far too much room under a section's last part
// (the design had it, so the design compare passed it). Plus the ring fix that waited for a new version
// (Q-RING-NOT-CARD, 16 Dec). Only for sites judged with v12 (a v8-v11 site is judged exactly as before; a running site
// moves only on the owner's word, check-version.mjs move). The pure rules below are sent into the page by
// quick-measure.mjs (each self-contained: no outside names).

/** The rules check version 12 adds (CHECKS.md "CHECK VERSION 12"; part of the fingerprint). */
export const V12_RULES = [
  'LINE ON TEXT: a thin line (a thin shape or a divider line) crossing the WORDS of a text, at every width measured, 1000 included (line-on-text)',
  'AT 1000 also the overlaps: two parts on each other (overlap) and a line on words count at 1000, not only line breaks (owner F2 kept: no other look kind at 1000)',
  'DRAWN SIZE: a Scale on a link / button (or its block) is part of its look in "same kind, same look" (style-mismatch)',
  'BUTTON STACK (phone): two buttons / links stacked with under 10px between their drawn parts (frame / fill, else words and their line) (button-stack)',
  'BUTTON LEVEL (computer): a button and a link side by side whose words are more than 6px apart in height (button-level)',
  'BOTTOM ROOM: a section whose room under its last part is over 1.5 times the page\'s usual room at that width AND 48px more (bottom-room; sections with a background photo do not count)',
  'A NUMBER IN ITS OWN RING (a small circle / oval shape) is no card text (box-edge; Q-RING-NOT-CARD 16 Dec 2026)',
];

export const isV12 = (version) => Number(version) >= 12;

/** The look kinds kept at 1000 for a v12 site (the line breaks of v11 + the overlaps). */
export const V12_KEEP_AT_1000 = /^(one-word-line|broken-word|line-on-text|overlap)$/;
/** ... the same as finish-gate item text ("LOOK 1000px <kind> ..."). */
export const V12_ITEMS_AT_1000 = /^LOOK 1000px (line-on-text|overlap)\b/;

/** BUTTON STACK (pure, self-contained): the room between two stacked buttons' drawn parts is too small. */
export function buttonStackTight(gap, min = 10) { return Number.isFinite(gap) && gap < min; }

/** BUTTON LEVEL (pure, self-contained): the words of a button and the link beside it are not level. */
export function buttonsNotLevel(off, max = 6) { return Number.isFinite(off) && off > max; }

/** BOTTOM ROOM (pure, self-contained): bottoms = [{ sid, n, px, photo }] of one page at one width (px = room under the
 *  last part). The usual room = the median of the sections that have room (photo sections left out; 3 needed). A
 *  section over 1.5 x the usual AND 48px more is returned with { usual }. */
export function bottomRoomFaults(bottoms, { share = 1.5, extra = 48 } = {}) {
  const seen = (bottoms ?? []).filter((r) => r && !r.photo && Number.isFinite(r.px));
  const has = seen.map((r) => r.px).filter((p) => p > 0).sort((x, y) => x - y);
  if (has.length < 3) return [];
  const usual = has[Math.floor((has.length - 1) / 2)];
  const limit = Math.max(share * usual, usual + extra);
  return seen.filter((r) => r.px > limit).map((r) => ({ ...r, usual }));
}
