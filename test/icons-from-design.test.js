// recipes/icons-from-design.mjs: the design's own icons replace generic ones, in reading order; arrows in links are
// not icons; nothing is changed when the counts differ (30 Nov 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designIcons, iconChanges } from '../squarespace/recipes/icons-from-design.mjs';

const html = '<section>a</section><section><span class="ic"><svg id="sprout"></svg></span><a class="btn" href="/x">Explore <svg id="arrow"></svg></a><i><svg id="dna" width="40" height="40"></svg></i></section>';

test('design icons of a section, without the arrow inside a text link', () => {
  const list = designIcons(html, 2);
  assert.equal(list.length, 2);
  assert.match(list[0], /sprout/); assert.match(list[1], /dna/);
});

test('built icon blocks get the design icons in reading order, keeping their size', () => {
  const built = [
    { id: 'b', r1: 5, c1: 3, html: '<div class="kx"><span class="ic"><svg viewBox="0 0 24 24" width="22" height="22"><path d="heart"/></svg></span></div>' },
    { id: 'a', r1: 2, c1: 3, html: '<div class="kx"><span class="ic"><svg width="22" height="22"><path d="leaf"/></svg></span></div>' },
    { id: 'link', r1: 1, c1: 1, html: '<a class="wt-arr" href="/x"><svg></svg></a>' },
  ];
  const { changes } = iconChanges(designIcons(html, 2), built);
  assert.deepEqual(changes.map((c) => c.id), ['a', 'b']);
  assert.match(changes[0].html, /<svg width="22" height="22" id="sprout">/);
  assert.match(changes[1].html, /id="dna"/);
  assert.ok(!/width="40"/.test(changes[1].html));
});

test('counts differ: nothing is changed', () => {
  const r = iconChanges(designIcons(html, 2), [{ id: 'a', r1: 1, c1: 1, html: '<span><svg width="22"></svg></span>' }]);
  assert.equal(r.changes.length, 0);
  assert.match(r.note, /counts differ/);
});

test('rows that are whole links: the row icons are kept, the arrow repeated on every row is dropped', () => {
  const row = (icon) => `<a class="tr" href="/x"><span class="ic"><svg id="${icon}"></svg></span><span>Title</span><span class="go"><svg id="arrow"></svg></span></a>`;
  const h = `<section>${['sprout', 'joint', 'dna', 'brain', 'lotus'].map(row).join('')}</section>`;
  const list = designIcons(h, 1);
  assert.deepEqual(list.map((s) => /id="(\w+)"/.exec(s)[1]), ['sprout', 'joint', 'dna', 'brain', 'lotus']);
});

test('a <rect width height> inside a design icon keeps its size (1 Dec 2026: the camera icon lost its body)', () => {
  const cam = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="5" width="13" height="14" rx="2.5"/><path d="M16 10l5-3v10l-5-3"/></svg>';
  const r = iconChanges([cam], [{ id: '1', html: '<span><svg width="22" height="22" viewBox="0 0 24 24"><circle cx="1" cy="1" r="1"/></svg></span>', r1: 1, c1: 1 }]);
  assert.equal(r.changes.length, 1);
  assert.match(r.changes[0].html, /<rect x="3" y="5" width="13" height="14" rx="2.5"\/>/);
  assert.match(r.changes[0].html, /<svg width="22" height="22" viewBox="0 0 24 24"/);
});
