// The phone app's CHAT (owner, 30 Nov 2026): plain rules with no browser parts, so test/phone-app.test.js checks
// them in node. The chat = the comments of the card "Claude chat" (server/phone-app.js).

/** A comment the owner wrote (the board marks it by: 'owner') sits on the RIGHT; Claude's and the tool's on the left. */
export const bubbleSide = (comment) => (comment?.by === 'owner' ? 'right' : 'left');

/** The reply worker's "Got your comment ..." note: a small note, not the answer. */
export const isAck = (comment) => comment?.by !== 'owner' && /^Got your comment\b/.test(String(comment?.text ?? ''));

/** The "Status" button's facts (scripts/pc-status.mjs report()): shown as a facts block, not the answer either. */
export const isStatusReport = (comment) => comment?.by !== 'owner' && /^PC STATUS at /.test(String(comment?.text ?? ''));

/** The chat's messages, oldest first (newest at the bottom), each with its side and kind. */
export function chatMessages(job) {
  return [...(job?.comments ?? [])]
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .map((c) => ({ ...c, side: bubbleSide(c), kind: isAck(c) ? 'ack' : isStatusReport(c) ? 'status' : 'message' }));
}

/**
 * Claude is still reading: the owner's newest message has no real answer after it yet (the "Got your comment" note
 * and a status report do not count as an answer). Returns the owner's message it waits on, or null.
 */
export function waitingFor(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.side === 'right') return m;
    if (m.kind === 'message') return null;
  }
  return null;
}

/** A time in Pakistan time, e.g. "30 Nov, 14:05 PKT". */
export function pkt(iso, { date = true } = {}) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const opts = { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hour12: false, ...(date ? { day: 'numeric', month: 'short' } : {}) };
  return `${d.toLocaleString('en-GB', opts)} PKT`;
}

/** Work processes that count as "jobs" in the strip (the board server and the shared browser always run). */
export const isJob = (r) => !/board server|shared browser/.test(String(r?.what ?? ''));

/** The status strip line from /api/pc-status: "PC on since ... - n jobs running - last power-off ...". */
export function statusLine(s) {
  if (!s) return 'Reading the PC status...';
  const jobs = (s.running ?? []).filter(isJob).length;
  const off = (s.powerEvents ?? []).find((e) => e.id === 41);
  return `PC on since ${pkt(s.lastStart)} - ${jobs} job${jobs === 1 ? '' : 's'} running - `
    + `last power-off ${off ? pkt(off.at) : 'none in 3 days'}`
    + (s.cutByRestart?.length ? ` - ${s.cutByRestart.length} cut off by the restart` : '');
}

/** The quick questions above the input; each is sent as the owner's own message. */
export const QUICK = ['What is running?', 'Did the PC restart?', 'Anything stuck?'];

/** A short key of the chat, so the screen is drawn again only when a message came or changed. */
export const chatKey = (job) => (job?.comments ?? []).map((c) => `${c.id}:${String(c.text ?? '').length}:${c.editedAt ?? ''}`).join('|');
