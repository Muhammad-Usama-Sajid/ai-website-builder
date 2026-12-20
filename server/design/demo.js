// A live page showing every code-block component with sample content, in two themes.
import { COMPONENTS, renderComponent } from './components.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const DEMO_THEMES = {
  joinery: {
    label: 'Calm and crafted (green and oak)',
    palette: { background: '#F6F2EA', surface: '#EBE5D8', text: '#1F2A24', muted: '#5A645D', accent: '#2F5A43', accent_contrast: '#FAF7F0', dark: '#17261E' },
    fonts: { heading: 'Fraunces', body: 'Inter' },
  },
  studio: {
    label: 'Bold and modern (ink and coral)',
    palette: { background: '#FBFAF8', surface: '#F1EEE9', text: '#14131A', muted: '#55535E', accent: '#E8553E', accent_contrast: '#FFFFFF', dark: '#14131A' },
    fonts: { heading: 'Space Grotesk', body: 'DM Sans' },
  },
};

/** Sample content per component, with the section tone it sits on. */
const SAMPLES = [
  ['section-title', 'light', { eyebrow: 'Now booking for spring', heading: 'Fitted furniture for rooms where nothing is square', highlight: 'nothing is square', subheading: 'Measured on site, built in our own workshop, fitted and hand-painted in your home.', align: 'center' }],
  ['eyebrow', 'light', { text: 'Free home visit', align: 'left', variant: 'soft', dot: true }],
  ['icon-row', 'light', {
    variant: 'plain', align: 'center', items: [
      { icon: 'ruler', label: 'Measured on site' }, { icon: 'hammer', label: 'Built in-house' }, { icon: 'brush', label: 'Hand-painted' }, { icon: 'home', label: 'Period homes' }, { icon: 'shield', label: '5-year guarantee' },
      { icon: 'truck', label: 'We deliver' }, { icon: 'users', label: 'Small team' }, { icon: 'leaf', label: 'Low-waste' }, { icon: 'clock', label: 'On time' }, { icon: 'chat', label: 'Honest quotes' },
    ],
  }],
  ['stats', 'dark', { variant: 'divided', items: [{ value: 2014, plain: true, label: 'Building since' }, { value: 3, label: 'Joiners in the workshop' }, { value: 5, suffix: '-year', label: 'Workmanship guarantee' }, { value: 100, suffix: '%', label: 'Made in our own workshop' }] }],
  ['marquee', 'light', { items: ['Fitted wardrobes', 'Alcove cabinets', 'Home offices', 'Under-stairs storage', 'Hand-painted finish', 'Bristol and Bath'], separator: 'star', size: 'large', speed: 40 }],
  ['steps', 'light', { items: [{ title: 'Free home visit', text: 'We look at the space and talk through what you need. No charge.' }, { title: 'Measure and draw', text: 'We measure carefully, allowing for walls that lean, and draw the design.' }, { title: 'Build in the workshop', text: 'Your furniture is made by our own joiners in Bedminster.' }, { title: 'Fit and hand-paint', text: 'We fit it and paint it on site, so it meets the walls cleanly.' }] }],
  ['feature-cards', 'surface', { columns: 3, items: [{ icon: 'ruler', title: 'Built to the real room', text: 'Every piece is drawn for one space, around chimney breasts and sloping ceilings.' }, { icon: 'hammer', title: 'Made by our own joiners', text: 'Nothing is outsourced. The people who measure are the people who build.' }, { icon: 'shield', title: 'Guaranteed for five years', text: 'Everything we build and fit carries a 5-year workmanship guarantee.' }] }],
  ['icon-row', 'light', { variant: 'chips', align: 'center', items: [{ icon: 'pin', label: 'Bristol' }, { icon: 'pin', label: 'Bath' }, { icon: 'calendar', label: 'Mon to Fri, 8 to 5' }, { icon: 'phone', label: '0117 496 0123' }] }],
  ['icon', 'surface', { icon: 'ruler', size: 'medium', style: 'circle', align: 'left' }],
  ['compare', 'light', { us: 'Harlow & Reed', them: 'Flat-pack', rows: [{ feature: 'Made for your exact room', us: true, them: false }, { feature: 'Fits walls that are not square', us: true, them: false }, { feature: 'Fitted and hand-painted for you', us: true, them: false }, { feature: 'Price', us: 'Higher, quoted at the visit', them: 'Lower' }] }],
  ['cta-banner', 'light', { eyebrow: 'Free home visit', heading: 'Show us the room that will not fit', text: 'Tell us about the space. We will visit, measure and talk it through with you at no charge.', button: { text: 'Book a visit', link: '/contact' } }],
];

export function renderComponentsDemo(themeId = 'joinery') {
  const theme = DEMO_THEMES[themeId] ?? DEMO_THEMES.joinery;
  const p = theme.palette;
  const fontsUrl = `https://fonts.googleapis.com/css2?family=${theme.fonts.heading.replace(/ /g, '+')}:wght@400;500;600&family=${theme.fonts.body.replace(/ /g, '+')}:wght@400;500;600&display=swap`;
  const blocks = SAMPLES.map(([name, tone, props], i) => {
    const snippet = renderComponent(name, props, theme, { tone, key: `kx-demo${i}` });
    const bg = { light: p.background, surface: p.surface, dark: p.dark }[tone];
    return `<section class="demo" style="background:${bg}">
      <div class="label"><strong>${esc(COMPONENTS[name].name)}</strong><span>${esc(name)} · ${(snippet.length / 1024).toFixed(1)} KB${COMPONENTS[name].needsJs ? ' · uses JavaScript' : ''}</span>
        <button type="button" data-copy="code-${i}">Copy code</button></div>
      <div class="frame">${snippet}</div>
      <textarea id="code-${i}" hidden>${esc(snippet)}</textarea>
    </section>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Code-block components</title>
<link rel="stylesheet" href="${fontsUrl}">
<style>
*{box-sizing:border-box}body{margin:0;background:${p.background};font-family:"${theme.fonts.body}",system-ui,sans-serif}
.bar{position:sticky;top:0;z-index:10;display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:10px 16px;background:#16181c;color:#e8eaed;font:500 13px/1.3 system-ui,sans-serif}
.bar a{color:#e8eaed;padding:6px 10px;border-radius:6px;text-decoration:none;background:#2a2d33}.bar a.on{background:#2dd4bf;color:#062a26}
.demo{padding:clamp(48px,7vw,96px) clamp(16px,5vw,72px)}
.label{display:flex;flex-wrap:wrap;align-items:center;gap:10px;max-width:1180px;margin:0 auto 28px;font:13px/1.3 system-ui,sans-serif;color:#5b5f66}
.demo[style*="${p.dark}"] .label{color:#a9b0ba}
.label strong{color:inherit;font-weight:600}
.label button{margin-left:auto;font:600 12px/1 system-ui,sans-serif;border:0;border-radius:6px;padding:8px 10px;background:#16181c;color:#fff;cursor:pointer}
.frame{max-width:1180px;margin:0 auto}
</style></head><body>
<nav class="bar"><strong>Code-block components</strong><span>Theme:</span>${Object.entries(DEMO_THEMES).map(([id, t]) => `<a href="?theme=${id}" class="${id === themeId ? 'on' : ''}">${esc(t.label)}</a>`).join('')}
<span style="margin-left:auto">Each block pastes into a Squarespace Code Block as is.</span></nav>
${blocks}
<script>document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;navigator.clipboard.writeText(document.getElementById(b.dataset.copy).value).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy code'},1500)})})</script>
</body></html>`;
}
