// A <form> drawn as LABELLED BOXES in the free design (15 Dec 2026): no <label> / <input>, each field a wrapper with a
// label line and a box div. form-fields.mjs said "the design has no form" (the old reader only knew labels + controls).
// A dropdown drawn without its choices gets them by --options (fillOptions). Neutral made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boxFields } from '../squarespace/form-design.mjs';
import { fillOptions } from '../squarespace/form-fields.mjs';

const FORM = `
  <div class="f"><p class="ts-mono">Your name</p><div class="in"></div></div>
  <div class="f"><p class="ts-mono">Email</p><div class="in"></div></div>
  <div class="f full"><p class="ts-mono">Town (optional)</p><div class="in"></div></div>
  <div class="f full"><p class="ts-mono">Topic</p><div class="in sel"><span class="ts-p3">Pick one</span></div></div>
  <div class="f full"><p class="ts-mono">Colour</p><div class="in sel" data-options="Red|Blue"></div></div>
  <div class="f full"><p class="ts-mono">Your words</p><div class="in area"></div></div>
  <a class="btn btn-gold" href="#x">Send it</a>`;

test('labelled boxes are read as fields (types, required, prompt, choices)', () => {
  const f = boxFields(FORM);
  assert.deepEqual(f.map((x) => [x.title, x.type, x.required]), [
    ['Your name', 'text', true], ['Email', 'email', true], ['Town (optional)', 'text', false],
    ['Topic', 'select', true], ['Colour', 'select', true], ['Your words', 'textarea', true]]);
  assert.equal(f[3].placeholder, 'Pick one');
  assert.deepEqual(f[3].options, []);
  assert.deepEqual(f[4].options, ['Red', 'Blue']);
});

test('the old reader found no field in such a form (labels + controls only)', () => {
  assert.equal([...FORM.matchAll(/<label\b/gi)].length, 0);
});

test('--options fills only an empty dropdown with that title', () => {
  const f = boxFields(FORM);
  assert.equal(fillOptions(f, 'Colour=Green|Gold'), null); // has its own choices: never changed
  const done = fillOptions(f, 'topic=One | Two|Three');
  assert.deepEqual(done.options, ['One', 'Two', 'Three']);
  assert.equal(fillOptions(f, 'Nothing=a|b'), null);
  assert.equal(fillOptions(f, 'no equals sign'), null);
});
