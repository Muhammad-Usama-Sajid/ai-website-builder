// RECIPE: SMALL LABELS IN THE NATIVE MONOSPACE STYLE, LIKE THE DESIGN (1 Dec 2026, Lumo's finish gate). The design's
// small labels ("NEW YORK CITY", "01 — FRIED SWEETS", "LAYERED") have wide letter spacing (2-3px) and a small size;
// the build made them "Paragraph 3" (<p class="sqsrte-small">), so the parts check lists "lost the design's wide
// LETTER SPACING" and "much BIGGER" on every page. The site's Monospace style is the label style (build-rules.js:
// "small repeated labels are native text in the Monospace style"; site styles set it from the design: DM Sans 600,
// 0.22em). This recipe turns such a one-paragraph text block into <pre><code>...</code></pre> (Monospace), keeping its
// words and its colour span (the <strong> goes: Monospace has its own weight). No CSS, one page at a time.
//   node squarespace/recipes/labels-mono.mjs <page doc.json> <free-design html> <page urlId> <out job.json> [--min-spacing 1]
// The design is opened in the shared browser (http://127.0.0.1:9555) to read the texts with wide letter spacing and a
// small size (<= 16px). The job (block "html" changes) then goes through quick.mjs (try, then --write).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { isMain, TOOL } from './common.mjs';
import { gridSections } from './image-cards.mjs';

const norm = (t) => String(t).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&mdash;|—/g, '—').replace(/&#39;|&rsquo;|’/g, "'").replace(/&nbsp;|\s+/g, ' ').trim().toLowerCase();

/** The Monospace html for a one-paragraph text block, or null when the block is not a single short paragraph. */
export function monoHtml(html, upper = false) {
  const m = String(html ?? '').trim().match(/^<p\b[^>]*>([\s\S]*?)<\/p>$/);
  if (!m || /<p\b|<br|<a\b/i.test(m[1])) return null;
  let inner = m[1].replace(/<\/?strong>/g, '').replace(/<\/?em>/g, '');
  if (norm(inner).length > 60) return null;
  // the design shows the label in capitals (text-transform), Monospace does not: the words themselves in capitals
  if (upper) inner = inner.replace(/(<[^>]+>|&[a-z]+;|&#\d+;)|([^<&]+)/gi, (x, tag, txt) => (tag ? tag : txt.toUpperCase()));
  return `<pre><code>${inner}</code></pre>`;
}

/** Every <p> of a block whose whole text is a design label becomes Monospace (the other paragraphs stay). */
export function monoParagraphs(html, labels) {
  return String(html ?? '').replace(/<p\b[^>]*>[\s\S]*?<\/p>/g, (p) => (labels.has(norm(p)) ? (monoHtml(p, labels.get(norm(p))) ?? p) : p));
}

/** The quick.mjs changes: blocks whose whole text is one of the design labels (lower-case words). */
export function labelChanges(doc, labels) {
  const set = new Map([...labels].map((l) => (Array.isArray(l) ? [norm(l[0]), !!l[1]] : [norm(l), false]))); const sections = []; const done = [];
  gridSections(doc).forEach((s, n) => {
    const blocks = [];
    for (const g of s.fluidEngineContext.gridContents) {
      const v = g.content.value.value ?? {}; const id = String(g.content.value.id).split('_').pop();
      if (typeof v.html !== 'string' || !String(g.content.value.definitionName ?? 'website.components.html').endsWith('html')) continue;
      let h = set.has(norm(v.html)) ? monoHtml(v.html, set.get(norm(v.html))) : null;
      // a label paragraph INSIDE a bigger text block (label + heading + text in one block, e.g. "Event & Catering
      // Quote" over "YOUR INSTANT QUOTE."): only that paragraph becomes Monospace
      if (!h) h = monoParagraphs(v.html, set);
      if (!h || h === v.html) continue;
      blocks.push({ id, html: h }); done.push(`${id}: ${norm(v.html).slice(0, 50)}`);
    }
    if (blocks.length) sections.push({ n: n + 1, id: s.id.slice(0, 12), blocks });
  });
  return { sections, done };
}

/** Runs IN the design page: short texts with wide letter spacing and a small size (the design's labels): [[text, shown in capitals], ...]. */
export function designLabelTexts(minSpacing = 1) {
  const out = new Map();
  for (const el of document.querySelectorAll('body *')) {
    const c = getComputedStyle(el); const ls = parseFloat(c.letterSpacing) || 0; const fs = parseFloat(c.fontSize) || 0;
    if (ls < minSpacing || fs > 16) continue;
    const t = el.textContent.replace(/\s+/g, ' ').trim();
    if (t && t.length <= 60 && el.children.length <= 3) out.set(t, out.get(t) || c.textTransform === 'uppercase');
  }
  return [...out.entries()];
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2); const mi = args.indexOf('--min-spacing');
  const minSpacing = mi >= 0 ? Number(args.splice(mi, 2)[1]) : 1;
  const [docFile, designFile, page, outFile] = args;
  if (!outFile) { console.log('node squarespace/recipes/labels-mono.mjs <page doc.json> <free-design html> <page urlId> <out job.json> [--min-spacing 1]'); process.exit(2); }
  const require = createRequire(path.join(TOOL, 'package.json'));
  const { chromium } = require('playwright-core');
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  let labels = [];
  try { const p = await ctx.newPage(); await p.goto(`file:///${path.resolve(designFile).replace(/\\/g, '/')}`, { waitUntil: 'load' }); labels = await p.evaluate(designLabelTexts, minSpacing); } finally { await ctx.close().catch(() => {}); }
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  const { sections, done } = labelChanges(raw.doc ?? raw, labels);
  console.log(`design labels (letter spacing >= ${minSpacing}px, <= 16px): ${labels.length}`);
  for (const d of done) console.log(`monospace: ${d}`);
  if (!sections.length) { console.log('no label block to change'); process.exit(0); }
  fs.writeFileSync(outFile, JSON.stringify({ page, compare: { design: path.resolve(designFile), sections: sections.map((x) => [x.n, x.n]), widths: [1440, 390] }, changes: { sections }, widths: [1440, 1024, 390], shots: [1440, 390] }, null, 1));
  console.log(`job written: ${outFile} (${done.length} block(s))`);
  process.exit(0);
}
