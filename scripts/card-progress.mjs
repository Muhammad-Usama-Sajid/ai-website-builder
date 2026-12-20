// THE PROGRESS SHEET OF ONE CARD (owner 14 Dec 2026, alexmorgan: "in the answer it says its completed or may be not
// clear about the progress"; the reply mixed old facts from PROGRESS.md with new ones: "videos in progress" while they
// were live, "done" while reviews ran). Built ONLY from facts on disk, never from memory or old notes:
//   - each page: built (design/layout/<page>.built.json), its newest review (pages/finish/<page>-review.json: every
//     section ok at 1440 and 390, or the sections with a fault), a job RUNNING now (auto-work/running), jobs QUEUED
//     (open inbox lines of the page);
//   - site-wide jobs running / queued (lines of the card with no page);
//   - WAITING FOR YOU: the OK words the tool asked for on the card ("please write: OK PUBLISH menu") that he has not
//     written yet.
// The reply worker answers EVERY "are you done / what is the progress / update?" question with this sheet.
//   node scripts/card-progress.mjs <card id>      prints the sheet (plain simple English, times PKT)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewTime } from '../squarespace/finish-page.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const pkt = (iso) => { const d = new Date(Date.parse(iso) + 5 * 3600e3); return Number.isNaN(d.getTime()) ? '?' : `${d.toISOString().slice(5, 10)} ${d.toISOString().slice(11, 16)}`; };
const isOwner = (c) => String(c?.by ?? c?.author ?? '').toLowerCase() === 'owner';

/** What kind of job a line is, in plain words (pure). */
export function jobWords(text) {
  // (only the line's HEAD decides: a long CONTINUE BUILD line names reviews, header and footer in its body)
  const t = String(text ?? '').split(' -> ')[0];
  if (/OWNER COMMENT/.test(t)) return 'an answer to your comment';
  if (/PAGE REVIEW/.test(t)) return 'a review (built page vs the design)';
  if (/review faults|fix the review/i.test(String(text ?? ''))) return 'fixing the review faults';
  if (/header|footer/i.test(t) && !/PAGE /.test(t)) return 'header + footer';
  if (/PAGE BUILD|CONTINUE/.test(t)) return /page \S+/.test(t) ? 'building / fixing the page' : 'the build plan of the whole site (header, footer, then delivery)';
  if (/DELIVER/.test(t)) return 'delivery';
  return t.replace(/^\S+\s+/, '').slice(0, 60);
}

/** The review verdict of a page: { at, faults: [section numbers with a fault] } or null (pure). */
export function reviewOf(review) {
  if (!review?.sections?.length) return null;
  const bad = review.sections.filter((s) => ['1440', '390'].some((w) => s[w] != null && !/^\s*ok\b/i.test(String(s[w])))).map((s) => s.n);
  return { at: review.reviewedAt ?? null, faults: bad, sections: review.sections.length };
}

/** OK words the tool asked for on the card that the owner has not written after the ask (pure). */
export function waitingForOwner(comments, now = Date.now(), { faultsOk = () => false } = {}) {
  // (asks of the last 24 h only: an older ask was answered another way or replaced by a newer one; an "OK FAULTS <page>"
  // ask is answered by his "OK FAULTS all" too: approvals.mjs faultsApproval)
  const out = []; const cs = comments ?? [];
  cs.forEach((c, i) => {
    if (isOwner(c) || now - Date.parse(c.at) > 86400e3) return;
    for (const m of String(c.text).matchAll(/(?:please )?write:?\s*"?(OK [A-Z]{3,}(?: [a-z0-9][a-z0-9-]*){0,3})"?/g)) {
      const want = m[1].trim();
      const fp = /^OK FAULTS\s+(\S+)/.exec(want)?.[1]; if (fp && faultsOk(fp)) continue; const rx = new RegExp(`\\b${want.replace(/\s+/g, '\\s+')}\\b`, 'i');
      if (!cs.slice(i + 1).some((o) => isOwner(o) && rx.test(o.text)) && !out.some((x) => x.ok === want)) out.push({ ok: want, at: c.at });
    }
  });
  return out;
}

/** The facts of a card (pure: everything passed in). */
export function progressFacts({ pages, built, reviews, running, open, comments, now = Date.now(), faultsOk = () => false }) {
  const rows = pages.map((p) => {
    const run = running.filter((r) => r.page === p).map((r) => jobWords(r.line));
    const queued = open.filter((l) => l.page === p && !running.some((r) => r.line && l.text.startsWith(r.line.slice(0, 60)))).map((l) => jobWords(l.text));
    const rv = reviewOf(reviews[p]);
    const state = !built.includes(p) ? 'NOT BUILT YET'
      : run.length ? `WORKING NOW: ${run.join(', ')}`
        : queued.length ? `NEXT IN LINE: ${[...new Set(queued)].join(', ')}`
          : !rv ? 'BUILT, NOT REVIEWED YET'
            : rv.faults.length ? `REVIEW FOUND FAULTS in section ${rv.faults.join(', ')} (of ${rv.sections})`
              : 'READY: built and reviewed, every section ok';
    return { page: p, state, review: rv };
  });
  const siteRun = running.filter((r) => !r.page && !/OWNER COMMENT/.test(r.line ?? '')).map((r) => jobWords(r.line));
  const siteQueued = open.filter((l) => !l.page && !/OWNER COMMENT/.test(l.text) && !running.some((r) => r.line && l.text.startsWith(r.line.slice(0, 60)))).map((l) => jobWords(l.text));
  return { rows, ready: rows.filter((r) => r.state.startsWith('READY')).length, siteRun, siteQueued: [...new Set(siteQueued)], waiting: waitingForOwner(comments, now, { faultsOk }) };
}

/** The sheet as text (pure). */
export function progressText(f, { title = '', at = new Date().toISOString() } = {}) {
  const done = f.ready === f.rows.length && !f.siteRun.length && !f.siteQueued.length;
  return [
    `PROGRESS${title ? ` of ${title}` : ''} (facts at ${pkt(at)} PKT): ${done ? 'ALL DONE' : 'NOT DONE YET'}: ${f.ready} of ${f.rows.length} pages ready.`,
    ...f.rows.map((r) => `- ${r.page}: ${r.state}`),
    ...(f.siteRun.length ? [`- whole site, WORKING NOW: ${f.siteRun.join(', ')}`] : []),
    ...(f.siteQueued.length ? [`- whole site, NEXT IN LINE: ${f.siteQueued.join(', ')}`] : []),
    f.waiting.length ? `WAITING FOR YOU: ${f.waiting.map((w) => `"${w.ok}"`).join(', ')} (asked on this card; nothing else waits for you)` : 'WAITING FOR YOU: nothing.',
    'Nothing is published and nothing goes to the partner without your OK.',
  ].join('\n');
}

/** Reads the facts of a card from disk. */
export async function cardProgress(card, { root = ROOT } = {}) {
  const dir = path.join(root, 'data', 'clients', card);
  const job = readJson(path.join(dir, 'job.json')) ?? {};
  const layout = path.join(dir, 'design', 'layout');
  const pages = (readJson(path.join(layout, 'site.json'))?.site?.pages ?? null)
    ?? (fs.existsSync(layout) ? fs.readdirSync(layout).filter((f) => /^[a-z0-9-]+\.json$/.test(f) && !/^(site|zz-)/.test(f) && !/-v\d+\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')) : []);
  const pageNames = pages.map((p) => (typeof p === 'string' ? p : p.slug ?? p.page ?? p.urlId)).filter(Boolean);
  const built = pageNames.filter((p) => fs.existsSync(path.join(layout, `${p}.built.json`)));
  const reviews = Object.fromEntries(pageNames.map((p) => { const rf = path.join(dir, 'pages', 'finish', `${p}-review.json`); const rv = readJson(rf);
    return [p, rv && fs.existsSync(rf) ? { ...rv, reviewedAt: reviewTime(rv.reviewedAt, fs.statSync(rf).mtime.toISOString()) } : rv]; }));
  const runDir = path.join(root, 'data', 'trello-sync', 'auto-work', 'running');
  const running = fs.existsSync(runDir) ? fs.readdirSync(runDir).map((f) => readJson(path.join(runDir, f))).filter((r) => r?.card === card) : [];
  const { parseInbox, handedOver } = await import('./auto-work.mjs');
  const { faultsApproval } = await import('../squarespace/approvals.mjs');
  // (open lines the worker starts: not handed over to someone, not stopped for a look)
  const open = parseInbox(fs.readFileSync(path.join(root, 'data', 'trello-sync', 'inbox.md'), 'utf8')).filter((l) => l.open && l.card === card && !handedOver(l.text) && !/-- (LEFT FOR|auto-work STOPPED|auto-work ended)/.test(l.text));
  const comments = job.comments ?? [];
  return { title: job.brief?.businessName ?? job.title ?? '', facts: progressFacts({ pages: pageNames, built, reviews, running, open, comments, faultsOk: (p) => !!faultsApproval(comments, p) }) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const card = process.argv[2];
  if (!card) { console.log('node scripts/card-progress.mjs <card id>'); process.exit(2); }
  const { title, facts } = await cardProgress(card);
  console.log(progressText(facts, { title }));
}
