// RECIPE: THE DESIGN'S TAGS AS NATIVE TEXT (rewritten 3 Dec 2026, TOOL-FIX-PLAN phase 3; the 30 Nov 2026 version drew
// them in ONE CODE BLOCK: archive/phase3-2026-12-03/design-tags.mjs).
// A design row of small tags (<div class="pills"><span>PRP</span>...</div>: plain words, NOT links) was built as theme
// buttons (capitals, wrapped). The owner's rule (2 Dec 2026, feedback-no-hidden-code.md answer 2): a pill / label =
// TEXT in Paragraph 3 or Monospace + the ONE site-wide pill / label part (recipes/native-component-css.mjs labelsCss),
// never a code block. tagsHtml() gives the native text: one Monospace line per tag (role 'monospace', the site-wide
// label part draws the pill), or one Paragraph 3 line with the tags separated by " · " (role 'p3').
// Use: the job removes the tag buttons ("remove") and adds a native text block ("add": { type: "text", html, d, m }).
//   node squarespace/recipes/design-tags.mjs <design.html> <section n> [--p3] [--right]   prints the html
import fs from 'node:fs';
import { isMain } from './common.mjs';

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (t) => String(t).replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&nbsp;/g, ' ').trim();

/** The tag words of the n-th <section> of a design html (spans inside a .pills / .tags / .chips row). */
export function designTags(html, n) {
  const sec = [...String(html).matchAll(/<section[\s\S]*?<\/section>/g)].map((m) => m[0])[n - 1] ?? '';
  const row = /<(div|ul|p)[^>]*class="[^"]*\b(pills|tags|chips)\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/.exec(sec);
  if (row) return [...row[3].matchAll(/<(span|li)[^>]*>([^<]+)<\/\1>/g)].map((m) => unesc(m[2])).filter(Boolean);
  // 30 Nov (Integrative Psychiatry s4): tags written as a plain list - <ul><li>Reiki</li><li>Emotion Code</li></ul>.
  // A list of 2+ items, each plain words (no link, no tag inside) of at most 4 words, counts as tags.
  for (const ul of sec.matchAll(/<ul[^>]*>([\s\S]*?)<\/ul>/g)) {
    const items = [...ul[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
    if (items.length >= 2 && items.every((t) => !/</.test(t) && unesc(t).split(/\s+/).length <= 4)) return items.map(unesc);
  }
  return [];
}

/** The NATIVE text html of the tags (site text styles only; the look comes from the site-wide label part).
 *  role 'monospace': one <pre><code> line per tag; 'p3': one Paragraph 3 line "PRP · Exosomes". right: aligned right. */
export function tagsHtml(tags, { role = 'monospace', right = false } = {}) {
  const align = right ? ' style="text-align:right;white-space:pre-wrap;"' : ' style="white-space:pre-wrap;"';
  if (role === 'p3') return `<p class="sqsrte-small"${align} data-rte-preserve-empty="true">${tags.map(esc).join(' · ')}</p>`;
  return tags.map((t) => `<pre${right ? ' style="text-align:right;"' : ''}><code>${esc(t)}</code></pre>`).join('');
}

if (isMain(import.meta.url)) {
  const [file, n] = process.argv.slice(2);
  if (!n) { console.log('node squarespace/recipes/design-tags.mjs <design.html> <section n> [--p3] [--right]'); process.exit(2); }
  const tags = designTags(fs.readFileSync(file, 'utf8'), Number(n));
  if (!tags.length) { console.log('no tag row in that design section'); process.exit(1); }
  console.log(tagsHtml(tags, { role: process.argv.includes('--p3') ? 'p3' : 'monospace', right: process.argv.includes('--right') }));
}
