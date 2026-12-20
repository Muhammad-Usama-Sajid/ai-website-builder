// One-off (owner, 28 Nov 2026 night): give every card on the board its KIND ('new-site' | 'revision' | 'shopify'),
// so the board's main button starts the latest method for it. Writes through the card files (the board server takes
// them in within 2 seconds). No Trello calls: the Trello list comes from data/trello-sync/state.json.
//   node scripts/set-card-kinds.mjs [--dry]
// Rules: Shopify cards -> shopify; Umbrella Temple (mzc9f81920a0) -> revision; Trello list "Revision", a revision
// label, or a "Change existing website" card -> revision; free-design cards and the Trello new orders -> new-site;
// everything else -> new-site. The Squarespace address in the description goes in the site field when it is empty.
import fs from 'node:fs';
import path from 'node:path';
import { CLIENTS, DATA, readJson } from '../server/util.js';
import { setKind, siteFromText } from '../server/latest-method.js';

const DRY = process.argv.includes('--dry');
const state = readJson(path.join(DATA, 'trello-sync', 'state.json'), { cards: {} });
// Cards that are revisions only (live sites); listed in data/trello-sync/config.json "revisionCards" (2 Dec 2026: no client
// ids in tool code).
const REVISION_CARDS = new Set(readJson(path.join(DATA, 'trello-sync', 'config.json'), {}).revisionCards ?? []);

export function kindFor(job, trelloList = null) {
  if (job.shopify?.platform === 'shopify') return 'shopify';
  if (REVISION_CARDS.has(job.id)) return 'revision';
  if (/^revision\b/i.test(String(trelloList ?? '')) && !/completed/i.test(String(trelloList))) return 'revision';
  if ((job.labels ?? []).includes('revision') || job.shopify?.kind === 'revision') return 'revision';
  return 'new-site';
}

if (process.argv[1] && path.basename(process.argv[1]) === 'set-card-kinds.mjs') {
  for (const e of fs.readdirSync(CLIENTS, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const file = path.join(CLIENTS, e.name, 'job.json');
    const job = readJson(file);
    if (!job?.id) continue;
    const list = job.trello?.cardId ? state.cards?.[job.trello.cardId]?.list ?? null : null;
    const kind = kindFor(job, list);
    const before = job.kind ?? '(none)';
    setKind(job, kind);
    let site = '';
    if (!job.build?.siteUrl && kind !== 'shopify') {
      site = siteFromText(job.description);
      if (site) job.build = { ...(job.build ?? {}), siteUrl: site };
    }
    console.log(`${job.id}  ${String(job.brief?.businessName ?? '').padEnd(46)} ${before} -> ${kind}${list ? `  (Trello list "${list}")` : ''}${site ? `  site ${site}` : ''}`);
    if (DRY) continue;
    // Read again right before writing, so a change another tool made a moment ago is kept.
    const fresh = readJson(file) ?? job;
    fresh.kind = job.kind;
    fresh.shopify = { ...(fresh.shopify ?? {}), platform: job.shopify.platform, kind: job.shopify.kind };
    if (site && !fresh.build?.siteUrl) fresh.build = { ...(fresh.build ?? {}), siteUrl: site };
    fresh.updatedAt = new Date().toISOString();
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(fresh, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  }
  if (DRY) console.log('(dry run: nothing written)');
}
