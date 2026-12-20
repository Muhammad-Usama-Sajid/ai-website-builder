// WORK ORDER 6 (owner, 8 Dec 2026): the list rules that the Stacy build (6-7 Dec) went around, each failing on the old
// way: list points as separate blocks (Home 12, Services 25), site colours stored as custom colour codes (53 spans),
// unapproved extra colours (80 spans), turned divider lines lying on text, a dash drawn by a code block, the step
// circles' style copied 4 times. And the new native ways: ONE real list ("items"), colours by NAME, code "vars".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointBlockFaults, lineOverTextFaults, dashCodeFaults, codeRepeatFaults, textColourFaults } from '../scripts/layout-check.mjs';
import { textHtml, codeHtml, codeStyleOf } from '../squarespace/layout-list.mjs';
import { inlineTextStyleFaults } from '../squarespace/code-rules.mjs';

const pt = (key, words, r) => ({ key, at: `s5 ${key}`, type: 'text', style: 'p3', words, d: [14, 26, r, r + 2], m: [2, 10, r, r + 2] });

test('3+ typed list points as separate blocks = make ONE list (Stacy Services s3: 5 point blocks)', () => {
  const blocks = [pt('p1', '• Birth planning', 10), pt('p2', '• Pregnancy education', 13), pt('p3', '• Comfort techniques', 16), pt('p4', '✓ Partner guidance', 19)];
  const f = pointBlockFaults(blocks, 's5');
  assert.equal(f.length, 1); assert.match(f[0], /4 list points are 4 separate text blocks .*make ONE text block with "items"/);
  assert.deepEqual(pointBlockFaults(blocks.slice(0, 2), 's5'), [], 'two points may stand alone');
  assert.deepEqual(pointBlockFaults([pt('a', 'Birth planning', 10), pt('b', 'Education', 13), pt('c', 'Comfort', 16)], 's5'), [], 'no typed bullets = not a list');
});

test('ONE real list: "items" build Squarespace\'s own list markup (map row text.lists), no inline style but the editor\'s own', () => {
  const h = textHtml({ type: 'text', style: 'p3', items: ['Birth planning', 'Comfort <em>techniques</em>'] });
  assert.match(h, /^<ul data-rte-list="default"><li><p class="sqsrte-small" style="white-space:pre-wrap;" data-rte-preserve-empty="true">Birth planning<\/p><\/li><li>/);
  assert.match(textHtml({ type: 'text', style: 'p2', items: ['a'], ordered: true }), /^<ol data-rte-list="default">/);
  assert.deepEqual(inlineTextStyleFaults(h), []);
});

test('colours by NAME: a site colour is Squarespace\'s palette class with NO style; an extra colour keeps the editor\'s custom span', () => {
  const byName = textHtml({ type: 'text', style: 'p2', words: 'Hi <a href="/x">there</a>', color: 'accent' });
  assert.equal(byName, '<p style="white-space:pre-wrap;" data-rte-preserve-empty="true"><span class="sqsrte-text-color--accent">Hi <a href="/x"><span class="sqsrte-text-color--accent">there</span></a></span></p>');
  assert.doesNotMatch(byName, /style="color/);
  assert.match(textHtml({ type: 'text', style: 'p2', words: 'Hi', color: '#6A605B' }), /sqsrte-text-color--custom" style="color: #6A605B;"/);
});

test('the list check: a site colour written as a code, an unapproved extra colour, an unknown name', () => {
  const site = { colours: { extra: { '#6A605B': 'muted body text (owner OK 8 Dec)' } } };
  Object.defineProperty(site, '__slots', { value: { white: '#FFFDF9', lightAccent: '#FAF5EE', accent: '#9C3D5E', darkAccent: '#41594A', black: '#2B2622' } });
  assert.deepEqual(textColourFaults('accent', site, 's1 t'), []);
  assert.match(textColourFaults('#9c3d5e', site, 's1 t')[0], /is the site colour "accent": write "color": "accent"/);
  assert.deepEqual(textColourFaults('#6A605B', site, 's1 t'), [], 'an approved extra colour');
  assert.match(textColourFaults('#F2DADF', site, 's1 t')[0], /not an approved extra colour/);
  assert.match(textColourFaults('berry', site, 's1 t')[0], /one of the site's colours by name/);
});

test('a turned line next to or over text = a thin 1-column shape; a turned line in free space is fine', () => {
  const text = { at: 's5 t', type: 'text', style: 'p2', words: 'x', d: [2, 6, 11, 14], m: [2, 10, 1, 3] };
  const onText = { at: 's5 v1', type: 'line', d: [5, 9, 10, 13], m: [2, 10, 4, 5], design: { rotate: 90 }, mdesign: { rotate: 0 } };
  assert.match(lineOverTextFaults([text, onText])[0], /turned line next to or over s5 t .*thin 1-column shape/);
  const free = { ...onText, d: [14, 18, 10, 13] };
  assert.deepEqual(lineOverTextFaults([text, free]), []);
  assert.deepEqual(lineOverTextFaults([text, { ...onText, design: { opacity: 20 } }]), [], 'a flat line is not turned');
});

test('a dash or plain line drawn by a code block = a native line or shape (Stacy mh-dash); a seal with words is fine', () => {
  const look = { code: { dash: 'look/code/dash.html', seal: 'look/code/seal.html' } };
  const files = { 'look/code/dash.html': '<div class="sd-dash" aria-hidden="true"></div>\n<style>.sd-dash { border-left: 1.5px dashed #9DB49A; }</style>', 'look/code/seal.html': '<div class="seal">MassHealth accepted</div><style>.seal{}</style>' };
  const read = (f) => files[f];
  const f = dashCodeFaults([{ at: 's3 d1', type: 'code', part: 'dash' }, { at: 's3 d2', type: 'code', part: 'dash' }, { at: 's1 s', type: 'code', part: 'seal' }], look, read);
  assert.equal(f.length, 1); assert.match(f[0], /"dash" draws only a line .*never a code block for a dash/);
});

test('the same code style twice: a part with a <style> used 4 times, or 4 parts with the same style (Stacy step circles)', () => {
  const style = (n) => `<div class="sd-step"><span>${n}</span></div>\n<style>\n/* step ${n} */\n.sd-step { width: 58px; }\n</style>`;
  const files = { 'c/1.html': style(1), 'c/2.html': style(2), 'c/one.html': '<div class="sd-step"><span>{{n}}</span></div><style>.sd-step{width:58px}</style>' };
  const read = (f) => files[f];
  const x4parts = { sections: [{ blocks: [{ type: 'code', part: 's1' }, { type: 'code', part: 's2' }] }] };
  assert.match(codeRepeatFaults(x4parts, { code: { s1: 'c/1.html', s2: 'c/2.html' } }, read).join(' '), /"s1" and "s2" hold the same style: ONE part with "vars"/);
  const oneUsedTwice = { sections: [{ blocks: [{ type: 'code', part: 'one', vars: { n: 1 } }, { type: 'code', part: 'one', vars: { n: 2 } }] }] };
  assert.match(codeRepeatFaults(oneUsedTwice, { code: { one: 'c/one.html' } }, read)[0], /used 2 times .*put the style ONCE in the site kit/);
});

test('code "vars": one part, the number per block; a missing var stops', () => {
  assert.equal(codeHtml('<div class="sd-step"><span>{{n}}</span></div>', { n: 3 }), '<div class="sd-step"><span>3</span></div>');
  assert.throws(() => codeHtml('<span>{{n}}</span>', {}), /\{\{n\}\} has no value/);
  assert.equal(codeHtml('<b>no vars</b>'), '<b>no vars</b>');
  assert.equal(codeStyleOf('<i></i><style>/* c */ .a { x: 1 }\n</style>'), '.a { x: 1 }');
});

test('the grid page draws an accordion from a list (the gap the Stacy build went around on 6 Dec 2026)', async () => {
  const { blockStarter } = await import('../scripts/grid-design.mjs');
  const h = blockStarter({ type: 'accordion', at: 's8 faq', d: [2, 12, 3, 10], m: [2, 10, 3, 12], items: [{ title: 'Is a doula covered?', body: 'Yes <em>often</em>.' }], multiple: true }, {}, {});
  assert.match(h, /class="fe-block b acc"/);
  const acc = JSON.parse(/data-acc="([^"]*)"/.exec(h)[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  assert.deepEqual(acc, { items: [{ title: 'Is a doula covered?', body: 'Yes <em>often</em>.' }], multiple: true });
});
