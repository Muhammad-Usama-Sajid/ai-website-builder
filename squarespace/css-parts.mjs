// CUSTOM CSS BY PARTS (27 Nov 2026): the site's Custom CSS split into parts by their heading comments, so CSS can be
// listed, found and removed by page / section / block without reading old records (owner: speed).
// A part starts at a comment that begins a line outside any { } and runs to the next such comment. Our own parts
// carry headings like "/* Best Tools > tool cards > ... */" (page > section > what), so a page name finds them.
//   node squarespace/css-parts.mjs <file.css> [filter]          list the parts (heading, lines, blocks it targets)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));

/** A part's closing comment "/* end <kind>: <name> *\/": it ends the part above, it never starts a part (12 Dec 2026). */
export const END_MARKER = /^\/\*\s*end\s[^*]*?:/i;

/** Splits CSS text into parts: [{ n, heading, from, to (1-based lines, inclusive), text, blocks }]. */
export function cssParts(text) {
  const lines = String(text).split('\n');
  const starts = []; let depth = 0; let inComment = false;
  lines.forEach((line, i) => {
    // 12 Dec 2026 (practice full test): "/* end footer: site-wide - plain lists */" was read as an empty part of its
    // own, and the CSS guard refused it (no allowed kind, no approval); it belongs to the part above it.
    if (!inComment && depth === 0 && /^\/\*/.test(line) && !(i > 0 && END_MARKER.test(line))) starts.push(i);
    // track comments and braces (strings in CSS here hold no braces that matter)
    for (let k = 0; k < line.length; k++) {
      if (inComment) { if (line[k] === '*' && line[k + 1] === '/') { inComment = false; k++; } continue; }
      if (line[k] === '/' && line[k + 1] === '*') { inComment = true; k++; continue; }
      if (line[k] === '{') depth++; else if (line[k] === '}') depth = Math.max(0, depth - 1);
    }
  });
  if (!starts.length || starts[0] !== 0) starts.unshift(0);
  return starts.map((s, j) => {
    const e = (starts[j + 1] ?? lines.length) - 1;
    const t = lines.slice(s, e + 1).join('\n');
    const m = t.match(/^\/\*([\s\S]*?)\*\//);
    const heading = m ? m[1].replace(/\s+/g, ' ').trim() : '(no heading)';
    const blocks = [...new Set([...t.matchAll(/\.fe-block-([A-Za-z0-9_]+)/g)].map((x) => x[1]))];
    return { n: j + 1, heading, from: s + 1, to: e + 1, text: t, blocks };
  });
}

const hit = (p, match) => [].concat(match).some((m) => (m instanceof RegExp ? m.test(p.heading) : p.heading.toLowerCase().includes(String(m).toLowerCase())));

/** THE OLD PAGE'S PARTS (Wellness Root & Rise build 6, 11 Dec 2026: a rebuild in place keeps the section ids, so the
 *  old page's parts "root-rise-program-v2 > gradients" and "native component: list - root-rise-program-v2 s6" still hit
 *  the new page). The CSS without every part (with a heading) whose rules name only these sections; a part that also
 *  names other sections is left and returned in `shared` (pure). -> { css, removed, shared } */
export function removePartsNaming(text, sectionIds) {
  const ids = new Set([].concat(sectionIds ?? []).map(String)); const parts = cssParts(text);
  const named = (p) => [...String(p.text).matchAll(/data-section-id="([0-9a-zA-Z]+)"/g)].map((m) => m[1]);
  const removed = []; const shared = [];
  for (const p of parts) { if (p.heading === '(no heading)') continue; const n = named(p); if (!n.some((id) => ids.has(id))) continue; (n.every((id) => ids.has(id)) ? removed : shared).push(p); }
  const css = parts.filter((p) => !removed.includes(p)).map((p) => p.text).join('\n').replace(/\n{3,}/g, '\n\n');
  return { css, removed, shared };
}

/** The CSS without the parts whose heading matches (text, RegExp or a list). Returns { css, removed }. */
export function removeParts(text, match) {
  const parts = cssParts(text);
  const removed = parts.filter((p) => p.heading !== '(no heading)' && hit(p, match));
  const css = parts.filter((p) => !removed.includes(p)).map((p) => p.text).join('\n').replace(/\n{3,}/g, '\n\n');
  return { css, removed };
}

/**
 * THE CSS TO SAVE WHEN THE LIVE CUSTOM CSS CHANGED AFTER A JOB READ IT (1 Dec 2026, several builders of one site at
 * the same time: a quick.mjs job read the CSS, tried for minutes, then saved its copy and would have wiped a part
 * another builder saved meanwhile). Called inside the save lock with the FRESH live CSS:
 * - unchanged since the read -> the job's edited CSS as it was tried;
 * - changed -> the job's own part edits are done again on the fresh CSS (remove its parts by heading, add its text),
 *   so every other part saved meanwhile is kept;
 * - changed and the job made other edits (dropLines, removeGroups, keepOnly) -> null: they cannot be redone safely,
 *   the caller stops without saving.
 */
export function rebaseCssEdit(fresh, { read, edited, remove = null, add = null, other = false }) {
  if (fresh === read) return edited;
  if (other) return null;
  let css = String(fresh);
  if (remove) css = removeParts(css, remove).css;
  if (add) css = `${css.replace(/\s+$/, '')}\n\n${String(add).trim()}\n`;
  return css;
}

/**
 * The CSS without a whole GROUP: every part from the heading "<name> (start)" to "<name> (end)" (both included),
 * except the parts whose heading matches `keep` (kept in place). Returns { css, removed, kept }. Throws when the
 * group is not found exactly once.
 */
export function removeGroup(text, name, keep = []) {
  const parts = cssParts(text);
  const s = parts.filter((p) => p.heading === `${name} (start)`); const e = parts.filter((p) => p.heading === `${name} (end)`);
  if (s.length !== 1 || e.length !== 1 || e[0].n < s[0].n) throw new Error(`CSS group "${name}" not found exactly once (start ${s.length}, end ${e.length})`);
  const inGroup = (p) => p.n >= s[0].n && p.n <= e[0].n;
  const kept = parts.filter((p) => inGroup(p) && p.heading !== '(no heading)' && [].concat(keep).length && hit(p, keep));
  const removed = parts.filter((p) => inGroup(p) && !kept.includes(p));
  const css = parts.filter((p) => !removed.includes(p)).map((p) => p.text).join('\n').replace(/\n{3,}/g, '\n\n');
  return { css, removed, kept };
}

/** Parts that target any of these blocks (ids or id ends). */
export function partsForBlocks(text, ids) {
  return cssParts(text).filter((p) => p.blocks.some((b) => ids.some((id) => b === id || b.endsWith(`_${id}`) || b.endsWith(id))));
}

/**
 * The CSS the LIVE page really shows, for quick.mjs's "is the trial exact" check (1 Dec 2026, pilot "no base build"
 * on the practice site): when Squarespace cannot compile the live Custom CSS (compiledCssProblems says "LESS ERRORS"),
 * the live page shows NONE of it, so the baseline is no custom CSS (''). Before, the check compiled the broken text
 * here (this LESS is less strict), applied it, found the page "not exact" and refused every CSS job - also the one
 * that repairs the CSS. Otherwise: the live CSS as read.
 */
export const trialBaseCss = (cssNow, liveCheck) => (/LESS ERRORS/.test(String(liveCheck ?? '')) ? '' : cssNow);

/**
 * Compiles Custom CSS the way Squarespace does (LESS), for a trial in the browser. Returns { css } or { error }.
 * Squarespace's own template variables are unknown here: such a part fails and is reported, not guessed.
 */
export async function compileLess(text) {
  const less = require('less');
  // math 'always' = what Squarespace's LESS does (proved 6 Dec 2026 on Wellness /home-v2: "grid-column: 1 / -1" was
  // served as "grid-column: -1" and the phone list got a 3rd column; compiled here with 'parens-division' the trial
  // never matched the live page). The font shorthand ("11px/1.4") is kept by LESS's own font parser in both modes.
  try { return { css: (await less.render(String(text), { math: 'always' })).css }; } catch (e) { return { error: `${e.message} (line ${e.line ?? '?'})` }; }
}

if (process.argv[1] && process.argv[1].endsWith('css-parts.mjs')) {
  const [file, filter] = process.argv.slice(2);
  if (!file) { console.log('usage: css-parts.mjs <file.css> [filter]'); process.exit(2); }
  for (const p of cssParts(fs.readFileSync(file, 'utf8'))) {
    if (filter && !hit(p, filter)) continue;
    console.log(`${String(p.n).padStart(3)}  lines ${p.from}-${p.to}  ${p.blocks.length ? `${p.blocks.length} block(s)  ` : ''}${p.heading.slice(0, 110)}`);
  }
}
