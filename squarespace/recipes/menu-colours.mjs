// RECIPE: PHONE MENU COLOURS (29 Nov 2026; first done by hand on Northwind Delta,
// data/revisions/northwind/2026-11-29-trello/REV-29NOV.md + set-menu-colours.mjs).
// The OPEN phone menu takes its colours from 4 keys of ONE colour theme (website-colors document):
//   menuOverlayBackgroundColor, menuOverlayNavigationLinkColor, menuOverlayButtonBackgroundColor,
//   menuOverlayButtonTextColor. Only the open phone menu uses them (checked in site.css on Northwind).
// Which theme (fixed 29 Nov evening): the menu's OWN theme on the live page (".header-menu" data-section-theme),
// else the site's default theme (website-colors defaultTheme). The HEADER's theme is NOT used: on Northwind the page
// code gives the header "black", but when the menu opens the header script empties it and the open menu showed the
// default theme "light-bold" (backup/menu-probe-before.json). The first version took the header's theme = wrong.
// Then the rule is CHECKED by measuring: one own tab opens the live home page at 390, presses the menu button and
// reads the open menu's 4 colours; the themes with those colours must include the chosen one (else: one matching
// theme = that one; none or several = stop, nothing sent). --no-measure skips this check.
// Steps: read the home page + measure (to find the theme) -> site-styles-data.mjs writeDoc: read -> backup ->
// change ONLY the asked keys -> save -> read back -> compare; any other difference = the backup is put back.
//
//   SQSP_SITE_URL=<site> node squarespace/recipes/menu-colours.mjs <siteUrl> --background <palette name>
//       [--links <name>] [--buttons <name>] [--button-text <name>] [--theme <name>] [--no-measure] [--dry]
// Palette names: white, lightAccent, accent, darkAccent, black, safeLightAccent, safeDarkAccent, safeInverseAccent,
// safeInverseLightAccent, safeInverseDarkAccent. --theme only when the page cannot be read (the tool says so).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { withSite, writeDoc, writeGuard, restoreDoc, getDoc, diff, diffLines, hostOf } from '../site-styles-data.mjs';
import { parseArgs, say, firstLine, isMain } from './common.mjs';

/** The command's words -> the 4 keys. */
export const MENU_KEYS = {
  background: 'menuOverlayBackgroundColor',
  links: 'menuOverlayNavigationLinkColor',
  buttons: 'menuOverlayButtonBackgroundColor',
  'button-text': 'menuOverlayButtonTextColor',
};
export const USAGE = 'Usage: SQSP_SITE_URL=<site> node squarespace/recipes/menu-colours.mjs <siteUrl> --background <name> '
  + '[--links <name>] [--buttons <name>] [--button-text <name>] [--theme <name>] [--no-measure] [--dry]';

/** Reads the command words: { site, want: { key: paletteName }, theme, dry, measure }. */
export function parseMenuArgs(argv) {
  const { pos, opts, bools } = parseArgs(argv, { values: [...Object.keys(MENU_KEYS), 'theme'], bools: ['dry', 'no-measure'] });
  if (pos.length !== 1) throw new Error(`give exactly one site address (got ${pos.length})`);
  const want = {};
  for (const [word, key] of Object.entries(MENU_KEYS)) if (opts[word]) want[key] = opts[word];
  if (!Object.keys(want).length) throw new Error('name at least one colour: --background, --links, --buttons or --button-text');
  return { site: pos[0], want, theme: opts.theme ?? null, dry: bools.has('dry'), measure: !bools.has('no-measure') };
}

/** "hsla(30,57.14%,97.25%,1)" (a computed CSS variable) -> { h, s, l, a }; null when it is not that form. */
export function parseHsla(text) {
  const m = /^\s*hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+)\s*)?\)\s*$/i.exec(String(text ?? ''));
  return m ? { h: Number(m[1]), s: Number(m[2]), l: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) } : null;
}

/** The 4 menu colours of one theme, from the palette: { key: { h, s, l, a } } (a key that cannot be read is left out). */
export function themeMenuColours(colors, theme) {
  const pal = new Map((colors.palette ?? []).map((p) => [p.id, p.value?.values]));
  const t = colors.colorThemes.find((x) => x.themeName === theme);
  const out = {};
  for (const key of Object.values(MENU_KEYS)) {
    const pm = t?.mappings.find((x) => x.variableName === key)?.paletteColorMapping;
    const v = pm && pal.get(pm.colorName);
    if (v) out[key] = { h: v.hue, s: v.saturation, l: v.lightness, a: pm.alphaModifier ?? 1 };
  }
  return out;
}

const sameColour = (x, y) => {
  const dh = Math.abs(x.h - y.h) % 360;
  // a grey (no saturation) has no real hue; a hue so near black or white does not matter either
  const hueOk = Math.min(dh, 360 - dh) <= 1 || x.s < 1 || y.s < 1 || x.l > 99.5 || y.l > 99.5 || x.l < 0.5 || y.l < 0.5;
  return hueOk && Math.abs(x.s - y.s) <= 1 && Math.abs(x.l - y.l) <= 1 && Math.abs(x.a - y.a) <= 0.02;
};

/**
 * The themes whose 4 menu colours are the ones measured on the open menu (`measured`: { key: "hsla(...)" }).
 * Throws when fewer than 2 colours could be read (a check on one colour proves too little).
 */
export function themesMatching(colors, measured) {
  const got = Object.fromEntries(Object.values(MENU_KEYS).map((k) => [k, parseHsla(measured?.[k])]).filter(([, v]) => v));
  if (Object.keys(got).length < 2) throw new Error(`the open menu's colours could not be read (got: ${JSON.stringify(measured ?? null).slice(0, 160)})`);
  return colors.colorThemes.map((t) => t.themeName).filter((name) => {
    const mine = themeMenuColours(colors, name);
    return Object.entries(got).every(([k, v]) => mine[k] && sameColour(mine[k], v));
  });
}

/**
 * Checks the chosen theme against the measured open menu: { theme, why }. The chosen one among the matches = kept;
 * else exactly one match = that one; else it throws (nothing is sent).
 */
export function checkByMeasure(pick, colors, measured) {
  const m = themesMatching(colors, measured);
  if (m.includes(pick.theme)) {
    const also = m.filter((x) => x !== pick.theme);
    return { theme: pick.theme, why: `${pick.why}; CHECKED: the open menu shows its colours${also.length ? ` (the same as ${also.join(', ')})` : ''}` };
  }
  if (m.length === 1) return { theme: m[0], why: `the open menu shows the colours of ${m[0]} (measured), not of ${pick.theme} (${pick.why})` };
  throw new Error(`the open menu's colours match ${m.length ? `several themes (${m.join(', ')})` : 'no colour theme'}, `
    + `and not ${pick.theme}: give --theme <name>; nothing sent`);
}

/**
 * Opens ONE own tab of the shared browser at 390 wide on the live home page, presses the menu button and reads the
 * open menu's 4 colour variables. Nothing is saved; the tab is always closed. Returns { key: "hsla(...)" }.
 */
export async function measureOpenMenu(siteUrl, { cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' } = {}) {
  const require = createRequire(new URL('../../package.json', import.meta.url));
  const { chromium } = require('playwright-core');
  const origin = `https://${hostOf(siteUrl)}`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  let view = null;
  try {
    view = await browser.contexts()[0].newPage();
    await view.setViewportSize({ width: 390, height: 844 });
    // the same way as the Northwind probe: the signed-in site in a 390 frame of a same-origin page
    await view.goto(`${origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await view.evaluate((src) => {
      document.documentElement.innerHTML = '<body style="margin:0"></body>';
      const f = document.createElement('iframe'); f.src = src; f.style.cssText = 'border:0;width:390px;height:844px';
      document.body.appendChild(f);
    }, `${origin}/?nocache=${Date.now()}`);
    let frame = null;
    for (let i = 0; i < 120 && !frame; i++) {
      await sleep(500);
      frame = view.frames().find((f) => f !== view.mainFrame() && f.url().startsWith(`${origin}/`));
    }
    if (!frame) throw new Error('the home page did not open in the 390 frame');
    await frame.waitForLoadState('load', { timeout: 90000 }).catch(() => {});
    await sleep(3000);
    await frame.locator('.header-burger-btn:visible').first().click({ timeout: 30000 });
    await sleep(1500);
    return await frame.evaluate((keys) => {
      const m = document.querySelector('.header-menu');
      if (!m) return {};
      const s = getComputedStyle(m);
      return Object.fromEntries(keys.map((k) => [k, s.getPropertyValue(`--${k}`).trim()]));
    }, Object.values(MENU_KEYS));
  } finally { await view?.close().catch(() => {}); await browser.close().catch(() => {}); }
}

/** The attributes of the first start tag that `re` finds, read with quotes respected. */
function tagAttrs(html, re) {
  const m = re.exec(html); if (!m) return null;
  let i = m.index + 1; let q = null; let end = -1;
  for (; i < html.length; i++) {
    const c = html[i];
    if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') { end = i; break; }
  }
  if (end < 0) return null;
  const tag = html.slice(m.index, end);
  const out = {};
  const ar = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  const sp = tag.search(/\s/);
  let a; ar.lastIndex = sp < 0 ? tag.length : sp; // start after the tag name
  while ((a = ar.exec(tag))) out[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
  return out;
}

/**
 * The colour themes the live page gives its header and its phone menu: { header, menu } (null = no such tag,
 * '' = the tag has no theme of its own).
 */
export function pageThemes(html) {
  const h = tagAttrs(String(html ?? ''), /<header\b(?=[^>]*\bid=["']header["'])/i)
    ?? tagAttrs(String(html ?? ''), /<header\b/i);
  const m = tagAttrs(String(html ?? ''), /<div\b(?=[^>]*\bclass=["']header-menu[\s"'])/i);
  return { header: h ? (h['data-section-theme'] ?? '') : null, menu: m ? (m['data-section-theme'] ?? '') : null };
}

/**
 * Which colour theme the open phone menu uses: { theme, why }. Throws when the page has no header (a locked or
 * empty page) and no --theme was given.
 */
export function pickMenuTheme({ html, colors, theme = null }) {
  const names = colors.colorThemes.map((t) => t.themeName);
  if (theme) {
    if (!names.includes(theme)) throw new Error(`there is no colour theme "${theme}" (themes: ${names.join(', ')})`);
    return { theme, why: 'given with --theme' };
  }
  const p = pageThemes(html);
  if (p.header === null) throw new Error('the home page has no header tag (locked or empty page?): give --theme <name>; nothing sent');
  if (p.menu) {
    if (!names.includes(p.menu)) throw new Error(`the phone menu's theme ${p.menu} is not in the colour themes: nothing sent`);
    return { theme: p.menu, why: 'the phone menu has its own theme on the live page' };
  }
  if (!names.includes(colors.defaultTheme)) throw new Error(`the default theme ${colors.defaultTheme} is not in the colour themes: nothing sent`);
  const note = p.header ? ` (the header's own theme ${p.header} is not used by the open menu)` : '';
  return { theme: colors.defaultTheme, why: `the phone menu has no theme of its own, so the site's default theme is used${note}` };
}

/**
 * Changes the asked keys in a copy of the colours document. Returns { doc, changes: [{ key, was, now }], same: [key] }.
 * Throws (nothing is sent) on an unknown theme, key or palette name.
 */
export function planMenuChange(colors, theme, want) {
  const doc = structuredClone(colors);
  const palette = new Set((doc.palette ?? []).map((p) => p.id));
  const t = doc.colorThemes.find((x) => x.themeName === theme);
  if (!t) throw new Error(`there is no colour theme "${theme}": nothing sent`);
  const changes = []; const same = [];
  for (const [key, name] of Object.entries(want)) {
    if (!Object.values(MENU_KEYS).includes(key)) throw new Error(`${key} is not a phone menu key: nothing sent`);
    if (!palette.has(name)) throw new Error(`"${name}" is not a palette colour of this site (palette: ${[...palette].join(', ')}): nothing sent`);
    const m = t.mappings.find((x) => x.variableName === key);
    if (!m?.paletteColorMapping) throw new Error(`theme ${theme} has no ${key}: nothing sent`);
    const was = m.paletteColorMapping.colorName; const wasAlpha = m.paletteColorMapping.alphaModifier;
    if (was === name && wasAlpha === 1) { same.push(key); continue; }
    m.paletteColorMapping = { ...m.paletteColorMapping, colorName: name, alphaModifier: 1 };
    changes.push({ key, was, now: name });
  }
  return { doc, changes, same };
}

/** The differences that are allowed: only colorName / alphaModifier of the asked keys of that one theme. */
export function unaskedDiffs(diffs, theme, keys) {
  const ok = new Set(keys.flatMap((k) => ['colorName', 'alphaModifier'].map((f) => `colorThemes[${theme}].mappings[${k}].paletteColorMapping.${f}`)));
  return diffs.filter((d) => !ok.has(d.path));
}

/**
 * The whole job with an open site tab (`api` from site-styles-data.mjs openSite). `write`, `restore` and `readFile`
 * are only swapped in tests. Returns { theme, why, changes, sent, backup }.
 */
export async function menuColoursJob({ api, site, want, theme = null, dry = false, log = say, measure = null,
  write = writeDoc, restore = restoreDoc, readFile = (f) => fs.readFileSync(f, 'utf8') }) {
  let html = null;
  if (!theme) {
    const r = await api(`/?nocache=${Date.now()}`);
    if (r.status !== 200) throw new Error(`reading the home page failed (HTTP ${r.status}): give --theme <name>; nothing sent`);
    html = r.text;
  }
  const colors = (await getDoc(api, 'colors')).obj;
  let pick = pickMenuTheme({ html, colors, theme });
  if (!theme && measure) {
    let measured;
    try { measured = await measure(); } catch (e) {
      throw new Error(`measuring the open menu failed (${firstLine(e)}): run again, or --no-measure to use the rule alone; nothing sent`);
    }
    pick = checkByMeasure(pick, colors, measured);
  } else if (!theme) log('the open menu was NOT measured (--no-measure): the theme comes from the rule alone');
  log(`theme: ${pick.theme} (${pick.why})`);
  const plan = planMenuChange(colors, pick.theme, want);
  for (const k of plan.same) log(`  ${k}: already ${want[k]} (not changed)`);
  if (!plan.changes.length) { log('nothing to change: every asked colour is already set'); return { ...pick, changes: [], sent: false, backup: null }; }
  const keys = plan.changes.map((c) => c.key);
  const r = await write(api, site, 'colors', (doc) => {
    // the document is read again inside the save queue: the change is made on THAT copy, then checked
    const fresh = planMenuChange(doc, pick.theme, want);
    const bad = unaskedDiffs(diff(doc, fresh.doc), pick.theme, keys);
    if (bad.length) throw new Error(`the change would touch more than asked (${diffLines(bad).slice(0, 3).join('; ')}): nothing sent`);
    return fresh.doc;
  }, { dry, log });
  log(`differences${dry ? ' (dry run)' : ' sent'} (${r.diffs.length}):`);
  for (const l of diffLines(r.diffs)) log(`  ${l}`);
  const badPlan = unaskedDiffs(r.diffs, pick.theme, keys);
  if (badPlan.length) throw new Error(`unexpected differences: ${diffLines(badPlan).slice(0, 3).join('; ')}`);
  if (dry) { log('dry run: nothing saved'); return { ...pick, changes: plan.changes, sent: false, backup: null }; }
  if (!r.sent) { log('nothing was sent (no difference when read again)'); return { ...pick, changes: [], sent: false, backup: r.backup }; }
  // read back vs the backup: only the asked keys may differ (writeDoc already compared what was sent)
  const before = JSON.parse(readFile(r.backup));
  const all = diff(before, r.after);
  const extra = unaskedDiffs(all, pick.theme, keys);
  if (extra.length) {
    log(`NOT as asked: ${extra.length} other difference(s): ${diffLines(extra).slice(0, 3).join('; ')}; putting the backup back`);
    await restore(api, site, 'colors', r.backup, { log });
    throw new Error('the backup was put back; nothing is changed');
  }
  log(`saved: HTTP ${r.putStatus}, read back the same as sent; read back vs backup: ${all.length} difference(s), all asked`);
  log(`backup: ${r.backup}`);
  log(`to undo: SQSP_SITE_URL=https://${hostOf(site)} node squarespace/site-styles-data.mjs restore https://${hostOf(site)} colors "${r.backup}"`);
  log('next: look at the open phone menu at 390, 375 and 360 (pictures from the website preview)');
  return { ...pick, changes: plan.changes, sent: true, backup: r.backup };
}

if (isMain(import.meta.url)) {
  let a;
  try { a = parseMenuArgs(process.argv.slice(2)); } catch (e) { console.log(`${firstLine(e)}\n${USAGE}`); process.exit(2); }
  try {
    if (!a.dry) await writeGuard(a.site);
    say(`PHONE MENU COLOURS: ${hostOf(a.site)}${a.dry ? ' (dry run: nothing is saved)' : ''}`);
    const measure = a.measure ? () => measureOpenMenu(a.site) : null;
    await withSite(a.site, ({ api }) => menuColoursJob({ api, site: a.site, want: a.want, theme: a.theme, dry: a.dry, measure }), { log: say });
  } catch (e) { say(`PHONE MENU COLOURS STOPPED: ${firstLine(e)}`); process.exitCode = 1; }
}
