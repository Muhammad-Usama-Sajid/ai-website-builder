// CHECK VERSION 10 (owner, 14 Dec 2026, knowledge/PLAN.md steps 2 + 7: "I never asked for a 100% match with the design";
// alexmorgan had 1,329 open gate items on 5 pages, ~74% pure pixel compares with the design, and the owner's real faults
// were buried in them; orla stopped on 5 questions where a design number and an owner rule pulled apart).
// For a site judged with v10 (and later), pure DESIGN-NUMBER compares are NOTES: written in the report, never open,
// never blocking, never in the work list. What the eye sees as wrong WITHOUT the design keeps blocking. A site started
// on v8 / v9 is judged exactly as before (the functions below change nothing for version < 10). Pure module.

/** THE PRIORITY TABLE (owner, 14 Dec 2026): when two checks pull apart, the higher rank wins and the lower item is
 *  dropped (a note); work never stops on such a pair. */
export const PRIORITY_TABLE = [
  { rank: 1, who: 'owner rule', what: 'the hard rules, the owner\'s rule book (knowledge/RULE-BOOK.md) and the eye checks made from his words: LOOK box-edge / button-gap / phone-space / one-word-line / broken-word / overlap / spill, BASIC kinds, CODE RULE, missing parts, links' },
  { rank: 2, who: 'the design\'s number', what: 'a place, gap, size, line count or space measured on the approved design (a NOTE from v10 on)' },
  { rank: 3, who: 'the tool\'s default', what: 'a value the tool chose when neither rule nor design says (e.g. a tolerance)' },
];

/** The kinds of the FINISH GATE that are pure design-number compares (v10: notes). */
export const V10_NOTE_ITEM = new RegExp([
  // the original design vs the built page: numbers only (a MISSING part, a BASIC fault, CENTRE, COLOUR, BUTTON look,
  // LIST lines, OVERLAP stay blockers)
  String.raw`^ORIGINAL STRICT \d+px s\d+ (?:GAP|PLACE|SIZE|ALIGN|SECTION HEIGHT|LINE HEIGHT|SPACE BELOW|LINE BREAKS|TEXT SIZE|LETTER SPACING|WIDTH)\b`,
  String.raw`^ORIGINAL LENGTH\b`,
  // design-match numbers
  String.raw`^SPACE (?:GAP|BOTTOM|TOP|HEIGHT) \d+px\b`, String.raw`^ACCORDION OPEN SPACE GAP\b`,
  String.raw`^CARD PADDING \d+px\b`, String.raw`^WRAP \d+px\b`, String.raw`^ALIGN \d+px\b`, String.raw`^LINE LENGTH \d+px\b`,
  String.raw`^HAIRLINE PLACE \d+px\b`, String.raw`^HERO TOP \d+px\b`, String.raw`^TEXT SIZE \d+px\b`, String.raw`^ICON SIZE \d+px\b`,
  String.raw`^SHADOW SHAPE \d+px\b`, String.raw`^FOCAL POINT \d+px\b`, String.raw`^UNDERLINE SPAN \d+px\b`, String.raw`^LINE BREAK \d+px\b`,
].join('|'));

/** The kinds of the TEST-BUILD gate (scripts/grid-design.mjs blockingFault) that are pure design-number compares. */
export const V10_NOTE_KINDS = ['PLACE', 'TEXT SIZE', 'SIZE', 'SECTION HEIGHT', 'PHONE GAP', 'PHONE SPACE BELOW', 'PHONE ALIGN'];

/** The rules check version 10 adds (CHECKS.md "CHECK VERSION 10"; part of the fingerprint). */
export const V10_RULES = [
  'design-number compares are NOTES (never open, never blocking): V10_NOTE_ITEM in the finish gate, V10_NOTE_KINDS in the test-build gate',
  'PRIORITY TABLE: owner rule > the design\'s number > the tool\'s default; the lower item of a pair is dropped',
  'phone TEXT NARROW in a card: the room ends one grid column inside the card edge',
  'a thin line (a shape with one side 40px or more) is content for phone-space',
  'WORK LIST: the blocking items biggest first, 15 printed first (the rest still block)',
];

export const isV10 = (version) => Number(version) >= 10;
/** Is this finish-gate item a pure design-number compare? */
export const isDesignNumberItem = (text) => V10_NOTE_ITEM.test(String(text ?? '').replace(/^~\s*/, ''));

/** The rank of an item in the priority table (1 owner rule, 2 design number, 3 tool default). */
export const priorityOf = (text) => (isDesignNumberItem(text) ? 2 : /^\s*(?:TOOL DEFAULT|NOTE)\b/.test(String(text)) ? 3 : 1);

/** v10 split of the open items: { open (blocking), notes }. version < 10: everything stays open (as before). */
export function v10Split(open, { version } = {}) {
  const list = [...(open ?? [])];
  if (!isV10(version)) return { open: list, notes: [] };
  const notes = []; const keep = [];
  for (const t of list) (priorityOf(t) === 1 ? keep : notes).push(t);
  return { open: keep, notes };
}

/** The size of an item for the work list: the kind's weight, then its biggest px number. */
export function itemWeight(text) {
  const s = String(text);
  const w = /\b(?:MISSING|BROKEN|DEAD BUTTON|LINK (?:broken|not clickable|lands)|CODE RULE|HIDDEN|DID NOT RUN|OVERLAP)\b|\bLOOK \d+px (?:broken-word|overlap|spill|card-overflow|page-wider|face-cut)\b/.test(s) ? 3 : /^(?:LOOK|BASIC|ORIGINAL STRICT \d+px s\d+ (?:BASIC|CENTRE|BUTTON))/.test(s) ? 2 : 1;
  const px = Math.max(0, ...[...s.matchAll(/(-?\d+(?:\.\d+)?)px/g)].map((m) => Math.abs(Number(m[1]))).filter((n) => n < 5000));
  return w * 10000 + px;
}
/** THE WORK LIST (v10): blocking items biggest first; `first` = the ones printed first, `rest` = how many more. */
export function workList(open, { n = 15 } = {}) {
  const sorted = [...(open ?? [])].sort((a, b) => itemWeight(b) - itemWeight(a));
  return { first: sorted.slice(0, n), rest: Math.max(0, sorted.length - n), sorted };
}
