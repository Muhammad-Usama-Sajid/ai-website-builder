import { BODY_FONTS, HEADING_FONTS } from './checks.js';
import { esc } from './util.js';

const SINGLE_WEIGHT = ['DM Serif Display', 'Marcellus'];
const SANS_HEADINGS = ['Syne', 'Space Grotesk', 'Poppins', 'Montserrat'];
const LINK_TO_PAGE = { '/': 'home', '/about': 'about', '/services': 'services', '/contact': 'contact' };

export function fontsUrl(fonts) {
  const family = (name, weights) =>
    `family=${name.replace(/ /g, '+')}${SINGLE_WEIGHT.includes(name) || !weights ? '' : `:wght@${weights}`}`;
  return `https://fonts.googleapis.com/css2?${family(fonts.heading, '400;700')}&${family(fonts.body, '400;700')}&display=swap`;
}

const href = (link) => (LINK_TO_PAGE[link] ? `#${LINK_TO_PAGE[link]}` : /^\/[a-z0-9-]+$/.test(link) ? `#${link.slice(1).replace(/-/g, '_')}` : esc(link)); // a client's own pages: /bloom-u -> #bloom_u

/** Text element carrying its template token, so review notes can point at it. */
const text = (tag, cls, token, value) => `<${tag} class="${cls}" data-t="${token}">${esc(value)}</${tag}>`;

const paragraphs = (cls, token, value) =>
  `<div class="${cls}" data-t="${token}">${String(value).split('\n\n').map((p) => `<p>${esc(p)}</p>`).join('')}</div>`;

const button = (token, value, cls = 'btn') =>
  value?.text ? `<a class="${cls}" href="${href(value.link)}" data-t="${token}.text">${esc(value.text)}</a>` : '';

function image(spec, token, value, cls) {
  const found = spec.images?.[token];
  if (found) {
    return `<figure class="img ${cls}"><img src="${esc(found.url)}" alt="${esc(value.alt)}" loading="lazy">${
      found.credit ? `<figcaption>Photo: ${esc(found.credit)} / Unsplash</figcaption>` : ''
    }</figure>`;
  }
  return `<figure class="img placeholder ${cls}" data-t="${token}.keywords"><span>Photo to add</span><strong>${esc(value.keywords)}</strong></figure>`;
}

const LAYOUTS = {
  hero: (s, v, k) => `
    <section class="sec hero"><div class="wrap hero-grid">
      <div>
        ${text('p', 'eyebrow', `${k}.eyebrow`, v.eyebrow)}
        ${text('h1', 'display', `${k}.heading`, v.heading)}
        ${text('p', 'lead', `${k}.subheading`, v.subheading)}
        <div class="actions">${button(`${k}.cta_primary`, v.cta_primary)}${button(`${k}.cta_secondary`, v.cta_secondary, 'link')}</div>
      </div>
      ${image(s, `${k}.image`, v.image, 'tall')}
    </div></section>`,

  pagehero: (s, v, k) => `
    <section class="sec pagehero"><div class="wrap narrow-left">
      ${text('p', 'eyebrow', `${k}.eyebrow`, v.eyebrow)}
      ${text('h1', 'display', `${k}.heading`, v.heading)}
      ${text('p', 'lead', `${k}.subheading`, v.subheading)}
    </div></section>`,

  statement: (s, v, k) => `
    <section class="sec surface"><div class="wrap statement">
      ${text('h2', 'statement-heading', `${k}.heading`, v.heading)}
      ${paragraphs('prose', `${k}.body`, v.body)}
    </div></section>`,

  cards: (s, v, k) => `
    <section class="sec"><div class="wrap">
      <div class="sec-head">
        <div>${text('p', 'eyebrow', `${k}.eyebrow`, v.eyebrow)}${text('h2', 'h2', `${k}.heading`, v.heading)}</div>
        ${v.cta ? button(`${k}.cta`, v.cta, 'link') : ''}
      </div>
      <div class="cards">${v.items
        .map(
          (item, i) => `<article class="card"><span class="num">${String(i + 1).padStart(2, '0')}</span>
            ${text('h3', 'h3', `${k}.items.${i + 1}.title`, item.title)}
            ${text('p', 'body', `${k}.items.${i + 1}.description`, item.description)}</article>`,
        )
        .join('')}</div>
    </div></section>`,

  split: (s, v, k) => `
    <section class="sec surface"><div class="wrap split">
      ${image(s, `${k}.image`, v.image, 'portrait')}
      <div>
        ${text('h2', 'h2', `${k}.heading`, v.heading)}
        ${paragraphs('prose', `${k}.body`, v.body)}
        ${
          v.points
            ? `<dl class="points">${v.points
                .map(
                  (p, i) =>
                    `<div>${text('dt', 'h4', `${k}.points.${i + 1}.title`, p.title)}${text('dd', 'body', `${k}.points.${i + 1}.description`, p.description)}</div>`,
                )
                .join('')}</dl>`
            : ''
        }
      </div>
    </div></section>`,

  steps: (s, v, k) => `
    <section class="sec dark"><div class="wrap">
      ${text('h2', 'h2', `${k}.heading`, v.heading)}
      <ol class="steps" style="--n:${v.steps.length}">${v.steps
        .map(
          (step, i) => `<li><span class="num">${String(i + 1).padStart(2, '0')}</span>
            ${text('h3', 'h3', `${k}.steps.${i + 1}.title`, step.title)}
            ${text('p', 'body', `${k}.steps.${i + 1}.description`, step.description)}</li>`,
        )
        .join('')}</ol>
    </div></section>`,

  services: (s, v, k) => `
    <section class="sec tight"><div class="wrap">${v.items
      .map(
        (item, i) => `<article class="service">
          <span class="num">${String(i + 1).padStart(2, '0')}</span>
          <div>${text('h2', 'h2 small', `${k}.items.${i + 1}.title`, item.title)}${text('p', 'body', `${k}.items.${i + 1}.description`, item.description)}</div>
          <ul class="includes">${item.includes.map((line, j) => text('li', '', `${k}.items.${i + 1}.includes.${j + 1}`, line)).join('')}</ul>
        </article>`,
      )
      .join('')}</div></section>`,

  faq: (s, v, k) => `
    <section class="sec surface"><div class="wrap faq">
      ${text('h2', 'h2', `${k}.heading`, v.heading)}
      <div>${v.items
        .map(
          (item, i) =>
            `<details${i === 0 ? ' open' : ''}>${text('summary', '', `${k}.items.${i + 1}.question`, item.question)}${text('p', 'body', `${k}.items.${i + 1}.answer`, item.answer)}</details>`,
        )
        .join('')}</div>
    </div></section>`,

  cta: (s, v, k) => `
    <section class="sec accent"><div class="wrap cta">
      <div>${text('h2', 'h2', `${k}.heading`, v.heading)}${text('p', 'lead', `${k}.body`, v.body)}</div>
      ${button(`${k}.button`, v.button, 'btn inverse')}
    </div></section>`,

  contact: (s, v, k) => {
    const b = s.business;
    const rows = [
      ['Phone', b.phone, b.phone ? `tel:${b.phone.replace(/[^\d+]/g, '')}` : ''],
      ['Email', b.email, b.email ? `mailto:${b.email}` : ''],
      ['Address', b.address, ''],
      ['Hours', b.hours, ''],
    ].filter(([, value]) => value);
    return `
    <section class="sec tight"><div class="wrap contact">
      <form onsubmit="return false">
        ${text('h2', 'h2 small', `${k}.heading`, v.heading)}
        <label>Name<input type="text" autocomplete="off"></label>
        <label>Email<input type="email" autocomplete="off"></label>
        <label>Phone<input type="tel" autocomplete="off"></label>
        <label>Message<textarea rows="5"></textarea></label>
        <span class="btn" data-t="${k}.submit_label">${esc(v.submit_label)}</span>
        ${text('p', 'note', `${k}.note`, v.note)}
      </form>
      <dl class="details">${
        rows.length
          ? rows
              .map(([label, value, link]) => `<div><dt>${label}</dt><dd>${link ? `<a href="${esc(link)}">${esc(value)}</a>` : esc(value).replace(/\n/g, '<br>')}</dd></div>`)
              .join('')
          : '<div><dt>Contact details</dt><dd class="missing">None were given in the brief. Add phone, email or address to the client card.</dd></div>'
      }</dl>
    </div></section>`;
  },
};

function testimonial(spec) {
  const first = spec.testimonials?.[0];
  if (!first) return '';
  return `<section class="sec"><div class="wrap quote"><blockquote>${esc(first.quote)}</blockquote>${
    first.name ? `<p class="eyebrow">${esc(first.name)}</p>` : ''
  }</div></section>`;
}

function renderPage(tpl, spec, page) {
  const parts = [];
  for (const section of page.sections) {
    const values = spec.pages[page.id][section.id];
    // The client's own testimonial sits just before the home page's closing section.
    if (page.id === 'home' && section.layout === 'cta') parts.push(testimonial(spec));
    parts.push(LAYOUTS[section.layout](spec, values, `${page.id}.${section.id}`));
  }
  return `<main data-page="${page.id}" hidden>${parts.join('')}</main>`;
}

/** The review notes panel. Exported so it can be redrawn after a hand edit. */
export function reviewPanel(tpl, spec) {
  const p = spec.brand.palette;
  const high = spec.warnings.filter((w) => w.level === 'high');
  const low = spec.warnings.filter((w) => w.level !== 'high');
  const item = (w) => `<li><button type="button" data-goto="${esc(w.where)}"><code>${esc(w.where)}</code>${esc(w.message)}</button></li>`;
  return `
  <aside class="rv-panel" id="rv-panel" hidden>
    <h2>To check before building</h2>
    ${high.length ? `<h3>Needs your eyes (${high.length})</h3><ul class="rv-list high">${high.map(item).join('')}</ul>` : '<p class="rv-ok">No factual or placeholder problems found.</p>'}
    ${low.length ? `<h3>Minor (${low.length})</h3><ul class="rv-list">${low.map(item).join('')}</ul>` : ''}
    ${spec.editNotes?.length ? `<h3>Editor's notes</h3><ul class="rv-notes">${spec.editNotes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <h3>Brand</h3>
    <div class="rv-swatches">${Object.entries(p)
      .map(([role, hex]) => `<span><i style="background:${esc(hex)}"></i>${esc(role.replace('_', ' '))}<code>${esc(hex)}</code></span>`)
      .join('')}</div>
    <p>${esc(spec.brand.fonts.heading)} headings, ${esc(spec.brand.fonts.body)} body text.</p>
    <p>${esc(spec.brand.paletteRationale ?? '')}</p>
    <form class="rv-brand" id="rv-brand">
      <h3>Change colours and fonts</h3>
      <div class="rv-colours">${Object.entries(p)
        .map(([role, hex]) => `<label>${esc(role.replace('_', ' '))}<input type="color" name="${esc(role)}" value="${esc(hex.toLowerCase())}"></label>`)
        .join('')}</div>
      <label>Heading font<select name="heading">${HEADING_FONTS.map((f) => `<option${f === spec.brand.fonts.heading ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
      <label>Body font<select name="body">${BODY_FONTS.map((f) => `<option${f === spec.brand.fonts.body ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
      <button type="submit">Apply and reload</button>
      <p>Colours that would make text hard to read are adjusted automatically.</p>
    </form>
    <h3>Positioning</h3><p>${esc(spec.brand.positioning)}</p>
    <h3>Photography</h3><p>${esc(spec.brand.imageDirection)}</p>
    <h3>Search results</h3>
    ${tpl.pages.map((page) => `<p class="rv-seo"><strong data-t="seo.${page.id}.title">${esc(spec.seo[page.id].title)}</strong><span data-t="seo.${page.id}.description">${esc(spec.seo[page.id].description)}</span></p>`).join('')}
    ${spec.handEdited ? `<p class="rv-edited">${spec.handEdited} hand edit${spec.handEdited === 1 ? '' : 's'} made after the AI wrote this.</p>` : ''}
  </aside>`;
}

export function renderPreview(tpl, spec, { sheetUrl = '', editUrl = '' } = {}) {
  const p = spec.brand.palette;
  const f = spec.brand.fonts;
  const headingWeight = SANS_HEADINGS.includes(f.heading) ? 700 : 400;
  const highCount = spec.warnings.filter((w) => w.level === 'high').length;
  const nav = tpl.pages.map((page) => `<a href="#${page.id}" data-nav="${page.id}">${esc(page.title)}</a>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Preview: ${esc(spec.business.name)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${esc(fontsUrl(f))}">
<style>
:root{
  --bg:${p.background};--surface:${p.surface};--text:${p.text};--muted:${p.muted};
  --accent:${p.accent};--accent-contrast:${p.accent_contrast};--dark:${p.dark};
  --heading:"${f.heading}",Georgia,serif;--body:"${f.body}",system-ui,sans-serif;--hw:${headingWeight};
  --gutter:clamp(20px,5vw,56px);--pad:clamp(64px,9vw,128px);
}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font:400 1.0625rem/1.65 var(--body);-webkit-font-smoothing:antialiased}
h1,h2,h3,h4,p,dl,dd,ol,ul,figure,blockquote{margin:0;padding:0}
ol,ul{list-style:none}
a{color:inherit}
.wrap{max-width:1180px;margin:0 auto;padding:0 var(--gutter)}
.sec{padding:var(--pad) 0}
.sec.tight{padding-top:0}
.surface{background:var(--surface)}
.dark{background:var(--dark);color:var(--bg)}
.accent{background:var(--accent);color:var(--accent-contrast)}
.display{font:var(--hw) clamp(2.5rem,5.6vw,4.6rem)/1.04 var(--heading);letter-spacing:-.015em;text-wrap:balance}
.h2{font:var(--hw) clamp(1.9rem,3.4vw,2.9rem)/1.12 var(--heading);letter-spacing:-.01em;text-wrap:balance}
.h2.small{font-size:clamp(1.5rem,2.4vw,2rem)}
.h3{font:var(--hw) 1.4rem/1.25 var(--heading)}
.h4{font:700 1rem/1.4 var(--body)}
.eyebrow{font:700 .76rem/1.4 var(--body);letter-spacing:.16em;text-transform:uppercase;color:var(--accent);margin-bottom:20px}
.dark .eyebrow,.accent .eyebrow{color:inherit;opacity:.75}
.lead{font-size:clamp(1.08rem,1.5vw,1.25rem);line-height:1.6;color:var(--muted);max-width:56ch;margin-top:24px}
.dark .lead,.accent .lead{color:inherit;opacity:.85}
.body{color:var(--muted)}
.dark .body{color:inherit;opacity:.78}
.prose p{color:var(--muted);max-width:62ch}
.prose p+p{margin-top:1em}
.btn{display:inline-block;background:var(--accent);color:var(--accent-contrast);font:700 .88rem/1 var(--body);letter-spacing:.04em;padding:17px 30px;border:1px solid var(--accent);border-radius:2px;text-decoration:none;cursor:pointer;transition:opacity .2s}
.btn:hover{opacity:.86}
.btn.inverse{background:var(--accent-contrast);color:var(--accent);border-color:var(--accent-contrast);white-space:nowrap}
.link{font:700 .88rem/1 var(--body);letter-spacing:.04em;text-decoration:none;border-bottom:1px solid currentColor;padding-bottom:5px}
.actions{display:flex;flex-wrap:wrap;align-items:center;gap:28px;margin-top:40px}
.num{font:400 .82rem/1 var(--body);letter-spacing:.14em;color:var(--accent);display:block;margin-bottom:22px}
.dark .num{color:inherit;opacity:.6}

.site-header{position:sticky;top:44px;z-index:5;background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid color-mix(in srgb,var(--text) 10%,transparent)}
.site-header .wrap{display:flex;align-items:center;justify-content:space-between;gap:24px;min-height:76px}
.brand{font:var(--hw) 1.35rem/1 var(--heading);text-decoration:none;letter-spacing:-.01em}
.site-nav{display:flex;gap:30px;align-items:center}
.site-nav a{font-size:.92rem;text-decoration:none;color:var(--muted)}
.site-nav a[aria-current]{color:var(--text)}
.site-nav .btn{padding:13px 22px;color:var(--accent-contrast)}

.hero{padding-top:clamp(40px,6vw,88px)}
.hero-grid{display:grid;grid-template-columns:1.05fr .95fr;gap:clamp(32px,6vw,88px);align-items:center}
.pagehero{padding-bottom:clamp(40px,6vw,80px)}
.narrow-left>*{max-width:820px}
.statement{max-width:900px;text-align:center}
.statement-heading{font:var(--hw) clamp(1.7rem,3vw,2.5rem)/1.22 var(--heading);text-wrap:balance}
.statement .prose{margin-top:28px}
.statement .prose p{margin-inline:auto}
.sec-head{display:flex;justify-content:space-between;align-items:flex-end;gap:32px;margin-bottom:clamp(36px,5vw,64px)}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:color-mix(in srgb,var(--text) 12%,transparent);border:1px solid color-mix(in srgb,var(--text) 12%,transparent)}
.card{background:var(--bg);padding:clamp(28px,3.4vw,44px)}
.card .h3{margin-bottom:12px}
.split{display:grid;grid-template-columns:.85fr 1.15fr;gap:clamp(32px,6vw,96px);align-items:center}
.split .prose{margin-top:24px}
.points{margin-top:36px;display:grid;gap:22px;border-top:1px solid color-mix(in srgb,var(--text) 14%,transparent);padding-top:30px}
.points dd{margin-top:4px}
.steps{display:grid;grid-template-columns:repeat(var(--n),1fr);gap:clamp(24px,4vw,56px);margin-top:clamp(40px,5vw,72px)}
.steps li{border-top:1px solid color-mix(in srgb,var(--bg) 28%,transparent);padding-top:26px}
.steps .h3{margin-bottom:10px}
.service{display:grid;grid-template-columns:64px 1.3fr 1fr;gap:clamp(20px,4vw,64px);padding:clamp(32px,4.5vw,56px) 0;border-top:1px solid color-mix(in srgb,var(--text) 14%,transparent)}
.service:last-child{border-bottom:1px solid color-mix(in srgb,var(--text) 14%,transparent)}
.service .num{margin-top:12px}
.service .body{margin-top:14px;max-width:54ch}
.includes{display:grid;gap:12px;align-content:start;padding-top:10px}
.includes li{padding-left:22px;position:relative;font-size:.98rem}
.includes li::before{content:"";position:absolute;left:0;top:.72em;width:10px;height:1px;background:var(--accent)}
.faq{display:grid;grid-template-columns:.8fr 1.2fr;gap:clamp(32px,6vw,96px);align-items:start}
details{border-top:1px solid color-mix(in srgb,var(--text) 16%,transparent);padding:22px 0}
details:last-child{border-bottom:1px solid color-mix(in srgb,var(--text) 16%,transparent)}
summary{font:700 1.02rem/1.45 var(--body);cursor:pointer;list-style:none;display:flex;justify-content:space-between;gap:20px}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";font-weight:400;color:var(--accent)}
details[open] summary::after{content:"\\2212"}
details p{margin-top:12px;max-width:60ch}
.cta{display:flex;justify-content:space-between;align-items:center;gap:40px;flex-wrap:wrap}
.cta .lead{margin-top:14px}
.quote{max-width:880px;text-align:center}
.quote blockquote{font:var(--hw) clamp(1.5rem,2.8vw,2.2rem)/1.35 var(--heading);text-wrap:balance}
.quote .eyebrow{margin:28px 0 0}
.contact{display:grid;grid-template-columns:1.2fr .8fr;gap:clamp(32px,6vw,96px);align-items:start}
form{display:grid;gap:18px}
form .h2{margin-bottom:8px}
label{display:grid;gap:8px;font:700 .8rem/1.3 var(--body);letter-spacing:.06em}
input,textarea{font:400 1rem/1.4 var(--body);color:var(--text);background:transparent;border:1px solid color-mix(in srgb,var(--text) 28%,transparent);border-radius:2px;padding:14px;width:100%}
input:focus-visible,textarea:focus-visible,.btn:focus-visible,a:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
form .btn{justify-self:start}
.note{font-size:.92rem;color:var(--muted)}
.details{display:grid;gap:26px;background:var(--surface);padding:clamp(28px,3.4vw,44px)}
.details dt{font:700 .76rem/1.4 var(--body);letter-spacing:.16em;text-transform:uppercase;color:var(--accent);margin-bottom:6px}
.missing{color:var(--muted);font-size:.95rem}

.img{position:relative;overflow:hidden;background:var(--surface)}
.img img{width:100%;height:100%;object-fit:cover;display:block}
.img.tall{aspect-ratio:4/5}
.img.portrait{aspect-ratio:5/6}
.img figcaption{position:absolute;right:8px;bottom:8px;font-size:.68rem;background:rgba(0,0,0,.55);color:#fff;padding:3px 7px}
.placeholder{display:flex;flex-direction:column;justify-content:flex-end;gap:6px;padding:24px;
  background:linear-gradient(150deg,color-mix(in srgb,var(--accent) 22%,var(--surface)),color-mix(in srgb,var(--dark) 30%,var(--surface)))}
.surface .placeholder{background:linear-gradient(150deg,color-mix(in srgb,var(--accent) 26%,var(--bg)),color-mix(in srgb,var(--dark) 34%,var(--bg)))}
.placeholder span{font:700 .7rem/1 var(--body);letter-spacing:.16em;text-transform:uppercase;opacity:.7}
.placeholder strong{font:400 .95rem/1.4 var(--body);max-width:30ch}

.site-footer{background:var(--dark);color:var(--bg);padding:clamp(48px,6vw,80px) 0 36px}
.site-footer .wrap{display:flex;justify-content:space-between;gap:32px;flex-wrap:wrap}
.site-footer .brand{display:block;margin-bottom:12px}
.site-footer p{opacity:.72;font-size:.95rem;max-width:44ch}
.site-footer nav{display:flex;gap:28px;flex-wrap:wrap}
.site-footer nav a{font-size:.92rem;text-decoration:none;opacity:.85}

@media (max-width:860px){
  .hero-grid,.split,.faq,.contact{grid-template-columns:1fr}
  .cards{grid-template-columns:1fr}
  .steps{grid-template-columns:1fr}
  .service{grid-template-columns:1fr;gap:16px}
  .service .num{margin:0}
  .sec-head{flex-direction:column;align-items:flex-start}
  .site-nav a:not(.btn){display:none}
  .img.tall,.img.portrait{aspect-ratio:4/3}
}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.btn{transition:none}}

/* Review chrome: deliberately neutral so it is never mistaken for the site. */
.rv-bar{position:sticky;top:0;z-index:20;height:44px;display:flex;align-items:center;gap:14px;padding:0 14px;background:#16181c;color:#e8eaed;font:500 13px/1 system-ui,sans-serif}
.rv-bar strong{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rv-bar .spacer{flex:1}
.rv-bar a,.rv-bar button{font:inherit;color:inherit;background:#2a2d33;border:0;border-radius:6px;padding:8px 12px;text-decoration:none;cursor:pointer;white-space:nowrap}
.rv-bar button.alert{background:#b3261e}
.rv-panel{position:fixed;top:44px;right:0;bottom:0;width:min(400px,100vw);z-index:19;overflow:auto;background:#fff;color:#1c1d20;border-left:1px solid #d9dbe0;padding:20px;font:400 13.5px/1.5 system-ui,sans-serif;box-shadow:-12px 0 32px rgba(0,0,0,.12)}
.rv-panel h2{font:600 16px/1.3 system-ui,sans-serif;margin-bottom:14px}
.rv-panel h3{font:600 11px/1.3 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#5b5f66;margin:22px 0 8px}
.rv-panel p{margin-bottom:8px}
.rv-ok{color:#1b6e3c}
.rv-list{display:grid;gap:6px}
.rv-list button{width:100%;text-align:left;font:inherit;color:inherit;background:#f4f5f7;border:0;border-left:3px solid #c5c8ce;border-radius:4px;padding:9px 10px;cursor:pointer}
.rv-list.high button{border-left-color:#b3261e;background:#fdf1f0}
.rv-list code{display:block;font:500 11px/1.4 ui-monospace,Consolas,monospace;color:#5b5f66;margin-bottom:2px;word-break:break-all}
.rv-notes{list-style:disc;padding-left:18px;display:grid;gap:6px}
.rv-swatches{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
.rv-swatches span{display:grid;grid-template-columns:22px 1fr;column-gap:8px;align-items:center;text-transform:capitalize}
.rv-swatches i{grid-row:span 2;width:22px;height:22px;border-radius:50%;border:1px solid #d0d3d8}
.rv-swatches code{font:500 11px/1.2 ui-monospace,Consolas,monospace;color:#5b5f66}
.rv-seo strong{display:block;color:#1a0dab;font-weight:500}
.rv-seo span{display:block}
.rv-edited{color:#5b5f66;margin-top:14px}
.rv-flash{outline:3px solid #b3261e !important;outline-offset:6px;transition:outline-color .4s}
.rv-bar button[aria-pressed="true"]{background:#2f6fed}
.rv-status{color:#b9bec7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rv-status.bad{color:#ff9c8f}
.rv-editing [data-t]:not(.placeholder){outline:1px dashed rgba(47,111,237,.55);outline-offset:4px;cursor:text;border-radius:2px}
.rv-editing [data-t]:not(.placeholder):hover{outline-style:solid}
.rv-editing [data-t]:focus{outline:2px solid #2f6fed;background:rgba(47,111,237,.08)}
.rv-editing .rv-panel [data-t]{outline-offset:2px}
.rv-editing .prose p{white-space:pre-wrap}
.rv-brand{display:none;gap:10px;margin-top:6px;padding:12px;background:#f4f5f7;border-radius:6px}
.rv-editing .rv-brand{display:grid}
.rv-brand h3{margin:0}
.rv-brand label{display:grid;gap:4px;font:500 12.5px/1.3 system-ui,sans-serif;letter-spacing:0;text-transform:capitalize}
.rv-colours{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.rv-brand input[type=color]{width:100%;height:32px;padding:2px;border:1px solid #c5c8ce;border-radius:4px;background:#fff}
.rv-brand select{font:400 13px/1.3 system-ui,sans-serif;color:#1c1d20;background:#fff;border:1px solid #c5c8ce;border-radius:4px;padding:7px;width:100%}
.rv-brand button{font:600 13px/1 system-ui,sans-serif;color:#fff;background:#1c1d20;border:0;border-radius:6px;padding:10px 12px;cursor:pointer;justify-self:start}
.rv-brand p{margin:0;color:#5b5f66;font-size:12.5px}
</style>
</head>
<body>
<div class="rv-bar">
  <strong>Preview: ${esc(spec.business.name)}</strong>
  <span class="rv-status" id="rv-status" role="status"></span>
  <span class="spacer"></span>
  ${editUrl ? '<button type="button" id="rv-edit" aria-pressed="false">Edit text</button>' : ''}
  <button type="button" id="rv-toggle" class="${highCount ? 'alert' : ''}" aria-expanded="false" aria-controls="rv-panel">${
    highCount ? `${highCount} to check` : 'Review notes'
  }</button>
  ${sheetUrl ? `<a href="${esc(sheetUrl)}" target="_blank" rel="noopener">Build sheet</a>` : ''}
</div>
${reviewPanel(tpl, spec)}
<header class="site-header"><div class="wrap">
  <a class="brand" href="#home">${esc(spec.business.name)}</a>
  <nav class="site-nav" aria-label="Main">${nav}<a class="btn" href="#contact" data-mirror="home.hero.cta_primary.text">${esc(spec.pages.home.hero.cta_primary.text)}</a></nav>
</div></header>
${tpl.pages.map((page) => renderPage(tpl, spec, page)).join('\n')}
<footer class="site-footer"><div class="wrap">
  <div><a class="brand" href="#home">${esc(spec.business.name)}</a><p>${esc(spec.brand.tagline)}</p></div>
  <nav aria-label="Footer">${nav}</nav>
</div></footer>
<script>
(function () {
  var pages = Array.prototype.slice.call(document.querySelectorAll('main[data-page]'));
  var ids = pages.map(function (p) { return p.dataset.page; });
  function show(id, keepScroll) {
    if (ids.indexOf(id) === -1) id = 'home';
    pages.forEach(function (p) { p.hidden = p.dataset.page !== id; });
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      if (a.dataset.nav === id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (!keepScroll) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', function () { show(location.hash.slice(1)); });
  show(location.hash.slice(1));

  var toggle = document.getElementById('rv-toggle');
  function panel() { return document.getElementById('rv-panel'); }
  toggle.addEventListener('click', function () {
    panel().hidden = !panel().hidden;
    toggle.setAttribute('aria-expanded', String(!panel().hidden));
  });
  // Delegated from the document because the panel is replaced after each hand edit.
  document.addEventListener('click', function (event) {
    var button = event.target.closest('#rv-panel [data-goto]');
    if (!button) return;
    var token = button.dataset.goto;
    var target = null;
    for (var parts = token.split('.'); parts.length > 1 && !target; parts.pop()) {
      target = document.querySelector('[data-t="' + parts.join('.') + '"]') || document.querySelector('[data-t^="' + parts.join('.') + '."]');
    }
    var page = token.split('.')[0];
    if (ids.indexOf(page) !== -1) { history.replaceState(null, '', '#' + page); show(page, true); }
    if (target) {
      target.scrollIntoView({ block: 'center' });
      target.classList.add('rv-flash');
      setTimeout(function () { target.classList.remove('rv-flash'); }, 2200);
    }
  });

  // ---- Editing text by hand. Absent in a downloaded copy, which has nowhere to save to.
  var editUrl = ${JSON.stringify(editUrl)};
  var editButton = document.getElementById('rv-edit');
  var status = document.getElementById('rv-status');
  var editing = false;
  if (!editButton) return;

  function canEdit(el) { return el.hasAttribute('data-t') && !el.classList.contains('placeholder'); }
  function say(message, bad) {
    status.className = bad ? 'rv-status bad' : 'rv-status';
    status.textContent = message;
  }
  function read(el) {
    if (!el.classList.contains('prose')) return el.innerText.replace(/\\s+/g, ' ').trim();
    return el.innerText.split(/\\n\\s*\\n/).map(function (p) { return p.replace(/\\s+/g, ' ').trim(); }).filter(Boolean).join('\\n\\n');
  }
  function write(el, value) {
    if (el.classList.contains('prose')) {
      el.textContent = '';
      value.split('\\n\\n').forEach(function (text) {
        var p = document.createElement('p');
        p.textContent = text;
        el.appendChild(p);
      });
    } else {
      el.textContent = value;
    }
    el.dataset.before = value;
  }
  function arm(root) {
    root.querySelectorAll('[data-t]').forEach(function (el) {
      if (!canEdit(el)) return;
      if (editing) {
        el.setAttribute('contenteditable', 'plaintext-only');
        el.dataset.before = read(el);
      } else {
        el.removeAttribute('contenteditable');
      }
    });
  }
  function setEditing(on) {
    editing = on;
    document.body.classList.toggle('rv-editing', editing);
    editButton.setAttribute('aria-pressed', String(editing));
    editButton.textContent = editing ? 'Done editing' : 'Edit text';
    arm(document);
    say(editing ? 'Click any text to change it. It saves when you click away. Colours and fonts are in Review notes.' : '');
  }
  editButton.addEventListener('click', function () { setEditing(!editing); });

  // Colours and fonts: saved in one go, then the page reloads to show them everywhere.
  document.addEventListener('submit', function (event) {
    if (event.target.id !== 'rv-brand') return;
    event.preventDefault();
    var form = new FormData(event.target);
    var palette = {};
    event.target.querySelectorAll('input[type=color]').forEach(function (input) { palette[input.name] = input.value; });
    say('Saving...');
    fetch(editUrl.replace(/copy$/, 'brand'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ palette: palette, fonts: { heading: form.get('heading'), body: form.get('body') } }),
    })
      .then(function (res) { return res.json().then(function (data) { if (!res.ok) throw new Error(data.error || 'Could not save'); return data; }); })
      .then(function () {
        try { sessionStorage.setItem('rv-resume', '1'); } catch (e) { /* the page still reloads, just not in editing mode */ }
        location.reload();
      })
      .catch(function (err) { say(err.message, true); });
  });
  // After a brand change, come back in the same state: editing, with the notes open.
  try {
    if (sessionStorage.getItem('rv-resume')) {
      sessionStorage.removeItem('rv-resume');
      setEditing(true);
      panel().hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
    }
  } catch (e) { /* storage blocked: start in the normal state */ }
  // While editing, links and buttons on the page are text to change, not things to follow.
  document.addEventListener('click', function (event) {
    if (editing && event.target.closest('a[data-t], main form')) event.preventDefault();
  }, true);
  document.addEventListener('keydown', function (event) {
    var el = event.target;
    if (!editing || !el.isContentEditable) return;
    if (event.key === 'Enter' && !el.classList.contains('prose')) { event.preventDefault(); el.blur(); }
    if (event.key === 'Escape') { write(el, el.dataset.before); el.blur(); }
  });
  document.addEventListener('focusout', function (event) {
    var el = event.target;
    if (!editing || !el.isContentEditable || !canEdit(el)) return;
    var before = el.dataset.before;
    var value = read(el);
    if (value === before) { write(el, before); return; }
    if (!value) { write(el, before); say('Text cannot be empty, so the change was undone.', true); return; }
    say('Saving...');
    fetch(editUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: el.dataset.t, value: value }) })
      .then(function (res) { return res.json().then(function (data) { if (!res.ok) throw new Error(data.error || 'Could not save'); return data; }); })
      .then(function (data) {
        write(el, data.value);
        document.querySelectorAll('[data-mirror="' + data.token + '"]').forEach(function (other) { other.textContent = data.value; });
        var wasHidden = panel().hidden;
        panel().outerHTML = data.panel;
        panel().hidden = wasHidden;
        arm(panel());
        toggle.className = data.review.high ? 'alert' : '';
        toggle.textContent = data.review.high ? data.review.high + ' to check' : 'Review notes';
        say('Saved.');
      })
      .catch(function (err) {
        write(el, before);
        say(err.message + ' The change was undone.', true);
      });
  });
})();
</script>
</body>
</html>`;
}
