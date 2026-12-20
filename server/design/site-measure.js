// THE SITE'S MEASUREMENTS FOR EXACT PLACEMENT WITHOUT A BUILT PAGE (owner, 28 Nov 2026 23:35: "measure -> build"
// must work; exact-place.js failed with "no built page" / "no page of the site has a section to measure in").
// Plain code (no browser), used by server/design/exact-place.js and unit-tested with fixtures (test/one-system.test.js).
//
// Where the site's real text heights come from, in this order:
//   1. the page itself, when it is built (build.json urlId) and has a section;
//   2. any other page of the site that has a section: the other built pages, then the public page the grid was
//      measured on (foundation-status.json grid.measuredOn, written by scripts/measure-site-grid.mjs);
//   3. NO section anywhere yet: the DESIGN itself. The site styles are set from the design first (procedure step 1,
//      site-styles-data.mjs), so the site's text styles are the design's: each text is as tall as its design box.
//      The grid comes from foundation-status.json (measure-site-grid.mjs --write or the foundation step); the
//      header offset of the first section and the button fills come from the last real measurement when there is one
//      (foundation-status.json siteMeasure, written by exact-place --write), else the grid's own headerPad, else 0.

/** The page path of a measured URL ("https://x.squarespace.com/about" -> "about"; the home page -> ""). */
export function pathOf(url) {
  try { return new URL(url).pathname.replace(/^\/+|\/+$/g, ''); } catch { return null; }
}

/** The pages to measure the site on, in order (no duplicates, no empty ids except the home page from measuredOn). */
export function measurePages(urlId, builtIds = [], grid = null) {
  const out = [];
  const add = (id) => { if (id == null || out.includes(id)) return; out.push(id); };
  if (urlId) add(urlId);
  for (const id of builtIds) if (id) add(id);
  const p = grid?.measuredOn ? pathOf(grid.measuredOn) : null;
  if (p != null) add(p);
  return out;
}

/** True for the error measureSite gives when no page it tried has a section. */
export const noSectionError = (e) => /no page of the site has a section to measure in/.test(String(e?.message ?? e));

/**
 * The site's measurements taken from the design (case 3 above). texts: [{ it: { bx: { w, h }, single }, width }].
 * Returns the same shape as exact-place measureSite: { vw, grid, headerPad, texts: [{ h, natW, natH }], buttons, from }.
 */
export function siteFromDesign(texts, { grid, cache = null, vw = 1440 } = {}) {
  if (!grid) throw new Error('no measured grid: run scripts/measure-site-grid.mjs <id> <public page> --write (or the foundation spacing step) first');
  const headerPad = Number.isFinite(cache?.headerPad) ? cache.headerPad : Number.isFinite(grid.headerPad) ? grid.headerPad : 0;
  const headerFrom = Number.isFinite(cache?.headerPad) ? 'the last real measurement' : Number.isFinite(grid.headerPad) ? 'the grid measurement' : 'not measured yet (0)';
  return {
    vw,
    grid: { left: grid.left, width: grid.width, row: grid.row, rowGap: grid.rowGap },
    headerPad,
    headerFrom,
    // a one-line text keeps its columns (its natural width is at most its block width); a text is as tall as in the design
    texts: texts.map((t) => {
      const h = Math.max(0, Number(t?.it?.bx?.h) || 0); const w = Math.max(0, Number(t?.it?.bx?.w) || 0);
      return { h: +h.toFixed(1), natW: +Math.min(w || t.width, t.width || w).toFixed(1), natH: +h.toFixed(1) };
    }),
    buttons: cache?.buttons ?? {},
    from: 'design',
  };
}

/** What exact-place keeps of a real site measurement for the next page that has no section yet. */
export const siteCache = (site, at = new Date().toISOString()) => ({ headerPad: site.headerPad, buttons: site.buttons ?? {}, grid: site.grid, vw: site.vw, at });
