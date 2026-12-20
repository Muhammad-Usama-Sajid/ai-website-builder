// Owner 8 Dec 2026 (every site): every client photo not used is logged (page, section, reason); the partner's delivery
// message always lists them with a note that the client can add them; the delivery refuses without the log or when
// a logged photo is missing from the message. Plus the "no nudity / too much skin" photo rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addSkip, noSkips, readSkips, skipsParagraph, missingSkips } from '../scripts/photo-skips.mjs';
import { deliveryMessage } from '../scripts/delivery-message.mjs';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const TPL = () => 'Hi! Your site {{business}} is ready: {{siteUrl}}\n\nThis is the first draft. We want your 100% satisfaction.';

test('the photo log: add, replace, none; the message lists every skipped photo with the note', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'skips-')), 'photos-skipped.json');
  assert.equal(readSkips('x', { file }), null, 'no log yet');
  noSkips('x', { file }); assert.deepEqual(readSkips('x', { file }), [], '"none" = a log with no photo');
  addSkip('x', { photo: 'C:/in/IMG_0412.jpg', page: 'about', section: 'hero', reason: 'a woman in the photo' }, { file });
  addSkip('x', { photo: 'beach.jpg', page: 'home', section: 's3 gallery', reason: 'too much skin' }, { file });
  addSkip('x', { photo: 'IMG_0412.jpg', page: 'about', section: 'story', reason: 'a woman in the photo' }, { file });
  const list = readSkips('x', { file });
  assert.equal(list.length, 2, 'the same photo once'); assert.equal(list[0].section, 'story');
  assert.throws(() => addSkip('x', { photo: 'a.jpg', page: 'home', section: 's1' }, { file }), /the reason is missing/);
  const msg = deliveryMessage({ business: 'Acme', site: 'https://acme.squarespace.com', todo: 'Please send the logo.', photos: skipsParagraph(list), read: TPL });
  assert.match(msg, /Client photos not used on the site:\n- IMG_0412\.jpg \(about, story\): a woman in the photo\n- beach\.jpg \(home, s3 gallery\): too much skin/);
  assert.match(msg, /The client can add any of these photos/);
  assert.ok(msg.indexOf('Please send the logo.') < msg.indexOf('Client photos') && msg.indexOf('Client photos') < msg.indexOf('This is the first draft'), 'with the to-dos, before "first draft"');
  assert.deepEqual(missingSkips(msg, list), []);
  assert.deepEqual(missingSkips(deliveryMessage({ business: 'Acme', site: 'x', read: TPL }), list).map((x) => x.photo), ['IMG_0412.jpg', 'beach.jpg'], 'a message without them fails the check');
  assert.equal(skipsParagraph([]), '', 'no skipped photo: no paragraph');
});

test('deliver-site refuses without the log and with a photo left out; the rule texts carry the nudity rule', () => {
  const d = read('scripts/deliver-site.mjs');
  assert.match(d, /const skips = readSkips\(jobId\);\nif \(skips == null\) \{/);
  assert.ok(d.indexOf('if (skips == null)') < d.indexOf("run('squarespace/site-password.js'"), 'refused before the password / videos');
  assert.match(d, /photos: skipsParagraph\(skips\)/);
  assert.match(d, /const lost = missingSkips\(message, skips\);\nif \(lost\.length\) \{ console\.log\(`NOT SENT/);
  assert.match(read('CLAUDE.md'), /No nudity or too much skin\./);
  assert.match(read('knowledge/DESIGN-GUIDE.md'), /No nudity and no photo with too much skin/);
  assert.match(read('knowledge/jobs/delivery.md'), /photo-skips\.mjs list/);
  assert.match(read('knowledge/jobs/build.md'), /photo-skips\.mjs add/);
});
