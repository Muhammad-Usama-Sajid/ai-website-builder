// SITE PASSWORD (owner, 24 Nov: deliver the trial site with a site-wide password; never buy anything):
// Settings > Website > Site Availability > PASSWORD, the password, Save; read back after a fresh load.
// If Squarespace asks for an upgrade instead, NOTHING is bought: the step stops and says so.
// The password is passed in SITE_PASSWORD (never written to a file or the memory).
//   SITE_PASSWORD=... SQSP_SITE_URL=<site> node squarespace/site-password.js [--dry]
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, PRACTICE } from './practice.js';
import { startRun, endRun, withSaveLock } from './runtime.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dry = process.argv.includes('--dry');
const pw = process.env.SITE_PASSWORD;
if (!pw && !dry) { console.log('SITE_PASSWORD is not set'); process.exit(1); }
const URL_ = `${PRACTICE}/config/settings/website/site-availability`;
const { hidden, ctx } = await practiceBrowser({ readOnly: dry });
let result = 'stopped'; let started = false;
const open = async (page) => { await page.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 60000 }); for (let i = 0; i < 20 && !(await page.locator('input[type=radio]').count()); i++) await sleep(1500); await sleep(1000); };
const state = (page) => page.evaluate(() => [...document.querySelectorAll('input[type=radio]')].find((r) => r.checked)?.closest('label')?.innerText?.trim() ?? [...document.querySelectorAll('input[type=radio]')].find((r) => r.checked)?.value ?? null);
try {
  if (!dry) { startRun('site-password', PRACTICE, { name: 'availability' }); started = true; }
  const page = await ctx.newPage();
  await open(page);
  console.log(`availability now: ${await state(page)}`);
  if (dry) { result = 'done'; } else {
    // The option is found by its value or its label's words (its accessible name includes a description).
    const ok = await page.evaluate(() => { const r = [...document.querySelectorAll('input[type=radio]')].find((x) => /^password$/i.test(x.value) || /^\s*password\b/i.test(x.closest('label')?.innerText ?? '')); if (!r) return false; (r.closest('label') ?? r).click(); return true; });
    if (!ok) throw new Error('no PASSWORD option found');
    await sleep(2000);
    const upgrade = page.getByText(/upgrade|choose a plan|subscribe|billing/i).filter({ visible: true });
    const field = page.locator('input[type=password], input[name*=password i], input[aria-label*=password i]').filter({ visible: true }).first();
    if (!(await field.count())) {
      await page.screenshot({ path: path.join(DATA, 'builder', 'evidence', 'site-password-no-field.jpg'), type: 'jpeg', quality: 60 });
      throw new Error(`no password field after choosing PASSWORD${(await upgrade.count()) ? ' (Squarespace shows an upgrade/plan message: nothing was bought)' : ''}`);
    }
    await field.fill(pw);
    await sleep(800);
    await withSaveLock(async () => {
      const save = page.getByRole('button', { name: /^save$/i }).filter({ visible: true });
      if (!(await save.count())) throw new Error('no Save button');
      await save.last().click({ timeout: 10000 }); await sleep(3500);
    });
    if (await page.getByText(/upgrade to|choose a plan|start your subscription/i).filter({ visible: true }).count()) {
      await page.screenshot({ path: path.join(DATA, 'builder', 'evidence', 'site-password-upgrade.jpg'), type: 'jpeg', quality: 60 });
      // 28 Nov (Bloom): a trial's own "upgrade" banner matched this and stopped a save that HAD worked. The real test
      // is a visitor's: a clean browser types the password on the lock screen (check-site-password.mjs).
      const { execFileSync } = await import('node:child_process');
      const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
      let visitor = '';
      try { visitor = execFileSync(process.execPath, [path.join(here, 'check-site-password.mjs'), process.env.SQSP_SITE_URL], { encoding: 'utf8', env: { ...process.env, SITE_PASSWORD: pw }, timeout: 180000 }); } catch (e) { visitor = String(e.stdout ?? e.message); }
      console.log(`Squarespace shows an upgrade message (often the trial banner); visitor check: ${visitor.trim()}`);
      if (!/^OK:/m.test(visitor)) throw new Error('Squarespace asks for an upgrade to use a password and the password does not open the site (nothing was bought)');
    }
    await open(page);
    const now = await state(page);
    console.log(`availability after saving: ${now}`);
    result = /password/i.test(String(now)) ? 'done' : 'failed';
    if (result !== 'done') process.exitCode = 1;
  }
} finally {
  if (started) endRun(result);
  await hidden.close();
}
