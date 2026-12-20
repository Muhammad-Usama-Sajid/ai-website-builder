import { hexToHsl } from './checks.js';
import { flatten } from './template.js';
import { esc } from './util.js';

const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:#f4f5f7;color:#1c1d20;font:400 14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:980px;margin:0 auto;padding:28px 20px 80px}
h1{font-size:22px;margin:0 0 4px}
h2{font-size:17px;margin:36px 0 12px;padding-top:20px;border-top:1px solid #d9dbe0}
h3{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#5b5f66;margin:22px 0 8px}
p{margin:0 0 10px}
.sub{color:#5b5f66}
.steps{background:#fff;border:1px solid #d9dbe0;border-radius:8px;padding:14px 18px 14px 34px;margin:16px 0}
.steps li{margin:4px 0}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #d9dbe0;border-radius:8px;overflow:hidden}
td{padding:9px 12px;border-top:1px solid #eceef1;vertical-align:top}
tr:first-child td{border-top:0}
td.tok{width:34%;font:500 12px/1.5 ui-monospace,Consolas,monospace;color:#5b5f66;word-break:break-all}
td.val{white-space:pre-wrap}
td.act{width:74px;text-align:right}
button{font:500 12px/1 system-ui,sans-serif;background:#1c1d20;color:#fff;border:0;border-radius:6px;padding:7px 10px;cursor:pointer}
button.done{background:#1b6e3c}
button:focus-visible{outline:2px solid #2f6fed;outline-offset:2px}
.kind{display:inline-block;font-size:11px;color:#5b5f66;background:#eceef1;border-radius:4px;padding:1px 6px;margin-left:6px}
.sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.sw div{background:#fff;border:1px solid #d9dbe0;border-radius:8px;padding:10px;display:grid;grid-template-columns:28px 1fr;gap:2px 10px;align-items:center}
.sw i{grid-row:span 2;width:28px;height:28px;border-radius:50%;border:1px solid #d0d3d8}
.sw code{font:500 12px/1.2 ui-monospace,Consolas,monospace;color:#5b5f66}
pre{background:#16181c;color:#e8eaed;border-radius:8px;padding:14px;overflow:auto;font:400 12.5px/1.55 ui-monospace,Consolas,monospace;margin:0 0 8px}
.warn{background:#fff7e6;border:1px solid #f0d28a;border-radius:8px;padding:10px 12px;margin:10px 0}
@media (max-width:640px){td.tok{width:38%}td.act{width:60px}}
`;

const SCRIPT = `
document.addEventListener('click', function (event) {
  var button = event.target.closest('button[data-copy]');
  if (!button) return;
  var source = document.getElementById(button.dataset.copy);
  navigator.clipboard.writeText(source.textContent).then(function () {
    button.textContent = 'Copied';
    button.classList.add('done');
  });
});
`;

const KIND_LABEL = {
  'button-text': 'button text',
  'button-link': 'button link',
  'image-keywords': 'image search',
  'image-alt': 'image alt text',
};

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${STYLE}</style></head><body><div class="wrap">${body}</div><script>${SCRIPT}</script></body></html>`;
}

let copyId = 0;
function row(token, value, kind) {
  const id = `c${copyId++}`;
  const label = KIND_LABEL[kind] ? `<span class="kind">${KIND_LABEL[kind]}</span>` : '';
  return `<tr><td class="tok">{{${esc(token)}}}${label}</td><td class="val" id="${id}">${esc(value)}</td><td class="act"><button type="button" data-copy="${id}">Copy</button></td></tr>`;
}

function groupBySection(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.pageTitle} / ${r.sectionLabel}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return groups;
}

/** CSS that recolours a Squarespace 7.1 site through its palette variables. */
export function squarespaceCss(brand) {
  const p = brand.palette;
  return `/* Brand palette. Squarespace 7.1 builds every section theme from these five. */
:root {
  --white-hsl: ${hexToHsl(p.background)};
  --lightAccent-hsl: ${hexToHsl(p.surface)};
  --accent-hsl: ${hexToHsl(p.accent)};
  --darkAccent-hsl: ${hexToHsl(p.dark)};
  --black-hsl: ${hexToHsl(p.text)};
}`;
}

/** Everything needed to fill the duplicated template by hand, in page order. */
export function renderSheet(tpl, spec) {
  copyId = 0;
  const p = spec.brand.palette;
  const palette = [
    ['White (lightest)', p.background],
    ['Light accent', p.surface],
    ['Accent', p.accent],
    ['Dark accent', p.dark],
    ['Black (darkest)', p.text],
  ];
  const rows = flatten(tpl, spec.pages);
  const sections = [...groupBySection(rows)]
    .map(([title, list]) => `<h3>${esc(title)}</h3><table>${list.map((r) => row(r.token, r.value, r.kind)).join('')}</table>`)
    .join('');
  const business = Object.entries(spec.business)
    .filter(([, value]) => value)
    .map(([key, value]) => row(`business.${key}`, value))
    .join('');
  const seo = tpl.pages
    .map((pg) => row(`seo.${pg.id}.title`, spec.seo[pg.id].title) + row(`seo.${pg.id}.description`, spec.seo[pg.id].description))
    .join('');
  const testimonials = (spec.testimonials ?? [])
    .map((t, i) => row(`testimonials.${i + 1}.quote`, t.quote) + (t.name ? row(`testimonials.${i + 1}.name`, t.name) : ''))
    .join('');
  const high = spec.warnings.filter((w) => w.level === 'high');

  return page(`Build sheet: ${spec.business.name}`, `
    <h1>Build sheet: ${esc(spec.business.name)}</h1>
    <p class="sub">Every value for the "${esc(tpl.name)}" template, in page order. Each token marks the matching spot in the master template.</p>
    ${high.length ? `<div class="warn"><strong>${high.length} item${high.length === 1 ? '' : 's'} to confirm with the client before publishing:</strong><br>${high.map((w) => `${esc(w.where)}: ${esc(w.message)}`).join('<br>')}</div>` : ''}
    <ol class="steps">
      <li>In Squarespace, duplicate the "${esc(tpl.name)}" master template site.</li>
      <li>Site Styles &gt; Colors: enter the five palette colours below.</li>
      <li>Site Styles &gt; Fonts: set headings to ${esc(spec.brand.fonts.heading)} and paragraphs to ${esc(spec.brand.fonts.body)}.</li>
      <li>On each page, replace every <code>{{token}}</code> with the value next to it here.</li>
      <li>Add images using the image search phrases, then set the page SEO titles and descriptions.</li>
    </ol>

    <h2>Brand</h2>
    <h3>Palette (Site Styles &gt; Colors)</h3>
    <div class="sw">${palette.map(([role, hex]) => `<div><i style="background:${esc(hex)}"></i><span>${role}</span><code>${esc(hex)}</code></div>`).join('')}</div>
    <p class="sub" style="margin-top:10px">Also used in the preview: secondary text ${esc(p.muted)}, button text ${esc(p.accent_contrast)}.</p>
    <h3>Fonts</h3>
    <p>Headings: <strong>${esc(spec.brand.fonts.heading)}</strong>. Body: <strong>${esc(spec.brand.fonts.body)}</strong>.</p>
    <h3>Optional: palette as Custom CSS</h3>
    <p class="sub">An alternative to typing the palette into Site Styles. Not yet checked against your template, so try it on the duplicate first.</p>
    <pre id="css">${esc(squarespaceCss(spec.brand))}</pre>
    <button type="button" data-copy="css">Copy CSS</button>

    <h2>Page content</h2>
    ${sections}

    <h2>Business details and footer</h2>
    <table>${business}${row('brand.tagline', spec.brand.tagline)}</table>
    ${testimonials ? `<h3>Testimonials (from the client)</h3><table>${testimonials}</table>` : ''}

    <h2>SEO (page settings)</h2>
    <table>${seo}</table>
  `);
}

/** The list of tokens to place when building the master template in Squarespace. */
export function renderTemplateGuide(tpl) {
  copyId = 0;
  const sections = [...groupBySection(flatten(tpl))]
    .map(([title, list]) => `<h3>${esc(title)}</h3><table>${list.map((r) => row(r.token, `{{${r.token}}}`, r.kind)).join('')}</table>`)
    .join('');
  return page(`Template guide: ${tpl.name}`, `
    <h1>Template guide: ${esc(tpl.name)}</h1>
    <p class="sub">${esc(tpl.description)} Build this once in Squarespace as your master template.</p>
    <ol class="steps">
      <li>Create a new Squarespace 7.1 site and add four pages: ${tpl.pages.map((pg) => `${esc(pg.title)} (${esc(pg.path)})`).join(', ')}.</li>
      <li>Lay out each section listed below with the design you want every client site to start from.</li>
      <li>Wherever text will change per client, type the token shown (use Copy). One token per text block or line.</li>
      <li>Lists show the largest number of items the template can hold. Build all of them; unused ones get deleted per client.</li>
      <li>For buttons, put the <em>button text</em> token as the label. For images, use any placeholder photo.</li>
    </ol>
    ${sections}
  `);
}
