// ONE QUESTION ROUND AT THE START OF A SITE'S BUILD (owner 14 Dec 2026: "yes do that"). On alexmorgan the tool asked
// "write OK FAULTS <page>" five times, page by page, each when a page got stuck, and the work waited each time; his
// answer was "OK FAULTS all". Now the question is asked ONCE, when he approves the design (the build starts), on the
// card. Until he answers, nothing changes: a page waits for him only when it gets stuck (as before).
// The answer is read by squarespace/approvals.mjs faultsApproval ("OK FAULTS all" = every page of the card).
// 15 Dec 2026 (owner: "If I approve the design its mean its okay"): his design approval IS that OK now, so the question
// is not posted once the design is approved on the board (approvals.mjs designApproval).
import { faultsApproval, designApproval } from '../squarespace/approvals.mjs';

export const START_MARK = 'QUESTION FOR THIS SITE (asked once, at the start of the build)';
export const START_QUESTION = `${START_MARK}: when the separate reviewer says every section of a page looks right, may the`
  + ' small items the automatic check still lists stay, so the page goes on without waiting for you? If yes, write "OK FAULTS all".'
  + ' Until you answer: a page waits for you only if it gets stuck (as now). Publishing still needs your "OK PUBLISH" at the end.';

/** The start question to post now, or null (pure): Squarespace builds only, once per card, not when he already said it. */
export function startQuestion(job, { shopify = false } = {}) {
  if (shopify) return null; // a Shopify build has no Squarespace finish gate
  const cs = job?.comments ?? [];
  if (cs.some((c) => String(c.text ?? '').startsWith(START_MARK))) return null;
  if (faultsApproval(cs, 'all') || designApproval(job)) return null;
  return START_QUESTION;
}
