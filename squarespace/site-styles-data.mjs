// SITE STYLES THROUGH THE EDITOR'S OWN SAVE CALLS (26 Nov 2026): the fast method; the Site Styles panel
// (foundation.js) is the fallback.
// Squarespace keeps the site-wide styles in three documents; the editor reads each with a GET and saves it with
// a PUT of the WHOLE document (X-CSRF-Token = the "crumb" cookie):
//   /api/website-styles  themeId, themePack, packs: buttons (primary/secondary/tertiary: style, shape, radius,
//                        padding, stroke), forms, spacing (max-page-width, page-padding), animations, image blocks
//   /api/website-fonts   masterFonts (heading/body/meta font), masterSizes (h1-h4, large/normal/small, meta),
//                        fontMappings (125 roles: buttons, blog, products ...)
//   /api/website-colors  palette (5 colours + 5 "safe" ones, HSL), colorThemes (10 themes x 326 mappings)
// Custom CSS: read templateInstallation.customCss in GET /api/context/website; saved with
// POST /api/template/SetTemplateCustomCss (form css=<text>).
// Every write: inside the shared save queue: GET -> backup file (data/copies/site-backups/<host>/) -> change ->
// PUT -> GET -> compare with sorted keys -> on ANY difference that was not asked for, the backup is put back.
// A document that was not just read is never sent.
//
//   node squarespace/site-styles-data.mjs read    <siteUrl>                    GET all + backups, print a summary
//   node squarespace/site-styles-data.mjs apply   <siteUrl> <clientId> [--only palette,fonts,sizes,buttonFonts,navFont,fontRoles,buttons,forms,themeRoles,spacing,themes,animations] [--dry]
//   node squarespace/site-styles-data.mjs noop    <siteUrl> [styles,fonts,colors]   PUT each document back unchanged, read back
//   node squarespace/site-styles-data.mjs restore <siteUrl> <styles|fonts|colors> <backup.json>
//   node squarespace/site-styles-data.mjs css-noop <siteUrl>                   save the Custom CSS back unchanged, read back
//   node squarespace/site-styles-data.mjs css-block <siteUrl> <file.css> [--dry]  add/replace one marked block (custom-css.js's job, by data)
// Values for apply: data/clients/<id>/foundation.json (the same file foundation.js types into the panel), sizes
// from foundation-status.json (the measured, corrected rem values) when it has them.
// Writes only when SQSP_SITE_URL names the same site (no site is written by accident); --dry prints the diff only.
// Uses ONE tab of the shared browser (SQSP_SHARED_CDP, default http://127.0.0.1:9555), closed at the end; other
// tabs are never touched and the browser is never closed (only disconnected).
import { assertCssSave } from './code-rules.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { withSaveLock } from './runtime.js';
import { ensureSignedIn } from './site-signin.mjs';
import { stopAndTell } from './stop-tell.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const { chromium } = require('playwright-core');
if (!process.env.SQSP_SHARED_CDP) process.env.SQSP_SHARED_CDP = 'http://127.0.0.1:9555'; // the save queue spans processes in shared mode
const CDP = process.env.SQSP_SHARED_CDP;
const NL = String.fromCharCode(10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const first = (e) => String(e?.message ?? e).split(NL)[0];
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

export const ENDPOINTS = { styles: '/api/website-styles', fonts: '/api/website-fonts', colors: '/api/website-colors', headerFooter: '/api/site-header-footer' };
export const SITE_BACKUPS = path.join(DATA, 'copies', 'site-backups');
export const hostOf = (siteUrl) => new URL(String(siteUrl).startsWith('http') ? siteUrl : `https://${siteUrl}`).hostname;
const originOf = (siteUrl) => `https://${hostOf(siteUrl)}`;

// ---------------------------------------------------------------- comparing

/** The same value with every object's keys sorted (the server re-orders keys). */
export const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
/** A readable name for an array entry (its name / id / variableName ...), else its index. */
const label = (x, i) => (x && typeof x === 'object' ? x.name ?? x.id ?? x.variableName ?? x.themeName ?? x.packId ?? i : i);
/**
 * Every difference between a and b: [{ path, a, b }]. Arrays of named entries are compared by name (so one
 * changed mapping is one line, not a shifted list). Numbers within `tol` are the same.
 */
export function diff(a, b, { tol = 1e-9, at = '' } = {}) {
  const out = [];
  const walk = (x, y, p) => {
    if (typeof x === 'number' && typeof y === 'number') { if (Math.abs(x - y) > tol) out.push({ path: p, a: x, b: y }); return; }
    if (Array.isArray(x) && Array.isArray(y)) {
      const named = x.every((e, i) => label(e, i) !== i) && y.every((e, i) => label(e, i) !== i) && new Set(x.map(label)).size === x.length && new Set(y.map(label)).size === y.length;
      if (named) {
        const my = new Map(y.map((e, i) => [label(e, i), e]));
        for (const [i, e] of x.entries()) { const k = label(e, i); if (my.has(k)) walk(e, my.get(k), `${p}[${k}]`); else out.push({ path: `${p}[${k}]`, a: e, b: undefined }); }
        const mx = new Set(x.map(label));
        for (const [i, e] of y.entries()) if (!mx.has(label(e, i))) out.push({ path: `${p}[${label(e, i)}]`, a: undefined, b: e });
        if (x.map(label).join('|') !== y.map(label).join('|') && !out.some((d) => d.path.startsWith(p))) out.push({ path: `${p} (order)`, a: x.map(label).join(','), b: y.map(label).join(',') });
        return;
      }
      if (x.length !== y.length) { out.push({ path: `${p}.length`, a: x.length, b: y.length }); }
      for (let i = 0; i < Math.min(x.length, y.length); i++) walk(x[i], y[i], `${p}[${i}]`);
      return;
    }
    if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !Array.isArray(y)) {
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], p ? `${p}.${k}` : k);
      return;
    }
    if (JSON.stringify(x) !== JSON.stringify(y)) out.push({ path: p, a: x, b: y });
  };
  walk(a, b, at);
  return out;
}
const short = (v) => { const s = v === undefined ? '(none)' : JSON.stringify(v); return s.length > 90 ? `${s.slice(0, 87)}...` : s; };
export const diffLines = (d) => d.map((x) => `${x.path}: ${short(x.a)} -> ${short(x.b)}`);

// ---------------------------------------------------------------- the browser tab

/** Tabs of the shared browser that have the EDITOR of this site open (read from the browser's tab list only). */
export async function editorTabsOn(siteUrl) {
  try {
    const r = await fetch(`${CDP.replace(/\/$/, '')}/json/list`);
    const host = hostOf(siteUrl);
    return (await r.json()).filter((t) => t.type === 'page').map((t) => t.url).filter((u) => { try { const x = new URL(u); return x.hostname === host && /^\/config/.test(x.pathname); } catch { return false; } });
  } catch { return []; }
}

/**
 * Opens ONE tab of the shared browser on the site's robots.txt (same origin, no page scripts) and returns
 * { api, close }. api(url, { method, json, form }) runs a same-origin fetch with the crumb as X-CSRF-Token.
 */
export async function openSite(siteUrl, { log = () => {} } = {}) {
  const origin = originOf(siteUrl);
  // Connecting attaches to every open tab; under load this can pass Playwright's 30s default: 120s and 3 tries.
  let browser = null; let lastErr = null;
  for (let t = 1; t <= 3 && !browser; t++) {
    browser = await chromium.connectOverCDP(CDP, { timeout: 120000 }).catch((e) => { lastErr = e; return null; });
    if (!browser && t < 3) { log(`  (shared browser connection try ${t} failed: ${first(lastErr)}; trying again)`); await sleep(15000); }
  }
  if (!browser) throw lastErr;
  let tab = null;
  const close = async () => { await tab?.close().catch(() => {}); await browser.close().catch(() => {}); }; // close() of a CDP connection only disconnects
  try {
    tab = await browser.contexts()[0].newPage();
    let ok = false;
    for (let k = 1; k <= 3 && !ok; k++) {
      ok = await tab.goto(`${origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 }).then(() => true).catch((e) => { lastErr = e; return false; });
      if (!ok) await sleep(5000);
    }
    if (!ok) throw new Error(`the site did not open (${first(lastErr)})`);
    const api0 = (u, { method = 'GET', json = undefined, form = undefined } = {}) => tab.evaluate(async ([u, method, json, form]) => {
      const crumb = decodeURIComponent((document.cookie.match(/(?:^|;\s*)crumb=([^;]+)/) || [])[1] || '');
      const headers = {}; let body;
      if (method !== 'GET') headers['X-CSRF-Token'] = crumb;
      if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = json; }
      if (form !== undefined) { headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8'; body = new URLSearchParams(form).toString(); }
      const t0 = performance.now();
      const r = await fetch(u, { method, credentials: 'include', cache: 'no-store', headers, body });
      return { status: r.status, text: await r.text(), ms: Math.round(performance.now() - t0), crumb: !!crumb };
    }, [u, method, json, form]);
    // The shared browser can lose a site's sign-in (another session signs in): on a 401 / 403 the ONE read-only editor
    // handshake (site-signin.mjs); still refused after it = STOP and tell the board (W3b G4: no retry loop; before, it
    // waited 30 s up to 10 times).
    const api = async (u, o) => {
      let r = await api0(u, o); if (r.status !== 401 && r.status !== 403) return r;
      await ensureSignedIn(browser.contexts()[0], tab, origin, { log: console.log });
      r = await api0(u, o);
      if (r.status === 401 || r.status === 403) throw stopAndTell('sign-in lost', `${u} answered HTTP ${r.status} after the sign-in handshake`, { site: origin, log: console.log });
      return r;
    };
    if ([401, 403].includes((await api0('/api/website-styles')).status)) await ensureSignedIn(browser.contexts()[0], tab, origin, { log: console.log });
    const probe = await api0('/api/website-styles');
    if (!probe.crumb) throw stopAndTell('sign-in lost', 'no crumb cookie on the site (not signed in): nothing is read or saved', { site: origin, log: console.log });
    return { api, close, origin };
  } catch (e) { await close(); throw e; }
}

/** Runs fn({ api }) with one tab of the site, always closed afterwards. */
export async function withSite(siteUrl, fn, opts = {}) {
  const s = await openSite(siteUrl, opts);
  try { return await fn(s); } finally { await s.close(); }
}

// ---------------------------------------------------------------- read, backup, verified write

function backupDir(siteUrl) { const d = path.join(SITE_BACKUPS, hostOf(siteUrl)); fs.mkdirSync(d, { recursive: true }); return d; }
/** Writes a backup file and keeps the newest 40 of that kind. */
export function saveBackup(siteUrl, kind, text) {
  const d = backupDir(siteUrl); const file = path.join(d, `${kind}-${stamp()}.json`);
  fs.writeFileSync(file, text);
  for (const old of fs.readdirSync(d).filter((f) => f.startsWith(`${kind}-`)).sort().slice(0, -40)) fs.rmSync(path.join(d, old), { force: true });
  return file;
}

/** GET one document: { text, obj, ms }. */
export async function getDoc(api, kind) {
  const r = await api(ENDPOINTS[kind]);
  if (r.status !== 200) throw new Error(`reading ${ENDPOINTS[kind]} failed (HTTP ${r.status}: ${r.text.slice(0, 120)})`);
  return { text: r.text, obj: JSON.parse(r.text), ms: r.ms };
}

/** Refuses a write unless SQSP_SITE_URL names this site and no editor tab of the site is open. */
export async function writeGuard(siteUrl) {
  const env = process.env.SQSP_SITE_URL;
  if (!env || hostOf(env) !== hostOf(siteUrl)) throw new Error(`refused: SQSP_SITE_URL (${env ?? 'not set'}) does not name ${hostOf(siteUrl)}; set it to the site to write (no site is written by accident)`);
  const ed = await editorTabsOn(siteUrl);
  // An editor holds the site styles in memory and can later save its old copy over ours.
  if (ed.length) throw new Error(`refused: ${ed.length} editor tab(s) of ${hostOf(siteUrl)} are open (${ed[0]}); an open editor can save its old copy of the styles over this write`);
}

/**
 * The verified write of one document, inside the save queue: GET -> backup -> change(copy) -> PUT -> GET ->
 * compare (sorted keys). `change` gets a deep copy and returns the new document (or changes it in place).
 * `expect(path)`: differences the server may make on its own (e.g. derived colours) that are reported, not restored.
 * `body(obj)`: what is sent (default: the whole document). Returns { diffs, backup, sent, after, ms }.
 */
export async function writeDoc(api, siteUrl, kind, change, { dry = false, log = console.log, expect = () => false, body = (o) => o, force = false } = {}) {
  const lock = dry ? (fn) => fn() : withSaveLock; // a dry run only reads: it does not wait for the save queue
  return lock(async () => {
    const T0 = Date.now();
    const before = await getDoc(api, kind);
    const backup = dry ? null : saveBackup(siteUrl, kind, before.text);
    const copy = JSON.parse(before.text);
    const next = (await change(copy)) ?? copy;
    const diffs = diff(before.obj, next);
    if (dry) return { diffs, backup, sent: false, ms: Date.now() - T0 };
    if (!diffs.length && !force) return { diffs, backup, sent: false, ms: Date.now() - T0 };
    const put = await api(ENDPOINTS[kind], { method: 'PUT', json: JSON.stringify(body(next)) });
    const now = await api(ENDPOINTS[kind]);
    const restore = async (why) => {
      const r = await api(ENDPOINTS[kind], { method: 'PUT', json: JSON.stringify(body(before.obj)) });
      const back = await api(ENDPOINTS[kind]);
      const same = back.status === 200 && !diff(before.obj, JSON.parse(back.text)).length;
      throw new Error(`${why}; the ${kind} document from before was put back (HTTP ${r.status}, read back ${same ? 'the same as before' : 'NOT the same: restore by hand from the backup'}; backup ${backup})`);
    };
    if (put.status < 200 || put.status >= 300) {
      if (now.status === 200 && diff(before.obj, JSON.parse(now.text)).length) await restore(`the save was refused (HTTP ${put.status}) but the document changed`);
      throw new Error(`the save was refused (HTTP ${put.status}: ${put.text.slice(0, 200)}); the ${kind} document is unchanged`);
    }
    if (now.status !== 200) await restore(`reading the ${kind} document back failed (HTTP ${now.status})`);
    const after = JSON.parse(now.text);
    const wrong = diff(next, after).filter((d) => !expect(d.path));
    const derived = diff(next, after).filter((d) => expect(d.path));
    for (const d of derived) log(`  (the server set ${d.path}: ${short(d.a)} -> ${short(d.b)})`);
    if (wrong.length) await restore(`after the save ${wrong.length} value(s) differ from what was sent: ${diffLines(wrong).slice(0, 4).join('; ')}`);
    return { diffs, backup, sent: true, after, derived, putStatus: put.status, ms: Date.now() - T0 };
  });
}

/** Puts a backup file back (verified): the document is read, saved as a backup itself, replaced, read back. */
export async function restoreDoc(api, siteUrl, kind, file, { log = console.log, body = (o) => o } = {}) {
  const want = JSON.parse(fs.readFileSync(file, 'utf8'));
  const r = await writeDoc(api, siteUrl, kind, () => want, { log, body });
  return r;
}

// ---------------------------------------------------------------- the design's values -> the documents

const SLOTS = ['white', 'lightAccent', 'accent', 'darkAccent', 'black'];
const r2 = (x) => Math.round(x * 100) / 100;
/** '#F26722' -> { hue, saturation, lightness } as the editor stores it (2 decimals). */
export function hexToHsl(hex) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = ((n >> 16) & 255) / 255; const g = ((n >> 8) & 255) / 255; const b = (n & 255) / 255;
  const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const l = (mx + mn) / 2;
  let hue = 0; let s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hue = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; }
  return { hue: r2(hue), saturation: r2(s * 100), lightness: r2(l * 100) };
}
export function hslToHex({ hue, saturation, lightness }) {
  const h = hue / 360; const s = saturation / 100; const l = lightness / 100;
  const f = (k0) => { const k = (k0 + h * 12) % 12; const a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}
const sameHsl = (a, b) => a && b && Math.abs(a.hue - b.hue) < 0.06 && Math.abs(a.saturation - b.saturation) < 0.06 && Math.abs(a.lightness - b.lightness) < 0.06;
/** '1.6em' / '0.875rem' / '12px' / 1.2 -> { value, unit } (a bare number keeps `unit`). */
export function unit(v, dflt = 'em') {
  if (v && typeof v === 'object' && 'value' in v) return { value: Number(v.value), unit: v.unit ?? dflt };
  const m = String(v).trim().match(/^(-?[\d.]+)\s*([a-z%]*)$/i);
  if (!m) throw new Error(`not a size: ${v}`);
  return { value: Number(m[1]), unit: m[2] || dflt };
}
const transform = (t) => (t == null ? undefined : /upper/i.test(t) ? 'uppercase' : /lower/i.test(t) ? 'lowercase' : /capital/i.test(t) ? 'capitalize' : 'none');

// The panel's colour-theme row names (foundation.json) -> the theme document's variable names (proven against
// a site whose themes the panel set: every row matched).
export const THEME_ROWS = {
  'Site Title': 'siteTitleColor', 'Navigation Links': 'navigationLinkColor', 'Section Background': 'siteBackgroundColor',
  'Heading 1': 'headingExtraLargeColor', 'Heading 2': 'headingLargeColor', 'Heading 3': 'headingMediumColor', 'Heading 4': 'headingSmallColor',
  'Paragraph 1': 'paragraphLargeColor', 'Paragraph 2': 'paragraphMediumColor', 'Paragraph 3': 'paragraphSmallColor',
  'Text Links': 'paragraphLinkColor', 'Heading Links': 'headingLinkColor',
  'Primary Button Background': 'primaryButtonBackgroundColor', 'Primary Button Text': 'primaryButtonTextColor',
  'Secondary Button Background': 'secondaryButtonBackgroundColor', 'Secondary Button Text': 'secondaryButtonTextColor',
  'Tertiary Button Background': 'tertiaryButtonBackgroundColor', 'Tertiary Button Text': 'tertiaryButtonTextColor',
};
const SIZE_NAMES = { 'Heading 1': 'heading-1-size', 'Heading 2': 'heading-2-size', 'Heading 3': 'heading-3-size', 'Heading 4': 'heading-4-size', 'Paragraph 1': 'large-text-size', 'Paragraph 2': 'normal-text-size', 'Paragraph 3': 'small-text-size', Miscellaneous: 'normal-meta-size' };
// MEASURED 3 Dec 2026 (tool fix phase 8, the practice site, measured in the live page at
// 1440x900, 1696x1000, 1920x1080, 1024x768, 390x844, 360x740): Squarespace renders a size value v (rem) at
//   desktop (768px and wider): min((v - 1) x 1.2vw + 1rem, v rem)  -> at 1440 wide (1.2vw = 17.28 > 16) a heading is v x 16px
//   phone (under 768px):       (v - 1) x 1.2% of min(100vh, 900px) + 1rem
// The OLD formula ((px - 16) / 17.28 + 1, without the v rem cap) set H1 84px as 4.935rem, which renders 79px at 1440
// (H2 54 -> 51.2, H3 28 -> 27.1): every heading the tool set was 1-5px smaller than the design.
export const renderedPx = (v, { vw = 1440, vh = 900 } = {}) => (vw >= 768 ? Math.min((v - 1) * 0.012 * vw + 16, v * 16) : (v - 1) * 0.012 * Math.min(vh, 900) + 16);
/** The size value (rem) that renders px at 1440 wide (the design's width). */
export const remFor1440 = (px) => +(px >= 16 ? px / 16 : ((px - 16) / 17.28) + 1).toFixed(3);
const headingRem = remFor1440;
const paraRem = remFor1440;

/**
 * The design's values (foundation.json format) and, optionally, the measured sizes (foundation-status.json
 * `sizes`) -> functions that change each document. Only the parts present in `values` are changed.
 */
export function planFromValues(values, { sizes = null, only = null } = {}) {
  const want = (k) => !only || only.includes(k);
  const F = values.fonts ?? {};
  const colors = (doc) => {
    // 1 Dec 2026 (Bloom forms: the consent text is 62% black in the design, the form button text black): single colour
    // ROLES in every colour theme. values.themeRoles = { "<variableName>": { "color": "<palette name>", "alpha": 0-1, "themes"?: [names] } }
    // THEME COPIES (owner, 8 Dec 2026: section backgrounds by colour THEMES, not CSS): values.themeCopies = { "<theme>":
    // "<from theme>" } = every colour of <from> copied into an unused theme FIRST, so its themeRoles below change only
    // what differs (e.g. "black" = Stacy's "light" with a blush-pink background)
    if (want('themeRoles') && values.themeCopies) {
      for (const [to, from] of Object.entries(values.themeCopies)) {
        if (to === 'note') continue;
        const src = doc.colorThemes.find((x) => x.themeName === from); const dst = doc.colorThemes.find((x) => x.themeName === to);
        if (!src || !dst) throw new Error(`themeCopies: no colour theme "${!src ? from : to}" on the site`);
        dst.mappings = src.mappings.map((m) => ({ ...m, paletteColorMapping: { ...(m.paletteColorMapping ?? {}) } }));
      }
    }
    if (want('themeRoles') && values.themeRoles) {
      const setRole = (t, name, r) => {
        const m = (t.mappings ?? []).find((x) => x.variableName === name); if (!m) throw new Error(`no colour role ${name} in theme ${t.themeName}`);
        const pc = { ...(m.paletteColorMapping ?? {}) };
        if (r.color) pc.colorName = r.color;
        if (r.alpha != null) pc.alphaModifier = r.alpha;
        if (JSON.stringify(pc) !== JSON.stringify(m.paletteColorMapping)) m.paletteColorMapping = pc;
      };
      // A VALUE PER THEME (owner 8 Dec 2026, Stacy: 3 spare themes with 3 different section backgrounds): a key that is a
      // THEME name holds that theme's own items, "themeRoles": { "light-bold": { "siteBackgroundColor": { color, alpha } } };
      // it is applied after the items for every theme, so it wins for that theme only.
      const themeNames = new Set((doc.colorThemes ?? []).map((t) => t.themeName));
      const perTheme = (name, r) => themeNames.has(name) || (r && typeof r === 'object' && r.color == null && r.alpha == null && r.themes == null
        && Object.values(r).some((v) => v && typeof v === 'object'));
      for (const [name, r] of Object.entries(values.themeRoles)) if (name !== 'note' && perTheme(name, r) && !themeNames.has(name)) throw new Error(`themeRoles: no colour theme "${name}" on the site`);
      for (const t of doc.colorThemes ?? []) for (const [name, r] of Object.entries(values.themeRoles)) {
        if (name === 'note' || perTheme(name, r)) continue;
        // 1 Dec 2026 (Lumo's Contact form card): "themes": ["bright"] = only those colour themes (default: every theme)
        if (Array.isArray(r.themes) && !r.themes.includes(t.themeName)) continue;
        setRole(t, name, r);
      }
      for (const t of doc.colorThemes ?? []) {
        const own = values.themeRoles[t.themeName]; if (!own || typeof own !== 'object') continue;
        for (const [name, r] of Object.entries(own)) if (name !== 'note') setRole(t, name, r);
      }
    }
    if (want('palette') && Array.isArray(values.palette) && values.palette.length >= 5) {
      const old = Object.fromEntries(doc.palette.map((p) => [p.id, p.value.values]));
      const neu = Object.fromEntries(SLOTS.map((id, i) => [id, hexToHsl(values.palette[i])]));
      for (const p of doc.palette) {
        if (neu[p.id]) { if (!sameHsl(p.value.values, neu[p.id])) p.value.values = neu[p.id]; continue; }
        // A "safe" colour (derived by the editor for contrast): GUESS: it follows the palette colour it equals now
        // (e.g. safeDarkAccent = accent stays = the new accent). One that equals none is left as it is.
        const src = SLOTS.find((id) => sameHsl(old[id], p.value.values));
        if (src && !sameHsl(p.value.values, neu[src])) p.value.values = { ...neu[src] };
      }
    }
    if (want('themes') && values.themes) {
      for (const [card, t] of Object.entries(values.themes)) {
        const name = card.replace(/^theme-card-/, '');
        const th = doc.colorThemes.find((x) => x.themeName === name);
        if (!th) throw new Error(`no colour theme "${name}" on the site`);
        for (const [row, slot] of Object.entries(t.colours ?? {})) {
          const v = THEME_ROWS[row]; if (!v) throw new Error(`unknown colour-theme row "${row}"`);
          const colorName = typeof slot === 'number' ? SLOTS[slot] : slot;
          const m = th.mappings.find((x) => x.variableName === v);
          if (!m) th.mappings.push({ variableName: v, paletteColorMapping: { colorName, alphaModifier: 1 } });
          else if (m.paletteColorMapping?.colorName !== colorName) m.paletteColorMapping = { colorName, alphaModifier: 1 }; // the same slot keeps its alpha (as the panel does)
        }
      }
    }
    return doc;
  };
  const fonts = (doc) => {
    const setFont = (name, spec) => {
      if (!spec) return;
      const mf = doc.masterFonts.find((x) => x.name === name); if (!mf) throw new Error(`no ${name} on the site`);
      const fv = mf.fontValue;
      if (spec.font) fv.fontFamily = spec.font;
      if (spec.weight != null) fv.fontWeight = Number(spec.weight);
      if (spec.style) fv.fontStyle = spec.style;
      if (spec.transform != null) fv.textTransform = transform(spec.transform);
      if (spec.lineHeight != null) fv.lineHeight = unit(spec.lineHeight, 'em');
      if (spec.letterSpacing != null) fv.letterSpacing = unit(spec.letterSpacing, 'em');
    };
    if (want('fonts')) { setFont('heading-font', F.headings); setFont('body-font', F.paragraphs); setFont('meta-font', F.monospace); }
    if (want('sizes')) {
      const rem = {
        ...Object.fromEntries(Object.entries(F.headings?.px ?? {}).map(([k, v]) => [k, headingRem(v)])),
        ...Object.fromEntries(Object.entries(F.paragraphs?.px ?? {}).map(([k, v]) => [k, paraRem(v)])),
        ...Object.fromEntries(Object.entries(F.monospace?.px ?? {}).map(([k, v]) => [k, paraRem(v)])),
        ...(sizes ? { ...sizes.headings, ...sizes.paragraphs, ...sizes.monospace } : {}), // measured and corrected values win
        ...(values.sizesRem ?? {}),
      };
      for (const [k, v] of Object.entries(rem)) {
        const ms = doc.masterSizes.find((x) => x.name === (SIZE_NAMES[k] ?? k)); if (!ms) throw new Error(`no size "${k}" on the site`);
        if (Math.abs((ms.value?.value ?? 0) - v) > 0.0005 || ms.value?.unit !== 'rem') ms.value = { value: v, unit: 'rem' };
      }
    }
    if (want('buttonFonts') && F.buttons) {
      // Fonts > Buttons: one font per button kind (fontMappings primary/secondary/tertiary-button-font, a custom
      // font value and size). F.buttons applies to all three; F.buttons.Primary etc. override one kind.
      for (const kind of ['primary', 'secondary', 'tertiary']) {
        const spec = { ...F.buttons, ...(F.buttons[kind[0].toUpperCase() + kind.slice(1)] ?? {}) };
        const m = doc.fontMappings.find((x) => x.name === `${kind}-button-font`); if (!m) throw new Error(`no ${kind}-button-font on the site`);
        const base = m.customFontValue ?? doc.masterFonts.find((x) => x.name === m.fontMapping)?.fontValue ?? {};
        const cf = JSON.parse(JSON.stringify(base));
        if (spec.font) cf.fontFamily = spec.font;
        if (spec.weight != null) cf.fontWeight = Number(spec.weight);
        if (spec.transform != null) cf.textTransform = transform(spec.transform);
        if (spec.letterSpacing != null) cf.letterSpacing = unit(spec.letterSpacing, 'em');
        if (spec.lineHeight != null) cf.lineHeight = unit(spec.lineHeight, 'em');
        if (diff(m.customFontValue ?? {}, cf).length) m.customFontValue = cf;
        if (spec.size != null) { const s = unit(spec.size, 'rem'); if (diff(m.customSizeValue ?? {}, s).length) m.customSizeValue = s; }
      }
    }
    // 1 Dec 2026 (Bloom: the menu used the normal text size 18px, the design's menu is 14px, and at 1024px the menu
    // wrapped onto 2 lines): the size of the header menu (fontMappings site-navigation-font), fonts.navigation.size
    // + any other font ROLE (fonts.roles: { "<fontMappings name>": { "font": "meta-font|body-font|heading-font", "size": rem } },
    // e.g. the form field labels "form-block-title-text-font" as small capitals labels like the design, Bloom 1 Dec)
    if (want('navFont') || want('fontRoles')) {
      const roles = { ...(F.navigation?.size != null ? { 'site-navigation-font': { size: F.navigation.size } } : {}), ...(F.roles ?? {}) };
      for (const [name, r] of Object.entries(roles)) {
        const m = doc.fontMappings.find((x) => x.name === name); if (!m) throw new Error(`no ${name} on the site`);
        if (r.font) { if (!doc.masterFonts.some((x) => x.name === r.font)) throw new Error(`no master font ${r.font}`); m.fontMapping = r.font; }
        // 2 Dec 2026 (Stacy Doula: the design's script font Great Vibes is used by no site style; the site has only 3
        // master fonts): a role may carry its OWN font, { "family": "Great Vibes", "weight": 400, "style": "normal" }
        // -> the role's customFontValue (as the Fonts panel stores a per-role font). It also makes Squarespace load the
        // font on every page, so native text can use it inline (font-family on a span of a text block).
        if (r.family) {
          const base = m.customFontValue ?? doc.masterFonts.find((x) => x.name === m.fontMapping)?.fontValue ?? {};
          const cf = { ...JSON.parse(JSON.stringify(base)), fontFamily: r.family };
          if (r.weight != null) cf.fontWeight = Number(r.weight);
          if (r.style) cf.fontStyle = r.style;
          if (r.transform != null) cf.textTransform = transform(r.transform);
          if (r.letterSpacing != null) cf.letterSpacing = unit(r.letterSpacing, 'em');
          if (diff(m.customFontValue ?? {}, cf).length) m.customFontValue = cf;
        }
        if (r.size != null) { const s = unit(r.size, 'rem'); if (diff(m.customSizeValue ?? {}, s).length) m.customSizeValue = s; }
      }
    }
    return doc;
  };
  const styles = (doc) => {
    if (want('buttons') && values.buttons) {
      const pack = doc.packs.find((p) => p.type === 'buttons'); if (!pack) throw new Error('no buttons pack on the site');
      for (const [type, b] of Object.entries(values.buttons)) {
        const sub = pack.subtypes.find((s) => s.id === `${type.toLowerCase()}-button`); if (!sub) throw new Error(`no ${type} button style on the site`);
        const set = (id, value, kind) => { const o = sub.options.find((x) => x.id === id); if (o) { if (JSON.stringify(o.value) !== JSON.stringify(value)) o.value = value; } else sub.options.push({ type: kind, id, value }); };
        if (b.fill) set('style', /no fill|outline/i.test(b.fill) ? 'Outline' : 'Solid', 'enum');
        if (b.style) set('style', b.style, 'enum');
        if (b.shape) set('shape', b.shape, 'enum');
        if (b.radius != null) for (const c of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) set(`border-${c}-radius`, unit(b.radius, 'px'), 'unit');
        for (const [side, v] of Object.entries(b.padding ?? {})) set(`padding-${side.toLowerCase()}`, unit(v, 'em'), 'unit');
        if (b.outline != null) set('stroke', unit(b.outline, 'px'), 'unit');
      }
    }
    // 1 Dec 2026 (Bloom: the design's form fields are filled boxes with a bottom line, 15/16px padding; the site had
    // underlines only): Site Styles > Forms by data. values.forms = { "<option id>": value } on the default form
    // (option ids as the site stores them: field-style Solid|Outline, field-border All|Bottom, field-padding-top ...)
    if (want('forms') && values.forms) {
      const pack = doc.packs.find((p) => p.type === 'forms'); if (!pack) throw new Error('no forms pack on the site');
      const sub = pack.subtypes.find((x) => x.id === 'default-form') ?? pack.subtypes[0];
      for (const [id, value] of Object.entries(values.forms)) {
        if (id === 'note') continue;
        const o = sub.options.find((x) => x.id === id); if (!o) throw new Error(`no form option ${id} on the site`);
        const v = o.type === 'unit' && typeof value === 'number' ? { value, unit: 'px' } : value;
        if (JSON.stringify(o.value) !== JSON.stringify(v)) o.value = v;
      }
    }
    if (want('spacing') && values.spacing) {
      const pack = doc.packs.find((p) => p.type === 'spacing'); const sub = pack?.subtypes?.[0];
      if (!sub) throw new Error('no spacing pack on the site');
      const ids = { 'Page Width (Max)': 'max-page-width', 'Site Margin': 'page-padding' };
      for (const [k, v] of Object.entries(values.spacing)) {
        if (k.startsWith('_') || !ids[k]) continue;
        const o = sub.options.find((x) => x.id === ids[k]); const val = unit(v, 'px');
        if (!o) sub.options.push({ type: 'unit', id: ids[k], value: val }); else if (JSON.stringify(o.value) !== JSON.stringify(val)) o.value = val;
      }
    }
    // SITE ANIMATIONS LIKE THE DESIGN (1 Dec 2026, Cobalt): a design without scroll-reveal effects = Site Styles >
    // Animations off ("none"). A live site's own slide/fade animations left half the page faded in every check
    // picture (quick.mjs, finish-page) and the design has none. values.animations: 'none' | 'fade' | 'slide' | ...
    if (want('animations') && values.animations) {
      const pack = doc.packs.find((p) => p.type === 'animations'); const sub = pack?.subtypes?.[0];
      if (sub) {
        const set = (id, value, kind) => { const o = sub.options.find((x) => x.id === id); if (o) { if (JSON.stringify(o.value) !== JSON.stringify(value)) o.value = value; } else sub.options.push({ type: kind, id, value }); };
        if (values.animations === 'none') set('enabled', false, 'boolean');
        else { set('enabled', true, 'boolean'); set('animation-type', values.animations, 'enum'); }
      }
    }
    return doc;
  };
  return { styles, fonts, colors };
}

/** Derived ("safe") palette colours may be set by the server on its own: reported, never restored over. */
const derivedColour = (p) => /^palette\[safe/.test(p);

/**
 * Sets the site's styles from the design's values: buttons + spacing (website-styles), fonts + sizes + button
 * fonts (website-fonts), palette + colour themes (website-colors). Each document: one verified save (or none
 * when nothing differs). dry: GET only, returns the differences. Returns { styles, fonts, colors } results.
 */
export async function applySiteStyles(siteUrl, values, { dry = false, sizes = null, only = null, log = console.log } = {}) {
  // LIVE-SITE PAGE-ONLY (15 Dec 2026): Site Styles change every old page of a live client site: never written there
  if (!dry) { const { assertNotPageOnly } = await import('./live-page-only.mjs'); await assertNotPageOnly(siteUrl, 'a Site Styles save'); }
  if (!dry) await writeGuard(siteUrl);
  const plan = planFromValues(values, { sizes, only });
  return withSite(siteUrl, async ({ api }) => {
    const out = {};
    for (const kind of ['styles', 'fonts', 'colors']) {
      const r = await writeDoc(api, siteUrl, kind, plan[kind], { dry, log, expect: kind === 'colors' ? derivedColour : () => false });
      out[kind] = r;
      log(`${kind} (${ENDPOINTS[kind]}): ${r.diffs.length} change(s)${dry ? ' (dry run: nothing saved)' : r.sent ? ` saved and read back (${r.ms}ms; backup ${path.relative(DATA, r.backup)})` : ' (already right)'}`);
      for (const l of diffLines(r.diffs).slice(0, 60)) log(`    ${l}`);
      if (r.diffs.length > 60) log(`    ... ${r.diffs.length - 60} more`);
    }
    return out;
  }, { log });
}

/** GET of every style document (and the Custom CSS): backups written; returns { styles, fonts, colors, css }. */
export async function readSiteStyles(siteUrl, { log = console.log, backup = true } = {}) {
  return withSite(siteUrl, async ({ api }) => {
    const out = {};
    for (const kind of ['styles', 'fonts', 'colors']) {
      const d = await getDoc(api, kind); out[kind] = d.obj;
      if (backup) out[`${kind}Backup`] = saveBackup(siteUrl, kind, d.text);
    }
    const css = await getCustomCss(api); out.css = css.css;
    if (backup) out.cssBackup = saveBackup(siteUrl, 'custom-css', JSON.stringify({ css: css.css, version: css.version }));
    return out;
  }, { log });
}

/** The no-op test: each document PUT back exactly as read, read back, compared (sorted keys). */
export async function noopSiteStyles(siteUrl, kinds = ['styles', 'fonts', 'colors'], { log = console.log } = {}) {
  await writeGuard(siteUrl);
  return withSite(siteUrl, async ({ api }) => {
    const out = {};
    for (const kind of kinds) {
      const r = await writeDoc(api, siteUrl, kind, (d) => d, { force: true, log });
      out[kind] = { status: r.putStatus, same: r.sent && !diff(JSON.parse(fs.readFileSync(r.backup, 'utf8')), r.after).length, ms: r.ms, backup: r.backup };
      log(`${kind}: no-op PUT HTTP ${r.putStatus}, read back ${out[kind].same ? 'IDENTICAL (sorted keys)' : 'DIFFERENT'} (${r.ms}ms)`);
    }
    return out;
  }, { log });
}

// ---------------------------------------------------------------- Custom CSS

/** { css, version } from GET /api/context/website (templateInstallation.customCss). */
export async function getCustomCss(api) {
  const r = await api('/api/context/website');
  if (r.status !== 200) throw new Error(`reading the website context failed (HTTP ${r.status})`);
  const ti = JSON.parse(r.text).templateInstallation;
  if (!ti) throw new Error('the website context has no templateInstallation');
  // A site that never had Custom CSS has no customCss field at all (WRK HRD, 28 Nov 2026): that is empty CSS.
  if (ti.customCss != null && typeof ti.customCss !== 'string') throw new Error('templateInstallation.customCss is not text');
  return { css: ti.customCss ?? '', version: ti.customCssVersion ?? null };
}

/**
 * Squarespace compiles Custom CSS as LESS: a colour function with var() must be escaped as ~"..." (custom-css.js
 * makes the same check before its editor save). Comments are blanked first. Returns the offending lines.
 */
export function lessProblems(text) {
  const code = String(text).replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  return [...code.matchAll(/(hsla?|rgba?)\(\s*var\(/g)].filter((m) => !/~"\s*$/.test(code.slice(Math.max(0, m.index - 3), m.index)))
    .map((m) => text.slice(text.lastIndexOf('\n', m.index) + 1, text.indexOf('\n', m.index)).trim().slice(0, 120));
}

/**
 * Saves the whole Custom CSS text (POST /api/template/SetTemplateCustomCss, form css=<text>) inside the save
 * queue: GET (backup) -> POST -> GET -> the text must be exactly what was sent, else the backup is put back.
 */
// `rebase` (1 Dec 2026, several builders at once): fn(fresh live CSS) -> the CSS to send, called INSIDE the save lock
// right after the fresh read (css-parts.mjs rebaseCssEdit), so a part another builder saved after the caller read the
// CSS is kept; null = stop without saving. Without it the given css is sent as before.
export async function saveCustomCss(api, siteUrl, css, { log = console.log, force = false, rebase = null, allowed = null } = {}) {
  const lessCheck = (c) => { const bad = lessProblems(c); if (bad.length) throw new Error(`CUSTOM CSS NOT SAVED: ${bad.length} colour function(s) with var() are not escaped for LESS (write ~"hsla(var(--x), 1)"): ${bad.slice(0, 3).join(' | ')}`); };
  lessCheck(css);
  return withSaveLock(async () => {
    const T0 = Date.now();
    const before = await getCustomCss(api);
    const backup = saveBackup(siteUrl, 'custom-css', JSON.stringify({ css: before.css, version: before.version }));
    if (rebase) {
      const sent = rebase(before.css);
      if (sent == null) throw new Error('CUSTOM CSS NOT SAVED: it changed since the job read it and the job\'s edits cannot be redone on the new CSS; run the job again');
      if (sent !== css) { log('custom CSS changed since the job read it (another builder): the job\'s own parts are applied to the fresh CSS'); lessCheck(sent); css = sent; }
    }
    if (before.css === css && !force) return { sent: false, backup, ms: Date.now() - T0 };
    // PHASE 3 (3 Dec 2026): THE hidden-styling refusal for the Custom CSS (code-rules.mjs, the same rules as the finish
    // gate): no NEW page rule that sets more than a gradient / photo shade / shadow / hover, and no part twice (a part is
    // replaced, never added again). `force` only re-sends the same CSS; nothing skips this check.
    assertCssSave(before.css, css, { site: siteUrl, allowed });
    // LIVE-SITE PAGE-ONLY (15 Dec 2026): on such a site a new or changed Custom CSS part must name a page in EVERY
    // selector (#collection-<id>); a site-wide part would change the client's old pages
    { const LP = await import('./live-page-only.mjs'); if (await LP.pageOnlySite(siteUrl)) { const bad = LP.siteWideCssParts(before.css, css); if (bad.length) throw new Error(`CUSTOM CSS NOT SAVED: ${LP.PAGE_ONLY_WHY}: ${bad.length} new part(s) reach every page, e.g. "${bad[0].heading.slice(0, 70)}" (${bad[0].selector.slice(0, 70)}); scope every selector to the new page (#collection-<id>) or put it in the page's own CSS`); } }
    const post = await api('/api/template/SetTemplateCustomCss', { method: 'POST', form: { css } });
    const now = await getCustomCss(api);
    if (post.status < 200 || post.status >= 300 || now.css !== css) {
      if (now.css !== before.css) {
        const r = await api('/api/template/SetTemplateCustomCss', { method: 'POST', form: { css: before.css } });
        const back = await getCustomCss(api);
        throw new Error(`custom CSS save: HTTP ${post.status}, read back ${now.css === css ? 'as sent' : 'NOT as sent'}; the CSS from before was put back (HTTP ${r.status}, ${back.css === before.css ? 'read back the same' : 'NOT the same: restore by hand'}; backup ${backup})`);
      }
      throw new Error(`custom CSS save refused (HTTP ${post.status}: ${post.text.slice(0, 200)}); the CSS is unchanged`);
    }
    (await import('./save-stamp.mjs')).noteSave(siteUrl, { kind: 'site' }); // site-wide CSS can change any page (save-stamp.mjs)
    return { sent: true, status: post.status, reply: post.text.slice(0, 300), versionBefore: before.version, versionAfter: now.version, backup, ms: Date.now() - T0 };
  });
}

/**
 * The whole Custom CSS with one marked block added or replaced (as custom-css.js does in the editor): the block
 * is found again by its first and last lines (its start and end comments); everything else is kept.
 */
export function withCssBlock(current, block) {
  const b = String(block).trim();
  const startMark = b.split('\n')[0].trim(); const endMark = b.split('\n').pop().trim();
  const i = current.indexOf(startMark); const j = current.indexOf(endMark, i + startMark.length);
  if (i >= 0 && j > i) return current.slice(0, i) + b + current.slice(j + endMark.length);
  return (current.trim() ? `${current.replace(/\s+$/, '')}\n\n` : '') + `${b}\n`;
}

/** The compiled custom.css of the site's home page: null when it compiles, else the LESS error lines. */
export async function compiledCssProblems(api) {
  try {
    const home = await api('/');
    const href = (home.text.match(/href="([^"]*custom\.css[^"]*)"/) || [])[1];
    if (!href) return 'not checked: the home page links no custom.css';
    // The compiled file is public on Squarespace's CDN (another origin: a page fetch is refused by CORS), so
    // it is read from here; a same-origin link goes through the tab.
    const u = href.replace(/&amp;/g, '&');
    const r = /^https?:/.test(u) ? await fetch(u).then(async (x) => ({ status: x.status, text: await x.text() })) : await api(u);
    if (r.status !== 200) return `not checked: custom.css gave HTTP ${r.status}`;
    // A FAILED compile is an error page (an "OOPS!" banner, then "Line  Statement" and the error) with no CSS at all.
    // A compile that WORKED can still carry "/* WARNING[n] raised evaluating next rule: ExecuteError ... stripping
    // unit */" comments: those are warnings, the CSS is served (27 Nov: they were taken for a failure).
    const outside = r.text.replace(/\/\*[\s\S]*?\*\//g, '');
    const failed = /Line\s+Statement/.test(r.text) || (/ExecuteError|ParseError|SyntaxError|NameError|ArgumentError/.test(outside) && !/[{}]/.test(outside));
    if (failed) return `LESS ERRORS: ${r.text.split('\n').filter((l) => /Error|^:\d+/.test(l)).slice(0, 4).join(' | ')}`;
    const warn = (r.text.match(/WARNING\[\d+\]/g) ?? []).length;
    return warn ? `compiles, with ${warn} LESS warning(s) (a value Squarespace changed, e.g. a unit stripped in calc())` : null;
  } catch (e) { return `not checked: ${first(e)}`; }
}

// ---------------------------------------------------------------- CLI

if (process.argv[1] && path.basename(process.argv[1]) === 'site-styles-data.mjs') {
  const a = process.argv.slice(2);
  const flag = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
  const pos = a.filter((x, i) => !x.startsWith('--') && !(i > 0 && a[i - 1] === '--only'));
  const [cmd, siteUrl, arg3, arg4] = pos;
  const dry = a.includes('--dry');
  const log = (...m) => console.log(new Date().toTimeString().slice(0, 8), ...m);
  const usage = 'Usage: node squarespace/site-styles-data.mjs read|apply|noop|restore|css-noop <siteUrl> ... (see the top of the file)';
  const run = async () => {
    if (!cmd || !siteUrl) { console.log(usage); process.exitCode = 1; return; }
    if (cmd === 'read') {
      const r = await readSiteStyles(siteUrl, { log });
      const pal = r.colors.palette.filter((p) => SLOTS.includes(p.id)).map((p) => `${p.id} ${hslToHex(p.value.values)}`).join(', ');
      const mf = r.fonts.masterFonts.map((m) => `${m.name} ${m.fontValue.fontFamily} ${m.fontValue.fontWeight} ${m.fontValue.textTransform}`).join('; ');
      const ms = r.fonts.masterSizes.map((m) => `${m.name.replace('-size', '')} ${m.value.value}${m.value.unit}`).join(', ');
      const bt = r.styles.packs.find((p) => p.type === 'buttons')?.subtypes.map((s) => `${s.id}: ${s.options.filter((o) => ['style', 'shape', 'stroke', 'padding-top', 'padding-left'].includes(o.id)).map((o) => (typeof o.value === 'object' ? `${o.id} ${o.value.value}${o.value.unit}` : o.value)).join(' ')}`).join('; ');
      log(`palette: ${pal}`); log(`fonts: ${mf}`); log(`sizes: ${ms}`); log(`buttons: ${bt}`);
      log(`colour themes: ${r.colors.colorThemes.length} (${r.colors.colorThemes[0]?.mappings.length} mappings each), default ${r.colors.defaultTheme}; custom CSS ${r.css.length} characters`);
      log(`backups: ${path.dirname(r.stylesBackup)}`);
    } else if (cmd === 'apply') {
      const C = path.join(DATA, 'clients', arg3 ?? '-');
      const values = readJson(path.join(C, 'foundation.json'));
      if (!values) { console.log(`no data/clients/${arg3}/foundation.json`); process.exitCode = 1; return; }
      const sizes = readJson(path.join(C, 'foundation-status.json'))?.sizes ?? null;
      const only = flag('--only') ? flag('--only').split(',') : null;
      log(`SITE STYLES BY DATA: ${hostOf(siteUrl)} from ${arg3}/foundation.json${sizes ? ' (+ measured sizes)' : ''}${only ? ` (only ${only.join(',')})` : ''}${dry ? ' (dry run)' : ''}`);
      await applySiteStyles(siteUrl, values, { dry, sizes, only, log });
    } else if (cmd === 'noop') {
      await noopSiteStyles(siteUrl, arg3 ? arg3.split(',') : undefined, { log });
    } else if (cmd === 'restore') {
      if (!ENDPOINTS[arg3] || !arg4) { console.log(usage); process.exitCode = 1; return; }
      await writeGuard(siteUrl);
      const r = await withSite(siteUrl, ({ api }) => restoreDoc(api, siteUrl, arg3, arg4, { log }), { log });
      log(`${arg3}: ${r.diffs.length} value(s) put back from ${arg4}${r.sent ? ', read back' : ' (it was already the same)'}`);
    } else if (cmd === 'css-block') {
      // Not yet tested with a real change (only the no-op save is proven): run with --dry first.
      if (!arg3) { console.log(usage); process.exitCode = 1; return; }
      const block = fs.readFileSync(arg3, 'utf8');
      if (!dry) await writeGuard(siteUrl);
      await withSite(siteUrl, async ({ api }) => {
        const { css } = await getCustomCss(api);
        const next = withCssBlock(css, block);
        const bad = lessProblems(next);
        log(`custom CSS: ${css.length} -> ${next.length} characters${next === css ? ' (no change)' : ''}${bad.length ? `; LESS PROBLEMS: ${bad.slice(0, 3).join(' | ')}` : ''}${dry ? ' (dry run: nothing saved)' : ''}`);
        if (dry || next === css) return;
        const r = await saveCustomCss(api, siteUrl, next, { log });
        const p = await compiledCssProblems(api);
        log(`saved: HTTP ${r.status}, read back as sent, version ${r.versionBefore} -> ${r.versionAfter}; compiled: ${p ?? 'no LESS errors'}`);
        if (p && /^LESS/.test(p)) process.exitCode = 1;
      }, { log });
    } else if (cmd === 'css-noop') {
      await writeGuard(siteUrl);
      await withSite(siteUrl, async ({ api }) => {
        const { css, version } = await getCustomCss(api);
        log(`custom CSS: ${css.length} characters (version ${version})`);
        const r = await saveCustomCss(api, siteUrl, css, { log, force: true });
        log(`no-op save: HTTP ${r.status}, read back IDENTICAL (${css.length} characters), version ${r.versionBefore} -> ${r.versionAfter}, ${r.ms}ms; reply ${r.reply.slice(0, 120)}`);
        const p = await compiledCssProblems(api);
        log(p ? `compiled custom.css: ${p}` : `compiled custom.css (version ${r.versionAfter}): no LESS errors`);
        if (p && /^LESS/.test(p)) process.exitCode = 1;
      }, { log });
    } else { console.log(usage); process.exitCode = 1; }
  };
  run().catch((e) => { log(`SITE STYLES BY DATA FAILED: ${first(e)}`); process.exitCode = 1; });
}
