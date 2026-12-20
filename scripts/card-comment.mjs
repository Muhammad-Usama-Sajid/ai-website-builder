// Adds a comment to a card at once; the board shows it within 2 seconds (owner, 28 Nov 2026: the board is updated in
// real time). For build chains and scripts.
//   node scripts/card-comment.mjs <clientId> "text" [--list building|review|done|new] [--new]
// OWNER DECISIONS (owner, 8 Dec 2026, order f: "never asks again about a decided point"): a "QUESTION ..." on a point
// the client's decisions or knowledge/OWNER-PERMISSIONS.md already settle is refused (squarespace/owner-decisions.mjs);
// --new = the chat says the point is new (another page or kind) and says why in the question.
import fs from 'node:fs';
import path from 'node:path';
import { CLIENTS, newId } from '../server/util.js';

const argv = process.argv.slice(2);
const isNew = argv.includes('--new');
const [id, text, flag, list] = argv.filter((a) => a !== '--new');
if (!id || !text) throw new Error('usage: card-comment.mjs <clientId> "text" [--list <listId>] [--new]');
if (/^\s*QUESTION\b/i.test(text) && !isNew) {
  const { checkQuestion, decidedText } = await import('../squarespace/owner-decisions.mjs');
  const r = checkQuestion(path.join(CLIENTS, id), text);
  if (r.decided) { console.log(`NOT POSTED: ${decidedText(r, path.join(CLIENTS, id))}`); process.exit(2); }
}
// A QUIET BOARD (owner, 8 Dec 2026): a routine tool line goes to the client's activity log, not the card
// (14 Dec 2026: a reply to his latest board comment always reaches the card, whatever its words.)
const { postOnBoard, logInstead } = await import('../squarespace/board-quiet.mjs');
const file = path.join(CLIENTS, id, 'job.json');
const job = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!postOnBoard(text, job.comments) && !(flag === '--list' && list)) { logInstead(CLIENTS, id, text); console.log(`not on the board (routine): logged in data/clients/${id}/activity.log`); process.exit(0); }
const at = new Date().toISOString();
job.comments = [...(job.comments ?? []), { id: newId(), at, text }];
if (flag === '--list' && list) job.listId = list;
job.updatedAt = at;
fs.writeFileSync(`${file}.tmp`, JSON.stringify(job, null, 2));
fs.renameSync(`${file}.tmp`, file);
console.log(`comment added to ${job.brief?.businessName ?? id}`);
