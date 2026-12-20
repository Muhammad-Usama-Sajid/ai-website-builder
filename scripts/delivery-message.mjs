// The delivery message for the partner's Trello card (deliver-site.mjs).
// Not live yet: templates/delivery-message.md (password 123, domain + transfer steps).
// LIVE site (owner, 1 Dec 2026: the preview goes to the partner at once): templates/delivery-message-live.md - no
// password (a live site never gets one), the links of the new pages, and they go live only after the client's OK.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** pages: ["slug:Name", ...] (the --pages format). Returns "1. Name: <site>/<slug>" lines. */
export function pageLinks(site, pages) {
  const base = String(site).replace(/\/$/, '');
  return pages.map((p, i) => {
    const [slug, ...name] = String(p).split(':');
    const s = slug.replace(/^\//, '');
    return `${i + 1}. ${name.join(':') || s}: ${base}/${s}`;
  }).join('\n');
}

// todo (1 Dec 2026, owner rule feedback-trello-delivery-message-short: list only the client's REAL to-dos, e.g. content
// he must send): one paragraph put before "This is the first draft"; empty = the message as before.
// video = false (1 Dec 2026, owner: "No videos needed" for Wellness): the "Video walkthrough" line is left out, so the
// message never speaks of videos that are not there.
// photos (owner 8 Dec 2026, every site): the client photos not used (scripts/photo-skips.mjs skipsParagraph), put with
// the to-dos; deliver-site.mjs refuses a message that leaves one out.
export function deliveryMessage({ live = false, business, site, password = '123', videoLine = '', pages = [], todo = '', photos = '', video = true, read } = {}) {
  todo = [String(todo ?? '').trim(), String(photos ?? '').trim()].filter(Boolean).join('\n\n');
  const file = path.join(ROOT, 'templates', live ? 'delivery-message-live.md' : 'delivery-message.md');
  let text = (read ?? ((f) => fs.readFileSync(f, 'utf8')))(file);
  if (!video) text = text.replace(/^(?:\d+\. )?Video walkthrough:[^\n]*\n?/m, '').replace(/\n{3,}/g, '\n\n');
  const msg = text
    .replaceAll('{{business}}', business).replaceAll('{{siteUrl}}', String(site).replace(/\/$/, ''))
    .replaceAll('{{password}}', password).replaceAll('{{videoLine}}', videoLine)
    .replaceAll('{{pageLinks}}', pageLinks(site, pages)).trim();
  const t = String(todo ?? '').trim();
  if (!t) return msg;
  const at = msg.search(/\n\n[^\n]*This is the first draft/);
  return at >= 0 ? `${msg.slice(0, at)}\n\n${t}${msg.slice(at)}` : `${msg}\n\n${t}`;
}
