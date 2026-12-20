// THE OWNER'S WORDS IN THE TOOL CHAT COUNT AS HIS CARD COMMENT (owner, tool chat, 19 Dec 2026: "if I tell you here, I
// do not need to say it on the card, because both sides are my comments"). Only the TOOL CHAT runs this, and only with
// the owner's own words of that chat; a worker session never does (it may not write the owner's comments).
//   node scripts/owner-said.mjs <clientId> "OK <KIND> <what>" --words "<his words in the chat>" [--days N]
// Adds ONE comment to the card as the owner's (by: 'owner', from: 'chat', with his words), so every check that reads
// his "OK ..." comments (squarespace/approvals.mjs boardComment) reads it. --days N (at most 7): an OK PUBLISH he gave
// for LATER (19 Dec: "do all this, then publish both websites") stays valid N days instead of 24 hours
// (squarespace/hard-rules.mjs recentOk reads validUntil).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { okComments } from '../squarespace/approvals.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MAX_DAYS = 7;

/** The comment to add (pure). -> { comment } or { error } */
export function ownerSaidComment({ ok, words, days = 0, now = new Date(), id }) {
  const oks = okComments(ok);
  if (!oks.length) return { error: 'the text must start with "OK <KIND> <what>" (squarespace/approvals.mjs OK_KINDS)' };
  if (!String(words ?? '').trim()) return { error: '--words "<his words in the chat>" is needed (the proof of his OK)' };
  const d = Number(days) || 0;
  if (d < 0 || d > MAX_DAYS) return { error: `--days must be 0..${MAX_DAYS}` };
  const at = now.toISOString();
  const comment = { id, at, text: String(ok).trim(), by: 'owner', from: 'chat', said: String(words).trim() };
  if (d) comment.validUntil = new Date(now.getTime() + d * 86400e3).toISOString();
  return { comment };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'owner-said.mjs') {
  const a = process.argv.slice(2); const opt = (n, dflt = null) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : dflt; };
  const [clientId, ok] = a;
  if (!clientId || !ok) { console.log('usage: node scripts/owner-said.mjs <clientId> "OK <KIND> <what>" --words "<his words>" [--days N]'); process.exit(2); }
  const { newId } = await import('../server/util.js');
  const r = ownerSaidComment({ ok, words: opt('--words'), days: opt('--days', 0), id: newId() });
  if (r.error) { console.log(`NOT ADDED: ${r.error}`); process.exit(1); }
  const file = path.join(ROOT, 'data', 'clients', clientId, 'job.json');
  const job = JSON.parse(fs.readFileSync(file, 'utf8'));
  job.comments = [...(job.comments ?? []), r.comment]; job.updatedAt = r.comment.at;
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(job, null, 2)); fs.renameSync(`${file}.tmp`, file);
  console.log(`added to ${job.brief?.businessName ?? clientId}: "${r.comment.text}" (owner, said in the tool chat${r.comment.validUntil ? `; valid until ${r.comment.validUntil.slice(0, 16)} UTC` : ''})`);
}
