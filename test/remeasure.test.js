// RE-MEASURE (Wellness Root & Rise, 11 Dec 2026): the approved design was changed after the grid page was measured (same
// look, a section split) and "done" refused NOT MEASURED; a new start would throw away the fitted rounds. The fitted grid
// page gets the new proof only when it still pairs with the design as it is now.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { remeasureFaults, keepMeasured } from '../scripts/grid-design.mjs';
import { pairSection } from '../scripts/design-grid-match.mjs';
import { designFingerprint } from '../squarespace/list-origin.mjs';

const T = (text, y) => ({ kind: 'text', k: y, text, x: 100, y, w: 300, h: 30 });
const P = (y) => ({ kind: 'image', k: y, src: 'a.jpg', x: 500, y, w: 300, h: 200 });
const icon = (y) => ({ kind: 'icon', k: y, x: 100, y, w: 24, h: 24 });
const M = (...secs) => ({ 1440: { sections: secs.map((els) => ({ els })) }, 390: { sections: secs.map((els) => ({ els })) } });

test('a fitted grid page that still pairs (texts moved, an icon drawn as a picture) may carry the new proof', () => {
  const d = M([T('the program', 100), P(80)], [T('nervous system', 50), icon(10)]);
  const g = M([T('the program', 140), P(90)], [T('nervous system', 70), P(12)]);
  assert.deepEqual(remeasureFaults(d, g, pairSection), []);
});

test('refused: another section count, a lost text, a lost or extra picture', () => {
  const d = M([T('the program', 100), P(80)], [T('nervous system', 50)]);
  assert.match(remeasureFaults(d, M([T('the program', 100), P(80)]), pairSection)[0], /^1440px: the design has 2 section\(s\), the grid page 1$/);
  assert.match(remeasureFaults(d, M([T('something else', 100), P(80)], [T('nervous system', 50)]), pairSection)[0], /^1440px s1: 1 design text\(s\) \/ button\(s\) with no pair .*"the program"/);
  assert.match(remeasureFaults(d, M([T('the program', 100)], [T('nervous system', 50)]), pairSection)[0], /^1440px s1: the design has 1 picture\(s\), the grid drawing 0$/);
  assert.match(remeasureFaults(d, M([T('the program', 100), P(80)], [T('nervous system', 50), P(9)]), pairSection)[0], /s2: the design has 0 picture\(s\), the grid drawing 1$/);
});

test('the measured design is kept by its fingerprint (a later change can be compared or undone)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remeasure-'));
  const f = keepMeasured(dir, 'pg', '<html>v1</html>');
  assert.equal(path.basename(f), `pg-${designFingerprint('<html>v1</html>')}.html`); assert.equal(fs.readFileSync(f, 'utf8'), '<html>v1</html>');
});
