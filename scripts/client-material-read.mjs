// CLIENT MATERIAL FIRST (owner, 5 Dec 2026, every new site; knowledge/archive/owner-rules/feedback-client-material-first.md).
// After Claude has read ALL the client material of a card (card text, every comment, file, link, mockup, example
// site) and listed it in data/clients/<id>/design/client-input-<date>.md, this marks it read: design.materialReadAt.
// Until then a design step on the board is refused with "read the client material first".
//   node scripts/client-material-read.mjs <id>          show what is unread, then mark it read
//   node scripts/client-material-read.mjs <id> --show   only show what is unread
// It refuses when there is no design/client-input-*.md list (reading without writing the list does not count).
// Writes through the card file (the board server takes it in within 2 seconds).
import fs from 'node:fs';
import path from 'node:path';
import { CLIENTS, readJson, writeJson } from '../server/util.js';
import { unreadClientMaterial } from '../server/latest-method.js';

/** The client-input lists of a card's design folder (newest name last). */
export function inputLists(dir) {
  const d = path.join(dir, 'design');
  return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /^client-input-.*\.md$/.test(f)).sort() : [];
}

/** Mark the card's client material read. Returns { unread, list } or throws when the list is missing. */
export function markRead(job, dir, { now = new Date() } = {}) {
  const lists = inputLists(dir);
  if (!lists.length) throw new Error(`no design/client-input-<date>.md in ${dir}: read ALL client material and list it there first`);
  const unread = unreadClientMaterial(job);
  job.design = { ...(job.design ?? {}), materialReadAt: now.toISOString(), materialList: `design/${lists.at(-1)}` };
  return { unread, list: lists.at(-1) };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'client-material-read.mjs') {
  const [id, flag] = process.argv.slice(2);
  if (!id) { console.error('usage: node scripts/client-material-read.mjs <id> [--show]'); process.exit(2); }
  const dir = path.join(CLIENTS, id);
  const file = path.join(dir, 'job.json');
  const job = readJson(file);
  if (!job?.id) { console.error(`no card ${id}`); process.exit(2); }
  const left = unreadClientMaterial(job);
  console.log(`${left.length} unread:`);
  for (const c of left) console.log(`- ${c.at} ${String(c.text).split('\n')[0].slice(0, 160)}`);
  if (flag === '--show') process.exit(0);
  try {
    const r = markRead(job, dir);
    writeJson(file, job);
    console.log(`marked read at ${job.design.materialReadAt} (list: design/${r.list})`);
  } catch (e) { console.error(`REFUSED: ${e.message}`); process.exit(3); }
}
