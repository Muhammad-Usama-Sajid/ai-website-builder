// SITE END ITEMS ARE NOT A PAGE'S WORK (owner 16 Dec 2026, "OKay" to plan B after "A lot of ai is consumed whats the
// reason"): the finish gate of every Northwind page listed the same site-wide items (site header / footer, the client's
// site-wide code injection, links to pages not switched yet, the cookie banner, the site's text line height on a live
// page-only site), and every page round fixed nothing there but checked and explained them again. This sorts a report's
// open items into THIS PAGE and SITE END. It changes nothing in "finished" (the report's open list, the check set and its
// version stay the same; the site end step does the SITE END items): the report names the two parts, and the worker
// counts only the page's part for its order and for "the gate is at 0".
import fs from 'node:fs';
import path from 'node:path';

const SITE_ALWAYS = [
  /^SITE (HEADER|FOOTER)\b/, // header and footer: built at the site end (owner 3 Dec 2026)
  /^CODE RULE code injection \[site /, // the site's own code injection: not one page's
  /^LOOK \d+px style-mismatch .*\[\?\]\s*$/, // a link with no page block (the cookie banner): not on this page's blocks
];

/** The site's page slugs (design/layout: <slug>.built.json, new-<slug>.json), without "new-"; also every page with a
 *  free design (design/free-design-<slug>.html; Northwind 2 Home, 19 Dec 2026: on a NEW site Home is built first, so its
 *  links to the other approved pages, whose lists are made later, were counted as THIS PAGE's 15 broken links). */
export function sitePagesOf(clientDir) {
  const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
  const lists = ls(path.join(clientDir, 'design', 'layout'))
    .map((f) => /^(?:new-)?([a-z0-9][\w-]*?)(?:\.built)?\.json$/.exec(f)?.[1]).filter((s) => s && s !== 'site');
  const designs = ls(path.join(clientDir, 'design')).map((f) => /^free-design-([a-z0-9][\w-]*)\.html$/.exec(f)?.[1]).filter(Boolean);
  return [...new Set([...lists, ...designs])];
}
/** { sitePages, pageOnly } of a client folder. */
export function siteEndCtx(clientDir) {
  let pageOnly = false;
  try { pageOnly = JSON.parse(fs.readFileSync(path.join(clientDir, 'design', 'layout', 'site.json'), 'utf8'))?.liveSite?.pageOnly === true; } catch { /* not page-only */ }
  return { sitePages: sitePagesOf(clientDir), pageOnly };
}
/** Is an open item SITE END work (pure)? ctx.sitePages: the site's page slugs; ctx.pageOnly: a live page-only site. */
export function isSiteEndItem(text, { sitePages = [], pageOnly = false } = {}) {
  const t = String(text);
  if (SITE_ALWAYS.some((re) => re.test(t))) return true;
  // a link to another page of this site that is not switched yet (it lives hidden as new-<slug>): 404 until the switch
  const link = /^LINK broken \(HTTP 404\): .* -> \/([\w-]+)\/?\s*$/.exec(t);
  if (link && sitePages.map((s) => String(s).replace(/^new-/, '')).includes(link[1])) return true;
  // a live page-only site keeps the site's text styles (line height): never one page's to change
  if (pageOnly && /^PARTS TEXT STYLE (tight|loose)\b/.test(t)) return true;
  return false;
}
/** open -> { page, site } (pure). */
export function siteEndSplit(open = [], ctx = {}) {
  const page = []; const site = [];
  for (const t of open) (isSiteEndItem(t, ctx) ? site : page).push(t);
  return { page, site };
}
