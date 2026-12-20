// SECTION ANCHORS (customId) THAT SQUARESPACE SAVES (15 Dec 2026, TOOL FIX 08:52: Northwind mz9f2b3d909e
// new-research-profile was refused with HTTP 400 "Invalid customId. customId contains invalid characters or is too
// short": the approved design had id="cv"). PROVEN on the practice site (maple-river-k3d1, /zz-map-test section 1,
// 15 Dec 2026, quick-queue.sh saves): "ab" and "ab.c" REFUSED; "abc", "Abc", "1abc", "a_bc", "a-b" and 100 letters
// SAVED. So Squarespace wants at least 3 characters of letters, digits, "_" and "-".
// The block list keeps the stricter house style (small letters, digits, "-", a letter first), so a list anchor is
// always also a Squarespace one. One place for the rule: the converter (html-to-layout.mjs), the list check
// (layout-check.mjs) and the save (page-data-blocks.mjs saveDocument) all use it. Pure.

export const SQSP_ANCHOR_MIN = 3;
export const SQSP_ANCHOR_RX = /^[A-Za-z0-9_-]{3,}$/;
export const LIST_ANCHOR_RX = /^[a-z][a-z0-9-]*$/;

/** Why Squarespace would refuse this section anchor, or null (it saves). */
export function sqspAnchorProblem(a) {
  const s = String(a ?? '');
  if (s.length < SQSP_ANCHOR_MIN) return `anchor "${s}" is too short: Squarespace refuses a section anchor under ${SQSP_ANCHOR_MIN} characters (HTTP 400 "Invalid customId")`;
  if (!SQSP_ANCHOR_RX.test(s)) return `anchor "${s}" has characters Squarespace refuses (only letters, digits, "_" and "-"; HTTP 400 "Invalid customId")`;
  return null;
}

/** Why the block list refuses this anchor (house style + Squarespace's rule), or null. */
export function listAnchorProblem(a) {
  const s = String(a ?? '');
  if (!LIST_ANCHOR_RX.test(s)) return `anchor "${s}" (small letters, digits, -; a letter first)`;
  return sqspAnchorProblem(s);
}

/** A design's html id -> a valid list anchor (null when nothing is left). "cv" -> "cv-section", "My CV" -> "my-cv",
 *  "2col" -> "section-2col". A valid id stays as it is. */
export function validAnchor(id) {
  const raw = String(id ?? '').trim().replace(/^#/, '');
  if (!listAnchorProblem(raw)) return raw;
  let s = raw.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  if (!s) return null;
  if (!/^[a-z]/.test(s)) s = `section-${s}`;
  if (s.length < SQSP_ANCHOR_MIN) s = `${s}-section`;
  return s;
}

/** Every link to "#old" (also "/page#old") in a list part -> "#new" (hrefs and html in texts). Changes in place;
 *  returns how many links changed. Every page's converter renames the same way, so links between pages stay right. */
export function renameAnchorLinks(node, from, to) {
  let n = 0;
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hrefRx = new RegExp(`^((?:/[^#]*)?)#${esc}$`); // this site only ("#x", "/page#x"), never another site
  const htmlRx = new RegExp(`(href\\s*=\\s*["'](?:/[^"'#]*)?)#${esc}(["'])`, 'g');
  const walk = (o) => {
    if (Array.isArray(o)) { o.forEach((v, i) => { if (typeof v === 'string') { const w = v.replace(htmlRx, (all, a, q) => { n++; return `${a}#${to}${q}`; }); o[i] = w; } else walk(v); }); return; }
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string') {
        if (/href$/i.test(k) && hrefRx.test(v)) { o[k] = v.replace(hrefRx, `$1#${to}`); n++; }
        else if (v.includes('#')) { const w = v.replace(htmlRx, (all, a, q) => { n++; return `${a}#${to}${q}`; }); o[k] = w; }
      } else walk(v);
    }
  };
  walk(node);
  return n;
}

/** The save's last guard: every section anchor of a page document Squarespace would refuse -> one clear Error
 *  (nothing is sent). `sections` = the doc's sections. */
export function assertSectionAnchors(doc, where = 'the page') {
  const secs = (doc?.regions ?? []).flatMap((r) => r.sections ?? []);
  const bad = secs.map((s, i) => (s?.customId ? [i + 1, sqspAnchorProblem(s.customId)] : null)).filter((x) => x && x[1]);
  if (bad.length) throw new Error(`STOPPED: ${where}: ${bad.map(([n, p]) => `section ${n}: ${p}`).join('; ')} - nothing saved; give the section a longer anchor (the grid page's section id) and change the links to it`);
}
