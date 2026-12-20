// W5 (4 Dec 2026): the owner approved a zz-test-home design whose card titles sat 13px over their text; the save
// queue's try (quick-measure.mjs, owner rule 28 Nov: one empty grid row, 14px) then refused the build. The design's
// fit check measured only "text fits its rows". Now it measures the design with the SAME in-page code as the try and
// the gate, and a room fault is a DESIGN FAULT at every width it checks (the gate checks 1024 and 360 too).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { designRoomFaults } from '../scripts/design-from-layout.mjs';
import { measureCall } from '../squarespace/quick-measure.mjs';

test('design room faults: the try\'s room kinds only (block-gap, section-edge, box-edge inside a box)', () => {
  const out = designRoomFaults([
    { type: 'block-gap', ids: 'a / b', px: 13, text: '"Fitted furniture" over "Alcove units"' },
    { type: 'section-edge', ids: 's', px: 16, text: 'top: "WHAT WE MAKE"' },
    { type: 'box-edge', ids: 'a in s', px: 8, text: '"x" 8px from its box\'s edge' },
    { type: 'box-edge', ids: 'a on s', px: 3, text: 'across' },
    { type: 'broken-word', ids: 'a', px: 2, text: 'Before' },
  ]);
  assert.deepEqual(out, ['LOOK 13px block-gap "Fitted furniture" over "Alcove units"', 'LOOK 16px section-edge top: "WHAT WE MAKE"', 'LOOK 8px box-edge "x" 8px from its box\'s edge']);
  assert.deepEqual(designRoomFaults(undefined), []);
});

test('the design is measured by the same code as the save queue\'s try, and a room fault fails the design at every width', () => {
  const d = fs.readFileSync(new URL('../scripts/design-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(d, /import \{ measureCall \} from '\.\.\/squarespace\/quick-measure\.mjs';/);
  // (15 Dec 2026: measureDesignRoom = the same measure + a grid-cell pass for box-edge, test/grid-cell-box-edge.test.js)
  assert.match(d, /let measured = \(await tab\.evaluate\(measureCall\(\{ watch: \[\], cards \}\)\)\)\.faults;/);
  assert.match(d, /return designRoomFaults\(measured\);/);
  assert.match(d, /for \(const f of await measureDesignRoom\(tab, cards\)\) faults\.push\(/, 'a fault, never only a warning');
  const q = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(q, /import \{ measureCall\b[^}]*\} from '\.\/quick-measure\.mjs';/, 'the save queue uses the same measure');
  assert.doesNotMatch(q, /function measureInPage\(/, 'no second copy in quick.mjs');
  assert.doesNotThrow(() => new Function(`return ${measureCall({ watch: [] })}`)); // eslint-disable-line no-new-func -- only compiled, not run
});
