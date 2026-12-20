// HIDDEN CSS IN THE SITE CUSTOM CSS (owner, 3 Dec 2026: "is there any hidden css or script yet?"). The CODE RULE judged
// only code blocks; on Wellness the site Custom CSS held the "New Research Education" part 4 times (43k characters) and
// "New <page>" parts that restyled native buttons, text sizes and text links with !important. Since 3 Dec 2026:
// (a) the finish gate's code step lists every rule naming the page's sections / blocks that sets anything other than a
//     gradient, photo shade / shadow or hover, and every part that is there twice (code-rules.mjs pageCssItems);
// (b) the CSS GUARD (recipes/native-component-css.mjs cssAddCheck) refuses a copy of a part and non-gradient
//     properties in a "New <page>" part;
// (c) scripts/code-audit.mjs prints the page's Custom CSS parts.
// Every test here fails on the old code (the functions did not exist, or the old guard passed the parts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cssRules, pageCssItems, pageCssFault, buttonOrLink, partKey } from '../squarespace/code-rules.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';
import { cssAddCheck } from '../squarespace/recipes/native-component-css.mjs';
import { codeStep } from '../squarespace/finish-page.mjs';
import { pageIds, pageCssParts } from '../scripts/code-audit.mjs';

const S = 'sec111'; const OTHER = 'sec999';
const gradient = `/* New Research Education > section gradients like the design (owner method; 2 Dec 2026) */
section[data-section-id="${S}"] .section-background::after{content:"";position:absolute;top:0;right:0;bottom:0;left:0;pointer-events:none;background:linear-gradient(90deg,#000 0%,#fff 100%)}
section[data-section-id="${S}"] .fe-block:has(img[src*="research-bio"],img[data-src*="research-bio"]) .sqs-block-content{position:relative;box-shadow:0 30px 60px -30px rgba(0,0,0,.4);border-radius:16px}
section[data-section-id="${S}"] .fe-block:has(img[src*="research-bio"]) img{transition:transform .6s}
section[data-section-id="${S}"] .fe-block:has(img[src*="research-bio"]):hover img{transform:scale(1.04)}`;
const buttons = `/* New Healthy Aging > section gradients, buttons, card photos and text links like the design (2 Dec 2026) */
section[data-section-id="${S}"] .sqs-block-button-element{display:inline-flex !important;padding:0 30px !important;font-size:17px !important}
@media (max-width:767px){section[data-section-id="${S}"] .sqs-html-content a{color:#BF602E !important;font-weight:500}}
section[data-section-id="${S}"] h2{font-size:44px !important;line-height:1.1}`;
const siteWide = `/* native component: accordion - site-wide, every accordion block on the site */
.sqs-block-accordion .accordion-item__title{font-size:22px}`;
const otherPage = `/* New Home > text sizes */
section[data-section-id="${OTHER}"] h2{font-size:50px}`;

test('(a) the gate lists page rules that restyle buttons, text sizes and text links; gradients, shades, shadows and hover pass', () => {
  const css = [gradient, buttons, siteWide, otherPage].join('\n');
  const items = pageCssItems(cssParts(css), { ids: { sections: [S], blocks: [] }, page: 'x' });
  assert.equal(items.length, 1, items.join('\n'));
  assert.match(items[0], /^CODE RULE page Custom CSS \[part "New Healthy Aging/);
  assert.match(items[0], /font-size/);
  assert.match(items[0], /button \/ link padding/);
  // the gradient part, the site-wide accordion part and the other page's part are not this page's items
  assert.doesNotMatch(items.join('\n'), /Research Education|native component|New Home/);
});

test('(a) a part that is in the Custom CSS 4 times is one CODE RULE item of its page (keep ONE)', () => {
  const css = [gradient, gradient, gradient, gradient.replace('(owner method; 2 Dec 2026)', '(owner method; 2 Dec 2026; part 3: + study text links)')].join('\n');
  const items = pageCssItems(cssParts(css), { ids: { sections: [S] }, page: 'research-education' });
  assert.equal(items.length, 1, items.join('\n'));
  assert.match(items[0], /^CODE RULE page Custom CSS copies .* 4 times/);
});

test('(a) an owner-approved part (design/allowed-code.json match + his words) is not listed', () => {
  const allowed = [{ kind: 'code', page: 'x', match: 'New Healthy Aging > section gradients, buttons', ownerDecision: 'owner, 3 Dec 2026: ok' }];
  assert.deepEqual(pageCssItems(cssParts(buttons), { ids: { sections: [S] }, page: 'x', allowed }), []);
  assert.equal(pageCssItems(cssParts(buttons), { ids: { sections: [S] }, page: 'x', allowed: [{ ...allowed[0], ownerDecision: '' }] }).length, 1);
});

test('(a) block ids and LESS nesting are judged too', () => {
  const less = `/* about page */\nsection[data-section-id="${S}"]{\n  .sqs-block-image{ transition: all .2s; &:hover{ filter: brightness(110%); } }\n  p{ color: red; }\n}`;
  const rules = cssRules(less);
  assert.ok(rules.some((r) => r.selectors[0] === `section[data-section-id="${S}"] .sqs-block-image:hover` && r.props[0][0] === 'filter'));
  const items = pageCssItems(cssParts(less), { ids: { sections: [S] }, page: 'x' });
  assert.equal(items.length, 1); assert.match(items[0], /set color/);
  const byBlock = pageCssItems(cssParts('/* New X > card sizes */\n.fe-block-b77 .sqs-block-content{padding:20px}'), { ids: { blocks: ['b77'] }, page: 'x' });
  assert.equal(byBlock.length, 1);
});

test('the property judge: gradients / overlays / shadows / hover yes; fonts, padding, colours, buttons, links no', () => {
  const sel = `section[data-section-id="${S}"] .fe-block`;
  assert.equal(pageCssFault(`${sel}::after`, 'height', '100%'), null);
  assert.equal(pageCssFault(sel, 'background', 'linear-gradient(#000,#fff)'), null);
  assert.equal(pageCssFault(sel, 'box-shadow', '0 2px 4px #000'), null);
  assert.equal(pageCssFault(`${sel}:hover img`, 'transform', 'scale(1.04)'), null);
  assert.equal(pageCssFault(sel, 'transform', 'translateY(9px)'), 'transform');
  assert.equal(pageCssFault(sel, 'font-size', '17px'), 'font-size');
  assert.equal(pageCssFault(sel, 'color', '#fff'), 'color');
  assert.equal(pageCssFault(sel, 'background-color', '#fff'), 'background-color');
  assert.ok(buttonOrLink(`${sel} .sqs-block-button-element`));
  assert.ok(buttonOrLink(`${sel} p a`));
  assert.ok(!buttonOrLink(`${sel}:has(img[src*="a b"]) img`));
  assert.match(pageCssFault(`${sel} .sqs-block-button-element::after`, 'background', 'linear-gradient(#000,#fff)'), /button/);
  assert.equal(partKey('New X > section gradients (note; part 3)'), 'new x > section gradients');
});

test('(b) the CSS GUARD refuses a copy of a part already in the Custom CSS (replace it) and non-gradient properties in a "New <page>" part', () => {
  const existing = `${gradient}\n${siteWide}\n`;
  const copy = cssAddCheck(gradient, { cssParts, existing });
  assert.equal(copy.ok, false); assert.match(copy.parts[0].why, /already in the Custom CSS.*REPLACE/);
  // after the job's "replace" removed it, the same part is fine
  assert.equal(cssAddCheck(gradient, { cssParts, existing: siteWide }).ok, true);
  const b = cssAddCheck(buttons, { cssParts, existing: siteWide });
  assert.equal(b.ok, false); assert.match(b.parts[0].why, /may only set gradients/);
  assert.equal(cssAddCheck(otherPage, { cssParts }).ok, false);
});

test('(b) quick.mjs gives the guard the CSS the part goes into', () => {
  const src = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..', 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(src, /cssAddCheck\(add, \{ cssParts, existing: cssNew \}\)/);
});

test('(a) the finish gate code step adds the page CSS items; a CSS that was not read is never a pass', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-css-'));
  const write = (obj) => async (file, args) => { fs.writeFileSync(args[args.indexOf('--json') + 1], JSON.stringify(obj)); return { ok: true, out: '', err: '' }; };
  const items = await codeStep('https://site.example', 'nobody', 'x', 'new-x', dir, { runner: write({ 'new-x': [], __css: buttons, __inject: { site: {}, pages: {} }, __ids: { 'new-x': { sections: [S], blocks: [] } } }) });
  assert.equal(items.length, 1); assert.match(items[0], /^CODE RULE page Custom CSS/);
  const none = await codeStep('https://site.example', 'nobody', 'x', 'new-x', dir, { runner: write({ 'new-x': [], __inject: { site: {}, pages: {} } }) });
  assert.equal(none.length, 1); assert.match(none[0], /^CODE RULE page Custom CSS NOT READ/);
});

test('(c) code-audit knows the page ids and prints its Custom CSS parts', () => {
  const doc = { regions: [{ sections: [{ id: S, fluidEngineContext: { gridContents: [{ content: { value: { id: 'b1' } } }] } }] }] };
  assert.deepEqual(pageIds(doc, 'c1'), { sections: [S], blocks: ['b1'], collection: 'c1' });
  const rows = pageCssParts(cssParts([gradient, gradient, buttons, otherPage].join('\n')), pageIds(doc));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].copies, 2); assert.equal(rows[0].faults, 0);
  assert.ok(rows[1].faults > 0);
  const src = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..', 'scripts', 'code-audit.mjs'), 'utf8');
  assert.match(src, /site Custom CSS parts on this page/);
  assert.match(src, /judged once, not per page/);
});
