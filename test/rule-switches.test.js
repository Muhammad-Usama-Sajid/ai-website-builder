// W3b G1 (owner 3 Dec 2026): "List all environment switches that turn a rule off ... Remove each, or make it need my
// board comment starting with "OK"." Every environment name the tool reads must be in a list of
// squarespace/rule-switches.mjs; a REMOVED switch may not be read anywhere; a NEEDS_OK switch works only with a fresh
// board comment "OK SWITCH <NAME>". Fails on the old tool (OLD_METHOD_ALLOWED, SQSP_ALLOW_SECOND_SESSION, ... were read).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REMOVED, NEEDS_OK, NOT_RULE, switchApproval, useSwitch, switchUsed, closeSwitch, readUses } from '../squarespace/rule-switches.mjs';
import { duplicateOk, guardSections } from '../squarespace/duplicate-guard.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['squarespace', 'scripts', 'server', 'shopify'];
function files(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/^(node_modules|archive)$/.test(e.name)) out.push(...files(rel)); } else if (/\.(m?js|cjs|sh)$/.test(e.name)) out.push(rel);
  }
  return out;
}
const stripComments = (src, sh) => (sh ? src.replace(/^\s*#.*$/gm, '') : src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1'));
/** name -> [files] of every environment name the tool reads. */
export function envReads() {
  const found = new Map();
  const add = (n, f) => { if (!found.has(n)) found.set(n, new Set()); found.get(n).add(f); };
  for (const f of DIRS.flatMap(files)) {
    const sh = f.endsWith('.sh'); const src = stripComments(fs.readFileSync(path.join(ROOT, f), 'utf8'), sh);
    if (sh) {
      const set = new Set([...src.matchAll(/\b([A-Z][A-Z0-9_]{2,})=/g)].map((m) => m[1]));
      for (const m of src.matchAll(/\$\{?([A-Z][A-Z0-9_]{2,})/g)) if (!set.has(m[1])) add(m[1], f);
    } else {
      for (const m of src.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) add(m[1], f);
      for (const m of src.matchAll(/process\.env\[\s*['"]([A-Z][A-Z0-9_]+)['"]\s*\]/g)) add(m[1], f);
      for (const m of src.matchAll(/(?<![.\w])env\.([A-Z][A-Z0-9_]{2,})/g)) add(m[1], f);
    }
  }
  return found;
}

test('G1: every environment name the tool reads is in a list (NEEDS_OK or NOT_RULE); none is a REMOVED switch', () => {
  const reads = envReads();
  const unknown = [...reads].filter(([n]) => !(n in NEEDS_OK) && !(n in NOT_RULE) && !(n in REMOVED)).map(([n, f]) => `${n} (${[...f].join(', ')})`);
  assert.deepEqual(unknown, [], 'a new switch: put it in squarespace/rule-switches.mjs (REMOVED / NEEDS_OK / NOT_RULE) first');
  const stillRead = [...reads].filter(([n]) => n in REMOVED).map(([n, f]) => `${n} (${[...f].join(', ')})`);
  assert.deepEqual(stillRead, [], 'a REMOVED switch is still read');
  for (const n of Object.keys(REMOVED)) assert.ok(!(n in NEEDS_OK) && !(n in NOT_RULE), `${n} is in two lists`);
});

test('G1: the removed flag --old-auto-approve is gone, and no-wait-approve.mjs approves nothing', () => {
  const src = DIRS.flatMap(files).filter((f) => !f.endsWith('rule-switches.mjs')).map((f) => stripComments(fs.readFileSync(path.join(ROOT, f), 'utf8'), f.endsWith('.sh'))).join('\n');
  assert.doesNotMatch(src, /--old-auto-approve/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'scripts', 'no-wait-approve.mjs'), 'utf8'), /fetch\(/);
});

const T0 = Date.parse('2026-12-03T12:00:00Z');
const board = (id, text, at = '2026-12-03T11:00:00Z') => ({ id, at, text, from: 'board' });
test('G1: a NEEDS_OK switch works only with a fresh board comment "OK SWITCH <NAME>"', () => {
  assert.equal(useSwitch('QUICK_FORCE', { asked: false, clientId: 'x', comments: [] }), false);
  assert.throws(() => useSwitch('QUICK_FORCE', { asked: true, clientId: 'x', comments: [], now: T0, log: () => {} }), /RULE|rule switch|OK SWITCH QUICK_FORCE/);
  // a comment a script wrote (no board mark) approves nothing
  assert.throws(() => useSwitch('QUICK_FORCE', { asked: true, clientId: 'x', comments: [{ id: 'c1', at: '2026-12-03T11:00:00Z', text: 'OK SWITCH QUICK_FORCE' }], now: T0, log: () => {} }));
  // another switch's comment approves nothing
  assert.throws(() => useSwitch('QUICK_FORCE', { asked: true, clientId: 'x', comments: [board('c2', 'OK SWITCH DUPLICATE_OK')], now: T0, log: () => {} }));
  // older than 24 hours
  assert.equal(switchApproval('QUICK_FORCE', { clientId: 'x', comments: [board('c3', 'OK SWITCH QUICK_FORCE home', '2026-12-02T10:00:00Z')], now: T0 }).ok, false);
  // no card known
  assert.equal(switchApproval('QUICK_FORCE', {}).ok, false);
  const said = [];
  assert.equal(useSwitch('QUICK_FORCE', { asked: true, clientId: 'x', comments: [board('c4', 'OK SWITCH QUICK_FORCE home, after the pictures')], now: T0, log: (m) => said.push(m) }), true);
  assert.match(said[0], /QUICK_FORCE ON by the owner's board comment c4/);
});

test('G1: DUPLICATE_OK=1 alone no longer adds blocks; with the owner\'s comment it does', () => {
  const secs = [{ fluidEngineContext: { gridContents: [{ content: { value: { id: 'zzz' } } }] } }];
  assert.throws(() => guardSections('p', secs, [0], new Set(), { env: { DUPLICATE_OK: '1', SQSP_CLIENT_ID: 'x' }, comments: [], log: () => {} }), /OK SWITCH DUPLICATE_OK/);
  assert.equal(duplicateOk({}, { comments: [] }), false);
  assert.equal(duplicateOk({ DUPLICATE_OK: '1', SQSP_CLIENT_ID: 'x' }, { comments: [board('c5', 'OK SWITCH DUPLICATE_OK home')], log: () => {}, now: Date.parse('2026-12-03T12:00:00Z') }), true);
});

test('G1: the NEEDS_OK switches are wired (quick.mjs --force, build-design HALF_BUILT_OK)', () => {
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(q, /useSwitch\('QUICK_FORCE', \{ asked: flag\('--force'\)/);
  const bd = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-design.js'), 'utf8');
  assert.match(bd, /useSwitch\('HALF_BUILT_OK'/);
  assert.doesNotMatch(bd, /process\.env\.HALF_BUILT_OK === '1' \|\|/);
});

test('8 Dec 2026: an OK SWITCH is used up after ONE use; a run keeps its own approval; the owner can close it by command', async () => {
  const os = await import('node:os');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sw-')), 'uses.json');
  const T = Date.parse('2026-12-08T12:00:00Z');
  const cm = [board('ok1', 'OK SWITCH DUPLICATE_OK', '2026-12-08T11:00:00Z')];
  // used at once (consume default): the same run may ask again, a NEW run (fresh module state) may not
  assert.equal(useSwitch('DUPLICATE_OK', { asked: true, clientId: 'x', comments: cm, now: T, file, log: () => {} }), true);
  assert.equal(readUses(file).ok1.how, 'used');
  assert.equal(useSwitch('DUPLICATE_OK', { asked: true, clientId: 'x', comments: cm, now: T, file, log: () => {} }), true, 'the same run');
  assert.equal(switchApproval('DUPLICATE_OK', { clientId: 'x', comments: cm, now: T, uses: readUses(file) }).ok, false, 'a new run');
  assert.match(switchApproval('DUPLICATE_OK', { clientId: 'x', comments: cm, now: T, uses: readUses(file) }).why, /USED UP/);
  // the run's own approval still needs every other check: an old comment is refused even inside the run
  assert.throws(() => useSwitch('DUPLICATE_OK', { asked: true, clientId: 'x', comments: cm, now: T + 25 * 3600e3, file, log: () => {} }), /older than 24 hours/);
  // QUICK_FORCE: consume false = used up only after the save (switchUsed); a run that stopped before keeps it
  const qf = [board('ok2', 'OK SWITCH QUICK_FORCE', '2026-12-08T11:00:00Z')];
  assert.equal(useSwitch('QUICK_FORCE', { asked: true, clientId: 'x', comments: qf, now: T, file, consume: false, log: () => {} }), true);
  assert.equal(readUses(file).ok2, undefined, 'not used before the save');
  assert.equal(switchUsed('QUICK_FORCE', { file, now: T, note: 'quick.mjs pt' }).how, 'used');
  assert.equal(switchApproval('QUICK_FORCE', { clientId: 'x', comments: qf, now: T, uses: readUses(file) }).ok, false);
  assert.throws(() => useSwitch('QUICK_FORCE', { asked: true, clientId: 'x', comments: qf, now: T, file, log: () => {} }), /USED UP/);
  // a NEW OK SWITCH works again (once)
  const qf2 = [...qf, board('ok3', 'OK SWITCH QUICK_FORCE', '2026-12-08T11:30:00Z')];
  assert.equal(switchApproval('QUICK_FORCE', { clientId: 'x', comments: qf2, now: T, uses: readUses(file) }).ok, true);
  // close by command: the open approval is closed, nothing else
  const c = closeSwitch('QUICK_FORCE', 'x', { comments: qf2, file, now: T });
  assert.deepEqual(c, { closed: true, commentId: 'ok3' });
  assert.equal(readUses(file).ok3.how, 'closed');
  assert.match(switchApproval('QUICK_FORCE', { clientId: 'x', comments: qf2, now: T, uses: readUses(file) }).why, /CLOSED/);
  assert.equal(closeSwitch('QUICK_FORCE', 'x', { comments: qf2, file, now: T }).closed, false);
  // quick.mjs asks QUICK_FORCE with consume false and uses it up right after its save
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(q, /useSwitch\('QUICK_FORCE', \{[^}]*consume: false/);
  assert.match(q, /if \(force && switchUsed\('QUICK_FORCE'/);
});
