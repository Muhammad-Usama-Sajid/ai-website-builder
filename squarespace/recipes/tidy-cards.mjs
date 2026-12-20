// RECIPE: THE CONVERSION'S USUAL LEFTOVERS AROUND CARDS (30 Nov 2026, Harbor Health: the same faults on all 13 pages).
// Finds, in the page document, and proposes the native fix for each (a quick.mjs job; review the list it prints):
//   - GAP STRIPS: narrow shapes (1 column wide, 4+ rows tall) the converter drew between / beside cards -> removed
//     (cards on neighbouring grid columns already have the column gap; from-free.js rule 7d stops new ones);
//   - ICON SQUARES: small shapes (up to 2 columns x 3 rows) under an icon code block -> removed (the icon draws its circle);
//   - CARDS in the section's own colour (a lightAccent / theme-coloured shape of 4+ columns holding text) on a light
//     section -> white with 12px corners (the design's white cards);
//   - with --closing N: the warm closing gradient on section N, with --band N: the Ocean Ink -> Plum band gradient on
//     dark section N: since 3 Dec 2026 (TOOL-FIX-PLAN phase 3, no code by design) ONE page Custom CSS gradient part
//     (recipes/image-cards.mjs sectionGradientRule), not a full-width code block.
//   node squarespace/recipes/tidy-cards.mjs <page doc.json> <page urlId> <out job.json> [--closing N] [--band N ...]
import fs from 'node:fs';
import { isMain } from './common.mjs';
import { gridSections, CLOSING_GRADIENT, sectionGradientRule, gradientPart } from './image-cards.mjs';

const lines = (l) => (l?.start ? [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2] : null);
const idEnd = (id) => String(id).split('_').pop();
const kind = (g) => String(g.content.value.definitionName ?? '').replace('website.components.', '');
export const BAND_GRADIENT = 'linear-gradient(115deg,#0E2A3B 0%,#1B2C47 52%,#4B3157 100%)';
const colourOf = (v) => (v?.backgroundColor?.type === 'SITE_PALETTE_COLOR' ? v.backgroundColor.sitePaletteColor.colorName : v?.backgroundColor?.type === 'THEME_COLOR' ? 'theme' : null);

/** The tidy changes for a page document. Returns { sections, found }. */
export function tidyChanges(doc, { closing = null, bands = [], page = 'page' } = {}) {
  const r = (v) => ({ unit: 'px', value: v });
  const white = { backgroundColor: { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'white', alphaModifier: 1 } }, borderRadii: { topLeft: r(12), topRight: r(12), bottomLeft: r(12), bottomRight: r(12) } };
  const out = []; const found = []; const rules = [];
  gridSections(doc).forEach((s, si) => {
    const n = si + 1; const gc = s.fluidEngineContext.gridContents;
    const light = !/dark|black/.test(String(s.styles?.sectionTheme ?? ''));
    const items = gc.map((g) => ({ g, id: idEnd(g.content.value.id), k: kind(g), d: lines(g.layout?.desktop), v: g.content.value.value ?? {} })).filter((x) => x.d);
    const sec = { n, id: s.id.slice(0, 12), remove: [], blocks: [], add: [] };
    for (const x of items.filter((q) => q.k === 'shape')) {
      const w = x.d[1] - x.d[0]; const h = x.d[3] - x.d[2]; const c = colourOf(x.v);
      const alpha = x.v?.backgroundColor?.sitePaletteColor?.alphaModifier ?? 1;
      if (w === 1 && h >= 4 && (c === 'lightAccent' || c === 'theme' || c === 'white')) { sec.remove.push(x.id); found.push(`section ${n}: gap strip ${x.id} c${x.d[0]}-${x.d[1]} r${x.d[2]}-${x.d[3]} removed`); continue; }
      const icon = items.find((q) => q.k === 'code' && q.d[0] <= x.d[1] && q.d[1] >= x.d[0] && q.d[2] <= x.d[3] && q.d[3] >= x.d[2]);
      if (w <= 2 && h <= 3 && icon && (c === 'lightAccent' || c === 'theme') && alpha > 0) { sec.remove.push(x.id); found.push(`section ${n}: icon square ${x.id} under icon ${icon.id} removed`); continue; }
      const holdsText = items.some((q) => q.k === 'html' && q.d[0] >= x.d[0] && q.d[1] <= x.d[1] && q.d[2] >= x.d[2] && q.d[3] <= x.d[3]);
      if (light && w >= 4 && holdsText && (c === 'lightAccent' || c === 'theme') && alpha > 0) { sec.blocks.push({ id: x.id, value: white }); found.push(`section ${n}: card ${x.id} c${x.d[0]}-${x.d[1]} -> white`); }
    }
    if (closing === n) { sec.styles = { sectionTheme: 'white' }; rules.push(sectionGradientRule(s.id, CLOSING_GRADIENT)); found.push(`section ${n}: closing gradient (page CSS part)`); }
    if (bands.includes(n)) { sec.styles = { sectionTheme: 'dark' }; rules.push(sectionGradientRule(s.id, BAND_GRADIENT)); found.push(`section ${n}: band gradient (dark, page CSS part)`); }
    for (const key of ['remove', 'blocks', 'add']) if (!sec[key].length) delete sec[key];
    if (Object.keys(sec).length > 2) out.push(sec);
  });
  const heading = `New ${page} > section gradients`;
  return { sections: out, found, css: rules.length ? gradientPart(heading, rules) : '', heading };
}

if (isMain(import.meta.url)) {
  const a = process.argv.slice(2);
  const [docFile, page, outFile] = a;
  if (!docFile || !page || !outFile) { console.log('node squarespace/recipes/tidy-cards.mjs <page doc.json> <page urlId> <out job.json> [--closing N] [--band N ...]'); process.exit(2); }
  const closing = a.includes('--closing') ? Number(a[a.indexOf('--closing') + 1]) : null;
  const bands = a.flatMap((x, i) => (x === '--band' ? [Number(a[i + 1])] : []));
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  const { sections, found, css, heading } = tidyChanges(raw.doc ?? raw, { closing, bands, page });
  for (const f of found) console.log(f);
  if (!sections.length) { console.log('nothing to tidy'); process.exit(0); }
  fs.writeFileSync(outFile, JSON.stringify({ page, changes: { sections }, ...(css ? { css: { replace: [heading], add: css } } : {}), widths: [1440, 390], shots: [1440] }, null, 1));
  console.log(`job written: ${outFile}`);
}
