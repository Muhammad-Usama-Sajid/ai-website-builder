// THE LOOK MEASURE that runs inside a page (moved out of quick.mjs unchanged, W5 4 Dec 2026, so the design's fit check
// (scripts/design-from-layout.mjs) measures a design with the SAME rules as the save queue's try and the finish gate:
// a design the owner approves can no longer hold a fault the save then refuses, e.g. a 13px title-to-text gap).
import { mediaFillsCard, aloneOnLastLine, buttonTooClose, phoneSpaceFaults, numberOnCircle, textInRing } from './quick-compare.mjs';
import { buttonStackTight, buttonsNotLevel, bottomRoomFaults } from './v12-rules.mjs';
import { buttonIndented, cardWordsFarIn, quoteNotCentred, roomAboveFaults } from './v13-rules.mjs';

// ------------------------------------------------------------------ measuring (runs inside the page)
// W3 C (3 Dec 2026): the pure look rules it uses come in as arguments (their source is sent with it by measure(), so
// the page runs the same tested code: quick-compare.mjs mediaFillsCard)
export function measureInPage({ watch, cards = [] }, mediaFillsCard = () => false, look = {}) {
  const thinShapes = !!arguments[0]?.thinShapes; // check v10: thin line shapes count in phone-space (quick.mjs passes it)
  // CHECK VERSION 12 (owner 17 Dec 2026, his orla look review: "these kind of faults never happens again"; quick.mjs
  // passes it for a v12 site): a line over words, a Scale on one link of a kind, stacked / side-by-side button pairs,
  // far too much room under a section's last part, a number in its own ring (squarespace/v12-rules.mjs V12_RULES)
  // CHECK VERSION 13 (owner 18 Dec 2026: "the faults of my 26 orla screenshots must never happen on future sites";
  // quick.mjs passes it for a v13 site, always with v12): a cut picture, a button indented from its text, picture-card
  // words far in, the underline colour in the link look, big room above a picture / card / form, a big form gap, a
  // short quote set left on its card (squarespace/v13-rules.mjs V13_RULES)
  const v13 = !!arguments[0]?.v13;
  const v12 = !!arguments[0]?.v12 || v13;
  // CARDS (owner W5H, 4 Dec 2026: "inside a card, title, text and link may sit in adjacent rows; between separate parts
  // outside cards, the empty row stays"): cards = [[blockId, ...], ...], one list per card (a unit copy of the block
  // list: the build record, the build job's card keys in the try, the design's own names)
  const cardOf = new Map(); (cards ?? []).forEach((ids, i) => (ids ?? []).forEach((id) => cardOf.set(String(id), i)));
  const sameCard = (p, q) => cardOf.has(String(p.id)) && cardOf.get(String(p.id)) === cardOf.get(String(q.id));
  const out = { faults: [], lines: {}, headings: [] };
  const de = document.documentElement;
  if (de.scrollWidth > de.clientWidth + 1) out.faults.push({ type: 'page-wider', ids: 'page', px: de.scrollWidth - de.clientWidth });
  const idOf = (fe) => ([...fe.classList].find((c) => c.startsWith('fe-block-')) ?? '').slice(9);
  const clipOf = (el, stop) => { // the visible area of el after clipping ancestors (up to the block)
    let r = el.getBoundingClientRect(); let L = r.left; let R = r.right; let T = r.top; let B = r.bottom;
    for (let a = el.parentElement; a && a !== stop.parentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = a.getBoundingClientRect(); L = Math.max(L, q.left); R = Math.min(R, q.right); T = Math.max(T, q.top); B = Math.min(B, q.bottom); }
    }
    return { L, R, T, B };
  };
  const lineBoxOf = (el) => { // the nearest block-level box of a text (its line boxes), for the height of its letters
    for (let a = el; a; a = a.parentElement) { const d = getComputedStyle(a).display; if (!d.startsWith('inline') && d !== 'contents') return a.getBoundingClientRect(); }
    return { top: -Infinity, bottom: Infinity };
  };
  const lineCount = (root) => { const tops = new Set(); const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) if (q.width > 1) tops.add(Math.round(q.top / 4)); }
    return tops.size; };
  const boxes = []; const shapes = []; const rules = []; const thin = []; const VW = de.clientWidth; const phone = VW < 600;
  // ONE GRID ROW of the page at this width (owner look review 4 Dec 2026): the block's own grid, else the page's first
  const rowOf = (el) => { const g = el?.closest?.('.fluid-engine') ?? document.querySelector('#page .fluid-engine') ?? document.querySelector('.fluid-engine'); if (!g) return null;
    const cs = getComputedStyle(g); const h = parseFloat(cs.gridTemplateRows); const gap = parseFloat(cs.rowGap) || 0; return Number.isFinite(h) && h > 0 ? { h, gap } : null; };
  // a code block whose words are ALL inside links (real buttons / small links drawn as code), 1 Dec 2026
  const linksOnly = (fe) => { const c = fe.querySelector('.sqs-block-code'); if (!c || !c.querySelector('a')) return false;
    const words = (t) => t.replace(/\s+/g, ''); return words(c.innerText) !== '' && words(c.innerText) === words([...c.querySelectorAll('a')].filter((a) => !a.parentElement.closest('a')).map((a) => a.innerText).join('')); };
  // 30 Nov 2026: gradient overlays inside code blocks (photo scrims, bands) as rectangles of their own: they are not
  // boxes (a band behind a whole section is no overlap), only used to tell a background photo with a scrim
  const scrims = [];
  for (const el of document.querySelectorAll('.sqs-block-code *')) {
    if (el.closest('header, footer, #footer-sections')) continue;
    const st = getComputedStyle(el); if (!/gradient/.test(st.backgroundImage)) continue;
    const q = el.getBoundingClientRect(); if (q.width > 100 && q.height > 100) scrims.push({ L: q.left, R: q.right, T: q.top + scrollY, B: q.bottom + scrollY });
  }
  // 1 Dec 2026 (Wellness Home native rebuild): a PICTURE block with its own gradient shade (a ::before / ::after on the
  // picture's block, e.g. an image card's dark fade like the design's .pcard::after) is a photo with a scrim too: the
  // NATIVE words laid on it (card number, title, subtitle) are the design, not overlaps. Before, only a gradient drawn
  // inside a code block counted, so a native image card was 6 overlap faults per width.
  for (const fe of document.querySelectorAll('.fe-block')) {
    if (fe.closest('header, footer, #footer-sections') || !fe.querySelector('img')) continue;
    // 6 Dec 2026: the live card gradient (layout-list.mjs cardGradientCss) sits on the image's .fluid-image-container::after;
    // the design drawing draws the same card gradient as its own layer (design-from-layout.mjs
    // data-layout-overlay); the live page as ::after. Both are the photo's shade.
    const shaded = [fe, fe.querySelector('.sqs-block-content'), fe.querySelector('.fluid-image-container')].filter(Boolean).some((el) => ['::before', '::after'].some((pe) => {
      const ps = getComputedStyle(el, pe); return ps.content && ps.content !== 'none' && /gradient/.test(ps.backgroundImage);
    })) || [...fe.querySelectorAll('[data-layout-overlay]')].some((el) => /gradient/.test(getComputedStyle(el).backgroundImage));
    const q = fe.getBoundingClientRect();
    if (shaded && q.width > 100 && q.height > 100) scrims.push({ L: q.left, R: q.right, T: q.top + scrollY, B: q.bottom + scrollY });
  }
  for (const fe of document.querySelectorAll('.fe-block')) {
    if (fe.closest('header, footer, #footer-sections')) continue;
    const b = fe.getBoundingClientRect(); const cs = getComputedStyle(fe);
    // v12 (17 Dec 2026, orla): a 1px LINE (a thin shape 1px high or wide) is kept for the thin-line rules; before, every
    // block under 2px was skipped here, so a red label line was never seen at all
    const hair = v12 && Math.min(b.width, b.height) > 0 && Math.max(b.width, b.height) >= 40;
    if (((b.width < 2 || b.height < 2) && !hair) || cs.display === 'none' || cs.visibility === 'hidden') continue;
    const id = idOf(fe);
    const media = fe.querySelectorAll('img, iframe, video, svg');
    const text = fe.innerText.trim();
    // shapes (drawn as an svg.sqs-shape) and lines: blocks sit on them by design
    const isShape = !!fe.querySelector('.sqs-shape-block-outer-container, svg.sqs-shape');
    // v13 CUT PICTURE (owner 17 Dec 2026, orla In Sync phone: the yarn-ball picture cut at the left page edge): a picture
    // block (not the full page width) running past the page edge; on the phone also one touching ONE page edge only
    if (v13 && !isShape && fe.querySelector('img, video') && !(b.left >= -2 && b.right <= VW + 2 && b.width >= VW - 4)) {
      const past = Math.max(-b.left, b.right - VW); const side = -b.left >= b.right - VW ? 'left' : 'right';
      if (past > 2) out.faults.push({ type: 'pic-cut', ids: id, px: Math.round(past), text: `the picture runs ${Math.round(past)}px past the page's ${side} edge` });
      else if (phone && (b.left <= 1 || b.right >= VW - 1)) out.faults.push({ type: 'pic-cut', ids: id, px: 0, text: `the picture is cut by the page's ${b.left <= 1 ? 'left' : 'right'} edge (not the full width)` });
    }
    // 6 Dec 2026 (Wellness home-v2): a GLOW = a shape with Blur on (Design > Blur, a soft light behind the words, owner's
    // 'glows' look) is no box: words may lie on it
    const blurred = [fe, ...fe.querySelectorAll('*')].slice(0, 8).some((el) => /blur\((?!0px)[\d.]+px\)/.test(getComputedStyle(el).filter));
    // v12 (16 Dec 2026, Northwind Home, Q-RING-NOT-CARD): a ROUND shape (circle / oval; live data-shape-name, drawing
    // data-shape) is marked: a number in its own ring is not a card text (look.textInRing)
    const ring = v12 && (!!fe.querySelector('[data-shape-name="circle"], [data-shape-name="oval"], [data-shape-name="ellipse"], [data-shape="circle"], [data-shape="oval"], [data-shape="ellipse"], svg.sqs-shape-circle, svg.sqs-shape-oval') || /^(circle|oval|ellipse)$/.test(fe.getAttribute('data-shape') ?? ''));
    if (!text && isShape && !blurred && b.width > 40 && b.height > 40) shapes.push({ id, L: b.left, R: b.right, T: b.top + scrollY, B: b.bottom + scrollY, ring });
    // CHECK VERSION 10 (owner 14 Dec 2026, question Q-CONTACT-PHONE 1): a THIN line drawn as a shape (one side 40px or
    // more, the other under it, e.g. a 1x72 vertical line) is content for the empty-space checks; before v10 it was not seen
    else if ((thinShapes || v12) && !text && isShape && !blurred && Math.max(b.width, b.height) >= 40 && Math.min(b.width, b.height) > 0) thin.push({ id, L: b.left, R: b.right, T: b.top + scrollY, B: b.bottom + scrollY });
    // divider lines: a heading or text right on top of a line is a block-gap too (owner 28 Nov, Contact phone)
    // measured at the drawn line (the hr), not the line block: Squarespace draws it in the middle/bottom of its row
    const hr = fe.querySelector('hr'); const hb = hr ? hr.getBoundingClientRect() : b;
    if (!text && fe.querySelector('hr, .sqs-block-horizontalrule')) rules.push({ id, L: hb.left, R: hb.right, T: hb.top + scrollY, B: hb.bottom + scrollY, text: '(line)', hasText: true, rule: true, sec: fe.closest('section')?.getAttribute('data-section-id') ?? null });
    // A MAP / WIDGET NOT DRAWN YET (owner 8 Dec 2026, WRK HRD Personal Training map: the try put the map's code in but
    // its script does not run there, so the block looked empty and gave false phone-space faults): a block marked
    // data-quick-embed (the try's new code with a script, or a live embed that drew nothing in time) counts as its
    // whole block. A drawn map is measured by its real tiles and box, so a real gap under it is still found.
    const embed = fe.hasAttribute('data-quick-embed');
    if (!text && !embed && (!media.length || isShape)) continue;
    // CARD OVERFLOW (1 Dec 2026, Wellness Home at 1024 px: a quote card and a location card drawn by a code block as a
    // box filling its block ran 16 / 35 px past the box; "spill" only looks left / right): a box with text inside a
    // code block, placed over its whole block (position absolute), whose content is taller than the box
    for (const el of fe.querySelectorAll('.sqs-block-code *')) {
      const st = getComputedStyle(el);
      if (st.position !== 'absolute' || !el.innerText?.trim() || el.clientHeight < 40) continue;
      if (el.scrollHeight > el.clientHeight + 2) { out.faults.push({ type: 'card-overflow', ids: id, px: el.scrollHeight - el.clientHeight, text: el.innerText.trim().replace(/\s+/g, ' ').slice(0, 40) }); break; }
    }
    const parts = [];
    const w = document.createTreeWalker(fe, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim() || getComputedStyle(n.parentElement).visibility === 'hidden') continue;
      const c = clipOf(n.parentElement, fe); const rg = document.createRange(); rg.selectNodeContents(n);
      // TEXT AT ITS LINE BOX (1 Dec 2026, Bloom Home "6" card: a 102px "6" with line height .94 reported "sits across
      // its box's edge" at every width): an inline text box is the font's whole ascent + descent, taller than the line
      // when the line height is under 1; the letters sit inside the lines, so the height is cut to the text's own block
      const lb = lineBoxOf(n.parentElement);
      for (const q of rg.getClientRects()) { if (q.width < 1 || q.height < 1) continue; const L = Math.max(q.left, c.L); const R = Math.min(q.right, c.R); const T = Math.max(q.top, c.T, lb.top); const B = Math.min(q.bottom, c.B, lb.bottom); if (R - L > 1 && B - T > 1) parts.push({ L, R, T, B, text: true }); }
      // LOOK CHECKS (owner 28 Nov: "01" broke into "0 / 1" on phones and no check saw it): a word split over two lines
      // 30 Nov 2026: each PART of a hyphenated word is checked on its own: "exosome-|containing" breaking at its hyphen
      // is normal typography; a break inside a part ("Be|fo|re", "0|1") is still a broken word
      // 1 Dec 2026 (Lumo's About seal): text drawn along a path in an SVG (a turning seal ring) has letters on many
      // heights by design: it is not a broken word (it made every About save "new fault: SWEETS")
      if (n.parentElement.closest('svg')) continue;
      for (const m of n.textContent.matchAll(/[^\s\-‐‑–—]{2,}[\-‐–—]?/g)) {
        const wr = document.createRange(); wr.setStart(n, m.index); wr.setEnd(n, m.index + m[0].length);
        const tops = new Set([...wr.getClientRects()].filter((q) => q.width > 1).map((q) => Math.round(q.top / 6)));
        if (tops.size > 1) out.faults.push({ type: 'broken-word', ids: id, px: tops.size, text: m[0].slice(0, 40) });
      }
    }
    // very big text on a phone (owner 28 Nov: the "6" looked far too big on phones)
    if (phone) for (const el of fe.querySelectorAll('h1, h2, h3, h4, p, span, div')) {
      if (!el.childNodes.length || !el.getClientRects().length || ![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue; // hidden copies (display none) do not count
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs > 72) { out.faults.push({ type: 'big-text', ids: id, px: Math.round(fs), text: el.textContent.trim().slice(0, 40) }); break; }
    }
    for (const el of fe.querySelectorAll('*')) {
      const st = getComputedStyle(el);
      // 1 Dec 2026 (Bloom About "EST. 2018" 0px from its box): a fully see-through fill like rgba(242, 103, 34, 0) is no box
      const fillA = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(st.backgroundColor); const filled = st.backgroundColor !== 'transparent' && !(fillA && Number(fillA[1]) === 0);
      const boxy = ['IMG', 'IFRAME', 'VIDEO', 'svg'].includes(el.tagName) || filled || parseFloat(st.borderLeftWidth) > 0 || parseFloat(st.borderTopWidth) > 0;
      if (!boxy || st.visibility === 'hidden' || st.display === 'none') continue;
      const c = clipOf(el, fe); if (c.R - c.L > 1 && c.B - c.T > 1) parts.push(c);
    }
    if (embed) parts.push({ L: b.left, R: b.right, T: b.top, B: b.bottom });
    if (!parts.length) continue;
    const L = Math.min(...parts.map((p) => p.L)); const R = Math.max(...parts.map((p) => p.R));
    const T = Math.min(...parts.map((p) => p.T)) + scrollY; const B = Math.max(...parts.map((p) => p.B)) + scrollY;
    // a wrapped text line's box includes its trailing space (a few px past the block): text counts from 6px,
    // boxes (pills, buttons, pictures, videos) from 2px
    const over = (p) => Math.max(p.R - b.right, b.left - p.L) - (p.text ? 6 : 2);
    const worst = parts.reduce((a, p) => (over(p) > over(a) ? p : a), parts[0]);
    if (over(worst) > 0) out.faults.push({ type: 'spill', ids: id, px: Math.round(Math.max(worst.R - b.right, b.left - worst.L)), text: text.replace(/\s+/g, ' ').slice(0, 40) });
    // a block as wide as the page (a full-width word band or photo) is meant to touch the page and section edges
    const bleed = b.width >= VW - 4;
    boxes.push({ id, L, R, T, B, tp: parts.filter((p) => p.text).map((p) => ({ L: p.L, R: p.R, T: p.T + scrollY, B: p.B + scrollY })), text: text.slice(0, 30) || '(media)', hasText: !!text, bleed, row: rowOf(fe), btn: !!fe.querySelector('.sqs-block-button-element, [class*="sqs-button-element--"]'), form: !!fe.querySelector('form, .sqs-block-form, .sqs-block-newsletter'), code: !!fe.querySelector('.sqs-block-code'), ctrl: linksOnly(fe), sec: fe.closest('section')?.getAttribute('data-section-id') ?? null, ...(v13 && text ? (() => {
      // v13: the text's alignment and, for the quote card rule, whether it reads as a quote (a heading - orla About: an H4
      // 'Some have been wonderfully amusing.' -, italic, quote marks, blockquote)
      const el = [...fe.querySelectorAll('p, h1, h2, h3, h4, blockquote, pre')].find((e) => e.innerText?.trim() && e.getClientRects().length) ?? fe;
      const st = getComputedStyle(el);
      return { al: st.textAlign, list: fe.querySelector('ul, ol') ? b.left : null, q: { quote: /^H[1-4]$/.test(el.tagName) || st.fontStyle === 'italic' || /^[\u201C\u2018"'\u00AB]/.test(text) || !!fe.querySelector('blockquote'), lines: lineCount(fe), align: st.textAlign } };
    })() : {}) });
    // content almost touching the page edge (1-12px; flush full-width photos are fine), text closer than 16px
    const gapL = L; const gapR = VW - R;
    if (!bleed) for (const [g, side] of [[gapL, 'left'], [gapR, 'right']]) {
      if ((text && g >= 0 && g < 16) || (!text && g > 0.5 && g < 12)) out.faults.push({ type: 'page-edge', ids: id, px: Math.round(g), text: `${side}: ${text.replace(/\s+/g, ' ').slice(0, 30) || '(media)'}` });
    }
    if (watch.some((x) => id === x || id.endsWith(`_${x}`) || x.endsWith(id))) out.lines[id] = lineCount(fe);
    for (const h of fe.querySelectorAll('h1, h2, h3, h4')) out.headings.push({ id, text: h.innerText.trim().slice(0, 40), lines: lineCount(h) });
  }
  // spaces of the changed blocks: from their visible content to the nearest content above and below in the same column
  out.gaps = {};
  for (const a of boxes) {
    if (!watch.some((x) => a.id === x || a.id.endsWith(`_${x}`) || x.endsWith(a.id))) continue;
    const col = boxes.filter((c) => c !== a && Math.min(a.R, c.R) - Math.max(a.L, c.L) > 10);
    const up = col.filter((c) => c.B <= a.T + 2).sort((p, q) => q.B - p.B)[0]; const dn = col.filter((c) => c.T >= a.B - 2).sort((p, q) => p.T - q.T)[0];
    out.gaps[a.id] = { above: up ? Math.round(a.T - up.B) : null, below: dn ? Math.round(dn.T - a.B) : null };
  }
  // content on a box (shape): inside it with less than 20px (phone 16px) to its edges, or sitting across its edge
  // (owner 28 Nov: the Bloom Cares logo on the box's edge, the "6" text with no space on its right)
  const room = phone ? 16 : 20;
  for (const a of boxes) for (const s of shapes) {
    const ox = Math.min(a.R, s.R) - Math.max(a.L, s.L); const oy = Math.min(a.B, s.B) - Math.max(a.T, s.T);
    if (ox <= 2 || oy <= 2) continue;
    const inside = a.L >= s.L - 2 && a.R <= s.R + 2 && a.T >= s.T - 2 && a.B <= s.B + 2;
    const small = (a.R - a.L) * (a.B - a.T) < 0.6 * (s.R - s.L) * (s.B - s.T); // a big photo under a box is a design overlap
    if (inside) {
      // a logo filling its own small box (a badge) is the design: only content that leaves room around it is checked
      if (!a.hasText && (a.R - a.L) * (a.B - a.T) >= 0.4 * (s.R - s.L) * (s.B - s.T)) continue;
      // W3 C: a photo filling its card to the card's edge (flush on 2+ sides, no side short of room) is the design
      if (mediaFillsCard(a, s, room)) continue;
      // a NUMBER CIRCLE (owner method 4, 9 Dec 2026: a native circle shape + its number centred on top; Wellness Root &
      // Rise 11 Dec 2026, "2" 16px from its 62x62 circle): a short number centred on a small round shape is the design
      if (look.numberOnCircle?.(a, s)) continue;
      // a NUMBER IN ITS OWN RING (v12; 16 Dec 2026, Northwind Home: the ring is not a card, D6 is for card texts)
      if (v12 && look.textInRing?.(a, s)) continue;
      const g = Math.min(a.L - s.L, s.R - a.R, a.T - s.T, s.B - a.B);
      // 3 Dec 2026 (owner: "16px side room on phone cards is accepted"): the fault says which room is short
      if (g < room) out.faults.push({ type: 'box-edge', ids: `${a.id} in ${s.id}`, px: Math.round(g), text: `"${a.text}" ${Math.round(g)}px from its box's edge`, side: Math.min(a.L - s.L, s.R - a.R) <= Math.min(a.T - s.T, s.B - a.B) ? 'side' : 'top / bottom' });
    } else if (a.hasText || small) out.faults.push({ type: 'box-edge', ids: `${a.id} on ${s.id}`, px: Math.round(Math.min(ox, oy)), text: `"${a.text}" sits across its box's edge` });
  }
  // v13 CARD WORDS FAR IN (owner 17 Dec 2026, orla Home phone cards: the words ~45-60px in from the picture edge, the
  // design 26px) and QUOTE CARD (orla About: a short quote set left on its card, a quote card is centred)
  if (v13) for (const s of shapes) {
    if (s.ring) continue;
    const inS = (a) => a.L >= s.L - 2 && a.R <= s.R + 2 && a.T >= s.T - 2 && a.B <= s.B + 2;
    const mine = boxes.filter(inS); const texts = mine.filter((a) => a.hasText);
    const pic = mine.find((a) => !a.hasText && Math.abs(a.L - s.L) <= 2 && Math.abs(a.R - s.R) <= 2);
    if (pic) {
      const far = texts.filter((a) => !a.btn && a.tp?.length).map((a) => ({ a, inset: Math.min(...a.tp.map((p) => p.L)) - s.L })).filter((x) => look.cardWordsFarIn?.(x.inset, phone)).sort((x, y) => y.inset - x.inset)[0];
      if (far) out.faults.push({ type: 'card-inset', ids: `${far.a.id} in ${s.id}`, px: Math.round(far.inset), text: `"${far.a.text.replace(/\s+/g, ' ').slice(0, 24)}" ${Math.round(far.inset)}px in from its picture card's edge` });
    }
    const only = texts.filter((a) => !a.btn);
    if (!pic && only.length === 1 && texts.length === 1 && mine.length === 1 && look.quoteNotCentred?.({ ...only[0].q, alone: true })) out.faults.push({ type: 'quote-align', ids: `${only[0].id} in ${s.id}`, px: 0, text: `"${only[0].text.replace(/\s+/g, ' ').slice(0, 30)}": a quote alone on its card, set ${only[0].q.align}, not centred` });
  }
  // two text/button blocks stacked in one column with less than 14px between them (owner 28 Nov: a heading pressed
  // on the paragraph or link under it; the rule is one empty grid row): the nearest block below each text block.
  // Not counted: the lower block sits on a card the upper one is not on (it belongs to the card).
  for (const a of boxes) {
    if (!a.hasText || a.bleed) continue;
    const below = [...boxes, ...rules].filter((c) => c !== a && c.hasText && !c.bleed && c.T >= a.B - 2 && Math.min(a.R, c.R) - Math.max(a.L, c.L) > 10)
      .sort((p, q) => p.T - q.T)[0];
    const onCard = (x) => shapes.find((s) => s.L <= x.L + 2 && s.R >= x.R - 2 && s.T <= x.T + 2 && s.B >= x.B - 2) ?? null;
    // two buttons stacked on phones (the design's 12px pair) are not counted
    // owner W5H (4 Dec 2026): "inside a card, title, text and link may sit in adjacent rows": a unit copy's card (sameCard)
    // or, since 6 Dec 2026 (Wellness Home location cards, owner: "remove the gap between the salon name and the
    // address"), both texts lying on the same card SHAPE
    const shapeCard = !!below && !!onCard(a) && onCard(a) === onCard(below);
    if (below && below.T - a.B < 14 && onCard(below) === onCard(a) && !(a.btn && below.btn) && !sameCard(a, below) && !shapeCard) {
      out.faults.push({ type: 'block-gap', ids: `${a.id} / ${below.id}`, px: Math.round(below.T - a.B), text: `"${a.text.replace(/\s+/g, ' ').slice(0, 24)}" over "${below.text.replace(/\s+/g, ' ').slice(0, 24)}"` });
    }
  }
  // b. BUTTON TOO CLOSE (owner look review, 4 Dec 2026: "the button is too close to the text"; also inside a card): less
  // than one empty row (one grid row + its gap) between a text and the button right under it
  if (look.buttonTooClose) {
    // (14 Dec 2026: a FORM below a text starts with its fields, not its button: no button gap; the old check took the
    // form's submit button for a button block and asked for an empty row the design does not have)
    for (const a of boxes) {
      if (!a.hasText || a.btn || a.bleed || !a.row) continue;
      const below = boxes.filter((c) => c !== a && c.hasText && c.sec === a.sec && c.T >= a.B - 2 && Math.min(a.R, c.R) - Math.max(a.L, c.L) > 10).sort((p, q) => p.T - q.T)[0];
      const row = a.row.h + a.row.gap;
      if (below?.btn && !below.form && look.buttonTooClose(below.T - a.B, row)) out.faults.push({ type: 'button-gap', ids: `${a.id} / ${below.id}`, px: Math.round(below.T - a.B), text: `"${a.text.replace(/\s+/g, ' ').slice(0, 24)}" over the button "${below.text.replace(/\s+/g, ' ').slice(0, 24)}" (one empty row = ${Math.round(row)}px)` });
    }
    // a NATIVE LIST item: its text and its button (Squarespace's own list section, no grid: the page's grid row)
    const pageRow = rowOf(null);
    if (pageRow) for (const item of document.querySelectorAll('section .list-item')) {
      if (item.closest('header, footer, #footer-sections')) continue;
      const btn = item.querySelector('.list-item-content__button'); const txt = item.querySelector('.list-item-content__description') ?? item.querySelector('.list-item-content__title');
      if (!btn || !txt || !btn.getClientRects().length || !txt.innerText.trim()) continue;
      const rg = document.createRange(); rg.selectNodeContents(txt); const tb = Math.max(...[...rg.getClientRects()].filter((q) => q.width > 1).map((q) => q.bottom));
      const gap = btn.getBoundingClientRect().top - tb; const row = pageRow.h + pageRow.gap;
      if (Number.isFinite(gap) && look.buttonTooClose(gap, row)) out.faults.push({ type: 'button-gap', ids: `list ${item.closest('section')?.getAttribute('data-section-id') ?? '?'} "${btn.innerText.trim().slice(0, 20)}"`, px: Math.round(gap), text: `"${txt.innerText.trim().replace(/\s+/g, ' ').slice(0, 24)}" over the button "${btn.innerText.trim().slice(0, 24)}" (one empty row = ${Math.round(row)}px)` });
    }
  }
  // a. ONE WORD ALONE (owner look review, 4 Dec 2026, at 1440 / 1024 / 390): a paragraph whose last line holds one word
  if (look.aloneOnLastLine && [1440, 1024, 390].includes(Math.round(VW))) {
    for (const p of document.querySelectorAll('section p')) {
      if (p.closest('header, footer, #footer-sections, svg') || !p.getClientRects().length || getComputedStyle(p).visibility === 'hidden') continue;
      const tops = []; const tw = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let tn;
      while ((tn = tw.nextNode())) for (const m of tn.textContent.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length); const q = [...r.getClientRects()].filter((x) => x.width > 1).pop(); if (q) tops.push(q.top); } // where the word ENDS (6 Dec 2026: a word broken at its dash, "psychiatric–mental", sits on both lines)
      if (!look.aloneOnLastLine(tops)) continue;
      const words = p.innerText.trim().split(/\s+/); const fe = p.closest('.fe-block');
      out.faults.push({ type: 'one-word-line', ids: fe ? idOf(fe) : `${p.closest('section')?.getAttribute('data-section-id') ?? '?'} "${words.slice(0, 3).join(' ')}"`, px: 1, text: `"${words.slice(-5, -1).join(' ')} / ${words[words.length - 1]}": one word alone on the last line` });
    }
  }
  // no space at a section's top or bottom (owner 28 Nov: the phone hero had no empty row under it): the nearest
  // text to the section's edge closer than 24px, unless a photo is nearer (a photo may fill to the edge)
  for (const sec of document.querySelectorAll('section[data-section-id]')) {
    if (sec.closest('header, footer, #footer-sections')) continue;
    const q = sec.getBoundingClientRect(); const sT = q.top + scrollY; const sB = q.bottom + scrollY;
    const mine = boxes.filter((a) => a.sec === sec.getAttribute('data-section-id'));
    if (!mine.length || q.height < 60) continue;
    const low = mine.reduce((x, y) => (y.B > x.B ? y : x)); const high = mine.reduce((x, y) => (y.T < x.T ? y : x));
    if (low.hasText && !low.bleed && sB - low.B < 24) out.faults.push({ type: 'section-edge', ids: low.id, px: Math.round(sB - low.B), text: `bottom: "${low.text}"` });
    if (high.hasText && !high.bleed && high.T - sT < 24) out.faults.push({ type: 'section-edge', ids: high.id, px: Math.round(high.T - sT), text: `top: "${high.text}"` });
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i]; const c = boxes[j];
    const ox = Math.min(a.R, c.R) - Math.max(a.L, c.L); const oy = Math.min(a.B, c.B) - Math.max(a.T, c.T);
    // 30 Nov 2026: an overlay that covers EXACTLY its picture (an image card's words, a photo fade: recipes/image-cards.mjs)
    // is the design, not an overlap; any other overlap still counts
    const area = (p) => Math.max(0, p.R - p.L) * Math.max(0, p.B - p.T);
    const same = (p, q) => { const i = Math.max(0, Math.min(p.R, q.R) - Math.max(p.L, q.L)) * Math.max(0, Math.min(p.B, q.B) - Math.max(p.T, q.T)); return i >= 0.85 * Math.max(area(p), area(q)); };
    if ((a.text === '(media)' || c.text === '(media)') && same(a, c)) continue;
    // a CODE block whose visible content lies wholly inside a picture is that picture's overlay (its words + fade)
    const within = (p, q) => p.L >= q.L - 4 && p.R <= q.R + 4 && p.T >= q.T - 4 && p.B <= q.B + 4;
    if ((a.code && c.text === '(media)' && within(a, c)) || (c.code && a.text === '(media)' && within(c, a))) continue;
    // 9 Dec 2026 (MassHealth draft; owner method 3, a badge Squarespace can't build = a small code block drawing only
    // the badge): a small CODE badge (a quarter of the picture or less, no links) laid on a picture's corner or edge is
    // the design's seal on the photo, not an overlap
    const badgeOn = (p, m) => p.code && !p.ctrl && m.text === '(media)' && area(p) <= 0.25 * area(m);
    if (badgeOn(a, c) || badgeOn(c, a)) continue;
    // 30 Nov 2026: a TEXT lying wholly on a card (a shape) that is itself laid over the picture = a label card on a
    // photo (Harbor Health Home: the name card on the portrait's corner, as the design draws it), not an overlap
    const onCard = (t, m) => t.hasText && !t.code && m.text === '(media)'
      && shapes.some((s) => s.id !== m.id && within(t, s) && Math.min(s.R, m.R) > Math.max(s.L, m.L) && Math.min(s.B, m.B) > Math.max(s.T, m.T));
    if (onCard(a, c) || onCard(c, a)) continue;
    // 6 Dec 2026 (Wellness Home "Ancient Wisdom"): a PICTURE lying wholly on its own card (a round photo on a cream
    // circle) laid over a bigger picture = layered photos, the same as a label card on a photo; not an overlap
    const picOnCard = (t, m) => t.text === '(media)' && m.text === '(media)' && t !== m && area(t) < area(m)
      && shapes.some((s) => s.id !== m.id && within(t, s) && Math.min(s.R, m.R) > Math.max(s.L, m.L) && Math.min(s.B, m.B) > Math.max(s.T, m.T));
    if (picOnCard(a, c) || picOnCard(c, a)) continue;
    // 14 Dec 2026 (a book cover laid on its faded pocket-watch backdrop, as the approved design draws it): a PICTURE lying
    // wholly inside a bigger PICTURE = layered pictures, not an overlap (the design compare still checks both places);
    // a picture that only partly covers another still counts
    const picInPic = (t, m) => t.text === '(media)' && m.text === '(media)' && t !== m && area(t) < area(m) && within(t, m);
    if (picInPic(a, c) || picInPic(c, a)) continue;
    // 30 Nov 2026: a picture covered (85%+) by a CODE overlay of its own size is a BACKGROUND photo with a scrim (a hero
    // photo behind its words on a phone, as the design draws it): words and buttons on it are the design, not overlaps
    const scrimmed = (m) => m.text === '(media)' && (boxes.some((s) => s.code && s !== m && same(s, m)) || scrims.some((s) => same(s, m)));
    // 1 Dec 2026 (Wellness Regenerative Medicine hero): a CODE block that holds only links (the real buttons the owner wants as
    // code, archive/owner-rules/feedback-real-buttons-code-blocks.md) on that photo is a button on it too, like a native button
    if ((a.hasText && (!a.code || a.ctrl) && scrimmed(c)) || (c.hasText && (!c.code || c.ctrl) && scrimmed(a))) continue;
    if (ox > 2 && oy > 2) out.faults.push({ type: 'overlap', ids: [a.id, c.id].sort().join(' x '), px: Math.round(Math.min(ox, oy)), text: `"${a.text}" x "${c.text}"` });
  }
  // v12 LINE ON TEXT (owner 17 Dec 2026, orla: the red line after a label ran over the label's last letters at 1024 on
  // all 5 pages; the overlap rule above never saw it: a 1px line is no box, and it needs 2px each way): a thin line
  // (a thin shape or a divider line) crossing the WORDS of a text (their own line boxes, not the text block)
  if (v12) for (const t of [...thin, ...rules]) for (const a of boxes) {
    if (!a.hasText || !a.tp?.length || a.id === t.id) continue;
    let hit = 0;
    for (const p of a.tp) { const ix = Math.min(p.R, t.R) - Math.max(p.L, t.L); const iy = Math.min(p.B, t.B) - Math.max(p.T, t.T); if (ix > 0 && iy > 0 && Math.max(ix, iy) > 2) hit = Math.max(hit, Math.max(ix, iy)); }
    if (hit) out.faults.push({ type: 'line-on-text', ids: [a.id, t.id].sort().join(' x '), px: Math.round(hit), text: `"${a.text}" x (line)` });
  }
  const btnEls = [];
  // SAME KIND, SAME LOOK (owner 28 Nov: "not all links are the same; the first one is right"): every text link
  // (tertiary) / primary / secondary button of the page drawn with its font size, weight, letter spacing, case, the
  // space under its words and its underline; a look that differs from the most common one of its kind is a fault
  // (style-mismatch). Cause seen: a button block set to Fill (stretched) gets padding 0, so its line sits on the words.
  const kinds = {};
  for (const el of document.querySelectorAll('.sqs-button-element--tertiary, .sqs-button-element--primary, .sqs-button-element--secondary')) {
    if (el.closest('header, footer, #footer-sections') || !el.getClientRects().length) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    // colours are left out (a light section draws its buttons dark by design); form send buttons are their own kind;
    // sizes are rounded to whole px (13.8 and 14 look the same)
    // a LIST section's item button is its own kind (the list look draws it as a text link; owner 6 Dec 2026, Wellness)
    const kind = (el.closest('form') ? 'form ' : el.closest('.user-items-list') ? 'list ' : '') + ['tertiary', 'primary', 'secondary'].find((k) => el.classList.contains(`sqs-button-element--${k}`));
    const px = (v) => `${Math.round(parseFloat(v) || 0)}px`;
    // v11 (alexmorgan 14 Dec 2026, "Book now" x12): a FILL button (Stretch, .sqs-stretched: padding 0, its height from the
    // block) of a solid / outline kind is compared on its look, never its padding; a text link keeps it (its line)
    const fill = !/tertiary/.test(kind) && !!el.closest('.sqs-stretched');
    const fe = el.closest('.fe-block');
    // v12 (owner 17 Dec 2026, orla Home: "KEEP ME INFORMED" drawn 10% smaller by a block Scale 0.9; its font size was
    // the same, so this rule passed it): the DRAWN size counts: a Scale on the link or its block is part of its look
    let sc = 1; if (v12) for (let e = el; e; e = e.parentElement) { const mm = /^matrix\(([^,]+),\s*([^,]+)/.exec(getComputedStyle(e).transform ?? ''); if (mm) sc *= Math.hypot(+mm[1], +mm[2]); if (e === fe) break; }
    const scaled = Math.abs(sc - 1) > 0.02 ? ` Scale ${sc.toFixed(2)}` : '';
    // v13 (owner 17 Dec 2026, orla Home phone: one card link's underline dark, the others red): the UNDERLINE colour is
    // part of the look, said as "text colour" when it is the link's own colour (a dark section's links stay alike)
    const ucol = parseFloat(cs.borderBottomWidth) > 0 ? cs.borderBottomColor : /underline/.test(cs.textDecorationLine) ? cs.textDecorationColor : null;
    const under = v13 && ucol ? ` underline ${ucol === cs.color ? 'text colour' : ucol}` : '';
    const look = [px(cs.fontSize), cs.fontWeight, px(cs.letterSpacing), cs.textTransform, px(cs.borderBottomWidth)].join(' ') + scaled + under;
    const sig = fill ? `${look} (Fill)` : [px(cs.fontSize), cs.fontWeight, px(cs.letterSpacing), cs.textTransform, px(cs.paddingBottom), px(cs.borderBottomWidth)].join(' ') + scaled + under;
    if (v12 && !el.closest('form')) btnEls.push({ el, id: fe ? idOf(fe) : '?', text: el.innerText.trim().slice(0, 30) }); (kinds[kind] ??= []).push({ id: fe ? idOf(fe) : '?', sig, look, fill, text: el.innerText.trim().slice(0, 30) });
  }
  for (const [kind, list] of Object.entries(kinds)) {
    const fit = list.filter((x) => !x.fill); const base = fit.length ? fit : list; // the most common look of the Fit buttons
    const count = {}; for (const x of base) count[x.sig] = (count[x.sig] ?? 0) + 1;
    const common = Object.entries(count).sort((a, b) => b[1] - a[1])[0][0]; const commonLook = base.find((x) => x.sig === common).look;
    for (const x of list) if (x.fill ? x.look !== commonLook : x.sig !== common) out.faults.push({ type: 'style-mismatch', ids: x.id, px: 0, text: `${kind} link "${x.text}": ${x.sig} vs most: ${x.fill ? commonLook : common}` });
  }
  // v12 BUTTON PAIRS (owner 17 Dec 2026, orla In Sync): on the PHONE two buttons / links stacked with almost no room
  // between their DRAWN parts (the frame / fill, else the words and their line) = button-stack; on the COMPUTER a button
  // and a link side by side whose words are not level = button-level. out.pairs lists every pair measured.
  if (v12) {
    out.pairs = [];
    const drawnOf = (el) => {
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      const fa = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(cs.backgroundColor); const filled = cs.backgroundColor !== 'transparent' && !(fa && Number(fa[1]) === 0);
      const framed = filled || ['Top', 'Left', 'Right'].some((k) => parseFloat(cs[`border${k}Width`]) > 0);
      let L = Infinity; let R = -Infinity; let T = Infinity; let B = -Infinity; let mT = Infinity; let mB = -Infinity;
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) { if (q.width < 1) continue; L = Math.min(L, q.left); R = Math.max(R, q.right); T = Math.min(T, q.top); B = Math.max(B, q.bottom); mT = Math.min(mT, q.top); mB = Math.max(mB, q.bottom); } }
      if (framed) { L = r.left; R = r.right; T = r.top; B = r.bottom; } else if (parseFloat(cs.borderBottomWidth) > 0) B = Math.max(B, r.bottom);
      return { L, R, T: T + scrollY, B: B + scrollY, mid: (mT + mB) / 2 + scrollY };
    };
    const bs = btnEls.map((x) => ({ ...x, ...drawnOf(x.el) })).filter((x) => Number.isFinite(x.T) && x.R > x.L);
    for (const a of bs) for (const c of bs) {
      if (a === c || a.id === c.id) continue;
      const ix = Math.min(a.R, c.R) - Math.max(a.L, c.L); const iy = Math.min(a.B, c.B) - Math.max(a.T, c.T);
      if (phone && ix > 20 && c.T >= a.B - 2 && c.T - a.B < 120) {
        const lo = Math.min(a.L, c.L); const hi = Math.max(a.R, c.R);
        if (boxes.some((o) => o.id !== a.id && o.id !== c.id && o.T >= a.B - 1 && o.B <= c.T + 1 && Math.min(o.R, hi) > Math.max(o.L, lo))) continue;
        const gap = Math.round(c.T - a.B); out.pairs.push({ kind: 'stack', a: a.text, c: c.text, px: gap });
        if (look.buttonStackTight?.(gap)) out.faults.push({ type: 'button-stack', ids: `${a.id} ${c.id}`, px: gap, text: `"${a.text}" over "${c.text}": ${gap}px between them` });
      }
      if (!phone && a.R <= c.L + 2 && iy > 0 && c.L - a.R < 200) {
        const off = Math.round(Math.abs(a.mid - c.mid) * 10) / 10; out.pairs.push({ kind: 'side', a: a.text, c: c.text, px: off });
        if (look.buttonsNotLevel?.(off)) out.faults.push({ type: 'button-level', ids: `${a.id} ${c.id}`, px: Math.round(off), text: `"${a.text}" and "${c.text}" words ${off}px apart in height` });
      }
    }
    // v13 BUTTON INDENT (owner 17 Dec 2026, orla The Book hero: the text at x60, its buttons from x111): the first
    // button / link of a row under a LEFT-aligned text in its column starts where the words start
    if (v13) for (const a of bs) {
      if (bs.some((c) => c !== a && c.id !== a.id && c.R <= a.L + 2 && Math.min(a.B, c.B) - Math.max(a.T, c.T) > 0 && a.L - c.R < 200)) continue; // not the first of its row
      const own = boxes.find((o) => o.id === a.id); if (!own) continue;
      const tw = (o) => ({ L: Math.min(...o.tp.map((p) => p.L)), R: Math.max(...o.tp.map((p) => p.R)) });
      const up = boxes.filter((o) => o.hasText && !o.btn && !o.form && o.sec === own.sec && o.tp?.length && o.B <= a.T + 2 && a.T - o.B < 160)
        .filter((o) => { const w = tw(o); return Math.min(w.R, a.R) - Math.max(w.L, a.L) > 0.5 * Math.min(w.R - w.L, a.R - a.L); }).sort((p, q) => q.B - p.B)[0];
      if (!up || !/^(left|start|justify)$/.test(String(up.al))) continue;
      const off = Math.round(a.L - (up.list != null ? Math.min(up.list, tw(up).L) : tw(up).L)); // a list: the bullets' edge (orla In Sync: the button under the bullets, not under the words)
      if (look.buttonIndented?.(off)) out.faults.push({ type: 'button-indent', ids: `${up.id} ${a.id}`, px: Math.abs(off), text: `"${a.text}" starts ${Math.abs(off)}px ${off > 0 ? 'right' : 'left'} of the words above ("${up.text.replace(/\s+/g, ' ').slice(0, 20)}")` });
    }
  }
  // EMPTY SPACE (owner 28 Nov: "some sections have a bit too much empty space"): the tallest band of a section with
  // no content across the whole width (blocks, shapes, lines and the section's own edges count), in px and as a
  // share of the screen height. Node marks it (empty-gap) only when it is far over the rest of the page (see below).
  out.bands = []; const bottoms = []; const rooms = [];
  for (const sec of document.querySelectorAll('section[data-section-id]')) {
    if (sec.closest('header, footer, #footer-sections')) continue;
    const q = sec.getBoundingClientRect(); if (q.height < 60) continue;
    const sT = q.top + scrollY; const sB = q.bottom + scrollY; const sid = sec.getAttribute('data-section-id');
    const iv = [...boxes.filter((a) => a.sec === sid), ...rules.filter((a) => a.sec === sid),
      ...shapes.filter((s) => s.T >= sT - 2 && s.B <= sB + 2), ...thin.filter((s) => s.T >= sT - 2 && s.B <= sB + 2)].map((a) => [Math.max(sT, a.T), Math.min(sB, a.B)]).filter(([t, b]) => b > t).sort((x, y) => x[0] - y[0]);
    if (!iv.length) continue;
    let end = sT; let top = null;
    const gaps = [];
    for (const [t, b] of iv) { if (t > end) gaps.push({ at: top === null ? 'top' : 'inside', px: t - end, from: end }); end = Math.max(end, b); top = 1; }
    if (sB > end) gaps.push({ at: 'bottom', px: sB - end, from: end });
    // v13 ROOM ABOVE (owner 17 Dec 2026, orla About / The Book phone: ~140px empty above the quote cards and above the
    // book picture): the empty room above each picture / card, from the part above or the section top
    if (v13) {
      const hd = document.querySelector('header'); const hb = hd ? hd.getBoundingClientRect().bottom + scrollY : -Infinity; const under = hb > sT && hb < sB ? hb - sT : 0;
      const kindAt = (t) => { const at = [...boxes.filter((a) => a.sec === sid).map((a) => ({ T: a.T, k: !a.hasText ? 'picture' : 'other' })), ...shapes.filter((s) => s.T >= sT - 2 && s.B <= sB + 2).map((s) => ({ T: s.T, k: 'card' }))].filter((x) => Math.abs(Math.max(sT, x.T) - t) <= 4).map((x) => x.k);
        return at.includes('card') ? 'card' : at.includes('picture') ? 'picture' : 'other'; };
      const nOf = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('header, footer, #footer-sections')).indexOf(sec) + 1;
      const photoSec = !!sec.querySelector('.section-background img');
      let e2 = sT; let first = true;
      for (const [t, bb] of iv) { if (t > e2 + 0.5) rooms.push({ sid, n: nOf, px: Math.round(first ? Math.max(0, t - e2 - under) : t - e2), at: first ? 'top' : 'inside', kind: kindAt(t), photo: photoSec }); else if (first) rooms.push({ sid, n: nOf, px: 0, at: 'top', kind: kindAt(t), photo: photoSec }); e2 = Math.max(e2, bb); first = false; }
    }
    if (v12) bottoms.push({ sid, n: [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('header, footer, #footer-sections')).indexOf(sec) + 1, px: Math.round(Math.max(0, sB - end)), photo: !!sec.querySelector('.section-background img') });
    const worst = gaps.reduce((x, y) => (y.px > (x?.px ?? 0) ? y : x), null);
    // c. PHONE SPACE (owner look review, 4 Dec 2026: "too much empty space above the accordion", "the gaps are too big"):
    // a gap more than about 2 times one empty grid row; the top gap counts from under a header laid over the section
    const grid = sec.querySelector('.fluid-engine'); const gr = grid ? rowOf(grid) : null;
    if (phone && look.phoneSpaceFaults && gr) {
      const hd = document.querySelector('header'); const hb = hd ? hd.getBoundingClientRect().bottom + scrollY : -Infinity;
      const under = hb > sT && hb < sB ? hb - sT : 0; const unit = gr.h + 2 * gr.gap;
      // a section with a BACKGROUND PHOTO: the room under its last part shows the photo (6 Dec 2026, Wellness Integrative
      // hero and close; scripts/phone-fit.mjs keeps those rows), it is not an empty gap
      const photoBg = !!sec.querySelector('.section-background img');
      const seen = gaps.map((g, i) => ({ ...g, i, px: g.at === 'top' ? g.px - under : g.px })).filter((g) => !(photoBg && g.at === 'bottom'));
      for (const g of look.phoneSpaceFaults(seen, unit)) out.faults.push({ type: 'phone-space', ids: `${sid} ${g.at}#${g.i}`, px: Math.round(g.px), text: `section ${[...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('header, footer, #footer-sections')).indexOf(sec) + 1}, ${g.at === 'top' ? 'above the first part' : g.at === 'bottom' ? 'under the last part' : 'between two parts'}: ${Math.round(g.px)}px (one empty row = ${Math.round(unit)}px)` });
    }
    if (worst) out.bands.push({ sec: sid, at: worst.at, px: Math.round(worst.px), y: Math.round(worst.from), H: Math.round(q.height) });
  }
  // v12 BOTTOM ROOM (owner 17 Dec 2026, orla: big empty room under the last button of a section, In Sync Journal 183px
  // at 1440 where the page's other sections have about 110; the design compare passed it because the DESIGN had it):
  // a section's room under its last part far over the page's usual room at this width (look.bottomRoomFaults)
  // v13 FORM GAP (owner 17 Dec 2026, orla In Sync phone: ~120px from the words to the first field): from the words above
  // a form (its own title / text, or the text block above it) to its first field
  if (v13) {
    for (const fe of document.querySelectorAll('.fe-block')) {
      if (fe.closest('header, footer, #footer-sections') || !fe.querySelector('form')) continue;
      const field = [...fe.querySelectorAll('input:not([type=hidden]):not([type=submit]), textarea, select')].map((x) => x.getBoundingClientRect()).filter((q) => q.width > 20 && q.height > 10).sort((p, q) => p.top - q.top)[0];
      if (!field) continue; const fT = field.top + scrollY; const id = idOf(fe); const me = boxes.find((o) => o.id === id);
      let above = -Infinity; const tw = document.createTreeWalker(fe, NodeFilter.SHOW_TEXT); let tn;
      while ((tn = tw.nextNode())) { if (!tn.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(tn); for (const q of rg.getClientRects()) if (q.width > 2 && q.height > 2 && q.bottom + scrollY <= fT + 1) above = Math.max(above, q.bottom + scrollY); }
      // (orla Home: the form on its own card, the words of the section above the card and a line between = no form gap)
      const card = shapes.filter((c) => c.L <= field.left + 2 && c.R >= field.right - 2 && c.T <= fT && c.B >= fT).sort((x, y) => (x.R - x.L) * (x.B - x.T) - (y.R - y.L) * (y.B - y.T))[0];
      const ln = (lo, hi) => [...rules, ...thin].some((r) => r.T >= lo - 1 && r.B <= hi + 1 && Math.min(r.R, field.right) - Math.max(r.L, field.left) > 10);
      for (const o of boxes) if (o.id !== id && o.hasText && !o.btn && o.sec === me?.sec && o.B <= fT + 1 && Math.min(o.R, field.right) - Math.max(o.L, field.left) > 0.5 * Math.min(o.R - o.L, field.right - field.left)
        && (!card || (o.T >= card.T - 2 && o.L >= card.L - 2 && o.R <= card.R + 2)) && !ln(o.B, fT)) above = Math.max(above, o.B);
      if (Number.isFinite(above)) rooms.push({ sid: me?.sec ?? '?', n: 0, px: Math.round(fT - above), at: 'inside', kind: 'form', id, form: true });
    }
    out.rooms = rooms;
    // the usual room comes from the rooms between parts (the form gaps are compared with it, not counted in it)
    const usualRows = rooms.filter((r) => !r.form);
    for (const r of look.roomAboveFaults?.([...usualRows.map((x) => (x.kind === 'form' ? { ...x, kind: 'other' } : x))]) ?? []) out.faults.push({ type: 'room-above', ids: `${r.sid} ${r.kind}`, px: r.px, text: `section ${r.n}: ${r.px}px empty above the ${r.kind} (the page's usual ${r.usual}px ${r.at === 'top' ? 'at a section top' : 'between parts'})` });
    const usual = look.roomAboveFaults?.([...usualRows.map((x) => ({ ...x, kind: 'other' })), ...rooms.filter((r) => r.form)]) ?? [];
    for (const r of usual.filter((x) => x.form)) out.faults.push({ type: 'form-gap', ids: r.id, px: r.px, text: `${r.px}px from the words above to the form's first field (the page's usual gap ${r.usual}px)` });
  }
  if (v12) { out.bottoms = bottoms; for (const r of look.bottomRoomFaults?.(bottoms) ?? []) out.faults.push({ type: 'bottom-room', ids: `${r.sid} bottom`, px: r.px, text: `section ${r.n}: ${r.px}px under the last part (the page's usual ${r.usual}px)` }); }
  // PICTURES drawn with a crop (object-fit cover: block photos and section backgrounds), for the face check: the
  // drawn box, the visible part (clipped by the section and the screen), the crop position (= the focal point)
  out.pics = [];
  for (const img of document.querySelectorAll('section img')) {
    if (img.closest('header, footer, #footer-sections')) continue;
    const cs = getComputedStyle(img); if (cs.objectFit !== 'cover' || cs.visibility === 'hidden') continue;
    const r = img.getBoundingClientRect(); if (r.width < 40 || r.height < 40) continue;
    const sec = img.closest('section'); const c = clipOf(img, sec);
    const m = cs.objectPosition.match(/(-?[\d.]+)%\s+(-?[\d.]+)%/);
    const fe = img.closest('.fe-block');
    out.pics.push({ id: fe ? idOf(fe) : `background of ${sec.getAttribute('data-section-id')}`, src: (img.currentSrc || img.src).split('?')[0],
      L: r.left, T: r.top + scrollY, W: r.width, H: r.height, cL: Math.max(0, c.L), cR: Math.min(VW, c.R), cT: c.T + scrollY, cB: c.B + scrollY,
      px: m ? m[1] / 100 : 0.5, py: m ? m[2] / 100 : 0.5, ...(v13 ? { nw: img.naturalWidth, nh: img.naturalHeight } : {}) });
  }
  return out;
}

/** measureInPage in the frame, with the source of the pure rules it uses (W3 C; a CDP evaluation, no eval in the page). */
/** Runs in the page. Code blocks that run a script (or hold an iframe) and have drawn nothing yet, e.g. a map before
 * its script ran. mark = true marks them data-quick-embed (the measure then counts each as its whole block). */
export function embedsPending(mark = false) {
  const drawn = (root) => !!root.innerText?.trim() || [...root.querySelectorAll('img, iframe, canvas, svg, video')]
    .some((e) => { const r = e.getBoundingClientRect(); return r.width >= 20 && r.height >= 20; });
  let n = 0;
  for (const fe of document.querySelectorAll('.fe-block')) {
    if (fe.closest('header, footer, #footer-sections') || fe.hasAttribute('data-quick-embed')) continue;
    // (14 Dec 2026: a native EMBED / VIDEO block too, e.g. a TikTok player that has not drawn yet)
    const code = fe.querySelector('.sqs-block-code, .sqs-block-embed, .sqs-block-video'); if (!code || (code.matches('.sqs-block-code') && !code.querySelector('script, iframe'))) continue;
    const b = fe.getBoundingClientRect(); if (b.width < 2 || b.height < 2) continue; // hidden at this width
    if (drawn(code)) continue;
    n++; if (mark) fe.setAttribute('data-quick-embed', '1');
  }
  return n;
}
export const embedsCall = (mark) => `(${embedsPending.toString()})(${mark ? 'true' : 'false'})`;
export const EMBED_RX = /<script\b|<iframe\b|<embed\b|<object\b/i;

/** CHECK VERSION 10 (owner 14 Dec 2026): thin line shapes count in phone-space; quick.mjs sets it for a v10 site. */
let THIN_SHAPES = false;
export const setThinShapes = (on) => { THIN_SHAPES = !!on; };
const _measureCall = (args) => `(${measureInPage.toString()})(${JSON.stringify(args)}, ${mediaFillsCard.toString()}, { aloneOnLastLine: ${aloneOnLastLine.toString()}, buttonTooClose: ${buttonTooClose.toString()}, phoneSpaceFaults: ${phoneSpaceFaults.toString()}, numberOnCircle: ${numberOnCircle.toString()}, textInRing: ${textInRing.toString()}, buttonStackTight: ${buttonStackTight.toString()}, buttonsNotLevel: ${buttonsNotLevel.toString()}, bottomRoomFaults: ${bottomRoomFaults.toString()}, buttonIndented: ${buttonIndented.toString()}, cardWordsFarIn: ${cardWordsFarIn.toString()}, quoteNotCentred: ${quoteNotCentred.toString()}, roomAboveFaults: ${roomAboveFaults.toString()} })`;
/** Runs in the page, on what measureInPage gave (pure on the given document; 15 Dec 2026, Northwind exploration-in-action):
 * a block HELD in the try has no words yet (quick.mjs writes its first words as data-quick-label, layout-changes.mjs
 * heldLabel); an OVERLAP fault then names it by those words instead of "(media)", as the saved page will, so a page's
 * exception for "(media)" x "Join Our Research" matches. Only the fault TEXT changes; it runs AFTER measureInPage, so the
 * check set (check-version.mjs fingerprint) stays the same. a = the earlier block on the page (measureInPage's pair order). */
export function labelHeldFaults(out, doc = document) {
  const M = '"(media)"';
  const elOf = (id) => (id ? doc.querySelector(`.fe-block-${id}`) : null);
  const labelOf = (el) => (el && !String(el.innerText ?? '').trim() ? el.getAttribute('data-quick-label') || null : null);
  for (const f of out?.faults ?? []) {
    if (f.type !== 'overlap' || typeof f.text !== 'string' || !f.text.includes(M)) continue;
    const els = String(f.ids).split(' x ').map(elOf);
    if (els.length !== 2 || !els[0] || !els[1] || els[0] === els[1]) continue;
    const [ea, ec] = els[0].compareDocumentPosition(els[1]) & 4 ? els : [els[1], els[0]]; // 4 = FOLLOWING
    const la = labelOf(ea); const lc = labelOf(ec);
    if (lc && f.text.endsWith(` x ${M}`)) f.text = `${f.text.slice(0, -M.length)}"${lc}"`;
    if (la && f.text.startsWith(`${M} x `)) f.text = `"${la}"${f.text.slice(M.length)}`;
  }
  return out;
}
/** CHECK VERSION 12 (owner 17 Dec 2026): the v12 look rules (v12-rules.mjs); quick.mjs sets it for a v12 site. */
let V12 = false;
export const setV12 = (on) => { V12 = !!on; };
/** CHECK VERSION 13 (owner 18 Dec 2026): the v13 look rules (v13-rules.mjs) on top of v12; quick.mjs sets it for a v13 site. */
let V13 = false;
export const setV13 = (on) => { V13 = !!on; };
export const measureCall = (args) => `(${labelHeldFaults.toString()})(${_measureCall({ ...(THIN_SHAPES ? { thinShapes: true } : {}), ...(V12 || V13 ? { v12: true } : {}), ...(V13 ? { v13: true } : {}), ...args })})`;
