// W5a (work order 3, owner 3 Dec 2026): the block list makes ACCORDION, FORM and native LIST sections (each styled by
// its site-wide look kit part), GRADIENT section backgrounds and a TEXT CARD (a text block with its own visible
// background), in the design AND the page; the finish check finds a list page's address by itself (no --path); the
// editor = live tool lists every place difference. Each test fails on the old tool: W4 refused these kinds ("W5"),
// had no list section, no gradient, no card, and the finish check looked at new-<page> unless --path was given.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { expandPage, gradientCss, cardOf, accordionBodyHtml } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { cardCss, listSectionHtml, blockHtml, renderDesign, blockCssLinks, ACCORDION_TOGGLE } from '../scripts/design-from-layout.mjs';
import { partOf, cardStyles, gridOnly, gradientPart, gradientPartHeading, jobFor, expectedShows } from '../squarespace/build-from-layout.mjs';
import { listJson, arrangeSections, arrangeFault, isListSection } from '../squarespace/list-section-data.mjs';
import { paddingFault, cleanFormValue } from '../scripts/layout-shell.mjs';
import { pageAddress } from '../squarespace/finish-page.mjs';
import { layoutDiffs } from '../squarespace/editor-live.mjs';
import { toggleBuiltControls, stillOpenControls } from '../squarespace/design-match.mjs';

const KIT = '/* native component: accordion - x */\n/* native component: form - x */\n/* native component: list - x */';
const SITE = {
  site: 'https://example.invalid',
  images: { a: { file: 'img/a.jpg', focal: [0.25, 0.6] }, b: { file: 'img/b.jpg' } },
  look: { css: ['look/native-components.css'], code: {} },
  forms: { enquiry: { id: 'FORM123' } },
};
const CHECK = { exists: () => true, read: () => KIT };
const ITEMS = [{ title: 'One', text: 'First <em>item</em>.', img: 'a', alt: 'A', button: { text: 'Ask', href: '#ask' } }, { title: 'Two', text: 'Second.' }];
const PAGE = { page: 'zz-t', sections: [
  { theme: 'light', rows: { d: 20, m: 30 }, background: { gradient: { angle: 160, stops: ['lightAccent 0%', '#FFFFFF 100%'] } }, blocks: [
    { key: 'card', type: 'text', style: 'p2', words: 'Card words', card: { fill: 'white', radius: 16, pad: { d: 7, m: 8 } }, d: [2, 13, 2, 10], m: [2, 10, 2, 12] },
    { key: 'faq', type: 'accordion', multiple: false, items: [{ title: 'Q1?', body: 'A1.' }, { title: 'Q2?', body: 'A2.' }], d: [15, 26, 2, 12], m: [2, 10, 14, 28] },
  ] },
  { theme: 'white', rows: { d: 20, m: 30 }, anchor: 'ask', blocks: [{ key: 'form', type: 'form', form: 'enquiry', d: [14, 26, 2, 18], m: [2, 10, 2, 28] }] },
  { theme: 'light', list: { layout: 'simple', items: ITEMS } },
] };
const faultsOf = (page, site = SITE, opts = CHECK) => checkExpanded(expandPage(page, site), site, opts).faults;
const withSection = (i, f) => { const p = structuredClone(PAGE); f(p.sections[i], p); return p; };

// ---- 2. the finish check finds the page's address by itself
test('W5a finish: a design made from the block list is checked at the page\'s own address, no --path needed', () => {
  const listDesign = '<head><meta name="layout-list" content="abc123"></head>';
  assert.equal(pageAddress('zz-w5a', listDesign), 'zz-w5a', 'the old check looked at new-zz-w5a (a page that does not exist)');
  assert.equal(pageAddress('about', '<head></head>'), 'new-about', 'a hand-written design keeps the old base-build address');
  assert.equal(pageAddress('zz-w5a', listDesign, 'other-path'), 'other-path', '--path still wins when given');
  assert.equal(pageAddress('x', '<meta name="layout-list" content="">'), 'new-x', 'an empty hash is not a list design');
});

// ---- the checker
test('W5a list checker: card, accordion, form, list section and gradient are allowed when right', () => {
  assert.deepEqual(faultsOf(PAGE), []);
});

test('W5a list checker: each new kind refuses what it cannot build', () => {
  const has = (page, re, site, opts) => assert.ok(faultsOf(page, site, opts).some((f) => re.test(f)), `${re}: ${faultsOf(page, site, opts).join(' | ')}`);
  // a card without a visible fill is hidden padding (W2 A)
  has(withSection(0, (s) => { s.blocks[0].card.fill = 'transparent'; }), /HIDDEN PADDING - a card needs a visible fill/);
  has(withSection(0, (s) => { s.blocks[0].card.fill = 'whitee'; }), /a card needs a visible fill \(white, black, accent, lightAccent, darkAccent or #rrggbb/);
  has(withSection(0, (s) => { s.blocks[0].card.pad.d = 30; }), /card pad\.d/);
  has(withSection(0, (s) => { s.blocks[1].card = { fill: 'white' }; }), /only a text block has a card/);
  // an accordion needs items with titles, answers with words only
  has(withSection(0, (s) => { s.blocks[1].items = []; }), /an accordion needs items/);
  has(withSection(0, (s) => { s.blocks[1].items[0].body = '<h3>x</h3>'; }), /accordion answer holds headings/);
  // a form must be a site.json form WITH storage
  has(withSection(1, (s) => { s.blocks[0].form = 'nope'; }), /form "nope" is not in site.json forms/);
  // a list section: items only, a known layout, no anchor yet
  has(withSection(2, (s) => { s.list.layout = 'carousel'; }), /list layout "carousel"/);
  has(withSection(2, (s) => { s.list.columns = 3; }), /list field "columns" is not in the format/);
  has(withSection(2, (s) => { s.anchor = 'work'; }), /an anchor on a list section is not built yet/);
  has(withSection(2, (s) => { s.list.items = []; }), /a list needs items/);
  // a gradient is data, never free CSS
  has(withSection(0, (s) => { s.background.gradient.stops = ['white 0%']; }), /2 or more stops/);
  has(withSection(0, (s) => { s.background.gradient.stops = ['rgba(0,0,0,.5) 0%', 'white 100%']; }), /gradient stop "rgba/);
  has(withSection(0, (s) => { s.background.gradient.stops = ['transparent 0%', 'white 100%']; }), /gradient stop "transparent 0%"/);
  has(withSection(0, (s) => { s.background.gradient.stops = ['white 0', 'white 100%']; }), /gradient stop "white 0"/);
  // 6 Dec 2026 (owner): a section PHOTO + a gradient over it is allowed now (design-options.mjs photoGradientCss)
  assert.ok(!faultsOf(withSection(0, (s) => { s.background.img = 'a'; })).some((f) => /a picture OR a gradient/.test(f)));
  // every native component needs its site-wide look kit part
  has(PAGE, /a accordion needs the site-wide look kit part/, SITE, { exists: () => true, read: () => '' });
  has(PAGE, /a list needs the site-wide look kit part/, SITE, { exists: () => true, read: () => '/* native component: accordion */' });
});

// ---- shared helpers
test('W5a gradient: ONE rule for the design and the build; the site\'s Custom CSS (LESS) gets the colour escaped', () => {
  const g = { angle: 160, stops: ['lightAccent 0%', '#FFFFFF 100%'] };
  assert.equal(gradientCss('S', g), 'S .section-background { background-image: linear-gradient(160deg, hsla(var(--lightAccent-hsl), 1) 0%, #FFFFFF 100%); }');
  // 3 Dec 2026: unescaped, LESS refuses the whole Custom CSS (quick.mjs stopped the save)
  assert.equal(gradientCss('S', g, { less: true }), 'S .section-background { background-image: linear-gradient(160deg, ~"hsla(var(--lightAccent-hsl), 1)" 0%, #FFFFFF 100%); }');
  assert.deepEqual(cardOf({ card: { fill: 'white' } }), { fill: 'white', radius: 0, pad: { d: 6, m: 6 } });
  assert.equal(cardOf({}), null);
  assert.equal(accordionBodyHtml('A <em>b</em>'), '<p style="white-space:pre-wrap;" data-rte-preserve-empty="true">A <em>b</em></p>');
});

// ---- the design
const ROWS = { first: '<li class="accordion-item" data-n="%%N%%"><button class="accordion-item__click-target" aria-expanded="false">%%TITLE%%</button><div class="accordion-item__dropdown">%%BODY%%</div></li>',
  next: '<li class="accordion-item next" data-n="%%N%%"><button class="accordion-item__click-target" aria-expanded="false">%%TITLE%%</button><div class="accordion-item__dropdown">%%BODY%%</div></li>' };
const SAMPLES = {
  section: '<section data-section-id="%%SID%%" data-section-theme="%%THEME%%" class="%%THEMECLS%%" id="%%ANCHOR%%">%%BG%%<div class="section-background"></div>%%FE%%</section>',
  gridCss: '.fe-%%FEID%% { grid-template-rows: repeat(8,minmax(24px, auto)); grid-template-rows: repeat(8,minmax(calc(1px), auto)); row-gap: 11px; }',
  blocks: {
    text: { html: '<div class="fe-block fe-block-%%ID%%"><div class="sqs-block html-block" id="block-%%ID%%"><div class="sqs-block-content">\n<div class="sqs-html-content">%%HTML%%</div>\n</div></div></div>' },
    accordion: { html: '<div class="fe-block fe-block-%%ID%%"><ul class="accordion-items-container" data-should-allow-multiple-open-items="%%MULTI%%">%%ITEMS%%</ul></div>', rows: ROWS, css: ['https://assets.example/acc.css'] },
    'form:FORM123': { html: '<div class="fe-block fe-block-%%ID%%"><div class="sqs-block form-block" data-block-css="[&quot;https://assets.example/form.css&quot;]">FORM</div></div>', css: ['https://assets.example/universal.css'] },
  },
  lists: { simple: {
    html: '<section data-section-id="%%SID%%" data-section-theme="%%THEME%%"><ul>%%ITEMS%%</ul></section>',
    item: '<li><div class="list-item-media"><div class="m"><img src="%%SRC%%" alt="%%ALT%%" loading="lazy" data-image-focal-point="0.5,0.5" style="object-position: 50% 50%" width="500" height="400"></div>\n</div><h2>%%TITLE%%</h2>%%TEXT%%<div class="list-item-content__button-wrapper"><div><a href="%%HREF%%">%%BTN%%</a>\n</div>\n</div></li>',
  } },
};
const SHELL = { html: '<html><head><title>x</title></head><body><header data-header-style="solid">h</header>%%SECTIONS%%</body></html>', samples: SAMPLES, info: { headerPad: {} } };

test('W5a design: a text card is drawn with its own background, corners and padding (desktop and phone)', () => {
  const css = cardCss('X1', { fill: 'white', radius: 16, pad: { d: 7, m: 8 } });
  assert.match(css, /#block-X1 \{ --tweak-text-block-background-color: hsla\(var\(--white-hsl\), 1\)/);
  assert.match(css, /--tweak-text-block-radius: 16px 16px 16px 16px/);
  assert.match(css, /--tweak-text-block-padding: 7% 7% 7% 7%/);
  assert.match(css, /max-width: 767px\) \{ #block-X1 \.sqs-html-content \{ --tweak-text-block-padding: 8% 8% 8% 8%/);
  const h = blockHtml('X1', { ...PAGE.sections[0].blocks[0], at: 's1 card' }, { samples: SAMPLES, site: SITE });
  assert.match(h, /class="sqs-block html-block sqs-background-enabled"/, 'the live site\'s class of a text block with Background on');
  assert.match(h, /<style id="card-styles">/);
});

test('W5a design: the accordion rows come from the site\'s sample, with the answer as the editor stores it', () => {
  const h = blockHtml('X2', { ...PAGE.sections[0].blocks[1], at: 's1 faq' }, { samples: SAMPLES, site: SITE });
  assert.match(h, /data-should-allow-multiple-open-items="false"/);
  assert.equal((h.match(/class="accordion-item"/g) ?? []).length, 1, 'the first row from rows.first');
  assert.equal((h.match(/class="accordion-item next"/g) ?? []).length, 1, 'later rows from rows.next');
  assert.match(h, /data-n="1"><button[^>]*>Q2\?<\/button><div class="accordion-item__dropdown"><p style="white-space:pre-wrap;" data-rte-preserve-empty="true">A2\.<\/p>/);
  assert.throws(() => blockHtml('X3', { type: 'form', form: 'nope', at: 's2 form' }, { samples: SAMPLES, site: SITE }), /--seed-form nope/);
});

test('W5a design: a list section shows every item from the site\'s sample, pictures loaded at once, unused parts gone', () => {
  const s = { n: 3, theme: 'light', list: { layout: 'simple', items: ITEMS } };
  const h = listSectionHtml('L3', s, { samples: SAMPLES, site: SITE, dimsOf: (n) => (n === 'a' ? [960, 1200] : null) });
  assert.match(h, /data-section-id="L3" data-section-theme="light"/);
  assert.doesNotMatch(h, /loading="lazy"/, '3 Dec 2026: a lazy picture never loaded in the whole-page design picture');
  assert.match(h, /data-image-focal-point="0\.25,0\.6"/); assert.match(h, /object-position: 25% 60%/);
  assert.match(h, / width="960" height="1200"/, 'the picture file\'s own shape');
  assert.match(h, /<a href="#ask">Ask<\/a>/);
  assert.equal((h.match(/list-item-media/g) ?? []).length, 1, 'an item without a picture has no picture box');
  assert.equal((h.match(/button-wrapper/g) ?? []).length, 1, 'an item without a button has no button');
  assert.match(h, /<h2>Two<\/h2><p class="" data-rte-preserve-empty="true" style="white-space:pre-wrap;">Second\.<\/p>/);
  assert.throws(() => listSectionHtml('L3', { ...s, list: { layout: 'grid', items: ITEMS } }, { samples: SAMPLES, site: SITE }), /--seed-list grid/);
});

// Wellness Root & Rise, 11 Dec 2026: the site's list sample was taken with pictures OFF, so the 5 icons were never drawn
test('W5a design: a list sample without a picture part still draws an item picture (Squarespace\'s own part)', () => {
  const noMedia = { ...SAMPLES, lists: { simple: { html: SAMPLES.lists.simple.html, item: '<li><div class="list-item-content"><h2>%%TITLE%%</h2>%%TEXT%%</div></li>' } } };
  const s = { n: 3, theme: 'light', list: { layout: 'simple', options: { isMediaEnabled: true }, items: ITEMS } };
  const h = listSectionHtml('L3', s, { samples: noMedia, site: SITE, dimsOf: (n) => (n === 'a' ? [960, 1200] : null) });
  assert.equal((h.match(/class="list-item-media"/g) ?? []).length, 1, 'the item with a picture gets one; the other none');
  assert.match(h, /<img alt="A" data-src="[^"]+" data-image="[^"]+"[^>]* src="[^"]+"/); assert.doesNotMatch(h, /%%SRC%%|%%ALT%%/);
  assert.match(h, /data-image-focal-point="0\.25,0\.6"/); assert.match(h, / width="960" height="1200"/);
  const off = listSectionHtml('L3', { ...s, list: { ...s.list, options: { isMediaEnabled: false } } }, { samples: noMedia, site: SITE });
  assert.doesNotMatch(off, /list-item-media/, 'pictures OFF in the list: none drawn');
});

test('W5a design: the whole page has the gradient rule, the block CSS files, the sample pages\' sheets and the accordion script', () => {
  const x = expandPage(PAGE, SITE);
  const html = renderDesign(x, SITE, { shell: SHELL, look: { css: ['/* kit */'], codeOf: () => '' }, hash: 'h1' });
  assert.match(html, /section\[data-section-id="L1"\] \.section-background \{ background-image: linear-gradient\(160deg, hsla\(var\(--lightAccent-hsl\), 1\) 0%, #FFFFFF 100%\)/);
  assert.doesNotMatch(html, /section\[data-section-id="L2"\] \.section-background/, 'no gradient on a section without one');
  assert.match(html, /<link rel="stylesheet" href="https:\/\/assets\.example\/form\.css" data-block-css-file>/);
  assert.match(html, /<link rel="stylesheet" href="https:\/\/assets\.example\/universal\.css" data-sample-page-css>/);
  assert.match(html, /<link rel="stylesheet" href="https:\/\/assets\.example\/acc\.css" data-sample-page-css>/);
  assert.ok(html.indexOf('data-sample-page-css') > html.indexOf('id="look-kit"'), 'the sample pages\' sheets come last, as the live page adds them');
  assert.ok(html.includes(ACCORDION_TOGGLE), 'the design opens and closes its accordion as the live page does');
  assert.match(html, /data-section-id="L3" data-section-theme="light"/);
  const noAcc = renderDesign(expandPage({ page: 'zz-t', sections: [PAGE.sections[1]] }, SITE), SITE, { shell: SHELL, look: { css: [], codeOf: () => '' } });
  assert.ok(!noAcc.includes('data-design-only'), 'no script on a page without an accordion');
  assert.equal(blockCssLinks('<div data-block-css="[&quot;https://a/x.css&quot;,&quot;https://a/x.css&quot;,&quot;http://no&quot;]">'), '<link rel="stylesheet" href="https://a/x.css" data-block-css-file>');
});

// ---- the build
const CTX = { img: { a: 'IMG_A', b: 'IMG_B' }, textCS: { backgroundEnabled: false, padding: 0 }, nativeHtml: (h) => `N:${h}`, nativeColor: (c) => ({ c }), codeOf: () => '', accordion: { tpl: 'ACC' }, formOf: (n) => (n === 'enquiry' ? { tpl: 'FORM' } : null) };

test('W5a build: a text card has its background ON, the fill, corners and padding (phone padding apart)', () => {
  const st = cardStyles(CTX.textCS, { fill: 'white', radius: 16, pad: { d: 7, m: 8 } }, CTX.nativeColor);
  assert.equal(st.containerStyles.backgroundEnabled, true);
  assert.deepEqual(st.containerStyles.backgroundColor, { c: { palette: 'white' } });
  assert.equal(st.containerStyles.borderRadii.topLeft.value, 16);
  assert.deepEqual(st.containerStyles.padding.top, { unit: '%', value: 7 });
  assert.deepEqual(st.mobile.padding.top, { unit: '%', value: 8 });
  assert.equal(CTX.textCS.backgroundEnabled, false, 'the plain text styles are not changed');
  const p = partOf({ ...PAGE.sections[0].blocks[0], at: 's1 card' }, CTX);
  assert.equal(p.value.containerStyles.backgroundEnabled, true);
  assert.deepEqual(p.value.breakpointOverrides.system_mobile.containerStyles.padding.left, { unit: '%', value: 8 });
  assert.deepEqual(cardStyles(CTX.textCS, { fill: '#123456', radius: 0, pad: { d: 1, m: 1 } }, CTX.nativeColor).containerStyles.backgroundColor, { c: '#123456' });
});

test('W5a build: an accordion is the site\'s sample accordion with the list\'s rows; a form is a copy of the clean sample form', () => {
  const a = partOf({ ...PAGE.sections[0].blocks[1], at: 's1 faq' }, CTX);
  assert.equal(a.type, 'accordion'); assert.deepEqual(a.template, { tpl: 'ACC' });
  assert.deepEqual(a.items[1], { title: 'Q2?', description: accordionBodyHtml('A2.') });
  assert.equal(a.value.shouldAllowMultipleOpenItems, false);
  const f = partOf({ ...PAGE.sections[1].blocks[0], at: 's2 form' }, CTX);
  assert.equal(f.type, 'copy'); assert.deepEqual(f.template, { tpl: 'FORM' });
  assert.throws(() => partOf({ type: 'form', form: 'other', d: [1, 2, 1, 2], m: [1, 2, 1, 2], at: 's2 f' }, CTX), /--seed-form other/);
});

test('W5a build: the job and the shows count grid sections; a list section is made through the page data; gradients are ONE css part', () => {
  const x = expandPage(PAGE, SITE);
  assert.deepEqual(gridOnly(x).map((s) => s.n), [1, 2]);
  const secs = ['SEC1aaaaaaaaaaaa', 'SEC2bbbbbbbbbbbb'].map((id) => ({ id, blockIds: [], doc: { fluidEngineContext: { gridContents: [] } } }));
  const job = jobFor(x, SITE, { step: 'all', secs, ctx: CTX, designRel: '../d.html', client: 'c1' });
  assert.equal(job.changes.sections.length, 2, 'the list section is not a grid section of the job');
  assert.deepEqual(job.changes.sections[0].add.map((p) => p.type), ['text', 'accordion']);
  assert.equal(job.changes.sections[1].customId, 'ask');
  const shows = expectedShows(x, 'all');
  assert.equal(shows.length, 3, 'the list section is counted too');
  assert.deepEqual(shows[2], { image: 1, text: 2, button: 1 });
  const part = gradientPart(x, ['ID1', 'ID2', 'ID3']);
  assert.ok(part.startsWith(`/* ${gradientPartHeading('zz-t')} */`));
  assert.match(part, /section\[data-section-id="ID1"\] \.section-background \{ background-image: linear-gradient\(160deg, ~"hsla\(var\(--lightAccent-hsl\), 1\)" 0%/);
  assert.doesNotMatch(part, /ID2|ID3/);
  assert.equal(gradientPart(expandPage({ page: 'zz-t', sections: [PAGE.sections[1]] }, SITE), ['ID1']), '');
});

test('W5a build: the list section data and the page\'s section order', () => {
  const tpl = { userItems: [{ title: 'old' }], userItemsListOptions: { layout: 'simple', maxColumns: 3 }, styles: { sectionTheme: 'white', x: 1 } };
  const jd = listJson(tpl, { layout: 'simple', items: ITEMS }, { theme: 'light', img: { a: 'IMG_A' } });
  assert.equal(jd.userItems.length, 2); assert.equal(jd.userItems[0].imageId, 'IMG_A'); assert.equal(jd.userItems[1].imageId, undefined);
  assert.deepEqual(jd.userItems[0].button, { buttonText: 'Ask', buttonLink: '#ask', buttonNewWindow: false });
  assert.deepEqual(jd.styles, { sectionTheme: 'light', x: 1 }); assert.equal(jd.userItemsListOptions.maxColumns, 3, 'the site\'s list look is kept');
  assert.equal(tpl.userItems[0].title, 'old', 'the sample is not changed');
  assert.throws(() => listJson(tpl, { layout: 'simple', items: [{ title: 'x', img: 'b' }] }, { img: {} }), /picture "b" is not in the site's library/);
  const grid = (id) => ({ id, fluidEngineContext: { gridContents: [] } });
  const doc = { regions: [{ id: 'R', type: 'USER_PRIMARY', sections: [grid('G1'), grid('G2'), grid('G3')] }] };
  const r = arrangeSections(doc, ['grid', 'grid', 'list'], { listJsonOf: () => jd });
  assert.equal(r.made, 1); assert.deepEqual(doc.regions[0].sections.map((s) => (isListSection(s) ? 'L' : s.id)), ['G1', 'G2', 'L', 'G3']);
  assert.match(doc.regions[0].sections[2].id, /^[0-9a-f]{24}$/, 'a 24-hex id, as the page PUT keeps it');
  assert.equal(arrangeFault(doc, ['grid', 'grid', 'list'], { items: [0, 0, 2] }), '');
  assert.match(arrangeFault(doc, ['grid', 'grid', 'list'], { items: [0, 0, 3] }), /2 items saved, the list has 3/);
  assert.match(arrangeFault(doc, ['grid', 'list', 'grid'], { items: [0, 2, 0] }), /sections are grid, grid, list/);
  assert.throws(() => arrangeSections({ regions: [{ id: 'R', sections: [grid('G1')] }] }, ['grid', 'grid'], { listJsonOf: () => jd }), /add them first/);
});

// ---- the shell samples
test('W5a shell: a sample with hidden padding is never used; the clean form sample has no box and no padding', () => {
  const pad = (v) => ({ top: { unit: 'px', value: v }, right: { unit: 'px', value: v }, bottom: { unit: 'px', value: v }, left: { unit: 'px', value: v } });
  const seeThrough = { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'white', alphaModifier: 0 } };
  const bad = { content: { value: { value: { containerStyles: { backgroundEnabled: true, backgroundColor: seeThrough, padding: pad(17) } } } } };
  assert.ok(paddingFault(bad), 'see-through + padding = HIDDEN PADDING');
  const v = { containerStyles: { backgroundEnabled: true, backgroundColor: { x: 1 }, padding: pad(17) }, breakpointOverrides: { system_mobile: { containerStyles: { padding: pad(9) } } }, other: 1 };
  const c = cleanFormValue(v);
  assert.equal(c.containerStyles.backgroundEnabled, false);
  assert.deepEqual(Object.values(c.containerStyles.padding).map((p) => p.value), [0, 0, 0, 0]);
  assert.deepEqual(Object.values(c.breakpointOverrides.system_mobile.containerStyles.padding).map((p) => p.value), [0, 0, 0, 0]);
  assert.equal(paddingFault({ content: { value: { value: c } } }), null);
  assert.equal(v.containerStyles.padding.top.value, 17, 'the live sample\'s value is not changed');
});

// ---- editor = live
test('W5a editor = live: a section height or a part place over 2px is a difference; within 2px is not', () => {
  const m = (h, parts) => ({ sections: [{ h, words: 'Questions we hear', parts }] });
  assert.deepEqual(layoutDiffs(m(800, { b1: [10, 20, 300, 40] }), m(801, { b1: [12, 18, 300, 41] }), 1440), []);
  const d = layoutDiffs(m(800, { b1: [10, 20, 300, 40], acc0: [0, 0, 1, 1] }), m(806, { b1: [10, 26, 300, 40], li0: [0, 0, 1, 1] }), 390);
  assert.ok(d.some((x) => /390px s1 "Questions we hear": section height editor 800 \/ live 806/.test(x)));
  assert.ok(d.some((x) => /b1 editor \[x 10, y 20, w 300, h 40\] \/ live \[x 10, y 26/.test(x)));
  assert.ok(d.some((x) => /acc0 only in the editor/.test(x)) && d.some((x) => /li0 only in the live page/.test(x)));
  assert.match(layoutDiffs({ sections: [] }, m(1, {}), 1024)[0], /the editor shows 0 sections, the live page 1/);
});

// ---- the gate's open and close taps (design-match.mjs, in a browser)
const require = createRequire(import.meta.url);
test('W5a gate: an accordion with one row open at a time closes fully (the old close step re-opened rows: false DEAD CONTROL)', async () => {
  const { chromium } = require('playwright-core');
  const row = (t) => `<li class="accordion-item"><button class="accordion-item__click-target" aria-expanded="false">${t}</button><div class="accordion-item__dropdown">answer ${t}</div></li>`;
  const page = `<html><body><section data-section-id="s1"><ul class="accordion-items-container" data-should-allow-multiple-open-items="false">${row('One')}${row('Two')}${row('Three')}</ul></section>${ACCORDION_TOGGLE}</body></html>`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage();
    await p.setContent(page);
    const opened = await p.evaluate(toggleBuiltControls, 'open');
    assert.equal(opened.length, 3, 'every closed row is tapped open (one at a time: only the last stays open)');
    await p.evaluate(toggleBuiltControls, 'close');
    assert.deepEqual(await p.evaluate(stillOpenControls), [], 'after the close step no row is open');
    // a row that does not close on its tap is still found (the check is not weakened)
    await p.evaluate(() => { const b = document.querySelectorAll('button')[2]; b.setAttribute('aria-expanded', 'true'); b.dataset.dmToggled = '1'; b.replaceWith(Object.assign(b.cloneNode(true), { onclick: (e) => e.stopPropagation() })); });
    await p.evaluate(toggleBuiltControls, 'close');
    assert.deepEqual(await p.evaluate(stillOpenControls), ['Three']);
  } finally { await browser.close(); }
});
