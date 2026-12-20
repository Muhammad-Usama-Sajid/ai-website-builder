import { flatten } from './template.js';

export const HEADING_FONTS = [
  'Cormorant Garamond', 'Playfair Display', 'Fraunces', 'DM Serif Display', 'Libre Baskerville',
  'Marcellus', 'Syne', 'Space Grotesk', 'Poppins', 'Montserrat',
];
export const BODY_FONTS = ['Inter', 'DM Sans', 'Manrope', 'Work Sans', 'Source Sans 3', 'Lato', 'Karla', 'Jost'];

export const DEFAULT_PALETTE = {
  background: '#FAF8F5',
  surface: '#F0EBE4',
  text: '#1D1B19',
  muted: '#5F5A54',
  accent: '#8A5A3B',
  accent_contrast: '#FFFFFF',
  dark: '#211E1B',
};

/** Phrases that make copy read as generic or machine-written. */
export const BANNED_PHRASES = [
  'elevate your', 'unlock', 'seamless', 'tailored solutions', 'look no further', 'welcome to',
  'one-stop', 'take it to the next level', 'second to none', 'state-of-the-art', 'cutting-edge',
  'world-class', 'unparalleled', 'passionate about', 'we pride ourselves', 'in today\'s',
  'game-changer', 'your vision', 'bespoke solutions', 'delve', 'tapestry', 'testament to',
];

const HEX = /^#[0-9a-f]{6}$/i;

function toRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(rgb) {
  return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function mix(a, b, t) {
  const [ra, rb] = [toRgb(a), toRgb(b)];
  return toHex(ra.map((c, i) => c + (rb[i] - c) * t));
}

export function hexToHsl(hex) {
  const [r, g, b] = toRgb(hex).map((c) => c / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return `${h.toFixed(1)}, ${(s * 100).toFixed(1)}%, ${(l * 100).toFixed(1)}%`;
}

/**
 * Make a model-chosen palette safe to ship: valid hex everywhere and readable
 * text on every background. Returns the fixed palette and what was changed.
 */
export function fixPalette(input) {
  const notes = [];
  const palette = {};
  for (const [role, fallback] of Object.entries(DEFAULT_PALETTE)) {
    const value = String(input?.[role] ?? '').trim();
    if (HEX.test(value)) palette[role] = value.toUpperCase();
    else {
      palette[role] = fallback;
      notes.push(`Palette colour "${role}" was not a valid hex value, default used`);
    }
  }
  if (contrast(palette.text, palette.background) < 7) {
    palette.text = contrast('#151515', palette.background) >= contrast('#FFFFFF', palette.background) ? '#151515' : '#FFFFFF';
    notes.push('Text colour did not contrast enough with the background, replaced');
  }
  for (let i = 0; i < 10 && contrast(palette.muted, palette.background) < 4.5; i++) {
    palette.muted = mix(palette.muted, palette.text, 0.25);
    if (i === 0) notes.push('Secondary text colour was too faint on the background, darkened');
  }
  if (contrast(palette.accent_contrast, palette.accent) < 4.5) {
    palette.accent_contrast = contrast('#FFFFFF', palette.accent) >= contrast('#151515', palette.accent) ? '#FFFFFF' : '#151515';
    notes.push('Button text colour did not contrast enough with the accent, replaced');
  }
  if (contrast(palette.dark, palette.background) < 7) {
    palette.dark = palette.text;
    notes.push('Dark section colour was too close to the background, text colour used');
  }
  return { palette, notes };
}

/** Number-like claims ("500+", "98%", "15 years") found in a piece of copy. */
function numberClaims(text) {
  return text.match(/\d[\d,.]*\s?(?:\+|%|k\b)?/gi)?.map((m) => m.trim()) ?? [];
}

/**
 * Review the finished copy for things a person should look at before the
 * site goes to a client. Returns warnings; never changes the copy.
 */
export function reviewCopy(tpl, pages, briefText) {
  const warnings = [];
  for (const row of flatten(tpl, pages)) {
    if (row.kind !== 'text' && row.kind !== 'button-text') continue;
    warnings.push(...reviewText(row.token, row.value, briefText));
  }
  return warnings;
}

/** The same review for one piece of text. `where` names it in the warnings. */
export function reviewText(where, value, briefText) {
  const warnings = [];
  const briefDigits = briefText.replace(/[^\d]+/g, ' ').split(' ').filter(Boolean);
  const text = String(value);
  const lower = text.toLowerCase();
  if (/\[[^\]]*\]|\{\{|lorem ipsum|\btbd\b|\bxxx\b|your (business|company) name/i.test(text)) {
    warnings.push({ level: 'high', where, message: 'Looks like a placeholder was left in the copy' });
  }
  for (const phrase of BANNED_PHRASES) {
    if (lower.includes(phrase)) warnings.push({ level: 'low', where, message: `Generic phrase "${phrase}"` });
  }
  for (const claim of numberClaims(text)) {
    const digits = claim.replace(/[^\d]/g, '');
    if (digits.length === 0) continue;
    if (!briefDigits.includes(digits)) {
      warnings.push({ level: 'high', where, message: `The number "${claim}" is not in the client brief. Confirm it is true or remove it` });
    }
  }
  if (/!/.test(text)) warnings.push({ level: 'low', where, message: 'Contains an exclamation mark' });
  return warnings;
}
