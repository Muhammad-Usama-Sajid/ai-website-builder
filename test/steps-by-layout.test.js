// NUMBERED STEPS BY LAYOUT (owner 15 Dec 2026, E3 + gap 1): "Steps in a row: one text block per step, so 3 steps = 3
// blocks. Each block uses the native Squarespace numbered list ... How wide the CSS reaches: only one place = that block's
// id; a whole page = page-wide CSS; the whole site = site-wide CSS on the native list." The starter part: test/phase1-
// starter (test 4). Here: a step keeps its own first number through the list, the grid page and the converter, and the
// owner's file lets list CSS reach one block, one page or the whole site.
// Before: a list had no "start" (a second step block would show "1"), and number circles CSS was site-wide only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { textHtml, expandPage } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { blockStarter, sectionStarter } from '../scripts/grid-design.mjs';
import { toList, readDesign } from '../scripts/html-to-layout.mjs';
import { ownerCssPermission } from '../squarespace/owner-permissions.mjs';

const site = { colours: { palette: { paper: '#FFFDF9', ink: '#2B2622' }, themes: { white: { background: 'paper', heading: 'ink', body: 'ink', label: 'ink' } } } };
const step = (n) => ({ key: `st${n}`, at: `s1 st${n}`, type: 'text', style: 'p2', items: [`<strong>Step ${n}</strong> words`], ordered: true, ...(n > 1 ? { start: n } : {}), d: [2 + (n - 1) * 8, 9 + (n - 1) * 8, 1, 3], m: [2, 10, 1 + (n - 1) * 4, 4 + (n - 1) * 4] });

test('the list writer numbers a step from its own number (<ol start>); the first step and bullets have none', () => {
  assert.match(textHtml(step(2)), /^<ol data-rte-list="default" start="2">/);
  assert.match(textHtml(step(1)), /^<ol data-rte-list="default">/);
  assert.match(textHtml({ type: 'text', style: 'p2', items: ['a'], ordered: false, start: 3 }), /^<ul data-rte-list="default">/);
});

test('the list check takes "start" only on a numbered list, as a whole number from 1', () => {
  // (the site has the "list numbers" part: a step with start needs it, test below)
  const s2 = { units: {}, look: { css: ['look/list-numbers.css'], code: {} }, images: {} };
  const f = (b) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 4, m: 12 }, blocks: [b] }] }, s2), s2, { read: () => 'ol > li > *:first-child::before { content: counter(list-item); }' }).faults.filter((t) => /start|field/.test(t));
  assert.deepEqual(f(step(2)), []);
  assert.ok(f({ ...step(2), ordered: undefined }).length, 'start on a bullet list');
  assert.ok(f({ ...step(2), start: 1.5 }).length);
});

test('a step keeps its start through the grid page and the converter (the normal path, C10; real Chrome)', async () => {
  assert.match(blockStarter(step(3), site), /start="3"/);
  const br = await chromium.launch({ channel: 'chrome', headless: true }); let read;
  try {
    const p = await br.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(`<!doctype html><head><style>.fe{display:grid;grid-template-columns:repeat(26,48px);grid-template-rows:repeat(12,30px)}.fe>.b{grid-area:var(--d);position:relative}</style></head><body>${sectionStarter({ theme: 'white', rows: { d: 4, m: 12 }, blocks: [step(1), step(2), step(3)] }, 1, { samples: { gridCss: '', section: '<section class="page-section %%THEMECLS%%" data-section-theme="%%THEME%%" data-section-id="%%SID%%" id="%%ANCHOR%%">%%BG%%<div class="content-wrapper"><div class="content">%%FE%%</div></div></section>' }, site, codeOf: () => '' })}</body>`);
    read = await p.evaluate(readDesign);
  } finally { await br.close(); }
  const got = toList(read, site, { page: 'p', title: 'P' }).list.sections.flatMap((x) => x.blocks).filter((b) => Array.isArray(b.items));
  assert.deepEqual(got.map((b) => [b.ordered, b.start ?? 1]), [[true, 1], [true, 2], [true, 3]], JSON.stringify(got));
});

test('list CSS reaches one block, one page or the whole site (owner\'s file, item 3 + 12); other kinds stay as they were', () => {
  const ok = (h, css) => ownerCssPermission(h, css).ok;
  assert.equal(ok('number circles: one block', '#block-yui_3_17_2_1 ol li::before { content: counter(list-item); border-radius: 50%; }'), true);
  assert.equal(ok('number circles: page', '#collection-ab12 .sqs-block-html ol li::before { content: counter(list-item); }'), true);
  assert.equal(ok('number circles: site-wide', '.sqs-html-content ol li::before { content: counter(list-item); }'), true);
  assert.equal(ok('bullets: one block', '.fe-block-abc123 ul li::before { content: ""; }'), true);
  assert.equal(ok('number circles: wrong root', '.sqs-block-html p::before { content: "1"; }'), false);
  assert.equal(ok('accordion: one block', '#block-x .accordion-item { color: var(--a); }'), false, 'accordions keep their roots only');
});

// PRACTICE TRIAL 15 Dec 2026 (/zz-steps-row): Squarespace KEPT <ol start="2"> on save and on the live page, but its own
// number drawing, counter(rte-list), showed 1, 1, 1; a kit part with counter(list-item) showed 1, 2, 3 (the column list
// still 1, 2, 3). So a list with `start` needs that part, and a kit part with counter(rte-list) is a fault.
test('a step with its own number needs kit CSS with counter(list-item); counter(rte-list) is a fault', async () => {
  const { startNumberFaults } = await import('../scripts/layout-check.mjs');
  const x = { sections: [{ blocks: [step(1), step(2), step(3)] }] };
  const files = { 'look/plain.css': '.x { color: red; }', 'look/rte.css': '.sqs-html-content ol[data-rte-list] li > *:first-child::before { content: counter(rte-list); }',
    'look/list-numbers.css': '/* list numbers: Squarespace\'s counter(rte-list) ignores start */\n.sqs-html-content ol[data-rte-list] > li > *:first-child::before { content: "  " counter(list-item) ". "; }' };
  const read = (f) => files[f];
  assert.match(startNumberFaults(x, { css: ['look/plain.css'] }, read).join('\n'), /no site kit part draws list numbers with counter\(list-item\)/);
  assert.match(startNumberFaults(x, { css: ['look/rte.css', 'look/list-numbers.css'] }, read).join('\n'), /look\/rte\.css draws list numbers with counter\(rte-list\)/);
  assert.deepEqual(startNumberFaults(x, { css: ['look/list-numbers.css'] }, read), []); // (a comment naming rte-list does not count)
  assert.deepEqual(startNumberFaults({ sections: [{ blocks: [{ ...step(1), items: ['a', 'b', 'c'] }] }] }, { css: ['look/rte.css'] }, read), []); // no start: as before
});
