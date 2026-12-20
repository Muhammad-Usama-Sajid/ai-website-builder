// PLAN step 7 (owner 14 Dec 2026: "I never asked for a 100% match with the design"): four MEASURING faults of the gate
// that only made false finds (alexmorgan, 14 Dec 2026). Neutral pages, own headless Chrome. Each test fails on the old code:
//  1. the strict compare: the words / pictures inside a design VIDEO PLACE (a placeholder card: caption "TikTok 1", a wave
//     picture, a play mark) were MISSING next to the built player (Home s3, 13 items at 1440)
//  2. the strict compare: a number drawn by li > *:first-child::before counter() was always "1" (Services s2 "MISSING text
//     2".."9"); a rule in color-mix() (computed color(srgb ..)) was no colour: "line: built none"
//  3. the quick look: a FILL button (Stretch, padding 0) was a style-mismatch against Fit buttons (padding 17px), and
//     which side was "most" flipped with the count ("Book now" x12, "Work with us", "Read the case study")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements, compareMeasures } from '../scripts/design-grid-match.mjs';
import { measureInPage } from '../squarespace/quick-measure.mjs';

const T = (o = {}) => ({ kind: 'text', k: 1, text: 'short form content', x: 100, y: 40, w: 400, h: 50, font: { family: 'inter', size: 44, weight: 400, italic: false }, color: [16, 59, 63], lines: 1, ...o });
const P = (els, o = {}) => ({ sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els, ...o }] });

test('compare (pure): a design part inside a video place is not MISSING; a loose one still is', () => {
  const cap = T({ k: 5, text: 'tiktok 1', y: 300, h: 20, font: { family: 'inter', size: 13, weight: 700, italic: false } });
  const missing = (els) => compareMeasures(P(els), P([T()]), 1440, undefined, { other: 'built' }).filter((x) => /MISSING/.test(x));
  assert.deepEqual(missing([T(), { ...cap, inVideo: true }]), [], 'the old compare said "MISSING text tiktok 1"');
  assert.equal(missing([T(), cap]).length, 1, 'a text outside a video place stays MISSING');
});

const withChrome = async (width, fn) => { const b = await chromium.launch({ channel: 'chrome', headless: true }); try { const p = await (await b.newContext({ viewport: { width, height: 900 } })).newPage(); return await fn(p); } finally { await b.close(); } };

test('measure (real Chrome): the caption, cover and play mark of a design video place are marked inVideo; no MISSING against a built page without them', async () => {
  await withChrome(1440, async (p) => {
    const words = '<h2 style="margin:0;font:700 40px Arial">Short-form content people stop for</h2>';
    await p.setContent(`<body style="margin:0"><section style="padding:60px">${words}
      <div class="vid" style="position:relative;width:300px;height:400px;background:#cfe3f1;border-radius:16px;margin-top:40px"><img class="play" alt="" style="width:72px;height:72px;background:#29aae3;display:block" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><div class="cap"><p style="margin:0;font:700 13px Arial">TikTok 1</p><p style="margin:0;font:400 13px Arial">@someaccount</p></div></div></section></body>`);
    const d = await p.evaluate(measureElements);
    const inV = d.sections[0].els.filter((x) => x.inVideo).map((x) => x.kind).sort();
    assert.ok(inV.includes('text') && inV.length >= 2, JSON.stringify(d.sections[0].els.map((x) => [x.kind, x.text, x.inVideo])));
    await p.setContent(`<body style="margin:0"><section style="padding:60px">${words}<div style="margin-top:40px;width:300px;height:400px;background:#000"></div></section></body>`);
    const bm = await p.evaluate(measureElements);
    assert.deepEqual(compareMeasures(d, bm, 1440, undefined, { other: 'built' }).filter((x) => /MISSING (text|picture)/.test(x)), []);
  });
});

test('measure (real Chrome): numbers from li > *:first-child::before counter() are 1, 2, 3; color-mix rules are seen', async () => {
  await withChrome(1440, async (p) => {
    await p.setContent(`<style>body{margin:0;font:17px/1.6 Arial} section{padding:40px}
      ol{padding-left:0;margin:0;counter-reset:rte-list;list-style:none}
      li{position:relative;margin:0;padding:24px 0 24px 52px;counter-increment:rte-list;color:#0b1b2e}
      li+li{border-top:1px solid color-mix(in srgb,currentColor 14%,transparent)}
      li>*{margin:0} li>*:first-child::before{content:counter(rte-list);position:absolute;left:0;top:19px;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#0070b8;color:#fff}</style>
      <section><ol data-rte-list="default"><li><p>Plan the work</p></li><li><p>Film the work</p></li><li><p>Edit the work</p></li></ol></section>`);
    const m = await p.evaluate(measureElements);
    const nums = m.sections[0].els.filter((x) => x.kind === 'text' && x.numberIn).map((x) => x.text);
    assert.deepEqual(nums, ['1', '2', '3'], 'the old measure gave 1, 1, 1');
    const ruled = JSON.stringify(m.sections[0].els.filter((x) => x.kind === 'text' && /work/.test(x.text ?? '')));
    assert.match(ruled, /"top"/, `a list point keeps its rule (old: none): ${ruled.slice(0, 600)}`);
  });
});

const BTN = (kind, text, { fill = false, pad = 17 } = {}) => `<div class="fe-block fe-block-${text.replace(/\W/g, '')}${Math.round(Math.random() * 1e6)}" style="margin:20px"><div class="sqs-block-button-container${fill ? ' sqs-stretched' : ''}"><a class="sqs-button-element--${kind}" href="#x" style="display:${fill ? 'flex' : 'inline-block'};font:700 15px Arial;padding:${fill ? 0 : pad}px 24px;background:#29aae3">${text}</a></div></div>`;
const mismatches = async (p, html) => { await p.setContent(`<body style="margin:0"><section data-section-id="s1">${html}</section></body>`); return (await p.evaluate(measureInPage, { watch: [], cards: [] })).faults.filter((f) => f.type === 'style-mismatch').map((f) => f.text); };

test('quick look (real Chrome): a Fill button is no style-mismatch against Fit buttons, either way round; a text link still is', async () => {
  await withChrome(1440, async (p) => {
    assert.deepEqual(await mismatches(p, [BTN('primary', 'Work with us'), BTN('primary', 'Read more'), BTN('primary', 'Book now', { fill: true })].join('')), [], 'old: "Book now ... 0px vs most ... 17px"');
    assert.deepEqual(await mismatches(p, [BTN('primary', 'Book now', { fill: true }), BTN('primary', 'Book a call', { fill: true }), BTN('primary', 'Read the case study')].join('')), [], 'old: the Fit one was the odd one out');
    assert.equal((await mismatches(p, [BTN('primary', 'Work with us'), BTN('primary', 'Read more'), BTN('primary', 'Book now', { pad: 4 })].join(''))).length, 1, 'a Fit button with other padding is still found');
    const tl = await mismatches(p, [BTN('tertiary', 'Learn more'), BTN('tertiary', 'See more'), BTN('tertiary', 'Read on', { fill: true })].join(''));
    assert.equal(tl.length, 1, 'a Fill TEXT LINK keeps the padding check (its line sits on the words)');
  });
});
