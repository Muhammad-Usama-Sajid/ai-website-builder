// Owner W5G (4 Dec 2026): "Fix the gate in general so it counts parts approved with the design (my rule D7), with a
// test. Not a change for one page." Before, the save step counted the approved-design snapshot (code-rules.mjs
// allowedScriptsOf) but the gate's code step read only allowed-code.json / allowed-scripts.json: zz-test-home's approved
// gradient heading passed the save and was then two open gate items (CODE RULE coded part, CODE TEXT).
// Now the gate's code step uses the SAME list as the save (finish-page.mjs gateAllowed). A part NOT in the approved
// design stays an open item.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gateAllowed } from '../squarespace/finish-page.mjs';
import { hiddenStyling, approvedCodeBlocks } from '../squarespace/code-rules.mjs';
import { approvedEntries, DATA_DIR, storeSnapshot } from '../squarespace/approvals.mjs';

const CODE = '<h2 class="zz-grad">Made by hand, <span>to the millimetre.</span></h2>\n<style>\n.zz-grad span { background: linear-gradient(90deg, #8a5a2b, #c08a4a); -webkit-background-clip: text; background-clip: text; color: transparent; }\n</style>\n';
const OTHER = '<div class="zz-x">NEW</div><style>.zz-x{border-radius:99px;padding:4px 12px}</style>';
const blk = (id, html) => ({ content: { value: { id, definitionName: 'website.components.code', value: { html } } }, layout: { desktop: { start: { x: 0, y: 0 }, end: { x: 4, y: 2 } }, mobile: {} } });
const doc = (...blocks) => ({ regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: blocks } }] }] });
const codeRule = (items) => items.filter((t) => /^CODE RULE coded part/.test(t));

test('W5G: the gate counts a code part approved with the design (snapshot), like the save step; others stay open', (t) => {
  const id = `zz-test-client-gate-${process.pid}-${Date.now()}`;
  const dir = path.join(DATA_DIR, 'clients', id);
  const clean = () => fs.rmSync(dir, { recursive: true, force: true });
  t.after(clean); process.once('exit', clean);
  fs.mkdirSync(path.join(dir, 'design', 'look', 'code'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'design', 'look', 'code', 'zz-grad.html'), CODE);
  storeSnapshot(id);
  const page = doc(blk('k1', CODE));

  // the OLD gate list (only the two files): the approved part is an open item
  const old = [...approvedEntries(id, 'allowed-scripts.json').ok, ...approvedEntries(id, 'allowed-code.json').ok.map((a) => ({ kind: 'code', ...a }))];
  assert.equal(codeRule(hiddenStyling({ doc: page, css: '', page: 'p', allowed: old })).length, 1, 'old gate: open');

  // the gate now: the same list as the save step
  const allowed = gateAllowed(id);
  assert.ok(allowed.some((a) => a._approval?.via === 'snapshot'), 'the snapshot parts are in the gate list');
  assert.equal(codeRule(hiddenStyling({ doc: page, css: '', page: 'p', allowed })).length, 0, 'approved with the design: no item');
  assert.deepEqual(approvedCodeBlocks(page, { page: 'p', allowed }).map((c) => c.id), ['k1'], 'listed as an approved code part (CODE TEXT is judged by it)');

  // a part that is not in the approved design stays an open item
  const both = doc(blk('k1', CODE), blk('k2', OTHER));
  const items = codeRule(hiddenStyling({ doc: both, css: '', page: 'p', allowed }));
  assert.equal(items.length, 1); assert.match(items[0], /\[block k2\]/);
});

test('W5G: the gate code step reads its list through gateAllowed (no own copy of the two files)', () => {
  const src = fs.readFileSync(new URL('../squarespace/finish-page.mjs', import.meta.url), 'utf8');
  assert.match(src, /try \{ allowed = gateAllowed\(clientId\); \}/);
  assert.doesNotMatch(src, /allowed = approvedEntries\(clientId, 'allowed-scripts\.json'\)/);
});
