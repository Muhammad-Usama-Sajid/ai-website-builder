// THE SITE FOOTER never blocks a page's test build (19 Dec 2026): the footer drawn under every page is SITE END work
// (build-footer.mjs judges it). Before, "footer s1 work: the text does not fit" stopped every page's done --test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockingFault, testBuildRefusal } from '../scripts/grid-design.mjs';

const foot = '- FAULT 1440px: footer s1 links: the text does not fit its 4 row(s) (needs 147px, the rows give 136px): more rows or fewer words in the list';
const pageFit = '- FAULT 1440px: s2 b3: the text does not fit its 4 row(s) (needs 147px, the rows give 136px): more rows or fewer words in the list';

test('a footer fit line is a note, the same line on the page still blocks', () => {
  assert.equal(blockingFault(foot), null);
  assert.equal(blockingFault(foot.replace('1440px', '390px')), null);
  assert.equal(blockingFault(pageFit), 'TEXT DOES NOT FIT');
  // the test build record keeps the same line with "DESIGN " in front (build-from-layout testRecordRefusal)
  assert.equal(blockingFault(foot.replace('- FAULT ', 'DESIGN ')), null);
  assert.equal(blockingFault(pageFit.replace('- FAULT ', 'DESIGN ')), 'TEXT DOES NOT FIT');
});

test('a round with only footer faults passes the test build gate', () => {
  const rounds = [{ n: 3, hash: 'abc', note: `fixed things\n${foot}` }];
  assert.equal(testBuildRefusal(rounds, 'abc'), null);
  const bad = [{ n: 3, hash: 'abc', note: `fixed things\n${pageFit}` }];
  assert.match(testBuildRefusal(bad, 'abc'), /TEXT DOES NOT FIT/);
});
