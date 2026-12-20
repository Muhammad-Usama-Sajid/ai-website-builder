// Close a finished job on BOTH boards in one step (owner, 28-29 Nov 2026: Trello + our board always up to date;
// repeated steps become tool commands, feedback-tool-commands-over-ai.md).
//   node scripts/close-card.mjs <clientId> <trello list> <comment file> "<our board comment>"
// Posts the comment file's text on the linked Trello card (as icynexis), moves it to <trello list>, moves our card to
// Done with the board comment, and tells the Trello sync this is already pushed (no second, shorter comment).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { comment, moveToList } from './trello.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [id, list, commentFile, boardText] = process.argv.slice(2);
if (!id || !list || !commentFile || !boardText) {
  throw new Error('usage: close-card.mjs <clientId> <trello list> <comment file> "<our board comment>"');
}
const jobFile = path.join(ROOT, 'data', 'clients', id, 'job.json');
const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
const card = job.trello?.shortLink;
if (!card) throw new Error(`card ${id} has no Trello link (job.trello)`);
const text = fs.readFileSync(commentFile, 'utf8').trim();

await comment(card, text);
const moved = await moveToList(card, list);
console.log(`Trello ${card}: comment posted; ${moved.moved ? 'moved to' : 'already in'} "${moved.list}"`);

execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'card-comment.mjs'), id, boardText, '--list', 'done'],
  { stdio: 'inherit', cwd: ROOT });

const stateFile = path.join(ROOT, 'data', 'trello-sync', 'state.json');
const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const st = state.cards?.[job.trello.cardId];
if (st) {
  st.localList = 'done';
  st.revision = false;
  fs.writeFileSync(`${stateFile}.tmp`, JSON.stringify(state, null, 2));
  fs.renameSync(`${stateFile}.tmp`, stateFile);
  console.log('sync state: already pushed (no second comment)');
}
