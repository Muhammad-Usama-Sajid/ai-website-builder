// THE PHONE APP (owner, 30 Nov 2026): the board as an installable app with a Claude chat and the PC status.
// The old board had no manifest, no service worker, no chat and no /api/pc-status: every test here fails on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { CHAT_ROLLOVER, appVersion, ensureChatCard, pcStatusCache, swBody } from '../server/phone-app.js';
import { report } from '../scripts/pc-status.mjs';
import { deadEnds } from '../scripts/board-flow-check.mjs';
import { QUICK, bubbleSide, chatKey, chatMessages, pkt, statusLine, waitingFor } from '../extension/js/chat-model.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'extension');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
/** Width and height of a PNG from its header. */
const pngSize = (file) => { const b = fs.readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

// ------------------------------------------------------------------ install (manifest, icons, page head)

test('the manifest makes the board an app: name, start page, full screen, theme colours, icons that exist', () => {
  const m = JSON.parse(read('extension/manifest.webmanifest'));
  assert.equal(m.name, 'Icynexis Board');
  assert.equal(m.short_name, 'Board');
  assert.equal(m.start_url, '/app/');
  assert.equal(m.scope, '/app/');
  assert.equal(m.display, 'standalone');
  assert.match(m.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(m.background_color, /^#[0-9a-f]{6}$/i);
  for (const size of [180, 192, 512]) {
    const file = path.join(APP, 'icons', `app-${size}.png`);
    assert.ok(fs.existsSync(file), `icons/app-${size}.png`);
    assert.deepEqual(pngSize(file), [size, size], `app-${size}.png is ${size} x ${size}`);
  }
  for (const icon of m.icons) assert.ok(fs.existsSync(path.join(APP, icon.src)), icon.src);
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && /maskable/.test(i.purpose ?? '')), 'a maskable icon for Android');
});

test('the board page can be added to the iPhone home screen and keeps clear of the notch and the home bar', () => {
  const html = read('extension/panel.html');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" href="icons\/app-180\.png">/);
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /name="apple-mobile-web-app-status-bar-style"/);
  assert.match(html, /name="apple-mobile-web-app-title" content="Board"/);
  assert.match(html, /name="theme-color"/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /css\/phone\.css/);
  assert.match(html, /id="chat-dialog"/);
  assert.match(html, /id="offline-note"/);
  const css = read('extension/css/phone.css');
  assert.match(css, /\.switcher \{ bottom: calc\(16px \+ env\(safe-area-inset-bottom\)\)/, 'the bottom bar sits above the home bar');
  assert.match(css, /@media \(max-width: 520px\)[\s\S]*\.board-head \{ flex-wrap: nowrap;/, 'the board header stays on one row on a phone');
});

test('the bottom bar has a Chat button that opens the chat', () => {
  const panels = read('extension/js/panels.js');
  assert.match(panels, /\['chat', 'comment', 'Chat'\]/);
  assert.match(panels, /key === 'chat'\) hooks\.openChat\(\)/);
  assert.match(read('extension/js/main.js'), /import \* as chat from '\.\/chat\.js'[\s\S]*chat\]\) module\.init\(\)[\s\S]*initPwa\(/);
});

// ------------------------------------------------------------------ service worker: network first, version, updates

/** Runs extension/sw.js in a sandbox; returns a function that answers one GET like the browser would. */
function loadSw({ online, cached }) {
  const handlers = {};
  const puts = [];
  const sandbox = {
    self: { addEventListener: (t, fn) => { handlers[t] = fn; }, skipWaiting() {}, location: { origin: 'https://pc.example' }, clients: { claim: async () => {}, matchAll: async () => [] } },
    caches: {
      keys: async () => [], delete: async () => true,
      open: async () => ({ put: async (req, res) => puts.push([req.url, res]) }),
      match: async (req) => cached[req.url] ?? undefined,
    },
    fetch: async (req) => { if (!online) throw new TypeError('Failed to fetch'); return { ok: true, from: 'network', url: req.url, clone() { return this; } }; },
    Response: class { constructor(body, init) { this.body = body; this.init = init; this.from = 'offline-page'; } },
    URL, Map, Date, console,
  };
  vm.createContext(sandbox);
  vm.runInContext(read('extension/sw.js'), sandbox);
  return {
    source: read('extension/sw.js'),
    puts,
    handlers,
    async get(url, mode = 'cors') {
      let answer = null;
      const event = { request: { url, method: 'GET', mode }, respondWith: (p) => { answer = p; }, waitUntil: () => {} };
      handlers.fetch(event);
      return answer ? await answer : 'browser';
    },
  };
}

test('sw.js is NETWORK FIRST: live data from the PC even when an old copy is saved', async () => {
  const sw = loadSw({ online: true, cached: { 'https://pc.example/api/jobs': { from: 'cache' }, 'https://pc.example/app/js/core.js': { from: 'cache' } } });
  assert.equal((await sw.get('https://pc.example/api/jobs')).from, 'network');
  assert.equal((await sw.get('https://pc.example/app/js/core.js')).from, 'network');
  assert.ok(sw.puts.some(([u]) => u.endsWith('/app/js/core.js')), 'the new copy is saved for offline use');
});

test('sw.js uses the saved copy ONLY when the PC cannot be reached; a page load gets the offline page', async () => {
  const sw = loadSw({ online: false, cached: { 'https://pc.example/api/jobs': { from: 'cache' } } });
  assert.equal((await sw.get('https://pc.example/api/jobs')).from, 'cache');
  assert.equal((await sw.get('https://pc.example/app/', 'navigate')).from, 'offline-page');
  await assert.rejects(sw.get('https://pc.example/api/pc-status'), /Failed to fetch/, 'status is never an old copy');
});

test('sw.js has a VERSION, takes a new version at once, and never touches changes (POST)', async () => {
  const sw = loadSw({ online: true, cached: {} });
  assert.match(sw.source, /const VERSION = '[\w.-]+';/);
  assert.match(sw.source, /skipWaiting\(\)/);
  assert.match(sw.source, /clients\.claim\(\)/);
  let answered = false;
  sw.handlers.fetch({ request: { url: 'https://pc.example/api/jobs/x/comments', method: 'POST' }, respondWith: () => { answered = true; } });
  assert.equal(answered, false);
  const pwa = read('extension/js/pwa.js');
  assert.match(pwa, /register\('sw\.js', \{ scope: '\.\/' \}\)/);
  assert.match(pwa, /controllerchange[\s\S]*reload/);
});

test('sw.js is served fresh (no-cache) with the version of the board files: a changed board file = an update', () => {
  const src = read('server/index.js');
  assert.match(src, /rel === 'sw\.js'[\s\S]{0,200}swBody\([\s\S]{0,200}'Cache-Control': 'no-cache'/);
  assert.match(src, /'\.webmanifest': 'application\/manifest\+json/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-version-'));
  fs.writeFileSync(path.join(dir, 'a.js'), 'one');
  fs.writeFileSync(path.join(dir, 'sw.js'), 'x');
  const v1 = appVersion(dir);
  fs.writeFileSync(path.join(dir, 'sw.js'), 'x changed'); // sw.js itself is not counted
  assert.equal(appVersion(dir), v1);
  fs.writeFileSync(path.join(dir, 'a.js'), 'one, changed');
  const v2 = appVersion(dir);
  assert.notEqual(v2, v1);
  assert.equal(swBody('const VERSION = 1;\n', v2), `const VERSION = 1;\n// board files: ${v2}\n`);
});

// ------------------------------------------------------------------ /api/pc-status

const SAMPLE = {
  now: '2026-11-30T12:00:00.000Z', lastStart: '2026-11-30T04:00:00.000Z', uptimeHours: 8, unexpectedPowerOffs3Days: 1,
  powerEvents: [{ at: '2026-11-29T21:25:00.000Z', id: 41, kind: 'UNEXPECTED POWER-OFF (no clean shutdown)' }],
  cpuPercent: 12, freeMemoryGB: 9, memoryGB: 32, onCharger: true, batteryPct: 100, freeDiskGB: { C: 50, D: 200 },
  running: [{ what: 'website tool: board server', pid: 1, since: '2026-11-30T04:01:00.000Z' }, { what: 'website build chain', pid: 2, since: '2026-11-30T05:00:00.000Z' }],
  workers: { main: null, replies: null }, lastTrelloSync: '2026-11-30T11:30:00.000Z', openLines: [], cutByRestart: [],
};

test('/api/pc-status gives collect() + the plain report, kept 60 s, one run at a time', async () => {
  let runs = 0;
  let t = 0;
  const get = pcStatusCache({ run: async () => { runs++; return structuredClone(SAMPLE); }, report, now: () => t });
  const [a, b] = await Promise.all([get(), get()]);
  assert.equal(runs, 1, 'two callers at once share one run');
  for (const key of ['lastStart', 'powerEvents', 'running', 'openLines', 'cutByRestart', 'workers']) assert.ok(key in a, key);
  assert.match(a.report, /^PC STATUS at /);
  assert.equal(a.cached, false);
  assert.equal(b.lastStart, SAMPLE.lastStart);
  t = 30000;
  assert.equal((await get()).cached, true);
  assert.equal(runs, 1);
  t = 61000;
  assert.equal((await get()).cached, false);
  assert.equal(runs, 2);
  assert.equal((await get({ fresh: true })).cached, false, 'the Status button asks fresh');
  assert.equal(runs, 3);
});

test('a failed status run is an error for that request, and the next request tries again', async () => {
  let fail = true;
  const get = pcStatusCache({ run: async () => { if (fail) throw new Error('PowerShell did not answer'); return SAMPLE; }, report });
  await assert.rejects(get(), /PowerShell/);
  fail = false;
  assert.equal((await get()).lastStart, SAMPLE.lastStart);
});

test('the status strip: start time, real jobs (not the board itself), last power-off, in PKT', () => {
  assert.equal(statusLine(SAMPLE), 'PC on since 30 Nov, 09:00 PKT - 1 job running - last power-off 30 Nov, 02:25 PKT');
  assert.equal(statusLine({ ...SAMPLE, powerEvents: [], running: [] }), 'PC on since 30 Nov, 09:00 PKT - 0 jobs running - last power-off none in 3 days');
  assert.equal(statusLine({ ...SAMPLE, cutByRestart: ['a', 'b'] }), 'PC on since 30 Nov, 09:00 PKT - 1 job running - last power-off 30 Nov, 02:25 PKT - 2 cut off by the restart');
  assert.equal(statusLine(null), 'Reading the PC status...');
  assert.equal(pkt('2026-11-30T09:05:00Z', { date: false }), '14:05 PKT');
});

// ------------------------------------------------------------------ the chat card

function fakeStore() {
  const jobs = new Map();
  let n = 0;
  return {
    jobs,
    getJob: (id) => jobs.get(id) ?? null,
    listJobs: () => [...jobs.values()],
    createJob: (brief) => { const job = { id: `c${++n}`, brief, comments: [], archived: false }; jobs.set(job.id, job); return job; },
    saveJob: (job) => { jobs.set(job.id, job); return job; },
    place: (job, listId) => { job.listId = listId; return job; },
    inboxList: 'inbox-list',
  };
}

test('the chat card is made ONCE on the Inbox board; a second call finds it (also without the saved id)', () => {
  const s = fakeStore();
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'chat-card-')), 'phone-app', 'chat.json');
  const a = ensureChatCard({ ...s, file });
  assert.equal(a.brief.businessName, 'Claude chat');
  assert.equal(a.listId, 'inbox-list');
  assert.equal(a.chat, true);
  assert.match(a.description, /pc-status\.mjs/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).cardId, a.id);
  assert.equal(ensureChatCard({ ...s, file }).id, a.id);
  fs.rmSync(file);
  assert.equal(ensureChatCard({ ...s, file }).id, a.id, 'found by chat:true');
  assert.equal(s.jobs.size, 1, 'no duplicate card');
  // the chat card is not website work: the board flow check finds no dead end on it (it has no Website section)
  assert.deepEqual(deadEnds({ hasSection: false, buttons: [], text: '' }), []);
});

test('a full chat card is archived (kept) and a new one starts - but never while the owner waits for an answer', () => {
  const s = fakeStore();
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'chat-card-')), 'chat.json');
  const a = ensureChatCard({ ...s, file });
  a.comments = Array.from({ length: CHAT_ROLLOVER }, (_, i) => ({ id: `m${i}`, at: `2026-11-30T10:${String(i % 60).padStart(2, '0')}:00Z`, text: 'x' }));
  a.comments.at(-1).by = 'owner';
  assert.equal(ensureChatCard({ ...s, file }).id, a.id, 'waiting for an answer: same card');
  a.comments.push({ id: 'answer', at: '2026-11-30T11:00:00Z', text: 'the answer' });
  const b = ensureChatCard({ ...s, file });
  assert.notEqual(b.id, a.id);
  assert.equal(s.jobs.get(a.id).archived, true, 'the old card is archived, not deleted');
  assert.equal(s.jobs.size, 2);
});

// ------------------------------------------------------------------ chat bubbles

test("the owner's messages (by: 'owner') are on the right, Claude's on the left, newest at the bottom", () => {
  assert.equal(bubbleSide({ by: 'owner', text: 'hi' }), 'right');
  assert.equal(bubbleSide({ text: 'answer' }), 'left');
  const job = { comments: [
    { id: '2', at: '2026-11-30T10:01:00Z', text: 'Got your comment. Claude is reading it and answers here in a few minutes.' },
    { id: '1', at: '2026-11-30T10:00:00Z', text: 'What is running?', by: 'owner' },
  ] };
  const m = chatMessages(job);
  assert.deepEqual(m.map((x) => [x.id, x.side, x.kind]), [['1', 'right', 'message'], ['2', 'left', 'ack']]);
});

test('"Claude is reading..." stays until a real answer (not the "Got your comment" note, not a status report)', () => {
  const owner = { id: 'q', at: '2026-11-30T10:00:00Z', text: 'Did the PC restart?', by: 'owner' };
  const ack = { id: 'a', at: '2026-11-30T10:00:20Z', text: 'Got your comment. Claude is reading it and answers here in a few minutes.' };
  const facts = { id: 'f', at: '2026-11-30T10:00:30Z', text: 'PC STATUS at 30/11/2026, 15:00:30 PKT\n- PC started: ...' };
  const answer = { id: 'r', at: '2026-11-30T10:01:00Z', text: 'Yes: the PC went off at 02:25 PKT.' };
  assert.equal(waitingFor(chatMessages({ comments: [owner] }))?.id, 'q');
  assert.equal(waitingFor(chatMessages({ comments: [owner, ack, facts] }))?.id, 'q');
  assert.equal(waitingFor(chatMessages({ comments: [owner, ack, answer] })), null);
  assert.equal(waitingFor(chatMessages({ comments: [] })), null);
  assert.notEqual(chatKey({ comments: [owner] }), chatKey({ comments: [owner, ack] }));
  assert.deepEqual(QUICK, ['What is running?', 'Did the PC restart?', 'Anything stuck?']);
});

test('the chat sends like the card window: a board comment from the owner (the reply worker answers it)', () => {
  const chat = read('extension/js/chat.js');
  assert.match(chat, /api\(`\/api\/jobs\/\$\{id\}\/comments`, \{ method: 'POST', body: \{ text, from: 'board' \} \}\)/);
  const index = read('server/index.js');
  assert.match(index, /parts\[1\] === 'pc-status'/);
  assert.match(index, /parts\[2\] === 'status'[\s\S]{0,200}addComment\(job, statusMessage\(s\.report\)\)/, 'the Status button is not an owner comment (no AI session)');
});
