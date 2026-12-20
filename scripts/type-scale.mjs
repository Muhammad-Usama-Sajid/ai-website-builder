// THE SITE'S TYPE SCALE, SET BEFORE DESIGNING (owner 8 Dec 2026, tool consolidation item 14, for every site):
// "the approved free design gave almost every text its own size and used more button colours than the site has.
// Squarespace has only 8 text styles and 3 button styles, so the build can never match. Fix it at the DESIGN step:
// before designing, the design job sets the site's native type scale (the 8 text styles with their desktop + phone
// sizes, line heights, capitals) and the 3 button styles (colours, sizes), and the design may ONLY use those;
// exceptions only where Scale text or the owner's allowed CSS can do them (listed); a design check fails when a text or
// button does not match one of the site's styles."
//
//   node scripts/type-scale.mjs set <clientId>            design/type-scale.json + design/src/type-scale.css from the
//                                                          site's foundation.json (fonts, sizes, buttons) and site.json
//                                                          colour themes (button colours per theme); phone sizes by
//                                                          Squarespace's own formula (390 x 844)
//   node scripts/type-scale.mjs check <clientId> <slug>   the design design/free-design-<slug>.html at 1440 and 390:
//                                                          every text and button must be one of the site's styles
//   node scripts/type-scale.mjs check-file <scale.json> <design.html>   the same for any files (tests)
//
// A design marks an allowed exception on the element (or a parent):
//   data-native="scale"         Squarespace's Scale text: ONE line, any size; its font, weight and capitals are a style's
//   data-native="css:<kind>"    a CSS kind knowledge/OWNER-PERMISSIONS.md allows (bullets, link style, pills, form ...)
// Every exception is LISTED in the check's output; an exception the file does not allow is a fault.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import * as ROLES from './design-grid-match.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const STYLES = ['h1', 'h2', 'h3', 'h4', 'p1', 'p2', 'p3', 'mono'];
export const BUTTONS = ['primary', 'secondary', 'tertiary'];
export const PHONE = { vw: 390, vh: 844 };
export const TOL = { size: 2, lineHeight: 2, letterSpacing: 1, colour: 40 };

// Squarespace's size formula (measured 3 Dec 2026, squarespace/site-styles-data.mjs renderedPx / remFor1440; a test
// keeps the two the same): a size value v (rem) renders min((v-1) x 1.2vw + 1rem, v rem) on desktop and
// (v-1) x 1.2% of min(100vh, 900px) + 1rem on a phone
export const renderedPx = (v, { vw = 1440, vh = 900 } = {}) => (vw >= 768 ? Math.min((v - 1) * 0.012 * vw + 16, v * 16) : (v - 1) * 0.012 * Math.min(vh, 900) + 16);
export const remFor1440 = (px) => +(px >= 16 ? px / 16 : ((px - 16) / 17.28) + 1).toFixed(3);
/** The phone size (390 x 844) of a style that is px at 1440. */
export const phonePx = (px) => Math.round(renderedPx(remFor1440(px), PHONE) * 10) / 10;

const em = (s) => { const v = parseFloat(String(s ?? '0')); return Number.isNaN(v) ? 0 : v; };
const ratio = (s, fallback) => { const v = parseFloat(String(s ?? '')); return Number.isNaN(v) ? fallback : v; };
const caps = (t) => /upper/i.test(String(t ?? ''));
const fam = (s) => String(s ?? '').split(',')[0].replace(/["']/g, '').trim().toLowerCase();
const hexRgb = (h) => (/^#[0-9a-f]{6}$/i.test(String(h)) ? [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16)) : null);
const dist = (a, b) => (a && b ? Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i]))) : (a || b ? 255 : 0));
const hex = (c) => (c ? `#${c.slice(0, 3).map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()}` : 'none');

/**
 * The type scale from the site's foundation (fonts + buttons, Squarespace's groups: headings, paragraphs, monospace,
 * buttons) and colour themes (pure). overrides = { p1: { font: 'Great Vibes', why } } (a style font set by an allowed
 * CSS part). -> { styles: { h1: { font, weight, caps, letterSpacing, lineHeight, px, phonePx } ... }, buttons, buttonColours }
 */
export function scaleFromFoundation(f, { palette = {}, themes = {}, overrides = {} } = {}) {
  const F = f?.fonts ?? {};
  const group = { h1: 'headings', h2: 'headings', h3: 'headings', h4: 'headings', p1: 'paragraphs', p2: 'paragraphs', p3: 'paragraphs', mono: 'monospace' };
  const pxName = { h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3', h4: 'Heading 4', p1: 'Paragraph 1', p2: 'Paragraph 2', p3: 'Paragraph 3', mono: 'Miscellaneous' };
  const styles = {};
  for (const s of STYLES) {
    const g = F[group[s]] ?? {}; const px = Number(g.px?.[pxName[s]] ?? NaN);
    if (!Number.isFinite(px)) continue;
    const o = overrides[s] ?? {};
    styles[s] = { font: o.font ?? g.font, weight: Number(o.weight ?? g.weight ?? 400), caps: o.caps ?? caps(g.transform), letterSpacing: em(o.letterSpacing ?? g.letterSpacing), lineHeight: ratio(g.lineHeights?.[s] ?? g.lineHeight, 1.2), px, phonePx: phonePx(px), ...(o.why ? { why: o.why } : {}) };
  }
  const B = F.buttons ?? {}; const bpx = Math.round(parseFloat(String(B.size ?? '1rem')) * (/rem/.test(String(B.size)) ? 16 : 1) * 10) / 10 || 16;
  const buttons = {};
  for (const b of BUTTONS) {
    const d = f?.buttons?.[b[0].toUpperCase() + b.slice(1)] ?? {};
    buttons[b] = { font: B.font, weight: Number(B.weight ?? 400), caps: caps(B.transform), letterSpacing: em(B.letterSpacing), px: bpx, phonePx: phonePx(bpx), shape: d.shape ?? null, fill: d.fill ? /^\s*fill\s*$/i.test(d.fill) : b === 'primary', outline: parseFloat(String(d.outline ?? '0')) || 0 };
  }
  // the button colours each theme gives (a section's theme sets its buttons' colours): primary = fill + its text,
  // secondary (an outline) = the frame and words in the theme's button colour
  const buttonColours = [];
  for (const [theme, t] of Object.entries(themes ?? {})) {
    const fill = palette[t.button] ?? t.button; const text = palette[t.buttonText] ?? t.buttonText;
    if (hexRgb(fill)) buttonColours.push({ theme, style: 'primary', fill, text });
    if (hexRgb(fill)) buttonColours.push({ theme, style: 'secondary', fill: null, text: fill });
    if (hexRgb(fill)) buttonColours.push({ theme, style: 'tertiary', fill: null, text: fill });
  }
  return { styles, buttons, buttonColours };
}

/** The design's CSS for the scale (pure): every style as a class AND as the element default, desktop + phone. */
export function scaleCss(scale) {
  const tag = { h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', p2: 'p' };
  const rule = (sel, s, size) => `${sel}{font-family:"${s.font}";font-weight:${s.weight};font-size:${size}px;line-height:${s.lineHeight};letter-spacing:${s.letterSpacing}em;text-transform:${s.caps ? 'uppercase' : 'none'}}`;
  const sels = (k) => [`.ts-${k}`, ...(tag[k] ? [tag[k]] : [])].join(',');
  const out = ['/* THE SITE TYPE SCALE (scripts/type-scale.mjs set): the design uses ONLY these 8 text styles and 3 buttons. */'];
  for (const [k, s] of Object.entries(scale.styles)) out.push(rule(sels(k), s, s.px));
  for (const [k, b] of Object.entries(scale.buttons)) out.push(`.ts-btn-${k}{font-family:"${b.font}";font-weight:${b.weight};font-size:${b.px}px;letter-spacing:${b.letterSpacing}em;text-transform:${b.caps ? 'uppercase' : 'none'};white-space:nowrap}`);
  out.push('@media (max-width:767px){');
  for (const [k, s] of Object.entries(scale.styles)) out.push(`  ${sels(k)}{font-size:${s.phonePx}px}`);
  for (const [k, b] of Object.entries(scale.buttons)) out.push(`  .ts-btn-${k}{font-size:${b.phonePx}px}`);
  out.push('}');
  return `${out.join('\n')}\n`;
}

/** Is this measured text one of the styles at both widths? -> [styleName] (pure). d / m = measured text (1440 / 390). */
export function matchingStyles(d, m, scale, { sizeFree = false } = {}) {
  const out = [];
  for (const [k, s] of Object.entries(scale.styles)) {
    if (fam(s.font) !== d.font.family) continue;
    // native text marks: bold and italic (the editor's own); any other weight is not the style's
    if (d.font.weight !== s.weight && d.font.weight < 700) continue;
    if (!!d.font.caps !== !!s.caps) continue;
    if (!sizeFree) {
      if (Math.abs(d.font.size - s.px) > TOL.size) continue;
      if (m && Math.abs(m.font.size - s.phonePx) > TOL.size) continue;
      const lh = (x) => x.font.lineHeight && x.lines > 1 && Math.abs(x.font.lineHeight - s.lineHeight * x.font.size) > TOL.lineHeight;
      if (lh(d) || (m && lh(m))) continue;
    }
    if (Math.abs((d.font.letterSpacing ?? 0) - s.letterSpacing * d.font.size) > TOL.letterSpacing) continue;
    out.push(k);
  }
  return out;
}

export const ROLE_NAME = { label: 'label', page: 'page heading', section: 'section heading', card: 'card / small heading', script: 'script line', lead: 'lead paragraph', body: 'body text', note: 'small note' };
const nearest = (x, scale) => Object.entries(scale.styles).map(([k, s]) => [k, s, (fam(s.font) === x.font.family ? 0 : 100) + Math.abs(s.px - x.font.size)]).sort((a, b) => a[2] - b[2])[0];
const why = (d, m, k, s) => {
  const out = [];
  if (fam(s.font) !== d.font.family) out.push(`font ${d.font.family} (style: ${fam(s.font)})`);
  if (Math.abs(d.font.size - s.px) > TOL.size) out.push(`${d.font.size}px at 1440 (style: ${s.px}px)`);
  if (m && Math.abs(m.font.size - s.phonePx) > TOL.size) out.push(`${m.font.size}px at 390 (style: ${s.phonePx}px)`);
  if (d.font.weight !== s.weight && d.font.weight < 700) out.push(`weight ${d.font.weight} (style: ${s.weight}; bold = 700)`);
  if (!!d.font.caps !== !!s.caps) out.push(d.font.caps ? 'CAPITALS by CSS (the style has none; type the words in capitals instead)' : `typed case (the style is in capitals)`);
  if (d.lines > 1 && Math.abs(d.font.lineHeight - s.lineHeight * d.font.size) > TOL.lineHeight) out.push(`line height ${d.font.lineHeight}px (style: ${Math.round(s.lineHeight * d.font.size * 10) / 10}px)`);
  if (Math.abs((d.font.letterSpacing ?? 0) - s.letterSpacing * d.font.size) > TOL.letterSpacing) out.push(`letter spacing ${d.font.letterSpacing}px (style: ${Math.round(s.letterSpacing * d.font.size * 10) / 10}px)`);
  return `nearest ${k}: ${out.join(', ') || 'no difference'}`;
};

/**
 * THE DESIGN CHECK (pure): the measured design (design-grid-match.mjs measureElements at 1440 and 390) against the
 * scale. allowedKind(kind) = may the owner's CSS do it (knowledge/OWNER-PERMISSIONS.md). -> { faults, exceptions }
 */
export function typeScaleFaults(desk, phone, scale, { allowedKind = () => false } = {}) {
  const faults = []; const exceptions = [];
  const R = ROLES; const body = R.bodySize(desk.sections.flatMap((s) => s.els).filter((e) => e.kind === 'text'));
  const byK = new Map((phone?.sections ?? []).flatMap((s) => s.els).map((e) => [e.k, e]));
  const label = (e) => `"${String(e.text).slice(0, 40)}"`;
  desk.sections.forEach((sec, si) => {
    const at = `s${si + 1}`;
    for (const d of sec.els) {
      if (d.kind !== 'text' && d.kind !== 'button') continue;
      const m = byK.get(d.k) ?? null;
      const nat = String(d.native ?? '');
      if (/^css:/i.test(nat)) {
        const kind = nat.slice(4).trim();
        if (allowedKind(kind)) { exceptions.push(`${at} ${d.kind} ${label(d)}: owner-allowed CSS "${kind}" (knowledge/OWNER-PERMISSIONS.md)`); continue; }
        faults.push(`TYPE SCALE ${at} ${d.kind} ${label(d)}: marked css:${kind}, a kind knowledge/OWNER-PERMISSIONS.md does not allow`); continue;
      }
      if (d.kind === 'text') {
        if (nat === 'scale') {
          if (d.lines > 1 || (m && m.lines > 1)) { faults.push(`TYPE SCALE ${at} text ${label(d)}: Scale text is ONE line (${d.lines} at 1440, ${m?.lines ?? '?'} at 390)`); continue; }
          const ok = matchingStyles(d, m, scale, { sizeFree: true });
          if (ok.length) exceptions.push(`${at} text ${label(d)}: Scale text (${ok[0]} at ${d.font.size}px / ${m?.font.size ?? '?'}px)`);
          else { const [k, s] = nearest(d, scale); faults.push(`TYPE SCALE ${at} text ${label(d)}: Scale text keeps a style's font, weight and capitals; ${why(d, m, k, s)}`); }
          continue;
        }
        // STYLES BY ROLE (owner 8 Dec 2026, order b): a text must be its ROLE's style (label = Monospace, page heading =
        // H1, section heading = H2, card heading = H3, script line = H4, lead = P1, body = P2, note = P3)
        const role = R.textRole(d, { body, headingFamily: scale.styles.h3?.font ?? null }); const want = R.ROLE_STYLE[role];
        const fit = matchingStyles(d, m, scale);
        if (fit.includes(want) || (!scale.styles[want] && fit.length)) continue;
        if (fit.length) { faults.push(`TYPE SCALE ${at} text ${label(d)}: a ${ROLE_NAME[role]} is ${want} (styles by role); it is set as ${fit[0]}`); continue; }
        const [k, s] = scale.styles[want] ? [want, scale.styles[want]] : nearest(d, scale);
        faults.push(`TYPE SCALE ${at} text ${label(d)}: a ${ROLE_NAME[role]} must be ${want}, it is none of the site's 8 styles; ${why(d, m, k, s)}`);
        continue;
      }
      // BUTTONS: one of the 3 styles (font, size at both widths, fill / outline) in a colour the site's themes give
      const fits = Object.entries(scale.buttons).filter(([, b]) => fam(b.font) === d.font.family && Math.abs(d.font.size - b.px) <= TOL.size && (!m || Math.abs(m.font.size - b.phonePx) <= TOL.size) && !!d.font.caps === !!b.caps && (b.fill ? !!d.fill : !d.fill) && (b.fill || Math.abs((d.strokeW ?? 0) - (b.outline ?? 0)) <= 0.5));
      if (!fits.length) { faults.push(`TYPE SCALE ${at} button ${label(d)}: none of the site's 3 button styles (${d.font.family} ${d.font.size}px, ${d.fill ? `fill ${hex(d.fill)}` : 'no fill'}${d.strokeW ? `, ${d.strokeW}px frame` : ''}; styles: ${Object.entries(scale.buttons).map(([k, b]) => `${k} ${b.font} ${b.px}px ${b.fill ? 'fill' : 'no fill'}${b.outline ? ` ${b.outline}px frame` : ''}`).join(' | ')})`); continue; }
      const colourOk = (scale.buttonColours ?? []).some((c) => fits.some(([k]) => k === c.style) && (c.fill ? dist(d.fill, hexRgb(c.fill)) <= TOL.colour : !d.fill) && dist(d.color, hexRgb(c.text)) <= TOL.colour);
      if (!colourOk) faults.push(`TYPE SCALE ${at} button ${label(d)}: colours ${d.fill ? `fill ${hex(d.fill)} + ` : ''}text ${hex(d.color)} are not a button colour of any of the site's themes (${(scale.buttonColours ?? []).filter((c) => c.style === fits[0][0]).map((c) => `${c.theme}: ${c.fill ? `${c.fill} + ` : ''}${c.text}`).join(' | ') || 'none set'})`);
    }
  });
  return { faults, exceptions };
}

/** Measures a design file at 1440 and 390 and checks it (tab = a Playwright page). */
export async function checkDesignFile(tab, scale, file, { allowedKind } = {}) {
  const { measureFile } = await import('./design-grid-match.mjs');
  const m = await measureFile(tab, file, { widths: [1440, 390] });
  if (!allowedKind) { const { permittedKindsOf } = await import('../squarespace/owner-permissions.mjs'); allowedKind = (k) => permittedKindsOf(k).length > 0; }
  return typeScaleFaults(m[1440], m[390], scale, { allowedKind });
}

/** A SECTION COLOUR OUTSIDE THE PALETTE (owner, Phase 3 item 14, 10 Dec 2026: "the design step refuses a section colour
 *  outside the palette before approval"; a section colour is a colour THEME, and a theme uses only the site's 5
 *  palette colours): every section background of the measured design (1440) is one of site.json colours.palette
 *  (each channel within tol); a section with a photo as its background is not judged (pure). -> fault texts */
export function sectionPaletteFaults(m, palette, { tol = 12 } = {}) {
  const hexOf = (c) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16));
  const pal = Object.entries(palette ?? {}).filter(([, h]) => /^#[0-9a-f]{6}$/i.test(String(h)));
  if (!pal.length) return ['SECTION COLOUR: no colour plan (site.json colours.palette with the 5 site colours): write it first (knowledge/jobs/design.md step 2)'];
  const out = [];
  (m?.sections ?? []).forEach((s, i) => {
    if (!Array.isArray(s.bg) || (s.bg[3] ?? 1) < 0.5) return;
    if ((s.els ?? []).some((e) => e.kind === 'image' && e.w >= s.w * 0.9 && e.h >= s.h * 0.8)) return; // (a photo background)
    const near = pal.map(([n, h]) => ({ n, h, d: Math.max(...rgbOf(h).map((v, k) => Math.abs(v - s.bg[k]))) })).sort((a, b) => a.d - b.d)[0];
    if (near.d > tol) out.push(`SECTION COLOUR OUTSIDE THE PALETTE s${i + 1}: ${hexOf(s.bg)} is none of the site's ${pal.length} colours (nearest "${near.n}" ${String(near.h).toUpperCase()}, ${near.d} apart): use a palette colour (its colour theme) before the owner approves the design`);
  });
  return out;
}

export const scaleFile = (client) => path.join(ROOT, 'data', 'clients', client, 'design', 'type-scale.json');

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2);
  const withTab = async (fn) => { const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright-core'); const br = await chromium.launch({ channel: 'chrome', headless: true }); try { return await fn(await (await br.newContext()).newPage()); } finally { await br.close(); } };
  const report = (r) => { for (const e of r.exceptions) console.log(`EXCEPTION ${e}`); for (const f of r.faults) console.log(`- ${f}`); console.log(r.faults.length ? `TYPE SCALE CHECK FAILED: ${r.faults.length} item(s)` : `TYPE SCALE CHECK PASSED (${r.exceptions.length} listed exception(s))`); process.exitCode = r.faults.length ? 1 : 0; };
  if (cmd === 'set' && a) {
    const cdir = path.join(ROOT, 'data', 'clients', a);
    const f = JSON.parse(fs.readFileSync(path.join(cdir, 'foundation.json'), 'utf8'));
    let site = {}; try { site = JSON.parse(fs.readFileSync(path.join(cdir, 'design', 'layout', 'site.json'), 'utf8')); } catch { /* no colour plan yet */ }
    let overrides = {}; try { overrides = JSON.parse(fs.readFileSync(scaleFile(a), 'utf8')).overrides ?? {}; } catch { /* first time */ }
    const scale = { about: 'THE SITE TYPE SCALE (scripts/type-scale.mjs): the design may ONLY use these 8 text styles and 3 buttons; phone sizes = Squarespace\'s formula at 390 x 844. "overrides" (kept) = a style font set by an owner-allowed CSS part.', overrides, ...scaleFromFoundation(f, { palette: site.colours?.palette, themes: site.colours?.themes, overrides }) };
    fs.writeFileSync(scaleFile(a), `${JSON.stringify(scale, null, 2)}\n`);
    fs.mkdirSync(path.join(cdir, 'design', 'src'), { recursive: true });
    fs.writeFileSync(path.join(cdir, 'design', 'src', 'type-scale.css'), scaleCss(scale));
    for (const [k, s] of Object.entries(scale.styles)) console.log(`${k.padEnd(5)} ${s.font} ${s.weight}${s.caps ? ' CAPS' : ''}: ${s.px}px desktop, ${s.phonePx}px phone, line ${s.lineHeight}`);
    for (const [k, s] of Object.entries(scale.buttons)) console.log(`button ${k}: ${s.font} ${s.px}px, ${s.fill ? 'fill' : 'no fill'}${s.outline ? `, ${s.outline}px frame` : ''}`);
    console.log(`written: ${path.relative(ROOT, scaleFile(a))} + design/src/type-scale.css (${scale.buttonColours.length} button colour sets)`);
  } else if (cmd === 'check' && a && b) {
    const scale = JSON.parse(fs.readFileSync(scaleFile(a), 'utf8'));
    report(await withTab((t) => checkDesignFile(t, scale, path.join(ROOT, 'data', 'clients', a, 'design', `free-design-${b}.html`))));
  } else if (cmd === 'check-file' && a && b) {
    const scale = JSON.parse(fs.readFileSync(a, 'utf8'));
    report(await withTab((t) => checkDesignFile(t, scale, b)));
  } else { console.log('usage: node scripts/type-scale.mjs set <clientId> | check <clientId> <slug> | check-file <scale.json> <design.html>'); process.exitCode = 2; }
}
