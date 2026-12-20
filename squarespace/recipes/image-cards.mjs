// RECIPE: IMAGE CARDS WITH THEIR TEXT ON THE PHOTO, NATIVE (rewritten 3 Dec 2026, TOOL-FIX-PLAN phase 3; first made
// 29-30 Nov 2026 for Harbor Health v2, with a CODE block per card: archive/phase3-2026-12-03/image-cards.mjs).
// WHY: the design's image cards (photo, number "01", title, subtitle, "Explore", a tinted fade at the bottom) come out of
// the conversion as an image block + a tertiary BUTTON holding all the card's words ("01 Aesthetics & Hair Regenerative
// beauty Explore") + a text block UNDER the photo, and the photo "fit". The owner's decision (section-pattern-decisions:
// "Photo cards with coloured gradient overlays: native photo cards + the approved gradient CSS"):
//   - the photo fills its block (stretch) with 16px corners (native settings);
//   - the card's TEXT block moves onto the photo's lower part (native text, the site's text styles);
//   - the BUTTON keeps only its label ("Explore") and sits on the photo's last row (the site-wide button style);
//   - the tinted fade = ONE page Custom CSS part "New <page> > card photo gradients" (a ::after gradient per photo,
//     scoped to its section and block: allowed page CSS, code-rules.mjs pageCssFault).
// Optional: --closing <section number> adds the design's warm closing gradient as a section gradient in the same part.
//
//   node squarespace/recipes/image-cards.mjs <page doc.json> <page urlId> <out job.json> [--closing N] [--tints "rgba(..)|rgba(..)"]
// The page document: a GET of /api/pages/by-collection-id/<id> (read only). Then: quick.mjs <site> run <out job.json>
// (try), and with --write to save. Pure functions are exported for the tests (test/image-cards.test.js).
import fs from 'node:fs';
import { isMain } from './common.mjs';

const plain = (h) => String(h ?? '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const lines = (l) => (l?.start ? [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2] : null);
const idEnd = (id) => String(id).split('_').pop();
export const TINTS = ['rgba(70,40,22,.86)', 'rgba(20,60,48,.86)', 'rgba(59,37,71,.88)', 'rgba(14,42,59,.88)'];
export const CLOSING_GRADIENT = 'linear-gradient(100deg,#FAFAF8 0%,#F7EADF 50%,#EDC9AE 100%)';
export const gridSections = (doc) => (doc.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
const kind = (g) => String(g.content.value.definitionName ?? '').replace('website.components.', '');
const overlap = (a, b) => (a && b ? Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2])) : 0);

/** A card button: "NN <words> Explore[ more words]" with a link. Returns { num, words, label } or null. */
export function cardButton(text) {
  const m = /^(\d{2})\s+(.+?)\s+(Explore(?:\s+[A-Za-z]+){0,2})\s*$/.exec(String(text ?? '').trim());
  return m ? { num: m[1], words: m[2], label: m[3] } : null;
}

/** Title and subtitle of a card text block "<h3>01 Title</h3><p><em>Sub</em></p>" (the number dropped). */
export function cardWords(html, num) {
  const parts = [...String(html ?? '').matchAll(/<(h[1-4]|p|pre)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => plain(m[2])).filter(Boolean)
    .map((t) => t.replace(new RegExp(`^${num}\\s*`), '').trim()).filter(Boolean);
  return { title: parts[0] ?? '', sub: parts.slice(1).join(' ') };
}

// ---------------------------------------------------------------- gradient CSS parts (the allowed page CSS)
/** A gradient over ONE photo block (a ::after layer, scoped to its section and block). */
export const photoGradientRule = (sectionId, blockId, gradient) => {
  const b = `section[data-section-id="${sectionId}"] .fe-block-${blockId} .sqs-block-content`;
  return `${b} {\n  position: relative;\n  border-radius: 16px;\n  overflow: hidden;\n}\n${b}::after {\n  content: "";\n  position: absolute;\n  inset: 0;\n  pointer-events: none;\n  background: ${gradient};\n}`;
};
/** A gradient as a whole SECTION's background (a closing band, a gradient band). */
export const sectionGradientRule = (sectionId, gradient) => `section[data-section-id="${sectionId}"] .section-background::after {\n  content: "";\n  position: absolute;\n  inset: 0;\n  pointer-events: none;\n  background: ${gradient};\n}`;
/** ONE page part (heading first: the CSS GUARD and code-rules.mjs judge it by it). */
export const gradientPart = (heading, rules) => `/* ${heading} */\n${rules.join('\n')}\n`;

/**
 * The quick.mjs job parts for every image card of the page (and the closing gradient when asked):
 * { sections (layout changes, native only), css (one page part or ''), heading, found }.
 */
export function imageCardChanges(doc, { page = 'page', tints = TINTS, closing = null } = {}) {
  const r16 = { unit: 'px', value: 16 };
  const radii = { borderRadii: { topLeft: r16, topRight: r16, bottomLeft: r16, bottomRight: r16 } };
  const out = []; const found = []; const rules = [];
  gridSections(doc).forEach((s, si) => {
    const gc = s.fluidEngineContext.gridContents;
    const imgs = gc.filter((g) => kind(g) === 'imageFluid');
    const sec = { n: si + 1, id: s.id.slice(0, 12), blocks: [] };
    for (const b of gc.filter((g) => kind(g) === 'button')) {
      const v = b.content.value.value; const cb = cardButton(v.buttonText);
      if (!cb || !v.buttonLink) continue;
      const bd = lines(b.layout?.desktop);
      const img = imgs.map((g) => ({ g, o: overlap(lines(g.layout?.desktop), bd) })).sort((x, y) => y.o - x.o)[0];
      if (!img || !img.o) continue;
      const txt = gc.find((g) => kind(g) === 'html' && plain(g.content.value.value.html).startsWith(`${cb.num} `));
      const D = lines(img.g.layout.desktop); const M = lines(img.g.layout.mobile) ?? D; const z = (img.g.layout.desktop?.zIndex ?? 0) + 10;
      sec.blocks.push({ id: idEnd(img.g.content.value.id), value: { stretch: true, ...radii } });
      // the label button on the photo's last row; the card's text block on the rows above it (native blocks)
      sec.blocks.push({ id: idEnd(b.content.value.id), value: { buttonText: cb.label }, d: [D[0] + 1, D[1] - 1, D[3] - 2, D[3] - 1], m: [M[0], M[1], M[3] - 2, M[3] - 1], dz: z + 1, mz: z + 1 });
      if (txt) sec.blocks.push({ id: idEnd(txt.content.value.id), d: [D[0] + 1, D[1] - 1, Math.max(D[2], D[3] - 7), D[3] - 2], m: [M[0], M[1], Math.max(M[2], M[3] - 6), M[3] - 2], dva: 'bottom', va: 'bottom', dz: z, mz: z });
      rules.push(photoGradientRule(s.id, img.g.content.value.id, `linear-gradient(180deg,rgba(0,0,0,0) 38%,${tints[(Number(cb.num) - 1 + tints.length) % tints.length]} 100%)`));
      const w = txt ? cardWords(txt.content.value.value.html, cb.num) : { title: cb.words };
      found.push(`section ${si + 1}: card ${cb.num} "${w.title}" -> ${v.buttonLink} (native: photo filled, text and "${cb.label}" button on it, tint by the page CSS part)`);
    }
    if (closing === si + 1) { rules.push(sectionGradientRule(s.id, CLOSING_GRADIENT)); sec.styles = { sectionTheme: 'white' }; found.push(`section ${si + 1}: closing gradient (page CSS part)`); }
    if (sec.blocks.length || sec.styles) { if (!sec.blocks.length) delete sec.blocks; out.push(sec); }
  });
  const heading = `New ${page} > card photo gradients`;
  return { sections: out, css: rules.length ? gradientPart(heading, rules) : '', heading, found };
}

if (isMain(import.meta.url)) {
  const a = process.argv.slice(2);
  const opt = (n) => { const i = a.indexOf(n); return i > 0 ? a[i + 1] : null; };
  const [docFile, page, outFile] = a;
  if (!docFile || !page || !outFile) { console.log('node squarespace/recipes/image-cards.mjs <page doc.json> <page urlId> <out job.json> [--closing N] [--tints "a|b|c"]'); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  const { sections, css, heading, found } = imageCardChanges(raw.doc ?? raw, { page, closing: opt('--closing') ? Number(opt('--closing')) : null, tints: opt('--tints') ? opt('--tints').split('|') : TINTS });
  for (const f of found) console.log(f);
  if (!sections.length) { console.log('no image cards found: nothing to do'); process.exit(0); }
  // a part with this heading is REPLACED, never added twice (quick.mjs, code-rules.mjs assertCssSave)
  fs.writeFileSync(outFile, JSON.stringify({ page, changes: { sections }, ...(css ? { css: { replace: [heading], add: css } } : {}), widths: [1440, 390], shots: [1440, 390] }, null, 1));
  console.log(`job written: ${outFile} (then: quick.mjs <site> run ${outFile} [--write])`);
}
