// HEADER AND FOOTER THROUGH THE EDITOR'S OWN SAVE CALL (26 Nov 2026): THE method (the old editor scripts were
// archived on 1 Dec 2026: archive/cleanup-2026-12-01/). Footer blocks one by one: footer-edit.mjs.
// GET /api/site-header-footer -> { header, footer: { sections: [...] } }; the editor saves PUT { header, footer }
// or PUT { header }. header: layout, action { href, buttonText, newWindow }, showButton, buttonVariant,
// headerStyle (dynamic / solid / gradient / theme), solidOptions / gradientOptions (palette colours, opacity, blur),
// borderOptions, dropShadowOptions, mobileOptions { layout, menuIconOptions }, cart / social / language options.
// A Fluid Engine footer = footer.sections in the page-section format (as the sections of a page document).
// Every write: inside the save queue: GET -> backup (data/copies/site-backups/<host>/) -> change -> PUT -> GET ->
// compare with sorted keys -> on ANY difference that was not asked for, the backup is put back.
//
//   node squarespace/header-footer-data.mjs read    <siteUrl>
//   node squarespace/header-footer-data.mjs header  <siteUrl> [--button-text T] [--button-href /x] [--new-window true|false] [--show-button true|false] [--variant primary|secondary|tertiary] [--layout navRight|...] [--mobile-layout logoLeftNavRight|...] [--style dynamic|solid|...] [--patch '{"key":..}'] [--dry]
//   node squarespace/header-footer-data.mjs footer  <siteUrl> <sections.json> [--dry]     (a JSON array of page sections)
//   node squarespace/header-footer-data.mjs noop    <siteUrl>                             (PUT back unchanged, read back)
//   node squarespace/header-footer-data.mjs restore <siteUrl> <backup.json>
// Writes only when SQSP_SITE_URL names the same site and no editor tab of that site is open.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { withSite, writeDoc, getDoc, writeGuard, diff, diffLines, restoreDoc, hostOf } from './site-styles-data.mjs';

const NL = String.fromCharCode(10);
const first = (e) => String(e?.message ?? e).split(NL)[0];
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
/** Deep merge of plain objects (arrays and values are replaced). */
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b ?? {})) o[k] = isObj(v) && isObj(a?.[k]) ? merge(a[k], v) : v; return o; };
const KIND = 'headerFooter';
// { header } only: the footer is not sent with a header change (the editor saves header-only too).
const headerOnly = (d) => ({ header: d.header });

/** GET the header and footer: { header, footer }. */
export async function readHeaderFooter(siteUrl, { log = console.log } = {}) {
  return withSite(siteUrl, async ({ api }) => (await getDoc(api, KIND)).obj, { log });
}

/** The header change for these options (only the options given are changed). */
export function headerPatch({ buttonText, buttonHref, newWindow, showButton, buttonVariant, layout, mobileLayout, headerStyle, showSocial, showCart, showAccountLogin, patch } = {}) {
  const p = {};
  const action = {};
  if (buttonText != null) action.buttonText = String(buttonText);
  if (buttonHref != null) action.href = String(buttonHref);
  if (newWindow != null) action.newWindow = !!newWindow;
  if (Object.keys(action).length) p.action = action;
  if (showButton != null) p.showButton = !!showButton;
  if (buttonVariant != null) p.buttonVariant = buttonVariant;
  if (layout != null) p.layout = layout;
  if (mobileLayout != null) p.mobileOptions = { layout: mobileLayout };
  if (headerStyle != null) p.headerStyle = headerStyle;
  if (showSocial != null) p.showSocial = !!showSocial;
  if (showCart != null) p.showCart = !!showCart;
  if (showAccountLogin != null) p.showAccountLogin = !!showAccountLogin;
  return merge(p, patch ?? {});
}

/**
 * Sets header options (button text/link/visibility/variant, layout, mobile layout, style, or any `patch` merged
 * into header). One verified save of { header } (the footer is not sent). dry: the differences only.
 * Returns { diffs, sent, backup }.
 */
/** A link that Git Bash turned into a Windows path ("/catering" -> "C:/Program Files/Git/catering", Lumo's 1 Dec
 *  2026: saved on the live header for 14 s) -> an error text; a good link -> null. */
export function badHref(h) {
  if (h == null) return null;
  return /^[A-Za-z]:[\\/]|Program Files/i.test(String(h)) ? `the link "${h}" is a Windows path (Git Bash changed "/x"): run with MSYS_NO_PATHCONV=1` : null;
}

export async function setHeader(siteUrl, opts = {}) {
  const { dry = false, log = console.log } = opts;
  const bad = badHref(opts.buttonHref); if (bad) throw new Error(bad);
  if (!dry) await writeGuard(siteUrl);
  const p = headerPatch(opts);
  return withSite(siteUrl, async ({ api }) => {
    const r = await writeDoc(api, siteUrl, KIND, (d) => { d.header = merge(d.header, p); return d; }, { dry, log, body: headerOnly });
    log(`header: ${r.diffs.length} change(s)${dry ? ' (dry run: nothing saved)' : r.sent ? ` saved and read back (${r.ms}ms; backup ${path.relative(DATA, r.backup)})` : ' (already right)'}`);
    for (const l of diffLines(r.diffs)) log(`    ${l}`);
    return r;
  }, { log });
}

/**
 * Replaces footer.sections with `sections` (page-section format: as a page document's sections, each with its
 * id, sectionName, styles, fluidEngineContext ...). One verified save of { header, footer }. GUESS: whether the
 * server accepts section ids it did not issue; the safest source is the site's own footer sections, edited.
 * `sections` may also be a function (old sections -> new sections).
 */
export async function setFooterSections(siteUrl, sections, { dry = false, log = console.log } = {}) {
  if (!dry) await writeGuard(siteUrl);
  return withSite(siteUrl, async ({ api }) => {
    const r = await writeDoc(api, siteUrl, KIND, async (d) => {
      const old = d.footer?.sections ?? [];
      // (the site connection goes along: a footer with no section asks the server for a blank one, build-footer.mjs)
      const next = typeof sections === 'function' ? await sections(JSON.parse(JSON.stringify(old)), { api, dry }) : sections;
      if (!Array.isArray(next)) throw new Error('footer sections must be an array');
      d.footer = { ...(d.footer ?? {}), sections: next };
      return d;
    }, { dry, log });
    log(`footer: ${r.diffs.length} change(s)${dry ? ' (dry run: nothing saved)' : r.sent ? ` saved and read back (${r.ms}ms; backup ${path.relative(DATA, r.backup)})` : ' (already right)'}`);
    for (const l of diffLines(r.diffs).slice(0, 40)) log(`    ${l}`);
    return r;
  }, { log });
}

/** The no-op test: { header, footer } PUT back exactly as read, read back, compared. */
export async function noopHeaderFooter(siteUrl, { log = console.log, headerOnlyBody = false } = {}) {
  await writeGuard(siteUrl);
  return withSite(siteUrl, async ({ api }) => {
    const r = await writeDoc(api, siteUrl, KIND, (d) => d, { force: true, log, body: headerOnlyBody ? headerOnly : (o) => o });
    const same = r.sent && !diff(JSON.parse(fs.readFileSync(r.backup, 'utf8')), r.after).length;
    log(`header-footer: no-op PUT${headerOnlyBody ? ' {header}' : ' {header, footer}'} HTTP ${r.putStatus}, read back ${same ? 'IDENTICAL (sorted keys)' : 'DIFFERENT'} (${r.ms}ms)`);
    return { ...r, same };
  }, { log });
}

/** Puts a backup of { header, footer } back (verified). */
export async function restoreHeaderFooter(siteUrl, file, { log = console.log } = {}) {
  await writeGuard(siteUrl);
  return withSite(siteUrl, ({ api }) => restoreDoc(api, siteUrl, KIND, file, { log }), { log });
}

// ---------------------------------------------------------------- CLI

if (process.argv[1] && path.basename(process.argv[1]) === 'header-footer-data.mjs') {
  const a = process.argv.slice(2);
  const VAL = new Set(['--button-text', '--button-href', '--new-window', '--show-button', '--variant', '--layout', '--mobile-layout', '--style', '--patch']);
  const flag = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
  const bool = (n) => (flag(n) == null ? undefined : /^(1|true|yes|on)$/i.test(flag(n)));
  const pos = a.filter((x, i) => !x.startsWith('--') && !(i > 0 && VAL.has(a[i - 1])));
  const [cmd, siteUrl, arg3] = pos;
  const dry = a.includes('--dry');
  const log = (...m) => console.log(new Date().toTimeString().slice(0, 8), ...m);
  const usage = 'Usage: node squarespace/header-footer-data.mjs read|header|footer|noop|restore <siteUrl> ... (see the top of the file)';
  const run = async () => {
    if (!cmd || !siteUrl) { console.log(usage); process.exitCode = 1; return; }
    if (cmd === 'read') {
      const d = await readHeaderFooter(siteUrl, { log });
      const h = d.header;
      log(`${hostOf(siteUrl)} header: layout ${h.layout}, style ${h.headerStyle}, button ${h.showButton ? 'shown' : 'hidden'} "${h.action?.buttonText}" -> ${h.action?.href} (${h.buttonVariant}), mobile ${h.mobileOptions?.layout}; footer: ${d.footer?.sections?.length ?? 0} section(s)`);
    } else if (cmd === 'header') {
      await setHeader(siteUrl, { dry, log, buttonText: flag('--button-text') ?? undefined, buttonHref: flag('--button-href') ?? undefined, newWindow: bool('--new-window'), showButton: bool('--show-button'), buttonVariant: flag('--variant') ?? undefined, layout: flag('--layout') ?? undefined, mobileLayout: flag('--mobile-layout') ?? undefined, headerStyle: flag('--style') ?? undefined, patch: flag('--patch') ? JSON.parse(flag('--patch')) : undefined });
    } else if (cmd === 'footer') {
      if (!arg3) { console.log(usage); process.exitCode = 1; return; }
      await setFooterSections(siteUrl, JSON.parse(fs.readFileSync(arg3, 'utf8')), { dry, log });
    } else if (cmd === 'noop') {
      await noopHeaderFooter(siteUrl, { log, headerOnlyBody: a.includes('--header-only') });
    } else if (cmd === 'restore') {
      if (!arg3) { console.log(usage); process.exitCode = 1; return; }
      const r = await restoreHeaderFooter(siteUrl, arg3, { log });
      log(`header-footer: ${r.diffs.length} value(s) put back from ${arg3}${r.sent ? ', read back' : ' (it was already the same)'}`);
    } else { console.log(usage); process.exitCode = 1; }
  };
  run().catch((e) => { log(`HEADER/FOOTER BY DATA FAILED: ${first(e)}`); process.exitCode = 1; });
}
