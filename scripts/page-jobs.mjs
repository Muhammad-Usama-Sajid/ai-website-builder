// PAGE JOBS (owner, 1 Dec 2026: "when a chat crashes its parallel helpers stop; the worker must take them over, in
// parallel"). A site's page work written as separate inbox lines, ONE PER PAGE, so the automatic worker
// (scripts/auto-work.mjs) runs them side by side and takes over each page by itself when its helper stops.
//   node scripts/page-jobs.mjs <clientId> <slug...> [--review | --review-only] [--what "<text>"] [--then "<text>"] [--dry]
//     --review       a PAGE REVIEW line per page after its PAGE BUILD line (a separate session; WORKFLOW.md step 5)
//     --review-only  only the PAGE REVIEW lines (the build of those pages is done)
//     --what         what the builder does (default: WORKFLOW.md steps 4-5 for that page)
//     --then         ONE whole-site line after the page lines (it waits until they are done), e.g.
//                    "header and footer like the design, switch with the owner's OK, deliver-site.mjs"
//     --dry          print the lines, write nothing;  --inbox <file>  another inbox (tests)
//     past MAX_ROUNDS (owner 16 Dec 2026: "No OK Round please"): the round is written like any other; the card gets ONE
//                    note per page and round (no question; tests: --no-comment).
// Line form: - [ ] <UTC time> PAGE BUILD: "<site>" (card <id>) page <slug> -> <what> (times UTC)
// Refuses a FINAL card (data/trello-sync/config.json finalCards). A page that already has an open line of the same kind
// is left out.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseInbox, MAX_ROUNDS, roundOf } from './auto-work.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The round limit and the round of a line live in auto-work.mjs (one source; the worker refuses a page past it too).
export { MAX_ROUNDS, roundOf };

// 18 Dec 2026: the default names the block-list build (the latest method), not the old section-by-section one
const DEFAULT_WHAT = (id, slug) => `build ONLY this page by knowledge/jobs/build.md (block list: grid-design.mjs start / look / done, then build-from-layout.mjs ${id} ${slug}; a page already built: fix it in place, --change-only), then the finish gate to 0 open items `
  + `(knowledge/WORKFLOW.md steps 4-5); keep data/clients/${id}/pages/finish/${slug}-progress.md current; never review it yourself`;
const REVIEW_WHAT = (slug) => `SEPARATE REVIEW (not the builder; WORKFLOW.md step 5): every section against the design at 1440 and 390, `
  + `pages/finish/${slug}-review.json, finish-page.mjs looked only when all ok; faults -> a new round with page-jobs.mjs`;


/**
 * PAST THE ROUND LIMIT THE OWNER IS TOLD, NOT ASKED (owner 16 Dec 2026: "No OK Round please"; before, round 7 wrote a
 * question and NO line, and the page waited for his board comment "OK ROUND <n> <page>"). ONE card note per page and
 * round; the round's lines are written as usual. seen = a file of the notes already made. -> { told: true } | { told: false }
 */
export function tellOwnerPastRounds({ id, slug, round, seenFile, comment }) {
  const mark = `ROUND NOTE: card ${id} page ${slug} round ${round}`;
  const had = fs.existsSync(seenFile) ? fs.readFileSync(seenFile, 'utf8') : '';
  if (had.includes(mark)) return { told: false };
  fs.mkdirSync(path.dirname(seenFile), { recursive: true }); fs.appendFileSync(seenFile, `${mark}\n`);
  comment(id, `FOR YOUR INFO: page ${slug} goes on with round ${round} by itself (it still had review faults after ${round - 1} rounds). No answer is needed (your rule of 16 Dec: no OK ROUND).`);
  return { told: true };
}

/**
 * The inbox lines to add (pure). existing = parseInbox() of the inbox now. Returns { add: [line text], skipped: [why] }.
 * Throws for a final card. past = [{ slug, round }] of the rounds past MAX_ROUNDS (they are written; the owner is told).
 */
export function pageJobLines({ id, site, slugs, review = false, reviewOnly = false, what = null, then = null, existing = [], finalCards = [], now = new Date() }) {
  if (!id || !slugs?.length) throw new Error('usage: node scripts/page-jobs.mjs <clientId> <slug...> [--review | --review-only] [--what "..."] [--then "..."] [--dry]');
  if (finalCards.includes(id)) throw new Error(`card ${id} is FINAL (data/trello-sync/config.json finalCards): the owner finalized this site; no page lines`);
  const t = now.toISOString().slice(0, 16);
  const name = String(site ?? id).replace(/"/g, "'");
  const add = [];
  const skipped = [];
  const past = [];
  const mine = (slug, job) => existing.filter((l) => l.card === id && l.page === slug && l.job === job);
  for (const raw of slugs) {
    const slug = String(raw).toLowerCase().replace(/^new-/, '').replace(/^\/+|\/+$/g, '');
    if (!/^[a-z0-9][\w-]*$/.test(slug)) throw new Error(`not a page slug: ${raw}`);
    // The round: the newest build round of this page + 1 (a CONTINUE line keeps its round); a review-only line
    // belongs to the newest build.
    const last = Math.max(0, ...mine(slug, 'build').map((l) => roundOf(l.text)));
    const building = mine(slug, 'build').some((l) => l.open); // a build of this page is open: no new round
    const round = reviewOnly || building ? Math.max(1, last) : last + 1;
    if (round > MAX_ROUNDS && !reviewOnly && !building) past.push({ slug, round }); // goes on; the owner is only told
    const r = round > 1 ? ` (round ${round})` : '';
    const open = (job) => mine(slug, job).some((l) => l.open && roundOf(l.text) === round);
    if (!reviewOnly) {
      if (building) skipped.push(`${slug}: an open PAGE BUILD line exists`);
      else add.push(`${t} PAGE BUILD: "${name}" (card ${id}) page ${slug}${r} -> ${what ?? DEFAULT_WHAT(id, slug)} (times UTC)`);
    }
    if (review || reviewOnly) {
      if (open('review')) skipped.push(`${slug}: an open PAGE REVIEW line of round ${round} exists`);
      else add.push(`${t} PAGE REVIEW: "${name}" (card ${id}) page ${slug}${r} -> ${REVIEW_WHAT(slug)} (times UTC)`);
    }
  }
  if (then && existing.some((l) => l.open && l.card === id && /\bSITE END: /.test(l.text))) skipped.push('an open SITE END line of this card exists');
  else if (then) add.push(`${t} SITE END: "${name}" (card ${id}) -> after the page lines of this card are done: ${then} (times UTC)`);
  return { add, skipped, past };
}

/** The inbox text with the new lines at its end. */
export const appendLines = (text, add) => `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${add.map((l) => `- [ ] ${l}`).join('\n')}\n`;

function main(argv) {
  const flag = (n) => argv.includes(n);
  const value = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : null);
  const VALUED = new Set(['--what', '--then', '--inbox', '--seen']);
  const words = argv.filter((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1]));
  const [id, ...slugs] = words;
  const inbox = value('--inbox') ?? path.join(ROOT, 'data', 'trello-sync', 'inbox.md');
  let job = {};
  try { job = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'clients', id ?? '-', 'job.json'), 'utf8')); } catch {
    throw new Error(`no card ${id} (data/clients/${id}/job.json)`);
  }
  let finalCards = [];
  try { finalCards = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'trello-sync', 'config.json'), 'utf8')).finalCards ?? []; } catch { /* none */ }
  const text = fs.existsSync(inbox) ? fs.readFileSync(inbox, 'utf8') : '';
  const site = job.brief?.businessName ?? job.title ?? id;
  const made = pageJobLines({
    id, site, slugs, review: flag('--review'), reviewOnly: flag('--review-only'),
    what: value('--what'), then: value('--then'), existing: parseInbox(text), finalCards,
  });
  const { add, skipped } = made;
  for (const s of skipped) console.log(`left out: ${s}`);
  for (const l of add) console.log(`${flag('--dry') ? 'would add' : 'added'}: - [ ] ${l}`);
  if (flag('--dry') || !add.length) return;
  fs.writeFileSync(`${inbox}.tmp`, appendLines(text, add));
  fs.renameSync(`${inbox}.tmp`, inbox);
  // past the round limit: the owner is TOLD on the card (once per page and round), never asked
  const comment = flag('--no-comment') ? () => {}
    : (card, msg) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'card-comment.mjs'), card, msg], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
  for (const p of made.past) tellOwnerPastRounds({ id, ...p, seenFile: value('--seen') ?? path.join(ROOT, 'data', 'trello-sync', 'round-notes.txt'), comment });
}

if (process.argv[1] && path.basename(process.argv[1]) === 'page-jobs.mjs') {
  try { main(process.argv.slice(2)); } catch (e) { console.error(`page-jobs: ${e.message}`); process.exitCode = 1; }
}
