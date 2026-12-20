// THE GENERAL DESIGN OPTIONS (owner, 6 Dec 2026: "add the common Design options for every block (Opacity, Rotate,
// Scale, Offset, Skew, Blur, Blend Mode, border line, drop shadow, corner size) to the block list, converter, design
// drawing and builder, from DESIGN-OPTIONS.md. Then a design never hits 'the builder can't express it' again"), plus
// the section looks he named the same day (every site, not one client):
//   1 glows        = a shape block with Blend Mode + Blur from its own Design options       -> block `design`
//   2 divider      = the NATIVE section divider (Section settings)                          -> section `divider`
//   3 photo + gradient = the section background photo + a section-specific gradient OVER it -> section `background`
//                    { img, overlay, gradient } (the gradient is drawn on the background's ::after, CSS of that section)
//   4 turned / faint lines = line block Rotate + Opacity (Design options)                  -> block `design` / `mdesign`
//   5 list cards   = the site-wide list look + a SECTION VARIANT (CSS part of that section) -> list `variant`
//   6 gradient card = a shape block + a block-specific CSS gradient (on the shape's own ::before, its corners)
//                                                                                          -> shape `gradient`
// Everything here is PURE (no browser, no files): layout-check.mjs validates with it, design-from-layout.mjs draws with
// it, build-from-layout.mjs writes the page data / CSS parts with it, code-rules.mjs lets the DECLARED transforms pass.
//
// List format (knowledge/LAYOUT-LIST.md "Design options"):
//   block.design  = { opacity 0-100, rotate deg, scale n|[x,y] %, offset [x,y] px, skew [x,y] deg,
//                     blur n|{ px, mode: "element"|"backdrop" }, blend "<blend mode>", stroke { color, alpha, w, style },
//                     shadow { angle, distance, blur, color, alpha }, radius n|[tl,tr,bl,br] }
//   block.mdesign = the PHONE's own transforms { opacity, rotate, scale, offset, skew } (Squarespace: breakpointOverrides)
//   section.divider = { type: "rounded", height vw, width vw (100), flipX, flipY }
//   gradient (section background over a photo, or a shape) = { angle, stops } (one linear layer, the old format) or
//     { layers: [ { type: "linear", angle, stops } | { type: "radial", at: "ellipse 46% 74% at 50% 50%", stops } ],
//       m: { layers: [...] } (the phone's own, optional) }; a stop = "<palette name or #rrggbb>[/alpha] <n>%"

export const BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
export const TRANSFORM_KEYS = ['opacity', 'rotate', 'scale', 'offset', 'skew', 'anchor']; // (anchor: map row block.design.anchor, native survey 9 Dec 2026)
import { SHADOW_LEVELS } from './look-rules.mjs';
/** A shadow option: { angle, distance, blur, color, alpha } as given, or a site LEVEL: "soft" | "lift" | { level, color }
 * (look-rules.mjs SHADOW_LEVELS; owner review 6 Dec 2026: one or two shadow levels for the whole site). null = no such
 * level. Default tint = a warm brown (never grey / black: the check refuses an untinted shadow). */
export const SHADOW_TINT = '#784828';
export function levelShadow(s) {
  if (typeof s === 'string' || (s && s.level)) { const L = SHADOW_LEVELS[typeof s === 'string' ? s : s.level]; return L ? { ...L, color: (typeof s === 'object' && s.color) || SHADOW_TINT } : null; }
  return s;
}
export const DESIGN_KEYS = [...TRANSFORM_KEYS, 'blur', 'blend', 'stroke', 'shadow', 'radius'];
// which non-transform options each block kind has in its Design tab (knowledge/NATIVE-PLAYBOOK.md "Every editor option")
export const KIND_OPTIONS = {
  text: ['blur', 'stroke'], image: ['radius'], shape: ['blur', 'blend', 'stroke', 'shadow', 'radius'], line: [], button: [],
  code: [], video: ['blur', 'blend', 'stroke', 'radius'], form: ['blur', 'stroke'], accordion: ['blur', 'stroke'], map: [],
};
// kinds whose Design tab has NO transforms (accordion, newsletter / form keep their own)
const NO_TRANSFORMS = ['accordion'];
export const DIVIDER_TYPES = ['rounded'];
const PALETTE = ['white', 'black', 'accent', 'lightAccent', 'darkAccent'];

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const pair = (v) => (Array.isArray(v) ? v : [v, v]);
const inRange = (v, lo, hi) => num(v) && v >= lo && v <= hi;

/** A colour of a stop / stroke: palette name or #rrggbb, with an optional /alpha (0-1). -> { c, a } or null. */
export function colourOf(s) {
  const m = String(s ?? '').trim().match(/^(#[0-9a-fA-F]{6}|[a-zA-Z]+)(?:\/(0(?:\.\d+)?|1(?:\.0+)?))?$/);
  if (!m) return null;
  if (!m[1].startsWith('#') && !PALETTE.includes(m[1])) return null;
  return { c: m[1], a: m[2] == null ? 1 : Number(m[2]) };
}
/** A colour as CSS (palette names as Squarespace's own variables). */
export function colourCssOf(s) {
  const k = colourOf(s); if (!k) return String(s);
  if (k.c.startsWith('#')) {
    if (k.a === 1) return k.c;
    const n = parseInt(k.c.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${k.a})`;
  }
  return `hsla(var(--${k.c}-hsl),${k.a})`;
}

/** The faults of one gradient (section over a photo, or a shape). */
export function gradientFaults(g, where) {
  const f = [];
  if (!g || typeof g !== 'object') return [`${where}: gradient must be an object`];
  const layersOf = (x) => (Array.isArray(x?.layers) ? x.layers : [{ type: 'linear', angle: x?.angle, stops: x?.stops }]);
  const one = (L, w) => {
    if (!['linear', 'radial'].includes(L.type ?? 'linear')) f.push(`${w}: layer type "${L.type}" (linear or radial)`);
    if ((L.type ?? 'linear') === 'linear' && L.angle != null && !inRange(L.angle, 0, 360)) f.push(`${w}: angle 0-360`);
    if (L.type === 'radial' && !/^(circle|ellipse)\b[^;{}<>]*$/.test(String(L.at ?? ''))) f.push(`${w}: radial "at" like "ellipse 46% 74% at 50% 50%"`);
    const stops = Array.isArray(L.stops) ? L.stops : [];
    if (stops.length < 2) f.push(`${w}: 2 or more stops`);
    for (const st of stops) { const [c, ...rest] = String(st).trim().split(/\s+/); if (!colourOf(c) || !/^(\d+(\.\d+)?%)?$/.test(rest.join(' '))) f.push(`${w}: gradient stop "${st}" (palette name or #rrggbb, optional /alpha, then a %)`); }
  };
  for (const k of Object.keys(g)) if (!['angle', 'stops', 'layers', 'm'].includes(k)) f.push(`${where}: gradient field "${k}" is not in the format`);
  layersOf(g).forEach((L, i) => one(L, `${where} gradient layer ${i + 1}`));
  if (g.m) layersOf(g.m).forEach((L, i) => one(L, `${where} phone gradient layer ${i + 1}`));
  return f;
}
/** The CSS background of a gradient (all its layers, the first on top). */
export function gradientBackground(g) {
  const layers = Array.isArray(g?.layers) ? g.layers : [{ type: 'linear', angle: g?.angle, stops: g?.stops }];
  const stops = (L) => (L.stops ?? []).map((st) => { const [c, ...rest] = String(st).trim().split(/\s+/); return [colourCssOf(c), ...rest].join(' '); }).join(',');
  return layers.map((L) => ((L.type ?? 'linear') === 'radial' ? `radial-gradient(${L.at},${stops(L)})` : `linear-gradient(${Number(L.angle ?? 180)}deg,${stops(L)})`)).join(',');
}
// LESS (the site Custom CSS) needs var() colours escaped
const lessSafe = (css) => css.replace(/hsla\(var\(--([a-zA-Z]+)-hsl\),([0-9.]+)\)/g, '~"hsla(var(--$1-hsl),$2)"');

/** The faults of a block's design options (pure). type = the block kind. phone = the mdesign of a block. */
export function designFaults(d, where, { type = 'shape', phone = false } = {}) {
  const f = [];
  if (d == null) return f;
  if (typeof d !== 'object' || Array.isArray(d)) return [`${where}: ${phone ? 'mdesign' : 'design'} must be an object`];
  const allowed = phone ? TRANSFORM_KEYS : [...(NO_TRANSFORMS.includes(type) ? [] : TRANSFORM_KEYS), ...(KIND_OPTIONS[type] ?? [])];
  // an Offset's reason rides next to it (16 Dec 2026, Northwind collaboration: a grid-page Design offset could not carry its
  // "why", so the gate and code-audit said "offset without a reason"; offsetWhyOf reads it)
  if (d.why != null && (d.offset == null || !String(d.why).trim())) f.push(`${where}: "why" is the reason of an offset (an offset and its words)`);
  for (const k of Object.keys(d)) if (k !== 'why' && !allowed.includes(k)) f.push(`${where}: ${phone ? 'phone ' : ''}design option "${k}" is not in a ${type} block's Design tab (${allowed.join(', ') || 'none'})`);
  if (d.opacity != null && !inRange(d.opacity, 0, 100)) f.push(`${where}: opacity 0-100`);
  if (d.rotate != null && !inRange(d.rotate, -360, 360)) f.push(`${where}: rotate -360..360`);
  if (d.scale != null && !pair(d.scale).every((v) => inRange(v, 1, 1000))) f.push(`${where}: scale 1-1000 (%), a number or [x, y]`);
  if (d.offset != null && !(Array.isArray(d.offset) && d.offset.length === 2 && d.offset.every((v) => inRange(v, -2000, 2000)))) f.push(`${where}: offset [x, y] in px`);
  if (d.skew != null && !pair(d.skew).every((v) => inRange(v, -89, 89))) f.push(`${where}: skew -89..89, a number or [x, y]`);
  if (d.anchor != null && !(Array.isArray(d.anchor) && d.anchor.length === 2 && d.anchor.every((v) => inRange(v, 0, 100)))) f.push(`${where}: anchor [x, y] in % of the block (0-100; the point it turns and scales around)`);
  if (d.blur != null) { const b = num(d.blur) ? { px: d.blur } : d.blur; if (!(b && inRange(b.px, 0, 200) && ['element', 'backdrop', undefined].includes(b.mode))) f.push(`${where}: blur = px or { px, mode: "element" | "backdrop" }`); }
  if (d.blend != null && !BLEND_MODES.includes(d.blend)) f.push(`${where}: blend "${d.blend}" (${BLEND_MODES.join(', ')})`);
  if (d.stroke != null) { const s = d.stroke; if (!(s && colourOf(s.color) && (s.w == null || inRange(s.w, 0.5, 40)) && (s.alpha == null || inRange(s.alpha, 0, 1)) && ['solid', 'dashed', undefined].includes(s.style))) f.push(`${where}: stroke = { color, w px, alpha 0-1, style solid | dashed }`); }
  if (d.shadow != null) { const s = levelShadow(d.shadow); if (!s) f.push(`${where}: shadow level "${d.shadow?.level ?? d.shadow}" (${Object.keys(SHADOW_LEVELS).join(', ')})`); else if (!(s && inRange(s.angle ?? 0, 0, 360) && inRange(s.distance ?? 0, 0, 200) && inRange(s.blur ?? 0, 0, 200) && colourOf(s.color ?? 'black') && (s.alpha == null || inRange(s.alpha, 0, 1)))) f.push(`${where}: shadow = { angle, distance, blur, color, alpha }`); }
  if (d.radius != null && !(inRange(d.radius, 0, 2000) || (Array.isArray(d.radius) && d.radius.length === 4 && d.radius.every((v) => inRange(v, 0, 2000))))) f.push(`${where}: radius = px or [tl, tr, bl, br]`);
  return f;
}

// ---------------------------------------------------------------- the page data (build)
const px = (v) => ({ unit: 'px', value: v });
/** The reason of a block's Offset (pure): the list field offset.why, else the why next to a Design-tab offset
 *  (mdesign / design, as a grid page writes it: data-mdesign {"offset":[0,12],"why":"..."}). '' = none. */
export function offsetWhyOf(b) {
  for (const o of [b?.offset, b?.mdesign, b?.design]) if (o && String(o.why ?? '').trim() && (o === b?.offset || o.offset != null)) return String(o.why).trim();
  return '';
}
/** Squarespace's transforms object of one device. */
export function transformsOf(d = {}) {
  const [sx, sy] = pair(d.scale ?? 100); const [kx, ky] = pair(d.skew ?? 0); const [ox, oy] = d.offset ?? [0, 0];
  return { offset: { x: px(ox), y: px(oy) }, opacity: { unit: '%', value: d.opacity ?? 100 }, origin: { x: { unit: '%', value: d.anchor?.[0] ?? 50 }, y: { unit: '%', value: d.anchor?.[1] ?? 50 } },
    rotation: { z: { unit: 'deg', value: d.rotate ?? 0 } }, scale: { x: { unit: '%', value: sx }, y: { unit: '%', value: sy } }, skew: { x: { unit: 'deg', value: kx }, y: { unit: 'deg', value: ky } } };
}
const hasTransform = (d) => TRANSFORM_KEYS.some((k) => d?.[k] != null);
const radiiOf = (r) => { const [tl, tr, bl, br] = Array.isArray(r) ? r : [r, r, r, r]; return { topLeft: px(tl), topRight: px(tr), bottomLeft: px(bl), bottomRight: px(br) }; };

/**
 * The page-data parts of a block's design options (pure), merged into the block's value by the builder (layout-changes
 * merges containerStyles). nativeColor(colour) -> Squarespace colour object (the builder's own). type = block kind.
 */
export function designValue(b, nativeColor, { type = b?.type } = {}) {
  const d = b?.design ?? {}; const m = b?.mdesign; const out = {};
  if (hasTransform(d) || m) {
    out.transforms = transformsOf(d);
    if (m) out.breakpointOverrides = { system_mobile: { transforms: transformsOf({ ...d, ...m }) } };
  }
  const cs = {};
  if (d.blur != null) { const bl = num(d.blur) ? { px: d.blur } : d.blur; cs.blur = { enabled: true, filterType: bl.mode ?? 'element', blurRadius: px(bl.px) }; }
  if (d.blend) cs.blendMode = d.blend;
  if (d.stroke) {
    const k = colourOf(d.stroke.color);
    cs.stroke = { style: d.stroke.style ?? 'solid', thickness: px(d.stroke.w ?? 1), color: nativeColor(k.c.startsWith('#') ? (k.a < 1 ? `rgba(${[1, 3, 5].map((i) => parseInt(k.c.slice(i, i + 2), 16)).join(',')},${k.a})` : k.c) : { palette: k.c, alpha: (d.stroke.alpha ?? k.a) }), dashLength: px(5), gapLength: px(15), linecap: 'square' };
  }
  if (d.radius != null) { if (type === 'image' || type === 'shape') out.borderRadii = radiiOf(d.radius); else cs.borderRadii = radiiOf(d.radius); }
  if (Object.keys(cs).length) out.containerStyles = cs;
  if (d.shadow) {
    // owner review 6 Dec 2026: the site's TWO shadow levels ("soft" / "lift", look-rules.mjs SHADOW_LEVELS), tinted
    const sh = levelShadow(d.shadow);
    const k = colourOf(sh.color ?? 'black'); const a = sh.alpha ?? k.a;
    out.showDropShadow = true;
    out.dropShadow = { angle: sh.angle ?? 145, distance: px(sh.distance ?? 2), blur: px(sh.blur ?? 3), color: nativeColor(k.c.startsWith('#') ? (a < 1 ? `rgba(${[1, 3, 5].map((i) => parseInt(k.c.slice(i, i + 2), 16)).join(',')},${a})` : k.c) : { palette: k.c, alpha: a }) };
  }
  return out;
}

/** The TRANSFORM SIGNATURE of a block (both devices), from its page data (pure): the save / gate let a transform pass
 *  only when the block list DECLARED exactly this one (design / mdesign). '' = no transform besides opacity. */
export function transformSig(transforms, phoneTransforms) {
  const r = (v) => Math.round(Number(v ?? 0) * 10) / 10;
  const one = (t) => (t ? `o${r(t.offset?.x?.value)},${r(t.offset?.y?.value)} r${r(t.rotation?.z?.value ?? t.rotate?.z?.value)} s${r(t.scale?.x?.value ?? 100)},${r(t.scale?.y?.value ?? 100)} k${r(t.skew?.x?.value)},${r(t.skew?.y?.value)}` : 'none');
  const neutral = 'o0,0 r0 s100,100 k0,0';
  const d = one(transforms); const m = phoneTransforms ? one(phoneTransforms) : 'same';
  return (d === neutral || d === 'none') && (m === 'same' || m === neutral) ? '' : `${d}|${m}`;
}
/** The signature a list block DECLARES (pure), the same form as transformSig of its built page data. */
export function declaredSig(b) {
  const d = b?.design ?? {}; const m = b?.mdesign;
  if (!hasTransform(d) && !m) return '';
  const t = transformsOf(d); return transformSig(t, m ? transformsOf({ ...d, ...m }) : null);
}

// ---------------------------------------------------------------- the design drawing (CSS)
const tCss = (d) => {
  if (!d) return '';
  const [sx, sy] = pair(d.scale ?? 100); const [kx, ky] = pair(d.skew ?? 0); const [ox, oy] = d.offset ?? [0, 0];
  const parts = [];
  if (ox || oy) parts.push(`translate(${ox}px,${oy}px)`);
  if (d.rotate) parts.push(`rotate(${d.rotate}deg)`);
  if (sx !== 100 || sy !== 100) parts.push(`scale(${sx / 100},${sy / 100})`);
  if (kx || ky) parts.push(`skew(${kx}deg,${ky}deg)`);
  return `${parts.length ? `transform:${parts.join(' ')};` : ''}${parts.length && Array.isArray(d.anchor) ? `transform-origin:${d.anchor[0]}% ${d.anchor[1]}%;` : ''}${d.opacity != null && d.opacity !== 100 ? `opacity:${d.opacity / 100};` : ''}`;
};
/** The design drawing of a block's options (pure): CSS for `.fe-block-<id>` as Squarespace renders them. */
export function designCss(id, b) {
  const d = b?.design; const m = b?.mdesign; if (!d && !m) return '';
  // .fe-block twice: a real sample block carries Squarespace's own transform rule (.fe-block-<id>{transform:var(--block-transform)})
  // written after this one in the drawing; the declared look must win (6 Dec 2026: the turned lines drew flat)
  const sel = `.fe-block.fe-block-${id}`; const out = [];
  const desk = tCss(d ?? {}); const phone = m ? tCss({ ...(d ?? {}), ...m }) : desk;
  // a PHONE-ONLY look (mdesign, no desktop one) stays on the phone (16 Dec 2026, orla In Sync: a phone Offset of -20px
  // was drawn at 1440 too, and the review sheet called the desktop button 20px off)
  if (phone) out.push(m && !desk ? `@media (max-width:767px){${sel}{${phone}}}` : `${sel}{${phone}}`);
  if (desk && desk !== phone) out.push(`@media (min-width:768px){${sel}{${desk}}}`);
  if (m && !phone && desk) out.push(`@media (max-width:767px){${sel}{transform:none;opacity:1}}`);
  if (d?.blend) out.push(`${sel}{mix-blend-mode:${d.blend}}`);
  if (d?.blur != null) { const bl = num(d.blur) ? { px: d.blur } : d.blur; out.push(bl.mode === 'backdrop' ? `${sel} .sqs-block-content{backdrop-filter:blur(${bl.px}px);-webkit-backdrop-filter:blur(${bl.px}px)}` : `${sel} .sqs-block-content{filter:blur(${bl.px}px)}`); }
  if (d?.stroke) out.push(`${sel} .sqs-block-content{box-shadow:inset 0 0 0 ${d.stroke.w ?? 1}px ${colourCssOf(d.stroke.color)}${d.stroke.style === 'dashed' ? ';outline:1px dashed currentColor' : ''}}`);
  // the native angle: 90 = the shadow BELOW, 270 = above (sqsp-map shape.drop-shadow, measured 3 Dec 2026); before 6 Dec
  // the drawing turned it 90 degrees (a shadow beside the card); the level's alpha is drawn too
  if (d?.shadow) { const s = levelShadow(d.shadow); const a = (s.angle ?? 145) * Math.PI / 180; const dx = Math.round(Math.cos(a) * (s.distance ?? 2)); const dy = Math.round(Math.sin(a) * (s.distance ?? 2)); const k = colourOf(s.color ?? 'black'); const col = s.alpha != null && k?.c?.startsWith('#') ? colourCssOf(`${k.c}/${s.alpha}`) : colourCssOf(s.color ?? 'black'); out.push(`${sel} .sqs-block-content{filter:drop-shadow(${dx}px ${dy}px ${s.blur ?? 3}px ${col})}`); }
  if (d?.radius != null) { const r = Array.isArray(d.radius) ? d.radius : [d.radius, d.radius, d.radius, d.radius]; out.push(`${sel} .sqs-block-content,${sel} img{border-radius:${r[0]}px ${r[1]}px ${r[3]}px ${r[2]}px;overflow:hidden}`); }
  return out.join('\n');
}

/** THE BLOCK AT ITS GRID CELL (15 Dec 2026, Northwind research-profile s1: a stat drawn with a phone offset of 16px inside
 *  its card looked 16px in, the save try holds a new block at its grid cell WITHOUT the offset, 0px from the card edge,
 *  and refused the save). The CSS that takes only the OFFSET (translate) away from a block's declared transforms, rotate /
 *  scale / skew stay (pure). '' for a block with no offset. The drawing writes it in a switched-off style
 *  (data-no-offset, media "not all"); the look measures box-edge a second time with it on. */
export function noOffsetCss(id, b) {
  const d = b?.design; const m = b?.mdesign;
  const moved = (o) => Array.isArray(o) && (Number(o[0]) !== 0 || Number(o[1]) !== 0);
  if (!moved(d?.offset) && !moved(m?.offset)) return '';
  const strip = (x) => { const { offset, ...rest } = x ?? {}; return rest; };
  const tOf = (x) => /transform:([^;]*);/.exec(tCss(x))?.[1] ?? 'none';
  const sel = `.fe-block.fe-block-${id}`;
  const desk = tOf(strip(d)); const phone = m ? tOf({ ...strip(d), ...strip(m) }) : desk;
  return `${sel}{transform:${phone}}\n@media (min-width:768px){${sel}{transform:${desk}}}`;
}

// ---------------------------------------------------------------- section divider
/** The faults of a section divider (pure). */
export function dividerFaults(v, where) {
  if (v == null) return [];
  const f = [];
  if (typeof v !== 'object') return [`${where}: divider must be { type, height, width, flipX, flipY }`];
  for (const k of Object.keys(v)) if (!['type', 'height', 'width', 'flipX', 'flipY'].includes(k)) f.push(`${where}: divider field "${k}" is not in the format`);
  if (!DIVIDER_TYPES.includes(v.type ?? 'rounded')) f.push(`${where}: divider type "${v.type}" (${DIVIDER_TYPES.join(', ')}: the types proven in page data)`);
  if (!inRange(v.height ?? 6, 0.5, 30)) f.push(`${where}: divider height 0.5-30 (vw)`);
  if (!inRange(v.width ?? 100, 10, 300)) f.push(`${where}: divider width 10-300 (vw)`);
  return f;
}
/** Squarespace's section.divider page data (as the editor stores it). */
export function dividerValue(v) {
  if (!v) return { enabled: false };
  return { enabled: true, type: v.type ?? 'rounded', width: { unit: 'vw', value: v.width ?? 100 }, height: { unit: 'vw', value: v.height ?? 6 }, isFlipX: !!v.flipX, isFlipY: !!v.flipY,
    offset: px(0), stroke: { style: 'none', color: { type: 'THEME_COLOR' }, thickness: px(6), dashLength: px(5), gapLength: px(15), linecap: 'square' } };
}
/** The design drawing of a divider (pure): the section's foot cut by a curve of `height` vw; the NEXT section's colour
 *  shows through (as Squarespace's clip does). flipY = the curve's middle goes UP into the section. */
export function dividerSvg(v, nextColour) {
  if (!v) return '';
  const h = v.height ?? 6; const w = (v.width ?? 100) / 100; const up = !!v.flipY;
  // rounded: one smooth arc over the whole width (width > 100vw = a flatter arc)
  const x0 = 50 - 50 * w; const x1 = 50 + 50 * w;
  // up: the next colour rises in the middle (a hump); down: the section bulges into the next one (its corners cut)
  const path = up ? `M${x0} 100 Q50 -100 ${x1} 100 Z` : `M${x0} 0 Q50 200 ${x1} 0 L${Math.max(x1, 100)} 0 L${Math.max(x1, 100)} 100 L${Math.min(x0, 0)} 100 L${Math.min(x0, 0)} 0 Z`;
  return `<svg class="sqs-divider" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style="position:absolute;left:0;right:0;bottom:-1px;width:100%;height:${h}vw;z-index:5;display:block;pointer-events:none"><path d="${path}" fill="${nextColour}"/></svg>`;
}

// ---------------------------------------------------------------- section photo + gradient, shape gradient, list variant
/** The CSS of a gradient laid OVER a section's background photo (pure): on the background's ::after (allowed page CSS:
 *  a pseudo layer with a gradient background). sel = the section selector. less = for the site Custom CSS. */
export function photoGradientCss(sel, g, { less = false, onBackground = false } = {}) {
  // onBackground: no photo under it: the layers ARE the section background (no ::after needed)
  const lay = (x) => (onBackground ? `${sel} .section-background{background-image:${gradientBackground(x)}}` : `${sel} .section-background::after{content:"";position:absolute;top:0;right:0;bottom:0;left:0;pointer-events:none;background-image:${gradientBackground(x)}}`);
  let css = lay(g);
  if (g?.m) css += `\n@media screen and (max-width:767px){${lay(g.m)}}`;
  return less ? lessSafe(css) : css;
}
/** The CSS of a gradient CARD (pure): the shape block's own ::before (its corners), the native shape filled with nothing
 *  under it. blockSel = `.fe-block-<id>` (the block id is known after the save; the build writes it then). */
export function shapeGradientCss(blockSel, g, radius = 0, { less = false } = {}) {
  const r = Array.isArray(radius) ? radius : [radius, radius, radius, radius];
  const css = `${blockSel} .sqs-block-content{position:relative}\n${blockSel} .sqs-block-content::before{content:"";position:absolute;top:0;right:0;bottom:0;left:0;z-index:0;pointer-events:none;border-radius:${r[0]}px ${r[1]}px ${r[3]}px ${r[2]}px;background-image:${gradientBackground(g)}}`;
  return less ? lessSafe(css) : css;
}
/** A list section's VARIANT (pure): the look kit file's rules, written with the word SECTION for "this section", scoped
 *  to the real section (section[data-section-id="<id>"]); the part heading follows the owner's pattern for one
 *  section's component look (LOOK-KIT row 20): "native component: list - <page> s<n>". */
export const variantHeading = (page, n) => `native component: list - ${page} s${n}`;
export function listVariantCss(css, sectionSel) {
  // the file's own comments go: the save's CSS guard reads every comment as the heading of a new part (6 Dec 2026)
  return String(css ?? '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*\n+/g, '\n').trim().replace(/\bSECTION\b/g, sectionSel);
}
/** The faults of a variant file's CSS (pure): every rule must start with SECTION (it may style only its own section). */
export function variantFaults(css, where) {
  const f = [];
  const sels = String(css ?? '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').match(/[^{}]+(?=\{)/g) ?? [];
  for (const s of sels.flatMap((x) => x.split(','))) if (s.trim() && !/^SECTION\b/.test(s.trim())) f.push(`${where}: variant rule "${s.trim().slice(0, 60)}" must start with SECTION (a variant styles only its own section)`);
  // 6 Dec 2026 (Wellness home-v2): the site's Custom CSS is LESS, which DIVIDES a "/" in a value: "font: 600 11px/1.4"
  // became a 7.9px font live, "grid-column: 1 / -1" became -1. A value with "/" must be written without it (font-size +
  // line-height, span 2, aspect-ratio 1) or escaped ~"..."
  const decls = String(css ?? '').replace(/\/\*[\s\S]*?\*\//g, '').match(/[a-z-]+\s*:\s*[^;{}]+/gi) ?? [];
  for (const d of decls) { const v = d.replace(/^[a-z-]+\s*:/i, '').replace(/url\([^)]*\)|~"[^"]*"|~'[^']*'|"[^"]*"|'[^']*'/g, ''); if (v.includes('/')) f.push(`${where}: "${d.trim().slice(0, 60)}": a "/" in a value is divided by the site's LESS; write it without "/" or escape it ~"..."`); }
  return f;
}
