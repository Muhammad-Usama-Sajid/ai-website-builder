import { roleList } from './lists.js';
import { HttpError, newId } from './util.js';
import { isShopifyNew } from './latest-method.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLIENTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'clients');
/** A BLOCK-LIST design (work order 3 W4/W5: design/layout/site.json + one list per page). Such a card is built ONLY
 *  from its lists (squarespace/build-from-layout.mjs, by a BUILD line); the old build-card.js never runs for it
 *  (owner, 4 Dec 2026, W5 part 2), also when the card's design.free flag is missing. */
export const isBlockListDesign = (clientId, { clients = CLIENTS } = {}) => !!clientId && fs.existsSync(path.join(clients, String(clientId), 'design', 'layout', 'site.json'));

/**
 * The owner approves a FREE design (pages Claude designed by hand) on the board (owner, 28 Nov 2026: "how to start
 * implementing that design from the board"). The approval is recorded on the card, the card moves to the Building
 * list, and a comment asks Claude to build it. The build itself is Claude's section-by-section work in the client's
 * Squarespace (knowledge/archive/owner-rules/feedback-section-workflow-97.md); the tool's automatic builder only builds
 * grid designs on the practice site. Changes the card; the caller saves it.
 */
export function approveFreeDesign(job, who = 'owner (board)', now = new Date()) {
  const d = job.design;
  if (!d?.free) throw new HttpError(409, 'This card has no free design to approve');
  if (!d.freePages?.length) throw new HttpError(409, 'No designed pages yet');
  if (d.approved) throw new HttpError(409, 'This design is already approved');
  const at = now.toISOString();
  d.approved = true;
  d.approvedAt = at;
  d.approvedBy = who;
  d.buildRequestedAt = at;
  job.listId = roleList('building')?.id ?? job.listId;
  const pages = d.freePages.length;
  job.comments = [...(job.comments ?? []), {
    id: newId(),
    at,
    // A new Shopify store is built in a hidden Shopify theme, not Squarespace (Kestrel, 29 Nov 2026: the comment said
    // "Squarespace" on a Shopify card).
    text: isShopifyNew(job)
      ? `Design approved on the board (${pages} ${pages === 1 ? 'page' : 'pages'}). Claude: build it in a HIDDEN Shopify theme now `
        + '(Avanti theme as section toolbox), section by section; post desktop and phone pictures here. The owner publishes.'
      : `Design approved on the board (${pages} ${pages === 1 ? 'page' : 'pages'}). Claude: build it in Squarespace now, `
        + 'section by section, with the live-site rules; post each finished page here.',
  }];
  return job;
}
