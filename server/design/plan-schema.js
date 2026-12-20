// JSON schema for a whole-site design plan, the one thing Claude writes in the design step.
// Written for structured output: every object lists all its keys as required and allows no
// others; choices are enums; no number or length limits (checks.js tests those instead).
//
// A plan:
//   { styles: { palette: { lightest, light, accent, dark, darkest }, fonts: { heading, body },
//               headingTransform: 'none'|'uppercase', buttonShape: 'square'|'rounded'|'pill' },
//     headerButton: { text, link },
//     pages: [ { title, slug, sections: [ { purpose, theme, blocks: [ ... ] } ] } ],
//     notes: [ ... ] }
// Blocks are the section plans squarespace/builder.js builds, mostly Squarespace's own blocks:
//   { type:'text', html, col, row }
//   { type:'button', text, link, style: 'primary'|'secondary'|'tertiary', col, row }
//   { type:'image', source: 'client'|'stock', file, query, alt, fit: 'fill'|'fit', col, row }
//   { type:'shape', colour: palette role, radius: 0..40 px, col, row }
//   { type:'line', col, row }
// Stacking order is the order of a section's blocks (first = bottom), so a shape comes before
// the blocks that sit on it (a card = shape + text, a CTA panel = shape + text + button).
// Code blocks name a library component ({ type:'code', component, props }); raw html is a rare
// fallback. Older plans without button style, image source/file/fit still check and render.
import { treatmentsSchema } from './treatments.js';
import { COMPONENTS } from './components.js';
import { ICON_NAMES } from './icons.js';
import { THEMES } from './themes.js';

const str = { type: 'string' };
const int = { type: 'integer' };
const num = { type: 'number' };
const bool = { type: 'boolean' };
const arr = (items, description) => ({ type: 'array', items, ...(description ? { description } : {}) });
const obj = (properties, description) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false, ...(description ? { description } : {}) });
const oneOf = (...values) => ({ type: 'string', enum: values });
const d = (schema, description) => ({ ...schema, description });

const lines = (what) => d(arr(int), `${what} grid lines [start, end]`);
const place = { col: lines('Column (1..27; content 2..26)'), row: lines('Row (1 and up)') };
const icon = { type: 'string', enum: ICON_NAMES };

/** Props schema of each library component, and the props a block must not leave empty. */
export const COMPONENT_PROPS = {
  eyebrow: {
    needs: ['text'],
    schema: obj({ text: d(str, 'max 40 characters'), align: oneOf('left', 'center'), variant: oneOf('soft', 'outline', 'solid'), dot: bool }),
  },
  'section-title': {
    needs: ['heading'],
    schema: obj({ eyebrow: str, heading: d(str, 'max 70 characters'), highlight: d(str, 'a word or phrase copied from heading, or empty'), subheading: d(str, 'max 180 characters, or empty'), align: oneOf('left', 'center') }),
  },
  'icon-row': {
    needs: ['items'], count: [3, 12],
    schema: obj({ items: arr(obj({ icon, label: d(str, 'max 24 characters'), text: d(str, 'max 60 characters, or empty') }), '3 to 12 items'), variant: oneOf('plain', 'chips', 'cards'), align: oneOf('left', 'center') }),
  },
  stats: {
    needs: ['items'], count: [2, 4],
    schema: obj({ items: arr(obj({ value: num, prefix: str, suffix: str, label: d(str, 'max 40 characters'), decimals: int, plain: d(bool, 'true for years: no thousands comma') }), '2 to 4 figures, each stated in the brief or copy'), variant: oneOf('divided', 'cards', 'big') }),
  },
  marquee: {
    needs: ['items'], count: [4, 12],
    schema: obj({ items: arr(d(str, 'max 30 characters'), '4 to 12 short items'), separator: oneOf('dot', 'star', 'slash'), size: oneOf('small', 'large'), speed: d(num, 'seconds per loop, 20 to 60') }),
  },
  steps: {
    needs: ['items'], count: [3, 5],
    schema: obj({ items: arr(obj({ title: d(str, 'max 32 characters'), text: d(str, 'max 140 characters') }), '3 to 5 steps') }),
  },
  'feature-cards': {
    needs: ['items'], count: [2, 4],
    schema: obj({ items: arr(obj({ icon, title: d(str, 'max 34 characters'), text: d(str, 'max 150 characters'), link: obj({ text: d(str, 'max 20 characters, or "" for no link'), href: d(str, 'a page slug, tel: or mailto:, or ""') }) }), '2 to 4 cards'), numbered: d(bool, 'show 01, 02, ... on the cards'), columns: { type: 'integer', enum: [2, 3, 4] } }),
  },
  'cta-banner': {
    needs: ['heading', 'button'],
    schema: obj({ eyebrow: str, heading: d(str, 'max 60 characters'), text: d(str, 'max 160 characters, or empty'), button: obj({ text: d(str, 'max 26 characters'), link: str }) }),
  },
  icon: {
    needs: ['icon'],
    schema: obj({ icon, size: oneOf('small', 'medium', 'large'), style: oneOf('plain', 'circle'), align: oneOf('left', 'center') }),
  },
  compare: {
    needs: ['us', 'them', 'rows'], count: [3, 8], countKey: 'rows',
    schema: obj({ us: d(str, 'max 24 characters'), them: d(str, 'max 24 characters'), rows: arr(obj({ feature: d(str, 'max 60 characters'), us: { anyOf: [bool, str] }, them: { anyOf: [bool, str] } }), '3 to 8 rows') }),
  },
};

// Every component in the library must have a props schema here.
for (const name of Object.keys(COMPONENTS)) if (!COMPONENT_PROPS[name]) throw new Error(`plan-schema.js has no props schema for component "${name}"`);

export const BLOCK_TYPES = ['text', 'button', 'image', 'shape', 'line', 'code', 'accordion', 'form'];
export const SHAPE_COLOURS = ['lightest', 'light', 'accent', 'dark', 'darkest'];
/** Squarespace's Shape style picker, by data-shape-name (read from the editor 2026-11-21). */
export const SHAPE_STYLES = ['rectangle', 'circle', 'triangle', 'diamond', 'rabbet', 'eight-sided-shield', 'tv', 'octagon', 'rounded-pentagon', 'gear', 'four-point-star', 'open-book', 'pointed-star', 'stepped-cross', 'rounded-star', 'flower', 'four-petal-flower', 'four-leaf-clover', 'horizontal-stacked-circles', 'wide-vertical-stacked-pills', 'horizontal-right-leaning-oval', 'parallelogram', 'arched-window', 'pointed-window', 'award', 'narrow-pow', 'egg', 'hourglass', 'keystone'];
export const BUTTON_STYLES = ['primary', 'secondary', 'tertiary'];
export const IMAGE_SOURCES = ['client', 'stock'];
export const IMAGE_FITS = ['fill', 'fit'];

const textBlock = obj({ type: { type: 'string', const: 'text' }, html: d(str, 'Squarespace text: <h1>-<h4>, <p>, <p class="sqsrte-large">, <p class="sqsrte-small">, <strong>, <em>, <a href>, <ul><li>'), ...place }, 'Text block');
const buttonBlock = obj({ type: { type: 'string', const: 'button' }, text: d(str, 'max 26 characters, names the action'), link: d(str, 'a page slug of this site, tel: or mailto:'), style: d(oneOf(...BUTTON_STYLES), 'primary = filled, secondary = outline, tertiary = text link'), ...place }, 'Button block');
const imageBlock = obj({
  type: { type: 'string', const: 'image' },
  source: d(oneOf(...IMAGE_SOURCES), 'client = one of the client\'s attached photos or cleaned logos, stock = a stock photo found by query'),
  file: d(str, 'source client: the exact name of the attached photo or logo; source stock: ""'),
  query: d(str, 'source stock: 4 to 8 word stock photo search phrase; source client: ""'),
  alt: d(str, 'max 120 characters'),
  fit: d(oneOf(...IMAGE_FITS), 'fill = crop to the block (photos); fit = show whole (images with text or logos)'),
  ...place,
}, 'Image block');
const shapeBlock = obj({ type: { type: 'string', const: 'shape' }, style: d(oneOf(...SHAPE_STYLES), 'Squarespace shape style: rectangle for cards and panels; another style only as a deliberate decorative shape'), colour: d(oneOf(...SHAPE_COLOURS), 'palette colour'), radius: d(int, 'corner radius px, 0 to 40'), ...place }, 'Shape block: a coloured panel; blocks listed after it in the same area sit on top of it (cards, CTA panels)');
const accordionBlock = obj({ type: { type: 'string', const: 'accordion' }, items: arr(obj({ title: d(str, 'the question, max 80 characters'), text: d(str, 'the answer, max 400 characters') }), '3 to 10 items'), ...place }, 'Accordion block (Squarespace own): questions that open to show their answers. Use it for every FAQ.');
export const FORM_FIELDS = ['name', 'email', 'phone', 'subject', 'message', 'service'];
const formBlock = obj({ type: { type: 'string', const: 'form' }, fields: arr(oneOf(...FORM_FIELDS), 'the fields in order; name, email and message at least'), services: arr(str, 'choices for the "service" field (from the copy), or []'), button: d(str, 'submit button text, max 24 characters'), thanks: d(str, 'message shown after sending, max 120 characters'), ...place }, 'Form block (Squarespace own contact form): only on the contact / booking page.');
const lineBlock = obj({ type: { type: 'string', const: 'line' }, ...place }, 'Line block: a thin horizontal divider');
const componentBlocks = Object.entries(COMPONENT_PROPS).map(([name, c]) =>
  obj({ type: { type: 'string', const: 'code' }, component: { type: 'string', const: name }, props: c.schema, ...place }, `Code block: the "${name}" component`));
const htmlBlock = obj({ type: { type: 'string', const: 'code' }, component: { type: 'string', const: 'html' }, html: d(str, 'self-contained HTML with scoped <style>; only when no component fits'), ...place }, 'Code block with raw HTML (rare fallback)');

export const blockSchema = { anyOf: [textBlock, buttonBlock, imageBlock, shapeBlock, lineBlock, accordionBlock, formBlock, ...componentBlocks, htmlBlock] };

const sectionGap = obj({ column: d(int, 'px between grid columns: 11 is the default; 18 to 28 when cards sit edge to edge'), row: d(int, 'px between grid rows: 11 is the default; 16 to 18 for a 2 x 2 grid of cards') }, 'The section grid gap');

const hexColour = (role) => d(str, `${role}, hex #RRGGBB`);

export const planSchema = obj({
  styles: obj({
    palette: obj({
      lightest: hexColour('Lightest: white-theme background'),
      light: hexColour('Light: light-theme background, a quiet tint'),
      accent: hexColour('Accent: buttons, links, bright-theme background'),
      dark: hexColour('Dark: dark-theme background'),
      darkest: hexColour('Darkest: text on light themes, black-theme background'),
    }),
    fonts: obj({ heading: d(str, 'Google font name'), body: d(str, 'Google font name') }),
    headingTransform: oneOf('none', 'uppercase'),
    buttonShape: oneOf('square', 'rounded', 'pill'),
    type: obj({
      h1: d(num, 'Squarespace Heading 1 size value, 2.6 to 8.5 (px at 1440 wide = (value - 1) x 17.3 + 16: 3.4 = 57px, 5 = 85px, 7 = 120px, 8 = 137px)'),
      h2: d(num, 'Heading 2 size value, 2 to 6'),
      h3: d(num, 'Heading 3 size value, 1.4 to 3.2'),
      weight: d(int, 'heading font weight, 400 to 900 (the font must have it)'),
    }, 'The heading scale for THIS site, set from the card direction and the reference pictures'),
    logo: d(str, 'the exact name of a LOGO (from the list) shown in the site header, or "" for the business name as text'),
    treatments: treatmentsSchema,
  }),
  headerButton: obj({ text: d(str, 'max 26 characters'), link: str }, 'The button in the site header'),
  pages: arr(obj({
    title: d(str, 'Navigation title'),
    slug: d(str, 'URL path: "/" for home, then "/about" etc.'),
    sections: arr(obj({
      purpose: d(str, 'What the section does, e.g. "hero", "services", "proof", "call to action"'),
      theme: { type: 'string', enum: THEMES },
      gap: sectionGap,
      blocks: arr(blockSchema),
    })),
  })),
  footer: obj({ theme: { type: 'string', enum: THEMES }, gap: sectionGap, blocks: arr(blockSchema) }, 'The site footer (one section shown on every page): name, one line about the business, contact details from the brief, main links, copyright line'),
  notes: arr(str, 'Up to 5 short notes for the studio owner'),
});
