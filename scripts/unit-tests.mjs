// THE UNIT TESTS (npm test), with a record (owner 9 Dec 2026: "small changes -> unit tests only; ONE full test per batch
// of changes"). Runs node --test on test/*.test.js exactly as before, then writes data/full-test/unit-last.json
// { at, ok, fingerprint (the tool code), tests (the test files) }. A commit of tool code with the note
// "full test = next batch" passes only on that record (scripts/full-test.mjs commitRefusal, .githooks/commit-msg).
//   npm test        (= node scripts/unit-tests.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { codeFingerprint, testsFingerprint, UNIT_LAST } from './full-test.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the fingerprints are taken BEFORE the run: a file changed while the tests run makes the record count for nothing
const fingerprint = codeFingerprint(ROOT); const tests = testsFingerprint(ROOT);
const r = spawnSync(process.execPath, ['--test', 'test/*.test.js', ...process.argv.slice(2)], { cwd: ROOT, stdio: 'inherit' });
const ok = r.status === 0;
const same = codeFingerprint(ROOT) === fingerprint && testsFingerprint(ROOT) === tests;
fs.mkdirSync(path.dirname(UNIT_LAST), { recursive: true });
fs.writeFileSync(UNIT_LAST, `${JSON.stringify({ at: new Date().toISOString(), ok: ok && same, fingerprint, tests, ...(same ? {} : { why: 'a file changed while the tests ran' }) }, null, 1)}\n`);
process.exitCode = r.status ?? 1;
