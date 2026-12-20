import fs from 'node:fs';
import path from 'node:path';
import { CLIENTS, config, newId, readJson, writeJson } from './util.js';

/** Stage outputs, in pipeline order. Clearing one clears everything after it. */
export const ARTIFACTS = ['card', 'intake', 'strategy', 'draft', 'final', 'spec'];

const jobs = new Map();

export const jobDir = (id) => path.join(CLIENTS, id);
const jobFile = (id) => path.join(jobDir(id), 'job.json');
const artifactFile = (id, name) => path.join(jobDir(id), `${name}.json`);

// When each card file was last read or written by the server, so a change made by a script shows on the board.
const fileTimes = new Map();
const fileTime = (id) => {
  try {
    return fs.statSync(jobFile(id)).mtimeMs;
  } catch {
    return null;
  }
};

function readCard(dirName) {
  const before = fileTime(dirName);
  const job = readJson(jobFile(dirName));
  // 1 Dec 2026: a folder without a brief is no card (test/design-file.test.js writes one for a moment; the board took
  // it in, saved it back after the test deleted it, and the whole board list failed on job.brief.businessName).
  if (!job?.id || !job.brief) return null;
  // Fields added after the first version; older cards get sensible defaults.
  job.comments ??= [];
  job.labels ??= [];
  job.assignees ??= [];
  job.due ??= '';
  job.order ??= 0;
  job.palette ??= readJson(artifactFile(job.id, 'spec'))?.brand?.palette ?? null;
  fileTimes.set(job.id, before);
  return job;
}

/**
 * Cards created or changed on disk by a script (not through the server) are taken in, so the board stays up to
 * date while Claude works (owner, 28 Nov 2026). Returns the cards that were added or changed.
 */
export function syncFromDisk() {
  const changed = [];
  if (!fs.existsSync(CLIENTS)) return changed;
  for (const entry of fs.readdirSync(CLIENTS, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const time = fileTime(entry.name);
    if (time === null || fileTimes.get(entry.name) === time) continue;
    const fresh = readCard(entry.name);
    if (!fresh) continue; // half written: tried again on the next check
    const held = jobs.get(fresh.id);
    if (held) {
      // Same object, new content: code that still holds this card sees the change too.
      for (const key of Object.keys(held)) if (!(key in fresh)) delete held[key];
      Object.assign(held, fresh);
      changed.push(held);
    } else {
      jobs.set(fresh.id, fresh);
      changed.push(fresh);
    }
  }
  return changed;
}

export function loadJobs() {
  fs.mkdirSync(CLIENTS, { recursive: true });
  for (const entry of fs.readdirSync(CLIENTS, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const job = readCard(entry.name);
    if (!job) continue;
    if (job.status === 'generating' || job.status === 'queued') {
      // The tool was closed mid-run. Do not spend model usage again without being asked.
      job.status = 'attention';
      job.attention = { kind: 'interrupted', message: 'The tool was closed while this was generating.', actions: ['retry'] };
    }
    jobs.set(job.id, job);
  }
}

export function listJobs() {
  // A card without a date (half written, made by a script) never breaks the whole board list (1 Dec 2026: /api/jobs answered 500).
  return [...jobs.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
}

export const getJob = (id) => jobs.get(id) ?? null;

export function saveJob(job) {
  job.updatedAt = new Date().toISOString();
  jobs.set(job.id, job);
  writeJson(jobFile(job.id), job);
  fileTimes.set(job.id, fileTime(job.id));
  return job;
}

export function createJob(brief) {
  const now = new Date().toISOString();
  const job = {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    status: 'new',
    stage: null,
    template: config.template ?? 'atelier',
    brief,
    options: { draftWith: null, feedback: '' },
    attention: null,
    log: [],
    usage: { claudeCalls: 0, claudeOutputTokens: 0, geminiCalls: 0, localCalls: 0 },
    build: { siteUrl: '' },
    comments: [],
    description: '',
    checklists: [],
    labels: [],
    assignees: [],
    due: '',
    archived: false,
    complete: false,
    start: '',
    dueTime: '',
    reminder: -1,
    recurring: '',
    remindedFor: '',
    cover: null,
    attachments: [],
    watching: false,
    isTemplate: false,
    // The caller puts the card into a list, which sets these two.
    listId: null,
    order: 0,
    palette: null,
  };
  return saveJob(job);
}

export function deleteJob(id) {
  jobs.delete(id);
  // Only ever remove a folder that sits directly inside data/clients.
  const dir = jobDir(id);
  if (path.dirname(dir) === CLIENTS && /^[a-z0-9]+$/.test(id)) fs.rmSync(dir, { recursive: true, force: true });
}

export const readArtifact = (id, name) => readJson(artifactFile(id, name));
export const writeArtifact = (id, name, value) => writeJson(artifactFile(id, name), value);

/** Remove `from` and every later stage output so those stages run again. */
export function clearArtifactsFrom(id, from) {
  const start = ARTIFACTS.indexOf(from);
  if (start === -1) throw new Error(`Unknown stage "${from}"`);
  for (const name of ARTIFACTS.slice(start)) fs.rmSync(artifactFile(id, name), { force: true });
}

export function addLog(job, message, level = 'info') {
  job.log.push({ at: new Date().toISOString(), stage: job.stage, level, message });
  if (job.log.length > 200) job.log.splice(0, job.log.length - 200);
  saveJob(job);
}
