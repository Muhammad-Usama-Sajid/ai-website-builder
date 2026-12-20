// recipes/image-cards.mjs: a converted image card (photo + "NN ... Explore" button + text under the photo). Since
// 3 Dec 2026 (TOOL-FIX-PLAN phase 3, no code by design) it becomes NATIVE: photo filled with 16px corners, the text
// block and an "Explore" button moved onto the photo, the tint as ONE page CSS gradient part. The old code-block card
// (archive/phase3-2026-12-03/image-cards.mjs, its test in archive/phase3-2026-12-03/old-tests/) fails these tests.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardButton, cardWords, imageCardChanges } from '../squarespace/recipes/image-cards.mjs';
import { pageCssFaults } from '../squarespace/code-rules.mjs';

const L = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 }, zIndex: 5 });
const block = (id, def, value, d, m = d) => ({ content: { value: { id: `yui_3_${id}`, definitionName: `website.components.${def}`, value } }, layout: { desktop: L(...d), mobile: L(...m) } });

test('card button and card words are read', () => {
  assert.deepEqual(cardButton('01 Aesthetics & Hair Regenerative beauty Explore'), { num: '01', words: 'Aesthetics & Hair Regenerative beauty', label: 'Explore' });
  assert.deepEqual(cardButton('01 Skin Regeneration PRP Explore treatments'), { num: '01', words: 'Skin Regeneration PRP', label: 'Explore treatments' });
  assert.equal(cardButton('Book a Consultation'), null);
  assert.deepEqual(cardWords('<h3>01 Aesthetics &amp; Hair</h3><p><em>Regenerative beauty</em></p>', '01'), { title: 'Aesthetics & Hair', sub: 'Regenerative beauty' });
});

test('a card becomes NATIVE: filled photo, its text and an Explore button on it, the tint in one page CSS part', () => {
  const doc = { regions: [{ sections: [{ id: 'abcdef1234567890', fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 26 } } }, gridContents: [
    block('111', 'imageFluid', { stretch: false }, [2, 10, 8, 23], [2, 10, 3, 12]),
    block('222', 'button', { buttonText: '01 Aesthetics & Hair Regenerative beauty Explore', buttonLink: '/new-aesthetics' }, [2, 10, 15, 17]),
    block('333', 'html', { html: '<h3>01 Aesthetics &amp; Hair</h3><p><em>Regenerative beauty</em></p>' }, [3, 9, 19, 23]),
    block('444', 'button', { buttonText: 'Book a Consultation', buttonLink: '/book' }, [2, 8, 24, 26]),
  ] } }] }] };
  const { sections, css, heading } = imageCardChanges(doc, { page: 'home' });
  assert.equal(sections.length, 1);
  const s = sections[0];
  assert.equal(s.add, undefined, 'no code block is added (old way: one code block per card)');
  assert.equal(s.remove, undefined);
  const by = Object.fromEntries(s.blocks.map((b) => [b.id, b]));
  assert.equal(by['111'].value.stretch, true);
  assert.equal(by['222'].value.buttonText, 'Explore');
  assert.deepEqual(by['222'].d, [3, 9, 21, 22]);
  assert.deepEqual(by['333'].d, [3, 9, 16, 21]);
  assert.equal(heading, 'New home > card photo gradients');
  assert.ok(css.startsWith('/* New home > card photo gradients */'));
  assert.ok(css.includes('section[data-section-id="abcdef1234567890"] .fe-block-yui_3_111 .sqs-block-content::after'));
  assert.deepEqual(pageCssFaults(css), [], 'only gradient / overlay properties: allowed page CSS');
});

// section push: archived with squarespace/recipes/section-push.mjs (cleanup C1, owner 6 Dec 2026); its case: archive/cleanup-2026-12-06/test/


// the closing gradient: a section gradient in the same page part (phones too), never a code block
test('the closing gradient is a page CSS part shown on every width', () => {
  const doc = { regions: [{ sections: [{ id: 'fedcba0987654321', fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 10 } } }, gridContents: [] } }] }] };
  const { sections, css } = imageCardChanges(doc, { page: 'home', closing: 1 });
  assert.equal(sections[0].styles.sectionTheme, 'white');
  assert.ok(css.includes('.section-background::after'));
  assert.ok(!/display:\s*none|@media/.test(css));
  assert.deepEqual(pageCssFaults(css), []);
});
