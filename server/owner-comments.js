// OWNER COMMENTS ARE ANSWERED AT ONCE (owner, 30 Nov 2026: "on my board the reply to a comment is not real time";
// asked: "yes, answer automatically"). A comment the owner writes on a card in the board (the board sends
// from: 'board'; scripts and chats never do) becomes an "OWNER COMMENT" line in data/trello-sync/inbox.md, and the
// reply worker (node scripts/auto-work.mjs --owner-comments, its own lock) is started at once. It answers on the card
// and does the work. Rule: knowledge/archive/owner-rules/feedback-answer-owner-comments.md.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DATA, ROOT } from './util.js';

export const INBOX = path.join(DATA, 'trello-sync', 'inbox.md');
const CONFIG = path.join(DATA, 'trello-sync', 'config.json');

/** One line of text, short, without quotes that would break the inbox line. */
const oneLine = (s, max) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').replace(/"/g, "'").trim();
  return t.length > max ? `${t.slice(0, max - 3)}...` : t;
};

/** The inbox line for one owner comment (without "- [ ] "). */
export function ownerCommentLine(job, comment, now = new Date()) {
  return `${now.toISOString().slice(0, 16)} OWNER COMMENT on "${oneLine(job.brief?.businessName ?? job.id, 60)}": `
    + `"${oneLine(comment.text, 160)}" -> our card ${job.id} (comment ${comment.id}) (times UTC)`;
}

/** The inbox text with the line added at the end, in the file's own line ending. */
export function withOwnerLine(text, line) {
  const nl = /\r\n/.test(text) ? '\r\n' : '\n';
  const body = text.length && !text.endsWith('\n') ? `${text}${nl}` : text;
  return `${body}- [ ] ${line}${nl}`;
}

const autoWorkOn = () => {
  try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')).autoWork?.enabled ?? true; } catch { return true; }
};

/**
 * Queues the owner's comment and starts the reply worker. Never throws (the comment itself is already saved).
 * `inbox`, `start` and `enabled` are only swapped in tests. Returns { queued, started, line } or { error }.
 */
export function queueOwnerComment(job, comment, {
  inbox = INBOX, enabled = autoWorkOn,
  start = () => spawn(process.execPath, [path.join(ROOT, 'scripts', 'auto-work.mjs'), '--owner-comments'],
    { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref(),
} = {}) {
  try {
    const line = ownerCommentLine(job, comment);
    const text = fs.existsSync(inbox) ? fs.readFileSync(inbox, 'utf8') : '# Trello inbox\n';
    fs.writeFileSync(`${inbox}.tmp`, withOwnerLine(text, line));
    fs.renameSync(`${inbox}.tmp`, inbox);
    if (!enabled()) return { queued: true, started: false, line };
    start(); // the worker's own lock makes a second start end at once; the running one takes the new line next
    return { queued: true, started: true, line };
  } catch (e) {
    return { error: String(e?.message ?? e) };
  }
}
