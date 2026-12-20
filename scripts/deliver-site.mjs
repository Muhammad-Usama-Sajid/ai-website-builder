// DELIVER A FINISHED SITE (owner, 28 Nov 2026: "it's the obvious rule in the tool: when we finish building the
// website, we do this step and send this type of message in the original Trello, and update our own board").
// Steps (each can be skipped with --no-<step>):
//   password  site-wide visitor password (default 123) through squarespace/site-password.js, then a visitor check
//             (squarespace/check-site-password.mjs: the password opens the site, a wrong one does not)
//   video     one desktop + one phone video of all pages (squarespace/record-site.mjs) - long; --no-video when done
//   trello    the delivery message (templates/delivery-message.md) as a comment on the ORIGINAL Trello card and the
//             card moved to "Preview is Ready" (data/trello-sync/config.json doneListNew)
//   board     the same message on our board's card, the card moved to Done with the "Waiting on client" label
//   node scripts/deliver-site.mjs <jobId> --site <url> --pages home:Home,about:About,... [--trello <card>: default the job's card]
//        [--password 123] [--video-link <url>] [--no-password] [--no-video] [--no-trello: no partner card, on purpose] [--no-board] [--dry]
//        [--todo-file <file>]  the client's real to-dos (content to send) as one paragraph in the message
//        [--live]  a LIVE site: no password ever, the message lists the new pages' links (site = the live address)
// Never buys or publishes anything; the site stays password-protected (it is a preview).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadJobs, getJob, saveJob } from '../server/store.js';
import { DATA, newId } from '../server/util.js';
import { deliveryMessage } from './delivery-message.mjs';
import { readSkips, skipsParagraph, missingSkips } from './photo-skips.mjs';
import { requestReview, deliveryApproved, deliveryOptions, deliveryBlockers } from '../server/delivery-approval.js';
import { faultsOk } from '../squarespace/approvals.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// TWO STEPS (owner, 1 Dec 2026: "move to Preview Ready when I approve on my own Trello"):
//   1. without --approved (Claude, when the site is 100% finished): the finish gate, password, videos, the message
//      saved, our card moved to REVIEW with "READY FOR YOUR APPROVAL" + the message. NOTHING goes to the partner.
//   2. the OWNER moves the card to Done on his board (server/board.js records the approval, an inbox line
//      "DELIVER (OWNER APPROVED)" starts): `node scripts/deliver-site.mjs <jobId> --approved` sends the message to
//      the partner's Trello card, moves it to "Preview is Ready" and our card to Done. It reads the details kept on
//      the card in step 1 and REFUSES without the owner's approval. No flag skips it.
const argv0 = process.argv.slice(2);
const jobId = argv0[0];
const usage = () => { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(10, 13).join('\n')); process.exit(2); };
if (!jobId) usage();
loadJobs();
const job = getJob(jobId); if (!job) throw new Error(`no card ${jobId} on our board`);
const approved = argv0.includes('--approved');
if (approved && !deliveryApproved(job)) {
  console.log(`NOT SENT: the owner has not approved this delivery on his board (${job.deliveryReview ? 'the card waits in Review: he moves it to Done' : 'first run deliver-site.mjs without --approved: it asks for his approval'})`);
  process.exit(1);
}
// step 2 uses the details kept in step 1 (the password and the videos were done then); --dry on the command line always
// counts, and the Trello card comes from the job when none is given (D1 + D2, server/delivery-approval.js deliveryOptions)
const { argv, dry, trello: trelloCard, refusal } = deliveryOptions(job, argv0);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const no = (s) => argv.includes(`--no-${s}`);
const site = String(opt('--site', '')).replace(/\/$/, '');
const password = opt('--password', '123');
if (refusal) {
  if (!dry) { console.log(`NOT SENT: ${refusal}`); process.exit(1); }
  console.log(`DRY: a real run would REFUSE here: ${refusal}`);
}
const videoLink = opt('--video-link', null);
const pages = String(opt('--pages', '')).split(',').filter(Boolean);
if (!site) usage();
// CLIENT PHOTOS NOT USED (owner 8 Dec 2026, every site): the log must exist before a delivery (scripts/photo-skips.mjs)
const skips = readSkips(jobId);
if (skips == null) {
  console.log(`NOT SENT: no client photo log for ${jobId}. Log every client photo not used: node scripts/photo-skips.mjs add ${jobId} <photo> --page <page> --section "<section>" --reason "<reason>" (or: node scripts/photo-skips.mjs none ${jobId} when every photo is used)`);
  process.exit(1);
}
const business = job.brief?.businessName ?? jobId;
const say = (s) => console.log(`${new Date().toTimeString().slice(0, 8)} ${s}`);
const run = (file, args, env = {}) => execFileSync(process.execPath, [path.join(ROOT, file), ...args], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1', ...env }, timeout: 3600000 });

// A LIVE site (real domain, published; owner 1 Dec 2026): never a password; the message lists the new pages' links.
const live = argv.includes('--live');
// THE FINISH GATE (owner 1 Dec 2026: Wellness was about to be delivered with 13 "signed" pages far from the design -
// old header and footer, spacing, labels): nothing goes to the client while ANY page lacks a clean finish check
// (squarespace/finish-page.mjs check + looked). No flag skips it.
{
  const { notFinished } = await import('../squarespace/finish-page.mjs');
  if (!pages.length) throw new Error('--pages slug:Name,... is needed (every delivered page must pass the finish gate): nothing sent');
  const open = deliveryBlockers(notFinished(jobId, pages), (p) => faultsOk(jobId, p), say);
  if (open.length) {
    say(`FINISH GATE: ${open.length} page(s) not finished: ${open.join(', ')} (node squarespace/finish-page.mjs status ${jobId})`);
    if (!dry) throw new Error('NOT DELIVERED: every page needs a clean finish check and a look first');
  }
}
// 1. password + visitor check
if (!no('password') && !live) {
  if (dry) say(`DRY: would set the site password to ${password}`);
  else {
    try { say(run('squarespace/site-password.js', [], { SITE_PASSWORD: password, SQSP_SITE_URL: site }).trim().split('\n').pop()); } catch (e) { say(`site-password.js: ${String(e.stdout ?? e.message).trim().split('\n').pop()}`); }
  }
  const ok = run('squarespace/check-site-password.mjs', [site], { SITE_PASSWORD: password }).trim();
  let wrong = ''; try { wrong = run('squarespace/check-site-password.mjs', [site], { SITE_PASSWORD: `wrong-${Date.now()}` }).trim(); } catch (e) { wrong = String(e.stdout ?? '').trim(); }
  say(`visitor check: ${ok} | a wrong password: ${wrong}`);
  if (!dry && (!/^OK:/.test(ok) || /^OK:/.test(wrong))) throw new Error('the password check failed: nothing sent');
}
// 1b. THE HOME SHOWCASE (owner, tool chat, 19 Dec 2026: "whenever you deliver to the partner, make the Home page
// screenshot nice, the way we made it for the Wix website; only the Home page; and the message as before"):
// scripts/showcase.mjs, made in step 1 (after the password, so the page opens), attached in step 2 (below).
const showcaseFile = path.join(DATA, 'clients', jobId, 'delivery', 'home-showcase.jpg');
if (!approved && !no('showcase')) {
  if (dry) say(`DRY: would make the Home showcase picture ${path.relative(ROOT, showcaseFile)}`);
  else {
    try { const { makeShowcase } = await import('./showcase.mjs'); await makeShowcase(jobId, { site, password: live ? null : password }); say(`Home showcase: ${path.relative(ROOT, showcaseFile)}`); }
    catch (e) { say(`Home showcase NOT made (${e.message}): make it by hand: node scripts/showcase.mjs ${jobId} --site ${site}`); }
  }
}
// 2. videos
let videoLine = videoLink ? ` Watch them here: ${videoLink}${live ? '' : ` (password ${password})`}.` : ' The two videos are attached to this card.';
const videoDir = path.join(DATA, 'clients', jobId, 'video');
const videoName = `${business.replace(/[^\w]+/g, '-')}-website`;
if (!no('video') && pages.length) {
  if (dry) say(`DRY: would record ${pages.length} pages to ${videoDir}`);
  else { say('recording the videos (about 1.5 min per desktop page, 1 min per phone page)'); say(run('squarespace/record-site.mjs', [site, videoDir, 'both', ...pages, '--name', videoName, '--limit', '9']).trim()); }
}
// 2b. the videos ON the partner's card (1 Dec 2026: the message said "attached" but nothing was attached). The good
// copy first, then the smaller -web copy (Trello: 10 MB per file on a free Workspace: the partner's board refused 13 MB
// with HTTP 413 on 1 Dec, so the -web copies are made under 9 MB, --limit 9); the message says what is true.
let attached = 0;
// the Home showcase first (one picture; owner 19 Dec 2026), then the videos
if (approved && !no('attach') && !no('trello') && !no('showcase') && trelloCard && !dry) {
  if (fs.existsSync(showcaseFile)) {
    try { const { attachFile } = await import('./trello.mjs'); await attachFile(trelloCard, showcaseFile); say(`Trello ${trelloCard}: attached the Home showcase`); } catch (e) { say(`attach the Home showcase: ${e.message}`); }
  } else say(`NO Home showcase to attach (${path.relative(ROOT, showcaseFile)}): make it (node scripts/showcase.mjs ${jobId} --site ${site || '<site>'}) and attach it by hand`);
}
if (approved && !videoLink && !no('attach') && !no('trello') && trelloCard && !dry) {
  const { attachFile, videoCandidates } = await import('./trello.mjs');
  for (const files of videoCandidates(videoDir, videoName)) {
    for (const f of files) {
      try { await attachFile(trelloCard, f); say(`Trello ${trelloCard}: attached ${path.basename(f)}`); attached += 1; break; } catch (e) { say(`attach ${path.basename(f)}: ${e.message}`); }
    }
  }
  videoLine = attached === 2 ? ' The two videos are attached to this card.'
    : attached === 1 ? ' One video is attached to this card; I will add the other one here shortly.'
      : ' I will add them to this card shortly.';
  if (attached < 2) say(`ONLY ${attached} of 2 videos attached: add the rest by hand (node scripts/trello.mjs has attachFile)`);
}
// 3. the message
if (live && !pages.length) throw new Error('--live needs --pages slug:Name,... (the links of the new pages): nothing sent');
// --todo-file <file>: the client's real to-dos (content he must send), one short paragraph (delivery-message.mjs)
const todoFile = opt('--todo-file', null);
const todo = todoFile ? fs.readFileSync(todoFile, 'utf8') : '';
// no videos this time (--no-video and none attached, no --video-link): the message leaves the video line out (1 Dec 2026)
const video = Boolean(videoLink) || !no('video') || attached > 0;
const message = deliveryMessage({ live, business, site, password, videoLine, pages, todo, photos: skipsParagraph(skips), video });
// THE PHOTO CHECK (owner 8 Dec 2026): every logged client photo is named in the message
const lost = missingSkips(message, skips);
if (lost.length) { console.log(`NOT SENT: the message leaves out client photo(s) not used: ${lost.map((x) => x.photo).join(', ')}`); process.exit(1); }
fs.writeFileSync(path.join(DATA, 'clients', jobId, 'delivery-message.txt'), `${message}\n`);
// 3b. STEP 1 ENDS HERE: our card to Review with the message; the owner approves by moving it to Done.
if (!approved) {
  if (dry) say('DRY: would move our card to Review with "READY FOR YOUR APPROVAL" and the message; NOTHING to the partner');
  else {
    requestReview(job, { argv: argv.slice(1).filter((a) => a !== '--dry'), site, trello: trelloCard, pages });
    job.comments = [...(job.comments ?? []), { id: newId(), at: new Date().toISOString(), text: `READY FOR YOUR APPROVAL (nothing was sent to the partner). The site is finished and every page passed the finish check: ${site}\n`
      + `When you are happy, MOVE THIS CARD TO DONE: the message below then goes to the partner's Trello card${trelloCard ? ` (${trelloCard})` : ''} and that card moves to "Preview is Ready". For changes, write them here.\n\n--- the message ---\n${message}` }];
    job.listId = 'review';
    saveJob(job);
    say('our board: card moved to Review, "READY FOR YOUR APPROVAL" + the message added. NOTHING was sent to the partner: the owner moves the card to Done to approve.');
  }
  say(`message saved: ${path.join(DATA, 'clients', jobId, 'delivery-message.txt')}`);
  process.exit(0);
}
// 4. the original Trello card (STEP 2, after the owner's approval)
// (no card known = refused at the start, before anything ran: deliveryOptions)
if (!no('trello') && trelloCard) {
  if (dry) say(`DRY: would comment on Trello ${trelloCard} and move it to "Preview is Ready"`);
  else {
    const { comment, moveToList } = await import('./trello.mjs');
    const cfg = JSON.parse(fs.readFileSync(path.join(DATA, 'trello-sync', 'config.json'), 'utf8'));
    await comment(trelloCard, message); await moveToList(trelloCard, cfg.doneListNew ?? 'Preview is Ready');
    say(`Trello ${trelloCard}: message posted, card moved to "${cfg.doneListNew ?? 'Preview is Ready'}"`);
  }
}
// 5. our board
if (!no('board')) {
  if (dry) say('DRY: would add the message to our board card and move it to Done (Waiting on client)');
  else {
    job.comments = [...(job.comments ?? []), { id: newId(), at: new Date().toISOString(), text: `Delivered to the client (first draft):\n\n${message}` }];
    job.listId = 'done';
    if (job.deliveryReview) job.deliveryReview.deliveredAt = new Date().toISOString();
    if (!(job.labels ?? []).includes('waiting')) job.labels = [...(job.labels ?? []), 'waiting'];
    saveJob(job);
    say(`our board: message added, card moved to Done with "Waiting on client"`);
  }
}
say(`message saved: ${path.join(DATA, 'clients', jobId, 'delivery-message.txt')}`);
