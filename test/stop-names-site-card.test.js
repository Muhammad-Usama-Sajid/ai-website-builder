// A stop of the page list names its SITE, so the hold and its board comment go to that site's card (4 Dec 2026,
// Wellness restart). Before: pages-data.mjs readPages stopped without a site, so the hold went to the "Claude chat"
// card; the owner wrote "OK RESUME" on the Wellness card (the site that stopped) and the tool did not see it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cardFor } from '../squarespace/stop-tell.mjs';
import { caller } from '../squarespace/pages-data.mjs';

test('the page list stop passes its site; the site finds its own card', () => {
  const src = fs.readFileSync(new URL('../squarespace/pages-data.mjs', import.meta.url), 'utf8');
  assert.match(src, /the page list answered HTTP \$\{r\.status\} \(not signed in to the site in the shared browser\)`, \{ site: go\.site \?\? null \}\)/);
  const go = caller({ url: () => 'https://willow-harbor-m4q7.squarespace.com/robots.txt', evaluate: async () => ({}) });
  assert.equal(go.site, 'https://willow-harbor-m4q7.squarespace.com');
  assert.equal(cardFor({ site: go.site }), 'mz9c1e90d286', 'the Wellness card, not the chat card');
});
