// LOOK RULES (owner review of the Wellness build, 6 Dec 2026; every site): the general look faults he found on all 13
// pages, as ONE generic module: the site's shadow levels (the kit) + pure checks on a page document and on the page's
// CSS. Used by scripts/design-vs-built.mjs (the finish gate step "original") and by the page generators / the build
// (design-options.mjs shadow levels). Nothing site-specific: tints come from the arguments.
//
// His words: "SHADOWS: keep shadows where the design has them, but they must look like the ORIGINAL design: soft,
// light and elegant ... low opacity, large soft blur, small downward offset, tinted with the section's own colour (not
// dark grey-green), no hard edge. One or two shadow levels for the whole site." "BLUR: never on normal shapes ... only
// for glow shapes." "BORDERS: too dark. Lower the opacity a lot."

/** The site's TWO shadow levels = Squarespace's native Drop Shadow (angle 90 = below). Colour = the section's tint. */
export const SHADOW_LEVELS = {
  soft: { angle: 90, distance: 8, blur: 28, alpha: 0.10 },
  lift: { angle: 90, distance: 14, blur: 44, alpha: 0.14 },
};
/** What a shadow may be at most (a little over the "lift" level) / at least (soft blur). */
export const SHADOW_MAX_ALPHA = 0.16; export const SHADOW_MIN_BLUR = 20; export const SHADOW_MAX_DISTANCE = 18;
/** A border line darker than this alpha (when the colour itself is not light) is "too dark". */
export const BORDER_MAX_ALPHA = 0.3;
/** A glow's blur is at least this (px); a smaller blur or a backdrop (glass) blur is a normal shape's blur. */
export const GLOW_MIN_BLUR = 30;
/** CSS box-shadow layers in page / section parts: alpha at most this, blur at least SHADOW_MIN_BLUR. */
export const CSS_SHADOW_MAX_ALPHA = 0.18;

const num = (v) => (v && typeof v === 'object' ? Number(v.value) : Number(v));

/** A native colour object -> { l (0-1, null = unknown), a (0-1) }. Palette colours: only the alpha is known (pure). */
export function colourOf(c) {
  if (!c || typeof c !== 'object') return { l: null, a: 1 };
  const h = c.customColor?.hslaValue ?? c.hslaValue;
  if (h) return { l: Number(h.lightness), s: Number(h.saturation), a: h.alpha == null ? 1 : Number(h.alpha) };
  const p = c.sitePaletteColor;
  if (p) return { l: /white|light/i.test(p.colorName ?? '') ? 0.95 : /black|dark/i.test(p.colorName ?? '') ? 0.1 : null, a: p.alphaModifier == null ? 1 : Number(p.alphaModifier) };
  return { l: null, a: 1 };
}

/** The faults of one native drop shadow (pure). sh = value.dropShadow. [] = within the site's levels. */
export function shadowFaults(sh) {
  if (!sh) return [];
  const f = []; const col = colourOf(sh.color); const blur = num(sh.blur); const dist = num(sh.distance);
  if (col.a > SHADOW_MAX_ALPHA) f.push(`too dark (${Math.round(col.a * 100)}% > ${Math.round(SHADOW_MAX_ALPHA * 100)}%)`);
  if (Number.isFinite(blur) && blur < SHADOW_MIN_BLUR) f.push(`hard edge (blur ${blur}px < ${SHADOW_MIN_BLUR}px)`);
  if (Number.isFinite(dist) && dist > SHADOW_MAX_DISTANCE) f.push(`too far (${dist}px > ${SHADOW_MAX_DISTANCE}px)`);
  if (col.l != null && col.l < 0.2 && (col.s ?? 0) < 0.12) f.push('grey / black, not tinted with the section colour');
  return f;
}

/** The faults of one native border (containerStyles.stroke) (pure). */
export function borderFaults(stroke) {
  if (!stroke || stroke.style === 'none' || !(num(stroke.thickness) > 0)) return [];
  const col = colourOf(stroke.color);
  if (col.l != null && col.l >= 0.85) return [];
  return col.a > BORDER_MAX_ALPHA ? [`dark border (${Math.round(col.a * 100)}% > ${Math.round(BORDER_MAX_ALPHA * 100)}%)`] : [];
}

/** Is this blurred shape a GLOW (blur allowed)? A soft cloud: the ELEMENT blur (not the glass "backdrop" blur behind a
 * panel), at least GLOW_MIN_BLUR px (pure). Measured on Wellness 6 Dec 2026: every glow = element blur 50-60px on a
 * round shape; the two panels he flagged = backdrop blur 14px. */
export function isGlow(v) {
  const b = v?.containerStyles?.blur;
  return !!b && b.filterType !== 'backdrop' && num(b.blurRadius) >= GLOW_MIN_BLUR;
}

/** Every block of a page document with its value: [{ id, def, v }] (pure). */
export function blocksOf(doc) {
  const out = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    const v = o.value;
    if (v && typeof v === 'object' && (o.definitionName || v.definitionName || v.containerStyles || v.dropShadow)) out.push({ id: o.id ?? v.id ?? '?', def: String(o.definitionName ?? v.definitionName ?? ''), v });
    for (const k of Object.keys(o)) walk(o[k]);
  };
  walk(doc);
  return out;
}

/** The look items of a page document (pure): shadows, blur on a normal shape, dark borders. */
export function docLookItems(doc) {
  const items = [];
  for (const { id, def, v } of blocksOf(doc)) {
    const kind = /shape/.test(def) ? 'shape' : /image/.test(def) ? 'photo' : /html/.test(def) ? 'text' : def.replace(/^website\.components\./, '') || 'block';
    if (v.showDropShadow) { const f = shadowFaults(v.dropShadow); if (f.length) items.push(`SHADOW ${kind} [block ${id}]: ${f.join(', ')} -> use the site's shadow level "soft" (cards) or "lift" (one featured card): angle 90, distance ${SHADOW_LEVELS.soft.distance} / ${SHADOW_LEVELS.lift.distance}px, blur ${SHADOW_LEVELS.soft.blur} / ${SHADOW_LEVELS.lift.blur}px, the section's tint at ${SHADOW_LEVELS.soft.alpha * 100} / ${SHADOW_LEVELS.lift.alpha * 100}% (squarespace/look-rules.mjs SHADOW_LEVELS)`); }
    const cs = v.containerStyles ?? {};
    if (cs.blur?.enabled && /shape/.test(def) && !isGlow(v)) items.push(`BLUR ON A NORMAL SHAPE [block ${id}]: ${num(cs.blur.blurRadius)}px ${cs.blur.filterType ?? ''} blur on a solid shape -> blur only on glow shapes (a soft element blur of ${GLOW_MIN_BLUR}px or more); a panel / card behind words is never blurred (no glass backdrop blur)`);
    // owner Phase 2 item 12 (10 Dec 2026): the ring of a native CIRCLE shape (a step / number circle, value.shape
    // "circle") is the drawing itself, not a card border: no BORDER item (the compare checks its colour against the design)
    const bf = /shape/.test(def) && v.shape === 'circle' ? [] : borderFaults(cs.stroke);
    if (bf.length) items.push(`BORDER ${kind} [block ${id}]: ${bf.join(', ')} -> a light line: the colour at most ${BORDER_MAX_ALPHA * 100}% (or remove it)`);
  }
  return items;
}

/** The box-shadow layers of a CSS text: [{ alpha, blur, inset, text }] (pure). */
export function cssShadowLayers(css) {
  const out = [];
  for (const m of String(css ?? '').matchAll(/box-shadow\s*:\s*([^;}]+)/gi)) {
    for (const layer of m[1].split(/,(?![^(]*\))/)) {
      const t = layer.trim(); if (!t || /^none/i.test(t)) continue;
      const a = /rgba?\([^)]*?,\s*([\d.]+)\s*\)/.exec(t); const alpha = a ? Number(a[1]) : (/#[0-9a-f]{3,8}\b/i.test(t) ? 1 : 1);
      const lens = (t.replace(/rgba?\([^)]*\)|#[0-9a-f]{3,8}\b|inset/gi, '').match(/-?[\d.]+px|\b0\b/g) ?? []).map((x) => parseFloat(x));
      out.push({ alpha, blur: lens[2] ?? 0, inset: /inset/i.test(t), text: t });
    }
  }
  return out;
}

/** CSS shadow items of one part (pure): too dark or hard-edged layers (an inset 1px ring line counts as a border). */
export function cssShadowItems(heading, css) {
  const items = [];
  for (const l of cssShadowLayers(css)) {
    const ring = l.inset || (l.blur === 0 && /\b0\s+0\s+0\s+[\d.]+px/.test(l.text));
    if (ring) { if (l.alpha > BORDER_MAX_ALPHA) items.push(`BORDER (CSS "${heading.slice(0, 60)}"): ${l.text} -> at most ${BORDER_MAX_ALPHA * 100}%`); continue; }
    const f = [];
    if (l.alpha > CSS_SHADOW_MAX_ALPHA) f.push(`too dark (${Math.round(l.alpha * 100)}%)`);
    if (l.blur < SHADOW_MIN_BLUR) f.push(`hard edge (blur ${l.blur}px)`);
    if (f.length) items.push(`SHADOW (CSS "${heading.slice(0, 60)}"): ${l.text}: ${f.join(', ')} -> the site's shadow levels (look-rules.mjs SHADOW_LEVELS)`);
  }
  return items;
}

/** The native Drop Shadow value of a level, tinted with an "r,g,b" / hex colour (pure; for design-options / the build). */
export function shadowValue(level = 'soft', tint = '#784828') {
  const L = SHADOW_LEVELS[level] ?? SHADOW_LEVELS.soft;
  return { angle: L.angle, distance: L.distance, blur: L.blur, color: tint, alpha: L.alpha };
}

// ---------------------------------------------------------------- THE SITE KIT (every site; colours from site.json)
/** The site's accordion look = Squarespace's OWN accordion settings (compact rows, thin light lines, a "+"), set by the
 * build on every accordion block. Owner review 6 Dec 2026: "lighter thin lines, proper '+' icon, compact rows, line
 * length matching the content. FAQ rows are too big." (Before: rows 35px top + bottom, lines 100%.) */
export const ACCORDION_STYLE = {
  accordionIconType: 'plus', accordionIconPlacement: 'right', accordionIconSize: 16, accordionIconThickness: 1,
  accordionItemPaddingTop: 18, accordionItemPaddingBottom: 18, accordionItemPaddingLeft: 0, accordionItemPaddingRight: 0,
  descriptionPaddingTop: 0, descriptionPaddingBottom: 22, descriptionWidth: 92,
  isDividerEnabled: true, dividerOpacity: 0.22, dividerBorderThickness: 1, isFirstDividerVisible: true, isLastDividerVisible: true,
  accordionTitleFont: 'heading-4', accordionDescriptionFont: 'paragraph-2',
};
export const ACCORDION_MAX_PADDING = 24; export const ACCORDION_MAX_DIVIDER = 0.35;

/** ACCORDION_STYLE as Squarespace page data (units added) (pure). */
export function accordionValue(style = ACCORDION_STYLE) {
  const v = {};
  for (const [k, x] of Object.entries(style)) v[k] = typeof x === 'number' && /Padding|Size|Thickness|Width/.test(k) ? { unit: /Width/.test(k) ? '%' : 'px', value: x } : x;
  return v;
}

/** The accordion items of a page document (pure): rows too big, lines too dark. */
export function accordionItems(doc) {
  const items = [];
  for (const { id, def, v } of blocksOf(doc)) {
    // only the block's own settings (the page data holds a wrapper around it too: no settings there; 6 Dec 2026 the
    // wrapper was read as "lines 100%")
    if (!/accordion/.test(def) || !('accordionItemPaddingTop' in v || 'dividerOpacity' in v)) continue;
    const pad = Math.max(num(v.accordionItemPaddingTop) || 0, num(v.accordionItemPaddingBottom) || 0);
    if (pad > ACCORDION_MAX_PADDING) items.push(`ACCORDION ROWS TOO BIG [block ${id}]: ${pad}px above / under each title -> the site accordion style: ${ACCORDION_STYLE.accordionItemPaddingTop}px (look-rules.mjs ACCORDION_STYLE, set by the build)`);
    if (v.isDividerEnabled !== false && Number(v.dividerOpacity ?? 1) > ACCORDION_MAX_DIVIDER) items.push(`ACCORDION LINES TOO DARK [block ${id}]: divider opacity ${Math.round(Number(v.dividerOpacity ?? 1) * 100)}% -> ${ACCORDION_STYLE.dividerOpacity * 100}%`);
  }
  return items;
}

/** The accordion drawing (design-from-layout): the sample block's CSS variables set to the site style (pure). */
export function accordionStyleVars(html, st = ACCORDION_STYLE) {
  const map = { 'item-padding-top': `${st.accordionItemPaddingTop}px`, 'item-padding-bottom': `${st.accordionItemPaddingBottom}px`, 'item-padding-left': `${st.accordionItemPaddingLeft}px`, 'item-padding-right': `${st.accordionItemPaddingRight}px`,
    'icon-size': `${st.accordionIconSize}px`, 'icon-thickness': `${st.accordionIconThickness}px`, 'description-padding-top': `${st.descriptionPaddingTop}px`, 'description-padding-bottom': `${st.descriptionPaddingBottom}px`,
    'description-width': `${st.descriptionWidth}%`, 'divider-thickness': `${st.dividerBorderThickness}px`, 'divider-opacity': String(st.dividerOpacity) };
  let h = String(html);
  for (const [k, v] of Object.entries(map)) h = h.replace(new RegExp(`(--accordion-${k}:\s*)[^;]+;`, 'g'), `$1${v};`);
  return h;
}

/**
 * The site-wide CSS parts of the kit (pure), from the site's colours: { accent, accentText, light, onDark }.
 *  - "native component: buttons": ONE clean hover per button style (owner: "make one clean hover for text links and
 *    one for each button style, site-wide"): primary a touch darker, secondary (outline) a faint tint, tertiary = the
 *    text link: underlined, the line thicker on hover, NEVER a filled box (the Squarespace outline / text hover filled
 *    the box with the words' own colour: the words disappeared).
 *  - "native component: pill": Monospace inside a text block with Background on = a small round pill (30px), on light
 *    and dark sections (owner: "Labels like Before/After and the tags must be pills, small and neat").
 *  - "native component: accordion icon": the "+" in the accent colour.
 */
export function siteKitParts({ accent, accentText = accent, light = '#FFFFFF', onDark = light, pillFill = null, pillText = accentText } = {}) {
  const rgb = (hex) => { const h = String(hex).replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; };
  const dark = '[data-section-theme="dark"], [data-section-theme="black"]';
  const inDark = (sel) => dark.split(', ').map((d) => `${d} ${sel}`).join(', ');
  return {
    buttons: [
      '/* site-wide buttons - one clean hover per button style (owner review 6 Dec 2026: the outline and text-link hovers filled the box with the words\' own colour) */',
      '.sqs-button-element--primary, .sqs-button-element--secondary, .sqs-button-element--tertiary { transition: background-color .2s ease, filter .2s ease, opacity .2s ease, text-decoration-color .2s ease !important; }',
      '.sqs-button-element--primary:hover { opacity: 1 !important; filter: brightness(.9); }',
      `.sqs-button-element--secondary:hover { opacity: 1 !important; background-color: rgba(${rgb(accent)},.08) !important; }`,
      `${inDark('.sqs-button-element--secondary:hover')} { background-color: rgba(${rgb(light)},.12) !important; }`,
      '.sqs-button-element--tertiary { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 6px; }',
      '.sqs-button-element--tertiary:hover { background-color: transparent !important; opacity: .8 !important; text-decoration-thickness: 2px; }',
      '.list-item-content__button:hover { opacity: .8 !important; }',
    ].join('\n'),
    pill: [
      '/* native component: pill - site-wide (owner review 6 Dec 2026: Monospace in a text block with Background on = a small round pill) */',
      '.sqs-background-enabled.sqs-block-html:has(.sqs-html-content > pre:only-child) { background-color: transparent !important; box-shadow: none !important; }',
      // the colour plan's pill (colours.pill { fill, text }) with a faint ring of its text colour, so an ivory pill shows on an ivory section; no plan pill = the accent at 10%
      `.sqs-background-enabled .sqs-html-content > pre:only-child { display: flex; width: fit-content; align-items: center; height: 30px; margin: 0; padding: 0 14px; border-radius: 15px; background: ${pillFill ?? `rgba(${rgb(accent)},.1)`}; box-shadow: inset 0 0 0 1px rgba(${rgb(pillText)},.16); white-space: nowrap; }`,
      '.sqs-background-enabled .sqs-html-content > pre:only-child[style*="center"] { margin-left: auto; margin-right: auto; }',
      `.sqs-background-enabled .sqs-html-content > pre:only-child, .sqs-background-enabled .sqs-html-content > pre:only-child * { color: ${pillText}; }`,
      `${inDark('.sqs-background-enabled .sqs-html-content > pre:only-child')} { background: rgba(${rgb(light)},.1); box-shadow: inset 0 0 0 1px rgba(${rgb(light)},.18); }`,
      `${inDark('.sqs-background-enabled .sqs-html-content > pre:only-child *')}, ${inDark('.sqs-background-enabled .sqs-html-content > pre:only-child')} { color: ${onDark}; }`,
    ].join('\n'),
    accordionIcon: [
      '/* native component: accordion icon - the "+" in the accent colour (the rows, lines and fonts are the block\'s own settings: look-rules.mjs ACCORDION_STYLE) */',
      `.sqs-block-accordion .accordion-icon-container { color: ${accent}; }`,
    ].join('\n'),
  };
}

/** The kit colours of a site from its block list's site.json (pure): the white theme's button / label, the dark label. */
export function kitColours(site) {
  const pal = site?.colours?.palette ?? {}; const th = site?.colours?.themes ?? {}; const c = (k) => pal[k] ?? k;
  const pill = site?.colours?.pill;
  return { accent: c(th.white?.button ?? 'accent'), accentText: c(th.white?.label ?? th.white?.button), light: c(th.white?.background ?? 'white'), onDark: c(th.dark?.label ?? th.white?.background), ...(pill ? { pillFill: c(pill.fill), pillText: c(pill.text) } : {}) };
}

// CLI: node squarespace/look-rules.mjs kit <clientId>  -> design/look/kit.css (the kit parts from the site's colours) and
// site.json look.css lists it (instead of an older pill.css: the same part twice is refused). The build saves it.
const { pathToFileURL: toUrl, fileURLToPath: toPath } = await import('node:url');
if (process.argv[1] && import.meta.url === toUrl(process.argv[1]).href) {
  const [cmd, id] = process.argv.slice(2);
  if (cmd !== 'kit' || !id) { console.log('usage: node squarespace/look-rules.mjs kit <clientId>'); process.exit(2); }
  const fs = await import('node:fs'); const path = await import('node:path');
  const dir = path.join(path.dirname(toPath(import.meta.url)), '..', 'data', 'clients', id, 'design');
  const sf = path.join(dir, 'layout', 'site.json'); const site = JSON.parse(fs.readFileSync(sf, 'utf8'));
  const k = siteKitParts(kitColours(site));
  fs.mkdirSync(path.join(dir, 'look'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'look', 'kit.css'), `${Object.values(k).join('\n\n')}\n`);
  const css = (site.look?.css ?? []).filter((f) => !/look\/pill\.css$/.test(f));
  if (!css.includes('look/kit.css')) css.push('look/kit.css');
  site.look = { ...(site.look ?? {}), css }; fs.writeFileSync(sf, `${JSON.stringify(site, null, 1)}\n`);
  console.log(`look/kit.css written (${Object.keys(k).join(', ')}); site.json look.css = ${css.join(', ')}`);
}
