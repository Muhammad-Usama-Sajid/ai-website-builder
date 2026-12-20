// A REFUSED PAGE SAVE KEEPS ITS REASON (tool fix 15 Dec 2026, Northwind new-research-profile: two build saves were refused
// with HTTP 400 and the save log said only "the save was refused (HTTP 400) but the page changed"; Squarespace's answer
// was dropped in page-data-blocks.mjs, and quick-queue.sh cut the STOPPED line at 220 characters).
// Fails on the old code: the error had no answer text and no place, and the queue output lost the end of the line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { saveDocument, pageDiffWhere } from '../squarespace/page-data-blocks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const doc0 = () => ({ id: 'p', updatedOn: 1, regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: [] } }, { id: 's2', fluidEngineContext: { gridContents: [] } }] }] });
const ANSWER = '{"errors":{"layout":"Invalid block type at gridContents[7]"},"message":"Bad layout"}';

test('a refused save that changed the page names Squarespace\'s answer and what changed', async () => {
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'save400-'));
  let text = JSON.stringify(doc0());
  const tab = { evaluate: async (_fn, { body }) => {
    if (body == null) return { status: 200, text, crumb: true };
    if (body !== JSON.stringify(doc0()) && !body.includes('"restored"')) {
      // the refused PUT still moved the page (Squarespace stored a part of it)
      const d = doc0(); d.updatedOn = 2; d.regions[0].sections[1].fluidEngineContext.gridContents.push({ content: { value: { id: 'x' } } });
      text = JSON.stringify(d); return { status: 400, text: ANSWER };
    }
    text = body; return { status: 200, text: '{}' };
  } };
  await assert.rejects(saveDocument(tab, 'cid', {
    backupDir, withSaveLock: (f) => f(), log: () => {}, retryWaitMs: 0, sleep: async () => {},
    change: (d) => { d.regions[0].sections[0].fluidEngineContext.gridContents.push({ content: { value: { id: 'b1' } } }); return { changed: 1 }; },
    check: () => null,
  }), (e) => {
    assert.match(e.message, /the save was refused \(HTTP 400: \{"errors":\{"layout":"Invalid block type at gridContents\[7\]"\}/, 'the answer of Squarespace is kept');
    assert.match(e.message, /but the page changed \(fields updatedOn; blocks 0 -> 1; first changed section 2\)/, 'where the page changed');
    assert.match(e.message, /the page document from before was put back/);
    return true;
  });
  assert.deepEqual(JSON.parse(text), doc0(), 'the backup was put back');
});

test('pageDiffWhere: one short line, "same" for equal documents', () => {
  const a = JSON.stringify(doc0());
  assert.equal(pageDiffWhere(a, a), 'same');
  const b = doc0(); b.regions[0].sections.pop();
  assert.equal(pageDiffWhere(a, JSON.stringify(b)), 'sections 2 -> 1');
  assert.equal(pageDiffWhere('x', a), 'not JSON');
});

test('the save queue keeps a long STOPPED line and every refused try IN FULL (the old queue cut it at 220)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'queue400-'));
  const job = path.join(dir, 'zz-queue-test-job.json');
  fs.writeFileSync(job, JSON.stringify({ page: 'zz-queue-test', client: 'tcard', changes: { sections: [] } }));
  const quick = path.join(dir, 'fake-quick.mjs');
  const long = `STOPPED: the save was refused (HTTP 400: ${ANSWER}) but the page changed (blocks 0 -> 1); the page document from before was put back (HTTP 200; backup ${'D:/x/'.repeat(30)}b.json)`;
  fs.writeFileSync(quick, `console.log('  the save was refused (HTTP 400: ${ANSWER.replace(/'/g, "\\'")}), try 1 of 3; the page document is read again'); console.log(${JSON.stringify(long)}); process.exitCode = 1;`);
  fs.mkdirSync(path.join(dir, 'data', 'clients', 'tcard'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'clients', 'tcard', 'job.json'), JSON.stringify({ comments: [] }));
  try {
    const r = await new Promise((resolve) => execFile('sh', ['squarespace/quick-queue.sh', 'https://zz-queue-test.invalid', job], { cwd: ROOT, timeout: 120000, windowsHide: true, encoding: 'utf8',
      env: { ...process.env, SQSP_SHARED_CDP: 'http://127.0.0.1:9', QUICK_MJS: quick, QUEUE_COMMENT_DATA: path.join(dir, 'data'), MSYS_NO_PATHCONV: '1' } },
    (err, stdout, stderr) => resolve({ code: err ? (err.code ?? 1) : 0, out: `${stdout}${stderr}` })));
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /why: STOPPED: .*Invalid block type at gridContents\[7\].*b\.json\)/, r.out);
    assert.match(r.out, /why: +the save was refused \(HTTP 400: .*Bad layout.*try 1 of 3/, 'the refused try line is kept');
  } finally { fs.rmSync(path.join(ROOT, 'data', 'builder', 'editor-pause-zz-queue-test.invalid.txt'), { force: true }); fs.rmSync(dir, { recursive: true, force: true }); }
});
