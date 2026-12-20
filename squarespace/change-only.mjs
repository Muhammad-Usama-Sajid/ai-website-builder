// CHANGE-ONLY FROM A LIST (owner 9 Dec 2026: "No rebuild. BUILD the change-only step, general, with tests, proven on a
// practice page first"). An EXISTING page is fixed in place: the new list is turned into a change job that touches ONLY
// the blocks that differ from the live page; every other block stays as it is (quick.mjs reads the whole page back,
// so a block that changed without being named fails the save).
//
// How (pure): the full build's change list (build-from-layout.mjs jobFor: per section "remove every block, add the
// list's blocks") is applied to a COPY of the live page document with the save's own code (layout-changes.mjs), so the
// wanted blocks are exactly what a full build makes. Then each section is compared with the live one:
//   the same block (content and place)             -> left alone
//   the same content in another place / alignment   -> MOVED (its id stays)
//   the same kind, new words / values               -> CHANGED IN PLACE (its id stays; the save's try shows it)
//   anything else (another kind)                     -> the live block REMOVED, the list's block ADDED
// The section settings of the list (rows, gaps, theme, height, anchor, divider, background photo) are written as the
// full build writes them. A list with another number of grid sections, or with unit copies, is refused (change-only
// cannot do it: STOP and tell the owner, CLAUDE.md).
import { applyLayoutChanges, toLines } from './layout-changes.mjs';
import { canon, gridSections } from './page-data-blocks.mjs';

/** A block's value without its ids (a new block gets new ids; its content is what counts). Pure. */
export const withoutIds = (v) => (Array.isArray(v) ? v.map(withoutIds)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'id').map(([k, x]) => [k, withoutIds(x)])) : v);
const contentKey = (g) => JSON.stringify(canon(withoutIds(g.content?.value ?? {})));
// a switched-off pin (the editor writes stickyScroll { enabled: false }, a block made by hand) = no pin (18 Dec 2026)
const layoutKey = (g) => { const l = structuredClone(g.layout ?? {}); for (const d of ["desktop", "mobile"]) if (l[d]?.stickyScroll && l[d].stickyScroll.enabled !== true) delete l[d].stickyScroll; return JSON.stringify(canon(l)); };

/** The move that gives the live block the wanted block's layout, or null when a move cannot (pure). */
export function moveOf(live, want) {
  const W = want.layout ?? {}; const id = String(live.content.value.id);
  const b = { id, d: toLines(W.desktop), m: toLines(W.mobile) };
  if (W.desktop?.verticalAlignment) b.dva = W.desktop.verticalAlignment;
  if (W.mobile?.verticalAlignment) b.va = W.mobile.verticalAlignment;
  if (W.desktop?.zIndex != null) b.dz = W.desktop.zIndex;
  if (W.mobile?.zIndex != null) b.mz = W.mobile.zIndex;
  if (typeof W.mobile?.visible === 'boolean') b.mvis = W.mobile.visible;
  for (const [k, dev] of [['dpin', 'desktop'], ['mpin', 'mobile']]) {
    const st = W[dev]?.stickyScroll; if (st) b[k] = st.enabled ? { position: st.position, offset: st.offset?.value ?? 0 } : false;
  }
  if (!b.d || !b.m) return null;
  // the move tried on a copy with the save's own code: only a move that gives exactly the wanted layout is used
  const g = triedOn(live, b);
  return g && layoutKey(g) === layoutKey(want) ? b : null;
}
/** A block change tried on a copy of the live block with the save's own code (layout-changes.mjs); null on an error. */
function triedOn(live, b) {
  const g = structuredClone(live);
  const doc = { regions: [{ sections: [{ id: 'x', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: {}, desktop: {} } }, gridContents: [g] } }] }] };
  try { applyLayoutChanges(doc, { sections: [{ n: 1, blocks: [b] }] }); } catch { return null; }
  return g;
}
/** A CHANGE IN PLACE (the same block id, the same kind: new words / values, and its place): the try of the save shows
 *  it (a removed + added block leaves a hole in the try, which reads as a new fault). Used only when it gives EXACTLY
 *  the wanted block (content and layout); else null (then the block is replaced). Pure. */
export function changeOf(live, want) {
  if (live.content?.value?.definitionName !== want.content?.value?.definitionName) return null;
  const mv = moveOf(live, want) ?? null; if (!mv) return null;
  const wv = structuredClone(want.content.value.value ?? {});
  const b = { ...mv, value: wv };
  if (typeof wv.html === 'string') b.html = wv.html; // the try shows html changes (texts, code)
  const g = triedOn(live, b);
  return g && contentKey(g) === contentKey(want) && layoutKey(g) === layoutKey(want) ? b : null;
}

const SECTION_KEYS = ['n', 'id', 'desktopRows', 'mobileRows', 'rowGap', 'columnGap', 'styles', 'customId', 'backgroundImageId', 'divider'];

/**
 * The change-only job's sections (pure). live = the live page document, full = the full build's changes
 * ({ sections: [{ n, id, remove: [every live block id], add: [parts], ...settings }] }).
 * -> { sections, counts: { same, moved, removed, added }, lines: [one line per touched block] }
 */
export function changeOnlySpec(live, full) {
  const L = gridSections(live);
  // the full build's extra live sections (jobFor: remove only, no settings) would be emptied: not a change-only job
  const extra = (full.sections ?? []).filter((sc) => !('styles' in sc));
  if (extra.length) throw new Error(`CHANGE-ONLY CANNOT: the live page has ${extra.length} grid section(s) more than the list (a section would be emptied): STOP and tell the owner`);
  const want = structuredClone(live); applyLayoutChanges(want, full);
  const W = gridSections(want);
  const counts = { same: 0, moved: 0, changed: 0, removed: 0, added: 0 }; const lines = [];
  const sections = (full.sections ?? []).map((sc) => {
    const lv = L[sc.n - 1]?.fluidEngineContext?.gridContents ?? []; const wv = W[sc.n - 1]?.fluidEngineContext?.gridContents ?? [];
    const adds = sc.add ?? [];
    if (wv.length !== adds.length) throw new Error(`section ${sc.n}: the list makes ${wv.length} block(s) from ${adds.length} part(s): cannot pair them (change-only refused)`);
    const used = new Set(); const state = new Array(wv.length).fill(null); const blocks = [];
    // 1. the same block, same place: nothing to do
    wv.forEach((w, k) => { const i = lv.findIndex((g, j) => !used.has(j) && contentKey(g) === contentKey(w) && layoutKey(g) === layoutKey(w)); if (i >= 0) { used.add(i); state[k] = 'same'; } });
    // 2. the same content elsewhere: moved (the nearest live block of that content first)
    wv.forEach((w, k) => {
      if (state[k]) return;
      const cand = lv.map((g, j) => [g, j]).filter(([g, j]) => !used.has(j) && contentKey(g) === contentKey(w));
      const dist = (g) => { const a = toLines(g.layout?.desktop) ?? [0, 0, 0, 0]; const b = toLines(w.layout?.desktop) ?? [0, 0, 0, 0]; return a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0); };
      for (const [g, j] of cand.sort((p, q) => dist(p[0]) - dist(q[0]))) {
        const mv = moveOf(g, w); if (!mv) continue;
        used.add(j); state[k] = 'moved'; blocks.push(mv); lines.push(`s${sc.n}: MOVE ${kindOf(g)} ${mv.id.slice(-6)} ${JSON.stringify(toLines(g.layout?.desktop))} -> ${JSON.stringify(mv.d)}`); break;
      }
    });
    // 3. the same kind, nearest place: CHANGED IN PLACE (its id stays; the try shows it)
    wv.forEach((w, k) => {
      if (state[k]) return;
      const dist = (g) => { const a = toLines(g.layout?.desktop) ?? [0, 0, 0, 0]; const b = toLines(w.layout?.desktop) ?? [0, 0, 0, 0]; return a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0); };
      const cand = lv.map((g, j) => [g, j]).filter(([g, j]) => !used.has(j) && g.content?.value?.definitionName === w.content?.value?.definitionName).sort((p, q) => dist(p[0]) - dist(q[0]));
      for (const [g, j] of cand) {
        const ch = changeOf(g, w); if (!ch) continue;
        used.add(j); state[k] = 'changed'; blocks.push(ch); lines.push(`s${sc.n}: CHANGE ${kindOf(g)} ${ch.id.slice(-6)} ${JSON.stringify(toLines(g.layout?.desktop))}${ch.html ? ` "${String(ch.html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)}"` : ''}`); break;
      }
    });
    // 4. the rest: the live block off, the list's block on
    const remove = lv.filter((g, j) => !used.has(j)).map((g) => String(g.content.value.id));
    for (const g of lv.filter((x, j) => !used.has(j))) lines.push(`s${sc.n}: REMOVE ${kindOf(g)} ${String(g.content.value.id).slice(-6)} ${JSON.stringify(toLines(g.layout?.desktop))}`);
    const add = adds.filter((a, k) => !state[k]);
    for (const a of add) lines.push(`s${sc.n}: ADD ${a.type} ${JSON.stringify(a.d)}${a.html ? ` "${String(a.html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)}"` : a.text ? ` "${a.text}"` : ''}`);
    counts.same += state.filter((s) => s === 'same').length; counts.moved += state.filter((s) => s === 'moved').length; counts.changed += state.filter((s) => s === 'changed').length; counts.removed += remove.length; counts.added += add.length;
    const out = Object.fromEntries(SECTION_KEYS.filter((k) => k in sc).map((k) => [k, sc[k]]));
    return { ...out, ...(blocks.length ? { blocks } : {}), ...(remove.length ? { remove } : {}), ...(add.length ? { add } : {}) };
  });
  return { sections, counts, lines };
}
const kindOf = (g) => String(g.content?.value?.definitionName ?? '').replace('website.components.', '');
