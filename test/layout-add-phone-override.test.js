// 2 Dec 2026 (TEST SITE Quillmoor): a block ADDED by a quick.mjs job is a copy of a block of the same kind on the
// page. layout-changes.mjs reset the copy's desktop transforms but kept its PHONE transforms
// (value.breakpointOverrides.system_mobile), so new code blocks copied from a block with a 9px phone offset all sat
// 9px low on phones. Fails on the old code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';

const T = (dy) => ({ offset: { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: dy } } });
const codeCell = () => ({
  content: { value: { id: 'yui_3_17_2_1_111_222', definitionName: 'website.components.code', value: { html: '<p>x</p>', wysiwyg: { engine: 'code', source: '<p>x</p>' }, transforms: T(5), breakpointOverrides: { system_mobile: { transforms: T(9) } } } } },
  layout: { desktop: { start: { x: 1, y: 0 }, end: { x: 5, y: 1 }, zIndex: 1, visible: true }, mobile: { start: { x: 1, y: 0 }, end: { x: 5, y: 1 }, zIndex: 1, visible: true } },
});
const doc = () => ({ regions: [{ sections: [{ id: 'secAAA', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: { rows: 9 }, desktop: { rows: 9 } } }, gridContents: [codeCell()] } }] }] });

test('an added block does not keep the phone offset of the block it was copied from', () => {
  const d = doc();
  applyLayoutChanges(d, { sections: [{ n: 1, add: [{ type: 'code', d: [2, 6, 4, 5], m: [2, 6, 4, 5], html: '<div>new</div>' }] }] });
  const added = d.regions[0].sections[0].fluidEngineContext.gridContents.find((g) => g.content.value.value.html === '<div>new</div>');
  assert.ok(added, 'the block was added');
  const v = added.content.value.value;
  assert.equal(v.transforms.offset.y.value, 0, 'desktop offset reset');
  assert.equal(v.breakpointOverrides?.system_mobile?.transforms?.offset?.y?.value ?? 0, 0, 'phone offset reset');
});

test('a job that asks for a phone offset still gets it', () => {
  const d = doc();
  applyLayoutChanges(d, { sections: [{ n: 1, add: [{ type: 'code', d: [2, 6, 4, 5], m: [2, 6, 4, 5], html: '<div>b</div>', value: { breakpointOverrides: { system_mobile: { transforms: T(7) } } } }] }] });
  const v = d.regions[0].sections[0].fluidEngineContext.gridContents.find((g) => g.content.value.value.html === '<div>b</div>').content.value.value;
  assert.equal(v.breakpointOverrides.system_mobile.transforms.offset.y.value, 7);
});
