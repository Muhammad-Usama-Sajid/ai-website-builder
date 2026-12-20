// RECIPE: MAKE ROOM IN A SECTION (1 Dec 2026, Lumo's: after the site styles gave the headings the design's size,
// "Our signature Lumo's", "Plan something epic." and others ran into the text under them, because the grid rows
// were set for the old, smaller headings). Every block of ONE section that STARTS at or below a grid row moves down
// by N rows on ONE device, and the section gets N more rows, so the heading above has room and nothing else changes.
//   node squarespace/recipes/make-room.mjs <page doc.json> <page urlId> <out job.json> <section n> <d|m> <fromRow> <rows> [<n> <d|m> <fromRow> <rows> ...]
// fromRow / rows are grid LINES as the layout-edit dump shows them ([c1,c2,r1,r2]: a block starting at line r1).
// Several sections can be given in one job (one save). The job then goes through quick.mjs (try, then --write).
import fs from 'node:fs';
import path from 'node:path';
import { isMain } from './common.mjs';
import { gridSections } from './image-cards.mjs';

const lines = (l) => (l?.start && l?.end ? [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2] : null);

/** One section's change: blocks starting at line >= fromRow move `rows` down on device dev ('d' or 'm').
 *  1 Dec 2026 (Lumo's phone block gaps): several gaps of the SAME section and device in one go: `fromRow` may be a
 *  list of [fromRow, rows] pairs; a block below several of them moves by their SUM (before, two parts for one section
 *  were merged and the later one overwrote the first: the blocks under both gaps moved only once). */
export function roomChange(section, n, dev, fromRow, rows) {
  const key = dev === 'm' ? 'mobile' : 'desktop';
  const gaps = Array.isArray(fromRow) ? fromRow : [[fromRow, rows]];
  const blocks = []; const total = gaps.reduce((a, [, r]) => a + r, 0);
  for (const g of section.fluidEngineContext.gridContents) {
    const l = lines(g.layout?.[key]); if (!l) continue;
    const shift = gaps.filter(([f]) => l[2] >= f).reduce((a, [, r]) => a + r, 0);
    // a SHAPE (card / box) that starts above a gap and ends below it GROWS by that gap, so the texts moved down stay
    // inside their card (1 Dec 2026, Lumo's Home phone: the cards stayed short, texts 0-4px from their edges)
    const grow = /shape/.test(String(g.content.value.definitionName ?? '')) ? gaps.filter(([f]) => l[2] < f && l[3] > f).reduce((a, [, r]) => a + r, 0) : 0;
    if (!shift && !grow) continue;
    blocks.push({ id: String(g.content.value.id).split('_').pop(), [dev]: [l[0], l[1], l[2] + shift, l[3] + shift + grow] });
  }
  const now = section.fluidEngineContext.gridSettings.breakpointSettings[key].rows;
  return { n, id: section.id.slice(0, 12), [dev === 'm' ? 'mobileRows' : 'desktopRows']: now + total, blocks };
}

/** Merges several room changes of the same section (desktop + phone) into one section entry. */
export function mergeSections(list) {
  const by = new Map();
  for (const s of list) {
    const t = by.get(s.n) ?? { n: s.n, id: s.id, blocks: [] }; by.set(s.n, t);
    if (s.desktopRows) t.desktopRows = s.desktopRows; if (s.mobileRows) t.mobileRows = s.mobileRows;
    for (const b of s.blocks) { const have = t.blocks.find((x) => x.id === b.id); if (have) Object.assign(have, b); else t.blocks.push({ ...b }); }
  }
  return [...by.values()].sort((a, b) => a.n - b.n);
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2); const ci = args.indexOf('--compare');
  const design = ci >= 0 ? path.resolve(args.splice(ci, 2)[1]) : null;
  const [docFile, page, outFile, ...rest] = args;
  if (!outFile || !rest.length || rest.length % 4) { console.log('node squarespace/recipes/make-room.mjs <page doc.json> <page urlId> <out job.json> <section n> <d|m> <fromRow> <rows> [...]'); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  const secs = gridSections(raw.doc ?? raw);
  const list = []; const parts = new Map();
  for (let i = 0; i < rest.length; i += 4) {
    const [n, dev, from, rows] = [Number(rest[i]), rest[i + 1], Number(rest[i + 2]), Number(rest[i + 3])];
    if (!secs[n - 1] || !['d', 'm'].includes(dev) || !(rows > 0)) { console.log(`bad part: ${rest.slice(i, i + 4).join(' ')}`); process.exit(2); }
    const k = `${n} ${dev}`; if (!parts.has(k)) parts.set(k, []); parts.get(k).push([from, rows]);
  }
  for (const [k, gaps] of parts) { // several gaps of one section + device add up (roomChange with a list)
    const [n, dev] = [Number(k.split(' ')[0]), k.split(' ')[1]];
    const c = roomChange(secs[n - 1], n, dev, gaps); list.push(c);
    console.log(`section ${n} ${dev === 'd' ? 'desktop' : 'phone'}: ${c.blocks.length} block(s) moved; gaps ${gaps.map(([f, r]) => `line ${f} +${r}`).join(', ')}`);
  }
  const sections = mergeSections(list);
  fs.writeFileSync(outFile, JSON.stringify({ page, ...(design ? { compare: { design, sections: sections.map((s) => [s.n, s.n]), widths: [1440, 390] } } : {}), changes: { sections }, widths: [1440, 1024, 390], shots: [1440, 390] }, null, 1));
  console.log(`job written: ${outFile}`);
}
