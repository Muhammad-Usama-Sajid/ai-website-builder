// Site-wide style TREATMENTS: how premium Squarespace sites get a Dribbble look without coded sections
// (owner, 2026-11-23: "the references were achievable with 25% coding, we are still not close").
// Pro Squarespace designers do this with Site Styles + a little site-wide Custom CSS: pill buttons with
// an arrow circle, cut-corner photos everywhere, one accent-coloured word in headings, card styles.
// The mockup draws all design treatments. Squarespace builds use the native controls for type, photos and cards.
//   treatmentsSchema           -> part of plan.styles (plan-schema.js)
//   mockupTreatmentCss(styles) -> CSS for mockup.js
//   siteCss(styles)            -> shared button CSS for the Squarespace site
import fs from 'node:fs';
import path from 'node:path';

const CORNERS = ['square', 'rounded', 'cut', 'cut-one', 'arch'];
export const treatmentsSchema = {
  type: 'object',
  description: 'Site-wide finishing touches (Custom CSS made by the tool, not code blocks): pick them from the references',
  properties: {
    photoCorners: { type: 'string', enum: CORNERS, description: 'every photo: square, rounded, cut (two opposite corners cut at 45 degrees, angular sporty look), cut-one (only the top-right corner cut), arch (rounded top)' },
    cornerSize: { type: 'integer', description: 'px of the rounding or the cut, 0 to 80 (e.g. 16 rounded, 36 cut)' },
    cardCorners: { type: 'string', enum: CORNERS, description: 'shape blocks used as cards and panels, same choices' },
    buttonArrow: { type: 'boolean', description: 'true = buttons carry a small arrow in a circle at the end (as on many sport and SaaS references)' },
    headingAccent: { type: 'boolean', description: 'true = <em> words inside headings show upright in the ACCENT colour (one key word per heading, as the references highlight a word)' },
    photoShadow: { type: 'boolean', description: 'true = a soft shadow under photos and cards (only for light, airy references)' },
  },
  required: ['photoCorners', 'cornerSize', 'cardCorners', 'buttonArrow', 'headingAccent', 'photoShadow'],
  additionalProperties: false,
};

export const DEFAULT_TREATMENTS = { photoCorners: 'square', cornerSize: 0, cardCorners: 'square', buttonArrow: false, headingAccent: false, photoShadow: false };

export function treatments(styles) {
  const t = { ...DEFAULT_TREATMENTS, ...(styles?.treatments ?? {}) };
  t.cornerSize = Math.max(0, Math.min(80, Math.round(Number(t.cornerSize) || 0)));
  for (const k of ['photoCorners', 'cardCorners']) if (!CORNERS.includes(t[k])) t[k] = 'square';
  return t;
}

/** The CSS that shapes a box's corners (clip-path for cuts, so it works on any element). */
function cornerCss(kind, size) {
  const s = `${size}px`;
  if (kind === 'rounded') return `border-radius:${s};overflow:hidden;`;
  if (kind === 'arch') return 'border-radius:999px 999px 0 0;overflow:hidden;';
  if (kind === 'cut') return `clip-path:polygon(${s} 0,100% 0,100% calc(100% - ${s}),calc(100% - ${s}) 100%,0 100%,0 ${s});`;
  if (kind === 'cut-one') return `clip-path:polygon(0 0,calc(100% - ${s}) 0,100% ${s},100% 100%,0 100%);`;
  return '';
}

const ARROW = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 17L17 7M9 7h8v8'/%3E%3C/svg%3E\")";

/** The mockup's CSS for the treatments (mockup class names). */
export function mockupTreatmentCss(styles) {
  const t = treatments(styles);
  const out = [];
  const photo = cornerCss(t.photoCorners, t.cornerSize || 24);
  if (photo) out.push(`.b-image:not(.is-logo) .in{${photo}}`);
  const card = cornerCss(t.cardCorners, t.cornerSize || 24);
  if (card) out.push(`.b-shape .shp[data-style="rectangle"]{${card}}`);
  if (t.photoShadow) out.push('.b-image:not(.is-logo) .in,.b-shape .shp{box-shadow:0 18px 40px -18px rgba(0,0,0,.35)}');
  // The live rule (siteCss) uses the SITE accent (--accent-hsl), the same on every theme; a dark theme's own
  // accent is a light colour, so the mockup takes the palette accent too.
  const accent = /^#[0-9a-f]{6}$/i.test(String(styles?.palette?.accent ?? '')) ? styles.palette.accent : 'var(--ac)';
  if (t.headingAccent) out.push(`.sqs-html h1 em,.sqs-html h2 em,.sqs-html h3 em{font-style:normal;color:${accent}}`);
  if (t.buttonArrow) out.push(`.sq-btn:not(.s-tertiary){gap:12px;padding-right:.55em}.sq-btn:not(.s-tertiary)::after{content:"";flex:none;width:2.1em;height:2.1em;border-radius:50%;background:currentColor;-webkit-mask:${ARROW} center/55% no-repeat,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:${ARROW} center/55% no-repeat,linear-gradient(#000 0 0);mask-composite:exclude}`);
  return out.join('\n');
}

/**
 * Shared button CSS for Squarespace. Photos, shapes, and typography are handled by native design settings.
 */
export function siteCss(styles) {
  const t = treatments(styles);
  const rules = [];
  if (t.buttonArrow) rules.push(`.sqs-block-button-element:not(.sqs-button-element--tertiary) { display: inline-flex; align-items: center; gap: 12px; }\n.sqs-block-button-element:not(.sqs-button-element--tertiary)::after { content: ""; width: 2.1em; height: 2.1em; border-radius: 50%; background: currentColor; -webkit-mask: ${ARROW} center/55% no-repeat, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask: ${ARROW} center/55% no-repeat, linear-gradient(#000 0 0); mask-composite: exclude; }`);
  return ['/* site-builder: treatments (start) */', ...rules, '/* site-builder: treatments (end) */'].join('\n');
}

export function saveSharedButtonCss(clientDir, styles) {
  const current = path.join(clientDir, 'site.css');
  const css = `${siteCss(styles)}\n`;
  if (!fs.existsSync(current)) {
    fs.writeFileSync(current, css);
    return current;
  }
  if (fs.readFileSync(current, 'utf8').trim() === css.trim()) return current;
  const reviewDir = path.join(clientDir, 'pages', 'css-review');
  fs.mkdirSync(reviewDir, { recursive: true });
  const proposal = path.join(reviewDir, 'shared-buttons.css');
  fs.writeFileSync(proposal, css);
  return proposal;
}
