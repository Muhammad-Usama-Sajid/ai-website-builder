// SITE-WIDE SETTINGS GUARD. A drag in the editor can land on a Site Styles control and change the
// whole site (site max width, gutters, spacing, fonts, colours) without anyone noticing (the owner has
// seen this happen). Before a run the tool writes down every site-wide value; after each step it reads
// them again and STOPS the run when one changed, saying which one and what it was.
//
//   node squarespace/site-guard.js baseline <clientId> <pageAddress>   write the values down
//   node squarespace/site-guard.js check <clientId> <pageAddress>      compare with the baseline
// (SQSP_SITE_URL picks the site, as for every other script.)
//
// Values watched: every CSS custom property Squarespace sets on the page root (--sqs-site-max-width,
// --sqs-site-gutter, --sqs-mobile-site-gutter, fonts, palette, button styles ...), plus the measured
// width and left edge of the page's content grid (they move when the site width or gutters change).
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, openPracticePage, previewOf, PRACTICE } from './practice.js';

/** Runs in the page: every site-wide value. */
export function readSiteValues() {
  const vars = {};
  for (const el of [document.documentElement, document.body]) {
    const cs = getComputedStyle(el);
    for (let i = 0; i < cs.length; i++) { const p = cs[i]; if (p.startsWith('--')) vars[p] = cs.getPropertyValue(p).trim(); }
  }
  const fe = [...document.querySelectorAll('section[data-section-id]')].filter((s) => !s.closest('footer, header'))[0]?.querySelector('.fluid-engine');
  const r = fe?.getBoundingClientRect();
  return { width: innerWidth, vars, grid: r ? { left: Math.round(r.left), width: Math.round(r.width) } : null };
}

/** The values that differ between two readings (the most important first). */
export function siteChanges(before, after) {
  const out = [];
  const keys = new Set([...Object.keys(before.vars ?? {}), ...Object.keys(after.vars ?? {})]);
  // Squarespace ADDS its form colour variables (e.g. --sqs-donation-form-text-color-on-form-background) to a page
  // the first time it gets a form block: a new form variable is not a style change (WRK HRD New Contact, 29 Nov).
  const formVarAdded = (k) => before.vars?.[k] === undefined && /^--sqs-[a-z-]*form[a-z-]*$/i.test(k);
  for (const k of keys) if (!formVarAdded(k) && (before.vars?.[k] ?? '') !== (after.vars?.[k] ?? '')) out.push({ name: k, before: before.vars?.[k] ?? '(none)', after: after.vars?.[k] ?? '(none)' });
  if (before.grid && after.grid && before.width === after.width && (Math.abs(before.grid.width - after.grid.width) > 2 || Math.abs(before.grid.left - after.grid.left) > 2)) {
    out.push({ name: 'content grid (px at the same window width)', before: `${before.grid.left} + ${before.grid.width}`, after: `${after.grid.left} + ${after.grid.width}` });
  }
  const weight = (c) => (/max-width|gutter|grid/.test(c.name) ? 0 : /spacing|padding|margin|gap/.test(c.name) ? 1 : 2);
  return out.sort((a, b) => weight(a) - weight(b));
}

const fileOf = (clientId) => path.join(DATA, 'clients', clientId, 'site-values.json');

/** Reads the site's values through one page (read-only browser, nothing is changed). */
export async function readSite(urlId, shared = null) {
  const own = shared ? null : await practiceBrowser({ readOnly: true });
  const ctx = (shared ?? own).ctx;
  try {
    const { page } = await openPracticePage(ctx, urlId);
    await page.setViewportSize({ width: 1696, height: 1000 });
    await new Promise((r) => setTimeout(r, 2500));
    const v = await previewOf(page).evaluate(readSiteValues);
    await page.close();
    return v;
  } finally {
    if (own) await own.hidden.close();
  }
}

export async function baseline(clientId, urlId, shared = null) {
  const v = await readSite(urlId, shared);
  fs.writeFileSync(fileOf(clientId), JSON.stringify({ site: PRACTICE, page: urlId, at: new Date().toISOString(), ...v }, null, 1));
  return v;
}

/** Compares the site now with the saved baseline. Returns the changes ([] = all as before). */
/** `shared`: the build's own browser (a new TAB in it), so the check never opens a second session. */
export async function check(clientId, urlId, shared = null) {
  const base = JSON.parse(fs.readFileSync(fileOf(clientId), 'utf8'));
  if (base.site !== PRACTICE) throw new Error(`the saved values are for ${base.site}, not ${PRACTICE}`);
  return siteChanges(base, await readSite(urlId, shared));
}

/** One line per change, for logs and the board. */
export const describe = (changes) => changes.slice(0, 8).map((c) => `${c.name}: ${c.before} -> ${c.after}`).join('; ') + (changes.length > 8 ? ` (+${changes.length - 8} more)` : '');

async function main() {
  const [cmd, clientId, urlId] = process.argv.slice(2);
  if (!['baseline', 'check'].includes(cmd) || !clientId || !urlId) { console.log('Usage: node squarespace/site-guard.js baseline|check <clientId> <pageAddress>'); return; }
  if (cmd === 'baseline') {
    const v = await baseline(clientId, urlId);
    console.log(`Saved ${Object.keys(v.vars).length} site-wide values (site max width ${v.vars['--sqs-site-max-width'] ?? '?'}, gutter ${v.vars['--sqs-site-gutter'] ?? '?'})`);
  } else {
    const ch = await check(clientId, urlId);
    console.log(ch.length ? `SITE-WIDE SETTINGS CHANGED: ${describe(ch)}` : 'Site-wide settings unchanged');
    if (ch.length) process.exitCode = 2;
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'site-guard.js') {
  main().catch((e) => { console.error('Guard failed:', e.message.split('\n')[0]); process.exitCode = 1; });
}
