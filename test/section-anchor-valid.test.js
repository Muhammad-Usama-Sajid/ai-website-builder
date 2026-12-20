// A SECTION ANCHOR SQUARESPACE REFUSES IS CAUGHT BEFORE ANY SAVE (15 Dec 2026, TOOL FIX 08:52). Northwind mz9f2b3d909e
// new-research-profile: the approved design had id="cv"; the converter made anchor "cv", the list check let it pass,
// and the save got HTTP 400 "Invalid customId. customId contains invalid characters or is too short".
// Practice site proof (maple-river-k3d1 /zz-map-test, 15 Dec 2026): "ab", "ab.c" refused; "abc", "Abc", "1abc",
// "a_bc", "a-b", 100 letters saved. Old code: the converter kept "cv", layout-check passed it, the save sent it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sqspAnchorProblem, listAnchorProblem, validAnchor, renameAnchorLinks, assertSectionAnchors } from '../squarespace/anchor-rules.mjs';
import { toList } from '../scripts/html-to-layout.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { expandPage } from '../squarespace/layout-list.mjs';

test('Squarespace rule as proven on the practice site: 3+ characters of letters, digits, _ and -', () => {
  for (const ok of ['abc', 'Abc', '1abc', 'a_bc', 'a-b', 'a'.repeat(100), 'contact', 'section-1']) assert.equal(sqspAnchorProblem(ok), null, ok);
  assert.match(sqspAnchorProblem('cv'), /too short/);
  assert.match(sqspAnchorProblem('ab'), /too short/);
  assert.match(sqspAnchorProblem('ab.c'), /characters Squarespace refuses/);
  assert.match(listAnchorProblem('cv'), /too short/);
  assert.match(listAnchorProblem('My_CV'), /small letters/);
});

test('validAnchor makes a valid name: "cv" -> "cv-section"; a good id stays', () => {
  assert.equal(validAnchor('cv'), 'cv-section');
  assert.equal(validAnchor('full-cv'), 'full-cv');
  assert.equal(validAnchor('My CV.pdf'), 'my-cv-pdf');
  assert.equal(validAnchor('2'), 'section-2');
  assert.equal(validAnchor('#faq'), 'faq');
  assert.equal(validAnchor('...'), null);
  for (const x of ['cv', 'My CV.pdf', '2', 'x']) assert.equal(listAnchorProblem(validAnchor(x)), null, x);
});

test('links to the renamed anchor change with it (this site only)', () => {
  const part = { blocks: [{ href: '#cv' }, { href: '/research-profile#cv' }, { href: 'https://other.example/#cv' }, { href: '#cvx' },
    { html: '<p>See <a href="#cv">the CV</a> and <a href="/research-profile#cv">here</a></p>' }, { items: ['<a href="#cv">x</a>'] }] };
  const n = renameAnchorLinks(part, 'cv', 'cv-section');
  assert.equal(n, 5);
  assert.deepEqual(part.blocks.map((b) => b.href).filter(Boolean), ['#cv-section', '/research-profile#cv-section', 'https://other.example/#cv', '#cvx']);
  assert.equal(part.blocks[4].html, '<p>See <a href="#cv-section">the CV</a> and <a href="/research-profile#cv-section">here</a></p>');
  assert.equal(part.blocks[5].items[0], '<a href="#cv-section">x</a>');
});

const site = { colours: { palette: { ink: '#0F2A3B', ivory: '#F7F6F2' }, themes: { dark: { background: 'ink', heading: 'ivory', body: 'ivory', label: 'ivory', line: 'ivory', button: 'ivory', buttonText: 'ink', overlay: 'ink' } }, photoOverlay: 'ink' } };
const block = (o) => ({ d: '2/3/4/10', m: '2/2/4/10', z: '', dv: null, mv: null, box: { x: 0, y: 0, w: 100, h: 50 }, display: 'block', ...o });
const read = [
  { cls: 'sec', id: 'top', label: 'Hero', bg: 'rgb(15, 42, 59)', rd: 10, rm: 12, top: 0, bgImg: null, blocks: [
    block({ kind: 'button', cls: 'b btn-b', btnCls: 'btn pri', text: 'Full CV', href: '#cv', justify: 'normal' }),
    block({ kind: 'text', cls: 'b t p2', kids: 1, inner: 'Read <a href="#cv">the CV</a>', kidCls: '', color: 'rgb(247, 246, 242)', align: 'start' }),
  ] },
  { cls: 'sec', id: 'cv', label: 'CV', bg: 'rgb(15, 42, 59)', rd: 10, rm: 12, top: 900, bgImg: null, blocks: [
    block({ kind: 'text', cls: 'b t h2', kids: 1, inner: 'CV', kidCls: '', color: 'rgb(247, 246, 242)', align: 'start' }),
  ] },
];

test('the converter gives "cv" a valid anchor and changes the page links with it (old: anchor "cv", save refused)', () => {
  const r = toList(read, site, { page: 'p', title: 'P' });
  assert.equal(r.list.sections[0].anchor, 'top');
  assert.equal(r.list.sections[1].anchor, 'cv-section');
  const s1 = JSON.stringify(r.list.sections[0]);
  assert.ok(!/#cv"/.test(s1) && !/#cv\\"/.test(s1), s1);
  assert.match(s1, /#cv-section/);
  assert.ok(r.notes.some((n) => /anchor "cv" is renamed "cv-section"/.test(n)), r.notes.join('\n'));
});

test('the list check refuses a short anchor BEFORE any save (old: "cv" passed)', () => {
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const faultsOf = (anchor) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 6, m: 6 }, anchor, blocks: [] }] }, s2), s2).faults.join('\n');
  assert.match(faultsOf('cv'), /s1: anchor "cv" is too short/);
  const ok = faultsOf('full-cv');
  assert.doesNotMatch(ok, /anchor/);
});

test('the save refuses a page document with an anchor Squarespace refuses (nothing is sent)', () => {
  const doc = (id) => ({ regions: [{ sections: [{ id: 'a1', customId: 'contact' }, { id: 'a2', ...(id ? { customId: id } : {}) }] }] });
  assert.throws(() => assertSectionAnchors(doc('cv'), 'page x'), /STOPPED: page x: section 2: anchor "cv" is too short.*nothing saved/);
  assert.throws(() => assertSectionAnchors(doc('ab.c')), /characters Squarespace refuses/);
  assert.doesNotThrow(() => assertSectionAnchors(doc('full-cv')));
  assert.doesNotThrow(() => assertSectionAnchors(doc(null)));
});
