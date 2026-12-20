// quick.mjs CSS trial when the LIVE Custom CSS does not compile on Squarespace (1 Dec 2026, pilot "no base build" on the
// practice site): the live page then shows NONE of the custom CSS, so the "trial is exact" baseline must be no CSS.
// The old check compiled the broken text here, found the page "not exact" and refused every CSS job (also the repair).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { trialBaseCss } from '../squarespace/css-parts.mjs';

const CSS = '/* a */\nh1 em { color: hsla(var(--accent-hsl), 1); }\n/* b */\n.x{color:red}\n';

test('a live CSS that does not compile on Squarespace: the trial baseline is no custom CSS', () => {
  assert.equal(trialBaseCss(CSS, 'LESS ERRORS: :12 ArgumentError ...'), '');
});

test('a live CSS that compiles (or with warnings / not checked): the baseline is the CSS as read', () => {
  assert.equal(trialBaseCss(CSS, null), CSS);
  assert.equal(trialBaseCss(CSS, 'compiles, with 2 LESS warning(s) (a value Squarespace changed, e.g. a unit stripped in calc())'), CSS);
  assert.equal(trialBaseCss(CSS, 'not checked: custom.css gave HTTP 500'), CSS);
});

test('quick.mjs uses the live baseline for the CSS trial check', () => {
  const src = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(src, /compileLess\(trialBaseCss\(cssNow, liveCss\)\)/);
  assert.match(src, /liveCss = liveBroken;/);
});
