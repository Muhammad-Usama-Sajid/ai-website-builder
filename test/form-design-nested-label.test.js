// The design's form when each control sits INSIDE its label (2 Dec 2026, TEST SITE Quillmoor: <label>Name<input></label>;
// form-fields.mjs said "the design of home has no form" because only a control AFTER its label was read).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { designForm } from '../squarespace/form-design.mjs';

const withDesign = (html, fn) => {
  const id = `zz-test-form-nested-${process.pid}`; const dir = path.join(DATA, 'clients', id, 'design');
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'free-design-home.html'), html);
  try { return fn(id); } finally { fs.rmSync(path.join(DATA, 'clients', id), { recursive: true, force: true }); }
};

test('controls inside their labels are read (the old code found no field)', () => {
  const html = `<form onsubmit="return false">
    <label>Name<input type="text" name="name"></label>
    <label>Phone<input type="tel" name="phone"></label>
    <label class="full">E-mail<input type="email" name="email"></label>
    <label class="full">What would you like made?<select name="kind"><option>Fitted furniture</option><option>A staircase or handrail</option></select></label>
    <label class="full">A few words about the room<textarea name="room"></textarea></label>
    <div class="send"><button type="submit">Send enquiry</button></div></form>`;
  const f = withDesign(html, (id) => designForm(id, 'home'));
  assert.deepEqual(f.fields.map((x) => [x.title, x.type]), [['Name', 'text'], ['Phone', 'phone'], ['E-mail', 'email'], ['What would you like made?', 'select'], ['A few words about the room', 'textarea']]);
  assert.deepEqual(f.fields[3].options, ['Fitted furniture', 'A staircase or handrail']);
  assert.equal(f.submit, 'Send enquiry');
});

test('a control after its label is read as before', () => {
  const f = withDesign('<form><label>Name</label><input type="text" required /><label>Mail</label><input type="email"><button>Go</button></form>', (id) => designForm(id, 'home'));
  assert.deepEqual(f.fields.map((x) => [x.title, x.type, x.required]), [['Name', 'text', true], ['Mail', 'email', false]]);
});
