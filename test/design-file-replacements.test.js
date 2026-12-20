// design-file.mjs: a design photo the OWNER'S RULE replaces on the built site (her own portrait -> the modest
// placeholder, archive/owner-rules/feedback-no-women-photos.md) is shown replaced in the design the checks open (2 Dec 2026,
// Wellness About: the gate's PHOTO COLOUR compared the forbidden portrait with the placeholder - an item no build could
// pass). design/photo-replacements.json is per page; other pages and other photos stay as they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { designFileFor, designHtml } from '../squarespace/design-file.mjs';

const id = `zz-test-design-file-rep-${process.pid}`;
const C = path.join(DATA, 'clients', id);

test('a replaced photo shows the replacement on its page only', async (t) => {
  fs.mkdirSync(path.join(C, 'design', 'img'), { recursive: true }); fs.mkdirSync(path.join(C, 'files'), { recursive: true });
  t.after(() => fs.rmSync(C, { recursive: true, force: true })); // the test's own folder only
  fs.writeFileSync(path.join(C, 'design', 'img', 'her.jpg'), Buffer.from([0xff, 0xd8, 0x01, 0xff, 0xd9]));
  fs.writeFileSync(path.join(C, 'design', 'img', 'sea.jpg'), Buffer.from([0xff, 0xd8, 0x02, 0xff, 0xd9]));
  fs.writeFileSync(path.join(C, 'files', 'modest.jpg'), Buffer.from([0xff, 0xd8, 0x09, 0x09, 0xff, 0xd9]));
  const html = '<html><head></head><body><img src="img/her.jpg"><img src="img/sea.jpg"></body></html>';
  fs.writeFileSync(path.join(C, 'design', 'free-design-about.html'), html);
  fs.writeFileSync(path.join(C, 'design', 'free-design-home.html'), html);
  fs.writeFileSync(path.join(C, 'design', 'photo-replacements.json'), JSON.stringify({ about: { 'img/her.jpg': { file: 'files/modest.jpg', reason: 'owner rule' } } }));
  const modest = `data:image/jpeg;base64,${fs.readFileSync(path.join(C, 'files', 'modest.jpg')).toString('base64')}`;

  const about = await designHtml(id, 'about');
  assert.ok(about.includes(modest), 'the replaced photo shows the placeholder (old code: the original her.jpg)');
  assert.match(about, /src="img\/sea.jpg"/, 'another photo stays as it is');
  const f = await designFileFor(id, 'about');
  assert.ok(fs.readFileSync(f, 'utf8').includes(modest), 'the file the checks open has it too');
  assert.ok(!(await designHtml(id, 'home')).includes(modest), 'another page is not changed');
});
