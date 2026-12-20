// THE OWNER APPROVES A DELIVERY ON HIS OWN BOARD (owner, 1 Dec 2026: "move to Preview Ready when I approve on my own
// Trello"). A finished new site is NOT sent to the partner by Claude: scripts/deliver-site.mjs puts our card in the
// Review list with the delivery message ("READY FOR YOUR APPROVAL"). When the OWNER moves the card to Done on the
// board (server/board.js moveJob - only the board's own move does this, scripts never call it), the approval is
// recorded here, an inbox line starts `deliver-site.mjs <id> --approved`, and only then the message goes to the
// partner's Trello and the card to "Preview is Ready". The Trello sync does not push a new site without it either.
// Pure functions on the card (job); the callers save it. Tested: test/delivery-approval.test.js.

/** Claude asks for the owner's approval: what will be sent is kept on the card. */
export function requestReview(job, info, now = new Date()) {
  job.deliveryReview = { ...info, requestedAt: now.toISOString() };
  return job.deliveryReview;
}

/** The owner's move to Done approves a waiting delivery. Returns true when THIS call approved it. */
export function approveDelivery(job, who = 'owner (board)', now = new Date()) {
  const r = job?.deliveryReview;
  if (!r || r.approvedAt || r.deliveredAt) return false;
  r.approvedAt = now.toISOString(); r.approvedBy = who;
  return true;
}

/** Approved by the owner, after the last request. */
export const deliveryApproved = (job) => {
  const r = job?.deliveryReview;
  return !!r?.approvedAt && r.approvedAt >= r.requestedAt;
};

/** A Trello card's short link from a short link or a card address (trello.com/c/<short>/...). */
export const trelloKey = (s) => (s ? String(s).match(/trello\.com\/c\/([A-Za-z0-9]+)/)?.[1] ?? String(s).trim() : null);

/**
 * THE DELIVERY'S OPTIONS (owner, Phase 5 item 17, 11 Dec 2026; the Stacy delivery of 9 Dec, knowledge/ROOT-CAUSES-STACY.md C):
 *  D1 step 2 (--approved) rebuilt its options from step 1's and lost the command line's --dry: a "dry" run moved our
 *     card to Done. Now --dry on the command line always counts.
 *  D2 step 1 ran without --trello and step 2 could not take one ("NOT posted"). Now the card comes from the job
 *     (job.trello, written by the Trello sync) when none is given; a given card that is not the job's is refused; step 1
 *     and step 2 refuse when no card is known, unless --no-trello says so on purpose (a site with no partner card).
 * Pure. -> { argv, approved, dry, trello, refusal } (refusal: null or the words to stop with).
 */
export function deliveryOptions(job, argv0) {
  const approved = argv0.includes('--approved');
  const dry = argv0.includes('--dry');
  const kept = (job?.deliveryReview?.argv ?? []).filter((a) => a !== '--dry' && a !== '--approved');
  const argv = approved ? [job?.id, ...kept, '--approved', '--no-password', '--no-video', ...(dry ? ['--dry'] : [])] : [...argv0];
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] ?? null : null; };
  const given = trelloKey(opt('--trello'));
  const ofJob = trelloKey(job?.trello?.shortLink ?? job?.trello?.url);
  const trello = given ?? trelloKey(job?.deliveryReview?.trello) ?? ofJob;
  let refusal = null;
  if (given && ofJob && given !== ofJob) refusal = `--trello ${given} is not this card's Trello card (${ofJob}, from the Trello sync): nothing sent`;
  else if (!trello && !argv.includes('--no-trello')) refusal = 'no Trello card known for this card (no --trello and none from the Trello sync): give --trello <card>, or --no-trello when the site has no partner card; nothing sent';
  return { argv, approved, dry, trello, refusal };
}

/** The command the inbox line names after the approval (deliver-site reads the kept details from the card). */
export const approvedCommand = (job) => `node scripts/deliver-site.mjs ${job.id} --approved`;

// THE BUILT HOME PAGE IS APPROVED FIRST (owner, 1 Dec 2026: "first create the Home page, after my approval create the
// other pages"). scripts/home-built.mjs puts the card in Review ("HOME IS BUILT"); the owner approves by moving the
// card back to Building (server/board.js moveJob); the server then writes the BUILD THE OTHER PAGES inbox line.
export function requestHomeReview(job, info, now = new Date()) {
  job.homeBuildReview = { ...info, requestedAt: now.toISOString() };
  return job.homeBuildReview;
}
/** The owner's move to Building approves a built Home that waits for him. True when THIS call approved it. */
export function approveHomeBuild(job, who = 'owner (board)', now = new Date()) {
  const r = job?.homeBuildReview;
  if (!r || r.approvedAt) return false;
  r.approvedAt = now.toISOString(); r.approvedBy = who;
  return true;
}
export const homeBuildApproved = (job) => !!job?.homeBuildReview?.approvedAt;
/** May the other pages be built? Yes when the built Home was approved, or the site has only the Home page. */
export function restMayBuild(job) {
  return homeBuildApproved(job) || (job?.design?.freePages?.length ?? 0) <= 1;
}

/**
 * The unfinished pages that stop a delivery. A page under the owner's board comment "OK FAULTS <page> / all" is
 * delivered AS IS with its faults left, as build and switch already do (17 Dec 2026, orla: the gate refused after
 * his "OK FAULTS all"). faultsOk(page) -> his comment or null.
 */
export function deliveryBlockers(open, faultsOk, log = () => {}) {
  return open.filter((p) => {
    const c = faultsOk(p);
    if (c) log(`${p}: AS IS (the owner's comment ${c.id ?? '?'}): delivered with its faults left`);
    return !c;
  });
}

/**
 * Does a NEW card from the partner's Trello get the one "work started" comment? (owner, 1 Dec 2026: a new ORDER in a
 * work list, once; not a revision; config.startedComment '' switches it off.) Used by scripts/trello-sync.mjs.
 */
export function startedCommentFor(list, config, st = {}) {
  return Boolean(config.startedComment) && !st.startedPosted && list !== 'Revision' && (config.workLists ?? []).includes(list);
}

/**
 * May the Trello sync tell the partner that this card is done (comment + "Preview is Ready")?
 * A revision: yes (revisions are closed without asking, owner 29 Nov). A NEW SITE: only after the owner's approval,
 * and not a second time when deliver-site.mjs already sent the delivery message.
 */
export function partnerPushAllowed(job, { revision = false } = {}) {
  if (revision) return { ok: true, why: 'revision' };
  if (job?.deliveryReview?.deliveredAt) return { ok: false, why: 'the delivery message was already sent by deliver-site.mjs' };
  if (!deliveryApproved(job)) return { ok: false, why: 'a new site goes to the partner only after the OWNER moves the card to Done on his board (finish it with scripts/deliver-site.mjs: it asks for his approval)' };
  return { ok: false, why: 'approved: deliver-site.mjs --approved sends the delivery message (inbox line DELIVER (OWNER APPROVED))' };
}
