// FORMS LIVE ON THE SAMPLES PAGE (owner, 8 Dec 2026; proven on the practice site the same day): removing the block a
// form was made in deletes the form (and the pages pointing at it lose their form); removing a block that only points
// at a form keeps it. form-fields.mjs used to need exactly one form per page, so the samples page could hold only one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formIdsOf, pickFormId } from '../squarespace/form-fields.mjs';

const block = (formId) => ({ content: { value: { value: formId ? { formId } : { html: '<p>x</p>' } } } });
const doc = (...secs) => ({ regions: [{ sections: secs.map((ids) => ({ fluidEngineContext: { gridContents: ids.map(block) } })) }] });

test('the form ids of a page, in page order (array or keyed grid contents)', () => {
  assert.deepEqual(formIdsOf(doc([null, 'f1'], ['f2'])), ['f1', 'f2']);
  const keyed = { regions: [{ sections: [{ fluidEngineContext: { gridContents: { 0: block('f9'), 1: block(null) } } }] }] };
  assert.deepEqual(formIdsOf(keyed), ['f9']);
});

test('one form: taken without naming it', () => {
  assert.equal(pickFormId(doc(['f1'])), 'f1');
});

test('the samples page with two forms: --form names the one (the old way refused the page)', () => {
  const d = doc(['f1'], ['f2']);
  assert.equal(pickFormId(d, 'f2'), 'f2');
  assert.throws(() => pickFormId(d), /name the one to set with --form/);
  assert.throws(() => pickFormId(d, 'f3'), /not on this page/);
});
