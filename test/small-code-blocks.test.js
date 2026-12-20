// SMALL CODE BLOCKS (owner, 6 Dec 2026): "small code blocks (icons, arrows, small floating cards, not whole code
// sections) need NO per-item OK from the owner. Allowed in medium numbers per page. Change the check so it stops only for
// whole code sections without the owner's OK." Before: every code block without an allowed-code.json entry was refused
// ("CODE RULE coded part"), so the approved Home's 4 icon tiles + 3 arrow tiles stopped the save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeStrings, codeRuleItems, SMALL_CODE_MAX, pageSaveRefusal } from '../squarespace/code-rules.mjs';

const tile = (n) => `<div class="wt-ic-${n}" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/></svg></div><style>.wt-ic-${n}{width:54px;height:54px;border-radius:50%;background:#F4ECE1}</style>`;
const block = (id, html, [c1, c2, r1, r2]) => ({ layout: { desktop: { start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 }, visible: true } }, content: { value: { id, value: { html } } } });
const section = (id, rows, blocks) => ({ id, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows } } }, gridContents: blocks } });
const page = (...secs) => ({ regions: [{ sections: secs }] });
const coded = (items) => items.filter((i) => /CODE RULE/.test(i));

test('small code blocks (icons, arrows) pass without a per-item OK', () => {
  const doc = page(section('s1', 5, [block('a1', tile('shield'), [2, 4, 2, 4]), block('a2', tile('pin'), [8, 10, 2, 4])]));
  const codes = codeStrings(doc);
  assert.deepEqual(codes.filter((c) => c.code).map((c) => c.small), [true, true]);
  assert.deepEqual(coded(codeRuleItems(codes, { page: 'home' })), []);
});

test('a WHOLE code section still stops without the owner\'s OK', () => {
  const doc = page(section('s2', 10, [block('w1', tile('big'), [2, 26, 1, 11])]));
  const items = coded(codeRuleItems(codeStrings(doc), { page: 'home' }));
  assert.equal(items.length, 1); assert.match(items[0], /CODE RULE coded part \[block w1\]/);
  // two half-width code blocks that together cover the section are a code section too
  const two = page(section('s3', 10, [block('h1', tile('l'), [2, 14, 1, 11]), block('h2', tile('r'), [14, 26, 1, 11])]));
  assert.equal(coded(codeRuleItems(codeStrings(two), { page: 'home' })).length, 2);
});

test('medium numbers only: past the limit the check stops once', () => {
  const many = Array.from({ length: SMALL_CODE_MAX + 1 }, (_, i) => block(`m${i}`, tile(`n${i}`), [2 + (i % 12) * 2, 3 + (i % 12) * 2, 1 + Math.floor(i / 12) * 2, 2 + Math.floor(i / 12) * 2]));
  const items = coded(codeRuleItems(codeStrings(page(section('s4', 20, many))), { page: 'home' }));
  assert.equal(items.length, 1); assert.match(items[0], /too many small code blocks: 11/);
  const ok = coded(codeRuleItems(codeStrings(page(section('s5', 20, many.slice(0, SMALL_CODE_MAX)))), { page: 'home' }));
  assert.deepEqual(ok, []);
});

test('a small code block still may style only itself and has no script', () => {
  const leak = '<div class="x">↗</div><style>.x{color:red} .sqs-block-button-element{color:red}</style>';
  const script = '<div class="y">↗</div><script>alert(1)</script>';
  const items = coded(codeRuleItems(codeStrings(page(section('s6', 5, [block('l1', leak, [2, 4, 1, 3]), block('l2', script, [6, 8, 1, 3])]))), { page: 'home' }));
  assert.ok(items.some((i) => /style on native blocks \[block l1\]/.test(i)), 'a rule reaching outside is still refused');
  assert.ok(items.some((i) => /script \[block l2\]/.test(i)), 'a script is still refused');
});

test('the SAVE check: small code blocks are saved, a whole code section or too many small ones are not', () => {
  const empty = page(section('s1', 20, []));
  const small = page(section('s1', 20, [block('a1', tile('shield'), [2, 4, 2, 4]), block('a2', tile('pin'), [8, 10, 2, 4])]));
  assert.equal(pageSaveRefusal(empty, small, { page: 'home' }), null);
  const whole = page(section('s1', 20, [block('w1', tile('big'), [2, 26, 1, 21])]));
  assert.match(pageSaveRefusal(empty, whole, { page: 'home' }), /HIDDEN STYLING: NOT SAVED[\s\S]*coded part/);
  const many = page(section('s1', 20, Array.from({ length: SMALL_CODE_MAX + 1 }, (_, i) => block(`m${i}`, tile(`n${i}`), [2 + (i % 12) * 2, 3 + (i % 12) * 2, 1 + Math.floor(i / 12) * 2, 2 + Math.floor(i / 12) * 2]))));
  assert.match(pageSaveRefusal(empty, many, { page: 'home' }), /too many small code blocks/);
});

test('NATIVE FIRST (sqsp-map.mjs): new small code blocks are saved without a per-item OK; a whole code section is not', async () => {
  const { nativeFirstRefusal } = await import('../squarespace/sqsp-map.mjs');
  const codeOf = (id, html, p) => { const b = block(id, html, p); b.content.value.definitionName = 'website.components.code'; return b; };
  const empty = page(section('s1', 20, []));
  const map = { rows: [] };
  assert.equal(nativeFirstRefusal(empty, page(section('s1', 20, [codeOf('a1', tile('a'), [2, 4, 2, 4]), codeOf('a2', tile('b'), [8, 10, 2, 4])])), { page: 'home', map }), null);
  assert.match(nativeFirstRefusal(empty, page(section('s1', 20, [codeOf('w1', tile('w'), [2, 26, 1, 21])])), { page: 'home', map }), /NATIVE FIRST: NOT SAVED/);
});

test('8 Dec 2026, ONE rule: small code blocks need no OK; a code block that RUNS A SCRIPT needs the owner\'s "OK CODE <name>" (one approval is enough)', async () => {
  const { nativeFirstRefusal, nativeRowFor } = await import('../squarespace/sqsp-map.mjs');
  const mapHtml = '<div id="wrkhrd-pt-map"></div><script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script><script>L.map("wrkhrd-pt-map")</script>';
  const codeOf = (id, html, p) => { const b = block(id, html, p); b.content.value.definitionName = 'website.components.code'; return b; };
  const empty = page(section('s1', 30, []));
  const withMap = page(section('s1', 30, [codeOf('map1', mapHtml, [2, 26, 19, 27])]));
  const okCode = [{ kind: 'code', page: 'personal-training', match: 'wrkhrd-pt-map', _approval: { via: 'comment', commentId: 'c1' } }];
  // without an OK: the save is refused, and the native way offered for a map script is the map block (not a shape)
  assert.equal(nativeRowFor(mapHtml), 'block-type.map');
  assert.match(nativeFirstRefusal(empty, withMap, { page: 'personal-training', map: { rows: [] } }), /NATIVE FIRST: NOT SAVED[\s\S]*block-type\.map[\s\S]*OK CODE/);
  assert.ok(coded(codeRuleItems(codeStrings(withMap), { page: 'personal-training' })).some((i) => /CODE RULE script[\s\S]*OK CODE <name>/.test(i)));
  // with ONLY "OK CODE wrkhrd-pt-map" (no OK SCRIPT): both checks pass
  assert.equal(nativeFirstRefusal(empty, withMap, { page: 'personal-training', allowed: okCode, map: { rows: [] } }), null);
  assert.deepEqual(coded(codeRuleItems(codeStrings(withMap), { page: 'personal-training', allowedScripts: okCode })), []);
  // an older "OK SCRIPT" entry still lets the script itself pass the code rules
  const okScript = [{ page: 'personal-training', match: 'wrkhrd-pt-map', _approval: { via: 'comment', commentId: 'c2' } }];
  assert.deepEqual(coded(codeRuleItems(codeStrings(withMap), { page: 'personal-training', allowedScripts: okScript })).filter((i) => /script/.test(i)), []);
  // another page: the OK does not carry over
  assert.match(nativeFirstRefusal(empty, withMap, { page: 'home', allowed: okCode, map: { rows: [] } }), /NOT SAVED/);
});
