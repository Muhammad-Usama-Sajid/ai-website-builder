// PARTS CHECK: is EVERY part of the approved design on the built page? (owner, 30 Nov 2026: "make sure these mistakes
// never happen again - the exact same mistakes since the 25th".) The position checks (quick.mjs, finish loops) only
// measure blocks that exist, so a page could "pass" with its photo strip, portrait, icons, addresses and coloured band
// MISSING (Harbor Health Home, 30 Nov). This check lists the design's parts and fails the page when the built page
// lacks any of them, at 1440 AND 390:
//   - PICTURES: every visible photo (>= 80x80 px) of the design -> the built page has at least as many;
//   - ICONS: small pictures / SVG icons (8-79 px) -> at least as many, and none squeezed (width/height 0.6-1.6
//     where the design's icon is square-ish);
//   - TEXT: every text of 2+ words in the design is on the built page (spaces, case and punctuation ignored);
//   - COLOURED BOXES: every filled box / band of the design (>= 15 000 px2, solid colour or gradient) has a built box
//     of a close colour (RGB distance < 40);
//   - TEXT COLOUR: a design text and the built text with the same words differ by an RGB distance >= 70 (a copper
//     label built dark, a green heading built navy).
//   - THE SMALL DETAILS (1 Dec 2026, styleFaults): the same words differ in style (CAPITALS, size, italic, font,
//     letter spacing, line height), short coloured lines (the copper rule under a heading) and button arrows are missing.
// Header and footer are left out (site-wide parts: finish-page.mjs checks them against the design).
//
//   node squarespace/parts-check.mjs check <clientId> <page> <built page url>     -> pages/gate/<page>.json + pictures
//   node squarespace/parts-check.mjs sign  <clientId> <page> "<what was looked at>" -> records the look (needs a pass)
//   node squarespace/parts-check.mjs list  <clientId>                               -> every page: passed / failed / none
// A page may be called "done", go live, or be named in a client message ONLY when `gatePassed()` is true:
// the last check passed on desktop and phone AND the side-by-side pictures were looked at and signed after it,
// AND (1 Dec 2026) the page's FINISH check passed (squarespace/finish-page.mjs: every look / space / header-footer /
// link check clean, whole pages looked at) - the parts check alone let 13 Wellness pages through that were far from
// the design. `sign` refuses without it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { finishPassed, unlock, settlePage, NOT_WAIVABLE, ALWAYS_FAIL, signedInView, stitchFrame, PRIVATE_NOTE } from './finish-page.mjs';
import { designHtml } from './design-file.mjs';
import { pageTestBuild } from './list-origin.mjs';
import { toggleBuiltControls, NATIVE_TOLERANCE } from './design-match.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FREE = 'http://free.local/';
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };
export const gateFile = (clientId, page, data = DATA) => path.join(data, 'clients', clientId, 'pages', 'gate', `${page}.json`);

/** Runs in the page: the parts of the main content (header and footer left out). */
export function inventory() {
  const skip = (el) => el.closest('header, footer, nav, #header, .header, #footer-sections, .sqs-announcement-bar, [data-parts-skip]');
  const vis = (el, r) => { const s = getComputedStyle(el); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const rgb = (c) => { const m = String(c).match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/); return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null; };
  // 1 Dec 2026 (Bloom About: 18 false "TEXT COLOUR design rgb(255,255,255), built rgb(173,173,173)"): the design's
  // text was rgba(255,255,255,.68) on black = the same grey as built. A see-through text colour (and the opacity of
  // the text and its parents) is mixed onto the first solid background behind it: the colour a visitor SEES.
  let layers = null; // painted boxes, read once (the text-colour fallback below)
  const seen = (el, c) => {
    if (!c) return c;
    let a = c.a; for (let e = el; e && e.nodeType === 1; e = e.parentElement) a *= Number(getComputedStyle(e).opacity) || 1;
    if (a >= 0.99) return { r: c.r, g: c.g, b: c.b, a: 1 };
    let bg = null; let bgArea = Infinity; let bgEl = null;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const sb = e.querySelector(':scope > .section-background'); const hit = [[e, rgb(getComputedStyle(e).backgroundColor)], [sb, sb && rgb(getComputedStyle(sb).backgroundColor)]].find(([, x]) => x && x.a > 0.5); if (hit) { bg = hit[1]; bgEl = hit[0]; const q = hit[0].getBoundingClientRect(); bgArea = q.width * q.height; break; } } // Squarespace: the section colour sits in its .section-background child
    // 1 Dec 2026 (Cobalt New Home: 30 false "TEXT COLOUR ... built rgb(253,253,255)"): on a page built with a code block
    // as the section's background (a gradient / glow block BEHIND the text blocks, not a parent of them) the parents
    // give no colour or the section's own (covered) colour, so white .76 text was mixed onto white. A painted box that is
    // not a parent, lies under the text's middle and is SMALLER than the parent background (a block drawn over the
    // section, the same size or smaller) is what a visitor sees behind the text: its solid colour, else the first colour of its gradient.
    {
      const r0 = el.getBoundingClientRect(); const cx = r0.left + r0.width / 2; const cy = r0.top + r0.height / 2;
      if (!layers) {
        layers = [];
        for (const e of document.querySelectorAll('body *')) {
          const cs = getComputedStyle(e); if (Number(cs.opacity) < 0.5) continue; const solid = rgb(cs.backgroundColor);
          const grad = cs.backgroundImage && cs.backgroundImage.includes('gradient') ? rgb((cs.backgroundImage.match(/rgba?\([^)]*\)/) || [])[0]) : null;
          const b = (solid && solid.a > 0.5) ? solid : (grad && grad.a > 0.5 ? grad : null); if (!b) continue;
          const rr = e.getBoundingClientRect(); if (rr.width < 40 || rr.height < 20) continue;
          layers.push({ e, rr, b, area: rr.width * rr.height });
        }
      }
      let best = null;
      for (const l of layers) {
        if (l.e === el || l.e === bgEl || l.e.contains(el) || el.contains(l.e) || l.area > bgArea + 1) continue;
        if (cx < l.rr.left || cx > l.rr.right || cy < l.rr.top || cy > l.rr.bottom) continue;
        if (!best || l.area <= best.area) best = l; // the same size: the later one is drawn on top
      }
      if (best) bg = best.b;
      if (!bg) bg = { r: 255, g: 255, b: 255 };
    }
    const mix = (x, y) => Math.round(x * a + y * (1 - a));
    return { r: mix(c.r, bg.r), g: mix(c.g, bg.g), b: mix(c.b, bg.b), a: 1 };
  };
  const out = { pictures: [], icons: [], texts: [], boxes: [], height: document.documentElement.scrollHeight };
  const W = innerWidth;
  out.flat = [...document.querySelectorAll('main, #sections, article')].slice(0, 1).map((m) => m.innerText).join(' ') || '';
  // 1 Dec 2026 (Bloom About: "BUTTON ARROWS: the design has 5, the built page 0" while every built button showed its
  // arrow circle): the site's button CSS draws the arrow as the button's ::after / ::before (an 8px+ shape with a
  // mask, a picture, a fill or an arrow letter). Those count as button arrows too.
  out.cssArrows = [];
  for (const a of document.querySelectorAll('a, button')) {
    if (skip(a)) continue;
    const r = a.getBoundingClientRect(); if (!vis(a, r)) continue;
    const ctx = a.textContent.replace(/\s+/g, ' ').trim().slice(0, 40); if (ctx.length < 3 || a.querySelector('svg, img')) continue; // a drawn arrow inside is counted with the arrows above
    const drawn = ['::after', '::before'].some((pe) => {
      const q = getComputedStyle(a, pe); if (!q.content || q.content === 'none' || q.display === 'none') return false;
      const w = parseFloat(q.width) || 0; const h = parseFloat(q.height) || 0; const txt = q.content.replace(/^["']|["']$/g, '');
      if (/[→↗›»➔➜⟶]/.test(txt)) return true;
      if (w < 8 || h < 8) return false;
      const fill = rgb(q.backgroundColor);
      return (q.maskImage && q.maskImage !== 'none') || (q.webkitMaskImage && q.webkitMaskImage !== 'none') || (q.backgroundImage && q.backgroundImage !== 'none') || (fill && fill.a > 0.3) || parseFloat(q.borderTopWidth) > 0;
    });
    if (drawn) out.cssArrows.push({ y: Math.round(r.top + scrollY), ctx });
  }
  // 30 Nov: blocks that hide what lies under them (a picture, or a shape = an svg filling its block). A text whose
  // block is on a LOWER layer and lies >= 60% under one of them cannot be seen (Wellness: card titles under their
  // photos, research texts under their boxes - every other check passed them).
  const zOf = (fe) => Number(getComputedStyle(fe).zIndex) || 0;
  const covers = [...document.querySelectorAll('.fe-block')].map((fe) => {
    const r = fe.getBoundingClientRect();
    const big = [...fe.querySelectorAll('img, svg')].some((x) => { const q = x.getBoundingClientRect(); return q.width * q.height >= 0.8 * r.width * r.height; });
    return big ? { fe, r, z: zOf(fe) } : null;
  }).filter(Boolean);
  const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  for (const el of document.querySelectorAll('body *')) {
    if (skip(el)) continue;
    const r = el.getBoundingClientRect();
    // 1 Dec 2026: SHORT LINES (the copper rule under a heading, 84x2): too thin for vis() below, read first.
    // A native line block draws an <svg> or <hr>; the colour is its stroke / border / background.
    if (r.height >= 1 && r.height <= 5 && r.width >= 24 && r.width <= 260 && !el.closest('svg svg') && !el.parentElement?.closest('svg')) {
      const rs = getComputedStyle(el);
      if (rs.visibility !== 'hidden' && rs.display !== 'none' && Number(rs.opacity) > 0.05) {
        const inner = el.tagName.toLowerCase() === 'svg' ? el.querySelector('line, path, rect') : null;
        // 2 Dec 2026 (owner rule: short rules = native SHAPE or line blocks): a thin native shape is an svg.sqs-shape whose
        // rect is FILLED (Wellness About: 84x2 copper shapes were "0 short lines in that colour")
        const ic = inner ? getComputedStyle(inner) : null;
        const cs4 = [rgb(rs.backgroundColor), parseFloat(rs.borderTopWidth) > 0 ? rgb(rs.borderTopColor) : null, ic ? rgb(ic.stroke) : null, ic ? rgb(ic.fill) : null];
        // 14 Dec 2026 (alexmorgan Case Studies: "the design has 3 short line(s) in rgb(207,227,241), the built page 0"):
        // a native line block takes the theme line colour, which Squarespace keeps see-through (accent at 20%: on white it
        // IS the design's pale blue). A see-through line is mixed onto what lies behind it (seen), like a text colour.
        const see = cs4.find((x) => x && x.a > 0.5) ? null : cs4.find((x) => x && x.a >= 0.1);
        const c = see ? seen(el, see) : cs4.find((x) => x && x.a > 0.5);
        if (c && !(out.rules ??= []).some((q) => Math.abs(q.y - Math.round(r.top + scrollY)) < 4 && Math.abs(q.x - Math.round(r.left)) < 4)) out.rules.push({ y: Math.round(r.top + scrollY), x: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), color: c });
      }
    }
    if (!vis(el, r)) continue;
    const y = Math.round(r.top + scrollY);
    const tag = el.tagName.toLowerCase();
    const inSvg = tag !== 'svg' && el.closest('svg');
    if (inSvg) continue;
    const s = getComputedStyle(el);
    // 2 Dec 2026 (TEST SITE Quillmoor: "PICTURES: the design has 8, the built page 7"): a form control's background
    // picture is its drawn arrow / icon (a <select> with an svg chevron), not a photo
    const bgImg = s.backgroundImage && s.backgroundImage.includes('url(') && !/^(select|input|textarea|button)$/.test(tag);
    // 1 Dec 2026 (Bloom Home: "COLOURED BOX MISSING orange 184x197" next to the built orange tag): a Squarespace SHAPE
    // block is an svg (.sqs-shape) filled by its path, not a background colour - it is a coloured box too
    if (tag === 'svg' && el.classList.contains('sqs-shape') && r.width * r.height >= 15000) {
      const fillOf = el.querySelector('path, rect, polygon, circle, ellipse');
      const c = fillOf ? rgb(getComputedStyle(fillOf).fill) : null;
      if (c && c.a > 0.5) out.boxes.push({ y, w: Math.round(r.width), h: Math.round(r.height), kind: 'solid', color: c });
    }
    if (tag === 'img' || tag === 'svg' || tag === 'video' || bgImg) {
      const small = r.width < 80 && r.height < 80;
      if (small) {
        if (r.width >= 8 && r.height >= 8) {
          // An arrow inside a text button / link ("About My Approach ->") is a BUTTON ARROW, counted apart: native
          // Squarespace buttons have none (owner question 30 Nov, default: native buttons kept).
          const link = el.closest('a, button');
          const ctx = (link ?? el.parentElement)?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 40) ?? '';
          // 1 Dec 2026 (owner: "the icons are also not the same"): WHICH icon it is, not only that one is there -
          // sig = its drawing (the svg's shapes, or the image file), color = its line colour, bg = the small round
          // or square badge behind it (the nearest small ancestor with its own background or border)
          const icon = { y, x: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), ctx };
          // 2 Dec 2026: a small native SHAPE (svg.sqs-shape) is the round / square BADGE behind a picture icon (the badge is
          // its own block, not a parent of the icon): its fill and line are kept to compare it with the design's badge
          if (tag === 'svg' && el.classList.contains('sqs-shape')) {
            const p = el.querySelector('path, rect, circle, ellipse, polygon'); const ps = p ? getComputedStyle(p) : null;
            if (ps) icon.shape = { fill: rgb(ps.fill), line: parseFloat(ps.strokeWidth) > 0 ? rgb(ps.stroke) : null, round: /circle|ellipse/i.test(el.getAttribute('class') ?? '') || /^(circle|ellipse)$/i.test(p.tagName) };
          }
          if (tag === 'svg') {
            const shapes = [...el.querySelectorAll('path, circle, line, rect, polyline, polygon, ellipse, use')];
            const geo = `${el.getAttribute('viewBox') ?? ''}|${shapes.map((n) => ['d', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'x', 'y', 'width', 'height', 'points', 'rx', 'ry', 'href'].map((a) => n.getAttribute(a) ?? '').join(',')).join(';')}`.replace(/\s+/g, ' ');
            let hsh = 0; for (let i = 0; i < geo.length; i++) hsh = (hsh * 31 + geo.charCodeAt(i)) | 0;
            icon.sig = `svg:${shapes.length}:${geo.length}:${hsh}`;
            const fs0 = shapes[0] ? getComputedStyle(shapes[0]) : s;
            icon.color = [rgb(fs0.stroke), rgb(fs0.fill), rgb(s.color)].find((x) => x && x.a > 0.3) ?? null;
          } else if (tag === 'img') { let nm = String(el.dataset.srcName || el.currentSrc || el.src).split('/').pop().split('?')[0]; try { nm = decodeURIComponent(nm); } catch { /* keep */ } icon.sig = `img:${nm.replace(/\+/g, ' ').toLowerCase().slice(-40)}`; } // 1 Dec: "logo-bloom logo.png" = Squarespace's "logo-bloom+logo.png" // srcName: an inlined design photo keeps its file name (design-file.mjs)
          for (let p = el.parentElement, n = 0; p && n < 3 && !icon.bg; p = p.parentElement, n++) {
            const q = p.getBoundingClientRect(); if (q.width > 140 || q.height > 140) break;
            const ps = getComputedStyle(p); const bc = rgb(ps.backgroundColor);
            const bd = parseFloat(ps.borderTopWidth) > 0 ? rgb(ps.borderTopColor) : null;
            if ((bc && bc.a > 0.03) || (bd && bd.a > 0.1)) icon.bg = { fill: bc && bc.a > 0.03 ? bc : null, line: bd && bd.a > 0.1 ? bd : null, round: parseFloat(ps.borderTopLeftRadius) >= q.width * 0.4 };
          }
          (link && ctx.length > 2 ? (out.arrows ??= []) : out.icons).push(icon);
        }
      }
      // 30 Nov (Lumo's): a picture block whose library item does not load (an old WEBP upload) shows NOTHING but was
      // counted as there: a loaded img with a source and no pixels is marked broken
      else if (tag !== 'svg') out.pictures.push({ y, w: Math.round(r.width), h: Math.round(r.height), src: String(el.dataset?.srcName || el.currentSrc || el.src || s.backgroundImage).slice(-60), ...(tag === 'img' && el.complete && (el.currentSrc || el.src) && el.naturalWidth === 0 ? { broken: true } : {}) });
    }
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    if (own.split(' ').filter((w) => /[a-z0-9]/i.test(w)).length >= 2) {
      // 1 Dec 2026: the text's STYLE too (size, capitals, italic, font, letter spacing, line height) - "the little
      // detailing" the owner found ignored: labels not in capitals, texts too big, tight lines
      const size = parseFloat(s.fontSize) || 0;
      const st = { size: Math.round(size * 10) / 10, upper: s.textTransform === 'uppercase' || (own === own.toUpperCase() && /[A-Z]{3}/.test(own)), italic: s.fontStyle === 'italic',
        font: String(s.fontFamily).split(',')[0].replace(/["']/g, '').trim().toLowerCase(), ls: Math.round((parseFloat(s.letterSpacing) || 0) * 10) / 10,
        lh: size && parseFloat(s.lineHeight) ? Math.round((parseFloat(s.lineHeight) / size) * 100) / 100 : 0,
        // on how many lines the text sits (line height shows inside a text only when it wraps)
        lines: Math.max(1, Math.round(r.height / (parseFloat(s.lineHeight) || size * 1.2 || 1))) };
      out.texts.push({ y, text: own.slice(0, 160), color: seen(el, rgb(s.color)), st });
      const fe = el.closest('.fe-block');
      if (fe) {
        const z = zOf(fe);
        if (covers.some((c) => c.fe !== fe && !c.fe.contains(fe) && c.z > z && overlap(c.r, r) >= 0.6 * r.width * r.height)) (out.hidden ??= []).push({ y, text: own.slice(0, 60) });
      }
    }
    const area = r.width * r.height;
    const full = r.width >= W * 0.98 && r.height > 3000;
    if (area >= 15000 && !full && tag !== 'img') {
      const c = rgb(s.backgroundColor);
      if (s.backgroundImage.includes('gradient')) out.boxes.push({ y, w: Math.round(r.width), h: Math.round(r.height), kind: 'gradient', color: rgb((s.backgroundImage.match(/rgba?\([^)]*\)/) || [])[0]) });
      // 1 Dec 2026 (Bloom About: "3 dark boxes missing" = the #222 frames BEHIND the design's photos): a fill that a
      // loaded picture inside covers (90%+) is the photo's frame, not a coloured box a visitor sees
      else if (c && c.a > 0.5 && ![...el.querySelectorAll('img, video')].some((m) => { const q = m.getBoundingClientRect(); const ow = Math.min(q.right, r.right) - Math.max(q.left, r.left); const oh = Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top); return (m.tagName === 'VIDEO' || (m.complete && m.naturalWidth > 0)) && ow > 0 && oh > 0 && ow * oh >= 0.9 * area; })) out.boxes.push({ y, w: Math.round(r.width), h: Math.round(r.height), kind: 'solid', color: c });
    }
  }
  return out;
}

const norm = (t) => String(t).toLowerCase().replace(/&amp;/g, '&').replace(/[^a-z0-9&]+/g, ' ').trim();
const dist = (a, b) => (a && b ? Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b) : 0);

/**
 * The built text that shows the same words as design text t. When the words appear as often on both pages, the k-th
 * occurrence pairs with the k-th (page order); otherwise the one at the closest relative height.
 */
export function twinOf(t, design, built, rel = (x, inv) => x.y / Math.max(1, inv.height ?? 1)) {
  const n = norm(t.text);
  const byY = (a, b) => a.y - b.y;
  const mine = design.texts.filter((x) => norm(x.text) === n).sort(byY);
  const theirs = built.texts.filter((x) => norm(x.text) === n).sort(byY);
  if (!theirs.length) return null;
  if (mine.length === theirs.length) return theirs[mine.indexOf(t)];
  // counts differ (a copy is joined into a longer text on the built page): pair only a copy at a similar place
  // (within 15% of the page height), never one from elsewhere on the page (30 Nov: a closing line was compared with
  // the name card's colour)
  const near = theirs.filter((x) => Math.abs(rel(x, built) - rel(t, design)) <= 0.15)
    .sort((a, b) => Math.abs(rel(a, built) - rel(t, design)) - Math.abs(rel(b, built) - rel(t, design)));
  // a nearby copy in the design's colour is the twin (30 Nov: a card title shown white AND repeated as a navy panel
  // heading just below was paired with the navy copy and reported as a wrong colour)
  return near.find((x) => dist(x.color, t.color) < 70) ?? near[0] ?? null;
}

/** The faults: design parts missing or changed on the built page. Pure (tested). */
export function compareParts(design, built) {
  const faults = [];
  // Empty areas / spread-out sections (Integrative Psychiatry, 30 Nov: a big empty grey band, page 37% taller).
  if (design.height && built.height > design.height * 1.2) {
    faults.push(`PAGE TOO TALL: ${built.height}px built vs ${design.height}px design (+${Math.round((built.height / design.height - 1) * 100)}%): empty space or spread-out sections`);
  }
  if (built.hidden?.length) {
    faults.push(`TEXT HIDDEN under a picture or shape (layer order, give the text a higher dz/mz): ${built.hidden.length}; e.g. ${built.hidden.slice(0, 4).map((h) => `y=${h.y} "${h.text.slice(0, 30)}"`).join(', ')}`);
  }
  const broken = (built.pictures ?? []).filter((p) => p.broken);
  if (broken.length) faults.push(`PICTURES NOT LOADING: ${broken.length} picture(s) show nothing (library item broken: upload a fresh copy, add a NEW picture block); e.g. ${broken.slice(0, 4).map((p) => `y=${p.y} ${p.src.split('/').pop()}`).join(', ')}`);
  // 1 Dec 2026 (Bloom About: the CB monogram, 72-91px, was a "picture" in the design and an "icon" built - the 80px
  // line between them): built picture icons beyond the design's own picture icons count as pictures
  const imgIcons = (inv) => [...(inv.icons ?? []), ...(inv.arrows ?? [])].filter((i) => String(i.sig ?? '').startsWith('img:')).length;
  const shown = (built.pictures ?? []).filter((p) => !p.broken).length + Math.max(0, imgIcons(built) - imgIcons(design));
  if (shown < design.pictures.length) {
    faults.push(`PICTURES: the design has ${design.pictures.length}, the built page ${shown}; missing near y=${design.pictures.slice(shown).map((p) => p.y).slice(0, 6).join(', ')} (design files: ${design.pictures.map((p) => p.src.split('/').pop()).slice(0, 8).join(', ')})`);
  }
  if (built.icons.length < design.icons.length) {
    const seen = new Set(built.icons.map((i) => i.ctx));
    const gone = design.icons.filter((i) => !seen.has(i.ctx)).map((i) => `y=${i.y}${i.ctx ? ` "${i.ctx.slice(0, 30)}"` : ''}`);
    faults.push(`ICONS: the design has ${design.icons.length}, the built page ${built.icons.length}${gone.length ? `; e.g. ${gone.slice(0, 6).join(', ')}` : ''}`);
  }
  const squeezed = built.icons.filter((i) => i.w / i.h < 0.6 || i.w / i.h > 1.6);
  const designSquare = design.icons.filter((i) => i.w / i.h >= 0.6 && i.w / i.h <= 1.6).length;
  if (squeezed.length && designSquare >= built.icons.length - squeezed.length + squeezed.length * 0.5) {
    faults.push(`ICONS SQUEEZED: ${squeezed.length} built icon(s) are not square (e.g. ${squeezed.slice(0, 4).map((i) => `${i.w}x${i.h} at y=${i.y}`).join(', ')}); the design's are`);
  }
  // 1 Dec 2026 (Bloom Alumni/Gallery strip "Bloom Baseball <span>●</span> <span>Alumni</span>": one-word texts are not
  // collected, so "Alumni" was "missing"): the page's whole visible main text (flat) is searched too
  const builtAll = ` ${built.texts.map((t) => norm(t.text)).join(' ')} ${norm(built.flat ?? '')} `;
  // 30 Nov (Lumo's): a heading's own words skip the words of its inner <span> ("Not your <span>ordinary</span> matcha."
  // reads "Not your matcha."): the words found in order with up to 3 other words between them count as present
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 1 Dec 2026 (Bloom About: "Our responsibility ... opportunities. <em>Players determine how far they go</em> through
  // ..." = 6 words inside the span): up to 8 words between
  const inOrder = (n) => n.split(' ').length > 1 && new RegExp(` ${n.split(' ').map(esc).join('(?: \\S+){0,8} ')} `).test(builtAll);
  // 1 Dec 2026 (Bloom U: "... competitive travel b" was "missing"): a text kept to its first 160 letters ends in HALF a
  // word; that last piece is left out of the search
  const whole = (t) => { const n = norm(t.text); return t.text.length >= 160 ? n.replace(/ \S+$/, '') : n; };
  const missing = design.texts.filter((t) => { const n = whole(t); return n.length > 3 && !builtAll.includes(` ${n} `) && !builtAll.includes(n) && !inOrder(n); });
  for (const t of missing.slice(0, 12)) faults.push(`TEXT MISSING (design y=${t.y}): "${t.text.slice(0, 90)}"`);
  if (missing.length > 12) faults.push(`TEXT MISSING: and ${missing.length - 12} more`);
  for (const b of design.boxes) {
    if (!b.color) continue;
    const near = built.boxes.some((x) => x.color && dist(x.color, b.color) < 40);
    if (!near) faults.push(`COLOURED BOX MISSING (design y=${b.y}, ${b.w}x${b.h}, ${b.kind} rgb(${b.color.r},${b.color.g},${b.color.b})): no built box of a close colour`);
  }
  // The same words can repeat (a card title and a list label): the twin is the one at the closest RELATIVE height.
  const rel = (t, inv) => t.y / Math.max(1, inv.height ?? 1);
  for (const t of design.texts) {
    const n = norm(t.text); if (n.length < 4) continue;
    const twin = twinOf(t, design, built, rel);
    if (twin && dist(twin.color, t.color) >= 70) faults.push(`TEXT COLOUR (design y=${t.y}) "${t.text.slice(0, 50)}": design rgb(${t.color.r},${t.color.g},${t.color.b}), built rgb(${twin.color.r},${twin.color.g},${twin.color.b})`);
  }
  faults.push(...styleFaults(design, built));
  return faults;
}

/** A text size that differs from the design by MORE than the owner's text tolerance (NATIVE_TOLERANCE.text, 2px;
 *  PHASE 2, 3 Dec 2026, knowledge/CHECKS.md). Before: 2px AND 8% or more, so exactly 2px (accepted by design-match's
 *  TEXT SIZE) failed here, and 3px on a big heading passed here: the two checks disagreed. */
export const sizeOff = (d, s) => Math.abs(s - d) > NATIVE_TOLERANCE.text + 1e-9;
/** A line height (ratio to the size) that differs from the design: 0.1 or more (owner, 1 Dec 2026). */
export const lineOff = (d, s) => Math.abs(s - d) >= 0.1 - 1e-9;

/**
 * THE SMALL DETAILS (owner, 1 Dec 2026: "the little detailing is completely ignored"): per kind ONE fault with its
 * count and examples - text style of the same words (capitals, size, italic, font, letter spacing, line height),
 * the short coloured lines under headings, the arrows in buttons. Pure (tested).
 */
/** 19 Dec 2026 (samleedesign Home phone: "1 of 2 design icon(s) have no built icon with the same drawing" for the SAME
 * star): the build uploads a design SVG as its PNG copy (svg-raster.mjs: <name>.svg.png), so "img:star-gold-c.svg" and
 * "img:star-gold-c.svg.png" are the same drawing. The picture-size twin missed it because the design box was wider
 * (78 vs 39px, the star drawn the same by contain). */
export function iconSig(sig) { return String(sig ?? "").replace(/\.svg\.png$/, ".svg"); }

/** A built PICTURE icon (img) for design icon d: about the same size (30% / 4px), at about the same height (3% of the page or 120px). */
export function pictureTwin(d, pool, used, design, built, rel) {
  const near = (a, b) => Math.abs(a - b) <= Math.max(4, b * 0.3);
  // near: within 3% of the page height OR 120px (near the bottom of a page whose length differs, the relative gap grows)
  let k = -1; let best = 1;
  pool.forEach((b, n) => {
    if (used.has(n) || !String(b.sig ?? '').startsWith('img:') || !near(b.w, d.w) || !near(b.h, d.h)) return;
    const score = Math.min(Math.abs(rel(b, built) - rel(d, design)) / 0.03, Math.abs(b.y - d.y) / 120);
    if (score < best) { best = score; k = n; }
  });
  if (k < 0) return null;
  used.add(k); return pool[k];
}

/** The badge behind a picture icon drawn by a small native shape block around it ({ fill, line, round }), or null. */
export function shapeBadge(b, pool) {
  const s = (pool ?? []).find((x) => x.shape && x.w >= b.w && x.h >= b.h && x.w <= 140 && x.h <= 140
    && b.y >= x.y - 2 && b.y + b.h <= x.y + x.h + 2 && (b.x == null || x.x == null || (b.x >= x.x - 2 && b.x + b.w <= x.x + x.w + 2)));
  if (!s) return null;
  const fill = s.shape.fill && s.shape.fill.a > 0.03 ? s.shape.fill : null; const line = s.shape.line && s.shape.line.a > 0.1 ? s.shape.line : null;
  return fill || line ? { fill, line, round: s.shape.round } : null;
}

export function styleFaults(design, built) {
  const faults = [];
  const rel = (t, inv) => t.y / Math.max(1, inv.height ?? 1);
  const kinds = { capitals: [], lower: [], big: [], small: [], italic: [], font: [], spacing: [], tight: [], loose: [] };
  const q = (t) => `"${t.text.slice(0, 32)}"`;
  for (const t of design.texts) {
    if (!t.st || norm(t.text).length < 4) continue;
    const b = twinOf(t, design, built, rel); if (!b?.st) continue;
    const d = t.st; const s = b.st;
    if (d.upper && !s.upper) kinds.capitals.push(q(t)); else if (!d.upper && s.upper) kinds.lower.push(q(t));
    // a size off by more than the owner's 2px is a fault (3 Dec 2026; before: 2px AND 8%), at 1440 and at 390
    if (d.size && s.size && sizeOff(d.size, s.size)) (s.size > d.size ? kinds.big : kinds.small).push(`${q(t)} ${d.size}px -> ${s.size}px`);
    if (d.italic !== s.italic) kinds.italic.push(`${q(t)} ${d.italic ? 'italic in the design' : 'italic only on the built page'}`);
    if (d.font && s.font && d.font !== s.font && !/^(system-ui|sans-serif|serif|inherit|-apple-system)$/.test(d.font)) kinds.font.push(`${q(t)} ${d.font} -> ${s.font}`);
    if (d.ls >= 1.5 && s.ls < d.ls * 0.5) kinds.spacing.push(`${q(t)} ${d.ls}px -> ${s.ls}px`);
    // line height (1 Dec 2026: a ratio 0.1 or more off; before 18% / 30%) on texts that WRAP on either page (2+ lines;
    // inventories saved before 1 Dec have no line count: 60+ letters). Kept exception, justified: on a one-line text
    // the line height shows only as space around it, which design-match.mjs measures (SPACE GAP / TOP / BOTTOM).
    const wraps = (x, st) => (st.lines ? st.lines >= 2 : x.text.length >= 60);
    if (d.lh && s.lh && (wraps(t, d) || wraps(b, s)) && lineOff(d.lh, s.lh)) (s.lh < d.lh ? kinds.tight : kinds.loose).push(`${q(t)} ${d.lh} -> ${s.lh}`);
  }
  const say = { capitals: 'are CAPITALS in the design, not on the built page', lower: 'are capitals only on the built page', big: `are BIGGER than the design (more than ${NATIVE_TOLERANCE.text}px)`, small: `are SMALLER than the design (more than ${NATIVE_TOLERANCE.text}px)`,
    italic: 'differ in italic', font: 'use another FONT than the design', spacing: 'lost the design\'s wide LETTER SPACING', tight: 'have TIGHTER lines than the design (line height)', loose: 'have LOOSER lines than the design (line height)' };
  for (const [k, list] of Object.entries(kinds)) if (list.length) faults.push(`TEXT STYLE ${k}: ${list.length} text(s) ${say[k]}; e.g. ${list.slice(0, 6).join(', ')}`);
  // THE ICONS THEMSELVES (owner 1 Dec: "the icons are also not the same"; the count alone passed generic icons on
  // tinted circles where the design has its own drawings on white / outlined ones). Each design icon needs a built
  // icon with the SAME drawing; a pair is then compared by line colour and by the badge behind it.
  // An icon inside a whole-row link (a list row "icon, title, arrow") is counted with the arrows: it is still an
  // ICON when its drawing is not repeated on 3+ rows (a real arrow is the same on every row; icons-from-design.mjs
  // uses the same rule). Home's "Care for how you look" list was never compared because of this.
  const linked = (design.arrows ?? []).filter((a) => a.sig);
  const times = (sig) => linked.filter((a) => a.sig === sig).length;
  const di = [...(design.icons ?? []).filter((i) => i.sig), ...linked.filter((a) => times(a.sig) < 3)];
  if (di.length) {
    const pool = [...(built.icons ?? []), ...(built.arrows ?? [])].filter((i) => i.sig);
    const used = new Set(); const wrong = []; const colour = []; const badge = [];
    const c3 = (c) => `rgb(${c.r},${c.g},${c.b})`;
    const kind = (b) => (!b ? 'none' : b.fill ? (b.fill.a >= 0.5 ? 'filled' : 'tinted') : 'outline');
    for (const d of di) {
      // the same drawing can be used twice on a page (a pin in the hero strip and on the location cards): pair with
      // the one at the closest relative height
      let k = -1; let best = Infinity;
      pool.forEach((b, n) => { if (used.has(n) || iconSig(b.sig) !== iconSig(d.sig)) return; const gap = Math.abs(rel(b, built) - rel(d, design)); if (gap < best) { best = gap; k = n; } });
      if (k < 0) { wrong.push(d); continue; }
      used.add(k); const b = pool[k];
      if (d.color && b.color && dist(d.color, b.color) >= 70) colour.push(`${c3(d.color)} -> ${c3(b.color)} at y=${d.y}`);
      const kd = kind(d.bg); const kb = kind(b.bg);
      if (kd !== kb) badge.push(`${kd} -> ${kb} at y=${d.y}`);
      else if (kd === 'filled' && dist(d.bg.fill, b.bg.fill) >= 60) badge.push(`${c3(d.bg.fill)} -> ${c3(b.bg.fill)} at y=${d.y}`);
      else if (kd === 'outline' && d.bg.line && b.bg.line && dist(d.bg.line, b.bg.line) >= 70) badge.push(`outline ${c3(d.bg.line)} -> ${c3(b.bg.line)} at y=${d.y}`);
    }
    // 2 Dec 2026 (owner rule: icons = the SVG / picture uploaded into a NATIVE image block; Wellness About: 7 of 7 icons
    // "not the design's" although each was a picture of the design's icon at its place): a design icon without a
    // built twin of the same drawing pairs with a built PICTURE icon (img) of about the same size at about the same
    // relative height; the badge behind it may be a small native shape block. The drawing itself cannot be read from a
    // picture: the reviewer looks at it (review-page crops).
    const still = [];
    for (const d of wrong) {
      const b = pictureTwin(d, pool, used, design, built, rel);
      if (!b) { still.push(d); continue; }
      const kd = kind(d.bg); const kb = kind(b.bg ?? shapeBadge(b, pool));
      const bb = b.bg ?? shapeBadge(b, pool);
      if (kd !== kb) badge.push(`${kd} -> ${kb} at y=${d.y}`);
      else if (kd === 'filled' && dist(d.bg.fill, bb.fill) >= 60) badge.push(`${c3(d.bg.fill)} -> ${c3(bb.fill)} at y=${d.y}`);
    }
    wrong.length = 0; wrong.push(...still);
    if (wrong.length) faults.push(`ICONS NOT THE DESIGN'S: ${wrong.length} of ${di.length} design icon(s) have no built icon with the same drawing; e.g. ${wrong.slice(0, 6).map((i) => `y=${i.y}${i.ctx ? ` "${i.ctx.slice(0, 24)}"` : ''}`).join(', ')}`);
    if (colour.length) faults.push(`ICON COLOUR: ${colour.length} icon(s) are drawn in another colour than the design; e.g. ${colour.slice(0, 5).join(', ')}`);
    if (badge.length) faults.push(`ICON BADGE: ${badge.length} icon(s) sit on another badge (the circle or box behind the icon) than the design; e.g. ${badge.slice(0, 5).join(', ')}`);
  }
  // short coloured lines, per design colour
  const groups = [];
  for (const r of design.rules ?? []) { const g = groups.find((x) => dist(x.color, r.color) < 40); if (g) g.list.push(r); else groups.push({ color: r.color, list: [r] }); }
  for (const g of groups) {
    const have = (built.rules ?? []).filter((r) => dist(r.color, g.color) < 60).length;
    if (have < g.list.length) faults.push(`SHORT LINES: the design has ${g.list.length} short line(s) in rgb(${g.color.r},${g.color.g},${g.color.b}) (e.g. ${g.list[0].w}x${g.list[0].h} at y=${g.list.slice(0, 5).map((r) => r.y).join(', ')}), the built page ${have} in that colour`);
  }
  // arrows in buttons / text links
  // (a linked drawing used on fewer than 3 rows was compared as an ICON above, so it is not an arrow here)
  const realArrows = (list) => (list ?? []).filter((a) => !a.sig || list.filter((x) => x.sig === a.sig).length >= 3);
  const da = realArrows(design.arrows).length + (design.cssArrows ?? []).length; const ba = realArrows(built.arrows).length + (built.cssArrows ?? []).length + (built.texts ?? []).filter((t) => /[→↗›]\s*$/.test(t.text)).length;
  if (da > ba) faults.push(`BUTTON ARROWS: the design has ${da} button(s) / link(s) with an arrow, the built page ${ba}; e.g. ${realArrows(design.arrows).slice(0, 5).map((a) => `"${a.ctx.slice(0, 28)}"`).join(', ')}`);
  return faults;
}

/** Faults split into still-open ones and ones accepted while an owner question is open (each must name its question). */
// "page" (optional, 30 Nov): the rule holds only for that page (a page-wide fault like PAGE TOO TALL must never be
// accepted for every page at once).
export function splitAccepted(faults, accepted = [], page = null) {
  const rules = accepted.filter((a) => a.match && a.question && (!a.page || a.page === page));
  const open = []; const ok = [];
  for (const f of faults) {
    // text size / line height faults are never accepted (owner, 1 Dec 2026; finish-page.mjs NOT_WAIVABLE)
    // phase 2 (3 Dec 2026): nor a missing text / picture / icon, a wrong colour or hidden text (finish-page.mjs ALWAYS_FAIL)
    const r = NOT_WAIVABLE.test(f) || ALWAYS_FAIL.test(f) ? null : rules.find((a) => new RegExp(a.match).test(f));
    if (r) ok.push(`${f} -> ACCEPTED while ${r.question} is open (default: ${r.default ?? '-'})`); else open.push(f);
  }
  return { open, ok };
}

/** True only when the page's last parts check passed (desktop + phone) and its pictures were signed after it. */
export function gatePassed(clientId, page, { data = DATA } = {}) {
  // a TEST list (grid-design.mjs done --test, owner 8 Dec 2026) never passes: built on a hidden page for a test only
  if (pageTestBuild(path.join(data, 'clients', clientId), page)) return false;
  const f = gateFile(clientId, page, data);
  if (!fs.existsSync(f)) return false;
  const g = JSON.parse(fs.readFileSync(f, 'utf8'));
  return g.passed === true && !!g.signedAt && g.signedAt >= g.checkedAt && finishPassed(clientId, page, { data });
}

/**
 * Closed accordions hide their text: open every one on BOTH pages, so a closed row is not "missing text".
 * 2 Dec 2026 (Wellness Research & Education s3-s5: 24 "PARTS TEXT MISSING" for the study texts of the design's CLOSED
 * topic rows): the design's <details> were opened, but the built page's own row controls (a code <button
 * aria-expanded> that shows the row's native blocks) stayed closed. Now every page control of the built page is
 * tapped open too, one at a time, the way a visitor taps it (design-match.mjs toggleBuiltControls), so the texts are
 * still REQUIRED (a row whose texts never show stays a fault) - they are only looked for in the open state.
 */
export async function openAllControls(tab) {
  await tab.evaluate(() => {
    for (const d of document.querySelectorAll('details')) d.open = true;
    for (const b of document.querySelectorAll('.accordion-item__click-target[aria-expanded="false"]')) b.click();
    // Squarespace's native accordion hides each answer in .accordion-item__dropdown (display none), no aria to click
    for (const d of document.querySelectorAll('.accordion-item__dropdown')) d.style.display = 'block';
    // 2 Dec 2026 (Wellness Healthy Aging: "PARTS TEXT STYLE italic: Neurodevelopmental Research italic only on the
    // built page"): the DESIGN's own toggle buttons (a category card <button aria-expanded> that shows its panel) were
    // never opened - toggleBuiltControls taps only controls inside Squarespace sections - so the design's panels 2 and 3
    // stayed closed while the built ones were opened. Every closed design button outside the header / footer / menu is
    // tapped open too (the design page only: built sections carry data-section-id and keep the one-at-a-time taps).
    for (const b of document.querySelectorAll('button[aria-expanded="false"], [role="button"][aria-expanded="false"]')) if (!b.closest('header, footer, nav, section[data-section-id], #footer-sections')) b.click();
  }).catch(() => {});
  await tab.evaluate(toggleBuiltControls, 'open').catch(() => {});
}

async function scrollAll(tab) {
  await openAllControls(tab);
  await tab.waitForTimeout(600);
  // 1 Dec 2026 (Bloom Home 390: "the design has 13 pictures, the built page 11" while both lazy photos were there a
  // minute later): 120 ms per 600 px was faster than Squarespace's lazy loader. The shared wait: screen by screen,
  // then until every shown picture has loaded (finish-page.mjs settlePage).
  await settlePage(tab);
}

async function check(clientId, page, url) {
  const C = path.join(DATA, 'clients', clientId);
  const D = path.join(C, 'design');
  // every photo of the design shows (design-file.mjs: card photos + logos by name; 1 Dec 2026, Bloom About: false
  // "coloured box missing" / "pictures 6 vs 5" because the design's photos did not load)
  const html = await designHtml(clientId, page);
  const out = path.dirname(gateFile(clientId, page)); fs.mkdirSync(out, { recursive: true });
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const result = { page, url, checkedAt: new Date().toISOString(), views: {} };
  try {
    for (const [view, width] of [['desktop', 1440], ['phone', 390]]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      await ctx.route(`${FREE}**`, (route) => {
        const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
        if (name === 'page.html') return route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
        const f = [path.join(D, name), path.join(D, 'img', path.basename(name))].find((x) => fs.existsSync(x));
        return f ? route.fulfill({ path: f, contentType: TYPES[path.extname(f).toLowerCase()] ?? 'application/octet-stream' }) : route.fulfill({ status: 404, body: '' });
      });
      const a = await ctx.newPage();
      await a.goto(`${FREE}page.html`, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
      await scrollAll(a);
      const design = await a.evaluate(inventory);
      const b = await ctx.newPage();
      await b.goto(url, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
      // a password-protected site (delivered previews: 123): open it as a visitor, never measure the lock screen
      // (Bloom Home, 1 Dec 2026: dozens of false "MISSING" faults); throws when the password does not open it
      const lock = await unlock(b, url);
      const shot = path.join(out, `${page}-${view}-built.jpg`);
      let built;
      if (lock === 'private') {
        // 2 Dec 2026 (TEST SITE Quillmoor, practice site: a visitor password needs a paid upgrade): a PRIVATE site shows
        // a visitor only "Private Site"; the built page is read SIGNED IN in the shared browser, in its own frame of
        // this width (finish-page.mjs signedInView, as design-match.mjs / quick.mjs read pages). Read only.
        const sv = await signedInView(url, { width });
        try {
          await scrollAll(sv.frame);
          built = await sv.frame.evaluate(inventory);
          fs.writeFileSync(shot, await stitchFrame(sv.view, sv.frame));
        } finally { await sv.close(); }
        result.readSignedIn = PRIVATE_NOTE;
        console.log(`${page} ${view}: ${PRIVATE_NOTE}`);
      } else {
        await scrollAll(b);
        built = await b.evaluate(inventory);
        await b.screenshot({ path: shot, type: 'jpeg', quality: 70, fullPage: true });
      }
      const faults = compareParts(design, built);
      result.views[view] = { faults, texts: { design: design.texts, built: built.texts, designHeight: design.height, builtHeight: built.height }, icons: { design: design.icons, built: [...built.icons, ...(built.arrows ?? [])] }, counts: { design: { pictures: design.pictures.length, icons: design.icons.length, texts: design.texts.length, boxes: design.boxes.length }, built: { pictures: built.pictures.length, icons: built.icons.length, texts: built.texts.length, boxes: built.boxes.length } }, shot };
      await ctx.close();
    }
  } finally { await browser.close(); }
  // 30 Nov 2026: differences that wait for an OPEN owner question (its default is used meanwhile) are listed as ACCEPTED,
  // never dropped: pages/gate/accepted.json [{ "match": "<regex on the fault line>", "question": "<file #n>", "default": "..." }]
  const acceptedFile = path.join(out, 'accepted.json');
  const accepted = fs.existsSync(acceptedFile) ? JSON.parse(fs.readFileSync(acceptedFile, 'utf8')) : [];
  for (const v of Object.values(result.views)) {
    const { open, ok } = splitAccepted(v.faults, accepted, result.page);
    v.faults = open; v.accepted = ok;
  }
  result.passed = Object.values(result.views).every((v) => !v.faults.length);
  fs.writeFileSync(gateFile(clientId, page), JSON.stringify(result, null, 1));
  for (const [view, v] of Object.entries(result.views)) {
    console.log(`${page} ${view}: ${v.faults.length ? `${v.faults.length} FAULT(S)` : 'all parts there'} (design ${JSON.stringify(v.counts.design)}, built ${JSON.stringify(v.counts.built)})`);
    for (const f of v.faults) console.log(`  - ${f}`);
    for (const f of v.accepted ?? []) console.log(`  ~ ${f}`);
  }
  console.log(result.passed ? `PARTS CHECK PASSED: now look at the pictures and sign (parts-check.mjs sign)` : 'PARTS CHECK FAILED: the page is NOT done');
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, clientId, page, extra] = process.argv.slice(2);
  if (cmd === 'check' && clientId && page && extra) {
    let r; try { r = await check(clientId, page, extra); } catch (e) { console.log(`PARTS CHECK DID NOT RUN: ${e.message}`); process.exit(2); }
    process.exit(r.passed ? 0 : 1);
  }
  else if (cmd === 'sign' && clientId && page && extra) {
    const f = gateFile(clientId, page);
    if (!fs.existsSync(f)) { console.log('refused: no parts check for this page yet'); process.exit(1); }
    const g = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!g.passed) { console.log('refused: the last parts check FAILED; fix the page and check again'); process.exit(1); }
    if (!finishPassed(clientId, page)) { console.log('refused: the page has no clean FINISH check with a look after it (node squarespace/finish-page.mjs check <site> <client> <page>, then finish-page.mjs looked ...)'); process.exit(1); }
    g.signedAt = new Date().toISOString(); g.lookNote = extra;
    fs.writeFileSync(f, JSON.stringify(g, null, 1)); console.log(`signed: ${page} (${extra})`);
  } else if (cmd === 'list' && clientId) {
    const dir = path.join(DATA, 'clients', clientId, 'pages', 'gate');
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json') && x !== 'accepted.json') : []) {
      const p = f.replace(/\.json$/, ''); const g = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      console.log(`${gatePassed(clientId, p) ? 'DONE  ' : g.passed ? 'LOOK  ' : 'FAILED'} ${p} (${Object.values(g.views).reduce((n, v) => n + v.faults.length, 0)} fault(s), checked ${g.checkedAt})`);
    }
  } else { console.log(fs.readFileSync(path.join(HERE, 'parts-check.mjs'), 'utf8').split('\n').slice(13, 17).join('\n')); process.exit(2); }
}
