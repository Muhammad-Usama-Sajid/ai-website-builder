// Owner W5H (4 Dec 2026): "Allow the about 13px gap between a card title and its text (it is in the design I approved).
// Update my 28 Nov rule: inside a card, title, text and link may sit in adjacent rows. Between separate parts outside
// cards, the empty row stays." A card = one copy of a unit in the block list. The look measure (quick-measure.mjs) gets
// the cards and does not use the 14px empty-row rule between two blocks of ONE card:
//   - the gate's look step and the build's live check: the build record's unit copies (quick.mjs check --client <id>);
//   - the save queue's try: the build job's card key on each copied block (trial ids quick-trial-copy-<n>);
//   - the design check: the design's own block names ("s2 cards#1.title").
// Before, every check used the 14px rule everywhere (zz-test-home's approved 13px card gap was refused at save).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { trialCards, trialExtras } from '../squarespace/layout-changes.mjs';
import { designCards } from '../scripts/design-from-layout.mjs';
import { cardKey } from '../squarespace/build-from-layout.mjs';

const src = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('W5H: the try groups the copied blocks of one card by the job\'s card key', () => {
  assert.deepEqual(trialCards([{ card: 's2 cards#2' }, { card: 's2 cards#2' }, {}, { card: 's2 cards#3' }, { card: 's2 cards#3' }]),
    [['quick-trial-copy-1', 'quick-trial-copy-2'], ['quick-trial-copy-4', 'quick-trial-copy-5']]);
  assert.deepEqual(trialCards(undefined), []);
  // trialExtras keeps the card key of an added copy (the place in the list gives its trial id)
  // (the template block is ON this page; a template from another page is held instead, test/quick-trial-extras)
  const doc = { regions: [{ sections: [{ id: 's', fluidEngineContext: { id: 'fe1', gridContents: [{ content: { value: { id: 'tpl1' } } }] } }] }] };
  const add = (card) => ({ type: 'copy', template: { content: { value: { id: 'tpl1' } } }, d: { x: 0, y: 0, w: 4, h: 1 }, m: { x: 0, y: 0, w: 8, h: 1 }, ...(card ? { card } : {}) });
  const ex = trialExtras(doc, { sections: [{ n: 1, add: [add('s2 cards#2'), add(null)] }] });
  assert.equal(ex.copies.length, 2);
  assert.equal(ex.copies[0].card, 's2 cards#2'); assert.equal(ex.copies[1].card, undefined);
});

test('W5H: the card key = the build record\'s unit name + the copy; the design\'s cards come from its block names', () => {
  assert.equal(cardKey({ n: 2 }, { unit: 'service-card', unitEntry: 'cards', copy: 1 }), 's2 cards#1');
  assert.equal(cardKey({ n: 2 }, { type: 'text' }), null);
  assert.deepEqual(designCards([{ at: 's2 cards#1.title', id: 'L2-5' }, { at: 's2 cards#1.text', id: 'L2-6' }, { at: 's2 cards#2.title', id: 'L2-9' }, { at: 's2 title', id: 'L2-2' }, { at: 's4 row1#3.photo', id: '' }]),
    [['L2-5', 'L2-6'], ['L2-9']]);
});

test('W5H: every check measures with the cards; the 14px rule is skipped only inside ONE card', () => {
  const m = src('squarespace/quick-measure.mjs');
  assert.match(m, /export function measureInPage\(\{ watch, cards = \[\] \}, mediaFillsCard/);
  assert.match(m, /const sameCard = \(p, q\) => cardOf\.has\(String\(p\.id\)\) && cardOf\.get\(String\(p\.id\)\) === cardOf\.get\(String\(q\.id\)\);/);
  assert.match(m, /below\.T - a\.B < 14 && onCard\(below\) === onCard\(a\) && !\(a\.btn && below\.btn\) && !sameCard\(a, below\)/);
  const q = src('squarespace/quick.mjs');
  assert.match(q, /const measure = \(args\) => frame\.evaluate\(measureCall\(\{ cards: CARDS, \.\.\.args \}\)\);/);
  assert.match(q, /CARDS = recordCards\(opt\('--client'\) \?\? clientOfSite\(SITE\), page\);/, 'check: the build record');
  assert.match(q, /CARDS = \[\.\.\.recordCards\(job\.client \?\? clientOfSite\(SITE\), page\), \.\.\.trialCards\(extras\.copies\)\];/, 'the try: the job\'s card keys');
  const b = src('squarespace/build-from-layout.mjs');
  assert.match(b, /return \{ \.\.\.p, card: cardKey\(s, b\) \};/);
  // work order 6 (8 Dec 2026): the record call now carries the METHOD STAMP; 14 Dec 2026: the page is read for it (recordDoc) before the short-text fit
  assert.ok(b.includes("!missing.length) await writeBuiltRecord(client, page, r.x, recordDoc, log, stamp);"), 'awaited: the record is on disk before the check reads it');
  assert.ok(b.indexOf('await writeBuiltRecord(client, page, r.x, recordDoc, log, stamp)') < b.indexOf("'check', page, '--widths', '1440,390', '--shots', '--client', client"), 'the record before the live check');
  assert.match(src('squarespace/finish-page.mjs'), /'--shots', '--client', clientId\]\)/, 'the gate look step reads the cards');
  assert.match(src('scripts/design-from-layout.mjs'), /measureCall\(\{ watch: \[\], cards \}\)/, 'the design check too');
});
