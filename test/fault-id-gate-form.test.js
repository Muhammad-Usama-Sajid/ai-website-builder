// ONE FAULT ID for the finish gate's LOOK items (15 Dec 2026, Northwind new-home 18:05: an exception made in a look round
// accepted 0 of 15 gate items): the gate writes `LOOK 1440px overlap 15px ""(media)" x "TEXT"" [ids]`, the look round
// `1440px: LOOK 15px overlap "(media)" x "TEXT"`. Plain code only, made-up words.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faultId, applyExceptions } from '../squarespace/exceptions.mjs';

const round = '1440px: LOOK 15px overlap "(media)" x "OUR PURPOSE"';
const gate = 'LOOK 1440px overlap 15px ""(media)" x "OUR PURPOSE"" [927098 x 929215]';

test('the gate item and the look round item have ONE fault id', () => {
  assert.equal(faultId(gate), faultId(round));
  assert.equal(faultId('LOOK 390px phone-space 120px ""section 1, above the first part"" (top room)'), faultId('390px: LOOK 120px phone-space "section 1, above the first part"'));
  assert.equal(faultId('LOOK 1440px page-wider'), '1440px: LOOK 0px page-wider');
  assert.equal(faultId('- FAULT 1024px: LOOK 18px overlap "A" x "B": rows'), '1024px: LOOK 18px overlap "A" x "B": rows', 'the rounds file form is kept');
  assert.equal(faultId('ACCORDION OPEN LOOK 1440px overlap 4px "x"'), 'ACCORDION OPEN LOOK 1440px overlap 4px "x"', 'other items unchanged');
});

test('an exception written in the look round form accepts the gate item (old faultId: 0 accepted)', () => {
  const ex = [{ name: 'delta', page: 'new-home', approved: true, re: /LOOK \d+px overlap "\(media\)" x "OUR PURPOSE/i, why: 'w', by: 'design' }];
  const r = applyExceptions([gate, round, 'LOOK 1440px overlap 9px ""(media)" x "OTHER""'], ex, { page: 'new-home' });
  assert.equal(r.accepted.length, 2); assert.equal(r.kept.length, 1);
  const anchored = [{ ...ex[0], re: /^1440px: LOOK \d+px overlap "\(media\)" x "OUR PURPOSE"/i }];
  assert.equal(applyExceptions([gate], anchored, { page: 'new-home' }).accepted.length, 1);
  assert.equal(applyExceptions(['LOOK 390px overlap 15px ""(media)" x "OUR PURPOSE""'], anchored, { page: 'new-home' }).accepted.length, 0, 'another width: no');
});
