// RECIPE: A PHONE LAYOUT FROM THE DESKTOP LAYOUT (30 Nov 2026, Harbor Health v2). Sections changed by hand on desktop
// (quick.mjs jobs, the image-card and gallery repairs) kept their OLD phone places: on a phone their blocks piled up.
// This writes NEW native phone places (Fluid Engine mobile grid: columns 2-10, the page data), in reading order:
//   - a full-width block (background picture / gradient) covers the whole phone section;
//   - a CARD (a shape or picture with other blocks on it) becomes full width; what lies on it keeps its place INSIDE the
//     card, scaled (pictures keep their shape, text cards grow for the narrower lines);
//   - every other block is stacked full width, one under the other (short lines and small icons keep a small width);
//   - one empty row between groups; the section gets the rows it needs.
// Then: quick.mjs <site> run <job> (try) shows the phone faults (390 / 375 / 360) before anything is saved.
//   node squarespace/recipes/phone-stack.mjs <page doc.json> <page urlId> <out job.json> <section> [<section> ...]
import fs from 'node:fs';
import { isMain } from './common.mjs';
import { gridSections } from './image-cards.mjs';

const lines = (l) => (l?.start ? [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2] : null);
const idEnd = (id) => String(id).split('_').pop();
const kindOf = (g) => String(g.content.value.definitionName ?? '').replace('website.components.', '');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Blocks of one section as { id, kind, d } (desktop lines), without blocks hidden on phones. */
function blocksOf(sec) {
  return sec.fluidEngineContext.gridContents.map((g) => ({ id: idEnd(g.content.value.id), kind: kindOf(g), d: lines(g.layout?.desktop), hidden: g.layout?.mobile?.visible === false }))
    .filter((b) => b.d && !b.hidden);
}
// a block belongs to a card only when it lies WHOLLY inside it (one column / row of slack); 30 Nov: a hero button that
// only half-covered the hero photo was squeezed into the photo's area on phones
const inside = (b, c) => b !== c && b.d[0] >= c.d[0] - 1 && b.d[1] <= c.d[1] + 1 && b.d[2] >= c.d[2] - 1 && b.d[3] <= c.d[3] + 1 && ((b.d[1] - b.d[0]) * (b.d[3] - b.d[2]) < (c.d[1] - c.d[0]) * (c.d[3] - c.d[2]) || (b.kind === 'code' && c.kind !== 'code'));
// a full-width LINE is a line, not a background (30 Nov: the Joint hero's divider was stretched over the whole section)
const isFull = (b) => b.d[0] <= 1 && b.d[1] >= 27 && b.kind !== 'horizontalrule';

/** Phone places for one section. Returns { blocks: [{ id, m }], mobileRows }. */
export function phoneStack(sec) {
  const all = blocksOf(sec);
  const full = all.filter(isFull);
  const rest = all.filter((b) => !isFull(b));
  // cards: shapes / pictures (at least 4 columns x 3 rows) that hold other blocks and lie in no other card
  const cand = rest.filter((b) => ['shape', 'imageFluid', 'image'].includes(b.kind) && b.d[1] - b.d[0] >= 4 && b.d[3] - b.d[2] >= 3);
  const holds = (c) => rest.some((b) => inside(b, c));
  let cards = cand.filter((c) => holds(c));
  cards = cards.filter((c) => !cards.some((o) => o !== c && inside(c, o) && (o.d[1] - o.d[0]) * (o.d[3] - o.d[2]) > (c.d[1] - c.d[0]) * (c.d[3] - c.d[2])));
  const member = new Map();
  for (const c of cards) for (const b of rest) if (!cards.includes(b) && !member.has(b) && (inside(b, c) || (b.d[0] === c.d[0] && b.d[1] === c.d[1] && b.d[2] === c.d[2] && b.d[3] === c.d[3]))) member.set(b, c);
  const groups = [...cards.map((c) => ({ c, top: c.d[2], left: c.d[0] })), ...rest.filter((b) => !cards.includes(b) && !member.has(b)).map((b) => ({ b, top: b.d[2], left: b.d[0] }))]
    .sort((x, y) => x.top - y.top || x.left - y.left);
  const out = []; let y = 2;
  for (const g of groups) {
    if (g.c) {
      const c = g.c; const cw = c.d[1] - c.d[0]; const ch = c.d[3] - c.d[2];
      const picture = c.kind !== 'shape';
      const fy = picture ? clamp(7 / cw, 0.6, 1.4) : clamp(cw * 0.118, 1, 3); // pictures keep their shape; text cards grow
      const hc = Math.max(2, Math.round(ch * fy));
      // a WIDE text panel (16+ desktop columns) runs edge to edge on phones, its content in columns 2-10 (30 Nov: long
      // headings broke at 360px inside a padded panel)
      const wide = !picture && cw >= 16;
      out.push({ id: c.id, m: wide ? [1, 11, y, y + hc] : [2, 10, y, y + hc] });
      const placed = []; let bottom = y + hc;
      // a TEXT card keeps one empty row at its top and bottom on phones (text 3-8px from the card's edge, 30 Nov)
      const inset = picture ? 0 : 1;
      const mine = [...member].filter(([, cc]) => cc === c).map(([b]) => b).sort((p, q) => p.d[2] - q.d[2] || p.d[0] - q.d[0]);
      // ON A PHOTO only its own overlay (a code block) stays on it; a name card / text that lies on the photo goes UNDER
      // the photo on phones (30 Nov: "Danelle DeBye, MSN, APRN" covered the photo), its background shape hidden there
      const under = picture ? mine.filter((b) => b.kind !== 'code') : [];
      for (const b of mine) {
        if (under.includes(b)) continue;
        const sx = 8 / cw; const words = b.kind !== 'shape' && b.kind !== 'horizontalrule';
        let c1 = clamp(2 + Math.round((b.d[0] - c.d[0]) * sx), 2, 9); let c2 = clamp(2 + Math.round((b.d[1] - c.d[0]) * sx), c1 + 1, 10);
        // words need room: at least 4 phone columns (a 1-column "Before" broke into "Be fo re"; "5 conditions" in 3)
        if (['html', 'button'].includes(b.kind) && c2 - c1 < 4) { c2 = Math.min(10, c1 + 4); c1 = Math.max(2, c2 - 4); }
        // on a TEXT card (a shape) its content keeps one column from the card's edges (the 16px phone rule), and a
        // button gets the card's whole inner width (a narrow button cut its words); picture cards keep their overlay
        if (!picture && !wide) { c1 = clamp(c1, 3, 8); c2 = clamp(c2, c1 + 1, 9); if (b.kind === 'button') { c1 = 3; c2 = 9; } }
        // a text that is wide on desktop (40% of its card or more) gets the card's whole inner width
        if (!picture && ['html', 'accordion'].includes(b.kind) && b.d[1] - b.d[0] >= 0.4 * cw) { c1 = wide ? 2 : 3; c2 = wide ? 10 : 9; }
        if (wide && b.kind === 'button') { c1 = 2; c2 = 10; }
        // an icon needs 2 phone columns (a 44px icon spilled out of one 40px column)
        if (b.kind === 'code' && !picture && c2 - c1 < 2) c2 = Math.min(10, c1 + 2);
        let r1 = y + inset + Math.round((b.d[2] - c.d[2]) * fy); let r2 = Math.max(r1 + 1, y + inset + Math.round((b.d[3] - c.d[2]) * fy));
        // anything squeezed into the same phone columns as an earlier block moves under it (texts, icons, pictures,
        // accordions: 30 Nov, "5 conditions" lay on the accordion, the avatar on its text); a button keeps one row free
        for (const o of placed) if (c1 < o.m[1] && o.m[0] < c2 && r1 < o.m[3] && o.m[2] < r2) { const h = r2 - r1; r1 = o.m[3] + (b.kind === 'button' && o.kind === 'html' ? 1 : 0); r2 = r1 + h; }
        const m = [c1, c2, r1, r2]; if (words) placed.push({ m, kind: b.kind }); out.push({ id: b.id, m });
        bottom = Math.max(bottom, r2 + (words && !picture ? 1 : 0) + inset); // an overlay never makes its photo taller
      }
      if (bottom > y + hc) { const cardOut = out.find((o) => o.id === c.id); cardOut.m[3] = bottom; }
      y = bottom + 1;
      for (const b of under) {
        if (b.kind === 'shape') { out.push({ id: b.id, m: [2, 10, y, y + 1], mvis: false }); continue; }
        const h = Math.max(1, Math.round((b.d[3] - b.d[2]) * clamp((b.d[1] - b.d[0]) * 0.118, 1, 3)));
        out.push({ id: b.id, m: [2, 10, y, y + h] }); y += h + 1;
      }
    } else {
      const b = g.b; const w = b.d[1] - b.d[0]; const h = b.d[3] - b.d[2];
      let m;
      if (b.kind === 'horizontalrule' && w <= 6) m = [2, 2 + clamp(Math.round(w / 2), 1, 8), y, y + 1];
      else if (b.kind === 'code' && w <= 3 && h >= 2) m = [2, 4, y, y + h]; // an icon
      else if (b.kind === 'code' && h <= 1) m = [2, 6, y, y + 1]; // a pill / small label keeps a pill's width
      else if (b.kind === 'button') m = [2, 10, y, y + Math.max(2, h)];
      else { const f = ['html', 'code'].includes(b.kind) ? clamp(w * 0.118, 1, 3) : clamp(7 / Math.max(w, 1) * 1.0, 0.6, 1.4); m = [2, 10, y, y + Math.max(1, Math.round(h * f))]; }
      out.push({ id: b.id, m });
      y = m[3] + (b.kind === 'horizontalrule' ? 0 : 1);
    }
  }
  const rows = y + 2; // one empty row under the last block (30 Nov: "Read our Google reviews" touched the section's bottom)
  for (const b of full) out.push({ id: b.id, m: [1, 11, 1, rows + 1] });
  return { blocks: out, mobileRows: rows };
}

/** The three save steps for phone changes: grow rows (+ hides), places, exact rows. */
export function stepJobs(page, sections, allSections) {
  const cur = (n) => allSections[n - 1]?.fluidEngineContext?.gridSettings?.breakpointSettings?.mobile?.rows ?? 0;
  const one = { page, changes: { sections: sections.map((s) => ({ n: s.n, id: s.id, mobileRows: Math.max(s.mobileRows, cur(s.n)), blocks: s.blocks.filter((b) => b.mvis === false).map((b) => ({ id: b.id, mvis: false })) })) }, widths: [390], shots: [] };
  const two = { page, changes: { sections: sections.map((s) => ({ n: s.n, id: s.id, blocks: s.blocks.map((b) => { const x = { ...b }; delete x.mvis; return x; }) })) }, widths: [390, 1440], shots: [] };
  const three = { page, changes: { sections: sections.map((s) => ({ n: s.n, id: s.id, mobileRows: s.mobileRows })) }, widths: [390, 1440], shots: [390] };
  return [one, two, three];
}

if (isMain(import.meta.url)) {
  const [docFile, page, outFile, ...secs] = process.argv.slice(2);
  if (!docFile || !page || !outFile || !secs.length) { console.log('node squarespace/recipes/phone-stack.mjs <page doc.json> <page urlId> <out job.json> <section> [...]'); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8')); const all = gridSections(raw.doc ?? raw);
  const sections = secs.map(Number).map((n) => { const s = all[n - 1]; if (!s) throw new Error(`no grid section ${n}`); const r = phoneStack(s); return { n, id: s.id.slice(0, 12), mobileRows: r.mobileRows, blocks: r.blocks }; });
  fs.writeFileSync(outFile, JSON.stringify({ page, changes: { sections }, widths: [390, 375, 360, 1440], shots: [390] }, null, 1));
  console.log(`job written: ${outFile}: ${sections.map((s) => `section ${s.n}: ${s.blocks.length} blocks, ${s.mobileRows} phone rows`).join('; ')}`);
  // THE THREE SAVES (30 Nov 2026): a try cannot show row counts or hidden blocks, and Squarespace refuses a section with
  // fewer rows than its lowest block. So: -1 = rows that only GROW (+ hides), -2 = the places, -3 = the exact rows.
  for (const [k, job] of stepJobs(page, sections, all).entries()) fs.writeFileSync(outFile.replace(/\.json$/, `-${k + 1}.json`), JSON.stringify(job, null, 1));
  console.log(`  steps: ${outFile.replace(/\.json$/, '-1/-2/-3.json')} (save them in this order)`);
}
