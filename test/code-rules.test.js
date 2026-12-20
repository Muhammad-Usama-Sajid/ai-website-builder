// Owner, 2 Dec 2026: "on the About page you are using custom CSS to change colour and sizing ... Research & Education
// is mostly custom CSS and script, I never told you to; I told you to use the FAQ / accordion section and modify that".
// Then his answers: pills / lines / icons native + one site-wide style (no code blocks); accordions always native;
// scripts only after his OK (carousel / scrolling testimonials); small native differences accepted (2px text, 8px gaps,
// 16px sizes). The old gate measured only the AREA of code blocks (CODE SHARE) and passed those pages at 11-19%, and
// asked for exact pixels. Every test here fails on the old code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { codeRuleItems, selfContained, ownNames, embedOnly } from '../squarespace/code-rules.mjs';
import { codeStrings } from '../scripts/code-audit.mjs';
import { splitItems, acceptedFor, NOT_WAIVABLE, codeStep } from '../squarespace/finish-page.mjs';
import { NATIVE_TOLERANCE, gapLimit, textSizeItems, BATCH } from '../squarespace/design-match.mjs';

const pill = '<style>.wt-pill{display:inline-block;padding:4px 10px;border-radius:99px;background:#0E2A3B;color:#fff}</style><div class="wt-pill"><span>New</span></div>';

test('a code block that draws a pill, a line or an icon is a fault: native + one site-wide style instead', () => {
  const [p] = codeRuleItems([{ id: 'b1', html: pill, code: true }]);
  assert.match(p, /^CODE RULE coded part \[block b1\]: a code block draws a pill/);
  assert.match(p, /Paragraph 3 or Monospace/);
  assert.match(codeRuleItems([{ id: 'b2', html: '<hr class="rule">', code: true }])[0], /draws a line .*native line block/);
  assert.match(codeRuleItems([{ id: 'b3', html: '<span class="ic"><svg viewBox="0 0 24 24"><path d="M1 1"/></svg></span>', code: true }])[0], /draws an icon .*native image block/);
  assert.ok(selfContained('.wt-pill span', ownNames('<div class="wt-pill"></div>')));
});

test('an embed-only code block (an iframe: a map, a booking widget) is allowed', () => {
  const map = '<div><iframe src="https://maps.example/x" width="600" height="400"></iframe></div>';
  assert.ok(embedOnly(map));
  assert.deepEqual(codeRuleItems([{ id: 'b4', html: map, code: true }]), []);
});

test('<style> that targets native blocks / sections / global tags fails, with the block id and what it changes', () => {
  const fe = '<style>section[data-section-id="abc"] .fe-block-yui_1 h2{font-size:44px;color:#123}</style><span class="x"></span>';
  const sq = '<style>.sqs-block-content p{line-height:1.6}</style>';
  const glob = '<style>h2{font-size:40px} :root{--a:1}</style>';
  const items = codeRuleItems([{ id: 'b5', html: fe }, { id: 'b6', html: sq }, { id: 'b7', html: glob }]);
  assert.equal(items.filter((t) => /^CODE RULE style on native blocks/.test(t)).length, 3);
  assert.match(items[0], /\[block b5\]/);
  assert.match(items[0], /font-size/);
  assert.equal(codeRuleItems([{ id: 'b8', html: '<style>.mine .fe-block{height:300px}</style><div class="mine"></div>' }]).length, 1);
});

test('a script fails unless the owner approved it; the fix says: ask in QUESTIONS-FOR-OWNER.md and go on', () => {
  const s = '<div class="m"></div><script>document.querySelector(".m").textContent="x"</script>';
  const [it] = codeRuleItems([{ id: 'b9', html: s }]);
  assert.match(it, /^CODE RULE script/);
  assert.match(it, /QUESTIONS-FOR-OWNER\.md/);
  assert.match(it, /do NOT stop/);
  assert.deepEqual(codeRuleItems([{ id: 'b9', html: s, code: false }], { page: 'p', allowedScripts: [{ match: 'textContent="x"', ownerDecision: 'ok, 2 Dec' }] }), []);
  assert.equal(codeRuleItems([{ id: 'b9', html: s, code: false }], { allowedScripts: [{ match: 'textContent="x"' }] }).length, 1, 'no owner words = not approved');
});

test('a hand-built accordion / FAQ fails: always the native accordion block', () => {
  const det = '<details class="faq"><summary>Q</summary><p>A</p></details>';
  const aria = '<button class="row" aria-expanded="false">Q</button>';
  for (const html of [det, aria]) assert.ok(codeRuleItems([{ id: 'b10', html, code: true }]).some((t) => /^CODE RULE hand-built accordion/.test(t)), html);
});

test('every code block of a page document is found with its block id; text blocks only when they carry style / script', () => {
  const doc = { sections: [{ id: 's1', blocks: [
    { id: 'blk1', type: 1337, value: { html: pill } },
    { id: 'blk2', type: 1337, value: { html: '<hr class="r">' } },
    { id: 'blk3', type: 1337, value: { engine: 'wysiwyg', html: '<p>plain</p>', source: '<p>plain</p>' } },
  ] }] };
  assert.deepEqual(codeStrings(doc), [{ id: 'blk1', html: pill, code: true }, { id: 'blk2', html: '<hr class="r">', code: true }]);
});

test('the gate can NOT accept a CODE RULE item (no accepted.json pattern, no owner decision)', () => {
  const item = 'CODE RULE style on native blocks [block b2]: 1 rule(s) reach outside this code block';
  assert.ok(NOT_WAIVABLE.test(item));
  const acc = acceptedFor([{ pattern: 'CODE RULE', reason: 'looks fine' }, { pattern: 'CODE RULE', ownerDecision: 'ok 2 Dec' }], 'p');
  const { open, ok } = splitItems([item], acc);
  assert.equal(open.length, 1);
  assert.equal(ok.length, 0);
});

test('the gate\'s code step turns the audit result into CODE RULE items, and a failed read is never a pass', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'code-step-'));
  const runner = async (file, args) => {
    const out = args[args.indexOf('--json') + 1];
    fs.writeFileSync(out, JSON.stringify({ 'new-x': [{ id: 'b11', html: '<style>.sqs-block{color:red}</style>', code: true }], __css: '', __inject: { site: {}, pages: {} }, __ids: { 'new-x': { sections: ['s1'], blocks: [] } } }));
    return { ok: true, out: '', err: '' };
  };
  const items = await codeStep('https://site.example', 'nobody', 'x', 'new-x', dir, { runner });
  assert.equal(items.length, 1);
  assert.match(items[0], /^CODE RULE style on native blocks \[block b11\]/);
  await assert.rejects(() => codeStep('https://site.example', 'nobody', 'x', 'new-x', dir, { runner: async () => ({ ok: false, out: '', err: 'boom' }) }));
});

test('THE OWNER\'S NATIVE TOLERANCE: text +-2px, gaps +-8px, block sizes +-16px are accepted (old: 0.5px, 4px, 8px)', () => {
  assert.deepEqual(NATIVE_TOLERANCE, { text: 2, gap: 8, size: 16 });
  assert.equal(gapLimit(16), 8, 'a small gap may be 8px off now (was 4px)');
  assert.equal(gapLimit(60), 8);
  assert.equal(gapLimit(200), 20, 'a big gap keeps its 10%');
  assert.equal(BATCH.cardOff, 16, 'a card may be 16px off the design height');
  // PHASE 2 (3 Dec 2026, knowledge/CHECKS.md): repeated cards are equal within the owner's gap / alignment tolerance
  // (8px; was 4px): their edges side by side are a place, and every place / space limit is his 8px
  assert.equal(BATCH.cardEq, NATIVE_TOLERANCE.gap, 'repeated cards equal within 8px');
});

test('text size: up to 2px off is accepted, more is an item', () => {
  // a tiny design / built pair in textSizeItems' own input shape
  const d ={ texts: [{ text: 'Hello world', fs: 16, t: 0, b: 20, l: 0, r: 100 }] };
  const near = { texts: [{ text: 'Hello world', fs: 15.3, t: 0, b: 20, l: 0, r: 100 }] };
  const far = { texts: [{ text: 'Hello world', fs: 13, t: 0, b: 20, l: 0, r: 100 }] };
  assert.deepEqual(textSizeItems(d, near, 's1', 390), []);
  assert.match(textSizeItems(d, far, 's1', 390)[0] ?? '', /^TEXT SIZE 390px s1: 1 text\(s\) more than 2px/);
});

// CHANGED in phase 3 (3 Dec 2026, TOOL-FIX-PLAN phase 3: "<style> in a code block that is not in allowed-code.json is
// refused"): a whole coded section passed WITHOUT the owner's entry before; now it needs his entry like every coded part.
test('a WHOLE coded section (self-contained, no script) is allowed only with the owner allowed-code.json entry; a pill is not', async () => {
  const { codeRuleItems } = await import('../squarespace/code-rules.mjs');
  const section = '<style>.wx-steps{display:grid;gap:24px}.wx-steps .st{padding:20px}</style><div class="wx-steps">'
    + ['Book a consult with our team', 'Get a full personal health review', 'Start your tailored care plan today', 'Follow-up visits every month']
      .map((t, i) => `<div class="st"><span class="n">${i + 1}</span><h3>${t}</h3><p>Short text about this step.</p></div>`).join('') + '</div>';
  assert.equal(codeRuleItems([{ id: 'b1', html: section }]).length, 1, 'old way: passed without his words');
  assert.deepEqual(codeRuleItems([{ id: 'b1', html: section }], { page: 'p', allowedScripts: [{ kind: 'code', match: 'wx-steps', ownerDecision: 'owner 2 Dec 2026: may be one coded section' }] }), []);
  const pill = '<style>.wx-pill{border-radius:99px;padding:4px 12px}</style><span class="wx-pill">NEW</span>';
  assert.equal(codeRuleItems([{ id: 'b2', html: pill }]).length, 1);
  const leaky = section.replace('.wx-steps{', '.fe-block .wx-steps{');
  assert.match(codeRuleItems([{ id: 'b3', html: leaky }])[0], /style on native blocks/);
});

test('an owner-approved coded part (design/allowed-code.json, his words) passes; without his words it is a fault', async () => {
  const { codeRuleItems } = await import('../squarespace/code-rules.mjs');
  const arrow = '<style>.wx-arrow{width:44px;height:44px;border-radius:50%}</style><a class="wx-arrow" href="/x">&rarr;</a>';
  assert.equal(codeRuleItems([{ id: 'a1', html: arrow }], { page: 'home' }).length, 1);
  const ok = [{ kind: 'code', page: 'home', match: 'wx-arrow', ownerDecision: 'owner 2 Dec 2026: add arrow button with code block' }];
  assert.deepEqual(codeRuleItems([{ id: 'a1', html: arrow }], { page: 'home', allowedScripts: ok }), []);
  assert.equal(codeRuleItems([{ id: 'a1', html: arrow }], { page: 'about', allowedScripts: ok }).length, 1, 'only on its page');
  assert.equal(codeRuleItems([{ id: 'a1', html: arrow }], { page: 'home', allowedScripts: [{ ...ok[0], ownerDecision: '' }] }).length, 1);
  const leak = arrow.replace('.wx-arrow{', '.fe-block .wx-arrow{');
  assert.match(codeRuleItems([{ id: 'a1', html: leak }], { page: 'home', allowedScripts: ok })[0], /style on native blocks/);
});

// CHANGED in W2 (owner D6, 3 Dec 2026): an Offset is allowed as the LAST choice when it is at most 20px, the phone has its
// own value and the job says why. Before W2 every offset was an item (b1 was refused for the offset itself).
test('a block nudged by a native transform: scale / skew always an item; an offset needs the phone value and a reason; opacity alone is fine', async () => {
  const { codeStrings } = await import('../scripts/code-audit.mjs');
  const { codeRuleItems } = await import('../squarespace/code-rules.mjs');
  const off = (y) => ({ offset: { x: { value: 0 }, y: { value: y } } });
  const doc = { blocks: [
    { id: 'b1', value: { transforms: { ...off(16.3), opacity: { value: 100 } } } },
    { id: 'b2', value: { transforms: { ...off(0), opacity: { value: 40 } } } },
    { id: 'b3', value: { breakpointOverrides: { system_mobile: { transforms: { scale: { x: { value: 100 }, y: { value: 112 } } } } } } },
    { id: 'b4', value: { transforms: off(12), breakpointOverrides: { system_mobile: { transforms: off(0) } } } },
    { id: 'b5', value: { transforms: off(24), breakpointOverrides: { system_mobile: { transforms: off(0) } } } },
  ] };
  const items = codeRuleItems(codeStrings(doc), { reasons: { offsets: { b4: 'the label sits on the photo edge', b5: 'x' } } });
  assert.equal(items.length, 3, items.join(' | '));
  assert.match(items[0], /b1.*without the phone's own value.*desktop offset y 16.3px/);
  assert.match(items[1], /b3.*phone scale y 112%/);
  assert.match(items[2], /b5.*more than 20px/);
  const noWhy = codeRuleItems(codeStrings({ blocks: [doc.blocks[3]] }));
  assert.match(noWhy[0], /CODE RULE offset without a reason \[block b4\]/, 'the same offset without its why');
});

// CHANGED in phase 3 (3 Dec 2026): the quarter turn is allowed for a native LINE block only (owner: "a native line block
// ROTATED 90 degrees"); before, any block turned 90 degrees passed, and the editor's own form rotation: { z } was not read.
test('a quarter-turn rotation is allowed for a LINE block only; other rotations and other blocks are not', async () => {
  const { transformNote } = await import('../scripts/code-audit.mjs');
  assert.equal(transformNote({ rotate: { value: 90 } }, 'desktop', { line: true }), null);
  assert.equal(transformNote({ rotation: { z: { unit: 'deg', value: -90 } } }, 'desktop', { line: true }), null);
  assert.match(transformNote({ rotate: { value: 90 } }, 'desktop'), /rotate 90/, 'old way: any block turned 90 passed');
  assert.match(transformNote({ rotation: { z: { unit: 'deg', value: 90 } } }, 'desktop'), /rotate 90/, 'old way: rotation.z was not read');
  assert.match(transformNote({ rotate: { value: 12 } }, 'desktop', { line: true }), /rotate 12/);
});

// 3 Dec 2026 (owner, Harbor Health: EVERY native text block of the 13 new pages had font-size:min(...), line-height,
// margin, letter-spacing, text-shadow ... INLINE; the live page used them, the editor did not, so the owner saw bigger,
// overlapping text in the editor). The old gate read only code blocks and <style> / <script>: these tests fail on it.
test('a native TEXT block with inline text styles is a NOT waivable CODE RULE item; native marks pass', async () => {
  const { codeStrings } = await import('../scripts/code-audit.mjs');
  const { codeRuleItems, inlineTextStyleFaults } = await import('../squarespace/code-rules.mjs');
  const styled = '<h4 style="white-space:pre-wrap;font-size:min(18px, max(1.25vw, min(18px, 4.615vw)));line-height:1.5;font-style:italic;margin:min(14px, 3.59vw) 0 0;" data-rte-preserve-empty="true">Telehealth</h4>';
  const native = '<h2 style="text-align:center;white-space:pre-wrap;" data-rte-preserve-empty="true"><em>Our</em> <strong>care</strong> <span class="sqsrte-text-color--custom" style="color: #A8BBA6;">team</span> <a href="/x">more</a><br><s>old</s> <span style="text-decoration: line-through;">x</span></h2><p class="sqsrte-small" style="white-space:pre-wrap;">s</p><pre><code>LABEL</code></pre>';
  const doc = { blocks: [
    { id: 't1', value: { engine: 'wysiwyg', html: styled } },
    { id: 't2', value: { engine: 'wysiwyg', html: native } },
    { id: 't3', value: { engine: 'wysiwyg', html: styled } }, // a twin with the same html counts too
  ] };
  const codes = codeStrings(doc);
  assert.deepEqual(codes.filter((c) => c.text).map((c) => c.id), ['t1', 't2', 't3']);
  const items = codeRuleItems(codes);
  assert.equal(items.length, 2);
  assert.match(items[0], /^CODE RULE inline text style \[block t1\]: font-size, line-height, font-style, margin -> native text style/);
  assert.match(items[1], /\[block t3\]/);
  assert.deepEqual(inlineTextStyleFaults(native), []);
  // a colour span may hold ONLY its colour; text-align only on the paragraph; other spans none
  assert.deepEqual(inlineTextStyleFaults('<p><span class="sqsrte-text-color--custom" style="color: #fff; font-weight: 500;">x</span></p>'), ['span font-weight']);
  assert.deepEqual(inlineTextStyleFaults('<p><span style="font-size:20px">x</span><a href="/" style="text-decoration:none;">y</a></p>'), ['span font-size', 'a text-decoration']);
  assert.deepEqual(inlineTextStyleFaults('<pre><code style="letter-spacing:3px">L</code></pre>'), ['code letter-spacing']);
  // never waived: not by allowed-code.json (an approved coded part) and not by the finish gate's accepted list
  const ok = [{ kind: 'code', match: 'Telehealth', ownerDecision: 'some approval' }];
  assert.equal(codeRuleItems(codes, { allowedScripts: ok }).length, 2);
  assert.ok(NOT_WAIVABLE.test(items[0]));
  const { open } = splitItems(items, acceptedFor([{ pattern: 'inline text style', reason: 'x', ownerDecision: 'y' }], 'p'));
  assert.equal(open.length, 2);
});
