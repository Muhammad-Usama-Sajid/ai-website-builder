// RECIPE: CAPITALS LIKE THE DESIGN, INSIDE THE PAGE (1 Dec 2026, Lumo's finish gate). The design writes its small
// labels ("NEW YORK CITY", "01 — FRIED SWEETS", "LAYERED") and some headings ("OF NY") in capitals by CSS
// (text-transform: uppercase). The build keeps the words as typed ("New York City"), so the built page shows them in
// small letters. On a LIVE site the site-wide fix (meta-labels-style.mjs) waits for the owner's word; this recipe is
// the page-level fix: the words themselves are written in capitals in the page's text blocks and code blocks.
//   node squarespace/recipes/caps-from-design.mjs <page doc.json> <free-design html> <page urlId> <out job.json>
// The design is opened in the shared browser (http://127.0.0.1:9555) to read which texts show in capitals. A text
// run of a block (">text<") whose words equal such a design text (any case) is written in capitals. The job (block
// "html" changes) then goes through quick.mjs (try, then --write).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { isMain, TOOL } from './common.mjs';
import { gridSections } from './image-cards.mjs';

const norm = (t) => String(t).replace(/&amp;/g, '&').replace(/&mdash;|—/g, '—').replace(/&nbsp;|\s+/g, ' ').trim().toLowerCase();

/** Upper-cases every text run (between tags, outside <style>/<script>) whose words are one of `caps` (lower-case). */
export function capsHtml(html, caps) {
  const set = new Set([...caps].map(norm));
  let out = ''; const s = String(html ?? '');
  const re = /<(style|script)\b[\s\S]*?<\/\1>|<[^>]+>|[^<]+/gi; let m;
  while ((m = re.exec(s))) {
    const part = m[0];
    if (part.startsWith('<') || !set.has(norm(part))) { out += part; continue; }
    out += part.replace(/(&[a-z]+;|&#\d+;)|([^&]+)/gi, (x, ent, txt) => (ent ? ent : txt.toUpperCase()));
  }
  return out;
}

/** The quick.mjs changes for one page document. */
export function capsChanges(doc, caps) {
  const sections = []; const done = [];
  gridSections(doc).forEach((s, n) => {
    const blocks = [];
    for (const g of s.fluidEngineContext.gridContents) {
      const v = g.content.value.value ?? {}; const id = String(g.content.value.id).split('_').pop();
      if (typeof v.html !== 'string') continue;
      const h = capsHtml(v.html, caps);
      if (h !== v.html) { blocks.push({ id, html: h }); done.push(`${id}: ${h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)}`); }
    }
    if (blocks.length) sections.push({ n: n + 1, id: s.id.slice(0, 12), blocks });
  });
  return { sections, done };
}

/** Runs IN the design page: the texts shown in capitals by CSS (short ones: labels and headings), and the texts
 *  shown as typed ({ caps, plain }). */
export function designCapsTexts() {
  const caps = new Set(); const plain = new Set();
  for (const el of document.querySelectorAll('body *')) {
    const up = getComputedStyle(el).textTransform === 'uppercase';
    for (const n of el.childNodes) { const t = n.nodeType === 3 ? n.textContent.replace(/\s+/g, ' ').trim() : ''; if (t && t.length <= 60 && /[a-z]/.test(t)) (up ? caps : plain).add(t); }
  }
  return { caps: [...caps], plain: [...plain] };
}

/** Design texts to write in capitals: shown in capitals and never shown as typed (1 Dec 2026, Lumo's: "Kunafa Cups"
 *  is a capital strip word AND a card heading, "Lumo's" a capital stamp AND an italic heading word: left as they are). */
export function capsOnly({ caps, plain }) {
  const p = new Set(plain.map(norm));
  return caps.filter((t) => !p.has(norm(t)));
}

if (isMain(import.meta.url)) {
  const [docFile, designFile, page, outFile] = process.argv.slice(2);
  if (!outFile) { console.log('node squarespace/recipes/caps-from-design.mjs <page doc.json> <free-design html> <page urlId> <out job.json>'); process.exit(2); }
  const require = createRequire(path.join(TOOL, 'package.json'));
  const { chromium } = require('playwright-core');
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  let caps = [];
  try { const p = await ctx.newPage(); await p.goto(`file:///${path.resolve(designFile).replace(/\\/g, '/')}`, { waitUntil: 'load' }); caps = capsOnly(await p.evaluate(designCapsTexts)); } finally { await ctx.close().catch(() => {}); }
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  const { sections, done } = capsChanges(raw.doc ?? raw, caps);
  console.log(`design texts in capitals: ${caps.length}`);
  for (const d of done) console.log(`capitals: ${d}`);
  if (!sections.length) { console.log('nothing to write in capitals'); process.exit(0); }
  fs.writeFileSync(outFile, JSON.stringify({ page, compare: { design: path.resolve(designFile), sections: sections.map((x) => [x.n, x.n]), widths: [1440, 390] }, changes: { sections }, widths: [1440, 390], shots: [1440, 390] }, null, 1));
  console.log(`job written: ${outFile} (${done.length} block(s))`);
  process.exit(0);
}
