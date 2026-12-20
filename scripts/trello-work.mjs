// WHAT ON A PARTNER'S TRELLO CARD IS NEW WORK (pure; used by scripts/trello-sync.mjs, tested in
// test/trello-work.test.js).
// Owner, 29 Nov 2026 night (WRK HRD): "watch this card; when the partner's card says the request is updated, start the
// work automatically." The partner often puts the new request in the card DESCRIPTION (34 description edits on the
// board by 29 Nov), or moves a finished card back from another board. The old sync read only comments, list moves and
// files, so an updated description was missed.

/** The Trello action types the sync reads for every card. */
export const ACTION_FILTER = [
  'commentCard', 'updateCard:idList', 'updateCard:desc', 'updateCard:name', 'addAttachmentToCard',
  'addChecklistToCard', 'createCheckItem', 'moveCardToBoard',
].join(',');

const when = (a) => (a.date ?? '').slice(0, 16).replace('T', ' ');

/**
 * One Trello action -> { note, work } for our card, or null (nothing to say).
 *   ctx.workLists   lists that mean "do work" (Urgent, Todo, Revision)
 *   ctx.ourUser     our own Trello user (our own comments and edits are never new work)
 *   ctx.hide        hides logins in a text (hide-logins.mjs)
 *   ctx.currentDesc the card's description now (an action does not always carry the new text)
 */
export function readAction(a, { workLists = [], ourUser = 'icynexis_technologies', hide = (t) => t, currentDesc = '' } = {}) {
  const who = a.memberCreator?.username ?? '?';
  if (who === ourUser) return null;
  const d = a.data ?? {};
  if (a.type === 'commentCard') return { note: `Trello comment (${who}, ${when(a)}):\n${d.text}`, work: true };
  if (a.type === 'updateCard' && d.listAfter) {
    const to = d.listAfter.name;
    return { note: `Trello: card moved to "${to}" (${who}).`, work: workLists.includes(to) };
  }
  if (a.type === 'updateCard' && d.old && 'desc' in d.old) {
    const now = (d.card?.desc ?? currentDesc ?? '').trim();
    if (!now) return { note: `Trello: the card description was emptied (${who}, ${when(a)}).`, work: false };
    if (now === (d.old.desc ?? '').trim()) return null;
    return { note: `Trello: REQUEST UPDATED - the card description was changed (${who}, ${when(a)}). Now:\n${hide(now)}`, work: true };
  }
  if (a.type === 'updateCard' && d.old && 'name' in d.old) {
    return { note: `Trello: card renamed "${d.old.name}" -> "${d.card?.name}" (${who}).`, work: false };
  }
  if (a.type === 'addChecklistToCard') return { note: `Trello: checklist "${d.checklist?.name}" added (${who}, ${when(a)}).`, work: true };
  if (a.type === 'createCheckItem') return { note: `Trello: checklist item added (${who}, ${when(a)}): ${d.checkItem?.name}`, work: true };
  if (a.type === 'moveCardToBoard') return { note: `Trello: card moved onto the board (${who}, ${when(a)}).`, work: false };
  return null;
}

/** A file WE put on the partner's card (deliver-site.mjs videos, 1 Dec 2026) is not new client work: Lumo's got a
 *  false "WORK on" line from its own two preview videos. Trello attachments carry idMember (who added it). */
export function isOwnAttachment(att, ourMemberId) {
  return Boolean(ourMemberId) && att?.idMember === ourMemberId;
}

/** NEW WORK on a card that is FINISHED on our board (pure; 14 Dec 2026, thipphavanh: the partner moved the old card
 *  back to "Todo" with a new brief on 6 Dec; the sync added the news as comments but left our card in Done, so the owner
 *  never saw the new order). -> the change for our card { listId: 'new', order: 0, status?, note } or null. Moving a
 *  card OUT of Done sends nothing to the partner (the sync pushes only a move INTO Done). */
export function reopenForWork(job, { work, cardName, list }) {
  if (!work || job?.listId !== 'done') return null;
  return { listId: 'new', order: 0, ...(job.status === 'done' ? { status: 'review' } : {}),
    note: `NEW ORDER / NEW WORK from the partner on "${cardName}" (their Trello list "${list}"): this card was in Done; it is back in New on our board.` };
}

/** MERGED CARDS (owner 18 Dec 2026: "clientdoc and Shopify N Moiz are the same"): one card of ours may stand for more
 *  than one partner Trello card. trello.cardId = the main link (news in AND pushes out); trello.alsoCardIds = extra
 *  links that only bring news in, so the sync never makes a merged card again. -> Map(Trello card id -> our card). */
export function trelloIndex(cards) {
  const map = new Map();
  for (const j of cards) if (j.trello?.cardId) map.set(j.trello.cardId, j);
  for (const j of cards) for (const id of j.trello?.alsoCardIds ?? []) if (!map.has(id)) map.set(id, j);
  return map;
}
/** Only the main link sends our list changes to the partner (an extra link of a merged card is never moved). */
export const pushesFor = (job, trelloCardId) => !job?.trello?.cardId || job.trello.cardId === trelloCardId;

/** A card that came back into a work list with no move action we saw (moved from another board): work. */
export function listCameBack(prevList, nowList, workLists = []) {
  return Boolean(prevList) && prevList !== nowList && workLists.includes(nowList);
}

/**
 * W3 E (work order 3, 3 Dec 2026): ONE open line per card. On 3 Dec the inbox had 35 open lines and 19 copies (two
 * "WORK on" lines of Lumo's within 5 hours): the sync added a line without looking for an open one. Now: when an open
 * line of the same card WAITS (not done "[x]", not claimed "-- claimed by ..."), the news is added to THAT line; only
 * when none waits is a new line written. text = the whole inbox.md; entry = the new line's words; card = our card id.
 * Pure. -> { text, merged }
 */
export function addWorkLine(text, entry, card, { head = '' } = {}) {
  const src = String(text ?? '');
  const nl = src.includes('\r\n') ? '\r\n' : '\n';
  const lines = src ? src.split(/\r?\n/) : [];
  const ofCard = (l) => !!card && (l.includes(`our card ${card}`) || l.includes(`(card ${card})`));
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--) if (/^- \[ \] /.test(lines[i]) && !/-- claimed by /.test(lines[i]) && ofCard(lines[i])) { at = i; break; }
  if (at >= 0) {
    lines[at] = `${lines[at].replace(/\s*\(times UTC\)\s*$/, '')} | MORE NEWS ${entry} (times UTC)`;
    return { text: lines.join(nl), merged: true };
  }
  const base = src ? src.replace(/(\r?\n)*$/, nl) : head;
  return { text: `${base}- [ ] ${entry} (times UTC)${nl}`, merged: false };
}
