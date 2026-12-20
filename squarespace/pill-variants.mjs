// PILL VARIANTS BY NAME (15 Dec 2026, TOOL FIX "LIVE-SITE PAGE-ONLY pills"; first need: a live page-only site whose
// approved design has 3 pill looks next to each other: white photo labels, a FILLED status pill in a second colour and
// OUTLINE tags / labels in a thin frame). Before, site.json colours.pill held ONE fill (html-to-layout.mjs refused a
// second filled colour) and an outline pill had no writer (the labels part cannot tell a pill from an eyebrow label).
//
// site.json colours.pill = { fill, text }                      the DEFAULT pill (the look kit part "native component: pill")
//                          + variants: { <name>: VARIANT }     more pill looks, each by its NAME
//   VARIANT (filled)  = { fill: <palette name>, text: <palette name> }
//   VARIANT (outline) = { outline: <palette name>, text: <palette name>, alpha?: 0-1 (the frame's strength, default 1) }
//   either may add      mark: <palette name>   (a small diamond before the words, as a design draws "◆ LABEL")
// A text block of the list: Monospace in a text card (Background on) + "pill": "<name>" (no "pill" = the default pill).
// An outline pill is a text card too (its card fill = the frame colour, so the editor shows a pill); its page CSS makes
// it see-through with the frame. The look is written BY BLOCK ID after the save (like the gradient cards):
//   - a LIVE PAGE-ONLY site: a "page kit:" part in the page's own CSS (squarespace/live-page-only.mjs, accepted there);
//   - a site-wide CSS site: the owner's permission "pills" is SITE-WIDE only, so layout-check.mjs refuses a named variant
//     there until he allows the pills kind by block id (question Q-PILL-VARIANTS-SITEWIDE).
// The drawing (grid page) draws the same declarations on .fe-block[data-pill="<name>"] (ONE rule for design and build).

export const DEFAULT_PILL = 'default';
const NAME_RX = /^[a-z][a-z0-9-]{0,30}$/;
const HEX_RX = /^#[0-9A-Fa-f]{6}$/;

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16));
const rgba = (hex, a) => `rgba(${rgbOf(hex).join(',')},${a})`;
const lum = (hex) => { const [r, g, b] = rgbOf(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };

/** A palette name of the colour plan as #RRGGBB (upper case), or null. */
const hexOfName = (colours, name) => { const h = colours?.palette?.[name]; return HEX_RX.test(String(h)) ? String(h).toUpperCase() : null; };

/**
 * Every pill look of a site by name (pure): { default?: {...}, <name>: {...} }, each { kind: 'fill' | 'outline', fill,
 * outline, text, alpha, mark } with palette NAMES, plus hex: { fill, outline, text, mark } (#RRGGBB or null).
 */
export function pillVariantsOf(site) {
  const c = site?.colours ?? {}; const p = c.pill; const out = {};
  if (!p || typeof p !== 'object') return out;
  const one = (v) => {
    const kind = v.outline != null ? 'outline' : 'fill';
    const r = { kind, text: v.text ?? null, ...(kind === 'fill' ? { fill: v.fill ?? null } : { outline: v.outline, alpha: v.alpha ?? 1 }), ...(v.mark ? { mark: v.mark } : {}) };
    r.hex = { fill: kind === 'fill' ? hexOfName(c, r.fill) : null, outline: kind === 'outline' ? hexOfName(c, r.outline) : null, text: hexOfName(c, r.text), mark: r.mark ? hexOfName(c, r.mark) : null };
    return r;
  };
  if (p.fill != null || p.text != null) out[DEFAULT_PILL] = one({ fill: p.fill, text: p.text });
  for (const [n, v] of Object.entries(p.variants ?? {})) if (v && typeof v === 'object') out[n] = one(v);
  return out;
}

/** The faults of colours.pill.variants (pure; the default { fill, text } is judged by layout-check as before). */
export function pillVariantFaults(colours) {
  const vs = colours?.pill?.variants; if (vs == null) return [];
  if (typeof vs !== 'object' || Array.isArray(vs)) return ['colours.pill.variants: { <name>: { fill, text } | { outline, text, alpha } }'];
  const f = [];
  for (const [n, v] of Object.entries(vs)) {
    const at = `colours.pill.variants.${n}`;
    if (!NAME_RX.test(n) || n === DEFAULT_PILL) { f.push(`${at}: a variant name is lower case words with dashes (not "${DEFAULT_PILL}": that is colours.pill itself)`); continue; }
    if (!v || typeof v !== 'object') { f.push(`${at}: { fill, text } or { outline, text, alpha }`); continue; }
    for (const k of Object.keys(v)) if (!['fill', 'outline', 'text', 'alpha', 'mark', 'about'].includes(k)) f.push(`${at}: field "${k}" (fill or outline, text, alpha, mark, about)`);
    if (v.fill != null && v.outline != null) f.push(`${at}: a pill is filled OR outlined (fill or outline, not both)`);
    if (v.fill == null && v.outline == null) f.push(`${at}: fill (a filled pill) or outline (a framed pill) is missing`);
    for (const k of ['fill', 'outline', 'text', 'mark']) if (v[k] != null && !hexOfName(colours, v[k])) f.push(`${at}: ${k} "${v[k]}" is not a name in colours.palette`);
    if (v.text == null) f.push(`${at}: text (the words' colour) is missing`);
    if (v.alpha != null && (v.outline == null || !(typeof v.alpha === 'number' && v.alpha > 0 && v.alpha <= 1))) f.push(`${at}: alpha (0-1, more than 0) is the strength of an OUTLINE frame only`);
    if (v.fill != null && hexOfName(colours, v.fill) && hexOfName(colours, v.text)) {
      const r = contrast(hexOfName(colours, v.text), hexOfName(colours, v.fill));
      if (r < 4.5) f.push(`${at}: text ${v.text} on ${v.fill} = ${r}:1 contrast (at least 4.5:1)`);
    }
  }
  return f;
}

/** The FILLED variant whose words and fill are these colours (#RRGGBB), the default first; null = none (pure). */
export function filledVariantOf(site, { text, fill }) {
  const T = String(text ?? '').toUpperCase(); const F = String(fill ?? '').toUpperCase();
  for (const [n, v] of Object.entries(pillVariantsOf(site))) if (v.kind === 'fill' && v.hex.text === T && v.hex.fill === F) return n;
  return null;
}

/**
 * The CSS rules of ONE variant on the label(s) under `root` (pure): root = ".fe-block-<id>" (the built block) or
 * '.fe-block[data-pill="<name>"]' (the drawing). The pill's shape (height, padding, corners) stays the kit part's
 * ("native component: pill"); a variant sets only its colours, frame and mark. '' for an unknown or broken variant.
 */
export function pillVariantRules(root, v) {
  if (!v?.hex?.text) return '';
  const pre = `${root} .sqs-html-content > pre`;
  const rules = [];
  if (v.kind === 'fill') {
    if (!v.hex.fill) return '';
    rules.push(`${pre} { background: ${v.hex.fill} !important; box-shadow: inset 0 0 0 1px ${rgba(v.hex.text, 0.16)} !important; }`);
  } else {
    if (!v.hex.outline) return '';
    rules.push(`${pre} { background: transparent !important; box-shadow: inset 0 0 0 1px ${rgba(v.hex.outline, Math.round((v.alpha ?? 1) * 100) / 100)} !important; }`);
  }
  // THE PILL SHAPE (15 Dec 2026, Northwind collaboration gate: a live PAGE-ONLY site has no site-wide pill part, so the
  // variants drew flat 17px bars with square corners across the whole block): the same shape as the kit's pill part
  // (inline flow, not flex: flex made each inline part of the words its own item at its own height, so the words
  // measured as 2 lines and lost the spaces between parts; one line box keeps them on one real line). 15 Dec 2026
  // (Northwind exploration phone): an 18px line + 6px padding = the same 30px pill on one line, and a pill that wraps
  // (phone "Programme in development") keeps normal line spacing (a 30px line height drew its 2 lines 30px apart)
  rules.push(`${pre} { display: block !important; width: fit-content !important; box-sizing: border-box; min-height: 30px; line-height: 18px !important; margin: 0; padding: 6px 14px !important; border-radius: 15px !important; }`);
  rules.push(`${pre}[style*="center"] { margin-left: auto; margin-right: auto; }`);
  // the card itself stays see-through (the pill hugs its words, as the kit part does for the default pill)
  rules.push(`${root} .sqs-background-enabled, ${root}.sqs-background-enabled { background-color: transparent !important; box-shadow: none !important; }`);
  rules.push(`${pre}, ${pre} * { color: ${v.hex.text} !important; }`);
  if (v.hex.mark) rules.push(`${pre}::before { content: ""; display: inline-block; flex: none; width: 5px; height: 5px; margin-right: 10px; background: ${v.hex.mark}; transform: rotate(45deg); vertical-align: middle; }`);
  return rules.join('\n');
}

const DRAWING_HEADING = 'drawing: pill variants by name (site.json colours.pill.variants; squarespace/pill-variants.mjs)';
/** The drawing's CSS of every named variant (pure; '' without variants): the grid page shows what the build writes. */
export function drawingPillCss(site) {
  const vs = Object.entries(pillVariantsOf(site)).filter(([n]) => n !== DEFAULT_PILL);
  if (!vs.length) return '';
  return [`/* ${DRAWING_HEADING} */`, ...vs.map(([n, v]) => pillVariantRules(`.fe-block[data-pill="${n}"]`, v)).filter(Boolean), `/* end ${DRAWING_HEADING} */`].join('\n');
}
/** A grid page's kit style with the CURRENT pill variants part (pure): an older part is replaced, none = taken out. */
export function withPillsPart(html, css) {
  const h = DRAWING_HEADING.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
  const old = new RegExp(`\\n?/\\*\\s*${h}\\s*\\*/[\\s\\S]*?/\\*\\s*end ${h}\\s*\\*/`, 'g');
  return String(html).replace(/(<style id="look-kit">)([\s\S]*?)(<\/style>)/, (m, a, body, z) => {
    const kept = body.replace(old, '').replace(/\n+$/, '');
    if (!css && kept === body.replace(/\n+$/, '')) return m;
    return `${a}${kept}${css ? `\n${String(css).trim()}` : ''}\n${z}`;
  });
}

/** block id -> variant name from a pill variants part the build wrote (pure; its marker comments). */
export const pillNamesOf = (css) => Object.fromEntries([...String(css ?? '').matchAll(/\/\*\s*pill ([a-z][a-z0-9-]*): block ([\w-]+)\s*\*\//g)].map((m) => [m[2], m[1]]));
export const pillVariantsHeading = (page) => `${page} > pill variants (block list)`;
/**
 * The page part of the built pill variants (pure): blocks = [{ id, pill }] (the REAL block ids after the save).
 * '' when no block has a named variant. Throws on a name the site does not have (the list check refuses it first).
 */
export function pillVariantsPart(blocks, site, page) {
  const vs = pillVariantsOf(site); const rules = [];
  for (const b of blocks ?? []) {
    if (!b?.pill || b.pill === DEFAULT_PILL) continue;
    const v = vs[b.pill]; if (!v) throw new Error(`pill variant "${b.pill}" is not in site.json colours.pill.variants`);
    if (!b.id) throw new Error(`the pill "${b.pill}" was not found once on the saved page (no block id)`);
    // (a marker comment inside the first rule names the variant: the live read-back gives the name back, squarespace/live-back.mjs;
    // a comment between rules would be read as a part heading)
    const r = pillVariantRules(`.fe-block-${b.id}`, v); if (r) rules.push(r.replace('{ ', `{ /* pill ${b.pill}: block ${b.id} */ `));
  }
  if (!rules.length) return '';
  const h = pillVariantsHeading(page);
  return `/* ${h} (start) */\n${rules.join('\n')}\n/* end: ${h} */`;
}
