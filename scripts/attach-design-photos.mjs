// Attaches every photo of a client's free design (design/img/*) to the card, under the SAME name the pages use
// (img/hero.jpg -> attachment "hero.jpg"). The converter (server/design/from-free.js) and the builder find photos
// only among the card's attachments, by that name. Photos already attached under that name are skipped.
// PROTECTED (owner, 6 Dec 2026, work order 5 CHANGE step 1: "free design comes back"; it was archived by cleanup C1
// batch 2 for a few hours and brought back). Part of the free-design path: scripts/usage-map.mjs PROTECTED_ROOTS.
//   node scripts/attach-design-photos.mjs <clientId>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIENTS, newId } from '../server/util.js';

const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

/** Attaches the photos of `<dir>/design/img` to `<dir>/job.json` (copies in `<dir>/files`). Returns how many were added. */
export function attachDesignPhotos(dir, { now = new Date(), makeId = newId } = {}) {
  const imgDir = path.join(dir, 'design', 'img');
  const file = path.join(dir, 'job.json');
  const job = JSON.parse(fs.readFileSync(file, 'utf8'));
  job.attachments ??= [];
  const have = new Set(job.attachments.filter((a) => a.kind === 'file').map((a) => a.name.toLowerCase()));
  let added = 0;
  for (const name of fs.readdirSync(imgDir).sort()) {
    const type = TYPES[path.extname(name).toLowerCase()];
    if (!type || have.has(name.toLowerCase())) continue;
    const aid = makeId();
    const stored = `${aid}-${name}`;
    fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
    fs.copyFileSync(path.join(imgDir, name), path.join(dir, 'files', stored));
    const size = fs.statSync(path.join(dir, 'files', stored)).size;
    job.attachments.push({ id: aid, kind: 'file', name, type, size, stored, addedAt: now.toISOString() });
    if (!job.cover && name === 'hero.jpg') job.cover = { attachmentId: aid };
    added += 1;
  }
  job.updatedAt = now.toISOString();
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(job, null, 2));
  fs.renameSync(`${file}.tmp`, file);
  return { added, total: job.attachments.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const id = process.argv[2];
  if (!id) throw new Error('usage: attach-design-photos.mjs <clientId>');
  const r = attachDesignPhotos(path.join(CLIENTS, id));
  console.log(`${r.added} photo(s) attached; the card has ${r.total} attachments`);
}
