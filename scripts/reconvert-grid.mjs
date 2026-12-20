// RE-CONVERT AN OLD GRID PAGE (work order 6, owner 8 Dec 2026) to the new list rules, IN THE GRID PAGE (the source; the
// list is then converted again from it, so its proof of origin holds):
//   - a colour span that stores one of the site's 5 colours as a colour code -> Squarespace's palette class (by name);
//   - 2+ text blocks (or one block of only typed bullets) with typed bullets ("• ...", "✓ ...") in the same columns, one under the other -> ONE text block
//     with a real list (<ul data-rte-list="default"><li><p>...</p></li></ul>); the divider lines lying between those
//     points go (a list has no line per point).
// Then: node scripts/grid-design.mjs look ... (look at it) and node scripts/grid-design.mjs done <id> <page>.
//   node scripts/reconvert-grid.mjs <clientId> <page> [--write]      (dry: prints what would change)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BULLET = /^\s*(?:[•·▪●◦✓✔✗✕×\-–—*])\s+/;
const plain = (h) => String(h ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** The top-level grid blocks of a grid page: [{ start, end, html, cls, d, m }] (a balanced <div> scan; pure). */
export function gridBlocks(html) {
  const out = []; const re = /<(div|a)\s+class="fe-block b\b[^"]*"[^>]*>/g; let m;
  while ((m = re.exec(html))) {
    const tagName = m[1]; let depth = 0; let i = m.index; const open = new RegExp(`<${tagName}\\b`, 'g'); const tagRe = new RegExp(`<\\/?${tagName}\\b[^>]*>`, 'g');
    tagRe.lastIndex = i; let t; let end = -1;
    while ((t = tagRe.exec(html))) { if (t[0].startsWith('</')) { depth--; if (!depth) { end = t.index + t[0].length; break; } } else depth++; }
    if (end < 0) break;
    const head = m[0]; const cls = /class="([^"]*)"/.exec(head)[1];
    const v = (k) => { const x = new RegExp(`--${k}:\\s*([\\d.]+)\\/([\\d.]+)\\/([\\d.]+)\\/([\\d.]+)`).exec(head); return x ? x.slice(1).map(Number) : null; };
    out.push({ start: m.index, end, html: html.slice(m.index, end), cls, d: v('d'), m: v('m') });
    re.lastIndex = end; void open;
  }
  return out;
}

/** A css colour (#rgb, #rrggbb, rgb(r, g, b)) as #RRGGBB, or null (pure). */
export function hexOf(c) {
  const s = String(c ?? '').trim();
  let m = /^#([0-9a-f]{6})$/i.exec(s); if (m) return `#${m[1].toUpperCase()}`;
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s); if (m) return `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toUpperCase();
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*1(?:\.0+)?\s*)?\)$/i.exec(s);
  if (m) return `#${m.slice(1, 4).map((x) => Number(x).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  return null;
}

/** Colour codes of the site's 5 colours -> palette classes (pure). slots = { name: '#RRGGBB' }. -> { html, n }
 * 8 Dec 2026 (Wellness grid pages): EVERY colour form is read: the palette span in any attribute order, a plain
 * <span style="color:..">, and a colour on the paragraph / heading itself (<p style="color:..">), also as #rgb / rgb().
 * A colour that is not one of the 5 site colours stays as it is (the list check names it). */
export function colourNames(html, slots) {
  let n = 0;
  const slotOf = (c) => { const hex = hexOf(c); return hex ? Object.entries(slots ?? {}).find(([, h]) => hexOf(h) === hex)?.[0] ?? null : null; };
  // the colour in a style attribute and the style without it ('' when nothing else is left)
  const split = (style) => {
    const decl = style.split(';').map((x) => x.trim()).filter(Boolean);
    const i = decl.findIndex((x) => /^color\s*:/i.test(x)); if (i < 0) return null;
    const colour = decl[i].replace(/^color\s*:\s*/i, '');
    const others = decl.filter((_, k) => k !== i);
    return { colour, rest: others.length ? `${others.join(';')};` : '' };
  };
  // 1. spans: class sqsrte-text-color--custom (or no class) + style color, attributes in any order
  let out = String(html).replace(/<span\b([^>]*)>/gi, (all, attrs) => {
    const cls = /\bclass="([^"]*)"/i.exec(attrs)?.[1] ?? null; const style = /\bstyle="([^"]*)"/i.exec(attrs)?.[1] ?? null;
    if (style == null || (cls != null && !/(^|\s)sqsrte-text-color--custom(\s|$)/.test(cls))) return all;
    const s = split(style); if (!s) return all; const slot = slotOf(s.colour); if (!slot) return all;
    const other = attrs.replace(/\s*\bclass="[^"]*"/i, '').replace(/\s*\bstyle="[^"]*"/i, '');
    n++; return `<span class="sqsrte-text-color--${slot}"${s.rest ? ` style="${s.rest}"` : ''}${other}>`;
  });
  // 2. a colour on the paragraph / heading / list item itself -> its words in the palette span
  out = out.replace(/<(p|h[1-4]|li)\b([^>]*)\bstyle="([^"]*)"([^>]*)>([\s\S]*?)<\/\1>/gi, (all, tag, a1, style, a2, inner) => {
    const s = split(style); if (!s) return all; const slot = slotOf(s.colour); if (!slot) return all;
    n++; return `<${tag}${a1}${s.rest ? `style="${s.rest}"` : ''}${a2}><span class="sqsrte-text-color--${slot}">${inner}</span></${tag}>`.replace(/<(\w+)\s+>/, '<$1>');
  });
  return { html: out, n };
}

/** Typed-bullet point blocks -> ONE list block; the lines between them go (pure). -> { html, lists, linesRemoved }
 * 8 Dec 2026: points are grouped PER <section> (grid rows restart in each section: two sections' points with the same
 * columns and rows became one list on Stacy's Services), and a run of 2 points, or one block of typed bullets, is a
 * real list too (before: only 3+ blocks; Wellness Root & Rise has them 2 by 2). */
export function pointsToLists(html) {
  const blocks = gridBlocks(html);
  const firstP = (b) => plain(/<p\b[^>]*>([\s\S]*?)<\/p>/.exec(b.html)?.[1] ?? '');
  const texts = blocks.filter((b) => /(^|\s)t(\s|$)/.test(b.cls) && b.d && BULLET.test(firstP(b)) && !/<ul\b|<ol\b/.test(b.html));
  const styleOf = (b) => / (h[1-4]|p[1-3]|mono)\b/.exec(b.cls)?.[1];
  const sectionStarts = [...String(html).matchAll(/<section\b/g)].map((x) => x.index);
  const sectionOf = (pos) => sectionStarts.filter((s) => s <= pos).length;
  const groups = new Map();
  for (const b of texts) { const k = `${sectionOf(b.start)}|${styleOf(b)}|${b.d[1]}|${b.d[3]}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
  const edits = []; let lists = 0; let linesRemoved = 0;
  for (const g of groups.values()) {
    g.sort((a, c) => a.d[0] - c.d[0]);
    const runs = []; let run = [g[0]];
    for (let i = 1; i < g.length; i++) { if (g[i].d[0] - run[run.length - 1].d[2] <= 3) run.push(g[i]); else { runs.push(run); run = [g[i]]; } }
    runs.push(run);
    for (const r of runs) {
      const first = r[0]; const last = r[r.length - 1];
      const pOpen = /<p\b[^>]*>/.exec(first.html)[0];
      // every paragraph of the points' blocks, without its typed bullet (also when the bullet sits inside a colour span
      // or <em>); a single block becomes a list only when ALL its paragraphs are typed bullets
      const paras = r.flatMap((b) => [...b.html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((x) => x[1]));
      if (r.length === 1 && !paras.every((p) => BULLET.test(plain(p)))) continue;
      lists++;
      const items = paras.map((p) => p.replace(/^((?:\s*<[^>]+>)*)\s*[•·▪●◦✓✔✗✕×\-–—*]\s+/, '$1'));
      const list = `<ul data-rte-list="default">${items.map((it) => `<li>${pOpen}${it}</p></li>`).join('')}</ul>`;
      const d = [first.d[0], first.d[1], last.d[2], first.d[3]];
      const ms = r.map((b) => b.m).filter(Boolean); const m = ms.length ? [Math.min(...ms.map((x) => x[0])), ms[0][1], Math.max(...ms.map((x) => x[2])), ms[0][3]] : null;
      let merged = first.html.replace(/<p\b[^>]*>[\s\S]*<\/p>/, list).replace(/--d:\s*[\d.]+\/[\d.]+\/[\d.]+\/[\d.]+/, `--d:${d.join('/')}`);
      if (m) merged = merged.replace(/--m:\s*[\d.]+\/[\d.]+\/[\d.]+\/[\d.]+/, `--m:${m.join('/')}`);
      edits.push({ start: first.start, end: first.end, text: merged });
      for (const b of r.slice(1)) edits.push({ start: b.start, end: b.end, text: '' });
      // the divider lines lying between the points (inside the list's desktop area)
      for (const l of blocks.filter((b) => /(^|\s)line(\s|$)/.test(b.cls) && b.d)) {
        if (l.d[0] >= d[0] && l.d[2] <= d[2] + 1 && l.d[1] < d[3] && d[1] < l.d[3]) { edits.push({ start: l.start, end: l.end, text: '' }); linesRemoved++; }
      }
    }
  }
  const uniq = [...new Map(edits.map((e) => [e.start, e])).values()].sort((a, b) => b.start - a.start);
  let out = String(html); for (const e of uniq) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return { html: out, lists, linesRemoved };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const [client, page] = args.filter((a) => !a.startsWith('--'));
  if (!client || !page) { console.log('usage: node scripts/reconvert-grid.mjs <clientId> <page> [--write]'); process.exit(2); }
  const { readSite, designDir } = await import('../squarespace/layout-list.mjs');
  const f = path.join(designDir(client), `grid-${page}.html`);
  if (!fs.existsSync(f)) { console.log(`no grid page ${f}: the page must first be drawn on the grid (node scripts/grid-design.mjs start ${client} ${page})`); process.exit(1); }
  const site = readSite(client); const before = fs.readFileSync(f, 'utf8');
  const c = colourNames(before, site.__slots ?? {}); const l = pointsToLists(c.html);
  console.log(`${page}: ${c.n} site colour(s) by name, ${l.lists} list(s) made from point blocks, ${l.linesRemoved} line(s) between points removed`);
  if (!args.includes('--write')) { console.log('dry run: nothing written (--write)'); process.exit(0); }
  fs.copyFileSync(f, `${f}.before-reconvert-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.writeFileSync(f, l.html);
  console.log(`written ${path.relative(process.cwd(), f)} (backup next to it). Now LOOK (node scripts/grid-design.mjs look ${client} ${page} --round <n> --note "re-convert") and convert: node scripts/grid-design.mjs done ${client} ${page}`);
}
