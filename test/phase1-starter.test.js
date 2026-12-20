// PHASE 1 (owner, 10 Dec 2026): "the STARTER uses the knowledge it has" (Stacy: ~30 items were a hand-made version of
// something Squarespace has natively). 1 underlined link = Tertiary; 2 calendar = Scheduling, no "#" links; 3 any round
// badge = native circle + text; 4 numbered steps = a starter kind; 5 the overlay measured; 6 layer order; 7 links kept,
// lists stay native lists. Neutral made-up data (no client files).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements, designSections, buttonStyleOf, stepsByLayout, layerOrder, PHOTO_LAYER, ON_PHOTO_LAYER } from '../scripts/design-grid-match.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { expandPage, BLOCK_TYPES } from '../squarespace/layout-list.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { blockStarter, sectionStarter } from '../scripts/grid-design.mjs';
import { toList, readDesign } from '../scripts/html-to-layout.mjs';

const SITE = () => {
  const s = { colours: { palette: { paper: '#FFFDF9', cream: '#FAF5EE', rose: '#9C3D5E', forest: '#41594A', ink: '#2B2622' },
    themes: { white: { background: 'paper', heading: 'ink', body: 'ink' }, dark: { background: 'forest', heading: 'paper', body: 'cream' } } }, images: {}, look: { css: [], code: {} }, units: {} };
  Object.defineProperty(s, '__slots', { value: { white: '#FFFDF9', lightAccent: '#FAF5EE', accent: '#9C3D5E', darkAccent: '#41594A', black: '#2B2622' }, enumerable: false });
  return s;
};
const GEO = { lines: [0, 140, 189, 238, 287, 336, 385, 434, 483, 532, 581, 630, 679, 728, 777, 826, 875, 924, 973, 1022, 1071, 1120, 1169, 1218, 1267, 1300], colGap: 11, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };
const ST = { h2: { family: 'Georgia', size: 40, weight: 400 }, h3: { family: 'Georgia', size: 26, weight: 400 }, p1: { family: 'Arial', size: 19, weight: 400 }, p2: { family: 'Arial', size: 17, weight: 400 }, p3: { family: 'Arial', size: 14, weight: 400 } };
const page = (body, css = '') => `<!doctype html><html><head><style>body{margin:0;font:17px Arial}section{position:relative;padding:60px 140px;width:1160px}${css}</style></head><body>${body}</body></html>`;

async function measure(html) {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try { const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); await p.setContent(html); return await p.evaluate(measureElements); } finally { await b.close(); }
}
const starter = (m) => designSections(m, null, { d: GEO, m: GEO }, { d: ST, m: ST }, SITE());

test('1: an underlined link standing alone = a TERTIARY button with its link; a link in a sentence and a phone link stay text', async () => {
  const m = await measure(page(`<section><p><a href="/services">About prenatal support</a></p><p>Read <a href="/faq">the questions</a> first.</p><p><a href="tel:+15550100">(555) 0100</a></p></section>`, 'a{color:#9C3D5E;text-decoration:underline}'));
  const els = m.sections[0].els;
  const btn = els.find((e) => e.kind === 'button');
  assert.ok(btn, JSON.stringify(els.map((e) => [e.kind, e.text])));
  assert.equal(btn.href, '/services'); assert.equal(btn.underline, true); assert.equal(btn.link, true);
  assert.equal(buttonStyleOf(btn), 'tertiary');
  assert.equal(buttonStyleOf(btn, { primary: { kind: 'fill', colour: 'rose' }, secondary: { kind: 'outline' }, tertiary: { kind: 'fill', colour: 'forest' } }), 'tertiary', 'a text button is Tertiary whatever the kit map says');
  assert.ok(els.some((e) => e.kind === 'text' && /href="\/faq"/.test(e.html)), 'a link inside a sentence stays a text link');
  assert.ok(els.some((e) => e.kind === 'text' && /tel:/.test(e.html)), 'a phone link stays a text link');
  assert.ok(!els.some((e) => e.kind === 'line'), 'no line block for the underline');
  const b = starter(m).sections[0].blocks.find((x) => x.type === 'button');
  assert.equal(b.style, 'tertiary'); assert.equal(b.href, '/services');
});

test('1: a built Squarespace Tertiary button (no fill, no frame) is measured as a button, so design and build pair', async () => {
  const m = await measure(page(`<section><a class="sqs-block-button-element sqs-button-element--tertiary" href="/x">See more</a></section>`, 'a{text-decoration:underline}'));
  const b = m.sections[0].els.find((e) => e.kind === 'button'); assert.ok(b); assert.equal(b.style, 'tertiary');
});

test('2: a calendar picture = ONE native Scheduling block (never code, its days never loose texts); the list check, grid page and converter take it; the builder writes the proven Acuity value with the site own account', async () => {
  const days = Array.from({ length: 30 }, (_, i) => `<span>${i + 1}</span>`).join('');
  const m = await measure(page(`<section><h2>Pick a time</h2><div data-code="month-times" style="width:420px"><div style="display:grid;grid-template-columns:repeat(7,1fr)">${days}</div></div><a href="#book" style="background:#9C3D5E;color:#fff;padding:12px">Book this time</a></section>`));
  const s = m.sections[0];
  assert.deepEqual((s.groups ?? []).map((g) => g.kind), ['calendar']);
  const r = starter(m); const bs = r.sections[0].blocks;
  assert.equal(bs.filter((b) => b.type === 'scheduling').length, 1, JSON.stringify(bs.map((b) => b.type)));
  assert.ok(!bs.some((b) => b.type === 'code'), 'never a code block');
  assert.ok(!bs.some((b) => b.type === 'text' && /^\d+$/.test(String(b.words ?? '').trim())), 'no loose day numbers');
  assert.ok(r.mapped.some((x) => /SCHEDULING/.test(x)), r.mapped.join('\n'));
  assert.ok(BLOCK_TYPES.includes('scheduling'));
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const f = (blocks, anchor) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 16, m: 14 }, ...(anchor ? { anchor } : {}), blocks }] }, s2), s2).faults;
  assert.ok(f([{ key: 'c', type: 'scheduling', d: [2, 14, 1, 9], m: [2, 10, 1, 7] }]).some((l) => /Scheduling block needs the site's own Acuity account/.test(l)), 'no account = refused');
  const s3 = { ...s2, scheduling: { userId: 41000001 } };
  assert.deepEqual(checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 16, m: 14 }, blocks: [{ key: 'c', type: 'scheduling', d: [2, 14, 1, 9], m: [2, 10, 1, 7] }] }] }, s3), s3).faults.filter((l) => /scheduling|Scheduling|field|type/.test(l)), []);
  // the builder writes the PROVEN value (practice proof 10 Dec 2026): website.components.acuity with the site's own account
  assert.throws(() => partOf({ key: 'c', type: 'scheduling', d: [2, 14, 1, 9], m: [2, 10, 1, 7] }, { site: {} }), /own Acuity account/);
  const sp = partOf({ key: 'c', type: 'scheduling', d: [2, 14, 1, 9], m: [2, 10, 1, 7] }, { site: { scheduling: { userId: 41000001 } } });
  assert.equal(sp.type, 'scheduling'); assert.equal(sp.value.userId, 41000001); assert.equal(sp.value.schedulingPageGroup, 'all'); assert.equal(sp.value.acuityUrl, '');
  const { KINDDEF, MADE_KINDS } = await import('../squarespace/page-data-blocks.mjs');
  assert.equal(KINDDEF.scheduling, 'website.components.acuity'); assert.ok(MADE_KINDS.has('scheduling'));
  // the grid page draws it and the converter reads it back (real Chrome)
  const site = { colours: { palette: { paper: '#FFFDF9', ink: '#2B2622' }, themes: { white: { background: 'paper', heading: 'ink', body: 'ink', label: 'ink' } } } };
  assert.match(blockStarter({ key: 'c', type: 'scheduling', d: [2, 14, 1, 9], m: [2, 10, 1, 7] }, site), /data-scheduling=/);
  const br = await chromium.launch({ channel: 'chrome', headless: true }); let read;
  try {
    const p = await br.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(`<!doctype html><head><style>.fe{display:grid;grid-template-columns:repeat(26,48px);grid-template-rows:repeat(16,30px)}.fe>.b{grid-area:var(--d);position:relative}</style></head><body>${sectionStarter({ theme: 'white', rows: { d: 16, m: 14 }, blocks: [{ key: 'c', at: 's1 c', type: 'scheduling', d: [2, 14, 1, 9], m: [2, 10, 1, 7] }] }, 1, { samples: { gridCss: '', section: '<section class="page-section %%THEMECLS%%" data-section-theme="%%THEME%%" data-section-id="%%SID%%" id="%%ANCHOR%%">%%BG%%<div class="content-wrapper"><div class="content">%%FE%%</div></div></section>' }, site, codeOf: () => '' })}</body>`);
    read = await p.evaluate(readDesign);
  } finally { await br.close(); }
  const got = toList(read, site, { page: 'p', title: 'P' }).list.sections.flatMap((x) => x.blocks);
  assert.ok(got.some((x) => x.type === 'scheduling'), JSON.stringify(got));
});

test('2 / 7: no "#" links: a button to "#" or to an anchor no section has is refused; a real anchor passes; the starter lists a button with no address', async () => {
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const f = (href, anchor) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 16, m: 14 }, ...(anchor ? { anchor } : {}), blocks: [{ key: 'b', type: 'button', text: 'Book', href, d: [2, 8, 1, 3], m: [2, 8, 1, 3] }] }] }, s2), s2).faults.filter((l) => /link/.test(l));
  assert.ok(f('#').some((l) => /goes nowhere/.test(l)));
  assert.ok(f('#book').some((l) => /no section of this page has the anchor "book"/.test(l)));
  assert.deepEqual(f('#book', 'book'), []); assert.deepEqual(f('/contact#book'), []); assert.deepEqual(f('/services'), []);
  const m = await measure(page('<section><a href="#" style="background:#9C3D5E;color:#fff;padding:12px">Book</a></section>'));
  assert.ok(starter(m).notes.some((n) => /^NO LINK s1: the button "Book"/.test(n)));
});

test('3: a round badge (a seal) = a native circle shape (Stretch OFF) + its words as text blocks, never a code part', async () => {
  const m = await measure(page(`<section><div data-code="seal" style="width:170px"><div style="width:168px;height:168px;border-radius:50%;background:#FAF5EE;display:grid;place-items:center;text-align:center"><div><b>Proud<br>provider</b><span style="display:block">Since 2020</span></div></div></div></section>`));
  const s = m.sections[0];
  assert.ok(!(s.groups ?? []).some((g) => g.kind === 'code'), 'not a code group');
  assert.ok(s.els.filter((e) => e.kind === 'text').every((e) => !e.inPart), 'its words are no code-part words');
  const bs = starter(m).sections[0].blocks;
  const c = bs.find((b) => b.type === 'shape');
  assert.ok(c, JSON.stringify(bs)); assert.equal(c.outline, 'circle'); assert.equal(c.stretch, false);
  assert.ok(bs.some((b) => b.type === 'text'), 'its words are text blocks'); assert.ok(!bs.some((b) => b.type === 'code'));
});

// CHANGED 15 Dec 2026 (owner, E3 + gap 1: "The layout decides the block count ... Never build numbers as separate
// blocks"): before, the starter split every step into its number + a text block + a line block (10 Dec, Phase 1 item 4).
test('4: numbered steps in a COLUMN = ONE text block with a native numbered list; no number blocks, no circles, no lines', async () => {
  const css = 'ol{list-style:none;counter-reset:n;margin:0;padding:0;width:600px}li{counter-increment:n;display:flex;gap:22px;align-items:baseline;padding:18px 0;border-top:1px solid #E6DAD2}li::before{content:"0" counter(n);font:italic 30px Georgia;color:#9C3D5E;flex:0 0 42px}b{display:block;font:600 24px Georgia}span{display:block}';
  const m = await measure(page('<section><ol><li><div><b>Choose a day</b><span>Online, or call.</span></div></li><li><div><b>We talk</b><span>About your wishes.</span></div></li><li><div><b>Support begins</b><span>Before and after birth.</span></div></li></ol></section>', css));
  const lis = m.sections[0].els.filter((e) => e.kind === 'text' && e.list != null);
  assert.equal(lis.length, 3); assert.ok(lis.every((x) => x.num && x.parts?.length === 2), JSON.stringify(lis.map((x) => [x.num, x.parts?.length])));
  const st = stepsByLayout(m.sections[0], null); assert.equal(st.column.length, 1); assert.equal(st.row.length, 0);
  const r = starter(m); const bs = r.sections[0].blocks;
  const lists = bs.filter((b) => Array.isArray(b.items));
  assert.equal(lists.length, 1, `ONE list block: ${JSON.stringify(bs.map((b) => [b.type, b.items?.length, b.words]))}`);
  assert.equal(lists[0].items.length, 3); assert.equal(lists[0].ordered, true); assert.equal(lists[0].start, undefined);
  assert.ok(!bs.some((b) => b.type === 'text' && /^0?[123]$/.test(String(b.words ?? '').replace(/<[^>]+>/g, '').trim())), 'no number as a block of its own');
  assert.ok(!bs.some((b) => b.type === 'line'), 'no line blocks (the list CSS draws the rules)');
  assert.ok(r.mapped.some((x) => /steps in a COLUMN -> ONE text block/.test(x)));
});

test('4: numbered steps in a ROW = one text block per step, each a native numbered list starting at its own number', async () => {
  const rowCss = '.steps{display:flex;gap:40px;list-style:none;margin:0;padding:0}.steps li{width:300px}.steps li::before{content:counter(list-item);display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:#9C3D5E;color:#fff}';
  const m = await measure(page('<section><ol class="steps"><li><b>Book a call</b><span>Pick a time.</span></li><li><b>We meet</b><span>We listen.</span></li><li><b>We start</b><span>Care begins.</span></li></ol></section>', rowCss));
  const st = stepsByLayout(m.sections[0], null); assert.equal(st.row.length, 1, JSON.stringify(st)); assert.equal(st.column.length, 0);
  const r = starter(m); const bs = r.sections[0].blocks;
  const lists = bs.filter((b) => Array.isArray(b.items));
  assert.equal(lists.length, 3, `3 steps = 3 blocks: ${JSON.stringify(bs.map((b) => [b.type, b.items, b.start]))}`);
  assert.ok(lists.every((b) => b.items.length === 1 && b.ordered === true));
  assert.deepEqual(lists.map((b) => b.start ?? 1), [1, 2, 3]);
  assert.ok(!bs.some((b) => b.type === 'shape'), 'no circle shapes: the number-circles CSS draws them');
  assert.ok(r.mapped.some((x) => /steps in a ROW -> one text block per step/.test(x)));
});

test('4: a plain bullet list stays ONE native list (no number, no title + text); points side by side too (7)', async () => {
  const m = await measure(page('<section><ul><li>Birth planning</li><li>Partner support</li></ul><ul class="row"><li>MassHealth accepted</li><li>No out of pocket</li></ul></section>', '.row{display:flex;gap:30px;list-style:none}.row li::before{content:"✓ "}'));
  const bs = starter(m).sections[0].blocks.filter((b) => Array.isArray(b.items));
  assert.equal(bs.length, 2, JSON.stringify(starter(m).sections[0].blocks));
});

test('5: the section overlay is MEASURED (a gradient ::after at .72 = 72%), never a fixed 40%; no overlay in the design = 0', async () => {
  const css = '.bg{position:absolute;inset:0}.bg img{width:100%;height:100%;object-fit:cover;display:block}.bg::after{content:"";position:absolute;inset:0;background-image:linear-gradient(180deg,rgba(65,89,74,.72) 0%,rgba(110,42,67,.72) 100%)}section{height:400px}h2{position:relative;color:#fff}';
  const img = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%2210%22%3E%3Crect width=%2210%22 height=%2210%22 fill=%22%23888%22/%3E%3C/svg%3E';
  const m = await measure(page(`<section><div class="bg"><img src="${img}"></div><h2>Ready when you are</h2></section>`, css));
  assert.deepEqual(m.sections[0].overlay?.pct, 72);
  assert.equal(starter(m).sections[0].background?.overlay, 72);
  const m0 = await measure(page(`<section><div class="bg" style="position:absolute;inset:0"><img src="${img}"></div><h2>Ready</h2></section>`, css.replace(/\.bg::after\{[^}]*\}/, '')));
  assert.equal(starter(m0).sections[0].background?.overlay, 0);
});

test('6: layer order: photos under words (20), a shape on a photo over it (25), a card behind a photo stays under', () => {
  const blocks = [
    { key: 'photo', type: 'image', d: [2, 14, 1, 13], m: [2, 10, 1, 9] },
    { key: 'seal', type: 'shape', outline: 'circle', z: 12, d: [12, 16, 10, 14], m: [7, 10, 7, 10] },
    { key: 'card', type: 'shape', z: 12, d: [1, 20, 1, 20], m: [1, 11, 1, 20] },
    { key: 'words', type: 'text', d: [15, 24, 2, 4], m: [2, 10, 10, 12] },
  ];
  const lines = layerOrder(blocks);
  const by = (k) => blocks.find((b) => b.key === k);
  assert.equal(by('photo').z, PHOTO_LAYER); assert.equal(by('seal').z, ON_PHOTO_LAYER); assert.equal(by('card').z, 12); assert.equal(by('words').z, undefined, 'words keep the builder\'s 30');
  assert.ok(PHOTO_LAYER < ON_PHOTO_LAYER && ON_PHOTO_LAYER < 30);
  assert.ok(lines.some((l) => /seal lies on the photo/.test(l)));
});

test('6c: a small transparent ornament (the gold infinity PNG) takes Fit, a photo stays Fill (14 Dec 2026)', async () => {
  const { ornamentFit } = await import('../scripts/design-grid-match.mjs');
  assert.equal(ornamentFit({ src: 'infinity-gold.png', w: 96, h: 45 }), true, 'before: Fill, the ornament came out cropped');
  assert.equal(ornamentFit({ url: 'img/mark.svg?x=1', w: 40, h: 40 }), true);
  assert.equal(ornamentFit({ src: 'morning-mug.jpg', w: 96, h: 45 }), false, 'a photo stays Fill');
  assert.equal(ornamentFit({ src: 'thread.png', w: 600, h: 300 }), false, 'a big picture stays Fill');
  assert.equal(ornamentFit({ src: 'dot.png', w: 60, h: 60, radius: 8 }), false);
});

test('6b: a card drawn after a photo in the design that overlaps its corner goes over it; its own picture over the card (14 Dec 2026, About/Home s3)', () => {
  const blocks = [
    { key: 'photo', type: 'image', dk: 3, d: [15, 25, 4, 17] },
    { key: 'card', type: 'shape', z: 12, dk: 5, d: [14, 22, 15, 22] },
    { key: 'mark', type: 'image', dk: 6, d: [15, 17, 16, 17] },
    { key: 'backdrop', type: 'shape', z: 12, dk: 7, d: [14, 26, 3, 18] },
    { key: 'early', type: 'shape', z: 12, dk: 1, d: [22, 26, 15, 22] },
  ];
  const lines = layerOrder(blocks);
  const by = (k) => blocks.find((b) => b.key === k);
  assert.equal(by('card').z, ON_PHOTO_LAYER, 'the old rule left the card at 12, under the photo (only half-on shapes went over)');
  assert.ok(by('mark').z > ON_PHOTO_LAYER && by('mark').z < 30, 'the card\'s own picture is over the card');
  assert.equal(by('backdrop').z, 12, 'a card holding the whole photo stays behind');
  assert.equal(by('early').z, 12, 'a card before the photo in the design stays under');
  assert.ok(lines.some((l) => /card card is drawn over the photo photo/.test(l)));
});

test('2: a change job (quick.mjs) can put a Scheduling block in place of a code calendar: the proven value, the site account; no value = refused', async () => {
  const { applyLayoutChanges } = await import('../squarespace/layout-changes.mjs');
  const { gridSections } = await import('../squarespace/page-data-blocks.mjs');
  const { schedulingValue } = await import('../squarespace/layout-list.mjs');
  const doc = { regions: [{ sections: [{ id: 'sec1aaaaaaaaaaaa', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: { rows: 10 }, desktop: { rows: 10 } } }, gridContents: [] } }] }] };
  applyLayoutChanges(doc, { sections: [{ n: 1, add: [{ type: 'text', html: '<p>Hello</p>', d: [2, 10, 1, 3], m: [2, 10, 1, 3] }] }] });
  applyLayoutChanges(doc, { sections: [{ n: 1, add: [{ type: 'scheduling', value: schedulingValue({ userId: 41000001 }), d: [12, 22, 1, 9], m: [2, 10, 4, 10] }] }] });
  const g = gridSections(doc)[0].fluidEngineContext.gridContents.find((x) => x.content.value.definitionName === 'website.components.acuity');
  assert.ok(g, 'an acuity block'); assert.equal(g.content.value.value.userId, 41000001); assert.equal(g.content.value.value.schedulingPageGroup, 'all');
  assert.throws(() => applyLayoutChanges(doc, { sections: [{ n: 1, add: [{ type: 'scheduling', d: [12, 22, 1, 9], m: [2, 10, 4, 10] }] }] }), /own Acuity account/);
});
