// THE LATEST METHOD IS THE ONLY PATH THE BOARD STARTS (owner, 28 Nov 2026 night:
// knowledge/archive/owner-rules/feedback-board-start-latest-method.md).
//   - Every card has a KIND, decided by the tool: 'new-site' | 'revision' | 'shopify'.
//   - new site: free design (Home first) -> owner approves on the card -> page-data build in the shared browser.
//   - revision: checklist of every client point -> backups -> quick edits (squarespace/quick.mjs).
//   - The old slow method (AI copy "Generate", grid designs, the old revision planner) is switched off: its routes
//     answer 410 (refusal below). The old code is in archive/old-slow-method/.
// The board only ORDERS the work: /start writes job.work, a card comment and a line in data/trello-sync/inbox.md,
// which the next Claude session reads first (CLAUDE.md section 0). Plain code, no AI.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { HttpError, ROOT, newId } from './util.js';

export const KINDS = ['new-site', 'revision', 'shopify'];
export const OLD_METHOD_OFF = 'The old method is switched off (owner, 28 Nov). Use Start.';

/** The routes of the old slow method. They refuse with 410 Gone. */
const OLD_ACTIONS = new Set(['generate', 'design', 'approve', 'copy', 'brand', 'site-revision']);

/** null when the request may go on; else the HttpError to answer with (old method, switched off). */
export function oldRouteRefusal(method, action) {
  if (method !== 'POST' && !(action === 'site-revision' && method === 'GET')) return null;
  return OLD_ACTIONS.has(action) ? new HttpError(410, OLD_METHOD_OFF) : null;
}

/** The card's kind: the saved one, else a guess from what is on the card. */
export function kindOf(job) {
  if (KINDS.includes(job?.kind)) return job.kind;
  if (job?.shopify?.platform === 'shopify') return 'shopify';
  if (job?.shopify?.kind === 'revision' || (job?.labels ?? []).includes('revision')) return 'revision';
  return 'new-site';
}

/** NEW PAGES ON A REVISION CARD (owner 15 Dec 2026, Northwind Delta: the client wants new pages on her running site; the
 *  card is a revision card): while its free design is OPEN (pages designed and either waiting for the owner, or approved
 *  with its build asked for), and the site is not delivered, the card shows the design panel and Start follows the
 *  design steps (approve / build). A delivered site, or an old approved design with no build asked, keeps the revision
 *  flow (Start never builds a delivered site again). Same rule in server/latest-method.js and extension/js/latest.js. */
export const designOpen = (job) => Boolean(job?.design?.free && job.design.freePages?.length
  && !(job.deliveryReview?.deliveredAt || job.delivery?.deliveredAt)
  && (!job.design.approved || job.work?.step === 'build'));

/** Set the kind, and keep job.shopify (platform + kind, read by the board) in step with it. */
export function setKind(job, kind) {
  if (!KINDS.includes(kind)) throw new HttpError(400, 'Unknown kind of card');
  job.kind = kind;
  const s = job.shopify ?? {};
  job.shopify = {
    ...s,
    platform: kind === 'shopify' ? 'shopify' : 'squarespace',
    kind: kind === 'revision' ? 'revision' : kind === 'shopify' ? (s.kind ?? 'new') : 'new',
  };
  return job;
}

/**
 * NEW CLIENT INPUT since the design was approved (owner, 30 Nov 2026: "many comments came in; read them before the
 * build starts - I did not know it myself"). Cobalt & Co: the client's brief, a meeting and 2 sample sites arrived on
 * Trello while the build chain was starting. The Trello sync copies them onto our card as comments ("Trello comment
 * (...)" / "New files/links from Trello: ..."); a build must not start over them unread.
 * Returns those card comments newer than design.approvedAt (and newer than design.inputReadAt, set when Claude has
 * read them and the design still stands). [] = nothing new.
 */
export function newClientInput(job) {
  const since = [job?.design?.approvedAt, job?.design?.inputReadAt].filter(Boolean).sort().pop() ?? '';
  return (job?.comments ?? []).filter((c) => String(c.at) > since && isClientInput(c));
}
/** Our own Trello account: its comments are ours, not client input. */
const OUR_TRELLO = 'icynexis_technologies';

/** A card comment that is client input from Trello (a comment of the client / partner, new files or links, an
 *  updated request, a checklist); our own Trello account's comments are not. */
const isClientInput = (c) => /^(Trello comment \(|New files\/links from Trello:|Trello: REQUEST UPDATED|Trello: checklist)/.test(String(c?.text))
  && !String(c.text).startsWith(`Trello comment (${OUR_TRELLO},`);

/**
 * CLIENT MATERIAL FIRST (owner, 5 Dec 2026, PERMANENT, every new site; knowledge/archive/owner-rules/feedback-client-material-first.md).
 * The client material NOT yet read before a design step: the card text (until the first read) and every client
 * comment, file/link, updated request or checklist newer than design.materialReadAt. [] = all read.
 * design.materialReadAt is set by scripts/client-material-read.mjs once design/client-input-<date>.md lists it all.
 */
export function unreadClientMaterial(job) {
  const since = job?.design?.materialReadAt ?? '';
  const out = [];
  if (!since && String(job?.description ?? '').trim()) out.push({ at: job.createdAt ?? '', text: 'the card text (description)' });
  return [...out, ...(job?.comments ?? []).filter((c) => isClientInput(c) && String(c.at) > since)];
}
export const READ_MATERIAL_FIRST = 'read the client material first';

/** null when a design step may go on; else the 409 refusal "read the client material first" (with what is unread). */
export function clientMaterialRefusal(job) {
  const left = unreadClientMaterial(job);
  if (!left.length) return null;
  const what = left.map((c) => String(c.text).split('\n')[0]).join(' | ').slice(0, 300);
  return new HttpError(409, `${READ_MATERIAL_FIRST}: ${left.length} unread (${what}). Read all of it, write `
    + `data/clients/${job.id}/design/client-input-<date>.md, then node scripts/client-material-read.mjs ${job.id}`);
}

/**
 * START ORDERS THE READ (12 Dec 2026, owner: Start on orla_demo showed "read the client material first", a
 * message only Claude can act on = a dead end for him). The board's buttons no longer refuse over unread client
 * material: the line they write STARTS with the read (readFirstText), and the card keeps work.readFirst. The design
 * tool (scripts/free-design-build.mjs) then refuses for that card until the material is read and listed
 * (readFirstRefusal), so no design is ever made over unread client material.
 */
export function readFirstText(job, unread) {
  const what = unread.map((c) => String(c.text).split('\n')[0]).join(' | ').slice(0, 300);
  return `READ THE CLIENT MATERIAL FIRST (${unread.length} unread: ${what}): read all of it, list it in `
    + `data/clients/${job.id}/design/client-input-<date>.md, then node scripts/client-material-read.mjs ${job.id}; ONLY THEN: `;
}
/** The design tool's guard: a card whose work line ordered the read is refused while client material is unread. */
export function readFirstRefusal(job) {
  if (!job?.work?.readFirst) return null;
  const left = unreadClientMaterial(job);
  if (!left.length) return null;
  return `REFUSED (${READ_MATERIAL_FIRST}): ${left.length} unread on card ${job.id}. Read all of it, write `
    + `data/clients/${job.id}/design/client-input-<date>.md, then node scripts/client-material-read.mjs ${job.id}`;
}

/** W6 (owner, 5 Dec 2026): "one short instruction per job type, each listing only what that job needs; latest-method.js
 *  gives each job only its own". The long rule texts that were sent with every line (client material first, design
 *  ambition, design method, header and footer plan, the build chain) now live in ONE file per job; their mechanical
 *  parts are checks (scripts refuse). Limits: config autoWork.pageLimit.byJob (scripts/page-limit.mjs). */
export const JOB = {
  design: 'JOB design: knowledge/jobs/design.md + knowledge/DESIGN-GUIDE.md only (client material first, a FREE HTML design by eye with the header + footer plan, never in grid numbers, 3+ look rounds, then its BUILD PLAN before the owner sees it); limit 25M AI tokens per page',
  build: 'JOB build: knowledge/jobs/build.md only; limit 25M AI tokens per page',
  revision: 'JOB revision: knowledge/jobs/revision.md only; limit 10M AI tokens per card',
  delivery: 'JOB delivery: knowledge/jobs/delivery.md only; limit 5M AI tokens per card',
  shopify: 'JOB shopify: knowledge/jobs/shopify.md + knowledge/DESIGN-GUIDE.md (taste) only; limit 25M AI tokens per page',
};

/**
 * Is new work on a partner card REVISION work? Only in the Trello list "Revision", or on a card that is in a finished
 * list (not one of the active lists). Before 30 Nov 2026 only the first 3 active lists (Urgent, Todo, In Progress)
 * counted as unfinished, so a comment on a new site waiting in "Awaiting Info" (Cobalt & Co, "Needs Styles access")
 * made that new site a revision for good.
 */
export function isRevisionWork({ list = '', work = false, activeLists = [] } = {}) {
  if (String(list).trim() === 'Revision') return true;
  return Boolean(work) && !activeLists.includes(list);
}

/**
 * The kind of a card that comes from the partner's Trello board. list = its Trello list now; labels = Trello label
 * names; wasDone = it was in a finished list (Preview is Ready / Completed ...) and new client work came in;
 * current = the kind our card has now (a revision stays a revision; a Shopify card stays Shopify).
 */
export function kindFromTrello({ list = '', labels = [], wasDone = false, current = null } = {}) {
  if (current === 'shopify') return 'shopify';
  if (current === 'revision') return 'revision';
  if (/^revision\b/i.test(String(list).trim()) && !/completed/i.test(list)) return 'revision';
  if (labels.some((l) => /revision/i.test(String(l?.name ?? l)))) return 'revision';
  if (wasDone) return 'revision';
  return 'new-site';
}

/** The Squarespace address in a text (the /config part and anything after the host dropped), or ''. */
export function siteFromText(text) {
  const host = /\b([a-z0-9]+(?:-[a-z0-9]+)*\.squarespace\.com)\b/i.exec(String(text ?? ''))?.[1];
  return host ? `https://${host.toLowerCase()}` : '';
}

/** The revision's site folder name under data/revisions/ ("oakhillstudio" for oakhillstudio.squarespace.com). */
export function revisionFolder(job) {
  const site = job?.build?.siteUrl && /squarespace\.com/i.test(job.build.siteUrl) ? job.build.siteUrl : siteFromText(job?.description);
  const host = /\/\/([a-z0-9-]+)\.squarespace\.com/i.exec(site)?.[1];
  return host ? host.toLowerCase() : job?.id ?? 'site';
}

/** THE DESIGN AMBITION RULE (owner, 5 Dec 2026, PERMANENT for every site; knowledge/archive/owner-rules/feedback-design-ambition.md).
 *  Sent with every design line (START NEW SITE, DESIGN THE OTHER PAGES, DESIGN CHANGES) so no design session reads
 *  "in the Home style" as "as simple as Home" again (Wellness inner pages, 5 Dec 2026). */






/** Where a new-site card is in the latest method, from its free design. */
export function designStep(job) {
  const d = job?.design;
  if (!d?.free || !d.freePages?.length) return 'design-home';
  if (d.approved) return 'build';
  // A ONE-PAGE site (a landing page, design.onePage; owner 1 Dec 2026, test site Quillmoor): its one page IS the whole
  // design, so the next step is the owner's Approve, never 'design the other pages' (there are none).
  if (d.onePage) return 'approve';
  if (d.freePages.length === 1 && !d.homeApprovedAt) return 'design-rest';
  if (d.freePages.length === 1) return 'design-rest-asked';
  return 'approve';
}

export const INBOX_FILE = path.join(ROOT, 'data', 'trello-sync', 'inbox.md');

const stamp = (now) => now.toISOString().slice(0, 16);

/**
 * Add a line to the inbox the next Claude session reads first. A line still open ("- [ ]") with the same tag for
 * the same card is not written twice. Returns the line, or null when it was already there.
 */
export function inboxLine(job, tag, text, { now = new Date(), file = INBOX_FILE, once = true, start = startWorker } = {}) {
  const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const open = have.split(/\r?\n/).some((l) => l.startsWith('- [ ]') && l.includes(` ${tag}:`) && l.includes(`card ${job.id}`));
  if (open && once) return null;
  const head = have ? '' : '# Trello inbox - work that came in from the partner\'s Trello board\n\n'
    + 'The sync (scripts/trello-sync.mjs) and the board\'s Start buttons write here. A Claude session reads this\n'
    + 'first, does the work (owner rules), then marks the line [x].\n\n';
  const line = `- [ ] ${stamp(now)} ${tag}: "${job.brief?.businessName ?? job.id}" (card ${job.id}) -> ${text} (times UTC)`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${head}${have && !have.endsWith('\n') ? '\n' : ''}${line}\n`);
  // The owner's click starts the work AT ONCE (1 Dec 2026: an Approve waited up to 30 min for the next Trello sync).
  // Only for the real inbox; a worker that already runs keeps going and the new one ends by itself (its lock).
  if (file === INBOX_FILE) { try { start(); } catch { /* the 30-min sync still starts it */ } }
  return line;
}

/** Starts the automatic worker (scripts/auto-work.mjs) in the background, unless it is switched off. */
export function startWorker() {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'trello-sync', 'config.json'), 'utf8'));
    if (cfg.autoWork?.enabled === false) return false;
  } catch { /* no config: on, like the sync */ }
  spawn(process.execPath, [path.join(ROOT, 'scripts', 'auto-work.mjs')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return true;
}

const comment = (job, text, now) => {
  job.comments = [...(job.comments ?? []), { id: newId(), at: now.toISOString(), text }];
};

/**
 * "Ask for design changes" on the board (owner, 29 Nov 2026: "how do I tell you on the board that I want the design
 * changed? There was no option"). A plain card comment never reached Claude; this writes the request on the card
 * AND as an inbox line, which the automatic worker (scripts/auto-work.mjs) starts by itself. Every request gets its
 * own line (two requests are two lines). Returns the inbox line.
 */
export function askDesignChanges(job, text, { now = new Date(), file = INBOX_FILE } = {}) {
  const t = String(text ?? '').trim();
  if (!t) throw new HttpError(400, 'Write what should change first.');
  if (!job.design?.free || !job.design.freePages?.length) throw new HttpError(409, 'There is no design on this card yet.');
  const unread = unreadClientMaterial(job); // CLIENT MATERIAL FIRST (owner, 5 Dec 2026): the line orders the read (12 Dec)
  const at = now.toISOString();
  job.design.changeRequests = [...(job.design.changeRequests ?? []), { at, text: t, done: false }];
  comment(job, `Design changes asked for: ${t}`, now);
  job.work = { method: 'latest', kind: kindOf(job), step: 'design-changes', requestedAt: at, site: job.shopify?.store || job.build?.siteUrl || '', ...(unread.length ? { readFirst: unread.length } : {}) };
  const one = t.replace(/\s+/g, ' ').replace(/"/g, "'");
  // FREE DESIGN COMES BACK (owner, 6 Dec 2026, work order 5 CHANGE): every design is free HTML again, also on Squarespace
  const how = `change the free design and its build plan (data/clients/${job.id}/design/src, scripts/free-design-build.mjs)`;
  return inboxLine(job, 'DESIGN CHANGES', `${unread.length ? readFirstText(job, unread) : ''}owner asks: "${one}" -> ${how}, `
    + 'new pictures on the card, a comment saying what changed, then wait for approval '
    + `(owner rules: real photos, facts only). ${isShopifyNew(job) ? JOB.shopify : JOB.design}`, { now, file, once: false });
}

/**
 * A NEW Shopify store (owner, 29 Nov 2026, Kestrel): the same free-design flow as a new Squarespace site (Home
 * first -> approval -> other pages -> approval), then the build in a hidden Shopify theme. A Shopify REVISION keeps
 * the Shopify panel. Rule: knowledge/archive/owner-rules/feedback-shopify-new-store.md.
 */
export const isShopifyNew = (job) => kindOf(job) === 'shopify' && job?.shopify?.kind === 'new';

export const SHOPIFY_BUILD = 'shopify: approved free design -> hidden theme copy "Custom build" (Avanti theme as a section toolbox), the owner publishes. ' + JOB.shopify;

/** The latest method's build chain, as written in the inbox (knowledge/WORKFLOW.md). */
// 1 Dec 2026 evening (owner: "that rule is for the initial design to approve the build"): his approvals are for the
// DESIGNS only (Home design, then the other designs). Once all designs are approved the build goes through ALL pages
// without stopping: Home first as the pilot (its style is the pattern), then the others; no "built Home" approval.
export const BUILD_CHAIN = 'latest: each page from its block list: build-from-layout.mjs <id> <page> (the block list = the approved free design fitted on the real grid by its BUILD PLAN: grid-design.mjs start / look / done, then html-to-layout; EVERY detail kept, never simplified quietly; impossible = stop and ask the owner with a picture); after the gate, the approved design and the built page side by side at 1440 and 390 (a lost detail = a fault); site styles first (backup), then ALL approved pages straight through WITHOUT STOPPING '
  + 'for an approval, Home first; when Home passed its gate, the other pages side by side, one line each (page-jobs.mjs <id> <slugs> --review --then "<site end>"; owner 18 Dec 2026: as many as the PC can handle); each page through the finish gate and a SEPARATE review; header + footer at the end; '
  + 'switch / publish only with the owner\'s "OK PUBLISH"; deliver-site.mjs. ' + JOB.build + ' (the whole process: knowledge/WORKFLOW.md)';
/** The line the owner's approval of the built Home makes. */
export const BUILD_REST = 'the owner approved the built Home page: build the OTHER pages now, in exactly its style (never rebuild Home), each through the finish gate. ' + JOB.build;

/**
 * The board's ONE main button: start the latest method for this card's kind. Changes the card (the caller saves it)
 * and writes the inbox line. Returns { step, line }.
 */
export function startWork(job, { now = new Date(), file = INBOX_FILE, roleList = () => null } = {}) {
  const kind = kindOf(job);
  const shop = isShopifyNew(job);
  if (kind === 'shopify' && !shop) throw new HttpError(409, 'This is a Shopify card: use the Shopify panel on the card.');
  const at = now.toISOString();
  const site = shop ? (job.shopify.store || 'no Shopify store on the card yet')
    : job.build?.siteUrl || siteFromText(job.description) || 'no Squarespace address on the card yet';
  const where = shop ? 'Shopify (hidden theme copy)' : 'Squarespace';
  let step;
  let tag;
  let text;
  let note;
  let list = null;
  let unread = [];
  if (kind === 'revision' && !designOpen(job)) {
    step = 'revision';
    tag = 'START REVISION';
    const folder = revisionFolder(job);
    text = `checklist data/revisions/${folder}/checklist.md (every client point), backups of the pages, `
      + `squarespace/quick.mjs edits (try, one save, check, pictures) on ${site}. ${JOB.revision}`;
    note = 'Revision started on the board. Next: Claude makes a checklist of every point the client asked for, backs up '
      + 'the pages, then makes each change with quick edits and checks it on desktop and phone. Each finished point is '
      + 'posted here.';
    list = 'building';
  } else {
    step = designStep(job);
    if (step === 'approve') throw new HttpError(409, 'Every page is designed. Look at them, then use "Approve design and start the build".');
    // CLIENT MATERIAL FIRST (owner, 5 Dec 2026): no design step over unread client comments, files or card text
    // 12 Dec 2026: no refusal any more; the line orders the read first (readFirstText) and the design tool guards it
    if (step !== 'build') unread = unreadClientMaterial(job);
    if (step === 'design-home') {
      tag = 'START NEW SITE';
      // FREE DESIGN COMES BACK (owner, 6 Dec 2026, work order 5 CHANGE): Squarespace too (W4's block-list design ended)
      text = `free design Home first (data/clients/${job.id}/design/src/, scripts/free-design-build.mjs) + its build plan (design/build-plan-home.md), pictures on the card`
        + `. ${shop ? JOB.shopify : JOB.design}`;
      note = 'Started on the board. Next: Claude designs the Home page freely first and puts it on this card with '
        + `desktop and phone pictures. You approve it here, then the other pages are designed, then it is built in ${where}.`;
      list = 'building';
    } else if (step === 'design-rest' || step === 'design-rest-asked') {
      step = 'design-rest';
      tag = 'DESIGN THE OTHER PAGES';
      // 5 Dec 2026: "in the Home style" = Home's colours, type, look kit and approved sections, NOT Home's simplicity
      text = 'Home approved: free design of the other pages with the colours, type, look and approved sections of Home (scripts/free-design-build.mjs), each with its build plan; show them in batches of 3 or 4'
        + `. ${shop ? JOB.shopify : JOB.design}`;
      note = 'You approved the Home design. Next: Claude designs the other pages in the same style and puts them here.';
      job.design.homeApprovedAt ??= at;
      list = 'building';
    } else {
      tag = 'BUILD';
      text = shop ? SHOPIFY_BUILD : BUILD_CHAIN;
      note = shop
        ? 'Build asked for again on the board. Claude builds the approved design in a hidden Shopify theme and posts pictures here.'
        : 'Build asked for again on the board. Claude runs the build in the shared browser, one page at a time, and '
          + 'posts each finished page here.';
    }
  }
  job.work = { method: 'latest', kind, step, requestedAt: at, site, ...(unread.length ? { readFirst: unread.length } : {}) };
  if (unread.length) {
    text = readFirstText(job, unread) + text;
    note = `First Claude reads all the client material (${unread.length} not read yet) and lists it. ${note}`;
  }
  comment(job, note, now);
  const target = list ? roleList(list) : null;
  if (target?.id) job.listId = target.id;
  const line = inboxLine(job, tag, text, { now, file });
  return { step, line };
}

/** The inbox line written when the owner approves a free design (all pages) on the board. */
export function buildInboxLine(job, { now = new Date(), file = INBOX_FILE } = {}) {
  return inboxLine(job, 'BUILD', `${job.design?.freePages?.length ?? 0} approved pages; ${isShopifyNew(job) ? SHOPIFY_BUILD : BUILD_CHAIN}`, { now, file });
}

/**
 * The card's open BUILD line in the inbox, for the board's build panel (owner, 29 Nov 2026: "I press Build in
 * Squarespace and nothing happens" - the ask was only an inbox line, and the panel showed the same button again).
 * Returns { at, claim } (claim = the text after "-- claimed by", or '') or null when no BUILD line is open.
 */
export function openBuildLine(job, { file = INBOX_FILE } = {}) {
  const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const line = have.split(/\r?\n/).find((l) => l.startsWith('- [ ]') && l.includes(' BUILD:') && l.includes(`card ${job.id}`));
  if (!line) return null;
  const at = line.match(/^- \[ \] (\S+)/)?.[1] ?? '';
  const claim = line.match(/-- claimed by (.*)$/)?.[1]?.trim() ?? '';
  return { at, claim };
}

/** Does the shared browser (the only place the fast page-data methods run) answer? */
export async function sharedBrowserUp(cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555') {
  try {
    const r = await fetch(`${cdp}/json/version`, { signal: AbortSignal.timeout(5000) });
    return r.ok;
  } catch {
    return false;
  }
}
