// Builds a client's free-design pages from shared parts, takes desktop + phone pictures, and puts them on the card
// at once (owner, 28 Nov 2026: the board is updated in real time, without being asked).
//
//   node scripts/free-design-build.mjs <clientId> [slug ...] [--no-shots] [--note "comment for the card"] [--one-page]
// --one-page: the site is ONE landing page (design.onePage on the card, kept from then on): the board shows
// "Approve design and start the build" for it, not "Approve Home, design the other pages" (1 Dec 2026).
//
// Parts, in data/clients/<id>/design/src/:
//   type-scale.css                      THE SITE TYPE SCALE (scripts/type-scale.mjs set; required, item 14): first in
//                                       <head>; every text and button must be one of its styles (checked, refused)
//   site.css, header.html, footer.html  shared by every page; fonts.html (optional) = the client's Google Fonts links
//   details.css (optional)              the site's DETAIL SHEET: the small details every page shares (labels, text
//                                       sizes, links, cards, icons), applied AFTER each page's own styles (6 Dec 2026)
//   pages.json                          [{ "slug": "home", "name": "Home" }, ...] = page order on the card
//   pages/<slug>.html                   first line <!--meta {"title": "...", "description": "..."} -->, then the
//                                       page's sections; <style> blocks in it go into the page's <head>
// Output: design/free-design-<slug>.html, design/free-<slug>-desktop.jpg and -phone.jpg; card: design.freePages,
// design.shots, and a comment the first time a page is added (or the --note text).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CLIENTS } from '../server/util.js';
import { readFirstRefusal } from '../server/latest-method.js';
import { sideScroll } from './side-scroll.mjs';
import { buttonFaults } from './button-faults.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const noteAt = args.indexOf('--note');
const note = noteAt >= 0 ? args[noteAt + 1] : '';
const plain = args.filter((a, i) => !a.startsWith('--') && (noteAt < 0 || i !== noteAt + 1));
const [id, ...only] = plain;
if (!id) throw new Error('usage: free-design-build.mjs <clientId> [slug ...] [--no-shots] [--note "..."]');
// CLIENT MATERIAL FIRST (12 Dec 2026): the board's Start orders the read in the line (work.readFirst); until the
// material is read and listed (scripts/client-material-read.mjs), no design is built for that card.
{
  const jf = path.join(CLIENTS, id, 'job.json');
  const refused = fs.existsSync(jf) ? readFirstRefusal(JSON.parse(fs.readFileSync(jf, 'utf8'))) : null;
  if (refused) { console.log(refused); process.exit(1); }
}

const dir = path.join(CLIENTS, id, 'design');
const src = path.join(dir, 'src');
const read = (f) => fs.readFileSync(path.join(src, f), 'utf8');
const order = JSON.parse(read('pages.json'));
const TRAINING = ['personal-training', 'group-training', 'online-coaching'];

function build(slug) {
  let page = read(`pages/${slug}.html`);
  const meta = JSON.parse(page.match(/^<!--meta (.*?) -->/)?.[1] ?? '{}');
  page = page.replace(/^<!--meta .*? -->\n?/, '');
  const styles = [];
  page = page.replace(/<style>([\s\S]*?)<\/style>\n?/g, (m, css) => (styles.push(css.trim()), ''));
  let header = read('header.html');
  // The page you are on is marked in the menu.
  header = TRAINING.includes(slug)
    ? header.replace('class="dd"', 'class="dd on"')
    : header.replace(new RegExp(`<a href="/${slug}">`), `<a class="on" href="/${slug}">`);
  // The client's own fonts: src/fonts.html (the Google Fonts <link> lines; optional); else the first client's (WRK HRD) set.
  const fonts = fs.existsSync(path.join(src, 'fonts.html')) ? read('fonts.html').trim() : `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow:ital,wght@0,500;0,600;0,700;1,600;1,700;1,800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">`;
  const html = `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${meta.title ?? slug}</title>
<meta name="description" content="${meta.description ?? ''}">
${fonts}
<style>
${fs.existsSync(path.join(src, 'type-scale.css')) ? `${read('type-scale.css').trim()}\n` : ''}${read('site.css').trim()}
${styles.length ? `\n/* ---------- this page ---------- */\n${styles.join('\n')}` : ''}
${fs.existsSync(path.join(src, 'details.css')) ? `\n/* ---------- the site's DETAIL SHEET (after every page's own styles) ---------- */\n${read('details.css').trim()}` : ''}
</style>
</head>
<body data-page="${slug}">

${header}
${page.trim()}

${read('footer.html')}
</body>
</html>
`;
  const out = path.join(dir, `free-design-${slug}.html`);
  fs.writeFileSync(out, html);
  const missing = [...html.matchAll(/src="(img\/[^"]+)"/g)].map((m) => m[1]).filter((f) => !fs.existsSync(path.join(dir, f)));
  console.log(`${slug}: built${missing.length ? `; MISSING PHOTOS ${missing.join(', ')}` : ''}`);
  return out;
}

async function shots(slug, file) {
  const { chromium } = await import('playwright-core');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const result = [];
  try {
    for (const [view, w] of [['desktop', 1440], ['phone', 390]]) {
      const phone = view === 'phone';
      const ctx = await b.newContext({ viewport: { width: w, height: 900 }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1 });
      const t = await ctx.newPage();
      await t.goto(pathToFileURL(file).href, { waitUntil: 'networkidle', timeout: 60000 });
      await t.waitForTimeout(700);
      const { over } = await sideScroll(t, w); // the screen width, not innerWidth (scripts/side-scroll.mjs)
      const name = `free-${slug}-${view}.jpg`;
      await t.screenshot({ path: path.join(dir, name), type: 'jpeg', quality: 78, fullPage: true });
      const h = await t.evaluate(() => document.body.scrollHeight);
      console.log(`  ${name} height ${h}${over > 0 ? `  SIDE SCROLL ${over}px` : ''}`);
      // DEFAULT (30 Nov 2026): a button whose words break onto 2 lines or that sticks out of the content edge
      // (scripts/button-faults.mjs; the side-scroll check cannot see either).
      for (const f of await buttonFaults(t)) console.log(`  ${slug} at ${w}px: BUTTON ${f}`);
      result.push({ page: slug === 'home' ? '/' : `/${slug}`, view, file: name });
      await ctx.close();
    }
    // DEFAULT (29 Nov 2026): the in-between widths too, where a menu or a footer column runs off the side (a page was
    // fine at 1440 and 390 but scrolled sideways at 1024 and 360). No pictures: a warning names the widest element.
    for (const [w, phone] of [[1180, false], [1024, false], [375, true], [360, true]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: 900 }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1 });
      const t = await ctx.newPage();
      await t.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 60000 });
      const r = await sideScroll(t, w); // the screen width, not innerWidth (scripts/side-scroll.mjs)
      if (r.over > 0) console.log(`  ${slug} at ${w}px: SIDE SCROLL ${r.over}px (${r.wide.join(' | ')})`);
      for (const f of await buttonFaults(t)) console.log(`  ${slug} at ${w}px: BUTTON ${f}`);
      await ctx.close();
    }
  } finally {
    await b.close();
  }
  return result;
}

const slugs = only.length ? only : order.map((p) => p.slug).filter((s) => fs.existsSync(path.join(src, 'pages', `${s}.html`)));
const built = [];
for (const slug of slugs) {
  const file = build(slug);
  built.push({ slug, shots: flag('--no-shots') ? [] : await shots(slug, file) });
}

// CLIENT MOCKUPS ARE THE DESIGN (owner 6 Dec 2026, scripts/mockup-check.mjs): a page with a client mockup goes on the
// card (the owner sees it) only with its mockup-vs-design difference list
if (!flag('--no-shots')) {
  const { mockupMap, mockupFaults, fsFiles, clientDir } = await import('./mockup-check.mjs');
  const mm = mockupMap(id);
  const bad = mm ? mockupFaults(mm, fsFiles, clientDir(id), built.map((b) => b.slug)) : [];
  if (bad.length) { for (const x of bad) console.log(`REFUSED (mockup check) ${x.slug}: ${x.why}`); process.exit(1); }
}

// THE SITE TYPE SCALE (owner 8 Dec 2026, item 14, every site): the design may ONLY use the site's 8 text styles and 3
// buttons (design/type-scale.json, set BEFORE designing: node scripts/type-scale.mjs set <id>); Scale text and the
// owner's allowed CSS kinds are the only exceptions and are listed. No scale or a fault = the page does not go on the card.
{
  const { scaleFile, checkDesignFile } = await import('./type-scale.mjs');
  if (!fs.existsSync(scaleFile(id))) { console.log(`REFUSED (type scale): no design/type-scale.json. Set the site's 8 text styles and 3 buttons FIRST: node scripts/type-scale.mjs set ${id}`); process.exit(1); }
  const scale = JSON.parse(fs.readFileSync(scaleFile(id), 'utf8'));
  const { chromium } = await import('playwright-core');
  const br = await chromium.launch({ channel: 'chrome', headless: true });
  let failed = 0;
  try {
    const tab = await (await br.newContext()).newPage();
    for (const b of built) {
      const r = await checkDesignFile(tab, scale, path.join(dir, `free-design-${b.slug}.html`));
      for (const e of r.exceptions) console.log(`  ${b.slug}: EXCEPTION ${e}`);
      for (const f of r.faults) console.log(`REFUSED (type scale) ${b.slug}: ${f}`);
      failed += r.faults.length;
      // A SECTION COLOUR OUTSIDE THE PALETTE (owner, Phase 3 item 14): refused before the owner approves
      const { measureFile } = await import('./design-grid-match.mjs'); const { sectionPaletteFaults } = await import('./type-scale.mjs');
      let site = {}; try { site = JSON.parse(fs.readFileSync(path.join(dir, 'layout', 'site.json'), 'utf8')); } catch { /* no plan yet: said below */ }
      const pf = sectionPaletteFaults((await measureFile(tab, path.join(dir, `free-design-${b.slug}.html`), { widths: [1440] }))[1440], site.colours?.palette);
      for (const f of pf) console.log(`REFUSED (palette) ${b.slug}: ${f}`);
      failed += pf.length;
    }
  } finally { await br.close(); }
  if (failed) { console.log(`REFUSED: ${failed} fault(s): a text / button not one of the site's styles, or a section colour outside the palette. Use a style, mark Scale text (data-native="scale", one line) or an owner-allowed CSS kind (data-native="css:<kind>").`); process.exit(1); }
}

// The card: read, change and write at once (the board server takes the change in within 2 seconds).
const jobFile = path.join(CLIENTS, id, 'job.json');
const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
job.design ??= { status: 'done', free: true, shots: [], freePages: [] };
const d = job.design;
d.free = true;
if (flag('--one-page')) d.onePage = true;
d.status = 'done';
const known = new Set(d.freePages ?? []);
const added = built.filter((b) => !known.has(b.slug)).map((b) => b.slug);
const have = new Set([...known, ...built.map((b) => b.slug)]);
d.freePages = order.map((p) => p.slug).filter((s) => have.has(s));
d.pagesDone = d.freePages.length;
d.pagesTotal = order.length;
for (const b of built) {
  for (const s of b.shots) {
    d.shots = (d.shots ?? []).filter((x) => !(x.page === s.page && x.view === s.view));
    d.shots.push(s);
  }
}
const name = (slug) => order.find((p) => p.slug === slug)?.name ?? slug;
const text = note || (added.length
  ? `Designed: ${added.map(name).join(', ')} (${d.freePages.length} of ${order.length} pages). Open it from Design on this card.`
  : '');
if (text) job.comments = [...(job.comments ?? []), { id: `c${Date.now().toString(36)}`, at: new Date().toISOString(), text }];
job.updatedAt = new Date().toISOString();
const tmp = `${jobFile}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(job, null, 2));
fs.renameSync(tmp, jobFile);
console.log(`card: ${d.freePages.length}/${order.length} pages${text ? `; comment: ${text}` : ''}`);
