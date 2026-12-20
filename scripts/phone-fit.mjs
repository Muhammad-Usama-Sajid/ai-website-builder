// PHONE FIT (6 Dec 2026, Wellness overnight build): the phone rows of a grid design page sized to their words.
// Reads the page's last look drawing (design/grid-look-<page>.html, made by grid-design.mjs look) at 390 AND 360 px,
// measures every text block's words (line boxes and letters) and every accordion, and rewrites the phone places (--m)
// and phone rows (--rm) of design/grid-<page>.html:
//   - a text block gets the rows its words need at 390 (rows give 35n - 11 px: 24px rows, 11px gaps); a text with
//     another text right under it gets 6px room too (the checks' 14px block-gap) and its rows at 360;
//   - rows nobody needs any more are taken out (spare rows at a text's foot; at its top when it is set to the foot);
//   - a run of empty rows between parts keeps ONE row; a card keeps its padding rows;
//   - no empty row above an accordion or a foot-set label with room on its top, none under a closing accordion or a
//     last text with room at its foot (their own space + the section padding is the space);
//   - blocks hidden on phones (class mh) take no phone room;
//   - a section with a background photo keeps the empty rows under its last part (the photo's room);
//   - a button as the last part gets one row (the row grows to the button), with the empty row under it.
// Order, columns and layers stay as drawn. Then run a look round (the checks judge the result; a last fault is fixed
// by hand in the grid page, e.g. an accordion one row up). PF_DEBUG=<section n> prints that section's blocks.
// A section set by hand since the last run (or with a block marked data-phone="hand") is left as it is (see fitPage).
//   node scripts/phone-fit.mjs <clientId> <page> [--dry] [--refit]
import fs from 'node:fs';
import { assertNotOwnerManaged } from '../squarespace/hard-rules.mjs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'package.json'));
const STEP = 35; const GAP = 11;
// + 6px: two texts in rows one under the other then keep at least 14px between them (the checks' block-gap)
export const rowsFor = (h) => Math.max(1, Math.ceil((h + 6 + GAP) / STEP));

/** The new phone rows of one section (pure). blocks = [{ m: [c1, c2, r1, r2], text: bool, need: rows | null }], rm.
 *  -> { m: [[c1, c2, r1, r2], ...], rm } */
export function fitSection(blocks, rm, { photoRoom = false } = {}) {
  const B = blocks.map((b) => ({ ...b, a: b.m[2], z: b.m[3] }));
  // a section with a BACKGROUND PHOTO: the empty rows under its last part are the photo's room on the phone (6 Dec 2026,
  // Wellness Integrative: the hero and the close lost their photo); they stay
  const footRoom = photoRoom && B.length ? Math.max(0, rm + 1 - Math.max(...B.map((o) => o.z))) : 0;
  // the 6px room only where another text or accordion starts right under the block (two texts stacked); a block with
  // nothing right under it gets its exact rows, so no spare space adds to the empty row after it
  // an ACCORDION draws its own top / bottom padding (about 37px at 390) around its title: that padding is its space, so it
  // gets the rows of its title + one padding (the grid row grows a few px for the rest), and no empty row above it
  const isAcc = (b) => /(^|\s)acc(\s|$)/.test(b.cls ?? '');
  for (const b of B) if (isAcc(b) && b.h != null) { b.h = Math.max(20, b.h - 37); b.h360 = b.h; }
  for (const b of B) if (b.text && b.h != null) { const under = B.some((o) => o !== b && o.text && o.a === b.z && o.m[0] < b.m[1] && b.m[0] < o.m[1]); b.need = under ? Math.max(rowsFor(b.h), Math.ceil(((b.h360 ?? b.h) - 2 + GAP) / STEP)) : Math.max(1, Math.ceil((b.h - 2 + GAP) / STEP)); /* the fit check allows 2px over */ }
  // 1. grow: a text block needing more rows pushes everything below its foot down (shapes over its foot stretch)
  for (const b of [...B].sort((p, q) => p.a - q.a)) {
    if (!b.text || b.need == null) continue;
    const add = b.need - (b.z - b.a); if (add <= 0) continue;
    const at = b.z;
    for (const o of B) { if (o.a >= at) { o.a += add; o.z += add; } else if (o.z >= at && o !== b) o.z += add; }
    b.z += add; rm += add;
  }
  // 2. shrink: a row r (between grid lines r and r+1) goes when
  //    - no block covers it and the row above is empty too (a run of empty rows keeps one), or
  //    - text blocks cover it and it lies in each one's spare rows (under the rows its words need); shapes, pictures
  //      and lines over it are stretched with them
  const spare = (b) => (b.text && b.need != null ? (b.z - b.a) - b.need : 0);
  let again = true;
  while (again) {
    again = false;
    for (let r = rm - 1; r >= 1; r--) {
      const over = B.filter((b) => b.a <= r && b.z > r);
      // a block's ONLY row stays (6 Dec 2026, helpers C + D: a line alone on its phone row was squeezed to 0 rows)
      if (over.some((b) => b.z - b.a <= 1)) continue;
      let go;
      // a row with no words, picture or code over it (only shapes / lines, or nothing) is an empty row
      const solid = (b) => b.text || b.fixed;
      // a card's first and last rows are its padding: they stay
      const edge = B.some((b) => !b.text && !b.fixed && (b.a === r || b.z === r + 1) && B.some((x) => x !== b && solid(x) && x.a >= b.a && x.z <= b.z));
      // a card (a shape holding words) next to this row: its padding row already gives the space
      const card = (b) => !b.text && !b.fixed && B.some((x) => x !== b && solid(x) && x.a >= b.a && x.z <= b.z);
      const byCard = !over.length && B.some((b) => card(b) && (b.a === r + 1 || b.z === r));
      const accUnder = !over.length && B.some((b) => isAcc(b) && b.a === r + 1);
      // a text set to the FOOT of its rows (a label over its title) with a row's worth of empty room on its top: that room
      // is the space above it, the empty row over it goes
      const lowUnder = !over.length && B.some((b) => b.text && b.mv === 'b' && b.a === r + 1 && b.h != null && (b.z - b.a) * STEP - GAP - b.h >= 24);
      if (edge) go = false; else if (byCard || accUnder || lowUnder) go = true; else if (!over.some(solid)) go = r - 1 >= 1 && !B.some((b) => solid(b) && b.a <= r - 1 && b.z > r - 1) && !B.some((b) => solid(b) && b.a === r + 1 - 1);
      else {
        const texts = over.filter((b) => b.text);
        go = texts.length > 0 && texts.every((b) => spare(b) > 0 && (b.mv === 'b' ? r < b.z - b.need : r >= b.a + b.need));
      }
      if (!go) continue;
      for (const o of B) { if (o.a > r) { o.a -= 1; o.z -= 1; } else if (o.z > r) o.z -= 1; }
      rm -= 1; again = true;
    }
  }
  // an accordion as the last part: its own bottom space is enough, no empty row under it
  const last = Math.max(...B.map((o) => o.z)); const lastAcc = B.find((o) => o.z === last && /(^|\s)acc(\s|$)/.test(o.cls ?? ''));
  if (lastAcc && rm > last) rm = last;
  // the last part a text with empty room at its own foot (top / centre set, 8px or more under its words): with the
  // section's own bottom padding that is the space under it, the empty row under it goes
  const lastTx = B.filter((o) => o.z === last && o.text && o.h != null && !isAcc(o));
  if (!lastAcc && lastTx.length && rm > last && lastTx.every((o) => { const room = (o.z - o.a) * STEP - GAP - o.h; return (o.mv === 'c' ? room / 2 : o.mv === 'b' ? 0 : room) >= 8; }) && !B.some((o) => !o.text && o.z > last)) rm = last;
  // a BUTTON as the last part: one row (the row grows to the button), the empty row under it stays (6 Dec 2026, Wellness
  // Home + Integrative: a 2-row button + the empty row = 89px under the last part, the phone-space fault)
  const lastNow = Math.max(...B.map((o) => o.z)); const atFoot = B.filter((o) => o.z === lastNow);
  // (only a FIT button: a phone FILL button takes its block's height, so one row squashed the Root & Rise hero button
  // to ~22px live, 11 Dec 2026; it keeps the rows that hold it)
  if (atFoot.length && atFoot.every((o) => /(^|\s)btn-b(\s|$)/.test(o.cls ?? '') && !o.mfill && o.z - o.a >= 2) && !B.some((o) => !atFoot.includes(o) && o.z > Math.max(...atFoot.map((x) => x.a)) + 1)) {
    const cut = Math.min(...atFoot.map((o) => o.z - o.a)) - 1; for (const o of atFoot) o.z -= cut; rm -= cut;
  }
  if (footRoom) rm = Math.max(...B.map((o) => o.z)) - 1 + footRoom;
  return { m: B.map((b) => [b.m[0], b.m[1], b.a, b.z]), rm };
}

async function measure(client, page) {
  const { chromium } = require('playwright-core');
  const file = path.join(ROOT, 'data', 'clients', client, 'design', `grid-look-${page}.html`);
  if (!fs.existsSync(file)) throw new Error(`no look drawing ${path.relative(ROOT, file)}: run a look round first`);
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    // measured at 390 AND 360 (the checks look at both; a text that wraps to one more line at 360 needs its row there
    // too, else it presses on the text under it): each block keeps its taller height
    const all = [];
    for (const w of [390, 360]) {
    const t = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
    await t.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 120000 });
    // every font the page's texts use, normal AND italic, LOADED before measuring (7 Dec 2026, Wellness Aesthetics on a
    // slow line: fonts.ready came before the web font was asked for, the fallback font was measured, rows came out short)
    await t.evaluate(async () => { const fams = new Set([...document.querySelectorAll('h1, h2, h3, h4, p, pre, a, em')].map((e) => getComputedStyle(e).fontFamily)); await Promise.all([...fams].flatMap((f) => ['16px', 'italic 16px', '600 16px'].map((w) => document.fonts.load(`${w} ${f}`).catch(() => null)))); await document.fonts.ready; });
    await t.waitForTimeout(500);
    // every drawn block by its section / place: fe-block-L<s>-<i> (i = the block's order in the section, from 1)
    all.push(...(await t.evaluate(() => [...document.querySelectorAll('[class*="fe-block-L"]')].map((fe) => {
      const m = [...fe.classList].join(' ').match(/fe-block-L(\d+)-(\d+)/); if (!m) return null;
      const c = fe.querySelector('.sqs-html-content');
      // a native accordion: its closed height
      const ac = fe.querySelector('.accordion-items-container, .sqs-block-accordion .sqs-block-content'); if (!c && ac) return { s: +m[1], i: +m[2], h: Math.ceil(ac.getBoundingClientRect().height) };
      if (!c) return { s: +m[1], i: +m[2], h: null };
      const kids = [...c.children]; if (!kids.length) return { s: +m[1], i: +m[2], h: null };
      let top = Math.min(...kids.map((k) => k.getBoundingClientRect().top)); let bot = Math.max(...kids.map((k) => k.getBoundingClientRect().bottom));
      // the letters themselves too (a big heading with a tight line height draws past its line boxes)
      const rg = document.createRange(); const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let n;
      while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; rg.selectNodeContents(n); for (const q of rg.getClientRects()) if (q.width > 1) { top = Math.min(top, q.top); bot = Math.max(bot, q.bottom); } }
      return { s: +m[1], i: +m[2], h: Math.ceil(bot - top) };
    }).filter(Boolean))));
    }
    // h = the height at 390; h360 = the taller of 390 / 360 (used only where a text sits right on another text)
    const best = new Map(); for (const x of all) { const k = `${x.s}-${x.i}`; const o = best.get(k); if (!o) best.set(k, { ...x, h360: x.h }); else if ((x.h ?? -1) > (o.h360 ?? -1)) o.h360 = x.h; }
    return [...best.values()];
  } finally { await b.close(); }
}

// HAND-SET PHONE ROWS (owner 8 Dec 2026, Wellness FDA v3: a hand fix in the grid page was undone by the next run, twice):
// phone-fit writes what it set to design/phone-fit-<page>.json. On the next run a section whose phone places or rows
// differ from that record (changed by hand since), or that holds a block marked data-phone="hand", is LEFT AS IT IS and
// named in the log. A section redrawn with another block count is fitted again. --refit fits every section anyway.
const placesOf = (sec) => [...sec.matchAll(/--m:\d+\/\d+\/\d+\/\d+/g)].map((x) => x[0]);
/** The page step (pure): html + the measured sizes -> { html, changed, record, kept: [section numbers left alone] }. */
export function fitPage(html, sizes, { record = null, refit = false, log = () => {} } = {}) {
  // the grid page: sections in order, each with its .fe (--rm) and its blocks in order (--m)
  const secRx = /<section data-test="page-section"[\s\S]*?<\/section>/g; let si = 0; let changed = 0;
  const rec = { sections: {} }; const kept = [];
  html = html.replace(secRx, (sec) => {
    si += 1; if (/data-list='/.test(sec)) return sec;
    const rmM = sec.match(/--rd:(\d+);--rm:(\d+)/); if (!rmM) return sec;
    const was = record?.sections?.[si]; const now = placesOf(sec);
    const byHand = /data-phone=['"]hand['"]/.test(sec) ? 'a block is marked data-phone="hand"'
      : was && was.m.length === now.length && (was.rm !== +rmM[2] || was.m.some((x, k) => x !== now[k]))
        ? `changed by hand since the last phone fit (${now.filter((x, k) => x !== was.m[k]).slice(0, 3).join(', ') || `phone rows ${was.rm} -> ${rmM[2]}`})`
        : was?.hand && was.m.length === now.length ? 'set by hand (kept on an earlier run)' : null;
    if (byHand && !refit) { kept.push(si); rec.sections[si] = { rm: +rmM[2], m: now, hand: true }; log(`  s${si}: phone rows LEFT AS SET: ${byHand} (--refit fits it anyway)`); return sec; }
    // the style may hold other values before --m (e.g. "--d:..;--z:..;--m:..", Wellness 11 Dec 2026): --m is read anywhere in it
    const blocks = []; const rx = /<div class="fe-block b ([^"]*)"(?:[^>']|'[^']*')*?style="(?=[^"]*--d:)[^"]*?--m:(\d+)\/(\d+)\/(\d+)\/(\d+)/g; let m; // data-acc / data-design JSON may hold ">"
    while ((m = rx.exec(sec))) { const i = blocks.length + 1; const sz = sizes.find((x) => x.s === si && x.i === i); blocks.push({ cls: m[1], mfill: /data-mfill="true"/.test(m[0]), mv: (m[0].match(/data-mv=["']([tcb])["']/) ?? [])[1] ?? 't', at: m.index, full: m[0], m: [+m[3], +m[5], +m[2], +m[4]], text: /(^|\s)(t|acc)(\s|$)/.test(m[1]), fixed: /(^|\s)(img|code|btn-b|form-b)(\s|$)/.test(m[1]) /* a FORM holds its fields: never empty rows (19 Dec 2026, samleedesign Contact: its card + form were cut to 1 phone row) */, h: sz?.h ?? null, h360: sz?.h360 ?? null, need: sz?.h != null && /(^|\s)(t|acc)(\s|$)/.test(m[1]) ? rowsFor(sz.h) : null }); }
    if (!blocks.length) return sec;
    // blocks hidden on phones (class mh) take no phone room: they keep their place, the rest is fitted without them
    if (process.env.PF_DEBUG == si) for (const b of blocks) console.log(b.cls, b.mv, b.m.join(","), "h", b.h, b.h360);
    const shown = blocks.filter((b) => !/(^|\s)mh(\s|$)/.test(b.cls)); const fitShown = fitSection(shown, +rmM[2], { photoRoom: /class="section-background"><img /.test(sec) });
    const fit = { rm: fitShown.rm, m: blocks.map((b) => { const k = shown.indexOf(b); if (k >= 0) return fitShown.m[k]; const [c1, c2, r1, r2] = b.m; return [c1, c2, Math.min(r1, fitShown.rm), Math.min(Math.max(r2, r1 + 1), fitShown.rm + 1)]; }) };
    let out = sec; let delta = 0;
    blocks.forEach((b, k) => {
      const [c1, c2, r1, r2] = fit.m[k]; const nm = `--m:${r1}/${c1}/${r2}/${c2}`;
      const old = b.full.match(/--m:\d+\/\d+\/\d+\/\d+/)[0]; if (old === nm) return;
      const pos = b.at + delta + b.full.indexOf(old); out = out.slice(0, pos) + nm + out.slice(pos + old.length); delta += nm.length - old.length; changed += 1;
    });
    if (fit.rm !== +rmM[2]) { out = out.replace(`--rd:${rmM[1]};--rm:${rmM[2]}`, `--rd:${rmM[1]};--rm:${fit.rm}`); log(`  s${si}: phone rows ${rmM[2]} -> ${fit.rm}`); }
    rec.sections[si] = { rm: fit.rm, m: placesOf(out) };
    return out;
  });
  return { html, changed, record: rec, kept };
}

export async function phoneFit(client, page, { dry = false, refit = false, log = console.log } = {}) {
  assertNotOwnerManaged(client, page); // (owner-managed pages: never saved, re-measured or changed by the tool)
  const dir = path.join(ROOT, 'data', 'clients', client, 'design');
  const gf = path.join(dir, `grid-${page}.html`); const rf = path.join(dir, `phone-fit-${page}.json`);
  const record = fs.existsSync(rf) ? JSON.parse(fs.readFileSync(rf, 'utf8')) : null;
  const sizes = await measure(client, page);
  const r = fitPage(fs.readFileSync(gf, 'utf8'), sizes, { record, refit, log });
  log(`phone fit ${page}: ${r.changed} phone place(s) changed${r.kept.length ? `; section(s) ${r.kept.join(', ')} left as set by hand` : ''}${dry ? ' (dry: not written)' : ''}`);
  if (!dry) { fs.writeFileSync(gf, r.html); fs.writeFileSync(rf, JSON.stringify({ at: new Date().toISOString(), ...r.record }, null, 1)); }
  return { changed: r.changed, kept: r.kept };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [client, page] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!client || !page) { console.log('usage: node scripts/phone-fit.mjs <clientId> <page> [--dry] [--refit]'); process.exit(2); }
  await phoneFit(client, page, { dry: process.argv.includes('--dry'), refit: process.argv.includes('--refit') });
}
