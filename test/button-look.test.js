// EXTRA BUTTON LOOKS (owner 8 Dec 2026, order e): "map the design's button looks to the 3 native styles (primary /
// secondary / tertiary); extra looks (e.g. a light pink button) via section CSS." The look rides from the grid page to
// the list and is built as section CSS (squarespace/build-from-layout.mjs buttonLookPart; test/design-grid-match.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockStarter } from '../scripts/grid-design.mjs';
import { toList } from '../scripts/html-to-layout.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { expandPage } from '../squarespace/layout-list.mjs';

const site = { colours: { palette: { ink: '#0E2A3B', ivory: '#FAF6EE' }, themes: { white: { background: 'ivory', heading: 'ink', body: 'ink', label: 'ink', button: 'ink', buttonText: 'ivory', overlay: 'ink' } }, photoOverlay: 'ink' }, images: {} };
const look = { fill: '#F2DADF', text: '#9C3D5E' };

test('an extra button look: drawn on the grid page, read back by the converter, accepted by the list check', () => {
  const h = blockStarter({ type: 'button', at: 's1 book', d: [2, 8, 1, 2], m: [2, 10, 1, 2], text: 'Book', href: '/contact', style: 'primary', look }, site);
  assert.match(h, /data-look="\{&quot;fill&quot;:&quot;#F2DADF&quot;,&quot;text&quot;:&quot;#9C3D5E&quot;\}"/);
  assert.match(h, /style="background-color:#F2DADF !important;border-color:#F2DADF !important;color:#9C3D5E !important;"/);
  const sec = (o) => [{ theme: 'white', bg: 'rgba(0, 0, 0, 0)', rd: 8, rm: 10, blocks: [{ kind: 'button', cls: 'fe-block b btn-b', tag: 'div', d: '1/2/2/8', m: '1/2/2/10', btnCls: 'btn pri sqs-button-element--primary', text: 'Book', href: '/contact', justify: 'flex-start', ...o }] }];
  const r = toList(sec({ look: JSON.stringify(look) }), site, { page: 'p', title: 'P' });
  assert.deepEqual(r.list.sections[0].blocks[0].look, look);
  assert.equal(toList(sec({}), site, { page: 'p', title: 'P' }).list.sections[0].blocks[0].look, undefined);
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const f = (lk) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 4, m: 4 }, blocks: [{ key: 'b', type: 'button', d: [2, 8, 1, 2], m: [2, 10, 1, 2], text: 'Book', href: '/contact', look: lk }] }] }, s2), s2).faults.filter((t) => /look|field/.test(t));
  assert.deepEqual(f(look), []);
  assert.ok(f({ fill: 'pinkish' }).some((t) => /look \{ fill\?, text\?, border\? \}/.test(t)));
});

// 13 Dec 2026 (built check, alexmorgan Services): a words-only look forced the colour with !important also on the
// hover fill of a text / outline button (blue words on blue: contrast 1.0). It now stays off the hover.
test('a words-only button look is kept off the hover; a filled look stays as it was', async () => {
  const { buttonLookPart } = await import('../squarespace/build-from-layout.mjs');
  const x = { page: 'p', sections: [{ blocks: [{ type: 'button', style: 'secondary', href: '/contact', look: { text: '#123456' } }, { type: 'button', style: 'primary', href: '/apply', look }] }] };
  const part = buttonLookPart(x, ['s1']);
  assert.match(part, /\.sqs-button-element--secondary\[href\$="\/contact"\]:not\(:hover\):not\(:focus\) \{ color: #123456 !important; \}/);
  assert.match(part, /\.sqs-button-element--primary\[href\$="\/apply"\] \{ background-color/);
});

// 15 Dec 2026 (Northwind Afterglow, page-only live site): the page kit's hovers have no fill, so a words-only look kept off
// the hover left gold words dark on a dark card (contrast 6.9 -> 1.3). On a page-only site the look stays on hover.
test('a words-only button look stays on the hover on a page-only live site', async () => {
  const { buttonLookPart } = await import('../squarespace/build-from-layout.mjs');
  const x = { page: 'p', sections: [{ blocks: [{ type: 'button', style: 'secondary', href: '/profile', look: { text: '#E9C995' } }] }] };
  const part = buttonLookPart(x, ['s7'], { liveSite: { pageOnly: true } });
  assert.match(part, /\.sqs-button-element--secondary\[href\$="\/profile"\] \{ color: #E9C995 !important; \}/);
  assert.doesNotMatch(part, /:not\(:hover\)/);
});

// 19 Dec 2026 (Northwind 2 Research Library s2): the design's OUTLINE buttons are petrol on ivory, the site's outline style
// is gold; a words-only look left the frame gold (BUTTON frame: design #142F3D, grid #B99A70). "border" colours the frame.
test('an outline button look can set its frame colour (border), drawn, checked and built', async () => {
  const lk = { text: '#142F3D', border: '#142F3D' };
  const h = blockStarter({ type: 'button', at: 's1 pdf', d: [2, 8, 1, 2], m: [2, 10, 1, 2], text: 'View PDF', href: '/contact', style: 'secondary', look: lk }, site);
  assert.match(h, /style="border-color:#142F3D !important;color:#142F3D !important;"/);
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const f = (l) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 4, m: 4 }, blocks: [{ key: 'b', type: 'button', d: [2, 8, 1, 2], m: [2, 10, 1, 2], text: 'Book', href: '/contact', look: l }] }] }, s2), s2).faults.filter((x) => /look|field/.test(x));
  assert.deepEqual(f(lk), []);
  const { buttonLookPart } = await import('../squarespace/build-from-layout.mjs');
  const part = buttonLookPart({ page: 'p', sections: [{ blocks: [{ type: 'button', style: 'secondary', href: '/contact', look: lk }] }] }, ['s1']);
  // (19 Dec 2026, 13:00 UTC build: the old part kept the look off the hover = gold words on ivory on hover, contrast 1.9)
  assert.match(part, /\.sqs-button-element--secondary\[href\$="\/contact"\] \{ background-color: transparent !important; border-color: #142F3D !important; color: #142F3D !important; \}/);
  assert.doesNotMatch(part, /:not\(:hover\)/, 'an outline look keeps its words and frame on hover');
});

// 19 Dec 2026 (samleedesign Contact): the design's form submit is a filled Emerald button, but the native form button
// takes the site's Primary (gold). Before: a form block had no look, so the form button stayed gold. Now a form carries a
// look like a button: read back by the converter, written in the page's button look part for its submit button.
test('a form block carries a button look for its submit button', async () => {
  const { buttonLookPart } = await import('../squarespace/build-from-layout.mjs');
  const fl = { fill: '#0F3B2E', text: '#F7EFE4' };
  const part = buttonLookPart({ page: 'p', sections: [{ blocks: [{ type: 'form', form: 'contact', look: fl }] }] }, ['s2']);
  assert.match(part, /section\[data-section-id="s2"\] \.sqs-button-element--primary\.form-submit-button, section\[data-section-id="s2"\] \.sqs-button-element--secondary\.form-submit-button, section\[data-section-id="s2"\] \.sqs-button-element--tertiary\.form-submit-button \{ background-color: #0F3B2E !important; border-color: #0F3B2E !important; color: #F7EFE4 !important; \}/);
  // the save queue's hidden-styling guard lets it through: it is inside the owner's "button look" permission
  const { ownerCssPermission } = await import('../squarespace/owner-permissions.mjs');
  const live = buttonLookPart({ page: 'p', sections: [{ blocks: [{ type: 'form', form: 'contact', look: fl }] }] }, ['6b263b8c0a1f']);
  const head = /\/\* (.*?) \*\//.exec(live)[1]; const body = live.replace(/^\/\*.*?\*\/\n/, '');
  assert.equal(ownerCssPermission(head, body).ok, true, ownerCssPermission(head, body).why);
  assert.equal(buttonLookPart({ page: 'p', sections: [{ blocks: [{ type: 'form', form: 'contact' }] }] }, ['s2']), '', 'no look = no part');
  const fsite = { ...site, forms: { contact: { id: 'f1' } } };
  const sec = (o) => [{ theme: 'white', bg: 'rgba(0, 0, 0, 0)', rd: 8, rm: 10, blocks: [{ kind: 'form', form: 'contact', cls: 'fe-block b form-b', tag: 'div', d: '1/2/6/12', m: '1/2/8/10', ...o }] }];
  assert.deepEqual(toList(sec({ look: JSON.stringify(fl) }), fsite, { page: 'p', title: 'P' }).list.sections[0].blocks[0].look, fl);
  const s2 = { units: {}, look: { css: [], code: {} }, images: {}, forms: { contact: { id: 'f1' } } }; // (the kit part check is not this test's point)
  const faults = checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 8, m: 8 }, blocks: [{ key: 'f', type: 'form', form: 'contact', d: [2, 12, 1, 6], m: [2, 10, 1, 8], look: fl }] }] }, s2), s2).faults;
  assert.deepEqual(faults.filter((t) => /"look"|look \{/.test(t)), [], 'the list check accepts a form look');
  const { formLookDrawn } = await import('../scripts/grid-design.mjs');
  assert.match(formLookDrawn('<button type="submit">Send</button>', fl), /<button type="submit" style="background-color:#0F3B2E !important;border-color:#0F3B2E !important;color:#F7EFE4 !important">/);
});
