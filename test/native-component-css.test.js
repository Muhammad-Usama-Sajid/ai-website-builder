// NATIVE COMPONENTS WITH THE DESIGN'S LOOK BY SITE-WIDE CSS PARTS (owner, 2 Dec 2026, feedback-native-sections-css).
// Fails on the code before: no recipe, quick.mjs had no CSS guard and no "replace", finish-page had no narrow
// "judged by the reviewer" path for native components (a form's own spacing items could never close).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { componentParts, cssAddCheck, componentPartCheck, formCss, accordionCss, labelsCss, measureDesignComponents, SQS, MARKER, lessSafe } from '../squarespace/recipes/native-component-css.mjs';
import { cssParts, compileLess } from '../squarespace/css-parts.mjs';
import { nativeComponentSplit } from '../squarespace/finish-page.mjs';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const side = (w, c = 'rgba(34, 33, 31, 0.22)') => ({ width: w, style: w ? 'solid' : 'none', color: c });
const box = (w = 1) => ({ border: { top: side(w), right: side(w), bottom: side(w), left: side(w) }, radius: '2px', background: 'rgb(255, 255, 255)', backgroundImage: null, padding: [0, 16, 0, 16], shadow: null });
const font = (size, lh) => ({ family: 'Inter, system-ui', size, weight: '500', style: 'normal', lineHeight: lh, letterSpacing: 0, transform: 'none', color: 'rgb(34, 33, 31)' });
// a design form: Name | Phone side by side, then 3 full rows (the TEST SITE numbers)
const desk = { form: { rows: [[0, 1], [2], [3], [4]], shares: [[0.5, 0.5], [1], [1], [1]], colGap: 20, rowGap: 22, label: { ...font(13.5, 17.55), gap: 9.5 }, input: { ...font(16, null), ...box(), height: 52 }, textarea: { ...box(), padding: [14, 16, 14, 16], height: 128 }, select: { ...box(), height: 52, appearance: 'none', backgroundImage: null }, checkbox: null, button: { gap: 28, full: false } } };
const phone = { form: { ...desk.form, rows: [[0], [1], [2], [3], [4]], shares: [[1], [1], [1], [1], [1]], colGap: null, rowGap: 18, button: { gap: 24, full: false } } };

test('the form part puts the design\'s side-by-side fields next to each other, full width on phones', () => {
  const css = formCss(desk.form, phone.form);
  assert.match(css, /\.sqs-block-form \.field-list > \.form-item:nth-child\(1\)[^{]*\{\s*width: ~"calc\(\(100% - 20px\) \* 0\.5\)" !important/);
  assert.match(css, /nth-child\(2\)[^{]*\{\s*width: ~"calc/);
  assert.doesNotMatch(css, /nth-child\(3\)/, 'a full-width field gets no width rule');
  const phonePart = css.slice(css.indexOf('@media screen and (max-width: 767px)'));
  assert.match(phonePart, /nth-child\(1\)[^{]*\{\s*width: 100% !important/);
  assert.match(css, /column-gap: 20px/); assert.match(css, /row-gap: 22px/);
  // the box Squarespace draws under the control gets the design's border; the control stays see-through on it
  assert.match(css, /\.form-input-effects-border[^{]*\{\s*border: 1px solid rgba\(34, 33, 31, 0\.22\)/);
  // the submit button's look is the site's button style: only its place here
  assert.doesNotMatch(css, /form-button-wrapper button[^{]*\{[^}]*background/);
});

test('every part is site-wide (no block / section id), has its heading and marker, and compiles as LESS', async () => {
  const acc = { count: 2, line: { top: side(1), bottom: side(1) }, title: { ...font(28, 33.6), padding: [26, 6, 26, 0] }, control: { w: 46, h: 46, right: 6, ...box(1), radius: '50%', before: { w: 16, h: 1.6, color: 'rgb(191, 96, 46)' }, after: null, stroke: null }, open: { gap: 0, bottom: 32, width: 820, ratio: 0.66, text: font(17, 28) } };
  const labels = { main: { n: 8, font: { ...font(11, 15.4), weight: '600', letterSpacing: 2.2, transform: 'uppercase' }, pill: null }, others: [] };
  const parts = componentParts({ ...desk, accordion: acc, labels }, { ...phone });
  assert.deepEqual(parts.map((p) => p.kind), ['form', 'accordion', 'labels']);
  for (const p of parts) {
    assert.match(p.css, new RegExp(`^/\\* native component: ${p.kind}`));
    assert.doesNotMatch(p.css, /#block-|\.fe-block-|data-section-id/);
    if (p.kind !== 'labels') assert.match(p.css, new RegExp(`counter-reset: ${MARKER}${p.kind}`));
    assert.equal(componentPartCheck(p.css).ok, true, componentPartCheck(p.css).why);
    const c = await compileLess(p.css); assert.equal(c.error, undefined, c.error);
  }
  assert.match(parts[1].css, /\.accordion-icon-container[^{]*\{[^}]*width: 46px[^}]*border-radius: 50%/);
  // Squarespace turns the "vertical" line itself: both lines get the same length and thickness; the + is centred
  assert.match(parts[1].css, /\.plus__vertical-line \{[^}]*height: 1\.6px[^}]*width: 16px/);
  assert.doesNotMatch(parts[1].css, /\.plus__vertical-line \{\s*width: 1\.6px/);
  assert.match(parts[1].css, /\.plus \{[^}]*top: 50%[^}]*left: 50%[^}]*margin: -8px 0 0 -8px/);
  assert.match(parts[2].css, /\.sqs-html-content pre[^{]*\{[^}]*letter-spacing: 0\.2em;[^}]*text-transform: uppercase;/);
  assert.doesNotMatch(parts[2].css, /!important/, 'a label given its exact size inline keeps it; a new label gets the look');
});

test('list and gallery parts: the card, the photo ratio the Squarespace way, corners, gaps', async () => {
  const list = { items: 4, gap: 32, card: { ...box(0), radius: '12px', background: 'rgb(255, 255, 255)', padding: [24, 24, 28, 24] }, ratio: 0.8, imgRadius: '8px', imgShadow: null, title: { ...font(21, 27.3), gap: 18 }, text: { ...font(15, 24), gap: 6 } };
  const gallery = { items: 6, gap: 16, card: box(0), ratio: 1, imgRadius: '4px', caption: font(13, 18) };
  const parts = componentParts({ list, gallery }, { list: { ...list, ratio: 1.25 }, gallery: { ...gallery, gap: 10 } });
  const [l, g] = parts;
  assert.equal(l.kind, 'list'); assert.equal(g.kind, 'gallery');
  assert.match(l.css, /\.user-items-list \.list-item \{[^}]*background-color: rgb\(255, 255, 255\)[^}]*border-radius: 12px[^}]*padding: 24px 24px 28px 24px/);
  assert.match(l.css, /media-inner[^{]*\{\s*padding-bottom: 125% !important/);
  assert.match(l.css, /@media screen and \(max-width: 767px\)[\s\S]*padding-bottom: 80% !important/);
  assert.match(g.css, /gap: 16px[\s\S]*@media[\s\S]*gap: 10px/);
  for (const p of parts) { assert.equal(componentPartCheck(p.css).ok, true, componentPartCheck(p.css).why); const c = await compileLess(p.css); assert.equal(c.error, undefined, c.error); }
});

test('a design without a component gets no part for it', () => {
  assert.deepEqual(componentParts({ form: null, accordion: null, list: null, gallery: null, labels: null }, {}), []);
  assert.equal(labelsCss(null), '');
  assert.equal(accordionCss(null), '');
});

test('calc() values are escaped for Squarespace\'s LESS', () => {
  assert.equal(lessSafe('background-position: calc(100% - 16px) 50%;'), 'background-position: ~"calc(100% - 16px) 50%";');
  assert.equal(lessSafe('width: ~"calc(50%)";'), 'width: ~"calc(50%)";');
  assert.equal(lessSafe('background-image: url("a.svg");'), 'background-image: url("a.svg");');
});

test('THE CSS GUARD allows buttons, gradients and native component parts, and refuses other CSS', () => {
  const ok = (t) => cssAddCheck(t, { cssParts }).ok;
  assert.equal(ok('/* New Home > section gradients like the design */\nsection[data-section-id="a"] .section-background::after { background: linear-gradient(#000, #fff); }'), true);
  // 3 Dec 2026: a "New <page>" part may no longer restyle buttons (the site-wide button part does that, judged once)
  assert.equal(ok('/* New Contact > buttons like the design */\n#block-x .sqs-block-button-element { background: red; }'), false);
  assert.equal(ok('/* buttons site-wide > like the design */\n.sqs-block-button-element { background: red; }'), true);
  assert.equal(ok(formCss(desk.form, phone.form).replace(/^/, '/* native component: form */\n')), true);
  // refused: per-block positions / text styling, a part without a heading, a "component" part that styles one block
  assert.equal(ok('/* New Home > card positions */\n.fe-block-abc { transform: translateY(9px); }'), false);
  assert.equal(ok('.fe-block-abc h2 { font-size: 30px; }'), false);
  assert.equal(ok('/* native component: form */\n#block-abc .field-list { display: flex; }'), false);
  assert.equal(ok('/* native component: form */\n.sqs-block-form .field-list { display: flex; }\n.fe-block-abc { top: 3px; }'), false);
  assert.equal(ok('/* native component: banner */\n.sqs-block-form .x { color: red; }'), false);
});

test('quick.mjs runs the CSS guard on every added part and knows "replace"', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(src, /import \{ cssAddCheck \} from '\.\/recipes\/native-component-css\.mjs'/);
  assert.match(src, /cssAddCheck\(add, \{ cssParts, existing: cssNew \}\)/);
  assert.match(src, /CSS GUARD: not saved, not tried/);
  assert.match(src, /job\.css\.replace\) \{ const r = removeParts\(cssNew, job\.css\.replace\)/);
  // the rebase (other builders' parts kept) removes the replaced headings on the fresh CSS too
  // (phase 3: also the parts a job's "add" REPLACES because their heading is already there)
  assert.match(src, /job\.css\?\.replace \|\| autoReplace\.length\) \? \[/);
});

test('finish gate: native component items go to the reviewer, narrowly', () => {
  const native = [{ kind: 'form', styled: true, id: 'yui_1_29091', texts: ['Name', 'Phone', 'What would you like made?', 'A few words about the room', 'Send enquiry'] }];
  const items = [
    'ALIGN 1440px s5 "Tell us about the room.": level (tops) in the design, not on the built page: "Phone" +96px against "Name" (allowed 6px)',
    'SPACE GAP 390px s5 "Tell us about the room.": "A few words about the room" -> "Send enquiry" design 178px, built 146px (-32px)',
    'TEXT SIZE 390px s5 "Tell us about the room.": 2 text(s) at another size: "Name" 14.3px (design 13.5px), "Phone" 14.3px (design 13.5px)',
    'LOOK 1440px overlap 16px ""Name Phone" x "We use your details only" [29091 x 911897]', // the form over ANOTHER block: a real fault
    'ALIGN 1440px s5 "Tell us about the room.": "What would you like made?" +90px against "You see the piece on paper before "', // mixed
    'SPACE BOTTOM 1440px s5 "Tell us about the room.": space under the last block design 136px, built 119px (-17px)', // no part named
    'CODE SHARE 30% (limit 25%)',
    'PHOTO COLOUR 1440px s5 "Tell us about the room.": "Name" brighter', // not a look kind of a component
  ];
  const r = nativeComponentSplit(items, native);
  assert.equal(r.judged.length, 3);
  assert.ok(r.judged.every((t) => /judged by the reviewer/.test(t)));
  assert.equal(r.open.length, 5);
  assert.ok(r.open.some((t) => t.startsWith('LOOK 1440px overlap')));
  // the same items while the component is NOT styled by the site-wide part: everything stays open
  assert.equal(nativeComponentSplit(items, [{ ...native[0], styled: false }]).judged.length, 0);
  assert.equal(nativeComponentSplit(items, []).open.length, items.length);
  // a LOOK item of the component alone
  assert.equal(nativeComponentSplit(['LOOK 390px box-edge 3px "Name" [29091]'], native).judged.length, 1);
});

test('the design measure reads side-by-side fields, the accordion control and the label style (headless Chrome)', async () => {
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  const html = `<!doctype html><html><head><style>body{margin:0;font:16px sans-serif}form{display:grid;grid-template-columns:1fr 1fr;gap:22px 20px;width:600px}
  label{display:block;font:500 13.5px/1.3 sans-serif}input,select,textarea{display:block;width:100%;margin-top:8px;height:52px;border:1px solid #ccc;border-radius:2px;box-sizing:border-box}.full{grid-column:1/-1}
  details{border-top:1px solid #ddd;border-bottom:1px solid #ddd}summary{display:flex;justify-content:space-between;padding:26px 0;font:400 28px/1.2 serif;list-style:none}
  .pm{position:relative;box-sizing:border-box;width:46px;height:46px;border-radius:50%;border:1px solid #ddd}.pm::before,.pm::after{content:"";position:absolute;left:15px;top:22px;width:16px;height:2px;background:#b05}
  .lab{font:600 11px/1.4 sans-serif;letter-spacing:.2em;text-transform:uppercase}</style></head><body>
  <section><p class="lab">Phone</p><p class="lab">Hours</p><p class="lab">Email</p>
  <form><label>Name<input></label><label>Phone<input></label><label class="full">Room<textarea></textarea></label><button>Send</button></form>
  <details><summary>Question <span class="pm"></span></summary><p>Answer text.</p></details></section></body></html>`;
  let b;
  try { b = await chromium.launch({ channel: 'chrome', headless: true }); } catch { return; } // no Chrome on this PC: skip
  try {
    const p = await b.newPage({ viewport: { width: 1000, height: 900 } });
    await p.setContent(html);
    const m = await p.evaluate(`(${measureDesignComponents.toString()})()`);
    assert.deepEqual(m.form.rows, [[0, 1], [2]]);
    assert.equal(m.form.colGap, 20);
    assert.equal(m.form.label.size, 13.5);
    assert.equal(m.accordion.control.w, 46);
    assert.equal(m.accordion.control.before.w, 16);
    assert.equal(m.accordion.title.padding[0], 26);
    assert.equal(m.labels.main.font.transform, 'uppercase');
    assert.equal(m.labels.main.n, 3);
  } finally { await b.close(); }
});

test('the Squarespace class names are the real ones read on 2 Dec 2026', () => {
  assert.deepEqual(SQS.form.roots, ['.sqs-block-form', '.sqs-block-newsletter']);
  assert.equal(SQS.form.effects, '.form-item .form-input-effects-border');
  assert.equal(SQS.accordion.button, '.accordion-item__click-target');
  assert.equal(SQS.labels.monospace, '.sqs-block-html .sqs-html-content pre, .sqs-block-html .sqs-html-content pre code');
});

test('the accordion control is measured CLOSED even when the design animates its colour (FDA, 2 Dec 2026)', async () => {
  // the design's first row is open (copper circle) and the circle has a background-color transition: the old measure read
  // the open copper fill right after closing the row and painted every closed circle copper
  const html = `<style>.pm{display:block;width:46px;height:46px;border-radius:50%;background:#fff;border:1px solid rgba(14,42,59,.12);transition:background-color .2s,border-color .2s}
    details[open] .pm{background:rgb(191,96,46);border-color:rgb(191,96,46)} summary{display:flex;padding:26px 0;list-style:none}</style>
    <details open><summary><span>Question one?</span><i class="pm"></i></summary><p>Answer one.</p></details>
    <details><summary><span>Question two?</span><i class="pm"></i></summary><p>Answer two.</p></details>`;
  const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright-core');
  let b;
  try { b = await chromium.launch({ channel: 'chrome', headless: true }); } catch { return; } // no Chrome on this PC: skip
  try {
    const p = await b.newPage({ viewport: { width: 1000, height: 900 } });
    await p.setContent(html);
    await p.waitForTimeout(300);
    const m = await p.evaluate(`(${measureDesignComponents.toString()})()`);
    assert.equal(m.accordion.control.background, 'rgb(255, 255, 255)');
  } finally { await b.close(); }
});

test('the open answer space is measured without the own padding of the text (FDA, 2 Dec 2026)', async () => {
  // the design's answer <p> carries padding-bottom 32px: the old measure took its border box and wrote padding-bottom 1px
  const html = `<style>body{margin:0} summary{display:flex;padding:26px 0;list-style:none} details{border-bottom:1px solid #ccc} .ab{margin:0;padding:0 72px 32px 0;font:17px/1.65 sans-serif}</style>
    <details open><summary><span>Question one?</span></summary><p class="ab">Answer one.</p></details>
    <details><summary><span>Question two?</span></summary><p class="ab">Answer two.</p></details>`;
  const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright-core');
  let b;
  try { b = await chromium.launch({ channel: 'chrome', headless: true }); } catch { return; } // no Chrome on this PC: skip
  try {
    const p = await b.newPage({ viewport: { width: 1000, height: 900 } });
    await p.setContent(html);
    const m = await p.evaluate(`(${measureDesignComponents.toString()})()`);
    assert.ok(Math.abs(m.accordion.open.bottom - 32) <= 1, `open bottom ${m.accordion.open.bottom}`);
  } finally { await b.close(); }
});

test('the space between an accordion title and its +/- follows the design per width (FDA, 2 Dec 2026)', () => {
  // the design: summary gap 24px on desktop, 16px on phones; the old part wrote a fixed 24px for both
  const d = { line: { top: { width: 1, color: 'rgba(0,0,0,.1)', style: 'solid' }, bottom: { width: 1, color: 'rgba(0,0,0,.1)', style: 'solid' } },
    title: { family: 'Playfair Display', size: 26, weight: '400', style: 'normal', lineHeight: 1.3, transform: 'none', letterSpacing: 0, padding: [26, 0, 26, 0], height: 98, gap: 24 },
    control: { w: 46, h: 46, right: 0, border: { top: { width: 1, style: 'solid', color: '#ccc' }, right: { width: 1, style: 'solid', color: '#ccc' }, bottom: { width: 1, style: 'solid', color: '#ccc' }, left: { width: 1, style: 'solid', color: '#ccc' } }, radius: '50%', background: 'rgb(255, 255, 255)', before: { w: 14, h: 2, color: '#000' }, after: null }, open: null };
  const m = structuredClone(d); m.title.size = 20; m.title.gap = 16; m.control.w = 38; m.control.h = 38;
  const css = accordionCss(d, m);
  assert.match(css, /accordion-item__title \{[^}]*padding-right: 24px/);
  assert.match(css, /max-width: 767px[\s\S]*accordion-item__title \{\s*padding-right: 16px/);
});

test('the list top line of an accordion (the rows parent border-top) is kept on the items container (FDA, 2 Dec 2026)', async () => {
  const html = `<style>body{margin:0} .rows{border-top:1px solid rgba(14,42,59,.12)} details{border-bottom:1px solid rgba(14,42,59,.12)} summary{display:flex;padding:26px 0;list-style:none}</style>
    <div class="rows"><details open><summary><span>Question one?</span></summary><p>Answer one.</p></details><details><summary><span>Question two?</span></summary><p>Answer two.</p></details></div>`;
  const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright-core');
  let b;
  try { b = await chromium.launch({ channel: 'chrome', headless: true }); } catch { return; } // no Chrome on this PC: skip
  try {
    const p = await b.newPage({ viewport: { width: 1000, height: 900 } });
    await p.setContent(html);
    const m = await p.evaluate(`(${measureDesignComponents.toString()})()`);
    const css = accordionCss(m.accordion);
    assert.match(css, /accordion-items-container \{\s*background-image: linear-gradient\(rgba\(14, 42, 59, 0\.12\), rgba\(14, 42, 59, 0\.12\)\)[^}]*background-origin: content-box/);
  } finally { await b.close(); }
});

test('a page gradient / photo CSS part must name its own section or block (a photo-name selector leaked to another page)', async () => {
  const { unscopedSelectors } = await import('../squarespace/recipes/native-component-css.mjs');
  assert.deepEqual(unscopedSelectors('.fe-block:has(img[src*="card-joint"])::after{background:linear-gradient(#000,#fff)}', 'New Home > pathway card photo gradients').length, 1);
  assert.deepEqual(unscopedSelectors('section[data-section-id="abc"] .fe-block:has(img[src*="card-joint"])::after{background:red}', 'New Home > gradients'), []);
  assert.deepEqual(unscopedSelectors('.sqs-block-button-element--primary{border-radius:99px}', 'Buttons like the design (site-wide)'), []);
});

test('a SKETCH form of the free design (boxes in data-native="css:form") is measured like a form (12 Dec 2026; was: no part)', async () => {
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  const html = `<!doctype html><html><head><style>body{margin:0;font:16px serif}.form{width:500px;display:grid;gap:14px}
  .row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}.field{height:50px;border:1px solid #bbb;border-radius:4px;padding:0 16px;box-sizing:border-box;background:#fff;font:400 17px/48px serif}.tall{height:120px}
  .btn{display:inline-block;padding:14px 30px;background:#a00;color:#fff}</style></head><body><section>
  <div class="form" data-native="css:form"><div class="row2"><div class="field">First name</div><div class="field">Last name</div></div>
  <div class="field">Email address</div><div class="field tall">Your words</div><a class="btn" href="#">Send It</a></div></section></body></html>`;
  let b;
  try { b = await chromium.launch({ channel: 'chrome', headless: true }); } catch { return; } // no Chrome on this PC: skip
  try {
    const p = await b.newPage({ viewport: { width: 1000, height: 900 } });
    await p.setContent(html);
    const m = await p.evaluate(`(${measureDesignComponents.toString()})()`);
    assert.ok(m.form, 'the sketch form is measured');
    assert.equal(m.form.fields.length, 4);
    assert.deepEqual(m.form.rows, [[0, 1], [2], [3]]);
    assert.equal(m.form.colGap, 12);
    assert.equal(m.form.input.height, 50);
    assert.ok(m.form.button, 'the submit button is found');
  } finally { await b.close(); }
});

// 19 Dec 2026 (a contact page): fields drawn as <label class="fld"><span>Name *</span><i></i></label> (a label wrapper,
// an EMPTY <i> box) gave "form: the design has none"; the outer label was read as the title look and the typed words took
// the first <p> of the section (a small mono label). Neutral made-up data only.
test('a form of LABELLED <i> boxes is measured: title = the span, typed words = the section body text, 16px side room', async () => {
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  const html = `<!doctype html><html><head><style>body{margin:0;font:16px serif}.mono{font:500 12px monospace}.ts-p2{font:400 17px/1.6 sans-serif}
  .form{width:500px}.row{display:grid;grid-template-columns:1fr 1fr;gap:24px}.fld{display:block;margin-bottom:26px}.fld span{display:block;margin-bottom:10px;font:400 15px/1.5 sans-serif}
  .fld i{display:block;height:52px;border:1px solid #999;background:#fff}.fld i.area{height:150px}.btn{display:inline-block;padding:14px 30px}</style></head><body><section>
  <p class="mono">01 Label</p><p class="ts-p2">Body words.</p>
  <div class="form" data-native="css:form"><div class="row"><label class="fld"><span>Name *</span><i></i></label><label class="fld"><span>Email *</span><i></i></label></div>
  <label class="fld"><span>Topic</span><i class="sel"></i></label><label class="fld"><span>Words *</span><i class="area"></i></label><a class="btn" href="#">Send</a></div></section></body></html>`;
  let b;
  try { b = await chromium.launch({ channel: 'chrome', headless: true }); } catch { return; } // no Chrome on this PC: skip
  try {
    const p = await b.newPage({ viewport: { width: 1000, height: 1200 } });
    await p.setContent(html);
    const m = await p.evaluate(`(${measureDesignComponents.toString()})()`);
    assert.ok(m.form, 'the labelled-box form is measured (was: none)');
    assert.equal(m.form.fields.length, 4);
    assert.deepEqual(m.form.rows, [[0, 1], [2], [3]]);
    const css = formCss(m.form, m.form);
    assert.match(css, /\.title span[^{]*\{[^}]*font-size: 15px/, 'the title look is the span (was: the outer label, 16px serif)');
    assert.match(css, /textarea \{[^}]*font-size: 17px/, 'the typed words = the section body text (was: the 12px mono label)');
    assert.match(css, /padding: 0px 16px 0px 16px/, 'an empty box gets 16px side room (was: 0, words on the edge)');
  } finally { await b.close(); }
});

// 15 Dec 2026: a LIVE PAGE-ONLY site keeps its Site Styles > Forms ("Outline" = the box layer is an empty span), so the
// field box must be drawn on the control itself; before, every field showed no box (border + background transparent).
test('form part: boxOnControl puts the box on the control, not on the effects layer', () => {
  const old = formCss(desk.form, phone.form);
  assert.match(old, /form-input-effects-border[^{]*\{[^}]*background-color/);
  assert.match(old, /border-color: transparent/);
  const css = formCss(desk.form, phone.form, SQS.form, { boxOnControl: true });
  assert.doesNotMatch(css, /form-input-effects-border[^{]*\{[^}]*background-color/);
  assert.doesNotMatch(css, /border-color: transparent/);
  const ctl = css.split('}').find((r) => /textarea\s*\{/.test(r) && /min-height/.test(r) && /border-radius/.test(r)) ?? '';
  assert.match(ctl, /background-color: (?!transparent)/);
  const parts = componentParts(desk, phone, { only: ['form'], boxOnControl: true });
  assert.doesNotMatch(parts[0].css, /border-color: transparent/);
});
