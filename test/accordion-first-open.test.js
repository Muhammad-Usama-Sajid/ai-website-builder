// Owner 8 Dec 2026 (tool consolidation item 18): "FAQ/accordion: allow the FIRST item to start OPEN
// (native setting)". Squarespace's accordion has isExpandedFirstItem (map row accordion.design). The block list says
// "firstOpen": true; the grid page draws it and carries it, the converter reads it back, the design draws the first
// answer open (as the live script does) and the builder sets the native setting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockStarter } from '../scripts/grid-design.mjs';
import { toList } from '../scripts/html-to-layout.mjs';
import { openAccordionRow } from '../scripts/design-from-layout.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { expandPage } from '../squarespace/layout-list.mjs';

const site = { colours: { palette: { ink: '#0E2A3B', ivory: '#FAF6EE' }, themes: { white: { background: 'ivory', heading: 'ink', body: 'ink', label: 'ink', button: 'ink', buttonText: 'ivory', overlay: 'ink' } }, photoOverlay: 'ink' }, images: {} };
const items = [{ title: 'How long is a visit?', body: 'About an hour.' }, { title: 'Do you take insurance?', body: 'Yes.' }];

test('firstOpen: drawn and carried by the grid page, read back by the converter', () => {
  const h = blockStarter({ type: 'accordion', at: 's1 faq', d: [2, 20, 1, 8], m: [2, 10, 1, 10], items, firstOpen: true }, site);
  assert.match(h, /data-acc="[^"]*&quot;firstOpen&quot;:true/);
  assert.match(h, /class="acc-open"[^>]*>About an hour\.<\/span>/, 'the first answer shows');
  assert.doesNotMatch(h, /Yes\.<\/span>/, 'the other answers stay closed');
  assert.doesNotMatch(blockStarter({ type: 'accordion', at: 's1 faq', d: [2, 20, 1, 8], m: [2, 10, 1, 10], items }, site), /firstOpen|acc-open/, 'without it: all closed');
  const acc = (json) => [{ theme: 'white', bg: 'rgba(0, 0, 0, 0)', rd: 8, rm: 10, blocks: [{ kind: 'accordion', cls: 'fe-block b acc', tag: 'div', d: '1/2/8/20', m: '1/2/10/10', acc: json }] }];
  const r = toList(acc(JSON.stringify({ items, firstOpen: true })), site, { page: 'p', title: 'P' });
  assert.deepEqual(r.faults, []);
  assert.equal(r.list.sections[0].blocks[0].firstOpen, true);
  assert.equal(toList(acc(JSON.stringify({ items })), site, { page: 'p', title: 'P' }).list.sections[0].blocks[0].firstOpen, undefined);
});

test('firstOpen: the design draws the first row open; the builder sets isExpandedFirstItem', () => {
  const row = '<li class="accordion-item"><h4><button class="accordion-item__click-target" aria-expanded="false">Q</button></h4><div class="accordion-item__dropdown" role="region"><div class="accordion-item__description">A</div></div></li>';
  const open = openAccordionRow(row);
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, /class="accordion-item__dropdown accordion-item__dropdown--open"/);
  assert.equal(openAccordionRow(open), open, 'already open: unchanged');
  const ctx = { accordion: { content: { value: { id: 't', value: {} } } }, nativeColor: () => null };
  const b = { type: 'accordion', at: 's1 faq', d: [2, 20, 1, 8], m: [2, 10, 1, 10], items };
  assert.equal(partOf({ ...b, firstOpen: true }, ctx).value.isExpandedFirstItem, true);
  assert.equal(partOf(b, ctx).value.isExpandedFirstItem, false, 'the default stays closed');
});

test('firstOpen: the list check accepts it as true / false only', () => {
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const list = (firstOpen) => expandPage({ page: 'p', sections: [{ rows: { d: 10, m: 12 }, blocks: [{ key: 'faq', type: 'accordion', d: [2, 20, 1, 8], m: [2, 10, 1, 10], items, firstOpen }] }] }, s2);
  const f = (x) => checkExpanded(list(x), s2).faults.filter((t) => /firstOpen|field/.test(t));
  assert.deepEqual(f(true), []);
  assert.ok(f('yes').some((t) => /firstOpen is true or false/.test(t)));
});
