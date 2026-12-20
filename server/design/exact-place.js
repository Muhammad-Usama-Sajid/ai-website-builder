// EXACT PLACEMENT (2026-11-24, owner: "it must place text and buttons exactly like the approved design at
// its first attempt"). Grid positions are no longer guessed: every plan block is matched to its element in
// the APPROVED design, the element's box is measured at 1440 wide, and the box is turned into grid lines
// with the SITE's real grid (measured by the foundation step: content left/width, row height, gaps).
//
//   node server/design/exact-place.js <clientId> <page> [--write]
//
// Report: every block's old and new place, and blocks it could not match (they keep their place).
// --write: backs up design.json once per run and writes the new places (and section row counts).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { readJson } from '../util.js';
import { jobDir } from '../store.js';
import { measurePages, noSectionError, siteFromDesign, siteCache } from './site-measure.js';

const VW = 1440;
const norm = (s) => String(s ?? '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim().toLowerCase(); // "14 ." = "14."

/** Everything placeable in the design, per section, with its box at 1440 wide (page coordinates). */
export async function measureDesign(html, filesDir = null, width = VW, { layout = null } = {}) { // width 390 = the phone design (25 Nov)
  // layout: the SITE's content width at this window width (25 Nov). The site's preview at 1440 has a 15px
  // scrollbar (page 1425 wide, content 64..1361), the hidden design browser has none (content 64..1376): every
  // design box on the right half was up to 15px further right than the site can place it, texts at the right
  // edge were planned into the margin column (27) and measured at the wrong width. The design page is laid out
  // at the site's width (html width), with the window's width kept for the design's vw sizes.
  // DESIGN_CDP (tests only): one new tab of an already running Chrome instead of a browser of its own.
  const viaCdp = !!process.env.DESIGN_CDP;
  const browser = viaCdp ? await chromium.connectOverCDP(process.env.DESIGN_CDP, { timeout: 120000 }) : await chromium.launch({ channel: 'chrome', headless: true });
  let tab = null;
  try {
    const ctx = viaCdp ? browser.contexts()[0] : await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    // The card's own pictures are served (24 Nov: every image was "not found", so a logo with height:auto
    // collapsed to a broken icon and was planned 1 row tall). Files are stored as "<id>-<original name>".
    // The client's LOGOS folder too (24 Nov: "The Dugout" badge and the Bloom U logo were not found, so the
    // badge was planned at its photo frame's full size).
    const dirs = filesDir ? [filesDir, path.join(path.dirname(filesDir), 'logos')].filter((d) => fs.existsSync(d)) : [];
    const stored = dirs.flatMap((d) => fs.readdirSync(d).map((x) => ({ d, x })));
    const fileFor = (name) => { const n = name.toLowerCase(); const hit = stored.find(({ x }) => x.toLowerCase() === n) ?? stored.find(({ x }) => x.replace(/^[a-z0-9]+-/, '').toLowerCase() === n); return hit ? path.join(hit.d, hit.x) : null; };
    const page = tab = await ctx.newPage();
    if (viaCdp) await page.setViewportSize({ width, height: 900 });
    await page.route('http://design.local/**', (r) => {
      const url = r.request().url();
      if (url.endsWith('/page.html')) return r.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
      const file = fileFor(decodeURIComponent(url.split('/').pop().split('?')[0]));
      return file ? r.fulfill({ path: file }) : r.fulfill({ status: 404, body: '' });
    });
    await page.goto('http://design.local/page.html', { waitUntil: 'load', timeout: 60000 }).catch(() => {});
    await page.evaluate(() => document.fonts?.ready);
    // A visible Chrome window has a scrollbar, the hidden design browser has none (25 Nov: through DESIGN_CDP the
    // 390 design was laid out 375 wide and every phone place came out a column short): hidden here as well.
    if (viaCdp) await page.addStyleTag({ content: 'html{scrollbar-width:none!important}html::-webkit-scrollbar{display:none!important}' }).catch(() => {});
    if (layout && layout < width) await page.evaluate((w) => { if (document.documentElement.clientWidth > w) { document.documentElement.style.setProperty('width', `${w}px`, 'important'); document.documentElement.style.setProperty('overflow-x', 'hidden', 'important'); } }, Math.round(layout));
    // A ROW OF BUTTONS that wraps only because of the narrower layout stays one row (25 Nov: two buttons side by side in
    // the design at 1440 were measured one under the other at 1425 and planned that way).
    if (layout && layout < width) await page.evaluate(() => { for (const el of document.querySelectorAll('*')) { const cs = getComputedStyle(el); if (!/flex/.test(cs.display) || cs.flexWrap !== 'wrap') continue; const kids = [...el.children]; if (kids.length < 2 || !kids.every((k) => k.tagName === 'A')) continue; if (new Set(kids.map((k) => Math.round(k.getBoundingClientRect().top))).size < 2) continue; el.style.setProperty('flex-wrap', 'nowrap', 'important'); if (el.scrollWidth - el.clientWidth > 30) el.style.removeProperty('flex-wrap'); } });
    await page.waitForTimeout(1500);
    return await page.evaluate(() => {
      const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      // The first word of each drawn LINE of a heading (25 Nov: "Opportunity is what U / make it." was built as
      // "Opportunity is what / U make it.": same number of lines, so no check saw the different break).
      const lineStarts = (node) => { const words = []; const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) for (const m of n.textContent.matchAll(/\S+/g)) { const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length); const q = rg.getClientRects()[0]; if (q) words.push({ t: m[0].toLowerCase(), c: q.top + q.height / 2, h: q.height }); } const out = []; let last = null; for (const x of words) { if (last == null || x.c - last.c > 0.5 * Math.min(x.h, last.h)) { out.push(x.t); last = x; } } /* same line: centres within half a word height (an accent word in another font sits a few px higher) */ return out; };
      const box = (r) => ({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height });
      // A text STRETCHED by its grid row (or a flex row) is taller than its words (25 Nov: a step number in a
      // two-column grid row measured 103px, its words 79px, so it was planned bottom-aligned 24px too low).
      // Its own height is read with align-self: start (grid) / flex-start (flex row), then restored.
      const natural = (el, r) => {
        const ps = el.parentElement ? getComputedStyle(el.parentElement) : null;
        if (!ps) return r;
        const grid = /grid/.test(ps.display); const row = /flex/.test(ps.display) && !/column/.test(ps.flexDirection);
        if (!grid && !row) return r;
        const as = getComputedStyle(el).alignSelf;
        if (!/^(auto|normal|stretch)$/.test(as)) return r;
        const old = el.style.getPropertyValue('align-self'); const pri = el.style.getPropertyPriority('align-self');
        el.style.setProperty('align-self', grid ? 'start' : 'flex-start', 'important');
        const n = el.getBoundingClientRect();
        if (old) el.style.setProperty('align-self', old, pri); else el.style.removeProperty('align-self');
        return n.height < r.height - 1 && Math.abs(n.top - r.top) < 1 ? n : r;
      };
      const sections = [...document.querySelectorAll('main > section, body > section')].map((s, si) => {
        const sr = s.getBoundingClientRect();
        const items = [];
        let order = 0;
        const zOf = (e) => { for (let q = e; q && q !== s; q = q.parentElement) { const cs = getComputedStyle(q); if (cs.position !== 'static' && cs.zIndex !== 'auto') return Number(cs.zIndex) || 0; } return 0; };
        for (const el of s.querySelectorAll('*')) {
          const n0 = items.length; order++;
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 1) continue;
          // A link's own text pieces with their type (25 Nov: a card that IS a link has no text items, so its phone
          // font sizes were unknown and its number and caption were drawn at desktop size on phones).
          if (el.tagName === 'A' && el.innerText.trim()) items.push({ kind: 'link', text: el.innerText, box: box(r), color: st.color, fill: st.backgroundColor, lfont: { px: parseFloat(st.fontSize), upper: st.textTransform === 'uppercase', ls: parseFloat(st.letterSpacing) || 0, weight: st.fontWeight, ul: (parseFloat(st.borderBottomWidth) >= 1 && st.borderBottomStyle !== 'none' && !/rgba\(0, 0, 0, 0\)|transparent/.test(st.borderBottomColor)) || /underline/.test(st.textDecorationLine) }, icon: (() => { const g = el.querySelector('svg'); if (!g || el.querySelectorAll('img').length) return null; const gr = g.getBoundingClientRect(); if (gr.width < 6 || gr.width > 40) return null; return { w: Math.round(gr.width), h: Math.round(gr.height), gap: Math.round(parseFloat(st.columnGap) || 0), svg: g.outerHTML.slice(0, 800) }; })(), /* the link's own type and its arrow icon (26 Nov: a plain e-mail link built as an uppercase text link, 218px for 187; text links 30px short without their arrow) */ chip: parseFloat(st.borderTopLeftRadius) >= 8 && r.height < 64 && ((parseFloat(st.borderTopWidth) >= 1 && st.borderTopStyle !== 'none') || st.backgroundColor !== 'rgba(0, 0, 0, 0)') && !/btn/.test(el.className) ? { fill: st.backgroundColor, radius: st.borderRadius, border: parseFloat(st.borderTopWidth) >= 1 && st.borderTopStyle !== 'none' ? `${st.borderTopWidth} ${st.borderTopStyle} ${st.borderTopColor}` : null, pad: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map((k) => parseFloat(st[k]) || 0), px: parseFloat(st.fontSize), spacing: st.letterSpacing, h: r.height } : null, parts: [...el.querySelectorAll('*')].filter((k) => ownText(k)).map((k) => { const ks = getComputedStyle(k); const kr = k.getBoundingClientRect(); return { kind: 'text', text: k.innerText, box: box(kr), color: ks.color, zi: zOf(k), n: order + [...el.querySelectorAll('*')].indexOf(k) + 1, /* a piece's OWN paint layer (26 Nov: card texts and chips over a card's photo took the link's layer, below the photo, and were stacked BEHIND it) */ pill: ks.backgroundColor !== 'rgba(0, 0, 0, 0)' && kr.height < 64 && parseFloat(ks.borderTopLeftRadius) >= 8 ? { fill: ks.backgroundColor, radius: ks.borderRadius, pad: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map((q) => parseFloat(ks[q]) || 0), border: parseFloat(ks.borderTopWidth) >= 1 && ks.borderTopStyle !== 'none' ? `${ks.borderTopWidth} ${ks.borderTopStyle} ${ks.borderTopColor}` : null, blur: ks.backdropFilter && ks.backdropFilter !== 'none' ? ks.backdropFilter : null } : null, font: { italic: ks.fontStyle === 'italic', px: parseFloat(ks.fontSize), lh: parseFloat(ks.lineHeight) / parseFloat(ks.fontSize) || null, family: ks.fontFamily.split(',')[0].replace(/"/g, '').trim(), upper: ks.textTransform === 'uppercase', spacing: parseFloat(ks.letterSpacing) || 0, nowrap: ks.whiteSpace === 'nowrap', stroke: parseFloat(ks.webkitTextStrokeWidth) > 0 ? { w: parseFloat(ks.webkitTextStrokeWidth), color: ks.webkitTextStrokeColor } : null } }; }) });
          if (el.tagName === 'IMG') { const p = el.parentElement.getBoundingClientRect(); const rr = r.height > 4 ? r : p; const cutOf = (e) => { for (let k = 0, q = e; q && k < 4; k++, q = q.parentElement) { const c = getComputedStyle(q).clipPath; if (c && c !== 'none') return c; } return null; }; const groundOf = (e) => { for (let q = e.parentElement; q; q = q.parentElement) { const c = getComputedStyle(q).backgroundColor; const m = c.match(/[\d.]+/g) ?? []; if (m.length >= 3 && (m.length < 4 || Number(m[3]) > 0.5)) return c; } return 'rgb(255, 255, 255)'; }; const whiteShare = (im) => { try { if (!/^logo-/i.test(decodeURIComponent(String(im.getAttribute('src') ?? '').split('/').pop())) || !im.naturalWidth) return null; const c = document.createElement('canvas'); const k = Math.min(1, 400 / im.naturalWidth); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data; let op = 0; let wh = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; op++; if (Math.min(d[i], d[i + 1], d[i + 2]) > 200 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 40) wh++; } return op ? wh / op : null; } catch { return null; } }; items.push({ kind: 'img', clip: cutOf(el), src: decodeURIComponent(String(el.getAttribute('src') ?? '').split('/').pop()), box: box(rr), pos: st.objectPosition, ground: groundOf(el), white: whiteShare(el) }); }
          // A text's CONTENT box (without its padding): padding-top:10px on a heading is not where its words are.
          const pad = (k) => parseFloat(st[k]) || 0;
          const cbox = () => { const q = ownText(el) ? natural(el, r) : r; return box({ left: q.left + pad('paddingLeft'), top: q.top + pad('paddingTop'), width: q.width - pad('paddingLeft') - pad('paddingRight'), height: q.height - pad('paddingTop') - pad('paddingBottom') }); };
          if (ownText(el) && !el.closest('a')) items.push({ kind: 'text', text: el.innerText, inner: el.innerHTML.slice(0, 800), starts: /^H[1-4]$/.test(el.tagName) ? lineStarts(el) : null, inForm: !!el.closest('form, label, select'), hidden: !!el.closest('[aria-hidden="true"]'), box: cbox(), ty: (() => { try { return st.transform && st.transform !== 'none' ? new DOMMatrix(st.transform).m42 : 0; } catch { return 0; } })(), color: st.color, pill: st.backgroundColor !== 'rgba(0, 0, 0, 0)' && r.height < 64 && parseFloat(st.borderTopLeftRadius) >= 8 ? { fill: st.backgroundColor, radius: st.borderRadius, pad: [pad('paddingTop'), pad('paddingRight'), pad('paddingBottom'), pad('paddingLeft')], border: parseFloat(st.borderTopWidth) >= 1 && st.borderTopStyle !== 'none' ? `${st.borderTopWidth} ${st.borderTopStyle} ${st.borderTopColor}` : null, blur: st.backdropFilter && st.backdropFilter !== 'none' ? st.backdropFilter : null } : null, bar: parseFloat(st.borderLeftWidth) >= 2 && st.borderLeftStyle !== 'none' ? { w: parseFloat(st.borderLeftWidth), color: st.borderLeftColor, pad: parseFloat(st.paddingLeft) || 0 } : null, tag: el.tagName, dot: (() => { const bf = getComputedStyle(el, '::before'); return bf.content !== 'none' && parseFloat(bf.width) > 0 && parseFloat(bf.width) <= 12; })(), font: { italic: st.fontStyle === 'italic', px: parseFloat(st.fontSize), nowrap: st.whiteSpace === 'nowrap', lh: parseFloat(st.lineHeight) / parseFloat(st.fontSize) || null, stroke: parseFloat(st.webkitTextStrokeWidth) > 0 ? { w: parseFloat(st.webkitTextStrokeWidth), color: st.webkitTextStrokeColor, inner: (() => { const k = el.querySelector('span, em, b, i, strong'); if (!k) return null; const ks = getComputedStyle(k); return parseFloat(ks.webkitTextStrokeWidth) > 0 ? null : ks.color; })() } : null, bleed: st.whiteSpace === 'nowrap' && r.width >= innerWidth * 0.9, family: st.fontFamily.split(',')[0].replace(/"/g, '').trim(), upper: st.textTransform === 'uppercase', spacing: parseFloat(st.letterSpacing) || 0 } });
          // A DECORATIVE OUTLINE OVER A PICTURE (26 Nov: a 1px inset frame inside a photo and the round arrow rings on photo
          // cards were read as 'vline' dividers from their right border and planned as 44px shape blocks: SIZE, COLOUR and
          // OVERLAP on every such photo). An element with a border on all four sides, no words and no fill of its own, lying
          // inside a picture, is measured as ONE outline rectangle ('decor': its whole border box, its stroke width, colour
          // and radius). It is planned as a native shape with a transparent fill and that stroke (owner's method), never as a
          // line or a divider. A frame drawn by ::before/::after with an inset and a border is measured the same way.
          const hostImg = (bx) => { for (let q = el; q && q !== s; q = q.parentElement) { const im = [...q.querySelectorAll('img')].find((m) => { const mr = m.getBoundingClientRect(); return mr.left <= bx.left + 2 && mr.top <= bx.top + 2 && mr.right >= bx.right - 2 && mr.bottom >= bx.bottom - 2; }); if (im) return im; } return null; };
          const all4 = (q) => ['Top', 'Right', 'Bottom', 'Left'].every((k) => parseFloat(q[`border${k}Width`]) >= 1 && q[`border${k}Style`] !== 'none');
          const clearFill = (c) => { const m = String(c ?? '').match(/[\d.]+/g) ?? []; return !c || c === 'transparent' || (m.length >= 4 && Number(m[3]) < 0.05); };
          const radPx = (v, w, h) => (/%/.test(String(v)) ? (parseFloat(v) / 100) * Math.min(w, h) : parseFloat(v) || 0);
          // (a HOVER-ONLY element, opacity 0 until hovered, is not drawn: 26 Nov, gallery zoom rings became 14 dividers)
          const unseen = (() => { for (let q = el; q && q !== s; q = q.parentElement) if (parseFloat(getComputedStyle(q).opacity) === 0) return true; return false; })();
          const decor = !unseen && all4(st) && clearFill(st.backgroundColor) && !ownText(el) && !/^(A|BUTTON|INPUT|TEXTAREA|SELECT|IMG|FORM|FIELDSET|LABEL|SECTION)$/.test(el.tagName) && !el.closest('form') && r.width >= 16 && r.height >= 16 ? (() => { const im = hostImg(r); return im || r.height >= 40 ? { kind: 'decor', box: box(r), bw: Math.round(parseFloat(st.borderTopWidth)), stroke: st.borderTopColor, style: st.borderTopStyle, radius: Math.round(radPx(st.borderTopLeftRadius, r.width, r.height)), arrow: (() => { const g = el.querySelector('svg'); if (!g) return null; const gr = g.getBoundingClientRect(); return { w: Math.round(gr.width), h: Math.round(gr.height), color: getComputedStyle(g).color, svg: g.outerHTML.slice(0, 800) }; })(), img: im ? decodeURIComponent(String(im.getAttribute('src') ?? '').split('/').pop()) : null } : null; })() /* an outlined box with no picture (a values grid's border) is the same: one shape with a stroke */ : null;
          if (decor) items.push(decor);
          for (const pe of ['::before', '::after']) {
            const ps = getComputedStyle(el, pe);
            if (ps.content === 'none' || ps.position !== 'absolute' || !all4(ps) || !clearFill(ps.backgroundColor)) continue;
            const pw = parseFloat(ps.width) + parseFloat(ps.borderLeftWidth) + parseFloat(ps.borderRightWidth); const ph = parseFloat(ps.height) + parseFloat(ps.borderTopWidth) + parseFloat(ps.borderBottomWidth); const pl = parseFloat(ps.left); const pt = parseFloat(ps.top);
            if (!(pw >= 16 && ph >= 16) || !Number.isFinite(pl) || !Number.isFinite(pt)) continue;
            const pb = { left: r.left + pl, top: r.top + pt, right: r.left + pl + pw, bottom: r.top + pt + ph };
            const im = hostImg(pb); if (!im) continue;
            items.push({ kind: 'decor', box: { x: pb.left + scrollX, y: pb.top + scrollY, w: pw, h: ph }, bw: Math.round(parseFloat(ps.borderTopWidth)), stroke: ps.borderTopColor, style: ps.borderTopStyle, radius: Math.round(radPx(ps.borderTopLeftRadius, pw, ph)), arrow: false, img: decodeURIComponent(String(im.getAttribute('src') ?? '').split('/').pop()) });
          }
          // Rules: <hr>, a top border (line at the top edge) or a bottom border (line at the bottom edge).
          const bt = parseFloat(st.borderTopWidth) >= 1 && st.borderTopStyle !== 'none' && !decor;
          const bb = parseFloat(st.borderBottomWidth) >= 1 && st.borderBottomStyle !== 'none' && !decor;
          // (with the rule's own COLOUR and thickness: 25 Nov, a card's 2px black top line was built as the theme's faint grey)
          const solidC = (c) => { const m = String(c ?? '').match(/[\d.]+/g) ?? []; return m.length >= 3 && (m.length < 4 || Number(m[3]) > 0.5) ? c : null; };
          if (el.tagName === 'HR') items.push({ kind: 'line', fill: solidC(st.borderTopWidth && parseFloat(st.borderTopWidth) >= 1 ? st.borderTopColor : st.backgroundColor), box: { ...box(r), h: Math.max(1, Math.round(parseFloat(st.borderTopWidth) || r.height || 1)) } });
          else if (bt && r.height > 0) items.push({ kind: 'line', fill: solidC(st.borderTopColor), box: { ...box(r), h: Math.max(1, Math.round(parseFloat(st.borderTopWidth))) } });
          if (bb && el.tagName !== 'A') items.push({ kind: 'line', fill: solidC(st.borderBottomColor), box: { ...box(r), y: r.bottom + scrollY - Math.max(1, Math.round(parseFloat(st.borderBottomWidth))), h: Math.max(1, Math.round(parseFloat(st.borderBottomWidth))) } });
          // A VERTICAL DIVIDER (a right border between two columns of a card; 25 Nov: a card's divider never reached the
          // plan): a thin upright 'vline', planned as a thin shape of its colour. Elements with their own words are left
          // out (a quote's bar belongs to its text).
          if (!decor && !unseen && parseFloat(st.borderRightWidth) >= 1 && st.borderRightStyle !== 'none' && r.height >= 40 && !ownText(el) && el.tagName !== 'A' && !el.closest('form, label, fieldset, select, input, textarea, button')) items.push({ kind: 'vline', fill: solidC(st.borderRightColor), box: { x: r.right + scrollX - Math.round(parseFloat(st.borderRightWidth)), y: r.top + scrollY, w: Math.max(1, Math.round(parseFloat(st.borderRightWidth))), h: r.height } });
          // ACCENT BARS drawn by a pseudo element (a short coloured bar on a card's top line): a thin, absolutely placed
          // ::before/::after with a background colour (25 Nov: five card accent bars were never in the plan).
          for (const pe of ['::before', '::after']) {
            const ps = getComputedStyle(el, pe);
            if (ps.content === 'none' || ps.position !== 'absolute' || !ps.backgroundColor || ps.backgroundColor === 'rgba(0, 0, 0, 0)') continue;
            const pw = parseFloat(ps.width); const ph = parseFloat(ps.height); const pl = parseFloat(ps.left); const pt = parseFloat(ps.top);
            if (!(pw >= 12 && ph > 0 && ph <= 6) || !Number.isFinite(pl) || !Number.isFinite(pt) || parseFloat(ps.borderRadius) >= ph) continue;
            items.push({ kind: 'line', accent: true, fill: ps.backgroundColor, box: { x: r.left + pl + scrollX, y: r.top + pt + scrollY, w: pw, h: ph } });
          }
          // A form as a whole (its phone place is read from it: a form block has no words to match, 25 Nov).
          if (el.tagName === 'FORM') items.push({ kind: 'form', box: box({ left: r.left + pad('paddingLeft'), top: r.top + pad('paddingTop'), width: r.width - pad('paddingLeft') - pad('paddingRight'), height: r.height - pad('paddingTop') - pad('paddingBottom') }) }); // its FIELDS area (a padded form card's padding belongs to its shape)
          const bg = st.backgroundColor !== 'rgba(0, 0, 0, 0)' && !/^(SECTION|MAIN|BODY|HTML|A|BUTTON|SPAN|I|B|EM)$/.test(el.tagName);
          // At phone width a card is as wide as the content (350 of 390): only a box as wide as the SECTION is its
          // background (25 Nov: phone cards were left out and their shapes took an input field's box 2000px away).
          if (bg && r.width > 40 && r.height > 20 && r.width < sr.width - (sr.width < 500 ? 8 : 40)) items.push({ kind: 'box', box: box(r), fill: st.backgroundColor, clip: st.clipPath && st.clipPath !== 'none' ? st.clipPath : null, radius: st.borderRadius && st.borderRadius !== '0px' ? st.borderRadius : null });
          if (items.length > n0) { const zi = zOf(el); for (let k = n0; k < items.length; k++) { items[k].n = order; items[k].zi = zi; } }
        }
        // A gradient the section draws itself (::after / ::before over its photo): the background overlay.
        const grad = ['::after', '::before'].map((p) => getComputedStyle(s, p).backgroundImage).find((v) => /gradient/.test(v ?? '')) ?? null;
        // The section's own GROUND colour (25 Nov: a dark design section was built light; its light card vanished on it).
        const ground = (() => { for (let e = s; e && e !== document.documentElement; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const m = String(c).match(/[\d.]+/g) ?? []; if (m.length >= 3 && (m.length < 4 || Number(m[3]) > 0.9)) return c; } return null; })();
        return { i: si, cls: s.className, top: sr.top + scrollY, height: sr.height, items, grad, ground };
      });
      return sections;
    });
  } finally { if (viaCdp) await tab?.close().catch(() => {}); await browser.close(); }
}

/** Grid lines from a box, with the site's real grid (content left L, width W, column gap cg, row height rh, row gap rg). */
function toGrid(b, ref, g, cg, rg, kind = '') {
  const cw = (g.width - 23 * cg) / 24;
  const cp = cw + cg;
  const rp = g.row + rg;
  const full = b.x <= 2 && b.w >= Math.min(VW, g.left * 2 + g.width) - 4; // the page is 1425 wide beside the scrollbar
  const c1 = full ? 1 : Math.max(1, Math.min(26, 2 + Math.round((b.x - g.left) / cp)));
  // Text and buttons: the right edge rounds UP (a narrower block would wrap the words), with 15% tolerance.
  const fit = /^(text|code|button)$/.test(kind);
  const endCols = (b.x + b.w - g.left + cg) / cp;
  let c2 = full ? 27 : Math.max(c1 + 1, Math.min(27, 2 + (fit ? Math.ceil(endCols - 0.15) : Math.round(endCols))));
  // Never into the right MARGIN column (line 27) for a text or button that ends inside the content (+ half a
  // column): the editor refuses it (the block stays at 26, read-backs and retries cost minutes) and the text
  // was measured as if it were 1440 wide (25 Nov: 46 blocks on 10 pages, each one a row short on the site).
  if (fit && !full && c2 >= 27 && b.x + b.w <= g.left + g.width + cp / 2) c2 = Math.max(c1 + 1, 26);
  // A text at the content's right edge cannot grow right: it grows left to the columns its words need.
  let c1f = c1;
  if (fit && !full) {
    const need = Math.max(1, Math.ceil((b.w + cg) / cp - 0.15)); // n columns hold n*cw + (n-1)*cg pixels
    if (c2 - c1 < need && c2 >= 26) c1f = Math.max(2, c2 - need);
  }
  const y = b.y - ref;
  const r1 = Math.max(1, 1 + Math.round(y / rp));
  const r2 = Math.max(r1 + 1, 1 + Math.round((y + b.h + rg) / rp));
  // How far the element's top sits from its row line (for top/middle/bottom alignment decisions).
  const off = Math.round(y - (r1 - 1) * rp);
  return { col: [c1f, c2], row: [r1, r2], off };
}

/** The native text style for a design text element (owner's rule: H1-H4, P1-P3, Monospace; Scale text above H1). */
export function styleFor(font, spec) {
  if (!font || !font.family) return null; // links and buttons carry no font facts
  const near = (px, table) => Object.entries(table).sort((a, b) => Math.abs(a[1] - px) - Math.abs(b[1] - px))[0][0];
  if (font.family.toLowerCase() === String(spec.headings.font).toLowerCase()) {
    const h = near(font.px, spec.headings.px);
    return { style: h, scale: h === 'Heading 1' && font.px > spec.headings.px['Heading 1'] * 1.12 };
  }
  if (font.upper && font.px <= 13.5) return { style: 'Monospace' };
  return { style: near(font.px, spec.paragraphs.px) };
}
const TAG = { 'Heading 1': ['<h1>', '</h1>'], 'Heading 2': ['<h2>', '</h2>'], 'Heading 3': ['<h3>', '</h3>'], 'Heading 4': ['<h4>', '</h4>'], 'Paragraph 1': ['<p class="sqsrte-large">', '</p>'], 'Paragraph 2': ['<p>', '</p>'], 'Paragraph 3': ['<p class="sqsrte-small">', '</p>'], Monospace: ['<pre>', '</pre>'] };
const CHUNK = /<(h[1-4]|p|pre)\b[^>]*>[\s\S]*?<\/\1>/gi;

/** Re-wraps every heading/paragraph of a text block in the native style of the design element it matches. */
function restyle(html, parts, spec) {
  const chunks = String(html).match(CHUNK);
  if (!chunks) return null;
  const taken = new Set();
  const out = chunks.map((c, k) => {
    const inner = c.replace(/^<[^>]+>/, '').replace(/<\/[^>]+>$/, '');
    const t = norm(inner);
    // ... or the same words without spaces (25 Nov: "<b>+</b>Our players" is "+Our players" in the design and
    // "+ our players" in the plan: no part matched, so the 16px caption kept the native 18px and wrapped taller).
    const fl = (q) => norm(q).replace(/\s+/g, '');
    const free = parts.filter((p) => !taken.has(p)); const pool = free.length ? free : parts;
    const it = pool.find((p) => norm(p.text) === t) ?? pool.find((p) => t && (norm(p.text).includes(t) || t.includes(norm(p.text)))) ?? pool.find((p) => t && fl(p.text) && (fl(p.text) === fl(t) || fl(p.text).includes(fl(t)) || fl(t).includes(fl(p.text))));
    if (it) taken.add(it);
    // A part holding a LINK never becomes Monospace: the editor does not keep a link inside a <pre> (25 Nov: a contact
    // value "facebook.com/..." planned as <pre><a></a></pre> was never written, the refill silently kept other words).
    let st = it ? styleFor(it.font, spec) : null;
    if (st?.style === 'Monospace' && /<a[ >]/i.test(inner)) st = { style: 'Paragraph 3' };
    if (!st) return { html: c, style: null, box: it?.box ?? null, color: it?.color ?? null, bar: it?.bar ?? null };
    const [a, z] = TAG[st.style];
    // A heading whose design size is not its native style's size (a one-off display size) or is outlined keeps
    // that look: finish-section.js gives it one CSS line by block id (desktop), as the owner does for exceptions.
    // Paragraphs too (24 Nov): a 17px design paragraph drawn at the native 18px wraps more and pushes into the
    // button under it. The selector names the paragraph style (P1 / P2 / P3 classes).
    const nat = /^Heading/.test(st.style) ? spec.headings.px[st.style] : /^Paragraph/.test(st.style) ? spec.paragraphs.px[st.style] : null;
    // By POSITION only (nth-child): a built paragraph whose style class differs from the plan still gets the design size
    // (25 Nov: a 16px caption built as a plain paragraph stayed 18px and wrapped 7 lines for the design's 5).
    const SEL = { 'Paragraph 1': 'p', 'Paragraph 2': 'p', 'Paragraph 3': 'p' };
    // An ITALIC design element (26 Nov: the signature "Max Temple", italic in the design, was built upright, ran wider than
    // its 3 columns and wrapped onto 2 lines) keeps its italic, like a one-off size (the site's styles are upright).
    const fix = nat && (Math.abs(it.font.px - nat) / nat > 0.04 || it.font.stroke || it.font.nowrap || it.font.italic) ? { tag: `${SEL[st.style] ?? a.slice(1, 3)}:nth-child(${k + 1})`, px: Math.round(it.font.px * 10) / 10, lh: it.font.lh ? Math.round(it.font.lh * 100) / 100 : null, stroke: it.font.stroke ?? null, nowrap: !!it.font.nowrap, bleed: !!it.font.bleed, fixed: /^Paragraph/.test(st.style), ...(it.font.italic ? { italic: true } : {}) } : null;
    // ACCENT WORDS come back from the design: a part whose words are the design element's but which lost its <em>
    // (25 Nov: a heading once planned as a label lost its orange word "approach" for good) takes the design's markup
    // (accent, line breaks, strong, links only).
    let body = inner;
    // (a <span> accent inside a display word, "Earn <span>Everything</span>", is the same accent: it becomes <em>)
    const dInner = it.inner ? it.inner.replace(/<span\b[^>]*>/gi, '<em>').replace(/<\/span>/gi, '</em>') : null;
    if (st.style !== 'Monospace' && !/<em[\s>]/i.test(inner) && dInner && /<em[\s>]/i.test(dInner) && norm(dInner) === norm(inner)) body = dInner.replace(/<(?!\/?(em|br|strong|b|a)(\s|>|\/))[^>]*>/gi, '').replace(/\s+/g, ' ').trim();
    return { html: a + (st.style === 'Monospace' ? inner.replace(/<\/?(em|strong|b|i)>/gi, '') : body) + z, style: st.style, scale: st.scale, fix, box: it.box, color: it.color ?? null, bar: it.bar ?? null };
  });
  // The design's SPACE between the parts of a text block (label, heading, paragraph): Squarespace's own
  // paragraph margins differ, so a 3-part card text came out ~30px taller or shorter (24 Nov).
  const gaps = out.length > 1 ? out.slice(0, -1).map((o, k) => (o.box && out[k + 1].box ? Math.max(0, Math.round(out[k + 1].box.y - (o.box.y + o.box.h))) : null)) : null;
  // A part NARROWER than the block (a paragraph with its own max-width in the design) keeps that width, or it
  // wraps onto fewer lines on the site (24 Nov: card texts 28px short).
  const wide = Math.max(...out.map((o) => (o.box ? o.box.w : 0)));
  const maxw = out.length > 1 ? out.map((o) => (o.box && o.box.w < wide - 24 && o.box.h > (o.box.w > 0 ? 30 : 0) ? Math.ceil(o.box.w + 2) : null)) : null;
  return { html: out.map((o) => o.html).join(''), styles: out.map((o) => o.style), scale: out.some((o) => o.scale), fonts: out.map((o) => o.fix).filter(Boolean), gaps: gaps?.some((g) => g != null) ? gaps : null, maxw: maxw?.some((w) => w) ? maxw : null, colors: out.length > 1 && new Set(out.map((o) => o.color)).size > 1 ? out.map((o) => o.color ?? null) : null, bars: out.some((o) => o.bar) ? out.map((o) => o.bar ?? null) : null };
}

/** The pixel box a block's (previous) grid place stands for: used to pick the nearest candidate. */
function fromGrid(b, ref, g, cg, rg) {
  const cw = (g.width - 23 * cg) / 24; const cp = cw + cg; const rp = g.row + rg;
  const x = b.col[0] <= 1 ? 0 : g.left + (b.col[0] - 2) * cp;
  const x2 = b.col[1] >= 27 ? VW : g.left + (b.col[1] - 2) * cp - cg;
  return { x, y: ref + (b.row[0] - 1) * rp, w: x2 - x, h: (b.row[1] - b.row[0]) * rp - rg };
}
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const dist = (a, b) => { const p = centre(a); const q = centre(b); return Math.hypot(p.x - q.x, p.y - q.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h); };
const same = (a, b) => Math.abs(a.x - b.x) < 6 && Math.abs(a.y - b.y) < 6 && Math.abs(a.w - b.w) < 8 && Math.abs(a.h - b.h) < 8;

/** Matches a plan block to a design item of its section (returns the item's box or null). `near` is the
 *  block's previous place in pixels: lines, shapes and multi-part texts take the candidate closest to it. */
// A part counts only as WHOLE words of the text ("develop" is not a part of "development").
const wholeIn = (text, t) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(text);

// The pieces of a card link as text candidates (one object per piece, kept, so "used" holds across calls).
const LINK_PIECES = new WeakMap();
const linkPieces = (l) => { if (!LINK_PIECES.has(l)) LINK_PIECES.set(l, (l.parts ?? []).map((q) => ({ ...q, kind: 'text', n: q.n ?? l.n, zi: q.zi ?? l.zi, ofLink: l }))); return LINK_PIECES.get(l); };
function matchBlock(b, items, used, near, exactOnly = false, lastResort = false) {
  const pick = (it) => { used.add(it); return { ...it.box, n: it.n, zi: it.zi }; };
  const free = (k) => items.filter((it) => it.kind === k && !used.has(it));
  if (b.type === 'button') {
    const t = norm(b.text);
    // A shortened label ("Player evaluation") is the design link that CONTAINS its words ("Request a player
    // evaluation"); the design's own words are written back to the plan (24 Nov).
    let it = free('link').find((x) => norm(x.text) === t) ?? free('link').find((x) => norm(x.text).startsWith(t)) ?? free('link').find((x) => t.length > 3 && wholeIn(norm(x.text), t));
    // Different words (25 Nov: the plan's hero button "Send the interest form" vs the design's "Request a player
    // evaluation"): the ONE button-like link of the section left over is this button, with the design's words and place.
    // (Unmatched, it was kept as it was, never checked, and stood on the footer row.)
    if (!it && lastResort) { const btnLike = free('link').filter((x) => !x.chip && x.box && x.box.h >= 34 && x.box.w >= 80); if (btnLike.length === 1) it = btnLike[0]; }
    return it ? { ...pick(it), color: it.color ?? null, bfill: it.fill ?? null, lfont: it.lfont ?? null, icon: it.icon ?? null, chip: it.chip ?? null, linkText: String(it.text).replace(/[→←↗]/g, '').replace(/\s+/g, ' ').trim() } : null;
  }
  // A FORM is the design's form element (measured as kind 'form'): the plan's form gets its design box, so it is placed
  // (25 Nov: the form matched nothing, so the page-data step reported it 'NOT IN THE PLAN' and never placed it).
  if (b.type === 'form') { const it = free('form').sort((p, q) => dist(p.box, near) - dist(q.box, near))[0]; return it ? pick(it) : null; }
  if (b.type === 'image') {
    const lc = (v) => String(v ?? '').toLowerCase(); // "Bloom Cares Logo.png" = "bloom cares logo.png"
    const base = (v) => lc(v).replace(/-dark-parts(?=\.[a-z0-9]+$)/, ''); // a logo's variant for light grounds is the same design picture
    // by its FILE first; else the free picture of the design section nearest its planned place (26 Nov: a gallery's real photos
    // were called 'not in the design' because the design shows other files in those places)
    const it = free('img').find((x) => lc(x.src) === base(b.file)) ?? free('img').find((x) => b.file && lc(x.src).includes(base(b.file).split('.')[0]))
      ?? (exactOnly || !near ? null : free('img').filter((x) => dist(x.box, near) < Math.max(400, (near?.w ?? 0) + (near?.h ?? 0))).sort((p, q) => dist(p.box, near) - dist(q.box, near))[0] ?? null);
    return it ? { ...pick(it), clip: it.clip ?? null, ground: it.ground ?? null, white: it.white ?? null, pos: it.pos ?? null } : null;
  }
  const text = b.type === 'text' ? norm(b.html) : b.type === 'code' ? norm(b.props?.text ?? b.html ?? '') : '';
  if (text) {
    // One element with exactly this text, else every element whose text is part of this block (union box).
    const texts = [...free('text'), ...free('link')];
    const flat = (q) => q.replace(/\s+/g, '');
    const exact = texts.find((x) => x.kind === 'text' && norm(x.text) === text) ?? texts.find((x) => x.kind === 'text' && flat(norm(x.text)) === flat(text)) ?? (exactOnly ? null : texts.find((x) => norm(x.text) === text) ?? texts.find((x) => flat(norm(x.text)) === flat(text))); // links only after the buttons had their pass
    // OWN PART ONLY (25 Nov: a paragraph containing the word "scholarship" took the accent word <em>Scholarship</em>
    // of the HEADING above it as a part: its design box started at the heading's last line and its colour was the
    // accent, so the paragraph was placed ON the heading and coloured orange, and the check called it 2px off).
    // A block is compared with its own part of the design, never with a box that also covers another block's words:
    //   1. the inline pieces inside an element matched as a whole are used up with it;
    const within = (p, q) => { const c = centre(p.box); return c.x >= q.box.x - 2 && c.x <= q.box.x + q.box.w + 2 && c.y >= q.box.y - 2 && c.y <= q.box.y + q.box.h + 2 && p.box.w <= q.box.w + 4; };
    if (exact) { used.add(exact); for (const y of texts) if (y !== exact && y.kind === 'text' && within(y, exact) && wholeIn(norm(exact.text), norm(y.text))) used.add(y); // A card that IS a link: its design box is its WORDS (the union of its pieces), not the link with its padding (25 Nov:
      // level cards measured 124px with the card padding, their words 88px, so the check called correct texts too short).
      if (exact.kind === 'link' && exact.parts?.length) { const ps = exact.parts; const x0 = Math.min(...ps.map((q) => q.box.x)); const y0 = Math.min(...ps.map((q) => q.box.y)); return { x: x0, y: y0, w: Math.max(...ps.map((q) => q.box.x + q.box.w)) - x0, h: Math.max(...ps.map((q) => q.box.y + q.box.h)) - y0, n: exact.n, zi: exact.zi, parts: ps }; }
      return { ...exact.box, n: exact.n, zi: exact.zi, parts: [exact] }; }
    if (exactOnly) return null;
    //   2. a piece that lies inside an element with OTHER words (words that are not in this block) belongs to that
    //      element's block, used or not.
    const everyText = items.filter((it) => it.kind === 'text');
    const foreign = (x) => { const t = norm(x.text); return everyText.some((q) => q !== x && norm(q.text).length > t.length && within(x, q) && wholeIn(norm(q.text), t) && !wholeIn(text, norm(q.text))); };
    // Only parts near the block's previous place (a short word like "01" also appears elsewhere).
    const reach = (x) => { const c = centre(x.box); return c.x > near.x - 200 && c.x < near.x + near.w + 200 && c.y > near.y - 260 && c.y < near.y + near.h + 260; };
    // Parts are TEXT elements only: a link with the same words is the card's own button, not part of the text
    // (25 Nov: a card text took its "Our teams" link and its design box grew from 186px to 308px).
    // A CARD THAT IS A LINK (26 Nov: three photo cards <a class="svc"> with a chip, a heading and a paragraph; their words
    // are only the link's own pieces, so the plan's card texts matched nothing and were "a plan block the approved design
    // has no element for"): the pieces of a free link with two or more pieces are candidate parts too.
    const cardParts = free('link').filter((l) => !l.chip && (l.parts?.length ?? 0) >= 2).flatMap(linkPieces).filter((q) => !used.has(q));
    const textsOnly = [...texts.filter((x) => (x.kind === 'text' || (x.kind === 'link' && !x.chip)) && !foreign(x)), ...cardParts];
    // A one-character part counts when it is a NUMBER (25 Nov: the big "6" of a stat card was left out, so the
    // card's design box was its paragraph only: planned 74px tall, built 142px with the number).
    let parts = textsOnly.filter((x) => { const t = norm(x.text); return (t.length > 1 || /^\d$/.test(t)) && wholeIn(text, t) && reach(x); });
    // Nothing near the old place (the plan's rows were far off): whole-word parts that occur ONCE among the free
    // texts and together cover at least half of the block's words are the block (24 Nov: a level block 775px off).
    if (!parts.length) {
      const all = textsOnly.filter((x) => { const t = norm(x.text); return t.length > 3 && wholeIn(text, t); });
      const unique = all.filter((x) => texts.filter((y) => norm(y.text) === norm(x.text)).length === 1);
      if (unique.length === all.length && all.reduce((n, x) => n + norm(x.text).length, 0) >= text.length * 0.5) parts = all;
    }
    //   3. a short piece whose words are ALREADY covered by the block's longer parts as often as the block has them
    //      (it lies outside those parts) is the same word of another element, not one more part of this block.
    // ... and inside one card, its pieces that lie far apart (a chip at the top of the photo, the heading and paragraph at
    // the bottom) are separate design elements: the block takes the group holding most of its words; a CHIP group above it
    // (a piece drawn as a pill) is returned apart, so the plan can give the chip its own block as the design has it.
    let chipParts = null;
    if (parts.some((q) => q.ofLink)) {
      // the card is ONE unit: its other pieces with words of this block count wherever they are in it (a chip at the top
      // of a tall photo card lies beyond the usual reach of the block's old place)
      for (const q of cardParts) if (!parts.includes(q) && parts.some((p) => p.ofLink && p.ofLink === q.ofLink) && wholeIn(text, norm(q.text)) && (norm(q.text).length > 1 || /^\d$/.test(norm(q.text)))) parts.push(q);
      const groups = [];
      for (const q of [...parts].sort((p, o) => p.box.y - o.box.y)) { const gq = groups[groups.length - 1]; if (gq && q.box.y <= Math.max(...gq.map((z) => z.box.y + z.box.h)) + 48) gq.push(q); else groups.push([q]); }
      if (groups.length > 1) {
        const cover = (gq) => { const w = new Set(); for (const q of gq) for (const t of norm(q.text).split(' ')) if (t && wholeIn(text, t)) w.add(t); return [...w].join('').length; };
        const best = groups.reduce((a, gq) => (cover(gq) > cover(a) || (cover(gq) === cover(a) && gq[0].box.y > a[0].box.y) ? gq : a), groups[0]);
        const rest = groups.filter((gq) => gq !== best).flat();
        if (rest.length && rest.some((q) => q.pill) && rest.every((q) => q.ofLink) && Math.max(...rest.map((q) => q.box.y)) < best[0].box.y) chipParts = rest;
        parts = best;
      }
    }
    const times = (hay, t) => hay.split(t).length - 1;
    parts = parts.filter((x) => { const t = norm(x.text); const longer = parts.filter((q) => q !== x && norm(q.text).length > t.length && !within(x, q) && wholeIn(norm(q.text), t)); return !longer.length || times(text, t) > longer.reduce((n, q) => n + times(norm(q.text), t), 0); });
    if (process.env.DEBUG_MATCH && text.includes(process.env.DEBUG_MATCH)) console.error(`[match] "${text.slice(0, 40)}" near ${JSON.stringify(near)}: ${texts.filter((x) => wholeIn(text, norm(x.text))).map((x) => `"${norm(x.text).slice(0, 20)}" at ${Math.round(x.box.x)},${Math.round(x.box.y)} reach=${reach(x)}`).join("; ")}`);
    if (parts.length) {
      // An inline accent word (<em>Bloom.</em>) has an inline box TALLER than its line (25 Nov: 149px in a 91px heading line,
      // so the text's design box grew by 26px and the check called the right size wrong): a piece whose words are inside a
      // bigger part and whose centre lies in it is that part's, whatever its own box.
      const top = parts.filter((p) => !parts.some((q) => q !== p && norm(q.text).includes(norm(p.text)) && norm(q.text) !== norm(p.text) && (within(p, q) || (q.box.x <= p.box.x && q.box.y <= p.box.y && q.box.x + q.box.w >= p.box.x + p.box.w && q.box.y + q.box.h >= p.box.y + p.box.h))));
      for (const p of parts) used.add(p);
      const xs = top.map((p) => p.box);
      const x = Math.min(...xs.map((q) => q.x)); const y = Math.min(...xs.map((q) => q.y));
      return { x, y, w: Math.max(...xs.map((q) => q.x + q.w)) - x, h: Math.max(...xs.map((q) => q.y + q.h)) - y, parts, n: Math.min(...parts.map((q) => q.n ?? 1e9)), zi: Math.max(...parts.map((q) => q.zi ?? 0)), chipParts };
    }
    return null;
  }
  // Lines and shapes: the free candidate nearest the block's previous place, of a similar size. A box that
  // is only a photo's frame (same box as an image) is not a shape; a line must be at least 60px long.
  // A FRAME shape of the plan (an outline over a picture) is only ever a design outline ('decor'), nearest first.
  if (b.type === 'shape' && b.frame) { const it = free('decor').sort((a, c) => dist(a.box, near) - dist(c.box, near))[0]; return it && dist(it.box, near) < Math.max(600, near.w + near.h) ? { ...pick(it), fill: null, stroke: { w: it.bw, color: it.stroke, style: it.style }, radius: it.radius ? `${it.radius}px` : null, frame: true, arrow: it.arrow ?? null } : null; }
  const kind = b.type === 'line' ? 'line' : b.type === 'shape' ? 'box' : null;
  if (!kind) return null;
  const imgs = items.filter((it) => it.kind === 'img').map((it) => it.box);
  const list = free(kind).filter((it) => (kind === 'line' ? it.box.w >= 60 : !imgs.some((m) => same(m, it.box))));
  const it = list.sort((a, c) => dist(a.box, near) - dist(c.box, near))[0];
  return it && dist(it.box, near) < Math.max(600, near.w + near.h) ? { ...pick(it), fill: it.fill ?? null, clip: it.clip ?? null, radius: it.radius ?? null } : null;
}

/**
 * The LIVE site's own measurements (read-only page view at 1440 wide): the real grid, how far the first
 * section's grid starts below the section top (Squarespace pads the first section by the header's
 * height), and the REAL height of every text at its block width, drawn with the site's own styles.
 */
async function measureSite(urlId, texts, fallbacks = []) {
  const { practiceBrowser, openPracticePage, previewOf } = await import('../../squarespace/practice.js');
  const { hidden, ctx } = await practiceBrowser({ readOnly: true });
  try {
    // A page not built yet has no section to measure in (25 Nov: "Cannot read properties of undefined"): the grid
    // and the text styles are site-wide, so another page of the site that has sections is measured instead.
    let page;
    // (29 Nov: the home page "" counts too, and a page that does not open is skipped, not fatal)
    for (const id of [urlId, ...fallbacks.filter((x) => x != null && x !== urlId)]) {
      try { ({ page } = await openPracticePage(ctx, id)); } catch { page = null; continue; }
      const has = await previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id]')].some((s) => !s.closest('header, footer') && s.querySelector('.fluid-engine'))).catch(() => false);
      if (has) { if (id !== urlId) console.log(`  /${urlId} has no section yet: the site is measured on /${id} (same grid and text styles)`); break; }
      await page.close().catch(() => {}); page = null;
    }
    if (!page) throw new Error('no page of the site has a section to measure in');
    for (let k = 0; k < 5; k++) {
      const fb = await (await previewOf(page).frameElement()).boundingBox();
      if (!fb || Math.abs(fb.width - VW) < 2) break;
      const vp = page.viewportSize();
      await page.setViewportSize({ width: Math.round(vp.width + (VW - fb.width)), height: vp.height });
      await page.waitForTimeout(2500);
    }
    return await previewOf(page).evaluate((list) => {
      const first = [...document.querySelectorAll('section[data-section-id]')].find((s) => !s.closest('header, footer'));
      const g = first.querySelector('.fluid-engine');
      const cs = getComputedStyle(g);
      const cols = cs.gridTemplateColumns.split(' ').map(parseFloat);
      const gap = parseFloat(cs.columnGap);
      const rows = cs.gridTemplateRows.split(' ').map(parseFloat);
      const out = { vw: innerWidth, grid: { left: +(g.getBoundingClientRect().left + cols[0] + gap).toFixed(1), width: +(cols.slice(1, -1).reduce((a, b) => a + b, 0) + gap * (cols.length - 3)).toFixed(1), row: +Math.min(...rows).toFixed(2), rowGap: parseFloat(cs.rowGap) }, headerPad: Math.round(g.getBoundingClientRect().top - first.getBoundingClientRect().top), texts: [] };
      for (const t of list) {
        const box = document.createElement('div');
        box.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;width:${t.width}px`;
        const inner = t.html.split('<pre>').join('<pre><code>').split('</pre>').join('</code></pre>');
        box.innerHTML = `<div class="sqs-block html-block sqs-block-html"><div class="sqs-block-content"><div class="sqs-html-content">${inner}</div></div></div>`;
        // The one-off display sizes the finish step gives by block id (design size, line height, no wrap).
        for (const fx of t.fonts ?? []) for (const e of box.querySelectorAll(fx.tag)) { e.style.setProperty('font-size', fx.px + 'px', 'important'); if (fx.lh) e.style.setProperty('line-height', String(fx.lh), 'important'); if (fx.nowrap) e.style.setProperty('white-space', 'nowrap', 'important'); if (fx.italic) e.style.setProperty('font-style', 'italic', 'important'); }
        // ... and the design's space between its parts (the same lines the finish step writes).
        if (t.maxw) [...box.querySelector('.sqs-html-content').children].forEach((e, k) => { if (t.maxw[k]) e.style.setProperty('max-width', `${t.maxw[k]}px`, 'important'); });
        if (t.gaps) { const kids = [...box.querySelector('.sqs-html-content').children]; kids.forEach((e, k) => { e.style.setProperty('margin-top', '0px', 'important'); e.style.setProperty('margin-bottom', `${k < kids.length - 1 ? (t.gaps[k] ?? 0) : 0}px`, 'important'); }); }
        g.appendChild(box);
        const c = box.querySelector('.sqs-html-content');
        const h = c.getBoundingClientRect().height;
        box.style.width = 'max-content';
        const r = c.getBoundingClientRect();
        out.texts.push({ h: +h.toFixed(1), natW: +r.width.toFixed(1), natH: +r.height.toFixed(1) });
        box.remove();
      }
      // THE SITE'S BUTTON FILLS per colour theme (26 Nov): a hidden Primary and Secondary button inside one section of each
      // theme on this page gets the site's own styles (theme colours AND the site's custom CSS); read, then removed.
      out.buttons = {};
      for (const sec of document.querySelectorAll('section[data-section-theme]')) {
        const th = sec.getAttribute('data-section-theme'); if (!th || out.buttons[th] || sec.closest('header, footer')) continue;
        const host = sec.querySelector('.fluid-engine') ?? sec; const fills = {};
        for (const [k, size] of [['primary', 'medium'], ['secondary', 'large']]) {
          const w = document.createElement('div'); w.className = 'sqs-block button-block sqs-block-button'; w.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden';
          w.innerHTML = `<div class="sqs-block-content"><div class="sqs-block-button-container sqs-block-button-container--center"><a href="#" class="sqs-block-button-element--${size} sqs-button-element--${k} sqs-block-button-element">x</a></div></div>`;
          host.appendChild(w); fills[k] = getComputedStyle(w.querySelector('a')).backgroundColor; w.remove();
        }
        out.buttons[th] = fills;
      }
      return out;
    }, texts);
  } finally { await hidden.close(); }
}

export async function exactPlace(clientId, pageName, { write = false, exactOnly = false, log = console.log } = {}) {
  // exactOnly (26 Nov: a plan written by Claude BY JUDGMENT, data/clients/<id>/design/claude-plan-<page>.json): the plan is
  // NEVER changed; only the design box of each of its own blocks is measured and written to design/exact-<page>.json (the
  // check compares the page with the design through it), each with the plan's own place and nudge.
  // EVERY caller (older chains too) respects a page whose plan Claude wrote and the owner switched on: --write becomes exact-only.
  if (write && fs.existsSync(path.join(jobDir(clientId), 'design', `use-claude-plan-${pageName}`)) && fs.existsSync(path.join(jobDir(clientId), 'design', `claude-plan-${pageName}.json`))) { exactOnly = true; log(`the page's plan is Claude's (design/use-claude-plan-${pageName}): only the design boxes are measured, the plan is not changed`); }
  if (exactOnly) write = false;
  const dir = jobDir(clientId);
  const designFile = path.join(dir, 'design.json');
  const design = readJson(designFile);
  const fonts = readJson(path.join(dir, 'foundation.json'))?.fonts;
  // The site's 5-colour palette (foundation.json: white, light accent, accent, dark accent, black) by the names the page-data
  // blocks use; a colour within a small distance of one of them is that palette colour (its own opacity kept apart).
  const PAL = (readJson(path.join(dir, 'foundation.json'))?.palette ?? []).map((h, k) => ({ name: ['white', 'light', 'accent', 'dark', 'black'][k], rgb: [1, 3, 5].map((o) => parseInt(String(h).slice(o, o + 2), 16)) }));
  const paletteOf = (c) => { const m = (String(c ?? '').match(/[\d.]+/g) ?? []).map(Number); if (m.length < 3) return null; const hit = PAL.map((p) => ({ p, d: Math.hypot(p.rgb[0] - m[0], p.rgb[1] - m[1], p.rgb[2] - m[2]) })).sort((a, b2) => a.d - b2.d)[0]; return { name: hit && hit.d <= 12 ? hit.p.name : null, alpha: m.length >= 4 ? Math.round(m[3] * 100) / 100 : 1, rgb: c }; };
  const frameProps = (x) => { const pc = paletteOf(x.stroke); return { style: 'rectangle', frame: true, colour: pc?.name ?? null, fillAlpha: 0, stroke: { w: x.bw || 1, colour: pc?.name ?? null, alpha: pc?.alpha ?? 1, rgb: x.stroke, style: x.style === 'dashed' ? 'dashed' : 'solid' }, radius: x.radius || 0 }; };
  // The page need not be built (29 Nov 2026, owner: the order is measure -> build): without a built page the site is
  // measured on another page of the site, or from the design + the site grid (server/design/site-measure.js).
  const urlId = readJson(path.join(dir, 'build.json'))?.pages?.[pageName]?.urlId ?? null;
  if (!urlId) log(`"${pageName}" is not built yet (no address in build.json): the site is measured on another page of it, or from the design + the site grid`);
  const slug = pageName === 'home' ? '/' : `/${pageName}`;
  const pg = design.plan.pages.find((p) => p.slug === slug);
  // every plan block's ORIGINAL place in the plan (section, index): the page-data steps remember page blocks by it
  // (desktop-pairs.json "<section>:<index>"); a block that leaves the plan shifts the indexes after it (see the write)
  const origIdx = new Map(); (pg?.sections ?? []).forEach((ps, psi) => ps.blocks.forEach((q, qk) => origIdx.set(q, [psi, qk])));
  const html = fs.readFileSync(path.join(dir, 'design', `free-design-${pageName}.html`), 'utf8');
  // The design is laid out at the SITE's page width (content left + width + right margin; 1425 beside the
  // preview's scrollbar), so its boxes are where the site's grid can put them.
  const gL = readJson(path.join(dir, 'foundation-status.json'))?.grid;
  const dsecs = await measureDesign(html, path.join(dir, 'files'), VW, { layout: gL?.left && gL?.width ? gL.left * 2 + gL.width : null });

  // ---- 0. A section with a photo behind its content becomes a SECTION BACKGROUND (owner's method): the
  // full-width photo block and its gradient code block leave the plan; the photo, its crop and the gradient
  // are kept on the section (update-design.js uploads it, finish-section.js writes the gradient by section id).
  const GRAD = /background(?:-image)?\s*:\s*((?:linear|radial)-gradient\([\s\S]*?\)(?:\s*,\s*(?:linear|radial)-gradient\([\s\S]*?\))*)\s*[;}]/i;
  for (const [si, s] of pg.sections.entries()) {
    const photo = s.blocks.find((b) => b.type === 'image' && b.col[0] <= 1 && b.col[1] >= 27);
    // A section converted in an EARLIER run (its photo block is gone) still gets the design's gradient when it
    // has none (24 Nov: the gradient a design section draws itself was missed on converted sections).
    if (!photo && s.background?.file && !s.background.overlay) {
      const g = dsecs.find((d) => d.items.some((it) => it.kind === 'img' && String(it.src).toLowerCase() === String(s.background.file).toLowerCase()))?.grad ?? null;
      if (g) { log(`section ${si + 1}: background gradient from the design`); if (write) s.background.overlay = g; }
    }
    if (!photo) continue;
    const scrim = s.blocks.find((b) => b.type === 'code' && /gradient/i.test(b.html ?? '') && b.col[0] <= 1 && b.col[1] >= 27);
    const pos = dsecs.flatMap((d) => d.items).find((it) => it.kind === 'img' && String(it.src).toLowerCase() === String(photo.file).toLowerCase())?.pos;
    const overlay = (scrim ? (String(scrim.html).match(GRAD)?.[1] ?? null) : null) ?? dsecs.find((d) => d.items.some((it) => it.kind === 'img' && String(it.src).toLowerCase() === String(photo.file).toLowerCase()))?.grad ?? null;
    log(`section ${si + 1}: photo "${photo.file}" -> section background${overlay ? ' + design gradient' : ''}`);
    if (write) { s.background = { type: 'image', file: photo.file, position: pos ?? '50% 50%', overlay: overlay ?? s.background?.overlay ?? null }; s.blocks = s.blocks.filter((b) => b !== photo && b !== scrim); }
  }

  // ---- 0b. A text block that is ONLY links, each one a text LINK of the design (an <a> standing on its own, not
  // words inside a paragraph), is one tertiary BUTTON per link (conversion rule 1: "every underlined text link with
  // an arrow is a BUTTON block with style tertiary"). 25 Nov: two text links were planned as ONE text block of two
  // headings; it matched parts of the heading above it and was built on top of that heading.
  {
    const dlinks = dsecs.flatMap((d) => d.items).filter((it) => it.kind === 'link');
    const words = (v) => norm(String(v ?? '').replace(/[\u2190-\u21ff]/g, ' '));
    for (const [si, s] of pg.sections.entries()) {
      for (const b of [...s.blocks]) {
        if (b.type !== 'text' || !Array.isArray(b.col) || !Array.isArray(b.row)) continue;
        const html = String(b.html ?? '');
        const links = [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], text: words(m[2]) })).filter((l) => l.text);
        if (!links.length || words(html.replace(/<a\b[\s\S]*?<\/a>/gi, ' '))) continue; // words outside the links: a real text
        const hits = links.map((l) => dlinks.find((it) => words(it.text) === l.text));
        if (hits.some((h) => !h) || new Set(hits).size !== hits.length) continue;
        log(`section ${si + 1}: a text of ${links.length} link(s) only ("${links.map((l) => l.text).join('", "').slice(0, 70)}") -> ${links.length} tertiary button(s)`);
        if (!write) continue;
        s.blocks.splice(s.blocks.indexOf(b), 1, ...links.map((l, k) => ({ type: 'button', text: String(hits[k].text).replace(/[\u2190-\u21ff]/g, '').replace(/\s+/g, ' ').trim(), link: l.href, style: 'tertiary', col: [b.col[0], Math.min(26, b.col[0] + 5)], row: [b.row[0] + 2 * k, b.row[0] + 2 * k + 2] })));
      }
    }
  }

  // ---- 1. match every plan block to its design element; columns; native text styles
  const words = (s) => s.blocks.map((b) => norm(b.html ?? b.text ?? b.props?.text ?? '')).filter(Boolean);
  const work = []; const changes = []; const unmatched = []; const usedBySection = new Map();
  const dropBlocks = new Set(); // plan blocks that are not in the design (removed from the plan on --write)
  let lastDs = -1;
  // COPIES OF A PART OF ANOTHER BLOCK leave the plan BEFORE the sections are matched (26 Nov: wrong section matches had
  // copied the parts of whole age-group blocks into other sections as single texts; those copies then took the design's
  // texts first and a real section was called a leftover). A single-part text whose words are exactly one part of a
  // text block with two or more parts (anywhere on the page) is such a copy.
  {
    const partsOf = (h) => (String(h ?? '').match(CHUNK) ?? []).map((c) => norm(c)).filter(Boolean);
    // (only parts of multi-part blocks in an ADJACENT plan section, never its own (card numbers "01" beside their card texts are real): 26 Nov, a short eyebrow "Brewster, NY" was
    // removed as a 'copy' of a badge caption four sections away, and every block of its section was paired wrongly)
    const multiOf = (pj) => new Set([pg.sections[pj - 1], pg.sections[pj + 1]].filter(Boolean).flatMap((ps) => ps.blocks.filter((q) => q.type === 'text' && partsOf(q.html).length >= 2).flatMap((q) => partsOf(q.html))));
    for (const [pj, ps] of pg.sections.entries()) for (const q of [...ps.blocks]) {
      if (q.type !== 'text') continue; const p = partsOf(q.html); if (p.length !== 1 || !multiOf(pj).has(p[0])) continue;
      unmatched.push(`section ${pj + 1}: text "${p[0].slice(0, 26)}" (a copy of one part of another text block; removed from the plan)`);
      ps.blocks.splice(ps.blocks.indexOf(q), 1); // gone from this run's matching; written without it on --write
    }
    // ... and a long single-part text (40+ characters: a description, never a label) whose words a LATER section holds, or
    // an earlier block of its own section: copies were made in the section BEFORE the one they belong to, and appended
    // after the original in the same section.
    const flatOf = (q) => (partsOf(q.html).length === 1 ? partsOf(q.html)[0].replace(/[^a-z0-9]+/g, '') : null);
    for (const [pj, ps] of pg.sections.entries()) for (const q of [...ps.blocks]) {
      if (q.type !== 'text') continue; const w = flatOf(q); if (!w || w.length < 40) continue;
      const later = pg.sections.slice(pj + 1, pj + 2).some((ls) => ls.blocks.some((o) => o.type === 'text' && flatOf(o) === w)); // (the NEXT section only)
      const before = ps.blocks.slice(0, ps.blocks.indexOf(q)).some((o) => { const f = o.type === 'text' ? flatOf(o) : null; return !!f && (f === w || (w.startsWith(f) && w.length - f.length <= 20)); }); // (a copy may carry a link's words after the text)
      if (!later && !before) continue;
      unmatched.push(`section ${pj + 1}: text "${w.slice(0, 26)}" (the same words as a block ${later ? 'of a later section' : 'before it'}; removed from the plan)`);
      ps.blocks.splice(ps.blocks.indexOf(q), 1);
    }
  }
  // Columns need only the grid's content box, which the foundation measured.
  const g0 = readJson(path.join(dir, 'foundation-status.json'))?.grid;
  if (!g0) throw new Error('no measured grid: run the foundation spacing step first');
  const ACCENT = (() => { const n = {}; for (const d of dsecs) for (const it of d.items) if (it.kind === 'text' && it.tag === 'EM') n[it.color] = (n[it.color] ?? 0) + 1; return Object.entries(n).sort((p, q) => q[1] - p[1])[0]?.[0] ?? null; })();
  for (const [si, s] of pg.sections.entries()) {
    const ws = words(s);
    let best = null; let bestScore = -1;
    for (const ds of dsecs) {
      if (ds.i < lastDs) continue;
      // Only texts no earlier plan section has taken; a tie goes FORWARD to the next design section (a word
      // list in an intro must not hold the section that really has that content, 24 Nov).
      const taken = usedBySection.get(ds.i) ?? new Set();
      const all = norm(ds.items.filter((x) => x.text && !taken.has(x)).map((x) => x.text).join(' '));
      const score = ws.filter((w) => all.includes(w.slice(0, 30))).length;
      if (score > bestScore || (score === bestScore && score > 0 && best && best.i === lastDs && ds.i > lastDs)) { best = ds; bestScore = score; }
    }
    if (!best || (ws.length && bestScore === 0)) { log(`section ${si + 1}: no matching design section; left as it is`); continue; }
    // ONE plan section over TWO design sections (24 Nov: a gallery's tab strip and its first gallery were one
    // plan section; matched to the strip only, the gallery kept old rows: +1193px). When this section's words
    // continue in the NEXT design section and the next plan section does not claim it, both are one.
    const nx = dsecs.find((d) => d.i === best.i + 1);
    if (nx && ws.length && !usedBySection.has(nx.i)) {
      const allNx = norm(nx.items.filter((x) => x.text).map((x) => x.text).join(' '));
      // only words that are NOT already in its own design section count (26 Nov: an intro whose list repeats the age-group
      // names of the next design section spanned it, though every one of those words was in the intro itself)
      const allBest = norm(best.items.filter((x) => x.text).map((x) => x.text).join(' '));
      const mine = ws.filter((w) => allNx.includes(w.slice(0, 30)) && !allBest.includes(w.slice(0, 30))).length
        // ... plus its PICTURES that are in the next design section and not in its own (26 Nov: a gallery's tab strip and
        // its gallery are one plan section; the tab words are in the strip itself, the pictures only in the gallery)
        + s.blocks.filter((b) => b.type === 'image' && b.file).filter((b) => { const k = String(b.file).toLowerCase().replace(/-dark-parts(?=\.[a-z0-9]+$)/, ''); const has = (d) => d.items.some((x) => x.kind === 'img' && String(x.src ?? '').toLowerCase() === k); return has(nx) && !has(best); }).length;
      // ... and NO later plan section claims it as well or better (26 Nov: an intro listing four age groups "spanned" the
      // first age-group section; that section's own plan section then took the next design section, and the 10U-12U
      // section was called a leftover while it is real design content)
      const theirs = Math.max(0, ...pg.sections.slice(si + 1).map((ps) => words(ps).filter((w) => allNx.includes(w.slice(0, 30))).length));
      if (mine > 0 && mine > theirs) {
        log(`section ${si + 1}: spans design sections ${best.i + 1} and ${nx.i + 1} (${mine} of its texts there, a later plan section at most ${theirs})`);
        best = { ...best, height: nx.top + nx.height - best.top, items: [...best.items, ...nx.items], grad: best.grad ?? nx.grad, merged: nx.i };
        usedBySection.set(nx.i, new Set());
      }
    }
    if (process.env.DEBUG_SECTIONS) log(`[sections] plan ${si + 1} -> design ${best.i + 1}${best.merged != null ? ` + ${best.merged + 1}` : ''} (${bestScore} of ${ws.length} texts)`);
    lastDs = best.merged ?? best.i;
    const used = usedBySection.get(best.i) ?? new Set(); usedBySection.set(best.i, used);
    const firstUse = used.size === 0;
    const cg = s.gap?.column ?? 11; const rg = s.gap?.row ?? 11;
    const boxes = new Array(s.blocks.length).fill(null);
    // EXACT TEXTS FIRST (24 Nov): a short label ("Develop") must not be taken as a part of a longer text
    // that merely contains the word ("development"); the longer text's partial match comes after.
    for (const [bi, b] of s.blocks.entries()) if (b.type === 'text' || b.type === 'code') boxes[bi] = matchBlock(b, best.items, used, fromGrid(b, best.top, g0, cg, rg), true);
    for (const pass of [['button', 'image', 'form'], ['text', 'code'], ['line', 'shape']]) {
      for (const [bi, b] of s.blocks.entries()) if (pass.includes(b.type) && !boxes[bi]) boxes[bi] = matchBlock(b, best.items, used, fromGrid(b, best.top, g0, cg, rg));
      // then the last resort for buttons whose words matched no design link (after every button had its own words' turn)
      for (const [bi, b] of s.blocks.entries()) if (b.type === 'button' && pass.includes('button') && !boxes[bi]) boxes[bi] = matchBlock(b, best.items, used, fromGrid(b, best.top, g0, cg, rg), false, true);
    }
    // A CHIP INSIDE A CARD LINK (26 Nov): the plan's card text held the chip's number ("<p>01</p><h2>Consultations</h2><p>…")
    // while the design draws the chip "01 Consultations" as its own pill at the top of the photo. The chunks whose words are
    // only the chip's leave the card text, and the chip becomes its own text block (native style from the design: a small
    // uppercase label = Monospace; its pill is drawn by the finish step from the design's chip).
    for (const [bi, b] of [...s.blocks.entries()]) {
      const bx = boxes[bi]; if (b.type !== 'text' || !bx?.chipParts?.length) continue;
      const chunks = String(b.html ?? '').match(CHUNK) ?? [];
      const chipW = norm(bx.chipParts.map((q) => q.text).join(' ')); const keptW = norm((bx.parts ?? []).map((q) => q.text).join(' '));
      const out = chunks.filter((c) => { const t = norm(c); return t && wholeIn(chipW, t) && !wholeIn(keptW, t); });
      if (out.length === chunks.length) continue; // (no chunk of the chip in the card text: the chip is still added, below)
      const chip = bx.chipParts.find((q) => q.pill) ?? bx.chipParts[0];
      const words = String(chip.text ?? '').replace(/\s+/g, ' ').trim();
      if (!words || pg.sections.some((ps) => ps.blocks.some((q) => q !== b && norm(q.html ?? q.text ?? '') === norm(words)))) continue;
      if (out.length) b.html = chunks.filter((c) => !out.includes(c)).join('');
      const r = restyle(`<p>${words.replace(/[<>&]/g, ' ')}</p>`, [chip], fonts);
      s.blocks.push({ type: 'text', html: r?.html ?? `<pre>${words.replace(/[<>&]/g, ' ')}</pre>`, col: [1, 2], row: [1, 2], valign: 'top', exact: true, noDot: true });
      boxes.push({ ...chip.box, n: chip.n, zi: chip.zi, parts: [chip] }); for (const q of bx.chipParts) used.add(q);
      log(`section ${si + 1}: the chip "${words}" of a card link was part of a card text: its own text block now (the card text keeps "${norm(b.html).slice(0, 30)}")`);
    }
    // DISPLAY WORDS the plan forgot (25 Nov: a hero's giant outlined word "In action", decorative and aria-hidden in the
    // design, was never in the plan, so the built hero had no display word at all): an outlined word of 100px or more
    // that no plan block took is added to the plan as a full-width heading (the finish step draws it outlined, sized with
    // the window and BEHIND the other blocks).
    for (const x of best.items) {
      if (x.kind !== 'text' || used.has(x) || !x.font?.stroke || !(x.font.px >= 100)) continue;
      const words = String(x.text ?? '').replace(/\s+/g, ' ').trim();
      if (!words || pg.sections.some((ss) => ss.blocks.some((q) => norm(q.html ?? q.text ?? q.props?.text ?? '') === norm(words)))) continue; // anywhere on the page (a closing word can be its own plan section)
      const nb = { type: 'text', html: `<h1>${words.replace(/[<>&]/g, ' ')}</h1>`, col: [1, 27], row: [1, 2], valign: 'top', exact: true, behind: true };
      log(`section ${si + 1}: display word "${words}" was not in the plan: added (full width, behind)`);
      s.blocks.push(nb); boxes.push({ ...x.box, parts: [x] }); used.add(x);
    }
    // DESIGN ELEMENTS THE PLAN DOES NOT HAVE (25 Nov: a card caption and five card accent bars never reached the plan, so
    // no check could miss them): accent bars and short texts of the design that no plan block took join the plan.
    {
      const flatW = (v) => norm(v).replace(/[^a-z0-9]+/g, '');
      const planWords = s.blocks.map((q) => flatW(q.html ?? q.text ?? q.props?.text ?? '')).join('|');
      const inside = (p) => boxes.some((bb) => bb && bb.parts && p.box.x + p.box.w / 2 >= bb.x && p.box.x + p.box.w / 2 <= bb.x + bb.w && p.box.y + p.box.h / 2 >= bb.y && p.box.y + p.box.h / 2 <= bb.y + bb.h);
      for (const x of best.items) {
        if (used.has(x)) continue;
        if (x.kind === 'line' && x.accent && x.box.w >= 12) {
          // An accent bar the plan ALREADY has (added by an earlier run) takes that plan line, nearest first; only a bar
          // with no plan line is added (25 Nov: every run added the bars again and dropped the card lines as strays).
          const mine = s.blocks.map((q, k) => ({ q, k })).filter(({ q, k }) => q.type === 'line' && q.accent && !boxes[k]);
          if (mine.length) {
            const nearOf = ({ q }) => { const f = fromGrid(q, best.top, g0, cg, rg); return f ? Math.hypot(f.x - x.box.x, f.y - x.box.y) : 1e9; };
            const { k } = mine.sort((a, b) => nearOf(a) - nearOf(b))[0];
            boxes[k] = { ...x.box, n: x.n, zi: x.zi, fill: x.fill }; used.add(x);
            continue;
          }
          s.blocks.push({ type: 'line', col: [1, 2], row: [1, 2], valign: 'top', exact: true, accent: x.fill });
          boxes.push({ ...x.box, n: x.n, zi: x.zi, fill: x.fill }); used.add(x);
          log(`section ${si + 1}: accent bar ${Math.round(x.box.w)}x${Math.round(x.box.h)}px at ${Math.round(x.box.x)},${Math.round(x.box.y - best.top)} was not in the plan: added as a line`);
        } else if (x.kind === 'decor') {
          // A FRAME / RING over a picture (owner's method, 26 Nov): ONE native shape the size of the design's outline, with a
          // transparent fill and the outline's stroke (width, palette colour, opacity), layered above the picture. A shape
          // the plan already has for it (a frame, or a "divider" an earlier run made of the outline's right edge) takes it.
          const mine = s.blocks.map((q, k) => ({ q, k })).filter(({ q, k }) => q.type === 'shape' && (q.frame || q.divider) && !boxes[k]);
          const props = frameProps(x);
          let k = -1;
          if (mine.length) { const nearOf = ({ q }) => { const f = fromGrid(q, best.top, g0, cg, rg); return f ? Math.hypot(f.x + f.w / 2 - (x.box.x + x.box.w / 2), f.y - x.box.y) : 1e9; }; k = mine.sort((a, c) => nearOf(a) - nearOf(c))[0].k; const q = s.blocks[k]; const was = q.divider ? 'divider' : 'frame'; delete q.divider; Object.assign(q, props); if (was === 'divider') log(`section ${si + 1}: the 1px "divider" shape of an outline over ${x.img ?? 'its box'} becomes its frame shape (${Math.round(x.box.w)}x${Math.round(x.box.h)}px, transparent fill, ${x.bw}px stroke)`); }
          else { s.blocks.push({ type: 'shape', col: [1, 2], row: [1, 2], valign: 'top', exact: true, ...props }); k = s.blocks.length - 1; boxes.push(null); log(`section ${si + 1}: ${props.radius ? 'ring' : 'frame'} ${Math.round(x.box.w)}x${Math.round(x.box.h)}px over ${x.img ?? 'its box'} was not in the plan: added as a shape (transparent fill, ${x.bw}px stroke)`); }
          boxes[k] = { ...x.box, n: x.n, zi: x.zi, fill: null, stroke: { w: x.bw, color: x.stroke, style: x.style }, radius: x.radius ? `${x.radius}px` : null, frame: true, arrow: x.arrow ?? null }; used.add(x);
          continue;
        } else if (x.kind === 'vline' && x.box.h >= 40) {
          // a vertical divider: a thin shape of its colour (one the plan already has takes it, nearest first)
          const mine = s.blocks.map((q, k) => ({ q, k })).filter(({ q, k }) => q.type === 'shape' && q.divider && !boxes[k]);
          if (mine.length) {
            const nearOf = ({ q }) => { const f = fromGrid(q, best.top, g0, cg, rg); return f ? Math.hypot(f.x - x.box.x, f.y - x.box.y) : 1e9; };
            const { k } = mine.sort((a, b) => nearOf(a) - nearOf(b))[0];
            boxes[k] = { ...x.box, n: x.n, zi: x.zi, fill: x.fill }; used.add(x);
            continue;
          }
          s.blocks.push({ type: 'shape', col: [1, 2], row: [1, 2], valign: 'top', exact: true, divider: true });
          boxes.push({ ...x.box, n: x.n, zi: x.zi, fill: x.fill }); used.add(x);
          log(`section ${si + 1}: divider ${Math.round(x.box.w)}x${Math.round(x.box.h)}px at ${Math.round(x.box.x)},${Math.round(x.box.y - best.top)} was not in the plan: added as a thin shape`);
        } else if (x.kind === 'text' && !x.inForm && !x.hidden && !x.font?.stroke) {
          const w = flatW(x.text);
          if (w.length < 3 || planWords.includes(w) || inside(x)) continue;
          // never from a MERGED design section (its texts belong to another plan section), never words another plan
          // section already holds (26 Nov: wrongly merged sections copied a whole age-group section's texts into the plan twice)
          if (best.merged != null || pg.sections.some((ps, pj) => pj !== si && ps.blocks.some((q) => flatW(q.html ?? q.text ?? q.props?.text ?? '').includes(w)))) continue;
          // A SHORT plan text that matched nothing and whose words are only PART of this design text (26 Nov: gallery
          // captions planned "Poolside lounge", the design's caption "01 Poolside lounge"): that plan block takes this
          // element and its words (its page block is kept and refilled), instead of a second block beside it.
          const shortOf = s.blocks.map((q, k) => ({ q, k })).filter(({ q, k }) => q.type === 'text' && !boxes[k] && norm(q.html ?? '') && norm(q.html).split(' ').length <= 6 && wholeIn(norm(x.text), norm(q.html)))
            .sort((a, c) => { const f = (z) => { const g = fromGrid(z.q, best.top, g0, cg, rg); return g ? Math.hypot(g.x - x.box.x, g.y - x.box.y) : 1e9; }; return f(a) - f(c); })[0];
          if (shortOf) { const words = String(x.text).replace(/\s+/g, ' ').trim().replace(/[<>&]/g, ' '); log(`section ${si + 1}: text "${norm(shortOf.q.html).slice(0, 30)}" takes the design's element "${words.slice(0, 30)}" (its words were only part of it)`); shortOf.q.html = `<p>${words}</p>`; boxes[shortOf.k] = { ...x.box, n: x.n, zi: x.zi, parts: [x] }; used.add(x); continue; }
          s.blocks.push({ type: 'text', html: `<p>${String(x.text).trim().replace(/[<>&]/g, ' ')}</p>`, col: [1, 2], row: [1, 2], valign: 'top', exact: true });
          boxes.push({ ...x.box, n: x.n, zi: x.zi, parts: [x] }); used.add(x);
          log(`section ${si + 1}: text "${String(x.text).trim().slice(0, 30)}" was not in the plan: added`);
        }
      }
    }
    // A CHIP of a card link the plan does not have at all (26 Nov: the cards' "01 Residential" chips were never in the plan):
    // once a plan text took the card's words, the card's pill pieces become their own text blocks (Monospace, with the pill).
    for (const l of best.items.filter((q) => q.kind === 'link' && !q.chip && (q.parts?.length ?? 0) >= 2)) {
      const ps = linkPieces(l); if (!ps.some((q) => used.has(q))) continue;
      for (const q of ps) {
        const words = String(q.text ?? '').replace(/\s+/g, ' ').trim();
        if (!q.pill || used.has(q) || !words || best.merged != null || pg.sections.some((ps2) => ps2.blocks.some((z) => norm(z.html ?? z.text ?? '') === norm(words)))) continue;
        s.blocks.push({ type: 'text', html: `<p>${words.replace(/[<>&]/g, ' ')}</p>`, col: [1, 2], row: [1, 2], valign: 'top', exact: true, noDot: true });
        boxes.push({ ...q.box, n: q.n, zi: q.zi, parts: [q] }); used.add(q); for (const z of ps) if (z !== q && (z.box.x + z.box.w / 2 >= q.box.x - 2 && z.box.x + z.box.w / 2 <= q.box.x + q.box.w + 2 && z.box.y + z.box.h / 2 >= q.box.y - 2 && z.box.y + z.box.h / 2 <= q.box.y + q.box.h + 2)) used.add(z);
        log(`section ${si + 1}: the chip "${words}" of a card link was not in the plan: added as its own text block`);
      }
    }
    const found = boxes.filter(Boolean);
    if (!found.length) { log(`section ${si + 1}: nothing of it matched design section ${best.i + 1}; left as it is`); continue; }
    const sec = { si, s, best, firstUse, cg, rg, blocks: [], stripTop: firstUse ? null : Math.min(...found.map((b) => b.y)) };
    // THE SECTION'S THEME FOLLOWS THE DESIGN'S GROUND (25 Nov: a black design section was planned "light"; its light card
    // and the whole dark band were gone on the page). Only a section without a background photo, only clear cases.
    if (best.ground && !s.background?.file && firstUse) {
      const m = String(best.ground).match(/[\d.]+/g) ?? []; const L = m.length >= 3 ? (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 : 0.5;
      const want = L < 0.2 && s.theme !== 'black' ? 'black' : L > 0.8 && s.theme === 'black' ? 'white' : null;
      if (want) { changes.push(`section ${si + 1}: theme ${s.theme ?? '-'} -> ${want} (the design's ground is ${best.ground})`); if (write) s.theme = want; }
    }
    for (const [bi, b] of s.blocks.entries()) {
      const bx = boxes[bi];
      const label = `${b.type}${b.component ? ':' + b.component : ''} "${norm(b.html ?? b.text ?? b.props?.text ?? b.file ?? '').slice(0, 26)}"`;
      // A shape matching nothing in a section whose photo is the SECTION BACKGROUND is a leftover photo overlay
      // (the design's gradient is now the background overlay): it leaves the plan, so it cannot hold extra rows.
      // a stray LINE leaves the plan too (25 Nov: two leftover rules 30 rows below the content kept a section 383px tall)
      // (only in a section that has its design section to itself: in a second plan section of the same design section the
      // place-based search looks in the wrong half, 26 Nov: a real callout card was about to leave the plan)
      if (!bx && (b.type === 'shape' || b.type === 'line') && !firstUse) { unmatched.push(`section ${si + 1}: ${label} (no design box found in this part of its design section; kept)`); continue; }
      if (!bx && (b.type === 'shape' || b.type === 'line')) { unmatched.push(`section ${si + 1}: ${label} (not in the design; removed from the plan)`); if (write) dropBlocks.add(b); continue; }
      // A TEXT THE DESIGN DRAWS INSIDE ITS FORM (the consent line above the submit button) leaves the plan once the page's form
      // has that field (form-fields.mjs writes design/form-set-<page>.json): the form block draws it, a text block would repeat it.
      if (bx && b.type === 'text' && bx.parts?.length && bx.parts.every((q) => q.inForm) && fs.existsSync(path.join(dir, 'design', `form-set-${pageName}.json`))) { unmatched.push(`section ${si + 1}: ${label} (drawn inside the design's form: the form has it; removed from the plan)`); if (write) dropBlocks.add(b); continue; }
      // A DUPLICATE (26 Nov): a text that matched no design element here, whose very words another plan block holds (in this
      // or another section, and that one matched), is a copy made by a wrong section match: it leaves the plan.
      if (!bx && b.type === 'text') { const w = norm(b.html ?? b.text ?? ''); if (w && pg.sections.some((ps) => ps.blocks.some((q) => q !== b && q.type === 'text' && norm(q.html ?? q.text ?? '') === w))) { unmatched.push(`section ${si + 1}: ${label} (a copy of another plan block's words with no design element here; removed from the plan)`); if (write) dropBlocks.add(b); continue; } }
      if (!bx) { if (!(b.type === 'code' && !norm(b.html))) { unmatched.push(`section ${si + 1}: ${label}`); (sec.extra ??= []).push({ type: b.type, text: norm(b.html ?? b.text ?? b.props?.text ?? b.file ?? '').slice(0, 60), col: b.col ?? null, row: b.row ?? null }); } continue; }
      // A CODE block carries the design element's own transform inside it (translateY(.1em) of a closing word): its
      // block stands where the element is laid out, not where the transform moved it (25 Nov: 23px lower, so the fit step
      // moved the block a row down every round and the section grew by a row).
      if (b.type === 'code' && bx.parts?.length === 1 && bx.parts[0].ty) { const ty = bx.parts[0].ty; boxes[bi] = { ...bx, y: bx.y - ty }; }
      const it = { b, bx: boxes[bi], label, was: `c${b.col.join('-')} r${b.row.join('-')}`, html: null, single: false };
      if (b.type === 'button' && b.style === 'tertiary') it.color = bx.color ?? null;
      if (b.type === 'button' && bx.chip) it.pill = { ...bx.chip, chip: true }; // a CHIP link: drawn as the design's pill by block id // a text link's design colour (checked on the site)
      // LOGO CONTRAST (owner, 25 Nov: "the logo's white part sits on a white background, so the logo is broken"): a
      // logo with white parts (more than 1% of its visible pixels) on a LIGHT ground (the design colour under it) uses
      // its "-dark-parts" variant (white parts in ink, logo-dark-parts.mjs, made here when missing); on a dark ground
      // the original. The design itself may show the original there: the built page must still read.
      if (b.type === 'image' && b.file && bx.white != null) {
        const lum = (c) => { const m = String(c ?? '').match(/[\d.]+/g) ?? []; return m.length >= 3 ? (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 : 0; };
        const orig = String(b.file).replace(/-dark-parts(?=\.[a-z0-9]+$)/i, '');
        const variant = orig.replace(/\.png$/i, '') + '-dark-parts.png';
        const want = lum(bx.ground) > 0.6 && bx.white > 0.01 ? variant : orig;
        if (want !== b.file) {
          changes.push(`section ${si + 1}: logo "${b.file}" -> "${want}" (${Math.round(bx.white * 100)}% white parts on a ${lum(bx.ground) > 0.6 ? 'light' : 'dark'} ground)`);
          if (write) {
            const lf = path.join(dir, 'logos', want);
            if (want === variant && !fs.existsSync(lf)) { const { spawnSync } = await import('node:child_process'); const { fileURLToPath } = await import('node:url'); const r = spawnSync(process.execPath, [fileURLToPath(new URL('../../squarespace/logo-dark-parts.mjs', import.meta.url)), clientId, orig], { encoding: 'utf8', timeout: 120000 }); log(`  ${String(r.stdout).trim() || 'logo variant NOT made: ' + String(r.stderr).slice(0, 200)}`); }
            if (fs.existsSync(lf)) b.file = want; else unmatched.push(`section ${si + 1}: logo variant ${want} missing: the logo keeps its file`);
          }
        }
      }
      // Native text style of every heading/paragraph from the design element's font (owner's rule).
      if (fonts && bx.parts?.length && (b.type === 'text' || (b.type === 'code' && b.component === 'eyebrow'))) {
        if (b.type === 'code') {
          if (styleFor(bx.parts[0].font, fonts)?.style === 'Monospace') { it.html = `<pre>${b.props?.text ?? ''}</pre>`; it.toText = true; }
        } else { const r = restyle(b.html, bx.parts, fonts); it.html = r?.html ?? b.html; it.scale = !!r?.scale; it.fonts = r?.fonts?.length ? r.fonts : null; it.gaps = r?.gaps ?? null; it.maxw = r?.maxw ?? null; it.colors = r?.colors ?? null; it.bars = r?.bars ?? null; }
        it.color = bx.parts[0]?.color ?? null; // the design text colour (checked against the built one)
        // A label the design draws as a PILL (its own rounded background): finish-section writes the same pill by
        // block id (25 Nov: a white label stood on a light section without its black pill: unreadable).
        // (one part, or a pill part that holds all the others: a chip "<b>01</b> Consultations" is the chip and its number)
        const pillPart = bx.parts.length === 1 ? bx.parts[0] : bx.parts.find((q) => q.pill && bx.parts.every((z) => z === q || (z.box.x + z.box.w / 2 >= q.box.x - 2 && z.box.x + z.box.w / 2 <= q.box.x + q.box.w + 2 && z.box.y + z.box.h / 2 >= q.box.y - 2 && z.box.y + z.box.h / 2 <= q.box.y + q.box.h + 2))) ?? null;
        it.pill = pillPart?.pill ?? null;
        // A PILL LABEL's design box is its WORDS (26 Nov: a 34-36px chip with 16px side padding was compared with the built
        // words: "OFF x +18 y +20, height 29 vs 36" on every chip): the line of words, centred in the pill as the design's
        // flex chip draws it, without the side padding; the pill's own height is kept for the pill drawn around the label.
        if (it.pill && pillPart?.font?.px) {
          const f = pillPart.font; const lb = f.px * (f.lh || 1.2);
          const pad = Array.isArray(it.pill.pad) ? it.pill.pad : [0, 0, 0, 0];
          const inPad = pillPart.ofLink; // a card link's piece is its full box (padding included); a text item is already its content box
          if (bx.h > lb + 6) { it.pill = { ...it.pill, h: Math.round(bx.h) }; it.bx = { ...bx, y: bx.y + (bx.h - lb) / 2, h: lb, ...(inPad ? { x: bx.x + pad[3], w: bx.w - pad[1] - pad[3] } : {}) }; }
        }
        it.mono = String(it.html ?? '').startsWith('<pre>');
        // Any Monospace part (not only a block that starts with one) loses the global dot when the design has none (25 Nov:
        // card subtitles "Building the foundation" under a heading got an orange dot the design does not draw).
        it.noDot = /<pre[\s>]/i.test(String(it.html ?? '')) && !bx.parts.some((p) => p.dot);
        // One line = less than 1.5 of ITS line height (25 Nov: a 2-line heading at line height 0.9 measured 122px for a
        // 66px font and counted as one line under "px x 1.9", so it was planned 1 line tall).
        it.single = bx.parts.length === 1 && bx.h < (bx.parts[0].font?.px ?? 16) * Math.min(1.27, bx.parts[0].font?.lh || 1.27) * 1.5;
        // A one-line text ending at the content's right edge is right-aligned in its block.
        it.right = it.single && bx.x + bx.w >= g0.left + g0.width - 4 && bx.x > g0.left + g0.width / 2;
      } else if (b.type === 'text') it.html = b.html;
      // A text with a quote BAR is gridded from the bar's edge: the bar and its padding are inside the block, left of the
      // words (25 Nov: a quote's words stood 59px left of the design when the bar was drawn outside the block).
      const barW = it.bars?.some(Boolean) ? Math.max(...it.bars.filter(Boolean).map((q) => q.w + q.pad)) : 0;
      // A <pre> part holding a LINK is planned as Paragraph 3 whatever made the html (25 Nov: a contact value planned
      // "<pre><a>facebook.com/...</a></pre>" with no measured design parts never reached the rule in restyle(); the
      // editor does not keep a link inside a <pre>, so the refill failed round after round).
      if (b.type === 'text') { const h0 = String(it.html ?? b.html ?? ''); const h1 = h0.replace(/<pre>((?:(?!<\/pre>)[\s\S])*?<a[\s>](?:(?!<\/pre>)[\s\S])*?)<\/pre>/gi, '<p class="sqsrte-small">$1</p>'); if (h1 !== h0) { it.html = h1; changes.push(`section ${si + 1}: ${it.label ?? 'text'}: a linked part <pre> -> Paragraph 3 (the editor keeps no link in a <pre>)`); } }
      it.cols = toGrid(barW ? { ...bx, x: bx.x - barW, w: bx.w + barW } : bx, 0, g0, cg, rg, b.type).col; // a logo narrower than its cells' rounding is drawn at its design size by finish-section (frame may overflow its cell)
      sec.blocks.push(it);
    }
    // A LOGO, and the badge SHAPE holding it, gets at least its design width in whole columns (25 Nov, by eye: a 72px
    // logo planned in ONE 44px column was sized 72x84 by CSS and cut by its block, so the monogram lost its "B"). Its rows
    // hold its design height too (it.hold, below). The finish step then sizes its frame inside the block, never past it.
    {
      const cp0 = (g0.width - 23 * cg) / 24 + cg;
      const logoIt = (q) => q.b.type === 'image' && (q.b.fit === 'fit' || /(^|[/\\])logo-/i.test(String(q.b.file ?? '')));
      const logos = sec.blocks.filter(logoIt);
      const holds = (q) => q.b.type === 'shape' && logos.some((L) => L.bx.x >= q.bx.x - 4 && L.bx.y >= q.bx.y - 4 && L.bx.x + L.bx.w <= q.bx.x + q.bx.w + 4 && L.bx.y + L.bx.h <= q.bx.y + q.bx.h + 4);
      for (const q of sec.blocks) {
        if (!(logoIt(q) || holds(q)) || !q.cols || q.cols[0] <= 1 || q.cols[1] >= 27) continue;
        const need = Math.max(1, Math.ceil((q.bx.w + cg) / cp0 - 0.04)); // n columns hold n*cw + (n-1)*cg pixels
        if (q.cols[1] - q.cols[0] < need) q.cols = q.cols[0] + need <= 26 ? [q.cols[0], q.cols[0] + need] : [Math.max(2, 26 - need), 26];
        // rows: only a LOGO holds its design height; a shape keeps the design's own rows (its frame is sized by CSS) (26 Nov:
        // a card holding a logo rounded up to an extra row, the buttons under it moved, the section grew 145px)
        if (logoIt(q)) q.hold = true;
      }
    }
    work.push(sec);
  }

  // ---- 2. the live site: real grid, header offset, real text heights at each block's width
  const cw = (cg) => (g0.width - 23 * cg) / 24;
  // A block's real pixel width; one that starts in the left or ends in the right MARGIN column is as wide as
  // that column reaches (25 Nov: every block ending at line 27 was measured 1440 wide, so a two-line text was
  // planned one row tall, the site grew the row and every block below it moved down ~40px).
  const LW = g0.left * 2 + g0.width;
  const spanPx = (c, cg) => {
    if (c[1] >= 27 && c[0] <= 1) return VW;
    if (c[1] < 27 && c[0] > 1) return (c[1] - c[0]) * cw(cg) + (c[1] - c[0] - 1) * cg;
    const x1 = c[0] <= 1 ? 0 : g0.left + (c[0] - 2) * (cw(cg) + cg);
    const x2 = c[1] >= 27 ? LW : g0.left + (c[1] - 2) * (cw(cg) + cg) - cg;
    return x2 - x1;
  };
  // A FULL-WIDTH text (the design box spans the window: the closing display word) is never measured or narrowed: as a
  // "one-line text" it was squeezed into the content columns and right-aligned (25 Nov: the closing word started 157px
  // in and was cut, instead of spanning the window).
  const fullW = (it) => (it.cols[0] <= 1 && it.cols[1] >= 27) || !!it.fonts?.some((q) => q.bleed);
  const texts = work.flatMap((sec) => sec.blocks.filter((it) => it.html && !fullW(it)).map((it) => ({ it, sec, html: it.html, width: Math.round(it.single ? spanPx(it.cols, sec.cg) : Math.min(spanPx(it.cols, sec.cg), it.bx.w + 1)) })));
  // ^ A text of several lines is measured at the DESIGN's width (at most its block's): the finish step narrows a text
  // that wraps onto fewer lines than the design to that width, so its rows must hold the design's lines (25 Nov: a
  // heading planned on 1 line was narrowed to its 2 design lines, grew its rows and pushed its whole section 50px down).
  const fstatusFile = path.join(dir, 'foundation-status.json');
  const tryPages = measurePages(urlId, Object.values(readJson(path.join(dir, 'build.json'))?.pages ?? {}).map((p) => p.urlId), g0);
  let site = null;
  if (tryPages.length) {
    try { site = await measureSite(tryPages[0], texts.map((t) => ({ html: t.html, width: t.width, fonts: t.it.fonts ?? null, gaps: t.it.gaps ?? null, maxw: t.it.maxw ?? null })), tryPages.slice(1)); }
    catch (e) { if (!noSectionError(e)) throw e; log(`no page of the site has a section yet (tried ${tryPages.map((p) => `/${p}`).join(', ')})`); }
  }
  if (site) {
    // kept for a later page that has no section to measure in yet (its header offset and button fills)
    if (write) { const fs0 = readJson(fstatusFile, {}); fs0.siteMeasure = siteCache(site); fs.writeFileSync(fstatusFile, JSON.stringify(fs0, null, 1)); }
  } else {
    site = siteFromDesign(texts, { grid: g0, cache: readJson(fstatusFile, {})?.siteMeasure ?? null });
    log(`MEASURED FROM THE DESIGN + THE SITE GRID (no built section on the site yet): every text as tall as in the design (the site styles are the design's); grid from foundation-status.json${g0.measuredOn ? ` (${g0.measuredOn})` : ''}; header offset ${site.headerPad}px (${site.headerFrom}); button fills ${Object.keys(site.buttons).length ? 'from the last real measurement' : 'by the accent rule'}`);
  }
  const g = site.grid;
  log(`site at ${site.vw}px: content ${g.left}px + ${g.width}px, rows ${g.row}px + ${g.rowGap}px gap; the first section's grid starts ${site.headerPad}px below its top (header)`);
  texts.forEach((t, k) => { t.it.real = site.texts[k]; });
  if (site.buttons && Object.keys(site.buttons).length) log(`site button fills by colour theme: ${Object.entries(site.buttons).map(([th, f]) => `${th} primary ${f.primary} / secondary ${f.secondary}`).join('; ')}`);
  // A one-line text must stay one line: widen its columns to its real width.
  for (const t of texts) {
    const { it, sec } = t; if (!it.single || !it.real || fullW(it)) continue;
    const need = Math.ceil((it.real.natW + sec.cg) / (cw(sec.cg) + sec.cg) - 0.02);
    if (it.cols[1] - it.cols[0] < need) { if (it.cols[0] + need <= 26) it.cols = [it.cols[0], it.cols[0] + need]; else { it.cols = [Math.max(2, 26 - need), 26]; it.right = true; } }
    it.real.h = it.real.natH;
  }

  // ---- 3. rows and vertical alignment from the measured boxes and the REAL heights
  let maxErr = 0;
  for (const sec of work) {
    const { si, s, best, rg } = sec;
    const rp = g.row + rg;
    const pad = si === 0 ? site.headerPad : 0;
    const ref = sec.firstUse ? best.top + pad : sec.stripTop - rp; // y = 0 is the top of the section's grid
    // The design section's own rows (as the section row count below): a text whose rows would end below them
    // starts higher and is nudged down instead, so the SECTION keeps the design's height (25 Nov: a giant word
    // that overflows its strip in the design, clipped there, made the strip one row taller on the site).
    { const nx = work.find((w) => w !== sec && w.best.i === best.i && !w.firstUse && w.stripTop > (sec.firstUse ? best.top : sec.stripTop)); const endY = nx ? nx.stripTop - (g.row + nx.rg) : best.top + best.height; sec.fitRows = Math.max(1, Math.round(((sec.firstUse ? endY - best.top - pad : endY - sec.stripTop + rp) + rg) / rp)); }
    for (const it of sec.blocks) {
      const { b, bx } = it;
      const y = bx.y - ref; const h = bx.h;
      let row; let valign = null; let err = 0;
      if (it.html && it.real) {
        // A text that wraps onto FEWER lines on the site than in the design is narrowed by the finish step until it has
        // the design's lines (finish-section.js, same tolerance): its rows hold the design's height, or the narrowed
        // text grows its rows and pushes the whole section down (25 Nov: +50px under a heading).
        if (!it.single && it.real.h < h - Math.max(6, h * 0.12)) it.real.h = h;
        // The EDITOR grows a text block whose words come within ~13-18px of its rows' bottom by one row, and pushes every
        // block under it down (25 Nov: a 133px heading planned 4 rows = 146px was grown to 5 rows; the whole section moved
        // 40px). Rows keep 18px to spare for multi-line texts.
        const need = Math.max(1, Math.ceil((it.real.h + rg + (it.single ? 0 : 18)) / rp - 0.04));
        const rt = Math.max(1, 1 + Math.round(y / rp)); const eTop = Math.abs((rt - 1) * rp - y);
        const yb = y + h; const rb = 1 + Math.round((yb + rg) / rp); const eBot = Math.abs(((rb - 1) * rp - rg) - yb);
        // Third choice: centred in its rows (best for one-line labels).
        const bhT = need * rp - rg; const rm = Math.max(1, 1 + Math.round((y + h / 2 - bhT / 2) / rp)); const eMid = Math.abs((rm - 1) * rp + bhT / 2 - (y + h / 2));
        if (eMid + 2 < Math.min(eTop, eBot)) { row = [rm, rm + need]; valign = 'center'; err = eMid; }
        else if (eBot + 2 < eTop && rb - need >= 1) { row = [rb - need, rb]; valign = 'bottom'; err = eBot; } else { row = [rt, rt + need]; valign = 'top'; err = eTop; }
      } else if (b.type === 'text' && h > 0) {
        // A text with no site measurement (full width): its rows HOLD its whole height (rounded up). Rounded to
        // the nearest row it was 2px short, the editor grew the block by a row and the section with it (25 Nov:
        // closing word strips 263px for a 202px design, on every page that has one).
        const need = Math.max(1, Math.ceil((h + rg) / rp - 0.04));
        const r1 = Math.max(1, 1 + Math.round(y / rp));
        row = [r1, r1 + need]; valign = 'top'; err = Math.abs((r1 - 1) * rp - y);
      } else if (b.type === 'line') {
        let bestL = null;
        for (const r of [Math.floor(y / rp) - 1, Math.floor(y / rp), Math.floor(y / rp) + 1].filter((q) => q >= 0)) for (const [al, off] of [['top', 0], ['center', g.row / 2], ['bottom', g.row]]) { const e = Math.abs(r * rp + off - y); if (!bestL || e < bestL.e) bestL = { e, row: [r + 1, r + 2], al }; }
        row = bestL.row; valign = bestL.al; err = bestL.e;
      } else if (b.type === 'button') {
        const centre = y + h / 2; const bh = 2 * rp - rg;
        const r1 = Math.max(1, 1 + Math.round((centre - bh / 2) / rp)); row = [r1, r1 + 2];
        // A button has no vertical alignment and is as tall as its rows: what whole rows cannot give is a small CSS nudge (by block id).
        const dy = Math.round(centre - ((r1 - 1) * rp + bh / 2)); it.nudge = Math.abs(dy) > 6 ? dy : 0; err = it.nudge ? 0 : Math.abs(dy);
      } else {
        // A CODE block grows to hold its content like a text (25 Nov: a 187px closing word strip planned 5 rows = 185px was
        // grown to 6 by the editor and the section came out 100px taller): its rows HOLD its height (rounded up).
        const r1 = Math.max(1, 1 + Math.round(y / rp)); row = (it.hold || b.type === 'code' || b.type === 'form') ? [r1, Math.max(r1 + Math.max(1, Math.ceil((h + rg - (it.hold ? 0 : rp / 3)) / rp)), /* a code or form a few px taller than its rows only stretches them; a whole row more makes the section 39px taller (26 Nov) */ b.type === 'code' ? 1 + Math.ceil((y + h + rg - rp / 3) / rp) : 0)] : [r1, Math.max(r1 + 1, 1 + (b.type === 'code' ? Math.ceil((y + h + rg) / rp - 0.04) : Math.round((y + h + rg) / rp)))]; err = Math.abs((r1 - 1) * rp - y);
      }
      if (b.type === 'text' && row && sec.fitRows && row[1] - 1 > sec.fitRows && row[0] > 1) { const k = Math.min(row[0] - 1, row[1] - 1 - sec.fitRows); row = [row[0] - k, row[1] - k]; it.lift = k; }
      const col = it.fonts?.some((q) => q.bleed) ? [1, 27] : it.cols;
      // (a CODE block too: a backdrop word starts where the design draws it, not at its column line; 25 Nov: -72px)
      if ((it.single || b.type === 'button' || b.type === 'code') && col[0] > 1) {
        const cp = (g0.width - 23 * sec.cg) / 24 + sec.cg;
        const nx = it.right ? Math.round(bx.x + bx.w - (g0.left + (col[1] - 2) * cp - sec.cg)) : Math.round(bx.x - (g0.left + (col[0] - 2) * cp));
        it.nudgeX = Math.abs(nx) > 6 ? nx : 0;
      }
      // What rows and alignment cannot give (a few pixels) becomes a small desktop-only nudge by block id.
      if (b.type !== 'button' && (!(b.col[0] <= 1 && b.col[1] >= 27) || it.lift)) {
        const blockTop = (row[0] - 1) * rp; const blockH = (row[1] - row[0]) * rp - rg;
        const ch = it.html && it.real ? it.real.h : b.type === 'line' ? 1 : h;
        const placedTop = valign === 'bottom' ? blockTop + blockH - ch : valign === 'center' ? blockTop + (blockH - ch) / 2 : blockTop;
        const target = valign === 'bottom' ? y + h - ch : valign === 'center' ? y + h / 2 - ch / 2 : y;
        let res = Math.round(target - placedTop);
        // A nudge of more than half a row means the block stands on the wrong row: it moves by whole rows and keeps only
        // the rest as a nudge (25 Nov: blocks planned with +24..+49px nudges were moved a row by the page-data fit step,
        // which does not count the nudge, and their sections grew by a row). Lifted texts keep their nudge on purpose.
        // Never above row 1: a block whose design top is above the grid (in the header's padding) keeps its rows and the
        // rest as a nudge (25 Nov: a 276px backdrop word was moved "up a row" from row 1, lost a row at its end, held only
        // 224px, and grew the section 54px, every block under it low).
        if (!it.lift && Math.abs(res) > rp / 2) { const k = Math.round(res / rp); if (row[0] + k >= 1) { row = [row[0] + k, row[1] + k]; res -= k * rp; } }
        it.nudge = Math.abs(res) > 6 ? res : 0; if (it.nudge) err = 0;
      }
      it.place = { col, row, valign, err: Math.round(err) };
      maxErr = Math.max(maxErr, err);
      const now = `c${col.join('-')} r${row.join('-')}${valign ? ' ' + valign : ''}`;
      if (now !== `${it.was}${b.valign ? ' ' + b.valign : ''}` || (it.html && it.html !== b.html)) changes.push(`section ${si + 1}: ${it.label} ${it.was} -> ${now} (off ${Math.round(err)}px)${it.toText ? '; eyebrow -> native Monospace' : ''}${it.noDot ? '; no dot' : ''}${it.right ? '; right-aligned' : ''}${it.nudge ? `; nudge ${it.nudge}px` : ''}`);
      if (b.type === 'button' && bx.linkText && norm(bx.linkText) !== norm(b.text)) changes.push(`section ${si + 1}: button label "${b.text}" -> "${bx.linkText}" (the design's words)`);
      if (write) {
        b.col = col; b.row = row;
        if (b.type === 'button' && bx.linkText) b.text = bx.linkText;
        // THE BUTTON STYLE KIND whose fill on THIS SITE, in this section's colour theme, is the design's (owner's method: the
        // three global button styles; 26 Nov: "about us" and "view the gallery", solid ink in the design, were planned
        // Secondary because the old rule took only a gold fill for Primary, and this site's Secondary is an outline: built
        // transparent). The site's own fills per theme are measured on the page (measureSite: site.buttons); without them
        // the old rule stays (the design's accent fill = Primary, any other solid fill = Secondary).
        if (b.type === 'button' && /^(primary|secondary)$/.test(b.style ?? '') && bx.bfill) {
          const rgbs = (v) => (String(v).match(/[0-9.]+/g) ?? []).map(Number); const [r1, g1, b1, a1 = 1] = rgbs(bx.bfill);
          let kind = null; const T = site.buttons?.[s.theme];
          if (T?.primary && T?.secondary) { const far = (c) => { const [r2, g2, b2, a2 = 1] = rgbs(c); if ((a1 < 0.5) !== (a2 < 0.5)) return 1e6; return a1 < 0.5 ? 0 : Math.hypot(r1 - r2, g1 - g2, b1 - b2); }; const dp = far(T.primary); const ds = far(T.secondary); if (Math.min(dp, ds) < 1e6) kind = dp === ds ? b.style : dp < ds ? 'primary' : 'secondary'; }
          if (!kind && ACCENT) { const [r2, g2, b2] = rgbs(ACCENT); kind = a1 < 0.5 ? 'secondary' : Math.hypot(r1 - r2, g1 - g2, b1 - b2) < 60 ? 'primary' : 'secondary'; }
          if (kind && kind !== b.style) { changes.push(`section ${si + 1}: button "${b.text}" ${b.style} -> ${kind} (the design's fill ${bx.bfill}; the site's ${kind} fill here ${T?.[kind] ?? 'by the accent rule'})`); b.style = kind; }
        }
        if (valign) { b.valign = valign; b.exact = true; } else { delete b.valign; delete b.exact; }
        if (it.toText) { b.type = 'text'; delete b.component; delete b.props; }
        if (it.html) b.html = it.html;
        if (it.noDot) b.noDot = true; else delete b.noDot;
        if (it.scale) b.scaleText = true;
        if (it.right) b.alignRight = true; else delete b.alignRight;
        if (it.nudge) b.nudgeY = it.nudge; else delete b.nudgeY;
      }
    }
    // A BUTTON UNDER ITS TEXT (owner, 25 Nov: a card's link sat outside and below its card): when the real text is
    // taller than the design leaves room for, the button would overlap it. The button moves down to the row where the
    // text ends (layout rule: a button starts on or below the grid line where the text above it ends), its target in
    // the check moves with it, and every shape that holds the button in the design grows by the same rows.
    {
      const rpx = g.row + rg;
      const colsMeet = (P, Q) => P.place.col[0] < Q.place.col[1] && Q.place.col[0] < P.place.col[1];
      for (const B of sec.blocks.filter((q) => q.place && q.b.type === 'button')) {
        const above = sec.blocks.filter((T) => T !== B && T.place && T.html && T.bx.y + T.bx.h <= B.bx.y + 2 && colsMeet(T, B) && T.place.row[1] > B.place.row[0] && T.place.row[0] < B.place.row[0]);
        if (!above.length) continue;
        const k = Math.max(...above.map((T) => T.place.row[1])) - B.place.row[0];
        if (k <= 0 || k > 3) continue;
        const holders = sec.blocks.filter((S) => S.place && S.b.type === 'shape' && S.bx.x <= B.bx.x + 2 && S.bx.y <= B.bx.y + 2 && S.bx.x + S.bx.w >= B.bx.x + B.bx.w - 2 && S.bx.y + S.bx.h >= B.bx.y + B.bx.h - 2);
        B.place.row = [B.place.row[0] + k, B.place.row[1] + k]; B.bx = { ...B.bx, y: B.bx.y + k * rpx }; B.nudge = 0;
        for (const S of holders) { S.place.row = [S.place.row[0], Math.max(S.place.row[1], B.place.row[1])]; S.bx = { ...S.bx, h: S.bx.h + k * rpx }; if (write) S.b.row = S.place.row; }
        if (write) { B.b.row = B.place.row; delete B.b.nudgeY; }
        changes.push(`section ${si + 1}: ${B.label} moved ${k} row(s) down, under its text (now r${B.place.row.join('-')})${holders.length ? `; ${holders.length} shape(s) holding it grow to r${holders[0].place.row[1]}` : ''}`);
      }
    }
    // Texts and buttons that overlap now although they did not in the design: a problem to look at.
    const tb = sec.blocks.filter((it) => it.place && (it.html || it.b.type === 'button'));
    for (let a = 0; a < tb.length; a++) for (let c = a + 1; c < tb.length; c++) {
      const A = tb[a]; const B = tb[c];
      // What the words really cover (a short one-line text does not fill its block).
      const ext = (X) => { const cwp = (g0.width - 23 * sec.cg) / 24; const l = g0.left + (X.place.col[0] - 2) * (cwp + sec.cg); const r = g0.left + (X.place.col[1] - 2) * (cwp + sec.cg) - sec.cg; const w = X.single && X.real ? X.real.natW : r - l; return X.right ? [r - w, r] : [l, l + w]; };
      const [a1, a2] = ext(A); const [b1, b2] = ext(B);
      const cols = a1 < b2 - 1 && b1 < a2 - 1;
      const rows = A.place.row[0] < B.place.row[1] && B.place.row[0] < A.place.row[1];
      const inDesign = A.bx.y < B.bx.y + B.bx.h - 2 && B.bx.y < A.bx.y + A.bx.h - 2 && A.bx.x < B.bx.x + B.bx.w && B.bx.x < A.bx.x + A.bx.w;
      if (cols && rows && !inDesign) changes.push(`section ${si + 1}: OVERLAP ${A.label} and ${B.label} (the real text is taller than the design leaves room for)`);
    }
    // A design section shared by several plan sections: each ends where the NEXT one starts (24 Nov: the first
    // took the whole design section's height).
    const endOf = (q) => { const nx = work.find((w) => w !== q && w.best.i === q.best.i && !w.firstUse && w.stripTop > (q.firstUse ? q.best.top : q.stripTop)); return nx ? nx.stripTop - (g.row + nx.rg) : q.best.top + q.best.height; };
    sec.end = endOf(sec);
    const gridH = sec.firstUse ? sec.end - best.top - pad : sec.end - sec.stripTop + rp;
    // never fewer rows than the lowest block of the PLAN ends on (matched or not: 26 Nov, a gallery section went 30 -> 5 rows
    // while its unmatched pictures stood on rows 9-28)
    const rows = Math.max(Math.round((gridH + rg) / rp), ...sec.blocks.filter((it) => it.place).map((it) => it.place.row[1] - 1), ...s.blocks.filter((b) => Array.isArray(b.row) && !sec.blocks.some((it) => it.b === b && it.place)).map((b) => b.row[1] - 1)); // (placed blocks count with their NEW place)
    if (s.rows !== rows) { changes.push(`section ${si + 1}: rows ${s.rows ?? '?'} -> ${rows} (design section ${Math.round(best.height)}px)`); if (write) s.rows = rows; }
  }
  log(`${changes.length} change(s); largest offset from the design ${Math.round(maxErr)}px:`);
  for (const c of changes) log(`  ${c}`);
  if (unmatched.length) { log(`${unmatched.length} block(s) not matched (kept as they are):`); for (const u of unmatched) log(`  ${u}`); }
  // What the automatic check compares the built page with: every block's design box (px, from its section's top).
  const writeExact = () => fs.writeFileSync(path.join(dir, 'design', `exact-${pageName}.json`), JSON.stringify([...work.map((sec) => { const rp = g.row + sec.rg; const top = sec.firstUse ? sec.best.top : sec.stripTop - rp; return { section: sec.si + 1, background: sec.s.background ?? null, ground: sec.best.ground ?? null, height: sec.firstUse ? sec.end - sec.best.top : sec.end - sec.stripTop + rp, rows: sec.s.rows, extra: sec.extra ?? null, blocks: sec.blocks.filter((it) => it.place && (!exactOnly || origIdx.has(it.b))).map((it) => ({ type: it.b.type, text: norm(it.html ?? it.b.html ?? it.b.text ?? ''), x: Math.round(it.bx.x), y: Math.round(it.bx.y - top), w: Math.round(it.bx.w), h: Math.round(it.bx.h), noDot: !!it.noDot, right: !!it.right, nudge: exactOnly ? (it.b.nudgeY || 0) : (it.nudge || 0), nudgeX: exactOnly ? (it.b.nudgeX || 0) : (it.nudgeX || 0), fonts: it.fonts ?? null, gaps: it.gaps ?? null, maxw: it.maxw ?? null, colors: it.colors ?? null, bars: it.bars ?? null, fill: it.bx?.fill ?? null, stroke: it.b.type === 'shape' && it.b.frame ? { ...(it.b.stroke ?? {}), w: it.bx?.stroke?.w ?? it.b.stroke?.w ?? 1, color: it.bx?.stroke?.color ?? it.b.stroke?.rgb ?? null } : null, frame: !!it.b.frame, arrow: it.b.type === 'shape' && it.b.frame ? (it.bx?.arrow ?? null) : null, clip: it.bx?.clip ?? null, radius: it.bx?.radius ?? null, fit: it.b.type === 'image' ? (it.b.fit ?? 'cover') : null, color: it.color ?? null, pill: it.pill ?? null, starts: (it.bx?.parts ?? []).filter((q) => q.starts?.length).map((q) => q.starts), ems: (String(it.html ?? it.b.html ?? '').match(/<em[ >]/gi) ?? []).length, bfill: it.bx?.bfill ?? null, lfont: it.b.type === 'button' ? (it.bx?.lfont ?? null) : null, icon: it.b.type === 'button' ? (it.bx?.icon ?? null) : null, layer: (it.fonts?.some((q) => q.bleed && q.stroke) || (it.b.type === 'code' && it.bx?.parts?.[0]?.font?.stroke)) ? [-1, 0] : it.bx?.n != null ? [it.bx.zi ?? 0, it.bx.n] : null, file: it.b.file ?? null, pos: it.b.type === 'image' ? (it.bx?.pos ?? null) : null, place: exactOnly ? { ...it.place, col: it.b.col, row: it.b.row, valign: it.b.valign ?? null } : it.place })) }; }), ...pg.sections.map((_, si) => si).filter((si) => !work.some((w) => w.si === si)).map((si) => ({ section: si + 1, unmatched: true, rows: pg.sections[si].rows, blocks: [] }))], null, 1));
  if (exactOnly) { writeExact(); log(`design boxes of the plan's own blocks written to design/exact-${pageName}.json (the plan was not changed: exact-only)`); }
  if (write) {
    const backup = path.join(dir, `design-before-exact-${pageName}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    // PARALLEL-SAFE (2026-11-24: five pages placed at once, the last write erased the others' pages): under a
    // lock shared by all workers, the file is read AGAIN and only THIS page's entry is replaced.
    await (await import('../../squarespace/runtime.js')).withFileLock('design', async () => {
      fs.copyFileSync(designFile, backup);
      const now = readJson(designFile);
      const k = now.plan.pages.findIndex((p) => p.slug === slug);
      if (k < 0) throw new Error(`page ${slug} is no longer in design.json`);
      for (const sec of pg.sections) sec.blocks = sec.blocks.filter((q) => !dropBlocks.has(q));
      // THE REMEMBERED PAIRS FOLLOW THE PLAN (26 Nov: a plan block removed from a section shifted the indexes after it; the
      // page-data step then paired the heading with the eyebrow's page block and every block below moved): desktop-pairs.json
      // is re-keyed from each block's original index to its new one; pairs of removed blocks are dropped.
      try {
        const key = readJson(path.join(dir, 'build.json'))?.pages?.[pageName]?.key ?? `d-${clientId}-${pageName}`;
        const pf = path.join(dir, '..', '..', 'copies', key, 'desktop-pairs.json');
        const mem = readJson(pf, null);
        if (mem) {
          const now2 = new Map(); pg.sections.forEach((ps, psi) => ps.blocks.forEach((q, qk) => { const o = origIdx.get(q); if (o) now2.set(`${o[0]}:${o[1]}`, `${psi}:${qk}`); }));
          const next = {}; let moved = 0; let dropped = 0;
          for (const [k2, v] of Object.entries(mem)) { const n2 = now2.get(k2); if (!n2) { dropped++; continue; } if (n2 !== k2) moved++; next[n2] = v; }
          if (moved || dropped) { fs.copyFileSync(pf, `${pf}.before-plan-${new Date().toISOString().replace(/[:.]/g, '-')}`); fs.writeFileSync(pf, JSON.stringify(next, null, 1)); log(`remembered page pairs re-keyed to the new plan: ${moved} moved, ${dropped} dropped (blocks that left the plan)`); }
        }
      } catch (e) { log(`NOTE: remembered page pairs not re-keyed (${String(e.message).split(String.fromCharCode(10))[0]})`); }
      now.plan.pages[k] = pg;
      fs.writeFileSync(designFile, JSON.stringify(now, null, 2));
      const st = readJson(path.join(dir, 'foundation-status.json')) ?? {};
      st.grid = { ...st.grid, ...g, headerPad: site.headerPad };
      fs.writeFileSync(path.join(dir, 'foundation-status.json'), JSON.stringify(st, null, 1));
    });
    writeExact();
    log(`written; previous plan backed up to ${backup}`);
  }
  return { changes, unmatched, maxErr };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'exact-place.js') {
  const [clientId, pageName] = process.argv.slice(2);
  if (!clientId || !pageName) { console.log('Usage: SQSP_SITE_URL=<site> node server/design/exact-place.js <clientId> <page> [--write]'); process.exit(1); }
  // one heavy job on the PC at a time (owner, 28 Nov): wait while another browser build runs
  import('../../squarespace/one-heavy-job.mjs').then((m) => m.waitForOtherHeavyJobs())
    .then(() => exactPlace(clientId, pageName, { write: process.argv.includes('--write'), exactOnly: process.argv.includes('--exact-only') })).catch((e) => { console.log(`exact placement stopped: ${String(e.message).split(String.fromCharCode(10))[0]}`); process.exitCode = 1; });
}
