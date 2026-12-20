// THE CARD'S COMMENT LIMIT (owner, 11 Dec 2026: "message limit reaches, I can't post new comments, and there are very
// raw comments not needed"; CHECK-BACKLOG "BOARD COMMENT LIMIT"). The board refused a new comment at 300 per card, but
// the tool's scripts write their routine lines straight into the card, so only the OWNER was ever refused (Wellness: 521
// comments, 496 of them the tool's). Now:
//  - the owner's own comment is NEVER refused; a full card first moves its old routine tool lines to the archive;
//  - old routine lines are MOVED, never deleted: data/clients/<id>/comments-archive.jsonl (one comment per line);
//  - KEPT on the card: every owner comment, the client's Trello words, questions / answers / stops / approvals / OK
//    lines, and the newest lines.
//   node server/comment-archive.js <cardId> [--dry]     tidy a card now (dry: only counts)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeJson, DATA } from './util.js';

export const COMMENT_LIMIT = 300;
const KEEP_WORDS = /QUESTION|ANSWER|READY FOR YOUR APPROVAL|\bSTOP|\bOK [A-Z]|WAITING FOR YOU|\bQ-[A-Z0-9]/;

/** Does a comment stay on the card whatever its age? (pure) */
export const keepOnCard = (c) => c?.by === 'owner' || /^Trello\b/.test(String(c?.text ?? '')) || KEEP_WORDS.test(String(c?.text ?? ''));

/** Which comments move to the archive (pure): every old line that is not kept, the newest `recent` always stay.
 *  -> { keep, moved } (both in their order). */
export function archivePlan(comments, { recent = 30 } = {}) {
  const list = comments ?? []; const cut = Math.max(0, list.length - recent);
  const keep = []; const moved = [];
  list.forEach((c, i) => (i < cut && !keepOnCard(c) ? moved : keep).push(c));
  return { keep, moved };
}

/** Moves a card's old routine lines to its archive file (appends) and leaves one short note. -> number moved. */
export function archiveComments(job, { dir, recent = 30, now = new Date(), dry = false } = {}) {
  const { keep, moved } = archivePlan(job.comments, { recent });
  if (!moved.length || dry) return moved.length;
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, 'comments-archive.jsonl'), `${moved.map((c) => JSON.stringify({ ...c, archivedAt: now.toISOString() })).join('\n')}\n`);
  job.comments = [...keep, { id: `arch-${now.getTime()}`, at: now.toISOString(), text: `${moved.length} old tool comments moved to the archive (data/clients/${job.id}/comments-archive.jsonl): kept are your comments, the client's Trello words, questions, stops, approvals and the newest lines.`, auto: true }];
  return moved.length;
}

/** May this comment be added? The owner always; a full card first archives (pure apart from archiveComments). */
export function roomForComment(job, { byOwner = false, dir, limit = COMMENT_LIMIT, now } = {}) {
  if (job.comments.length < limit) return true;
  archiveComments(job, { dir, now });
  return byOwner || job.comments.length < limit;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [id] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const dry = process.argv.includes('--dry');
  if (!id) { console.log('Usage: node server/comment-archive.js <cardId> [--dry]'); process.exit(2); }
  const dir = path.join(DATA, 'clients', id); const file = path.join(dir, 'job.json');
  const job = JSON.parse(fs.readFileSync(file, 'utf8'));
  const before = job.comments?.length ?? 0;
  if (!dry) fs.copyFileSync(file, path.join(dir, `job.before-comment-archive-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
  const n = archiveComments(job, { dir, dry });
  if (!dry && n) { job.updatedAt = new Date().toISOString(); writeJson(file, job); }
  console.log(`${dry ? 'DRY: would move' : 'moved'} ${n} of ${before} comments to the archive; ${before - n + (n && !dry ? 1 : 0)} on the card`);
}
