// KNOWLEDGE MUST BE USED (owner, Phase 2 point 16b b + c, 10 Dec 2026): every row of the playbook register
// (knowledge/NATIVE-PLAYBOOK.md ```playbook) marked "writes" is one of three:
//   STARTER_CASES     a small test design that the starter (design-grid-match.mjs designSections, the same code as
//                     grid-design.mjs start --from-design) turns into that native setting (test/knowledge-coverage.test.js)
//   NOT_A_STARTER_ROW a setting that does not come from a design element (every section the same, the site kit, the
//                     site end), with the reason
//   STARTER_NOT_YET   a native setting the builder CAN write but the starter does not make from a design yet: the list
//                     the owner asked for (point c), printed by this script. A row moves to STARTER_CASES with its test.
// A NEW "writes" row in none of the three fails the tidy test.
//   node scripts/knowledge-coverage.mjs           the rows the starter does not use yet (point c)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The playbook register rows: [{ id, field, tokens, status }] (pure on the text). */
export function playbookRows(text = fs.readFileSync(path.join(ROOT, 'knowledge', 'NATIVE-PLAYBOOK.md'), 'utf8')) {
  return (/```playbook\s*\n([\s\S]*?)```/.exec(text)?.[1] ?? '').split(/\r?\n/).filter((l) => l.includes('|'))
    .map((l) => l.split('|').map((c) => c.trim())).map(([id, field, tokens, status]) => ({ id, field, tokens, status }));
}
/** The ids marked "writes" (each once). */
export const writesRows = (text) => [...new Set(playbookRows(text).filter((r) => /^writes\b/.test(r.status)).map((r) => r.id))];

const PHOTO = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22300%22%3E%3Crect width=%22400%22 height=%22300%22 fill=%22%23789%22/%3E%3C/svg%3E';
const all = (r) => r.sections.flatMap((s) => s.blocks);
const one = (r, f) => all(r).find(f);
/** Each case: rows it proves, a small design (the body of one page), what the starter must make (null = ok, else why). */
export const STARTER_CASES = [
  // A VIDEO PLACE (owner 14 Dec 2026: "videos on the website are never playable"): a box with a play mark = a real player
  { rows: ['block-type.embed'],
    body: '<section><div class="vid" style="background:#223;width:300px;height:520px;border-radius:12px;padding:20px"><img class="play" alt="" src="' + PHOTO + '" style="width:48px;height:48px"><p>TikTok 1</p><a href="https://www.tiktok.com/@someone/video/7675839655354338582">@someone</a></div></section>',
    expect: (r) => { const e = one(r, (b) => b.type === 'embed'); return !e ? 'no Embed block (the TikTok card became a flat picture)' : !/7675839655354338582/.test(e.url) ? `link ${e.url}` : all(r).some((b) => b.type === 'image' || (b.type === 'text' && /TikTok 1/.test(b.words ?? ''))) ? 'the card parts are drawn too' : null; } },
  { rows: ['block-type.video'],
    body: '<section><div data-video="https://youtu.be/dQw4w9WgXcQ" style="background:#000;width:640px;height:360px;color:#fff"><span>▶</span></div></section>',
    expect: (r) => { const v = one(r, (b) => b.type === 'video'); return !v ? 'no Video block (a video frame became a shape)' : !/dQw4w9WgXcQ/.test(v.url) ? `link ${v.url}` : null; } },
  { rows: ['block-type.text', 'text.formats', 'text.scale-text', 'text.colour', 'text.links-marks', 'section.theme', 'section.anchor-link', 'section.row-count'],
    body: '<section id="about" style="background:#41594A;color:#fff"><h2>Big <em>title</em></h2><p>Some <strong>words</strong> and <a href="/x">a link</a></p></section>',
    expect: (r) => { const h = one(r, (b) => b.type === 'text' && b.style === 'h2'); const p = one(r, (b) => b.type === 'text' && /href="\/x"/.test(b.words ?? ''));
      return !h ? 'no h2 text' : !h.scale ? 'no Scale on the heading' : !/<em>/.test(h.words) ? 'the italic word lost' : !p ? 'the linked words lost' : p.color !== 'paper' ? `colour ${p.color}` : r.sections[0].theme !== 'dark' ? `theme ${r.sections[0].theme}` : r.sections[0].anchor !== 'about' ? 'no anchor' : !r.sections[0].rows?.d ? 'no rows' : null; } },
  { rows: ['text.lists', 'text.align'],
    body: '<section><ul><li>one</li><li>two</li></ul><p style="text-align:center">centred words here</p></section>',
    expect: (r) => (!one(r, (b) => b.type === 'text' && b.items?.length === 2) ? 'no native list' : !one(r, (b) => b.type === 'text' && b.align === 'center') ? 'no centre align' : null) },
  { rows: ['block-type.button', 'button.type', 'button.link'],
    body: '<section><a href="/book" style="background:#9C3D5E;color:#fff;padding:14px 28px;border-radius:30px;display:inline-block">Book now</a> <p><a href="/more" style="text-decoration:underline">Read more</a></p></section>',
    expect: (r) => { const p = one(r, (b) => b.type === 'button' && b.href === '/book'); const t = one(r, (b) => b.type === 'button' && b.href === '/more');
      return !p ? 'no button with its link' : p.style !== 'primary' ? `style ${p.style}` : t?.style !== 'tertiary' ? 'the underlined link is no Tertiary button' : null; } },
  { rows: ['button.fit-fill'],
    body: '<section><a href="/x" style="display:block;width:1000px;text-align:center;background:#41594A;color:#fff;padding:14px">Wide button</a></section>',
    expect: (r) => (one(r, (b) => b.type === 'button')?.fill ? null : 'the wide button is not Fill') },
  { rows: ['block-type.image', 'image.corner-radius', 'block.layers.order'],
    body: '<section><img src="PHOTO" style="width:400px;height:300px;border-radius:24px;object-fit:cover"></section>',
    expect: (r) => { const i = one(r, (b) => b.type === 'image'); return !i ? 'no image' : i.radius !== 24 ? `radius ${i.radius}` : i.z !== 20 ? `layer ${i.z}` : null; } },
  { rows: ['image.shape-mask'],
    body: '<section><img src="PHOTO" style="width:300px;height:300px;border-radius:50%;object-fit:cover"></section>',
    expect: (r) => (one(r, (b) => b.type === 'image')?.mask === 'circle' ? null : 'no circle mask') },
  { rows: ['block-type.line'],
    body: '<section><p>above</p><hr style="border:0;border-top:1px solid #ccc;width:400px"><p>below</p></section>',
    expect: (r) => (one(r, (b) => b.type === 'line') ? null : 'no line block') },
  { rows: ['block-type.shape', 'shape.colour', 'shape.corner-radius', 'shape.stroke'],
    body: '<section><div style="width:300px;height:120px;background:#FAF5EE;border:1px solid #9C3D5E;border-radius:16px"></div></section>',
    expect: (r) => { const s = one(r, (b) => b.type === 'shape'); return !s ? 'no shape' : s.fill !== 'cream' ? `fill ${s.fill}` : s.radius !== 16 ? `radius ${s.radius}` : s.stroke?.color !== 'rose' ? 'no stroke' : null; } },
  { rows: ['shape.type', 'shape.stretch'],
    body: '<section><div style="width:80px;height:80px;border-radius:50%;background:#9C3D5E"></div></section>',
    expect: (r) => { const s = one(r, (b) => b.type === 'shape'); return s?.outline !== 'circle' ? 'no circle outline' : s.stretch !== false ? 'Stretch not OFF' : null; } },
  { rows: ['block.design.scale', 'block.design.offset'],
    body: '<section><div style="width:2px;height:200px;background:#9C3D5E"></div></section>',
    expect: (r) => { const s = one(r, (b) => b.type === 'shape'); return !s?.design?.scale ? 'the thin upright line has no Scale' : !s.design.offset ? 'no offset' : null; } },
  { rows: ['section.background-image', 'section.overlay-opacity'],
    body: '<section><img src="PHOTO" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"><div style="position:absolute;inset:0;background:rgba(0,0,0,.4)"></div><h2 style="position:relative;color:#fff">Over a photo</h2></section>',
    expect: (r) => { const bg = r.sections[0].background; return !bg?.img ? 'no section background picture' : bg.overlay !== 40 ? `overlay ${bg.overlay}` : null; } },
  { rows: ['block-type.accordion'],
    body: '<section><details><summary>Question one</summary><p>Answer one</p></details><details><summary>Question two</summary><p>Answer two</p></details></section>',
    expect: (r) => (one(r, (b) => b.type === 'accordion')?.items?.length === 2 ? null : 'no native accordion') },
  { rows: ['block-type.scheduling'],
    body: `<section><h2>Pick a time</h2><div style="width:420px;display:grid;grid-template-columns:repeat(7,1fr)">${Array.from({ length: 30 }, (_, i) => `<span>${i + 1}</span>`).join('')}</div></section>`,
    expect: (r) => (all(r).filter((b) => b.type === 'scheduling').length === 1 && !all(r).some((b) => b.type === 'code') ? null : 'no single Scheduling block') },
  { rows: ['block-type.form'], site: { forms: { contact: { about: 'the contact form (2 fields)' } } },
    body: '<section><form data-form="contact"><input name="n"><input name="e"><button type="submit" style="background:#41594A;color:#fff;padding:12px">Send</button></form></section>',
    expect: (r) => (one(r, (b) => b.type === 'form') ? null : `no native form (${all(r).map((b) => b.type).join(', ')})`) },
  { rows: ['block-type.code'],
    body: '<section><div data-code="seal-arc" style="width:200px;height:200px"><svg width="200" height="200"><path id="c" d="M20,100 a80,80 0 1,1 160,0"/><text><textPath href="#c">curved words</textPath></text></svg></div></section>',
    expect: (r) => (one(r, (b) => b.type === 'code') ? null : `no code block (${all(r).map((b) => b.type).join(', ')})`) },
];

/** Rows marked "writes" that no design element decides (the same for every section, the site kit or the site end). */
export const NOT_A_STARTER_ROW = {
  'section.fill-screen': 'every section: custom height 0 (the grid gives the height)',
  'section.height': 'every section: custom height',
  'section.vertical-alignment': 'every section: middle',
  'section.content-width': 'every section: wide',
  'section.animation': 'every section: none',
  'video.settings': 'fixed for every video (caption hidden, no overlay)',
  'line.colour': "the colour theme's line colour (the site kit)",
  'image.focal-point': 'site.json images (the picture, not the design)',
  'site-style.palette': 'the site kit', 'site-style.colour-themes': 'the site kit', 'site-style.fonts': 'the site kit', 'site-style.buttons': 'the site kit',
  'header.settings': 'the header plan (site end)', 'header.logo-height': 'the site kit (header)', 'footer.sections': 'the footer plan (site end)',
};

/** THE LIST (point c): rows the builder writes but the starter does not make from a design yet (frozen; a row leaves
 *  this list only with a STARTER_CASES test). The reason says what the starter does today. */
export const STARTER_NOT_YET = {
  'section.gap': 'the grid gap stays the site default',
  'section.divider': 'a wave / slant edge in a design is not measured',
  'section.auto-layouts': 'cards side by side become separate blocks, not a native list section',
  'block.toolbar.align-vertically': 'no vertical align is set',
  'image.fit-fill': 'a contained (whole) picture is drawn as fill',
  'image.overlay': 'a tint over a picture block is not measured',
  'image.link-lightbox': "a linked picture loses its link (the link check now names it: BASIC LINK LOST)",
  'image.alt-text': 'the design alt text is not taken',
  'shape.drop-shadow': 'a card shadow is not measured into the list',
  'block.design.blur': 'a soft glow is drawn without its blur',
  'block.design.opacity': 'a faded text / part keeps full opacity',
  'block.design.background': 'a text with its own background is drawn as text + shape',
  'block.design.stroke': 'a frame on a text / button is not measured',
  'block.design.blend-mode': 'not measured',
  'block.design.rotate': 'a turned part is not measured',
  'block.design.skew': 'not measured',
  'block.design.anchor': 'not measured',
  'block.layers.hide-on-phone': 'a part missing at 390 is not set to hide (the phone place comes from the phone design)',
  'block.layers.hide-on-desktop': 'a phone-only part is not set to hide on desktop',
  'block.mobile-design': 'no phone Design values are made',
  'block.toolbar.pin': 'not measured',
  'block.lock': 'not measured',
  'button.alignment': 'a button is placed by its cells, no alignment set',
  'line.rotate-90': 'an upright line is a thin shape with Scale (owner rule), not a turned line',
  'line.opacity': 'not measured',
  'accordion.design': 'the title style only when the question font is measured',
  'block-type.map': 'a map frame becomes an empty framed shape',
  'block-type.scrolling': 'a moving word band is not measured',
  'block-type.search-field': 'a search box is not measured',
};

/** Every "writes" row in exactly one of the three lists -> fault texts (pure). */
export function coverageFaults(text) {
  const out = []; const ids = writesRows(text);
  const cased = new Set(STARTER_CASES.flatMap((c) => c.rows));
  for (const id of ids) {
    const n = [cased.has(id), id in NOT_A_STARTER_ROW, id in STARTER_NOT_YET].filter(Boolean).length;
    if (n === 0) out.push(`${id}: a "writes" row with no starter test design (STARTER_CASES), no reason it is no design element (NOT_A_STARTER_ROW) and not on the not-yet list (STARTER_NOT_YET)`);
    if (n > 1) out.push(`${id}: on more than one list`);
  }
  for (const id of [...cased, ...Object.keys(NOT_A_STARTER_ROW), ...Object.keys(STARTER_NOT_YET)]) if (!ids.includes(id)) out.push(`${id}: not a "writes" row of the playbook`);
  return out;
}

/** The page of one case (its body inside the neutral test page). */
export const casePage = (body) => `<!doctype html><html><head><style>body{margin:0;font:17px Arial}section{position:relative;padding:60px 140px;width:1160px}</style></head><body>${body.replaceAll('PHOTO', PHOTO)}</body></html>`;
/** A neutral site (no client data). */
export function caseSite(extra = {}) {
  const s = { colours: { palette: { paper: '#FFFDF9', cream: '#FAF5EE', rose: '#9C3D5E', forest: '#41594A', ink: '#2B2622' }, themes: { white: { background: 'paper', heading: 'ink', body: 'ink' }, dark: { background: 'forest', heading: 'paper', body: 'cream' } } }, images: {}, look: { css: [], code: {} }, units: {}, ...extra };
  Object.defineProperty(s, '__slots', { value: { white: '#FFFDF9', lightAccent: '#FAF5EE', accent: '#9C3D5E', darkAccent: '#41594A', black: '#2B2622' }, enumerable: false });
  return s;
}
export const CASE_GEO = { lines: [0, 140, 189, 238, 287, 336, 385, 434, 483, 532, 581, 630, 679, 728, 777, 826, 875, 924, 973, 1022, 1071, 1120, 1169, 1218, 1267, 1300], colGap: 11, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };
export const CASE_STYLES = { h2: { family: 'Georgia', size: 40, weight: 400 }, h3: { family: 'Georgia', size: 26, weight: 400 }, p1: { family: 'Arial', size: 19, weight: 400 }, p2: { family: 'Arial', size: 17, weight: 400 }, p3: { family: 'Arial', size: 14, weight: 400 } };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const f = coverageFaults();
  console.log(`playbook rows marked "writes": ${writesRows().length}; starter test designs: ${new Set(STARTER_CASES.flatMap((c) => c.rows)).size}; not a design element: ${Object.keys(NOT_A_STARTER_ROW).length}`);
  console.log(`\nTHE STARTER DOES NOT USE YET (${Object.keys(STARTER_NOT_YET).length} rows; the builder can write them):`);
  for (const [id, why] of Object.entries(STARTER_NOT_YET)) console.log(`- ${id}: ${why}`);
  if (f.length) { console.log(`\nFAULTS:\n${f.map((x) => `- ${x}`).join('\n')}`); process.exit(1); }
}
