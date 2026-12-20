// RECIPE: LIGHT CARDS ON A LIGHT SECTION GET THE DESIGN'S THIN BORDER (1 Dec 2026, Lumo's finish: cream cards
// (#FFF3D6) on the cream section (#FBF1DC) were almost invisible on Menu, Events and About; the design draws them with
// a 1px line in the accent colour at low strength). Every SHAPE of the named sections that is at least 3 columns wide
// gets stroke solid 1px <colour> alpha <a>; its whole containerStyles is sent (value fields are replaced, not merged).
//   node squarespace/recipes/card-border.mjs <page doc.json> <page urlId> <out job.json> <section n,...> [--colour accent] [--alpha 0.16] [--compare <design.html>]
// The job then goes through quick.mjs (try, then --write).
import fs from 'node:fs';
import path from 'node:path';
import { isMain, parseArgs } from './common.mjs';
import { gridSections } from './image-cards.mjs';

const width = (l) => (l?.start && l?.end ? l.end.x - l.start.x + 1 : 0);

/** The change list: per named section, every card shape (>= 3 columns on desktop) with a thin border. */
export function borderChanges(doc, sections, { colour = 'accent', alpha = 0.16 } = {}) {
  const secs = gridSections(doc); const out = []; let count = 0;
  for (const n of sections) {
    const s = secs[n - 1]; if (!s) throw new Error(`no grid section ${n}`);
    const blocks = [];
    for (const g of s.fluidEngineContext.gridContents) {
      if (!/shape/.test(String(g.content.value.definitionName ?? '')) || width(g.layout?.desktop) < 3) continue;
      const cs = structuredClone(g.content.value.value?.containerStyles ?? {});
      cs.stroke = { ...(cs.stroke ?? {}), style: 'solid', thickness: { unit: 'px', value: 1 }, color: { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: colour, alphaModifier: alpha } } };
      blocks.push({ id: String(g.content.value.id).split('_').pop(), value: { containerStyles: cs } }); count++;
    }
    if (blocks.length) out.push({ n, id: s.id.slice(0, 12), blocks });
  }
  return { sections: out, count };
}

if (isMain(import.meta.url)) {
  const { pos, opts } = parseArgs(process.argv.slice(2), { values: ['colour', 'alpha', 'compare'] });
  const [docFile, page, outFile, list] = pos;
  if (!list) { console.log('node squarespace/recipes/card-border.mjs <page doc.json> <page urlId> <out job.json> <section n,...> [--colour accent] [--alpha 0.16] [--compare <design.html>]'); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  const { sections, count } = borderChanges(raw.doc ?? raw, list.split(',').map(Number), { colour: opts.colour ?? 'accent', alpha: Number(opts.alpha ?? 0.16) });
  console.log(`${count} card shape(s) get a thin border in section(s) ${list}`);
  const compare = opts.compare ? { design: path.resolve(opts.compare), sections: sections.map((s) => [s.n, s.n]), widths: [1440, 390] } : undefined;
  fs.writeFileSync(outFile, JSON.stringify({ page, ...(compare ? { compare } : {}), changes: { sections }, widths: [1440, 1024, 390], shots: [1440, 390] }, null, 1));
  console.log(`job written: ${outFile}`);
}
