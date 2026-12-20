// ONE SECTION, FINISHED ON DESKTOP AND PHONE (owner, 30 Nov 2026: "take one section and finalize it 100%, then the
// next; styles first; make it very fast; this is the default from now on" - archive/owner-rules/feedback-one-section-final.md).
// The mechanical part of a section in one command; Claude adds the desktop / order changes the numbers call for.
//
//   node squarespace/section-finish.mjs plan <clientId> <page> <n> [--dsec m] [--keep 1]
//        measures design section m (default n) vs built section n at 1440 and 390 (section-compare.mjs), reads the
//        built grid at both widths, and writes a DRAFT job pages/section-step/<page>-s<n>-a.json with
//          - the section's text colours from the design (recipes/text-colours.mjs, parts-check texts), and
//          - the phone places of the section tightened (recipes/phone-compact.mjs: boxes = their words, gaps 1 row),
//        plus <page>-s<n>-b.json with the fewer phone rows; both carry "compare" (quick.mjs refuses a save without it).
//        Claude then edits -a.json (desktop places, phone order, html) by the printed numbers.
//   node squarespace/section-finish.mjs save <clientId> <page> <n>     saves -a and -b (and any other <page>-s<n>-*.json made since the last save, by
//        passing them to quick-queue.sh) in ONE merged save (merge-jobs.mjs, 1 Dec 2026)
//   node squarespace/section-finish.mjs look <clientId> <page> <n> [--dsec m]
//        ONE picture of the section: design | built at 1440, design | built at 390 (pages/sections/<page>-s<n>-look.jpg)
//   node squarespace/section-finish.mjs done <clientId> <page> <n> "<what was looked at>"   (ledger pages/sections/<page>.json)
//   node squarespace/section-finish.mjs list <clientId> <page>
// The site and the public address come from data/clients/<id>/build.json (siteUrl) and its "publicBase" (or --base).
import { pacedEval } from './site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DATA } from '../server/util.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const args = process.argv.slice(2);
const opt = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const [cmd, clientId, page, nArg] = args;
const n = Number(nArg); const dsec = Number(opt('--dsec', nArg));
const C = path.join(DATA, 'clients', clientId ?? '-');
const build = (() => { try { return JSON.parse(fs.readFileSync(path.join(C, 'build.json'), 'utf8')); } catch { return {}; } })();
const SITE = (build.siteUrl ?? process.env.SQSP_SITE_URL ?? '').replace(/\/$/, '');
const BASE = (opt('--base') ?? build.publicBase ?? SITE).replace(/\/$/, '');
const urlId = `new-${page}` === build.pages?.[page]?.urlId ? build.pages[page].urlId : (build.pages?.[page]?.urlId ?? page);
const DESIGN = path.join(C, 'design', `free-design-${page}.html`);
const STEP = path.join(C, 'pages', 'section-step');
const SECS = path.join(C, 'pages', 'sections'); fs.mkdirSync(SECS, { recursive: true });
fs.mkdirSync(STEP, { recursive: true }); // a site whose first section step this is (1 Dec 2026, Bloom: ENOENT)
const jobFile = (k) => path.join(STEP, `${page}-s${n}-${k}.json`);
const ledgerFile = path.join(SECS, `${page}.json`);
const ledger = () => { try { return JSON.parse(fs.readFileSync(ledgerFile, 'utf8')); } catch { return {}; } };

async function readDoc() {
  const { createRequire } = await import('node:module');
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  const { openSite, pageDoc } = await import('./page-data-blocks.mjs');
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555');
  const { tab, cid } = await openSite(browser.contexts()[0], SITE, urlId);
  try { const r = await pacedEval(tab, pageDoc, { id: cid }); if (r.status !== 200) throw new Error(`HTTP ${r.status}`); return JSON.parse(r.text); } finally { await tab.close().catch(() => {}); }
}

async function plan() {
  const keep = Number(opt('--keep', 1));
  console.log(`== section ${n} of ${urlId} (design section ${dsec}) ==`);
  // 30 Nov: the two design comparisons, the two grid reads and the page data run side by side (one after another took
  // ~14 min for one section)
  const run = (w) => new Promise((res) => {
    const p = spawn(process.execPath, [path.join(HERE, 'section-compare.mjs'), SITE, urlId, DESIGN, String(dsec), String(n), String(w)]);
    let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; });
    const k = setTimeout(() => p.kill(), 300000); p.on('close', () => { clearTimeout(k); res(o); });
  });
  const { measure, compactSection, designHeightOf, builtHeightOf, phoneNotShorter } = await import('./recipes/phone-compact.mjs');
  const t0 = Date.now();
  const [c1440, c390, g1440, g390, doc] = await Promise.all([run(1440), run(390), measureAt(measure, 1440), measureAt(measure, 390), readDoc()]);
  console.log(`(measured in ${Math.round((Date.now() - t0) / 1000)} s)`);
  for (const [w, text] of [[1440, c1440], [390, c390]]) {
    const lines = String(text).split('\n').filter((l) => l && !/^part /.test(l));
    fs.writeFileSync(path.join(SECS, `${page}-s${n}-compare-${w}.txt`), lines.join('\n'));
    console.log(lines.filter((l) => /^section compare|<<|NOT FOUND|not in the design/.test(l)).map((l) => l.slice(0, 170)).join('\n'));
  }
  const grids = {};
  for (const [w, secs] of [[1440, g1440], [390, g390]]) {
    const s = secs[n - 1]; grids[w] = s;
    console.log(`-- built grid at ${w}: ${s.height}px, rows ${s.grid?.rows}, row ${s.grid?.base}+${s.grid?.gap}`);
    for (const x of (s.blocks ?? []).filter((q) => !q.hidden).sort((p, q) => p.cells.r1 - q.cells.r1)) console.log(`   ${x.id.split('_').pop().padEnd(7)} ${x.type.padEnd(6)} c${x.cells.c1}-${x.cells.c2} r${x.cells.r1}-${x.cells.r2} own ${x.own ? x.own.h : '-'}`);
  }

  const { gridSections } = await import('./recipes/image-cards.mjs');
  const sec = gridSections(doc)[n - 1];
  const blocks = new Map();
  // colours of this section from the parts check's design texts (when there is one)
  const gate = path.join(C, 'pages', 'gate', `${page}.json`);
  if (fs.existsSync(gate)) {
    const texts = JSON.parse(fs.readFileSync(gate, 'utf8')).views?.desktop?.texts;
    if (texts) {
      const { colourChanges } = await import('./recipes/text-colours.mjs');
      const r = colourChanges(doc, texts);
      for (const s of r.sections.filter((q) => q.n === n)) for (const b of s.blocks) blocks.set(b.id, { id: b.id, html: b.html });
      console.log(`-- colours: ${[...blocks.keys()].length} block(s) in this section`);
    }
  } else console.log('-- colours: no parts check yet (run parts-check.mjs check first for the colours)');
  // the design's own icons in this section (30 Nov: the conversion drew generic ones; recipes/icons-from-design.mjs)
  {
    const { designIcons, iconChanges } = await import('./recipes/icons-from-design.mjs');
    const codes = sec.fluidEngineContext.gridContents.filter((g) => /\.code$/.test(String(g.content.value.definitionName)))
      .map((g) => ({ id: String(g.content.value.id).split('_').pop(), html: String(g.content.value.value?.html ?? ''), r1: (g.layout?.desktop?.start?.y ?? 0) + 1, c1: (g.layout?.desktop?.start?.x ?? 0) + 1 }));
    const r = iconChanges(designIcons(fs.readFileSync(DESIGN, 'utf8'), dsec), codes);
    for (const c of r.changes) blocks.set(c.id, { ...(blocks.get(c.id) ?? { id: c.id }), html: c.html });
    console.log(`-- ${r.note}`);
  }
  // phone tightening of this section
  const s390 = grids[390];
  let rows = null;
  if (s390?.grid) {
    const bl = s390.blocks.map((x) => ({ id: x.id.split('_').pop(), type: x.type, hidden: x.hidden, r1: x.cells.r1, r2: x.cells.r2, ownH: x.own?.h ?? 0 }));
    const r0 = compactSection(bl, s390.grid.rows, { pitch: s390.grid.base + s390.grid.gap, keep, gap: s390.grid.gap });
    // 1 Dec 2026 (Bloom Player Development s4, a photo band: 17 -> 8 phone rows = 330px tall vs the design's 560px, text
    // moved to the top): the phone is never made SHORTER than the design's section at 390
    const r = phoneNotShorter(r0, s390.grid, designHeightOf(c390), builtHeightOf(c390));
    if (r !== r0) console.log(`-- phone: kept as it is (the compacted section ${r0.rows} rows would be shorter than the design's ${designHeightOf(c390)}px)`);
    const cols = Object.fromEntries(s390.blocks.map((x) => [x.id.split('_').pop(), [x.cells.c1, x.cells.c2]]));
    for (const [id, [r1, r2]] of Object.entries(r.places)) blocks.set(id, { ...(blocks.get(id) ?? { id }), m: [cols[id][0], cols[id][1], r1, r2] });
    if (r.rows < s390.grid.rows) rows = r.rows;
    console.log(`-- phone: ${s390.grid.rows} -> ${r.rows} rows, ${Object.keys(r.places).length} block(s) moved`);
  }
  const compare = { design: DESIGN, sections: [[dsec, n]], widths: [1440, 390] };
  const head = { n, id: sec.id.slice(0, 12) };
  fs.writeFileSync(jobFile('a'), JSON.stringify({ page: urlId, compare, changes: { sections: [{ ...head, blocks: [...blocks.values()] }] }, widths: [1440, 390], shots: [1440, 390] }, null, 1));
  fs.writeFileSync(jobFile('b'), JSON.stringify({ page: urlId, compare, changes: { sections: [{ ...head, ...(rows ? { mobileRows: rows } : {}) }] }, widths: [1440, 390], shots: [1440, 390] }, null, 1));
  console.log(`draft jobs: ${jobFile('a')} (${blocks.size} block change(s)) and ${jobFile('b')}${rows ? ` (phone rows ${rows})` : ' (no row change)'}`);
}

async function measureAt(measure, w) {
  if (w === 390) return measure(`${BASE}/${urlId}`);
  const { createRequire } = await import('node:module');
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  const { readGrid } = await import('./phone-layout-fit.js');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const t = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
    await t.goto(`${BASE}/${urlId}?t=${Date.now()}`, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
    await (await import('./finish-page.mjs')).unlock(t, `${BASE}/${urlId}`); // a password preview: as a visitor (1 Dec 2026, Bloom)
    await t.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); } scrollTo(0, 0); });
    return await t.evaluate(readGrid);
  } finally { await b.close(); }
}

function save() {
  const jobs = ['a', 'b'].map(jobFile).filter((f) => fs.existsSync(f) && (JSON.parse(fs.readFileSync(f, 'utf8')).changes.sections ?? []).some((s) => Object.keys(s).length > 2));
  if (!jobs.length) { console.log('nothing to save'); return; }
  const r = spawnSync('sh', [path.join(HERE, 'quick-queue.sh'), SITE, ...jobs], { encoding: 'utf8', stdio: 'inherit', cwd: ROOT, timeout: 3600000 });
  process.exitCode = r.status ?? 1;
}

async function look() {
  const { createRequire } = await import('node:module');
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  const html = await (await import('./design-file.mjs')).designHtml(clientId, page); // with its photos (1 Dec 2026, Bloom)
  const out = path.join(SECS, `${page}-s${n}-look.jpg`);
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const shots = {};
  try {
    for (const w of [1440, 390]) {
      const ctx = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      await ctx.route('http://free.local/**', (route) => {
        const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
        if (name === 'page.html') return route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
        const f = [path.join(C, 'design', name), path.join(C, 'design', 'img', path.basename(name))].find((x) => fs.existsSync(x));
        return f ? route.fulfill({ path: f }) : route.fulfill({ status: 404, body: '' });
      });
      for (const [k, url, sel] of [['d', 'http://free.local/page.html', 'section'], ['b', `${BASE}/${urlId}?t=${Date.now()}`, 'section[data-section-id]']]) {
        const t = await ctx.newPage();
        await t.goto(url, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
        if (k === 'b') await (await import('./finish-page.mjs')).unlock(t, `${BASE}/${urlId}`); // a password preview: as a visitor
        await t.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); } scrollTo(0, 0); });
        const i = k === 'd' ? dsec - 1 : n - 1;
        const els = await t.$$(sel);
        const list = k === 'd' ? els : (await Promise.all(els.map(async (e) => ((await e.evaluate((x) => !x.closest('header, footer, #footer-sections') && !x.parentElement.closest('section[data-section-id]'))) ? e : null)))).filter(Boolean);
        const el = list[i];
        const f = path.join(SECS, `_${page}-s${n}-${k}${w}.jpg`);
        if (el) { await el.scrollIntoViewIfNeeded().catch(() => {}); await t.waitForTimeout(600); await el.screenshot({ path: f, type: 'jpeg', quality: 75 }); shots[`${k}${w}`] = f; }
        await t.close();
      }
      await ctx.close();
    }
    // one picture: design | built at 1440 (scaled to 700 wide each), then design | built at 390 (natural size)
    const t = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const img = (k, wd) => (shots[k] ? `<figure style="margin:0"><figcaption style="font:13px sans-serif;color:#fff">${k[0] === 'd' ? 'DESIGN' : 'BUILT'} ${k.slice(1)}</figcaption><img src="${pathToFileURL(shots[k]).href}" style="width:${wd}px;display:block"></figure>` : `<figure style="margin:0;color:#f88;font:13px sans-serif">${k}: section not found</figure>`);
    fs.writeFileSync(out + '.html', `<body style="margin:0;padding:10px;background:#333;display:flex;flex-wrap:wrap;gap:16px;width:1420px">${img('d1440', 690)}${img('b1440', 690)}${img('d390', 390)}${img('b390', 390)}</body>`);
    await t.goto(pathToFileURL(out + '.html').href); await t.waitForTimeout(800);
    await t.screenshot({ path: out, type: 'jpeg', quality: 72, fullPage: true });
  } finally { await b.close(); }
  console.log(`look: ${out}`);
}

if (!cmd || !clientId || !page || (!['list'].includes(cmd) && !n)) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(3, 19).join('\n')); process.exit(2);
}
if (cmd === 'plan') { await plan(); process.exit(0); }
else if (cmd === 'save') save();
else if (cmd === 'look') { await look(); process.exit(0); }
else if (cmd === 'done') {
  const l = ledger(); l[n] = { doneAt: new Date().toISOString(), note: args[4] ?? '' };
  fs.writeFileSync(ledgerFile, JSON.stringify(l, null, 1)); console.log(`section ${n} of ${page}: done`);
} else if (cmd === 'list') { const l = ledger(); for (const k of Object.keys(l)) console.log(`section ${k}: done ${l[k].doneAt} - ${l[k].note}`); if (!Object.keys(l).length) console.log('no section done yet'); }
else { console.log(`unknown command ${cmd}`); process.exit(2); }
