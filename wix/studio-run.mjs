// Runs one build step in the open Wix Studio editor (BEING TRIED 16 Dec 2026, Yap Vista).
//   node wix/studio-run.mjs <step.mjs> [args...]
// The editor must be open in the tool's Wix browser with a debug port (WIX_CDP, default http://127.0.0.1:9557;
// started with wix/login.js openWixSession + --remote-debugging-port). Injects wix/studio-lib.js (window.YV) into the
// editor tab, then calls the step's default export ({ page, ctx, YVready, shot, args }). Never publishes.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CDP = process.env.WIX_CDP || 'http://127.0.0.1:9557';
const OUT = process.env.WIX_SHOTS || path.join(HERE, '..', 'data', 'tmp', 'wix-shots');

if (process.argv[1] && path.basename(process.argv[1]) === 'studio-run.mjs') {
  const [step, ...args] = process.argv.slice(2);
  if (!step) { console.log('usage: node wix/studio-run.mjs <step.mjs> [args]'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.connectOverCDP(CDP);
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => /editor\.wix\.com\/studio\//.test(p.url()));
  if (!page) { console.log('NO STUDIO EDITOR TAB OPEN'); process.exit(2); }
  const YVready = async () => { await page.evaluate(fs.readFileSync(path.join(HERE, 'studio-lib.js'), 'utf8')); };
  const shot = async (name, opts = {}) => { const f = path.join(OUT, name + '.png'); await page.screenshot({ path: f, ...opts }); console.log('shot', f); return f; };
  try {
    await YVready();
    const mod = await import(pathToFileURL(path.resolve(step)).href + '?' + Date.now());
    await mod.default({ page, ctx, YVready, shot, args });
  } catch (e) { console.log('ERR', String(e?.message || e).slice(0, 2000)); process.exitCode = 1; }
  process.exit();
}
