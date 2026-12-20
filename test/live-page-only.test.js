// LIVE-SITE PAGE-ONLY MODE (15 Dec 2026, Northwind Delta mz9f2b3d909e; owner decision #2: "the website is live so site
// wide css may harm clients existing pages so we will use squarespace per page custom css option"). The site kit gate
// refused every drawing and build until Site Styles, logo, header button and site-wide CSS were applied: on a live site
// those change the client's old pages. Each test here fails on the old tool (no squarespace/live-page-only.mjs, the kit
// rows blocking, the page's code injection always a CODE RULE item, a site-wide CSS part saved on a live site).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kitPlan, kitRows, kitOk, PAGE_ONLY_PARTS } from '../scripts/site-kit.mjs';
import { injectionItems, pageKitFaults } from '../squarespace/code-rules.mjs';
import {
  pageOnlyOf, scopeCss, scopeSelector, asPageKitPart, pageKitOf, mergePageKit, pageButtonsCss, pageLabelFontCss,
  pageKitCssOf, siteWideCssParts, unLess, PAGE_KIT_OPEN,
} from '../squarespace/live-page-only.mjs';
import { gradientCardsJob } from '../squarespace/build-from-layout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CID = '6b11baf0ea9cf843756ab9f9';
const FLAG = { liveSite: { pageOnly: true, decision: 'per page custom css (owner 15 Dec 2026)' } };
// the live Northwind site as the kit check read it on 15 Dec 2026 01:58 UTC (design/site-kit-check.json): logo, logo
// height, header button, 60 style values and 2 kit CSS parts differ; the page shell is there
const LIVE = { siteTitle: 'Northwind Delta', logoImageId: 'live-logo', header: { showButton: true, buttonVariant: 'primary', action: { buttonText: 'Contact Me', href: '/contact#book' }, borderOptions: { enabled: true, position: 'bottom', thickness: { value: 1 } } }, stylesDiffs: 60, css: '', logoTweaks: { 'header-logo-height': '90px', 'header-mobile-logo-max-height': '54px' }, siteCss: 'versioned-site-css/a/site.css', shellCss: 'versioned-site-css/a/site.css' };
const BUTTONS = { primary: { kind: 'text', text: '#3D3048', underline: true, radius: 0, h: 32, count: 18 }, secondary: { kind: 'outline', text: '#201929', radius: 10, h: 51, strokeW: 0.8, count: 5 }, tertiary: { kind: 'fill', colour: '#E9C995', text: '#201929', radius: 10, h: 51, count: 4 } };
const SITE = { colours: { palette: { pureWhite: '#FFFFFF', cream: '#FCF8F4', champagne: '#E9C995', aubergine: '#3D3048', ink: '#201929' }, themes: { white: { background: 'pureWhite' }, light: { background: 'cream' }, dark: { background: 'aubergine' }, black: { background: 'ink' }, bright: { background: 'champagne' } } } };
const LOOK = '/* native component: labels - site-wide label colours */\n[data-section-theme="white"] .sqs-html-content pre { color: #3D3048; }\n\n/* hover: site-wide - the underlined text button keeps its words on hover */\n.sqs-button-element--primary:hover { color: var(--primaryButtonTextColor) !important; }\n/* end hover: site-wide - the underlined text button keeps its words on hover */';
const planWith = (site) => kitPlan({ header: { title: 'Northwind Delta', brand: { texts: ['Northwind'], styled: true, img: null, selector: 'header .brand' }, menu: [], button: null }, site: { ...site, header: { button: { text: 'Contact Me', href: '/contact' } } }, foundation: { palette: ['#FFFFFF'] }, lookText: LOOK, logoFile: 'img/logo.png', logoHash: 'abc', logoHeight: { d: 52, m: 40 } });

test('the flag: site.json liveSite.pageOnly turns the mode on; the plan carries it (a new kit check is needed)', () => {
  assert.equal(pageOnlyOf({}), null);
  assert.equal(pageOnlyOf({ liveSite: { pageOnly: false } }), null);
  assert.equal(pageOnlyOf(FLAG).css, 'page-injection');
  const off = planWith({}); const on = planWith(FLAG);
  assert.equal(off.pageOnly, undefined);
  assert.deepEqual(on.pageOnly, { css: 'page-injection' });
  assert.notEqual(off.hash, on.hash);
});

test('the kit check PASSES on the live styles of a page-only site (the old tool failed it: logo, header, styles, CSS)', () => {
  const old = kitRows(planWith({}), LIVE, {});
  assert.equal(kitOk(old), false, 'without the flag the live site fails, as before');
  for (const p of ['logo', 'logo height', 'header button', 'text + button styles', 'look kit CSS']) assert.ok(old.some((r) => r.part === p && !r.ok && r.blocking), p);
  const rows = kitRows(planWith(FLAG), LIVE, {});
  assert.equal(kitOk(rows), true);
  for (const r of rows.filter((x) => PAGE_ONLY_PARTS.includes(x.part))) { assert.equal(r.blocking, false, r.part); assert.match(r.why, /left as the live site has it/); }
  assert.ok(rows.find((r) => r.part === 'look kit CSS').why.includes("each new page's own CSS"));
});

test('the page shell stays blocking: the drawings must use the live site\'s CURRENT styles', () => {
  const rows = kitRows(planWith(FLAG), { ...LIVE, shellCss: 'versioned-site-css/OLD/site.css' }, {});
  assert.equal(kitOk(rows), false);
  assert.ok(rows.some((r) => r.part === 'page shell' && !r.ok && r.blocking));
});

test('page CSS: every selector scoped to the page, inside main#page (the site header keeps its own button)', () => {
  assert.equal(scopeSelector('.sqs-button-element--primary', CID), `#collection-${CID} #page .sqs-button-element--primary`);
  assert.equal(scopeSelector('body .x', CID), `body#collection-${CID} .x`);
  assert.equal(scopeSelector(`#collection-${CID} .fe-block-1`, CID), `#collection-${CID} .fe-block-1`);
  const s = scopeCss('/* page kit: a */\n@media (max-width: 767px) { .a, .b:not(.c, .d) { color: red; } }\n.e { color: blue; }\n/* end page kit: a */', CID);
  assert.match(s, new RegExp(`@media \\(max-width: 767px\\) \\{ #collection-${CID} #page \\.a,\\n#collection-${CID} #page \\.b:not\\(\\.c, \\.d\\)`));
  assert.match(s, new RegExp(`#collection-${CID} #page \\.e \\{ color: blue; \\}`));
  assert.deepEqual(pageKitFaults(s, { collection: CID }), []);
});

test('the design\'s button looks as page CSS: text = underlined words, outline = frame, fill = colour; colours only where they stand', () => {
  const css = pageButtonsCss(BUTTONS, SITE);
  assert.match(css, /\.sqs-button-element--primary \{ background-color: transparent !important; border: 0 !important;[^}]*text-decoration: underline/);
  assert.match(css, /\.sqs-button-element--secondary \{ background-color: transparent !important; border: 0\.8px solid currentColor/);
  assert.match(css, /\[data-section-theme="white"\] \.sqs-button-element--tertiary[\s\S]*\{ background-color: #E9C995 !important; color: #201929 !important; \}/);
  // aubergine words never on the aubergine / ink bands; the champagne fill never on the champagne band
  assert.doesNotMatch(css, /\[data-section-theme="dark"\] \.sqs-button-element--primary/);
  assert.doesNotMatch(css, /\[data-section-theme="bright"\] \.sqs-button-element--tertiary/);
  // the hover keeps the words (no var() of the live site's own button colours)
  assert.doesNotMatch(css, /var\(--primaryButtonTextColor\)/);
  assert.match(pageLabelFontCss({ fonts: { monospace: { font: 'Montserrat', weight: '600', transform: 'uppercase', letterSpacing: '0.16em', px: { Miscellaneous: 12 } } } }), /pre[^{]*\{ font-family: "Montserrat", sans-serif !important; font-weight: 600 !important; text-transform: uppercase !important; letter-spacing: 0\.16em !important; font-size: 12px !important; \}/);
});

test('the whole page CSS: kit parts headed "page kit:", the site hover part replaced, gradients without LESS, clean for the checks', () => {
  const grad = `/* p > gradient cards (block list) (start) */\n#collection-${CID} .fe-block-x { background: ~"linear-gradient(red, blue)"; }\n/* end: p gradient cards (block list) */`;
  const css = pageKitCssOf({ cid: CID, buttons: BUTTONS, site: SITE, foundation: null, lookText: LOOK, extra: [grad] });
  assert.match(css, /\/\* page kit: native component: labels/);
  assert.doesNotMatch(css, /hover: site-wide/);
  assert.doesNotMatch(css, /~"/);
  assert.match(css, /background: linear-gradient\(red, blue\)/);
  assert.match(css, /\/\* end page kit: p gradient cards/);
  assert.deepEqual(pageKitFaults(css, { collection: CID }), []);
  assert.equal(unLess('a { b: ~"calc(1px + 2vw)"; }'), 'a { b: calc(1px + 2vw); }');
  assert.equal(asPageKitPart('/* x */\na{}\n/* end x */'), '/* page kit: x */\na{}\n/* end page kit: x */');
  // 15 Dec 2026 (Northwind afterglow): gradients + "button look:" in ONE piece; every part needs the heading, else the
  // save refuses the whole page CSS (the old code headed only the first part)
  const two = asPageKitPart(`/* p > gradients (block list) */\n#collection-${CID} section a { color: red; }\n\n/* button look: p - extra button looks by section */\n#collection-${CID} section b { color: blue; }`);
  assert.match(two, /\/\* page kit: p > gradients/);
  assert.match(two, /\/\* page kit: button look: p/);
  assert.deepEqual(pageKitFaults(two, { collection: CID }), []);
  assert.equal(asPageKitPart(`/* page kit: a */\nx{}\n/* end page kit: a */`), `/* page kit: a */\nx{}\n/* end page kit: a */`);
});

test('the page\'s code injection: the client\'s own code stays, the tool\'s element is replaced part by part, never doubled', () => {
  const own = '<!-- Google tag --><script async src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>';
  const a = `/* page kit: buttons - x */\n#collection-${CID} #page a { color: red; }\n/* end page kit: buttons - x */`;
  const b = `/* page kit: labels - y */\n#collection-${CID} #page pre { color: blue; }\n/* end page kit: labels - y */`;
  const one = mergePageKit(own, `${a}\n\n${b}`);
  assert.ok(one.startsWith(own));
  assert.equal(pageKitOf(one).count, 1);
  const two = mergePageKit(one, a.replace('red', 'green'));
  assert.equal(pageKitOf(two).count, 1);
  assert.match(two, /color: green/); assert.doesNotMatch(two, /color: red/); assert.match(two, /color: blue/);
  assert.ok(two.startsWith(own));
  const three = mergePageKit(two, '', { replace: ['labels - y'] });
  assert.doesNotMatch(three, /color: blue/);
  assert.ok(mergePageKit('', a).startsWith(PAGE_KIT_OPEN));
});

test('code-rules: the tool\'s clean page element is accepted; a dirty one, a script or another page\'s rule is a CODE RULE item', () => {
  const clean = `${PAGE_KIT_OPEN}\n/* page kit: buttons - x */\n#collection-${CID} #page a { color: red; }\n/* end page kit: buttons - x */\n</style>`;
  assert.deepEqual(injectionItems({ page: { headerInjectCode: clean } }, { page: 'new-home', collection: CID }), []);
  // the old tool: any page code injection was a CODE RULE item, also the tool's own
  const other = injectionItems({ page: { headerInjectCode: clean } }, { page: 'new-home', collection: 'ffffffffffffffffffffffff' });
  assert.equal(other.length, 1); assert.match(other[0], /not clean: a selector outside this page/);
  const leak = clean.replace(`#collection-${CID} #page a`, '.sqs-button-element--primary');
  assert.match(injectionItems({ page: { headerInjectCode: leak } }, { page: 'new-home', collection: CID })[0], /selector outside this page/);
  const withScript = `${clean}\n<script>alert(1)</script>`;
  assert.match(injectionItems({ page: { headerInjectCode: withScript } }, { page: 'new-home', collection: CID })[0], /PAGE code injection/);
  const unheaded = clean.replace('page kit: buttons - x', 'buttons - x');
  assert.match(injectionItems({ page: { headerInjectCode: unheaded } }, { page: 'new-home', collection: CID })[0], /not headed "page kit:"/);
  // a page kit element in the SITE injection is never accepted
  assert.equal(injectionItems({ site: { headerInjectCode: clean } }, { page: 'new-home', collection: CID }).length, 1);
});

test('a Custom CSS save on a page-only site: only parts that name a page in every selector', () => {
  const before = '/* old part */\n.x { color: red; }\n/* end old part */';
  assert.deepEqual(siteWideCssParts(before, before), [], 'what is there already stays');
  const scoped = `${before}\n\n/* new page part */\n#collection-${CID} .y { color: blue; }\n/* end new page part */`;
  assert.deepEqual(siteWideCssParts(before, scoped), []);
  const wide = `${before}\n\n/* buttons: site-wide */\n.sqs-button-element--primary { color: blue; }\n/* end buttons: site-wide */`;
  assert.equal(siteWideCssParts(before, wide)[0].heading, 'buttons: site-wide');
});

test('the build of a page-only site sends its gradient cards to the page CSS, never the site Custom CSS', () => {
  assert.ok(gradientCardsJob('home', 'f.css').css, 'a normal site: the site Custom CSS, as before');
  const j = gradientCardsJob('home', 'f.css', { pageOnly: true });
  assert.equal(j.css, undefined); assert.deepEqual(j.pageCss, { add: 'f.css' });
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  assert.match(src, /const lookNew = !pageOnly && /, 'the site-wide kit CSS is never saved by a page-only build');
  assert.match(src, /job\.pageCss = pageCss/);
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(q, /if \(job\.pageCss\) \{[\s\S]*savePageKit\(tab, SITE/);
  const st = fs.readFileSync(path.join(ROOT, 'squarespace', 'site-styles-data.mjs'), 'utf8');
  assert.match(st, /assertNotPageOnly\(siteUrl, 'a Site Styles save'\)/);
});

test('Northwind Delta (mz9f2b3d909e) is a page-only site', () => {
  const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'clients', 'mz9f2b3d909e', 'design', 'layout', 'site.json'), 'utf8'));
  assert.equal(pageOnlyOf(site)?.pageOnly, true);
});

test('the drawings of a page-only site show the page CSS (scoped to the shell\'s page), a normal site the look kit as before', async () => {
  const { drawingLookText, lookKitText } = await import('../scripts/site-kit.mjs');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lpo-')); const d = path.join(dir, 'design');
  fs.mkdirSync(path.join(d, 'layout', 'shell'), { recursive: true });
  fs.writeFileSync(path.join(d, 'site-kit.json'), JSON.stringify({ buttons: BUTTONS }));
  const site = { ...SITE, ...FLAG };
  assert.equal(drawingLookText(site, d), lookKitText(site, d), 'no shell yet: the look kit text');
  fs.writeFileSync(path.join(d, 'layout', 'shell', 'shell.html'), '<html><body id="collection-6b118e516013d575880f2fa0" class="x"><main id="page"></main></body></html>');
  const css = drawingLookText(site, d);
  assert.match(css, /#collection-6b118e516013d575880f2fa0 #page \.sqs-button-element--primary \{ background-color: transparent/);
  assert.deepEqual(pageKitFaults(css, { collection: '6b118e516013d575880f2fa0' }), []);
  assert.equal(drawingLookText(SITE, d), lookKitText(SITE, d), 'a normal site: unchanged');
});
