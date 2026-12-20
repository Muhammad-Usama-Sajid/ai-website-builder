// Free checks on a design plan (plain code, no model), and safe fixes for the mechanical problems.
//   checkPlan(plan, { facts, photos })  -> { errors: [{ where, message }], warnings: [...] }
//   autoFix(plan)                       -> { plan (a fixed copy), changes: [text] }
// `facts` is the client brief and the final copy as one text: any number in the plan must appear in it.
// `photos` is the names of the client's attached photos (or null to skip that check).
// Shapes are panels other blocks sit on (cards, CTA panels): anything may overlap a shape.
import { COMPONENTS } from './components.js';
import { ICON_NAMES } from './icons.js';
import { BLOCK_TYPES, BUTTON_STYLES, COMPONENT_PROPS, IMAGE_FITS, IMAGE_SOURCES, SHAPE_COLOURS, SHAPE_STYLES } from './plan-schema.js';
import { DESKTOP, LINES, TYPE_LIMITS, componentHeight, fontPx, plainText, rowsFor, spanWidth, textHeight, typeScale } from './grid.js';
import { HEX, PALETTE_ROLES, THEMES, contrast, isDarkBg, mix, sectionColours } from './themes.js';

const BUTTON_MAX = 26;
const VAGUE_BUTTONS = /^(click here|learn more|read more|submit|more|go|here|find out more)$/i;
const BASELINE_THEMES = ['white', 'light', 'dark', 'black']; // always checked, even if unused
const MIN = { text: 4.5, heading: 3, button: 4.5 };

// ---------------------------------------------------------------- helpers

const clone = (v) => JSON.parse(JSON.stringify(v));
const isLines = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(Number(n)));
const colsMeet = (a, b) => a.col[0] < b.col[1] && b.col[0] < a.col[1];
const rowsMeet = (a, b) => a.row[0] < b.row[1] && b.row[0] < a.row[1];
const placed = (b) => isLines(b?.col) && isLines(b?.row);
const label = (b) => (b.type === 'code' ? `code: ${b.component ?? 'html'}` : b.type);
const isShape = (b) => b?.type === 'shape';
const RADIUS_MAX = 40;
const TOP_ROWS_MAX = 4; // empty rows above a section's first block
const BUTTON_GAP_MAX = 2; // empty rows between a block and the button under it
const photoName = (p) => String(typeof p === 'string' ? p : p?.name ?? '').trim();

/** Every block of a plan with a readable name for messages. */
function* walk(plan) {
  for (const [pi, page] of (plan.pages ?? []).entries()) {
    for (const [si, sec] of (page.sections ?? []).entries()) {
      const secName = `${page.title || page.slug || `page ${pi + 1}`} > section ${si + 1}${sec.purpose ? ` (${sec.purpose})` : ''}`;
      yield { page, sec, secName, blocks: sec.blocks ?? [] };
    }
  }
}
const blockName = (secName, i, b) => `${secName} > block ${i + 1} (${label(b)})`;

/** Rows a block needs at desktop width, or null for blocks whose height is fixed by the plan. */
function rowsNeeded(b, styles) {
  if (!placed(b)) return null;
  const type = { uppercase: styles?.headingTransform === 'uppercase', headingFont: styles?.fonts?.heading ?? '' };
  const width = spanWidth(b.col[0], b.col[1]);
  if (b.type === 'text') return rowsFor(textHeight(b.html, width, { vw: DESKTOP, ...type, scale: typeScale(styles) }));
  if (b.type === 'button') return rowsFor(54); // a medium Squarespace button is about 54px tall
  if (b.type === 'accordion') return 2 * Math.max(1, (b.items ?? []).length); // a closed item is about 2 rows
  if (b.type === 'form') return Math.ceil(2.4 * Math.max(1, (b.fields ?? []).length) + ((b.fields ?? []).includes('message') ? 3 : 0) + 2);
  if (b.type === 'code' && b.component && COMPONENTS[b.component]) {
    const h = componentHeight(b.component, b.props ?? {}, width, type);
    return h ? rowsFor(h) : null;
  }
  return null;
}
const what = (b) => (b.type === 'text' ? 'text' : b.type === 'button' ? 'button' : 'component');

/** The text the plan shows for a block, for the number check. */
function shownText(b) {
  const out = [];
  const leaves = (v, key) => {
    if (['decimals', 'speed', 'columns', 'icon', 'link', 'align', 'variant', 'separator', 'size', 'style'].includes(key)) return;
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'number') out.push(String(v));
    else if (Array.isArray(v)) v.forEach((x) => leaves(x));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, k);
  };
  if (b.type === 'text' || (b.type === 'code' && b.html)) out.push(plainText(b.html));
  if (b.type === 'button') out.push(b.text ?? '');
  if (b.type === 'image') out.push(b.alt ?? '');
  if (b.type === 'code' && b.props) leaves(b.props);
  return out.join(' \n ');
}

const numbersIn = (text) => (String(text).match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,(?=\d{3}\b)/g, ''));

/** One text of everything the client told us plus the final copy, for the number check. */
export function factText(brief = {}, copy = null) {
  const strings = [];
  const leaves = (v) => {
    if (typeof v === 'string') strings.push(v);
    else if (typeof v === 'number') strings.push(String(v));
    else if (Array.isArray(v)) v.forEach(leaves);
    else if (v && typeof v === 'object') Object.values(v).forEach(leaves);
  };
  leaves(brief);
  leaves(copy);
  // "Six players" in the copy makes a big "6" stat card a true fact, not an invented number.
  const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, fifty: 50, hundred: 100 };
  const text = strings.join('\n');
  const numbers = [...new Set((text.toLowerCase().match(/\b[a-z]+\b/g) ?? []).filter((w) => WORDS[w]).map((w) => WORDS[w]))];
  return numbers.length ? `${text}\n${numbers.join(' ')}` : text;
}

// ---------------------------------------------------------------- the checks

function checkStyles(plan, out) {
  const s = plan.styles;
  if (!s) { out.errors.push({ where: 'styles', message: 'The plan has no styles (palette and fonts)' }); return false; }
  let ok = true;
  for (const role of PALETTE_ROLES) {
    if (!HEX.test(String(s.palette?.[role] ?? ''))) { out.errors.push({ where: `styles.palette.${role}`, message: `"${s.palette?.[role] ?? ''}" is not a #RRGGBB colour` }); ok = false; }
  }
  if (!String(s.fonts?.heading ?? '').trim() || !String(s.fonts?.body ?? '').trim()) out.errors.push({ where: 'styles.fonts', message: 'Heading and body fonts are both needed' });
  if (s.headingTransform && !['none', 'uppercase'].includes(s.headingTransform)) out.warnings.push({ where: 'styles.headingTransform', message: `"${s.headingTransform}" is not none or uppercase` });
  if (s.buttonShape && !['square', 'rounded', 'pill'].includes(s.buttonShape)) out.warnings.push({ where: 'styles.buttonShape', message: `"${s.buttonShape}" is not square, rounded or pill` });
  if (ok && contrast(s.palette.lightest, '#000000') < contrast(s.palette.darkest, '#000000')) out.warnings.push({ where: 'styles.palette', message: 'The "lightest" colour is darker than the "darkest" one' });
  for (const [k, [lo, hi]] of Object.entries(TYPE_LIMITS)) {
    const v = Number(s.type?.[k]);
    if (s.type && (!Number.isFinite(v) || v < lo || v > hi)) out.warnings.push({ where: `styles.type.${k}`, message: `Heading size ${s.type?.[k]} is outside ${lo} to ${hi}; ${typeScale(s)[k]} is used` });
  }
  const sc = typeScale(s);
  if (s.type && !(sc.h1 > sc.h2 && sc.h2 > sc.h3)) out.warnings.push({ where: 'styles.type', message: `Heading sizes should step down: h1 ${sc.h1} > h2 ${sc.h2} > h3 ${sc.h3}` });
  return ok;
}

/** Contrast of headings, paragraphs and buttons in each theme the plan uses (and the four basic ones). */
export function contrastProblems(plan) {
  const used = new Set([...walk(plan)].map((x) => x.sec.theme));
  const problems = [];
  for (const theme of THEMES) {
    if (!used.has(theme) && !BASELINE_THEMES.includes(theme)) continue;
    const c = sectionColours(plan.styles.palette, theme);
    const test = (kind, fg, bg) => {
      const ratio = contrast(fg, bg);
      if (ratio < MIN[kind]) problems.push({ theme, kind, ratio, used: used.has(theme), fg, bg });
    };
    test('text', c.text, c.bg);
    test('heading', c.heading, c.bg);
    if (used.has(theme)) test('button', c.button.text, c.button.bg);
  }
  return problems;
}

function checkContrast(plan, out) {
  const what = { text: 'Paragraph text', heading: 'Headings', button: 'Button text' };
  for (const p of contrastProblems(plan)) {
    const list = p.used && p.kind !== 'button' ? out.errors : out.warnings;
    list.push({ where: `theme ${p.theme}`, message: `${what[p.kind]} ${p.fg} on ${p.bg} has contrast ${p.ratio.toFixed(2)}:1, needs ${MIN[p.kind]}:1${p.used ? '' : ' (theme not used yet)'}` });
  }
}

function checkComponent(b, where, out) {
  const name = b.component;
  if (!name && !b.html) { out.errors.push({ where, message: 'Code block has neither a component nor html' }); return; }
  if (!name || name === 'html') {
    if (!String(b.html ?? '').trim()) out.errors.push({ where, message: 'Code block html is empty' });
    else {
      out.warnings.push({ where, message: 'Raw html code block: check it by eye, it is not a library component' });
      if (!/<(style|script|svg|canvas|video|iframe|img)\b/i.test(b.html)) out.warnings.push({ where, message: 'This code block is only text: use a Squarespace Text or Button block instead' });
    }
    return;
  }
  if (!COMPONENTS[name]) { out.errors.push({ where, message: `There is no component called "${name}" (have: ${Object.keys(COMPONENTS).join(', ')})` }); return; }
  const spec = COMPONENT_PROPS[name];
  const props = b.props ?? {};
  for (const key of spec.needs) {
    const v = props[key];
    const empty = v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length) || (key === 'button' && !String(v?.text ?? '').trim());
    if (empty) out.errors.push({ where, message: `Component "${name}" needs "${key}"` });
  }
  if (spec.count) {
    const items = props[spec.countKey ?? 'items'];
    if (Array.isArray(items) && (items.length < spec.count[0] || items.length > spec.count[1])) {
      out.warnings.push({ where, message: `"${name}" has ${items.length} ${spec.countKey ?? 'items'}, it is made for ${spec.count[0]} to ${spec.count[1]}` });
    }
    for (const it of Array.isArray(items) ? items : []) {
      if (it?.icon && !ICON_NAMES.includes(it.icon)) out.warnings.push({ where, message: `Icon "${it.icon}" does not exist, a sparkle will show instead` });
    }
  }
  if (name === 'icon' && props.icon && !ICON_NAMES.includes(props.icon)) out.warnings.push({ where, message: `Icon "${props.icon}" does not exist, a sparkle will show instead` });
  if (name === 'section-title' && props.highlight && !String(props.heading ?? '').includes(props.highlight)) {
    out.warnings.push({ where, message: `Highlight "${props.highlight}" is not in the heading, so nothing is highlighted` });
  }
  // Length limits written in the props schema ("max N characters").
  const limits = (schema, value, path) => {
    if (!schema || value === undefined || value === null) return;
    if (schema.type === 'string' && typeof value === 'string') {
      const max = Number(/max (\d+)/.exec(schema.description ?? '')?.[1]);
      if (max && value.length > Math.round(max * 1.15)) out.warnings.push({ where, message: `${path} is ${value.length} characters, the component is made for about ${max}` });
    } else if (schema.type === 'array' && Array.isArray(value)) value.forEach((v, i) => limits(schema.items, v, `${path} ${i + 1}`));
    else if (schema.type === 'object' && value && typeof value === 'object') for (const [k, s] of Object.entries(schema.properties ?? {})) limits(s, value[k], path ? `${path}.${k}` : k);
  };
  limits(spec.schema, props, '');
}

function checkBlock(b, where, slugs, photos, out) {
  if (!BLOCK_TYPES.includes(b?.type)) { out.errors.push({ where, message: `Unknown block type "${b?.type}"` }); return; }
  if (!placed(b)) { out.errors.push({ where, message: 'Needs col and row, each as [start, end] grid lines' }); return; }
  const [c1, c2] = b.col;
  const [r1, r2] = b.row;
  if (![c1, c2, r1, r2].every(Number.isInteger)) out.errors.push({ where, message: `Grid lines must be whole numbers (col ${c1}-${c2}, row ${r1}-${r2})` });
  if (c1 < 1 || c2 > LINES || c1 >= c2) out.errors.push({ where, message: `Columns ${c1}-${c2} are outside the grid (lines 1 to ${LINES}, start before end)` });
  else if ((c1 < 2 || c2 > 26) && b.type !== 'image' && b.type !== 'shape' && b.component !== 'marquee') out.warnings.push({ where, message: `Columns ${c1}-${c2} reach into the side margin (content sits on lines 2 to 26)` });
  if (r1 < 1 || r2 <= r1) out.errors.push({ where, message: `Rows ${r1}-${r2} are not valid (start at row 1 or later, end after start)` });

  if (b.type === 'text') {
    if (!plainText(b.html)) out.errors.push({ where, message: 'Text block is empty' });
    const h1s = (String(b.html).match(/<h1[\s>]/gi) ?? []).length;
    if (h1s > 1) out.warnings.push({ where, message: 'More than one main heading (h1) in one block' });
  }
  if (b.type === 'button') {
    const t = String(b.text ?? '').trim();
    if (!t) out.errors.push({ where, message: 'Button has no text' });
    else {
      if (t.length > BUTTON_MAX) out.warnings.push({ where, message: `Button text is ${t.length} characters, keep it to ${BUTTON_MAX} or fewer` });
      if (t.split(/\s+/).length > 5) out.warnings.push({ where, message: `Button text "${t}" is long, aim for 2 to 4 words` });
      if (VAGUE_BUTTONS.test(t)) out.warnings.push({ where, message: `Button text "${t}" does not say what happens` });
    }
    const link = String(b.link ?? '').trim();
    if (!link) out.errors.push({ where, message: 'Button has no link' });
    else if (link.startsWith('/') && !slugs.has(link.replace(/[#?].*$/, '').replace(/(.)\/+$/, '$1'))) out.warnings.push({ where, message: `Button links to ${link}, which is not a page in this plan` });
    else if (!/^(\/|tel:|mailto:|https?:\/\/)/.test(link)) out.warnings.push({ where, message: `Button link "${link}" does not look like a link` });
    if (b.style !== undefined && !BUTTON_STYLES.includes(b.style)) out.warnings.push({ where, message: `Button style "${b.style}" is not ${BUTTON_STYLES.join(', ')}` });
  }
  if (b.type === 'image') {
    if (b.source !== undefined && !IMAGE_SOURCES.includes(b.source)) out.warnings.push({ where, message: `Image source "${b.source}" is not ${IMAGE_SOURCES.join(' or ')}` });
    if (b.source === 'client') {
      const file = String(b.file ?? '').trim();
      if (!file) out.errors.push({ where, message: 'Client photo needs the name of the attached file' });
      else if (photos && !photos.some((p) => p.toLowerCase() === file.toLowerCase())) {
        out.warnings.push({ where, message: `"${file}" is not one of the client's photos (${photos.length ? `have: ${photos.slice(0, 12).join(', ')}` : 'none attached'})` });
      }
    } else if (!String(b.query || b.file || '').trim()) out.errors.push({ where, message: 'Image needs a search phrase (query) or a file' });
    if (b.fit !== undefined && !IMAGE_FITS.includes(b.fit)) out.warnings.push({ where, message: `Image fit "${b.fit}" is not ${IMAGE_FITS.join(' or ')}` });
    if (!String(b.alt ?? '').trim()) out.warnings.push({ where, message: 'Image has no alt text' });
  }
  if (b.type === 'shape') {
    if (b.style !== undefined && !SHAPE_STYLES.includes(b.style)) out.errors.push({ where, message: `Shape style "${b.style}" is not a Squarespace shape style` });
    if (!SHAPE_COLOURS.includes(b.colour)) out.errors.push({ where, message: `Shape colour "${b.colour ?? ''}" is not a palette colour (${SHAPE_COLOURS.join(', ')})` });
    const r = b.radius ?? 0;
    if (!Number.isInteger(r) || r < 0 || r > RADIUS_MAX) out.warnings.push({ where, message: `Shape corner radius ${r} should be a whole number from 0 to ${RADIUS_MAX}px` });
  }
  if (b.type === 'code') checkComponent(b, where, out);
  if (b.type === 'accordion') {
    const items = b.items ?? [];
    if (!items.length) out.errors.push({ where, message: 'Accordion has no items' });
    items.forEach((it, i) => { if (!String(it?.title ?? '').trim() || !String(it?.text ?? '').trim()) out.errors.push({ where, message: `Accordion item ${i + 1} needs a title and a text` }); });
  }
  if (b.type === 'form') {
    const f = b.fields ?? [];
    for (const k of ['name', 'email', 'message']) if (!f.includes(k)) out.warnings.push({ where, message: `Form has no "${k}" field` });
    if (!String(b.button ?? '').trim()) out.warnings.push({ where, message: 'Form button has no text' });
  }
  // The owner's corrections: questions belong in an accordion, reasons in cards.
  if (b.type === 'text' && (String(b.html).match(/<h[34][^>]*>[^<]*\?\s*<\/h[34]>/gi) ?? []).length >= 3) out.warnings.push({ where, message: 'Three or more questions in one text block: use an accordion block for an FAQ' });
}

/**
 * Layout facts measured on the owner's gold sites (2026-11-21, 21 sites): cards side by side share a
 * grid line (133 of 135 pairs, none with an empty column between them), an FAQ uses an accordion.
 */
function checkGoldLayout(sec, blocks, secName, out) {
  const rows = new Map();
  for (const b of blocks.filter((x) => x.type === 'shape' && placed(x))) {
    const k = b.row.join('-');
    rows.set(k, [...(rows.get(k) ?? []), b]);
  }
  for (const group of rows.values()) {
    const g = [...group].sort((x, y) => x.col[0] - y.col[0]);
    for (let i = 1; i < g.length; i++) {
      const gap = g[i].col[0] - g[i - 1].col[1];
      if (gap > 0) out.warnings.push({ where: secName, message: `Cards at c${g[i - 1].col.join('-')} and c${g[i].col.join('-')} have ${gap} empty column(s) between them; the gold sites put cards edge to edge (c2-10, c10-18, c18-26) and use the section gap for the space` });
    }
  }
  if (/faq|question/i.test(sec.purpose ?? '') && !blocks.some((b) => b.type === 'accordion')) out.warnings.push({ where: secName, message: 'An FAQ section without an accordion block (the gold sites and the owner use one)' });
}

/**
 * The owner's code budget (2026-11-23): at most a quarter of a page's sections (rounded down, at least 1)
 * may carry a coded part (a raw html block, or code covering most of the section). Small components
 * (eyebrow, icon) do not count.
 */
const SMALL_COMPONENTS = new Set(['eyebrow', 'icon']);
export function codedSections(page) {
  const area = (b) => (placed(b) ? (b.col[1] - b.col[0]) * (b.row[1] - b.row[0]) : 0);
  return (page.sections ?? []).map((sec, si) => ({ sec, si })).filter(({ sec }) => {
    const blocks = sec.blocks ?? [];
    const code = blocks.filter((b) => b.type === 'code' && !SMALL_COMPONENTS.has(b.component));
    if (code.some((b) => !b.component || b.component === 'html')) return true;
    const total = blocks.reduce((s, b) => s + area(b), 0);
    return total > 0 && code.reduce((s, b) => s + area(b), 0) / total > 0.4;
  }).map(({ si }) => si + 1);
}
function checkCodeBudget(plan, out) {
  for (const page of plan.pages ?? []) {
    const n = (page.sections ?? []).length;
    const allowed = Math.max(1, Math.floor(n * 0.25));
    const raw = (page.sections ?? []).map((sec, si) => ((sec.blocks ?? []).some((b) => b.type === 'code' && (!b.component || b.component === 'html')) ? si + 1 : 0)).filter(Boolean);
    const coded = codedSections(page);
    // Hand-written code over budget is an error; heavy use of the ready-made components only a warning.
    if (raw.length > allowed) out.errors.push({ where: page.title || page.slug, message: `${raw.length} of ${n} sections carry hand-coded parts (sections ${raw.join(', ')}); the owner allows at most ${allowed} (about 25%). Build the others from Squarespace blocks` });
    else if (coded.length > allowed) out.warnings.push({ where: page.title || page.slug, message: `${coded.length} of ${n} sections are mostly code blocks (sections ${coded.join(', ')}); the owner's budget is about 25%` });
  }
}

/** Overlaps, and text likely to run into the block under it. */
function checkLayout(blocks, secName, styles, out) {
  const ok = blocks.map((b, i) => ({ b, i })).filter(({ b }) => placed(b));
  for (let x = 0; x < ok.length; x++) {
    for (let y = x + 1; y < ok.length; y++) {
      const { b: a, i: ia } = ok[x];
      const { b, i: ib } = ok[y];
      if (!colsMeet(a, b) || !rowsMeet(a, b) || a.overlap || b.overlap || isShape(a) || isShape(b)) continue;
      const names = `blocks ${ia + 1} (${label(a)}) and ${ib + 1} (${label(b)})`;
      if (a.type === 'image' || b.type === 'image') out.warnings.push({ where: secName, message: `${names} overlap: something sits on top of a picture. Fine only if that is the intended look` });
      else out.errors.push({ where: secName, message: `${names} overlap (columns ${a.col.join('-')} / ${b.col.join('-')}, rows ${a.row.join('-')} / ${b.row.join('-')})` });
    }
  }
  for (const { b: t, i } of ok) {
    const need = rowsNeeded(t, styles);
    if (!need) continue;
    const end = t.row[0] + need;
    const where = blockName(secName, i, t);
    if (end > t.row[1]) out.warnings.push({ where, message: `The ${what(t)} likely needs about ${need} rows (to row ${end}); the plan gives ${t.row[1] - t.row[0]} (rows ${t.row.join('-')})` });
    for (const { b, i: j } of ok) {
      if (b === t || !colsMeet(t, b) || b.row[0] < t.row[1] || b.overlap) continue; // only blocks planned under it
      if (b.row[0] < end) out.warnings.push({ where, message: `Will likely run into block ${j + 1} (${label(b)}) at row ${b.row[0]}: it needs up to row ${end}` });
      else if (t.type === 'text' && b.row[0] === end) out.warnings.push({ where, message: `No spare row between this text and block ${j + 1} (${label(b)}); text that wraps one more line will touch it` });
    }
  }
  // Squeezed text: paragraphs in a column so narrow that each line holds 2 or 3 words (owner's Bloom
  // page, 2026-11-23: three cards in 11 columns read "Bloom Cares / gives back / through").
  for (const { b, i } of ok) {
    if (b.type !== 'text' || !/<(p|li)[\s>]/i.test(String(b.html))) continue;
    const words = plainText(String(b.html).replace(/<h[1-4][\s\S]*?<\/h[1-4]>/gi, ' ')).split(/\s+/).length;
    const perLine = Math.floor(spanWidth(b.col[0], b.col[1]) / (fontPx('p') * 0.52));
    if (words > 8 && perLine < 26) out.errors.push({ where: blockName(secName, i, b), message: `Text is squeezed: about ${perLine} characters (3 or 4 words) per line at columns ${b.col.join('-')}. Make the block at least 5 columns wide, or use fewer cards in the row` });
  }
  for (const { b, i } of ok) {
    if (b.type !== 'code' || b.component !== 'feature-cards') continue;
    const cols = b.props?.columns === 2 ? 2 : 3;
    const inner = (spanWidth(b.col[0], b.col[1]) - (cols - 1) * 18) / cols - 56; // card padding 28px a side
    if (inner < 230) out.errors.push({ where: blockName(secName, i, b), message: `${cols} cards in columns ${b.col.join('-')} leave about ${Math.round(inner)}px of text per card (3 words a line). Give 3 cards at least 20 columns, 2 cards at least 12, or use columns 2` });
  }
  // Spacing: not much empty space at the top, nor above a button.
  const top = Math.min(...ok.map(({ b }) => b.row[0]));
  if (ok.length && top - 1 > TOP_ROWS_MAX) out.warnings.push({ where: secName, message: `${top - 1} empty rows above the first block; use 3 for a big section, 1 for a thin strip, and the same below the last block` });
  for (const { b, i } of ok) {
    if (b.type !== 'button' || shapeUnder(blocks, b)) continue; // buttons on cards may line up at the bottom
    const above = ok.filter(({ b: a }) => a !== b && !isShape(a) && colsMeet(a, b) && a.row[1] <= b.row[0]);
    if (!above.length) continue;
    const gap = b.row[0] - Math.max(...above.map(({ b: a }) => a.row[1]));
    if (gap > BUTTON_GAP_MAX) out.warnings.push({ where: blockName(secName, i, b), message: `${gap} empty rows above this button; one spare row is enough` });
  }
}

/** The shape a block sits on: the last shape listed before it that it overlaps. */
function shapeUnder(blocks, b) {
  const j = blocks.indexOf(b);
  return blocks.slice(0, j).filter((s) => isShape(s) && placed(s) && colsMeet(s, b) && rowsMeet(s, b)).pop() ?? null;
}

/** Blocks on shapes: stacking order, room inside the shape and contrast against its colour. */
function checkShapes(sec, blocks, secName, styles, out) {
  if (!blocks.some(isShape)) return;
  const palette = styles?.palette ?? {};
  const c = PALETTE_ROLES.every((r) => HEX.test(String(palette[r] ?? ''))) && THEMES.includes(sec.theme) ? sectionColours(palette, sec.theme) : null;
  blocks.forEach((b, j) => {
    if (isShape(b) || !placed(b)) return;
    const where = blockName(secName, j, b);
    blocks.forEach((s, i) => {
      if (i > j && isShape(s) && placed(s) && colsMeet(s, b) && rowsMeet(s, b)) out.warnings.push({ where, message: `Shape block ${i + 1} is listed after this block, so it covers it. List shapes before the blocks that sit on them` });
    });
    const s = shapeUnder(blocks, b);
    if (!s) return;
    // Half on a card, half off it (owner's Bloom page, 2026-11-23: a button hung over three cards' bottoms).
    if (b.type !== 'image' && !b.overlap && (b.col[0] < s.col[0] || b.col[1] > s.col[1] || b.row[0] < s.row[0] || b.row[1] > s.row[1])) {
      out.errors.push({ where, message: `Sits half on the ${s.colour} shape (columns ${s.col.join('-')}, rows ${s.row.join('-')}) and half off it (columns ${b.col.join('-')}, rows ${b.row.join('-')}): put it fully inside the shape, or below it` });
    }
    const bg = palette[s.colour];
    if (b.type === 'text') {
      if (b.col[0] <= s.col[0] || b.col[1] >= s.col[1] || b.row[0] <= s.row[0]) out.warnings.push({ where, message: `Text touches the edge of the ${s.colour} shape (columns ${s.col.join('-')}, rows ${s.row.join('-')}); keep it one column and one row inside` });
      const need = rowsNeeded(b, styles);
      if (need && b.row[0] + need > s.row[1]) out.warnings.push({ where, message: `The text likely needs rows ${b.row[0]}-${b.row[0] + need}, past the bottom of its shape (row ${s.row[1]})` });
      if (c && HEX.test(String(bg ?? ''))) {
        const html = String(b.html ?? '');
        const heads = /<h[1-4][\s>]/i.test(html);
        const test = (kind, fg) => {
          const ratio = contrast(fg, bg);
          if (ratio < MIN[kind]) out.warnings.push({ where, message: `${kind === 'heading' ? 'Heading' : 'Text'} colour ${fg} on the ${s.colour} shape ${bg} has contrast ${ratio.toFixed(2)}:1, needs ${MIN[kind]}:1. Pick a shape colour this section's text reads on` });
        };
        if (heads) test('heading', c.heading);
        if (/<(p|li)[\s>]/i.test(html) || !heads) test('text', c.text);
      }
    }
    if (b.type === 'button' && c && HEX.test(String(bg ?? ''))) {
      const primary = (b.style ?? 'primary') === 'primary';
      const fg = primary ? c.button.bg : c.accent;
      const ratio = contrast(fg, bg);
      if (ratio < (primary ? 1.5 : 3)) out.warnings.push({ where, message: `The ${primary ? 'button' : `${b.style} button`} (${fg}) hardly shows on the ${s.colour} shape ${bg} (contrast ${ratio.toFixed(2)}:1)` });
    }
  });
}

/** Phones stack blocks top to bottom, left to right: a picture beside text should come first. */
function checkPhoneOrder(blocks, secName, out) {
  const before = (a, b) => a.row[0] < b.row[0] || (a.row[0] === b.row[0] && a.col[0] < b.col[0]);
  blocks.forEach((img, i) => {
    if (img.type !== 'image' || !placed(img)) return;
    const first = blocks.find((t) => t.type === 'text' && placed(t) && rowsMeet(t, img) && !colsMeet(t, img) && before(t, img) && !shapeUnder(blocks, t));
    if (first) out.warnings.push({ where: blockName(secName, i, img), message: 'On phones this picture shows after the text beside it; start it on a higher row than the text, or on the same row to its left' });
  });
}

function checkNumbers(plan, facts, out) {
  const known = new Set(numbersIn(facts));
  const report = (where, text) => {
    // "01", "02" … are step / list numbering, not facts.
    const missing = [...new Set(numbersIn(text))].filter((n) => !known.has(n) && !/^0\d$/.test(n));
    if (missing.length) out.errors.push({ where, message: `Number${missing.length > 1 ? 's' : ''} ${missing.map((n) => `"${n}"`).join(', ')} not in the brief or copy. Remove ${missing.length > 1 ? 'them' : 'it'} or confirm with the client` });
  };
  if (plan.headerButton?.text) report('header button', plan.headerButton.text);
  for (const { secName, blocks } of walk(plan)) blocks.forEach((b, i) => report(blockName(secName, i, b), shownText(b)));
}

export function checkPlan(plan, { facts = '', photos = null } = {}) {
  const photoNames = Array.isArray(photos) ? photos.map(photoName).filter(Boolean) : null;
  const out = { errors: [], warnings: [] };
  if (!plan || typeof plan !== 'object') return { errors: [{ where: 'plan', message: 'There is no plan' }], warnings: [] };
  const stylesOk = checkStyles(plan, out);
  const pages = plan.pages ?? [];
  if (!pages.length) out.errors.push({ where: 'pages', message: 'The plan has no pages' });
  const slugs = new Set();
  for (const [i, page] of pages.entries()) {
    const where = page.title || `page ${i + 1}`;
    if (!String(page.title ?? '').trim()) out.errors.push({ where, message: 'Page has no title' });
    if (!/^\/[a-z0-9-/]*$/.test(String(page.slug ?? ''))) out.errors.push({ where, message: `Slug "${page.slug ?? ''}" should look like "/" or "/about"` });
    if (slugs.has(page.slug)) out.errors.push({ where, message: `Slug "${page.slug}" is used twice` });
    slugs.add(page.slug);
    if (!(page.sections ?? []).length) out.errors.push({ where, message: 'Page has no sections' });
  }
  if (pages.length && !slugs.has('/')) out.warnings.push({ where: 'pages', message: 'No home page (slug "/")' });
  for (const { sec, secName, blocks } of walk(plan)) {
    if (!THEMES.includes(sec.theme)) out.errors.push({ where: secName, message: `Theme "${sec.theme}" is not a Squarespace theme (${THEMES.join(', ')})` });
    if (!blocks.length) out.errors.push({ where: secName, message: 'Section has no blocks' });
    blocks.forEach((b, i) => checkBlock(b, blockName(secName, i, b), slugs, photoNames, out));
    checkLayout(blocks, secName, plan.styles, out);
    checkTextOnPhoto(blocks, secName, out);
    checkShapes(sec, blocks, secName, plan.styles, out);
    checkPhoneOrder(blocks, secName, out);
    checkGoldLayout(sec, blocks, secName, out);
  }
  if (plan.headerButton?.text && plan.headerButton.text.length > BUTTON_MAX) out.warnings.push({ where: 'header button', message: `Header button text is ${plan.headerButton.text.length} characters, keep it to ${BUTTON_MAX}` });
  if (stylesOk) checkContrast(plan, out);
  if (facts) checkNumbers(plan, facts, out);
  checkCodeBudget(plan, out);
  return out;
}

// ---------------------------------------------------------------- safe fixes

/** Moves every block starting at or below `fromRow` down by `delta` rows (except `skip`). */
function shiftDown(blocks, fromRow, delta, skip) {
  for (const b of blocks) if (b !== skip && placed(b) && b.row[0] >= fromRow) { b.row[0] += delta; b.row[1] += delta; }
}

function fixGrid(b, where, changes) {
  if (!placed(b)) return;
  const before = `col ${b.col.join('-')} row ${b.row.join('-')}`;
  let [c1, c2] = b.col.map((n) => Math.round(Number(n)));
  let [r1, r2] = b.row.map((n) => Math.round(Number(n)));
  if (c1 > c2) [c1, c2] = [c2, c1];
  if (r1 > r2) [r1, r2] = [r2, r1];
  // Past the grid most likely meant "to the content edge" (lines 2 and 26), not into the side margin.
  if (c1 < 1) c1 = 2;
  if (c2 > LINES) c2 = c1 < 26 ? 26 : LINES;
  c1 = Math.min(c1, LINES - 1);
  c2 = Math.max(c2, c1 + 1);
  r1 = Math.max(r1, 1);
  r2 = Math.max(r2, r1 + 1);
  b.col = [c1, c2];
  b.row = [r1, r2];
  const after = `col ${b.col.join('-')} row ${b.row.join('-')}`;
  if (after !== before) changes.push(`${where}: moved into the grid (${before} -> ${after})`);
}

/** Pushes blocks down so nothing overlaps (pictures under text are left alone) and text has room. */
function fixLayout(blocks, secName, styles, changes) {
  for (let pass = 0; pass < 30; pass++) {
    let moved = false;
    const list = blocks.filter(placed).sort((a, b) => a.row[0] - b.row[0] || a.col[0] - b.col[0]);
    outer: for (const t of list) {
      // Plain overlaps between two non-image blocks: the lower one moves under the upper one.
      for (const b of list) {
        if (b === t || b.overlap || t.overlap || t.type === 'image' || b.type === 'image' || isShape(t) || isShape(b) || !colsMeet(t, b) || !rowsMeet(t, b)) continue;
        if (b.row[0] < t.row[0] || (b.row[0] === t.row[0] && blocks.indexOf(b) < blocks.indexOf(t))) continue;
        // Only that block moves; anything it now lands on is fixed on the next pass.
        const delta = t.row[1] + (t.type === 'text' ? 1 : 0) - b.row[0];
        b.row = [b.row[0] + delta, b.row[1] + delta];
        changes.push(`${secName}: block ${blocks.indexOf(b) + 1} (${label(b)}) overlapped block ${blocks.indexOf(t) + 1} (${label(t)}), moved it down ${delta} row${delta > 1 ? 's' : ''}`);
        moved = true;
        break outer;
      }
      // Text (or a button) that needs more rows than planned: give it the rows, and if that runs
      // into the block under it, move that block (and everything below) down, leaving a spare row.
      const need = rowsNeeded(t, styles);
      if (!need) continue;
      const end = t.row[0] + need;
      if (end > t.row[1]) {
        const plannedEnd = t.row[1];
        const under = list.filter((b) => b !== t && !b.overlap && colsMeet(t, b) && b.row[0] >= plannedEnd && b.row[0] < end);
        changes.push(`${secName}: block ${blocks.indexOf(t) + 1} (${label(t)}) now spans rows ${t.row[0]}-${end} (the ${what(t)} needs about ${need} rows)`);
        t.row[1] = end;
        const card = shapeUnder(blocks, t);
        const inset = card ? Math.min(1, Math.max(0, card.row[1] - plannedEnd)) : 0;
        if (card && card.row[1] >= plannedEnd && (under.length || end + inset > card.row[1])) {
          // On a shape (a card or panel): everything from the planned end down moves, and every
          // shape reaching across that row grows with it, so cards keep their inner space and
          // cards side by side stay the same height.
          const from = under.length ? Math.min(...under.map((b) => b.row[0])) : card.row[1];
          const delta = under.length ? end + (t.type === 'text' ? 1 : 0) - from : end + inset - card.row[1];
          if (delta > 0) {
            const across = blocks.filter((s) => isShape(s) && placed(s) && s.row[0] < from && s.row[1] >= from);
            shiftDown(blocks, from, delta, t);
            for (const s of across) s.row[1] += delta;
            changes.push(`${secName}: moved the blocks from row ${from} down ${delta} row${delta > 1 ? 's' : ''}${across.length ? ` and made ${across.length > 1 ? `${across.length} shapes` : 'the shape'} taller` : ''} to leave room for block ${blocks.indexOf(t) + 1}`);
          }
        } else if (under.length) {
          const top = Math.min(...under.map((b) => b.row[0]));
          const delta = end + (t.type === 'text' ? 1 : 0) - top;
          // Only the column under the growing text moves: a list beside it keeps its own spacing
          // (owner's Bloom page, 2026-11-23: the right-hand list got a hole between items 3 and 4).
          // Anything this lands on is put right on the next pass.
          for (const b of blocks) if (b !== t && placed(b) && b.row[0] >= top && colsMeet(b, t)) { b.row[0] += delta; b.row[1] += delta; }
          changes.push(`${secName}: moved block ${blocks.indexOf(under[0]) + 1} (${label(under[0])}) and the blocks below it down ${delta} row${delta > 1 ? 's' : ''} to leave room under block ${blocks.indexOf(t) + 1}`);
        }
        moved = true;
        break;
      }
    }
    if (!moved) return;
  }
}

/** The palette role that is the background of a theme. */
const bgRole = (theme) => (/^light/.test(theme) ? 'light' : /^dark/.test(theme) ? 'dark' : /^black/.test(theme) ? 'darkest' : theme === 'bright' ? 'accent' : 'lightest');

/** Darkens or lightens palette colours, a little at a time, until text, headings and buttons read. */
function fixContrast(plan, changes) {
  const p = plan.styles.palette;
  const before = { ...p };
  for (let i = 0; i < 60; i++) {
    const problem = contrastProblems(plan)[0];
    if (!problem) break;
    const c = sectionColours(p, problem.theme);
    const darkBg = isDarkBg(c.bg);
    if (problem.kind === 'button') {
      // The button background moves away from its text colour.
      const towards = isDarkBg(c.button.text) ? '#FFFFFF' : '#000000';
      const role = c.button.bg === p.accent ? 'accent' : Object.keys(p).find((k) => p[k] === c.button.bg) ?? 'accent';
      p[role] = mix(p[role], towards, 0.08);
    } else if (problem.theme === 'bright' || problem.theme === 'bright-inverse') {
      p.accent = mix(p.accent, isDarkBg(p.accent) ? '#000000' : '#FFFFFF', 0.08);
    } else if (!darkBg) {
      // Dark text on a light background: darken the text colour; once it is near black, lighten the background.
      if (contrast(p.darkest, '#000000') > 1.15) p.darkest = mix(p.darkest, '#000000', 0.12);
      else p[bgRole(problem.theme)] = mix(p[bgRole(problem.theme)], '#FFFFFF', 0.1);
    } else if (contrast(p.lightest, '#FFFFFF') > 1.05) p.lightest = mix(p.lightest, '#FFFFFF', 0.12);
    else p[bgRole(problem.theme)] = mix(p[bgRole(problem.theme)], '#000000', 0.1);
  }
  for (const role of PALETTE_ROLES) if (p[role] !== before[role]) changes.push(`Palette ${role} ${before[role]} -> ${p[role]} so text stays readable (WCAG 4.5:1)`);
}

/** Shape radius into 0..40, unknown button styles to primary, and shapes listed under the blocks they cover. */
function fixShapes(blocks, secName, changes) {
  blocks.forEach((b, i) => {
    if (isShape(b) && b.radius !== undefined) {
      const r = Math.max(0, Math.min(RADIUS_MAX, Math.round(Number(b.radius) || 0)));
      if (r !== b.radius) { changes.push(`${blockName(secName, i, b)}: corner radius ${b.radius} -> ${r}px`); b.radius = r; }
    }
    if (b?.type === 'button' && b.style !== undefined && !BUTTON_STYLES.includes(b.style)) {
      changes.push(`${blockName(secName, i, b)}: button style "${b.style}" -> primary`);
      b.style = 'primary';
    }
  });
  // A shape listed after TEXT, a button or code covers it: move just that shape to below the first such
  // block. A shape listed after a PHOTO is deliberate layering (a card on the photo's edge) and stays
  // (owner's Bloom page, 2026-11-23: moving every shape to the bottom put the photo over the card's text).
  for (let pass = 0; pass < 20; pass++) {
    const i = blocks.findIndex((s, k) => isShape(s) && placed(s) && blocks.slice(0, k).some((b) => !isShape(b) && b.type !== 'image' && placed(b) && colsMeet(s, b) && rowsMeet(s, b)));
    if (i < 0) break;
    const s = blocks[i];
    const first = blocks.findIndex((b) => !isShape(b) && b.type !== 'image' && placed(b) && colsMeet(s, b) && rowsMeet(s, b));
    blocks.splice(i, 1);
    blocks.splice(first, 0, s);
    changes.push(`${secName}: moved the ${s.colour} shape under block ${first + 2} (${label(blocks[first + 1])}) so it sits under the blocks on it`);
  }
}

/**
 * A card meant to overlap a photo's edge was listed BEFORE the photo, so the photo covered the card and
 * its text ended up on the busy photo (owner's Bloom page, 2026-11-23). Lift the card (shape) to just
 * above the last photo it meets, so the card sits on the photo and the text stays on the card.
 */
function fixLayering(blocks, secName, changes) {
  for (let pass = 0; pass < 10; pass++) {
    let moved = false;
    for (const b of blocks) {
      if (!placed(b) || !['text', 'button'].includes(b.type)) continue;
      const s = shapeUnder(blocks, b);
      if (!s) continue;
      const si = blocks.indexOf(s);
      const bi = blocks.indexOf(b);
      const photos = blocks.slice(si + 1, bi).filter((x) => x.type === 'image' && placed(x) && colsMeet(x, b) && rowsMeet(x, b));
      if (!photos.length) continue;
      const last = blocks.indexOf(photos.at(-1));
      blocks.splice(si, 1);
      blocks.splice(last, 0, s); // `last` moved one place up when the shape came out
      changes.push(`${secName}: the ${s.colour} card under block ${bi + 1} (${label(b)}) now sits above the photo it overlaps, so its text stays on the card`);
      moved = true;
      break;
    }
    if (!moved) return;
  }
}

/** Text placed straight on a photo with no card under it: hard to read and cut by the photo's edges. */
// A SCRIM (server/design/from-free.js): a coded part marked `overlap`, listed between a photo and the
// text on it, that covers the text: a dark gradient over a native photo, so the text reads (a hero photo
// with the headline on it). It counts toward the code budget like any coded part.
const covers = (s, b) => s.col[0] <= b.col[0] && s.col[1] >= b.col[1] && s.row[0] <= b.row[0] && s.row[1] >= b.row[1];
const scrimBetween = (blocks, j, i) => blocks.slice(j + 1, i).some((s) => s.type === 'code' && s.overlap && placed(s) && covers(s, blocks[i]));
function checkTextOnPhoto(blocks, secName, out) {
  blocks.forEach((b, i) => {
    if (!placed(b) || b.type !== 'text') return;
    const photo = blocks.find((x, j) => x.type === 'image' && placed(x) && colsMeet(x, b) && rowsMeet(x, b) && (j < i ? (!shapeUnder(blocks, b) || blocks.indexOf(shapeUnder(blocks, b)) < j) && !scrimBetween(blocks, j, i) : true));
    if (photo) out.errors.push({ where: blockName(secName, i, b), message: `Text sits on a photo (block ${blocks.indexOf(photo) + 1}) without a card under it, or under the photo: put the text on a card listed after the photo, or move it off the photo` });
  });
}

export function autoFix(input) {
  const plan = clone(input);
  const changes = [];
  for (const { secName, blocks } of walk(plan)) {
    blocks.forEach((b, i) => fixGrid(b, blockName(secName, i, b), changes));
    fixLayering(blocks, secName, changes);
    fixShapes(blocks, secName, changes);
    fixLayout(blocks, secName, plan.styles, changes);
  }
  const p = plan.styles?.palette;
  if (p && PALETTE_ROLES.every((r) => HEX.test(String(p[r] ?? '')))) {
    for (const r of PALETTE_ROLES) p[r] = p[r].toUpperCase();
    fixContrast(plan, changes);
  }
  // Facts are never changed by code: invented numbers stay as errors for a person to decide.
  return { plan, changes };
}
