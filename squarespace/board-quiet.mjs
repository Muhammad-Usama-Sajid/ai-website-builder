// A QUIET BOARD (owner, 8 Dec 2026: "I don't need these baseless messages on my board, only necessary ones and any
// question from you"; for the whole tool, every site, every chat). Every TOOL comment goes through boardWorthy():
// on the card only what he must see or answer: a question, a stop, a failure, a refusal, something that needs him,
// a delivery, his daily summary, a reply to his own comment, a tool fix he asked for. Everything else (EDITOR FOR ONE
// TASK, "Design of ... made", look rounds, progress) goes to the client's activity log data/clients/<id>/activity.log.
// His own board comments are never filtered (they are not written through here).
import fs from 'node:fs';
import path from 'node:path';

const WORTHY = [
  /^\s*QUESTION\b/i, /^\s*ANSWER\b/i, /^\s*STOP(PED)?\b/i, /\bSTOPPED\b/, /\bthe build stopped\b/i, /^\s*NOT BUILT\b/i, /^\s*REFUSED\b/i, /\bFAILED\b/, /^\s*NEEDS\b/i, /^\s*NOT DELIVERED\b/i,
  // 13 Dec 2026: the worker's "NEVER CIRCLE" rule writes "BLOCKED: ..." on the card; it went only to the activity log
  /^\s*BLOCKED\b/i,
  // 14 Dec 2026: the worker's stall "ALARM (automatic worker): open work but nothing running" went only to the log
  // (owner saw a stuck board and no reason; 13 Dec 17:01 and 21:54 on alexmorgan)
  /^\s*ALARM\b/,
  /^\s*DELIVERED\b/i, /^\s*DAILY SUMMARY\b/i, /^\s*Got your comment\b/i, /^\s*Tool fix committed\b/i, /^\s*FOR YOU\b/i,
  /\byour (board )?(OK|comment|answer|decision)\b/i,
  // 8 Dec 2026 (owner: "client comments, approvals and owner messages are never hidden"): EVERY approval word the tool
  // knows (OK SCRIPT / SWITCH / WAIVER / ACCEPT / BLOOM / ROUND ... were missing: an "OK SCRIPT" request went to the log),
  // anything that asks for or reports an approval, and every client / partner message relayed to the card
  /\bOK [A-Z]{3,}\b/, /\b(approv(e|ed|al|als)|needs? your|waits? for (you|your|the owner)|write here|please (write|answer|reply|check))\b/i,
  /\bTrello comment\b/i, /^\s*New (card|files?|links?)\b.*\bTrello\b/i, /\b(client|partner|customer)('s)? (comment|message|reply|answer|request|wrote|asked|sent|says|said)\b/i,
];
/** Who wrote a line that must reach the board whatever it says (never filtered). */
export const ALWAYS_FROM = new Set(['owner', 'board', 'client', 'partner', 'trello']);
/** Must the owner see this tool comment on the board? (pure) { from }: a client / partner / owner line always is. */
export const boardWorthy = (text, { from = null } = {}) => (from != null && ALWAYS_FROM.has(String(from).toLowerCase())) || WORTHY.some((rx) => rx.test(String(text ?? '')));
// 14 Dec 2026 (owner: "many errors on the board"): 10 replies to his own comments went only to the activity log
// because their words matched no rule ("Thank you, I am continuing...", "Here is the direct download link...",
// "I read: Please stop..."). A reply is now known by WHERE it stands, not by its words: when his latest board comment
// has no real reply yet (only the automatic "Got your comment" / "Started automatically" lines), the next tool line
// IS the reply and reaches the card. An owner comment older than 12 hours no longer opens the door.
const NOT_A_REPLY = /^\s*(Got your comment|Started automatically)\b/i;
const REPLY_WINDOW_MS = 12 * 3600e3;
const isOwnerComment = (c) => String(c?.by ?? c?.author ?? '').toLowerCase() === 'owner';
/** Is the card waiting for a reply to the owner's latest comment? Then the next tool line is that reply (pure). */
// 14 Dec 2026 (alexmorgan, "OK CSS embed corners"): the first reply ("Got your OK ... I am adding ...") reached the card,
// the RESULT ("the players now have round corners") went only to the activity log. A comment of his gets TWO replies on
// the card: the start and the result.
export const OWNER_REPLIES = 2;
export function awaitsOwnerReply(comments = [], now = Date.now()) {
  let replies = 0;
  for (let i = (comments?.length ?? 0) - 1; i >= 0; i--) {
    const c = comments[i];
    if (isOwnerComment(c)) return replies < OWNER_REPLIES && now - Date.parse(c.at ?? 0) <= REPLY_WINDOW_MS;
    if (!NOT_A_REPLY.test(String(c?.text ?? ''))) replies++;
  }
  return false;
}
/** Board or log for one tool line on a card with these comments: worthy words, or the reply to his comment. */
export const postOnBoard = (text, comments = [], now = Date.now()) => boardWorthy(text) || awaitsOwnerReply(comments, now);
export const activityLog =(clientsDir, clientId) => path.join(clientsDir, clientId, 'activity.log');
/** A routine line goes to the client's activity log instead of the card. -> false (not posted). */
export function logInstead(clientsDir, clientId, text, at = new Date().toISOString()) {
  try { fs.appendFileSync(activityLog(clientsDir, clientId), `${at} ${String(text).replace(/\s*\n\s*/g, ' ')}\n`); } catch { /* best effort */ }
  return false;
}
