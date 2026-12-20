// TOOL-FIX-PLAN phase 2 (owner, 3 Dec 2026): ONE definition of "finished" (knowledge/CHECKS.md), LOCKED per site.
// (1) the check set has a version and a fingerprint: changing any limit or always-fail kind without a new version fails here;
// (2) a site stores the version when its build starts (build-card.js) and the record is never overwritten;
// (3) the finish gate refuses to judge a site with another version, and a report of another version does not count
//     (old code: no version at all, so the checks changed in the middle of Wellness);
// (4) the always-fail list: no accepted.json entry hides it, only the owner's narrow re-measured tolerances.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHECK_VERSION, JUDGES, judgeVersion, VERSIONS, checkSetFingerprint, startSite, siteVersion, moveSite, versionRefusal, reportVersionOk, versionFile } from '../squarespace/check-version.mjs';
import { finishPassed, splitItems, acceptedFor, ALWAYS_FAIL, NOT_WAIVABLE, nativeComponentSplit } from '../squarespace/finish-page.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cv-'));

test('(1) the check set of this version has the recorded fingerprint (a changed limit needs a NEW version + CHECKS.md)', async () => {
  assert.ok(Number.isInteger(CHECK_VERSION) && CHECK_VERSION >= 1);
  assert.equal(await checkSetFingerprint(), VERSIONS[CHECK_VERSION], 'a limit / always-fail kind changed: add a new version to VERSIONS, write the change in knowledge/CHECKS.md, never edit a row');
  const checks = fs.readFileSync(path.join(ROOT, 'knowledge', 'CHECKS.md'), 'utf8');
  assert.match(checks, new RegExp(`CHECK VERSION ${CHECK_VERSION}\\b`), 'CHECKS.md is written for this version');
  assert.match(checks, new RegExp(VERSIONS[CHECK_VERSION]), 'CHECKS.md names the fingerprint');
  assert.ok(fs.existsSync(path.join(ROOT, 'knowledge', 'CHECK-BACKLOG.md')), 'new check ideas have their place');
});

test('(2) a site stores the version at its build start; the record is never overwritten; a move needs a reason', () => {
  const data = tmp();
  assert.equal(siteVersion('c1', { data }), null);
  const r = startSite('c1', { data, note: 'build start' });
  assert.equal(r.version, CHECK_VERSION); assert.equal(siteVersion('c1', { data }).version, CHECK_VERSION);
  // a later start (or another build) keeps the stored version, even when the tool has another one
  fs.writeFileSync(versionFile('c1', data), JSON.stringify({ version: 0, startedAt: 'x', note: 'old', history: [] }));
  assert.equal(startSite('c1', { data }).kept, true);
  assert.equal(siteVersion('c1', { data }).version, 0);
  assert.throws(() => moveSite('c1', CHECK_VERSION, '', { data }), /reason is required/);
  assert.throws(() => moveSite('c1', 999, 'x', { data }), /no check version 999/);
  const m = moveSite('c1', CHECK_VERSION, 'owner said so', { data });
  assert.equal(m.version, CHECK_VERSION); assert.equal(m.history.at(-1).version, 0);
  // build-card.js stores it at the start of every build
  const bc = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-card.js'), 'utf8');
  assert.match(bc, /import \{ startSite \} from '\.\/check-version\.mjs'/);
  assert.ok(bc.indexOf('startSite(clientId') > 0 && bc.indexOf('startSite(clientId') < bc.indexOf("spawn(process.execPath, [path.join(HERE, 'build-design.js')"), 'stored before the build runs');
});

test('(3) the gate refuses another version, and a report of another version is not "finished" (old code: it was)', () => {
  const data = tmp();
  assert.match(versionRefusal('c1', { data }), /has no stored check version/);
  startSite('c1', { data });
  assert.equal(versionRefusal('c1', { data }), null);
  assert.match(versionRefusal('c1', { data, tool: CHECK_VERSION + 1 }), new RegExp(`was started with checks v${CHECK_VERSION}, this tool has v${CHECK_VERSION + 1}\\. The gate refuses`));
  const f = path.join(data, 'clients', 'c1', 'pages', 'finish', 'home.json'); fs.mkdirSync(path.dirname(f), { recursive: true });
  const rep = { open: [], steps: [{ name: 'look', ran: true }], checkedAt: '2026-12-03T05:00:00Z', lookedAt: '2026-12-03T05:10:00Z' };
  fs.writeFileSync(f, JSON.stringify(rep));
  assert.equal(finishPassed('c1', 'home', { data }), false, 'a report without a version (old code: finished)');
  fs.writeFileSync(f, JSON.stringify({ ...rep, checkVersion: CHECK_VERSION }));
  assert.equal(finishPassed('c1', 'home', { data }), true);
  assert.equal(reportVersionOk({ ...rep, checkVersion: CHECK_VERSION }, 'c1', { data, tool: CHECK_VERSION + 1 }), false);
  fs.writeFileSync(versionFile('c1', data), JSON.stringify({ version: CHECK_VERSION + 1, startedAt: 'x', note: 'y', history: [] }));
  assert.equal(finishPassed('c1', 'home', { data }), false, 'the site is on other checks');
  // finish-page.mjs check refuses BEFORE any step runs, stores the version in the report, and `looked` checks it
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'finish-page.mjs'), 'utf8');
  const body = src.slice(src.indexOf('async function check('));
  assert.ok(body.indexOf('versionRefusal(clientId)') > 0 && body.indexOf('versionRefusal(clientId)') < body.indexOf("await step('look'"));
  assert.match(body, /checkVersion: judgeVersion\(clientId\) \?\? CHECK_VERSION/, 'the report says the version the site was judged with (v9 tool: a v8 site = 8)');
  assert.match(src, /if \(!reportVersionOk\(r, a\)\) \{ console\.log\(`refused/);
});

test('(4) THE ALWAYS-FAIL LIST: every kind stays open under any plain entry, also with "ownerDecision"', () => {
  const items = [
    'LOOK 1440px overlap 12px ""a" x "b"" [1 x 2]', // overlap
    'LOOK 390px spill 6px "Book now"', 'LOOK 390px card-overflow 30px "x"', 'LOOK 390px broken-word 2px "consul"', 'PARTS TEXT HIDDEN under a picture [at 390px]', // cut or hidden text
    'LOOK 1440px box-edge 5px ""Name" sits across its box\'s edge" [1 on 2]', // text outside its box
    'PARTS TEXT COLOUR (design y=5) "x" [at 1440px]', 'LINE COLOUR 1440px s1', 'LINK COLOUR 1440px s2', 'PHOTO COLOUR 1440px s3', 'GRADIENT 1440px s1', // wrong colour
    'PARTS TEXT MISSING (design y=9): "Hip" [at 390px]', 'PARTS PICTURES: the design has 4, the built page 3 [at 1440px]', 'PARTS ICONS: the design has 6 [at 390px]', 'HAIRLINE MISSING 1440px s4', // missing parts
    'LINK broken (HTTP 404): "x" -> /y', 'LINK not clickable (something on top) at 390px: "x"', 'DEAD CONTROL 1440px s2', // broken link
    'LOOK 390px page-wider 14px', // side scroll on a phone
    'SPACE GAP 1440px s1', 'SECTION GAP 1440px s1 -> s2', 'ALIGN 390px s3', 'CARD PADDING 1440px s2', 'TEXT SIZE 390px s1', // beyond the tolerance
    'CODE RULE style on native blocks [block b11]', 'CODE SHARE 1440px: 31% (limit 25%)', // hidden styling, code share
  ];
  const plain = acceptedFor([{ pattern: '.*', reason: 'everything', widths: [1440, 390] }, { pattern: '.*', reason: 'x', ownerDecision: 'owner said ok', widths: [1440, 390] }], 'p');
  const r = splitItems(items, plain);
  assert.deepEqual(r.open, items, 'nothing on the always-fail list is hidden');
  for (const t of items) assert.ok(ALWAYS_FAIL.test(t), t);
  // kinds that are NOT on the list (look rules, header / footer of the site end step) can still carry a reason
  // owner Phase 2 item 10 (10 Dec 2026): a phone block gap / phone space / button gap is a real fault, no reason hides it
  assert.ok(NOT_WAIVABLE.test('LOOK 390px block-gap 9px ""a" over "b""'));
  for (const t of ['LOOK 1440px block-gap 9px ""a" over "b""', 'LOOK 390px box-edge 12px ""Name" 12px from its box\'s edge"', 'SITE HEADER: 2 design text(s) missing', 'HOVER the design has hover effects']) {
    assert.ok(!ALWAYS_FAIL.test(t), t); assert.ok(!NOT_WAIVABLE.test(t), t);
  }
  // the owner's narrow, re-measured tolerances still apply (a gridStep space of 11px, half a row = 24px)
  const g = splitItems(['SPACE GAP 1440px s1 "x": "a" -> "b" design 60px, built 71px (+11px)'], acceptedFor([{ pattern: '^SPACE GAP', gridStep: true, ownerDecision: 'owner 3 Dec 2026 2a', widths: [1440] }], 'p'));
  assert.equal(g.ok.length, 1);
});

test('(4) an overlap / cut text inside a native component is not "judged by the reviewer" (old code: it was)', () => {
  const native = [{ kind: 'accordion', styled: true, id: 'yui_1_123', texts: ['Healthy Aging'] }];
  const items = ['LOOK 390px overlap 9px ""Healthy Aging" x "Healthy Aging"" [123 x 123]', 'LOOK 390px broken-word 2px "Healthy Aging" [123]', 'LOOK 390px box-edge 3px ""Healthy Aging" 3px from its box\'s edge" [123]'];
  const r = nativeComponentSplit(items, native);
  assert.deepEqual(r.open, items.slice(0, 2));
  assert.equal(r.judged.length, 1, 'a small room difference of the component still goes to the reviewer');
});

// CHANGED in W2 G (work order 3, 3 Dec 2026): the tool is on v2 now; Wellness stays on v1 (no site moves to version 2
// without the owner's word), so the gate refuses to judge it with v2 until he moves it. The practice site moved (its
// test pages start on v2, as the work order says). Before W2 this test said Wellness was on the tool's version.
// CHANGED AGAIN in W3 (work order 3, 3 Dec 2026): the tool is on v3 (W3 C / D put two false faults right); the
// practice site moved to v3 (history v1, v2); Wellness still stays on v1 (owner 3 Dec: "Wellness stays on check
// version 1"). Before W3 this test said the practice site was on v2 and the tool on v2.
// CHANGED AGAIN in W5 (4 Dec 2026): the tool is on v4 (W5G, W5H, the owner's look review). The owner restarted
// Wellness from scratch the new way and moved it to the newest version ("Move Wellness to the newest check version");
// its v1 record stays in history. The practice site moved with the tool to v4 (history v1, v2, v3). Before W5 this test
// said Wellness stays on v1 and the practice site is on v3.
// CHANGED AGAIN in item 14 (8 Dec 2026): the tool is on v5 (ORIGINAL STRICT, the approved design vs the built page, is
// never waived). The practice site moved with the tool to v5 (history v1-v4). Wellness STAYS on v4 until the owner says
// to move it (a site keeps its version; knowledge/QUESTIONS-FOR-OWNER.md): its gate refuses with a CHECK VERSION line
// until then. Before item 14 this test said Wellness and the practice site were on the tool version v4.
test('a site keeps its check version until the owner moves it; the gate refuses another version (neutral temp data)', () => {
  // 9 Dec 2026 (owner: tests never read data/clients): the rule proved on a made-up data folder, not on a client's record
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-'));
  try {
    const write = (id, rec) => { fs.mkdirSync(path.dirname(versionFile(id, data)), { recursive: true }); fs.writeFileSync(versionFile(id, data), JSON.stringify(rec)); };
    const OLD = Math.min(...JUDGES) - 1; // older than every version this tool judges
    write('older', { version: OLD, note: 'started on the old checks', history: [{ version: 1 }] });
    write('kept', { version: 8, note: 'started on v8 (14 Dec 2026: alexmorgan)', history: [] });
    write('current', { version: CHECK_VERSION, note: 'on the tool version', history: [{ version: 1 }, { version: CHECK_VERSION - 1 }] });
    assert.match(versionRefusal('older', { data }), new RegExp(`started with checks v${OLD}, this tool has v${CHECK_VERSION}`));
    // 14 Dec 2026 (owner: the new button checks only for NEW sites): a v8 site is judged, by the v8 rules (old code: refused)
    assert.equal(versionRefusal('kept', { data }), null); assert.equal(judgeVersion('kept', { data }), 8); assert.equal(judgeVersion('older', { data }), null);
    assert.equal(reportVersionOk({ checkVersion: 8 }, 'kept', { data }), true); assert.equal(reportVersionOk({ checkVersion: 9 }, 'kept', { data }), false, 'a v8 site needs a v8 report');
    assert.equal(versionRefusal('current', { data }), null);
    assert.deepEqual(siteVersion('current', { data }).history.map((h) => h.version), [1, CHECK_VERSION - 1]);
    assert.match(versionRefusal('none', { data }), /has no stored check version/);
  } finally { fs.rmSync(data, { recursive: true, force: true }); }
});
