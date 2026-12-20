// W5 (4 Dec 2026): the owner approved the zz-test-home design (D7: approving a design approves its code parts; the
// approved-design snapshot holds them). The build's save was still refused ("CODE RULE coded part") because the save
// step found the client only from a build.json / job.json naming the site, and the practice client has none. The
// build job names its own client (job.client): saveDocument now takes it (clientId) and the check uses that client's
// approved parts. A part that is NOT in the snapshot stays refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { saveDocument } from '../squarespace/page-data-blocks.mjs';
import { DATA_DIR, storeSnapshot } from '../squarespace/approvals.mjs';

const blk = (id, def, value) => ({ content: { value: { id, definitionName: `website.components.${def}`, value } }, layout: { desktop: { start: { x: 0, y: 0 }, end: { x: 4, y: 2 } }, mobile: {} } });
const page = (extra = []) => ({ regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: [blk('t1', 'html', { engine: 'wysiwyg', html: '<p style="white-space:pre-wrap;">Hello</p>' }), ...extra] } }] }] });
const fakeTab = (docText) => { const puts = []; return { puts, url: () => 'https://zz-no-build-json.squarespace.com/robots.txt', evaluate: async (_f, { body }) => { if (body != null) { puts.push(body); return { status: 200, text: '' }; } return { status: 200, text: docText, crumb: true }; } }; };

const CODE = '<h2 class="zz-grad">Made by hand, <span>to the millimetre.</span></h2>\n<style>\n.zz-grad span { background: linear-gradient(90deg, #8a5a2b, #c08a4a); -webkit-background-clip: text; background-clip: text; color: transparent; }\n</style>\n';

test('save: the job\'s own client gives its approved-design code part; without it (old way) the part is refused', async (t) => {
  const id = `zz-test-client-${process.pid}-${Date.now()}`;
  const dir = path.join(DATA_DIR, 'clients', id);
  const clean = () => fs.rmSync(dir, { recursive: true, force: true });
  t.after(clean); process.once('exit', clean); // never left in data/clients, also when an assertion fails
  fs.mkdirSync(path.join(dir, 'design', 'look', 'code'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'design', 'look', 'code', 'zz-grad.html'), CODE);
  storeSnapshot(id);
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TEMP ?? process.env.TMP ?? '/tmp'), 'save-client-'));
  const trySave = async (html, clientId) => {
    const tab = fakeTab(JSON.stringify(page()));
    let error = null;
    try { await saveDocument(tab, 'c1', { change: (doc) => { doc.regions[0].sections[0].fluidEngineContext.gridContents.push(blk('k1', 'code', { html })); return { changed: 1 }; }, check: () => null, backupDir: path.join(tmp, 'b'), log: () => {}, withSaveLock: (f) => f(), ...(clientId ? { clientId } : {}) }); } catch (e) { error = String(e.message); }
    return { error, puts: tab.puts.length };
  };
  const old = await trySave(CODE, null);
  assert.match(old.error ?? '', /CODE RULE coded part/, 'old way: no client found from the site, the approved part is refused');
  assert.equal(old.puts, 0);
  const now = await trySave(CODE, id);
  assert.equal(now.error, null); assert.equal(now.puts, 1, 'with the job\'s client: saved');
  const other = await trySave('<div class="zz-x">NEW</div><style>.zz-x{border-radius:99px}</style>', id);
  assert.match(other.error ?? '', /CODE RULE coded part/, 'a part not in the snapshot stays refused'); assert.equal(other.puts, 0);
  const q = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(q, /clientId: job\.client \?\? null/, 'the save queue passes the job\'s client');
});
