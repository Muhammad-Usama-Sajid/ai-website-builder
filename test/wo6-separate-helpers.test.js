// WORK ORDER 6, the 3 last points (owner, 8 Dec 2026) + the small code kit part:
// - projects separate: the gate WARNS when a site file is the same as another client's file (Stacy's kit was copied
//   from Wellness on 6 Dec 2026);
// - no helper chats without his OK: the list stamp and the build record note a helper (SQSP_HELPER), the gate warns;
// - the ONE shared style of a small code part ("small code: <part>") is a kit part the CSS guard accepts, only for the
//   part's own classes; the same CSS rule written twice on a page is a CODE RULE item.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sameAsOtherClients, helperWarnings } from '../squarespace/finish-page.mjs';
import { stampList } from '../squarespace/list-origin.mjs';
import { smallCodePartFaults, cssAddCheck } from '../squarespace/recipes/native-component-css.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';
import { pageCssItems } from '../squarespace/code-rules.mjs';

const KIT = '/* native component: accordion - site-wide */\n.sqs-block-accordion .accordion-item__title { font-family: "Cormorant"; color: #9C3D5E; }\n';

test('projects separate: a kit file the same as another client\'s (comments and spaces do not count) is a warning', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'sep-'));
  const put = (id, f, t) => { const p = path.join(data, 'clients', id, 'design', 'look', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
  put('stacy', 'native-components.css', KIT); put('stacy', 'code/seal.html', '<div class="seal">MassHealth accepted, proud provider</div>');
  put('wellness', 'native-components.css', `/* Wellness copy */\n${KIT.replace(/ {/g, '  {')}`);
  put('wellness', 'code/other.html', '<div class="other">Something else entirely, not the same file</div>');
  const w = sameAsOtherClients('stacy', { data });
  assert.equal(w.length, 1); assert.match(w[0], /PROJECTS SEPARATE: design\/look\/native-components\.css is the same file as wellness\/design\/look\/native-components\.css/);
  put('wellness', 'native-components.css', KIT.replace('#9C3D5E', '#B85A25'));
  assert.deepEqual(sameAsOtherClients('stacy', { data }), [], 'its own colours = its own file');
});

test('helpers: the list stamp and the build record note a helper; the gate warns', () => {
  const s = stampList({ page: 'p', sections: [] }, { gridRel: 'design/grid-p.html', gridText: 'x', helper: 'fork-services' });
  assert.equal(s.origin.helper, 'fork-services');
  assert.equal(stampList({ page: 'p', sections: [] }, { gridRel: 'g', gridText: 'x', helper: null }).origin.helper, undefined);
  assert.deepEqual(helperWarnings({ stamp: { kit: 'on' } }), []);
  const w = helperWarnings({ stamp: { helper: 'fork-masshealth', origin: s.origin } });
  assert.equal(w.length, 2); assert.match(w[0], /HELPER: the build was run by helper "fork-masshealth" \(helper chats only with the owner's OK\)/);
});

test('"small code: <part>": the shared style of a code part passes the CSS guard; one reaching native blocks is refused', () => {
  const ok = '/* small code: mh-step (the 4 step circles) */\n.sd-step { width: 58px; height: 58px; border-radius: 50%; }\n.sd-step span { font-style: italic; }\n@media (max-width: 767px) { .sd-step { width: 50px; } }\n';
  assert.deepEqual(smallCodePartFaults(ok), []);
  assert.equal(cssAddCheck(ok, { cssParts }).ok, true);
  const bad = '/* small code: mh-step */\n.sd-step, .sqs-block-html p { color: red; }\nsection .sd-step { x: 1 }\n';
  assert.equal(smallCodePartFaults(bad).length, 2);
  assert.equal(cssAddCheck(bad, { cssParts }).ok, false);
});

test('the same CSS rule twice on a page = a CODE RULE item; merged into one rule it passes', () => {
  const ids = { sections: ['aaa', 'bbb'], blocks: [], collection: 'c' };
  const twice = '/* home-v3 > gradients (block list) */\nsection[data-section-id="aaa"] .section-background { background-image: linear-gradient(180deg, #6E2A43 0%, #6E2A43 100%); }\nsection[data-section-id="bbb"] .section-background { background-image: linear-gradient(180deg, #6E2A43 0%, #6E2A43 100%); }\n';
  assert.match(pageCssItems(cssParts(twice), { ids, page: 'home-v3' }).join(' '), /CODE RULE same CSS rule twice .*1 set\(s\) of declarations/);
  const once = '/* home-v3 > gradients (block list) */\nsection[data-section-id="aaa"] .section-background,\nsection[data-section-id="bbb"] .section-background { background-image: linear-gradient(180deg, #6E2A43 0%, #6E2A43 100%); }\n';
  assert.doesNotMatch(pageCssItems(cssParts(once), { ids, page: 'home-v3' }).join(' '), /same CSS rule twice/);
});
