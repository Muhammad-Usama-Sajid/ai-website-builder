// A SKETCH FORM in the free design (12 Dec 2026): the design draws a form as boxes in <div data-native="css:form">
// (no <form>); form-fields.mjs said "the design has no form". Neutral made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { designForm, sketchForms } from '../squarespace/form-design.mjs';

const SIGNUP = `<section><div class="form" data-native="css:form">
  <div class="field ts-p2">First name</div>
  <div class="field ts-p2">Email address</div>
  <a class="btn btn-red" href="#">Send Me News</a>
</div><p>after</p></section>`;
const LONG = `<div class="form" data-native="css:form">
  <div class="row2"><div class="field ts-p2">First name</div><div class="field ts-p2">Town (optional)</div></div>
  <div class="field sel ts-p2">Kind of question</div>
  <div class="field tall ts-p2">Your words</div>
  <p class="ts-p3 flabel">How should we name you?</p>
  <div class="opts ts-p3"><span class="opt">Full name</span><span class="opt">Anonymous</span></div>
  <div class="checks ts-p3"><span class="opt">I agree to the terms.</span><span class="opt">Send me news (optional).</span></div>
  <a class="btn" href="#">Send It</a>
</div>`;

test('a sketch form is read: fields, kinds, required, submit', () => {
  const [a] = sketchForms(SIGNUP);
  assert.deepEqual(a.fields.map((f) => [f.title, f.type, f.required]), [['First name', 'text', true], ['Email address', 'email', true]]);
  assert.equal(a.submit, 'Send Me News');
  assert.deepEqual(a.fields.map((f) => f.placeholder), ['First name', 'Email address'], 'the words drawn inside the box are its placeholder (the old way: empty)');
  const [b] = sketchForms(LONG);
  assert.deepEqual(b.fields.map((f) => [f.title, f.type, f.required]), [
    ['First name', 'text', true], ['Town (optional)', 'text', false], ['Kind of question', 'select', true], ['Your words', 'textarea', true],
    ['How should we name you?', 'radio', true], ['', 'checkbox', true], ['', 'checkbox', false]]);
  assert.deepEqual(b.fields[5].options, ['I agree to the terms.'], 'a ticked line = a checkbox with the line as its option');
  assert.deepEqual(b.fields[4].options, ['Full name', 'Anonymous']);
  assert.equal(b.submit, 'Send It');
});

test('designForm finds a sketch form (the old code said: no form)', () => {
  const id = `zz-test-form-sketch-${process.pid}`; const dir = path.join(DATA, 'clients', id, 'design');
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'free-design-home.html'), SIGNUP + LONG);
  try {
    const f = designForm(id, 'home');
    assert.ok(f, 'a form is found'); assert.equal(f.submit, 'Send Me News'); assert.equal(f.fields.length, 2);
    assert.equal(designForm(id, 'home', 1).submit, 'Send It');
    assert.equal(designForm(id, 'home', 2), null);
  } finally { fs.rmSync(path.join(DATA, 'clients', id), { recursive: true, force: true }); }
});

test('a radio field has its own shape (the old code sent it as a text field)', async () => {
  const { fieldFor } = await import('../squarespace/form-fields.mjs');
  const f = fieldFor({ title: 'Pick one', type: 'radio', required: true, options: ['A', 'B'] });
  assert.equal(f.type, 'radio'); assert.equal(f.radio, true); assert.deepEqual(f.options, ['A', 'B']);
});

// 13 Dec 2026 (alexmorgan Contact): a label followed by TICKS was swallowed: the label's lazy match ran on to the next
// label that had .opts, so 3 questions became one radio field. Now: label + .checks = ONE checkbox field with options;
// a dropdown box may carry its choices in data-options. Neutral made-up data only.
const TICKS = `<div class="form" data-native="css:form">
  <div class="field ts-p2">Your name</div>
  <p class="flabel ts-p3">Which colours?</p>
  <div class="checks ts-p3"><span class="opt">Red</span><span class="opt">Green</span></div>
  <p class="flabel ts-p3">Which shapes?</p>
  <div class="checks ts-p3"><span class="opt">Round</span><span class="opt">Square</span></div>
  <div class="field sel ts-p2" data-options="One|Two|Not sure">How many?</div>
  <p class="flabel ts-p3">Come back?</p>
  <div class="opts ts-p3"><span class="opt">Yes</span><span class="opt">No</span></div>
  <a class="btn" href="#">Send</a>
</div>`;

test('a label with ticks = one checkbox field; each label keeps its own words; dropdown choices from data-options', () => {
  const [f] = sketchForms(TICKS);
  assert.deepEqual(f.fields.map((x) => [x.title, x.type]), [
    ['Your name', 'text'], ['Which colours?', 'checkbox'], ['Which shapes?', 'checkbox'], ['How many?', 'select'], ['Come back?', 'radio']]);
  assert.deepEqual(f.fields[1].options, ['Red', 'Green']);
  assert.deepEqual(f.fields[2].options, ['Round', 'Square']);
  assert.deepEqual(f.fields[3].options, ['One', 'Two', 'Not sure']);
  assert.deepEqual(f.fields[4].options, ['Yes', 'No']);
});

test('a form whose boxes lack the design placeholders is not "the same" (14 Dec 2026)', async () => {
  const { fieldsSame } = await import('../squarespace/form-fields.mjs');
  const design = [{ title: 'First name', type: 'text', required: true, placeholder: 'First name', options: null }];
  assert.equal(fieldsSame(design, [{ title: 'First name', type: 'text', required: true, placeholder: '' }]), false, 'the old check said nothing to do');
  assert.equal(fieldsSame(design, [{ title: 'First name', type: 'text', required: true, placeholder: 'First name' }]), true);
});

// 19 Dec 2026 (a contact page): the design drew each field as <label class="fld"><span>Name *</span><i class="sel">
// </i></label> (words ABOVE an empty box); the reader found NO field, so the form was drawn as loose texts + a "#"
// button. Now each labelled box is a field; "*" marks the required ones. Neutral made-up data only.
const LABELLED = `<div class="form" data-native="css:form">
  <div class="row">
    <label class="fld"><span class="ts-p3">Your name *</span><i></i></label>
    <label class="fld"><span class="ts-p3">Email *</span><i></i></label>
  </div>
  <label class="fld"><span class="ts-p3">Town</span><i></i></label>
  <label class="fld" data-options="Red|Blue"><span class="ts-p3">Colour</span><i class="sel"></i></label>
  <label class="fld"><span class="ts-p3">Your words *</span><i class="area"></i></label>
  <a class="btn" href="#">Send it</a>
</div>`;

test('labelled boxes (label.fld + span + empty box) are fields; "*" = required', () => {
  const [f] = sketchForms(LABELLED);
  assert.deepEqual(f.fields.map((x) => [x.title, x.type, x.required]), [
    ['Your name', 'text', true], ['Email', 'email', true], ['Town', 'text', false], ['Colour', 'select', false], ['Your words', 'textarea', true]]);
  assert.deepEqual(f.fields[3].options, ['Red', 'Blue']);
  assert.ok(f.fields.every((x) => x.placeholder === ''), 'the words sit above the box: no placeholder');
  assert.equal(f.submit, 'Send it');
});

test('a "field area" box is a text area (19 Dec 2026: it was read as a one-line text field)', () => {
  const [f] = sketchForms(`<div class="form" data-native="css:form"><div class="field ts-p2">Name</div><div class="field area ts-p2">Your note</div><a class="btn" href="#">Go</a></div>`);
  assert.deepEqual(f.fields.map((x) => [x.title, x.type]), [['Name', 'text'], ['Your note', 'textarea']]);
});
