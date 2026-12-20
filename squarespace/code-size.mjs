// SMALL CODE BLOCKS (owner, 6 Dec 2026: "small code blocks (icons, arrows, small floating cards, not whole code
// sections) need NO per-item OK from the owner. Allowed in medium numbers per page. Only whole code sections need the
// owner's OK"). One rule for every check that judges code blocks (code-rules.mjs hidden styling, sqsp-map.mjs native
// first): a code block is SMALL when the code blocks of its section cover less than half of the section on desktop
// (the same rule as scripts/layout-check.mjs isCodeSection). Pure.

/** A whole code section = its code blocks cover at least this share of the section's content area on desktop. */
export const CODE_SECTION_SHARE = 0.5;
/** Small code blocks per page that pass without a per-item OK ("medium numbers per page"). */
export const SMALL_CODE_MAX = 10;

/** The ids (content.value.id) of the page's SMALL code blocks: Set. */
export function smallCodeIds(doc) {
  const small = new Set();
  for (const s of (doc?.regions ?? []).flatMap((r) => r.sections ?? [])) {
    const gc = s?.fluidEngineContext?.gridContents; const rows = s?.fluidEngineContext?.gridSettings?.breakpointSettings?.desktop?.rows;
    if (!Array.isArray(gc) || !rows) continue;
    // a code block's html: content.value.value.html with no text engine
    const codes = gc.filter((g) => typeof g?.content?.value?.value?.html === 'string' && g.content.value.value.engine == null && g.content.value.id);
    let area = 0;
    for (const g of codes) {
      const l = g.layout?.desktop; if (!l?.start || !l?.end || l.visible === false) continue;
      const [c1, c2, r1, r2] = [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2];
      area += Math.max(0, Math.min(c2, 26) - Math.max(c1, 2)) * Math.max(0, r2 - r1);
    }
    // only a block with a desktop place can be judged; an embed (iframe, form, media) has its own native block: never small
    const judged = codes.filter((g) => g.layout?.desktop?.start && !/<(iframe|script|embed|object|video|audio|form)\b/i.test(String(g.content.value.value.html)));
    if (area < CODE_SECTION_SHARE * 24 * rows) for (const g of judged) small.add(String(g.content.value.id));
  }
  return small;
}
