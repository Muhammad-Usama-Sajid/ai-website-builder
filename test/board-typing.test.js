// 14 Dec 2026 (owner: "most of the time I don't get any answer"): after he sent a comment, the cursor stayed in the
// EMPTY comment box; the open card counted as "typing" and was never redrawn, so the answer did not show until a
// reload. An empty field is not typing now. Fails on the old rule (any focused field = typing).
import test from 'node:test';
import assert from 'node:assert/strict';
import { isTyping } from '../extension/js/typing.js';

const dialog = { contains: (el) => el?.inDialog === true };
const box = (value, extra = {}) => ({ tagName: 'TEXTAREA', value, inDialog: true, ...extra });

test('the empty comment box after sending is NOT typing: the open card shows the answer', () => {
  assert.equal(isTyping(box(''), dialog), false);
  assert.equal(isTyping(box('   \n'), dialog), false);
});

test('words in a field are typing (never redrawn under his fingers); other things are not', () => {
  assert.equal(isTyping(box('So you are'), dialog), true);
  assert.equal(isTyping({ tagName: 'INPUT', type: 'text', value: 'x', inDialog: true }, dialog), true);
  assert.equal(isTyping({ tagName: 'INPUT', type: 'checkbox', value: 'on', inDialog: true }, dialog), false);
  assert.equal(isTyping(box('words', { inDialog: false }), dialog), false, 'outside the card');
  assert.equal(isTyping(null, dialog), false);
});
