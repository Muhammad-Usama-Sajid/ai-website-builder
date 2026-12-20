// Owner 8 Dec 2026 (tool consolidation item 24): "Live check false fault: different accordions reported as 'the same
// block' (it reads the wrong field). Fix it." Squarespace stores an accordion's rows in value.accordionItems; the live
// check read value.items (always empty), so two different FAQs in one section were "the same block 2 times".
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentOf, liveCheckFaults } from '../squarespace/live-check.mjs';

const acc = (id, rows) => ({ id, definitionName: 'website.components.accordion', value: { accordionIconType: 'plus', accordionItems: rows.map(([title, d]) => ({ title, description: `<p>${d}</p>` })) } });
const at = (v, c1, c2) => ({ content: { value: v }, layout: { desktop: { start: { x: c1 - 1, y: 0 }, end: { x: c2 - 2, y: 4 } }, mobile: { start: { x: 0, y: c1 }, end: { x: 7, y: c1 + 4 } } } });
const sec = (...g) => ({ fluidEngineContext: { gridContents: g } });
const list = (n) => ({ blocks: Array.from({ length: n }, () => ({ type: 'accordion' })) });

test('two DIFFERENT accordions in one section are two blocks, not "the same block"', () => {
  const a = acc('a1', [['Visits?', 'An hour.'], ['Insurance?', 'Yes.']]); const b = acc('b2', [['Birth plan?', 'We help.']]);
  assert.notEqual(contentOf(a), contentOf(b));
  assert.match(contentOf(a), /visits\?/, 'its rows are read (accordionItems)');
  const f = liveCheckFaults([sec(at(a, 2, 12), at(b, 14, 24))], [list(2)]);
  assert.deepEqual(f.filter((t) => /same block/.test(t)), []);
});

test('the SAME accordion twice is still a fault; an accordion without rows is only itself', () => {
  const a = acc('a1', [['Visits?', 'An hour.']]); const twin = acc('a2', [['Visits?', 'An hour.']]);
  assert.ok(liveCheckFaults([sec(at(a, 2, 12), at(twin, 14, 24))], [list(2)]).some((t) => /the same block 2 times \(accordion:/.test(t)));
  assert.notEqual(contentOf(acc('e1', [])), contentOf(acc('e2', [])));
});
