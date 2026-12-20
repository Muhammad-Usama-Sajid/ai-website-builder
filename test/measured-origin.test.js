// Owner 8 Dec 2026 (item 14, REQUIRED): "a grid page for a design that has an approved HTML version must come from the
// measure tool (proof of origin says 'measured from approved <file>'). A hand-drawn grid page is refused by the
// converter/builder." Seen 8 Dec: grid pages drawn by hand from older lists; no measure, no compare ran.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { measuredMetaTag, measuredMeta, measuredFaults, approvedOf, stampList, pageOriginFaults } from '../squarespace/list-origin.mjs';

const DESIGN = '<html><head></head><body><section><h1>Welcome</h1></section></body></html>';
const client = () => {
  const c = fs.mkdtempSync(path.join(os.tmpdir(), 'measured-'));
  fs.mkdirSync(path.join(c, 'design', 'layout'), { recursive: true });
  return c;
};
const list = { page: 'home-v3', sections: [{ blocks: [] }] };
const writeList = (c, grid) => {
  fs.writeFileSync(path.join(c, 'design', 'grid-home-v3.html'), grid);
  fs.writeFileSync(path.join(c, 'design', 'layout', 'home-v3.json'), JSON.stringify(stampList(list, { gridRel: 'design/grid-home-v3.html', gridText: grid })));
};

test('a hand-drawn grid page for a page with an approved free design is refused; a measured one passes', () => {
  const c = client(); fs.writeFileSync(path.join(c, 'design', 'free-design-home.html'), DESIGN);
  const ap = approvedOf(c, 'home-v3');
  assert.equal(ap.rel, 'design/free-design-home.html'); assert.equal(ap.real, true);
  // hand drawn: no proof
  writeList(c, '<html><head></head><body>hand</body></html>');
  assert.ok(pageOriginFaults(c, 'home-v3').some((t) => /^NOT MEASURED: .*not made by the measure tool/.test(t)));
  // measured: the proof the measure tool writes
  const tag = measuredMetaTag('design/free-design-home.html', DESIGN);
  assert.match(tag, /measured from approved design\/free-design-home\.html sha [0-9a-f]{16}/);
  writeList(c, `<html><head>${tag}</head><body>measured</body></html>`);
  assert.deepEqual(pageOriginFaults(c, 'home-v3').filter((t) => /MEASURED/.test(t)), []);
  assert.match(JSON.parse(fs.readFileSync(path.join(c, 'design', 'layout', 'home-v3.json'), 'utf8')).origin.measured, /^measured from approved design\/free-design-home\.html/);
  // the approved design changed after measuring: measure again
  fs.writeFileSync(path.join(c, 'design', 'free-design-home.html'), DESIGN.replace('Welcome', 'Hello'));
  assert.ok(pageOriginFaults(c, 'home-v3').some((t) => /changed after the grid page was measured/.test(t)));
});

test('a site designed as grid pages (the approved design is a list drawing) is not concerned', () => {
  const c = client(); fs.writeFileSync(path.join(c, 'design', 'free-design-home-v3.html'), '<meta name="layout-list" content="x">');
  assert.equal(approvedOf(c, 'home-v3').real, false);
  assert.deepEqual(measuredFaults(null, approvedOf(c, 'home-v3')), []);
  assert.deepEqual(measuredFaults(null, null), [], 'no design at all');
  assert.equal(measuredMeta('<html></html>'), null);
  assert.ok(measuredFaults(measuredMeta(`<head>${measuredMetaTag('design/free-design-about.html', DESIGN)}</head>`), { rel: 'design/free-design-home.html', text: DESIGN, real: true })[0].includes('measured from design/free-design-about.html'));
});
