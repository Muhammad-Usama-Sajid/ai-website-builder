// W5 (work order 3, 4 Dec 2026): a MAP block in the block list, for zz-test-contact. Squarespace makes a map block
// only in the editor, so the site gets ONE sample map on its samples page (editor-add-block.mjs ... map; the editor
// step names it "Map"); layout-shell takes its markup and page data; the design draws its place (a grey box with a
// pin: the live map is drawn by Google through Squarespace's script, the design has no scripts); the build copies
// the sample block (its style, labels, controls) with the list's place as Squarespace stores it (value.location).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BLOCK_TYPES, mapLocation } from '../squarespace/layout-list.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { mapDesignHtml } from '../scripts/design-from-layout.mjs';
import { KINDS } from '../scripts/layout-shell.mjs';
import { checkPage } from '../scripts/layout-check.mjs';

const src = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('map: a block type of the list; its place is stored as Squarespace stores it', () => {
  assert.ok(BLOCK_TYPES.includes('map'));
  assert.deepEqual(mapLocation({ lat: 53.7417, lng: -2.0136, zoom: 14, title: 'Quillmoor', line1: 'Workshop 3', line2: 'Larkhaven' }),
    { mapLat: 53.7417, mapLng: -2.0136, mapZoom: 14, addressTitle: 'Quillmoor', addressLine1: 'Workshop 3', addressLine2: 'Larkhaven' });
  assert.equal(mapLocation({ lat: 1, lng: 2 }).mapZoom, 14, 'zoom 14 when the list has none');
});

test('map: the build copies the site sample map with the list place; no sample = a clear stop', () => {
  const tpl = { content: { value: { id: 'x', value: { location: { mapLat: 40.72, mapLng: -74, mapZoom: 12 }, style: 2, labels: true, controls: false } } } };
  const b = { at: 's3 map', type: 'map', place: { lat: 53.7417, lng: -2.0136, zoom: 14 }, d: [2, 26, 10, 22], m: [2, 10, 11, 23] };
  const p = partOf(b, { map: tpl });
  assert.equal(p.type, 'copy'); assert.equal(p.template, tpl);
  assert.deepEqual(p.value.location, { mapLat: 53.7417, mapLng: -2.0136, mapZoom: 14 });
  assert.deepEqual([p.d, p.m], [b.d, b.m]);
  assert.throws(() => partOf(b, { map: null }), /no sample map block/);
});

test('map: the list check wants a real place', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'map-list-'));
  const site = JSON.parse(src('test/fixtures/practice/site.json'));
  const page = (place) => ({ page: 'zz-map-check', title: 'T', sections: [{ theme: 'white', rows: { d: 14, m: 14 }, blocks: [{ key: 'map', type: 'map', place, d: [2, 26, 2, 12], m: [2, 10, 2, 12] }] }] });
  const run = (place) => { fs.writeFileSync(path.join(dir, 'p.json'), JSON.stringify(page(place))); fs.writeFileSync(path.join(dir, 's.json'), JSON.stringify(site)); return checkPage('mz03a56740cf', 'zz-map-check', { siteFile: path.join(dir, 's.json'), pageFile: path.join(dir, 'p.json') }); };
  const all = (r) => JSON.stringify(r);
  assert.doesNotMatch(all(run({ lat: 53.74, lng: -2.01, zoom: 14, title: 'A place' })), /a map needs|map zoom|map place/);
  assert.match(all(run({ lat: 'x', lng: -2.01 })), /a map needs place \{ lat, lng \}/);
  assert.match(all(run({ lat: 53, lng: -2, zoom: 30 })), /map zoom is a whole number 1 to 20/);
  assert.match(all(run({ lat: 53, lng: -2, colour: 'red' })), /map place field \\?"colour/);
});

test('map: the shell, the design and the editor step know it', () => {
  assert.equal(KINDS['website.components.map'], 'map');
  assert.match(src('scripts/layout-shell.mjs'), /if \(kind === 'map'\) \{ const h = c\.querySelector\('\.sqs-block-content'\); if \(!h\) continue; h\.innerHTML = '%%MAP%%'; \}/);
  assert.match(src('scripts/layout-shell.mjs'), /if \(k === 'accordion' \|\| k === 'map'\)/, 'the build template is kept');
  const d = mapDesignHtml();
  assert.doesNotMatch(d.replace(/<[^>]+>/g, ''), /\S/, 'no words (no look check reads it as text)');
  assert.match(d, /,#DDDCD8"/, 'the colour is the LAST background layer (else the browser drops the whole rule)');
  assert.match(src('squarespace/builder.js'), /form: 'Form', map: 'Map'[^}]*\}\[blk\.type\]/); // (scheduling added after it, 10 Dec 2026)
});
