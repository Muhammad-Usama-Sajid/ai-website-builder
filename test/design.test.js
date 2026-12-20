// Design engine: plan schema, free checks, safe fixes, mockup HTML and the design prompt.
// Uses the hand-made sample plan; no Claude calls and no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { autoFix, checkPlan, contrastProblems, factText } from '../server/design/checks.js';
import { designPrompt } from '../server/design/compose.js';
import { COMPONENTS } from '../server/design/components.js';
import { rowsFor, spanWidth, textHeight } from '../server/design/grid.js';
import { renderMockup } from '../server/design/mockup.js';
import { planSchema } from '../server/design/plan-schema.js';
import { componentStyle, contrast, prepareForBuild, sectionColours } from '../server/design/themes.js';
import { galleryDetailFaults } from '../squarespace/visual-faults.js';

test('gallery visual review rejects a pill that is merely present on its photo', () => {
  const expected = { width: 1919, inset: 18 };
  const pill = { text: '01 MELBOURNE POOLSIDE', lines: 1, left: 14, bottom: 17, inside: true, singleBackground: true };
  const valid = { width: 1919, goldLine: true, darkRuleVisible: false, pills: [pill] };
  assert.deepEqual(galleryDetailFaults(valid, expected), []);
  const before = { ...valid, goldLine: false, darkRuleVisible: true, pills: [{ ...pill, text: '01 Melbourne poolside', left: 304, singleBackground: false }] };
  const faults = galleryDetailFaults(before, expected);
  assert.equal(faults.length, 4);
  assert.ok(faults.some(fault => fault.includes('304/17px')));
  assert.ok(faults.some(fault => fault.includes('uppercase')));
  assert.ok(faults.some(fault => fault.includes('gold accent')));
  assert.ok(faults.some(fault => fault.includes('one visible pill')));
});

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = JSON.parse(fs.readFileSync(path.join(here, '..', 'server', 'design', 'sample-plan.json'), 'utf8'));
const BRIEF = JSON.parse(fs.readFileSync(path.join(here, 'sample-brief.json'), 'utf8')).brief;
const facts = factText(BRIEF);
const sample = () => JSON.parse(JSON.stringify(SAMPLE));
const has = (list, re) => list.some((x) => re.test(`${x.where} ${x.message}`));

test('plan schema is strict: every object closes its keys and lists them all as required', () => {
  const visit = (s, where) => {
    if (!s || typeof s !== 'object') return;
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false, `${where} must not allow extra keys`);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort(), `${where} must require all keys`);
    }
    for (const bad of ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems']) assert.ok(!(bad in s), `${where} uses ${bad}`);
    for (const [k, v] of Object.entries(s)) if (v && typeof v === 'object') visit(v, `${where}.${k}`);
  };
  visit(planSchema, 'plan');
  const variants = planSchema.properties.pages.items.properties.sections.items.properties.blocks.items.anyOf;
  const named = variants.map((v) => v.properties.component?.const).filter(Boolean);
  for (const name of Object.keys(COMPONENTS)) assert.ok(named.includes(name), `no block variant for ${name}`);
});

test('the sample plan passes every check and needs no fixes', () => {
  const r = checkPlan(sample(), { facts });
  assert.deepEqual(r.errors, []);
  // The sample predates the owner's 25% code budget (2026-11-23): only that warning is expected.
  assert.deepEqual(r.warnings.filter((w) => !/owner's budget is about 25%/.test(w.message)), []);
  assert.deepEqual(autoFix(sample()).changes, []);
  assert.equal(SAMPLE.pages.length, 3);
  for (const p of SAMPLE.pages) assert.ok(p.sections.length >= 3 && p.sections.length <= 5);
});

test('a broken plan: each problem is found, and the mechanical ones are fixed', () => {
  const plan = sample();
  const hero = plan.pages[0].sections[0].blocks;
  hero[2].row = [8, 10]; // button on top of the hero text
  hero[4].col = [14, 30]; // image past the grid edge
  plan.pages[0].sections[1].blocks[0].html = '<h2>Trusted by 500 Bristol families since 1998</h2><p>Over 25 years of joinery.</p>'; // invented numbers
  plan.styles.palette.lightest = '#9A9A9A'; // grey background: paragraph text loses contrast
  plan.pages[1].sections[0].theme = 'midnight';
  plan.pages[1].sections[1].blocks[2].text = 'Click here to find out more about everything';
  plan.pages[2].sections[1].blocks[0] = { type: 'code', component: 'stats', props: { variant: 'big' }, col: [2, 26], row: [2, 6] };
  plan.pages[2].sections[2].blocks.push({ type: 'code', component: 'sparkles', props: {}, col: [2, 6], row: [6, 8] });
  plan.pages.push({ title: 'Blog', slug: '/blog', sections: [] });

  const r = checkPlan(plan, { facts });
  assert.ok(has(r.errors, /blocks 2 \(text\) and 3 \(button\) overlap/), 'overlap');
  assert.ok(has(r.errors, /Columns 14-30 are outside the grid/), 'out of grid');
  assert.ok(has(r.errors, /"500".*"1998".*"25"/), 'invented numbers');
  assert.ok(has(r.errors, /contrast .* needs 4.5:1/), 'low contrast');
  assert.ok(has(r.errors, /Theme "midnight"/), 'bad theme');
  assert.ok(has(r.warnings, /Button text is \d+ characters/) && has(r.warnings, /does not say what happens|aim for 2 to 4 words/), 'button text');
  assert.ok(has(r.errors, /Component "stats" needs "items"/), 'missing props');
  assert.ok(has(r.errors, /no component called "sparkles"/), 'unknown component');
  assert.ok(has(r.errors, /Blog .*no sections/), 'empty page');

  const { plan: fixed, changes } = autoFix(plan);
  assert.ok(changes.some((c) => /moved into the grid/.test(c)));
  assert.ok(changes.some((c) => /overlapped block 2/.test(c)));
  assert.ok(changes.some((c) => /Palette (lightest|darkest)/.test(c)));
  const after = checkPlan(fixed, { facts });
  assert.ok(!has(after.errors, /overlap|outside the grid|contrast/), JSON.stringify(after.errors, null, 1));
  assert.ok(has(after.errors, /"500"/), 'invented facts are left for a person');
  assert.equal(plan.pages[0].sections[0].blocks[2].row[0], 8, 'autoFix works on a copy');
  // The moved button sits under the text with a spare row.
  const [text, , button] = fixed.pages[0].sections[0].blocks;
  assert.ok(button.row[0] >= text.row[1] + 1);
});

test('text that will outgrow its rows is reported, and fixed with a spare row', () => {
  const long = `<h2>Fitted wardrobes made for the room</h2>${'<p>We measure every wall and build the wardrobe to suit the room, however far it is from square.</p>'.repeat(4)}`;
  const plan = sample();
  plan.pages[0].sections[1].blocks = [
    { type: 'text', html: long, col: [2, 12], row: [2, 5] },
    { type: 'button', text: 'Book a visit', link: '/contact', col: [2, 7], row: [6, 8] },
  ];
  const r = checkPlan(plan, { facts });
  assert.ok(has(r.warnings, /text likely needs about \d+ rows/));
  assert.ok(has(r.warnings, /Will likely run into block 2 \(button\)/));
  const need = rowsFor(textHeight(long, spanWidth(2, 12), { headingFont: 'Cormorant Garamond' }));
  const { plan: fixed } = autoFix(plan);
  const [t, b] = fixed.pages[0].sections[1].blocks;
  assert.deepEqual(t.row, [2, 2 + need]);
  assert.equal(b.row[0], 2 + need + 1, 'one spare row under the text');
  assert.ok(!has(checkPlan(fixed, { facts }).warnings, /run into|likely needs/));
});

test('section colours follow Squarespace themes and stay readable', () => {
  const p = SAMPLE.styles.palette;
  assert.equal(sectionColours(p, 'white').bg, p.lightest);
  assert.equal(sectionColours(p, 'light').bg, p.light);
  assert.equal(sectionColours(p, 'dark').bg, p.dark);
  assert.equal(sectionColours(p, 'black').bg, p.darkest);
  assert.equal(sectionColours(p, 'bright').bg, p.accent);
  for (const t of ['white', 'light', 'dark', 'black']) assert.ok(contrast(sectionColours(p, t).text, sectionColours(p, t).bg) >= 4.5, t);
  assert.deepEqual(contrastProblems(SAMPLE), []);
  // On a bright (accent) section the components' accent swaps so dots and icons stay visible.
  const bright = componentStyle(SAMPLE.styles, 'bright');
  assert.notEqual(bright.theme.palette.accent, p.accent);
  assert.equal(componentStyle(SAMPLE.styles, 'dark').tone, 'dark');
  const built = prepareForBuild(sample());
  assert.ok(built.pages[0].sections[0].blocks[0].componentTheme.palette.background);
});

test('mockup places every block on its grid lines and renders every component', () => {
  const html = renderMockup(SAMPLE, { pageSlug: '/', siteName: 'Harlow & Reed Joinery' });
  assert.match(html, /grid-column:14\/26;grid-row:2\/19/); // hero image
  assert.match(html, /grid-column:2\/13;grid-row:5\/14/); // hero text
  assert.match(html, /data-theme="dark"/);
  assert.match(html, /@media \(max-width:767px\)/);
  assert.match(html, /fonts\.googleapis\.com\/css2\?family=Cormorant\+Garamond/);
  assert.match(html, /class="kx-s3b0 v-divided"/); // stats component in section 4
  assert.doesNotMatch(html, /class="missing"/);
  for (const p of SAMPLE.pages) assert.doesNotMatch(renderMockup(SAMPLE, { pageSlug: p.slug }), /class="missing"/);
  assert.match(renderMockup(SAMPLE, { pageSlug: '/contact' }), /<title>Contact/);
});

// CHANGED 6 Dec 2026 (work order 5 CHANGE): no study text in a design request any more (test/design-no-rulebook.test.js)
test('design prompt: one request with the schema and the rules', () => {
  const final = { pages: { home: { hero: { heading: 'Fitted joinery for rooms where nothing is square' } } } };
  const req = designPrompt({ brief: BRIEF, pages: [{ id: 'home', title: 'Home', path: '/' }] }, final);
  assert.equal(req.schema, planSchema);
  assert.match(req.prompt, /Fitted joinery for rooms where nothing is square/);
  assert.match(req.prompt, /leave ONE spare row/);
  assert.match(req.prompt, /feature-cards/);
  assert.match(req.prompt, /No facts, numbers/);
  assert.ok(req.prompt.length < 30000, `prompt is ${req.prompt.length} characters`);
});

// ---------------------------------------------------------------- built-in blocks: shapes, lines, styles, client photos

/** A white section with one card: a shape with an icon, text and a button on top of it. */
const cardSection = () => ({
  purpose: 'services', theme: 'white', blocks: [
    { type: 'shape', colour: 'light', radius: 12, col: [2, 10], row: [4, 19] },
    { type: 'code', component: 'icon', props: { icon: 'ruler', size: 'medium', style: 'circle', align: 'left' }, col: [3, 9], row: [5, 8] },
    { type: 'text', html: '<h3>Built to the room</h3><p>Every piece is drawn for one space.</p>', col: [3, 9], row: [9, 14] },
    { type: 'button', text: 'Book a visit', link: '/contact', style: 'secondary', col: [3, 8], row: [15, 17] },
    { type: 'line', col: [12, 26], row: [5, 6] },
    { type: 'image', source: 'client', file: 'Workshop.png', query: '', alt: 'The workshop bench', fit: 'fit', col: [12, 26], row: [7, 18] },
  ],
});
const withCard = () => { const plan = sample(); plan.pages[0].sections.splice(1, 0, cardSection()); return plan; };
const variant = (type) => planSchema.properties.pages.items.properties.sections.items.properties.blocks.items.anyOf.filter((v) => v.properties.type.const === type);

test('schema: shape and line blocks, button style, image source/file/fit', () => {
  assert.deepEqual(variant('shape')[0].required, ['type', 'style', 'colour', 'radius', 'col', 'row']);
  assert.deepEqual(variant('shape')[0].properties.colour.enum, ['lightest', 'light', 'accent', 'dark', 'darkest']);
  assert.deepEqual(variant('line')[0].required, ['type', 'col', 'row']);
  assert.deepEqual(variant('button')[0].properties.style.enum, ['primary', 'secondary', 'tertiary']);
  assert.deepEqual(variant('image')[0].required, ['type', 'source', 'file', 'query', 'alt', 'fit', 'col', 'row']);
  assert.ok(variant('code').some((v) => v.properties.component.const === 'icon'));
});

test('checks: blocks may sit on a shape; stacking, contrast and photos are checked', () => {
  const r = checkPlan(withCard(), { facts, photos: ['Workshop.png'] });
  assert.deepEqual(r.errors, []);
  assert.ok(!has(r.warnings, /overlap|covers|shape|Workshop/), JSON.stringify(r.warnings, null, 1));

  // A photo that is not attached, a dark card in a light section, a shape listed on top of its text.
  const plan = withCard();
  const blocks = plan.pages[0].sections[1].blocks;
  blocks[0].colour = 'darkest';
  blocks.push({ type: 'shape', colour: 'light', radius: 99, col: [2, 10], row: [4, 19] });
  const bad = checkPlan(plan, { facts, photos: ['Other.jpg'] });
  assert.deepEqual(bad.errors, []);
  assert.ok(has(bad.warnings, /"Workshop.png" is not one of the client's photos/));
  assert.ok(has(bad.warnings, /on the darkest shape .* needs 3:1/));
  assert.ok(has(bad.warnings, /Shape block 7 is listed after this block/));
  assert.ok(has(bad.warnings, /radius 99/));
  const { plan: fixed, changes } = autoFix(plan);
  assert.ok(changes.some((c) => /so it sits under the blocks on it/.test(c)));
  const fb = fixed.pages[0].sections[1].blocks;
  assert.deepEqual(fb.slice(0, 2).map((b) => b.type), ['shape', 'shape']);
  assert.equal(fb[1].radius, 40);
  assert.ok(!has(checkPlan(fixed, { facts }).warnings, /listed after this block/));

  // Two non-shape blocks overlapping is still an error.
  const clash = withCard();
  clash.pages[0].sections[1].blocks[3].row = [12, 14];
  assert.ok(has(checkPlan(clash, { facts }).errors, /blocks 3 \(text\) and 4 \(button\) overlap/));
});

test('autoFix: text that outgrows a card makes the card taller and moves what is under it', () => {
  const plan = withCard();
  const blocks = plan.pages[0].sections[1].blocks;
  blocks[2].html = `<h3>Built to the room</h3>${'<p>Every piece is drawn for one space, around chimney breasts and sloping ceilings.</p>'.repeat(4)}`;
  const need = rowsFor(textHeight(blocks[2].html, spanWidth(3, 9), { headingFont: 'Cormorant Garamond' }));
  assert.ok(9 + need > 19, 'runs past the card');
  assert.ok(has(checkPlan(plan, { facts }).warnings, /past the bottom of its shape/));
  const { plan: fixed } = autoFix(plan);
  const [shape, , text, button] = fixed.pages[0].sections[1].blocks;
  assert.equal(text.row[1], 9 + need);
  assert.ok(button.row[0] >= text.row[1] + 1, 'a spare row stays above the button');
  assert.ok(shape.row[1] >= button.row[1] + 1, 'the card still holds the button');
  assert.ok(!has(checkPlan(fixed, { facts }).warnings, /past the bottom of its shape|overlap/));
});

test('mockup: shapes, lines, button styles, image fit and client photos', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mockup-'));
  const png = path.join(dir, 'stored-Workshop.png');
  fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'));
  const plan = withCard();
  const html = renderMockup(plan, { pageSlug: '/', photoFile: (name) => (name === 'Workshop.png' ? png : null) });
  assert.match(html, /class="shp" data-style="rectangle" style="background:#EBE5D8;border-radius:12px"/);
  assert.match(html, /<hr class="ln">/);
  assert.match(html, /class="sq-btn s-secondary"/);
  assert.match(html, /<img class="fit" src="data:image\/png;base64,/);
  assert.match(html, /class="blk b-shape has-riders"[^>]*grid-column:2\/10;grid-row:4\/19;z-index:1;--pr:1;--pe:4/);
  assert.match(html, /class="blk b-text ride ride-mid"[^>]*z-index:3/);
  assert.doesNotMatch(html, /class="missing"/);
  // Without the file the block says which client photo goes there.
  assert.match(renderMockup(plan, { pageSlug: '/' }), /Client photo: Workshop\.png/);
  assert.match(renderMockup(plan, { pageSlug: '/', photoSrc: (n) => `/photos/${n}` }), /src="\/photos\/Workshop\.png"/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('design prompt: built-in blocks first, cards from shapes, client photos listed', () => {
  const final = { pages: { home: { hero: { heading: 'Fitted joinery' } } } };
  const req = designPrompt({ brief: BRIEF, pages: [{ id: 'home', title: 'Home', path: '/' }], photos: ['Workshop.png', 'Team.jpg'] }, final, '');
  assert.match(req.prompt, /CLIENT PHOTOS: Workshop\.png, Team\.jpg/);
  assert.match(req.prompt, /list each shape BEFORE the blocks on it/);
  assert.match(req.prompt, /- icon-row:/);
  assert.match(req.prompt, /- feature-cards:/);
  assert.doesNotMatch(req.prompt, /- cta-banner:/);
  assert.match(designPrompt({ brief: BRIEF }, final, '').prompt, /CLIENT PHOTOS: none attached/);
});
