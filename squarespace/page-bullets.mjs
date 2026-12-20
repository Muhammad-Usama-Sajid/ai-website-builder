// THE PAGE'S OWN LIST LOOK (bullets page variant; 15 Dec 2026, TOOL FIX inbox line 04:00). A design list with its own
// marks (a small diamond / dot / ring / sign before each point, a thin line between points, its own space per point)
// is the owner-allowed CSS kind "bullets" (OWNER-PERMISSIONS 3: "CSS allowed (markers, lines, spacing)"; RULE-BOOK I1)
// on Squarespace's NATIVE list (<ul|ol data-rte-list><li><p>words</p></li>). Before this file, a LIVE-SITE PAGE-ONLY
// site had no writer for it: the kit is planned from Home only, so a list look of another page was neither drawn in the
// grid page nor saved; the drawing showed plain dots and the list rows were fitted to them (the design's look lost).
//
// Now, for every site:
//   1. MEASURE the page's APPROVED design (its own lists, at 1440 and 390; measurePageBullets runs IN the design page):
//      node squarespace/page-bullets.mjs measure <clientId> <page>   (grid-design.mjs start --from-design runs it too)
//      -> data/clients/<id>/design/page-look/<page>-bullets.json (no marked list in the design: { looks: [] })
//   2. the CSS (pure, pageBulletsCss): "native component: bullets - <page>" = the marks (shape, size, colour, place),
//      the line between points and the space per point, desktop + phone; the native words keep their text style
//   3. a page-only site: the DRAWING (scripts/site-kit.mjs drawingLookText with the page) and the BUILD
//      (live-page-only.mjs pageKitCss with the page: the page header code injection, one labelled element, scoped to the
//      page) both carry it. node squarespace/page-bullets.mjs css <clientId> <page> prints it.
// Nothing site-specific is in this file: every value comes from the design (test/page-bullets.test.js, neutral data).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

/** The design page name of a page (pure): a build page "new-<slug>" / "<slug>-v2" reads the design of <slug>
 *  (the same as design-vs-built.mjs designChoice). */
export const designPageOf = (page) => String(page ?? '').replace(/^new-/, '').replace(/-(v\d+|new-build)$/i, '');
/** Where a page's measured list look lives. */
export const bulletsFile = (client, page, root = ROOT) => path.join(root, 'data', 'clients', client, 'design', 'page-look', `${designPageOf(page)}-bullets.json`);
export const bulletsHeading = (page) => `native component: bullets - ${designPageOf(page)}`;

// ---------------------------------------------------------------- measuring (runs IN the design page, one width)

/**
 * Runs inside the approved design page (one width): every list (ul / ol, 2+ visible points, not in the header, footer or
 * nav) whose points have their OWN look (a ::before mark on the point or on its first child, or a line between points).
 * A plain list (the browser's own dots, no lines) is left out: the native list draws it. -> [{ tag, points, text,
 * words: { left, top, bottom, lineHeight }, gap, mark: null | { text, w, h, left, top, background, borderW, borderColor,
 * radius, rotate, color, size }, lines: { between: { w, color } | null, first: same | null, last: same | null } }]
 */
export function measurePageBullets() {
  const r1 = (v) => Math.round((parseFloat(v) || 0) * 10) / 10;
  const has = (b) => !!b && b.content && b.content !== 'none' && b.content !== 'normal';
  const vis = (el) => { const r = el.getBoundingClientRect(); const c = getComputedStyle(el); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none'; };
  const side = (el, s) => { if (!el) return null; const c = getComputedStyle(el); const w = parseFloat(c[`border${s}Width`]) || 0; return w > 0 && c[`border${s}Style`] !== 'none' && !/rgba\([^)]*,\s*0\)$/.test(c[`border${s}Color`]) ? { w: r1(w), color: c[`border${s}Color`] } : null; };
  const out = [];
  for (const list of document.querySelectorAll('ul, ol')) {
    if (list.closest('header, footer, nav, #footer-sections, .header')) continue;
    const lis = [...list.children].filter((x) => x.tagName === 'LI' && vis(x)); if (lis.length < 2) continue;
    const li = lis[0]; const lc = getComputedStyle(li); const lr = li.getBoundingClientRect();
    let host = li; let b = getComputedStyle(li, '::before');
    if (!has(b) && li.firstElementChild) { const b2 = getComputedStyle(li.firstElementChild, '::before'); if (has(b2)) { host = li.firstElementChild; b = b2; } }
    if (!has(b)) b = null;
    const lines = { between: side(lis[1], 'Top') ?? side(li, 'Bottom'), first: side(li, 'Top'), last: side(lis.at(-1), 'Bottom') };
    // a list the design shows with NO marks at all (list-style none, no ::before, no lines; 19 Dec 2026: a "Browse by
    // topic" link list came out with the native bullets and their 40px indent) is a look too: no marks, no indent
    const noMarks = getComputedStyle(li).listStyleType === 'none' || getComputedStyle(list).listStyleType === 'none';
    if (!b && !lines.between && !lines.first && !noMarks) continue; // the browser's own marks, no lines: native
    // the words: where the first line starts (left of the point's box) and the space above / below the words
    const rg = document.createRange(); rg.selectNodeContents(li);
    const rs = [...rg.getClientRects()].filter((q) => q.width > 1 && q.height > 1); if (!rs.length) continue;
    let te = li; for (const n of li.querySelectorAll('*')) if ([...n.childNodes].some((t) => t.nodeType === 3 && t.textContent.trim())) { te = n; break; }
    const tc = getComputedStyle(te); const fs = parseFloat(tc.fontSize) || 16; const lh = tc.lineHeight === 'normal' ? fs * 1.2 : parseFloat(tc.lineHeight) || fs * 1.2;
    const firstTop = Math.min(...rs.map((q) => q.top)); const lastBottom = Math.max(...rs.map((q) => q.bottom));
    const lineH = rs.find((q) => q.top === firstTop)?.height ?? fs; const half = (lh - lineH) / 2;
    // (inside the point's borders: a line above / below the point is its own rule)
    const bT = parseFloat(lc.borderTopWidth) || 0; const bB = parseFloat(lc.borderBottomWidth) || 0;
    const words = { left: r1(Math.min(...rs.map((q) => q.left)) - lr.left), top: r1(firstTop - half - lr.top - bT), bottom: r1(lr.bottom - lastBottom - half - bB), lineHeight: r1(lh), size: r1(fs) };
    let mark = null;
    if (b) {
      const text = String(b.content).replace(/^["']|["']$/g, '').trim();
      const w = parseFloat(b.width) || 0; const h = parseFloat(b.height) || 0;
      let rotate = 0; if (b.transform && b.transform !== 'none') { const m = new DOMMatrix(b.transform); rotate = Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI); }
      // its place inside the point: an absolute mark has its own left / top (from the point's box; a mark on the first
      // child: from that child's box), an inline one sits at the start of the first line
      let left = 0; let top = words.top + (lh - (h || fs)) / 2; // (inside the padding box, as an absolute mark's top)
      if (/absolute|fixed/.test(b.position)) {
        const hr = host.getBoundingClientRect(); const pos = host === li || getComputedStyle(host).position !== 'static' ? hr : lr;
        left = (parseFloat(b.left) || 0) + (pos.left - lr.left); top = (parseFloat(b.top) || 0) + (pos.top - lr.top);
      }
      mark = { text: text || null, w: r1(w), h: r1(h), left: r1(left), top: r1(top), background: b.backgroundColor, borderW: r1(b.borderTopWidth), borderColor: b.borderTopColor, radius: b.borderTopLeftRadius, rotate, color: b.color, size: r1(b.fontSize) };
      if (!text && (!w || !h)) mark = null; // an empty mark with no box: nothing drawn
    }
    if (!mark && !lines.between && !lines.first && !noMarks) continue;
    const gap = r1(lis[1].getBoundingClientRect().top - lr.bottom);
    // the section's colour theme (Squarespace's data-section-theme; a free design's t-<theme> class): a list in a section
    // of ANOTHER theme gets its own look (19 Dec 2026: the gold marks of a list on the dark section were lost)
    const sec = list.closest('[data-section-theme], section');
    const theme = sec?.getAttribute('data-section-theme') || (/(?:^|\s)t-([a-z][\w-]*)/.exec(sec?.className ?? '')?.[1] ?? null);
    out.push({ tag: list.tagName.toLowerCase(), points: lis.length, text: li.textContent.trim().replace(/\s+/g, ' ').slice(0, 60), words, gap, mark, lines, theme, ...(!mark && !lines.between && !lines.first ? { noMarks: true } : {}) });
  }
  return out;
}

// ---------------------------------------------------------------- the CSS (pure)

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
/** A computed colour (rgb() / rgba() / #hex) as #RRGGBB or rgba() when see-through (pure); null when none. */
export function cssColour(c) {
  const s = String(c ?? '').trim(); if (!s) return null;
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(s); if (!m) return null;
  const a = m[4] == null ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4];
  if (a < 0.02) return null;
  return a >= 0.99 ? `#${hex2(+m[1])}${hex2(+m[2])}${hex2(+m[3])}` : `rgba(${Math.round(+m[1])}, ${Math.round(+m[2])}, ${Math.round(+m[3])}, ${Math.round(a * 100) / 100})`;
}
/** A look's key (pure): two lists with the same marks and lines are one look. */
export const lookKey = (l) => JSON.stringify([l.tag, l.mark && [l.mark.text, Math.round(l.mark.w), Math.round(l.mark.h), cssColour(l.mark.background), cssColour(l.mark.color), l.mark.rotate], l.lines?.between && cssColour(l.lines.between.color), l.lines?.first && cssColour(l.lines.first.color)]);
/**
 * The page's list look from the measures of its approved design (pure): m = { 1440: [lists], 390: [lists] }.
 * -> { looks: [{ tag, desktop, phone }], notes: [] }: ONE look per list kind (ul / ol), the one with the most points;
 * a second, different look of the same kind is a note (a page variant styles every list of that kind on the page).
 */
export function pageLooksOf(m) {
  const d = m?.[1440] ?? m?.['1440'] ?? []; const p = m?.[390] ?? m?.['390'] ?? [];
  const looks = []; const notes = [];
  for (const tag of ['ul', 'ol']) {
    const mine = d.filter((l) => l.tag === tag); if (!mine.length) continue;
    const byKey = new Map(); for (const l of mine) { const k = lookKey(l); byKey.set(k, [...(byKey.get(k) ?? []), l]); }
    // (a look WITH marks or lines comes before a no-marks one (19 Dec 2026): a plain link list never takes the look of
    // the page's real bullet lists)
    const plain = (g) => (g[0].noMarks ? 1 : 0);
    const ranked = [...byKey.values()].sort((a, b) => plain(a) - plain(b) || b.reduce((s, l) => s + l.points, 0) - a.reduce((s, l) => s + l.points, 0));
    const pick = ranked[0][0]; const k = lookKey(pick);
    const phone = p.find((l) => l.tag === tag && lookKey(l) === k && l.text === pick.text) ?? p.find((l) => l.tag === tag && lookKey(l) === k) ?? null;
    looks.push({ tag, text: pick.text, desktop: pick, phone });
    // 19 Dec 2026: a different look whose lists all sit in sections of ANOTHER theme than the picked one (gold marks on
    // the dark section, emerald on the light ones) = a THEME look: its CSS is scoped to [data-section-theme="<theme>"]
    const themesDone = new Set();
    for (const other of ranked.slice(1)) {
      const th = other[0].theme; const ok = th && th !== pick.theme && other.every((l) => l.theme === th) && !themesDone.has(th);
      if (!ok) continue;
      themesDone.add(th); const ko = lookKey(other[0]);
      const ph = p.find((l) => l.tag === tag && lookKey(l) === ko && l.text === other[0].text) ?? p.find((l) => l.tag === tag && lookKey(l) === ko) ?? null;
      looks.push({ tag, text: other[0].text, theme: th, desktop: other[0], phone: ph });
    }
    for (const other of ranked.slice(1)) if (!looks.some((l) => l.theme && l.desktop === other[0])) notes.push(`a second ${tag} look on this page ("${other[0].text.slice(0, 40)}"): not written (one ${tag} look per page; the page's lists of this kind take the look of "${pick.text.slice(0, 40)}")`);
    // a plain list of the same kind in the design gets the look too (the native list has no class to tell them apart)
  }
  return { looks, notes };
}
const px = (v) => `${Math.round((+v || 0) * 10) / 10}px`;
/** The rules of one width (pure): list = the root selector of the list, l = one measured list. */
function widthRules(list, l, { base = true } = {}) {
  const li = `${list} > li`; const mk = `${li} > *:first-child::before`;
  const out = [];
  if (base) out.push(`${list} { padding-left: 0 !important; margin-left: 0 !important; list-style: none !important; }`);
  const between = l.lines?.between; const first = l.lines?.first; const last = l.lines?.last;
  const border = (b) => (b && cssColour(b.color) ? `${px(b.w)} solid ${cssColour(b.color)}` : '0');
  out.push(`${li} { position: relative; margin: 0 0 ${px(Math.max(0, l.gap ?? 0))} 0 !important; padding: ${px(Math.max(0, l.words.top))} 0 ${px(Math.max(0, l.words.bottom))} ${px(Math.max(0, l.words.left))} !important; border-top: 0; border-bottom: ${border(between)}; }`);
  if (first) out.push(`${li}:first-child { border-top: ${border(first)}; }`);
  if (!last && between) out.push(`${li}:last-child { border-bottom: 0; }`);
  out.push(`${li} > * { margin-top: 0 !important; margin-bottom: 0 !important; }`);
  out.push(`${li} > *:first-child { padding-left: 0 !important; }`);
  const m = l.mark;
  if (!m) out.push(`${mk} { content: none !important; }`);
  // (a sign mark the size of the words (+-2px, the accepted text difference) takes the words' own size: NO font-size in
  // the CSS, so the site Custom CSS check (sizes are native only) takes the part on a normal site too; 19 Dec 2026)
  else if (m.text) out.push(`${mk} { content: ${JSON.stringify(m.text)} !important; position: absolute; left: ${px(m.left)}; top: ${px(m.top)}; margin: 0 !important; padding: 0 !important; min-width: 0 !important; width: auto; ${Math.abs((+m.size || 0) - (+l.words?.size || 0)) <= 2 ? '' : `font-size: ${px(m.size)}; `}line-height: 1; color: ${cssColour(m.color) ?? 'currentColor'}; }`);
  else {
    const bg = cssColour(m.background); const bc = cssColour(m.borderColor);
    out.push(`${mk} { content: "" !important; position: absolute; left: ${px(m.left)}; top: ${px(m.top)}; width: ${px(m.w)}; height: ${px(m.h)}; min-width: 0 !important; margin: 0 !important; padding: 0 !important; box-sizing: border-box; background: ${bg ?? 'transparent'}; border: ${m.borderW > 0 && bc ? `${px(m.borderW)} solid ${bc}` : '0'}; border-radius: ${/%$/.test(String(m.radius)) ? m.radius : px(parseFloat(m.radius) || 0)}; transform: ${m.rotate ? `rotate(${m.rotate}deg)` : 'none'}; }`);
  }
  return out;
}
/**
 * THE CSS of a page's list look (pure): looks = pageLooksOf(..).looks, page = the page's name (the heading), scope = a
 * prefix put before every selector ('' = none: a page-only site scopes the whole page CSS itself, live-page-only.mjs
 * scopeCss; '#collection-<id> ' = a page variant in the site's Custom CSS). '' when the design has no marked list.
 */
export function pageBulletsCss(looks, page, { scope = '' } = {}) {
  const ls = [].concat(looks ?? []).filter((l) => l?.desktop); if (!ls.length) return '';
  const head = bulletsHeading(page); const rules = []; const phone = [];
  for (const l of ls) {
    const list = `${scope}${l.theme ? `[data-section-theme="${l.theme}"] ` : ''}.sqs-html-content ${l.tag}[data-rte-list]`;
    rules.push(...widthRules(list, l.desktop));
    if (l.phone) phone.push(...widthRules(list, l.phone, { base: false }).map((r) => `  ${r}`));
  }
  const why = ls.map((l) => `${l.tag === 'ol' ? 'numbered' : 'bullet'} list "${String(l.text ?? '').slice(0, 40)}"${l.desktop.mark ? `, ${l.desktop.mark.text ? `"${l.desktop.mark.text}" marks` : `${l.desktop.mark.rotate % 90 ? 'diamond' : /50%|^[1-9]\d*px/.test(String(l.desktop.mark.radius)) && parseFloat(l.desktop.mark.radius) >= l.desktop.mark.w / 2 - 0.5 ? 'round' : 'square'} ${Math.round(l.desktop.mark.w)}px marks`}` : ''}${l.desktop.lines?.between ? ', a line between points' : ''}${l.desktop.noMarks ? ', no marks, no indent' : ''}`).join('; ');
  return `/* ${head} - the approved design's list look on this page only (${why}; owner-allowed CSS kind "bullets") */\n${rules.join('\n')}${phone.length ? `\n@media (max-width: 767px) {\n${phone.join('\n')}\n}` : ''}\n/* end ${head} */`;
}

// ---------------------------------------------------------------- a client's files

/** The stored measure of a page (or null). */
export const readBullets = (client, page, root = ROOT) => (client && page ? readJson(bulletsFile(client, page, root)) : null);
/** The page's list look CSS from its stored measure ('' when none / not measured). */
export function pageBulletsPart(client, page, { scope = '', root = ROOT } = {}) {
  const m = readBullets(client, page, root); return m?.looks?.length ? pageBulletsCss(m.looks, page, { scope }) : '';
}
/** The same from a client's design folder (data/clients/<id>/design). */
export function pageBulletsFromDir(designDir, page, { scope = '' } = {}) {
  const m = page ? readJson(path.join(designDir, 'page-look', `${designPageOf(page)}-bullets.json`)) : null;
  return m?.looks?.length ? pageBulletsCss(m.looks, page, { scope }) : '';
}
/**
 * A drawing or grid page with the page's list look in its kit style (pure): html = the page (its <style id="look-kit">),
 * part = the (scoped) bullets part ('' = none: an old one is taken out), page = whose heading. The rest of the kit style
 * stays as it is. -> the new html (the same text when nothing changes).
 */
export function withBulletsPart(html, part, page) {
  const h = bulletsHeading(page).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const old = new RegExp(`\\n?/\\*\\s*(?:page kit:\\s*)?${h}\\b[\\s\\S]*?/\\*\\s*end\\s+(?:page kit:\\s*)?${h}\\s*\\*/`, 'g');
  return String(html).replace(/(<style id="look-kit">)([\s\S]*?)(<\/style>)/, (m, a, body, z) => {
    const kept = body.replace(old, '').replace(/\n+$/, '');
    if (!part && kept === body.replace(/\n+$/, '')) return m; // nothing to take out, nothing to add
    return `${a}${kept}${part ? `\n${String(part).trim()}` : ''}\n${z}`;
  });
}
/** Measures the page's approved design in a tab (1440 + 390) and stores the looks. -> { file, looks, notes, design }. */
export async function measureBullets(client, page, { tab, log = console.log, root = ROOT } = {}) {
  const { originalDesignFile } = await import('../scripts/design-vs-built.mjs');
  const { measureFile } = await import('../scripts/design-grid-match.mjs');
  const dir = path.join(root, 'data', 'clients', client, 'design');
  const design = originalDesignFile(dir, page);
  if (!design) throw new Error(`no approved design for ${page} (design/free-design-${designPageOf(page)}.html)`);
  const m = await measureFile(tab, design, { fn: measurePageBullets });
  const { looks, notes } = pageLooksOf(m);
  const file = bulletsFile(client, page, root); fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ page: designPageOf(page), design: path.relative(root, design).replace(/\\/g, '/'), measuredAt: new Date().toISOString(), looks, notes }, null, 1));
  log(`list look of ${designPageOf(page)}: ${looks.length ? looks.map((l) => `${l.tag} "${l.text.slice(0, 40)}" (${l.desktop.points} points${l.desktop.mark ? ', marks' : ''}${l.desktop.lines?.between ? ', lines' : ''}${l.phone ? '' : ', NO phone measure'})`).join('; ') : 'no marked list (the native list draws it)'} -> ${path.relative(root, file)}`);
  for (const n of notes) log(`  NOTE ${n}`);
  return { file, looks, notes, design };
}

// ---------------------------------------------------------------- command line

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const [cmd, client, page] = process.argv.slice(2);
  try {
    if (cmd === 'measure' && client && page) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', { timeout: 120000 });
      const tab = await browser.contexts()[0].newPage();
      try { const { localPhotos } = await import('../scripts/local-photos.mjs'); await localPhotos(tab, { dirs: [path.join(ROOT, 'data', 'clients', client, 'design')] }); await measureBullets(client, page, { tab }); }
      finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
    } else if (cmd === 'job' && client && page) {
      // A BUILT page gets its list look by a CSS-ONLY change (no block changes, never a rebuild): a quick.mjs job whose
      // page CSS part is scoped to the page's id at the save; save it with sh squarespace/quick-queue.sh <site> <job>
      const css = pageBulletsPart(client, page);
      if (!css) throw new Error(`no list look stored for ${designPageOf(page)} (node squarespace/page-bullets.mjs measure ${client} ${page})`);
      const bdir = path.join(ROOT, 'data', 'clients', client, 'design', 'layout', 'build'); fs.mkdirSync(bdir, { recursive: true });
      const cf = path.join(bdir, `${page}-list-look.css`); fs.writeFileSync(cf, `${css}\n`);
      const jf = path.join(bdir, `${page}-list-look-job.json`);
      fs.writeFileSync(jf, JSON.stringify({ page, client, pageCss: { add: path.basename(cf), scope: true }, widths: [1440, 390], shots: [] }, null, 1));
      console.log(`CSS-only job: ${path.relative(ROOT, jf)} (save: sh squarespace/quick-queue.sh <site> ${path.relative(ROOT, jf).replace(/\\/g, '/')})`);
    } else if (cmd === 'css' && client && page) {
      const css = pageBulletsPart(client, page); console.log(css || `(no list look stored for ${designPageOf(page)}: node squarespace/page-bullets.mjs measure ${client} ${page})`);
    } else {
      console.log('node squarespace/page-bullets.mjs measure <clientId> <page>   (the approved design\'s list look -> design/page-look/<page>-bullets.json)\nnode squarespace/page-bullets.mjs css <clientId> <page>       (prints the page CSS part)\nnode squarespace/page-bullets.mjs job <clientId> <page>       (a CSS-only quick.mjs job for a BUILT page)');
      process.exitCode = cmd ? 1 : 0;
    }
  } catch (e) { console.error(`page-bullets: ${e.message}`); process.exitCode = 1; }
}
