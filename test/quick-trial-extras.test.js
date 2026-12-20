// quick.mjs's TRY shows what the save will show (3 Dec 2026, Wellness native text): the section ROW counts, a block's
// phone HIDE and an added COPY of a block. Before, these were "not shown in the try": a good job was refused for false
// faults (texts past a section's end, a phone twin's desktop html tried at 360px) and native-text needed 3 saves
// (rows first R, then A and B). These tests fail on the old code (no trialExtras; applyTrial took no extras).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trialExtras, sectionStyleClasses } from '../squarespace/layout-changes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const g = (id) => ({ content: { value: { id, value: { html: '<p>x</p>' } } }, layout: { desktop: { start: { x: 1, y: 1 }, end: { x: 5, y: 2 } }, mobile: { start: { x: 1, y: 1 }, end: { x: 5, y: 2 } } } });
const doc = { regions: [{ sections: [
  { id: 's1', fluidEngineContext: { id: 'fe1', gridSettings: { breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 12 } } }, gridContents: [g('yui_1_a')] } },
  { id: 's2', fluidEngineContext: { id: 'fe2', gridSettings: { breakpointSettings: { desktop: { rows: 8 }, mobile: { rows: 9 } } }, gridContents: [g('yui_2_b'), g('yui_2_c')] } },
] }] };

test('trialExtras: row counts by the section grid id, phone hide by full block id, block copies', () => {
  const spec = { sections: [
    { n: 1, id: 's1', desktopRows: 12, blocks: [{ id: 'yui_1_a', html: '<p>y</p>' }] },
    { n: 2, id: 's2', mobileRows: 11, blocks: [{ id: 'b', mvis: false }], add: [{ type: 'copy', template: g('yui_2_b'), d: [2, 6, 2, 3], m: [2, 6, 4, 5], html: '<h3>t</h3>', dvis: false, mvis: true, va: 'top' }, { type: 'text', html: '<p>n</p>', d: [1, 2, 1, 2], m: [1, 2, 1, 2] }] },
  ] };
  const x = trialExtras(doc, spec);
  assert.deepEqual(x.rows, [{ fe: 'fe1', d: 12 }, { fe: 'fe2', m: 11 }]);
  assert.deepEqual(x.hide, [{ id: 'yui_2_b', m: true }]);
  assert.deepEqual(x.copies, [{ template: 'yui_2_b', html: '<h3>t</h3>', d: [2, 6, 2, 3], m: [2, 6, 4, 5], dvis: false, mvis: true, va: 'top' }]);
  assert.deepEqual(trialExtras(doc, { sections: [{ n: 1, blocks: [{ id: 'yui_1_a', html: '<p>z</p>' }] }] }), { rows: [], hide: [], copies: [], pads: [], holds: [] });
});

test('quick.mjs: the try is given the extras, and they are no longer listed as "not shown in the try"', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(src, /extras = trialExtras\(docNow, changes\)/);
  assert.match(src, /applyTrial\(\{ css: cssTrial, touched, removed: removedBlocks, extras \}\)/);
  assert.match(src, /grid-template-rows: repeat\(\$\{n\}/);
  assert.match(src, /quick-trial-copy-/);
  assert.doesNotMatch(src, /unseen\.add\('section row counts'\)/);
  assert.doesNotMatch(src, /mvis: 'phone hide\/show'/);
});

// Wellness revision 11 Dec 2026 (Q-WT-ADD): an added ACCORDION (a Stem Cells drop-down made from the page's own
// accordion) was "not shown in the try"; the try saw the rows it fills as an empty phone space and refused a good save
// twice. Now it is drawn as its template block with the new item titles; an add the try cannot draw is still named.
test('trialExtras: an added accordion is drawn from its template with the new titles', async () => {
  const { trialDrawn } = await import('../squarespace/layout-changes.mjs');
  const acc = { type: 'accordion', template: g('yui_2_c'), items: [{ title: 'Stem Cells', description: '<p>x</p>' }], d: [16, 24, 10, 12], m: [5, 8, 17, 18] };
  const x = trialExtras(doc, { sections: [{ n: 2, add: [acc] }] });
  assert.deepEqual(x.copies, [{ template: 'yui_2_c', html: null, items: ['Stem Cells'], d: [16, 24, 10, 12], m: [5, 8, 17, 18], dvis: true, mvis: true }]);
  assert.equal(trialDrawn(acc), true);
  assert.equal(trialDrawn({ ...acc, items: [] }), false, 'no items: not drawn (the add itself refuses it)');
  assert.equal(trialDrawn({ type: 'text', html: '<p>n</p>' }), false);
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(q, /some\(\(a\) => !trialDrawn\(a\)\)\) unseen\.add\('added blocks'\)/, 'only an add the try cannot draw is "not shown"');
  assert.match(q, /if \(c\.items\) \{[\s\S]{0,900}accordion-item__title/, 'the clone gets the new item titles');
});

// 14 Dec 2026 (new site, a page made from blank "medium" sections): the try measured the new blocks with the blank
// section's 6.6vmax phone padding (59px) and 66vh height, while the save writes section-height--custom (0 padding, as
// the drawing): 126px "phone space" faults refused a good save. The try now shows the section style classes the save
// writes; a held shape / line keeps its kind (a card shape over a photo was a "(media)" overlap).
test('trialExtras: the section style classes the save writes reach the try', () => {
  assert.deepEqual(sectionStyleClasses({ sectionHeight: 'section-height--custom', customSectionHeight: 0, verticalAlignment: 'vertical-alignment--middle', sectionTheme: 'light', contentWidth: 'content-width--wide' }),
    ['section-height--custom', 'vertical-alignment--middle', 'content-width--wide']);
  assert.deepEqual(sectionStyleClasses({ sectionTheme: 'light' }), []);
  const x = trialExtras(doc, { sections: [{ n: 2, styles: { sectionHeight: 'section-height--custom', customSectionHeight: 0 } }] });
  assert.deepEqual(x.sections, [{ id: 's2', classes: ['section-height--custom'] }]);
  assert.equal(trialExtras(doc, { sections: [{ n: 1, styles: { sectionTheme: 'dark' } }] }).sections, undefined);
});

test('quick.mjs: the try swaps the section classes and draws held shapes / lines as their kind', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(src, /extras\?\.sections/);
  assert.match(src, /sec\.classList\.remove\(o\)/);
  // (16 Dec 2026: the held shape's svg lies absolute in a relative block, test/try-held-scale.test.js)
  assert.match(src, /h\.type === 'shape'\) \{? ?(?:el\.style\.position = 'relative'; )?el\.innerHTML = '<svg class="sqs-shape"/);
  assert.match(src, /h\.type === 'line'\) el\.innerHTML = '<div class="sqs-block-horizontalrule"/);
});

// 15 Dec 2026 (Home with a newsletter form copied from the samples page): a copy whose template is on ANOTHER page cannot
// be cloned in the try; before, it was neither drawn nor held, its rows looked empty and the try refused a good save for a
// false phone space. Now it HOLDS its cells (fails on the old code: it went to copies, holds stayed empty).
test('trialExtras: a copy of a block from another page (a form) holds its cells in the try', () => {
  const spec = { sections: [{ n: 2, id: 's2', add: [
    { type: 'copy', template: g('yui_other_page_form'), d: [4, 12, 5, 9], m: [2, 10, 44, 50] },
    { type: 'copy', template: g('yui_2_c'), d: [2, 6, 2, 3], m: [2, 6, 4, 5] },
  ] }] };
  const x = trialExtras(doc, spec);
  assert.deepEqual(x.holds, [{ fe: 'fe2', type: 'copy', d: [4, 12, 5, 9], m: [2, 10, 44, 50], dvis: true, mvis: true }]);
  assert.equal(x.copies.length, 1);
  assert.equal(x.copies[0].template, 'yui_2_c');
});

// A HELD BLOCK KEEPS ITS WORDS (15 Dec 2026, Northwind exploration-in-action): a new heading and button over the approved
// faint delta picture were held as "(media)" in the try; the overlap read "(media)" x "(media)" and the page's exception
// ("(media)" x "Join Our Research") could not match, so a good build stopped. Fails on the old code (no label, no
// data-quick-label, the measure named the held block "(media)").
test('trialExtras: a held text / button keeps its first words; the try and the measure name it by them', async () => {
  const { heldLabel } = await import('../squarespace/layout-changes.mjs');
  const spec = { sections: [{ n: 2, add: [
    { type: 'text', html: '<h2>Join Our <em>Research Initiatives</em></h2><p>We welcome &amp; more words here</p>', d: [5, 19, 5, 9], m: [2, 10, 4, 10] },
    { type: 'button', text: 'Explore collaboration →', d: [19, 26, 5, 7], m: [2, 10, 11, 13] },
    { type: 'embed', d: [2, 9, 10, 29], m: [2, 10, 16, 36] },
  ] }] };
  const x = trialExtras(doc, spec);
  assert.equal(x.holds[0].label, 'Join Our Research Initiatives');
  assert.equal(x.holds[1].label, 'Explore collaboration →');
  assert.equal('label' in x.holds[2], false, 'a block without words has no label');
  assert.equal(heldLabel({ html: '<pre><code>COLLABORATION &amp; FUNDING</code></pre>' }), 'COLLABORATION & FUNDING');
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(q, /data-quick-label/, 'the try writes the held words on the block');
  // the measure names it by them in an overlap fault, OUTSIDE measureInPage (labelHeldFaults, run on its result in
  // measureCall): only the fault text changes, the check set and its version (check-version.mjs) stay the same
  const { labelHeldFaults, measureInPage, measureCall } = await import('../squarespace/quick-measure.mjs');
  assert.doesNotMatch(String(measureInPage), /data-quick-label|\.label/, 'the check code is not changed for a fault text');
  assert.match(measureCall({ watch: [] }), /^\(function labelHeldFaults\(/, 'every measure call names held blocks');
  const el = (label, text = '', at = 0) => ({ at, innerText: text, getAttribute: (k) => (k === 'data-quick-label' ? label : null), compareDocumentPosition(o) { return o.at > this.at ? 4 : 2; } });
  const els = { 'yui_photo': el(null, '', 1), 'quick-trial-hold-1': el('Join Our Research Initiatives', '', 2), 'quick-trial-hold-2': el('Explore collaboration →', '', 3), 'yui_text': el(null, 'Words', 0) };
  const page = { querySelector: (sel) => els[sel.replace('.fe-block-', '')] ?? null };
  const out = { faults: [
    { type: 'overlap', ids: 'quick-trial-hold-1 x yui_photo', text: '"(media)" x "(media)"' },
    { type: 'overlap', ids: 'quick-trial-hold-1 x quick-trial-hold-2', text: '"(media)" x "(media)"' },
    { type: 'overlap', ids: 'quick-trial-hold-2 x yui_text', text: '"Words" x "(media)"' },
    { type: 'box-edge', ids: 'quick-trial-hold-1', text: '(media)' },
  ] };
  labelHeldFaults(out, page);
  assert.deepEqual(out.faults.map((f) => f.text), ['"(media)" x "Join Our Research Initiatives"', '"Join Our Research Initiatives" x "Explore collaboration →"', '"Words" x "Explore collaboration →"', '(media)']);
});

// 19 Dec 2026 (samleedesign Home build): the save gave the closing section its hall photo, the try did not show it and
// refused the build for a false bottom-room fault (a photo section does not count). Fails on the old code (no bgPhotos).
test('trialExtras: the background photo the save writes is given to the try (on / off)', () => {
  const x = trialExtras(doc, { sections: [{ n: 1, backgroundImageId: '6b25cb7ca6dba0479edfcc73' }, { n: 2, backgroundImageId: null }] });
  assert.deepEqual(x.bgPhotos, [{ id: 's1', on: true }, { id: 's2', on: false }]);
  assert.equal(trialExtras(doc, { sections: [{ n: 1, desktopRows: 12 }] }).bgPhotos, undefined);
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(src, /extras\?\.bgPhotos/);
  assert.match(src, /data-quick-trial-bg/);
});
