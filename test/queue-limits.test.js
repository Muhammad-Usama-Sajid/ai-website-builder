// quick-queue.sh TIME LIMITS AND THE EDITOR CHECK (owner, 4 Dec 2026, after the W5a quick full test hung twice):
// "Every step of the save queue gets a time limit. Past it: stop, write one clear comment on the card (what step,
// which page, how long), never wait forever." The cause of the hang: the queue counted every browser target with
// "<site>/config" in its address as an open editor, and a SERVICE WORKER the editor leaves behind kept it waiting.
// These tests run the real queue script against a fake browser list and a fake save script (no site is touched).
// They fail on the old queue: it waited forever behind the service worker and had no limit on any step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { editorTabOpen, limitComment, QUEUE_LIMITS, jobInfo } from '../squarespace/queue-steps.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://zz-queue-test.invalid';
const HOST = 'zz-queue-test.invalid';
const SW = { type: 'service_worker', id: 'SW1', url: `https://${HOST}/config/metrics/_/service_worker/6c10/sw.js?path=%2Fconfig%2Fmetrics` };
const TAB = { type: 'page', id: 'P1', url: `https://${HOST}/config/pages` };

test('the editor check counts only real editor TABS of the site (a service worker or a frame is no editor)', () => {
  assert.equal(editorTabOpen([SW], HOST), false, '4 Dec 2026: the service worker made the queue wait forever');
  assert.equal(editorTabOpen([{ type: 'iframe', id: 'F', url: `https://${HOST}/config/x` }], HOST), false);
  assert.equal(editorTabOpen([TAB], HOST), true);
  assert.equal(editorTabOpen([{ type: 'page', id: 'O', url: 'https://other.squarespace.com/config/pages' }], HOST), false);
  assert.equal(editorTabOpen([{ type: 'page', id: 'L', url: `https://${HOST}/about` }], HOST), false, 'the live page is no editor');
});

test('the queue has the same limits as queue-steps.mjs, and a clear comment names step, page and time', () => {
  const sh = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick-queue.sh'), 'utf8');
  for (const [k, v] of Object.entries(QUEUE_LIMITS)) assert.match(sh, new RegExp(`QUEUE_LIMIT_${k.toUpperCase()}:=${v}\\b`), `${k} ${v}s in the queue`);
  assert.doesNotMatch(sh, /curl -s "\$SQSP_SHARED_CDP\/json\/list" \| grep/, 'the old check (any target) is gone');
  assert.doesNotMatch(sh, /while editor_open; do sleep 5; done/, 'no wait without a limit');
  assert.match(sh, /\[ -n "\$NODE_TEST_CONTEXT" \] && \[ -n "\$QUICK_MJS" \] \|\| QUICK_MJS=squarespace\/quick\.mjs/, 'a fake save script only under node --test: a real run always saves with quick.mjs');
  const c = limitComment({ step: 'save', page: 'zz-full-test', seconds: 905, site: SITE });
  assert.match(c, /^SAVE QUEUE STOPPED \(time limit\): step "save \(quick\.mjs[^"]*\)" of page "zz-full-test" \(site zz-queue-test\.invalid\) ran 15 min 5 s; its limit is 15 min\./);
  assert.match(limitComment({ step: 'editorWait', page: 'p', seconds: 30, site: SITE, limit: 30 }), /ran 30 s.*An editor tab of the site stayed open/);
});

// ---- the real queue script, a fake browser list, a fake save script
function fakeBrowser(targets) {
  const server = http.createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(req.url.startsWith('/json/list') ? targets : {})); });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}
function setup(saveScript) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'queue-limits-'));
  const job = path.join(dir, 'zz-queue-test-job.json');
  fs.writeFileSync(job, JSON.stringify({ page: 'zz-queue-test', client: 'tcard', changes: { sections: [] } }));
  const quick = path.join(dir, 'fake-quick.mjs');
  fs.writeFileSync(quick, saveScript);
  fs.mkdirSync(path.join(dir, 'data', 'clients', 'tcard'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'clients', 'tcard', 'job.json'), JSON.stringify({ comments: [] }));
  return { dir, job, quick, comments: () => JSON.parse(fs.readFileSync(path.join(dir, 'data', 'clients', 'tcard', 'job.json'), 'utf8')).comments };
}
function queue({ cdp, job, quick, data, env = {} }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    execFile('sh', ['squarespace/quick-queue.sh', SITE, job], { cwd: ROOT, timeout: 120000, windowsHide: true, encoding: 'utf8',
      env: { ...process.env, SQSP_SHARED_CDP: cdp, QUICK_MJS: quick, QUEUE_COMMENT_DATA: data, MSYS_NO_PATHCONV: '1', ...env } },
    (err, stdout, stderr) => resolve({ code: err ? (err.code ?? 'killed') : 0, out: `${stdout}${stderr}`, secs: (Date.now() - t0) / 1000 }));
  });
}
const cleanPause = () => fs.rmSync(path.join(ROOT, 'data', 'builder', `editor-pause-${HOST}.txt`), { force: true });

test('the queue saves past a left-over service worker of the editor (the old queue waited forever)', async () => {
  const server = await fakeBrowser([SW]);
  const s = setup("console.log('[1s] page saved and read back');");
  try {
    const r = await queue({ cdp: `http://127.0.0.1:${server.address().port}`, job: s.job, quick: s.quick, data: path.join(s.dir, 'data'), env: { QUEUE_LIMIT_EDITORWAIT: '10' } });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /zz-queue-test-job: \[1s\] page saved and read back/);
    assert.match(r.out, /queue done/);
    assert.deepEqual(s.comments(), [], 'no limit was reached');
  } finally { server.close(); cleanPause(); fs.rmSync(s.dir, { recursive: true, force: true }); }
});

test('an editor tab that stays open: the queue stops at its wait limit with ONE card comment (never waits forever)', async () => {
  const server = await fakeBrowser([TAB]);
  const s = setup("console.log('[1s] page saved and read back');");
  try {
    const r = await queue({ cdp: `http://127.0.0.1:${server.address().port}`, job: s.job, quick: s.quick, data: path.join(s.dir, 'data'), env: { QUEUE_LIMIT_EDITORWAIT: '10' } });
    assert.notEqual(r.code, 0);
    assert.doesNotMatch(r.out, /page saved/, 'nothing is saved while an editor is open');
    const c = s.comments();
    assert.equal(c.length, 1, r.out);
    assert.match(c[0].text, /step "wait for the editor tabs of the site to close" of page "zz-queue-test" \(site zz-queue-test\.invalid\) ran 10 s/);
    assert.ok(r.secs < 90, `stopped in ${r.secs}s`);
  } finally { server.close(); cleanPause(); fs.rmSync(s.dir, { recursive: true, force: true }); }
});

test('a save that runs past its limit is stopped, with ONE card comment naming the step, the page and the time', async () => {
  const server = await fakeBrowser([]);
  const s = setup("setTimeout(() => console.log('page saved and read back'), 60000);");
  try {
    const r = await queue({ cdp: `http://127.0.0.1:${server.address().port}`, job: s.job, quick: s.quick, data: path.join(s.dir, 'data'), env: { QUEUE_LIMIT_SAVE: '4' } });
    assert.notEqual(r.code, 0);
    const c = s.comments();
    assert.equal(c.length, 1, r.out);
    assert.match(c[0].text, /SAVE QUEUE STOPPED \(time limit\): step "save \(quick\.mjs[^"]*\)" of page "zz-queue-test" \(site zz-queue-test\.invalid\) ran [4-9] s/);
    assert.ok(r.secs < 45, `stopped in ${r.secs}s, not after the save script's 60s`);
    assert.deepEqual(jobInfo(s.job), { page: 'zz-queue-test', client: 'tcard' });
  } finally { server.close(); cleanPause(); fs.rmSync(s.dir, { recursive: true, force: true }); }
});
