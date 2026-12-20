// BLOCKS THROUGH THE PAGE DATA (26 Nov 2026, owner: "do the fastest method as the FIRST step"): shared parts of
// add-blocks-data.js (new blocks) and edit-text-data.js (texts and button labels), the same safe pattern as
// desktop-layout-data.js: GET the page document, back it up, change it, PUT it inside the shared save queue, GET it
// again and compare EVERYTHING else (keys sorted); on any difference the backup is PUT back.
// Block JSON (measured on the built Bloom pages, 26 Nov): gridContents[] = { layout: { desktop, mobile }, content: { value:
// { id, type: 1337, value: {...}, definitionName: "website.components.<kind>" } } }; kinds html (value.html = value.source,
// engine "wysiwyg"), button (buttonText, buttonLink, buttonSize, buttonAlignment, newWindow), horizontalrule, shape
// (shape, backgroundColor, ...), code (html + wysiwyg { engine: "code", mode: "htmlmixed", source }). New blocks are copies
// of a block of the same kind (this page first, else knowledge/page-data-study/samples/block-templates.json) with a new
// id in the editor's own style (yui_3_17_2_1_<ms>_<n>); whether the server keeps a client-made id is proven by the read-back.
import { pacedEval } from './site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { ensureSignedIn, signInStatus } from './site-signin.mjs';
import { stopAndTell, assertPageShape, editorChangedStatus } from './stop-tell.mjs';
import { assertPageSave } from './code-rules.mjs';
import { assertSectionAnchors } from './anchor-rules.mjs';
import { noteUnknown } from './sqsp-map.mjs';
import { notePage, noteSave } from './save-stamp.mjs';

/** The site of a signed-in tab (its origin), for the owner's list of approved code (code-rules.mjs clientOfSite). */
export const siteOf = (tab) => { try { return new URL(tab.url()).origin; } catch { return null; } };

export const ROOT = path.join(DATA, '..');
export const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
export const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
export const gridSections = (d) => (d.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
export const plain = (h) => String(h ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
export const KINDDEF = { text: 'website.components.html', button: 'website.components.button', line: 'website.components.horizontalrule', shape: 'website.components.shape', code: 'website.components.code', image: 'website.components.imageFluid', video: 'website.components.video', search: 'website.components.search', scrolling: 'website.components.scrolling', scheduling: 'website.components.acuity', embed: 'website.components.embed' };
/** The kinds a page seldom holds a template of: their block entry is a copy of any entry of the page, made that kind
 *  (proven by practice saves, native survey 9 Dec 2026; their value comes with the job). */
export const MADE_KINDS = new Set(['video', 'search', 'scrolling', 'scheduling', 'embed']); // embed: 14 Dec 2026 (embed-value.mjs)
const TEMPLATES = path.join(ROOT, 'knowledge', 'page-data-study', 'samples', 'block-templates.json');

/** The plan's text html in the form Squarespace stores it (as read from built pages). */
export function toStored(html) {
  const keep = ' style="white-space:pre-wrap;" data-rte-preserve-empty="true"';
  return String(html ?? '')
    .replace(/<pre>(?!<code>)([\s\S]*?)<\/pre>/gi, '<pre><code>$1</code></pre>')
    .replace(/<(h[1-4]|p)((?:\s+class="[^"]*")?)\s*>/gi, (m, tag, cls) => `<${tag}${cls}${keep}>`)
    .replace(/\s+>/g, '>');
}
/** The words, paragraph styles and accent words of a text (what the check compares). */
export const textSig = (h) => JSON.stringify({ w: plain(h), tags: (String(h ?? '').match(/<(h[1-4]|p|pre)\b[^>]*>/gi) ?? []).map((t) => t.match(/^<(\w+)/)[1].toLowerCase() + ((t.match(/sqsrte-(large|small)/) ?? [])[1] ?? '')), em: (String(h ?? '').match(/<em[\s>]/gi) ?? []).length });

let seq = 0;
/** A new block id in the editor's style. */
export const newId = () => `yui_3_17_2_1_${Date.now()}_${900000 + Math.floor(Math.random() * 90000) + (seq++)}`;

/** A template block of a kind: from this document first, else the saved samples. */
export function templateFor(doc, def) {
  for (const s of gridSections(doc)) for (const g of s.fluidEngineContext.gridContents) if (g.content?.value?.definitionName === def) return structuredClone(g);
  const t = readJson(TEMPLATES, {})[def]; if (t) return structuredClone(t);
  // the page-data study's samples (knowledge/page-data-study/samples/block-<kind>.json: arrays of real blocks)
  const s = readJson(path.join(path.dirname(TEMPLATES), `block-${def.split('.').pop()}.json`), null);
  const one = Array.isArray(s) ? s[0] : s; return one?.content?.value ? structuredClone(one) : null;
}
/** The button STYLE kind is buttonSize (page-data study, 31 of 31 buttons): small = tertiary, medium = primary, large = secondary. */
export const SIZE_OF = { primary: 'medium', secondary: 'large', tertiary: 'small' };
/** Saves one template per kind from a page document (for pages that lack a kind). */
export function saveTemplates(doc) {
  const t = readJson(TEMPLATES, {}); let n = 0;
  for (const def of Object.values(KINDDEF)) if (!t[def]) { const g = templateFor(doc, def); if (g) { t[def] = g; n++; } }
  if (n) { fs.mkdirSync(path.dirname(TEMPLATES), { recursive: true }); fs.writeFileSync(TEMPLATES, JSON.stringify(t, null, 1)); }
}
const cells = (p) => ({ start: { x: p.col[0] - 1, y: p.row[0] - 1 }, end: { x: p.col[1] - 2, y: p.row[1] - 2 } });
const PALETTE = { accent: 'accent', black: 'black', white: 'white', dark: 'darkAccent', light: 'lightAccent', 'dark-accent': 'darkAccent', 'light-accent': 'lightAccent' };

/** A FRAME / outline shape's look in the page document (owner's method, 26 Nov: a thin line over a picture is a native
 *  shape with a TRANSPARENT fill and a 1px STROKE in the design colour at its opacity): fill = the palette colour with
 *  alphaModifier raw.fillAlpha (0 = transparent), containerStyles.stroke = solid/dashed, thickness, palette colour with
 *  alphaModifier raw.stroke.alpha, borderRadii = raw.radius px. Only for plan shapes that carry these fields; a stroke
 *  colour outside the palette keeps the theme colour (the check then reports it). Returns v. */
export function shapeStyle(v, raw) {
  if (raw?.type !== 'shape' || !(raw.frame || raw.stroke || raw.fillAlpha != null)) return v;
  const pal = (name, alpha) => { const c = PALETTE[String(name ?? '').toLowerCase()]; return c ? { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: c, alphaModifier: Math.max(0, Math.min(1, Number(alpha))) } } : null; };
  if (raw.fillAlpha != null) { const c = pal(raw.colour ?? raw.stroke?.colour ?? 'white', raw.fillAlpha); if (c) v.backgroundColor = c; }
  if (raw.stroke?.w) { const c = pal(raw.stroke.colour, raw.stroke.alpha ?? 1); const cs = (v.containerStyles ??= {}); cs.stroke = { ...(cs.stroke ?? {}), style: raw.stroke.style === 'dashed' ? 'dashed' : 'solid', thickness: { unit: 'px', value: Number(raw.stroke.w) }, ...(c ? { color: c } : {}) }; }
  if (raw.frame && raw.radius != null) { const r = () => ({ unit: 'px', value: Math.max(0, Math.round(Number(raw.radius) || 0)) }); v.borderRadii = { bottomLeft: r(), bottomRight: r(), topLeft: r(), topRight: r() }; }
  return v;
}
/** The parts of a shape's look that shapeStyle sets (to compare a page block with the plan). */
export const shapeLook = (v) => JSON.stringify(canon({ bg: v?.backgroundColor ?? null, stroke: v?.containerStyles?.stroke ?? null, radii: v?.borderRadii ?? null }));

/**
 * Owner, 29 Nov 2026: a link to ANOTHER website (booking, WhatsApp, shop...) opens in a new tab; a link inside the
 * site (/about, #part), an email or a phone link opens in the same tab. A design that says it itself (newWindow /
 * target="_blank") wins. Before: every button opened in the same tab.
 */
export function opensNewTab(link, raw = {}) {
  if (typeof raw.newWindow === 'boolean') return raw.newWindow;
  if (typeof raw.target === 'string' && raw.target) return raw.target === '_blank';
  return /^(https?:)?\/\//i.test(String(link ?? '').trim());
}

/** A page link of the plan ("/join") as the built page's address ("/new-join"). */
export function linkFor(clientId, href) {
  const pages = readJson(path.join(DATA, 'clients', clientId, 'build.json'))?.pages ?? {};
  if (!href || !href.startsWith('/') || href.startsWith('//')) return href || '#';
  const [p, rest = ''] = href.slice(1).split(/(?=[#?])/);
  const pg = pages[p === '' ? 'home' : p];
  return pg?.urlId ? `/${pg.urlId}${rest}` : href;
}

/** A new gridContents entry for a plan block (raw design.json block); null when the kind cannot be made from data. */
export function buildBlock(doc, raw, { clientId, z, mobileAt, imageId = null }) {
  const def = KINDDEF[raw.type]; if (!def) return null;
  if (raw.type === 'image' && !imageId) return null; // a picture only when its file is already in the library
  let g = templateFor(doc, def);
  if (!g && MADE_KINDS.has(raw.type)) { const any = gridSections(doc).flatMap((s) => s.fluidEngineContext?.gridContents ?? []).find((x) => x.content?.value); if (any) { g = structuredClone(any); g.content.value = { id: '', type: 1337, definitionName: def, value: {} }; } }
  if (!g) return null;
  const id = newId();
  g.content.value.id = id;
  const v = g.content.value.value;
  if (raw.type === 'text') { const h = toStored(raw.html); v.html = h; v.source = h; if ('textAttributes' in v) v.textAttributes = []; }
  if (raw.type === 'button') { v.buttonText = String(raw.text ?? ''); v.buttonLink = linkFor(clientId, raw.link ?? raw.href ?? ''); v.newWindow = opensNewTab(v.buttonLink, raw); if (SIZE_OF[raw.style]) v.buttonSize = SIZE_OF[raw.style]; }
  if (raw.type === 'code') { const h = String(raw.html ?? raw.code?.html ?? ''); v.html = h; v.wysiwyg = { ...(v.wysiwyg ?? {}), engine: 'code', isSource: false, mode: 'htmlmixed', source: h }; }
  // a PICTURE already in the library (page-data study 2 / 4.1): Fit = css_styles + stretch false, Fill = stretch true
  if (raw.type === 'image') { v.imageId = imageId; v.imageCropType = 'css_styles'; v.stretch = !/^(fit|contain)$/i.test(String(raw.fit ?? 'fill')); v.altText = String(raw.alt ?? ''); v.imageLink = 'none'; v.linkTo = null; v.lightbox = false; if ('filename' in v) v.filename = ''; }
  if (raw.type === 'shape') { v.shape = raw.style || 'rectangle'; const c = PALETTE[String(raw.colour ?? '').toLowerCase()]; v.backgroundColor = c ? { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: c, alphaModifier: 1 } } : { type: 'THEME_COLOR' }; shapeStyle(v, raw); }
  const d = g.layout.desktop; Object.assign(d, cells(raw)); d.zIndex = z; d.verticalAlignment = raw.type !== 'button' && /^(top|center|bottom)$/.test(raw.valign ?? '') ? raw.valign : d.verticalAlignment;
  const m = g.layout.mobile ?? (g.layout.mobile = structuredClone(d));
  // phone: the plan's measured phone place (same line -> cell rule as desktop: phone c2-10 = cells 1-8), else full width
  // below everything (the phone fit places it)
  if (raw.phoneExact?.col && raw.phoneExact?.row) Object.assign(m, cells(raw.phoneExact));
  else Object.assign(m, { start: { x: 1, y: mobileAt }, end: { x: 8, y: mobileAt } });
  m.zIndex = z;
  return { g, id };
}

/** A refused save's answer in one short line (Squarespace sometimes answers with a whole HTML error page). */
const shortAnswer = (t) => String(t ?? '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);

/** 15 Dec 2026 (Northwind new-research-profile: "refused (HTTP 400) but the page changed" said neither WHY nor WHAT changed):
 * where two page documents differ, in one short line (top keys, section count, block count, the first differing section). (pure) */
export function pageDiffWhere(aText, bText) {
  let a, b; try { a = JSON.parse(aText); b = JSON.parse(bText); } catch { return 'not JSON'; }
  const out = [];
  const keys = [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter((k) => k !== 'regions' && JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k]));
  if (keys.length) out.push(`fields ${keys.slice(0, 6).join(', ')}`);
  const secs = (d) => (d?.regions ?? []).flatMap((r) => r?.sections ?? []);
  const sa = secs(a), sb = secs(b);
  const blocks = (ss) => ss.reduce((n, x) => n + (x?.fluidEngineContext?.gridContents?.length ?? 0), 0);
  if (sa.length !== sb.length) out.push(`sections ${sa.length} -> ${sb.length}`);
  if (blocks(sa) !== blocks(sb)) out.push(`blocks ${blocks(sa)} -> ${blocks(sb)}`);
  const k = sa.findIndex((x, i) => JSON.stringify(x) !== JSON.stringify(sb[i]));
  if (k >= 0 && sa.length === sb.length) out.push(`first changed section ${k + 1}`);
  return out.join('; ') || 'same';
}

/**
 * GET -> change -> PUT -> GET -> compare, inside the save queue; restore on any difference.
 * A REFUSED PUT is sent again, up to saveTries times in all (29 Nov 2026: a layout save got HTTP 400 with an HTML error
 * page and the same job saved fine a minute later; owner: "try again"). Before each new try the page document is read
 * again: only when it is still exactly the one the change was made on is the same change sent again; if it changed,
 * the old rule holds (the backup is put back and the step fails). change() runs once.
 */
export async function saveDocument(tab, cid, { change, check, backupDir, log, dry, withSaveLock, reasons = {}, clientId = null, saveTries = 3, retryWaitMs = 2500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const say = log ?? console.log;
  return withSaveLock(async () => {
    const before = await pacedEval(tab, pageDoc, { id: cid });
    // W3b G4: a lost sign-in or a changed page document STOPS at once and is told on the board (stop-tell.mjs)
    const site = siteOf(tab);
    if (before.status === 401 || before.status === 403) throw stopAndTell('sign-in lost', `reading page ${cid} answered HTTP ${before.status}`, { site, log: say });
    if (editorChangedStatus(before.status)) throw stopAndTell('editor changed', `the page document call answered HTTP ${before.status} for page ${cid}`, { site, log: say });
    if (before.status !== 200) throw new Error(`reading the page document failed (HTTP ${before.status})`);
    if (!before.crumb) throw stopAndTell('sign-in lost', `no crumb cookie in the tab of page ${cid} (not signed in): nothing is saved`, { site, log: say });
    const doc = JSON.parse(before.text);
    assertPageShape(doc, { where: `page ${cid}`, site, log: say });
    noteUnknown(doc, `${siteOf(tab) ?? ''} page ${cid}`); // phase 1B: page-data fields the Squarespace map does not cover
    const plan = change(doc); // { changed: n, ... }
    if (dry || !plan.changed) return { ...plan, saved: false };
    // PHASE 3 (3 Dec 2026): THE hidden-styling refusal at the moment of saving (code-rules.mjs, the same check as the
    // finish gate): a save that ADDS an inline text style, a coded part / script not on the owner's list, a Design >
    // Transforms nudge ... is never sent. No switch skips it.
    // clientId = the job's own client (W5, 4 Dec 2026): its owner-approved parts count even when no build.json / job.json
    // names the site (the practice site's approved gradient heading was refused before: clientOfSite found nothing)
    // 15 Dec 2026 (TOOL FIX 08:52): a section anchor Squarespace refuses ("cv": HTTP 400 "Invalid customId") is never sent
    assertSectionAnchors(doc, `page ${cid}`);
    assertPageSave(before.text, doc, { site: siteOf(tab), clientId, reasons }); // reasons = { offsets, phoneCopies } of the job (W2 B / C)
    fs.mkdirSync(backupDir, { recursive: true });
    const bf = path.join(backupDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`); fs.writeFileSync(bf, before.text);
    for (const old of fs.readdirSync(backupDir).sort().slice(0, -20)) fs.rmSync(path.join(backupDir, old), { force: true });
    const body = JSON.stringify(doc);
    const restore = async (why) => { const r = await pacedEval(tab, pageDoc, { id: cid, body: before.text }).catch((e) => ({ status: String(e.message).split('\n')[0] })); throw new Error(`${why}; the page document from before was put back (HTTP ${r.status}; backup ${bf})`); };
    let put = null;
    for (let k = 1; k <= saveTries; k++) {
      if (k > 1) {
        await sleep(Math.min(5000, retryWaitMs * (k - 1)));
        const cur = await pacedEval(tab, pageDoc, { id: cid });
        if (cur.status === 401 || cur.status === 403) throw stopAndTell('sign-in lost', `reading page ${cid} again before save try ${k} answered HTTP ${cur.status} (the page is unchanged)`, { site, log: say });
        if (cur.status === 200 && cur.text !== before.text) await restore(`the save was refused (HTTP ${put.status}: ${shortAnswer(put.text)}) but the page changed (${pageDiffWhere(before.text, cur.text)})`);
        if (cur.status !== 200) { put = { status: `none (reading the page again gave HTTP ${cur.status})`, text: '' }; say(`  save try ${k} of ${saveTries} not sent: reading the page document again gave HTTP ${cur.status}`); continue; }
      }
      put = await pacedEval(tab, pageDoc, { id: cid, body });
      if (put.status === 401 || put.status === 403) { const now0 = await pacedEval(tab, pageDoc, { id: cid }).catch(() => ({ status: 0 })); throw stopAndTell('sign-in lost', `saving page ${cid} answered HTTP ${put.status}${now0.status === 200 && now0.text !== before.text ? ' AND the page changed (backup ' + bf + ')' : ' (the page is unchanged)'}`, { site, log: say }); }
      if (put.status === 200) { if (k > 1) say(`  the save went through on try ${k} of ${saveTries}`); break; }
      say(`  the save was refused (HTTP ${put.status}: ${shortAnswer(put.text)}), try ${k} of ${saveTries}${k < saveTries ? '; the page document is read again and the same change is sent again' : ''}`);
    }
    const now = await pacedEval(tab, pageDoc, { id: cid });
    if (put.status !== 200) { if (now.status === 200 && now.text !== before.text) await restore(`the save was refused (HTTP ${put.status}: ${shortAnswer(put.text)}) but the page changed (${pageDiffWhere(before.text, now.text)})`); throw new Error(`the save was refused ${saveTries} times (HTTP ${put.status}: ${shortAnswer(put.text)}); the page is unchanged`); }
    if (now.status !== 200) await restore(`reading the page back failed (HTTP ${now.status})`);
    const why = check(JSON.parse(before.text), JSON.parse(now.text), plan);
    if (why) await restore(why);
    noteSave(site, { cid }); // the page's last save (save-stamp.mjs: a review judges only from a check newer than this)
    say(`  saved through the editor's call: HTTP ${put.status}, ${plan.changed} change(s), read back; backup ${bf}`);
    return { ...plan, saved: true, backup: bf };
  });
}

/** Runs in the page: GET or PUT the page document with the editor's own call. */
export async function pageDoc({ id, body }) {
  const crumb = (document.cookie.match(/(?:^|; )crumb=([^;]+)/) || [])[1] || '';
  const r = await fetch(`/api/pages/by-collection-id/${id}`, body == null ? { credentials: 'include', cache: 'no-store' } : { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(crumb) }, body });
  return { status: r.status, text: await r.text(), crumb: !!crumb };
}

/** Opens a robots.txt tab of the site (same origin) and finds the page's collection id; waits out a sign-in drop. */
export async function openSite(ctx, PRACTICE, urlId) {
  const tab = await ctx.newPage();
  // 1 Dec 2026 (34 robots.txt tabs left open in the shared browser): ANY failure here closes the tab before it is
  // thrown on; on success the caller closes it in its own finally.
  try {
    let cid = null;
    for (let k = 1; k <= 5 && !cid; k++) {
      await tab.goto(`${PRACTICE}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {});
      cid = await tab.evaluate(async (u) => { const r = await fetch(`/${u}?format=json`, { credentials: 'include', cache: 'no-store' }); try { return (await r.json()).collection?.id ?? null; } catch { return null; } }, urlId).catch(() => null);
      // a lost sign-in: ONE read-only editor handshake (site-signin.mjs); not back = STOP and tell the board (W3b G4,
      // no retry loop). A page that is only slow to load (signed in, no id yet) is read again after a short wait.
      if (!cid && [401, 403].includes(await signInStatus(tab))) { await ensureSignedIn(ctx, tab, new URL(PRACTICE).origin, { log: console.log }); continue; }
      if (!cid) await new Promise((r) => setTimeout(r, k * 10000));
    }
    if (!cid) throw new Error(`the page /${urlId} gave no collection id`);
    notePage(PRACTICE, urlId, cid); // which address has which collection id (save-stamp.mjs)
    return { tab, cid };
  } catch (e) { await tab.close().catch(() => {}); throw e; }
}
