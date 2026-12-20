// Code-block components: polished pieces Squarespace cannot build well on its own.
// Each render() returns one self-contained HTML snippet (markup + scoped <style> + optional <script>)
// that is pasted into a Squarespace Code Block as is. Rules for every component:
//  - all CSS is scoped under a unique class, so it can never affect the rest of the site
//  - no outside files or libraries
//  - fonts follow the site's own font settings when on Squarespace, the design's fonts otherwise
//  - works without JavaScript (JS only adds motion), and all motion stops for prefers-reduced-motion
//  - readable at phone width
import { iconSvg } from './icons.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** CSS variables every component uses, taken from the design's theme. `tone` is the section behind it. */
function vars(theme, tone = 'light') {
  const p = theme.palette;
  const dark = tone === 'dark' || tone === 'accent';
  return `--kx-accent:${p.accent};--kx-on-accent:${p.accent_contrast};--kx-bg:${p.background};--kx-surface:${p.surface};--kx-dark:${p.dark};` +
    `--kx-text:${dark ? p.background : p.text};--kx-muted:${dark ? 'color-mix(in srgb,' + p.background + ' 72%,transparent)' : p.muted};` +
    `--kx-line:${dark ? 'color-mix(in srgb,' + p.background + ' 18%,transparent)' : 'color-mix(in srgb,' + p.text + ' 12%,transparent)'};` +
    `--kx-card:${dark ? 'color-mix(in srgb,' + p.background + ' 7%,transparent)' : p.background};` +
    `--kx-hfont:var(--heading-font-font-family,"${theme.fonts.heading}"),Georgia,serif;--kx-bfont:var(--body-font-font-family,"${theme.fonts.body}"),system-ui,sans-serif;`;
}

/** Stops every animation in a block, including its ::before/::after layers, for visitors who ask for less motion. */
const reduced = (k) => `@media (prefers-reduced-motion:reduce){.${k},.${k}::before,.${k}::after,.${k} *,.${k} *::before,.${k} *::after{animation:none!important;transition:none!important}}`;

/** A tiny script that adds .is-in when the block scrolls into view (motion only; content is visible without it). */
const revealScript = (k) => `<script>(function(){var r=document.querySelector('.${k}');if(!r||!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;r.classList.add('kx-anim');new IntersectionObserver(function(e,o){e.forEach(function(x){if(x.isIntersecting){r.classList.add('is-in');o.disconnect();}});},{threshold:.25}).observe(r);})();</script>`;

/** Wrap the heading's highlighted words in a styled span. */
function highlight(heading, word) {
  const h = esc(heading);
  const w = esc(word ?? '').trim();
  if (!w || !h.includes(w)) return h;
  return h.replace(w, `<span class="hl">${w}</span>`);
}

export const COMPONENTS = {
  eyebrow: {
    name: 'Eyebrow pill with breathing dot',
    use: 'A small label above a heading, e.g. "Now booking for spring". The dot gently breathes.',
    needsJs: false,
    props: '{ text: string (max 40), align: "left"|"center", variant: "soft"|"outline"|"solid", dot: boolean }',
    render(p, theme, k, tone) {
      const align = p.align === 'center' ? 'center' : 'flex-start';
      return `<div class="${k}"><span class="pill v-${esc(p.variant || 'soft')}">${p.dot === false ? '' : '<i class="dot" aria-hidden="true"></i>'}${esc(p.text)}</span></div>
<style>.${k}{${vars(theme, tone)}display:flex;justify-content:${align}}
.${k} .pill{display:inline-flex;align-items:center;gap:10px;padding:6px 14px 6px 12px;border-radius:999px;font:600 12px/1.2 var(--kx-bfont);letter-spacing:.12em;text-transform:uppercase;color:var(--kx-text)}
.${k} .v-soft{background:color-mix(in srgb,var(--kx-accent) 14%,transparent);color:var(--kx-text)}
.${k} .v-outline{border:1px solid var(--kx-line)}
.${k} .v-solid{background:var(--kx-accent);color:var(--kx-on-accent)}
.${k} .dot{position:relative;width:8px;height:8px;border-radius:50%;background:var(--kx-accent);animation:${k}-breathe 2.4s ease-in-out infinite}
.${k} .v-solid .dot{background:var(--kx-on-accent)}
.${k} .dot::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:2px solid currentColor;color:var(--kx-accent);opacity:0;animation:${k}-ring 2.4s ease-out infinite}
@keyframes ${k}-breathe{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.75)}}
@keyframes ${k}-ring{0%{opacity:.6;transform:scale(.5)}80%,100%{opacity:0;transform:scale(1.6)}}
${reduced(k)}</style>`;
    },
  },

  'section-title': {
    name: 'Section title with eyebrow and highlighted word',
    use: 'An eyebrow pill, a large heading with one highlighted phrase, and a short line under it.',
    needsJs: false,
    props: '{ eyebrow: string, heading: string (max 70), highlight: string (a word or phrase from heading), subheading: string (max 180), align: "left"|"center" }',
    render(p, theme, k, tone) {
      const c = p.align === 'center';
      return `<div class="${k}">${p.eyebrow ? `<span class="pill"><i class="dot" aria-hidden="true"></i>${esc(p.eyebrow)}</span>` : ''}
<h2>${highlight(p.heading, p.highlight)}</h2>${p.subheading ? `<p>${esc(p.subheading)}</p>` : ''}</div>
<style>.${k}{${vars(theme, tone)}display:grid;gap:18px;justify-items:${c ? 'center' : 'start'};text-align:${c ? 'center' : 'left'};max-width:${c ? '820px' : 'none'};margin:${c ? '0 auto' : '0'}}
.${k} .pill{display:inline-flex;align-items:center;gap:10px;padding:6px 14px 6px 12px;border-radius:999px;background:color-mix(in srgb,var(--kx-accent) 14%,transparent);font:600 12px/1.2 var(--kx-bfont);letter-spacing:.12em;text-transform:uppercase;color:var(--kx-text)}
.${k} .dot{position:relative;width:8px;height:8px;border-radius:50%;background:var(--kx-accent);animation:${k}-b 2.4s ease-in-out infinite}
.${k} h2{margin:0;font:500 clamp(2rem,4.4vw,3.6rem)/1.08 var(--kx-hfont);letter-spacing:-.02em;color:var(--kx-text);text-wrap:balance}
.${k} .hl{color:var(--kx-accent);background:linear-gradient(transparent 72%,color-mix(in srgb,var(--kx-accent) 22%,transparent) 0);padding:0 .05em}
.${k} p{margin:0;max-width:60ch;font:400 clamp(1rem,1.3vw,1.15rem)/1.6 var(--kx-bfont);color:var(--kx-muted)}
@keyframes ${k}-b{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.75)}}
${reduced(k)}</style>`;
    },
  },

  'icon-row': {
    name: 'Row of icons with labels',
    use: 'Up to 12 icons with short labels in one even row (wraps neatly on smaller screens). Good for services, trust points, amenities.',
    needsJs: false,
    props: '{ items: [{ icon: <icon name>, label: string (max 24), text?: string (max 60) }] (3-12), variant: "plain"|"chips"|"cards", align: "left"|"center" }',
    render(p, theme, k, tone) {
      const items = (p.items ?? []).slice(0, 12);
      const n = Math.max(1, items.length);
      const v = p.variant || 'plain';
      return `<ul class="${k} v-${esc(v)}" style="--n:${n}">${items.map((it) => `<li><span class="ic">${iconSvg(it.icon, v === 'chips' ? 18 : 26)}</span><span class="tx"><strong>${esc(it.label)}</strong>${it.text ? `<small>${esc(it.text)}</small>` : ''}</span></li>`).join('')}</ul>
<style>.${k}{${vars(theme, tone)}list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:22px 18px;text-align:${p.align === 'left' ? 'left' : 'center'}}
.${k}{width:100%;box-sizing:border-box}
.${k} li{display:grid;justify-items:${p.align === 'left' ? 'start' : 'center'};gap:12px;color:var(--kx-text);font-family:var(--kx-bfont);min-width:0;box-sizing:border-box}
.${k} .ic{display:grid;place-items:center;width:56px;height:56px;border-radius:16px;background:color-mix(in srgb,var(--kx-accent) 12%,transparent);color:var(--kx-accent);transition:transform .25s,background .25s}
.${k} li:hover .ic{transform:translateY(-3px);background:var(--kx-accent);color:var(--kx-on-accent)}
.${k} strong{display:block;font-weight:600;font-size:.95rem;line-height:1.3;overflow-wrap:anywhere}
.${k} small{display:block;margin-top:4px;font-size:.85rem;line-height:1.45;color:var(--kx-muted);overflow-wrap:anywhere}
.${k}.v-chips{display:flex;flex-wrap:wrap;justify-content:${p.align === 'left' ? 'flex-start' : 'center'};gap:10px}
.${k}.v-chips li{display:inline-flex;align-items:center;gap:8px;padding:9px 16px 9px 12px;border:1px solid var(--kx-line);border-radius:999px}
.${k}.v-chips .ic{width:auto;height:auto;background:none}
.${k}.v-chips li:hover .ic{transform:none;background:none;color:var(--kx-accent)}
.${k}.v-cards li{padding:22px 14px;border:1px solid var(--kx-line);border-radius:18px;background:var(--kx-card)}
@media (max-width:980px){.${k}:not(.v-chips){grid-template-columns:repeat(min(var(--n),5),minmax(0,1fr))}}
@media (max-width:620px){.${k}:not(.v-chips){grid-template-columns:1fr;gap:14px}.${k}:not(.v-chips) li{display:flex;align-items:center;justify-content:flex-start;text-align:left;gap:14px}.${k}.v-cards li{padding:18px 16px;border-radius:14px}.${k} .ic{width:48px;height:48px;min-width:48px;border-radius:12px}}
${reduced(k)}</style>`;
    },
  },

  stats: {
    name: 'Animated stats band',
    use: 'Three or four figures that count up when they scroll into view. Only real figures from the brief.',
    needsJs: true,
    props: '{ items: [{ value: number, prefix?: string, suffix?: string, label: string (max 40), decimals?: 0|1, plain?: boolean (true for years and phone-like numbers: no thousands comma) }] (2-4), variant: "divided"|"cards"|"big" }',
    render(p, theme, k, tone) {
      const items = (p.items ?? []).slice(0, 4);
      const fmt = (it) => num(it.value).toLocaleString('en-US', { minimumFractionDigits: num(it.decimals), maximumFractionDigits: num(it.decimals), useGrouping: !it.plain });
      return `<div class="${k} v-${esc(p.variant || 'divided')}" style="--n:${items.length}">${items.map((it) => `<div class="st"><p class="val">${esc(it.prefix)}<span data-to="${num(it.value)}" data-dec="${num(it.decimals)}" data-plain="${it.plain ? 1 : 0}">${fmt(it)}</span>${esc(it.suffix)}</p><p class="lab">${esc(it.label)}</p></div>`).join('')}</div>
<style>.${k}{${vars(theme, tone)}display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));font-family:var(--kx-bfont)}
.${k} .st{padding:8px 24px;text-align:center}
.${k}.v-divided .st+.st{border-left:1px solid var(--kx-line)}
.${k}.v-cards{gap:16px}.${k}.v-cards .st{padding:28px 18px;border-radius:20px;background:var(--kx-card);border:1px solid var(--kx-line)}
.${k} .val{margin:0;font:500 clamp(2.4rem,5vw,4rem)/1 var(--kx-hfont);letter-spacing:-.03em;color:var(--kx-text);font-variant-numeric:tabular-nums}
.${k}.v-big .val{font-size:clamp(3rem,7vw,5.6rem);color:var(--kx-accent)}
.${k} .lab{margin:12px 0 0;font-size:.95rem;line-height:1.4;color:var(--kx-muted)}
@media (max-width:720px){.${k}{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:28px}.${k}.v-divided .st+.st{border-left:0}}
${reduced(k)}</style>
<script>(function(){var r=document.querySelector('.${k}');if(!r||!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
var els=r.querySelectorAll('[data-to]');els.forEach(function(e){e.textContent=(0).toFixed(+e.dataset.dec);});
new IntersectionObserver(function(en,o){en.forEach(function(x){if(!x.isIntersecting)return;o.disconnect();var t0=performance.now();
(function step(t){var k=Math.min(1,(t-t0)/1600),ease=1-Math.pow(1-k,3);els.forEach(function(e){var to=+e.dataset.to,d=+e.dataset.dec;e.textContent=(to*ease).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d,useGrouping:e.dataset.plain!=='1'});});if(k<1)requestAnimationFrame(step);})(t0);});},{threshold:.4}).observe(r);})();</script>`;
    },
  },

  marquee: {
    name: 'Moving text strip',
    use: 'A slowly scrolling strip of short words or client names between sections. Pauses on hover.',
    needsJs: false,
    props: '{ items: [string (max 30)] (4-12), separator: "dot"|"star"|"slash", size: "small"|"large", speed: number (seconds per loop, 20-60) }',
    render(p, theme, k, tone) {
      const items = (p.items ?? []).slice(0, 12);
      const sep = { dot: '<i class="sep dot"></i>', star: `<i class="sep">${iconSvg('sparkle', 18)}</i>`, slash: '<i class="sep">/</i>' }[p.separator] ?? '<i class="sep dot"></i>';
      const run = items.map((t) => `<span>${esc(t)}</span>${sep}`).join('');
      return `<div class="${k} s-${esc(p.size || 'large')}" role="marquee" aria-label="${esc(items.join(', '))}"><div class="track" aria-hidden="true"><div class="run">${run}</div><div class="run">${run}</div></div></div>
<style>.${k}{${vars(theme, tone)}overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent);mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)}
.${k} .track{display:flex;width:max-content;animation:${k}-m ${Math.min(90, Math.max(12, num(p.speed, 36)))}s linear infinite}
.${k}:hover .track{animation-play-state:paused}
.${k} .run{display:flex;align-items:center;gap:36px;padding-right:36px;white-space:nowrap}
.${k} span{font:500 1.15rem/1 var(--kx-bfont);color:var(--kx-text)}
.${k}.s-large span{font:500 clamp(2rem,4.5vw,3.6rem)/1.05 var(--kx-hfont);letter-spacing:-.02em}
.${k} .sep{display:inline-grid;place-items:center;font-style:normal;color:var(--kx-accent)}
.${k} .sep.dot{width:10px;height:10px;border-radius:50%;background:var(--kx-accent)}
@keyframes ${k}-m{to{transform:translateX(-50%)}}
${reduced(k)}</style>`;
    },
  },

  steps: {
    name: 'Numbered process with drawing line',
    use: 'Three to five steps of how working together goes. The connecting line draws itself on scroll.',
    needsJs: true,
    props: '{ items: [{ title: string (max 32), text: string (max 140) }] (3-5) }',
    render(p, theme, k, tone) {
      const items = (p.items ?? []).slice(0, 5);
      return `<ol class="${k}" style="--n:${items.length}">${items.map((it, i) => `<li style="--i:${i}"><span class="no">${String(i + 1).padStart(2, '0')}</span><h3>${esc(it.title)}</h3><p>${esc(it.text)}</p></li>`).join('')}</ol>
<style>.${k}{${vars(theme, tone)}position:relative;list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:28px;font-family:var(--kx-bfont)}
.${k}::before{content:"";position:absolute;left:28px;right:28px;top:27px;height:2px;background:linear-gradient(90deg,var(--kx-accent),color-mix(in srgb,var(--kx-accent) 30%,transparent));transform-origin:left;transition:transform 1.4s cubic-bezier(.2,.7,.2,1)}
.${k}.kx-anim::before{transform:scaleX(0)}.${k}.kx-anim.is-in::before{transform:scaleX(1)}
.${k} li{position:relative}
.${k} .no{display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:var(--kx-bg);border:2px solid var(--kx-accent);color:var(--kx-accent);font:600 1rem/1 var(--kx-bfont);position:relative}
.${k}.kx-anim li{opacity:0;transform:translateY(14px);transition:opacity .6s calc(var(--i)*.18s + .2s),transform .6s calc(var(--i)*.18s + .2s)}
.${k}.kx-anim.is-in li{opacity:1;transform:none}
.${k} h3{margin:20px 0 8px;font:500 1.3rem/1.25 var(--kx-hfont);color:var(--kx-text)}
.${k} p{margin:0;font-size:.97rem;line-height:1.6;color:var(--kx-muted)}
@media (max-width:820px){.${k}{grid-template-columns:1fr;gap:26px;padding-left:76px}.${k}::before{left:27px;right:auto;top:28px;bottom:28px;width:2px;height:auto;transform-origin:top}.${k}.kx-anim::before{transform:scaleY(0)}.${k}.kx-anim.is-in::before{transform:scaleY(1)}.${k} .no{position:absolute;left:-76px;top:0}.${k} h3{margin-top:12px}}
${reduced(k)}</style>${revealScript(k)}`;
    },
  },

  'feature-cards': {
    name: 'Reason cards (icon, number, title, text)',
    use: 'Three or four reasons, benefits or promises side by side, each an icon, an optional number (01, 02...), a title and one sentence, optionally a small link. One column on phones. Use it for "why choose us"-type lists; services with bullet lists stay shape + text cards.',
    needsJs: false,
    props: '{ items: [{ icon: <icon name>, title: string (max 34), text: string (max 150), link?: { text: string (max 20), href: string } }] (2-4), numbered: boolean, columns: 2|3|4 }',
    render(p, theme, k, tone) {
      const items = (p.items ?? []).slice(0, 4);
      const cols = [2, 3, 4].includes(p.columns) ? p.columns : Math.min(Math.max(items.length, 2), 4);
      return `<div class="${k}" style="--c:${cols}">${items.map((it, i) => `<article><span class="ic">${iconSvg(it.icon, 22)}</span>${p.numbered ? `<span class="no">${String(i + 1).padStart(2, '0')}</span>` : ''}<h3>${esc(it.title)}</h3><p>${esc(it.text)}</p>${it.link?.text ? `<a class="go" href="${esc(it.link.href || '/contact')}">${esc(it.link.text)}<span aria-hidden="true">→</span></a>` : ''}</article>`).join('')}</div>
<style>.${k}{${vars(theme, tone)}display:grid;grid-template-columns:repeat(var(--c),minmax(0,1fr));gap:20px;width:100%;box-sizing:border-box;font-family:var(--kx-bfont)}
.${k} *{box-sizing:border-box}
.${k} article{position:relative;display:flex;flex-direction:column;align-items:flex-start;min-width:0;padding:34px 30px 30px;border:1px solid var(--kx-line);border-radius:16px;background:var(--kx-card);overflow:hidden;transition:border-color .3s,background .3s,transform .3s}
.${k} article:hover{transform:translateY(-5px);border-color:color-mix(in srgb,var(--kx-accent) 60%,transparent)}
.${k} .ic{display:grid;place-items:center;width:46px;height:46px;border-radius:12px;background:color-mix(in srgb,var(--kx-accent) 14%,transparent);color:var(--kx-accent)}
.${k} .no{margin-top:22px;font:600 .78rem/1 var(--kx-bfont);letter-spacing:.14em;color:var(--kx-accent)}
.${k} h3{margin:14px 0 10px;font:500 1.35rem/1.2 var(--kx-hfont);color:var(--kx-text);overflow-wrap:anywhere}
.${k} .ic+h3{margin-top:22px}
.${k} p{margin:0;font-size:.92rem;line-height:1.6;color:var(--kx-muted);overflow-wrap:anywhere}
.${k} .go{display:inline-flex;align-items:center;gap:8px;margin-top:18px;font-weight:600;font-size:.85rem;color:var(--kx-text);text-decoration:none}
.${k} .go span{transition:transform .25s}.${k} .go:hover span{transform:translateX(4px)}
@media (max-width:900px){.${k}{grid-template-columns:repeat(min(var(--c),2),minmax(0,1fr))}}
@media (max-width:620px){.${k}{grid-template-columns:1fr;gap:14px}.${k} article{padding:24px 22px}}
${reduced(k)}</style>`;
    },
  },

  'cta-banner': {
    name: 'Call-to-action banner with moving glow',
    use: 'A rounded banner with a soft animated light behind a heading and one button.',
    needsJs: false,
    props: '{ eyebrow?: string, heading: string (max 60), text?: string (max 160), button: { text: string (max 26), link: string } }',
    render(p, theme, k) {
      return `<div class="${k}"><div class="glow" aria-hidden="true"></div><div class="in">${p.eyebrow ? `<span class="pill"><i class="dot" aria-hidden="true"></i>${esc(p.eyebrow)}</span>` : ''}<h2>${esc(p.heading)}</h2>${p.text ? `<p>${esc(p.text)}</p>` : ''}${p.button?.text ? `<a class="btn" href="${esc(p.button.link || '/contact')}">${esc(p.button.text)}<span aria-hidden="true">→</span></a>` : ''}</div></div>
<style>.${k}{${vars(theme, 'dark')}position:relative;overflow:hidden;border-radius:28px;background:var(--kx-dark);padding:clamp(40px,7vw,88px) clamp(24px,6vw,80px);text-align:center;font-family:var(--kx-bfont)}
.${k} .glow{position:absolute;inset:-40%;background:radial-gradient(closest-side,color-mix(in srgb,var(--kx-accent) 55%,transparent),transparent 70%);filter:blur(30px);animation:${k}-g 14s ease-in-out infinite alternate;opacity:.75}
.${k} .in{position:relative;display:grid;justify-items:center;gap:18px;max-width:720px;margin:0 auto}
.${k} .pill{display:inline-flex;align-items:center;gap:10px;padding:6px 14px 6px 12px;border-radius:999px;background:color-mix(in srgb,#fff 12%,transparent);font:600 12px/1.2 var(--kx-bfont);letter-spacing:.12em;text-transform:uppercase;color:var(--kx-text)}
.${k} .dot{width:8px;height:8px;border-radius:50%;background:var(--kx-accent);animation:${k}-b 2.4s ease-in-out infinite}
.${k} h2{margin:0;font:500 clamp(2rem,4.2vw,3.4rem)/1.08 var(--kx-hfont);letter-spacing:-.02em;color:var(--kx-text);text-wrap:balance}
.${k} p{margin:0;max-width:56ch;font-size:1.08rem;line-height:1.6;color:var(--kx-muted)}
.${k} .btn{display:inline-flex;align-items:center;gap:10px;margin-top:8px;padding:16px 28px;border-radius:999px;background:var(--kx-accent);color:var(--kx-on-accent);font-weight:600;text-decoration:none;transition:gap .25s,transform .25s}
.${k} .btn:hover{gap:16px;transform:translateY(-2px)}
.${k} .btn:focus-visible{outline:2px solid var(--kx-text);outline-offset:3px}
@keyframes ${k}-g{0%{transform:translate(-18%,-10%)}100%{transform:translate(18%,12%)}}
@keyframes ${k}-b{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.75)}}
${reduced(k)}</style>`;
    },
  },

  icon: {
    name: 'Single icon',
    use: 'One line icon, e.g. at the top of a card built from a shape and a text block.',
    needsJs: false,
    props: '{ icon: icon name, size: "small"|"medium"|"large", style: "plain"|"circle", align: "left"|"center" }',
    render(p, theme, k, tone) {
      const px = { small: 22, medium: 28, large: 36 }[p.size] ?? 28;
      return `<div class="${k}"><span class="ic${p.style === 'circle' ? ' c' : ''}">${iconSvg(p.icon, px)}</span></div>
<style>.${k}{${vars(theme, tone)}display:flex;justify-content:${p.align === 'center' ? 'center' : 'flex-start'}}
.${k} .ic{display:inline-grid;place-items:center;color:var(--kx-accent)}
.${k} .ic.c{width:${px * 2}px;height:${px * 2}px;border-radius:50%;background:color-mix(in srgb,var(--kx-accent) 14%,transparent)}</style>`;
    },
  },

  compare: {
    name: 'Us-versus-them comparison',
    use: 'A two-column comparison of this business against the usual alternative, row by row. Only claims backed by the brief.',
    needsJs: false,
    props: '{ us: string (max 24), them: string (max 24), rows: [{ feature: string (max 60), us: boolean|string, them: boolean|string }] (3-8) }',
    render(p, theme, k, tone) {
      const cell = (v) => (v === true ? `<span class="yes">${iconSvg('check', 18, 2.2)}<span class="sr">Yes</span></span>` : v === false ? '<span class="no" aria-label="No">–</span>' : esc(v));
      const rows = (p.rows ?? []).slice(0, 8);
      return `<div class="${k}" role="table" aria-label="${esc(p.us)} compared with ${esc(p.them)}"><div class="row head" role="row"><span role="columnheader"></span><span role="columnheader" class="us">${esc(p.us)}</span><span role="columnheader">${esc(p.them)}</span></div>${rows.map((r) => `<div class="row" role="row"><span role="rowheader">${esc(r.feature)}</span><span role="cell" class="us">${cell(r.us)}</span><span role="cell">${cell(r.them)}</span></div>`).join('')}</div>
<style>.${k}{${vars(theme, tone)}border:1px solid var(--kx-line);border-radius:22px;overflow:hidden;font-family:var(--kx-bfont);color:var(--kx-text)}
.${k} .row{display:grid;grid-template-columns:2fr 1fr 1fr;align-items:center}
.${k} .row+.row{border-top:1px solid var(--kx-line)}
.${k} .row>span{padding:18px 20px}
.${k} .row>span:not(:first-child){text-align:center}
.${k} .head{font-weight:600;font-size:.95rem}
.${k} .us{background:color-mix(in srgb,var(--kx-accent) 9%,transparent)}
.${k} .head .us{background:var(--kx-accent);color:var(--kx-on-accent)}
.${k} .yes{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--kx-accent);color:var(--kx-on-accent)}
.${k} .no{color:var(--kx-muted);font-size:1.3rem}
.${k} .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media (max-width:560px){.${k} .row>span{padding:14px 10px;font-size:.9rem}}</style>`;
    },
  },
};

/** One component as the snippet to paste into a Squarespace Code Block. */
export function renderComponent(name, props, theme, { tone = 'light', key } = {}) {
  const comp = COMPONENTS[name];
  if (!comp) throw new Error(`Unknown component "${name}"`);
  const k = key ?? `kx-${name.replace(/[^a-z]/g, '')}-${Math.random().toString(36).slice(2, 7)}`;
  return comp.render(props ?? {}, theme, k, tone);
}

/** The catalogue as text for the design prompt (only `names` when given). */
export function catalogue(names = null) {
  return Object.entries(COMPONENTS)
    .filter(([id]) => !names || names.includes(id))
    .map(([id, c]) => `- ${id}: ${c.name}. ${c.use}${c.needsJs ? ' (uses JavaScript: needs a Squarespace plan that runs code; shows still without it)' : ''}\n  props: ${c.props}`)
    .join('\n');
}
