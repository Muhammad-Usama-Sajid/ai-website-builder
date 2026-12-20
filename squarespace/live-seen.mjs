// A LIST OLDER THAN THE LIVE PAGE STOPS A CHANGE-ONLY SAVE (owner, Phase 4, 11 Dec 2026; tool faults inbox item 4:
// "the lists still hold the code calendars and the old rows; a later change-only from them would put the code back").
// The owner's hand edits on the live site (and the website chats' quick.mjs saves) must never be overwritten by a
// change-only job made from a list that does not know them.
//
// How: every page save by the tool (quick.mjs --write; build-from-layout saves through it) writes the LIVE RECORD of
// the page right after the save: data/clients/<id>/design/layout/build/<page>-live.json
//   { fingerprint (the live page's blocks), at, by, list (the list fingerprint the save came from, or null) }.
// A change-only run (build-from-layout --change-only, also --dry) reads the live page BEFORE anything is saved:
//   no record                          -> STOP (the tool cannot know what changed by hand)
//   the live blocks differ from it     -> STOP (changed after the tool's last save: by hand or by another tool)
//   the record's save came from this same list                     -> goes on
//   the list file was saved AFTER the live page's last known change -> goes on
//   else (the live page was changed by a save that is not in this list, and the list is older) -> STOP
// A STOP writes what it saw (at = now), so the way on is: look at the live page, put its changes into the grid page,
// convert the list again (html-to-layout.mjs: the list file is then newer), run again.
//   node squarespace/live-seen.mjs show <clientId> <page>
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { canon, gridSections } from './page-data-blocks.mjs';
import { withoutIds } from './change-only.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The live page's blocks as one fingerprint (pure): per grid section, each block's content (without ids) and its
 *  place, as change-only compares them (stable over two reads of the same page). */
export function liveFingerprint(doc) {
  const secs = gridSections(doc ?? {}).map((s) => (s.fluidEngineContext?.gridContents ?? [])
    .map((g) => JSON.stringify([canon(withoutIds(g.content?.value ?? {})), canon(g.layout ?? {})])).sort());
  return createHash('sha256').update(JSON.stringify(secs)).digest('hex').slice(0, 16);
}

export const liveRecordFile = (client, page, root = ROOT) => path.join(root, 'data', 'clients', client, 'design', 'layout', 'build', `${page}-live.json`);
export function readLiveRecord(client, page, root = ROOT) {
  try { return JSON.parse(fs.readFileSync(liveRecordFile(client, page, root), 'utf8')); } catch { return null; }
}
export function writeLiveRecord(client, page, rec, root = ROOT) {
  const f = liveRecordFile(client, page, root); fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${JSON.stringify(rec, null, 1)}\n`); return f;
}

/** The change-only decision (pure). rec = the live record (or null); live = liveFingerprint(now); list = the list's
 *  fingerprint; listAt = when the list file was last saved (ms or ISO); now = ms.
 *  -> { stop: why | null, record: the record to write (a STOP writes what it saw) | null } */
export function staleListCheck(rec, { live, list, listAt, now = Date.now() }) {
  const t = (x) => (typeof x === 'number' ? x : Date.parse(x));
  const iso = (x) => new Date(t(x)).toISOString().replace(/\.\d+Z$/, 'Z');
  const seen = (by) => ({ fingerprint: live, at: new Date(now).toISOString(), by, list: null });
  const way = 'look at the live page, put its changes into the grid page, convert the list again (html-to-layout.mjs), then run again';
  if (!rec?.fingerprint) return { stop: `LIST OLDER THAN THE LIVE PAGE? the tool has no record of the live page (no save by the tool since this check came in, 11 Dec 2026), so it cannot know what was changed by hand: ${way}`, record: seen('first seen by a change-only run (no tool record)') };
  if (rec.fingerprint !== live) return { stop: `LIVE PAGE CHANGED: its blocks differ from the tool's last save (${rec.by ?? '?'}, ${iso(rec.at)}): a hand edit or another tool; the list does not know it: ${way}`, record: seen('seen changed by a change-only run (not a tool save)') };
  if (rec.list && rec.list === list) return { stop: null, record: null };
  if (Number.isFinite(t(listAt)) && t(listAt) > t(rec.at)) return { stop: null, record: null };
  return { stop: `LIST OLDER THAN THE LIVE PAGE: the list was saved ${Number.isFinite(t(listAt)) ? iso(listAt) : '(unknown)'}, the live page changed ${iso(rec.at)} (${rec.by ?? '?'}), not from this list: ${rec.note ? `${rec.note}` : way}`, record: null };
}

/** The live record after a tool save (pure). */
export const savedRecord = (doc, { by, list = null, now = Date.now() }) => ({ fingerprint: liveFingerprint(doc), at: new Date(now).toISOString(), by, list });

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, client, page] = process.argv.slice(2);
  if (cmd !== 'show' || !client || !page) { console.log('usage: node squarespace/live-seen.mjs show <clientId> <page>'); process.exit(2); }
  const r = readLiveRecord(client, page);
  console.log(r ? JSON.stringify(r, null, 1) : `no live record for ${page} (${path.relative(ROOT, liveRecordFile(client, page))})`);
}
