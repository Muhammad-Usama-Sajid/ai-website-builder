// squarespace/check-site-password.mjs: a NEW blank site (0 sections on Home) opened by the password is OK
// (1 Dec 2026, Stacy Doula Services: the old check said NOT OK and site-password.js stopped).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordVerdict } from '../squarespace/check-site-password.mjs';

test('lock gone on a blank new site = OK (the old check needed sections)', () => {
  assert.equal(passwordVerdict({ still: 0, secs: 0, title: 'Your Site Title' }).ok, true);
});

test('lock box still there, or the lock page title = NOT OK', () => {
  assert.equal(passwordVerdict({ still: 1, secs: 0, title: 'Your Site Title — Secure' }).ok, false);
  assert.equal(passwordVerdict({ still: 0, secs: 0, title: 'Your Site Title — Secure' }).ok, false);
  assert.equal(passwordVerdict({ still: 0, secs: 5, title: 'Home — Bloom' }).ok, true);
});
