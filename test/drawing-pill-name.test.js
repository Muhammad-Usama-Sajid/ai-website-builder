// THE DRAWING FROM THE LIST KEEPS THE PILL NAME (15 Dec 2026): scripts/design-from-layout.mjs blockHtml drew a text
// block of the list with "pill": "<name>" as a plain card (no data-pill), and the look had no variant CSS, so an OUTLINE
// pill came out as a card filled with its frame colour (its words 1:1 on the fill) and the look round refused it.
// Fails on the old tool: no data-pill in the drawn block. Neutral made-up data only (BAD-HABITS 18).
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockHtml } from '../scripts/design-from-layout.mjs';
import { drawingPillCss } from '../squarespace/pill-variants.mjs';

const tpl = '<div class="fe-block fe-block-%%ID%%"><div class="sqs-block html-block sqs-block-html"><div class="sqs-block-content">%%HTML%%</div>\n</div></div></div>';
const samples = { blocks: { text: { html: tpl } } };
const PAL = { snow: '#FFFFFF', gold: '#D9B45A', plum: '#402A4E' };
const site = { colours: { palette: PAL, pill: { fill: 'snow', text: 'plum', variants: { ring: { outline: 'plum', text: 'plum', alpha: 0.35, mark: 'gold' } } } }, images: {} };
const block = (more = {}) => ({ type: 'text', style: 'mono', at: 's1 b1', words: 'Field notes', card: { fill: 'plum', radius: 0, pad: { d: 6, m: 6 } }, ...more });

test('a named pill of the list is drawn with data-pill, so the variant CSS draws it', () => {
  const h = blockHtml('b1', block({ pill: 'ring' }), { samples, site, codeOf: () => '' });
  assert.match(h, /^<div data-layout-at="s1 b1" class="fe-block fe-block-b1" data-pill="ring"/);
  assert.match(drawingPillCss(site), /\.fe-block\[data-pill="ring"\] \.sqs-html-content > pre \{ background: transparent !important/);
});

test('a default pill and a plain label get no data-pill', () => {
  assert.doesNotMatch(blockHtml('b1', block({ pill: 'default' }), { samples, site, codeOf: () => '' }), /data-pill/);
  assert.doesNotMatch(blockHtml('b1', block(), { samples, site, codeOf: () => '' }), /data-pill/);
});

// THE PILL SHAPE comes with every variant (15 Dec 2026): a live page-only site has no site-wide pill part, so the old
// variant rules (colours only) drew flat full-width bars with square corners. Fails on the old tool: no radius / fit-content.
test('a named variant carries the round pill shape itself', () => {
  const css = drawingPillCss(site);
  assert.match(css, /\.fe-block\[data-pill="ring"\] \.sqs-html-content > pre \{ display: block !important; width: fit-content !important;[^}]*line-height: 18px !important;[^}]*padding: 6px 14px !important;[^}]*border-radius: 15px !important;/);
});

// A WRAPPING PILL (15 Dec 2026, Northwind exploration phone "Programme in development"): the old 30px line height drew
// its 2 lines 30px apart; now an 18px line + 6px padding (one line = the same 30px pill). Fails on the old tool.
test('a pill on 2 lines keeps normal line spacing (one line is still 30px)', () => {
  const css = drawingPillCss(site);
  assert.ok(!/line-height: 30px/.test(css));
  assert.match(css, /min-height: 30px; line-height: 18px !important; margin: 0; padding: 6px 14px !important;/);
});
