// A standalone HTML page that looks like the Squarespace result of a design plan, and full-page
// screenshots of it at desktop and phone width.
//   renderMockup(plan, { pageSlug, siteName, footerLines, linkFor, photoFile, photoSrc })  -> HTML
//   screenshotMockup(plan, outDir, { siteName, footerLines, photoFile })                   -> { shots, problems }
// photoFile(name) -> the local path of the client's attached photo with that name (or null), so
// image blocks with source "client" show the real photo; photoSrc(name) -> a URL to use instead.
// Desktop: each section is a Fluid Engine grid (26 columns, rows of content width x 0.0215 with
// 11px gaps) and every block sits on its exact grid lines. Text, button and code blocks that need
// more rows than planned grow downward, as they do in the Squarespace editor, so a block that
// runs into the next one shows (and is reported) here first.
// Blocks stack in the order of the section's list (first = bottom), so text sits on the shapes
// listed before it. The section ends as many empty rows below its last block as it has above its first.
// Phone (767px and below): blocks stack full width in reading order, as Squarespace does by default;
// blocks on a shape stay together on that shape (a card stays a card).
//
//   node server/design/mockup.js sample [out folder]   renders and screenshots server/design/sample-plan.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderComponent } from './components.js';
import { DESKTOP, GAP, MAX_WIDTH, PHONE, ROW_FACTOR, TYPE, lineFor, rowsHeight, spanWidth, typeScale } from './grid.js';
import { componentStyle, isDarkBg, sectionColours } from './themes.js';
import { mockupTreatmentCss } from './treatments.js';
import { esc } from '../util.js';

const SERIF = /garamond|playfair|fraunces|baskerville|serif|marcellus|cormorant|lora|georgia|libre|david|bodoni|caslon|merriweather|crimson|spectral|prata|cinzel/i;
const DISPLAY = /anton|bebas|oswald|league gothic|archivo black/i;
const RADIUS = { square: '0', rounded: '10px', pill: '300px' };
const MAX_FILE = 26_000_000; // client attachments are at most 25 MB
const PHOTO_HOST = 'https://client-photos.mockup.invalid/'; // served from disk by the screenshot browser
const IMAGE_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };

const fontLinks = (fonts, weight = null) => [...new Set([fonts.heading, fonts.body])].flatMap((f) => {
  const fam = encodeURIComponent(f).replace(/%20/g, '+');
  // Several weights first (heavy display weights too); if the font lacks one, Google refuses that link and the next still loads.
  const heavy = weight && weight > 700 && f === fonts.heading ? [`https://fonts.googleapis.com/css2?family=${fam}:wght@400;${weight}&display=swap`] : [];
  return [`https://fonts.googleapis.com/css2?family=${fam}:wght@400;500;600;700;800;900&display=swap`, ...heavy, `https://fonts.googleapis.com/css2?family=${fam}:wght@400;500;600;700&display=swap`, `https://fonts.googleapis.com/css2?family=${fam}&display=swap`];
}).map((href) => `<link rel="stylesheet" href="${href}">`).join('\n');

const headingWeight = (font) => (DISPLAY.test(font) ? 400 : SERIF.test(font) ? 500 : 600);

/** Reading order (top row first, then left to right): the order blocks stack in on a phone. */
const readingOrder = (blocks) => blocks.map((b, i) => ({ b, i })).sort((x, y) => x.b.row[0] - y.b.row[0] || x.b.col[0] - y.b.col[0] || x.i - y.i).map((x) => x.i);

/** A local picture as a data: URL (small files only), so the page stands alone. */
function localImage(file, maxBytes = 6_000_000) {
  try {
    const type = IMAGE_TYPES[path.extname(String(file ?? '')).toLowerCase()];
    if (!type || fs.statSync(file).size > maxBytes) return null;
    return `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
  } catch {
    return null;
  }
}

function imageBlock(b, photo) {
  const client = b.source === 'client';
  const src = client ? (b.file ? photo(String(b.file)) : null)
    : b.url && /^https?:\/\//.test(b.url) ? b.url : b.file ? localImage(b.file) : null;
  if (src) return `<img${b.fit === 'fit' ? ' class="fit"' : ''} src="${esc(src)}" alt="${esc(b.alt ?? '')}" loading="eager">`;
  const what = client ? `Client photo: ${b.file || '(no file named)'}` : b.query || 'Photo';
  return `<div class="ph" role="img" aria-label="${esc(b.alt || what)}"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3.5 8h4l1.8-2.5h5.4L16.5 8h4v11h-17z"/><circle cx="12" cy="13" r="3.5"/></svg><span>${esc(what)}</span></div>`;
}

function shapeBlock(b, plan) {
  const colour = plan.styles.palette?.[b.colour];
  if (!/^#[0-9a-f]{6}$/i.test(String(colour ?? ''))) return `<div class="missing">Shape colour "${esc(b.colour)}" is not a palette colour</div>`;
  const r = Math.max(0, Math.min(40, Math.round(Number(b.radius) || 0)));
  // The shape style the design chose (an outline close to Squarespace's; rectangle when none).
  const CLIP = {
    circle: 'ellipse(50% 50% at 50% 50%)', egg: 'ellipse(46% 50% at 50% 50%)', 'horizontal-right-leaning-oval': 'ellipse(50% 40% at 50% 50%)',
    triangle: 'polygon(50% 0,100% 100%,0 100%)', diamond: 'polygon(50% 0,100% 50%,50% 100%,0 50%)',
    octagon: 'polygon(30% 0,70% 0,100% 30%,100% 70%,70% 100%,30% 100%,0 70%,0 30%)', parallelogram: 'polygon(20% 0,100% 0,80% 100%,0 100%)',
    keystone: 'polygon(0 0,100% 0,85% 100%,15% 100%)', hourglass: 'polygon(0 0,100% 0,60% 50%,100% 100%,0 100%,40% 50%)',
  };
  const style = b.style ?? 'rectangle';
  const shape = style === 'rectangle' ? `border-radius:${r}px` : style === 'arched-window' ? 'border-radius:50% 50% 0 0 / 30% 30% 0 0' : CLIP[style] ? `clip-path:${CLIP[style]}` : `border-radius:${r}px`;
  return `<div class="shp" data-style="${esc(style)}" style="background:${colour};${shape}"></div>`;
}

const BUTTON_CLASS = { secondary: ' s-secondary', tertiary: ' s-tertiary' };

function blockHtml(b, i, si, sec, plan, ctx) {
  switch (b.type) {
    case 'text': return `<div class="sqs-html">${b.html ?? ''}</div>`;
    case 'button': return `<a class="sq-btn${BUTTON_CLASS[b.style] ?? ''}" href="${esc(ctx.link(b.link))}">${esc(b.text)}</a>`;
    case 'image': return imageBlock(b, ctx.photo);
    case 'shape': return shapeBlock(b, plan);
    case 'line': return '<hr class="ln">';
    case 'accordion': return `<div class="acc">${(b.items ?? []).map((it) => `<details><summary>${esc(it.title)}</summary><p>${esc(it.text)}</p></details>`).join('')}</div>`;
    case 'form': return `<form class="frm" onsubmit="return false">${(b.fields ?? []).map((k) => k === 'message' ? '<label>Message<textarea rows="4"></textarea></label>' : k === 'service' ? `<label>Service<select>${(b.services ?? []).map((x) => `<option>${esc(x)}</option>`).join('')}</select></label>` : `<label>${esc(k[0].toUpperCase() + k.slice(1))}<input></label>`).join('')}<button class="sq-btn" type="submit">${esc(b.button || 'Send')}</button></form>`;
    case 'code': {
      if (b.component && b.component !== 'html') {
        const { theme, tone } = componentStyle(plan.styles, sec.theme);
        try {
          return renderComponent(b.component, b.props ?? {}, theme, { tone, key: `kx-s${si}b${i}` });
        } catch (err) {
          return `<div class="missing">${esc(err.message)}</div>`;
        }
      }
      // A coded part names client photos and logos by file name: show the real picture.
      return String(b.html ?? '').replace(/(<img\b[^>]*\bsrc=")([^"]+)(")/gi, (m, a, name, z) => {
        if (/^(https?:|data:)/i.test(name)) return m;
        const src = ctx.photo(name.replace(/&amp;/g, '&'));
        return src ? `${a}${esc(src)}${z}` : m;
      });
    }
    default: return `<div class="missing">Unknown block type ${esc(b.type)}</div>`;
  }
}

/**
 * Where each block goes on a phone: rows of a one-column grid in reading order. Blocks on a shape
 * (listed after it and overlapping it) follow each other on that shape, which spans their rows.
 */
function phoneLayout(blocks) {
  const meet = (a, b) => a.col[0] < b.col[1] && b.col[0] < a.col[1] && a.row[0] < b.row[1] && b.row[0] < a.row[1];
  const area = (a, b) => (Math.min(a.col[1], b.col[1]) - Math.max(a.col[0], b.col[0])) * (Math.min(a.row[1], b.row[1]) - Math.max(a.row[0], b.row[0]));
  const host = blocks.map((b, j) => {
    if (b.type === 'shape') return -1;
    let best = -1;
    for (let i = 0; i < j; i++) if (blocks[i].type === 'shape' && meet(blocks[i], b) && (best < 0 || area(blocks[i], b) > area(blocks[best], b))) best = i;
    return best;
  });
  const order = readingOrder(blocks);
  const out = [];
  let row = 1;
  for (const i of order.filter((x) => host[x] < 0)) {
    const riders = blocks[i].type === 'shape' ? order.filter((j) => host[j] === i) : [];
    if (!riders.length) { out[i] = { pr: row, pe: row + 1 }; row += 1; continue; }
    out[i] = { pr: row, pe: row + riders.length, riders: riders.length };
    riders.forEach((j, k) => { out[j] = { pr: row + k, pe: row + k + 1, ride: riders.length === 1 ? 'only' : k === 0 ? 'first' : k === riders.length - 1 ? 'last' : 'mid' }; });
    row += riders.length;
  }
  return out;
}

function sectionHtml(sec, si, plan, ctx) {
  const c = sectionColours(plan.styles.palette, sec.theme);
  const blocks = (sec.blocks ?? []).filter((b) => Array.isArray(b.col) && Array.isArray(b.row));
  const phone = phoneLayout(blocks);
  const lastLine = Math.max(2, ...blocks.map((b) => b.row[1]));
  const pad = blocks.length ? Math.max(0, Math.min(...blocks.map((b) => b.row[0])) - 1) : 0; // the same empty rows below as above
  const vars = `--bg:${c.bg};--hd:${c.heading};--tx:${c.text};--ac:${c.accent};--bb:${c.button.bg};--bt:${c.button.text}`;
  const cells = blocks.map((b, i) => {
    const grows = ['text', 'button', 'code'].includes(b.type);
    const ar = ['image', 'shape'].includes(b.type) ? (spanWidth(b.col[0], b.col[1]) / rowsHeight(b.row[1] - b.row[0])).toFixed(3) : '';
    const p = phone[i];
    const logo = b.type === 'image' && (b.fit === 'fit' || /^logo-/i.test(String(b.file ?? '')));
    const cls = `${p.ride ? ` ride ride-${p.ride}` : ''}${p.riders ? ' has-riders' : ''}${logo ? ' is-logo' : ''}`;
    return `<div class="blk b-${esc(b.type)}${cls}" data-i="${i}" data-type="${esc(b.type === 'code' ? `code:${b.component ?? 'html'}` : b.type)}" data-col="${b.col.join('-')}" data-row="${b.row.join('-')}"${grows ? ' data-grow' : ''}${b.overlap ? ' data-overlap' : ''} style="grid-column:${b.col[0]}/${b.col[1]};grid-row:${b.row[0]}/${b.row[1]};z-index:${i + 1};--pr:${p.pr};--pe:${p.pe}${ar ? `;--ar:${ar}` : ''}"><div class="in">${blockHtml(b, i, si, sec, plan, ctx)}</div></div>`;
  }).join('\n');
  return `<section class="sec${isDarkBg(c.bg) ? ' on-dark' : ''}" data-section="${si + 1}" data-theme="${esc(sec.theme)}" data-purpose="${esc(sec.purpose ?? '')}" style="${vars}">
<div class="fe" data-rows="${lastLine - 1 + pad}" data-pad="${pad}" style="--rows:${lastLine - 1 + pad}${sec.gap?.column ? `;column-gap:${sec.gap.column}px;row-gap:${sec.gap.row ?? 11}px` : ''}">
${cells}
</div></section>`;
}

// The design's own heading scale (plan.styles.type), the same values the build sets on the live site.
const typeCss = (kind, phone, scale = null) => {
  const t = TYPE[kind];
  if (!t.value) return `font-size:${t.rem}rem;line-height:${t.line}`;
  const v = scale?.[kind] ?? t.value;
  return phone ? `font-size:calc(${((v - 1) * 0.55).toFixed(3)}rem + 1rem)` : `font-size:calc(${(v - 1).toFixed(3)} * 1.2vw + 1rem)`;
};

function pageCss(plan) {
  const s = plan.styles;
  const sc = typeScale(s);
  const hw = sc.weight ?? headingWeight(s.fonts.heading);
  const radius = RADIUS[s.buttonShape] ?? RADIUS.rounded;
  const upper = s.headingTransform === 'uppercase';
  return `*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:${s.palette.lightest};font-family:"${s.fonts.body}",system-ui,sans-serif;color:${s.palette.darkest};-webkit-font-smoothing:antialiased}
a{color:inherit}
.hdr{display:flex;align-items:center;gap:32px;padding:22px 4vw;background:var(--bg);color:var(--hd)}
.hdr .brand img{display:block;height:46px;width:auto;max-width:240px;object-fit:contain}
.hdr .brand{font:${hw} 1.45rem/1.1 "${s.fonts.heading}",Georgia,serif;text-decoration:none;letter-spacing:-.01em;${upper ? 'text-transform:uppercase;' : ''}}
.hdr nav{display:flex;gap:28px;margin-left:auto;font-size:.95rem}
.hdr nav a{text-decoration:none;color:var(--hd);opacity:.9}
.hdr nav a.on{text-decoration:underline;text-underline-offset:6px}
.hdr .burger{display:none;margin-left:auto;width:28px;height:18px;border:0;background:linear-gradient(var(--hd),var(--hd)) 0 0/100% 2px no-repeat,linear-gradient(var(--hd),var(--hd)) 0 50%/100% 2px no-repeat,linear-gradient(var(--hd),var(--hd)) 0 100%/100% 2px no-repeat}
.sq-btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:54px;padding:.9em 1.6em;border-radius:${radius};background:var(--bb);color:var(--bt);font:600 .95rem/1.2 "${s.fonts.body}",system-ui,sans-serif;letter-spacing:.02em;text-align:center;text-decoration:none}
.sq-btn.s-secondary{background:transparent;color:var(--ac);box-shadow:inset 0 0 0 1.5px currentColor}
.sq-btn.s-tertiary{background:none;color:var(--ac);width:auto;min-height:0;justify-content:flex-start;padding:.4em 0;text-decoration:underline;text-underline-offset:5px}
.hdr .sq-btn{width:auto;min-height:0;padding:.85em 1.5em}
.sec{background:var(--bg);color:var(--tx);padding:2.2vw 0;overflow:hidden}
.fe{display:grid;--cw:min(${MAX_WIDTH}px,92vw);grid-template-columns:minmax(calc(4vw - ${GAP}px),1fr) repeat(24,minmax(0,calc((${MAX_WIDTH}px - ${GAP * 23}px) / 24))) minmax(calc(4vw - ${GAP}px),1fr);grid-template-rows:repeat(var(--rows),minmax(calc(var(--cw) * ${ROW_FACTOR}),auto));gap:${GAP}px}
.blk{position:relative;min-width:0}
.b-image .in,.b-image img,.b-image .ph{width:100%;height:100%}
.b-image img{display:block;object-fit:cover}
.b-image img.fit{object-fit:contain}
.b-shape .in,.shp{width:100%;height:100%}
.b-line .in{display:flex;align-items:center;height:100%}
.ln{width:100%;height:0;margin:0;border:0;border-top:1px solid color-mix(in srgb,var(--tx) 30%,transparent)}
.ph{display:grid;place-content:center;justify-items:center;gap:10px;padding:16px;text-align:center;color:color-mix(in srgb,var(--tx) 55%,transparent);font:500 .8rem/1.4 system-ui,sans-serif;letter-spacing:.02em;background:linear-gradient(135deg,color-mix(in srgb,var(--tx) 7%,var(--bg)),color-mix(in srgb,var(--tx) 15%,var(--bg)))}
.ph span{max-width:28ch}
.sqs-html{color:var(--tx)}
.sqs-html>*:first-child{margin-top:0}.sqs-html>*:last-child{margin-bottom:0}
.sqs-html h1,.sqs-html h2,.sqs-html h3,.sqs-html h4{font-family:"${s.fonts.heading}",Georgia,serif;font-weight:${hw};color:var(--hd);letter-spacing:-.015em;text-wrap:pretty;${upper ? 'text-transform:uppercase;letter-spacing:.01em;' : ''}}
.sqs-html h1{${typeCss('h1', false, sc)};line-height:${lineFor('h1', sc)};margin:${TYPE.h1.gap}em 0}
.sqs-html h2{${typeCss('h2', false, sc)};line-height:${lineFor('h2', sc)};margin:${TYPE.h2.gap}em 0}
.sqs-html h3{${typeCss('h3', false, sc)};line-height:${lineFor('h3', sc)};margin:${TYPE.h3.gap}em 0}
.sqs-html h4{${typeCss('h4')};line-height:${TYPE.h4.line};margin:${TYPE.h4.gap}em 0}
.acc{border-top:1px solid color-mix(in srgb,var(--tx) 30%,transparent)}.acc details{border-bottom:1px solid color-mix(in srgb,var(--tx) 30%,transparent);padding:16px 0}.acc summary{cursor:pointer;font-family:var(--hfont,inherit);font-size:1.05rem;color:var(--hd);list-style:none;display:flex;justify-content:space-between}.acc summary::after{content:"+"}.acc p{margin:10px 0 0;color:var(--tx)}
.frm{display:grid;gap:14px}.frm label{display:grid;gap:6px;font-size:.85rem;color:var(--tx)}.frm input,.frm textarea,.frm select{font:inherit;padding:12px;border:1px solid color-mix(in srgb,var(--tx) 35%,transparent);background:transparent;color:var(--tx)}.frm .sq-btn{justify-self:start}
.sqs-html p,.sqs-html li{${typeCss('p')};margin:${TYPE.p.gap}em 0}
.sqs-html .sqsrte-large{${typeCss('large')}}
.sqs-html .sqsrte-small{${typeCss('small')};letter-spacing:.06em}
.sqs-html ul{margin:1em 0;padding-left:1.3em}.sqs-html li{margin:.35em 0}
.sqs-html a{color:var(--ac);text-underline-offset:3px}
.missing{padding:12px;border:2px dashed #d33;color:#d33;font:600 13px/1.4 system-ui}
.ftr{display:grid;gap:22px;padding:56px 4vw 40px;background:var(--bg);color:var(--tx);font-size:.92rem;line-height:1.6}
.ftr .brand{font:${hw} 1.6rem/1.1 "${s.fonts.heading}",Georgia,serif;color:var(--hd);${upper ? 'text-transform:uppercase;' : ''}}
.ftr nav{display:flex;flex-wrap:wrap;gap:22px}.ftr nav a{text-decoration:none}
.ftr .lines{display:flex;flex-wrap:wrap;gap:6px 28px;opacity:.85}
@media (max-width:767px){
.hdr{padding:18px 6vw}.hdr nav,.hdr .sq-btn{display:none}.hdr .burger{display:block}
.sec{padding:40px 0}
.fe{grid-template-columns:minmax(0,1fr);grid-template-rows:none;grid-auto-rows:auto;gap:18px;padding:0 6vw}
.blk{grid-column:1/-1!important;grid-row:var(--pr)/var(--pe)!important}
.blk.ride{padding:0 22px}.blk.ride-first,.blk.ride-only{padding-top:24px}.blk.ride-last,.blk.ride-only{padding-bottom:24px}
.b-shape:not(.has-riders) .in,.b-shape:not(.has-riders) .shp{height:auto;aspect-ratio:var(--ar)}
.b-line .in{height:auto}
.b-image .in{height:auto}.b-image img,.b-image .ph{height:auto;aspect-ratio:var(--ar)}
.sqs-html h1{${typeCss('h1', true, sc)}}.sqs-html h2{${typeCss('h2', true, sc)}}.sqs-html h3{${typeCss('h3', true, sc)}}.sqs-html h4{${typeCss('h4', true)}}
.ftr{padding:44px 6vw 32px}
}`;
}

// Runs in the page: text, button and code blocks that need more rows than planned grow downward,
// as in the Squarespace editor. Marks <html data-fitted> when done (the screenshots wait for it).
const FIT_SCRIPT = `<script>(function(){
function fit(){
  var desktop=innerWidth>767,cw=Math.min(${MAX_WIDTH},innerWidth*0.92),row=cw*${ROW_FACTOR},gap=${GAP};
  document.querySelectorAll('.fe').forEach(function(fe){
    var last=+fe.dataset.rows+1,pad=+fe.dataset.pad||0;
    fe.querySelectorAll('.blk[data-grow]').forEach(function(b){
      var r=b.dataset.row.split('-').map(Number);b.style.gridRowEnd=r[1];delete b.dataset.grown;
      if(!desktop)return;
      var h=b.firstElementChild.getBoundingClientRect().height,need=Math.max(r[1]-r[0],Math.ceil((h+gap)/(row+gap)));
      if(r[0]+need>r[1]){b.style.gridRowEnd=r[0]+need;b.dataset.grown=r[0]+need;}
      last=Math.max(last,r[0]+need+pad);
    });
    fe.style.setProperty('--rows',last-1);
  });
  document.documentElement.dataset.fitted='1';
}
(document.fonts?document.fonts.ready:Promise.resolve()).then(fit);addEventListener('resize',fit);
})();</script>`;

/** The mockup of one page of the plan as a complete HTML document. */
export function renderMockup(plan, { pageSlug = '/', siteName = '', footerLines = [], linkFor = null, photoFile = null, photoSrc = null } = {}) {
  const pages = plan.pages ?? [];
  const page = pages.find((p) => p.slug === pageSlug) ?? pages[0];
  if (!page) throw new Error('The plan has no pages');
  const slugs = new Set(pages.map((p) => p.slug));
  const toPage = linkFor ?? ((slug) => `?page=${encodeURIComponent(slug)}`);
  const link = (href) => {
    const bare = String(href ?? '').replace(/[#?].*$/, '').replace(/(.)\/+$/, '$1');
    return slugs.has(bare) ? toPage(bare) : String(href ?? '#');
  };
  // A client photo: a URL the caller serves, or the file itself embedded in the page.
  const photo = (name) => (photoSrc ? photoSrc(name) : photoFile ? localImage(photoFile(name), MAX_FILE) : null) || null;
  const first = sectionColours(plan.styles.palette, page.sections?.[0]?.theme ?? 'white');
  const foot = sectionColours(plan.styles.palette, 'black');
  const name = siteName || 'Site name';
  const logo = plan.styles.logo ? photo(plan.styles.logo) : null; // a cleaned client logo, when the design chose one
  const nav = pages.map((p) => `<a href="${esc(toPage(p.slug))}"${p === page ? ' class="on"' : ''}>${esc(p.title)}</a>`).join('');
  const hb = plan.headerButton?.text ? `<a class="sq-btn" href="${esc(link(plan.headerButton.link))}">${esc(plan.headerButton.text)}</a>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)} | ${esc(name)} (design mockup)</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${fontLinks(plan.styles.fonts, typeScale(plan.styles).weight)}
<style>${pageCss(plan)}
${mockupTreatmentCss(plan.styles)}</style></head><body>
<header class="hdr" style="--bg:${first.bg};--hd:${first.heading};--bb:${first.button.bg};--bt:${first.button.text}"><a class="brand" href="${esc(toPage('/'))}">${logo ? `<img src="${esc(logo)}" alt="${esc(name)}">` : esc(name)}</a><nav>${nav}</nav>${hb}<button class="burger" type="button" aria-label="Menu"></button></header>
<main>
${(page.sections ?? []).map((sec, si) => sectionHtml(sec, si, plan, { link, photo })).join('\n')}
</main>
${plan.footer?.blocks?.length ? `<footer>${sectionHtml({ ...plan.footer, purpose: 'footer' }, 99, plan, { link, photo })}</footer>` : `<footer class="ftr" style="--bg:${foot.bg};--hd:${foot.heading};--tx:${foot.text}"><div class="brand">${esc(name)}</div><nav>${nav}</nav>${footerLines.length ? `<div class="lines">${footerLines.map((l) => `<span>${esc(l)}</span>`).join('')}</div>` : ''}</footer>`}
${FIT_SCRIPT}
</body></html>`;
}

// ---------------------------------------------------------------- screenshots

// Runs in the page: what went wrong in the layout at this width.
function inspect() {
  const out = [];
  const de = document.documentElement;
  // Anything reaching past the window edge (sections clip it, so it would be cut off) or a page wider than the window.
  // Content a component clips inside itself (a glow, a moving strip) is fine and not counted.
  const clippedInside = (el) => {
    for (let a = el.parentElement; a && !a.classList.contains('sec'); a = a.parentElement) {
      if (/hidden|clip/.test(getComputedStyle(a).overflowX) && a.getBoundingClientRect().right <= de.clientWidth + 1) return true;
    }
    return false;
  };
  const wide = [...document.querySelectorAll('body *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > de.clientWidth + 1 && !clippedInside(el); });
  if (de.scrollWidth > de.clientWidth + 1 || wide.length) {
    const where = wide.slice(0, 5).map((el) => { const b = el.closest('.blk'); const s = el.closest('.sec'); return s ? `section ${s.dataset.section} ${b ? `block ${+b.dataset.i + 1} (${b.dataset.type})` : ''}`.trim() : el.tagName.toLowerCase(); });
    out.push({ kind: 'overflow', message: `${de.scrollWidth > de.clientWidth + 1 ? `The page is ${de.scrollWidth}px wide in a ${de.clientWidth}px window (sideways scrolling)` : 'Content reaches past the window edge and is cut off'}${where.length ? `: ${[...new Set(where)].join('; ')}` : ''}` });
  }
  const desktop = innerWidth > 767;
  for (const sec of document.querySelectorAll('.sec')) {
    const blocks = [...sec.querySelectorAll('.blk')].map((el) => ({ el, r: el.getBoundingClientRect(), type: el.dataset.type, i: +el.dataset.i + 1 }));
    for (const b of blocks) {
      if (b.el.dataset.grown) out.push({ kind: 'grown', message: `Section ${sec.dataset.section} block ${b.i} (${b.type}) needed rows ${b.el.dataset.row.split('-')[0]}-${b.el.dataset.grown}, plan gave ${b.el.dataset.row}` });
      if (b.r.right > de.clientWidth + 1) out.push({ kind: 'overflow', message: `Section ${sec.dataset.section} block ${b.i} (${b.type}) is wider than the window` });
    }
    for (let x = 0; x < blocks.length; x++) {
      for (let y = x + 1; y < blocks.length; y++) {
        const a = blocks[x]; const b = blocks[y];
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w <= 2 || h <= 2) continue;
        if (a.el.hasAttribute('data-overlap') || b.el.hasAttribute('data-overlap')) continue;
        if (a.type === 'shape' || b.type === 'shape') continue; // blocks sit on shapes on purpose
        const layered = a.type === 'image' || b.type === 'image';
        out.push({ kind: layered ? 'layered' : 'overlap', message: `Section ${sec.dataset.section}: block ${a.i} (${a.type}) and block ${b.i} (${b.type}) ${layered ? 'are layered on a picture' : 'overlap'} by ${Math.round(w)}x${Math.round(h)}px${desktop ? '' : ' on the phone'}` });
      }
    }
  }
  return out;
}

const slugFile = (slug) => (slug === '/' ? 'home' : slug.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'page');

/**
 * Desktop (1440 wide) and phone (390 wide) full-page JPEGs of every page of the plan, plus the
 * layout problems found in the rendered pages. Uses the installed Chrome, headless, on its own.
 */
export async function screenshotMockup(plan, outDir, { siteName = '', footerLines = [], pages = null, photoFile = null, log = () => {} } = {}) {
  const found = (name) => { try { const file = photoFile?.(name); return file && fs.statSync(file).isFile() ? file : null; } catch { return null; } };
  const photoSrc = photoFile ? (name) => (found(name) ? `${PHOTO_HOST}${encodeURIComponent(name)}` : null) : null;
  const { chromium } = await import('playwright-core');
  fs.mkdirSync(outDir, { recursive: true });
  const shots = [];
  const problems = [];
  const measured = {}; // page slug -> section number -> block index -> real content height (desktop px)
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [view, width] of [['desktop', DESKTOP], ['phone', PHONE]]) {
      const ctx = await browser.newContext({ viewport: { width, height: view === 'phone' ? 844 : 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      if (photoFile) {
        await ctx.route(`${PHOTO_HOST}**`, (route) => {
          const file = found(decodeURIComponent(new URL(route.request().url()).pathname.slice(1)));
          return file ? route.fulfill({ path: file, contentType: IMAGE_TYPES[path.extname(file).toLowerCase()] }) : route.fulfill({ status: 404, body: '' });
        });
      }
      const tab = await ctx.newPage();
      for (const p of plan.pages ?? []) {
        if (pages && !pages.includes(p.slug)) continue;
        const html = renderMockup(plan, { pageSlug: p.slug, siteName, footerLines, linkFor: (slug) => `#${slug}`, photoSrc });
        await tab.setContent(html, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => tab.setContent(html, { waitUntil: 'load' }));
        await tab.waitForFunction(() => document.documentElement.dataset.fitted === '1', null, { timeout: 15000 }).catch(() => {});
        const file = path.join(outDir, `${slugFile(p.slug)}-${view}.jpg`);
        await tab.screenshot({ path: file, type: 'jpeg', quality: 72, fullPage: true });
        for (const pr of await tab.evaluate(inspect)) problems.push({ page: p.slug, view, ...pr });
        // The real height of every text, button and code block, for fitting the plan to its content (fit.js).
        if (view === 'desktop') measured[p.slug] = await tab.evaluate(() => { const out = {}; for (const sec of document.querySelectorAll('.sec')) { const m = (out[sec.dataset.section] = {}); for (const b of sec.querySelectorAll('.blk[data-grow]')) m[b.dataset.i] = Math.ceil(b.firstElementChild.getBoundingClientRect().height); } return out; });
        shots.push({ page: p.slug, view, file });
        log(`  ${p.title} (${view}) -> ${file}`);
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  return { shots, problems, measured };
}

/**
 * The desktop mockup of one page as half-size JPEG screenshots, top to bottom (for Claude to LOOK at
 * its own design next to the references: artdirector.js critiquePlan).
 */
export async function mockupSegments(plan, { pageSlug = '/', siteName = '', footerLines = [], photoFile = null, segment = 1800, max = 7 } = {}) {
  const found = (name) => { try { const file = photoFile?.(name); return file && fs.statSync(file).isFile() ? file : null; } catch { return null; } };
  const photoSrc = photoFile ? (name) => (found(name) ? `${PHOTO_HOST}${encodeURIComponent(name)}` : null) : null;
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const out = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: DESKTOP, height: segment }, deviceScaleFactor: 0.5, reducedMotion: 'reduce' });
    if (photoFile) {
      await ctx.route(`${PHOTO_HOST}**`, (route) => {
        const file = found(decodeURIComponent(new URL(route.request().url()).pathname.slice(1)));
        return file ? route.fulfill({ path: file, contentType: IMAGE_TYPES[path.extname(file).toLowerCase()] }) : route.fulfill({ status: 404, body: '' });
      });
    }
    const tab = await ctx.newPage();
    const html = renderMockup(plan, { pageSlug, siteName, footerLines, linkFor: (slug) => `#${slug}`, photoSrc });
    await tab.setContent(html, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => tab.setContent(html, { waitUntil: 'load' }));
    await tab.waitForFunction(() => document.documentElement.dataset.fitted === '1', null, { timeout: 15000 }).catch(() => {});
    const height = await tab.evaluate(() => document.documentElement.scrollHeight);
    const parts = Math.min(max, Math.ceil(height / segment));
    for (let i = 0; i < parts; i++) {
      const y = i * segment;
      out.push(await tab.screenshot({ type: 'jpeg', quality: 70, fullPage: true, clip: { x: 0, y, width: DESKTOP, height: Math.min(segment, height - y) } }));
    }
  } finally {
    await browser.close();
  }
  return out;
}

// ---------------------------------------------------------------- command line

async function sample() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const plan = JSON.parse(fs.readFileSync(path.join(here, 'sample-plan.json'), 'utf8'));
  const out = path.resolve(process.argv[3] ?? path.join(here, '..', '..', 'data', 'sandbox', 'mockup-sample'));
  fs.mkdirSync(out, { recursive: true });
  for (const p of plan.pages) fs.writeFileSync(path.join(out, `${slugFile(p.slug)}.html`), renderMockup(plan, { pageSlug: p.slug, siteName: 'Harlow & Reed Joinery', linkFor: (s) => `${slugFile(s)}.html` }));
  const { problems } = await screenshotMockup(plan, out, { siteName: 'Harlow & Reed Joinery', footerLines: ['Unit 4, Bedminster Works, Bristol', '0117 496 0123', 'hello@harlowreed.example'], log: console.log });
  for (const p of problems) console.log(`  ${p.kind.toUpperCase()} ${p.page} ${p.view}: ${p.message}`);
  console.log(problems.some((p) => p.kind === 'overlap' || p.kind === 'overflow') ? 'Layout problems listed above' : 'No overlaps or sideways scrolling');
}

if (process.argv[1] && path.basename(process.argv[1]) === 'mockup.js') {
  if (process.argv[2] === 'sample') sample().catch((e) => { console.error('Mockup failed:', e.message); process.exitCode = 1; });
  else console.log('Usage: node server/design/mockup.js sample [out folder]');
}
