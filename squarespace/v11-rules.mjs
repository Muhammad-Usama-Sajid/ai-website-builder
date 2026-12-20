// CHECK VERSION 11 (owner, 14 Dec 2026: "finish all in one please": every check that waited for a new version goes into
// ONE version, not one version per problem). Only for sites judged with v11 (a v8 / v9 / v10 site is judged exactly as
// before; a running site moves only on the owner's word, check-version.mjs move). Pure module + the in-page reader.
import { pageSpotItems } from './video-spots.mjs';
import { isV12, V12_KEEP_AT_1000, V12_ITEMS_AT_1000 } from './v12-rules.mjs';

/** The rules check version 11 adds (CHECKS.md "CHECK VERSION 11"; part of the fingerprint). */
export const V11_RULES = [
  'BASIC SQUASHED BUTTON (design compare, scripts/design-grid-match.mjs squashedButton): a button 10px+ lower and under 3/4 of the design\'s, or a framed / filled one under 30px; blocks in the finish gate ONLY from v11 (a v8-v10 site: the item is dropped there, as before)',
  'WIDTHS (owner 15 Dec 2026, F2: "In Squarespace we can only adjust a site for 2 layouts: desktop and mobile"): the look check, the header menu, the whole-page pictures and the side-by-side at 1440, 1000 and 390 only; at 1000 ONLY line breaks (one word alone on a line, a word broken in the middle)',
  'VIDEO SPOT IS A PICTURE: a picture with a TikTok / YouTube / Vimeo / Video / Reel label under it and no player in its section blocks (owner 14 Dec 2026: "few videos are still not actual videos"); the page not read = DID NOT RUN',
];

export const isV11 = (version) => Number(version) >= 11;

/** THE WIDTHS (owner 15 Dec 2026, F2 + his answer on the look check, the short-text fitter and the side-by-side: "limit
 *  all 3 to 1440, 390 and 1000 ... 1440 = desktop, 390 = mobile. These are the real checks. 1000 is only a safety check.
 *  It finds texts or buttons that break onto a second line"). v8-v10 sites keep their widths (passed in as old). */
export const V11_WIDTHS = [1440, 1000, 390];
export const BREAK_ONLY_WIDTH = 1000;
/** An item found AT 1000 (the look check 'LOOK 1000px kind', the side-by-side '... at 1000px ...'). */
export const AT_1000 = /^(ORIGINAL )?(LOOK|STRICT) 1000px |\bat 1000px\b/;
/** ... and the line-break kinds among them (kept; every other kind at 1000 is dropped). */
export const LINE_BREAK_KINDS = /^LOOK 1000px (one-word-line|broken-word)\b|LINE BREAK AT 1000/;
/** The look check's own measure (quick.mjs check): at 1000 only the LINE BREAKS are kept. Changes m and returns it. */
// v12 (owner 17 Dec 2026, v12-rules.mjs): a v12 site keeps the overlaps at 1000 too ({ v12: true })
export const breakOnlyAt1000 = (m, { v12 = false } = {}) => { if (m?.[1000]?.faults) m[1000].faults = m[1000].faults.filter((f) => (v12 ? V12_KEEP_AT_1000 : /^(one-word-line|broken-word)$/).test(f.type)); return m; };
export const widthsFor = (version, old) => (isV11(version) ? [...V11_WIDTHS] : [...old]);
/** The look items a site of this version is judged by: v11 = at 1000 only the line-break kinds. Pure. */
export const v11LookFilter = (items, { version } = {}) => (isV11(version) ? (items ?? []).filter((t) => !AT_1000.test(String(t)) || LINE_BREAK_KINDS.test(String(t)) || (isV12(version) && V12_ITEMS_AT_1000.test(String(t)))) : [...(items ?? [])]);

/** Finish-gate items that exist only from v11 (new kinds made by shared code, e.g. the design compare's basicFaults). */
export const V11_ONLY_ITEM = /\bBASIC SQUASHED BUTTON\b/;
/** The open items a site of this version is judged by: a v8-v10 site never sees a v11-only kind. */
export const v11Filter = (open, { version } = {}) => (isV11(version) ? [...(open ?? [])] : (open ?? []).filter((t) => !V11_ONLY_ITEM.test(String(t))));

/** The v11 items of the finish gate from the built page (readBuilt: spotSections). version < 11: none. */
export function v11GateItems(built, { version } = {}) {
  if (!isV11(version)) return [];
  const items = [];
  if (!Array.isArray(built?.spotSections)) items.push('DID NOT RUN: video spots (the built page was not read; check again)');
  else items.push(...pageSpotItems(built.spotSections));
  return items;
}
