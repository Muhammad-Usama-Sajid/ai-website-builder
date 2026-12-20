// CODE-AUDIT = THE GATE'S CODE STEP, AND ONE MORE PAGE READ (tool fix 15 Dec 2026, Northwind new-home):
// (1) code-audit.mjs called hiddenStyling WITHOUT the build record (reasons / units), so it listed 31 Scale / Offset
//     items while the gate's code step (finish-page.mjs, builtRecord) showed 1. Now both pass the same arguments; the
//     page key new-<slug> reads the record of <slug>.
// (2) right after a save the first ?format=json read gave "no collection id" (code-audit, and the build's side steps
//     fix-ladders / the fit's places / video spots); a read a minute later worked: ONE more try after a wait.
// Each test fails on the old tool (no auditStylingArgs / collectionIdOf / oneMoreTry, or no reasons passed).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { auditStylingArgs, collectionIdOf } from '../scripts/code-audit.mjs';
import { oneMoreTry } from '../squarespace/build-from-layout.mjs';
import { hiddenStyling } from '../squarespace/code-rules.mjs';

const off = (y) => ({ offset: { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: y } } });
const doc = { blocks: [{ id: 'b4', value: { transforms: off(12), breakpointOverrides: { system_mobile: { transforms: off(0) } } } }] };

test('code-audit passes the build record of <slug> (reasons + units) for the page key new-<slug>, as the gate does', () => {
  const asked = [];
  const built = (c, p) => { asked.push(`${c}/${p}`); return { units: [{ name: 's1 card', copies: [['b4']] }], reasons: { offsets: { b4: 'the label sits on the photo edge' }, phoneCopies: {}, designs: [] } }; };
  const all = { 'new-home': [], __docs: { 'new-home': doc }, __ids: {}, __css: undefined };
  const args = auditStylingArgs(all, 'new-home', { client: 'c1', allowed: [], built });
  assert.deepEqual(asked, ['c1/home'], 'new-home reads the record of home');
  assert.equal(args.page, 'home');
  assert.equal(args.doc, doc, 'the page document goes in (REPEAT DRIFT needs it)');
  assert.deepEqual(args.reasons.offsets, { b4: 'the label sits on the photo edge' });
  assert.equal(args.units.length, 1);
  // the same offset: an item without the record, none with it
  const withRec = hiddenStyling({ ...args, codes: null });
  const without = hiddenStyling({ ...auditStylingArgs(all, 'new-home', { client: null }), codes: null });
  assert.ok(without.some((t) => /offset without a reason \[block b4\]/.test(t)), without.join(' | '));
  assert.ok(!withRec.some((t) => /offset without a reason/.test(t)), withRec.join(' | '));
});

test('the code-audit main uses auditStylingArgs (no second argument list of its own)', () => {
  const src = fs.readFileSync(new URL('../scripts/code-audit.mjs', import.meta.url), 'utf8');
  assert.match(src, /hiddenStyling\(auditStylingArgs\(all, p, \{ client, allowed: allowedScriptsOf\(client\) \}\)\)/);
  assert.match(src, /const cid = await collectionIdOf\(tab, p\)/);
});

test('collectionIdOf reads ONCE more after a wait; null after two empty reads', async () => {
  let n = 0;
  const id = await collectionIdOf(null, 'new-home', { waitMs: 1, log: () => {}, read: async (u) => { n += 1; assert.equal(u, '/new-home'); return n === 1 ? null : { collection: { id: 'abc' } }; } });
  assert.equal(id, 'abc'); assert.equal(n, 2);
  let m = 0;
  assert.equal(await collectionIdOf(null, 'home', { waitMs: 1, log: () => {}, read: async (u) => { m += 1; assert.equal(u, '/'); return {}; } }), null);
  assert.equal(m, 2, 'exactly one more read, not a loop');
});

test('oneMoreTry: a passing read error is tried once more; another error or a second failure is thrown', async () => {
  let n = 0; const lines = [];
  const got = await oneMoreTry(async () => { n += 1; if (n === 1) throw new Error('the page /new-home gave no collection id'); return 'doc'; }, { waitMs: 1, log: (l) => lines.push(l), what: 'video spots' });
  assert.equal(got, 'doc'); assert.equal(n, 2); assert.match(lines[0], /^video spots: .*no collection id; tried again in 0 s/);
  let k = 0;
  await assert.rejects(oneMoreTry(async () => { k += 1; throw new Error('the signed-in view shows no page sections (not signed in, or a wrong address)'); }, { waitMs: 1 }), /no page sections/);
  assert.equal(k, 2, 'one more try, not a loop');
  let j = 0;
  await assert.rejects(oneMoreTry(async () => { j += 1; throw new Error('BUILD FAILED'); }, { waitMs: 1 }), /BUILD FAILED/);
  assert.equal(j, 1, 'any other error is not tried again');
});

test('the build side steps (fix-ladders, the fit\'s places, video spots) go through oneMoreTry', () => {
  const src = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(src, /oneMoreTry\(async \(\) => \{ try \{ return node\(\['squarespace\/fix-ladders\.mjs'/);
  assert.match(src, /after: await oneMoreTry\(readDoc, \{ what: 'the page after the fit', log \}\)/);
  assert.match(src, /docSpotItems\(await oneMoreTry\(readDoc, \{ what: 'video spots', log \}\)\)/);
});
