// Owner 8 Dec 2026 (tool consolidation item 23): "Dead CSS: a check that every CSS rule pointing at a block or section id
// still finds that id on the page (old ids after a rebuild = fault); prefer selectors that survive rebuilds."
import test from 'node:test';
import assert from 'node:assert/strict';
import { deadCssItems, hiddenStyling } from '../squarespace/code-rules.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';
import { FIXES } from '../squarespace/finish-page.mjs';

const LIVE = 'aaaaaaaaaaaaaaaaaaaaaaaa'; const OLD = 'bbbbbbbbbbbbbbbbbbbbbbbb'; const COL = 'cccccccccccccccccccccccc';
const ids = { sections: [LIVE], blocks: ['05670c420fe731df29bb'], collection: COL };

test('a rule naming an OLD section or block id of this page is a fault; live ids and survivable selectors pass', () => {
  const css = [
    `/* New About > card gradients */`,
    `section[data-section-id="${LIVE}"] .fe-block-05670c420fe731df29bb::after { background: linear-gradient(#000, #fff); }`,
    `section[data-section-id="${OLD}"] .fe-block-05670c420fe731df29bb::after { background: linear-gradient(#000, #fff); }`,
    `/* list dots - about */`,
    `#collection-${COL} .sqs-html-content ul li::marker { color: #5A2849; }`,
    `/* New About > hero glow */`,
    `.fe-block-0000000000000000dead::after { background: radial-gradient(#fff, transparent); }`,
  ].join('\n');
  const items = deadCssItems(cssParts(css), { ids, page: 'about' });
  assert.equal(items.length, 2, items.join('\n'));
  assert.match(items[0], /^CODE RULE dead CSS \[part "New About > card gradients"\]: 1 selector/);
  assert.match(items[1], /hero glow/, 'a part named for this page with ONLY old ids is dead too');
  assert.match(items[0], /survive a rebuild/);
  // the gate gets it (hiddenStyling) and has a fix line for it
  assert.ok(hiddenStyling({ css, ids, page: 'about' }).some((t) => /^CODE RULE dead CSS/.test(t)));
  assert.match(FIXES.find(([rx]) => rx.test(items[0]))[1], /old ids after a rebuild/);
});

test('another page\'s part and a page without known ids are not judged here', () => {
  const css = `/* New Contact > glow */\nsection[data-section-id="${OLD}"] .x::after { background: linear-gradient(#000, #fff); }\n`;
  assert.deepEqual(deadCssItems(cssParts(css), { ids, page: 'about' }), []);
  assert.deepEqual(deadCssItems(cssParts(`/* New About > x */\nsection[data-section-id="${OLD}"] p { color: red }`), { ids: {}, page: 'about' }), []);
  // the build copy "about-v2" is the same page
  assert.equal(deadCssItems(cssParts(`/* New About > x */\nsection[data-section-id="${OLD}"] .y::after { background: linear-gradient(#000,#fff) }`), { ids, page: 'about-v2' }).length, 1);
});
