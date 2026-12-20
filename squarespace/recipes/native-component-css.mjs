// RECIPE: NATIVE COMPONENTS WITH THE DESIGN'S LOOK, BY ONE SITE-WIDE CSS PART PER COMPONENT TYPE (owner, 2 Dec 2026,
// knowledge/archive/owner-rules/feedback-native-sections-css.md: "modify them with custom CSS, so they become native, easy to
// manage, and no matter how many times we add or delete them they will remain in our new style").
// Squarespace's OWN form / newsletter block, accordion block, list section (user items: simple list, carousel, banner
// slideshow), gallery section and the small-label text style (Paragraph 3 or Monospace) stay native; this recipe
// measures the APPROVED DESIGN's computed styles in a browser and writes ONE labelled part per component type the
// design really has. The parts are site-wide (class selectors only, never a block / section id), so a form, accordion,
// list or label added LATER gets the look by itself. Nothing site-specific is in this file: every value comes from the
// design file and the arguments (test/tool-generic.test.js).
//
//   node squarespace/recipes/native-component-css.mjs <clientId> <page> --path <built page urlId>
//        [--only form,accordion,list,gallery,labels] [--label-role monospace|p3] [--design <file.html>] [--out <dir>]
//   -> <out>/native-components.css (the parts) + <out>/native-components-job.json (a quick.mjs css job that REPLACES
//      the parts of the same headings, through the save queue: sh squarespace/quick-queue.sh <site> <job>)
//   default <out>: data/clients/<id>/build/native-components/
//
// Squarespace's class names were read from REAL pages of the practice site on 2 Dec 2026 (forms, accordion block,
// user-items list sections; galleries from Squarespace's gallery section markup). The submit button keeps the site's
// own button style (the button method wins); the form part only places it. Parts are judged by the reviewer, not
// the gate's exact numbers (owner: "a little difference is accepted"; finish-page.mjs nativeComponentItem).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { isMain, parseArgs, TOOL, say } from './common.mjs';
import { pageCssFaults, partKey } from '../code-rules.mjs';
import { ownerCssPermission } from '../owner-permissions.mjs';

/** Every part this recipe writes starts its heading with this (the CSS guard and quick.mjs know it by it). */
export const COMPONENT_PREFIX = 'native component:';
export const KINDS = ['form', 'accordion', 'list', 'gallery', 'labels'];
/** The components that may have a one-PAGE variant (owner 8 Dec 2026, item 21: bullet points and forms). */
export const PAGE_VARIANT_KINDS = ['form', 'bullets'];
/** The counter name every styled component carries (counter-reset), read back on the page by the finish gate. */
export const MARKER = 'native-component-';
export const partHeading = (kind) => `${COMPONENT_PREFIX} ${kind}`;

/**
 * Squarespace's own class names per component (read from real pages 2 Dec 2026). `roots` = the selectors every rule
 * of that part must start inside (the guard refuses a component part that styles anything else).
 */
export const SQS = {
  form: {
    roots: ['.sqs-block-form', '.sqs-block-newsletter'],
    // the 2026 React form: .form-wrapper > form.react-form-contents > .field-list > .form-item (div.field.text,
    // fieldset.fields.phone with legend > .title, .field.email, .field.select, .field.textarea) + a hidden honeypot
    // (not a .form-item) last; the label is label.title / div.title (padding-bottom 4px); the visible box is
    // span.form-input-effects-border under a transparent control (hashed classes: never used)
    list: '.field-list',
    item: '.form-item',
    label: '.form-item .title, .form-item .title span',
    title: '.form-item .title',
    control: '.form-item input:not([type=checkbox]):not([type=radio]):not([type=hidden]), .form-item select, .form-item textarea',
    effects: '.form-item .form-input-effects-border',
    inner: '.form-item .field',
    textarea: '.form-item textarea',
    textareaBox: '.form-item.textarea .form-input-effects-border',
    select: '.form-item select',
    selectArrow: '.form-item.select svg',
    checkbox: '.form-item input[type=checkbox], .form-item input[type=radio]',
    button: '.form-button-wrapper',
    submit: '.form-button-wrapper button',
  },
  accordion: {
    roots: ['.sqs-block-accordion'],
    // ul.accordion-items-container > li.accordion-item: div.accordion-divider(--top) lines (a 1px div with a
    // background), h4.accordion-item__title-wrapper > button.accordion-item__click-target > span.accordion-item__title
    // + div.accordion-icon-container > div.plus > div.plus__horizontal-line / div.plus__vertical-line; the open text in
    // div.accordion-item__dropdown > div.accordion-item__description (padding-bottom 30px)
    item: '.accordion-item',
    list: '.accordion-items-container',
    divider: '.accordion-divider',
    heading: '.accordion-item__title-wrapper',
    button: '.accordion-item__click-target',
    title: '.accordion-item__title',
    icon: '.accordion-icon-container',
    bars: '.plus .plus__horizontal-line, .plus .plus__vertical-line',
    bar: '.plus__horizontal-line',
    vbar: '.plus__vertical-line',
    drop: '.accordion-item__dropdown',
    desc: '.accordion-item__description',
  },
  list: {
    // section.user-items-list-section > ... > div.user-items-list > .user-items-list-item-container
    // (.user-items-list-carousel / -simple / -banner-slideshow) > li.list-item (the card: its own fill + padding 40px)
    // > media container > media inner (the ratio by padding-bottom, corners) > img; div.list-item-content >
    // h2.list-item-content__title + div.list-item-content__description; carousel arrows = a round background div +
    // svg paths (desktop arrows-bottom and phone mobile-arrows)
    roots: ['.user-items-list'],
    item: '.list-item',
    media: '.list-item-media, .user-items-list-carousel__media-container, .user-items-list-banner-slideshow__media-container',
    inner: '.list-item-media-inner, .user-items-list-carousel__media-inner, .user-items-list-banner-slideshow__media-inner',
    img: '.list-item-media-inner img, .user-items-list-carousel__media, .user-items-list-banner-slideshow__media',
    content: '.list-item-content',
    title: '.list-item-content__title',
    text: '.list-item-content__description',
    arrow: '.user-items-list-carousel__arrow-icon-background, .mobile-arrow-icon-background-area, .user-items-list-banner-slideshow__arrow-icon-background',
    arrowPath: '.user-items-list-carousel__arrow-icon-path, .mobile-arrow-icon-path, .user-items-list-banner-slideshow__arrow-icon-path',
    dot: '.list-item-indicator, [class*="slideshow-indicator"]',
  },
  gallery: {
    roots: ['.gallery-grid', '.gallery-masonry', '.gallery-strips', '.gallery-slideshow', '.gallery-reel', '.gallery-fullscreen-slideshow'],
    grid: '.gallery-grid-wrapper, .gallery-masonry-wrapper, .gallery-strips-wrapper',
    item: '.gallery-grid-item, .gallery-masonry-item, .gallery-strips-item',
    img: '.gallery-grid-image-link, .gallery-masonry-item-wrapper, .gallery-strips-item-wrapper',
    caption: '.gallery-caption, .gallery-caption-content, .gallery-grid-lightbox-link + .gallery-caption',
  },
  // the PILL (owner W4B-1, 5 Dec 2026): Monospace text inside a native text card (Background on) takes the colour plan's
  // pill colour; only text cards (W4B-2: the CSS guard refused the approved part as an unknown component)
  pill: { roots: ['.sqs-background-enabled'] },
  // the site HEADER (LOOK-KIT row 4, SW "header"; owner 6 Dec 2026 overnight order: "Site-wide CSS (header, pill,
  // labels): back up the current Custom CSS first, then save it"): only the header's own classes
  header: { roots: ['.header-', '.header ', '#header'] },
  labels: {
    roots: ['.sqs-html-content', '.sqs-block-html'],
    // (0,2,1) specificity WITHOUT !important: beats Squarespace's own text style, while a label already given its
    // inline size would be hidden code (refused since 3 Dec 2026); every label typed in this style gets the look
    monospace: '.sqs-block-html .sqs-html-content pre, .sqs-block-html .sqs-html-content pre code',
    monoBox: '.sqs-block-html .sqs-html-content pre',
    p3: '.sqs-block-html .sqs-html-content p.sqsrte-small',
  },
  // BULLET POINTS (owner 8 Dec 2026, item 21): the native list in a text block (<ul|ol data-rte-list><li><p>), its marker
  // look and spacing; site-wide, or one page / one section as a variant (componentPartCheck)
  bullets: {
    roots: ['.sqs-html-content ul', '.sqs-html-content ol', '.sqs-block-html ul', '.sqs-block-html ol', 'ul[data-rte-list]', 'ol[data-rte-list]'],
    item: '.sqs-html-content li',
  },
  // a SITE part, not measured from the design (owner answer IG, 3 Dec 2026): the blog GRID list's image spacer
  blog: {
    roots: ['.blog-list.blog-basic-grid'],
    spacer: '.blog-article-spacer',
  },
};

// ---------------------------------------------------------------- the BLOG GRID part (owner IG, 3 Dec 2026)
// Owner N5 (3 Dec 2026) "SHOW ME FIRST"; shown on the practice /blog (data/clients/mz03a56740cf/look-trials/
// image-gap-2026-12-03/: phone 390 a 20px empty space under each image without the line, none with it; desktop the
// same). Owner answer IG (3 Dec 2026): "YES: use the "gap under images" line on every site that has a blog grid list.
// Only there." So the part is written ONLY when the site's own pages show a blog grid list (blogCommand below reads
// them); a site without one gets no part.
export const BLOG_HEADING = partHeading('blog grid');
export function blogGridPart() {
  const css = `/* ${BLOG_HEADING} - site-wide, every blog GRID list on the site (owner answer IG, 3 Dec 2026: only on a site that has one) */\n${SQS.blog.roots[0]} ${SQS.blog.spacer} {\n  display: none !important;\n}\n`;
  return { kind: 'blog', heading: BLOG_HEADING, css };
}
/** Does this page HTML show a blog GRID list (one element with both classes blog-list and blog-basic-grid)? */
export const hasBlogGrid = (html) => /class="(?=[^"]*\bblog-list\b)(?=[^"]*\bblog-basic-grid\b)[^"]*"/.test(String(html ?? ''));

// ---------------------------------------------------------------- measuring (runs IN the design page)

/**
 * Runs inside the design page (one width): the computed styles of every native-able component the design has.
 * Returns { form, accordion, list, gallery, labels } (null for a component the design does not have).
 */
export function measureDesignComponents() {
  const px = (v) => Math.round((parseFloat(v) || 0) * 100) / 100;
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const font = (el) => { const c = getComputedStyle(el); return { family: c.fontFamily, size: px(c.fontSize), weight: c.fontWeight, style: c.fontStyle, lineHeight: c.lineHeight === 'normal' ? null : px(c.lineHeight), letterSpacing: c.letterSpacing === 'normal' ? 0 : px(c.letterSpacing), transform: c.textTransform, color: c.color }; };
  const box = (el) => { const c = getComputedStyle(el); const side = (s) => ({ width: px(c[`border${s}Width`]), style: c[`border${s}Style`], color: c[`border${s}Color`] });
    return { border: { top: side('Top'), right: side('Right'), bottom: side('Bottom'), left: side('Left') }, radius: c.borderRadius, background: c.backgroundColor, backgroundImage: c.backgroundImage === 'none' ? null : c.backgroundImage, backgroundPosition: c.backgroundPosition, backgroundRepeat: c.backgroundRepeat, shadow: c.boxShadow === 'none' ? null : c.boxShadow,
      padding: [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(px) }; };
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: px(r.left), y: px(r.top + scrollY), w: px(r.width), h: px(r.height) }; };
  /** The box of an element's own text (a label holding its input: only the words). */
  const textRect = (el) => { const rg = document.createRange(); const t = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()); if (!t) return rect(el); rg.selectNodeContents(t); const r = rg.getBoundingClientRect(); return { x: px(r.left), y: px(r.top + scrollY), w: px(r.width), h: px(r.height) }; };
  const out = { width: innerWidth, form: null, accordion: null, list: null, gallery: null, labels: null };

  // A SKETCH FORM (12 Dec 2026, a new site's free design): the design draws a form as boxes in [data-native="css:form"]
  // (.field = a box with its words inside, "tall" = a big box, a.btn = the submit). It is made into a real form here,
  // in this measuring page only: each box an input / textarea with the box's own look, its words the placeholder.
  for (const sk of [...document.querySelectorAll('[data-native="css:form"]')].filter((e) => !e.closest('form') && !e.querySelector('form'))) {
    const f = document.createElement('form'); f.className = 'sketch-form';
    for (const bx of sk.querySelectorAll('.field')) {
      const c = getComputedStyle(bx); const tall = bx.classList.contains('tall');
      const el = document.createElement(tall ? 'textarea' : 'input'); if (!tall) el.type = /e-?mail/i.test(bx.textContent) ? 'email' : 'text';
      el.placeholder = bx.textContent.trim();
      for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform', 'color', 'backgroundColor', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft', 'borderRadius', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'height', 'boxSizing']) el.style[k] = c[k];
      el.style.display = 'block'; el.style.width = '100%'; el.style.margin = '0';
      bx.style.cssText += ';border:0;padding:0;background:none;height:auto;min-height:0';
      bx.replaceChildren(el);
    }
    const a = sk.querySelector('a.btn, a[class*="btn"]'); if (a) { const b = document.createElement('button'); b.type = 'submit'; b.className = a.className; b.textContent = a.textContent; b.style.cssText = a.style.cssText; a.replaceWith(b); }
    sk.parentNode.insertBefore(f, sk); f.appendChild(sk);
  }
  // A <form> DRAWN AS LABELLED BOXES (15 Dec 2026; form-design.mjs boxFields): no controls, each field a wrapper with a
  // label line and a box div ("sel" = dropdown, "area" / "tall" = text area). Made real here, in this measuring page
  // only: the label a <label> with the line's own look, the box a control with the box's own look.
  for (const fm of [...document.querySelectorAll('form')].filter((f) => !f.closest('header, nav') && !f.querySelector('input, select, textarea'))) {
    // an EMPTY box has no words to read the typed text's look from: the form's own text line in a box (e.g. the
    // dropdown prompt), else the page's body text style; a box with no side room gets its sibling box's (the prompt's)
    // (19 Dec 2026: else the form's OWN section's text, not the page's first paragraph: a hero's ivory P1 gave ivory typed
    // words on an ivory box)
    const textEl = fm.querySelector('div > span') ?? (fm.closest('section') ?? document).querySelector('.ts-p2') ?? document.querySelector('.ts-p2, p');
    const sideRoom = Math.max(0, ...[...fm.querySelectorAll('div')].filter((d) => !d.children.length || (d.children.length === 1 && d.firstElementChild.tagName === 'SPAN')).map((d) => parseFloat(getComputedStyle(d).paddingLeft) || 0));
    // (19 Dec 2026, Northwind Contact: a field may be <label class="fld"><span>Name *</span><i class="sel"></i></label>: a
    // label wrapper and an <i> box; before, that form had "none" and got no form part)
    for (let wrap of [...fm.querySelectorAll('div, label')]) {
      const kids = [...wrap.children]; if (kids.length !== 2) continue;
      const [lab, bx] = kids;
      if (!/^(P|SPAN|DIV)$/.test(lab.tagName) || !/^(DIV|I)$/.test(bx.tagName) || bx.querySelector('div') || lab.querySelector('div') || !lab.textContent.trim()) continue;
      // a LABEL wrapper becomes a div with the same classes (its look is by class), so the only label left is the field's
      // title (else the outer label, with no font of its own, was read as the title look)
      if (wrap.tagName === 'LABEL') { const d = document.createElement('div'); d.className = wrap.className; while (wrap.firstChild) d.appendChild(wrap.firstChild); wrap.replaceWith(d); wrap = d; }
      const c = getComputedStyle(bx); const lc = getComputedStyle(lab);
      const area = /\b(area|tall|textarea)\b/.test(bx.className); const sel = /\b(sel|select)\b/.test(bx.className);
      const el = document.createElement(area ? 'textarea' : sel ? 'select' : 'input');
      if (sel) { const o = document.createElement('option'); o.textContent = bx.textContent.trim() || '-'; el.appendChild(o); } else { if (!area) el.type = /e-?mail/i.test(lab.textContent) ? 'email' : 'text'; el.placeholder = bx.textContent.trim(); }
      const inner = bx.querySelector('*') ?? textEl; const ic = inner ? getComputedStyle(inner) : c;
      for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform', 'color']) el.style[k] = ic[k];
      for (const k of ['backgroundColor', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft', 'borderRadius', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'height', 'boxSizing']) el.style[k] = c[k];
      el.style.display = 'block'; el.style.width = '100%'; el.style.margin = '0';
      // (19 Dec 2026: an EMPTY box with no side room anywhere in the form = 16px, so typed words never touch its edge)
      if (!(parseFloat(c.paddingLeft) > 0)) { const room = sideRoom || 16; el.style.paddingLeft = `${room}px`; el.style.paddingRight = `${room}px`; }
      bx.style.cssText += ';border:0;padding:0;background:none;height:auto;min-height:0';
      bx.replaceChildren(el);
      const l = document.createElement('label'); l.textContent = lab.textContent.trim();
      for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform', 'color', 'marginBottom', 'paddingBottom']) l.style[k] = lc[k];
      l.style.display = 'block'; lab.replaceWith(l);
    }
    const a = fm.querySelector('a.btn, a[class*="btn"]');
    if (a && !fm.querySelector('button, input[type=submit]')) { const b = document.createElement('button'); b.type = 'submit'; b.className = a.className; b.textContent = a.textContent; b.style.cssText = a.style.cssText; a.replaceWith(b); }
  }
  // FORM: the first form with 2+ fields outside the header / nav
  const form = [...document.querySelectorAll('form')].find((f) => !f.closest('header, nav') && f.querySelectorAll('input, select, textarea').length >= 2 && vis(f));
  if (form) {
    const ctrls = [...form.querySelectorAll('input, select, textarea')].filter((c) => !/^(hidden|submit|button|reset|image)$/i.test(c.type) && vis(c));
    const boxes = ctrls.filter((c) => !/^(checkbox|radio)$/i.test(c.type));
    const fieldOf = (c) => { let f = c; while (f.parentElement && f.parentElement !== form && ![...f.parentElement.querySelectorAll('input, select, textarea')].some((o) => o !== c && ctrls.includes(o))) f = f.parentElement; return f; };
    const labelOf = (c) => c.closest('label') ?? (c.id ? form.querySelector(`label[for="${CSS.escape(c.id)}"]`) : null) ?? fieldOf(c).querySelector('label, legend');
    const fields = boxes.map((c) => { const f = fieldOf(c); const l = labelOf(c); const lr = l ? textRect(l) : null; const cr = rect(c); return { kind: c.tagName === 'SELECT' ? 'select' : c.tagName === 'TEXTAREA' ? 'textarea' : (c.type || 'text'), box: rect(f), control: cr, labelGap: lr ? px(cr.y - (lr.y + lr.h)) : null, label: l ? (l.textContent || '').trim().split('\n')[0].trim().slice(0, 40) : '' }; });
    // rows: fields whose tops are within 4px
    const rows = []; fields.forEach((f, i) => { const row = rows.find((r) => Math.abs(fields[r[0]].box.y - f.box.y) <= 4); if (row) row.push(i); else rows.push([i]); });
    const area = rect(form);
    const shares = rows.map((r) => { const tot = r.reduce((s, i) => s + fields[i].box.w, 0); return r.map((i) => Math.round((fields[i].box.w / tot) * 1000) / 1000); });
    const colGap = rows.filter((r) => r.length > 1).map((r) => px(fields[r[1]].box.x - (fields[r[0]].box.x + fields[r[0]].box.w)))[0] ?? null;
    const rowGaps = rows.slice(1).map((r, k) => px(fields[r[0]].box.y - Math.max(...rows[k].map((i) => fields[i].box.y + fields[i].box.h))));
    const input = boxes.find((c) => c.tagName === 'INPUT') ?? boxes[0];
    const ta = boxes.find((c) => c.tagName === 'TEXTAREA'); const sel = boxes.find((c) => c.tagName === 'SELECT');
    const cb = ctrls.find((c) => /^(checkbox|radio)$/i.test(c.type));
    const lab = labelOf(input);
    const btn = form.querySelector('button, input[type=submit]');
    const lastBottom = Math.max(...fields.map((f) => f.box.y + f.box.h));
    out.form = {
      rows, shares, colGap, rowGap: rowGaps.length ? Math.min(...rowGaps) : null, fields, area,
      label: lab ? { ...font(lab), gap: fields[0]?.labelGap ?? null } : null,
      input: input ? { ...font(input), ...box(input), height: px(input.getBoundingClientRect().height) } : null,
      textarea: ta ? { ...box(ta), height: px(ta.getBoundingClientRect().height) } : null,
      select: sel ? { ...box(sel), height: px(sel.getBoundingClientRect().height), appearance: getComputedStyle(sel).appearance } : null,
      checkbox: cb ? { w: px(cb.getBoundingClientRect().width), h: px(cb.getBoundingClientRect().height), accent: getComputedStyle(cb).accentColor, ...box(cb) } : null,
      button: btn ? { gap: px(rect(btn).y - lastBottom), left: px(rect(btn).x - area.x), w: px(rect(btn).w), full: rect(btn).w >= area.w - 2 } : null,
    };
  }

  // ACCORDION: <details><summary> rows (or buttons with aria-expanded and a panel)
  const det = [...document.querySelectorAll('details')].filter((d) => d.querySelector(':scope > summary') && vis(d));
  if (det.length) {
    // (2 Dec 2026, Wellness FDA: the design's +/- circle has a colour TRANSITION; read right after closing the open first
    // row it still gave the OPEN copper fill, and the part painted every closed circle copper) no transitions while measuring
    const still = document.createElement('style'); still.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'; document.head.appendChild(still);
    const d = det[0]; const wasOpen = d.open; d.open = false;
    const s = d.querySelector(':scope > summary'); const sc = getComputedStyle(s);
    const dc = getComputedStyle(d);
    const titleEl = [...s.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) ? s : (s.querySelector('h2, h3, h4, span, b, strong') ?? s);
    const ctl = [...s.querySelectorAll('*')].find((e) => !e.textContent.trim() && rect(e).w >= 8 && rect(e).h >= 8) ?? null;
    let control = null;
    if (ctl) {
      const cr = rect(ctl); const srr = rect(s);
      const bar = (pseudo) => { const c = getComputedStyle(ctl, pseudo); return c.content && c.content !== 'none' ? { w: px(c.width), h: px(c.height), color: c.backgroundColor } : null; };
      const svg = ctl.tagName.toLowerCase() === 'svg' ? ctl : ctl.querySelector('svg');
      control = { w: cr.w, h: cr.h, right: px(srr.x + srr.w - (cr.x + cr.w)), ...box(ctl), before: bar('::before'), after: bar('::after'), stroke: svg ? getComputedStyle(svg).stroke || getComputedStyle(svg).color : null };
    }
    const closedH = rect(s).h;
    d.open = true;
    const panel = [...d.children].find((c) => c !== s);
    const sr = rect(s);
    const firstText = panel ? (panel.matches('p') ? panel : panel.querySelector('p') ?? panel) : null;
    // the open TEXT's own box (a panel's padding counts as space): from the first to the last text inside
    const texts = panel ? [panel, ...panel.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && vis(e)) : [];
    // (2 Dec 2026, Wellness FDA: the design's answer <p> has padding 0 72px 32px 0; its border box hid the 32px under the
    // text and the part wrote padding-bottom 1px: every open answer 31px short) the CONTENT box: padding left out
    const cb = (e) => { const r = rect(e); const c = getComputedStyle(e); const pt = px(c.paddingTop); const pb = px(c.paddingBottom); const pl = px(c.paddingLeft); const pr2 = px(c.paddingRight); return { y: r.y + pt, b: r.y + r.h - pb, w: r.w - pl - pr2 }; };
    const pr = texts.length ? { y: Math.min(...texts.map((e) => cb(e).y)), b: Math.max(...texts.map((e) => cb(e).b)), w: Math.max(...texts.map((e) => cb(e).w)) } : null;
    if (pr) pr.h = pr.b - pr.y;
    out.accordion = {
      count: det.length,
      line: { top: { width: px(dc.borderTopWidth), color: dc.borderTopColor, style: dc.borderTopStyle }, bottom: { width: px(dc.borderBottomWidth), color: dc.borderBottomColor, style: dc.borderBottomStyle },
        // (2 Dec 2026, Wellness FDA: the design's list top line is the border-top of the rows' PARENT, .rows, not of a
        // <details>; the part hid Squarespace's top divider and the built FAQ had no top line and no list box)
        listTop: (() => { const pc = getComputedStyle(d.parentElement); return { width: px(pc.borderTopWidth), color: pc.borderTopColor, style: pc.borderTopStyle }; })() },
      // gap: the space between the title and the +/- (the summary's flex gap; 2 Dec 2026, Wellness FDA: the phone's 16px
      // was written as the desktop's fixed 24px and a title wrapped onto 3 lines where the design has 2)
      title: { ...font(titleEl), padding: [sc.paddingTop, sc.paddingRight, sc.paddingBottom, sc.paddingLeft].map(px), height: closedH, gap: ctl && /flex/.test(sc.display) && sc.columnGap !== 'normal' ? px(sc.columnGap) : null },
      control,
      open: panel && pr ? { gap: px(pr.y - (sr.y + sr.h)), bottom: px(rect(d).y + rect(d).h - (pr.y + pr.h)), width: px(pr.w), ratio: Math.round((pr.w / sr.w) * 1000) / 1000, text: firstText ? font(firstText) : null } : null,
    };
    d.open = wasOpen; still.remove();
  }

  // LIST / GALLERY: a parent with 3+ alike children that each hold a photo. With texts beside the photo = a list
  // (Squarespace user items); photos with at most a short caption = a gallery.
  const groups = [];
  for (const p of document.querySelectorAll('section *')) {
    const kids = [...p.children].filter((k) => vis(k) && k.querySelector('img'));
    if (kids.length < 3 || kids.length !== [...p.children].filter(vis).length) continue;
    if (groups.some((g) => g.contains(p) || p.contains(g))) continue;
    groups.push(p);
  }
  for (const g of groups) {
    const kids = [...g.children].filter(vis); const k = kids[0];
    const img = k.querySelector('img'); const ph = img.parentElement !== k ? img.parentElement : img;
    const words = (k.textContent || '').replace(/\s+/g, ' ').trim();
    const title = k.querySelector('h2, h3, h4, b, strong'); const text = [...k.querySelectorAll('p, span, small')].find((e) => e !== title && !title?.contains(e) && e.textContent.trim());
    const r0 = rect(kids[0]); const r1 = rect(kids[1]);
    const gap = Math.abs(r1.y - r0.y) <= 4 ? px(r1.x - (r0.x + r0.w)) : px(r1.y - (r0.y + r0.h));
    const ir = rect(ph);
    // the photo ratio most items share (one tall feature item must not set it for all)
    const ratios = kids.map((x) => { const im = x.querySelector('img'); const b = rect(im.parentElement !== x ? im.parentElement : im); return Math.round((b.w / b.h) * 20) / 20; });
    const counts = new Map(); ratios.forEach((q) => counts.set(q, (counts.get(q) ?? 0) + 1));
    const ratio = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    const kind = words.length > 0 && (k.querySelector('p') || (title && words.length > 24)) ? 'list' : (words.length > 0 ? 'list' : 'gallery');
    const isGallery = !k.querySelector('p, h2, h3, h4') && words.length <= 60 && !title;
    const v = { items: kids.length, gap, card: box(k), ratio, imgRadius: getComputedStyle(ph).borderRadius, imgShadow: getComputedStyle(ph).boxShadow === 'none' ? null : getComputedStyle(ph).boxShadow,
      title: title ? { ...font(title), gap: px(rect(title).y - (ir.y + ir.h)) } : null, text: text ? { ...font(text), gap: title ? px(rect(text).y - (rect(title).y + rect(title).h)) : null } : null, caption: text && isGallery ? font(text) : null };
    if (isGallery || kind === 'gallery') { if (!out.gallery) out.gallery = v; } else if (!out.list) out.list = v;
  }
  // carousel controls the design draws (arrows, dots) - only when a list exists
  if (out.list) {
    const arrow = [...document.querySelectorAll('button, a')].find((e) => vis(e) && /prev|next|arrow/i.test(`${e.className} ${e.getAttribute('aria-label') ?? ''}`));
    const dot = [...document.querySelectorAll('[class*=dot], [class*=indicator]')].find(vis);
    if (arrow) out.list.arrow = { w: rect(arrow).w, h: rect(arrow).h, ...box(arrow), color: getComputedStyle(arrow).color };
    if (dot) out.list.dot = { w: rect(dot).w, h: rect(dot).h, ...box(dot) };
  }

  // LABELS: small (<= 14px) one-line texts in capitals or with letter spacing; the most common style wins
  const sig = new Map();
  for (const el of document.querySelectorAll('section *, footer *')) {
    if (!vis(el) || el.closest('form, details > summary, button, .btn, a.btn')) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
    if (!own || own.length > 60) continue;
    const c = getComputedStyle(el); const size = px(c.fontSize); const ls = c.letterSpacing === 'normal' ? 0 : px(c.letterSpacing);
    if (size > 14 || !(c.textTransform === 'uppercase' || ls >= 0.8)) continue;
    const b = box(el); const pill = (b.border.top.width > 0 && b.border.top.style !== 'none') || (b.background && !/rgba\(0, 0, 0, 0\)|transparent/.test(b.background));
    const key = [c.fontFamily, size, c.fontWeight, ls, c.textTransform, pill].join('|');
    const e = sig.get(key) ?? { n: 0, font: font(el), pill: pill ? b : null, examples: [] };
    e.n++; if (e.examples.length < 4) e.examples.push(own.slice(0, 30)); sig.set(key, e);
  }
  const kinds = [...sig.values()].sort((a, b) => b.n - a.n);
  if (kinds.length) out.labels = { main: kinds[0], others: kinds.slice(1, 5).map((k) => ({ n: k.n, size: k.font.size, pill: !!k.pill, examples: k.examples })) };
  return out;
}

// ---------------------------------------------------------------- CSS writing (pure: tested)

const NL = String.fromCharCode(10);
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const pxs = (n) => `${r2(n)}px`;
/** A phone value that really differs (measuring noise under half a pixel is not a difference). */
const differ = (a, b, t = 0.5) => Math.abs(Number(a) - Number(b)) > t;
const noFill = (c) => !c || /rgba\(0, 0, 0, 0\)|transparent/.test(c);
/** LESS-safe calc (Squarespace compiles Custom CSS as LESS). */
const calc = (expr) => `~"calc(${expr})"`;
const quoteFamily = (f) => String(f ?? '').split(',')[0].trim().replace(/^["']|["']$/g, '');
const fontLines = (f, { family = true, color = true, lineHeight = true } = {}) => [
  family && f.family ? `font-family: "${quoteFamily(f.family)}", ${/serif/i.test(f.family) && !/sans/i.test(f.family) ? 'serif' : 'sans-serif'};` : null,
  f.size ? `font-size: ${pxs(f.size)};` : null,
  f.weight ? `font-weight: ${f.weight};` : null,
  f.style && f.style !== 'normal' ? `font-style: ${f.style};` : null,
  lineHeight && f.lineHeight && f.size ? `line-height: ${r2(f.lineHeight / f.size)};` : null,
  `letter-spacing: ${f.letterSpacing ? `${r2(f.letterSpacing / f.size)}em` : 'normal'};`,
  `text-transform: ${f.transform && f.transform !== 'none' ? f.transform : 'none'};`,
  color && f.color ? `color: ${f.color};` : null,
].filter(Boolean);
const borderLines = (b) => {
  const s = (side) => (b.border[side].width > 0 && b.border[side].style !== 'none' ? `${pxs(b.border[side].width)} ${b.border[side].style} ${b.border[side].color}` : '0');
  const all = ['top', 'right', 'bottom', 'left'].map(s);
  return all.every((x) => x === all[0]) ? [`border: ${all[0] === '0' ? 'none' : all[0]};`] : ['top', 'right', 'bottom', 'left'].map((side, i) => `border-${side}: ${all[i] === '0' ? 'none' : all[i]};`);
};
/** A value with calc() is escaped for LESS (~"..."), unless it is escaped already or holds double quotes. */
export const lessSafe = (l) => l.replace(/^([\w-]+):\s*(.*?);$/, (all, k, v) => (/calc\(/.test(v) && !/^~"/.test(v) && !v.includes('"') ? `${k}: ~"${v}";` : all));
const soft = (sel, lines) => rule(sel, lines).replace(/ !important;/g, ';');
const rule = (sel, lines) => (lines.filter(Boolean).length ? `${sel} {\n${lines.filter(Boolean).map(lessSafe).map((l) => `  ${/!important;$/.test(l) ? l : l.replace(/;$/, ' !important;')}`).join('\n')}\n}` : '');
const media = (q, rules) => { const body = rules.filter(Boolean).join('\n'); return body ? `@media ${q} {\n${body.split('\n').map((l) => `  ${l}`).join('\n')}\n}` : ''; };
const scope = (roots, inner) => roots.map((r) => inner.split(',').map((x) => `${r} ${x.trim()}`).join(', ')).join(', ');

/** The field widths of one layout (rows of field shares) as nth-child rules; full rows are width 100%. */
export function fieldWidthRules(rows, shares, gap, roots, list = SQS.form.list) {
  const out = []; let n = 0;
  rows.forEach((row, ri) => row.forEach((_, k) => { n++;
    if (row.length === 1) return;
    const share = shares[ri][k]; const g = gap ?? 0;
    out.push(rule(scope(roots, `${list} > ${SQS.form.item}:nth-child(${n})`), [`width: ${calc(`(100% - ${pxs(g * (row.length - 1))}) * ${share}`)};`, `flex: 0 0 auto;`]));
  }));
  return out;
}

export function formCss(d, m = null, sel = SQS.form, { boxOnControl = false } = {}) {
  if (!d) return '';
  const S = (x) => scope(sel.roots, x);
  const L = S(sel.list);
  const lines = [];
  const anySide = d.rows.some((r) => r.length > 1);
  const pad = (p) => `padding: ${pxs(p[0])} ${pxs(p[1])} ${pxs(p[2])} ${pxs(p[3])};`;
  // layout: the fields as a wrapping row with the design's gaps; each field full width unless the design puts it
  // side by side (its share of the row)
  lines.push(rule(L, ['display: flex;', 'flex-wrap: wrap;', d.colGap != null ? `column-gap: ${pxs(d.colGap)};` : null, d.rowGap != null ? `row-gap: ${pxs(d.rowGap)};` : null, 'align-items: flex-start;']));
  lines.push(rule(S(`${sel.list} > ${sel.item}`), ['width: 100%;', 'min-width: 0;', 'padding: 0;', 'flex: 0 0 auto;']));
  // the field's own 20px bottom margin comes from the form block's OWN <style>, later in the page with the same
  // weight: a stronger selector (measured live 2 Dec 2026: the margin stayed with a 3-class selector)
  lines.push(rule(S(`.form-wrapper ${sel.list} > ${sel.item}${sel.item}, .form-wrapper ${sel.list} ${sel.inner}${sel.inner.split(' ').pop()}`), ['margin: 0;']));
  if (anySide) lines.push(...fieldWidthRules(d.rows, d.shares, d.colGap, sel.roots, sel.list));
  if (d.label) {
    lines.push(rule(S(sel.label), [...fontLines(d.label)]));
    lines.push(rule(S(sel.title), ['padding: 0;', `margin: 0 0 ${pxs(Math.max(0, d.label.gap ?? 0))} 0;`]));
  }
  if (d.input) {
    const i = d.input;
    // the box Squarespace draws under the control, and the control itself see-through on it.
    // boxOnControl (15 Dec 2026, a LIVE PAGE-ONLY site: its Site Styles > Forms "field-hover-focus" stays as the client has
    // it; with "Outline" the box layer is an empty inline span, so every field showed NO box): the control itself is the box
    if (!boxOnControl) lines.push(rule(S(sel.effects), [...borderLines(i), `border-radius: ${i.radius};`, `background-color: ${i.background};`, i.shadow ? `box-shadow: ${i.shadow};` : 'box-shadow: none;']));
    lines.push(rule(S(sel.control), [...(boxOnControl ? [...borderLines(i), `background-color: ${i.background};`] : ['border-color: transparent;', `border-width: ${pxs(i.border.top.width || 1)};`]), `border-radius: ${i.radius};`, ...(boxOnControl ? [] : ['background-color: transparent;']), pad(i.padding), `min-height: ${pxs(i.height)};`, `height: ${pxs(i.height)};`, 'box-sizing: border-box;', ...fontLines(i, { lineHeight: false }).filter((l) => !/^(letter-spacing|text-transform)/.test(l)), 'box-shadow: none;', 'margin: 0;']));
  }
  if (d.textarea) {
    lines.push(rule(S(sel.textarea), [`min-height: ${pxs(d.textarea.height)};`, `height: ${pxs(d.textarea.height)};`, pad(d.textarea.padding), 'resize: none;']));
  }
  if (d.select) {
    // Squarespace's own arrow stays (an arrow image on the select did not show over its drawn box: measured live
    // 2 Dec 2026, the select had NO arrow); only its colour follows the design's text colour
    lines.push(rule(S(sel.select), [`height: ${pxs(d.select.height)};`, 'appearance: none;', '-webkit-appearance: none;']));
    if (d.input?.color) lines.push(rule(S(sel.selectArrow), [`color: ${d.input.color};`, `stroke: ${d.input.color};`]));
  }
  if (d.checkbox) lines.push(rule(S(sel.checkbox), [`width: ${pxs(d.checkbox.w)};`, `height: ${pxs(d.checkbox.h)};`, noFill(d.checkbox.accent) || d.checkbox.accent === 'auto' ? null : `accent-color: ${d.checkbox.accent};`, 'min-height: 0;', 'padding: 0;']));
  // the submit button keeps the site's own button style (the button method wins); only its place here
  if (d.button) lines.push(rule(S(sel.button), [`margin-top: ${pxs(Math.max(0, d.button.gap))};`, d.button.full ? null : 'text-align: left;']));
  if (d.button?.full) lines.push(rule(S(sel.submit), ['width: 100%;']));
  // phones: the design's own phone rows (else every field full width) and sizes
  const phone = [];
  if (m) {
    phone.push(rule(L, [m.colGap != null ? `column-gap: ${pxs(m.colGap)};` : null, m.rowGap != null ? `row-gap: ${pxs(m.rowGap)};` : null]));
    let n = 0; d.rows.forEach((row) => row.forEach(() => { n++; if (row.length > 1) phone.push(rule(S(`${sel.list} > ${sel.item}:nth-child(${n})`), ['width: 100%;'])); }));
    if (m.rows.some((r) => r.length > 1)) phone.push(...fieldWidthRules(m.rows, m.shares, m.colGap, sel.roots, sel.list));
    if (m.label && d.label && differ(m.label.size, d.label.size)) phone.push(rule(S(sel.label), [`font-size: ${pxs(m.label.size)};`]));
    if (m.label && d.label && m.label.gap != null && differ(m.label.gap, d.label.gap)) phone.push(rule(S(sel.title), [`margin-bottom: ${pxs(Math.max(0, m.label.gap))};`]));
    if (m.input && d.input && differ(m.input.height, d.input.height)) phone.push(rule(S(sel.control), [`min-height: ${pxs(m.input.height)};`, `height: ${pxs(m.input.height)};`]));
    if (m.textarea && d.textarea && differ(m.textarea.height, d.textarea.height)) phone.push(rule(S(sel.textarea), [`min-height: ${pxs(m.textarea.height)};`, `height: ${pxs(m.textarea.height)};`]));
    if (m.button && d.button && differ(m.button.gap, d.button.gap)) phone.push(rule(S(sel.button), [`margin-top: ${pxs(Math.max(0, m.button.gap))};`]));
  }
  return [...lines, media('screen and (max-width: 767px)', phone)].filter(Boolean).join('\n');
}

export function accordionCss(d, m = null, sel = SQS.accordion) {
  if (!d) return '';
  const S = (x) => scope(sel.roots, x);
  const lineOf = (l) => (l && l.width > 0 && l.style !== 'none' ? l : null);
  const line = lineOf(d.line.bottom) ?? lineOf(d.line.top);
  const out = [];
  // the row lines: Squarespace draws them as 1px divs with a background
  if (line) out.push(rule(S(sel.divider), [`height: ${pxs(line.width)};`, `background-color: ${line.color};`, 'opacity: 1;', 'border: none;']));
  else out.push(rule(S(sel.divider), ['display: none;']));
  if (!lineOf(d.line.top)) out.push(rule(S(`${sel.divider}--top`), ['display: none;']));
  // the list's own top line (the rows' parent's border-top): on the items container, so the list is ONE box from its
  // top line to its last row line, like the design's
  const listTop = !lineOf(d.line.top) ? lineOf(d.line.listTop) : null;
  // drawn on the list's CONTENT box: a block placed by its container padding (the writers' top / side padding %) carries
  // that padding on this list, and a border-top sat above it, 8.5px over the first row and across the whole phone width
  if (listTop) out.push(rule(S(sel.list), [`background-image: linear-gradient(${listTop.color}, ${listTop.color});`, 'background-repeat: no-repeat;', 'background-position: left top;', `background-size: 100% ${pxs(listTop.width)};`, 'background-origin: content-box;', 'background-clip: content-box;']));
  const t = d.title;
  out.push(rule(S(sel.heading), ['margin: 0;', 'padding: 0;', ...fontLines(t, { color: false })]));
  out.push(rule(S(sel.button), [`padding-top: ${pxs(t.padding[0])};`, `padding-bottom: ${pxs(t.padding[2])};`, 'align-items: center;', ...fontLines(t, { color: false })]));
  out.push(rule(S(sel.title), [...fontLines(t, { color: false }), d.control ? `padding-right: ${pxs(t.gap ?? 24)};` : null]));
  if (d.control) {
    const c = d.control; const bar = c.before ?? c.after;
    out.push(rule(S(sel.icon), [`width: ${pxs(c.w)};`, `height: ${pxs(c.h)};`, `flex: 0 0 ${pxs(c.w)};`, ...borderLines(c), `border-radius: ${c.radius};`, noFill(c.background) ? 'background: none;' : `background-color: ${c.background};`, 'display: flex;', 'align-items: center;', 'justify-content: center;', 'box-sizing: border-box;', c.right ? `margin-right: ${pxs(c.right)};` : null]));
    if (bar) {
      const len = Math.max(bar.w, bar.h); const thick = Math.min(bar.w, bar.h);
      // Squarespace's .plus sits absolute at the container's top-left; its VERTICAL line is a horizontal line turned
      // 90deg by Squarespace (turned back for the open "minus"), so both lines get the same length and thickness
      // (measured live 2 Dec 2026: a 1.6 x 16 "vertical" line was turned flat and the + sat outside the circle)
      out.push(rule(S('.plus'), [`width: ${pxs(len)};`, `height: ${pxs(len)};`, 'top: 50%;', 'left: 50%;', `margin: ${pxs(-len / 2)} 0 0 ${pxs(-len / 2)};`]));
      out.push(rule(S(sel.bars), [`background-color: ${bar.color};`, `height: ${pxs(thick)};`, `width: ${pxs(len)};`, `top: ${pxs((len - thick) / 2)};`, 'left: 0;', 'right: auto;']));
    } else if (c.stroke) out.push(rule(S(`${sel.icon} svg, ${sel.icon} .plus, ${sel.icon} .arrow`), [`color: ${c.stroke};`, `stroke: ${c.stroke};`]));
  }
  if (d.open) {
    out.push(rule(S(sel.desc), [d.open.ratio < 0.98 ? `max-width: ${pxs(d.open.width)};` : 'max-width: none;', `padding-top: ${pxs(Math.max(0, d.open.gap))};`, `padding-bottom: ${pxs(Math.max(0, d.open.bottom))};`, 'padding-left: 0;', 'padding-right: 0;', 'margin: 0;']));
    if (d.open.text) out.push(rule(S(`${sel.desc} p`), fontLines(d.open.text, { color: false })));
  }
  // THE ANSWER AT FULL WIDTH (owner N5, 3 Dec 2026: "Accordion answer at full width: YES, site-wide on every site"):
  // the rules of his own Solopreneur (Copy) part "Squarespace Accordion - Answer Width Fix" (olive-cube-jbbz backup
  // 27 Nov 2026 16:12 UTC), in the one accordion part of every site. A design whose open text is narrower keeps its own
  // max-width (the rule above).
  const narrow = !!d.open && d.open.ratio < 0.98;
  out.push(rule(S(sel.drop), ['width: 100%;', 'max-width: 95%;', 'min-width: 0;', 'box-sizing: border-box;']));
  out.push(rule(S(sel.desc), ['display: block;', 'width: 100%;', narrow ? null : 'max-width: 100%;', 'min-width: 0;', 'box-sizing: border-box;']));
  out.push(rule(S(`${sel.desc} p`), ['width: 100%;', 'max-width: 100%;', 'box-sizing: border-box;', 'white-space: normal;', 'overflow-wrap: break-word;', 'margin-left: 0;', 'margin-right: 0;']));
  out.push(rule(S(`${sel.list}, ${sel.item}`), ['min-width: 0;', 'box-sizing: border-box;']));
  const phone = [];
  if (m) {
    if (differ(m.title.padding[0], t.padding[0]) || differ(m.title.padding[2], t.padding[2])) phone.push(rule(S(sel.button), [`padding-top: ${pxs(m.title.padding[0])};`, `padding-bottom: ${pxs(m.title.padding[2])};`]));
    if (d.control && m.title.gap != null && differ(m.title.gap, t.gap ?? 24)) phone.push(rule(S(sel.title), [`padding-right: ${pxs(m.title.gap)};`]));
    if (differ(m.title.size, t.size)) phone.push(rule(S(`${sel.heading}, ${sel.button}, ${sel.title}`), [`font-size: ${pxs(m.title.size)};`]));
    if (m.control && d.control && differ(m.control.w, d.control.w)) phone.push(rule(S(sel.icon), [`width: ${pxs(m.control.w)};`, `height: ${pxs(m.control.h)};`, `flex: 0 0 ${pxs(m.control.w)};`]));
    if (m.open?.text && d.open?.text && differ(m.open.text.size, d.open.text.size)) phone.push(rule(S(`${sel.desc} p`), [`font-size: ${pxs(m.open.text.size)};`]));
  }
  return [...out, media('screen and (max-width: 767px)', phone)].filter(Boolean).join('\n');
}

export function listCss(d, m = null, sel = SQS.list) {
  if (!d) return '';
  const S = (x) => scope(sel.roots, x);
  const c = d.card; const filled = !noFill(c.background);
  const out = [];
  // the card as the design draws it: its fill (none = no card), line, corners, shadow and inner padding
  out.push(rule(S(sel.item), [filled ? `background-color: ${c.background};` : 'background-color: transparent;', ...borderLines(c), `border-radius: ${c.radius};`, c.shadow ? `box-shadow: ${c.shadow};` : 'box-shadow: none;', `padding: ${pxs(c.padding[0])} ${pxs(c.padding[1])} ${pxs(c.padding[2])} ${pxs(c.padding[3])};`, filled && c.radius !== '0px' ? 'overflow: hidden;' : null]));
  // the photo: the design's ratio the way Squarespace keeps it (padding-bottom on the inner box), corners, cover
  out.push(rule(S(sel.inner), [`padding-bottom: ${r2(100 / d.ratio)}%;`, 'height: 0;', `border-radius: ${d.imgRadius};`, 'overflow: hidden;', 'position: relative;']));
  out.push(rule(S(sel.media), [`border-radius: ${d.imgRadius};`, d.imgShadow ? `box-shadow: ${d.imgShadow};` : null]));
  out.push(rule(S(sel.img), ['position: absolute;', 'top: 0;', 'left: 0;', 'width: 100%;', 'height: 100%;', 'object-fit: cover;']));
  if (d.title) out.push(rule(S(sel.title), [...fontLines(d.title, { color: false }), d.title.gap != null ? `margin-top: ${pxs(Math.max(0, d.title.gap))};` : null, 'margin-bottom: 0;']));
  if (d.text) out.push(rule(S(`${sel.text}, ${sel.text} p`), [...fontLines(d.text, { color: false })]));
  if (d.text?.gap != null) out.push(rule(S(sel.text), [`margin-top: ${pxs(Math.max(0, d.text.gap))};`]));
  if (d.arrow) {
    out.push(rule(S(sel.arrow), [...borderLines(d.arrow), `border-radius: ${d.arrow.radius};`, noFill(d.arrow.background) ? 'background: none;' : `background-color: ${d.arrow.background};`]));
    out.push(rule(S(sel.arrowPath), [`stroke: ${d.arrow.color};`]));
  }
  if (d.dot) out.push(rule(S(sel.dot), [`width: ${pxs(d.dot.w)};`, `height: ${pxs(d.dot.h)};`, `border-radius: ${d.dot.radius};`, noFill(d.dot.background) ? null : `background-color: ${d.dot.background};`]));
  const phone = [];
  if (m?.ratio && differ(m.ratio, d.ratio, 0.02)) phone.push(rule(S(sel.inner), [`padding-bottom: ${r2(100 / m.ratio)}%;`]));
  if (m?.title && d.title && differ(m.title.size, d.title.size)) phone.push(rule(S(sel.title), [`font-size: ${pxs(m.title.size)};`]));
  if (m?.text && d.text && differ(m.text.size, d.text.size)) phone.push(rule(S(`${sel.text}, ${sel.text} p`), [`font-size: ${pxs(m.text.size)};`]));
  return [...out, media('screen and (max-width: 767px)', phone)].filter(Boolean).join(NL);
}

export function galleryCss(d, m = null, sel = SQS.gallery) {
  if (!d) return '';
  const S = (x) => scope(sel.roots, x);
  const out = [];
  out.push(rule(S(sel.grid), [`gap: ${pxs(d.gap)};`, `grid-gap: ${pxs(d.gap)};`]));
  out.push(rule(S(`${sel.item}, ${sel.img}, ${sel.item} img`), [`border-radius: ${d.imgRadius};`, `overflow: hidden;`]));
  if (d.caption) out.push(rule(S(`${sel.caption}, ${sel.caption} p`), fontLines(d.caption, { color: false })));
  const phone = [];
  if (m && differ(m.gap, d.gap)) phone.push(rule(S(sel.grid), [`gap: ${pxs(m.gap)};`, `grid-gap: ${pxs(m.gap)};`]));
  return [...out, media('screen and (max-width: 767px)', phone)].filter(Boolean).join('\n');
}

/** The label text style: the design's most common small label look on ONE native text style (Monospace or Paragraph 3). */
export function labelsCss(d, m = null, { role = 'monospace' } = {}, sel = SQS.labels) {
  if (!d?.main) return '';
  const f = d.main.font; const target = role === 'p3' ? sel.p3 : sel.monospace;
  const out = [soft(target, [...fontLines(f, { color: false }), 'white-space: pre-wrap;'])];
  const pill = d.main.pill;
  if (pill) {
    const boxSel = role === 'p3' ? sel.p3 : sel.monoBox;
    out.push(soft(boxSel, ['display: inline-block;', ...borderLines(pill), `border-radius: ${pill.radius};`, noFill(pill.background) ? 'background: none;' : `background-color: ${pill.background};`, `padding: ${pxs(pill.padding[0])} ${pxs(pill.padding[1])} ${pxs(pill.padding[2])} ${pxs(pill.padding[3])};`]));
  } else if (role !== 'p3') out.push(soft(sel.monoBox, ['background: none;', 'border: none;', 'padding: 0;', 'overflow: visible;']));
  const phone = [];
  if (m?.main && differ(m.main.font.size, f.size)) phone.push(soft(target, [`font-size: ${pxs(m.main.font.size)};`]));
  return [...out, media('screen and (max-width: 767px)', phone)].filter(Boolean).join('\n');
}

/** The parts for a design measured at desktop (d) and phone (m): [{ kind, heading, css }], only the components it has. */
export function componentParts(d, m = {}, { only = KINDS, labelRole = 'monospace', source = 'the approved design', boxOnControl = false } = {}) {
  const make = { form: () => formCss(d.form, m?.form, SQS.form, { boxOnControl }), accordion: () => accordionCss(d.accordion, m?.accordion), list: () => listCss(d.list, m?.list), gallery: () => galleryCss(d.gallery, m?.gallery), labels: () => labelsCss(d.labels, m?.labels, { role: labelRole }) };
  const why = { form: 'form + newsletter blocks', accordion: 'accordion blocks', list: 'list sections: simple list, carousel, banner slideshow', gallery: 'gallery sections', labels: `small labels / eyebrows / pills typed in ${labelRole === 'p3' ? 'Paragraph 3' : 'Monospace'}` };
  return only.filter((k) => KINDS.includes(k)).map((kind) => {
    const css = make[kind]();
    if (!css) return null;
    const heading = partHeading(kind);
    // the MARKER: a styled component carries counter-reset native-component-<kind>, so a check can see on the page that
    // THIS component has the site-wide part (finish-page.mjs nativeComponentSplit); harmless for the look
    const marker = kind === 'labels' ? '' : `${SQS[kind].roots.join(', ')} {\n  counter-reset: ${MARKER}${kind} !important;\n}\n`;
    return { kind, heading, css: `/* ${heading} - site-wide, every ${why[kind]} on the site (owner rule feedback-native-sections-css, ${source}) */\n${marker}${css}\n` };
  }).filter(Boolean);
}

// ---------------------------------------------------------------- the CSS GUARD (quick.mjs uses it)

/** The selectors of a CSS text (outside @media heads and comments), one per comma part. */
export function selectorsOf(css) {
  const code = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
  const sels = [];
  for (const m of code.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    const head = m[1].trim(); if (!head || head.startsWith('@')) continue;
    for (const s of head.split(/,(?![^(]*\))/)) if (s.trim()) sels.push(s.trim());
  }
  return sels;
}

/**
 * Is this part a native-component part the owner's rule allows? Its heading starts with "native component: <kind>",
 * and EVERY selector stays inside that component's own Squarespace classes (site-wide): never a block id, a section id
 * or anything outside the component. Returns { ok, kind, why }.
 */
export function componentPartCheck(text) {
  const h = String(text).match(/^\s*\/\*\s*native component:\s*([a-z]+)/i);
  if (!h) return { ok: false, kind: null, why: 'not a native component part' };
  const kind = h[1].toLowerCase(); const roots = SQS[kind]?.roots;
  if (!roots) return { ok: false, kind, why: `unknown component "${kind}" (known: ${KINDS.join(', ')})` };
  // A SECTION VARIANT (owner 6 Dec 2026, LOOK-KIT row 20; design-options.mjs variantHeading "native component: list -
  // <page> s<n>"): ONE section's own layer over the site-wide look. Every selector names that ONE section and stays
  // inside the component (its roots or its item classes); nothing else.
  if (/^\s*\/\*\s*native component:\s*[a-z]+\s+-\s+.+\ss\d+\s*\*\//i.test(text)) {
    const fam = [...roots, ...(SQS[kind].item ? [SQS[kind].item] : [])];
    const sels = selectorsOf(text); const ids = new Set();
    const off = sels.filter((s) => { const m = s.match(/^section\[data-section-id="([0-9a-f]{24})"\]\s+(.+)$/); if (!m) return true; ids.add(m[1]); return !fam.some((r) => m[2].startsWith(r)) || /#block-|\.fe-block-|#collection-|#item-|data-section-id/.test(m[2]); });
    if (off.length || ids.size !== 1) return { ok: false, kind, why: `a section variant must name ONE section and stay inside the ${kind} component: ${off.slice(0, 3).join(' | ') || `${ids.size} sections`}` };
    return { ok: true, kind, why: `section variant of the ${kind} component (one section)` };
  }
  // A PAGE VARIANT (owner 8 Dec 2026, item 21: "the CSS guard accepts site-wide and page/section-specific CSS for bullet
  // points and forms (field layout, pill choices, star rating look)"): "native component: <form|bullets> - <page>" = ONE
  // page's own layer: every selector starts with that ONE page's body id (#collection-<id>) and stays inside the component
  // (a part is a page variant when a selector names a page; any other "- words" heading stays a site-wide part)
  if (/^\s*\/\*\s*native component:\s*[a-z]+\s+-\s+[a-z0-9][a-z0-9-]*\b(?!\s+s\d+\s*\*\/)[^*]*\*\//i.test(text) && selectorsOf(text).some((s) => /^(?:body)?#collection-/.test(s))) {
    if (!PAGE_VARIANT_KINDS.includes(kind)) return { ok: false, kind, why: `a page variant is only for ${PAGE_VARIANT_KINDS.join(' / ')} (the owner's word); a ${kind} part is site-wide or one section ("- <page> s<n>")` };
    const fam = [...roots, ...(SQS[kind].item ? [SQS[kind].item] : [])];
    const sels = selectorsOf(text); const ids = new Set();
    // (`#page ` after the page id only narrows it to the page content, never the footer's lists: allowed, 19 Dec 2026)
    // (a section theme after it, [data-section-theme="dark"] , narrows it to that theme's sections: a list look per theme, 19 Dec 2026)
    const off = sels.filter((s) => { const m = s.match(/^(?:body)?#collection-([0-9a-f]{24})\s+(?:#page\s+)?(?:\[data-section-theme="[\w-]+"\]\s+)?(.+)$/); if (!m) return true; ids.add(m[1]); return !fam.some((r) => m[2].startsWith(r)) || /#block-|\.fe-block-|#collection-|#item-|#page|data-section-id/.test(m[2]); });
    if (off.length || ids.size !== 1) return { ok: false, kind, why: `a page variant must name ONE page (#collection-<id> first) and stay inside the ${kind} component: ${off.slice(0, 3).join(' | ') || `${ids.size} pages`}` };
    return { ok: true, kind, why: `page variant of the ${kind} component (one page)` };
  }
  // `#page ` in front = the same component, only in the PAGE CONTENT (never the header or footer; owner W5D, 4 Dec
  // 2026: "the pill style must change only labels inside the page content"). It narrows the part; nothing else is allowed.
  // A section theme in front ([data-section-theme="dark"] ) narrows it the same way (W4B-3: label colour per theme).
  const bad = selectorsOf(text).filter((s) => /#block-|\.fe-block-|data-section-id|#collection-|#item-/.test(s) || !roots.some((r) => s.replace(/^#page\s+/, '').replace(/^\[data-section-theme="[\w-]+"\]\s+/, '').startsWith(r)));
  return bad.length ? { ok: false, kind, why: `selector(s) outside the ${kind} component or for one block / section: ${bad.slice(0, 3).join(' | ')}` } : { ok: true, kind, why: 'site-wide native component part' };
}

/** The other kinds of Custom CSS the owner allows (heading words): buttons, gradients, photo cut corners / logos uncut. */
export const ALLOWED_PART_WORDS = [/\bbuttons?\b/i, /\bgradients?\b/i, /cut corners?/i, /\blogos? uncut\b/i, /\bphotos?\b/i, /\btext links?\b/i];

/**
 * THE CSS GUARD (owner rules feedback-css-only-buttons-gradients + feedback-native-sections-css): every part a job
 * ADDS must be a button / gradient / photo-treatment part (by its heading) or a valid native component part. Anything
 * else is refused unless the job names the owner's OK for it. Returns { ok, parts: [{ heading, ok, why }] }.
 */
/**
 * 2 Dec 2026 (Wellness): the Home part "pathway card photo gradients" picked cards by PHOTO NAME
 * (.fe-block:has(img[src*="card-joint"])::after) and painted Regenerative Medicine's cards too. A page part (gradients,
 * photo treatments) must name its own section or block; a site-wide part says "site-wide" in its heading (the global
 * button style, a site-wide photo hover). Returns the selectors that are not scoped.
 */
/** A selector list split at its TOP-LEVEL commas only (3 Dec 2026: "section[...] .fe-block:has(img[src*=a],img[data-src*=a])"
 * was split inside :has() and its second half counted as a selector that reaches other pages: the CSS GUARD refused a
 * scoped page part). */
export function topLevelSelectors(list) {
  const out = []; let depth = 0, cur = '', q = null;
  for (const ch of String(list)) {
    if (q) { if (ch === q) q = null; cur += ch; continue; }
    if (ch === '"' || ch === "'") q = ch; else if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function unscopedSelectors(css, heading = '') {
  if (/site-wide|sitewide|global|all pages|every page/i.test(heading) || /^\s*buttons?\b/i.test(heading)) return [];
  const clean = String(css).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, '');
  const out = [];
  for (const m of clean.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const sel of topLevelSelectors(m[1])) {
      if (sel.startsWith('@')) continue;
      if (!/data-section-id|\.fe-block-[\w-]+|#block-[\w-]+|#collection-[\w-]+|#item-[\w-]+/.test(sel)) out.push(sel.slice(0, 80));
    }
  }
  return out;
}

/**
 * 3 Dec 2026 (Wellness Healthy Aging s3 phone button 60px wide): the site Custom CSS is compiled as LESS, which works
 * out calc() with MIXED units at save time (calc(100vw - 92px) -> 8vw). Returns the unescaped calc() texts that mix
 * units (an escaped ~"calc(...)" and one-unit calc() are fine).
 */
export function lessCalcs(css) {
  const clean = String(css).replace(/\/\*[\s\S]*?\*\//g, '').replace(/~"[^"]*"|~'[^']*'/g, '');
  const out = [];
  for (const m of clean.matchAll(/calc\(([^;{}]*?)\)(?=\s*[;}!,)\s])/gi)) {
    const units = new Set([...m[1].matchAll(/\d(px|vw|vh|%|em|rem)\b/gi)].map((u) => u[1].toLowerCase()));
    if (units.size > 1) out.push(m[0].slice(0, 60));
  }
  return out;
}

/**
 * A "small code: <part>" kit part (work order 6, owner 8 Dec 2026): the ONE shared style of a small code part used
 * several times on the site (the 4 step circles), instead of a <style> copied into every code block. It may style only
 * the code part's own classes: every selector starts with a class and names no native block, section, header or footer.
 * Pure. -> the selectors that are not allowed.
 */
export function smallCodePartFaults(css) {
  const clean = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
  const sels = [...clean.matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith('@'));
  return sels.flatMap((s) => topLevelSelectors(s)).filter((s) => !/^\.[a-z][\w-]*/i.test(s) || /(^|[\s>+~,(])(section|header|footer|body|html|main|article)\b|\.(sqs|fe-|page-section|header|footer|site)|#|\[data-section/i.test(s));
}

/** A page part: its heading starts "New <page> >" (the builders' page parts). */
export const pagePartHeading = (heading) => /^\s*new\s+[^>]+>/i.test(String(heading ?? ''));

// 3 Dec 2026 (owner: "is there any hidden css or script yet?"): the "New Research Education" part was in the Custom
// CSS 4 times (43k characters) and "New <page>" parts restyled native buttons, text sizes and text links. `existing`
// (the CSS the part goes into, after the job's "replace") refuses a part whose heading is already there; a "New <page>"
// part may only set gradients, photo shades / shadows and hover (squarespace/code-rules.mjs pageCssFault).
export function cssAddCheck(text, { cssParts, existing = null }) {
  const parts = cssParts(String(text)).filter((p) => p.text.trim());
  const there = existing == null ? [] : cssParts(String(existing)).filter((p) => p.heading !== '(no heading)').map((p) => partKey(p.heading));
  const rows = parts.map((p) => {
    if (p.heading !== '(no heading)' && there.includes(partKey(p.heading))) return { heading: p.heading, ok: false, why: `a part with this heading is already in the Custom CSS (${there.filter((k) => k === partKey(p.heading)).length} time(s)): REPLACE it (job "css": { "replace": "<the heading>", "add": ... }), never add a copy` };
    // THE OWNER'S STANDING PERMISSIONS (owner 8 Dec 2026, item 17b): a CSS kind knowledge/OWNER-PERMISSIONS.md allows
    // (site-wide, one page or one section) passes WITHOUT a board comment; anything else goes on to the checks below
    { const op = ownerCssPermission(p.heading, p.text); if (op.ok) return { heading: p.heading, ok: true, why: op.why }; }
    if (/^native component:/i.test(p.heading)) { const c = componentPartCheck(p.text); return { heading: p.heading, ok: c.ok, why: c.why }; }
    if (/^small code:/i.test(p.heading)) { const bad = smallCodePartFaults(p.text); return { heading: p.heading, ok: !bad.length, why: bad.length ? `a "small code:" part styles ONLY its code part's own classes (.sd-step ...), never native blocks or sections: ${bad.slice(0, 3).join(' | ')}` : 'the shared style of a small code part (work order 6)' }; }
    if (p.heading === '(no heading)') return { heading: p.heading, ok: false, why: 'a part without a heading comment' };
    if (pagePartHeading(p.heading)) {
      const bad = pageCssFaults(p.text);
      if (bad.length) return { heading: p.heading, ok: false, why: `a "New <page>" part may only set gradients, photo shades / shadows and hover; ${bad.length} rule(s) set ${[...new Set(bad.flatMap((b) => b.props))].slice(0, 8).join(', ')} (e.g. ${bad[0].selector.slice(0, 70)}): set the NATIVE value instead (site-wide button style, native text style, block places)` };
    }
    const ok = ALLOWED_PART_WORDS.some((rx) => rx.test(p.heading));
    if (!ok) return { heading: p.heading, ok, why: 'not buttons, gradients, photo treatments or a native component part' };
    const leak = unscopedSelectors(p.text, p.heading);
    if (leak.length) return { heading: p.heading, ok: false, why: `a page part must name its own section or block (section[data-section-id="..."] or a block id); these reach other pages: ${leak.slice(0, 3).join(' | ')}` };
    const calc = lessCalcs(p.text);
    if (calc.length) return { heading: p.heading, ok: false, why: `calc() with mixed units: the site's Custom CSS is LESS and computes it at save (calc(100vw - 92px) became 8vw); use one unit (e.g. 76.41vw) or escape it ~"calc(...)": ${calc.slice(0, 2).join(' | ')}` };
    return { heading: p.heading, ok, why: 'allowed kind (buttons / gradients / photos)' };
  });
  return { ok: rows.length > 0 && rows.every((r) => r.ok), parts: rows };
}

// ---------------------------------------------------------------- CLI

async function measureFile(file, widths) {
  const require = createRequire(path.join(TOOL, 'package.json'));
  const { chromium } = require('playwright-core');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const out = {};
    for (const w of widths) {
      const tab = await (await b.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 } })).newPage();
      await tab.goto(pathToFileURL(path.resolve(file)).href, { waitUntil: 'load', timeout: 120000 });
      await tab.evaluate(() => document.fonts.ready);
      await tab.waitForTimeout(800);
      out[w] = await tab.evaluate(`(${measureDesignComponents.toString()})()`);
      await tab.close();
    }
    return out;
  } finally { await b.close(); }
}

/**
 * Runs IN a built page: every native component on it, whether the site-wide part styles it (its marker) and the
 * values that show the look (field rows, label size, the input box, the +/- control, card fill, label spacing).
 */
export function builtComponents({ roots, marker }) {
  const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height) }; };
  const cs = (el, ...k) => { if (!el) return null; const c = getComputedStyle(el); return Object.fromEntries(k.map((x) => [x, c[x]])); };
  const out = [];
  for (const [kind, sels] of Object.entries(roots)) {
    for (const el of document.querySelectorAll(sels.join(', '))) {
      if (out.some((o) => o.el === el || o.el.contains(el))) continue;
      const o = { el, kind, styled: getComputedStyle(el).counterReset.includes(`${marker}${kind}`), box: r(el), id: (el.closest('[id^="block-"]') ?? el).id || el.closest('section')?.getAttribute('data-section-id') || '' };
      if (kind === 'form') {
        const items = [...el.querySelectorAll('.field-list > .form-item')];
        const rows = []; items.forEach((it, i) => { const y = r(it).y; const row = rows.find((q) => Math.abs(q.y - y) <= 4); if (row) row.f.push(i); else rows.push({ y, f: [i] }); });
        o.rows = rows.map((q) => q.f); o.fieldWidths = items.map((it) => r(it).w);
        o.label = cs(el.querySelector('.form-item .title span, .form-item .title'), 'fontSize', 'fontWeight', 'lineHeight', 'color');
        o.box = { ...o.box, ...cs(el.querySelector('.form-input-effects-border'), 'borderTopWidth', 'borderTopColor', 'borderRadius', 'backgroundColor') };
        const inp = el.querySelector('.form-item input:not([type=hidden])'); o.inputHeight = inp ? r(inp).h : null;
      }
      if (kind === 'accordion') {
        o.icon = { ...r(el.querySelector('.accordion-icon-container') ?? el), ...cs(el.querySelector('.accordion-icon-container'), 'borderRadius', 'backgroundColor', 'borderTopColor') };
        o.bar = cs(el.querySelector('.plus__horizontal-line'), 'backgroundColor', 'height', 'width');
        o.divider = cs(el.querySelector('.accordion-divider'), 'backgroundColor', 'height');
        o.title = cs(el.querySelector('.accordion-item__title'), 'fontSize', 'fontFamily');
      }
      if (kind === 'list' || kind === 'gallery') {
        const it = el.querySelector('.list-item, [class*="gallery-"][class*="-item"]');
        o.item = it ? { ...r(it), ...cs(it, 'backgroundColor', 'borderRadius', 'paddingTop') } : null;
        const img = it?.querySelector('img'); o.photo = img ? { ...r(img.parentElement), ...cs(img.parentElement, 'borderRadius') } : null;
        o.title = cs(el.querySelector('.list-item-content__title'), 'fontSize', 'fontFamily');
      }
      out.push(o);
    }
  }
  const pres = [...document.querySelectorAll('.sqs-block-html .sqs-html-content pre')];
  const labels = pres.map((p) => ({ text: p.textContent.trim().slice(0, 24), ...cs(p.querySelector('code') ?? p, 'fontSize', 'letterSpacing', 'textTransform', 'fontFamily'), inline: !!(p.getAttribute('style') || p.querySelector('code')?.getAttribute('style')) }));
  // a label TYPED LATER in Monospace (no inline style): a fresh <pre><code> in the first text block, measured and
  // taken out again (nothing is saved) - shows what the label part gives every new label
  let newLabel = null;
  const host = document.querySelector('.sqs-block-html .sqs-html-content');
  if (host) {
    const p = document.createElement('pre'); const c = document.createElement('code'); c.textContent = 'New label'; p.appendChild(c); host.appendChild(p);
    newLabel = { ...cs(c, 'fontSize', 'fontWeight', 'letterSpacing', 'textTransform', 'fontFamily'), note: 'simulated in the page, not saved' };
    p.remove();
  }
  return { components: out.map(({ el, ...o }) => o), labels, newLabel };
}

// (the command runs in a function, not at the top level: finish-page.mjs imports this file and this command imports
// finish-page.mjs, so a top-level await would wait for itself)
async function checkCommand() {
  // node squarespace/recipes/native-component-css.mjs check <siteUrl> <page urlId> [--shots <dir>] [--width 1440]
  // READ-ONLY: the page in the signed-in shared browser (finish-page.mjs signedInView); prints every native component,
  // whether the site-wide part styles it, and its look values; --shots saves a picture of each component.
  const { pos, opts } = parseArgs(process.argv.slice(3), { values: ['shots', 'width'] });
  const [site, slug] = pos;
  if (!site || !slug) { console.log('usage: native-component-css.mjs check <siteUrl> <page urlId> [--shots <dir>] [--width 1440]'); process.exit(2); }
  const { signedInView } = await import('../finish-page.mjs');
  const width = Number(opts.width ?? 1440);
  const v = await signedInView(`${new URL(site).origin}/${slug}`, { width });
  try {
    await v.frame.waitForTimeout(2500);
    const arg = { roots: Object.fromEntries(['form', 'accordion', 'list', 'gallery'].map((k) => [k, SQS[k].roots])), marker: MARKER };
    const res = await v.frame.evaluate(builtComponents, arg);
    console.log(JSON.stringify({ page: slug, width, ...res }, null, 1));
    if (opts.shots) {
      fs.mkdirSync(opts.shots, { recursive: true });
      for (const [i, c] of res.components.entries()) {
        await v.frame.evaluate((y) => scrollTo({ top: Math.max(0, y - 40), behavior: 'instant' }), c.box.y);
        await v.view.waitForTimeout(1200);
        const top = await v.frame.evaluate(() => scrollY);
        const vp = v.view.viewportSize();
        const clip = { x: Math.max(0, c.box.x - 20), y: Math.max(0, c.box.y - top - 20), width: Math.min(vp.width, c.box.w + 40), height: Math.min(vp.height - Math.max(0, c.box.y - top - 20), c.box.h + 40) };
        const f = path.join(opts.shots, `${slug}-${width}-${i + 1}-${c.kind}.jpg`);
        fs.writeFileSync(f, await v.view.screenshot({ type: 'jpeg', quality: 80, clip }));
        say(`picture: ${f}`);
      }
    }
  } finally { await v.close(); }
}

async function writeCommand() {
  const { pos, opts } = parseArgs(process.argv.slice(2), { values: ['path', 'only', 'label-role', 'design', 'out'] });
  const [clientId, page] = pos;
  if (!clientId || !page || !opts.path) { console.log('usage: native-component-css.mjs <clientId> <page> --path <built page urlId> [--only form,accordion,list,gallery,labels] [--label-role monospace|p3] [--design <file>] [--out <dir>]'); process.exit(2); }
  const only = opts.only ? opts.only.split(',').map((s) => s.trim()) : KINDS;
  const bad = only.filter((k) => !KINDS.includes(k)); if (bad.length) throw new Error(`unknown component(s): ${bad.join(', ')} (known: ${KINDS.join(', ')})`);
  const role = opts['label-role'] ?? 'monospace'; if (!['monospace', 'p3'].includes(role)) throw new Error('--label-role is monospace or p3');
  let file = opts.design;
  if (!file) { const { designFileFor } = await import('../design-file.mjs'); file = await designFileFor(clientId, page); }
  const outDir = path.resolve(opts.out ?? path.join(TOOL, 'data', 'clients', clientId, 'build', 'native-components'));
  fs.mkdirSync(outDir, { recursive: true });
  say(`measuring ${path.basename(file)} at 1440 and 390`);
  const meas = await measureFile(file, [1440, 390]);
  fs.writeFileSync(path.join(outDir, 'design-components.json'), JSON.stringify(meas, null, 1));
  // a LIVE PAGE-ONLY site keeps its own Site Styles > Forms: the field box goes on the control (formCss boxOnControl)
  const { pageOnlyClient } = await import('../live-page-only.mjs');
  const parts = componentParts(meas[1440], meas[390], { only, labelRole: role, source: `from ${path.basename(file)}`, boxOnControl: !!pageOnlyClient(clientId) });
  for (const k of only) say(`${k}: ${parts.some((p) => p.kind === k) ? 'part written' : 'the design has none (no part)'}`);
  if (!parts.length) { say('nothing to write: the design has none of these components'); process.exit(0); }
  const css = parts.map((p) => p.css).join('\n');
  const { cssParts } = await import('../css-parts.mjs');
  const g = cssAddCheck(css, { cssParts }); if (!g.ok) throw new Error(`the CSS guard refuses a part: ${JSON.stringify(g.parts.filter((p) => !p.ok))}`);
  const cssFile = path.join(outDir, 'native-components.css'); fs.writeFileSync(cssFile, css);
  const job = { page: opts.path, css: { replace: parts.map((p) => p.heading), add: 'native-components.css' }, widths: [1440, 1024, 390], shots: [1440, 390] };
  const jobFile = path.join(outDir, 'native-components-job.json'); fs.writeFileSync(jobFile, JSON.stringify(job, null, 2));
  say(`wrote ${cssFile} (${parts.length} part(s): ${parts.map((p) => p.kind).join(', ')}) and ${jobFile}`);
  say(`save: sh squarespace/quick-queue.sh <siteUrl> ${path.relative(TOOL, jobFile).replace(/\\/g, '/')}`);
  say(`then the blog grid check of the site (owner IG): node squarespace/recipes/native-component-css.mjs blog <siteUrl> ${clientId} --path ${opts.path}`);
}

/**
 * Runs in a signed-in tab ON the site's origin: the site's pages (/api/context/website siteLayout, the list
 * pages-data.mjs pagesOf reads) and, for each, whether its HTML shows a blog grid list. READ-ONLY.
 */
async function sitePagesHtml() {
  const ctx = await (await fetch('/api/context/website', { credentials: 'include' })).json();
  const urls = [];
  for (const l of ctx?.siteLayout ?? []) (function all(xs) { for (const x of xs ?? []) { const u = x.urlId ?? x.fullUrl; if (u && !/^https?:/i.test(u)) urls.push(String(u).replace(/^\//, '')); all(x.children); } })(l.links);
  const out = [];
  for (const u of [...new Set(urls)]) {
    const r = await fetch(`/${u}?nocache=${Date.now()}`, { credentials: 'include' }).catch(() => null);
    out.push({ url: u, status: r?.status ?? 0, html: r && r.ok ? await r.text() : '' });
  }
  return out;
}

async function blogCommand() {
  // node squarespace/recipes/native-component-css.mjs blog <siteUrl> <clientId> --path <a built page urlId> [--out <dir>]
  // READ-ONLY on the site: lists its pages that show a blog GRID list. If there is one, writes the blog grid part and
  // a quick.mjs css job (REPLACE by heading) for the save queue; if none, writes nothing (owner IG: "Only there").
  const { pos, opts } = parseArgs(process.argv.slice(3), { values: ['path', 'out'] });
  const [site, clientId] = pos;
  if (!site || !clientId || !opts.path) { console.log('usage: native-component-css.mjs blog <siteUrl> <clientId> --path <built page urlId> [--out <dir>]'); process.exit(2); }
  const { signedInView } = await import('../finish-page.mjs');
  const v = await signedInView(`${new URL(site).origin}/${opts.path}`);
  let pages;
  try { pages = await v.view.evaluate(sitePagesHtml); } finally { await v.close(); }
  const grids = pages.filter((p) => hasBlogGrid(p.html)).map((p) => p.url);
  say(`${pages.length} page(s) read; blog grid list on: ${grids.length ? grids.join(', ') : 'none'}`);
  if (!grids.length) { say('no blog grid list on this site: no part (owner IG: only on a site that has one)'); return; }
  const part = blogGridPart();
  const { cssParts } = await import('../css-parts.mjs');
  const g = cssAddCheck(part.css, { cssParts }); if (!g.ok) throw new Error(`the CSS guard refuses the blog grid part: ${JSON.stringify(g.parts)}`);
  const outDir = path.resolve(opts.out ?? path.join(TOOL, 'data', 'clients', clientId, 'build', 'native-components'));
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'blog-grid.css'), part.css);
  const job = { page: opts.path, css: { replace: [part.heading], add: 'blog-grid.css' }, widths: [1440, 390], shots: [1440, 390], blogGridPages: grids };
  const jobFile = path.join(outDir, 'blog-grid-job.json'); fs.writeFileSync(jobFile, JSON.stringify(job, null, 2));
  say(`wrote ${path.join(outDir, 'blog-grid.css')} and ${jobFile}`);
  say(`save: sh squarespace/quick-queue.sh ${new URL(site).origin} ${path.relative(TOOL, jobFile).replace(/\\/g, '/')}`);
}

if (isMain(import.meta.url)) ({ check: checkCommand, blog: blogCommand }[process.argv[2]] ?? writeCommand)().catch((e) => { console.error(e?.stack ?? e); process.exit(1); });
