// RECIPE: TEXT COLOURS FROM THE DESIGN (30 Nov 2026, Harbor Health: on all 8 built pages the build made every label,
// muted paragraph and link navy, where the design has copper labels, muted grey text, green / purple accents).
// Native fix, proven live on New Home the same day: the editor's own colour span inside the text,
//   <span class="sqsrte-text-color--custom" style="color: #53636B;">...</span>  (custom colour), or
//   <span class="sqsrte-text-color--accent">...</span>                          (a palette colour)
// Both are kept by the page-data save and render in the exact colour (read back on the live page: rgb(83,99,107),
// rgb(191,96,46)). NOTE: a quick.mjs job with "n": 0 changes only block VALUES, never html: html needs the section n.
//
// Input: the page document and the page's parts check (squarespace/parts-check.mjs, pages/gate/<page>.json, which
// keeps the design's and the built page's texts with their colours). For every design text whose built twin (same
// words, closest place) is shown in another colour (RGB distance >= 40), the text is found in a text block's html as
// a whole text run (>text<) and wrapped in the colour span. Texts that cannot be found that way are listed.
//   node squarespace/recipes/text-colours.mjs <page doc.json> <gate.json> <page urlId> <out job.json>
import fs from 'node:fs';
import { isMain } from './common.mjs';
import { gridSections } from './image-cards.mjs';
import { twinOf } from '../parts-check.mjs';

const norm = (t) => String(t).toLowerCase().replace(/&amp;/g, '&').replace(/[^a-z0-9&]+/g, ' ').trim();
const dist = (a, b) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
const hex = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const ACCENT = { r: 191, g: 96, b: 46 };
export const span = (c) => (dist(c, ACCENT) < 6 ? '<span class="sqsrte-text-color--accent">' : `<span class="sqsrte-text-color--custom" style="color: ${hex(c)};">`);

const plain = (h) => norm(h.replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' '));
/** The text block and the element (p / h1-h6 / pre) whose whole words are `n`, or null. */
// cut: the parts check keeps only the first CUT characters of a text (parts-check.mjs inventory), so a longer
// paragraph is matched by its start (30 Nov: six long Aesthetics paragraphs were "NOT FOUND" for this reason)
export const CUT = 160;
/** Relative luminance 0-1 of { r, g, b }. */
export const luminance = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
/** True when the colour change turns dark text light or light text dark (the background stays: unreadable). */
export const flips = (from, to) => { const a = luminance(from); const b = luminance(to); return (a < 0.2 && b > 0.5) || (a > 0.5 && b < 0.2); };
function elementOf(blocks, changed, n, cut = false) {
  for (const b of blocks) {
    const cur = changed.get(b.id)?.html ?? b.html;
    for (const m of cur.matchAll(/<(p|h[1-6]|pre)(\b[^>]*)>([\s\S]*?)<\/\1>/g)) {
      const p = plain(m[3]);
      if (p === n || (cut && p.startsWith(n))) return { b, cur, m };
    }
  }
  return null;
}

/** The colour changes: { sections: [{ n, id, blocks: [{ id, html }] }], done: [...], notFound: [...] }. Pure (tested). */
export function colourChanges(doc, texts, { min = 40 } = {}) {
  const { design, built, designHeight = 1, builtHeight = 1 } = texts;
  const blocks = [];
  gridSections(doc).forEach((s, i) => {
    for (const g of s.fluidEngineContext.gridContents) {
      const v = g.content.value.value;
      // Text blocks are "website.components.html" in the page data (code blocks are "...code" and are left alone).
      if (typeof v?.html === 'string' && String(g.content.value.definitionName ?? '') === 'website.components.html') {
        blocks.push({ n: i + 1, sid: s.id.slice(0, 12), id: String(g.content.value.id).split('_').pop(), html: v.html });
      }
    }
  });
  const changed = new Map(); const done = []; const notFound = []; const noTwin = []; const flipped = [];
  // 30 Nov: the same words in several blocks ("What the research says" x4): each design copy takes the NEXT built copy
  // (before, the first copy was found again and again and the others kept their wrong colour)
  const used = new Set();
  const nextRun = (run) => {
    for (const b of blocks) {
      const h = changed.get(b.id)?.html ?? b.html; let at = -1; let k = 0;
      while ((at = h.indexOf(run, at + 1)) >= 0) { const key = `${b.id}#${k}`; if (!used.has(key)) return { b, key }; k += 1; }
    }
    return null;
  };
  for (const t of design) {
    const n = norm(t.text); if (n.length < 3 || !t.color) continue;
    const twin = twinOf(t, { texts: design, height: designHeight }, { texts: built, height: builtHeight });
    if (!twin?.color) { noTwin.push(t.text); continue; } // listed, never skipped silently (30 Nov)
    if (dist(twin.color, t.color) < min) continue;
    // 1 Dec 2026 (Lumo's: "What we cater" is in the design twice; the twin of the cream hero copy made the white
    // section's label cream = unreadable; "Fresh fruit" maroon on a maroon card): the build picks text colours for its
    // own background, so a change from dark text to light text (or back) is listed, never applied.
    if (flips(twin.color, t.color)) { flipped.push(t.text); continue; }
    const run = `>${esc(t.text)}<`;
    const next = nextRun(run); const hit = next?.b;
    if (!hit) {
      // 30 Nov: a paragraph / heading whose WHOLE words are the design text, with formatting inside (links, <br>,
      // &nbsp; bullets, <em>): its whole content gets the span (an outer colour span already there is replaced)
      // 1 Dec 2026 (Lumo's Events: "What we cater" is in the design twice - the cream hero copy painted the FIRST built
      // copy, the label on the cream section, cream = unreadable): with several copies the whole-element path cannot
      // tell which block is the twin, so the text is listed for a fix by hand
      if (design.filter((x) => norm(x.text) === n).length > 1) { notFound.push(`${t.text} (in the design more than once: by hand)`); continue; }
      const el = elementOf(blocks, changed, n, t.text.length >= CUT);
      if (!el) { notFound.push(t.text); continue; }
      const { b, cur, m } = el;
      const [whole, tag, attrs, inner] = m;
      const bare = (x) => x.replace(/^<span class="sqsrte-text-color--[a-z]+"(?: style="[^"]*")?>([\s\S]*)<\/span>$/, '$1');
      const code = tag === 'pre' && /^<code>([\s\S]*)<\/code>$/.exec(inner);
      const body = code ? `<code>${span(t.color)}${bare(code[1])}</span></code>` : `${span(t.color)}${bare(inner)}</span>`;
      const html = cur.replace(whole, `<${tag}${attrs}>${body}</${tag}>`);
      changed.set(b.id, { ...b, html });
      done.push(`${t.text.slice(0, 50)} -> ${hex(t.color)} (whole ${tag})`);
      continue;
    }
    used.add(next.key);
    const cur = changed.get(hit.id)?.html ?? hit.html;
    let at = -1; for (let k = 0, i = -1; k <= Number(next.key.split('#')[1]); k += 1) { i = cur.indexOf(run, i + 1); at = i; }
    const before = cur.slice(Math.max(0, at - 160), at);
    const open = /<span class="sqsrte-text-color--[a-z]+"(?: style="[^"]*")?$/.exec(before);
    let html;
    if (open) { // already coloured: the colour is replaced (30 Nov: addresses coloured muted where the design has them dark)
      const start = at - open[0].length;
      html = `${cur.slice(0, start)}${span(t.color).slice(0, -1)}${cur.slice(at)}`;
    } else html = `${cur.slice(0, at)}>${span(t.color)}${esc(t.text)}</span><${cur.slice(at + run.length)}`;
    if (html === cur) continue; // already this colour
    changed.set(hit.id, { ...hit, html });
    done.push(`${t.text.slice(0, 50)} -> ${hex(t.color)}`);
  }
  const bySec = new Map();
  for (const b of changed.values()) {
    if (!bySec.has(b.n)) bySec.set(b.n, { n: b.n, id: b.sid, blocks: [] });
    bySec.get(b.n).blocks.push({ id: b.id, html: b.html });
  }
  return { sections: [...bySec.values()].sort((a, b) => a.n - b.n), done, notFound, noTwin, flipped };
}

if (isMain(import.meta.url)) {
  const [docFile, gateFile, page, outFile] = process.argv.slice(2);
  if (!outFile) { console.log('node squarespace/recipes/text-colours.mjs <page doc.json> <gate.json> <page urlId> <out job.json>'); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  const gate = JSON.parse(fs.readFileSync(gateFile, 'utf8'));
  const texts = gate.views?.desktop?.texts;
  if (!texts) { console.log('the parts check has no texts: run parts-check.mjs check again'); process.exit(2); }
  const { sections, done, notFound, noTwin, flipped } = colourChanges(raw.doc ?? raw, texts);
  for (const d of done) console.log(`colour: ${d}`);
  for (const t of notFound) console.log(`NOT FOUND as a whole text run (fix by hand): ${t.slice(0, 80)}`);
  for (const t of noTwin) console.log(`NO TWIN on the built page (colour not checked, look by hand): ${t.slice(0, 80)}`);
  for (const t of flipped) console.log(`DARK/LIGHT FLIP not applied (the background stays: would be unreadable; look by hand): ${t.slice(0, 80)}`);
  if (!sections.length) { console.log('nothing to colour'); process.exit(0); }
  // --compare <free-design html>: the job carries the design comparison of its sections (quick.mjs needs it)
  const ci = process.argv.indexOf('--compare'); const design = ci > 0 ? process.argv[ci + 1] : null;
  fs.writeFileSync(outFile, JSON.stringify({ page, ...(design ? { compare: { design, sections: sections.map((x) => [x.n, x.n]), widths: [1440, 390] } } : {}), changes: { sections }, widths: [1440, 390], shots: [1440] }, null, 1));
  console.log(`job written: ${outFile} (${done.length} text(s) in ${sections.reduce((n, s) => n + s.blocks.length, 0)} block(s))`);
}
