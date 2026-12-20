// Squarespace section colour themes, worked out from a design plan's 5-colour palette the way
// Squarespace 7.1 does it (read from the owner's gold sites: data/study/sites/*.json colours.themes).
// Palette roles: lightest (Squarespace "white"), light ("lightAccent"), accent, dark ("darkAccent"),
// darkest ("black").
import { contrast } from '../checks.js';

export const THEMES = ['white', 'white-bold', 'light', 'light-bold', 'bright', 'bright-inverse', 'dark', 'dark-bold', 'black', 'black-bold'];
export const PALETTE_ROLES = ['lightest', 'light', 'accent', 'dark', 'darkest'];
export const HEX = /^#[0-9a-f]{6}$/i;

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** a moved toward b by t (0..1). */
export const mix = (a, b, t) => { const [x, y] = [rgb(a), rgb(b)]; return hex(x.map((v, i) => v + (y[i] - v) * t)); };

/** The solid colour `fg` at `alpha` shows as on top of `bg`. */
export const blend = (fg, alpha, bg) => mix(bg, fg, alpha);

export { contrast };

/** Whichever of two colours reads better on `bg`. */
export const readable = (bg, a, b) => (contrast(a, bg) >= contrast(b, bg) ? a : b);

/** True when light text belongs on this background. */
export const isDarkBg = (bg) => contrast('#FFFFFF', bg) > contrast('#000000', bg);

const PARAGRAPH_ALPHA = 0.85; // Squarespace's non-bold themes show paragraphs slightly softer than headings

/**
 * The colours one section theme shows: background, headings, paragraphs, small accents
 * (links, eyebrows) and the primary button.
 */
export function sectionColours(palette, theme) {
  const { lightest: W, light: L, accent: A, dark: D, darkest: B } = palette;
  const inverse = readable(A, W, B); // Squarespace "safeInverseAccent"
  const safeDark = (bg) => (contrast(D, bg) >= 3 ? D : B);
  const safeLight = (bg) => (contrast(L, bg) >= 3 ? L : W);
  const onLight = (bg, bold) => ({
    bg, heading: bold ? safeDark(bg) : B, text: bold ? B : blend(B, PARAGRAPH_ALPHA, bg), accent: contrast(A, bg) >= 3 ? A : safeDark(bg),
    button: bold ? { bg: safeDark(bg), text: readable(safeDark(bg), W, B) } : { bg: A, text: inverse },
  });
  const onDark = (bg, bold) => ({
    bg, heading: bold ? safeLight(bg) : W, text: bold ? W : blend(W, PARAGRAPH_ALPHA, bg), accent: safeLight(bg),
    button: bold ? { bg: safeLight(bg), text: readable(safeLight(bg), D, B) } : { bg: W, text: readable(W, D, B) },
  });
  switch (theme) {
    case 'white-bold': return onLight(W, true);
    case 'light': return onLight(L, false);
    case 'light-bold': return onLight(L, true);
    case 'dark': return onDark(D, false);
    case 'dark-bold': return onDark(D, true);
    case 'black': return onDark(B, false);
    case 'black-bold': return onDark(B, true);
    case 'bright': return { bg: A, heading: inverse, text: inverse, accent: inverse, button: { bg: inverse, text: A } };
    case 'bright-inverse': return { bg: inverse, heading: A, text: A, accent: A, button: { bg: A, text: inverse } };
    default: return onLight(W, false); // white
  }
}

/** The 7-colour theme the code-block components take, from the plan's 5-colour palette. */
export function componentTheme(styles) {
  const p = styles.palette;
  let muted = mix(p.darkest, p.lightest, 0.3);
  for (let i = 0; i < 10 && contrast(muted, p.lightest) < 4.5; i++) muted = mix(muted, p.darkest, 0.3);
  return {
    palette: { background: p.lightest, surface: p.light, text: p.darkest, muted, accent: p.accent, accent_contrast: readable(p.accent, p.lightest, p.darkest), dark: p.darkest },
    fonts: { heading: styles.fonts?.heading ?? 'Inter', body: styles.fonts?.body ?? 'Inter' },
  };
}

/**
 * Theme and tone for the components in one section. Dark backgrounds get the components' dark
 * tone; on a bright (accent) section the accent is swapped for its readable opposite so dots and
 * icons do not vanish into the background.
 */
export function componentStyle(styles, sectionTheme) {
  const base = componentTheme(styles);
  const c = sectionColours(styles.palette, sectionTheme);
  const tone = isDarkBg(c.bg) ? 'dark' : 'light';
  if (contrast(base.palette.accent, c.bg) >= 2) return { theme: base, tone };
  const accent = c.accent === c.bg || contrast(c.accent, c.bg) < 2 ? readable(c.bg, styles.palette.lightest, styles.palette.darkest) : c.accent;
  return { theme: { ...base, palette: { ...base.palette, accent, accent_contrast: readable(accent, styles.palette.lightest, styles.palette.darkest) } }, tone };
}

/** Gives every code block of a plan the component theme and tone the builder should use. */
export function prepareForBuild(plan) {
  for (const page of plan.pages ?? []) {
    for (const sec of page.sections ?? []) {
      const { theme, tone } = componentStyle(plan.styles, sec.theme);
      for (const blk of sec.blocks ?? []) if (blk.type === 'code') { blk.componentTheme = theme; blk.tone = tone; }
    }
  }
  return plan;
}
