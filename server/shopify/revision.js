// A Shopify REVISION: the owner's comments on the card, applied accurately to an existing store's theme,
// on a COPY, checked, shown before/after, and published only on the owner's click.
//   1. backup   : duplicate the live theme ("Backup …") and pull it; a second duplicate is the work copy
//   2. plan     : ONE Claude call reads the comments and the pulled theme (read-only) -> change list + exact edits
//   3. apply    : plain code applies the edits key by key / find-and-replace (never regenerates a file)
//   4. check    : JSON + section/setting checks + Theme Check (new problems only) + Dev MCP validate_theme;
//                 problems go back to Claude, at most 3 rounds
//   5. push     : only the changed files to the work copy, never deleting anything (cli.js refuses the live theme)
//   6. pictures : live vs work copy, desktop + phone
//   7. publish  : owner's click -> drift check of the live theme's JSON -> publish; "Undo" republishes the old one
// Owner's rules (2026-11-23): the tool does the mechanics, Claude only for the change list and fixes;
// on a TEST store (Avanti) nothing is ever published and no content is written.
import fs from 'node:fs';
import path from 'node:path';
import { claudeJson } from '../providers/claude.js';
import { cardInstructions } from '../design/compose.js';
import { addLog, jobDir, saveJob } from '../store.js';
import { config } from '../util.js';
import { buildCatalogue, checkTemplate, parseJsonc } from './catalogue.js';
import * as cli from './cli.js';
import { validateTheme } from './devmcp.js';
import { newOffenses, themeCheck } from './themecheck.js';

const MAX_FIX_ROUNDS = 3;
const THEME_LIMIT = 20;
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

/**
 * Names of the theme copies the tool makes in a client's store. Owner, 30 Nov 2026: "never name a theme 'site builder';
 * name it 'Custom build'" (the client sees these names in Shopify > Themes). kind: 'work' | 'backup' | 'test'.
 */
export function themeName(kind, at = stamp()) {
  if (kind === 'backup') return `Custom build backup ${at}`;
  if (kind === 'test') return `TEST Custom build ${at}`;
  return `Custom build ${at}`;
}
const dirs = (job) => {
  const root = path.join(jobDir(job.id), 'shopify');
  return { root, base: path.join(root, 'base'), work: path.join(root, 'work'), drift: path.join(root, 'drift'), shots: path.join(root, 'shots') };
};

// ---------------------------------------------------------------- files

function copyDir(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
}

function listFiles(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(dir, r));
    else out.push(r);
  }
  return out;
}

/** Shopify JSON files may start with a /* … *\/ notice; it is kept when the file is written back. */
function readJsonFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  const head = /^\s*\/\*[\s\S]*?\*\/\s*/.exec(text)?.[0] ?? '';
  return { head, data: parseJsonc(text.slice(head.length)) };
}
const writeJsonFile = (file, head, data) => fs.writeFileSync(file, `${head}${JSON.stringify(data, null, 2)}\n`);

// ---------------------------------------------------------------- 3. apply (plain code)

/**
 * Applies a change list to a theme folder. Every edit must apply exactly as written (a find text that is
 * missing or appears twice is an error), so nothing is changed by guesswork. Returns { files, problems }.
 */
export function applyChanges(themeDir, changes) {
  const touched = new Set();
  const problems = [];
  for (const ch of changes) {
    for (const [k, e] of (ch.edits ?? []).entries()) {
      const where = `change ${ch.id} edit ${k + 1} (${e.file})`;
      const rel = String(e.file ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!rel || rel.includes('..') || !/^(assets|blocks|config|layout|locales|sections|snippets|templates)\//.test(rel)) { problems.push({ where, message: `"${e.file}" is not a theme file path` }); continue; }
      const file = path.join(themeDir, rel);
      try {
        if (e.op === 'create') {
          if (fs.existsSync(file)) { problems.push({ where, message: 'create: the file already exists (use replace or set)' }); continue; }
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, e.content ?? '');
        } else if (!fs.existsSync(file)) {
          problems.push({ where, message: 'the file does not exist in the theme' }); continue;
        } else if (e.op === 'set' || e.op === 'remove') {
          const { head, data } = readJsonFile(file);
          const keys = (e.path ?? []).map(String);
          if (!keys.length) { problems.push({ where, message: `${e.op}: path is empty` }); continue; }
          let node = data;
          for (const key of keys.slice(0, -1)) {
            if (node[key] === undefined && e.op === 'set') node[key] = {};
            node = node[key];
            if (node === null || typeof node !== 'object') break;
          }
          if (node === null || typeof node !== 'object') { problems.push({ where, message: `${e.op}: path ${keys.join(' > ')} does not lead to an object` }); continue; }
          const last = keys.at(-1);
          if (e.op === 'remove') {
            if (Array.isArray(node)) node.splice(node.indexOf(last), node.includes(last) ? 1 : 0);
            else delete node[last];
          } else {
            let value;
            try { value = JSON.parse(e.value); } catch { problems.push({ where, message: `set: value is not JSON (${String(e.value).slice(0, 60)})` }); continue; }
            node[last] = value;
          }
          writeJsonFile(file, head, data);
        } else if (e.op === 'replace') {
          const text = fs.readFileSync(file, 'utf8');
          const find = String(e.find ?? '');
          const count = find ? text.split(find).length - 1 : 0;
          if (count !== 1) { problems.push({ where, message: `replace: the text to find appears ${count} times (it must appear exactly once): ${find.slice(0, 80)}` }); continue; }
          fs.writeFileSync(file, text.replace(find, () => String(e.replace ?? '')));
        } else if (e.op === 'append') {
          fs.appendFileSync(file, `\n${e.content ?? ''}\n`);
        } else { problems.push({ where, message: `unknown op "${e.op}"` }); continue; }
        touched.add(rel);
      } catch (err) {
        problems.push({ where, message: err.message.split('\n')[0] });
      }
    }
  }
  return { files: [...touched], problems };
}

// ---------------------------------------------------------------- 4. check (plain code + Dev MCP)

const baseChecks = new Map(); // base theme folder -> its Theme Check result (cleared when it is pulled again)

/** Problems the edits brought in (old problems of the store's theme are not counted). */
export async function checkChanges(baseDir, workDir, files) {
  const problems = [];
  const catalogue = buildCatalogue(workDir);
  for (const rel of files) {
    const file = path.join(workDir, rel);
    if (!fs.existsSync(file)) continue;
    if (rel.endsWith('.json')) {
      try { readJsonFile(file); } catch (err) { problems.push({ file: rel, message: `not valid JSON: ${err.message}` }); continue; }
      if (/^templates\/.+\.json$|^sections\/.+\.json$/.test(rel)) {
        const after = checkTemplate(fs.readFileSync(file, 'utf8'), catalogue).errors;
        const beforeFile = path.join(baseDir, rel);
        const before = fs.existsSync(beforeFile) ? checkTemplate(fs.readFileSync(beforeFile, 'utf8'), buildCatalogue(baseDir)).errors : [];
        const old = new Set(before.map((p) => `${p.where}|${p.message}`));
        for (const p of after) if (!old.has(`${p.where}|${p.message}`)) problems.push({ file: rel, message: `${p.where}: ${p.message}` });
      }
    }
  }
  // The original theme never changes during a revision: check it once (a big store theme takes minutes).
  const before = baseChecks.get(baseDir) ?? await themeCheck(baseDir);
  baseChecks.set(baseDir, before);
  const after = await themeCheck(workDir);
  for (const o of newOffenses(before, after).filter((x) => x.severity === 'error')) problems.push({ file: o.file, message: `${o.check}: ${o.message} (line ${o.line})` });
  const liquid = files.filter((f) => /\.(liquid|json)$/.test(f) && fs.existsSync(path.join(workDir, f)));
  if (liquid.length) {
    try {
      const v = await validateTheme(workDir, liquid);
      for (const p of v.problems.filter((x) => x.severity === 'error' && liquid.includes(String(x.file ?? '').replace(/\\/g, '/')))) problems.push({ file: p.file, message: `Shopify validator: ${p.message}` });
    } catch (err) { problems.push({ file: '(validator)', message: `Dev MCP could not check: ${err.message.split('\n')[0]}`, soft: true }); }
  }
  return problems;
}

// ---------------------------------------------------------------- 2. plan (the one Claude call)

const str = { type: 'string' };
const arr = (items) => ({ type: 'array', items });
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const PLACES = ['theme-setting', 'template', 'section-group', 'liquid', 'css', 'locale', 'content', 'admin'];
export const changeSchema = obj({
  summary: { ...str, description: 'two or three plain sentences for the studio owner: what will change' },
  changes: arr(obj({
    id: { ...str, description: 'c1, c2, …' },
    request: { ...str, description: "the owner's own words this change answers (quote them)" },
    where: { type: 'string', enum: PLACES, description: 'theme-setting = config/settings_data.json; template = templates/*.json; section-group = sections/*-group.json; liquid/css/locale = code files; content = products, pages, collections, menus (Admin, not the theme); admin = a store setting with no theme file' },
    explain: { ...str, description: 'one sentence: what exactly changes and where a visitor sees it' },
    edits: arr(obj({
      file: { ...str, description: 'theme-relative path, e.g. templates/index.json' },
      op: { type: 'string', enum: ['set', 'remove', 'replace', 'create', 'append'], description: 'set/remove: JSON key; replace: exact text, found once; create: new file; append: add to the end (CSS)' },
      path: { ...arr(str), description: 'set/remove only: the JSON keys from the top, e.g. ["sections","hero_x1","settings","heading"]; [] otherwise' },
      value: { ...str, description: 'set only: the new value as JSON text, e.g. "\\"Summer sale\\"" or "true" or "24"; "" otherwise' },
      find: { ...str, description: 'replace only: exact current text copied from the file, long enough to be unique; "" otherwise' },
      replace: { ...str, description: 'replace only: the new text; "" otherwise' },
      content: { ...str, description: 'create/append only: the file content; "" otherwise' },
    })),
    manual: { ...str, description: 'content/admin changes: the exact steps for the owner (or "" when edits do it)' },
  })),
  questions: arr({ ...str, description: 'only what cannot be done without the owner deciding (empty when none)' }),
});

function planPrompt(instructions, problems = null, previous = null) {
  return {
    system: 'You are the senior Shopify theme developer at a small web studio. You change live client stores, so every change is the smallest possible edit, exact, and checkable. You never rewrite or regenerate a file; you change only the keys or lines the request needs.',
    prompt: `The studio owner wrote these change requests for a client's Shopify store (oldest first):
${instructions.map((t) => `- ${t}`).join('\n')}

The store's current theme is in this folder (a copy; read anything you need with Read, Grep and Glob). Start with templates/*.json, sections/*-group.json, config/settings_data.json and config/settings_schema.json; read a section's .liquid file (its {% schema %}) before you set any of its settings, so every setting id and value you use exists there.

Return the change list:
- One change per request (or per part of a request). Quote the owner's words in "request".
- Theme editor content (headings, texts, images, colours, section order, which sections show) lives in templates/*.json, sections/*-group.json and config/settings_data.json: change it with "set"/"remove" on the exact JSON path, keeping every other key, id and the "order" arrays as they are. Adding a section = set its object under "sections" AND set the new "order" array.
- Code (Liquid, CSS, JS) only when the editor settings cannot do it: "replace" with an exact, unique piece of the current file. New CSS goes in a new assets file or appended to an existing custom CSS file, never by rewriting a big file.
- Use only section types, block types and setting ids that exist in this theme. Image settings need "shopify://shop_images/<file>" of an image already in the store: if the owner gave a new picture, put it in "manual" instead.
- Products, collections, pages, blog posts, menus, prices, stock, discounts, payments, shipping, domain: where = "content" or "admin" with exact steps in "manual" and no edits.
- Never touch: the checkout, settings you were not asked about, or anything the requests do not mention.
${problems ? `
YOUR PREVIOUS CHANGE LIST FAILED THESE CHECKS. Return the whole corrected change list (it is applied again to the original theme):
${problems.map((p) => `- ${p.file ?? p.where}: ${p.message}`).join('\n')}

PREVIOUS CHANGE LIST:
${JSON.stringify(previous)}` : ''}`,
    schema: changeSchema,
  };
}

export async function planChanges(themeDir, instructions, { problems = null, previous = null, model } = {}) {
  const { data, usage } = await claudeJson({ ...planPrompt(instructions, problems, previous), model: model ?? config.models?.revision?.model ?? config.models?.design?.model ?? 'opus', readDir: themeDir, timeoutMs: 1_200_000 });
  return { plan: data, usage };
}

/** Plan -> apply -> check, up to MAX_FIX_ROUNDS; the work folder is reset from the base copy each round. */
export async function planApplyCheck(baseDir, workDir, instructions, { log = () => {}, model } = {}) {
  let plan = null;
  let problems = null;
  let files = [];
  let calls = 0;
  for (let round = 1; round <= MAX_FIX_ROUNDS + 1; round++) {
    log(round === 1 ? 'Reading the requests and the theme (Claude, 1 call)' : `Fixing what the checks found (Claude, round ${round - 1} of ${MAX_FIX_ROUNDS})`);
    ({ plan } = await planChanges(baseDir, instructions, { problems, previous: plan, model }));
    calls++;
    copyDir(baseDir, workDir);
    const applied = applyChanges(workDir, plan.changes);
    files = applied.files;
    log(`Applied ${files.length} file(s): ${files.join(', ') || 'none'}`);
    const checked = files.length ? await checkChanges(baseDir, workDir, files) : [];
    problems = [...applied.problems.map((p) => ({ file: p.where, message: p.message })), ...checked.filter((p) => !p.soft)];
    if (!problems.length) return { plan, files, problems: [], soft: checked.filter((p) => p.soft), calls };
    log(`Checks found ${problems.length} problem(s): ${problems.slice(0, 3).map((p) => p.message).join(' | ')}`);
    if (round > MAX_FIX_ROUNDS) break;
  }
  return { plan, files, problems, calls };
}

// ---------------------------------------------------------------- 6. pictures

async function pictures(store, themeId, outDir, label, pathsToShoot = ['/']) {
  const { chromium } = await import('playwright-core');
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const shots = [];
  try {
    for (const [view, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      for (const p of pathsToShoot) {
        const url = `https://${cli.storeDomain(store)}${p}${themeId ? `${p.includes('?') ? '&' : '?'}preview_theme_id=${themeId}` : ''}`;
        try {
          await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
          // A password-protected store ("coming soon") shows its password page: enter the storefront
          // password (kept on this PC) once, then open the page again.
          const storePassword = cli.storeSettings(store).storePassword;
          if (/\/password/.test(page.url()) && storePassword) {
            await page.fill('input[type="password"]', storePassword);
            await Promise.all([page.waitForLoadState('networkidle').catch(() => {}), page.press('input[type="password"]', 'Enter')]);
            await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
          }
          await page.waitForTimeout(1500);
          const file = path.join(outDir, `${label}-${p === '/' ? 'home' : p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-${view}.jpg`);
          await page.screenshot({ path: file, type: 'jpeg', quality: 70, fullPage: true });
          shots.push({ label, path: p, view, file: path.basename(file) });
        } catch { /* a page that does not open is left out */ }
      }
      await ctx.close();
    }
  } finally { await browser.close(); }
  return shots;
}

const pathsFor = (files) => {
  const out = new Set(['/']);
  for (const f of files) {
    if (/^templates\/collection/.test(f)) out.add('/collections/all');
    if (/^templates\/cart/.test(f)) out.add('/cart');
    if (/^templates\/search/.test(f)) out.add('/search');
    if (/^templates\/list-collections/.test(f)) out.add('/collections');
  }
  return [...out].slice(0, 4);
};

// ---------------------------------------------------------------- the run on a card

function state(job) {
  job.shopify ??= {};
  job.shopify.revision ??= {};
  return job.shopify.revision;
}

function step(job, stage, message) {
  const r = state(job);
  r.stage = stage;
  saveJob(job);
  addLog(job, message);
}

/** Backup + work copy + plan + apply + check + push + pictures. Runs in the background. */
export async function runRevision(job, { extra = '' } = {}) {
  const r = state(job);
  const store = job.shopify?.store;
  const d = dirs(job);
  const log = (m) => addLog(job, m);
  try {
    if (!store) throw new cli.ShopifyError('Add the store address on the card first', { kind: 'refused' });
    const instructions = [...cardInstructions(job), ...(extra ? [extra] : [])];
    if (!instructions.length) throw new cli.ShopifyError('Write the changes you want in the card\'s description or comments first', { kind: 'refused' });

    step(job, 'connect', `Connecting to ${cli.storeDomain(store)}`);
    const list = await cli.themes(store);
    const live = list.find((t) => t.role === 'live' || t.role === 'main');
    if (!live) throw new cli.ShopifyError('The store has no live theme');
    const fresh = !r.workId || !list.some((t) => t.id === r.workId);
    if (fresh && list.length > THEME_LIMIT - 2) throw new cli.ShopifyError(`The store has ${list.length} of ${THEME_LIMIT} themes: the tool needs 2 free places (a backup and a work copy). Delete old unpublished copies first.`, { kind: 'limit' });

    if (fresh) {
      // A TEST store is never published to, so no backup copy is needed there: one work copy named
      // "TEST Custom build …" (owner's rule for Avanti, 2026-11-23: clearly a test; 30 Nov: never "site builder"), deleted after the test.
      const test = cli.isTestStore(store);
      step(job, 'backup', test ? `Test store: making one work copy of "${live.name}" (the live theme is never touched)` : `Backing up the live theme "${live.name}" (a copy in the store + a copy on this PC)`);
      const backup = test ? null : await cli.duplicate(store, live.id, themeName('backup'));
      const work = await cli.duplicate(store, live.id, themeName(test ? 'test' : 'work'));
      Object.assign(r, { liveId: live.id, liveName: live.name, backupId: backup?.id ?? null, workId: work.id, test, createdAt: new Date().toISOString() });
      saveJob(job);
      step(job, 'pull', 'Downloading the theme files');
      fs.rmSync(d.base, { recursive: true, force: true });
      baseChecks.delete(d.base);
      await cli.pull(store, work.id, d.base);
      step(job, 'before', 'Taking "before" pictures of the live store');
      r.before = await pictures(store, null, d.shots, 'before');
      saveJob(job);
    }

    step(job, 'plan', 'Working out the changes (Claude reads the requests and the theme, 1 call)');
    const out = await planApplyCheck(d.base, d.work, instructions, { log });
    job.usage ??= {};
    job.usage.claudeCalls = (job.usage.claudeCalls ?? 0) + out.calls;
    Object.assign(r, { plan: out.plan, files: out.files, problems: out.problems, soft: out.soft ?? [] });
    fs.writeFileSync(path.join(d.root, 'changes.json'), JSON.stringify({ plan: out.plan, files: out.files, problems: out.problems, at: new Date().toISOString() }, null, 2));
    if (out.problems.length) throw new cli.ShopifyError(`The changes still fail ${out.problems.length} check(s) after ${MAX_FIX_ROUNDS} fixes: ${out.problems.slice(0, 2).map((p) => p.message).join(' | ')}`, { kind: 'checks' });

    if (out.files.length) {
      step(job, 'push', `Uploading ${out.files.length} changed file(s) to the work copy (never the live theme)`);
      const pushed = await cli.push(store, r.workId, d.work, out.files);
      Object.assign(r, { previewUrl: pushed.previewUrl ?? `https://${cli.storeDomain(store)}/?preview_theme_id=${r.workId}`, editorUrl: pushed.editorUrl, pushIssues: pushed.issues });
      step(job, 'after', 'Taking "after" pictures of the work copy');
      r.after = await pictures(store, r.workId, d.shots, 'after', pathsFor(out.files));
    }
    Object.assign(r, { status: 'review', stage: null, finishedAt: new Date().toISOString(), error: null });
    saveJob(job);
    log(`Revision ready to review: ${out.plan.changes.length} change(s), ${out.files.length} file(s) on the work copy`);
  } catch (err) {
    Object.assign(r, { status: 'attention', stage: null, error: { message: err.message, kind: err.kind ?? 'error', link: err.link ?? null }, finishedAt: new Date().toISOString() });
    saveJob(job);
    addLog(job, `Revision stopped: ${err.message}`, 'error');
  }
}

export function startRevision(job, opts = {}) {
  const r = state(job);
  if (r.status === 'running') throw new Error('The revision is already running');
  Object.assign(r, { status: 'running', stage: 'queued', startedAt: new Date().toISOString(), error: null });
  saveJob(job);
  void runRevision(job, opts);
  return job;
}

/**
 * The owner approved: check the live theme for edits made since the copy (drift), then publish the work copy.
 * On a TEST store this stops before publishing (cli.publish refuses too).
 */
export async function publishRevision(job, { approvedBy, force = false }) {
  const r = state(job);
  const store = job.shopify?.store;
  const d = dirs(job);
  if (!r.workId) throw new Error('There is no work copy to publish');
  if (cli.isTestStore(store)) throw new cli.ShopifyError(`${cli.storeDomain(store)} is a test store: the tool never publishes there. The work copy stays unpublished for you to look at.`, { kind: 'refused' });
  const only = ['templates/*.json', 'sections/*.json', 'config/settings_data.json'];
  fs.rmSync(d.drift, { recursive: true, force: true });
  await cli.pull(store, r.liveId, d.drift, { only });
  const drifted = listFiles(d.drift).filter((f) => {
    const a = path.join(d.drift, f);
    const b = path.join(d.base, f);
    return !fs.existsSync(b) || fs.readFileSync(a, 'utf8') !== fs.readFileSync(b, 'utf8');
  });
  if (drifted.length && !force) {
    r.drift = drifted;
    saveJob(job);
    throw new cli.ShopifyError(`Someone changed the live theme since the copy was made (${drifted.slice(0, 4).join(', ')}). Publishing would undo those edits. Redo the revision, or publish anyway.`, { kind: 'drift' });
  }
  await cli.publish(store, r.workId, { approvedBy });
  Object.assign(r, { status: 'published', publishedAt: new Date().toISOString(), publishedBy: approvedBy, previousLiveId: r.liveId });
  saveJob(job);
  addLog(job, `Published the revision on ${cli.storeDomain(store)}; the old theme "${r.liveName}" is kept as the way back`);
  return r;
}

/** Deletes the work copy (e.g. after a test on Avanti). cli.remove refuses the live theme. */
export async function discardWorkCopy(job) {
  const r = state(job);
  if (!r.workId) throw new Error('There is no work copy');
  await cli.remove(job.shopify.store, r.workId);
  addLog(job, `Deleted the work copy (theme ${r.workId}) from ${cli.storeDomain(job.shopify.store)}`);
  job.shopify.revision = { history: [...(r.history ?? []), { ...r, history: undefined, discardedAt: new Date().toISOString() }].slice(-5) };
  saveJob(job);
  return job.shopify.revision;
}

/** Puts the old live theme back. */
export async function undoRevision(job, { approvedBy }) {
  const r = state(job);
  if (!r.previousLiveId) throw new Error('Nothing was published, so there is nothing to undo');
  await cli.publish(job.shopify.store, r.previousLiveId, { approvedBy });
  Object.assign(r, { status: 'undone', undoneAt: new Date().toISOString() });
  saveJob(job);
  addLog(job, 'Put the previous live theme back');
  return r;
}
