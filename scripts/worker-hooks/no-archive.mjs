// OLD THINGS ASIDE, IN CODE (owner 14 Dec 2026, plan step 10: "make sure the tool really uses all the updated things
// and old things aside"). A PreToolUse hook of the AUTOMATIC WORKER's sessions only (auto-work.mjs sessionArgs passes it
// with --settings; the owner's own chats are not touched): a tool call that names the history folder (archive/ of this
// folder, or D:\Archive) is REFUSED (exit 2; the reason goes back to the session). History is never a method source:
// the method list (knowledge/CURRENT-METHODS.md) and the rule book are. The old way only behind an explicit switch:
// SQSP_OLD=1 in the environment (never set by the worker).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Does this tool input name an archived (history) file or folder? (pure) */
export function oldRef(text) {
  const s = String(text ?? '');
  return /(^|[\s"'`=(:,;|&>])(\.[\/\\]+)?archive[\/\\]/.test(s) // archive/... from this folder
    || /sqsp-builder[\/\\]+archive[\/\\]/i.test(s) // D:/sqsp-builder/archive/...
    || /\b[A-Za-z]:[\/\\]+Archive([\/\\]|\b)/.test(s); // D:\Archive (old copies only)
}

export const REFUSAL = 'REFUSED (old things aside, owner 14 Dec 2026): archive/ and D:\\Archive are history, never a method source. Use knowledge/CURRENT-METHODS.md, knowledge/RULE-BOOK.md (node scripts/phase-page.mjs <phase>) and the job file. Go on without it.';

/** THE OWNER'S WORDS ARE HIS (owner 19 Dec 2026): only the tool chat writes his chat words on a card
 *  (scripts/owner-said.mjs); a worker session never does. (pure) */
export const ownerWordsRef = (text) => /owner-said(\.mjs)?\b/.test(String(text ?? ''));
export const OWNER_WORDS_REFUSAL = 'REFUSED (owner 19 Dec 2026): scripts/owner-said.mjs writes the OWNER\'s words on a card; only the tool chat runs it with his own chat words. A worker session asks on the card instead (QUESTION ...) and goes on with the default.';

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let input = ''; try { input = fs.readFileSync(0, 'utf8'); } catch { /* no input: allow */ }
  let j = {}; try { j = JSON.parse(input); } catch { process.exit(0); }
  if (process.env.SQSP_OLD === '1') process.exit(0);
  if (ownerWordsRef(JSON.stringify(j.tool_input ?? {}))) { process.stderr.write(OWNER_WORDS_REFUSAL); process.exit(2); }
  if (oldRef(JSON.stringify(j.tool_input ?? {}))) { process.stderr.write(REFUSAL); process.exit(2); }
  process.exit(0);
}
