// FULL BACKUP of a live Squarespace 7.1 site's look before site-wide changes (owner's rule: the client
// may want to go back). READ ONLY: no editor, nothing saved on the site.
//   node squarespace/site-backup.mjs <siteUrl> <outDir> [page,page,...] [--password <visitor password>]
// Writes into <outDir>: pages/<page>.html, site.css (compiled Site Styles, ?nocustom=true), site-with-custom.css,
// custom-compiled.css, site-context.json (tweakJSON, websiteSettings, websiteStyles, website), site-styles.json
// (palette, fonts, sizes, buttons, colour themes, from the :root / theme variables), header.json, footer.html,
// footer.json, read-how.json (how the site was read).
// PASSWORD AND TRIAL SITES (owner, Phase 5 item 18, 11 Dec 2026: a plain fetch of a password / private site gets the
// lock screen, HTTP 401, and the backup stopped with "no versioned-site-css link"): the site is read the first way that
// shows the real page: (1) a plain public fetch; (2) the VISITOR PASSWORD typed in a clean browser (--password, else
// SITE_PASSWORD, else 123 = every delivered preview), its cookies then read every address; (3) a PRIVATE (trial) site
// or a password that does not open it: the shared SIGNED-IN browser's cookies (SQSP_SHARED_CDP; reads only, no tab
// is opened). None works = it stops and says so; it never backs up the lock screen.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' };
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** Is this answer the lock screen (visitor password or private site), not the site's page? (pure) */
export function isLockPage(status, html) {
  const h = String(html ?? '');
  if (status === 401 || status === 403) return true;
  const title = h.match(/<title>([^<]*)<\/title>/i)?.[1] ?? '';
  if (/(&mdash;|—|-)\s*Secure\s*$/i.test(title.trim())) return true;
  if (/this site is currently private/i.test(h) && !/data-section-id=/.test(h)) return true;
  return /visitorFormContext/.test(h) && !/data-section-id=/.test(h) && /type="password"/.test(h);
}

/** The page address of a page name ("home" = the site's "/"). */
export const pageUrl = (site, p) => `${site.replace(/\/$/, '')}/${p === 'home' ? '' : p}`;

/**
 * The first way that reads the real page (see the top): ways = [{ how, open() -> { get(url) -> { status, text }, close() } }].
 * -> { how, get(url) -> text (throws on a non-200), close(), tried: [{ how, why }] }. Throws when no way shows the page.
 */
export async function chooseReader(site, ways, { log = () => {} } = {}) {
  const tried = [];
  for (const w of ways) {
    let r = null;
    try {
      r = await w.open();
      const a = await r.get(pageUrl(site, 'home'));
      if (a.status === 200 && !isLockPage(a.status, a.text)) {
        log(`read ${w.how}${tried.length ? ` (not: ${tried.map((t) => `${t.how}: ${t.why}`).join('; ')})` : ''}`);
        const get = async (u) => { const x = await r.get(u); if (x.status !== 200) throw new Error(`${u}: ${x.status}`); return x.text; };
        return { how: w.how, get, close: () => r.close?.(), tried };
      }
      tried.push({ how: w.how, why: a.status === 200 ? 'the lock screen' : `HTTP ${a.status}` });
    } catch (e) { tried.push({ how: w.how, why: String(e.message ?? e).split('\n')[0].slice(0, 160) }); }
    await r?.close?.();
  }
  throw new Error(`NO BACKUP: no way read the real page of ${site} (${tried.map((t) => `${t.how}: ${t.why}`).join('; ')}); nothing written`);
}

/** The three ways of the top (each opened only when the one before did not show the page). */
export function readerWays({ site, password = '123', cdp = 'http://127.0.0.1:9555' } = {}) {
  const pw = () => { const require = createRequire(path.join(HERE, '..', 'package.json')); return require('playwright-core').chromium; };
  const viaRequest = (req) => async (u) => { const r = await req.get(u, { headers: UA, maxRedirects: 5, timeout: 120000 }); return { status: r.status(), text: await r.text() }; };
  return [
    { how: 'public (no password)', open: async () => ({ get: async (u) => { const r = await fetch(u, { headers: UA, redirect: 'follow' }); return { status: r.status, text: await r.text() }; } }) },
    {
      how: 'with the visitor password (clean browser)',
      open: async () => {
        const b = await pw().launch({ channel: 'chrome', headless: true });
        try {
          const ctx = await b.newContext(); const p = await ctx.newPage();
          await p.goto(pageUrl(site, 'home'), { waitUntil: 'domcontentloaded', timeout: 120000 });
          const box = p.locator('input[type=password]').first();
          if (await box.count()) { await box.fill(password); await box.press('Enter'); await p.waitForTimeout(5000); }
          await p.close();
          return { get: viaRequest(ctx.request), close: () => b.close().catch(() => {}) };
        } catch (e) { await b.close().catch(() => {}); throw e; }
      },
    },
    {
      how: 'signed in (the shared browser; private / trial site)',
      open: async () => {
        const b = await pw().connectOverCDP(cdp, { timeout: 60000 });
        // connectOverCDP: close() only disconnects; the shared browser and its tabs stay as they are
        return { get: viaRequest(b.contexts()[0].request), close: () => b.close().catch(() => {}) };
      },
    },
  ];
}

/** The backup itself (get = the chosen reader's get). -> a short summary. */
export async function backupSite({ site, out, list = 'home,about,services,gallery,contact', get, how = 'public (no password)', log = console.log }) {
  fs.mkdirSync(path.join(out, 'pages'), { recursive: true });
  const SITE = site.replace(/\/$/, '');
  const pages = {};
  for (const p of list.split(',').filter(Boolean)) {
    const html = await get(pageUrl(SITE, p));
    if (isLockPage(200, html)) throw new Error(`page ${p}: the lock screen came back (${how}); nothing more written`);
    fs.writeFileSync(path.join(out, 'pages', `${p}.html`), html);
    pages[p] = html;
    log(`page ${p}: ${html.length} characters`);
  }
  const home = pages.home ?? Object.values(pages)[0];

  // ---- compiled CSS
  const abs = (u) => (u.startsWith('//') ? `https:${u}` : u.startsWith('http') ? u : `${SITE}${u}`);
  const siteHref = home.match(/href="([^"]*versioned-site-css[^"]*site\.css[^"]*)"/)?.[1];
  if (!siteHref) throw new Error('no versioned-site-css link on the page');
  const siteCss = await get(abs(unesc(siteHref)));
  fs.writeFileSync(path.join(out, 'site.css'), siteCss);
  const withCustom = await get(abs(unesc(siteHref).replace(/\?nocustom=true/, ''))).catch(() => '');
  if (withCustom) fs.writeFileSync(path.join(out, 'site-with-custom.css'), withCustom);
  const customHref = home.match(/href="([^"]*custom\.css[^"]*)"/)?.[1];
  if (customHref) fs.writeFileSync(path.join(out, 'custom-compiled.css'), await get(abs(unesc(customHref))));
  log(`site.css ${siteCss.length} characters (${siteHref}); with custom ${withCustom.length}; custom.css link ${customHref ?? 'none'}`);

  // ---- page context (Site Styles tweaks, site settings)
  const ci = home.indexOf('Static.SQUARESPACE_CONTEXT = ');
  const ctx = JSON.parse(home.slice(ci + 29, home.indexOf('};', ci) + 1));
  const keep = { at: new Date().toISOString(), templateId: ctx.templateId, templateVersion: ctx.templateVersion, website: ctx.website, websiteSettings: ctx.websiteSettings, websiteStyles: ctx.websiteStyles, tweakJSON: ctx.tweakJSON };
  fs.writeFileSync(path.join(out, 'site-context.json'), JSON.stringify(keep, null, 1));

  // ---- Site Styles from the compiled CSS variables
  const vars = {}; const themes = {};
  for (const m of siteCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim(); const props = {};
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) props[d[1]] = d[2].trim();
    if (!Object.keys(props).length) continue;
    if (/^:root$/.test(sel)) Object.assign(vars, props);
    const t = sel.match(/data-section-theme="([^"]+)"/)?.[1] ?? sel.match(/^\.([a-z-]+)(?:\s*,|$)/i)?.[1];
    if (t && /data-section-theme|^\.(white|white-bold|light|light-bold|bright|bright-inverse|dark|dark-bold|black|black-bold)\b/.test(sel)) themes[t] = { ...(themes[t] ?? {}), ...props };
  }
  const pick = (re) => Object.fromEntries(Object.entries(vars).filter(([k]) => re.test(k)));
  const hslHex = (v) => { const m = String(v).match(/^([\d.]+),\s*([\d.]+)%,\s*([\d.]+)%$/); if (!m) return null; const h = +m[1] / 360; const s = +m[2] / 100; const l = +m[3] / 100; const f = (n) => { const k = (n + h * 12) % 12; const a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()}`; };
  const palette = Object.fromEntries(['white', 'lightAccent', 'accent', 'darkAccent', 'black'].map((k) => [k, { hsl: vars[`--${k}-hsl`], hex: hslHex(vars[`--${k}-hsl`]) }]));
  const bodyCls = home.match(/<body[^>]*class="([^"]*)"/)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';
  const styles = {
    note: 'Site Styles of the live site before the facelift, read from the compiled site.css (:root and colour-theme variables) and the page context (tweakJSON). Restore by typing these values back into Site Styles.',
    at: new Date().toISOString(),
    palette,
    fonts: pick(/font|letter-spacing|line-height|text-transform/),
    sizes: pick(/size|scale/i),
    buttons: { bodyClasses: bodyCls.split(' ').filter((c) => /button|form-field/.test(c)), variables: pick(/button|btn/i) },
    spacing: pick(/max-width|page-padding|gutter|spacing|width/i),
    colourThemes: themes,
    tweakJSON: ctx.tweakJSON,
    allRootVariables: vars,
  };
  fs.writeFileSync(path.join(out, 'site-styles.json'), JSON.stringify(styles, null, 1));
  log(`site-styles.json: ${Object.keys(vars).length} :root variables, ${Object.keys(themes).length} colour themes, palette ${Object.values(palette).map((p) => p.hex).join(' ')}`);

  // ---- header and footer
  const header = home.match(/<header[\s\S]*?id="header"[\s\S]*?<\/header>/)?.[0] ?? '';
  const cur = header.match(/data-current-styles="([^"]*)"/)?.[1];
  const headerJson = {
    note: 'Header settings of the live site before the facelift (data-current-styles of the header = the Edit Site Header settings), the header tweaks and the menu as shown.',
    at: new Date().toISOString(),
    currentStyles: cur ? JSON.parse(unesc(cur)) : null,
    sectionTheme: header.match(/data-section-theme="([^"]*)"/)?.[1] ?? null,
    classes: header.match(/class="([^"]*)"/)?.[1]?.replace(/\s+/g, ' ').trim(),
    tweaks: Object.fromEntries(Object.entries(ctx.tweakJSON ?? {}).filter(([k]) => /header|logo|fixed/i.test(k))),
    siteTitle: ctx.website?.siteTitle, logoImageUrl: ctx.website?.logoImageUrl, mobileLogoImageUrl: ctx.website?.mobileLogoImageUrl,
    // desktop menu, in its order (the header holds it twice: desktop and the mobile overlay)
    menu: (() => { const d = header.split('header-display-desktop')[1] ?? header; const nav = d.slice(0, d.indexOf('header-display-mobile') > 0 ? d.indexOf('header-display-mobile') : undefined); return [...nav.matchAll(/class="header-nav-item[^"]*">\s*<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => `${m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()} -> ${m[1]}`); })(),
  };
  fs.writeFileSync(path.join(out, 'header.json'), JSON.stringify(headerJson, null, 1));
  fs.writeFileSync(path.join(out, 'header.html'), header);
  const fi = home.indexOf('<footer class="sections" id="footer-sections"');
  const footer = fi >= 0 ? home.slice(fi, home.indexOf('</footer>', fi) + 9) : '';
  fs.writeFileSync(path.join(out, 'footer.html'), footer);
  const fsecs = [...footer.matchAll(/<section[^>]*data-section-id="([^"]+)"/g)].map((m) => m[1]);
  const ftext = footer.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  fs.writeFileSync(path.join(out, 'footer.json'), JSON.stringify({ at: new Date().toISOString(), sections: fsecs, blocks: (footer.match(/class="fe-block /g) ?? []).length, text: ftext.slice(0, 4000) }, null, 1));
  fs.writeFileSync(path.join(out, 'read-how.json'), JSON.stringify({ at: new Date().toISOString(), site: SITE, how, pages: Object.keys(pages) }, null, 1));
  log(`header: ${JSON.stringify(headerJson.currentStyles?.layout)} menu ${headerJson.menu.length} items; footer: ${fsecs.length} section(s)`);
  return { how, pages: Object.keys(pages).length, cssChars: siteCss.length, footerSections: fsecs.length, menu: headerJson.menu.length };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'site-backup.mjs') {
  const a = process.argv.slice(2);
  const flag = (n) => { const i = a.indexOf(n); return i >= 0 ? a.splice(i, 2)[1] : null; };
  const password = flag('--password') ?? process.env.SITE_PASSWORD ?? '123';
  const [SITE, OUT, list = 'home,about,services,gallery,contact'] = a;
  if (!SITE || !OUT) { console.log('Usage: node squarespace/site-backup.mjs <siteUrl> <outDir> [pages] [--password <visitor password>]'); process.exit(1); }
  const reader = await chooseReader(SITE, readerWays({ site: SITE, password, cdp: process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' }), { log: console.log });
  try { await backupSite({ site: SITE, out: OUT, list, get: reader.get, how: reader.how }); } finally { await reader.close(); }
}
