import fs from 'node:fs';
import { storeSnapshot } from '../squarespace/approvals.mjs';
import { startQuestion } from './start-questions.js';
import http from 'node:http';
import path from 'node:path';
import {
  BACKGROUNDS, BUILDER_BOARD, INBOX_BOARD, INBOX_LIST, LABEL_COLORS, RULE_ACTIONS, addBoard, addLabel, addList, addRule, boardCards, boardOfList,
  copyBoardShape, getList, listBoards, moveList, place, removeBoard, removeLabel, removeList, removeRule, requireBoard, roleList,
  setBoardImage, sortList, updateBoard, updateLabel, updateList, updateRule,
} from './lists.js';
import {
  addFileAttachment, addLinkAttachment, attachmentFile, backgroundFile, copyFiles, removeAttachment, removeBackground, renameAttachment,
  saveBackground,
} from './files.js';
import { renderPreview, reviewPanel } from './preview.js';
import { renderComponentsDemo } from './design/demo.js';
import { footerLines, photoFileFor } from './design/compose.js';
import { renderMockup } from './design/mockup.js';
import { claudeStatus } from './providers/claude.js';
import { geminiStatus, saveGeminiKey } from './providers/gemini.js';
import { renderSheet, renderTemplateGuide } from './sheet.js';
import { addLog, createJob, deleteJob, getJob, jobDir, listJobs, loadJobs, readArtifact, saveJob, syncFromDisk } from './store.js';
import { approveFreeDesign, isBlockListDesign } from './free-design.js';
import { askDesignChanges, buildInboxLine, inboxLine, isShopifyNew, oldRouteRefusal, openBuildLine, setKind, sharedBrowserUp, siteFromText, startWork } from './latest-method.js';
import { approvedCommand, deliveryApproved, homeBuildApproved } from './delivery-approval.js';
import { BUILD_REST, JOB } from './latest-method.js';
import { loadTemplate } from './template.js';
import {
  REMINDERS, REPEATS, addComment, reactComment, copyJob, editComment, finishJob, moveJob, removeComment, reopenJob, runRules, sendReminders,
  setArchived, setChecklists, setComplete, setCover, setDates, setDescription, setLabels, setTitle, upgradeCard,
} from './board.js';
import { addMember, listMembers, listNotifications, notify, removeMember, setAssignees } from './team.js';
import { HttpError, ROOT, config, newId, readJson } from './util.js';
import { appVersion, ensureChatCard, pcStatusCache, statusMessage, swBody } from './phone-app.js';
import { report as pcReport } from '../scripts/pc-status.mjs';
import { REMOTE_HOST, isRemote, makeGate } from './remote-gate.js';

const PORT = config.port ?? 4317;
const APP_DIR = path.join(ROOT, 'extension');
const LOCAL_HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};
const SAMPLE_PLAN = path.join(ROOT, 'server', 'design', 'sample-plan.json');
const gate = makeGate({ dir: path.join(ROOT, 'data', 'secrets') });

/** The Live view page: the builder's hidden browser, refreshed every 2 seconds, and its progress notes. */
const LIVE_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Builder live view</title>
<style>
:root{--bg:#f4f5f7;--card:#fff;--text:#1d2125;--muted:#5e6670;--line:#dfe3e8;--ok:#0f766e}
@media (prefers-color-scheme:dark){:root{--bg:#16181c;--card:#1f2228;--text:#e8eaed;--muted:#a9b0ba;--line:#2e333b;--ok:#2dd4bf}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,sans-serif}
header{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line);background:var(--card)}
h1{font-size:16px;margin:0}#state{font-weight:600}#state.on{color:var(--ok)}#age{color:var(--muted);margin-left:auto}
main{display:grid;grid-template-columns:minmax(0,3fr) minmax(260px,1fr);gap:16px;padding:16px}
@media (max-width:900px){main{grid-template-columns:1fr}}
.shot{background:var(--card);border:1px solid var(--line);border-radius:8px;overflow:hidden}.shot img{display:block;width:100%;height:auto}
.log{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px;font:12px/1.6 ui-monospace,Consolas,monospace;white-space:pre-wrap;max-height:80vh;overflow:auto}
.empty{padding:40px;text-align:center;color:var(--muted)}
#stop{font:600 13px system-ui;padding:7px 12px;border-radius:6px;border:1px solid #b42318;background:#b42318;color:#fff;cursor:pointer}
section.know{padding:0 16px 24px}section.know details{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 14px;margin-bottom:10px}section.know summary{font-weight:600;cursor:pointer}section.know li{margin:4px 0}section.know table{border-collapse:collapse;font-size:12px}section.know td,section.know th{padding:3px 10px 3px 0;text-align:left}
</style></head><body>
<header><h1>Builder live view</h1><span id="state">Waiting…</span><span id="age"></span><button id="stop" type="button" hidden>Stop the build</button></header>
<main><div class="shot"><img id="shot" alt="What the builder sees right now" hidden><div id="none" class="empty">Nothing is being built right now. When the builder runs, its screen shows here.</div></div>
<div class="log" id="log"></div></main>
<section class="know"><details><summary>The builder's rules</summary><div id="rules"></div></details><details><summary>What the builder has learned (<span id="nlessons">0</span> lessons)</summary><ol id="lessons"></ol><table id="steps"></table></details></section>
<script>
const img=document.getElementById('shot'),none=document.getElementById('none'),log=document.getElementById('log'),state=document.getElementById('state'),age=document.getElementById('age');
async function tick(){
  try{
    const s=await (await fetch('/live/status',{cache:'no-store'})).json();
    state.textContent=s.running?'Building (it keeps working while this page is closed)':'Not running';state.className=s.running?'on':'';document.getElementById('stop').hidden=!s.running;
    log.textContent=(s.lines||[]).join('\\n');log.scrollTop=log.scrollHeight;
    if(s.updatedAt){const secs=Math.round((Date.now()-Date.parse(s.updatedAt))/1000);age.textContent='updated '+secs+'s ago';}
    if(s.hasFrame){const n=new Image();n.onload=()=>{img.src=n.src;img.hidden=false;none.hidden=true;};n.src='/live/frame.jpg?t='+Date.now();}
  }catch{state.textContent='The tool is not answering';}
}
document.getElementById('stop').onclick=async()=>{if(!confirm('Stop the build at its next step? Unsaved work in the current section is not kept.'))return;await fetch('/api/live/stop',{method:'POST'});document.getElementById('stop').textContent='Stopping…';};
async function know(){try{const k=await (await fetch('/api/live/memory',{cache:'no-store'})).json();const esc=(t)=>String(t).replace(/[&<>]/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]);document.getElementById('rules').innerHTML='<p><strong>Never</strong></p><ul>'+k.rules.never.map((r)=>'<li>'+esc(r)+'</li>').join('')+'</ul><p><strong>Always</strong></p><ul>'+k.rules.always.map((r)=>'<li>'+esc(r)+'</li>').join('')+'</ul>';document.getElementById('nlessons').textContent=k.lessons.length;document.getElementById('lessons').innerHTML=k.lessons.map((l)=>'<li>'+esc(l.text)+'</li>').join('');document.getElementById('steps').innerHTML='<tr><th>Step</th><th>Worked</th><th>Failed</th><th>Retried</th><th>Usual time</th></tr>'+k.steps.map((x)=>'<tr><td>'+esc(x.name)+'</td><td>'+x.ok+'</td><td>'+x.failed+'</td><td>'+(x.retried||0)+'</td><td>'+(x.avgMs?Math.round(x.avgMs/1000)+'s':'')+'</td></tr>').join('');}catch{}}
know();setInterval(know,15000);tick();setInterval(tick,2000);
</script></body></html>`;
const BRIEF_KEYS = [
  'businessName', 'niche', 'location', 'goal', 'services', 'audience', 'tone', 'brandColors', 'facts',
  'referenceSites', 'notes', 'phone', 'email', 'address', 'hours', 'testimonials',
];
const REDO_FROM = { start: 'card', card: 'card', draft: 'draft', polish: 'final' };

/** Only the extension and this server's own pages may call the API. */
function allowedOrigin(origin) {
  if (!origin) return true; // same-origin navigation, curl
  return origin.startsWith('chrome-extension://') || LOCAL_HOSTS.some((host) => origin === `http://${host}`);
}

function send(res, status, body, type = 'application/json; charset=utf-8', headers = {}) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...headers });
  res.end(payload);
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000_000) throw new HttpError(413, 'Request too large');
  }
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON');
  }
}

function cleanBrief(input) {
  const brief = {};
  for (const key of BRIEF_KEYS) brief[key] = String(input?.[key] ?? '').trim().slice(0, 8000);
  // Only a name is needed to keep a card. The niche is asked for when a site is generated.
  if (!brief.businessName) throw new HttpError(400, 'A card needs a name');
  brief.businessName = brief.businessName.slice(0, 120);
  return brief;
}

function requireJob(id) {
  const job = getJob(id);
  if (!job) throw new HttpError(404, 'Client not found');
  return job;
}

function requireSpec(job) {
  const spec = readArtifact(job.id, 'spec');
  if (!spec) throw new HttpError(404, 'This client has not been generated yet');
  return spec;
}

/** Headers that make the browser save the page as a file a developer can be sent. */
function asDownload(url, job, kind) {
  if (!url.searchParams.has('download')) return {};
  const slug = job.brief.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'client';
  return { 'Content-Disposition': `attachment; filename="${slug}-${kind}.html"` };
}

/**
 * One page of a FREE design (?page=/about): Home as approved (free-design-proof.html), the others from
 * design/free-design-<slug>.html with the client's photos and logos inlined. Links between the pages ("/teams",
 * "/bloom-u#inquire") are pointed back at this route so the design can be clicked through like the real site.
 */
function freeDesignPage(job, page) {
  const pages = job.design.freePages ?? ['home'];
  let slug = page === '/' ? 'home' : String(page).replace(/^\/+|\/+$/g, '');
  if (!pages.includes(slug)) {
    if (job.design.freePages) return null;
    slug = 'home'; // older cards: only the Home design exists
  }
  const dir = path.join(jobDir(job.id), 'design');
  const proof = path.join(dir, 'free-design-proof.html');
  const file = slug === 'home' && fs.existsSync(proof) ? proof : path.join(dir, `free-design-${slug}.html`);
  if (!fs.existsSync(file)) return null;
  const photoFile = photoFileFor(job);
  // 15 Dec 2026: a picture used as a CSS background (url(img/hero.jpg)) is inlined too, else the board shows it empty.
  const inline = (name) => {
    const clean = name.replace(/&amp;/g, '&');
    const local = path.resolve(dir, clean);
    const f = local.startsWith(dir + path.sep) && fs.existsSync(local) ? local : photoFile(clean);
    return f && fs.existsSync(f) ? `data:${/\.png$/i.test(f) ? 'image/png' : /\.svg$/i.test(f) ? 'image/svg+xml' : 'image/jpeg'};base64,${fs.readFileSync(f).toString('base64')}` : null;
  };
  return fs.readFileSync(file, 'utf8')
    .replace(/url\((['"]?)(?!https?:|data:|#)([^)'"]+)\1\)/g, (m, q, name) => { const d = inline(name); return d ? `url(${q}${d}${q})` : m; })
    .replace(/(src=")(?!https?:|data:)([^"]+)"/g, (m, a, name) => {
      const clean = name.replace(/&amp;/g, '&');
      // A photo next to the design (img/hero.jpg), only inside the design folder; else a card photo or logo by name.
      const local = path.resolve(dir, clean);
      const inDesign = local.startsWith(dir + path.sep) && fs.existsSync(local);
      const f = inDesign ? local : photoFile(clean);
      return f && fs.existsSync(f) ? `${a}data:${/\.png$/i.test(f) ? 'image/png' : /\.svg$/i.test(f) ? 'image/svg+xml' : 'image/jpeg'};base64,${fs.readFileSync(f).toString('base64')}"` : m;
    })
    .replace(/href="\/([a-z0-9-]*)(#[\w-]+)?"/g, (m, p, hash = '') => `href="?page=${encodeURIComponent(`/${p}`)}${hash}"`);
}

let healthCache = { at: 0, value: null };
async function health(fresh = false) {
  if (fresh || Date.now() - healthCache.at > 30000) {
    const claude = await claudeStatus(); // the local model was taken out completely (owner, 2026-11-23)
    // The method the board starts (config.json "method", owner 28 Nov 2026: the latest method only).
    const method = { newSite: 'free-design', revision: 'quick', ...(config.method ?? {}) };
    healthCache = { at: Date.now(), value: { ok: true, method, providers: { gemini: geminiStatus(), claude } } };
  }
  return healthCache.value;
}

function serveStatic(res, urlPath) {
  const rel = decodeURIComponent(urlPath.replace(/^\/app\/?/, '')) || 'panel.html';
  const file = path.join(APP_DIR, rel);
  if (!file.startsWith(APP_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    throw new HttpError(404, 'Not found');
  }
  // The phone app's service worker (owner, 30 Nov 2026): never kept in a cache, and it carries the version of the
  // board's files, so the installed app finds every update of the board by itself (server/phone-app.js).
  if (rel === 'sw.js') {
    return send(res, 200, swBody(fs.readFileSync(file, 'utf8'), appVersion(APP_DIR)), TYPES['.js'], {
      'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/app/',
    });
  }
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
}

/** The PC status for the phone app's chat (scripts/pc-status.mjs in its own process, kept 60 s). */
const pcStatus = pcStatusCache({ report: pcReport });
const chatCard = () => ensureChatCard({ getJob, listJobs, createJob, saveJob, place, inboxList: INBOX_LIST });

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split('/').filter(Boolean);
  const { method } = req;

  if (method === 'GET' && parts.length === 0) {
    res.writeHead(302, { Location: '/app/' });
    return res.end();
  }
  if (method === 'GET' && parts[0] === 'app') return serveStatic(res, url.pathname);
  if (method === 'GET' && url.pathname === '/favicon.ico') return serveStatic(res, '/app/icons/icon48.png');

  if (method === 'GET' && parts[0] === 'preview' && parts[1]) {
    const job = requireJob(parts[1]);
    const download = asDownload(url, job, 'preview');
    // A downloaded copy stands alone, so it cannot link back to this PC.
    const standalone = Boolean(download['Content-Disposition']);
    const links = standalone ? {} : { sheetUrl: `/sheet/${job.id}`, editUrl: `/api/jobs/${job.id}/copy` };
    return send(res, 200, renderPreview(loadTemplate(job.template), requireSpec(job), links), TYPES['.html'], download);
  }
  if (method === 'GET' && parts[0] === 'sheet' && parts[1]) {
    const job = requireJob(parts[1]);
    return send(res, 200, renderSheet(loadTemplate(job.template), requireSpec(job)), TYPES['.html'], asDownload(url, job, 'build-sheet'));
  }
  if (method === 'GET' && parts[0] === 'design' && parts[1] === 'components') {
    return send(res, 200, renderComponentsDemo(url.searchParams.get('theme') ?? 'joinery'), TYPES['.html']);
  }
  // Live view of the builder: what its hidden browser sees, refreshed every 2 seconds, plus its progress notes.
  if (method === 'GET' && parts[0] === 'live' && !parts[1]) {
    return send(res, 200, LIVE_PAGE, TYPES['.html']);
  }
  if (method === 'GET' && parts[0] === 'live' && parts[1] === 'frame.jpg') {
    const file = path.join(ROOT, 'data', 'editor-map', 'live.jpg');
    if (!fs.existsSync(file)) throw new HttpError(404, 'Nothing to show yet');
    return send(res, 200, fs.readFileSync(file), TYPES['.jpg'], { 'Cache-Control': 'no-store' });
  }
  if (method === 'GET' && parts[0] === 'live' && parts[1] === 'status') {
    return send(res, 200, JSON.stringify(readJson(path.join(ROOT, 'data', 'editor-map', 'live.json')) ?? { running: false, lines: [] }), undefined, { 'Cache-Control': 'no-store' });
  }
  // Stop the running build safely (it stops at its next step; unsaved work stays unsaved).
  if (method === 'POST' && parts[0] === 'api' && parts[1] === 'live' && parts[2] === 'stop') {
    fs.mkdirSync(path.join(ROOT, 'data', 'builder'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'data', 'builder', 'STOP'), new Date().toISOString());
    return send(res, 200, JSON.stringify({ ok: true }));
  }
  // The builder's rules and memory (what it has learned), for the Live view.
  if (method === 'GET' && parts[0] === 'api' && parts[1] === 'live' && parts[2] === 'memory') {
    const { RULES } = await import('../squarespace/runtime.js');
    const mem = readJson(path.join(ROOT, 'data', 'builder', 'memory.json')) ?? { steps: {}, lessons: [] };
    const steps = Object.entries(mem.steps ?? {}).map(([name, v]) => ({ name, ...v })).sort((a, b) => (b.ok + b.failed) - (a.ok + a.failed));
    return send(res, 200, JSON.stringify({ rules: RULES, lessons: mem.lessons ?? [], steps, updatedAt: mem.updatedAt ?? null }));
  }
  // A client's design plan drawn as the Squarespace page would look (?page=/about). "sample" shows the test plan.
  if (method === 'GET' && parts[0] === 'design' && parts[1] === 'mockup' && parts[2]) {
    const sample = parts[2] === 'sample';
    const job = sample ? null : requireJob(parts[2]);
    // A FREE design (Claude designs the real page; owner, 2026-11-23) is served as it was drawn, one page per ?page=.
    if (!sample && job.design?.free) {
      const html = freeDesignPage(job, url.searchParams.get('page') ?? '/');
      if (html) return send(res, 200, html, TYPES['.html']);
      if (job.design.freePages) throw new HttpError(404, 'This page has no design yet');
    }
    const plan = sample ? readJson(SAMPLE_PLAN) : readArtifact(job.id, 'design')?.plan;
    if (!plan) throw new HttpError(404, 'This client has no design yet');
    const html = renderMockup(plan, {
      pageSlug: url.searchParams.get('page') ?? '/',
      siteName: sample ? 'Harlow & Reed Joinery' : job.brief.businessName,
      footerLines: sample ? ['Unit 4, Bedminster Works, Bristol', '0117 496 0123'] : footerLines(job.brief),
      ...(sample ? {} : { photoFile: photoFileFor(job) }),
    });
    return send(res, 200, html, TYPES['.html']);
  }
  if (method === 'GET' && parts[0] === 'design' && parts[1] === 'shots' && parts[2] && parts[3]) {
    const job = requireJob(parts[2]);
    if (!/^[a-z0-9-]+-(desktop|phone)\.jpg$/.test(parts[3])) throw new HttpError(404, 'Not found');
    const file = path.join(jobDir(job.id), 'design', parts[3]);
    if (!fs.existsSync(file)) throw new HttpError(404, 'Not found');
    return send(res, 200, fs.readFileSync(file), TYPES['.jpg']);
  }
  // A picture of a page the builder made from a design (data/copies/d-<client>-<page>/copy-desktop.jpg).
  if (method === 'GET' && parts[0] === 'built' && parts[1] && parts[2]) {
    if (!/^d-[a-z0-9]+-[a-z0-9-]+$/.test(parts[1]) || !/^copy-(desktop|phone)\.jpg$/.test(parts[2])) throw new HttpError(404, 'Not found');
    const file = path.join(ROOT, 'data', 'copies', parts[1], parts[2]);
    if (!fs.existsSync(file)) throw new HttpError(404, 'Not found');
    return send(res, 200, fs.readFileSync(file), TYPES['.jpg']);
  }
  if (method === 'GET' && parts[0] === 'template-guide') {
    return send(res, 200, renderTemplateGuide(loadTemplate(config.template ?? 'atelier')), TYPES['.html']);
  }

  if (parts[0] !== 'api') throw new HttpError(404, 'Not found');

  if (method === 'GET' && parts[1] === 'health') return send(res, 200, await health(url.searchParams.has('fresh')));
  if (method === 'POST' && parts[1] === 'providers' && parts[2] === 'gemini' && parts[3] === 'key') {
    const status = await saveGeminiKey((await readBody(req)).key);
    healthCache.at = 0;
    return send(res, 200, status);
  }
  if (parts[1] === 'notifications' && method === 'GET') {
    const boardId = url.searchParams.get('board');
    const jobIds = boardId ? new Set(boardCards(requireBoard(boardId)).map((job) => job.id)) : null;
    return send(res, 200, listNotifications(url.searchParams.get('since'), url.searchParams.get('job'), jobIds));
  }
  if (parts[1] === 'boards') return boardRoutes(req, res, url, parts);
  if (parts[1] === 'lists' && parts[2]) return listRoutes(req, res, parts);
  if (parts[1] === 'labels' && parts[2]) {
    if (method === 'PATCH') return send(res, 200, updateLabel(parts[2], await readBody(req)));
    if (method === 'DELETE') {
      removeLabel(parts[2]);
      for (const job of listJobs()) {
        if (job.labels.includes(parts[2])) {
          job.labels = job.labels.filter((id) => id !== parts[2]);
          saveJob(job);
        }
      }
      return send(res, 200, { ok: true });
    }
    throw new HttpError(404, 'Not found');
  }
  if (parts[1] === 'team') {
    if (method === 'GET' && parts.length === 2) return send(res, 200, listMembers());
    if (method === 'POST' && parts.length === 2) return send(res, 201, addMember(await readBody(req)));
    if (method === 'DELETE' && parts[2]) {
      removeMember(parts[2]);
      for (const board of listBoards()) {
        if (board.members.includes(parts[2])) updateBoard(board.id, { members: board.members.filter((m) => m !== parts[2]) }, { memberIds: listMembers().map((m) => m.id) });
      }
      return send(res, 200, { ok: true });
    }
    throw new HttpError(404, 'Not found');
  }
  // THE PHONE APP (owner, 30 Nov 2026): the status strip and the chat card (server/phone-app.js).
  if (method === 'GET' && parts[1] === 'pc-status' && parts.length === 2) {
    return send(res, 200, await pcStatus({ fresh: url.searchParams.has('fresh') }));
  }
  if (parts[1] === 'chat') {
    if (method === 'GET' && parts.length === 2) {
      const job = chatCard();
      return send(res, 200, { cardId: job.id, title: job.brief.businessName });
    }
    // "Status" button: the plain facts as a chat message, no AI (not the owner's message, so no reply session).
    if (method === 'POST' && parts[2] === 'status' && parts.length === 3) {
      const s = await pcStatus({ fresh: true });
      const job = chatCard();
      return send(res, 201, addComment(job, statusMessage(s.report)));
    }
    throw new HttpError(404, 'Not found');
  }
  if (parts[1] !== 'jobs') throw new HttpError(404, 'Not found');
  return cardRoutes(req, res, url, parts);
}

/** Copy every open card of a list into another list, keeping their order. */
function copyCards(fromListId, toListId, labelMap = null) {
  const cards = listJobs().filter((job) => job.listId === fromListId && !job.archived);
  for (const job of cards) {
    const copy = copyJob(job, { listId: toListId, title: job.brief.businessName, keep: { attachments: true }, labelMap, quiet: true });
    copyFiles(job, copy);
  }
  return cards.length;
}

async function boardRoutes(req, res, url, parts) {
  const { method } = req;
  const memberIds = () => listMembers().map((m) => m.id);
  if (method === 'GET' && parts.length === 2) {
    return send(res, 200, {
      boards: listBoards(), builder: BUILDER_BOARD, inbox: INBOX_BOARD, backgrounds: BACKGROUNDS, labelColors: LABEL_COLORS,
      ruleActions: RULE_ACTIONS, reminders: REMINDERS, repeats: REPEATS,
    });
  }
  if (method === 'POST' && parts.length === 2) {
    const body = await readBody(req);
    // From a template: a starter shape, or a copy of a board marked as a template.
    if (body.fromBoard) {
      const source = requireBoard(String(body.fromBoard));
      const { board, listMap, labelMap } = copyBoardShape(source.id, body.title);
      if (body.keepCards !== false) for (const [from, to] of listMap) copyCards(from, to, labelMap);
      return send(res, 201, board);
    }
    const starter = STARTERS[body.starter];
    if (body.starter && !starter) throw new HttpError(400, 'Unknown template');
    return send(res, 201, addBoard({ title: body.title, background: body.background, lists: starter?.lists, labels: starter?.labels?.() }));
  }
  const board = requireBoard(parts[2]);
  if (method === 'PATCH' && parts.length === 3) return send(res, 200, updateBoard(board.id, await readBody(req), { memberIds: memberIds() }));
  if (method === 'DELETE' && parts.length === 3) {
    const cards = boardCards(board);
    if (cards.some((job) => job.status === 'generating' || job.status === 'queued')) throw new HttpError(409, 'A site on this board is still generating');
    removeBoard(board.id); // refuses protected boards and boards that are not closed
    removeBackground(board);
    for (const job of cards) deleteJob(job.id);
    return send(res, 200, { ok: true });
  }
  if (method === 'POST' && parts[3] === 'copy') {
    const body = await readBody(req);
    const { board: copy, listMap, labelMap } = copyBoardShape(board.id, body.title);
    if (body.keepCards !== false) for (const [from, to] of listMap) copyCards(from, to, labelMap);
    return send(res, 201, copy);
  }
  if (method === 'POST' && parts[3] === 'lists') {
    const body = await readBody(req);
    return send(res, 201, addList(board.id, body.title, { after: body.after ? String(body.after) : null }));
  }
  if (method === 'POST' && parts[3] === 'labels') return send(res, 201, addLabel(board.id, await readBody(req)));
  if (parts[3] === 'rules') {
    if (method === 'POST' && parts.length === 4) return send(res, 201, addRule(board.id, await readBody(req), memberIds()));
    if (method === 'PATCH' && parts[4]) return send(res, 200, updateRule(board.id, parts[4], await readBody(req)));
    if (method === 'DELETE' && parts[4]) {
      removeRule(board.id, parts[4]);
      return send(res, 200, { ok: true });
    }
  }
  if (parts[3] === 'background') {
    if (method === 'POST') return send(res, 200, setBoardImage(board.id, await saveBackground(board.id, req)));
    if (method === 'GET') {
      const { file, headers } = backgroundFile(board);
      res.writeHead(200, { ...headers, 'Cache-Control': 'no-cache' });
      return fs.createReadStream(file).pipe(res);
    }
  }
  if (method === 'GET' && parts[3] === 'export') {
    // Everything on the board in one file, so it can be kept as a backup.
    const slug = board.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'board';
    return send(res, 200, JSON.stringify({ exportedAt: new Date().toISOString(), board, cards: boardCards(board), members: listMembers() }, null, 2), TYPES['.json'], {
      'Content-Disposition': `attachment; filename="${slug}-board.json"`,
    });
  }
  throw new HttpError(404, 'Not found');
}

async function listRoutes(req, res, parts) {
  const { method } = req;
  const list = getList(parts[2]);
  if (!list) throw new HttpError(404, 'List not found');
  const cards = () => listJobs().filter((job) => job.listId === list.id);
  if (method === 'PATCH' && parts.length === 3) return send(res, 200, updateList(list.id, await readBody(req)));
  if (method === 'POST' && parts[3] === 'move') {
    const body = await readBody(req);
    const target = body.board ? requireBoard(String(body.board)) : null;
    const from = boardOfList(list.id);
    moveList(list.id, body.before ? String(body.before) : null, target?.id ?? null);
    if (target && target !== from) {
      // Cards keep only the labels the new board has.
      for (const job of cards()) {
        job.labels = job.labels.filter((id) => target.labels.some((l) => l.id === id));
        saveJob(job);
      }
    }
    return send(res, 200, { ok: true });
  }
  if (method === 'POST' && parts[3] === 'copy') {
    const body = await readBody(req);
    const board = boardOfList(list.id);
    const copy = addList(board.id, body.title || `${list.title} (copy)`.slice(0, 60), { after: list.id });
    copyCards(list.id, copy.id);
    return send(res, 201, copy);
  }
  if (method === 'POST' && parts[3] === 'sort') {
    sortList(list.id, String((await readBody(req)).by ?? ''));
    return send(res, 200, { ok: true });
  }
  if (method === 'POST' && parts[3] === 'archive-cards') {
    const open = cards().filter((job) => !job.archived && job.status !== 'generating' && job.status !== 'queued');
    for (const job of open) {
      job.archived = true;
      saveJob(job);
    }
    return send(res, 200, { archived: open.map((job) => job.id) });
  }
  if (method === 'POST' && parts[3] === 'move-cards') {
    const target = getList(String((await readBody(req)).to ?? ''));
    if (!target || target.id === list.id) throw new HttpError(400, 'Choose another list to move the cards to');
    // Top to bottom, so the cards keep their order at the end of the target list.
    for (const job of cards().filter((card) => !card.archived)) moveJob(job, target.id, null);
    return send(res, 200, { ok: true });
  }
  if (method === 'DELETE' && parts.length === 3) {
    if (cards().some((job) => job.status === 'generating' || job.status === 'queued')) throw new HttpError(409, 'A site in this list is still generating');
    const doomed = cards();
    removeList(list.id); // refuses the builder's lists and the Inbox
    for (const job of doomed) deleteJob(job.id);
    return send(res, 200, { ok: true });
  }
  throw new HttpError(404, 'Not found');
}

async function cardRoutes(req, res, url, parts) {
  const { method } = req;
  if (parts.length === 2) {
    if (method === 'GET') return send(res, 200, listJobs());
    if (method === 'POST') {
      const body = await readBody(req);
      // A card made from a template card.
      if (body.template) {
        const template = requireJob(String(body.template));
        const copy = copyJob(template, { listId: body.listId ? String(body.listId) : template.listId, title: body.title ? String(body.title) : null, keep: { attachments: true } });
        copyFiles(template, copy);
        return send(res, 201, copy);
      }
      // A card typed straight into a list arrives as just a title.
      const brief = cleanBrief(body.brief ?? { businessName: body.title });
      const list = getList(String(body.listId ?? '')) ?? roleList('new');
      // Websites are built on the builder board only; elsewhere a card is a plain task.
      if (body.brief && boardOfList(list.id).id !== BUILDER_BOARD) throw new HttpError(400, 'Client sites are created on the Clients board');
      // "Save and generate" (the old AI copy method) is switched off (owner, 28 Nov 2026). Use Start on the card.
      if (body.start) throw new HttpError(410, 'The old method is switched off (owner, 28 Nov). Save the card, then use Start on it.');
      const job = createJob(brief);
      // Every new card has a kind; a card made on the board is a new website unless the form says otherwise.
      setKind(job, ['revision', 'shopify'].includes(body.kind) ? body.kind : 'new-site');
      // Typed-in cards go to the bottom of their list, like a list you are writing down.
      place(job, list.id, null, { top: !body.title || Boolean(body.top) });
      notify('moved', job, `Added to ${list.title}`);
      runRules(job, 'added');
      return send(res, 201, job);
    }
  }

  const job = requireJob(parts[2]);
  const action = parts[3];
  // THE OLD SLOW METHOD IS SWITCHED OFF (owner, 28 Nov 2026): Generate, grid design, old approve, copy and brand edits,
  // the old revision planner. They answer 410 with a plain message. The latest method starts with /start.
  const gone = oldRouteRefusal(method, action);
  if (gone) throw gone;

  if (!action) {
    if (method === 'GET') return send(res, 200, job);
    if (method === 'PATCH') {
      const body = await readBody(req);
      if (body.brief) job.brief = cleanBrief(body.brief);
      if (body.title !== undefined) setTitle(job, body.title);
      if (body.description !== undefined) setDescription(job, body.description);
      if (body.siteUrl !== undefined) job.build.siteUrl = String(body.siteUrl).trim().slice(0, 300);
      if (body.kind !== undefined) setKind(job, String(body.kind));
      if (['due', 'start', 'dueTime', 'reminder', 'recurring'].some((key) => body[key] !== undefined)) setDates(job, body);
      if (body.complete !== undefined) setComplete(job, body.complete);
      if (body.checklists !== undefined) setChecklists(job, body.checklists);
      if (body.labels !== undefined) setLabels(job, body.labels);
      if (body.assignees !== undefined) setAssignees(job, body.assignees);
      if (body.cover !== undefined) setCover(job, body.cover);
      if (body.watching !== undefined) job.watching = Boolean(body.watching);
      if (body.isTemplate !== undefined) job.isTemplate = Boolean(body.isTemplate);
      if (body.archived !== undefined) {
        setArchived(job, body.archived);
        // A restored card goes back to the top of the list it was in.
        if (!job.archived) return send(res, 200, place(job, job.listId, null, { top: true }));
      }
      return send(res, 200, saveJob(job));
    }
    if (method === 'DELETE') {
      if (job.status === 'generating' || job.status === 'queued') throw new HttpError(409, 'Wait until generating has finished before deleting');
      deleteJob(job.id);
      return send(res, 200, { ok: true });
    }
  }

  // THE ONE MAIN BUTTON (owner, 28 Nov 2026): start the LATEST method for the card's kind. New site: free design
  // (Home first, then the other pages, then the build); revision: checklist + backups + quick edits. The board only
  // orders the work: job.work, a comment, the right list and a line in data/trello-sync/inbox.md for Claude.
  if (method === 'POST' && action === 'start') {
    const r = startWork(job, { roleList });
    saveJob(job);
    notify('moved', job, `Started (latest method): ${r.step}`);
    return send(res, 200, { ...job, started: r });
  }
  if (method === 'POST' && action === 'duplicate') {
    const body = await readBody(req);
    const keep = { checklists: body.checklists !== false, labels: body.labels !== false, members: body.members !== false, dates: body.dates !== false, attachments: body.attachments !== false };
    const copy = copyJob(job, { listId: body.listId ? String(body.listId) : null, title: body.title ? String(body.title) : null, keep, asTemplate: Boolean(body.asTemplate) });
    if (keep.attachments) copyFiles(job, copy);
    return send(res, 201, copy);
  }
  // The design plan (read only). Making a grid design (POST) is the old method: refused above with 410.
  if (action === 'design' && method === 'GET') {
    const design = readArtifact(job.id, 'design');
    if (!design) throw new HttpError(404, 'This client has no design yet');
    return send(res, 200, { status: job.design ?? null, ...design });
  }
  // Shopify on a card (owner, 2026-11-23): platform + job kind, the store, "Connect store", and a REVISION
  // (comments -> change list -> work copy -> pictures -> approve -> publish / undo). See server/shopify/.
  if (action === 'shopify') {
    const shop = await import('./shopify/cli.js');
    const rev = await import('./shopify/revision.js');
    const sub = parts[4] ?? '';
    const view = () => {
      const s = job.shopify ?? {};
      let settings = {};
      try { settings = s.store ? shop.storeSettings(s.store) : {}; } catch { /* bad address */ }
      return { ...s, hasPassword: Boolean(settings.password), testStore: Boolean(settings.test), password: undefined };
    };
    if (method === 'GET' && !sub) return send(res, 200, view());
    if (method === 'PATCH' && !sub) {
      const body = await readBody(req);
      job.shopify ??= {};
      if (body.platform !== undefined) job.shopify.platform = body.platform === 'shopify' ? 'shopify' : 'squarespace';
      if (body.kind !== undefined) job.shopify.kind = body.kind === 'revision' ? 'revision' : 'new';
      // The card's kind follows (owner, 28 Nov 2026: the kind decides the panel).
      if (body.platform !== undefined || body.kind !== undefined) {
        job.kind = job.shopify.platform === 'shopify' ? 'shopify' : job.shopify.kind === 'revision' ? 'revision' : 'new-site';
      }
      if (body.madeBy !== undefined) job.shopify.madeBy = body.madeBy === 'us' ? 'us' : 'client';
      if (body.store !== undefined) job.shopify.store = String(body.store).trim() ? shop.storeDomain(body.store) : '';
      // The Theme Access password stays on this PC (data/secrets), never on the card.
      if (body.password !== undefined && job.shopify.store) shop.saveStoreSettings(job.shopify.store, { password: String(body.password).trim() || undefined });
      if (body.storePassword !== undefined && job.shopify.store) shop.saveStoreSettings(job.shopify.store, { storePassword: String(body.storePassword).trim() || undefined });
      saveJob(job);
      return send(res, 200, view());
    }
    if (method === 'POST' && sub === 'connect') {
      if (!job.shopify?.store) throw new HttpError(409, 'Add the store address first');
      const result = await shop.connectCheck(job.shopify.store);
      job.shopify.connection = { ...result, at: new Date().toISOString() };
      saveJob(job);
      return send(res, 200, view());
    }
    if (method === 'POST' && sub === 'revision') {
      const body = await readBody(req);
      const who = 'owner (board)';
      if (body.action === 'start') {
        if (body.fresh && job.shopify?.revision) job.shopify.revision = { history: [...(job.shopify.revision.history ?? []), { ...job.shopify.revision, history: undefined }].slice(-5) };
        rev.startRevision(job, { extra: String(body.extra ?? '').trim().slice(0, 20000) });
        return send(res, 202, view());
      }
      if (body.action === 'publish') { await rev.publishRevision(job, { approvedBy: who, force: Boolean(body.force) }); return send(res, 200, view()); }
      if (body.action === 'undo') { await rev.undoRevision(job, { approvedBy: who }); return send(res, 200, view()); }
      if (body.action === 'discard') { await rev.discardWorkCopy(job); return send(res, 200, view()); }
      throw new HttpError(400, 'Unknown revision action');
    }
    if (method === 'GET' && sub === 'shots' && parts[5]) {
      if (!/^(before|after)-[a-z0-9-]+-(desktop|phone)\.jpg$/.test(parts[5])) throw new HttpError(404, 'Not found');
      const file = path.join(jobDir(job.id), 'shopify', 'shots', parts[5]);
      if (!fs.existsSync(file)) throw new HttpError(404, 'Not found');
      return send(res, 200, fs.readFileSync(file), TYPES['.jpg']);
    }
  }
  // Building the design in Squarespace (practice site): a separate process, several pages at once.
  // Progress is in data/clients/<id>/build.json, written by squarespace/build-design.js.
  if (action === 'sqsp-build') {
    const file = path.join(jobDir(job.id), 'build.json');
    const now = readJson(file);
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    if (method === 'GET') {
      // A free design's build is ordered in the inbox: the panel says it was asked for and who has it.
      if (!now) return send(res, 200, { status: null, asked: job.design?.free ? openBuildLine(job) : null });
      const running = now.status === 'running' && !!now.pid && alive(now.pid);
      // A build whose process is gone without finishing (closed or stopped from outside) is "stopped", not an error.
      return send(res, 200, { ...now, running, status: now.status === 'running' && !running ? 'stopped' : now.status });
    }
    if (method === 'POST') {
      if (now?.status === 'running' && now.pid && alive(now.pid)) throw new HttpError(409, 'This site is already being built');
      const body = await readBody(req);
      // A FREE design or a BLOCK-LIST design (owner 4 Dec 2026: never the old build-card.js for it) is built by Claude
      // from its block lists (build-from-layout.mjs, BUILD_CHAIN). The button only orders it in the inbox (28 Nov 2026).
      if (job.design?.free || isBlockListDesign(job.id)) {
        if (!job.design.approved) throw new HttpError(409, 'Approve the design first.');
        const line = buildInboxLine(job);
        if (line) addComment(job, 'Build asked for on the board. Claude runs the build in the shared browser, one page at a time, and posts each finished page here.');
        return send(res, 200, { inbox: true, message: line ? 'Asked. Claude runs the build (shared browser, one page at a time).' : 'Already asked. Claude runs the build (shared browser, one page at a time).' });
      }
      if (!readArtifact(job.id, 'design')?.plan) throw new HttpError(409, 'There is no design to build yet. Use Start on the card.');
      // The fast page-data methods only run in the shared browser: no shared browser, no build (never the slow editor).
      if (!body.restoreStyles && !(await sharedBrowserUp())) {
        throw new HttpError(503, 'The shared browser is not running (127.0.0.1:9555), so the build does not start. Start it (squarespace/shared-browser.js 9555), then try again.');
      }
      const args = [path.join(ROOT, 'squarespace', body.restoreStyles ? 'build-design.js' : 'build-card.js'), job.id, '--parallel', '1']; // ONE writer per site (28 Nov: 4 at once stopped each other); build-card.js adds the fast page-data settings
      if (body.noPhone) args.push('--no-phone');
      if (body.restoreStyles) args.push('--restore-styles');
      const { spawn } = await import('node:child_process');
      const out = fs.openSync(path.join(jobDir(job.id), 'build.log'), 'a');
      const child = spawn(process.execPath, args, { cwd: ROOT, detached: true, stdio: ['ignore', out, out], windowsHide: true });
      child.unref();
      fs.closeSync(out);
      return send(res, 202, { started: true, pid: child.pid });
    }
  }
  if (method === 'POST' && action === 'sqsp-stop') {
    fs.writeFileSync(path.join(ROOT, 'data', 'builder', 'STOP'), new Date().toISOString());
    return send(res, 200, { stopping: true });
  }
  // The owner approves a free design on the board; Claude then builds it (server/free-design.js) with the latest
  // chain, ordered in the inbox.
  if (method === 'POST' && action === 'design-approve') {
    approveFreeDesign(job);
    // REAL APPROVALS (work order 3 W2 F, owner D7): every block list, look-kit CSS part and code part of the design he
    // approves is approved with it: a hash of each is stored (design/approved-snapshot.json)
    try { storeSnapshot(job.id); } catch (e) { addComment(job, `The approved-design snapshot could not be stored (${e.message}); new code / CSS parts then need an "OK ..." comment.`); }
    const shop = isShopifyNew(job);
    // ONE question round at the build start (owner 14 Dec 2026): "OK FAULTS all" asked once, not page by page later
    { const q = startQuestion(job, { shopify: shop }); if (q) { try { addComment(job, q); } catch { /* the card is full: the page-by-page ask still comes */ } } }
    job.work = { method: 'latest', kind: shop ? 'shopify' : 'new-site', step: 'build', requestedAt: job.design.approvedAt, site: shop ? job.shopify.store : job.build?.siteUrl || siteFromText(job.description) };
    saveJob(job);
    buildInboxLine(job);
    notify('moved', job, shop ? 'Design approved: build in Shopify' : 'Design approved: build in Squarespace');
    return send(res, 200, job);
  }
  // "Ask for design changes" (owner, 29 Nov 2026): the request goes on the card AND into Claude's inbox.
  if (method === 'POST' && action === 'design-changes') {
    const body = await readBody(req);
    const line = askDesignChanges(job, body.text);
    saveJob(job);
    notify('moved', job, 'Design changes asked for');
    return send(res, 200, { ...job, inboxLine: line });
  }
  if (method === 'POST' && action === 'reopen') return send(res, 200, reopenJob(job));
  if (method === 'POST' && action === 'done') return send(res, 200, finishJob(job));
  if (method === 'POST' && action === 'move') {
    const body = await readBody(req);
    const waiting = Boolean(job.deliveryReview) && !deliveryApproved(job);
    const homeWaiting = Boolean(job.homeBuildReview) && !homeBuildApproved(job);
    const moved = moveJob(job, String(body.to ?? ''), body.before ? String(body.before) : null);
    // The owner moved a card whose BUILT HOME waited for him back to Building: the other pages are built now.
    if (homeWaiting && homeBuildApproved(moved)) {
      addComment(moved, 'Built Home page approved by the owner (card moved to Building): the other pages are being built now.');
      inboxLine(moved, 'BUILD THE OTHER PAGES', BUILD_REST);
    }
    // The owner moved a card that waited for his approval to Done: the delivery goes out now (1 Dec 2026).
    if (waiting && deliveryApproved(moved)) {
      addComment(moved, 'Approved by the owner (card moved to Done): the delivery message is being sent to the partner\'s Trello.');
      inboxLine(moved, 'DELIVER (OWNER APPROVED)', `the owner approved the finished site on our board: run \`${approvedCommand(moved)}\` (it sends the kept delivery message to the partner's Trello and moves that card to "Preview is Ready"); nothing else. ${JOB.delivery}`);
    }
    return send(res, 200, moved);
  }
  if (action === 'comments') {
    if (method === 'POST' && parts.length === 4) {
      const body = await readBody(req);
      return send(res, 201, addComment(job, body.text, { byOwner: body.from === 'board' }));
    }
    if (method === 'PATCH' && parts[4]) {
      const body = await readBody(req);
      return send(res, 200, body.react !== undefined ? reactComment(job, parts[4], String(body.react)) : editComment(job, parts[4], body.text));
    }
    if (method === 'DELETE' && parts[4]) return send(res, 200, removeComment(job, parts[4]));
  }
  if (action === 'attachments') {
    if (method === 'POST' && parts.length === 4) {
      // A link arrives as JSON; anything else is the file itself.
      const isLink = String(req.headers['content-type'] ?? '').startsWith('application/json');
      const attachment = isLink ? addLinkAttachment(job, await readBody(req)) : await addFileAttachment(job, req);
      notify('moved', job, `Attached ${attachment.name}`, { attachmentId: attachment.id });
      return send(res, 201, attachment);
    }
    if (method === 'GET' && parts[4]) {
      const { file, headers } = attachmentFile(job, parts[4], url.searchParams.has('download'));
      res.writeHead(200, { ...headers, 'Cache-Control': 'no-cache' });
      return fs.createReadStream(file).pipe(res);
    }
    if (method === 'PATCH' && parts[4]) return send(res, 200, renameAttachment(job, parts[4], (await readBody(req)).name));
    if (method === 'DELETE' && parts[4]) {
      removeAttachment(job, parts[4]);
      return send(res, 200, { ok: true });
    }
  }
  throw new HttpError(404, 'Not found');
}

/** Board templates offered on the Templates page. */
const STARTERS = {
  kanban: { lists: ['Backlog', 'To do', 'Doing', 'Review', 'Done'] },
  website: {
    lists: ['Awaiting info', 'To do', 'In progress', 'Revision', 'Preview ready', 'Revisions completed', 'Delivered'],
    labels: () => [
      { id: newId(), name: 'Urgent', color: 'red' },
      { id: newId(), name: 'High priority', color: 'orange' },
      { id: newId(), name: 'Waiting on client', color: 'yellow' },
      { id: newId(), name: 'Revision', color: 'purple' },
      { id: newId(), name: 'Paid', color: 'green' },
      { id: newId(), name: 'Squarespace', color: 'grey' },
    ],
  },
  weekly: { lists: ['This week', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Done'] },
  content: {
    lists: ['Ideas', 'Writing', 'Editing', 'Scheduled', 'Published'],
    labels: () => [
      { id: newId(), name: 'Blog', color: 'green' },
      { id: newId(), name: 'Video', color: 'red' },
      { id: newId(), name: 'Social', color: 'blue' },
      { id: newId(), name: 'Email', color: 'purple' },
    ],
  },
};

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  try {
    // Refuse requests that reach us under another hostname (DNS rebinding) or from other sites.
    // The one public name (the phone, through the Cloudflare tunnel) must pass the password gate (remote-gate.js).
    const remote = isRemote(req);
    if (!LOCAL_HOSTS.includes(req.headers.host) && req.headers.host !== REMOTE_HOST) throw new HttpError(403, 'Forbidden');
    if (!allowedOrigin(origin) && !(remote && origin === `https://${REMOTE_HOST}`)) throw new HttpError(403, 'Forbidden');
    if (await gate.check(req, res, new URL(req.url, 'http://board.local'))) return;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-File-Name');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }
    await route(req, res);
  } catch (err) {
    // A Shopify refusal (live theme, test store, drift, sign-in) is an answer for the owner, not a crash.
    const status = err instanceof HttpError ? err.status : ['refused', 'drift', 'limit', 'login', 'verify', 'checks'].includes(err?.kind) ? 409 : 500;
    if (status === 500) console.error(new Date().toISOString(), req.method, req.url, err);
    if (!res.headersSent) send(res, status, { error: err.message });
    else res.end();
  }
});

// A bug in one request must never stop the tool for everything else.
process.on('uncaughtException', (err) => console.error(new Date().toISOString(), 'Unexpected error (the tool keeps running):', err));
process.on('unhandledRejection', (err) => console.error(new Date().toISOString(), 'Unexpected error (the tool keeps running):', err));

loadJobs();
for (const job of listJobs()) {
  const older = job.attachments === undefined; // saved before the latest card fields existed
  upgradeCard(job);
  if (older) saveJob(job);
  if (job.design?.status === 'running') {
    // The tool was closed while the design was being made.
    job.design = { ...job.design, status: 'attention', stage: null, attention: { kind: 'interrupted', message: 'The tool was closed while the design was being made.', actions: ['retry'] } };
    saveJob(job);
  }
}
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Is the tool already running?` : err);
  process.exit(1);
});
// Cards written by scripts (Claude's work) show on the board within two seconds, without a restart.
setInterval(() => {
  try {
    for (const job of syncFromDisk()) upgradeCard(job);
  } catch (err) {
    console.error(err);
  }
}, 2000).unref();
// Due-date reminders: checked every minute while the tool runs.
setInterval(() => {
  try {
    sendReminders();
  } catch (err) {
    console.error(err);
  }
}, 60000).unref();
sendReminders();
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Site builder running. Board: http://127.0.0.1:${PORT}/app/`);
  console.log('Leave this window open while you use the Chrome extension. Press Ctrl+C to stop.');
});
