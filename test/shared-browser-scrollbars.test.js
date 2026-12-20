// 11 Dec 2026 (Wellness Root & Rise): the VISIBLE shared browser showed a 15px scrollbar, so a 390px phone page was laid
// out and measured at 375 (the round pictures cut 15px off the right side). Measured: Chrome without the switch
// clientWidth 375 at a 390 window, with --hide-scrollbars 390.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('the visible shared browser hides scrollbars (every width exact)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'shared-browser.js'), 'utf8');
  assert.match(src, /\.\.\.\(headed \? \['--hide-scrollbars',/);
});
