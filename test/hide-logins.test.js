import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hideLogins } from '../scripts/hide-logins.mjs';

// The Fiverr order form as Trello shows it (28 Nov 2026), with a made-up password.
const form = [
  'Hey!', '', '1. content and images if you have otherwise discuss in chat and I will help you', '',
  'squarespace Login Details', '', '1. Mail', '', '1. Password', '', '[[hidden] "x")', '', 'Fake-Secret-123', '',
  '1. Logo If already Exist Otherwise I can do it!', '', 'See attached',
].join('\n');

test('the Fiverr "Login Details" block is not copied; the questions after it are kept', () => {
  const out = hideLogins(form);
  assert.doesNotMatch(out, /Fake-Secret-123/);
  assert.match(out, /login details: see the Trello card, not copied/);
  assert.match(out, /1\. Logo If already Exist/);
  assert.match(out, /See attached/);
  assert.match(out, /content and images/);
});

test('a "password: x" line anywhere is hidden; ordinary text is unchanged', () => {
  assert.equal(hideLogins('Login for the editor\npassword: Fake-Secret-123 thanks'), 'Login for the editor\npassword: [hidden] thanks');
  assert.equal(hideLogins('No secrets here.\nJust text.'), 'No secrets here.\nJust text.');
  assert.equal(hideLogins(undefined), '');
});

test('"Login for squarespace" + e-mail + a bare password line: the password is hidden (30 Nov 2026)', () => {
  const card = 'Login for squarespace\n\n‌\n\n[shop@example.com](mailto:shop@example.com "x")\nFake-Pass-77\n\nhello, can you send it';
  const out = hideLogins(card);
  assert.doesNotMatch(out, /Fake-Pass-77/);
  assert.match(out, /password: see the Trello card, not copied/);
  assert.match(out, /shop@example\.com/);
  assert.match(out, /hello, can you send it/);
  // a login line with no e-mail after it leaves ordinary words alone
  assert.equal(hideLogins('Login page design\nBeautiful\nmore text'), 'Login page design\nBeautiful\nmore text');
});

test('"FB : e-mail / password" and "IG: number / password" on one line: the password is hidden (30 Nov 2026)', () => {
  const out = hideLogins('FB : [me@example.com](mailto:me@example.com "x") / Fake1977\n\nIG: 6175550000 / Fake#1995\n\nSet up accounts.');
  assert.doesNotMatch(out, /Fake1977|Fake#1995/);
  assert.match(out, /me@example\.com/);
  assert.match(out, /6175550000 \/ \[password: see the Trello card, not copied\]/);
  assert.match(out, /Set up accounts\./);
  // ordinary slashes stay
  assert.equal(hideLogins('Prenatal / Labor / Postpartum'), 'Prenatal / Labor / Postpartum');
  assert.equal(hideLogins('see https://example.com/page'), 'see https://example.com/page');
});
