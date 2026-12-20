// THE SITE KIT FIRST (owner 8 Dec 2026, order a): "before any page drawing or build, a kit step sets up the header
// (logo, announcement bar, menu, header button), the text styles, the 3 button styles and the list / accordion / form
// CSS. No page is drawn on a site without its kit." Pure tests (no client data, no site); the live proof was made on the
// practice site (8 Dec 2026: title, logo picture, header button and a CSS part set, checked, then put back).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { headerFromDesign, kitPlan, kitRows, kitOk, kitRefusal, announcementOf, partHashes, KIT_RULE_AT, KIT_PARTS } from '../scripts/site-kit.mjs';
import { identityPatch, editorBody, SERVER_FIELDS } from '../squarespace/site-identity-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESIGN = `<html><body>
<div class="topbar"><div class="wrap"><span>Proud provider</span><span class="mid">Serving the city</span><a href="tel:1">(555) 100</a></div></div>
<header class="hd"><div class="wrap">
  <a href="/" class="brand"><span class="script">Rosa</span><span class="brand-sub">Garden &amp; Studio</span></a>
  <nav><a href="/">Home</a><a href="/services">Services</a><a href="/contact">Contact</a></nav>
  <a class="btn btn-berry sm cta" href="/contact">Book a visit</a>
</div></header><section><h1>Hi</h1></section></body></html>`;
const CSS = '/* list bullets: site-wide - a ring before each point */\n.sqs-html-content ul li::before { color: red; }\n\n/* native component: form - site-wide */\n.sqs-block-form input { border-radius: 30px; }\n';

test('the approved design header gives the title, the logo need, the top line, the menu and the button', () => {
  const h = headerFromDesign(DESIGN);
  assert.equal(h.title, 'Rosa Garden & Studio');
  assert.equal(h.brand.styled, true, 'two text looks in the brand: a picture logo is needed (a site title has one font)');
  assert.equal(h.brand.selector, 'header .brand');
  assert.equal(h.announcement, 'Proud provider | Serving the city | (555) 100');
  assert.deepEqual(h.menu.map((m) => m.title), ['Home', 'Services', 'Contact']);
  assert.deepEqual(h.button, { text: 'Book a visit', href: '/contact' });
  const plain = headerFromDesign('<header><a href="/" class="logo">Rosa Studio</a><nav><a href="/a">A</a></nav></header>');
  assert.equal(plain.brand.styled, false); assert.equal(plain.title, 'Rosa Studio'); assert.equal(plain.button, null); assert.equal(plain.announcement, null);
  const pic = headerFromDesign('<header><a href="/" class="brand"><img src="img/logo.png" alt="Rosa Studio"></a></header>');
  assert.deepEqual(pic.brand.img, { src: 'img/logo.png', alt: 'Rosa Studio' }); assert.equal(pic.title, 'Rosa Studio');
  assert.equal(headerFromDesign('<section>no header</section>'), null);
  // Brightleaf 19 Dec 2026: a star sign before the name and a word look inside the word gave "&#10022; Bright leaf"
  const star = headerFromDesign('<header><a href="/" class="brand"><span class="star">&#10022;</span><span class="ts-h3 word">Bright<em>leaf</em></span></a></header>');
  assert.equal(star.title, 'Brightleaf');
  assert.equal(star.brand.styled, true);
});

test('the kit plan: a logo only when the brand needs one; menu + button from site.json first; styles and CSS parts', () => {
  const header = headerFromDesign(DESIGN);
  const site = { header: { items: [{ title: 'Home', href: '/' }, { title: 'Book', href: '/book' }], button: { text: 'Book now', href: '/book' } } };
  const p = kitPlan({ header, site, foundation: { fonts: 1 }, lookText: CSS, logoFile: 'kit/logo.png', logoHash: 'abc' });
  assert.equal(p.title, 'Rosa Garden & Studio');
  assert.equal(p.logo.file, 'kit/logo.png');
  assert.deepEqual(p.button, { text: 'Book now', href: '/book', variant: 'primary' }, 'the converter\'s site.json header wins');
  assert.deepEqual(p.menu.map((m) => m.title), ['Home', 'Book']);
  assert.ok(p.styles.hash); assert.equal(p.css.headings.length, 2);
  const q = kitPlan({ header: headerFromDesign('<header><a href="/" class="logo">Rosa Studio</a></header>') });
  assert.equal(q.logo, null, 'one text look: the site title alone'); assert.equal(q.button, null); assert.equal(q.styles, null); assert.equal(q.css, null);
  assert.notEqual(kitPlan({ header, site, lookText: CSS }).hash, kitPlan({ header, site, lookText: `${CSS}\n/* pills: x */\n.a{}` }).hash, 'a changed kit file changes the plan');
});

const plan = kitPlan({ header: headerFromDesign(DESIGN), foundation: { a: 1 }, lookText: CSS, logoFile: 'kit/logo.png', logoHash: 'h1' });
const goodLive = { siteTitle: 'Rosa Garden & Studio', logoImageId: 'img9', header: { showButton: true, buttonVariant: 'primary', action: { buttonText: 'Book a visit', href: '/contact' }, borderOptions: { enabled: true, position: 'bottom', thickness: { unit: 'px', value: 1 } } }, stylesDiffs: 0, css: `/* old: x */\n.a{}\n\n${CSS}`, announcement: {} };
const applied = { logo: { hash: 'h1', imageId: 'img9' } };

test('a new site ("Your Site Title", no logo, no button, other styles, no CSS) fails the kit; the bar and menu are notes', () => {
  const rows = kitRows(plan, { siteTitle: 'Your Site Title', logoImageId: null, header: { showButton: false }, stylesDiffs: 7, css: '', announcement: {} }, {});
  const fail = rows.filter((r) => !r.ok && r.blocking).map((r) => r.part);
  assert.deepEqual(fail, ['title', 'logo', 'header button', 'header line', 'text + button styles', 'look kit CSS']); // header line: owner video 14 Dec 2026
  assert.equal(kitOk(rows), false);
  assert.equal(rows.find((r) => r.part === 'announcement bar').blocking, false, 'the bar is locked on a trial site (Core plan): a note');
  assert.equal(rows.find((r) => r.part === 'menu').blocking, false, 'pages join the menu when published (OK PUBLISH)');
  // no title in the design: Squarespace's default title still fails
  const r2 = kitRows(kitPlan({}), { siteTitle: 'Your Site Title' });
  assert.equal(r2.find((r) => r.part === 'title').ok, false);
});

test('a site with the whole kit passes; a changed part, another logo or a wrong button fails', () => {
  assert.equal(kitOk(kitRows(plan, goodLive, applied)), true, kitRows(plan, goodLive, applied).filter((r) => !r.ok).map((r) => r.why).join('; '));
  const changed = { ...goodLive, css: CSS.replace('color: red', 'color: blue') };
  assert.match(kitRows(plan, changed, applied).find((r) => r.part === 'look kit CSS').why, /differ from the kit files/);
  assert.equal(kitOk(kitRows(plan, { ...goodLive, logoImageId: 'other' }, applied)), false);
  assert.equal(kitOk(kitRows(plan, goodLive, { logo: { hash: 'old', imageId: 'img9' } })), false, 'a new logo picture needs a new upload');
  assert.equal(kitOk(kitRows(plan, { ...goodLive, header: { ...goodLive.header, buttonVariant: 'secondary' } }, applied)), false);
  // spaces and the LESS escape do not make a part differ
  assert.equal(partHashes(CSS.replace('{ color: red; }', '{\n    color: red;\n}'))['list bullets: site-wide - a ring before each point'], partHashes(CSS)['list bullets: site-wide - a ring before each point']);
});

test('a kit CSS part that waits for the owner\'s OK is a note, never a fault and never saved by the kit', () => {
  const live = { ...goodLive, css: '/* native component: form - site-wide */\n.sqs-block-form input { border-radius: 30px; }\n' };
  const rows = kitRows(plan, live, applied, { waiting: ['list bullets: site-wide - a ring before each point'] });
  assert.equal(kitOk(rows), true);
  const w = rows.find((r) => r.part === 'look kit CSS (waits)'); assert.equal(w.blocking, false); assert.match(w.why, /OK CSS/);
});

test('the gate: no page is drawn or built without a passed kit check for the CURRENT kit; zz- pages and older sites go on', () => {
  const fresh = { version: 5, startedAt: '2027-01-02T00:00:00.000Z', history: [] };
  assert.match(kitRefusal('c1', 'services', { check: null, plan, version: fresh }), /SITE KIT FIRST.*No kit check yet/);
  assert.match(kitRefusal('c1', 'services', { check: null, plan, version: null }), /SITE KIT FIRST/, 'a new site (no check version yet) is gated');
  assert.match(kitRefusal('c1', 'services', { check: { ok: true, planHash: 'old' }, plan, version: fresh }), /kit changed since its last check/);
  assert.match(kitRefusal('c1', 'services', { check: { ok: false, planHash: plan.hash, rows: [{ part: 'title', ok: false, blocking: true, why: 'x' }] }, plan, version: fresh }), /last kit check failed \(title: x\)/);
  assert.equal(kitRefusal('c1', 'services', { check: { ok: true, planHash: plan.hash }, plan, version: fresh }), null);
  assert.equal(kitRefusal('c1', 'zz-full-test', { check: null, plan, version: fresh }), null, 'practice / test pages');
  const old = { version: 5, startedAt: '2027-01-02T00:00:00.000Z', history: [{ version: 4, startedAt: '2026-12-04T12:00:00.000Z' }] };
  assert.equal(kitRefusal('c1', 'about', { check: null, plan, version: old }), null, `a site first started before ${KIT_RULE_AT} keeps its way of work`);
});

test('the drawing, the design from a list and the build ask the gate; the build saves the SAME kit CSS text', () => {
  const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const f of ['scripts/grid-design.mjs', 'scripts/design-from-layout.mjs', 'squarespace/build-from-layout.mjs']) assert.match(src(f), /kitRefusal\(client, page\)/, f);
  assert.match(src('squarespace/build-from-layout.mjs'), /lookKitText\(r\.site, dir\)/);
  assert.deepEqual(Object.keys(KIT_PARTS), ['title', 'logo', 'logoHeight', 'button', 'headerLine', 'styles', 'css', 'shell']); // logoHeight: 9 Dec 2026; headerLine: 14 Dec 2026
});

test('the announcement bar is read from the page context (not set = an empty object = off)', () => {
  const page = (o) => `<script>Static.SQUARESPACE_CONTEXT = ${JSON.stringify({ websiteSettings: { announcementBarSettings: o } })};</script>`;
  assert.deepEqual(announcementOf(page({})), { enabled: false, text: '' });
  assert.deepEqual(announcementOf(page({ style: 2, text: '<p>Proud provider</p>' })), { enabled: true, text: 'Proud provider' });
  assert.equal(announcementOf('<html></html>'), null);
});

test('the site title and logo save: only the asked fields change; the editor\'s field set is sent (a whole GET is refused)', () => {
  assert.deepEqual(identityPatch({ siteTitle: 'Rosa', logoImageId: 'i1' }), { siteTitle: 'Rosa', logoImageId: 'i1' });
  assert.deepEqual(identityPatch({ mobileLogoImageId: null }), { mobileLogoImageId: null });
  const body = editorBody({ siteTitle: 'Rosa', logoImageId: 'i1', logoImageUrl: '//x', logoImage: { id: 'i1' }, password: 'secret', internalUrl: 'x' });
  assert.equal(body.siteTitle, 'Rosa'); assert.equal(body.logoImageId, 'i1');
  assert.equal('logoImageUrl' in body, false); assert.equal('logoImage' in body, false); assert.equal('internalUrl' in body, false);
  assert.equal(body.password, 'secret', 'a read password is sent back as read (the server masks it)');
  assert.equal(editorBody({}).password, '__MASKED_FIELD__');
  assert.ok(SERVER_FIELDS.test('logoImage.systemDataVariants') && SERVER_FIELDS.test('logoImageUrl') && !SERVER_FIELDS.test('siteTitle'));
  assert.ok(SERVER_FIELDS.test('imageMetadataProcessingEnabled'), 'a new site: the server stores its default false for the field the editor sends as null (12 Dec 2026)');
});

test('the script line is Heading 4: one site-wide part; a look part that made a paragraph style script is left out', async () => {
  const { scriptWordsOf, scriptLinePart, scriptElsewhere, lookKitText, replacedParts, SCRIPT_LINE_HEADING, kitRows } = await import('../scripts/site-kit.mjs');
  const { ownerCssPermission } = await import('../squarespace/owner-permissions.mjs');
  const sw = scriptWordsOf([{ sections: [{ els: [
    { kind: 'text', tag: 'p', font: { family: 'great vibes', size: 40, lineHeight: 46 }, color: [156, 61, 94, 1] },
    { kind: 'text', tag: 'h2', font: { family: 'cormorant garamond', size: 56 }, scriptWords: { family: 'great vibes', color: [156, 61, 94, 1], ratio: 1 } }] }] }]);
  assert.deepEqual(sw, { font: 'Great Vibes', color: '#9C3D5E', ratio: 1, line: 1.15, words: true, lines: 1 });
  const part = scriptLinePart(sw, 'Cormorant Garamond');
  assert.equal(part, `/* ${SCRIPT_LINE_HEADING} */\n.sqs-html-content h4 { font-family: "Great Vibes", cursive; font-weight: 400; font-style: normal; letter-spacing: 0; line-height: 1.15; color: #9C3D5E; }\n`);
  // the owner's final list (8 Dec 2026): another font needs his "OK CSS font" (no standing permission any more)
  assert.equal(ownerCssPermission(SCRIPT_LINE_HEADING, part).ok, false);
  assert.equal(scriptLinePart(sw, 'Great Vibes'), '', 'the heading font is the script font already: nothing to add');
  const p1 = '/* font: Script - Paragraph 1 is the script style */\n.sqs-html-content p.sqsrte-large { font-family: "Great Vibes", cursive !important; }\n';
  const ok = '/* list bullets: site-wide - rings */\n.sqs-html-content ul li::before { color: red; }\n';
  assert.deepEqual(scriptElsewhere(`${p1}\n${ok}`, sw), ['font: Script - Paragraph 1 is the script style']);
  const os = await import('node:os'); const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-')); const dir = path.join(root, 'design');
  fs.mkdirSync(path.join(dir, 'look'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'look', 'kit.css'), `${p1}\n${ok}`);
  fs.writeFileSync(path.join(dir, 'site-kit.json'), JSON.stringify({ scriptWords: sw }));
  fs.writeFileSync(path.join(root, 'foundation.json'), JSON.stringify({ fonts: { headings: { font: 'Cormorant Garamond' } } }));
  const site = { look: { css: ['look/kit.css'] } };
  const text = lookKitText(site, dir);
  assert.doesNotMatch(text, /sqsrte-large/, 'a lead paragraph is never script');
  assert.match(text, /list bullets: site-wide/); assert.match(text, /script line: Heading 4/); assert.match(text, /heading script words/);
  assert.deepEqual(replacedParts(site, dir), ['font: Script - Paragraph 1 is the script style']);
  // the old part still live on a site: a fault until apply removes it
  const plan = { css: { headings: [], parts: {}, replaced: replacedParts(site, dir) }, menu: [] };
  assert.equal(kitRows(plan, { siteTitle: 'X', css: p1 }).find((r) => r.part === 'look kit CSS (old part)').ok, false);
  assert.equal(kitRows(plan, { siteTitle: 'X', css: '' }).find((r) => r.part === 'look kit CSS (left out)').blocking, false);
  fs.rmSync(root, { recursive: true, force: true });
});

// THE SITE'S THREE BUTTON STYLES FROM THE MEASURED DESIGN (owner 8 Dec 2026: "ALL three looks must be native ... Only
// extra looks beyond three (e.g. light pink) use section CSS. The TOOL sets the site's three button styles automatically
// from the measured design ... then re-runs the kit check.")
test('the 3 most used button looks become the 3 native styles; the 4th is an extra look (section CSS)', async () => {
  const { buttonLooksOf, foundationWithButtons } = await import('../scripts/site-kit.mjs');
  const { buttonMapOf, buttonStyleOf, extraButtonLook } = await import('../scripts/design-grid-match.mjs');
  const B = (fill, color, o = {}) => ({ kind: 'button', fill, color, stroke: null, strokeW: 0, radius: 24, h: 48, ...o });
  const berry = [156, 61, 94]; const sage = [65, 89, 74]; const pink = [242, 218, 223]; const white = [255, 253, 249]; const ink = [43, 38, 34];
  const ghost = (c) => B(null, c, { stroke: c, strokeW: 1.5 });
  const page = (els) => ({ sections: [{ els }] });
  const measured = [page([B(berry, white), B(berry, white), ghost(white), B(sage, white)]), page([B(berry, white), ghost(ink), ghost(ink), B(pink, berry)]), page([B(berry, white), ghost(white), B(sage, white)])];
  const looks = buttonLooksOf(measured);
  assert.equal(looks.primary.kind, 'fill'); assert.equal(looks.primary.colour, '#9C3D5E'); assert.equal(looks.primary.count, 4);
  assert.equal(looks.secondary.kind, 'outline', 'the outline (4x, white or ink: its colour follows the theme) is one look');
  assert.equal(looks.tertiary.kind, 'fill'); assert.equal(looks.tertiary.colour, '#41594A', 'the green fill is a NATIVE style, not primary + CSS');
  assert.equal(looks.extra.length, 1); assert.equal(looks.extra[0].colour, '#F2DADF', 'the 4th look (pink) = an extra look');
  assert.equal(buttonLooksOf([page([])]), null);
  // a fill that is not one of the site's 5 colours can never be native: always an extra look, even when used more
  const pinkMore = [...measured, page([B(pink, berry), B(pink, berry)])];
  assert.equal(buttonLooksOf(pinkMore).tertiary.colour, '#F2DADF', 'without the palette the pink (3x) beats the green (2x)');
  const withPal = buttonLooksOf(pinkMore, { palette: ['#FFFDF9', '#FAF5EE', '#9C3D5E', '#41594A', '#2B2622'] });
  assert.equal(withPal.tertiary.colour, '#41594A', 'the light pink is 35 from the paper white: not a site colour');
  assert.deepEqual(withPal.extra.map((l) => l.colour), ['#F2DADF']);
  // the measure maps each button by the same map
  const map = buttonMapOf(looks);
  const pal = {}; const theme = { button: '#9C3D5E', buttonText: '#FFFDF9' };
  assert.equal(buttonStyleOf(B(sage, white), map), 'tertiary');
  assert.equal(buttonStyleOf(ghost(ink), map), 'secondary');
  assert.equal(buttonStyleOf(B(berry, white), map), 'primary');
  assert.equal(extraButtonLook(B(sage, white), theme, pal, map), null, 'the green fill is the native tertiary look');
  assert.equal(extraButtonLook(ghost(white), theme, pal, map), null, 'an outline takes the theme colours');
  assert.deepEqual(extraButtonLook(B(pink, berry), theme, pal, map), { fill: '#F2DADF', text: '#9C3D5E' }, 'the pink = a fill style + section CSS');
  assert.equal(buttonStyleOf(B(sage, white)), 'primary', 'no kit map: the old rule (every fill = primary)');
  // the site styles: Tertiary becomes a green fill in every theme but the green one; a role set for some themes stays theirs
  const foundation = { palette: ['#FFFDF9', '#FAF5EE', '#9C3D5E', '#41594A', '#2B2622'],
    buttons: { Primary: { shape: 'Rounded', fill: 'Fill', outline: '0px', padding: { Top: '1.38em', Right: '2.13em', Bottom: '1.38em', Left: '2.13em' } }, Secondary: { shape: 'Rounded', fill: 'No fill', outline: '1px', padding: { Top: '1.38em', Right: '2.13em', Bottom: '1.38em', Left: '2.13em' } }, Tertiary: { shape: 'Underline', fill: 'No fill', outline: '0px', padding: { Top: '0.3em', Right: '0em', Bottom: '0.3em', Left: '0em' } } },
    themeRoles: { primaryButtonBackgroundColor: { color: 'lightAccent', alpha: 1, themes: ['black-bold'] } } };
  const site = { colours: { palette: { paper: '#FFFDF9', sage: '#41594A', ink: '#2B2622' }, themes: { white: { background: 'paper' }, dark: { background: 'sage' }, 'black-bold': { background: 'ink' } } } };
  const before = JSON.stringify(foundation);
  const { foundation: f, notes } = foundationWithButtons(foundation, looks, site);
  assert.equal(JSON.stringify(foundation), before, 'foundation.json values are never changed in place');
  assert.deepEqual(notes, []);
  assert.equal(f.buttons.Primary.shape, 'Pill'); assert.equal(f.buttons.Primary.fill, 'Fill');
  assert.equal(f.buttons.Secondary.fill, 'No fill'); assert.equal(f.buttons.Secondary.outline, '1.5px');
  assert.equal(f.buttons.Tertiary.fill, 'Fill'); assert.equal(f.buttons.Tertiary.shape, 'Pill');
  assert.deepEqual(f.buttons.Tertiary.padding, foundation.buttons.Primary.padding, 'an underline style that becomes a box gets the box padding');
  assert.deepEqual(f.themeRoles.tertiaryButtonBackgroundColor, { color: 'darkAccent', alpha: 1, themes: ['white', 'black-bold'] }, 'not in the green theme itself');
  assert.deepEqual(f.themeRoles.tertiaryButtonTextColor, { color: 'white', alpha: 1, themes: ['white', 'black-bold'] });
  assert.deepEqual(f.themeRoles.primaryButtonBackgroundColor, { color: 'accent', alpha: 1, themes: ['white', 'dark', 'black-bold'] });
  assert.deepEqual(f.themeRoles['black-bold'].primaryButtonBackgroundColor, { color: 'lightAccent', alpha: 1 }, 'the foundation\'s own value for one theme stays (it wins there)');
  assert.equal(foundationWithButtons(foundation, null, site).foundation, foundation, 'no measured looks: the foundation as it is');
  const odd = foundationWithButtons(foundation, { ...looks, tertiary: { ...looks.tertiary, colour: '#00FF00' } }, site);
  assert.match(odd.notes[0], /tertiary: the fill #00FF00 is not one of the site's 5 colours/);
  // a TEXT button keeps its own words colour (14 Dec 2026: a berry underlined link drew in the theme's ink)
  const txt = foundationWithButtons(foundation, { ...looks, tertiary: { kind: 'text', text: '#9C3D5E', radius: 0, h: 30, count: 3 } }, site).foundation;
  assert.equal(txt.buttons.Tertiary.shape, 'Underline');
  assert.deepEqual(txt.themeRoles.tertiaryButtonTextColor, { color: 'accent', alpha: 1, themes: ['white', 'dark', 'black-bold'] }, 'the old way left the text button the theme colour');
  assert.equal(txt.themeRoles.tertiaryButtonBackgroundColor, undefined, 'a text button has no fill role');
  assert.equal(txt.buttons.Tertiary.outline, '0px', 'a plain text button has no underline');
  // an UNDERLINED text button: the underline = the outline width (1px) in the words' colour (the old way: 0px, no line)
  const under = buttonLooksOf([page([B(null, berry, { underline: true }), B(null, berry, { underline: true }), B(null, berry)])]);
  assert.equal(under.tertiary.kind, 'text'); assert.equal(under.tertiary.underline, true); assert.equal(under.primary, null, 'a text look is never Primary');
  const u = foundationWithButtons(foundation, { tertiary: { ...under.tertiary } }, site).foundation;
  assert.equal(u.buttons.Tertiary.outline, '1px');
  assert.deepEqual(u.themeRoles.tertiaryButtonBackgroundColor, { color: 'accent', alpha: 1, themes: ['white', 'dark', 'black-bold'] });
  // an OUTLINE button in ONE colour (14 Dec 2026: red outlines drew in the theme's black): frame + words = that colour
  assert.equal(looks.secondary.oneColour, undefined, 'white on dark + ink on light = follows the theme');
  assert.equal(f.themeRoles.secondaryButtonBackgroundColor, undefined, 'a theme-following outline keeps the site colours');
  const redOut = buttonLooksOf([page([ghost(berry), ghost(berry), B(sage, white)])]);
  assert.equal(redOut.secondary.kind, 'outline'); assert.equal(redOut.secondary.oneColour, true);
  assert.equal(redOut.primary.kind, 'fill', 'the fill = Primary even when the outline is used more');
  const ro = foundationWithButtons(foundation, { secondary: redOut.secondary }, site).foundation;
  assert.deepEqual(ro.themeRoles.secondaryButtonBackgroundColor, { color: 'accent', alpha: 1, themes: ['white', 'dark', 'black-bold'] }, 'the old way left the outline the theme colour');
  const { colourPlanCss } = await import('../scripts/design-from-layout.mjs');
  assert.match(colourPlanCss(site.colours, txt), /\[data-section-theme="white"\][^}]*--tertiaryButtonTextColor: #9C3D5E;/, 'the drawing paints the kit\'s text button colour');
  // the kit plan carries the map; the check shows it (a note) and diffs the site styles WITH the measured buttons
  const plan = kitPlan({ site: {}, foundation: f, buttons: looks });
  const rows = kitRows(plan, { siteTitle: 'Rosa', stylesDiffs: 0 });
  const r = rows.find((x) => x.part === 'button styles');
  assert.ok(r && r.ok && !r.blocking);
  assert.match(r.why, /primary = fill #9C3D5E \(4x\), secondary = outline \(4x\), tertiary = fill #41594A \(2x\).*extra looks by section CSS: fill #F2DADF \(1x\)/);
  assert.notEqual(kitPlan({ site: {}, foundation }).hash, plan.hash, 'new measured buttons = a new plan: the kit check runs again before any drawing');
});

// A TEXT LOOK IS ALWAYS TERTIARY (15 Dec 2026, Northwind Home: 7 text links beat 2 fills by count, so the text look became
// Primary and the fill Tertiary; owner 10 Dec: a text button is always Tertiary)
test('button looks: a text look is Tertiary, a fill Primary, an outline Secondary, whatever the counts', async () => {
  const { buttonLooksOf } = await import('../scripts/site-kit.mjs');
  const { buttonMapOf, buttonStyleOf } = await import('../scripts/design-grid-match.mjs');
  const gold = [233, 201, 149]; const ink = [43, 38, 34];
  const fill = () => ({ kind: 'button', fill: gold, color: ink, stroke: null, strokeW: 0, radius: 4, h: 48 });
  const link = () => ({ kind: 'button', fill: null, color: ink, stroke: null, strokeW: 0, radius: 0, h: 24, underline: true });
  const ghost = () => ({ kind: 'button', fill: null, color: ink, stroke: ink, strokeW: 1, radius: 4, h: 48 });
  const page = (els) => ({ sections: [{ els }] });
  const northwind = buttonLooksOf([page([...Array.from({ length: 7 }, link), fill(), fill()])]);
  assert.equal(northwind.primary.kind, 'fill', 'the old way: the text look (7x) was Primary'); assert.equal(northwind.primary.colour, '#E9C995');
  assert.equal(northwind.tertiary.kind, 'text', 'the old way: the fill was Tertiary'); assert.equal(northwind.tertiary.count, 7);
  assert.equal(northwind.secondary, null); assert.deepEqual(northwind.extra, []);
  const map = buttonMapOf(northwind);
  assert.equal(buttonStyleOf(fill(), map), 'primary'); assert.equal(buttonStyleOf(link(), map), 'tertiary');
  // with an outline (used most of all): still fill = Primary, outline = Secondary, text = Tertiary
  const three = buttonLooksOf([page([...Array.from({ length: 5 }, ghost), ...Array.from({ length: 4 }, link), fill()])]);
  assert.deepEqual([three.primary.kind, three.secondary.kind, three.tertiary.kind], ['fill', 'outline', 'text']);
  // text + 2 fill colours, no outline: the 2nd fill takes the empty Secondary
  const sage = [65, 89, 74];
  const twoFills = buttonLooksOf([page([link(), link(), link(), fill(), fill(), { ...fill(), fill: sage }])]);
  assert.deepEqual([twoFills.primary.colour, twoFills.secondary.colour, twoFills.tertiary.kind], ['#E9C995', '#41594A', 'text']);
});

// THE PAGE SHELL (8 Dec 2026, Stacy Services: the drawing used the shell's OLD site.css, Paragraph 1 46px instead of the
// kit's 19px; its rows grew, the step titles slid under the photos and the card titles out of their cards)
test('the page shell must hold the site\'s current style sheet: an older one fails the kit; apply makes it again', async () => {
  const { siteCssOf } = await import('../scripts/site-kit.mjs');
  const link = (v) => `<link rel="stylesheet" href="https://static1.squarespace.com/static/versioned-site-css/6b0e/17/5c5a/6b0e/${v}/site.css?nocustom=true">`;
  assert.equal(siteCssOf(link(1860)), 'versioned-site-css/6b0e/17/5c5a/6b0e/1860/site.css');
  assert.equal(siteCssOf('<html>no sheet</html>'), null);
  const plan = kitPlan({ site: {} });
  const shell = (live) => kitRows(plan, { siteTitle: 'Rosa', ...live }).find((r) => r.part === 'page shell');
  assert.equal(shell({}), undefined, 'not read: no row');
  const same = shell({ siteCss: siteCssOf(link(1861)), shellCss: siteCssOf(link(1861)) });
  assert.ok(same.ok);
  const old = shell({ siteCss: siteCssOf(link(1861)), shellCss: siteCssOf(link(1860)) });
  assert.ok(!old.ok && old.blocking); assert.match(old.why, /OLDER style sheet/);
  assert.ok(!kitOk([old]));
  const none = shell({ siteCss: siteCssOf(link(1861)), shellCss: null });
  assert.ok(!none.ok && none.blocking); assert.match(none.why, /no page shell/);
  const unknown = shell({ siteCss: null, shellCss: siteCssOf(link(1860)) });
  assert.ok(unknown.ok && !unknown.blocking, 'the live sheet not found: a note');
  assert.equal(KIT_PARTS.shell, 'page shell');
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'site-kit.mjs'), 'utf8');
  assert.match(src, /bad\.has\('text \+ button styles'\) \|\| bad\.has\('look kit CSS'\) \|\| bad\.has\('page shell'\)[\s\S]{0,200}captureShell\(client/, 'apply makes the shell again after the styles or the CSS change');
});
