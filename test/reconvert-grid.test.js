// THE RE-CONVERT STEP FOR OLD GRID PAGES (work order 6, owner 8 Dec 2026): Wellness and Stacy pages drawn before the
// new rules hold site colours as colour codes and list points as one text block each with a line between them. The
// step changes the GRID PAGE (the source), so the list converted from it again keeps its proof of origin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridBlocks, colourNames, pointsToLists, hexOf } from '../scripts/reconvert-grid.mjs';

const t = (d, m, words) => `<div class="fe-block b t p3" style="--d:${d};--m:${m}"><div class="sqs-block html-block sqs-block-html"><div class="sqs-block-content"><div class="sqs-html-content"><p class="sqsrte-small" style="white-space:pre-wrap;" data-rte-preserve-empty="true">${words}</p></div></div></div></div>`;
const line = (d, m) => `<div class="fe-block b line fill" style="--d:${d};--m:${m}"></div>`;
const page = `<section><div class="fluid-engine">
${t('10/14/12/26', '20/2/22/10', '• Birth planning and&nbsp;preparation')}
${line('12/14/13/26', '22/2/23/10')}
${t('13/14/15/26', '23/2/25/10', '<span class="sqsrte-text-color--custom" style="color: #41594A;">• Pregnancy education</span>')}
${line('15/14/16/26', '25/2/26/10')}
${t('16/14/18/26', '26/2/28/10', '• Comfort techniques')}
${t('2/2/4/12', '2/2/4/10', 'A heading text, not a point')}
</div></section>`;

test('the grid blocks of a page are found with their places', () => {
  const b = gridBlocks(page);
  assert.equal(b.length, 6);
  assert.deepEqual(b[0].d, [10, 14, 12, 26]); assert.deepEqual(b[0].m, [20, 2, 22, 10]);
});

test('a site colour stored as a colour code becomes its palette class; an extra colour stays', () => {
  const r = colourNames(page.replace('Comfort techniques', '<span class="sqsrte-text-color--custom" style="color: #6A605B;">Comfort</span>'), { darkAccent: '#41594A' });
  assert.equal(r.n, 1);
  assert.match(r.html, /<span class="sqsrte-text-color--darkAccent">• Pregnancy education/);
  assert.match(r.html, /style="color: #6A605B;"/);
});

test('3 typed point blocks become ONE real list over their rows; the lines between them go; other texts stay', () => {
  const r = pointsToLists(page);
  assert.equal(r.lists, 1); assert.equal(r.linesRemoved, 2);
  const b = gridBlocks(r.html);
  assert.equal(b.length, 2, 'the list + the heading text');
  assert.deepEqual(b[0].d, [10, 14, 18, 26]); assert.deepEqual(b[0].m, [20, 2, 28, 10]);
  assert.match(b[0].html, /<ul data-rte-list="default"><li><p class="sqsrte-small"[^>]*>Birth planning and&nbsp;preparation<\/p><\/li><li><p[^>]*><span class="sqsrte-text-color--custom" style="color: #41594A;">Pregnancy education<\/span><\/p><\/li><li><p[^>]*>Comfort techniques<\/p><\/li><\/ul>/);
  assert.match(b[1].html, /A heading text, not a point/);
  assert.equal(pointsToLists(page.replace(/• /g, '')).lists, 0, 'no typed bullets = not a list');
});

test('8 Dec 2026: EVERY colour form is read: palette span in any order, a plain colour span, a colour on the paragraph, #rgb and rgb()', () => {
  const slots = { darkAccent: '#41594A', accent: '#AABBCC' };
  assert.equal(hexOf('rgb(65, 89, 74)'), '#41594A'); assert.equal(hexOf('#abc'), '#AABBCC'); assert.equal(hexOf('red'), null);
  const r = colourNames([
    '<p><span style="color: #41594A;" class="sqsrte-text-color--custom">a</span></p>',
    '<p><span style="color:rgb(65, 89, 74)">b</span></p>',
    '<h2 style="color:#41594A;white-space:pre-wrap;">c</h2>',
    '<p style="color: #abc">d</p>',
    '<p style="color:#123456">e</p>',
  ].join(''), slots);
  assert.equal(r.n, 4);
  assert.match(r.html, /<span class="sqsrte-text-color--darkAccent">a<\/span>/);
  assert.match(r.html, /<span class="sqsrte-text-color--darkAccent">b<\/span>/);
  assert.match(r.html, /<h2 style="white-space:pre-wrap;"><span class="sqsrte-text-color--darkAccent">c<\/span><\/h2>/);
  assert.match(r.html, /<p><span class="sqsrte-text-color--accent">d<\/span><\/p>/);
  assert.match(r.html, /<p style="color:#123456">e<\/p>/, 'not a site colour: stays (the list check names it)');
});

test('8 Dec 2026: 2 point blocks are a list too, and one block of only typed bullets becomes a real list', () => {
  const two = `<section>${t('10/14/12/26', '20/2/22/10', '• One')}${t('12/14/14/26', '22/2/24/10', '• Two')}</section>`;
  const r = pointsToLists(two);
  assert.equal(r.lists, 1);
  assert.match(r.html, /<ul data-rte-list="default"><li><p[^>]*>One<\/p><\/li><li><p[^>]*>Two<\/p><\/li><\/ul>/);
  const one = `<section>${t('10/14/14/26', '20/2/24/10', '• First</p><p class="sqsrte-small">✓ Second')}</section>`;
  const o = pointsToLists(one);
  assert.equal(o.lists, 1);
  assert.match(o.html, /<li><p class="sqsrte-small"[^>]*>First<\/p><\/li><li><p class="sqsrte-small"[^>]*>Second<\/p><\/li>/);
  const mixed = `<section>${t('10/14/14/26', '20/2/24/10', '• First</p><p>Not a point')}</section>`;
  assert.equal(pointsToLists(mixed).lists, 0, 'a single block with a normal paragraph stays');
});

test('8 Dec 2026: points of two SECTIONS with the same columns and rows are two lists, not one', () => {
  const s = (w) => `<section>${t('10/14/12/26', '20/2/22/10', `• ${w} a`)}${t('12/14/14/26', '22/2/24/10', `• ${w} b`)}</section>`;
  const r = pointsToLists(s('S3') + s('S5'));
  assert.equal(r.lists, 2);
  const b = gridBlocks(r.html);
  assert.equal(b.length, 2);
  assert.match(b[0].html, /S3 a.*S3 b/); assert.doesNotMatch(b[0].html, /S5/);
  assert.match(b[1].html, /S5 a.*S5 b/);
});
