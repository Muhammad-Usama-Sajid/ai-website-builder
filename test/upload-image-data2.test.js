// ONE SYSTEM, part 1 (29 Nov 2026): a new picture into the site's library with retry and "editor for that one task".
// Plain code only: a fake site + media service answer with the recorded answers (test/fixtures/pages-data/
// upload-answers.json); no browser, no site, no card is written.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { uploadImageSafe, jobOf, itemOf } from '../squarespace/upload-image-data2.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const A = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'pages-data', 'upload-answers.json'), 'utf8'));
const SITE = 'https://spruce-orbit-n9d2.squarespace.com';
const WEBSITE = '6b04762823343c0c4ed1c1a5';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upload2-'));
const PNG = path.join(dir, 'logo.png');
fs.writeFileSync(PNG, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));

/** The fake: each address answers from its own list (the last answer repeats); every call is kept. */
function fake(plan = {}) {
  const srv = { calls: [], n: {} };
  const ans = (status, data) => ({ status, text: typeof data === 'string' ? data : JSON.stringify(data), crumb: true });
  const routes = {
    context: [[200, { website: { id: WEBSITE, imageMetadataProcessingEnabled: false } }]],
    token: [[200, A.token]], authorize: [[200, '']], upload: [[202, A.upload]],
    job: [[200, A.jobActive], [200, A.jobDone]], saveMedia: [[200, A.assetReference]], transient: [[200, A.assetReference]],
    read: [[200, A.contentItem]], ...plan,
  };
  const pick = (k) => { const list = routes[k]; srv.n[k] = (srv.n[k] ?? 0) + 1; return list[Math.min(srv.n[k] - 1, list.length - 1)]; };
  const key = (q) => {
    if (q.url === '/api/context/website') return 'context';
    if (q.url === '/api/media/auth/v1/library/authorization') return 'token';
    if (q.url.endsWith('/user/authorize')) return 'authorize';
    if (q.url.endsWith('/uploads/image')) return 'upload';
    if (q.url.includes('/jobs/image/status')) return 'job';
    if (q.url === '/api/commondata/SaveMedia/asset-reference') return 'saveMedia';
    if (q.url === '/api/uploads/images/asset-reference') return 'transient';
    if (q.url.startsWith('/api/content-items/')) return 'read';
    return null;
  };
  srv.tab = { evaluate: async (_fn, q) => { srv.calls.push(q); const k = key(q); if (!k) return ans(404, 'unknown'); const [s, d] = pick(k); return ans(s, d); } };
  srv.count = (k) => srv.n[k] ?? 0;
  return srv;
}
const base = (extra = {}) => { const said = []; let locks = 0; return { said, locks: () => locks, o: { collectionId: '6b047650d6e02652fc427e87', lock: (f) => { locks++; return f(); }, sleep: async () => {}, wait: () => 0, log: (m) => said.push(m), clientId: null, pollMs: 0, ...extra } }; };

test('upload: the proven calls in order, one upload, one library item, read back', async () => {
  const srv = fake(); const b = base();
  const r = await uploadImageSafe(SITE, PNG, { ...b.o, tab: srv.tab });
  assert.deepEqual([r.ok, r.via, r.imageId, r.uploads, r.tries], [true, 'page data', '6b069c9d4231941fd3b16fe8', 1, 1]);
  assert.equal(r.assetUrl, A.contentItem.assetUrl);
  assert.equal(b.locks(), 1, 'the writes run inside the save queue');
  const [ctx, tok, au, up, j1, j2, ref, back] = srv.calls;
  assert.deepEqual([ctx.url, tok.url], ['/api/context/website', '/api/media/auth/v1/library/authorization']);
  assert.deepEqual([au.method, au.raw, au.contentType], ['POST', 'tok-abc', 'text/plain']);
  assert.deepEqual(up.headers, { 'X-Library-Id': WEBSITE, 'X-Sqsp-Source': 'web upload', 'X-Sqsp-Retainmetadata': 'false' });
  assert.deepEqual([up.file.field, up.file.name, up.file.type, Buffer.from(up.file.b64, 'base64').equals(fs.readFileSync(PNG))], ['image', 'logo.png', 'image/png', true]);
  assert.equal(j1.credentials, 'omit', 'the job status is asked WITHOUT credentials (proven 26 Nov)');
  assert.match(j2.url, /job-list=76504b46/);
  assert.deepEqual(ref.form, { assetId: A.jobDone[0].assetId, libraryId: WEBSITE, recordType: 2, collectionId: '6b047650d6e02652fc427e87' });
  assert.equal(back.url, '/api/content-items/6b069c9d4231941fd3b16fe8');
  assert.equal(jobOf(A.jobDone).isSuccess, true);
  assert.equal(itemOf({ data: { media: [{ id: 'x' }] } }).id, 'x');
});

test('upload: a retry goes on where the last try stopped (never a second upload, never a second item)', async () => {
  // the job is still running after the polls of try 1: try 2 polls the SAME job
  const srv = fake({ job: [[200, A.jobActive], [200, A.jobActive], [200, A.jobDone]] }); const b = base({ maxPolls: 2 });
  const r = await uploadImageSafe(SITE, PNG, { ...b.o, tab: srv.tab });
  assert.deepEqual([r.ok, r.tries, r.uploads, srv.count('upload'), srv.count('saveMedia')], [true, 2, 1, 1, 1]);
  assert.match(b.said.join('\n'), /the upload job 76504b46\S* already exists: it is checked again \(no second upload\)/);
  // the read-back fails once: try 2 only reads it back
  const srv2 = fake({ read: [[500, 'oops'], [200, A.contentItem]] }); const b2 = base();
  const r2 = await uploadImageSafe(SITE, PNG, { ...b2.o, tab: srv2.tab });
  assert.deepEqual([r2.ok, r2.tries, srv2.count('upload'), srv2.count('saveMedia'), srv2.count('read')], [true, 2, 1, 1, 2]);
  // a FAILED job: the next try uploads the file again (the failed job made nothing)
  const srv3 = fake({ job: [[200, [{ ...A.jobDone[0], isSuccess: false, assetId: null }]], [200, A.jobDone]] }); const b3 = base();
  const r3 = await uploadImageSafe(SITE, PNG, { ...b3.o, tab: srv3.tab });
  assert.deepEqual([r3.ok, r3.uploads], [true, 2]);
  // a refused SaveMedia: the transient address is asked once, in the same try
  const srv4 = fake({ saveMedia: [[500, 'no']] }); const b4 = base();
  const r4 = await uploadImageSafe(SITE, PNG, { ...b4.o, tab: srv4.tab });
  assert.deepEqual([r4.ok, r4.via, srv4.count('saveMedia'), srv4.count('transient'), r4.tries], [true, 'page data', 1, 1, 1]);
});

test('upload: an answer without an item id is not sent again; the editor does THAT ONE upload', async () => {
  const srv = fake({ saveMedia: [[200, { media: [] }]] }); const b = base();
  const asked = [];
  const r = await uploadImageSafe(SITE, PNG, { ...b.o, tab: srv.tab, editor: async (t) => { asked.push(t.name); return { imageId: 'ed1' }; } });
  assert.deepEqual([r.ok, r.via, r.imageId, srv.count('saveMedia'), srv.count('transient'), srv.count('upload')], [true, 'editor', 'ed1', 1, 0, 1]);
  assert.deepEqual(asked, ['logo.png']);
  assert.match(r.editorLine, /^EDITOR FOR ONE TASK: library of spruce-orbit-n9d2\.squarespace\.com, upload logo\.png: the page data failed after 3 tries \(the library answered \/api\/commondata\/SaveMedia\/asset-reference with HTTP 200 but no item id/);
  // no editor given: the caller is told, with what was reached (so a later run can go on with --job)
  // CHANGED W3b G4 (3 Dec 2026): a 403 of the library token is a lost sign-in: it used to be tried 3 times; now it STOPS
  // after the first try (stop-tell.mjs; under node --test the hold goes to a temp folder, never the real one)
  const srv2 = fake({ token: [[403, '<h1>Forbidden</h1>']] });
  await assert.rejects(uploadImageSafe(SITE, PNG, { ...base().o, tab: srv2.tab }), (e) => e.name === 'SignInStop' && /no library token \(HTTP 403: Forbidden\)/.test(e.message));
  assert.equal(srv2.count('token'), 1);
  // a job from an earlier run (--job): no upload at all
  const srv3 = fake({ job: [[200, A.jobDone]] });
  const r3 = await uploadImageSafe(SITE, PNG, { ...base().o, tab: srv3.tab, jobId: A.upload.jobId });
  assert.deepEqual([r3.ok, r3.uploads, srv3.count('upload'), srv3.count('token')], [true, 0, 0, 0]);
});

test('upload: file checks and dry run send nothing', async () => {
  const txt = path.join(dir, 'notes.txt'); fs.writeFileSync(txt, 'x');
  await assert.rejects(uploadImageSafe(SITE, txt, base().o), /not a picture file/);
  await assert.rejects(uploadImageSafe('http://x.com/page', PNG, base().o), /not a site address/);
  const srv = fake();
  const r = await uploadImageSafe(SITE, PNG, { ...base().o, tab: srv.tab, dry: true });
  assert.deepEqual([r.ok, r.dry, srv.calls.length], [true, true, 0]);
});
