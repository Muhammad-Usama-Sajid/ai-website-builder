// design-file.mjs: the checks open the design WITH the client's photos (1 Dec 2026, Bloom About: the finish gate
// opened free-design-about.html bare, its photos "WhatsApp Image ... .jpeg" live in files/<id>-<name>, so the design
// had empty frames and the gate listed false "coloured box missing" / "pictures 6 vs 5" items).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { assetFile, inlinePhotos, designFileFor } from '../squarespace/design-file.mjs';

const id = `zz-test-design-file-${process.pid}`;
const C = path.join(DATA, 'clients', id);

test('a card photo named by its upload name is found and inlined; a photo next to the design is left', async (t) => {
  fs.mkdirSync(path.join(C, 'design'), { recursive: true }); fs.mkdirSync(path.join(C, 'files'), { recursive: true });
  t.after(() => fs.rmSync(C, { recursive: true, force: true })); // the test's own folder only
  fs.writeFileSync(path.join(C, 'files', 'abc123-Team Photo 1.jpeg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  fs.writeFileSync(path.join(C, 'design', 'here.png'), Buffer.from([0x89, 0x50]));
  fs.writeFileSync(path.join(C, 'job.json'), JSON.stringify({ id, attachments: [{ kind: 'file', type: 'image/jpeg', name: 'Team Photo 1.jpeg', stored: 'abc123-Team Photo 1.jpeg' }] }));
  const html = '<html><head></head><body><img src="Team Photo 1.jpeg"><img src="here.png"><img src="gone.jpg"></body></html>';
  fs.writeFileSync(path.join(C, 'design', 'free-design-about.html'), html);

  assert.equal(await assetFile(id, 'Team%20Photo%201.jpeg'), path.join(C, 'files', 'abc123-Team Photo 1.jpeg'));
  const r = await inlinePhotos(id, html);
  assert.equal(r.inlined, 1);
  assert.deepEqual(r.missing, ['gone.jpg']);
  assert.match(r.html, /src="data:image\/jpeg;base64,/);
  assert.match(r.html, /src="here.png"/);
  // the old way opened the bare design file, where the card photo is broken
  const f = await designFileFor(id, 'about');
  assert.notEqual(f, path.join(C, 'design', 'free-design-about.html'));
  assert.match(fs.readFileSync(f, 'utf8'), /<base href="..\/">.*data:image\/jpeg/s);
});

test('the finish gate, parts check and space compare use it', () => {
  const read = (f) => fs.readFileSync(path.join(DATA, '..', 'squarespace', f), 'utf8');
  assert.match(read('finish-page.mjs'), /readBuilt\(url, await designFileFor\(clientId, page\)/);
  assert.match(read('parts-check.mjs'), /const html = await designHtml\(clientId, page\)/);
  assert.match(read('space-compare.mjs'), /pathToFileURL\(await designFileFor\(clientId, page\)\)/);
});

test('parts check: a see-through design text colour is compared as SEEN (rgba white .68 on black = grey 173)', async () => {
  const { chromium } = await import('playwright-core');
  const { inventory } = await import('../squarespace/parts-check.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage();
    await p.setContent(`<section style="position:relative"><div class="section-background" style="position:absolute;inset:0;background:#000"></div>
      <p style="position:relative;color:rgba(255,255,255,.68)">Bloom Baseball was founded in 2018 by two coaches</p>
      <p style="position:relative;color:rgb(255,255,255)">A solid white text stays white</p></section>`);
    const inv = await p.evaluate(inventory);
    const [a, w] = inv.texts;
    // the old code read rgb(255,255,255) for the first text and reported a false "TEXT COLOUR" against built grey
    assert.ok(Math.abs(a.color.r - 173) <= 2 && a.color.g === a.color.r, JSON.stringify(a.color));
    assert.deepEqual([w.color.r, w.color.g, w.color.b], [255, 255, 255]);
  } finally { await b.close(); }
});

test('parts check: a button arrow drawn by the button CSS (::after) counts as a button arrow', async () => {
  const { chromium } = await import('playwright-core');
  const { inventory, styleFaults } = await import('../squarespace/parts-check.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage();
    await p.setContent(`<style>a.btn::after{content:"";display:inline-block;width:42px;height:42px;border-radius:50%;background:#fff;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E")}</style>
      <main><a class="btn" href="#">Join Bloom</a> <a href="#">Plain link</a></main>`);
    const inv = await p.evaluate(inventory);
    assert.deepEqual(inv.cssArrows.map((x) => x.ctx), ['Join Bloom']);
    // the old code counted 0 here: "BUTTON ARROWS: the design has 1, the built page 0"
    const design = { arrows: [{ ctx: 'Join Bloom', y: 0 }], texts: [] };
    const f = styleFaults(design, { arrows: [], cssArrows: inv.cssArrows, texts: [] });
    assert.ok(!f.some((x) => /BUTTON ARROWS/.test(x)), f.join(' | '));
  } finally { await b.close(); }
});

test('look check: a fully see-through block fill (rgba(...,0)) is not a box (Bloom "EST. 2018" 0px from its box)', () => {
  // the measuring code moved unchanged to quick-measure.mjs (W5, 4 Dec 2026): both files are read
  const src = ['quick.mjs', 'quick-measure.mjs'].map((f) => fs.readFileSync(path.join(DATA, '..', 'squarespace', f), 'utf8')).join('\n');
  const line = src.split('\n').find((l) => l.includes('const fillA ='));
  assert.ok(line, 'quick.mjs reads the fill alpha');
  const filled = (bg) => { const st = { backgroundColor: bg }; const fillA = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(st.backgroundColor); return st.backgroundColor !== 'transparent' && !(fillA && Number(fillA[1]) === 0); };
  assert.equal(filled('rgba(242, 103, 34, 0)'), false); // the old check: true (the text block itself became a box)
  assert.equal(filled('rgba(0, 0, 0, 0)'), false);
  assert.equal(filled('rgba(242, 103, 34, 0.5)'), true);
  assert.equal(filled('rgb(242, 103, 34)'), true);
  assert.ok(line.includes(String.raw`/rgba\([^)]*,\s*([\d.]+)\)$/`));
});

test('parts check: the dark frame BEHIND a loaded photo is not a coloured box; an empty dark box still is', async () => {
  const { chromium } = await import('playwright-core');
  const { inventory } = await import('../squarespace/parts-check.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage();
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await p.setContent(`<main><figure style="margin:0;width:400px;height:300px;background:#222"><img data-src-name="team.jpg" src="${png}" style="width:100%;height:100%;display:block"></figure>
      <div style="width:400px;height:300px;background:#222;margin-top:20px"></div></main>`);
    await p.waitForTimeout(200);
    const inv = await p.evaluate(inventory);
    assert.equal(inv.boxes.length, 1, JSON.stringify(inv.boxes)); // the old code: 2 (the photo frame too)
    assert.match(inv.pictures[0].src, /team\.jpg/);
  } finally { await b.close(); }
});

test('parts check: a text whose coloured span holds 6 words is still found (Bloom "Our responsibility ...")', async () => {
  const { compareParts } = await import('../squarespace/parts-check.mjs');
  const T = (y, text) => ({ y, text, color: { r: 0, g: 0, b: 0 }, st: { size: 30 } });
  const design = { pictures: [], icons: [], boxes: [], texts: [T(10, 'Our responsibility is to provide the environment. through their effort, preparation, commitment, and performance.')] };
  const built = { pictures: [], icons: [], boxes: [], texts: [T(10, 'Our responsibility is to provide the environment.'), T(20, 'Players determine how far they go'), T(30, 'through their effort, preparation, commitment, and performance.')] };
  assert.ok(!compareParts(design, built).some((f) => /TEXT MISSING/.test(f))); // the old code (3 words between): missing
});

test('section-finish plan measures a password preview as a visitor (both grid readers unlock)', () => {
  const read = (f) => fs.readFileSync(path.join(DATA, '..', 'squarespace', f), 'utf8');
  assert.match(read('section-finish.mjs'), /\.unlock\(t, `\$\{BASE\}\/\$\{urlId\}`\)/); // the old code read the lock screen and crashed
  assert.match(read('recipes/phone-compact.mjs'), /\.unlock\(t, url\)/);
});

test('parts check: a logo counted as a picture in the design and an icon built is not "missing" (Bloom CB monogram)', async () => {
  const { compareParts } = await import('../squarespace/parts-check.mjs');
  const P = (y) => ({ y, w: 400, h: 300, src: 'x.jpg' });
  const design = { pictures: [P(1), P(2), P(3)], icons: [], boxes: [], texts: [] };
  const built = { pictures: [P(1), P(2)], icons: [{ y: 3, w: 77, h: 78, ctx: '', sig: 'img:logo-bloom logo.png' }], boxes: [], texts: [] };
  assert.ok(!compareParts(design, built).some((f) => /^PICTURES:/.test(f))); // the old code: "the design has 3, the built page 2"
  assert.ok(compareParts(design, { ...built, icons: [] }).some((f) => /^PICTURES:/.test(f)));
});

test('section-compare and the section look picture open the design with photos and the preview as a visitor', async () => {
  const read = (f) => fs.readFileSync(path.join(DATA, '..', 'squarespace', f), 'utf8');
  assert.match(read('section-compare.mjs'), /openableDesign\(designFile\)/);
  assert.match(read('section-compare.mjs'), /\.unlock\(bt, builtUrl\)/);
  assert.match(read('section-finish.mjs'), /designHtml\(clientId, page\)/);
  const { openableDesign } = await import('../squarespace/design-file.mjs');
  assert.equal(await openableDesign('/tmp/x/other.html'), path.resolve('/tmp/x/other.html'));
});

test('parts check: a design text cut at 160 letters (half a last word) is still found (Bloom U)', async () => {
  const { compareParts } = await import('../squarespace/parts-check.mjs');
  const T = (y, text) => ({ y, text, color: { r: 0, g: 0, b: 0 }, st: { size: 30 } });
  const full = "Bloom U represents the evolution of our premier baseball program through an affiliation with , one of the region's established names in competitive travel baseball, player development.";
  const design = { pictures: [], icons: [], boxes: [], texts: [T(10, full.slice(0, 160))] };
  const built = { pictures: [], icons: [], boxes: [], texts: [T(10, 'Bloom U represents the evolution of our premier baseball program through an affiliation with'), T(20, 'Baseball U Connecticut'), T(20, full.slice(92))] };
  assert.ok(!compareParts(design, built).some((f) => /TEXT MISSING/.test(f))); // the old code: missing ("travel b")
});

test('site styles: fonts.navigation.size sets the header menu size (site-navigation-font)', async () => {
  const { planFromValues } = await import('../squarespace/site-styles-data.mjs');
  const doc = { masterFonts: [], masterSizes: [], fontMappings: [{ name: 'site-navigation-font', fontMapping: 'body-font', sizeMapping: 'normal-text-size' }] };
  const plan = planFromValues({ fonts: { navigation: { size: 0.875 } } }, { only: ['navFont'] });
  const fonts = plan.fonts ?? Object.values(plan).find((f) => typeof f === 'function');
  const out = fonts(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(out.fontMappings[0].customSizeValue, { value: 0.875, unit: 'rem' }); // the old code: no menu size at all
});

test('finish gate: a header menu that wraps onto 2 lines is an item (Bloom at 1024px)', async () => {
  const { sitePartItems } = await import('../squarespace/finish-page.mjs');
  const items = sitePartItems('<header>About</header>', { headerText: 'About', footerText: '', headerLinks: ['About'], navRows: [{ width: 1024, rows: 2 }] });
  assert.ok(items.some((i) => /menu wraps onto 2 lines at 1024px/.test(i)), items.join(' | ')); // the old gate: no item
});

test('site styles: fonts.roles sets any font role (form labels as small capitals labels)', async () => {
  const { planFromValues } = await import('../squarespace/site-styles-data.mjs');
  const doc = { masterFonts: [{ name: 'meta-font' }, { name: 'body-font' }], masterSizes: [], fontMappings: [{ name: 'form-block-title-text-font', fontMapping: 'body-font', sizeMapping: 'normal-text-size' }] };
  const plan = planFromValues({ fonts: { roles: { 'form-block-title-text-font': { font: 'meta-font', size: 0.6875 } } } }, { only: ['fontRoles'] });
  const fonts = plan.fonts ?? Object.values(plan).find((f) => typeof f === 'function');
  const out = fonts(JSON.parse(JSON.stringify(doc)));
  assert.equal(out.fontMappings[0].fontMapping, 'meta-font');
  assert.deepEqual(out.fontMappings[0].customSizeValue, { value: 0.6875, unit: 'rem' });
});

test('site styles: values.forms sets the form field style (filled boxes with a bottom line)', async () => {
  const { planFromValues } = await import('../squarespace/site-styles-data.mjs');
  const doc = { packs: [{ type: 'forms', subtypes: [{ id: 'default-form', options: [{ type: 'enum', id: 'field-style', value: 'Outline' }, { type: 'unit', id: 'field-padding-top', value: { value: 5, unit: 'px' } }] }] }] };
  const plan = planFromValues({ forms: { 'field-style': 'Solid', 'field-padding-top': 15 } }, { only: ['forms'] });
  const styles = plan.styles ?? Object.values(plan)[0];
  const out = styles(JSON.parse(JSON.stringify(doc)));
  const o = Object.fromEntries(out.packs[0].subtypes[0].options.map((x) => [x.id, x.value]));
  assert.equal(o['field-style'], 'Solid'); // the old code had no forms part
  assert.deepEqual(o['field-padding-top'], { value: 15, unit: 'px' });
});

test('parts check: a Squarespace shape block (svg.sqs-shape) counts as a coloured box', async () => {
  const { chromium } = await import('playwright-core');
  const { inventory } = await import('../squarespace/parts-check.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage();
    await p.setContent('<main><svg class="sqs-shape" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" style="fill: rgb(242, 103, 34)"/></svg></main>');
    const inv = await p.evaluate(inventory);
    assert.deepEqual(inv.boxes.map((x) => [x.color.r, x.color.g, x.color.b]), [[242, 103, 34]]); // the old code: no box
  } finally { await b.close(); }
});

test('parts check: a design text whose last word is a one-word span on the built page is found (Bloom "Alumni")', async () => {
  const { compareParts } = await import('../squarespace/parts-check.mjs');
  const T = (y, text) => ({ y, text, color: { r: 0, g: 0, b: 0 }, st: { size: 12 } });
  const design = { pictures: [], icons: [], boxes: [], texts: [T(10, 'Bloom Baseball Alumni')] };
  const built = { pictures: [], icons: [], boxes: [], texts: [T(10, 'Bloom Baseball')], flat: 'BLOOM BASEBALL ● ALUMNI' };
  assert.ok(!compareParts(design, built).some((f) => /TEXT MISSING/.test(f))); // the old code: missing
});

test('site styles: values.themeRoles sets one colour role in every theme', async () => {
  const { planFromValues } = await import('../squarespace/site-styles-data.mjs');
  const theme = (n) => ({ themeName: n, mappings: [{ variableName: 'tweak-form-block-option-color', paletteColorMapping: { colorName: 'black', alphaModifier: 1 } }] });
  const doc = { palette: [], colorThemes: [theme('white'), theme('light')] };
  const plan = planFromValues({ themeRoles: { 'tweak-form-block-option-color': { alpha: 0.62 } } }, { only: ['themeRoles'] });
  const out = plan.colors(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(out.colorThemes.map((t) => t.mappings[0].paletteColorMapping), [{ colorName: 'black', alphaModifier: 0.62 }, { colorName: 'black', alphaModifier: 0.62 }]);
});

test('site styles: a themeRoles entry with "themes" changes only those colour themes (Lumo form card)', async () => {
  const { planFromValues } = await import('../squarespace/site-styles-data.mjs');
  const theme = (n) => ({ themeName: n, mappings: [{ variableName: 'tweak-form-block-field-fill-color-on-background', paletteColorMapping: { colorName: 'darkAccent', alphaModifier: 1 } }] });
  const doc = { palette: [], colorThemes: [theme('white'), theme('bright')] };
  const plan = planFromValues({ themeRoles: { 'tweak-form-block-field-fill-color-on-background': { color: 'accent', alpha: 0.06, themes: ['bright'] } } }, { only: ['themeRoles'] });
  const out = plan.colors(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(out.colorThemes.map((t) => t.mappings[0].paletteColorMapping), [{ colorName: 'darkAccent', alphaModifier: 1 }, { colorName: 'accent', alphaModifier: 0.06 }]); // the old code changed white too
});

test('section-finish: the phone compaction never makes a section shorter than the design (Bloom PD photo band)', async () => {
  const { designHeightOf, phoneNotShorter } = await import('../squarespace/recipes/phone-compact.mjs');
  assert.equal(designHeightOf('section compare at 390px: design height 560 | built 639 (79) <<'), 560);
  const grid = { rows: 17, base: 24, gap: 11 };
  assert.deepEqual(phoneNotShorter({ rows: 8, places: { a: [1, 2] } }, grid, 560), { rows: 17, places: {} }); // the old code: 8 rows
  assert.equal(phoneNotShorter({ rows: 16, places: {} }, grid, 560).rows, 16); // 16 x 35 = 560: allowed
  const src = fs.readFileSync(path.join(DATA, '..', 'squarespace', 'section-finish.mjs'), 'utf8');
  assert.match(src, /phoneNotShorter\(r0, s390\.grid, designHeightOf\(c390\), builtHeightOf\(c390\)\)/);
  const { builtHeightOf } = await import('../squarespace/recipes/phone-compact.mjs');
  assert.equal(builtHeightOf('design height 671 | built 758 (87) <<'), 758);
  assert.equal(phoneNotShorter({ rows: 18, places: {} }, { rows: 19, base: 24, gap: 11 }, 671, 758).rows, 18); // 723 >= 671: allowed
});

test('quick.mjs faces checks 1920px too (the finish gate does)', () => {
  const src = fs.readFileSync(path.join(DATA, '..', 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(src, /opt\('--widths'\) \? widthsOf\(\) : \[1920, 1440, 1280, 1024, 390, 375, 360\]/); // the old faces stopped at 1440; faces keep every width (15 Dec: the look check went to 1440, 1000, 390)
});
