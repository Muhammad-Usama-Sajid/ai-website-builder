// Squarespace 7.1 Fluid Engine measurements, shared by the checks and the mockup.
// Desktop grid: 26 columns, so grid LINES run 1..27. Columns 1 and 26 (lines 1-2 and 26-27)
// are the side gutters; content normally sits between lines 2 and 26.
// Measured on the owner's gold sites (data/study): at 1440 wide the content area is 1325px,
// columns are 44.7px with 11px gaps, and a row is 28.5px + 11px gap = 39.5px pitch
// (Squarespace: row height = content width x 0.0215).

export const LINES = 27;
export const CONTENT = [2, 26];
export const GAP = 11;
export const ROW_FACTOR = 0.0215;
export const MAX_WIDTH = 1500;
export const DESKTOP = 1440;
export const PHONE = 390;

/** Width of the content area (between the side gutters) at a window width. */
export const containerWidth = (vw = DESKTOP) => Math.min(MAX_WIDTH, vw * 0.92);

/** Pixel width of a block spanning columns [c1, c2) at a window width (gutter columns counted as content-size). */
export function spanWidth(c1, c2, vw = DESKTOP) {
  const n = Math.max(1, c2 - c1);
  const track = (containerWidth(vw) - 23 * GAP) / 24;
  return n * track + (n - 1) * GAP;
}

/** Height of one row and the distance from one row line to the next. */
export const rowHeight = (vw = DESKTOP) => containerWidth(vw) * ROW_FACTOR;
export const rowPitch = (vw = DESKTOP) => rowHeight(vw) + GAP;

/** Pixel height of a block spanning n rows. */
export const rowsHeight = (n, vw = DESKTOP) => n * rowHeight(vw) + (n - 1) * GAP;

/** Rows a block needs to hold `px` of content. */
export const rowsFor = (px, vw = DESKTOP) => Math.max(1, Math.ceil((px + GAP) / rowPitch(vw)));

// ---------------------------------------------------------------- type sizes
// Squarespace sizes headings as (value - 1) x 1.2vw + 1rem on desktop. These values sit in the
// middle of what the gold sites use (h1 55-78px, h2 39-52px, h3 24-31px, body 16-18px at 1440).
export const TYPE = {
  h1: { value: 3.4, line: 1.2, gap: 0.5 },
  h2: { value: 2.6, line: 1.2, gap: 0.5 },
  h3: { value: 1.9, line: 1.25, gap: 0.6 },
  h4: { value: 1.5, line: 1.3, gap: 0.6 },
  p: { rem: 1.1, line: 1.6, gap: 1 },
  large: { rem: 1.35, line: 1.55, gap: 1 },
  small: { rem: 0.9, line: 1.6, gap: 1 },
};

// Each design sets its own heading sizes (plan.styles.type, Squarespace's Site Styles values): a sporty
// site with references showing 120px+ display headlines cannot be held to the defaults above
// (owner, 2026-11-23: "the headline is tiny next to my references").
export const TYPE_LIMITS = { h1: [2.6, 8.5], h2: [2, 6], h3: [1.4, 3.2] };

/** The design's heading scale { h1, h2, h3, weight, line } with every value kept inside Squarespace's range. */
export function typeScale(styles) {
  const t = styles?.type ?? {};
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(TYPE_LIMITS)) {
    const v = Number(t[k]);
    out[k] = Number.isFinite(v) && v > 0 ? Math.min(hi, Math.max(lo, v)) : TYPE[k].value;
  }
  const w = Number(t.weight);
  out.weight = Number.isFinite(w) && w >= 300 && w <= 900 ? Math.round(w / 100) * 100 : null;
  return out;
}

/** Line height of a heading: big display headings sit tight (1.0), as on the references. */
export const lineFor = (kind, scale = null) => {
  const v = scale?.[kind] ?? TYPE[kind].value;
  return TYPE[kind].value && v >= 4.5 ? 1.0 : v >= 3.6 && TYPE[kind].value ? 1.1 : TYPE[kind].line;
};

/** Font size in px for a text kind at a window width (desktop formula), with the design's own scale. */
export function fontPx(kind, vw = DESKTOP, scale = null) {
  const t = TYPE[kind];
  const v = scale?.[kind] ?? t.value;
  return t.value ? (v - 1) * 0.012 * vw + 16 : t.rem * 16;
}

/** Phone heading size in px: Squarespace scales headings down on phones (about 0.55 rem per step). */
export const phonePx = (kind, scale = null) => ((scale?.[kind] ?? TYPE[kind].value) - 1) * 0.55 * 16 + 16;

/** Site-wide CSS for the design's heading scale (the build adds it as Custom CSS, so the live site matches the mockup). */
export function typeScaleCss(styles) {
  const s = typeScale(styles);
  const rule = (k) => `  h${k.slice(1)} { font-size: ~"calc(${(s[k] - 1).toFixed(2)} * 1.2vw + 1rem)"; line-height: ${lineFor(k, s)};${s.weight ? ` font-weight: ${s.weight};` : ''} }`;
  const phone = (k) => `    h${k.slice(1)} { font-size: ~"calc(${((s[k] - 1) * 0.55).toFixed(2)}rem + 1rem)"; }`;
  return ['/* site-builder: heading scale (start) */', '@media (min-width: 768px) {', ...['h1', 'h2', 'h3'].map(rule), '}', '@media (max-width: 767px) {', ...['h1', 'h2', 'h3'].map(phone), ...(s.weight ? [`    h1, h2, h3 { font-weight: ${s.weight}; }`] : []), '}', '/* site-builder: heading scale (end) */'].join('\n');
}

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&[a-z]+;|&#\d+;/g, 'x');
// What a visitor reads: never the CSS, scripts or SVG inside a code block (their numbers are not claims).
export const plainText = (html) => decode(String(html ?? '').replace(/<(style|script|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** The paragraphs of a text block's HTML, each with its kind (h1..h4, p, large, small, li). */
export function textParts(html) {
  const parts = [];
  const re = /<(h[1-4]|p|li)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(String(html ?? '')))) {
    const tag = m[1].toLowerCase();
    const cls = m[2] ?? '';
    const kind = tag === 'p' ? (/sqsrte-large/.test(cls) ? 'large' : /sqsrte-small/.test(cls) ? 'small' : 'p') : tag === 'li' ? 'p' : tag;
    const text = plainText(m[3]);
    if (text) parts.push({ kind, text, li: tag === 'li' });
  }
  if (!parts.length && plainText(html)) parts.push({ kind: 'p', text: plainText(html) });
  return parts;
}

const SERIF = /garamond|playfair|fraunces|baskerville|serif|marcellus|cormorant|lora|georgia|libre|david|bodoni|caslon|merriweather|crimson|spectral|prata|cinzel/i;

/** Average character width as a share of the font size (a little generous, so estimates err tall). */
// Narrow display fonts: measured on the Bloom mockup (Barlow Condensed caps about 0.46 em a character).
// Treating them as normal-width made the auto-fixer push blocks down for wrapping that never happened.
const CONDENSED = /condensed|narrow|compressed|oswald|anton|bebas|league gothic|fjalla|teko|big shoulders|saira extra|six caps|pathway gothic|antonio/i;

export function charShare({ heading = false, uppercase = false, font = '' } = {}) {
  if (!heading) return 0.52;
  if (CONDENSED.test(font)) return uppercase ? 0.53 : 0.46; // heavy (800) caps run wider than regular
  if (uppercase) return 0.66;
  return SERIF.test(font) ? 0.44 : 0.55; // serif measured at about 0.42 (Cormorant at 1440)
}

/** Lines a piece of text wraps to (greedy word wrap with an average character width). */
export function wrapLines(text, fontSize, widthPx, share = 0.52) {
  const charW = fontSize * share;
  const avail = Math.max(charW * 4, widthPx);
  let lines = 1;
  let used = 0;
  for (const word of String(text ?? '').split(/\s+/).filter(Boolean)) {
    const w = (word.length + 1) * charW;
    if (used > 0 && used + w - charW > avail) { lines++; used = w; } else used += w;
  }
  return lines;
}

/** Estimated pixel height of a text block's HTML at a width. */
export function textHeight(html, widthPx, { vw = DESKTOP, uppercase = false, headingFont = '', scale = null } = {}) {
  let total = 0;
  textParts(html).forEach((part, i) => {
    const size = vw < 768 && scale && TYPE[part.kind].value ? phonePx(part.kind, scale) : fontPx(part.kind, vw, scale);
    const share = charShare({ heading: /^h/.test(part.kind), uppercase, font: headingFont });
    total += wrapLines(part.text, size, widthPx - (part.li ? 24 : 0), share) * size * lineFor(part.kind, scale);
    if (i > 0) total += size * TYPE[part.kind].gap; // space above every part but the first
  });
  return total;
}

/**
 * Estimated desktop pixel height of a library component (see components.js for the sizes these
 * numbers come from). Null for raw html, which cannot be estimated.
 */
export function componentHeight(name, p = {}, widthPx, { uppercase = false, headingFont = '' } = {}) {
  const hs = charShare({ heading: true, uppercase, font: headingFont });
  const items = Array.isArray(p.items) ? p.items : [];
  const body = (text, size, width) => (text ? wrapLines(text, size, width) * size * 1.6 : 0);
  switch (name) {
    case 'eyebrow': return 28; // the pill fits one grid row (measured on the owner's corrected page)
    case 'icon': return ({ small: 22, medium: 28, large: 36 }[p.size] ?? 28) * (p.style === 'circle' ? 2 : 1);
    case 'section-title': {
      const w = p.align === 'center' ? Math.min(widthPx, 820) : widthPx;
      return (p.eyebrow ? 34 + 18 : 0) + wrapLines(p.heading, 57.6, w, hs) * 57.6 * 1.08 + (p.subheading ? 18 + body(p.subheading, 18, Math.min(w, 620)) : 0);
    }
    case 'icon-row': {
      if (p.variant === 'chips') {
        const width = items.reduce((s, it) => s + String(it.label ?? '').length * 8.5 + 64, 0);
        return Math.ceil(width / Math.max(200, widthPx)) * 52;
      }
      const cols = Math.max(1, items.length);
      const cell = (widthPx - (cols - 1) * 18) / cols;
      const tallest = Math.max(0, ...items.map((it) => wrapLines(it.label, 15, cell - 28) * 20 + (it.text ? 4 + body(it.text, 13.6, cell - 28) * 0.9 : 0)));
      return 56 + 12 + tallest + (p.variant === 'cards' ? 44 : 0);
    }
    case 'stats': return (p.variant === 'big' ? 90 : 64) + 12 + 24 + 16 + (p.variant === 'cards' ? 40 : 0);
    case 'marquee': return p.size === 'small' ? 22 : 62;
    case 'steps': {
      const n = Math.max(1, items.length);
      const w = (widthPx - (n - 1) * 28) / n;
      return 56 + Math.max(0, ...items.map((it) => 20 + wrapLines(it.title, 20.8, w, hs) * 26 + 8 + body(it.text, 15.5, w)));
    }
    case 'feature-cards': {
      const cols = p.columns === 2 ? 2 : 3;
      const w = (widthPx - (cols - 1) * 18) / cols - 56;
      const card = Math.max(0, ...items.map((it) => 56 + 48 + 22 + wrapLines(it.title, 20.8, w, hs) * 26 + 8 + body(it.text, 15.5, w)));
      const rows = Math.ceil(items.length / cols);
      return rows * card + (rows - 1) * 18;
    }
    case 'cta-banner': {
      const w = Math.min(720, widthPx - 160);
      return 176 + (p.eyebrow ? 34 + 18 : 0) + wrapLines(p.heading, 54.4, w, hs) * 54.4 * 1.08 + (p.text ? 18 + body(p.text, 17.3, Math.min(w, 520)) : 0) + (p.button?.text ? 18 + 8 + 52 : 0);
    }
    case 'compare': return ((Array.isArray(p.rows) ? p.rows.length : 0) + 1) * 60;
    default: return null;
  }
}
