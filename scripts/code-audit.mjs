// READ-ONLY: what the code blocks of a site's pages hold (owner, 2 Dec 2026: "you are using custom CSS to change colour
// and sizing ... and scripts, I never told you to"). Per page: the code blocks, their <style> (which properties),
// their <script>, and the CODE RULE items of the finish gate (squarespace/code-rules.mjs). Any site:
//   node scripts/code-audit.mjs <siteUrl> <urlId ...> [--client <id>] [--json <file>]
// --client reads the owner-approved scripts (data/clients/<id>/design/allowed-scripts.json); --json writes
// { "<urlId>": [{ id, html }] } for finish-page.mjs (its "code" step). Run it before every hand-over (WORKFLOW.md 8).
import { pacedEval } from '../squarespace/site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { noteUnknown } from '../squarespace/sqsp-map.mjs';
import { hiddenStyling, pageStats, inlineTextStyleFaults, cssRules, onPage, pageCssFaults, partKey, siteWidePart, codeStrings, pageIds, allowedScriptsOf, SITE_INJECTION_FIELDS, injectionField } from '../squarespace/code-rules.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';
import { readBuilt } from '../squarespace/approvals.mjs';

/** The parts of one code block's text (pure, for tests). */
export function codeParts(src) {
  const s = String(src ?? '');
  const styles = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  const scripts = [...s.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const props = {};
  for (const m of styles.matchAll(/([a-z-]+)\s*:\s*[^;{}]+;?/gi)) {
    const p = m[1].toLowerCase(); if (/^(https?|data)$/.test(p)) continue; props[p] = (props[p] ?? 0) + 1;
  }
  const inline = [...s.matchAll(/style="([^"]*)"/gi)].map((m) => m[1]);
  for (const st of inline) for (const m of st.matchAll(/([a-z-]+)\s*:/gi)) { const p = `inline ${m[1].toLowerCase()}`; props[p] = (props[p] ?? 0) + 1; }
  const html = s.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '').replace(/\s+/g, ' ').trim();
  return { styleChars: styles.length, scripts: scripts.length, scriptChars: scripts.join('').length, props, htmlChars: html.length, text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) };
}

// codeStrings / transformNote / pageIds moved to squarespace/code-rules.mjs (phase 3, 3 Dec 2026: ONE hidden-styling
// check for the save step and the gate); re-exported here for the callers.
export { codeStrings, transformNote, pageIds, allowedScriptsOf } from '../squarespace/code-rules.mjs';

/**
 * The page's collection id from its ?format=json read, with ONE more read after `waitMs` (15 Dec 2026, Northwind
 * /new-home: right after a save the first read gave no collection id - "page not found" - and a read a minute later
 * worked). null when both reads give none. `read(url)` = the JSON or null (tests pass their own).
 */
export async function collectionIdOf(tab, p, { waitMs = 45000, read = null, log = (m) => console.log(m) } = {}) {
  const url = p === 'home' ? '/' : `/${p}`;
  const get = read ?? ((u) => tab.evaluate(async (x) => { try { const r = await fetch(`${x}?format=json`, { credentials: 'include', cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; } }, u).catch(() => null));
  for (let k = 1; k <= 2; k++) {
    const id = (await get(url))?.collection?.id; if (id) return id;
    if (k === 1) { log(`  /${p}: the page read gave no collection id; read again in ${Math.round(waitMs / 1000)} s`); await new Promise((w) => setTimeout(w, waitMs)); }
  }
  return null;
}

/**
 * THE SAME hiddenStyling arguments as the finish gate (finish-page.mjs codeStep, 15 Dec 2026: on Northwind new-home the
 * audit listed 31 Scale / Offset items while the gate's code step showed 1): the page document, the build record's
 * reasons (offset whys, declared transforms) and units (REPEAT DRIFT). The page key new-<slug> reads the record
 * <slug>.built.json. all = readCodeStrings' result; pure apart from the record read (`built` for tests).
 */
export function auditStylingArgs(all, p, { client = null, allowed = [], built = readBuilt } = {}) {
  const page = String(p).replace(/^new-/, '');
  const rec = client ? built(client, page) : null;
  return { doc: all.__docs?.[p] ?? null, codes: all[p], css: all.__css, cssRead: all.__css != null, cssError: all.__cssError, ids: all.__ids?.[p] ?? {},
    inject: all.__inject ? { site: all.__inject.site, page: all.__inject.pages?.[p] } : undefined, injectRead: !!all.__inject, injectError: all.__injectError,
    page, allowed,
    // the page's build record (offset reasons, declared transforms), as the gate reads it (16 Dec 2026: the audit alone said
    // "offset without a reason" / "block transform" for what the list declared); reasons: readBuilt(client, page).reasons
    ...(rec ? { reasons: rec.reasons ?? {}, units: rec.units ?? [] } : {}) };
}

/**
 * Reads the page documents of a site, signed in (private sites too): { urlId: [{ id, html }] | null }, plus (3 Dec
 * 2026, the site Custom CSS is judged too) "__ids": { urlId: { sections, blocks, collection } } and "__css": the site
 * Custom CSS text (null when it could not be read).
 */
export async function readCodeStrings(site, pages) {
  const { openSiteTab } = await import('../squarespace/upload-image-data.mjs');
  const { pageDoc } = await import('../squarespace/page-data-blocks.mjs');
  const res = { __ids: {}, __css: null, __inject: null, __stats: {}, __docs: {} };
  const pageInject = {};
  const { tab, close } = await openSiteTab(site);
  try {
    for (const p of pages) {
      const cid = await collectionIdOf(tab, p); if (!cid) { res[p] = null; continue; }
      const d = await pacedEval(tab, pageDoc, { id: cid });
      if (d.status === 200) { const doc = JSON.parse(d.text); res[p] = codeStrings(doc); res.__ids[p] = pageIds(doc, cid); res.__stats[p] = pageStats(doc); res.__docs[p] = doc; noteUnknown(doc, `${site} /${p}`); } else res[p] = null;
      // PHASE 3 (3 Dec 2026): the page's own code injection (its collection settings: any field with "inject")
      const g = await tab.evaluate(async (id) => { try { const r = await fetch(`/api/commondata/GetCollection?collectionId=${id}`, { credentials: 'include', cache: 'no-store' }); return r.ok ? { obj: await r.json() } : { err: `HTTP ${r.status}` }; } catch (e) { return { err: String(e?.message ?? e) }; } }, cid);
      pageInject[p] = g?.obj ? Object.fromEntries(Object.entries(g.obj).filter(([k, v]) => injectionField(k) && typeof v === 'string')) : null;
      if (!g?.obj) res.__injectError = `page ${p}: ${g?.err ?? 'not read'}`;
    }
    // the site Custom CSS (GET /api/context/website, as site-styles-data.mjs getCustomCss), signed in
    // and (phase 3) the SITE code injection fields of the same answer (website.headerInjectCode ...)
    const c = await tab.evaluate(async (fields) => { try { const r = await fetch('/api/context/website', { credentials: 'include', cache: 'no-store' }); if (!r.ok) return { err: `HTTP ${r.status}` }; const j = await r.json(); const ti = j?.templateInstallation; const w = j?.website ?? null; return ti ? { css: ti.customCss ?? '', inject: w ? Object.fromEntries(fields.map((f) => [f, typeof w[f] === 'string' ? w[f] : ''])) : null } : { err: 'no templateInstallation' }; } catch (e) { return { err: String(e?.message ?? e) }; } }, SITE_INJECTION_FIELDS);
    res.__css = typeof c?.css === 'string' ? c.css : null; res.__cssError = c?.err ?? null;
    if (c?.inject && !res.__injectError) res.__inject = { site: c.inject, pages: pageInject };
    else res.__injectError = res.__injectError ?? c?.err ?? 'the site settings had no "website" part';
  } finally { await close(); }
  return res;
}

/**
 * The page's Custom CSS parts for the print-out (pure): [{ heading, chars, copies, rules (on this page), faults,
 * props }] for every part with a rule naming the page's sections / blocks; native component parts are listed once
 * for the site by siteWideParts().
 */
export function pageCssParts(parts, ids) {
  const out = []; const seen = new Map();
  for (const p of parts) {
    if (siteWidePart(p.heading, p.text)) continue;
    const rules = cssRules(p.text).filter((r) => r.selectors.some((s) => onPage(s, ids)));
    if (!rules.length) continue;
    const key = p.heading === '(no heading)' ? `#${p.from}` : partKey(p.heading);
    if (seen.has(key)) { seen.get(key).copies += 1; continue; }
    const faults = pageCssFaults(p.text, { ids });
    const row = { heading: p.heading, from: p.from, chars: p.text.length, copies: 1, rules: rules.length, faults: faults.length, props: [...new Set(faults.flatMap((f) => f.props))] };
    seen.set(key, row); out.push(row);
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2); const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const client = flag('--client'); const json = flag('--json');
  const [site, ...pages] = args;
  if (!site || !pages.length) { console.log('usage: node scripts/code-audit.mjs <siteUrl> <urlId ...> [--client <id>] [--json <file>]'); process.exit(2); }
  const all = await readCodeStrings(site, pages);
  if (json) fs.writeFileSync(json, JSON.stringify(all));
  let faults = 0;
  for (const p of pages) {
    const codes = all[p];
    if (!codes) { console.log(`\n${p}: page not found / not readable`); faults += 1; continue; }
    const rows = codes.filter((c) => !c.text).map((c) => codeParts(c.html));
    const styledText = codes.filter((c) => c.text && inlineTextStyleFaults(c.html).length).length;
    const tot = rows.reduce((a, r) => { a.style += r.styleChars; a.scripts += r.scripts; a.scriptChars += r.scriptChars; for (const [k, n] of Object.entries(r.props)) a.props[k] = (a.props[k] ?? 0) + n; return a; }, { style: 0, scripts: 0, scriptChars: 0, props: {} });
    const top = Object.entries(tot.props).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `${k} ${n}`).join(', ');
    // THE ONE hidden-styling check (code-rules.mjs hiddenStyling, phase 3): code parts, inline text styles, transforms,
    // the page's parts of the SITE Custom CSS and the page / site code injection - the same function as the gate's
    // THE SAME arguments as the gate's code step (auditStylingArgs: document, build record reasons + units)
    const items = hiddenStyling(auditStylingArgs(all, p, { client, allowed: allowedScriptsOf(client) }));
    faults += items.length;
    console.log(`\n${p}: ${rows.length} code parts | ${styledText} text blocks with inline text styles | <style> ${tot.style} chars | ${tot.scripts} scripts (${tot.scriptChars} chars) | CODE RULE items: ${items.length}`);
    console.log(`  properties set by code: ${top || '-'}`);
    if (all.__css != null) {
      const cp = pageCssParts(cssParts(all.__css), all.__ids?.[p] ?? {});
      console.log(`  site Custom CSS parts on this page: ${cp.length}${cp.length ? '' : ' (none)'}`);
      for (const c of cp) console.log(`    - "${c.heading.slice(0, 100)}"${c.copies > 1 ? ` x${c.copies} COPIES` : ''}: ${c.chars} chars, ${c.rules} rule(s) on this page, ${c.faults ? `${c.faults} NOT gradient / shade / shadow / hover: ${c.props.slice(0, 8).join(', ')}` : 'only gradients / shades / shadows / hover'}`);
    }
    for (const it of items.slice(0, 40)) console.log(`  - ${it}`);
    if (items.length > 40) console.log(`  ... ${items.length - 40} more`);
  }
  // the site-wide parts (no page id: buttons, native component parts, the pill / label style): judged ONCE here by the
  // CSS GUARD's rules, not per page
  if (all.__css != null) {
    const { cssAddCheck } = await import('../squarespace/recipes/native-component-css.mjs');
    const site = cssParts(all.__css).filter((c) => c.text.trim() && (siteWidePart(c.heading, c.text) || !cssRules(c.text).some((r) => r.selectors.some((s) => /data-section-id|\.fe-block-|#block-|#collection-/.test(s)))));
    console.log(`\nsite-wide Custom CSS parts (judged once, not per page): ${site.length}`);
    for (const c of site) { const g = cssAddCheck(c.text, { cssParts }); console.log(`  - "${c.heading.slice(0, 100)}" (${c.text.length} chars): ${g.ok ? 'ok' : `CHECK: ${g.parts.filter((x) => !x.ok).map((x) => x.why).join('; ').slice(0, 200)}`}`); }
  }
  process.exit(faults ? 1 : 0);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message); process.exit(2); });
