// Owner 8 Dec 2026 (tool consolidation item 19): "Forms: the grid page can draw forms, and the
// converter/builder handle them." Before: `grid-design.mjs start` stopped with "the starter page cannot draw a form block
// yet". Now the grid page draws the site's own clean live sample of that form (its real fields), with the form's name in
// data-form; the converter reads it back as { type: "form", form: "<name>" }; the builder already places a form by name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { blockStarter, formSampleInner, redrawForms, sectionStarter } from '../scripts/grid-design.mjs';
import { toList, readDesign } from '../scripts/html-to-layout.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';

const site = { colours: { palette: { ink: '#0E2A3B', ivory: '#FAF6EE' }, themes: { white: { background: 'ivory', heading: 'ink', body: 'ink', label: 'ink', button: 'ink', buttonText: 'ivory', overlay: 'ink' } }, photoOverlay: 'ink' }, images: {},
  forms: { message: { id: '6b1717646afbe24bb0491803', about: 'Contact form' } } };
const SAMPLE = '<div class="fe-block fe-block-%%ID%%"><div class="sqs-block website-component-block sqs-block-form form-block" id="block-%%ID%%"><div class="sqs-block-content"><form class="react-form-contents"><div class="field-list"><div class="form-item field text"><label class="title">Your name</label><input type="text"></div><div class="form-item field email"><label class="title">Email</label><input type="email"></div></div><div class="form-button-wrapper"><button type="submit">Send</button></div></form></div></div></div>';
const samples = { blocks: { 'form:6b1717646afbe24bb0491803': { html: SAMPLE } } };
const form = { type: 'form', form: 'message', at: 's3 form', d: [14, 24, 2, 14], m: [2, 10, 8, 30] };

test('the grid page draws a form with its live sample and its name; an unknown form stops', () => {
  const h = blockStarter(form, site, { samples });
  assert.match(h, /^<div class="fe-block b form-b" data-form="message" style="--d:2\/14\/14\/24;--m:8\/2\/30\/10">/);
  assert.match(h, /<label class="title">Your name<\/label>/, 'its real fields');
  assert.doesNotMatch(h, /%%ID%%|fe-block-/, 'no sample wrapper left inside');
  assert.equal(formSampleInner(SAMPLE).startsWith('<div class="sqs-block website-component-block sqs-block-form'), true);
  assert.match(blockStarter(form, site, {}), /data-form="message"[^>]*><div class="form-draw"/, 'no sample yet: a marked box, still convertible');
  assert.throws(() => blockStarter({ ...form, form: 'nope' }, site, { samples }), /form "nope" is not in site\.json forms/);
});

test('the converter reads a drawn form back; the builder makes it from the form\'s sample (real Chrome round trip)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  let read;
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(`<!doctype html><body>${sectionStarter({ theme: 'white', rows: { d: 16, m: 32 }, blocks: [form] }, 1, { samples: { ...samples, gridCss: '', section: '<section class="page-section %%THEMECLS%%" data-section-theme="%%THEME%%" data-section-id="%%SID%%" id="%%ANCHOR%%">%%BG%%<div class="content-wrapper"><div class="content">%%FE%%</div></div></section>' }, site, codeOf: () => '' })}</body>`);
    read = await p.evaluate(readDesign);
  } finally { await b.close(); }
  const blk = read.flatMap((s) => s.blocks).find((x) => x.kind === 'form');
  assert.ok(blk, `the measure finds the form (${JSON.stringify(read.flatMap((s) => s.blocks).map((x) => x.kind))})`);
  assert.equal(blk.form, 'message');
  const r = toList(read, site, { page: 'contact', title: 'Contact' });
  const f = r.list.sections.flatMap((s) => s.blocks).find((x) => x.type === 'form');
  assert.deepEqual({ type: f.type, form: f.form, d: f.d, m: f.m }, { type: 'form', form: 'message', d: [14, 24, 2, 14], m: [2, 10, 8, 30] });
  const unknown = toList(read.map((s) => ({ ...s, blocks: s.blocks.map((x) => ({ ...x, form: 'nope' })) })), site, { page: 'contact', title: 'Contact' });
  assert.ok(unknown.faults.some((t) => /form "nope" is not in site\.json forms/.test(t)));
  const tpl = { content: { value: { id: 't', definitionName: 'website.components.form', value: {} } } };
  const part = partOf(form, { formOf: (n) => (n === 'message' ? tpl : null), nativeColor: () => null });
  assert.equal(part.type, 'copy', 'the builder copies the sample block of the named form (forms live on the samples page)');
  assert.equal(part.template, tpl);
  assert.throws(() => partOf({ ...form, form: 'nope' }, { formOf: () => null, nativeColor: () => null }), /no clean sample of form "nope"/);
});

test('a form drawn with OLD fields is drawn again from the current live sample (19 Dec 2026: the look round kept the old fields)', () => {
  const old = blockStarter(form, site, { samples: { blocks: { 'form:6b1717646afbe24bb0491803': { html: SAMPLE.replace('Your name', 'First Name') } } } });
  const page = `<div class="fluid-engine fe">${old}\n<div class="fe-block b t">after</div></div>`;
  assert.match(page, /First Name/);
  const now = redrawForms(page, site, samples);
  assert.doesNotMatch(now, /First Name/, 'the old field is gone');
  assert.match(now, /<label class="title">Your name<\/label>/);
  assert.match(now, /<div class="fe-block b t">after<\/div><\/div>$/, 'the blocks after the form stay');
  assert.equal(redrawForms(now, site, samples), now, 'drawn again = the same');
  assert.equal(redrawForms(page, { ...site, forms: {} }, samples), page, 'a form not in site.json stays as it is');
});
