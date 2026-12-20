// THE COLOUR PLAN PICTURE (owner, 5 Dec 2026, work order 4 rule 1, every site): site.json "colours" drawn once as a
// small picture for the owner - one panel per kind of section (its colour theme): background, small label, heading,
// body text, line, button, photo overlay, with the contrast numbers of the plan check (scripts/layout-check.mjs
// checkColours). Saved as design/colour-plan-desktop.jpg (the board serves design pictures by that name) and put on
// the card with one comment. Local only: nothing on Squarespace.
//   node scripts/colour-plan.mjs <clientId> [--no-card]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readSite, designDir } from '../squarespace/layout-list.mjs';
import { checkColours } from './layout-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The picture's HTML (pure). */
export function colourPlanHtml(colours, contrast = []) {
  const pal = colours.palette ?? {};
  const hex = (n) => pal[n] ?? '#ff00ff';
  const ratio = (t, r) => contrast.find((c) => c.theme === t && c.role === r)?.ratio;
  const panels = Object.entries(colours.themes ?? {}).map(([t, c]) => `
  <div class="panel" style="background:${hex(c.background)}">
    <div class="theme" style="color:${hex(c.label)}">${esc(t)} sections · background ${esc(c.background)} ${hex(c.background)}</div>
    <div class="label" style="color:${hex(c.label)}">SMALL LABEL · ${esc(c.label)} · ${ratio(t, 'label') ?? '?'}:1</div>
    <div class="heading" style="color:${hex(c.heading)}">Heading · ${esc(c.heading)} · ${ratio(t, 'heading') ?? '?'}:1</div>
    <div class="line" style="background:${hex(c.line)}"></div>
    <p class="body" style="color:${hex(c.body)}">Body text in ${esc(c.body)} (${hex(c.body)}): ${ratio(t, 'body') ?? '?'}:1 on this background. Lines in ${esc(c.line)}.</p>
    <span class="btn" style="background:${hex(c.button)};color:${hex(c.buttonText)}">Button · ${esc(c.button)} / ${esc(c.buttonText)} · ${ratio(t, 'buttonText') ?? '?'}:1</span>
    <div class="photo"><div class="ov" style="background:${hex(c.overlay)}"></div><span>photo overlay ${esc(c.overlay)}</span></div>
  </div>`).join('');
  const chips = Object.entries(pal).map(([n, v]) => `<div class="chip"><i style="background:${v}"></i>${esc(n)}<br>${esc(v)}</div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:32px;background:#fff;font-family:Inter,Segoe UI,Arial,sans-serif;color:#222;width:1376px}
h1{font:600 22px/1.2 Georgia,serif;margin:0 0 6px} .sub{margin:0 0 20px;color:#555;font-size:14px}
.chips{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:22px}.chip{font-size:12px;width:120px}.chip i{display:block;height:44px;border-radius:8px;border:1px solid #0002;margin-bottom:6px}
.panels{display:grid;grid-template-columns:repeat(${Math.min(3, Math.max(1, Object.keys(colours.themes ?? {}).length))},1fr);gap:16px}
.panel{border-radius:14px;padding:26px;border:1px solid #0002}.theme{font-size:12px;opacity:.8;margin-bottom:14px}
.label{font-size:12px;letter-spacing:.2em;font-weight:600;margin-bottom:8px}.heading{font:italic 30px/1.15 Georgia,serif;margin-bottom:14px}
.line{height:1px;width:96px;margin-bottom:14px}.body{font-size:16px;line-height:1.55;margin:0 0 18px}
.btn{display:inline-block;padding:12px 18px;border-radius:4px;font-size:14px;font-weight:600;margin-bottom:18px}
.photo{position:relative;height:70px;border-radius:10px;overflow:hidden;background:linear-gradient(120deg,#c9b38f,#7d9a8a 50%,#e9e3d6)}
.ov{position:absolute;inset:0;opacity:.55}.photo span{position:relative;color:#fff;font-size:12px;display:block;padding:8px 10px}
</style></head><body><h1>Colour plan</h1><p class="sub">${esc(colours.about ?? '')}</p><div class="chips">${chips}</div><div class="panels">${panels}</div>
<p class="sub" style="margin-top:18px">Every photo: overlay ${esc(colours.photoOverlay)}. Body text and labels at least 4.5:1, headings at least 3:1.</p></body></html>`;
}

export async function makeColourPlan(client, { card = true, log = console.log, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' } = {}) {
  const site = readSite(client);
  if (!site.colours) throw new Error(`site.json of ${client} has no colour plan ("colours"; knowledge/LAYOUT-LIST.md)`);
  const r = checkColours(site);
  if (r.faults.length) throw new Error(`the colour plan has ${r.faults.length} fault(s): ${r.faults.slice(0, 3).join(' | ')}`);
  const dir = designDir(client);
  const htmlFile = path.join(dir, 'colour-plan.html'); const jpg = path.join(dir, 'colour-plan-desktop.jpg');
  fs.writeFileSync(htmlFile, colourPlanHtml(site.colours, r.contrast));
  const { chromium } = await import('playwright-core');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  try {
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
    await tab.screenshot({ path: jpg, fullPage: true, type: 'jpeg', quality: 85 });
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
  log(`colour plan picture: ${path.relative(ROOT, jpg)}`);
  for (const w of r.warnings) log(`  WARNING ${w}`);
  if (card) {
    const jobFile = path.join(ROOT, 'data', 'clients', client, 'job.json');
    const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
    const at = new Date().toISOString();
    job.design = { ...(job.design ?? {}), colourPlan: { file: path.basename(jpg), at } };
    job.comments = [...(job.comments ?? []), { id: `c${Date.now().toString(36)}`, at, text: `COLOUR PLAN of the site (shown once; every page uses only these colours): /design/shots/${client}/${path.basename(jpg)} - one panel per kind of section with its background, label, heading, body text, line, button and photo overlay, and the contrast numbers.${r.warnings.length ? ` Note: ${r.warnings.join('; ')}.` : ''} Please OK it or write changes.` }];
    job.updatedAt = at;
    fs.writeFileSync(`${jobFile}.tmp`, JSON.stringify(job, null, 2)); fs.renameSync(`${jobFile}.tmp`, jobFile);
    log('card: colour plan comment');
  }
  return { file: jpg, warnings: r.warnings };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [client] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!client) { console.log('usage: node scripts/colour-plan.mjs <clientId> [--no-card]'); process.exit(2); }
  await makeColourPlan(client, { card: !process.argv.includes('--no-card') });
}
