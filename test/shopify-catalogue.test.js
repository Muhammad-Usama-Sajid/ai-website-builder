// Horizon catalogue: built from the pinned theme in data/shopify/base/horizon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCatalogue, checkTemplate, promptCatalogue, parseJsonc, saveCatalogue } from '../server/shopify/catalogue.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const themeDir = path.join(root, 'data/shopify/base/horizon');
const catalogue = buildCatalogue(themeDir);

const readTheme = (rel) => fs.readFileSync(path.join(themeDir, rel), 'utf8');
const errorsOf = (tpl) => checkTemplate(tpl, catalogue).errors;
const hasError = (errors, re) => errors.some((e) => re.test(`${e.where} ${e.message}`));

// A small valid home page to break in different ways.
function goodTemplate() {
  return {
    sections: {
      hero_1: {
        type: 'hero',
        settings: { section_height: 'medium', gap: 24 },
        blocks: { text_1: { type: 'text', settings: { text: '<p>Hello</p>' } } },
        block_order: ['text_1'],
      },
      list_1: { type: 'product-list', settings: {} },
    },
    order: ['hero_1', 'list_1'],
  };
}

test('catalogue finds many sections, theme blocks and templates', () => {
  assert.ok(Object.keys(catalogue.sections).length >= 30, 'sections');
  assert.ok(Object.keys(catalogue.blocks).length >= 60, 'theme blocks');
  assert.ok(catalogue.templates.length >= 10, 'templates');
  assert.deepEqual(catalogue.errors, []);
  assert.equal(catalogue.theme.name, 'Horizon');
  assert.ok(catalogue.sections.hero.blocks.includes('@theme'));
  assert.ok(catalogue.settingsSchema.length > 5);
  assert.ok(catalogue.sectionGroups['header-group'].sections.length > 0);
});

test('translation keys become English text', () => {
  assert.equal(catalogue.sections.hero.name, 'Hero');
  assert.ok(!JSON.stringify(catalogue.sections.hero).includes('"t:'));
});

test('every shipped JSON template and section group passes the checker', () => {
  const files = [
    ...fs.readdirSync(path.join(themeDir, 'templates')).filter((f) => f.endsWith('.json')).map((f) => `templates/${f}`),
    ...fs.readdirSync(path.join(themeDir, 'sections')).filter((f) => f.endsWith('.json')).map((f) => `sections/${f}`),
  ];
  assert.ok(files.length >= 10);
  for (const f of files) {
    const result = checkTemplate(readTheme(f), catalogue);
    assert.deepEqual(result.errors, [], `${f}: ${JSON.stringify(result.errors.slice(0, 3))}`);
  }
});

test('the hand-made good template passes', () => {
  assert.deepEqual(errorsOf(goodTemplate()), []);
});

test('unknown section type is an error', () => {
  const t = goodTemplate();
  t.sections.list_1.type = 'no-such-section';
  assert.ok(hasError(errorsOf(t), /unknown section type "no-such-section"/));
});

test('unknown setting id is an error', () => {
  const t = goodTemplate();
  t.sections.hero_1.settings.not_a_setting = 1;
  assert.ok(hasError(errorsOf(t), /unknown setting "not_a_setting"/));
});

test('select value outside its options is an error', () => {
  const t = goodTemplate();
  t.sections.hero_1.settings.section_height = 'gigantic';
  assert.ok(hasError(errorsOf(t), /section_height .*"gigantic" is not one of/));
});

test('range, checkbox and colour values are checked', () => {
  const t = goodTemplate();
  t.sections.hero_1.settings.gap = 1000;
  t.sections.hero_1.settings.toggle_overlay = 'yes';
  t.sections.hero_1.settings.overlay_color = 'reddish';
  const errors = errorsOf(t);
  assert.ok(hasError(errors, /gap .*above the maximum/));
  assert.ok(hasError(errors, /toggle_overlay .*true or false/));
  assert.ok(hasError(errors, /overlay_color .*not a colour/));
});

test('26 sections is over the limit', () => {
  const t = { sections: {}, order: [] };
  for (let i = 0; i < 26; i++) {
    t.sections[`d${i}`] = { type: 'divider', settings: {} };
    t.order.push(`d${i}`);
  }
  assert.ok(hasError(errorsOf(t), /26 sections, the limit is 25/));
});

test('order that does not match the sections is an error', () => {
  const t = goodTemplate();
  t.order = ['hero_1', 'ghost'];
  const errors = errorsOf(t);
  assert.ok(hasError(errors, /"order" lists "ghost" which does not exist/));
  assert.ok(hasError(errors, /"list_1" is missing from "order"/));
});

test('block_order mismatch and blocks not allowed in a section are errors', () => {
  const t = goodTemplate();
  t.sections.hero_1.block_order = [];
  t.sections.hero_1.blocks.slide = { type: '_slide', settings: {} };
  const errors = errorsOf(t);
  assert.ok(hasError(errors, /"text_1" is missing from "block_order"/));
  assert.ok(hasError(errors, /block type "_slide" is not allowed/));
});

test('nested theme blocks are checked recursively', () => {
  const t = goodTemplate();
  t.sections.hero_1.blocks.group_1 = {
    type: 'group',
    settings: {},
    blocks: { inner: { type: 'text', settings: { bad_inner: true } } },
    block_order: ['inner'],
  };
  t.sections.hero_1.block_order.push('group_1');
  assert.ok(hasError(errorsOf(t), /blocks\.group_1\.blocks\.inner\.settings\.bad_inner unknown setting/));
});

test('more than 50 blocks in a section is an error', () => {
  const t = goodTemplate();
  const sec = t.sections.hero_1;
  for (let i = 0; i < 51; i++) {
    sec.blocks[`s${i}`] = { type: 'spacer', settings: {} };
    sec.block_order.push(`s${i}`);
  }
  assert.ok(hasError(errorsOf(t), /52 blocks, the limit here is 50/));
});

test('parseJsonc handles comments and trailing commas but keeps strings', () => {
  const v = parseJsonc('/* head */ { "a": "x // not a comment", // c\n "b": [1,2,], }');
  assert.deepEqual(v, { a: 'x // not a comment', b: [1, 2] });
});

test('promptCatalogue fits the size and lists home sections first', () => {
  const text = promptCatalogue(catalogue, { maxChars: 30000 });
  assert.ok(text.length <= 30000);
  const hero = text.indexOf('SECTION hero ');
  const main = text.indexOf('SECTION main-');
  assert.ok(hero > 0 && (main === -1 || hero < main));
  assert.ok(/select\[/.test(text));
  const small = promptCatalogue(catalogue, { maxChars: 2000 });
  assert.ok(small.length <= 2000 && small.includes('left out'));
});

test('saveCatalogue writes the JSON file', () => {
  const out = path.join(root, 'data/shopify/base/horizon-catalogue.json');
  saveCatalogue(themeDir, out);
  const saved = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(Object.keys(saved.sections).length, Object.keys(catalogue.sections).length);
});
