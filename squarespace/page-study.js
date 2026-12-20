// Deep, read-only study of ONE page of the practice site, as the editor shows it: every section's
// settings and grid, every block's type and settings, and each block's place on the desktop AND
// phone grid. Used to copy the owner's real pages exactly and learn the rules they follow.
//   node squarespace/page-study.js [address, default "" = the home page]
// Output: data/editor-map/page-study-<name>.json and a short report.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, openPracticePage, previewOf } from './practice.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs in the page: sections and blocks with everything the builder needs to make them again. */
export function readPageDeep(opts = {}) {
  // opts.full: keep whole texts and code (for copying a page); otherwise they are cut short.
  const cut = (str, n) => (opts && opts.full ? str : str.slice(0, n));
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.round(n * 10) / 10 : null; };
  const colour = (v) => (v && v !== 'rgba(0, 0, 0, 0)' ? v : null);
  const sections = [...document.querySelectorAll('section[data-section-id]')].filter((s) => !s.closest('footer, header') && !s.parentElement.closest('section[data-section-id]'));
  return sections.map((s, si) => {
    let settings = null;
    try { settings = JSON.parse(s.getAttribute('data-current-styles') || 'null'); } catch { /* none */ }
    const fe = s.querySelector('.fluid-engine');
    const g = fe ? getComputedStyle(fe) : null;
    const rowsList = g ? g.gridTemplateRows.split(' ').map(parseFloat).filter(Number.isFinite) : [];
    const blocks = fe ? [...fe.querySelectorAll(':scope > .fe-block')].map((feb) => {
      const cs = getComputedStyle(feb);
      const b = feb.querySelector('.sqs-block');
      const type = (b?.getAttribute('data-definition-name') || [...(b?.classList ?? [])].find((c) => /^sqs-block-(?!content|website)/.test(c)) || '').replace('website.components.', '').replace('sqs-block-', '');
      const r = feb.getBoundingClientRect();
      const out = {
        id: ([...feb.classList].find((c) => /^fe-block-./.test(c)) || '').replace('fe-block-', ''),
        type,
        col: [Number(cs.gridColumnStart), Number(cs.gridColumnEnd)],
        row: [Number(cs.gridRowStart), Number(cs.gridRowEnd)],
        z: cs.zIndex,
        px: { w: Math.round(r.width), h: Math.round(r.height) },
        // Block alignment from its toolbar (Align left / center / right, and vertical top / middle / bottom).
        align: b ? { h: getComputedStyle(b).justifyContent, v: getComputedStyle(b).alignItems } : null,
        // Pixel box inside its section (left/top from the section's own top-left corner).
        // Design > Transforms (offset, rotate, scale, skew, opacity), from the block's own style variables.
        transform: (() => {
          const t = [...feb.querySelectorAll('style.transform-vars')].map((x) => x.textContent).join(' ');
          const v = (k) => (t.match(new RegExp('--' + k + ':\\s*([^;]+);')) || [])[1]?.trim() ?? null;
          const o = { opacity: v('opacity'), translateX: v('translate-x'), translateY: v('translate-y'), rotation: v('rotation'), scaleX: v('scale-x'), scaleY: v('scale-y'), skewX: v('skew-x'), skewY: v('skew-y'), originX: v('origin-x'), originY: v('origin-y') };
          const plain = { opacity: '100%', translateX: '0px', translateY: '0px', rotation: '0deg', scaleX: '100%', scaleY: '100%', skewX: '0deg', skewY: '0deg', originX: '50%', originY: '50%' };
          const changed = Object.fromEntries(Object.entries(o).filter(([k, x]) => x != null && x !== plain[k]));
          return Object.keys(changed).length ? changed : null;
        })(),
        // The PHONE version of Transforms (Mobile View keeps its own): only the values it overrides.
        phoneTransform: (() => {
          const t = [...feb.querySelectorAll('style.transform-overrides-vars')].map((x) => x.textContent).join(' ');
          if (!t.trim()) return null;
          const v = (k) => (t.match(new RegExp('--' + k + ':\\s*([^;]+);')) || [])[1]?.trim() ?? null;
          const o = { opacity: v('opacity'), translateX: v('translate-x'), translateY: v('translate-y'), rotation: v('rotation'), scaleX: v('scale-x'), scaleY: v('scale-y'), skewX: v('skew-x'), skewY: v('skew-y') };
          const set = Object.fromEntries(Object.entries(o).filter(([, x]) => x != null));
          return Object.keys(set).length ? set : null;
        })(),
        box: (() => { const sr = s.getBoundingClientRect(); return { x: Math.round(r.left - sr.left), y: Math.round(r.top - sr.top), w: Math.round(r.width), h: Math.round(r.height) }; })(),
      };
      if (/html|text/.test(type)) {
        const content = b.querySelector('.sqs-html-content') ?? b;
        out.html = cut(content.innerHTML.replace(/\s+/g, ' '), 3000);
        out.styles = [...content.querySelectorAll('h1,h2,h3,h4,p')].slice(0, 8).map((e) => ({ tag: e.tagName.toLowerCase(), cls: e.className || null, align: getComputedStyle(e).textAlign, size: getComputedStyle(e).fontSize }));
      } else if (/image/i.test(type)) {
        const img = b.querySelector('img');
        out.image = img ? { fit: getComputedStyle(img).objectFit, position: getComputedStyle(img).objectPosition, natural: [img.naturalWidth, img.naturalHeight], src: cut(img.dataset.src || img.getAttribute('data-image') || img.currentSrc || img.src || '', 120), alt: img.alt || null } : null;
        out.ratio = r.height ? Math.round((r.width / r.height) * 100) / 100 : null;
        out.radius = img ? getComputedStyle(img.parentElement).borderRadius : null;
        // Where the picture really shows, inside the section (Fit leaves empty bands, Fill crops).
        if (img) {
          const ir = img.getBoundingClientRect(); const sr = s.getBoundingClientRect();
          const [nw, nh] = [img.naturalWidth, img.naturalHeight];
          let sw = ir.width; let sh = ir.height; let ox = 0; let oy = 0;
          if (getComputedStyle(img).objectFit === 'contain' && nw && nh) {
            const k = Math.min(ir.width / nw, ir.height / nh); sw = nw * k; sh = nh * k;
            const [px2, py2] = getComputedStyle(img).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
            ox = (ir.width - sw) * (Number.isFinite(px2) ? px2 : 0.5); oy = (ir.height - sh) * (Number.isFinite(py2) ? py2 : 0.5);
          }
          out.picture = { x: Math.round(ir.left - sr.left + ox), y: Math.round(ir.top - sr.top + oy), w: Math.round(sw), h: Math.round(sh) };
        }
      } else if (/button/i.test(type)) {
        const c = b.querySelector('[data-button-type], .sqs-block-button-container');
        const a = b.querySelector('a');
        out.button = { text: a?.innerText.trim() ?? null, href: a?.getAttribute('href') ?? null, kind: c?.getAttribute('data-button-type') ?? null, size: c?.getAttribute('data-button-size') ?? null, align: c ? getComputedStyle(c).justifyContent || getComputedStyle(c).textAlign : null };
      } else if (/shape/i.test(type)) {
        // The shape is an SVG (sqs-shape-<name>) whose path carries the fill; corners, stroke and
        // stretch live in the container's attributes and the block's small style overrides.
        const cont = b.querySelector('.sqs-shape-block-container');
        const svg = b.querySelector('svg.sqs-shape');
        const p = svg?.querySelector('path, rect, circle, ellipse, polygon');
        const overrides = [...b.querySelectorAll('style')].map((x) => x.textContent).join(' ').replace(/\s+/g, ' ');
        out.shape = {
          name: cont?.getAttribute('data-shape-name') ?? ([...(svg?.classList ?? [])].find((c) => /^sqs-shape-/.test(c)) || '').replace('sqs-shape-', ''),
          stretched: cont?.hasAttribute('data-stretched-to-fill') ?? null,
          // Colour: the block's own setting names a SITE PALETTE colour (e.g. --darkAccent-hsl); it is
          // resolved to RGB from the site's colour variables. Otherwise the drawn path's colour.
          palette: (overrides.match(/--shape-block-background-color:\s*hsla\(var\(--([a-zA-Z]+)-hsl\)/) || [])[1] ?? null,
          fill: (() => {
            const name = (overrides.match(/--shape-block-background-color:\s*hsla\(var\(--([a-zA-Z]+)-hsl\)/) || [])[1];
            if (name) {
              const hsl = getComputedStyle(document.documentElement).getPropertyValue(`--${name}-hsl`).split(',').map((x) => parseFloat(x));
              if (hsl.length >= 3 && hsl.every(Number.isFinite)) {
                const [h, sat, l] = [hsl[0], hsl[1] / 100, hsl[2] / 100];
                const k = (n) => (n + h / 30) % 12; const a = sat * Math.min(l, 1 - l);
                const ch = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
                return `rgb(${ch(0)}, ${ch(8)}, ${ch(4)})`;
              }
            }
            return p ? getComputedStyle(p).fill : null;
          })(),
          stroke: p ? getComputedStyle(p).stroke : null,
          strokeWidth: p ? getComputedStyle(p).strokeWidth : null,
          radius: (overrides.match(/[a-z-]*radius[a-z-]*\s*:\s*[^;}]+/gi) || []).slice(0, 4),
          overrides: overrides.slice(0, 600),
        };
      } else if (/code|embed|markdown/i.test(type)) {
        // Only the owner's own code: Squarespace wraps it in .sqs-code-container and adds its own style tags.
        const html = (b.querySelector('.sqs-code-container') ?? b.querySelector('.sqs-block-content'))?.innerHTML ?? '';
        out.code = { chars: html.length, html: cut(html, 6000) };
      } else if (/line|horizontalrule/i.test(type)) {
        const hr = b.querySelector('hr, [class*="line"]');
        out.line = hr ? { colour: getComputedStyle(hr).borderTopColor, thickness: getComputedStyle(hr).borderTopWidth } : null;
      } else if (/newsletter/i.test(type)) {
        // Newsletter: the texts and choices shown in its Content and Design tabs.
        const w = b.querySelector('.newsletter-form-wrapper');
        const t = (sel) => (b.querySelector(sel)?.innerText || '').trim();
        out.newsletter = {
          title: t('.newsletter-form-header-title'),
          description: t('.newsletter-form-header-description'),
          disclaimer: t('.newsletter-form-footnote'),
          button: t('.newsletter-form-button-label'),
          nameField: !!b.querySelector('.newsletter-form-field-wrapper.name, [name="fname"], [name="firstName"]'),
          layout: /layoutFloat/.test(w?.className ?? '') ? 'Float' : 'Stack',
          submitted: t('.form-submission-text'),
        };
      } else if (/video/i.test(type)) {
        // A native video carries its settings as JSON on .sqs-native-video (source, length, thumbnail).
        const nv = b.querySelector('.sqs-native-video');
        const j = (k) => { try { return JSON.parse(nv?.getAttribute(k) || 'null'); } catch { return null; } };
        out.video = nv ? { video: j('data-config-video'), thumbnail: j('data-config-thumbnail'), settings: j('data-config-settings') } : { embed: b.querySelector('iframe')?.src ?? null };
      } else if (/accordion/i.test(type)) {
        out.accordion = [...b.querySelectorAll('[class*="accordion-item__title"], button')].slice(0, 12).map((e) => e.innerText.trim()).filter(Boolean);
      } else {
        out.text = (b?.innerText || '').trim().slice(0, 200);
      }
      return out;
    }) : [];
    const used = blocks.filter((b) => Number.isFinite(b.row[0]));
    const firstRow = used.length ? Math.min(...used.map((b) => b.row[0])) : null;
    const lastLine = used.length ? Math.max(...used.map((b) => b.row[1])) : null;
    const rows = rowsList.length;
    return {
      index: si,
      id: s.getAttribute('data-section-id'),
      theme: s.getAttribute('data-section-theme') || null,
      settings,
      background: s.querySelector('.section-background img') ? 'image' : s.querySelector('.section-background video') ? 'video' : 'colour',
      heightPx: Math.round(s.getBoundingClientRect().height),
      grid: g ? { columns: g.gridTemplateColumns.split(' ').length, rows, rowPx: rowsList.length ? num(rowsList[0]) : null, colPx: num(g.gridTemplateColumns.split(' ')[1]), rowGap: num(g.rowGap), colGap: num(g.columnGap), top: fe ? Math.round(fe.getBoundingClientRect().top - s.getBoundingClientRect().top) : null, left: fe ? Math.round(fe.getBoundingClientRect().left - s.getBoundingClientRect().left) : null } : null,
      // Empty grid rows above the first block and below the last one (the section's breathing room).
      spaceRows: firstRow ? { top: firstRow - 1, bottom: rows - (lastLine - 1) } : null,
      blocks,
    };
  });
}

async function main() {
  const address = process.argv[2] ?? '';
  const name = address || 'home';
  const { hidden, ctx } = await practiceBrowser();
  try {
    const { page } = await openPracticePage(ctx, address);
    await page.setViewportSize({ width: 1440 + 256, height: 1000 });
    await sleep(3000);
    let frame = previewOf(page);
    const desktop = await frame.evaluate(readPageDeep);
    // Phone: narrow the preview frame to phone width (only the tool's own window changes).
    const el = await frame.frameElement();
    await el.evaluate((e) => { e.style.setProperty('width', '390px', 'important'); e.style.setProperty('max-width', '390px', 'important'); });
    await sleep(3000);
    frame = previewOf(page);
    const phoneWidth = await frame.evaluate(() => innerWidth);
    const phone = await frame.evaluate(readPageDeep);
    // Join: each block's phone place next to its desktop place.
    for (const [si, sec] of desktop.entries()) {
      const ps = phone[si];
      sec.phone = ps ? { grid: ps.grid, spaceRows: ps.spaceRows, heightPx: ps.heightPx } : null;
      for (const b of sec.blocks) {
        const pb = ps?.blocks.find((x) => x.id === b.id);
        b.phone = pb ? { col: pb.col, row: pb.row, px: pb.px, ratio: pb.ratio ?? null, fit: pb.image?.fit ?? null } : null;
      }
    }
    const out = path.join(DATA, 'editor-map', `page-study-${name.replace(/\W+/g, '-')}.json`);
    fs.writeFileSync(out, JSON.stringify({ address, studiedAt: new Date().toISOString(), phoneWidth, sections: desktop }, null, 1));
    console.log(`Studied "${name}": ${desktop.length} sections (phone view ${phoneWidth}px wide). Saved ${out}`);
    for (const s of desktop) {
      const kinds = s.blocks.map((b) => b.type).reduce((m, t) => ({ ...m, [t]: (m[t] ?? 0) + 1 }), {});
      console.log(`  ${s.index + 1}. theme ${s.theme ?? '-'} | ${s.grid?.rows ?? '?'} rows (desktop), ${s.phone?.grid?.rows ?? '?'} (phone) | space rows top ${s.spaceRows?.top ?? '?'} / bottom ${s.spaceRows?.bottom ?? '?'} | ${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ')}`);
    }
  } finally {
    await hidden.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'page-study.js') {
  main().catch((e) => { console.error('Page study failed:', e.message.split('\n')[0]); process.exitCode = 1; });
}
