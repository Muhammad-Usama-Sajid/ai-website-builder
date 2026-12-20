// RECIPE: A LIST-SECTION CAROUSEL THAT SLIDES BY ITSELF (29 Nov 2026; first done by hand on Umbrella Temple About,
// data/revisions/oakhillstudio/REV-29NOV-EVENING.md part B + evening-29nov/autoslide.html, tested live).
// What the code does: every N seconds it presses the carousel's OWN visible Next arrow (desktop or phone arrow),
// so it moves one item, endless (the carousel's own loop). It waits while the mouse is over the section, while a
// finger touches it (and starts the N s again after), while an element in it has keyboard focus and while the
// browser tab is hidden. It does nothing when the visitor asked for reduced motion. After a visitor's own arrow
// click or swipe it waits a full N s again. Script only: nothing is shown, the block is 0px high.
// A List section cannot hold blocks, so the ONE code block goes into the grid section right ABOVE it (else right
// below), in an empty cell of rows already used (no height added). Adding stays a quick.mjs job: try -> one save ->
// check.
//
//   node squarespace/recipes/carousel-autoplay.mjs html <listSectionId> [--seconds 5]
//   node squarespace/recipes/carousel-autoplay.mjs job <siteUrl> <page> <listSectionId> [--seconds 5] [--doc <page doc.json>]
//        [--d 2,3,6,7] [--m 2,3,5,6] [--out <job.json>]
// "job" reads the LIVE page document (read only, one tab of the shared browser; a copy is kept under
// data/layout-edit/<site>/<page>/) or a file given with --doc, finds the section and an empty cell, refuses when the
// carousel already slides by itself, and prints (or writes) the quick.mjs job. Then: node squarespace/quick.mjs <siteUrl> run <job.json>  (try), and with --write (save).
import fs from 'node:fs';
import path from 'node:path';
import { gridSections } from '../page-data-blocks.mjs';
import { withSite } from '../site-styles-data.mjs';
import { parseArgs, parseLines, siteLabel, quickJob, firstLine, isMain, TOOL } from './common.mjs';

const ID = /^[0-9a-z]{8,40}$/i;
export const USAGE = [
  'Usage: node squarespace/recipes/carousel-autoplay.mjs html <listSectionId> [--seconds 5]',
  '       node squarespace/recipes/carousel-autoplay.mjs job <siteUrl> <page> <listSectionId> [--seconds 5] [--doc <file>] [--d c1,c2,r1,r2] [--m c1,c2,r1,r2] [--out <job.json>]',
].join('\n');

/** The window flag name that marks the code as running for this section (so it never runs twice). */
export const flagName = (section) => `sqspAutoSlide_${section}`;

/**
 * The code block's html: a script only (no style, nothing shown). section = the List section id (data-section-id),
 * seconds = time per item (2-60).
 */
export function html({ section, seconds = 5 }) {
  if (!ID.test(String(section ?? ''))) throw new Error(`the List section id must be letters and digits (got ${section})`);
  const s = Number(seconds);
  if (!Number.isFinite(s) || s < 2 || s > 60) throw new Error(`seconds must be from 2 to 60 (got ${seconds})`);
  const every = Math.round(s * 1000);
  return `<script>
(function () {
  /* The native List section carousel moves to the next item every ${s} s with its own Next arrow, endless.
     Pauses on mouse hover, on touch, on keyboard focus and in a hidden tab; never runs when the visitor asked for
     reduced motion. Made by squarespace/recipes/carousel-autoplay.mjs. */
  if (window['${flagName(section)}']) return;
  window['${flagName(section)}'] = 'on';
  var SECTION = '${section}', EVERY = ${every};
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function init() {
    var sec = document.querySelector('section[data-section-id="' + SECTION + '"]');
    if (!sec) return;
    var hover = false, touch = false, last = Date.now();
    function rest() { last = Date.now(); }
    function down() { touch = true; rest(); }
    function up() { if (touch) { touch = false; rest(); } }
    sec.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') hover = true; });
    sec.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { hover = false; rest(); } });
    sec.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') down(); });
    sec.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('touchend', up, { passive: true });
    window.addEventListener('touchcancel', up, { passive: true });
    sec.addEventListener('click', function (e) { if (e.isTrusted) rest(); });
    function keyFocus() {
      try { return !!sec.querySelector(':focus-visible'); } catch (x) { return sec.contains(document.activeElement); }
    }
    function nextArrow() {
      var b = sec.querySelectorAll('.user-items-list-carousel__arrow-button--right, .mobile-arrow-button--right');
      for (var i = 0; i < b.length; i++) {
        if (b[i].offsetParent && getComputedStyle(b[i]).visibility !== 'hidden') return b[i];
      }
      return null;
    }
    setInterval(function () {
      if (reduce.matches || hover || touch || document.hidden || keyFocus()) { rest(); return; }
      if (Date.now() - last < EVERY) return;
      var b = nextArrow();
      if (b) b.click();
      rest();
    }, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
</script>`;
}

const allSections = (doc) => (doc.regions ?? []).flatMap((r) => r.sections ?? []);
const blocksOf = (s) => s.fluidEngineContext?.gridContents ?? [];

/** Code blocks on the page that already make this carousel slide (this recipe's, or the hand-made Umbrella one). */
export function existingAutoplay(doc, section) {
  const out = [];
  for (const s of gridSections(doc)) for (const g of blocksOf(s)) {
    const h = String(g.content?.value?.value?.html ?? '');
    if (h.includes(flagName(section)) || (h.includes(section) && /setInterval/.test(h))) out.push(String(g.content.value.id));
  }
  return out;
}

/**
 * The grid section the code block goes into: the one right above the List section, else right below.
 * Returns { n (1-based among grid sections, as quick.mjs counts), id, where }. Throws when the List section is not
 * on the page or is not a carousel.
 */
export function findHost(doc, section) {
  const all = allSections(doc);
  const i = all.findIndex((s) => String(s.id) === String(section));
  if (i < 0) throw new Error(`there is no section ${section} on this page`);
  const layout = all[i].jsonData?.userItemsListOptions?.layout;
  if (!all[i].jsonData?.userItems) throw new Error(`section ${section} is not a List section`);
  if (layout !== 'carousel') throw new Error(`the List section ${section} is a "${layout}" list, not a carousel`);
  const grids = gridSections(doc);
  const above = all.slice(0, i).reverse().find((s) => s.fluidEngineContext?.gridContents);
  const below = all.slice(i + 1).find((s) => s.fluidEngineContext?.gridContents);
  const host = above ?? below;
  if (!host) throw new Error('there is no grid section above or below the List section to hold the code block');
  return { n: grids.indexOf(host) + 1, id: host.id, where: above ? 'above' : 'below' };
}

/**
 * The first empty 1x1 cell of a grid section for 'desktop' or 'mobile', as grid lines [c1, c2, r1, r2]
 * (content columns only, never the side gutters). Rows that already hold blocks come first (the block then sits
 * beside other content); then any row of the section. No new row is ever used.
 */
export function freeCell(section, bp) {
  const set = section.fluidEngineContext.gridSettings.breakpointSettings[bp];
  const cols = set.columns; const rows = set.rows;
  const used = new Set(); const rowsWithBlocks = new Set();
  for (const g of blocksOf(section)) {
    const l = g.layout?.[bp]; if (!l?.start || !l?.end) continue;
    for (let y = l.start.y; y <= l.end.y; y++) {
      rowsWithBlocks.add(y);
      for (let x = l.start.x; x <= l.end.x; x++) used.add(`${x},${y}`);
    }
  }
  const order = [...[...rowsWithBlocks].filter((y) => y >= 0 && y < rows).sort((a, b) => a - b),
    ...Array.from({ length: rows }, (_, y) => y).filter((y) => !rowsWithBlocks.has(y))];
  for (const y of order) for (let x = 1; x <= cols; x++) if (!used.has(`${x},${y}`)) return [x + 1, x + 2, y + 1, y + 2];
  throw new Error(`no empty cell in the section on ${bp}: give --${bp === 'desktop' ? 'd' : 'm'} c1,c2,r1,r2`);
}

/**
 * The quick.mjs job that adds the code block. Returns { job, host, d, m, html }. Throws (nothing written) when the
 * page already has an autoplay block for this carousel.
 */
export function planAutoplay({ doc, page, section, seconds = 5, d = null, m = null }) {
  const have = existingAutoplay(doc, section);
  if (have.length) throw new Error(`the page already has an autoplay block for this carousel (${have.join(', ')}): nothing to add`);
  const host = findHost(doc, section);
  const s = gridSections(doc)[host.n - 1];
  const dd = d ?? freeCell(s, 'desktop'); const mm = m ?? freeCell(s, 'mobile');
  const code = html({ section, seconds });
  const changes = {
    why: `carousel ${section} slides by itself every ${seconds} s (recipes/carousel-autoplay.mjs): one invisible code block (script only) in the grid section ${host.where} it, in a cell of rows already used (no height added)`,
    sections: [{ n: host.n, id: host.id, add: [{ type: 'code', html: code, d: dd, m: mm, z: 1 }] }],
  };
  return { job: quickJob({ page, changes }), host, d: dd, m: mm, html: code };
}

/**
 * Reads the LIVE page document (read only, one tab of the shared browser through site-styles-data.mjs): the page's
 * collection id from /<page>?format=json, then the editor's own GET /api/pages/by-collection-id/<id>. Returns the text.
 */
export async function readLivePageDoc(api, page) {
  const r = await api(`/${page === 'home' ? '' : page}?format=json`);
  let cid = null;
  try { cid = JSON.parse(r.text).collection?.id ?? null; } catch { /* below */ }
  if (!cid) throw new Error(`the page /${page} gave no collection id (HTTP ${r.status}): is the page name right?`);
  const d = await api(`/api/pages/by-collection-id/${cid}`);
  if (d.status !== 200) throw new Error(`reading the page document failed (HTTP ${d.status})`);
  JSON.parse(d.text); // must be JSON
  return d.text;
}

/** Keeps the live copy that the job was made from (data/layout-edit/<site>/<page>/doc-<time>.json, as layout-edit dump). */
function saveLiveCopy(site, page, text) {
  const dir = path.join(TOOL, 'data', 'layout-edit', siteLabel(site), page);
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `doc-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(f, text);
  return f;
}

/**
 * The CLI (returns the lines to print; writes the job file only with --out). The page document is read LIVE by
 * default (a saved copy can be old: quick.mjs backups are taken BEFORE a save, so they miss the newest blocks);
 * --doc <file> uses a file instead (no browser). `withSiteFn`, `saveCopy`, `readFile`, `writeFile`: swapped in tests.
 */
export async function cli(argv, { readFile = (f) => fs.readFileSync(f, 'utf8'), writeFile = (f, t) => fs.writeFileSync(f, t),
  withSiteFn = withSite, saveCopy = saveLiveCopy } = {}) {
  const { pos, opts } = parseArgs(argv, { values: ['seconds', 'doc', 'd', 'm', 'out'] });
  const [cmd] = pos;
  if (cmd === 'html') {
    if (pos.length !== 2) throw new Error('html needs the List section id');
    return [html({ section: pos[1], seconds: opts.seconds ?? 5 })];
  }
  if (cmd !== 'job') throw new Error('say html or job');
  const [, site, page, section] = pos;
  if (!site || !page || !section || pos.length !== 4) throw new Error('job needs <siteUrl> <page> <listSectionId>');
  const seconds = opts.seconds ? Number(opts.seconds) : 5;
  const d = opts.d ? parseLines(opts.d, '--d') : null; const m = opts.m ? parseLines(opts.m, '--m') : null;
  html({ section, seconds }); // checks the id and the seconds before anything is read
  let text; let from;
  if (opts.doc) { text = readFile(opts.doc); from = opts.doc; } else {
    text = await withSiteFn(site, ({ api }) => readLivePageDoc(api, page), { log: () => {} });
    from = `the live page (copy kept: ${saveCopy(site, page, text)})`;
  }
  const r = planAutoplay({ doc: JSON.parse(text), page, section, seconds, d, m });
  const job = JSON.stringify(r.job, null, 1);
  const lines = [
    `page document: ${from}`,
    `code block goes into grid section ${r.host.n} (${r.host.id}, ${r.host.where} the carousel); desktop ${r.d.join(',')}, phone ${r.m.join(',')}, layer 1`,
  ];
  if (opts.out) { writeFile(opts.out, job); lines.push(`job written: ${opts.out}`); } else lines.push('quick.mjs job (save it as a .json file):', job);
  const jf = opts.out ?? '<job.json>';
  lines.push(`try:  node squarespace/quick.mjs ${site} run ${jf}`);
  lines.push(`save: SQSP_SITE_URL=${site} node squarespace/quick.mjs ${site} run ${jf} --write   (only when the try shows no new fault)`);
  lines.push(`then: node squarespace/quick.mjs ${site} check ${page} --shots, and watch the carousel move after ${seconds} s at 1440 and 390`);
  return lines;
}

if (isMain(import.meta.url)) {
  try { for (const l of await cli(process.argv.slice(2))) console.log(l); } catch (e) { console.log(`${firstLine(e)}\n${USAGE}`); process.exitCode = 2; }
}
