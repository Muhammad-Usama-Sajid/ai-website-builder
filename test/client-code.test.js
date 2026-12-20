// Owner 8 Dec 2026 (tool consolidation item 25): "Client's own site code (e.g. Google tag, chat script): an approved
// exception per client, so the gate does not ask to remove it." site.json "clientCode", approved by his board comment
// "OK ACCEPT <name>"; only the code injection check reads it, and anything else in the same field is still judged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { approveClientCode, clientCodeProblems, withoutClientCode } from '../squarespace/exceptions.mjs';
import { injectionItems } from '../squarespace/code-rules.mjs';

const owner = (id, text) => ({ id, from: 'board', by: 'owner', text });
const COMMENTS = [owner('g1', 'OK ACCEPT Google tag'), owner('c1', 'OK ACCEPT chat widget')];
const GTAG = `<!-- Google tag (gtag.js) -->\n<script async src="https://www.googletagmanager.com/gtag/js?id=G-AB12CD34EF"></script>\n<script>\n  window.dataLayer = window.dataLayer || [];\n  function gtag(){dataLayer.push(arguments);}\n  gtag('js', new Date());\n  gtag('config', 'G-AB12CD34EF');\n</script>`;
const CHAT = `<script src="https://widget.tidio.co/abc123xyz.js" async></script>`;
const LOOK = `<style>.header-title { letter-spacing: 3px }</style>`;
const LIST = [
  { name: 'Google tag', match: ['G-AB12CD34EF'], where: 'site', why: "the client's own analytics", commentId: 'g1' },
  { name: 'chat widget', match: 'widget.tidio.co/abc123xyz', where: 'site', why: "the client's own chat", commentId: 'c1' },
  { name: 'no OK yet', match: ['G-ZZZZZZZZZZ'], where: 'site', why: 'asked', commentId: 'n1' },
];
const allowed = () => approveClientCode(LIST, COMMENTS).map((e) => ({ kind: 'client-code', name: e.name, matches: e.matches, where: e.where, approved: e.approved }));

test('the client\'s own Google tag and chat script stay: the gate does not ask to remove them', () => {
  assert.deepEqual(approveClientCode(LIST, COMMENTS).map((e) => e.approved), [true, true, false]);
  const inject = { site: { headerCodeInjection: `${GTAG}\n${CHAT}` }, page: {} };
  assert.deepEqual(injectionItems(inject, { page: 'home', allowed: allowed() }), []);
  assert.deepEqual(withoutClientCode(`${GTAG}\n${CHAT}`, allowed()).taken.sort(), ['Google tag', 'chat widget']);
});

test('anything else in the same field still fails; without his OK the tag still fails; a bad entry is a list fault', () => {
  const items = injectionItems({ site: { headerCodeInjection: `${GTAG}\n${LOOK}` } }, { page: 'home', allowed: allowed() });
  assert.equal(items.length, 1); assert.match(items[0], /letter-spacing/, 'the look code is what is left and judged');
  const other = `<script async src="https://www.googletagmanager.com/gtag/js?id=G-ZZZZZZZZZZ"></script>`;
  assert.equal(injectionItems({ site: { headerCodeInjection: other } }, { page: 'home', allowed: allowed() }).length, 1, 'not approved yet');
  assert.match(injectionItems({ site: { headerCodeInjection: LOOK } }, { page: 'home', allowed: [] })[0], /site\.json "clientCode".*OK ACCEPT/);
  assert.ok(clientCodeProblems([{ name: 'x', match: 'gtag', why: 'y' }]).some((t) => /6\+ letters/.test(t)));
  assert.ok(clientCodeProblems([{ name: 'x', match: 'G-AB12CD34EF', why: 'y' }]).some((t) => /commentId/.test(t)));
});
