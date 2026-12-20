// PAGE RULES (work order 6, owner 8 Dec 2026). Stacy, 6-7 Dec 2026: every new page was copied from a FULL old page
// (/new-home, 130 blocks), Services / MassHealth / Contact too; the copies carried the same titles as the old pages, so
// Pages showed "Home" three times. Now:
//   - a new page is copied ONLY from an EMPTY page (site.json copyFrom: no block in any section);
//   - one page per page: no second page with the same title; a new build of a page is titled "<Title> (new build)" and
//     the older pages of that title go on the client's SWITCH LIST (data/clients/<id>/switch-list.json);
//   - the tool never deletes a client page: the owner decides each one on the switch list at the switch.
import fs from 'node:fs';

/** The "empty" page with NO section region (pure): its page document is {"regions": []}. 15 Dec 2026, practice site:
 *  /zz-empty-shell was a COURSE page (lessons and a price section; a course keeps its content outside the page
 *  document), so it looked empty and is not. A copy would carry the course, and a page with no region cannot get a
 *  section (add-section-data). The build is REFUSED with this text, for this one site; before, the read hit the
 *  page-shape stop (G4) and put EVERY site on hold. null = it has a region. */
export function shellRegionProblem(doc, url = 'zz-empty-shell') {
  if (!Array.isArray(doc?.regions) || doc.regions.length) return null;
  return `REFUSED: the empty page /${url} (site.json copyFrom) has no section region (its page document is {"regions": []}): it is not a normal page (e.g. a course page) and NOT empty. Fix: rename that page (pages-data.mjs rename; the tool deletes nothing), then make the empty page again: empty-shell.mjs <id> --write`;
}

/** Why a page cannot be the empty page new pages are copied from (pure): null = it is empty. */
export function emptyShellProblem(doc) {
  if (Array.isArray(doc?.regions) && !doc.regions.length) return 'it has no section region (regions: []): not a normal page, e.g. a course page';
  const secs = (doc?.regions ?? []).flatMap((r) => r.sections ?? []);
  const blocks = secs.reduce((n, s) => n + Object.keys(s.fluidEngineContext?.gridContents ?? {}).length, 0);
  const other = secs.filter((s) => !s.fluidEngineContext).length;
  if (blocks || other) return `it holds ${blocks} block(s)${other ? ` and ${other} other section(s)` : ''}: a new page would carry them (copy only from an EMPTY page; make one: copy a page with no sections, e.g. the site's empty /home, as "zz-empty-shell")`;
  return null;
}

/** The lines of `pages-data.mjs list` (group, /url, title, id) as objects (pure). */
export const parsePageList = (text) => String(text ?? '').split(/\r?\n/).map((l) => l.split('\t')).filter((p) => p.length >= 4 && p[1].startsWith('/')).map(([group, url, title, id]) => ({ group, url: url.replace(/^\//, ''), title, id }));
/** A title without its build mark: "Home (new build)" / "Home (old 1 Dec, switch list)" -> "Home". */
export const baseTitle = (t) => String(t ?? '').replace(/\s*\((new build|old\b[^)]*)\)\s*$/i, '').trim();
const low = (t) => String(t ?? '').trim().toLowerCase();
/** Another page with exactly this title (pure). */
export const titleClash = (pages, title, url) => (pages ?? []).find((p) => p.url !== url && low(p.title) === low(title)) ?? null;
/** The other pages of the same page (same title without its build mark), for the switch list (pure). */
export const samePageCopies = (pages, title, url) => (pages ?? []).filter((p) => p.url !== url && low(baseTitle(p.title)) === low(baseTitle(title)));

// FIX IN PLACE, NEVER A NEW COPY (owner 8 Dec 2026, item 15, every site and job: the Wellness chat rebuilt existing pages
// as new "-v3" copies): a page that exists is fixed IN PLACE with the change-only mode (quick.mjs / layout-changes: only
// the blocks with the error change); a whole page is rebuilt only for a real redesign with his board comment
// "OK REBUILD <page>"; a NEW page only for a page that does not exist yet (from the empty shell).
/** The page's address without a version mark: "about-v3" / "about-new-build" -> "about" (pure). */
export const basePage = (url) => String(url ?? '').replace(/^\/+/, '').replace(/-(v\d+|new-build)$/i, '');
// BUILT ONCE, THEN ONLY MADE MORE ACCURATE (owner 14 Dec 2026, alexmorgan: "no OK REBUILD needed, we are always making a
// new page; why rebuild a created page from scratch, isn't it good to work on its accuracy"): the tool NEVER asks for
// "OK REBUILD" any more. A template demo page on a NEW-SITE card gets its design the first time with no OK; a page with
// a build record is never built again from scratch, it is fixed in place. His own "OK REBUILD <page>" still works.
const FIX = 'fix it IN PLACE with the change-only mode (build-from-layout.mjs <id> <page> --change-only, or node squarespace/quick.mjs run <job.json>: only the blocks with the error change); if change-only cannot do it, STOP and tell the owner WHAT it cannot do. Never ask the owner for "OK REBUILD" (owner 14 Dec 2026)';
/** Why build-from-layout may not build this page (pure), or null. pageExists: /page is on the site; empty: it holds no
 * block (a fresh copy of the empty shell); madeByTool: the tool built it before (its build record); finished: its
 * finish gate passed; approved: the owner's "OK REBUILD <page>". */
export function rebuildRefusal({ page, title = '', pages = [], pageExists, empty = false, madeByTool = false, finished = false, approved = false, built = false, newSiteDemo = false, fullTest = false, pageOnly = false }) {
  if (approved) return null;
  // THE QUICK FULL TEST (owner G5: "build a small page from a block list" after every tool change) builds ITS OWN practice
  // page zz-full-test again on every run; the built-once rule (14 Dec 2026) is for client pages, it stopped the full test
  // (14 Dec 2026: "/zz-full-test is built already"). Only its own zz- page, only inside a full-test run.
  if (fullTest && /^zz-/.test(String(page)) && madeByTool) return null;
  if (!pageExists) {
    // LIVE PAGE-ONLY SITE (15 Dec 2026, Northwind /new-home refused as a "NEW COPY of /home"): there the client's live pages
    // are never touched (site.json liveSite.pageOnly, OWNER-DECISIONS), so a redesigned existing page is built ONCE as a
    // hidden new-<slug> page; the live page stays as it is until OK PUBLISH switches them. Allowed only while no other
    // copy of that page exists (a second "(new build)" or new-<slug> copy is still refused).
    const twins = [...pages.filter((p) => p.url !== page && basePage(p.url) === basePage(page)), ...samePageCopies(pages, title, page)];
    if (pageOnly && /^new-/.test(String(page)) && twins.length && twins.every((t) => !/^new-/.test(String(t.url)) && !/\(new build\)/i.test(String(t.title ?? '')))) return null;
    const twin = twins[0];
    return twin ? `REFUSED: /${page} would be a NEW COPY of the existing page /${twin.url} ("${twin.title}"): an existing page is never rebuilt as a copy; ${FIX}` : null;
  }
  if (empty) return null;
  // newSiteDemo: a page of the template on a NEW-SITE card that the tool did not make and never built (14 Dec 2026)
  if (newSiteDemo && !madeByTool && !built) return null;
  if (!madeByTool) return `REFUSED: /${page} already exists and was not built by this tool from the empty shell: ${FIX}`;
  if (finished) return `REFUSED: /${page} is finished (its finish gate passed): ${FIX}`;
  if (built) return `REFUSED: /${page} is built already (its build record exists): a built page is never built again from scratch; ${FIX}`;
  return null;
}

/** Puts a page on the client's switch list (laterRemove) once; the tool never deletes it. -> true when added. */
export function addToSwitchList(file, { site, url, title, why }) {
  let j = null; try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* new */ }
  j ??= { about: "SWITCH LIST (owner, 8 Dec 2026): old hidden copies that go away at the switch. The tool NEVER deletes a client page by itself; the owner decides each one at the switch (OK PUBLISH).", site, remove: [], laterRemove: [], keep: [] };
  const all = [...(j.remove ?? []), ...(j.laterRemove ?? []), ...(j.keep ?? [])];
  if (all.some((e) => String(e.url).replace(/^\//, '') === String(url).replace(/^\//, ''))) return false;
  (j.laterRemove ??= []).push({ url: `/${String(url).replace(/^\//, '')}`, title, why, added: new Date().toISOString() });
  fs.writeFileSync(file, `${JSON.stringify(j, null, 1)}\n`);
  return true;
}

// ---------------------------------------------------------------- A DELETE THE OWNER APPROVED (once, by name)
// Owner, 8 Dec 2026: the "no page deletes" rule stays; HE may approve deleting named old hidden copies of ONE client,
// ONCE. The approval is written in the client's switch-list.json:
//   "deleteApproved": { "by": "owner", "at": "<ISO>", "words": "<his words>", "pages": ["/new-home", ...] }
// Refused always: a page in the menu (not hidden), the samples page (its forms live there), the empty page new pages are
// copied from, a page the tool did not make (own-pages.json), a page not named. After the run the approval is used up.
//   SQSP_SITE_URL=<site> node squarespace/page-rules.mjs delete-approved <clientId> [--write]   (dry without --write)
/** Which named pages may go (pure). pages = parsePageList rows; own = urlIds the tool made on this site. */
export function approvedDeletes(sw, pages, { own = [], samples = ['zz-layout-samples'], copyFrom = null } = {}) {
  const a = sw?.deleteApproved; const out = { del: [], refused: [] };
  if (!a || a.by !== 'owner' || !Array.isArray(a.pages) || !a.pages.length) return { ...out, why: 'no delete approved by the owner in switch-list.json' };
  if (a.usedAt) return { ...out, why: `the owner's delete approval of ${a.at} was used on ${a.usedAt} (once only)` };
  for (const raw of a.pages) {
    const url = String(raw).replace(/^\//, ''); const p = (pages ?? []).find((x) => x.url === url);
    const why = !p ? 'not on the site (already gone?)' : p.group !== '_hidden' ? 'in the menu (never deleted)' : samples.includes(url) ? 'the samples page (her forms live there)' : url === copyFrom ? 'the empty page new pages are copied from' : !own.includes(url) ? 'not made by the tool' : null;
    if (why) out.refused.push({ url, why }); else out.del.push(p);
  }
  return out;
}

if (process.argv[1] && (await import('node:path')).resolve(process.argv[1]) === (await import('node:url')).fileURLToPath(import.meta.url)) {
  const path = await import('node:path'); const { execFileSync } = await import('node:child_process');
  const args = process.argv.slice(2); const [cmd, client] = args.filter((x) => !x.startsWith('--'));
  if (cmd !== 'delete-approved' || !client) { console.log('usage: SQSP_SITE_URL=<site> node squarespace/page-rules.mjs delete-approved <clientId> [--write]'); process.exit(2); }
  const ROOT = path.resolve(path.dirname((await import('node:url')).fileURLToPath(import.meta.url)), '..');
  const swFile = path.join(ROOT, 'data', 'clients', client, 'switch-list.json'); const sw = JSON.parse(fs.readFileSync(swFile, 'utf8'));
  const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'clients', client, 'design', 'layout', 'site.json'), 'utf8'));
  const SITE = String(site.site ?? sw.site ?? '').replace(/\/+$/, '');
  if (String(process.env.SQSP_SITE_URL ?? '').replace(/\/+$/, '') !== SITE) { console.log(`refused: SQSP_SITE_URL must be ${SITE}`); process.exit(1); }
  const pages = parsePageList(execFileSync(process.execPath, ['squarespace/pages-data.mjs', 'list', SITE], { cwd: ROOT, encoding: 'utf8', env: process.env, timeout: 180000 }));
  const host = (u) => String(u ?? '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const own = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'builder', 'own-pages.json'), 'utf8')).filter((p) => host(p.site) === host(SITE)).map((p) => p.urlId);
  const r = approvedDeletes(sw, pages, { own, samples: [...new Set(['zz-layout-samples', ...(site.shell?.samples ?? [])])], copyFrom: site.copyFrom ?? null });
  if (r.why) { console.log(`refused: ${r.why}`); process.exit(1); }
  for (const x of r.refused) console.log(`KEPT /${x.url}: ${x.why}`);
  for (const p of r.del) console.log(`${args.includes('--write') ? 'DELETE' : 'would delete'} /${p.url} ("${p.title}")`);
  if (!args.includes('--write')) process.exit(0);
  const { practiceBrowser, deleteToolPage } = await import('./practice.js');
  // the switch list is written after EVERY delete (8 Dec 2026: a lost sign-in stopped the first run after 4 deletes and
  // none of them was written down)
  const record = (p) => { const now = new Date().toISOString();
    for (const k of ['remove', 'laterRemove']) sw[k] = (sw[k] ?? []).filter((e) => `/${p.url}` !== `/${String(e.url).replace(/^\//, '')}`);
    sw.deleted = [...(sw.deleted ?? []), { url: `/${p.url}`, title: p.title, at: now, why: `owner's delete approval of ${sw.deleteApproved.at}` }];
    fs.writeFileSync(swFile, `${JSON.stringify(sw, null, 1)}\n`); };
  const { hidden, ctx } = await practiceBrowser(); let n = 0;
  try { for (const p of r.del) { const res = await deleteToolPage(ctx, p.url, own, { approvedBy: sw.deleteApproved }); console.log(`/${p.url}: ${JSON.stringify(res)}`); if (res.deleted || res.note === 'already gone') { record(p); n++; } } } finally { if (!process.env.SQSP_SHARED_CDP) await hidden?.close?.().catch(() => {}); }
  sw.deleteApproved.usedAt = new Date().toISOString();
  fs.writeFileSync(swFile, `${JSON.stringify(sw, null, 1)}\n`);
  console.log(`${n} page(s) deleted (Squarespace keeps them 30 days in Deleted Pages); switch list updated after each; the approval is used up`);
}

/**
 * THE SWITCH'S PAGES (Stacy publish, 9 Dec 2026: switch-pages read only the OLD build records: build.json urlIds of
 * pages deleted on 7 Dec, no menu.json, no Contact in the design plan). Pure: plan = design.json plan, build =
 * build.json, menu = menu.json or null, built = the page names with a design/layout/<name>.built.json of
 * build-from-layout, managed = owner-managed page names. A page's address NOW: its "<name>-new-build" page (a new
 * build beside the old page), else /<name> itself (build-from-layout builds there), else the old build.json urlId.
 * A page built but not in the plan joins it; a -vN copy, a zz- page and an owner-managed page never do. The menu:
 * menu.json, else the pages in plan order; a title in menu.json wins over the plan's.
 * -> { pages: [{ name, now, title, slug }], menu: [{ page, title }], notes }
 */
export function switchPlan({ plan = {}, build = {}, menu = null, built = [], managed = new Set() } = {}) {
  const notes = []; const nameOf = (slug) => (slug === '/' ? 'home' : String(slug).replace(/^\/+/, ''));
  const names = (plan.pages ?? []).map((p) => nameOf(p.slug));
  for (const b of built) {
    const n = String(b).replace(/-new-build$/i, '');
    if (/^zz-/.test(n) || /-v\d+$/i.test(n) || names.includes(n)) continue;
    names.push(n); notes.push(`/${n}: built (build-from-layout), not in the design plan: added`);
  }
  const titleOf = (n) => menu?.find((m) => m.page === n)?.title ?? (plan.pages ?? []).find((p) => nameOf(p.slug) === n)?.title ?? n;
  const nowOf = (n) => (built.includes(`${n}-new-build`) ? `${n}-new-build` : built.includes(n) ? n : build?.pages?.[n]?.urlId ?? null);
  const pages = [];
  for (const n of names) {
    if (managed.has(n)) { notes.push(`/${n}: owner-managed (he finishes it himself): never renamed, moved or hidden by the switch`); continue; }
    const now = nowOf(n);
    if (!now) { notes.push(`/${n}: not built: left out`); continue; }
    pages.push({ name: n, now, title: titleOf(n), slug: n });
  }
  const m = menu ?? names.map((n) => ({ page: n, title: titleOf(n) }));
  if (!menu) notes.push(`menu.json missing: the menu = ${m.map((x) => x.title).join(', ')} (the planned pages in order; write menu.json [{ "page", "title" }] to change it)`);
  return { pages, menu: m, notes };
}

/**
 * THE SWITCH'S INPUTS MADE WHOLE (owner 9 Dec 2026: "create what's missing: the menu file, Contact in the site plan, and
 * drop the build record's old pages deleted on 7 Dec"). Pure: sitePages = the site's page list [{ url }] now. -> the
 * new { plan, build, menu } and the changes (empty = nothing to write):
 *  - a page built by build-from-layout (built, not -vN / zz- / owner-managed) that the plan lacks joins the plan;
 *  - a build.json page whose address is no longer on the site is dropped (its record kept under "dropped");
 *  - no menu.json: the menu = the approved header's links (site.json header.items: their order and titles), else the
 *    plan's pages in order.
 */
export function switchInputs({ plan = {}, build = {}, menu = null, built = [], sitePages = [], managed = new Set(), header = null, now = new Date() } = {}) {
  const changes = []; const nameOf = (slug) => (slug === '/' ? 'home' : String(slug).replace(/^\/+/, ''));
  const links = (header?.items ?? []).filter((x) => /^\/[\w-]*$/.test(String(x.href ?? ''))).map((x) => ({ page: nameOf(x.href), title: x.title }));
  const headerTitle = (n) => links.find((x) => x.page === n)?.title ?? null;
  const P = { ...plan, pages: [...(plan.pages ?? [])] }; const have = new Set(P.pages.map((p) => nameOf(p.slug)));
  for (const b of built) {
    const n = String(b).replace(/-new-build$/i, '');
    if (/^zz-/.test(n) || /-v\d+$/i.test(n) || have.has(n) || managed.has(n)) continue;
    const title = headerTitle(n) ?? n.replace(/(^|-)(\w)/g, (m, a, c) => `${a ? ' ' : ''}${c.toUpperCase()}`);
    P.pages.push({ slug: `/${n}`, title }); have.add(n); changes.push(`design.json plan: + /${n} "${title}" (built by build-from-layout)`);
  }
  const urls = new Set(sitePages.map((p) => String(p.url).replace(/^\/+/, '')));
  const B = { ...build, pages: { ...(build.pages ?? {}) } };
  for (const [n, rec] of Object.entries(B.pages)) {
    if (!rec?.urlId || urls.has(rec.urlId)) continue;
    B.dropped = { ...(B.dropped ?? {}), [n]: { ...rec, droppedAt: now.toISOString(), why: `/${rec.urlId} is no longer on the site` } }; delete B.pages[n];
    changes.push(`build.json: - ${n} (/${rec.urlId} is no longer on the site; kept under "dropped")`);
  }
  let M = menu;
  if (!M) { M = links.length ? links : P.pages.map((p) => ({ page: nameOf(p.slug), title: p.title ?? nameOf(p.slug) })); changes.push(`menu.json: made from ${links.length ? 'the approved header (site.json header)' : 'the plan'}: ${M.map((m) => m.title).join(', ')}`); }
  return { plan: P, build: B, menu: M, changes };
}

/**
 * THE MENU ORDER AS MOVES (Stacy switch, 9 Dec 2026: every "drop below" landed ABOVE its row, so the menu came out
 * Contact, MassHealth, Home). Pure: nav = the Main Navigation addresses now (top to bottom), want = the wanted order of
 * the switch's pages. The order is made from the END: each page goes just ABOVE the next one; a pair already in order
 * is left (other pages in between, as an owner-managed one, do not count). -> [{ url, above }] in the order to do them.
 */
export function menuOrderMoves(nav, want) {
  const cur = [...nav]; const moves = [];
  const mine = () => cur.filter((u) => want.includes(u));
  for (let i = want.length - 2; i >= 0; i--) {
    const a = want[i]; const b = want[i + 1]; const m = mine();
    if (m.indexOf(a) >= 0 && m.indexOf(a) + 1 === m.indexOf(b)) continue;
    moves.push({ url: a, above: b });
    cur.splice(cur.indexOf(a), 1); cur.splice(cur.indexOf(b), 0, a);
  }
  return moves;
}
