// One step of a web form in the tool's Chrome (Google Analytics / Search Console setup and the like).
// Works in one kept tab (found by its URL containing `match`); runs the given actions, then prints the
// visible fields, buttons and text and saves a picture, so the next step can be planned.
//   node shopify/ui-step.js <steps.json>
//   steps.json: { "match": "analytics.google.com", "goto": "<url, optional>", "actions": [
//     {"click": "Next"} | {"clickRole": "button", "name": "Next"} | {"fill": "Account name", "value": "Avanti"}
//     | {"select": "Time zone", "option": "Pakistan"} | {"press": "Enter"} | {"wait": 2000} | {"check": "label"} ] }
// TWO CHATS, ONE CHROME (1 Dec 2026: the Avanti and Kestrel chats shared the picture file and could read the wrong
// store's screen):
//   "expect": "<text that must be in the tab's address, e.g. the store handle ixp6dc-gx>" - the tab is chosen only
//             among tabs holding it, and the step STOPS before any action when the page's address lacks it;
//   "shot":   "<name>" - the picture is data/shopify/ui-step-<name>.png (default: the step file's own name), so
//             every chat has its own picture. The path is printed on the "picture" line.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The tab for a step: its address holds `match` AND (when given) `expect`. urls -> index or -1. */
export function pickTab(urls, spec) {
  if (!spec.match) return -1;
  return urls.findIndex((u) => u.includes(spec.match) && (!spec.expect || u.includes(spec.expect)));
}
/** The picture of a step: its own file per step file or "shot" name (never one shared file). */
export function shotFile(stepFile, spec, dir = 'data/shopify') {
  const name = String(spec.shot || path.basename(String(stepFile)).split(/[\\/]/).pop().replace(/\.json$/i, '')).replace(/[^\w.-]+/g, '-');
  return path.resolve(dir, `ui-step-${name}.png`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
const { adminBrowser } = await import('./admin-browser.js');
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const { browser, ctx } = await adminBrowser();
let page = ctx.pages()[pickTab(ctx.pages().map((p) => p.url()), spec)];
if (spec.matchTitle) for (const p of ctx.pages()) { if ((await p.title().catch(() => '')).includes(spec.matchTitle) && (!spec.expect || p.url().includes(spec.expect))) { page = p; break; } }
if (!page) page = await ctx.newPage();
try {
  if (spec.goto) { await page.goto(spec.goto, { waitUntil: 'domcontentloaded' }); await sleep(6000); }
  if (spec.expect && !page.url().includes(spec.expect)) throw new Error(`WRONG TAB: the page is ${page.url()} but the step expects "${spec.expect}" - nothing was done`);
  for (const a of spec.actions ?? []) {
    if (a.wait) await sleep(a.wait);
    else if (a.click) await page.getByText(a.click, { exact: a.exact ?? true }).filter({ visible: true }).first().click({ timeout: 15000 });
    else if (a.clickRole) await page.getByRole(a.clickRole, { name: a.name, exact: a.exact ?? false }).filter({ visible: true }).first().click({ timeout: 15000 });
    else if (a.fill) { const b = page.getByLabel(a.fill, { exact: a.exact ?? false }).filter({ visible: true }).first(); await b.fill(a.value); }
    else if (a.fillPlaceholder) await page.getByPlaceholder(a.fillPlaceholder).filter({ visible: true }).first().fill(a.value);
    else if (a.check) { const box = page.getByLabel(a.check, { exact: a.exact ?? false }).filter({ visible: true }).first(); if (a.uncheck) await box.uncheck(); else await box.check(); }
    else if (a.mouse) await page.mouse.click(a.mouse[0], a.mouse[1]);
    else if (a.wheel) { await page.mouse.move(a.wheel[0], a.wheel[1]); await page.mouse.wheel(0, a.wheel[2]); }
    else if (a.press) await page.keyboard.press(a.press);
    else if (a.type) await page.keyboard.type(a.type, { delay: 40 });
    await sleep(a.after ?? 1500);
    console.log('done', JSON.stringify(a));
  }
  await sleep(spec.settle ?? 2500);
  console.log('URL', page.url());
  const info = await page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const lab = (e) => e.getAttribute('aria-label') || e.labels?.[0]?.innerText || e.placeholder || e.name || '';
    return {
      fields: [...document.querySelectorAll('input, textarea, select, [role=combobox], [role=listbox]')].filter(vis)
        .map((e) => `${e.tagName.toLowerCase()}[${e.type || e.getAttribute('role') || ''}] "${lab(e)}" = "${(e.value ?? '').slice(0, 60)}"`),
      buttons: [...document.querySelectorAll('button, [role=button], a[role=link], [role=radio], [role=checkbox], [role=option]')].filter(vis)
        .map((e) => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 60),
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 1500),
    };
  });
  console.log('FIELDS', JSON.stringify(info.fields, null, 0));
  console.log('BUTTONS', JSON.stringify(info.buttons));
  console.log('TEXT', info.text);
  const shot = shotFile(process.argv[2], spec);
  await page.screenshot({ path: shot });
  console.log('picture', shot);
} finally { await browser.close(); }
}
