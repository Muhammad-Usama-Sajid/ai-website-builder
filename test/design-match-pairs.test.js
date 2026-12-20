// design-match.mjs textPairs: the same words twice in the design (1 Dec 2026, Wellness Regenerative Medicine: the
// breadcrumb "Regenerative Medicine" at the top, the h1 "Regenerative Medicine" under it; the built breadcrumb is one
// text "Home / Regenerative Medicine"). The old pairing took the FIRST design copy, so the built 2-line h1 was compared
// with the 1-line breadcrumb: a false "WRAP" the builder could not fix. Now the nearest unused copy is taken.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textPairs, wrapItems } from '../squarespace/design-match.mjs';

const t = (k, top, bot, l, r, n) => ({ k, text: k, t: top, b: bot, l, r, n });
const d = { texts: [t('regenerative medicine', 33, 50, 144, 296, 1), t('regenerative medicine', 178, 368, 80, 516, 2)] };
const b = { texts: [t('home regenerative medicine', 130, 150, 80, 300, 1), t('regenerative medicine', 278, 444, 80, 541, 2)] };

test('a text whose words are twice in the design pairs with the nearest copy (the old code took the first)', () => {
  const [[x, y]] = textPairs(d, b);
  assert.equal(y.t, 278); assert.equal(x.t, 178, 'the h1, not the breadcrumb');
  assert.deepEqual(wrapItems(d, b, 's1', 1440), []);
});

test('one copy in the design: paired as before; a real extra line is still a WRAP', () => {
  const d1 = { texts: [t('a personalized approach', 181, 304, 281, 1159, 2)] };
  const b1 = { texts: [t('a personalized approach', 185, 360, 241, 1198, 3)] };
  assert.equal(textPairs(d1, b1).length, 1);
  assert.equal(wrapItems(d1, b1, 's3', 1440).length, 1);
});
