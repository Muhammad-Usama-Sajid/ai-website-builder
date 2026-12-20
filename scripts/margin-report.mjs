// THE GRID-MARGIN CHECK AS A REPORT ON ONE PAGE (owner, 11 Dec 2026: "Wellness is on check v4, so the grid-margin check
// (v7) never ran on Root & Rise, and cards went outside the grid on phone. Make it possible to run the v7 grid-margin
// check on one page as a REPORT only, without moving the site"). The site's check version is NOT read or changed; the
// gate is not judged; nothing is saved; the shared browser is not used (a hidden Chrome of its own).
//   node scripts/margin-report.mjs <clientId> <page> [--file <drawing.html>]
// 1. THE LIST (v6 item 8 + v7 Q-P2-MARGINS, layout-check.mjs marginFaults): a block in the page's edge column, desktop
//    and phone; a photo at the page edge only where the approved design shows it (bleed).
// 2. THE DRAWING (default design/grid-look-<page>.html, the last look round; --file another): every drawn part at 1440
//    and 390 against the grid's inner edges as the page draws them (design-grid-match.mjs measureElements: section
//    "inner"), so a card that LOOKS outside the grid is named too. A photo touching the page edge is left to the list
//    rule (its bleed); a section's wave edge is no part.
// Prints "items: N" and one "- " line per item; exit 0 (a report never stops anything).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { marginFaults } from './layout-check.mjs';
import { readSite, readPage, expandPage, designDir, kindOf } from '../squarespace/layout-list.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPORT_WIDTHS = [1440, 390];

/** The list part (pure): x = the expanded page list. */
export function listMarginItems(x) {
  return x.sections.filter((s) => kindOf(s) !== 'list').flatMap((s) => marginFaults(s.blocks).map((f) => `LIST ${f}`));
}

/** The drawing part (pure): meas = measureElements() of the drawing at width w. A part more than 2px past the grid's
 *  inner edge = an item; a photo touching the page edge (its bleed: the list rule) and a wave edge are not judged. */
export function drawnMarginItems(meas, w) {
  const out = [];
  for (const s of meas?.sections ?? []) {
    if (!s.inner) continue;
    for (const e of s.els ?? []) {
      if (e.edge || e.w >= s.w - 4) continue; // (a band as wide as the page is the section's own, not a part)
      if (e.kind === 'image' && (e.x <= 1 || e.x + e.w >= s.w - 1)) continue;
      const left = s.inner.l - e.x; const right = e.x + e.w - s.inner.r;
      if (left > 2 || right > 2) out.push(`DRAWN ${w}px s${s.i + 1} ${e.kind}${e.text ? ` "${String(e.text).slice(0, 30)}"` : ''} ${Math.round(e.w)}x${Math.round(e.h)} at x ${Math.round(e.x)}: ${Math.round(Math.max(left, right))}px past the grid's ${left > right ? 'left' : 'right'} inner edge (${s.inner.l}-${s.inner.r})`);
    }
  }
  return out;
}

export async function marginReport(client, page, { file = null } = {}) {
  const site = readSite(client);
  const x = expandPage(readPage(client, page), site);
  const items = listMarginItems(x);
  const drawn = file ?? path.join(designDir(client), `grid-look-${page}.html`);
  if (fs.existsSync(drawn)) {
    const { chromium } = await import('playwright-core');
    const { measureFile } = await import('./design-grid-match.mjs');
    const br = await chromium.launch({ channel: 'chrome', headless: true });
    try { const m = await measureFile(await br.newPage(), drawn, { widths: REPORT_WIDTHS }); for (const w of REPORT_WIDTHS) items.push(...drawnMarginItems(m[w], w)); } finally { await br.close(); }
  } else items.push(`(no drawing ${path.relative(ROOT, drawn)}: the list part only)`);
  return { items, drawn: fs.existsSync(drawn) ? drawn : null };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const fi = args.indexOf('--file'); const file = fi >= 0 ? path.resolve(args.splice(fi, 2)[1]) : null;
  const [client, page] = args;
  if (!client || !page) { console.log('usage: node scripts/margin-report.mjs <clientId> <page> [--file <drawing.html>]'); process.exit(2); }
  const r = await marginReport(client, page, { file });
  console.log(`GRID-MARGIN REPORT ${page} (report only: the site's check version is not read or changed; nothing saved)${r.drawn ? `; drawing ${path.relative(ROOT, r.drawn)}` : ''}`);
  console.log(`items: ${r.items.filter((l) => !l.startsWith('(')).length}`); for (const l of r.items) console.log(`- ${l}`);
  void pathToFileURL;
}
