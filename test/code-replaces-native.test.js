// Owner 19 Dec 2026 (tool chat; inbox "his OK CODE replaces native parts: no extra OK ACCEPT"; rule book B3 "never ask
// about what is already decided"): Brightleaf Bridal Parties stopped at 19:26 asking "OK ACCEPT bridal-parties ornament
// code bars" because the design check still wanted the 2 old native lines that his OK CODE ornament bar now draws.
// An allowed-code.json entry WITH his OK CODE commentId and `replaces` makes the design's native parts under that code
// block REPLACED: a listed note, not a fault, not a question. Without his OK (no commentId) they stay MISSING faults.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { compareMeasures, splitNativeLimits, isReplaced, measureElements, clientOfFile, pageOfDrawing } from '../scripts/design-grid-match.mjs';
import { replacingCode, replacedBy, allowedScriptsOf } from '../squarespace/code-rules.mjs';

const ORNAMENT = { kind: 'code', name: 'ornament bars', match: 'gf-ornament-bar', ownerDecision: 'OK CODE ornament bars (owner, 19 Dec 2026)', commentId: 'mz66b3ae962e', replaces: ['line'], _approval: { via: 'comment', commentId: 'mz66b3ae962e' } };
const LABEL = { kind: 'text', k: 3, text: 'bridal parties', x: 620, y: 150, w: 200, h: 20, font: { family: 'inter', size: 14, weight: 500, italic: false }, color: [16, 59, 63], lines: 1, align: 'center' };
// the Bridal Parties s2 case: the design's line + star + line over the label (2 native lines 64x1)
const DESIGN = { sections: [{ i: 0, w: 1440, h: 400, bg: [255, 255, 255], els: [
  { kind: 'line', k: 1, x: 633, y: 123, w: 64, h: 1, fill: [184, 150, 90] }, { kind: 'line', k: 2, x: 743, y: 123, w: 64, h: 1, fill: [184, 150, 90] }, LABEL] }] };
// the grid: the label + ONE code block gf-ornament-bar where the lines were (no native lines)
const GRID = { sections: [{ i: 0, w: 1440, h: 400, bg: [255, 255, 255], els: [LABEL],
  codes: [{ x: 576, y: 104, w: 288, h: 38, mark: '<div class="gf-orn" data-part="gf-ornament-bar" aria-hidden="true"> <span class="gf-orn__line"></span> <span class="gf-orn__star"></span> <span class="gf-orn__line"></span> </div>', words: '' }] }] };
const run = (allowed) => compareMeasures(DESIGN, GRID, 1440, undefined, { replaced: replacingCode(allowed, 'bridal-parties') });

test('Bridal Parties: his OK CODE ornament bar stands where the design drew 2 native lines -> 2 REPLACED notes, no fault, no OK ACCEPT question (old code: 2 MISSING faults)', () => {
  const items = run([ORNAMENT]);
  const notes = items.filter(isReplaced); const faults = splitNativeLimits(items.filter((x) => !isReplaced(x))).faults;
  assert.equal(notes.length, 2, items.join('\n'));
  for (const n of notes) assert.match(n, /^1440px s1 REPLACED line 64x1 at \d+,123: replaced by approved code "ornament bars" \(his OK CODE, comment mz66b3ae962e/);
  assert.deepEqual(faults.filter((x) => /MISSING/.test(x)), [], 'no MISSING fault is left, so nothing waits for an "OK ACCEPT"');
});

test('WITHOUT his OK (no commentId, or a commentId the card does not hold) the native lines still fault as before', () => {
  const { commentId, _approval, ...noOk } = ORNAMENT;
  for (const e of [noOk, { ...ORNAMENT, _approval: { via: null, commentId, why: 'no such comment' } }, { ...ORNAMENT, replaces: undefined }]) {
    const items = run([e]);
    assert.equal(items.filter(isReplaced).length, 0);
    assert.equal(items.filter((x) => / MISSING line 64x1 /.test(x)).length, 2, items.join('\n'));
  }
  assert.equal(replacingCode([{ ...ORNAMENT, page: 'home' }], 'bridal-parties').length, 0, 'an entry for another page replaces nothing here');
});

test('replacedBy (pure): place, kind and words must fit (Northwind 2 stats bar: number texts + dividers)', () => {
  const stats = { kind: 'code', name: 'stats bars', match: 'ndi-stats', commentId: 'mzeaf7bf1037', replaces: ['text', 'line'] };
  const codes = [{ x: 0, y: 0, w: 1440, h: 120, mark: '<div class="ndi-stats" data-kind="index"><a class="ndi-stats__item"><span data-count>01</span><span>Institute</span></a></div>', words: '01 Institute 02 Founder' }];
  const t = (text, x = 100, y = 40) => ({ kind: 'text', text, x, y, w: 80, h: 20 });
  assert.equal(replacedBy(t('01'), 'text "01"', codes, [stats])?.name, 'stats bars');
  assert.equal(replacedBy(t('institute'), 'text "institute"', codes, [stats])?.name, 'stats bars', 'words compared in any case');
  assert.equal(replacedBy({ kind: 'line', x: 195, y: 0, w: 1, h: 75 }, 'line 1x75 at 195,0', codes, [stats])?.name, 'stats bars');
  assert.equal(replacedBy(t('03'), 'text "03"', [{ ...codes[0], words: '00 Institute 00 Founder' }], [stats])?.name, 'stats bars', 'a number text: the count-up shows "00" until it runs');
  assert.equal(replacedBy(t('03'), 'text "03"', [{ ...codes[0], words: 'Institute Founder' }], [stats]), null, 'a number text where the block has no number stays MISSING');
  assert.equal(replacedBy(t('Our practice'), 'text "Our practice"', codes, [stats]), null, 'a text the code block does not hold stays MISSING');
  assert.equal(replacedBy(t('01', 100, 400), 'text "01"', codes, [stats]), null, 'a part outside the code block stays MISSING');
  assert.equal(replacedBy({ kind: 'shape', x: 10, y: 10, w: 50, h: 50 }, 'shape 50x50 at 10,10', codes, [stats]), null, 'a kind not in replaces stays MISSING');
  assert.equal(replacedBy(t('01'), 'text "01"', [{ ...codes[0], mark: '<div class="other-code">' }], [stats]), null, 'another code block is not his approved part');
  assert.equal(replacedBy({ kind: 'line', x: 633, y: 123, w: 64, h: 1 }, 'line 64x1 at 633,123', [{ x: 576, y: 104, w: 288, h: 38, mark: 'gf-ornament-bar' }], [{ ...ORNAMENT, replaces: ['line 64x1'] }])?.name, 'ornament bars', 'a label start ("line 64x1") names a part too');
});

test('the compare finds the client and the page of its files (to read allowed-code.json by itself)', () => {
  assert.equal(clientOfFile(path.join('D:', 'sqsp-builder', 'data', 'clients', 'mz8a2f58b69b', 'design', 'free-design-bridal-parties.html')), 'mz8a2f58b69b');
  assert.equal(clientOfFile('/tmp/x/free-design-home.html'), null);
  assert.equal(pageOfDrawing('design/grid-look-bridal-parties.html'), 'bridal-parties');
  assert.equal(pageOfDrawing('design/grid-home.html'), 'home');
});

test('the real lists: Brightleaf ornament bars and Northwind 2 stats bars carry his checked OK CODE and `replaces`', { skip: !fs.existsSync(path.join('data', 'clients', 'mz8a2f58b69b', 'design', 'allowed-code.json')) }, () => {
  assert.deepEqual(replacingCode(allowedScriptsOf('mz8a2f58b69b'), 'bridal-parties').map((a) => [a.name, a.replaces]), [['ornament bars', ['line']]]);
  assert.deepEqual(replacingCode(allowedScriptsOf('mzafcb0430ab'), 'about').map((a) => [a.name, a.replaces]), [['stats bars', ['text', 'line']]]);
});

test('measure (real Chrome): a grid code block is measured with its place and html, and the design lines under it are REPLACED', async () => {
  // (the real ornament bar draws its lines as faded gradients: the compare never pairs them with the design's lines)
  const page = (body) => `<!doctype html><style>body{margin:0;font-family:Arial}section{position:relative;height:300px;background:#fff}
hr{position:absolute;border:0;border-top:1px solid #B8965A;width:64px;margin:0;top:123px}.lbl{position:absolute;top:150px;left:620px;width:200px;margin:0;text-align:center;font-size:14px}
.sqs-block-code{position:absolute;left:576px;top:104px;width:288px;height:38px}.gf-orn{display:flex;gap:16px;align-items:center;justify-content:center;height:38px}.gf-orn__line{display:block;width:64px;height:1px;background:linear-gradient(90deg,rgba(201,161,90,0),#C9A15A 70%)}</style>
<header>The header</header><section>${body}<p class="lbl">Bridal parties</p></section><footer>The footer</footer>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const m = async (html) => { await p.setContent(html); return p.evaluate(measureElements); };
    const d = await m(page('<hr style="left:633px"><hr style="left:743px">'));
    const g = await m(page('<div class="sqs-block sqs-block-code code-block"><div class="sqs-block-content"><div class="gf-orn" data-part="gf-ornament-bar"><span class="gf-orn__line"></span><span>&#10022;</span><span class="gf-orn__line"></span></div><style>.gf-orn{opacity:1}</style></div></div>'));
    assert.equal(d.sections[0].els.filter((e) => e.kind === 'line').length, 2, 'the design has 2 native lines');
    const c = g.sections[0].codes?.[0];
    assert.ok(c && c.x === 576 && c.w === 288 && /data-part="gf-ornament-bar"/.test(c.mark) && !/opacity/.test(c.mark), JSON.stringify(g.sections[0].codes));
    const items = compareMeasures(d, g, 1440, undefined, { replaced: replacingCode([ORNAMENT]) });
    assert.equal(items.filter((x) => / MISSING line/.test(x)).length, 0, items.join('\n'));
    assert.equal(items.filter((x) => isReplaced(x) && /REPLACED line 64x1/.test(x)).length, 2, items.join('\n'));
    assert.equal(compareMeasures(d, g, 1440).filter((x) => / MISSING line 64x1/.test(x)).length, 2, 'without his OK CODE list: MISSING as before');
  } finally { await b.close(); }
});

test('the BUILT-page check (design-vs-built strictItems) lists a part his OK CODE replaces as a note, not a fault', async () => {
  const { strictItems } = await import('../scripts/design-vs-built.mjs');
  let got = null;
  const compare = (d, b, w, tol, o) => { got = o.replaced; return [`${w}px s2 REPLACED line 64x1: replaced by approved code "ornament bars" (his OK CODE, comment c1; allowed-code.json replaces: line)`, `${w}px s3 MISSING text "Hello"`]; };
  const limits = [];
  const faults = strictItems({ 1440: {} }, { 1440: {} }, [1440], compare, limits, { replaced: [{ name: 'ornament bars' }] });
  assert.deepEqual(got, [{ name: 'ornament bars' }], 'the approved entries reach the compare');
  assert.equal(faults.length, 1); assert.match(faults[0], /MISSING text "Hello"/);
  assert.equal(limits.filter((x) => /REPLACED/.test(x)).length, 1);
});
