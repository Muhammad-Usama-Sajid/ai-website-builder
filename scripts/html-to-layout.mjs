// HTML GRID DESIGN -> BLOCK LIST (owner, 5 Dec 2026, work order 4 step W4-B; knowledge/owner-rules/
// feedback-design-method-5dec.md: "the block list is made FROM the design by a script, never written by hand first").
// Reads a design made by eye on the real Squarespace grid: every block an element `.b` inside a section `.sec > .fe`,
// with its places as CSS variables --d / --m ("row1 / col1 / row2 / col2"; desktop lines 1-27, phone 1-11), --z, and its
// kind from its classes (t + one of h1 h2 h3 h4 p1 p2 p3 mono | img | shape | line | btn-b | a code block between the
// markers "code block: <name> (start)" / "(end)"). The browser gives what CSS decides (colours, radius, overlay,
// stroke), so the list gets exactly what the owner saw. Anything it does not know = a CONVERSION FAULT: the script
// stops and names it (work order 4: never simplify, ask the owner).
//   node scripts/html-to-layout.mjs <clientId> <design.html> <page> [--title "..."] [--write]
//     without --write: prints the list and the faults; --write: backs up and writes design/layout/<page>.json,
//     copies the pictures to design/img/<page>/ and adds them to site.json images, writes code parts to look/code/.
//   node scripts/html-to-layout.mjs <clientId> <design.html> <page> --compare
//     the design made from the list (design/free-design-<page>.html) against the html design at 1440 and 390: every
//     block's place, size and text colour; differences over the owner's tolerances (places 8px, sizes 16px) listed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readSite, designDir, layoutDir } from '../squarespace/layout-list.mjs';
import { pageDesignFile } from '../squarespace/design-file.mjs';
import { pillVariantsOf, filledVariantOf, DEFAULT_PILL } from '../squarespace/pill-variants.mjs';
import { validAnchor, renameAnchorLinks, sqspAnchorProblem } from '../squarespace/anchor-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const STYLES = ['h1', 'h2', 'h3', 'h4', 'p1', 'p2', 'p3', 'mono'];
/** Markup a text's words may NOT hold (pure regex): anything but em, strong, a, br and Squarespace's own palette colour
 *  span (a colour by its NAME, as the editor stores it: live read-back, 11 Dec 2026). */
export const OTHER_MARKUP = /<(?!\/?(em|strong|a|br)\b)(?!span class="sqsrte-text-color--(?:white|black|accent|lightAccent|darkAccent)">)[a-z]/i;

/** "row1 / col1 / row2 / col2" -> the list's [c1, c2, r1, r2] (pure). */
export function gridPlace(v) {
  const n = String(v ?? '').split('/').map((x) => parseInt(x, 10));
  if (n.length !== 4 || n.some((x) => !Number.isInteger(x))) return null;
  return [n[1], n[3], n[0], n[2]];
}
export const hexOf = (rgb) => {
  const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(String(rgb));
  if (!m) return null;
  return { hex: `#${[m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('').toUpperCase()}`, a: m[4] == null ? 1 : +m[4] };
};
const ROLE = (style) => (/^h\d$/.test(style) ? 'heading' : style === 'mono' ? 'label' : 'body');

/** Runs IN the design page: every section's blocks as the browser draws them at this width. */
export function readDesign() {
  const out = [];
  const v = (el, n) => el.style.getPropertyValue(n).trim();
  // THE DESIGN'S OWN COLOUR (root cause 9 Dec 2026, Stacy Services: the kit's berry script colour was copied into the
  // list as the text's own colour, so the built page kept berry on the dark green hero): colour and italic are read
  // with the site kit CSS (<style id="look-kit">) switched off; what only the kit gives is the kit's, not the list's
  const kit = document.getElementById('look-kit');
  const kitEm = /heading script words/.test(kit?.textContent ?? '');
  const own = (el) => { if (kit?.sheet) kit.sheet.disabled = true; const c = getComputedStyle(el); const r = { color: c.color, italic: c.fontStyle === 'italic' }; if (kit?.sheet) kit.sheet.disabled = false; return r; };
  for (const sec of document.querySelectorAll('section.sec')) {
    // the STARTER GRID PAGE (scripts/grid-design.mjs, W6 6 Dec 2026) is the site's real shell: its grid is deeper inside
    // owner 6 Dec 2026: a NATIVE LIST SECTION in the grid page = its list data as written for the block list
    // (data-list='{"layout":"simple","variant":"look/...css","items":[...]}'), passed on as it is
    if (sec.dataset.list) { out.push({ cls: sec.className, label: sec.getAttribute('aria-label'), theme: sec.getAttribute('data-section-theme'), listJson: sec.dataset.list, blocks: [] }); continue; }
    const fe = sec.querySelector(':scope > .fe') ?? sec.querySelector('.fluid-engine.fe'); if (!fe) continue;
    const bgp = sec.querySelector(':scope > .bgp img');
    const sbg = sec.querySelector('.section-background'); const simg = sbg?.querySelector('img'); const sov = sbg?.querySelector('.section-background-overlay');
    const gim = sbg ? getComputedStyle(sbg).backgroundImage : 'none';
    const s = { cls: sec.className, id: sec.id || null, label: sec.getAttribute('aria-label'), bg: getComputedStyle(sbg && sbg.closest('section') === sec ? sec : sec).backgroundColor,
      theme: sec.getAttribute('data-section-theme'), rd: +v(fe, '--rd'), rm: +v(fe, '--rm'), top: sec.getBoundingClientRect().top + scrollY,
      gradient: /linear-gradient/.test(gim) ? gim : null,
      // the general section looks (owner 6 Dec 2026; design-options.mjs): data, passed on as written
      divider: sec.dataset.divider ?? null, gradientOver: sec.dataset.gradient ?? null, keep: sec.dataset.keep ?? null,
      bgImg: bgp ? { src: bgp.getAttribute('src'), op: +getComputedStyle(bgp.parentElement, '::after').opacity, ov: getComputedStyle(bgp.parentElement, '::after').backgroundColor }
        : simg ? { src: simg.getAttribute('src'), op: sov ? +getComputedStyle(sov).opacity : 0, ov: sov ? getComputedStyle(sov).backgroundColor : null, fp: getComputedStyle(simg).objectPosition } : null, blocks: [] };
    for (const b of fe.querySelectorAll(':scope > .b')) {
      const cs = getComputedStyle(b); const r = b.getBoundingClientRect();
      const o = { cls: b.className, tag: b.tagName.toLowerCase(), d: v(b, '--d'), m: v(b, '--m'), z: v(b, '--z'), dv: b.dataset.dv ?? null, mv: b.dataset.mv ?? null, href: b.getAttribute('href'),
        design: b.dataset.design ?? null, mdesign: b.dataset.mdesign ?? null, carry: b.dataset.carry ?? null, pin: b.dataset.pin === 'true', lock: b.dataset.lock === 'true', sgradient: b.dataset.gradient ?? null, look: b.dataset.look ?? null, pill: b.dataset.pill ?? null,
        box: { x: Math.round(r.left), y: Math.round(r.top + scrollY - s.top), w: Math.round(r.width), h: Math.round(r.height) }, display: cs.display, aria: b.getAttribute('aria-label') };
      const html = b.innerHTML;
      // a code part with "vars" carries them in its start marker: code block: <name> {"n":"1"} (start) (work order 6)
      const code = /code block:\s*([\w-]+)\s*(\{[^}]*\})?\s*\(start\)\s*=+\s*-->([\s\S]*?)<!--\s*=+\s*code block:\s*\1\s*\(end\)/.exec(html);
      if (code) { o.kind = 'code'; o.part = code[1]; o.vars = code[2] ?? null; o.code = code[3].trim(); }
      else if (b.classList.contains('t')) {
        // the starter page: the words sit in the real text block markup (.sqs-html-content), Monospace as <pre><code>
        const box = b.querySelector('.sqs-html-content') ?? b;
        // SCALE TEXT (owner 8 Dec 2026, item 16): Squarespace's own container around the one line = "scale": true
        const scaled = box.querySelector(':scope > .sqsrte-scaled-text-container > .sqsrte-scaled-text');
        const kids = [...(scaled ?? box).children];
        o.kind = 'text'; o.kids = kids.length; o.scale = !!scaled;
        // ONE TEXT BLOCK WITH PARTS (look kit T3): each heading / paragraph / Monospace of the block, its tag, class,
        // words and colour
        o.kitEm = kitEm;
        if (kids.length > 1) o.parts = kids.map((x) => { const c = x.tagName === 'PRE' && x.firstElementChild?.tagName === 'CODE' ? x.firstElementChild : null; const ow = own(x); return { tag: x.tagName, cls: x.className, inline: !!x.style?.color, inner: (c ?? x).innerHTML, color: getComputedStyle(x).color, own: ow.color, italic: ow.italic, align: getComputedStyle(x).textAlign }; });
        const k = kids[0];
        if (k) {
          const kc = getComputedStyle(k);
          const code = k.tagName === 'PRE' && k.children.length === 1 && k.firstElementChild.tagName === 'CODE' ? k.firstElementChild : null;
          o.tagIn = k.tagName.toLowerCase(); o.inner = (code ?? k).innerHTML; o.inlineColor = !!k.style?.color || !!b.querySelector('.sqsrte-scaled-text-container')?.style?.color; o.kidCls = k.className; o.color = kc.color; o.align = kc.textAlign;
          { const ow = own(k); o.ownColor = ow.color; o.italic = ow.italic; }
          // a SCALE TEXT box carries the colour on Squarespace's container (its line takes the theme's heading colour):
          // the colour is the container's (root cause 9 Dec 2026: the pale 01/02/03 were built dark)
          const sbox = scaled?.parentElement;
          if (sbox?.style?.color) { o.color = getComputedStyle(sbox).color; o.ownColor = own(sbox).color; }
          // ONE REAL LIST (work order 6): <ul>/<ol> with <li><p> = the points of one text block ("items"); the style
          // and colour are the first point's paragraph's
          if (/^(UL|OL)$/.test(k.tagName)) {
            const ps = [...k.querySelectorAll(':scope > li')].map((li) => li.querySelector(':scope > p') ?? li);
            o.items = ps.map((p) => p.innerHTML.trim()); o.ordered = k.tagName === 'OL';
            // a step of numbered steps in a ROW keeps its own first number (owner 15 Dec 2026, E3)
            if (k.tagName === 'OL' && Number.parseInt(k.getAttribute('start'), 10) > 1) o.start = Number.parseInt(k.getAttribute('start'), 10);
            if (ps[0]) { const pc = getComputedStyle(ps[0]); o.kidCls = ps[0].className; o.color = pc.color; o.align = pc.textAlign; const ow = own(ps[0]); o.ownColor = ow.color; o.italic = ow.italic; }
          }
          // a CARD is the native text card only (Background on = .sqs-background-enabled): a label the site's kit draws as a
          // pill (the labels part: every Monospace in the page content) is NOT a card (8 Dec 2026, the full test's eyebrow
          // on the practice site was read as a brass card and refused)
          const native = !!b.querySelector('.sqs-background-enabled') || b.classList.contains('sqs-background-enabled');
          o.card = native && (kc.backgroundColor !== 'rgba(0, 0, 0, 0)' || !!o.pill) ? { /* (a NAMED pill variant: an OUTLINE pill is a see-through card) */ bg: kc.backgroundColor, radius: parseFloat(kc.borderTopLeftRadius) || 0, padX: parseFloat(kc.paddingLeft) || 0, color: kc.color } : null;
          o.blockW = r.width;
        }
      } else if (b.classList.contains('img')) {
        const im = b.querySelector('img'); const af = getComputedStyle(b, '::after');
        o.kind = 'image'; o.src = im?.getAttribute('src'); o.alt = im?.getAttribute('alt') || b.getAttribute('aria-label') || '';
        o.mask = b.getAttribute('data-mask'); o.corners = b.getAttribute('data-corners'); // (arch photos, owner 8 Dec 2026)
        o.bleed = b.getAttribute('data-bleed'); // (a photo to the page edge where the approved design shows it)
        o.fit = b.getAttribute('data-fit'); // (Fit = stretch off: a circle photo stays a circle, 11 Dec 2026)
        o.radius = parseFloat(cs.borderTopLeftRadius) || 0; o.radii = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((k) => parseFloat(cs[k]) || 0); o.fp = im ? getComputedStyle(im).objectPosition : null;
        o.ovBg = af.backgroundColor; o.ovImg = af.backgroundImage; o.ovOp = +af.opacity;
      } else if (b.classList.contains('shape')) {
        o.kind = 'shape'; o.fill = cs.backgroundColor; o.radius = parseFloat(cs.borderTopLeftRadius) || 0;
        // the section theme's own shape colour where this block stands (a shape whose fill follows the theme: live read-back)
        { const pr = document.createElement('div'); pr.style.background = 'var(--shape-block-background-color)'; b.appendChild(pr); o.themeFill = getComputedStyle(pr).backgroundColor; pr.remove(); }
        o.stroke = parseFloat(cs.borderTopWidth) ? { w: parseFloat(cs.borderTopWidth), color: cs.borderTopColor } : null;
        // THE NATIVE OUTLINE + STRETCH (owner method 4, 9 Dec 2026): data-shape / data-stretch; its look is on the inner box
        const ol = b.querySelector(':scope > .sh-outline');
        if (b.dataset.shape) { o.outline = b.dataset.shape; o.stretch = b.dataset.stretch === 'false' ? false : null; o.radius = 0;
          if (ol) { const oc = getComputedStyle(ol); o.fill = oc.backgroundColor; o.stroke = parseFloat(oc.borderTopWidth) ? { w: parseFloat(oc.borderTopWidth), color: oc.borderTopColor } : null; } }
      } else if (b.classList.contains('line')) {
        o.kind = 'line'; o.lineColor = getComputedStyle(b, '::before').backgroundColor;
      } else if (b.classList.contains('btn-b')) {
        const a = b.querySelector('a.btn');
        // the words as shown (W6, 6 Dec 2026: innerHTML gave "&amp;" and the design escaped it again: "&amp;amp;")
        o.kind = 'button'; o.btnCls = a?.className ?? ''; o.text = a?.textContent ?? ''; o.href = a?.getAttribute('href');
        // FIT / FILL (root cause 9 Dec 2026): data-fill / data-mfill of the grid page, else a button drawn >= 90% of its block
        o.fillData = b.dataset.fill ?? null; o.mfillData = b.dataset.mfill ?? null; o.btnRatio = a && r.width ? a.getBoundingClientRect().width / r.width : null;
        const bc = b.querySelector('.sqs-block-button-container'); // the starter page: Squarespace's own alignment class
        o.justify = bc && /--center/.test(bc.className) ? 'center' : bc && /--right/.test(bc.className) ? 'flex-end' : bc && /--left/.test(bc.className) ? 'flex-start' : cs.justifyContent;
      } else if (b.dataset.scheduling != null) {
        // the native SCHEDULING (Acuity) block (owner, Phase 1 item 2, 10 Dec 2026: a calendar picture, never code)
        o.kind = 'scheduling';
      } else if (b.dataset.embed != null) {
        // the native EMBED block (14 Dec 2026: a TikTok / Vimeo player; its link in data-embed, embed-value.mjs)
        o.kind = 'embed'; o.embed = b.dataset.embed;
      } else if (b.dataset.video != null || b.dataset.search != null || b.dataset.scroll != null) {
        // the blocks proven by practice saves (native survey 9 Dec 2026): their list fields ride in data-*
        o.kind = b.dataset.video != null ? 'video' : b.dataset.search != null ? 'search' : 'scrolling'; o.video = b.dataset.video ?? null; o.search = b.dataset.search ?? null; o.scroll = b.dataset.scroll ?? null;
      } else if (b.classList.contains('acc')) {
        // 6 Dec 2026: a NATIVE ACCORDION in the grid page = its items as written for the block list (data-acc JSON)
        o.kind = 'accordion'; o.acc = b.dataset.acc ?? '';
      } else if (b.classList.contains('form-b')) {
        // 8 Dec 2026 (owner item 19): a FORM in the grid page = the site form named in data-form (site.json forms)
        o.kind = 'form'; o.form = b.dataset.form ?? '';
      } else o.kind = 'unknown';
      s.blocks.push(o);
    }
    out.push(s);
  }
  return out;
}

/** Runs IN the design page: every button block's drawn width / its block's width, per section and block (the phone read). */
export function readButtonRatios() {
  // the same sections as readDesign (a list section = no blocks; a section without a grid is left out)
  return [...document.querySelectorAll('section.sec')].flatMap((sec) => { if (sec.dataset.list) return [[]]; const fe = sec.querySelector(':scope > .fe') ?? sec.querySelector('.fluid-engine.fe'); return fe ? [[...fe.querySelectorAll(':scope > .b')].map((b) => { const a = b.classList.contains('btn-b') ? b.querySelector('a.btn') : null; const w = b.getBoundingClientRect().width; return a && w ? a.getBoundingClientRect().width / w : null; })] : []; });
}
/** The phone read's button ratios onto the 1440 read (pure): mBtnRatio per button block. */
export function withPhoneButtons(read, ratios) {
  read.forEach((s, i) => { const r = ratios?.[i] ?? []; (s.blocks ?? []).forEach((b, k) => { if (b.kind === 'button' && typeof r[k] === 'number') b.mBtnRatio = r[k]; }); });
  return read;
}
/** A button's Fill from the grid page (pure): data-fill "true"/"false" wins, else drawn >= 90% of its block = Fill;
 *  null = not known (root cause 9 Dec 2026: the approved phone buttons are full width, the list could only say Fit). */
// A TEXT LINK (tertiary) is never Filled by its drawn width (19 Dec 2026, Brightleaf Contact phone: 2 of 3 card links
//  were drawn >= 90% of a narrow block, got Fill, lost the space under their words: LOOK style-mismatch); only data-fill.
export const fillOf = (data, ratio, style = null) => (data === 'true' ? true : data === 'false' ? false : style !== 'tertiary' && typeof ratio === 'number' && ratio >= 0.9 ? true : null);
/** A picture that site.json already has (the same file, relative to the design folder): its name, else null (pure). */
// WHERE A CODE PART OF THE GRID PAGE GOES (19 Dec 2026, Brightleaf Portfolio live-back): a SHARED part already named in
// site.json look.code (e.g. "gf-ornament-bar" = code-parts/ornament-bar.html, one file for every page) with the same
// text keeps its file and path (nothing written); else look/code/<name>.html (its folder made: a new site had none,
// and the write failed with ENOENT, so the list could not be made).
// A CODE PART'S TEXT COMES FROM THE GRID PAGE FILE, never from the browser after its script ran (19 Dec 2026, Brightleaf
// Portfolio: the ornament's script added class "gf-orn--js" + data-gf-on="1" in the browser; that copy, built, would
// stop its own script and leave the lines drawn at 0 width). Each code block of the read gets the file's text of its part.
export function codeFromSource(read, src) {
  const texts = {}; const re = /code block:\s*([\w-]+)\s*(\{[^}]*\})?\s*\(start\)\s*=+\s*-->([\s\S]*?)<!--\s*=+\s*code block:\s*\1\s*\(end\)/g;
  for (let m; (m = re.exec(String(src ?? ''))); ) texts[m[1]] ??= m[3].trim();
  for (const sec of read ?? []) for (const b of sec.blocks ?? []) if (b.kind === 'code' && texts[b.part] != null) b.code = texts[b.part];
  return read;
}
export function codePartTarget(dir, look, name, html) {
  const have = look?.code?.[name];
  if (have) {
    try { if (fs.readFileSync(path.join(dir, have), 'utf8').trim() === String(html).trim()) return { to: have, write: false }; } catch { /* missing: write it fresh */ }
  }
  return { to: `look/code/${name}.html`, write: true };
}
export const siteImageOf =(site, src) => Object.entries(site?.images ?? {}).find(([, im]) => String(im?.file ?? '').replace(/^\.\//, '') === String(src ?? '').replace(/^\.\//, ''))?.[0] ?? null;
/** "linear-gradient(160deg, rgb(22, 58, 60) 0%, rgb(14, 42, 59) 100%)" -> { angle, stops: ['#163A3C 0%', ...] } or null (pure). */
export function gradientOf(css) {
  const m = /^linear-gradient\((?:(-?[\d.]+)deg,\s*)?([\s\S]+)\)$/.exec(String(css ?? '').trim());
  if (!m) return null;
  const stops = [...m[2].matchAll(/rgba?\([^)]*\)\s*([\d.]+%)?/g)].map((x) => `${hexOf(x[0]).hex}${x[1] ? ` ${x[1]}` : ''}`);
  return stops.length >= 2 ? { angle: m[1] == null ? 180 : Math.round(+m[1]), stops } : null;
}
/** The local file of a grid page photo (pure): a relative src next to the grid page, or a file:/// address (a full-bleed
 * section photo of `grid-design.mjs start --from-design`; Northwind 2 Home 19 Dec 2026: the copy read "design\\file:\\D:..."). */
export const imageSourceFile = (gridFile, src) => (/^file:/i.test(String(src)) ? fileURLToPath(String(src)) : path.resolve(path.dirname(gridFile), String(src)));
/** The pictures' names in site.json: "<page>-<file name>" (pure). */
export const imageName = (page, src) => `${page}-${path.basename(String(src)).replace(/\.[a-z]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

/** A block's carried list fields (grid-design.mjs carryOf; pure): {} when none or not JSON. */
const carriedOf = (b) => { try { return b?.carry ? JSON.parse(b.carry) : {}; } catch { return {}; } };
/** Two #RRGGBB the same within 2 per channel (a drawn colour read back from the browser; pure). */
export const sameHex = (a, b) => { const p = (h) => (/^#[0-9a-f]{6}$/i.test(String(h ?? '')) ? [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16)) : null); const x = p(a); const y = p(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= 2); };
/** The block list from what the browser read (pure). site = site.json (colours, header). -> { list, faults, notes, images, codes }. */
export function toList(read, site, { page, title }) {
  const faults = []; const notes = []; const images = {}; const codes = {};
  // THE FOCAL POINT the design draws (object-position) of each picture this page names: site.json images.<n>.focal,
  // which the build sets natively (7 Dec 2026, Wellness Integrative: the hero photo was built on the middle 0.5,0.5)
  const focal = {}; const focalSeen = {}; const fpOf = (n, fp) => { const m = /^(-?[\d.]+)%\s+(-?[\d.]+)%$/.exec(String(fp ?? '').trim()); const v = m ? [+(m[1] / 100).toFixed(3), +(m[2] / 100).toFixed(3)] : [0.5, 0.5];
    // ONE picture = ONE library item = ONE focal point (7 Dec 2026: a phone-only copy of the hero photo moved the hero's
    // focal point and cut the face): two uses that want different crops need two files
    if (n in focalSeen && String(focalSeen[n]) !== String(v)) faults.push(`picture ${n}: used twice with different focal points (${focalSeen[n]} and ${v}); one picture has one focal point: use a copy of the file for the second use`);
    // (19 Dec 2026, Northwind About s7: a picture the page DRAWS at the centre, written out, clears an older focal point in
    // site.json; one with no drawn place keeps it, e.g. a point quick.mjs "faces" set)
    focalSeen[n] = v; if (!(v[0] === 0.5 && v[1] === 0.5)) { focal[n] = v; centred.delete(n); } else if (m && !(n in focal)) centred.add(n); };
  const centred = new Set();
  const plan = site.colours ?? {}; const pal = plan.palette ?? {};
  const nameOfHex = (hex) => Object.entries(pal).find(([, v]) => String(v).toUpperCase() === hex)?.[0] ?? null;
  const themeOfBg = (hex) => Object.entries(plan.themes ?? {}).find(([, t]) => String(pal[t.background]).toUpperCase() === hex)?.[0] ?? null;
  // links written as "#" in the html design: the page of the same name in the planned header (else a fault)
  const pages = (site.header?.items ?? []).flatMap((it) => (it.folder ? it.folder : [it])).map((it) => ({ key: plainOf(it.title), href: it.href }))
    .concat(site.header?.button ? [{ key: plainOf(site.header.button.text), href: site.header.button.href }] : []);
  const linkFor = (href, ...names) => {
    if (href && href !== '#') return href;
    for (const n of names) { const k = plainOf(n); const hit = k && pages.find((p) => p.key === k); if (hit) return hit.href; }
    return null;
  };
  const renamed = []; // [old id, new anchor, where] (anchor-rules.mjs)
  const sections = read.map((s, si) => {
    const where = `s${si + 1}`;
    if (s.listJson) { try { return { ...(s.theme ? { theme: s.theme } : {}), list: JSON.parse(s.listJson) }; } catch (e) { faults.push(`${where}: data-list is not JSON (${e.message})`); return { list: { layout: 'simple', items: [] } }; } }
    const bg = hexOf(s.bg)?.hex;
    // the starter page names its theme (data-section-theme); a free html design is read by its background colour
    const theme = s.theme && plan.themes?.[s.theme] ? s.theme : themeOfBg(bg);
    if (!theme) faults.push(`${where} (${s.label}): its background ${bg} is no colour theme of the site's plan (site.json colours.themes)`);
    const sec = { theme, rows: { d: s.rd, m: s.rm } };
    if (s.gradient) {
      const g = gradientOf(s.gradient);
      if (!g) faults.push(`${where}: a section gradient the list cannot hold (${s.gradient.slice(0, 80)})`);
      else { sec.background = { ...(sec.background ?? {}), gradient: g }; for (const st of g.stops) { const hx = st.split(' ')[0]; if (!nameOfHex(hx)) faults.push(`${where}: gradient colour ${hx} is not in the colour plan`); } }
    }
    // 15 Dec 2026 (TOOL FIX 08:52): an id Squarespace refuses as a section anchor ("cv": under 3 characters, HTTP 400
    // "Invalid customId") gets a valid name (squarespace/anchor-rules.mjs validAnchor: "cv" -> "cv-section"); the
    // page's links to it change with it (after the blocks are made, below)
    if (s.id) { const a = validAnchor(s.id); if (!a) faults.push(`${where}: the section id "${s.id}" gives no anchor (small letters, digits, -)`); else { sec.anchor = a; if (a !== s.id) renamed.push([s.id, a, where]); } }
    if (s.bgImg) {
      const n = siteImageOf(site, s.bgImg.src) ?? imageName(page, s.bgImg.src); if (!siteImageOf(site, s.bgImg.src)) images[n] = s.bgImg.src;
      sec.background = { ...(sec.background ?? {}), img: n, overlay: Math.round(s.bgImg.op * 100) }; if (images[n]) fpOf(n, s.bgImg.fp);
      const ov = hexOf(s.bgImg.ov)?.hex;
      if (ov && ov !== String(pal[plan.photoOverlay]).toUpperCase()) notes.push(`${where}: background overlay colour ${ov} (the section overlay uses the theme's overlay colour; plan photoOverlay ${pal[plan.photoOverlay]})`);
    }
    const roleHex = (style) => String(pal[plan.themes?.[theme]?.[ROLE(style)]] ?? '').toUpperCase();
    sec.blocks = s.blocks.map((b, bi) => {
      const key = `b${bi + 1}`; const at = `${where} ${key}`;
      const d = gridPlace(b.d); const m = gridPlace(b.m);
      if (!d || !m) { faults.push(`${at}: no --d / --m grid place`); return null; }
      const z = b.z ? Math.round(+b.z * 6) : undefined;
      const vis = { ...(/(^|\s)mh(\s|$)/.test(b.cls) ? { mvis: false } : {}), ...(/(^|\s)dh(\s|$)/.test(b.cls) ? { dvis: false } : {}), ...(b.pin ? { pin: true } : {}), ...(b.lock ? { lock: true } : {}) };
      const base = { key, d, m, ...(z != null && z !== 30 ? { z } : {}), ...vis,
        ...(b.dv === 'c' ? { dva: 'center' } : b.dv === 'b' ? { dva: 'bottom' } : b.dv === 't' ? { dva: 'top' } : {}), ...(b.mv === 'c' ? { va: 'center' } : b.mv === 'b' ? { va: 'bottom' } : b.mv === 't' ? { va: 'top' } : {}) };
      if (b.kind === 'code') {
        // with vars the part file is a TEMPLATE ({{n}}): it stays as it is, the block keeps its vars
        if (b.vars) {
          let vars = null; try { vars = JSON.parse(b.vars); } catch { faults.push(`${at}: the code block's vars ${b.vars} are not JSON`); }
          // a PHOTO part (arch photos, owner 8 Dec 2026) carries its picture's name in the marker ("img"); the picture is the
          // part's <img> (a new one is recorded as for an image block)
          let img = null; if (vars?.img) { img = vars.img; delete vars.img; const src = /<img\b[^>]*\bsrc="([^"]+)"/i.exec(b.code)?.[1]; if (!site.images?.[img] && src) images[img] = src; }
          return { ...base, type: 'code', part: b.part, ...(img ? { img } : {}), ...(vars ? { vars } : {}) };
        }
        codes[b.part] = b.code; return { ...base, type: 'code', part: b.part };
      }
      if (b.kind === 'scheduling') return { ...base, type: 'scheduling' };
      if (b.kind === 'video') return { ...base, type: 'video', url: b.video };
      if (b.kind === 'embed') return { ...base, type: 'embed', url: b.embed };
      if (b.kind === 'search') return { ...base, type: 'search', ...(b.search === 'light' ? { theme: 'light' } : {}) };
      if (b.kind === 'scrolling') { try { const s = JSON.parse(b.scroll); return { ...base, type: 'scrolling', words: s.words ?? [], ...(s.style ? { style: s.style } : {}), ...(s.direction ? { direction: s.direction } : {}) }; } catch (e) { faults.push(`${at}: data-scroll is not JSON (${e.message})`); return null; } }
      if (b.kind === 'accordion') { try { const a = JSON.parse(b.acc); return { ...base, type: 'accordion', items: a.items ?? [], ...(a.multiple ? { multiple: true } : {}), ...(a.firstOpen ? { firstOpen: true } : {}), ...(a.titleStyle ? { titleStyle: a.titleStyle } : {}) }; } catch (e) { faults.push(`${at}: data-acc is not JSON (${e.message})`); return null; } }
      if (b.kind === 'form') {
        if (!site.forms?.[b.form]?.id) { faults.push(`${at}: form "${b.form}" is not in site.json forms (a form WITH storage; layout-shell.mjs --seed-form)`); return null; }
        // (19 Dec 2026, samleedesign Contact: the design's submit is a filled Emerald button the site's 3 native button styles
        // do not have: its look rides in data-look as a button's does; the build writes it in the page's button look part)
        const fm = { ...base, type: 'form', form: b.form };
        if (b.look) { try { fm.look = JSON.parse(b.look); } catch { faults.push(`${at}: the form's data-look is not JSON (${b.look})`); } }
        return fm;
      }
      if (b.kind === 'text') {
        const fixLinks = (w) => w.replace(/<a\b[^>]*href="#"[^>]*>([\s\S]*?)<\/a>/gi, (all, inner) => { const h = linkFor('#', inner); return h ? `<a href="${h}">${inner}</a>` : all; });
        // COLOURS BY NAME (work order 6): one of the site's 5 colours is written by its NAME (stored as Squarespace's own
        // palette class, no style); any other colour stays #rrggbb (the list check wants the owner's OK for it)
        const colourName = (col, where) => { const slot = Object.entries(site.__slots ?? {}).find(([, h]) => String(h).toUpperCase() === col)?.[0]; if (!slot && !nameOfHex(col)) faults.push(`${where}: text colour ${col} is not in the colour plan`); return slot ?? col; };
        if (b.kids > 1) {
          // ONE TEXT BLOCK WITH PARTS (look kit T3 / T4, owner 8 Dec 2026): headings, paragraphs and Monospace one after
          // the other; each part's style from its own element (h1-h4, p.sqsrte-large = p1, p = p2, p.sqsrte-small = p3,
          // pre = mono), its own colour
          const ps = b.parts ?? [];
          if (b.scale || b.card || !ps.length || ps.some((p) => !/^(H[1-4]|P|PRE)$/.test(p.tag))) { faults.push(`${at}: a text block holds ${b.kids} parts (headings / paragraphs / Monospace one after the other are "parts"; no list, card or Scale text with them)`); return null; }
          const parts = [];
          for (const [i, p] of ps.entries()) {
            const style = p.tag === 'PRE' ? 'mono' : /^H/.test(p.tag) ? p.tag.toLowerCase() : /\bsqsrte-large\b/.test(p.cls) ? 'p1' : /\bsqsrte-small\b/.test(p.cls) ? 'p3' : 'p2';
            const words = String(p.inner ?? '').trim();
            if (OTHER_MARKUP.test(words)) { faults.push(`${at} part ${i + 1}: the words hold other markup than em, strong, a, br`); return null; }
            // (an italic heading part = native <em>, unless this site's heading <em> is the script font: 14 Dec 2026)
            const part = { style, words: fixLinks(p.italic && (!/^H/.test(p.tag) || !b.kitEm) && !/<em\b/i.test(words) ? `<em>${words}</em>` : words) };
            if (p.italic && /^H/.test(p.tag) && b.kitEm) faults.push(`${at} part ${i + 1}: an ITALIC heading; on this site an italic word in a heading is the script font (kit "heading script words"): use a paragraph style for an italic line`);
            const col = hexOf(style === 'mono' ? p.color : (p.own ?? p.color))?.hex; if (col && style !== 'mono' && col !== roleHex(style) && !(carriedOf(b).noColor && !p.inline)) part.color = colourName(col, `${at} part ${i + 1}`);
            parts.push(part);
          }
          const t = { ...base, type: 'text', style: parts[0].style, parts };
          if (ps[0].align === 'center' || b.cls.split(/\s+/).includes('ac')) t.align = 'center'; else if (ps[0].align === 'right') t.align = 'right';
          return t;
        }
        if (b.kids !== 1) { faults.push(`${at}: a text block holds ${b.kids} parts (one style per block)`); return null; }
        const cls = [...b.cls.split(/\s+/), ...String(b.kidCls ?? '').split(/\s+/)]; // the style class may sit on the inner element
        let style = STYLES.find((x) => cls.includes(x));
        let words = String(b.inner ?? '').trim();
        if (!style && cls.includes('num')) {
          // a STEP NUMBER (root cause 9 Dec 2026, Stacy Services: <em> made 01/02/03 the script font through the kit's heading
          // script words): Heading 2, in italics only when the design draws it italic AND italics are not the script font
          style = 'h2'; const it = b.italic === true && !b.kitEm; if (it) words = `<em>${words}</em>`;
          notes.push(`${at}: a step number in the heading font = Heading 2${it ? ' in italics' : ''} (the html's "num" size is Heading 2's)`);
        } else if (b.italic === true && style && !/<em\b/i.test(words)) {
          // ITALIC AS DRAWN (root cause 9 Dec 2026, the "Compassionate..." line): a paragraph drawn italic = its words in <em>;
          // a heading cannot be italic on a site whose heading <em> is the script font
          // (an italic heading is native <em> too, unless this site's heading <em> is the script font: 14 Dec 2026)
          if (/^p[123]$/.test(style) || (/^h[1-4]$/.test(style) && !b.kitEm)) words = `<em>${words}</em>`;
          else if (/^h[1-4]$/.test(style) && b.kitEm) faults.push(`${at}: an ITALIC ${style.toUpperCase()}; on this site an italic word in a heading is the script font (kit "heading script words"): use a paragraph style for an italic line`);
        }
        if (!style) { faults.push(`${at}: text style not one of ${STYLES.join(' ')} (${b.cls})`); return null; }
        let t;
        if (Array.isArray(b.items)) {
          // ONE REAL LIST: its points (only em, strong, a, br inside a point)
          if (b.items.some((w) => OTHER_MARKUP.test(w))) { faults.push(`${at}: a list point holds other markup than em, strong, a, br`); return null; }
          t = { ...base, type: 'text', style, items: b.items.map(fixLinks), ...(b.ordered ? { ordered: true } : {}), ...(b.ordered && b.start > 1 ? { start: b.start } : {}) };
        } else {
          if (OTHER_MARKUP.test(words)) { faults.push(`${at}: the words hold other markup than em, strong, a, br`); return null; }
          t = { ...base, type: 'text', style, words: fixLinks(words), ...(b.scale ? { scale: true } : {}) };
        }
        if (b.align === 'center' || cls.includes('ac')) t.align = 'center';
        else if (b.align === 'right') t.align = 'right';
        const col = hexOf(b.card ? b.card.color : style === 'mono' ? b.color : (b.ownColor ?? b.color))?.hex;
        // a PILL (owner W4B-1): Monospace in a card takes the plan's pill colours through the look kit part; no own colour.
        // PILL VARIANTS BY NAME (15 Dec 2026, squarespace/pill-variants.mjs): colours.pill = the default pill, its
        // "variants" = more looks (a second fill, an OUTLINE frame); the drawing names one with data-pill="<name>", or a
        // filled card in a variant's colours is that variant
        const variants = pillVariantsOf(site); let pillName = null;
        if (b.pill && !(b.card && style === 'mono')) faults.push(`${at}: data-pill="${b.pill}" is on a block that is no Monospace text card (a pill = Monospace in a text block with Background on)`);
        if (b.card && style === 'mono') {
          const fillHex = hexOf(b.card.bg)?.hex ?? null;
          const say = (n, v) => `${n} = ${v.text} on ${v.kind === 'fill' ? v.fill : `a ${v.outline} frame`}`;
          if (b.pill && b.pill !== DEFAULT_PILL) {
            const v = variants[b.pill];
            if (!v) faults.push(`${at}: pill variant "${b.pill}" (data-pill) is not in site.json colours.pill.variants (${Object.keys(variants).join(', ') || 'none'})`);
            else if (col !== v.hex.text || (v.kind === 'fill' && fillHex !== v.hex.fill)) faults.push(`${at}: a "${b.pill}" pill ${col} on ${fillHex ?? 'no fill'} is not that variant (${say(b.pill, v)})`);
            else pillName = b.pill;
          } else {
            const n = filledVariantOf(site, { text: col, fill: fillHex });
            const more = Object.entries(variants).filter(([k]) => k !== DEFAULT_PILL).map(([k, v]) => say(k, v));
            if (!n) faults.push(`${at}: a pill ${col} on ${fillHex} is not the colour plan's pill (${plan.pill?.text ?? '?'} on ${plan.pill?.fill ?? '?'}${more.length ? `; variants: ${more.join(', ')}` : ''})`);
            else if (n !== DEFAULT_PILL) pillName = n;
          }
        // a read-back text with no colour of its own (carried noColor) keeps none unless a colour was drawn on it: the site's
        // own style colour may differ from the colour plan's (live read-back, 11 Dec 2026)
        } else if (col && col !== roleHex(style) && !(carriedOf(b).noColor && !b.inlineColor)) {
          // COLOURS BY NAME (work order 6): one of the site's 5 colours is written by its NAME (stored as Squarespace's own
          // palette class, no style); any other colour stays #rrggbb (the list check wants the owner's OK for it)
          const slot = Object.entries(site.__slots ?? {}).find(([, h]) => String(h).toUpperCase() === col)?.[0];
          t.color = slot ?? col; if (!slot && !nameOfHex(col)) faults.push(`${at}: text colour ${col} is not in the colour plan`);
        }
        if (pillName) t.pill = pillName;
        if (b.card) {
          // (an OUTLINE variant's card: the frame colour, so the editor shows a pill; its page CSS makes it see-through)
          const fill = pillName && variants[pillName]?.kind === 'outline' ? variants[pillName].hex.outline : hexOf(b.card.bg)?.hex;
          // A NAMED PILL VARIANT's card pads NOTHING (15 Dec 2026, Northwind exploration-in-action): its words' padding is the
          // variant CSS on the pill itself (padX measured here); the old card padding of padX again set the pill 14px into
          // its block (a double padding the design does not have) and wrapped short tags in their blocks
          const padPct = pillName ? 0 : Math.max(1, Math.round((b.card.padX / Math.max(1, b.blockW)) * 100));
          t.card = { fill, radius: Math.round(b.card.radius), pad: { d: padPct, m: padPct } };
          // a CARRIED card (live read-back): as written, while the drawing shows the same colour, corners and padding
          const cc = carriedOf(b).card;
          if (cc && sameHex(fill, /^#/.test(String(cc.fill)) ? cc.fill : site.__slots?.[cc.fill] ?? pal[cc.fill]) && Math.abs((cc.radius ?? 0) - t.card.radius) <= 1 && Math.abs((cc.pad?.d ?? 6) - t.card.pad.d) <= 1) t.card = cc;
          else if (!nameOfHex(fill)) faults.push(`${at}: pill / card colour ${fill} is not in the colour plan`);
          notes.push(`${at}: a pill (text card ${fill}) - the card fills its text block; the html pill hugs its words`);
        }
        return t;
      }
      if (b.kind === 'image') {
        const known = siteImageOf(site, b.src); const n = known ?? imageName(page, b.src); if (!known) { images[n] = b.src; fpOf(n, b.fp); }
        const im = { ...base, type: 'image', img: n, alt: b.alt ?? '', ...(b.fit === 'fit' ? { fit: 'fit' } : {}), ...(b.bleed ? { bleed: String(b.bleed).split(',').filter((k) => k === 'd' || k === 'm') } : {}) };
        // the photo's shape (arch photos, owner 8 Dec 2026): its corners or native mask ride in the drawing's data-*
        if (b.corners) { try { im.corners = JSON.parse(b.corners); } catch { faults.push(`${at}: the photo's data-corners is not JSON (${b.corners})`); } }
        else if (b.mask) im.mask = b.mask;
        // the image block's own corner radius: each corner its own when they differ (owner 8 Dec 2026, native per corner)
        else if (Array.isArray(b.radii) && b.radii.some((v) => Math.round(v) !== Math.round(b.radii[0]))) im.radius = b.radii.map((v) => Math.round(v));
        else if (b.radius) im.radius = Math.round(b.radius);
        const href = b.tag === 'a' ? linkFor(b.href, b.aria) : null;
        if (b.tag === 'a') { if (href) im.href = href; else faults.push(`${at}: the photo links to "${b.href}" and no page of the planned header has the name "${b.aria}"`); }
        if (b.ovImg && b.ovImg !== 'none') {
          const c = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/.exec(b.ovImg); const hex = c ? hexOf(`rgb(${c[1]},${c[2]},${c[3]})`).hex : null;
          im.gradient = 'card'; if (hex) im.overlayColor = hex;
          notes.push(`${at}: card-photo gradient (look kit 17) in ${hex}`);
        } else if (b.ovOp > 0) {
          im.overlay = Math.round(b.ovOp * 100);
          const hex = hexOf(b.ovBg)?.hex; if (hex && hex !== '#000000') im.overlayColor = hex;
        }
        if (im.overlayColor && !nameOfHex(im.overlayColor)) faults.push(`${at}: overlay colour ${im.overlayColor} is not in the colour plan`);
        return im;
      }
      if (b.kind === 'shape') {
        const f = hexOf(b.fill); const sh = { ...base, type: 'shape', fill: !f || f.a === 0 ? 'none' : f.hex };
        if (f && f.a > 0 && f.a < 1) sh.fillAlpha = Math.round(f.a * 100) / 100; // a see-through card (15 Dec 2026)
        if (b.radius) sh.radius = Math.round(b.radius);
        if (b.outline) sh.outline = b.outline; if (b.stretch === false) sh.stretch = false;
        if (b.stroke) { const c = hexOf(b.stroke.color); sh.stroke = { color: c.hex, alpha: Math.round(c.a * 100) / 100, w: Math.round(b.stroke.w) }; }
        // CARRIED COLOUR NAMES (live read-back): a site colour by its name / the theme's own shape colour, while the drawing
        // still shows that colour (grid-design.mjs carryOf); a colour changed in the grid page = the drawn #hex
        const cy = carriedOf(b); const named = {};
        if (cy.fill === 'theme' ? sameHex(sh.fill, hexOf(b.themeFill)?.hex) : cy.fill && sameHex(sh.fill, site.__slots?.[cy.fill])) { sh.fill = cy.fill; named.fill = true; }
        if (typeof cy.stretch === 'boolean' && sh.stretch == null) sh.stretch = cy.stretch; // (a rectangle's Stretch: not drawn)
        if (cy.stroke && sh.stroke && sh.stroke.w === cy.stroke.w && sameHex(sh.stroke.color, site.__slots?.[cy.stroke.color]) && Math.abs((cy.stroke.alpha ?? 1) - sh.stroke.alpha) <= 0.01) { sh.stroke = cy.stroke; named.stroke = true; }
        if (sh.fill !== 'none' && !named.fill && !nameOfHex(sh.fill)) faults.push(`${at}: shape colour ${sh.fill} is not in the colour plan`);
        if (sh.stroke && !named.stroke && !nameOfHex(sh.stroke.color)) faults.push(`${at}: shape line colour ${sh.stroke.color} is not in the colour plan`);
        return sh;
      }
      if (b.kind === 'line') {
        const c = hexOf(b.lineColor);
        const want = String(pal[plan.themes?.[theme]?.line] ?? '').toUpperCase();
        if (c && (c.hex !== want || c.a < 1)) notes.push(`${at}: the html line is ${c.hex}${c.a < 1 ? ` at ${Math.round(c.a * 100)}%` : ''}; a native line takes the theme's line colour ${want}`);
        return { ...base, type: 'line' };
      }
      if (b.kind === 'button') {
        const cls = b.btnCls.split(/\s+/);
        const style = cls.includes('pri') ? 'primary' : cls.includes('out') ? 'secondary' : cls.includes('ter') ? 'tertiary' : null;
        if (!style) { faults.push(`${at}: button kind unknown (${b.btnCls})`); return null; }
        if (cls.includes('sm')) faults.push(`${at}: a SMALL button (the site has one button size; owner W4A-5: no second size)`);
        const text = String(b.text).replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
        const href = linkFor(b.href, text) ?? b.href;
        const bt = { ...base, type: 'button', text, href, style };
        // an extra look (order e: section CSS, owner-allowed kind "button look")
        if (b.look) { try { bt.look = JSON.parse(b.look); } catch { faults.push(`${at}: the button's data-look is not JSON (${b.look})`); } }
        if (b.justify === 'center') bt.align = 'center'; else if (b.justify === 'flex-end') bt.align = 'right'; else if (b.justify === 'flex-start') bt.align = 'left'; // 6 Dec 2026: a text link set left beside a right-set button sat 269px away live (the copied sample's own alignment)
        const fill = fillOf(b.fillData, b.btnRatio, style); if (fill != null) bt.fill = fill;
        const mfill = fillOf(b.mfillData, b.mBtnRatio, style); if (mfill != null && mfill !== (bt.fill ?? false)) bt.mfill = mfill;
        if (href === '#') notes.push(`${at}: the button "${text}" links to "#" in the html design (set its page)`);
        return bt;
      }
      faults.push(`${at}: block kind unknown (${b.cls})`);
      return null;
    }).filter(Boolean);
    // the general Design options and looks (owner 6 Dec 2026; design-options.mjs), as the grid page writes them:
    // block data-design / data-mdesign / data-gradient (a gradient card = a shape with no fill), section data-divider /
    // data-gradient (a gradient OVER the section photo)
    const json = (t, what) => { try { return JSON.parse(t); } catch (e) { faults.push(`${where}: ${what} is not JSON (${e.message})`); return undefined; } };
    for (const nb of sec.blocks) {
      const b = s.blocks[Number(String(nb.key).slice(1)) - 1]; if (!b) continue;
      if (b.design) nb.design = json(b.design, `${nb.key} data-design`);
      if (b.mdesign) nb.mdesign = json(b.mdesign, `${nb.key} data-mdesign`);
      if (b.sgradient && nb.type === 'shape') { nb.gradient = json(b.sgradient, `${nb.key} data-gradient`); nb.fill = 'none'; }
      // the live read-back's keep (stored settings the list has no field for) and a text's stored html (layout-list.mjs
      // textHtml uses it only while it says the same as the words)
      const cy = carriedOf(b);
      if (cy.keep) nb.keep = cy.keep;
      if (typeof cy.stored === 'string' && nb.type === 'text') nb.stored = cy.stored;
    }
    if (s.keep) sec.keep = json(s.keep, 'data-keep');
    if (s.divider) sec.divider = json(s.divider, 'data-divider');
    if (s.gradientOver) sec.background = { ...(sec.background ?? {}), gradient: json(s.gradientOver, 'data-gradient') };
    return sec;
  });
  for (const [from, to, where] of renamed) {
    const n = renameAnchorLinks(sections, from, to);
    notes.push(`${where}: the anchor "${from}" is renamed "${to}" (Squarespace refuses "${from}": ${sqspAnchorProblem(from) ? 'under 3 characters or a bad character' : 'not small letters, digits, -'}); ${n} link(s) on this page changed with it; links from OTHER pages to "#${from}" get the same name when their page is converted; rename the id in the grid page to keep it`);
  }
  return { list: { about: `Made FROM the html grid design by scripts/html-to-layout.mjs (work order 4 W4-B), ${new Date().toISOString().slice(0, 10)}.`, page, title, sections }, faults, notes, images, codes, focal, centred: [...centred] };
}
function plainOf(h) { return String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/[^a-z0-9&]+/gi, ' ').trim().toLowerCase().replace(/\band\b/g, '&').replace(/\s+/g, ' '); }

async function withTab(fn, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555') {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  try { return await fn(tab); } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
}
async function load(tab, file, w) {
  await tab.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
  await tab.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 120000 });
  await tab.evaluate(async () => { await document.fonts.ready; for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); });
}

/** Runs IN the design made from the list: each list block's box, by its data-layout-at key. */
function readMade() {
  const out = {};
  for (const sec of document.querySelectorAll('main section[data-section-id]')) {
    const top = sec.getBoundingClientRect().top + scrollY;
    for (const fe of sec.querySelectorAll('.fe-block[data-layout-at]')) {
      const r = fe.getBoundingClientRect(); const t = fe.querySelector('.sqs-html-content > *');
      out[fe.getAttribute('data-layout-at')] = { x: Math.round(r.left), y: Math.round(r.top + scrollY - top), w: Math.round(r.width), h: Math.round(r.height), color: t ? getComputedStyle(t.querySelector('span[style*="color"]') ?? t).color : null, shown: getComputedStyle(fe).display !== 'none' };
    }
  }
  return out;
}

/** The side-by-side page: the html design (left) and the design made from the list (right), same scale (pure). */
export function sideBySideHtml(left, right, w) {
  const col = w < 768 ? `${w}px` : '50%';
  return `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff;font:600 15px system-ui,sans-serif">
<div style="display:flex;gap:20px;align-items:flex-start;padding:10px">
<figure style="margin:0;width:${col}"><figcaption style="padding:6px 0">The html design (${w}px)</figcaption><img src="${left}" style="width:100%;display:block;border:1px solid #ccc"></figure>
<figure style="margin:0;width:${col}"><figcaption style="padding:6px 0">The design made from its block list (${w}px)</figcaption><img src="${right}" style="width:100%;display:block;border:1px solid #ccc"></figure>
</div></body>`;
}

/** The differences of the made design from the html design at one width (pure). Tolerances: owner (CHECKS.md). */
export function differences(read, made, w, { place = 8, size = 16 } = {}) {
  const out = [];
  read.forEach((s, si) => s.blocks.forEach((b, bi) => {
    const at = `s${si + 1} b${bi + 1}`; const m = made[at];
    if (!m) { out.push(`${w}px ${at} (${b.kind}): not in the design made from the list`); return; }
    if (!m.shown || b.display === 'none') return;
    const dx = m.x - b.box.x; const dy = m.y - b.box.y; const dw = m.w - b.box.w; const dh = m.h - b.box.h;
    if (Math.abs(dx) > place || Math.abs(dy) > place) out.push(`${w}px ${at} (${b.kind}): place off by x ${dx}px, y ${dy}px`);
    if (Math.abs(dw) > size || Math.abs(dh) > size) out.push(`${w}px ${at} (${b.kind}): size off by width ${dw}px, height ${dh}px`);
    if (b.kind === 'text' && m.color && b.color && hexOf(m.color)?.hex !== hexOf(b.card ? b.card.color : b.color)?.hex) out.push(`${w}px ${at} (text): colour ${hexOf(m.color)?.hex} vs ${hexOf(b.color)?.hex}`);
  }));
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const [client, htmlFile, page] = args.filter((a) => !a.startsWith('--') && !['--title', '--test'].includes(args[args.indexOf(a) - 1]));
  if (!client || !htmlFile || !page) { console.log('usage: node scripts/html-to-layout.mjs <clientId> <design.html> <page> [--title "..."] [--write [--test <record>] | --compare]'); process.exit(2); }
  const title = args.includes('--title') ? args[args.indexOf('--title') + 1] : page;
  // an open question for the owner on this page = nothing is converted (work order 6: a real stop)
  { const { assertNoOpenQuestion } = await import('../squarespace/stop-tell.mjs'); try { assertNoOpenQuestion(client, page); } catch (e) { console.log(e.message); process.exit(1); } }
  const site = readSite(client); const file = path.resolve(htmlFile);
  if (args.includes('--compare')) {
    const made = pageDesignFile(designDir(client), page);
    const all = []; const pics = [];
    await withTab(async (tab) => {
      for (const w of [1440, 390]) {
        const dev = w < 768 ? 'phone' : 'desktop';
        const shot = (n) => path.join(designDir(client), `side-by-side-${page}-${dev}-${n}.png`);
        await load(tab, file, w); const read = await tab.evaluate(readDesign);
        await tab.screenshot({ path: shot('html'), fullPage: true });
        await load(tab, made, w); const m = await tab.evaluate(readMade);
        await tab.screenshot({ path: shot('list'), fullPage: true });
        all.push(...differences(read, m, w));
        // the owner's eye check (W4B-2, 5 Dec 2026): the html design and the design made from its list side by side
        const out = path.join(designDir(client), `side-by-side-${page}-${dev}.jpg`); const page2 = `${out}.html`;
        fs.writeFileSync(page2, sideBySideHtml(path.basename(shot('html')), path.basename(shot('list')), w));
        await tab.setViewportSize({ width: w < 768 ? 2 * w + 60 : 1500, height: 900 });
        await tab.goto(pathToFileURL(page2).href, { waitUntil: 'load' });
        await tab.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 72 });
        for (const f of [page2, shot('html'), shot('list')]) fs.rmSync(f, { force: true });
        pics.push(out);
      }
    });
    for (const p of pics) console.log(`picture: ${path.relative(ROOT, p)}`);
    const out = path.join(designDir(client), `compare-${page}-to-html.txt`);
    fs.writeFileSync(out, `${all.join('\n')}\n`);
    console.log(`${all.length} difference(s) over the tolerances (places 8px, sizes 16px, text colour exact): ${path.relative(ROOT, out)}`);
    for (const d of all.slice(0, 60)) console.log(`  ${d}`);
    process.exit(0);
  }
  const read = codeFromSource(await withTab(async (tab) => { await load(tab, file, 1440); const r1 = await tab.evaluate(readDesign); await load(tab, file, 390); return withPhoneButtons(r1, await tab.evaluate(readButtonRatios)); }), fs.readFileSync(file, 'utf8'));
  const r = toList(read, site, { page, title });
  for (const n of r.notes) console.log(`  NOTE ${n}`);
  for (const f of r.faults) console.log(`  CONVERSION FAULT ${f}`);
  console.log(`${r.list.sections.length} sections, ${r.list.sections.reduce((n, s) => n + (s.blocks?.length ?? s.list?.items?.length ?? 0), 0)} blocks, ${Object.keys(r.images).length} pictures, ${Object.keys(r.codes).length} code part(s); ${r.faults.length} conversion fault(s)`);
  // A REAL STOP (work order 6): the question goes on the card; the next steps of this page refuse until he answers
  if (r.faults.length && args.includes('--write')) { const { askOwner } = await import('../squarespace/stop-tell.mjs'); askOwner(client, page, `the converter cannot convert ${r.faults.length} part(s) of the grid page: ${r.faults.slice(0, 3).join(' | ')}. Change the design, or fix the converter for everyone?`); }
  if (r.faults.length) { console.log('NOT WRITTEN: a part cannot be converted as it is - ask the owner (work order 4: never simplify)'); process.exit(1); }
  if (!args.includes('--write')) { console.log(JSON.stringify(r.list).slice(0, 400)); process.exit(0); }
  const dir = designDir(client); const lf = path.join(layoutDir(client), `${page}.json`); const sf = path.join(layoutDir(client), 'site.json');
  const bdir = path.join(ROOT, 'data', 'clients', client, 'backups', `layout-${new Date().toISOString().replace(/[:.]/g, '-')}-before-html-to-layout`);
  fs.mkdirSync(bdir, { recursive: true });
  for (const f of [lf, sf]) if (fs.existsSync(f)) fs.copyFileSync(f, path.join(bdir, path.basename(f)));
  const rawSite = fs.readFileSync(sf, 'utf8'); const s = JSON.parse(rawSite);
  fs.mkdirSync(path.join(dir, 'img', page), { recursive: true });
  s.images ??= {}; // a new site's site.json has no pictures yet (12 Dec 2026)
  for (const [n, src] of Object.entries(r.images)) {
    const to = path.join('img', page, path.basename(src));
    fs.copyFileSync(imageSourceFile(file, src), path.join(dir, to));
    s.images[n] = { ...(s.images[n] ?? {}), file: to.split(path.sep).join('/'), ...(r.focal?.[n] ? { focal: r.focal[n] } : {}) };
    if (r.centred?.includes(n)) delete s.images[n].focal; // drawn at the centre: an older point goes (19 Dec 2026)
  }
  for (const [n, html] of Object.entries(r.codes)) {
    const { to, write } = codePartTarget(dir, s.look, n, html);
    if (write) { fs.mkdirSync(path.dirname(path.join(dir, to)), { recursive: true }); fs.writeFileSync(path.join(dir, to), `${html}\n`); }
    s.look = { ...(s.look ?? {}), code: { ...(s.look?.code ?? {}), [n]: to } };
  }
  fs.writeFileSync(sf, JSON.stringify(s, null, rawSite.includes('\n  "') ? 2 : 1) + '\n');
  // PROOF OF ORIGIN (work order 6, owner 8 Dec 2026): the list carries the converter's stamp with the fingerprints of
  // the grid page and of itself; the builder refuses a list without it or changed after (squarespace/list-origin.mjs)
  const { stampList, toolCommit } = await import('../squarespace/list-origin.mjs');
  const clientDir = path.join(ROOT, 'data', 'clients', client);
  // a TEST list (grid-design.mjs done --test, owner 8 Dec 2026): hidden page only, never published; its fault record
  const test = args.includes('--test') ? { at: new Date().toISOString(), record: args[args.indexOf('--test') + 1] } : null;
  const stamped = stampList(r.list, { gridRel: path.relative(clientDir, file), gridText: fs.readFileSync(file, 'utf8'), commit: toolCommit(ROOT), test });
  // MEASURED FROM THE APPROVED DESIGN (owner 8 Dec 2026, item 14 required): a page with a real approved free design is
  // converted only from a grid page the measure tool made from that design (its proof meta); a hand-drawn one is refused
  { const { approvedOf, measuredMeta, measuredFaults } = await import('../squarespace/list-origin.mjs');
    const bad = measuredFaults(measuredMeta(fs.readFileSync(file, 'utf8')), approvedOf(clientDir, page));
    if (bad.length) { console.log(`NOT WRITTEN: ${bad.join(' | ')}`); process.exit(1); } }
  if (stamped.origin.grid.startsWith('..')) { console.log(`NOT WRITTEN: the grid page must be stored in the client's folder (data/clients/${client}/design/grid-${page}.html), not ${file}`); process.exit(1); }
  fs.writeFileSync(lf, JSON.stringify(stamped, null, 2) + '\n');
  console.log(`written: ${path.relative(ROOT, lf)} (+ ${Object.keys(r.images).length} pictures, ${Object.keys(r.codes).length} code part(s) in site.json); backup ${path.relative(ROOT, bdir)}`);
}
