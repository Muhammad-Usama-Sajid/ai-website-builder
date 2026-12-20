import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { closeDevMcp, learn, listTools, validateGraphql, validateTheme } from '../server/shopify/devmcp.js';
import { newOffenses, themeCheck } from '../server/shopify/themecheck.js';

const GOOD = fileURLToPath(new URL('./fixtures/shopify-theme/', import.meta.url));
let BROKEN;

/** Copy the good fixture to a temp folder and plant one mistake per file. */
function makeBrokenTheme() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sqsp-shopify-broken-'));
  fs.cpSync(GOOD, dir, { recursive: true });
  const sections = path.join(dir, 'sections');
  // Unknown filter.
  const hero = path.join(sections, 'hero.liquid');
  fs.writeFileSync(hero, fs.readFileSync(hero, 'utf8').replace('| escape }}', '| made_up_filter }}'));
  // Unclosed {% if %}.
  fs.writeFileSync(path.join(sections, 'unclosed.liquid'), [
    '<div>',
    '{% if section.settings.show %}',
    '  <p>Hi</p>',
    '</div>',
    '{% schema %}',
    '{ "name": "Unclosed", "settings": [] }',
    '{% endschema %}',
    '',
  ].join('\n'));
  // Schema JSON with a missing comma and a setting type that does not exist.
  fs.writeFileSync(path.join(sections, 'bad-schema.liquid'), [
    '<p>{{ section.settings.title }}</p>',
    '{% schema %}',
    '{',
    '  "name": "Bad"',
    '  "settings": [',
    '    { "type": "not_a_type", "id": "title", "label": "Title" }',
    '  ]',
    '}',
    '{% endschema %}',
    '',
  ].join('\n'));
  return dir;
}

const BROKEN_FILES = ['sections/hero.liquid', 'sections/unclosed.liquid', 'sections/bad-schema.liquid'];

before(() => {
  BROKEN = makeBrokenTheme();
});

after(() => {
  closeDevMcp();
  fs.rmSync(BROKEN, { recursive: true, force: true });
});

describe('themeCheck', () => {
  test('good fixture has no errors', async () => {
    const { offenses, counts } = await themeCheck(GOOD);
    assert.equal(counts.error, 0, JSON.stringify(offenses, null, 2));
  });

  test('broken copy reports each planted mistake', async () => {
    const { offenses, counts } = await themeCheck(BROKEN);
    const has = (file, check, text) => offenses.some((o) => o.file === file && o.check === check
      && o.severity === 'error' && o.message.includes(text));
    assert.ok(has('sections/hero.liquid', 'UnknownFilter', 'made_up_filter'), JSON.stringify(offenses));
    assert.ok(has('sections/unclosed.liquid', 'LiquidHTMLSyntaxError', ''), JSON.stringify(offenses));
    assert.ok(has('sections/bad-schema.liquid', 'ValidSchema', 'Expected comma'), JSON.stringify(offenses));
    assert.ok(counts.error >= 3);
    const filter = offenses.find((o) => o.check === 'UnknownFilter');
    assert.equal(filter.line, 2, 'lines are 1-based');
  });

  test('files option limits the report', async () => {
    const { offenses } = await themeCheck(BROKEN, { files: ['sections/hero.liquid'] });
    assert.ok(offenses.length > 0);
    assert.ok(offenses.every((o) => o.file === 'sections/hero.liquid'));
  });
});

describe('newOffenses', () => {
  const old = { file: 'sections/a.liquid', line: 3, column: 1, severity: 'warning', check: 'X', message: 'old' };

  test('ignores old offenses that only moved lines', () => {
    const fresh = { file: 'sections/a.liquid', line: 9, column: 2, severity: 'error', check: 'Y', message: 'new' };
    const result = newOffenses({ offenses: [old] }, { offenses: [{ ...old, line: 7 }, fresh] });
    assert.deepEqual(result, [fresh]);
  });

  test('a second copy of an old offense counts as new', () => {
    assert.equal(newOffenses([old], [old, { ...old, line: 20 }]).length, 1);
  });

  test('real run: only the planted mistakes are new', async () => {
    const before = await themeCheck(GOOD);
    const after = await themeCheck(BROKEN);
    const added = newOffenses(before, after);
    assert.ok(added.length >= 3);
    assert.deepEqual([...new Set(added.map((o) => o.file))].sort(), [...BROKEN_FILES].sort());
  });
});

describe('Dev MCP (local stdio server)', () => {
  // learn_shopify_api is the gate for every validator. If it cannot run here
  // (for example it needs a network that is not available), skip with the reason.
  let skipReason = null;
  before(async () => {
    try {
      await learn('liquid');
      await learn('admin');
    } catch (err) {
      skipReason = `Dev MCP learn_shopify_api unavailable: ${err.message}`;
    }
  });

  test('lists its tools', async () => {
    const names = (await listTools()).map((t) => t.name);
    for (const name of ['learn_shopify_api', 'validate', 'validate_theme']) assert.ok(names.includes(name), names.join());
  });

  test('validateTheme passes the good fixture', async (t) => {
    if (skipReason) return t.skip(skipReason);
    const started = Date.now();
    const result = await validateTheme(GOOD, ['layout/theme.liquid', 'sections/hero.liquid', 'templates/index.json',
      'config/settings_schema.json', 'locales/en.default.json']);
    t.diagnostic(`validateTheme took ${Date.now() - started} ms`);
    assert.equal(result.ok, true, JSON.stringify(result.problems));
    assert.equal(result.problems.filter((p) => p.severity === 'error').length, 0);
  });

  test('validateTheme flags the broken files', async (t) => {
    if (skipReason) return t.skip(skipReason);
    const result = await validateTheme(BROKEN, BROKEN_FILES);
    assert.equal(result.ok, false);
    for (const file of BROKEN_FILES) {
      assert.ok(result.problems.some((p) => p.file === file && p.severity === 'error'), `${file}: ${result.raw}`);
    }
    assert.ok(result.problems.some((p) => p.message.includes('made_up_filter')));
  });

  test('validateTheme reports a file that does not exist', async (t) => {
    if (skipReason) return t.skip(skipReason);
    const result = await validateTheme(GOOD, ['sections/nope.liquid']);
    assert.equal(result.ok, false);
    assert.equal(result.problems[0].file, 'sections/nope.liquid');
  });

  test('validateGraphql accepts a real admin query', async (t) => {
    if (skipReason) return t.skip(skipReason);
    const result = await validateGraphql('query { shop { name } }', { api: 'admin' });
    assert.equal(result.ok, true, result.raw);
    assert.deepEqual(result.problems, []);
  });

  test('validateGraphql rejects a made-up field', async (t) => {
    if (skipReason) return t.skip(skipReason);
    const result = await validateGraphql('query { shop { name madeUpField } }', { api: 'admin', version: '2026-10' });
    assert.equal(result.ok, false);
    assert.match(result.problems[0].message, /madeUpField/);
    assert.equal(result.version, '2026-10');
  });

  test('validateGraphql reports the scopes a mutation needs', async (t) => {
    if (skipReason) return t.skip(skipReason);
    const result = await validateGraphql('mutation { productCreate(product: {title: "x"}) { product { id } } }');
    assert.equal(result.ok, true, result.raw);
    assert.ok(result.scopes.includes('write_products'), result.scopes.join());
  });

  test('a tool error becomes a clear thrown error', async (t) => {
    if (skipReason) return t.skip(skipReason);
    await assert.rejects(validateGraphql('query { shop { name } }', { version: '1999-01' }), /not available/);
  });
});
