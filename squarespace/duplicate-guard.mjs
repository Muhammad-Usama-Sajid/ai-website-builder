// DUPLICATE GUARD (owner, 28 Nov 2026 23:35: WRK HRD New Home got its hero 3 times after 4 build runs). A build never
// adds blocks to a section that already holds blocks this build did not record. The build's own record of a page:
//   - state.json sections[i].ids  (blocks the editor added in the build, by plan block id -> page block id)
//   - desktop-pairs.json "<section>:<plan block>" -> page block id (blocks the page-data steps added or paired)
// Before the page-data block step adds anything, the page document is read; a target section that has a block whose
// id is in neither record STOPS that page: "DUPLICATE GUARD: <page> section <n> already has <k> blocks from an
// earlier run - not adding again". DUPLICATE_OK=1 lets it add anyway ONLY with the owner's board comment
// "OK SWITCH DUPLICATE_OK" on the card (SQSP_CLIENT_ID), at most 24 h old (W3b G1, squarespace/rule-switches.mjs).
// Plain code (no browser): unit-tested with fake documents (test/one-system.test.js).
import { useSwitch } from './rule-switches.mjs';

/** Every page block id the build has recorded for this page. */
export function recordedIds(state, pairs) {
  const ids = new Set();
  for (const s of state?.sections ?? []) for (const v of Object.values(s?.ids ?? {})) if (v) ids.add(String(v));
  for (const v of Object.values(pairs ?? {})) if (v) ids.add(String(v));
  return ids;
}

/** The block ids of one Fluid Engine section of a page document. */
export const blockIds = (section) => (section?.fluidEngineContext?.gridContents ?? []).map((g) => g?.content?.value?.id).filter(Boolean).map(String);

/**
 * The sections (0-based) where blocks would be added but blocks the build did not record already stand.
 * secs: the page's grid sections; targets: the section indexes the step wants to add to; recorded: recordedIds().
 * Returns [{ si, unrecorded: k, total }].
 */
export function unrecordedBlocks(secs, targets, recorded) {
  const out = [];
  for (const si of [...new Set(targets)].sort((a, b) => a - b)) {
    const ids = blockIds(secs[si]);
    const strange = ids.filter((id) => !recorded.has(id));
    if (strange.length) out.push({ si, unrecorded: strange.length, total: ids.length });
  }
  return out;
}

/** A stop: its name contains "Stop", so the builders pass it on and never try again or hand it to the editor. */
export class DuplicateGuardStop extends Error {
  constructor(message) {
    super(message);
    this.name = 'DuplicateGuardStop';
  }
}

export const duplicateOk = (env = process.env, { comments = null, log = console.log, now = Date.now() } = {}) => useSwitch('DUPLICATE_OK', { asked: env.DUPLICATE_OK === '1', clientId: env.SQSP_CLIENT_ID || null, comments, log, now });

/** Throws DuplicateGuardStop for the first section that holds unrecorded blocks (unless DUPLICATE_OK=1, then logs). */
export function guardSections(page, secs, targets, recorded, { env = process.env, log = console.log, comments = null } = {}) {
  const found = unrecordedBlocks(secs, targets, recorded);
  if (!found.length) return found;
  const lines = found.map((f) => `DUPLICATE GUARD: ${page} section ${f.si + 1} already has ${f.unrecorded} blocks from an earlier run - not adding again`);
  if (duplicateOk(env, { comments, log })) { for (const l of lines) log(`${l} (DUPLICATE_OK=1: adding anyway)`); return found; }
  for (const l of lines) log(l);
  throw new DuplicateGuardStop(`${lines.join('; ')}. Look at the page (a stopped earlier run may have added them); DUPLICATE_OK=1 adds anyway only with the owner's board comment "OK SWITCH DUPLICATE_OK".`);
}
