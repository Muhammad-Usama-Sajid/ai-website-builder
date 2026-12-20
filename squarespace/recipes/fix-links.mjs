// RECIPE: LINKS TO THE "NEW" PAGES, AFTER THE SWITCH (30 Nov 2026, Harbor Health). Pages are built hidden at
// /new-<slug> and their buttons, text links, code blocks and accordion texts link to each other at /new-<slug>. The
// switch (switch-pages.js) renames the pages to /<slug>, but Squarespace does not rewrite links: they would break.
// This rewrites every "/new-<slug>" link (only slugs of the client's own built pages) to "/<slug>" in the page data.
//   node squarespace/recipes/fix-links.mjs <page doc.json> <page urlId> <out job.json> <slug> [<slug> ...]
// --to-new (1 Dec 2026, Lumo's finish gate: the hidden preview pages linked to /catering-inquiry = 404 on the live
// site, and to the OLD live /menu, /about ...): the other way, BEFORE the switch: "/<slug>" -> "/new-<slug>"
// ("/" -> "/new-home" with slug home), so the preview pages link to each other. The switch then runs it without the flag.
// The job (block "html" / "value" changes) then goes through quick.mjs (try, then --write).
import fs from 'node:fs';
import { isMain } from './common.mjs';
import { gridSections } from './image-cards.mjs';

/** Rewrites href="/new-<slug>..." and plain "/new-<slug>" links for the given slugs. Returns the new text. */
export function rewrite(text, slugs) { return rewriteFromNew(text, slugs); }
function rewriteFromNew(text, slugs) {
  let out = String(text ?? '');
  for (const s of slugs) {
    const from = s === 'home' ? '/new-home' : `/new-${s}`; const to = s === 'home' ? '/' : `/${s}`;
    out = out.replace(new RegExp(`(["'(])${from.replace(/[-/]/g, '\\$&')}(?=["'#?)/])`, 'g'), `$1${to}`);
  }
  return out;
}

/** The other way (before the switch): "/<slug>" -> "/new-<slug>" for the given slugs ("/" -> "/new-home"). */
export function rewriteToNew(text, slugs) {
  let out = String(text ?? '');
  for (const s of slugs) {
    const from = s === 'home' ? '/' : `/${s}`; const to = `/new-${s}`;
    const tail = s === 'home' ? `(?=["'#?)])` : `(?=["'#?)/])`;
    out = out.replace(new RegExp(`(["'(])${from.replace(/[-/]/g, '\\$&')}${tail}`, 'g'), `$1${to}`);
  }
  return out;
}

/** The quick.mjs changes for one page document (toNew: the preview direction, rewriteToNew). */
export function linkChanges(doc, slugs, { toNew = false } = {}) {
  const rewrite = toNew ? rewriteToNew : rewriteFromNew;
  const sections = [];
  gridSections(doc).forEach((s, i) => {
    const blocks = [];
    for (const g of s.fluidEngineContext.gridContents) {
      const v = g.content.value.value ?? {}; const id = String(g.content.value.id).split('_').pop(); const ch = {};
      if (typeof v.html === 'string') { const h = rewrite(v.html, slugs); if (h !== v.html) ch.html = h; }
      if (typeof v.buttonLink === 'string') { const l = rewrite(`"${v.buttonLink}"`, slugs).slice(1, -1); if (l !== v.buttonLink) (ch.value ??= {}).buttonLink = l; }
      if (Array.isArray(v.accordionItems)) { const items = v.accordionItems.map((it) => ({ ...it, description: rewrite(it.description, slugs) })); if (JSON.stringify(items) !== JSON.stringify(v.accordionItems)) (ch.value ??= {}).accordionItems = items; }
      if (Object.keys(ch).length) blocks.push({ id, ...ch });
    }
    if (blocks.length) sections.push({ n: i + 1, id: s.id.slice(0, 12), blocks });
  });
  return sections;
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2); const toNew = args.includes('--to-new');
  const [docFile, page, outFile, ...slugs] = args.filter((a) => a !== '--to-new');
  if (!docFile || !page || !outFile || !slugs.length) { console.log('node squarespace/recipes/fix-links.mjs <page doc.json> <page urlId> <out job.json> <slug> [...]'); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  const sections = linkChanges(raw.doc ?? raw, slugs, { toNew });
  const n = sections.reduce((k, s) => k + s.blocks.length, 0);
  if (!n) { console.log(toNew ? 'no links to the old pages on this page' : 'no /new- links on this page'); process.exit(0); }
  fs.writeFileSync(outFile, JSON.stringify({ page, changes: { sections }, widths: [1440, 390], shots: [] }, null, 1));
  console.log(`job written: ${outFile}: ${n} block(s) with ${toNew ? 'links to the old pages' : '/new- links'}`);
}
