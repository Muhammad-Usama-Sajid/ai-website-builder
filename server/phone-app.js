// THE PHONE APP (owner, 30 Nov 2026: "an app of my board on the iPhone, with a CHAT inside it; I ask what is running,
// whether the PC switched off or restarted, whether work stopped; answers from reality; it updates itself").
// The app is the board itself, installed from the browser (extension/manifest.webmanifest + extension/sw.js).
// This file holds the server side:
//   - the chat card: ONE card "Claude chat" on the Inbox board; the chat = its comments. The owner's messages are
//     board comments (from: 'board'), so the reply worker answers them (server/owner-comments.js, auto-work.mjs).
//   - the PC status for the chat's status strip: scripts/pc-status.mjs --json in its OWN process (it runs PowerShell
//     for seconds; the board server never waits on it), kept 60 s.
//   - the app version: a short hash of the board's files, added to sw.js when it is served, so the phone app finds
//     a new version by itself whenever a board file changes.
// Guide: knowledge/PHONE-APP.md. Tests: test/phone-app.test.js.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DATA, ROOT } from './util.js';

export const CHAT_FILE = path.join(DATA, 'phone-app', 'chat.json');
export const CHAT_TITLE = 'Claude chat';
/** A card takes 300 comments (server/board.js); a new chat card starts before that. */
export const CHAT_ROLLOVER = 280;
export const CHAT_DESCRIPTION = [
  "The owner's chat with Claude from the phone app (the Chat button on the board). Not a client card.",
  'Each comment of the owner here is a question or an order about the WHOLE tool and this PC, not one client:',
  'what is running, whether the PC switched off or restarted, what stopped, what to do next.',
  'Answer here with node scripts/card-comment.mjs <this card id> "<answer>", in plain simple English.',
  'For the PC, running work, restarts and stopped work: run node scripts/pc-status.mjs first and answer only from it.',
].join('\n');

const BRIEF_KEYS = [
  'businessName', 'niche', 'location', 'goal', 'services', 'audience', 'tone', 'brandColors', 'facts',
  'referenceSites', 'notes', 'phone', 'email', 'address', 'hours', 'testimonials',
];

function readId(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).cardId ?? null; } catch { return null; }
}
function writeId(file, cardId) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ cardId, savedAt: new Date().toISOString() }, null, 2));
  fs.renameSync(`${file}.tmp`, file);
}

/**
 * The chat card: the one saved in data/phone-app/chat.json, else a card marked chat:true, else a new one on the
 * Inbox board. Never a second card on a second call. A card near the 300-comment limit (and not waiting for an
 * answer) is archived (never deleted) and a fresh one starts. `deps` are the store / list functions (swapped in tests).
 * Returns the card.
 */
export function ensureChatCard({ getJob, listJobs, createJob, saveJob, place, inboxList, file = CHAT_FILE }) {
  let job = getJob(readId(file) ?? '');
  if (!job || job.archived) job = listJobs().find((j) => j.chat === true && !j.archived) ?? null;
  const last = job?.comments?.at(-1);
  if (job && (job.comments?.length ?? 0) >= CHAT_ROLLOVER && last?.by !== 'owner') {
    job.archived = true;
    saveJob(job);
    job = null;
  }
  if (!job) {
    const brief = Object.fromEntries(BRIEF_KEYS.map((k) => [k, '']));
    brief.businessName = CHAT_TITLE;
    job = createJob(brief);
    job.chat = true;
    job.description = CHAT_DESCRIPTION;
    place(job, inboxList, null, { top: true });
    saveJob(job);
  }
  if (readId(file) !== job.id) writeId(file, job.id);
  return job;
}

/** Plain-text status report as a chat message (no AI): the facts of scripts/pc-status.mjs report(). */
export const statusMessage = (reportText) => String(reportText ?? '').trim();

/** Runs `node scripts/pc-status.mjs --json` in its own process; resolves the parsed collect() result. */
export function runPcStatus({ timeout = 90000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(ROOT, 'scripts', 'pc-status.mjs'), '--json'],
      { cwd: ROOT, timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
        if (err) return reject(new Error(`The PC status could not be read: ${err.message.split('\n')[0]}`));
        try { resolve(JSON.parse(stdout)); } catch { reject(new Error('The PC status answer could not be read')); }
      });
  });
}

/**
 * The PC status with a 60 s cache. One run at a time: callers during a run share it. `run` gives collect()'s result,
 * `report` turns it into the plain text. Returns { ...collect(), report, fetchedAt, cached }.
 */
export function pcStatusCache({ run = runPcStatus, report, ttl = 60000, now = () => Date.now() } = {}) {
  let value = null;
  let at = 0;
  let running = null;
  return async function get({ fresh = false } = {}) {
    if (!fresh && value && now() - at < ttl) return { ...value, cached: true };
    if (!running) {
      running = (async () => {
        try {
          const s = await run();
          value = { ...s, report: report ? report(s) : '', fetchedAt: new Date(now()).toISOString() };
          at = now();
          return value;
        } finally {
          running = null;
        }
      })();
    }
    return { ...(await running), cached: false };
  };
}

/** A short hash of every file of the board app (names, sizes, change times); sw.js itself not counted. */
export function appVersion(dir) {
  const h = crypto.createHash('sha1');
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name !== 'sw.js') {
        const st = fs.statSync(f);
        h.update(`${path.relative(dir, f)}|${st.size}|${st.mtimeMs}\n`);
      }
    }
  };
  walk(dir);
  return h.digest('hex').slice(0, 12);
}

/** sw.js as served: the file plus a line with the app version, so a changed board file = a new service worker. */
export const swBody = (text, version) => `${String(text).replace(/\s*$/, '')}\n// board files: ${version}\n`;
