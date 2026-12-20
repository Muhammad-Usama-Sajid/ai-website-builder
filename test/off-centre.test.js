// OFF CENTRE (owner review, Root & Rise fitting, 11 Dec 2026, REPEAT): a short section whose content the design centres
// top to bottom must be centred in the grid too; the space under the button alone was only a note at desktop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { offCentreFaults, contentSpace, compareMeasures } from '../scripts/design-grid-match.mjs';
import { blockingFault } from '../scripts/grid-design.mjs';

const sec = (h, els) => ({ h, w: 1440, els });
const text = (y, h) => ({ kind: 'text', x: 400, y, w: 600, h });

test('a closing CTA centred in the design but far too tall under the button in the grid is OFF CENTRE', () => {
  const d = sec(320, [text(100, 60), { kind: 'button', x: 640, y: 180, w: 160, h: 48 }]); // above 100, under 92
  const g = sec(420, [text(100, 60), { kind: 'button', x: 640, y: 180, w: 160, h: 48 }]); // above 100, under 192
  assert.deepEqual(contentSpace(g), { top: 100, bottom: 192 });
  const out = offCentreFaults(d, g, '1440px s9', 1440);
  assert.equal(out.length, 1);
  assert.match(out[0], /^1440px s9 OFF CENTRE: .*above 100px, under 92px.*the grid has above 100px, under 192px \(84px more uneven than the design; allowed 40px\)/);
});

test('OFF CENTRE: within the allowance, a design drawn off-centre on purpose, tall sections and backgrounds', () => {
  const d = sec(320, [text(130, 60)]);
  assert.deepEqual(offCentreFaults(d, sec(320, [text(115, 60)]), 'x', 1440), [], '30px apart at desktop: fine');
  assert.equal(offCentreFaults(d, sec(320, [text(115, 60)]), 'x', 390).length, 1, 'phone: 24px is one phone row');
  assert.deepEqual(offCentreFaults(sec(230, [text(28, 201)]), sec(230, [text(28, 201)]), 'x', 390), [], 'a grid exactly like a slightly uneven design: fine');
  assert.deepEqual(offCentreFaults(sec(320, [text(40, 60)]), sec(320, [text(40, 60)]), 'x', 1440), [], 'the design itself puts the text high');
  assert.deepEqual(offCentreFaults(sec(900, [text(420, 60)]), sec(900, [text(100, 60)]), 'x', 1440), [], 'not a short section');
  // a full-section band (a background card) is not content: the words decide
  const band = { kind: 'shape', x: 0, y: 0, w: 1440, h: 320 };
  assert.deepEqual(contentSpace(sec(320, [band, text(130, 60)])), { top: 130, bottom: 130 });
  assert.deepEqual(contentSpace(sec(320, [band])), null);
});

test('OFF CENTRE comes out of the design compare and is a NOTE until the owner makes it blocking (a new check version)', () => {
  const one = (els, h) => ({ sections: [{ h, w: 1440, els, step: null }] });
  const lines = compareMeasures(one([text(130, 60)], 320), one([text(40, 60)], 320), 1440);
  const off = lines.filter((l) => /OFF CENTRE/.test(l));
  assert.equal(off.length, 1, lines.join('\n'));
  assert.equal(blockingFault(`DESIGN ${off[0]}`), null, 'a note (question Q-OFF-CENTRE)');
});
