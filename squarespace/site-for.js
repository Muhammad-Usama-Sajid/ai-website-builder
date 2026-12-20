// Which Squarespace site a card builds on (owner's rule, 2026-11-21; "new" field fix 2026-11-23):
//   - the card gives a website address (description, comments or the site address field) -> that site
//   - the card asks for a new website (site field "new", or "create a new website" in the text) -> a new site
//   - neither -> the practice site, for tests only. A card must not be approved like that (board.js).
import { cardInstructions } from '../server/design/compose.js';

/** Where this card's site is: { kind: 'card-url'|'new'|'practice', url } */
export function siteFor(card) {
  const field = String(card.build?.siteUrl ?? '').trim();
  // 1. The site field wins: an address there, or just "new" (what the owner types) for a new website.
  const fieldUrl = field.match(/https?:\/\/[^\s"'<>]+/i)?.[0];
  if (fieldUrl) return { kind: 'card-url', url: new URL(fieldUrl).origin };
  if (/^(new|new site|new website|create new)$/i.test(field)) return { kind: 'new' };
  // 2. The card's text: only a Squarespace site address counts. Cards are full of other links
  //    (reference sites, Dribbble pictures, Instagram), which are never a site to build on.
  const texts = [...cardInstructions(card), field];
  const url = texts.join(' ').match(/https?:\/\/[a-z0-9-]+\.squarespace\.com\b[^\s"'<>]*/i)?.[0];
  if (url) return { kind: 'card-url', url: new URL(url).origin };
  if (/\b(new|fresh|separate)\s+(web)?site\b|\bnew website\b|\bcreate (a |the )?(complete |whole )?(new )?(web)?site\b/i.test(texts.join(' '))) return { kind: 'new' };
  return { kind: 'practice' };
}
