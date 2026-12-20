// close-editor-tabs.mjs: only the editor tabs of the given site are picked (30 Nov 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editorTabs } from '../squarespace/close-editor-tabs.mjs';

test('picks only /config page tabs of the site', () => {
  const h = 'willow-harbor-m4q7.squarespace.com';
  const targets = [
    { id: 'A', type: 'page', url: `https://${h}/config/` },
    { id: 'B', type: 'page', url: `https://${h}/config/pages/x` },
    { id: 'C', type: 'page', url: `https://${h}/about` },
    { id: 'D', type: 'iframe', url: `https://${h}/config/` },
    { id: 'E', type: 'page', url: 'https://other-site.squarespace.com/config/' },
    { id: 'F', type: 'page', url: `https://js.stripe.com/x#url=https://${h}/config/` },
  ];
  assert.deepEqual(editorTabs(targets, h), ['A', 'B']);
});
