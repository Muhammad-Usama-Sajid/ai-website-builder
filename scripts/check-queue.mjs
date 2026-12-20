// THE CHECK QUEUE (plan A, owner OK 16 Dec 2026: "no AI waits"; the AI review stays exactly as it was, only the waiting
// changes). Before: every PAGE REVIEW session ran the finish check itself and waited in the site's heavy-run line
// (site-pace.mjs, "waits its turn, up to 20 min"): orla's About and Contact reviews took 92 min each, In Sync alone 34
// min. The About review even wrote its own wait script, which failed (node not found), and judged from a finish check
// of the DAY BEFORE. Now PLAIN CODE (this file, no AI) runs the two measuring tools for a page, one heavy run per site at
// a time, and writes the result with its time and the page's last save. The worker starts the page's review only when a
// result NEWER than the page's last save exists, and the review reads that result instead of measuring.
//
//   node scripts/check-queue.mjs request <clientId> <page> ["why"]   queue a check of the page (no double requests)
//   node scripts/check-queue.mjs run [--host <host>]                 run the queued checks of one site (or every site), one at a time
//   node scripts/check-queue.mjs status <clientId> [<page>...]       fresh / old / none, with the times
//
// One run = `finish-page.mjs check <site> <id> <page>` (the gate; its own heavy-run lock) and then
// `review-page.mjs <site> <id> <name> --password <pw>` (the review sheet; <name> = the address the gate checked, e.g.
// new-<page> on a page-only site). Result: data/clients/<id>/pages/finish/<page>-check.json. Requests:
// data/builder/check-queue/<host>/<id>--<page>.json (ONE QUEUE PER SITE: two sites never wait for each other; plan C).
// Each event goes to data/builder/check-queue/events.jsonl (the proofs for the owner: same items, newest check, no wait).
// Which cards use it: config.json autoWork.checkQueue.cards (trial: orla, 16 Dec 2026), or "all".
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lastSaveOf, hostOf } from '../squarespace/save-stamp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
export const queueDir = (data = DATA_DIR) => path.join(data, 'builder', 'check-queue');
export const resultFile = (clientDir, page) => path.join(clientDir, 'pages', 'finish', `${String(page).replace(/^new-/, '')}-check.json`);
/** Failed runs for the same page and save before the queue gives the check back to the review (never a dead end). */
export const MAX_FAILS = 3;
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const plain = (p) => String(p).replace(/^new-/, '');

/** The cards that use the queue (config autoWork.checkQueue): { cards: [ids] | "all" }. Pure. */
export function queueOn(cfg, card) {
  const q = cfg?.checkQueue; if (!q || q.off) return false;
  return q.cards === 'all' || (Array.isArray(q.cards) && q.cards.includes(card));
}

/** The site and visitor password of a card (job.json). */
export function siteOfCard(id, { data = DATA_DIR } = {}) {
  const j = readJson(path.join(data, 'clients', id, 'job.json'), {});
  return { site: j?.build?.siteUrl ?? null, password: j?.build?.password ?? j?.build?.sitePassword ?? '123' };
}

/**
 * Is there a check of the page NEWER than its last save? (pure on the files)
 * -> { fresh, result, lastSave, why, gaveUp }. fresh = the last queue run finished, both tools ran, and it STARTED after
 * the page's last save (a save during the check makes it old). gaveUp = MAX_FAILS failed runs since the last save:
 * the review measures itself, the old way (never a dead end).
 */
export function checkState(id, page, { data = DATA_DIR, site = siteOfCard(id, { data }).site } = {}) {
  const clientDir = path.join(data, 'clients', id);
  const result = readJson(resultFile(clientDir, page));
  const lastSave = site ? lastSaveOf(site, plain(page), { data, clientId: id }) : null;
  const saveMs = lastSave ? Date.parse(lastSave.at) : 0;
  const fails = (result?.fails ?? []).filter((f) => Date.parse(f.at) >= saveMs).length;
  const gaveUp = fails >= MAX_FAILS;
  if (!result?.finishedAt) return { fresh: false, result, lastSave, gaveUp, why: gaveUp ? `the check queue failed ${fails} times` : 'no check by the queue yet' };
  if (!result.finish?.ran || !result.sheet?.ran) return { fresh: false, result, lastSave, gaveUp, why: 'the last queue check did not run both tools' };
  if (saveMs && Date.parse(result.startedAt) < saveMs) return { fresh: false, result, lastSave, gaveUp, why: `the page was saved at ${lastSave.at} (${lastSave.from}), after the last check started (${result.startedAt})` };
  return { fresh: true, result, lastSave, gaveUp: false, why: `checked ${result.startedAt}${lastSave ? `, after the last save ${lastSave.at}` : ''}` };
}

const reqDir = (site, data) => path.join(queueDir(data), hostOf(site));
const reqFile = (site, id, page, data) => path.join(reqDir(site, data), `${id}--${plain(page)}.json`);
export function event(e, { data = DATA_DIR } = {}) {
  try { fs.mkdirSync(queueDir(data), { recursive: true }); fs.appendFileSync(path.join(queueDir(data), 'events.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), ...e })}\n`); } catch { /* only a record */ }
}

/** Queue a check (no double requests). -> 'queued' | 'already queued' | 'fresh' | 'no site'. */
export function request(id, page, { why = '', data = DATA_DIR, force = false } = {}) {
  const { site } = siteOfCard(id, { data }); if (!site) return 'no site';
  if (!force && checkState(id, page, { data, site }).fresh) return 'fresh';
  const f = reqFile(site, id, page, data);
  if (fs.existsSync(f)) return 'already queued';
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ id, page: plain(page), site, at: new Date().toISOString(), why }));
  event({ kind: 'request', id, page: plain(page), why }, { data });
  return 'queued';
}
/** The requests of one site, oldest first. */
export function requestsOf(host, { data = DATA_DIR } = {}) {
  const dir = path.join(queueDir(data), host);
  let names = []; try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { /* none */ }
  return names.map((n) => ({ file: path.join(dir, n), ...readJson(path.join(dir, n), {}) })).filter((r) => r.id && r.page).sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
export const hostsWithRequests = ({ data = DATA_DIR } = {}) => { try { return fs.readdirSync(queueDir(data), { withFileTypes: true }).filter((e) => e.isDirectory() && requestsOf(e.name, { data }).length).map((e) => e.name); } catch { return []; } };
const runnerFile = (host, data) => path.join(queueDir(data), `${host}.runner.json`);
export function runnerAlive(host, { data = DATA_DIR, isAlive = alive } = {}) {
  const r = readJson(runnerFile(host, data)); return !!(r?.pid && isAlive(r.pid) && Date.now() - Date.parse(r.at) < 6 * 3600e3);
}
/** Starts a runner for every site with requests and none running (detached; plain code). */
export function kickRunners({ data = DATA_DIR } = {}) {
  const started = [];
  for (const host of hostsWithRequests({ data })) {
    if (runnerAlive(host, { data })) continue;
    try { spawn(process.execPath, [path.join(ROOT, 'scripts', 'check-queue.mjs'), 'run', '--host', host], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true, env: cleanEnv() }).unref(); started.push(host); } catch { /* the next tick */ }
  }
  return started;
}
/** The env of the measuring tools: never the AI session's "queue only" mark (the queue itself runs them). */
function cleanEnv() { const e = { ...process.env, CHECK_QUEUE_RUNNER: '1' }; delete e.CHECK_QUEUE_ONLY; return e; }

/** Runs one tool to its end; its whole output goes to logFile. -> { code, ms, out } */
function runTool(args, logFile, { timeoutMs = 2 * 3600e3 } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now(); let out = '';
    fs.appendFileSync(logFile, `\n===== ${new Date().toISOString()} node ${args.join(' ')}\n`);
    const child = spawn(process.execPath, args, { cwd: ROOT, windowsHide: true, env: cleanEnv() });
    const take = (d) => { out += d; fs.appendFileSync(logFile, d); };
    child.stdout.on('data', take); child.stderr.on('data', take);
    const timer = setTimeout(() => { take(`\nCHECK QUEUE: stopped after ${Math.round(timeoutMs / 60000)} min\n`); try { child.kill(); } catch { /* gone */ } }, timeoutMs);
    child.on('exit', (code) => { clearTimeout(timer); resolve({ code, ms: Date.now() - t0, out }); });
    child.on('error', (e) => { clearTimeout(timer); take(`\nSTART FAILED: ${e.message}\n`); resolve({ code: -1, ms: Date.now() - t0, out }); });
  });
}

/** The address the gate checked (its report's url): "new-<page>" on a page-only site, else the page. Pure. */
export function sheetName(report, page) {
  try { const last = new URL(report.url).pathname.replace(/\/+$/, '').split('/').pop(); if (last && plain(last) === plain(page)) return last; } catch { /* below */ }
  return plain(page);
}

/** One queued check: the gate, then the review sheet; the result file. */
export async function checkOne(req, { data = DATA_DIR, tools = runTool } = {}) {
  const { id, page, site } = req; const clientDir = path.join(data, 'clients', id);
  const { password } = siteOfCard(id, { data });
  const startedAt = new Date().toISOString();
  const lastSave = lastSaveOf(site, page, { data, clientId: id });
  const logDir = path.join(queueDir(data), 'logs'); fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, `${startedAt.replace(/[:.]/g, '-')}-${id}-${page}.log`);
  event({ kind: 'start', id, page, lastSave: lastSave?.at ?? null, log: path.relative(ROOT, logFile).replace(/\\/g, '/') }, { data });
  const prev = readJson(resultFile(clientDir, page), {});
  const fin = await tools([path.join('squarespace', 'finish-page.mjs'), 'check', site, id, page], logFile);
  const report = readJson(path.join(clientDir, 'pages', 'finish', `${page}.json`));
  const finRan = (fin.code === 0 || fin.code === 1) && report && Date.parse(report.checkedAt) >= Date.parse(startedAt) - 1000;
  const name = report ? sheetName(report, page) : page;
  const sheetPath = path.join(clientDir, 'pages', 'finish', `${name}-review-sheet.md`);
  const sh = finRan ? await tools([path.join('squarespace', 'review-page.mjs'), site, id, name, '--password', password], logFile) : { code: null, ms: 0, out: '' };
  let sheetAt = null; try { sheetAt = fs.statSync(sheetPath).mtime.toISOString(); } catch { /* none */ }
  const sheetRan = sh.code === 0 && sheetAt && Date.parse(sheetAt) >= Date.parse(startedAt) - 2000; // file times lag the clock by a few ms on Windows
  const off = Number(/OFF lines: (\d+)/.exec(sh.out)?.[1] ?? NaN);
  const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');
  const result = {
    page, site, by: 'scripts/check-queue.mjs (plain code, no AI)', requestedAt: req.at ?? null, why: req.why ?? '', startedAt, finishedAt: new Date().toISOString(),
    lastSaveAtStart: lastSave ?? null,
    finish: { ran: !!finRan, exit: fin.code, seconds: Math.round(fin.ms / 1000), file: rel(path.join(clientDir, 'pages', 'finish', `${page}.md`)), json: rel(path.join(clientDir, 'pages', 'finish', `${page}.json`)), checkedAt: report?.checkedAt ?? null, open: report?.open?.length ?? null, pageOpen: report?.pageOpen ?? null },
    sheet: { ran: !!sheetRan, exit: sh.code, seconds: Math.round(sh.ms / 1000), name, file: rel(sheetPath), at: sheetAt, off: Number.isFinite(off) ? off : null },
    log: rel(logFile),
    fails: prev.fails ?? [],
  };
  if (!finRan || !sheetRan) {
    result.fails = [...result.fails, { at: startedAt, why: !finRan ? `finish check exit ${fin.code}` : `review sheet exit ${sh.code}` }].slice(-10);
    delete result.finishedAt; result.failedAt = new Date().toISOString();
    // the last good result stays readable for the record
    if (prev.finishedAt) result.lastGood = { startedAt: prev.startedAt, finishedAt: prev.finishedAt, finish: prev.finish, sheet: prev.sheet };
  }
  fs.writeFileSync(resultFile(clientDir, page), `${JSON.stringify(result, null, 1)}\n`);
  event({ kind: finRan && sheetRan ? 'done' : 'failed', id, page, startedAt, lastSave: lastSave?.at ?? null, finishSeconds: result.finish.seconds, sheetSeconds: result.sheet.seconds, open: result.finish.open, pageOpen: result.finish.pageOpen, off: result.sheet.off, exit: [fin.code, sh.code] }, { data });
  return result;
}

/** The worker goes on at once after a check (its own lock stops a second worker). */
function kickWorker() {
  try { spawn(process.execPath, [path.join(ROOT, 'scripts', 'auto-work.mjs')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch { /* the next Trello sync starts it */ }
}

/** Runs the requests of one site until none is left (one at a time). */
export async function runHost(host, { data = DATA_DIR, tools = runTool, afterEach = kickWorker } = {}) {
  const rf = runnerFile(host, data); fs.mkdirSync(path.dirname(rf), { recursive: true });
  if (runnerAlive(host, { data }) && readJson(rf)?.pid !== process.pid) return 'another runner works on this site';
  fs.writeFileSync(rf, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  try {
    for (let guard = 0; guard < 50; guard++) {
      const next = requestsOf(host, { data })[0]; if (!next) break;
      if (checkState(next.id, next.page, { data, site: next.site }).fresh) { fs.rmSync(next.file, { force: true }); event({ kind: 'skip-fresh', id: next.id, page: next.page }, { data }); continue; }
      let r = null;
      try { r = await checkOne(next, { data, tools }); } catch (e) { event({ kind: 'failed', id: next.id, page: next.page, why: e.message }, { data }); }
      fs.rmSync(next.file, { force: true });
      // a failed run is asked again by the worker's next tick, up to MAX_FAILS per save (then the review measures itself)
      try { afterEach?.(r); } catch { /* only a kick */ }
    }
  } finally { if (readJson(rf)?.pid === process.pid) fs.rmSync(rf, { force: true }); }
  return 'done';
}

/**
 * The worker's tick (no AI): for every open PAGE REVIEW line of a queue card that may start except for its check, a
 * request; runners start for the sites with requests. lines = parseInbox lines; reviewReady(l) = the worker would
 * start the line now if the check were there. -> [{ card, page, state }]
 */
export function ensureChecks(lines, { cfg, data = DATA_DIR, reviewReady = () => true, kick = kickRunners } = {}) {
  const out = [];
  for (const l of lines) {
    if (!l.open || l.job !== 'review' || !l.card || !l.page || l.claimed || !queueOn(cfg, l.card)) continue;
    if (/-- LEFT FOR /.test(l.text)) continue;
    if (!reviewReady(l)) continue;
    const st = checkState(l.card, l.page, { data });
    if (st.fresh || st.gaveUp) continue;
    out.push({ card: l.card, page: l.page, state: request(l.card, l.page, { why: `PAGE REVIEW line ${l.index + 1}`, data }) });
  }
  // a queued check whose review is no longer ready (a fix round of the page came first: its save would make the check
  // old at once, and the check would hold the site's heavy line the builder needs) is dropped; it is asked again later
  const want = new Set(out.map((o) => `${o.card}--${o.page}`));
  const cards = new Set(lines.filter((l) => l.card && queueOn(cfg, l.card)).map((l) => l.card));
  for (const host of hostsWithRequests({ data })) {
    for (const r of requestsOf(host, { data })) {
      if (!cards.has(r.id) || want.has(`${r.id}--${r.page}`)) continue;
      fs.rmSync(r.file, { force: true }); event({ kind: 'drop', id: r.id, page: r.page, why: 'its review is not ready (a fix round of the page comes first)' }, { data });
    }
  }
  if (out.length || hostsWithRequests({ data }).length) kick({ data });
  return out;
}

/** The lines a review session gets about its check (prompt part). */
export function reviewCheckNote(st) {
  const r = st.result;
  if (!st.fresh) return [
    `THE CHECK QUEUE COULD NOT CHECK THIS PAGE (${st.why}): measure it yourself the old way (finish-page.mjs check, then review-page.mjs).`,
  ];
  return [
    'THE CHECK IS ALREADY DONE (check queue, plain code, owner 16 Dec 2026): DO NOT run finish-page.mjs check or',
    'review-page.mjs yourself, and never write a wait loop for a check. Read these (newer than the page\'s last save):',
    `  finish check: ${r.finish.file} (checked ${r.finish.checkedAt}; ${r.finish.open} open item(s), ${r.finish.pageOpen ?? '?'} of this page)`,
    `  review sheet: ${r.sheet.file} (made ${r.sheet.at}; ${r.sheet.off ?? '?'} OFF line(s); crops in pages/finish/${r.sheet.name}-review-crops/)`,
    `  the page's last save before the check: ${r.lastSaveAtStart?.at ?? 'none recorded'}${r.lastSaveAtStart ? ` (${r.lastSaveAtStart.from})` : ''}`,
    'Put "check": "<the check-started time ' + r.startedAt + '>" in your review JSON. Everything else of the review is as before.',
  ];
}

/** The lines a fix-round session (a PAGE BUILD / CONTINUE BUILD of a queue card) gets. */
export const BUILD_QUEUE_NOTE = [
  'THE CHECK QUEUE RUNS THE FULL CHECKS (owner 16 Dec 2026, no AI waits): do NOT run finish-page.mjs check or',
  'review-page.mjs yourself (they refuse in this session). Check your own changes with the light tools (quick.mjs check',
  '<page> --shots, section by section). When your fixes are saved, mark your line DONE and finish: the queue checks the',
  'whole page by itself, then the separate review judges it from that check.',
];

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'request' && rest[0] && rest[1]) { const r = request(rest[0], rest[1], { why: rest[2] ?? 'by hand' }); console.log(`${rest[0]} ${rest[1]}: ${r}`); if (r === 'queued') console.log(`runner started for: ${kickRunners().join(', ') || '(already running)'}`); }
  else if (cmd === 'run') {
    const i = rest.indexOf('--host'); const hosts = i >= 0 ? [rest[i + 1]] : hostsWithRequests();
    for (const h of hosts) console.log(`${h}: ${await runHost(h)}`);
  } else if (cmd === 'status' && rest[0]) {
    const id = rest[0]; let pages = rest.slice(1);
    if (!pages.length) { try { pages = fs.readdirSync(path.join(DATA_DIR, 'clients', id, 'design', 'layout')).map((f) => /^([a-z0-9][\w-]*)\.built\.json$/.exec(f)?.[1]).filter(Boolean); } catch { /* none */ } }
    for (const p of pages) { const s = checkState(id, p); console.log(`${s.fresh ? 'FRESH' : s.gaveUp ? 'GAVE UP' : 'OLD  '} ${p}: ${s.why}${s.lastSave ? `; last save ${s.lastSave.at} (${s.lastSave.from})` : ''}`); }
    const host = hostOf(siteOfCard(id).site ?? ''); const q = requestsOf(host);
    console.log(`queued: ${q.map((r) => `${r.page} (${r.at})`).join(', ') || 'none'}; runner ${runnerAlive(host) ? 'RUNS' : 'off'}`);
  } else { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(8, 11).join('\n')); process.exit(2); }
}
