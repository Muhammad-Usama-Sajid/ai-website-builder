// ONE SEARCH OVER ALL KNOWLEDGE + THE GATE (owner 9 Dec 2026, point 5): scripts/knowledge.mjs. Neutral made-up data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { linesWith, findKnowledge, searchFaults, readSearchLog, SOURCES } from '../scripts/knowledge.mjs';

test('the lines holding every word (any order, a word may be the start of a longer one)', () => {
  const t = 'a native circle shape\nStretch OFF keeps the circle round\nnothing here';
  assert.deepEqual(linesWith(t, 'circle stretch').map((h) => h.line), [2]);
  assert.deepEqual(linesWith(t, 'circ').map((h) => h.line), [1, 2]);
  assert.deepEqual(linesWith(t, ''), []);
});

test('one search reads every source at once, the client decisions too, and the map rows', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kn-'));
  for (const f of SOURCES) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), f.includes('PLAYBOOK') ? '| Number circles | a native circle shape, Stretch OFF |' : 'other words'); }
  fs.mkdirSync(path.join(root, 'data/clients/c1/design'), { recursive: true }); fs.writeFileSync(path.join(root, 'data/clients/c1/design/OWNER-DECISIONS.md'), 'circle: her sage ring');
  const map = { rows: [{ id: 'shape.stretch', name: 'Shape Stretch', what: 'a circle stays round', state: 'proven-data' }] };
  const r = findKnowledge('circle', { client: 'c1', root, map });
  assert.deepEqual(r.files.map((h) => h.file).sort(), ['data/clients/c1/design/OWNER-DECISIONS.md', 'knowledge/NATIVE-PLAYBOOK.md']);
  assert.deepEqual(r.map.map((x) => x.id), ['shape.stretch']);
  fs.rmSync(root, { recursive: true, force: true });
});

test('the gate: a code part or a look-kit CSS part needs a logged search "for" it', () => {
  const x = { sections: [{ blocks: [{ type: 'code', part: 'badge' }, { type: 'code', part: 'badge' }, { type: 'text' }] }] };
  const site = { look: { css: ['look/hero-fade.css'] } };
  assert.equal(searchFaults(x, site, []).length, 2);
  const log = [{ words: 'round badge words', for: 'code: badge' }, { words: 'photo fade', for: 'css: hero-fade' }];
  assert.deepEqual(searchFaults(x, site, log), []);
  assert.equal(searchFaults(x, site, [{ words: 'badge', for: null }]).length, 2, 'a search without "for" counts for no choice');
  assert.deepEqual(readSearchLog('no-such-client', { root: os.tmpdir() }), []);
});

test('a check fails where a native way is known: a code part that draws a number circle (owner method 4); a badge with words is not one', async () => {
  const { dashCodeFaults } = await import('../scripts/layout-check.mjs');
  const files = { 'c/step.html': '<div class="s"><span>{{n}}</span></div><style>.s{width:58px;height:58px;border-radius:50%}</style>', 'c/one.html': '<div class="o">1</div><style>.o{border-radius: 50%}</style>', 'c/badge.html': '<div class="b"><b>MassHealth accepted</b></div><style>.b{border-radius:50%}</style>' };
  const look = { code: { step: 'c/step.html', one: 'c/one.html', badge: 'c/badge.html' } };
  const f = dashCodeFaults([{ at: 's1 a', type: 'code', part: 'step' }, { at: 's1 b', type: 'code', part: 'one' }, { at: 's1 c', type: 'code', part: 'badge' }], look, (p) => files[p]);
  assert.equal(f.filter((l) => /NATIVE WAY KNOWN: code part "(step|one)" draws a number circle/.test(l)).length, 2, f.join(' | '));
  assert.ok(!f.some((l) => /"badge"/.test(l)), 'a badge with words stays a small code block (owner method 3)');
});

test('native survey: the transform anchor (block.design.anchor) is a list value, checked, written as transforms.origin and drawn', async () => {
  const { designFaults, transformsOf, designCss } = await import('../squarespace/design-options.mjs');
  const { designVarsOf } = await import('../scripts/grid-design.mjs');
  assert.deepEqual(designFaults({ anchor: [0, 50], rotate: 90 }, 'b', { type: 'line' }), []);
  assert.ok(designFaults({ anchor: [120, 0] }, 'b', { type: 'line' }).some((l) => /anchor \[x, y\]/.test(l)));
  const o = transformsOf({ anchor: [0, 50], rotate: 90 }).origin; assert.equal(o.x.value, 0); assert.equal(o.y.value, 50);
  assert.equal(transformsOf({}).origin.x.value, 50, 'no anchor: the middle as before');
  assert.match(designCss('x1', { design: { rotate: 90, anchor: [0, 50] } }), /transform-origin:0% 50%/);
  assert.deepEqual(designVarsOf({ design: { anchor: [0, 50] } }), ['--dao:0% 50%']);
});

test('native survey: pin and lock (map rows block.toolbar.pin, block.lock): list fields, checked, carried by the grid page, written in the layout of both devices', async () => {
  const { pinLock } = await import('../squarespace/layout-changes.mjs');
  const { designDataOf } = await import('../scripts/grid-design.mjs');
  const layout = { desktop: { stickyScroll: { enabled: false, position: 'top', offset: { unit: 'px', value: 0 } }, isLocked: false }, mobile: { isLocked: false } };
  pinLock(layout, { pin: true, lock: true });
  assert.equal(layout.desktop.stickyScroll.enabled, true); assert.equal(layout.desktop.stickyScroll.offset.value, 0, 'the rest stays');
  assert.equal(layout.mobile.stickyScroll.enabled, true); assert.equal(layout.mobile.isLocked, true);
  const plain = { desktop: { isLocked: false } }; pinLock(plain, {}); assert.deepEqual(plain, { desktop: { isLocked: false } }, 'nothing asked: nothing changes');
  assert.match(designDataOf({ pin: true, lock: true }), /data-pin="true" data-lock="true"/);
  const { checkExpanded } = await import('../scripts/layout-check.mjs'); const { expandPage } = await import('../squarespace/layout-list.mjs');
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const f = (b) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 8, m: 8 }, blocks: [{ key: 'l', type: 'line', d: [2, 8, 1, 2], m: [2, 8, 1, 2], ...b }] }] }, s2), s2).faults.filter((l) => /pin|lock|field/.test(l));
  assert.deepEqual(f({ pin: true, lock: true }), []); assert.ok(f({ pin: 'yes' }).some((l) => /pin is true or left out/.test(l)));
});
