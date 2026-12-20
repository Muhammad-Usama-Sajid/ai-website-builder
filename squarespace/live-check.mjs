// THE LIVE CHECK (work order 6, owner 8 Dec 2026): after EVERY save by the builder and in the finish gate, the SAVED page
// is read and compared with its block list. It FAILS on:
//   - a block count per section different from the list (a retry that added blocks on top, an old block left);
//   - two blocks on the same grid place (desktop or phone) = stacked;
//   - the same block twice in a section (same words / picture / button / code) more often than the list has it;
//   - a block lying PARTLY over another (a layer is a block wholly inside another: a card fill under its words, a seal
//     inside its photo; anything else is a stacked block);
//   - a colour span that stores a site colour as a colour code (it is written by NAME), or an extra colour the owner did
//     not approve (site.json colours.extra).
// Why: 7-8 Dec 2026: the owner saw blocks on top of blocks; the tool's checks never compared places, and the
// audit counted the build records instead of the live pages.
//   SQSP_SITE_URL=<site> node squarespace/live-check.mjs <clientId> <page> [--url <urlId>]   (read-only)
import { pacedEval } from './site-pace.mjs';
import { assertNotOwnerManaged } from './hard-rules.mjs';
import { backingShape } from '../scripts/layout-check.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const plain = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().toLowerCase();
const rectOf = (l) => (l?.start && l?.end ? [l.start.x, l.end.x, l.start.y, l.end.y] : null);
// an IMAGE first (15 Dec 2026, Miss Coincidence Home: Squarespace's new image blocks carry an empty buttonText, so every
// picture read as a button: 'the same block 4 times (button:|)', photo bands 'OUTSIDE THE GRID MARGINS')
export const kindOf = (v) => { const x = v?.value ?? {}; if (x.imageId) return 'image'; if (x.buttonText != null) return 'button'; if (x.formId) return 'form'; if (x.wysiwyg) return 'code'; if (x.accordionIconType) return 'accordion'; if (x.marqueeItems) return 'scrolling'; if (x.shape) return 'shape'; if (x.html != null) return 'text'; return 'other'; };
/** What a block holds (pure): '' for a shape / line (they may repeat freely). */
let noId = 0;
export function contentOf(v) {
  const x = v?.value ?? {}; const k = kindOf(v);
  if (k === 'button') return `button:${plain(x.buttonText)}|${x.buttonLink ?? ''}`;
  if (k === 'image') return `image:${x.imageId}`;
  if (k === 'form') return `form:${x.formId}`;
  if (k === 'code') return `code:${String(x.html ?? '').replace(/\s+/g, ' ').trim()}`;
  // 8 Dec 2026 (owner item 24): Squarespace stores an accordion's rows in value.accordionItems (x.items does not exist),
  // so every accordion read as "accordion:''" and two different FAQs were "the same block": its rows' words now, and an
  // accordion without rows is only itself (its id)
  if (k === 'accordion') {
    const rows = x.accordionItems ?? x.items ?? v?.items;
    return Array.isArray(rows) && rows.length ? `accordion:${JSON.stringify(rows.map((r) => [plain(r?.title), plain(r?.description)]))}` : `accordion:#${v?.id ?? `none-${++noId}`}`;
  }
  if (k === 'text') return plain(x.html) ? `text:${plain(x.html)}` : '';
  return '';
}
const inside = (a, b) => a[0] >= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] <= b[3];
const overlap = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];
const same = (a, b) => a.join() === b.join();
/** A TABLE CROSS (14 Dec 2026, alexmorgan Case Studies s3: a stats table, a one-row line block across one-column
 *  divider shapes, as the approved design): a line (one row high, or one column wide) that crosses a divider shape or
 *  line drawn the other way is not a stacked block. Both must be that thin; a line over a wider shape stays a fault. */
export function tableCross(A, ra, B, rb) {
  const rule = (X) => ['other', 'shape'].includes(kindOf(X.v)); // a line block reads as "other"
  if (!rule(A) || !rule(B) || (kindOf(A.v) === 'shape' && kindOf(B.v) === 'shape')) return false;
  const flat = (r) => r[2] === r[3]; const tall = (r) => r[0] === r[1];
  return (flat(ra) && tall(rb) && !tall(ra) && !flat(rb)) || (tall(ra) && flat(rb) && !flat(ra) && !tall(rb));
}

/** The colour span faults of one text html (pure). slots = { name: '#RRGGBB' }, extra = Set of approved #RRGGBB. */
export function colourSpanFaults(html, { slots = {}, extra = new Set() } = {}) {
  const out = [];
  for (const m of String(html ?? '').matchAll(/<span\b[^>]*class="[^"]*sqsrte-text-color--custom[^"]*"[^>]*style="[^"]*color:\s*(#[0-9a-fA-F]{6})/g)) {
    const hex = m[1].toUpperCase(); const slot = Object.entries(slots).find(([, h]) => String(h).toUpperCase() === hex)?.[0];
    if (slot) out.push(`site colour ${hex} stored as a colour code (write it by name: "${slot}")`);
    else if (!extra.has(hex)) out.push(`extra colour ${hex} not approved (site.json colours.extra)`);
  }
  return [...new Set(out)];
}

// PHASE 2 (owner, 10 Dec 2026), read from the SAVED page: item 8 "no text / button / content block outside the grid
// margins, desktop AND phone" (page data cells: desktop 0 and 25, phone 0 and 9 are the edge columns; a Scrolling
// band may run across, layout-check EDGE_TO_EDGE_KINDS) and item 11 LAYER ORDER (a block lying on a photo is on a
// higher layer than the photo: Stacy Home, the photo covered the seal).
export const EDGE_CELLS = { desktop: [0, 25], phone: [0, 9] };
export function pageRuleFaults(blocks, n, listBlocks = []) {
  const out = [];
  // (owner, 10 Dec 2026, Q-P2-MARGINS: a PHOTO may touch the page edge only where the approved design shows it: its list
  // block carries "bleed" for that device, on the same columns; list lines -> page cells: start c1 - 1, end c2 - 2)
  const bleeds = (dev) => (listBlocks ?? []).filter((x) => x.type === 'image' && Array.isArray(x.bleed) && x.bleed.includes(dev === 'desktop' ? 'd' : 'm')).map((x) => x[dev === 'desktop' ? 'd' : 'm']).filter((p) => Array.isArray(p) && p.length === 4);
  for (const b of blocks) for (const [dev, r, vis] of [['desktop', b.D, b.dv], ['phone', b.M, b.mv]]) {
    const k = kindOf(b.v); if (!r || !vis || k === 'scrolling') continue;
    if (k === 'image' && bleeds(dev).some((p) => p[0] - 1 === r[0] && p[1] - 2 === r[1])) continue;
    if (r[0] <= EDGE_CELLS[dev][0] || r[1] >= EDGE_CELLS[dev][1]) out.push(`LIVE CHECK s${n}: ${k} [${r}] OUTSIDE THE GRID MARGINS on ${dev} (the page's edge column)`);
  }
  const half = (r) => [r[0], r[1] + 1, r[2], r[3] + 1]; const cells = (p) => Math.max(0, p[1] - p[0]) * Math.max(0, p[3] - p[2]);
  const both = (p, q) => Math.max(0, Math.min(p[1], q[1]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[2], q[2]));
  for (const p of blocks.filter((x) => kindOf(x.v) === 'image')) for (const b of blocks) {
    if (b === p || kindOf(b.v) === 'image') continue;
    for (const [dev, P, B, vis, zp, zb] of [['desktop', p.D, b.D, p.dv && b.dv, p.dz, b.dz], ['phone', p.M, b.M, p.mv && b.mv, p.mz, b.mz]]) {
      if (!P || !B || !vis) continue; const hp = half(P); const hb = half(B);
      if (cells(hb) < cells(hp) && both(hb, hp) >= 0.5 * cells(hb) && zb <= zp) { out.push(`LIVE CHECK s${n}: LAYER ORDER ${kindOf(b.v)} [${B}] lies on a photo [${P}] on ${dev} but its layer ${zb} is not above the photo's ${zp} (the photo covers it)`); break; }
    }
  }
  return out;
}

/** BACKING SHAPES in the LIVE check (15 Dec 2026, Northwind research-profile: the dark frame set behind the hero photo
 *  on purpose, part of it showing, failed the build's live check while the list check passed it). The owner's v8 rule
 *  (answer Q-LAYER-BACKING, 11 Dec 2026; the locked backingShape of scripts/layout-check.mjs, unchanged) applies to the
 *  saved page too: a SHAPE that would be a LAYER ORDER fault only on photos it backs (its layer lower, a part outside)
 *  is left out of the LAYER ORDER count on that device (its own margins are still checked). pageRuleFaults is locked
 *  in the check versions and stays as it is; this is its caller. (pure) */
export function withoutBackingShapes(blocks) {
  const half = (r) => [r[0], r[1] + 1, r[2], r[3] + 1]; const cells = (p) => Math.max(0, p[1] - p[0]) * Math.max(0, p[3] - p[2]);
  const both = (p, q) => Math.max(0, Math.min(p[1], q[1]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[2], q[2]));
  const photos = blocks.filter((x) => kindOf(x.v) === 'image');
  return blocks.map((b) => {
    if (kindOf(b.v) !== 'shape') return b;
    const out = { ...b };
    for (const [R, vis, z] of [['D', 'dv', 'dz'], ['M', 'mv', 'mz']]) {
      if (!b[R] || !b[vis]) continue; const hb = half(b[R]);
      const on = photos.filter((p) => p[R] && p[vis] && cells(hb) < cells(half(p[R])) && both(hb, half(p[R])) >= 0.5 * cells(hb) && b[z] <= p[z]);
      if (on.length && on.every((p) => backingShape(hb, half(p[R]), b[z], p[z]))) out[vis] = false;
    }
    return out;
  });
}

/**
 * The live check of a saved page document against the expanded list (pure). docSecs = the page's GRID sections in order;
 * listSecs = the list's grid sections in the same order (build-from-layout gridOnly). -> [items]
 */
export function liveCheckFaults(docSecs, listSecs, { slots = {}, extra = new Set() } = {}) {
  const out = [];
  if (docSecs.length !== listSecs.length) out.push(`LIVE CHECK: ${docSecs.length} grid sections on the page, ${listSecs.length} in the list`);
  docSecs.forEach((s, i) => {
    const n = i + 1;
    const blocks = Object.values(s?.fluidEngineContext?.gridContents ?? {}).map((g) => ({ v: g?.content?.value ?? {}, D: rectOf(g?.layout?.desktop), M: rectOf(g?.layout?.mobile), dv: g?.layout?.desktop?.visible !== false, mv: g?.layout?.mobile?.visible !== false, dz: Number(g?.layout?.desktop?.zIndex ?? 0), mz: Number(g?.layout?.mobile?.zIndex ?? g?.layout?.desktop?.zIndex ?? 0) }));
    const LAYER = /: LAYER ORDER /;
    out.push(...pageRuleFaults(blocks, n, listSecs[i]?.blocks).filter((x) => !LAYER.test(x)), ...pageRuleFaults(withoutBackingShapes(blocks), n, listSecs[i]?.blocks).filter((x) => LAYER.test(x)));
    const want = listSecs[i]?.blocks?.length;
    if (want != null && blocks.length !== want) out.push(`LIVE CHECK s${n}: ${blocks.length} blocks on the page, ${want} in the list (blocks added on top or left over)`);
    // how often the list has each content (a repeat the list wants is fine)
    const listCount = new Map();
    for (const b of listSecs[i]?.blocks ?? []) { const k = b.type === 'text' ? (b.items ? `text:${plain(b.items.join(' '))}` : b.parts ? `text:${plain(b.parts.map((p) => p.words).join(' '))}` : `text:${plain(b.words)}`) : b.type === 'button' ? `button:${plain(b.text)}` : null; if (k) listCount.set(k, (listCount.get(k) ?? 0) + 1); }
    const seen = new Map();
    for (const b of blocks) { const c = contentOf(b.v); if (!c) continue; seen.set(c, (seen.get(c) ?? 0) + 1); }
    // 14 Dec 2026 (alexmorgan Case Studies: "the same block 3 times (image:...)" for the 3 TikTok cards the LIST gives the
    // same picture): a picture the list itself repeats is uploaded once, so its blocks share one image id. The page's
    // picture repeats must be exactly the list's (the same counts); anything else stays a fault.
    const profile = (vals) => [...vals].filter((v) => v > 1).sort((a, b) => b - a).join();
    const listPics = new Map(); for (const b of listSecs[i]?.blocks ?? []) if (b.type === 'image') { const k = b.img ?? b.src ?? b.image ?? b.url ?? null; if (k) listPics.set(k, (listPics.get(k) ?? 0) + 1); }
    const pageImgs = [...seen.entries()].filter(([c]) => c.startsWith('image:')).map(([, k]) => k);
    const picsAsList = listPics.size > 0 && profile(pageImgs) === profile(listPics.values());
    for (const [c, k] of seen) {
      if (k < 2) continue;
      if (c.startsWith('image:') && picsAsList) continue;
      const allowed = [...listCount.entries()].filter(([lk]) => c.startsWith(lk.split('|')[0])).reduce((a, [, v]) => Math.max(a, v), 0);
      if (/^(image|form|code|accordion):/.test(c) || k > allowed) out.push(`LIVE CHECK s${n}: the same block ${k} times (${c.slice(0, 60)})`);
    }
    for (let a = 0; a < blocks.length; a++) for (let b = a + 1; b < blocks.length; b++) {
      const A = blocks[a]; const B = blocks[b]; const ka = kindOf(A.v); const kb = kindOf(B.v);
      for (const [dev, ra, rb, va, vb] of [['desktop', A.D, B.D, A.dv, B.dv], ['phone', A.M, B.M, A.mv, B.mv]]) {
        if (!ra || !rb || !va || !vb) continue;
        // (a number text on its native circle shape is owner method 4, 9 Dec 2026: on the same place on purpose)
        const onCircle = (P, Q) => kindOf(P.v) === 'text' && kindOf(Q.v) === 'shape' && Q.v?.value?.shape === 'circle';
        if (same(ra, rb) && (onCircle(A, B) || onCircle(B, A))) continue;
        // A PHOTO'S NATIVE SHADOW (16 Dec 2026, orla Contact + About: CURRENT-METHODS "Card / photo shadow = the native
        // shape Drop Shadow"): a shape with its Drop Shadow ON, on exactly the photo's place and on a LOWER layer, is the
        // photo's shadow (only its shadow shows). A shape without a shadow, or on the photo's layer or above, stays stacked.
        const zOf = (X) => (dev === 'desktop' ? X.dz : X.mz);
        const shadowOf = (S, P) => kindOf(S.v) === 'shape' && kindOf(P.v) === 'image' && S.v?.value?.showDropShadow === true && zOf(S) < zOf(P);
        if (same(ra, rb) && (shadowOf(A, B) || shadowOf(B, A))) continue;
        // AN OFFSET FRAME (19 Dec 2026, samleedesign Contact + Book: the approved rose card with a thin gold frame moved
        // 12px up-right; build plan "gold offset frame" = a no-fill shape on the card's cells with a native Design Offset):
        // two SHAPES on the same place, on different layers, one moved by its own native offset, is a frame, not a double
        const offsetOf = (X) => { const t = dev === 'desktop' ? X.v?.value?.transforms : (X.v?.value?.breakpointOverrides?.system_mobile?.transforms ?? X.v?.value?.transforms); return Math.abs(Number(t?.offset?.x?.value ?? 0)) + Math.abs(Number(t?.offset?.y?.value ?? 0)) > 0; };
        if (same(ra, rb) && ka === 'shape' && kb === 'shape' && zOf(A) !== zOf(B) && (offsetOf(A) || offsetOf(B))) continue;
        if (same(ra, rb)) { out.push(`LIVE CHECK s${n}: ${ka} and ${kb} on the same ${dev} place [${ra}] (stacked)`); continue; }
        if (tableCross(A, ra, B, rb)) continue;
        // PLANNED LAYERING (14 Dec 2026, Miss Coincidence The Book: the approved quote CARD lies over the lower part of
        // its photo and runs past it; DESIGN-THINKING "a caption card on a photo. Planned layering is design", LOOK-KIT 25
        // "overlapping cards"; v8 backing shape): a SHAPE and a PHOTO on DIFFERENT layers may lie partly over each other
        // (the one on top shows whole). The list check (layout-check layerFaults) keeps words and buttons above photos;
        // the same layer, or any other kind, stays a fault here.
        const layered = dev === 'desktop' && [ka, kb].sort().join() === 'image,shape' && A.dz !== B.dz;
        // ON A CARD OVER A PHOTO (15 Dec 2026, Miss Coincidence Home: the approved quote card lies over the lower part of
        // the coffee photo; its words and gold ornament lie wholly inside the card, the card on a higher layer than the
        // photo): a block wholly inside a shape that covers the photo there, on the shape's layer or above, is ON the card
        const onCard = (X, rx, P) => dev === 'desktop' && kindOf(P.v) === 'image' && blocks.some((S) => S !== X && S !== P && kindOf(S.v) === 'shape' && S.D && S.dv && inside(rx, S.D) && S.dz > P.dz && X.dz >= S.dz);
        if (onCard(A, ra, B) || onCard(B, rb, A)) continue;
        if (dev === 'desktop' && overlap(ra, rb) && !inside(ra, rb) && !inside(rb, ra) && !layered) out.push(`LIVE CHECK s${n}: ${ka} [${ra}] lies partly over ${kb} [${rb}] on desktop (a layer must lie wholly inside the block under it)`);
      }
    }
    for (const b of blocks) if (kindOf(b.v) === 'text') for (const f of colourSpanFaults(b.v.value?.html, { slots, extra })) out.push(`LIVE CHECK s${n}: ${f}`);
  });
  return [...new Set(out)];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const flag = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
  const [client, page] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--url');
  if (!client || !page) { console.log('usage: SQSP_SITE_URL=<site> node squarespace/live-check.mjs <clientId> <page> [--url <urlId>]'); process.exit(2); }
  assertNotOwnerManaged(client, page); // (owner-managed pages: never re-measured by the tool)
  const { readSite, readPage, expandPage, pageReader } = await import('./layout-list.mjs');
  const { gridOnly } = await import('./build-from-layout.mjs');
  const { gridSections, openSite, pageDoc } = await import('./page-data-blocks.mjs');
  const { extraColours } = await import('../scripts/layout-check.mjs');
  const { chromium } = await import('playwright-core');
  const site = readSite(client); const x = expandPage(readPage(client, page), site, { pageOf: pageReader(client) });
  const SITE = String(site.site ?? '').replace(/\/$/, '');
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', { timeout: 120000 });
  let doc;
  try { const { tab, cid } = await openSite(browser.contexts()[0], SITE, flag('--url') ?? page); try { const g = await pacedEval(tab, pageDoc, { id: cid }); if (g.status !== 200) throw new Error(`reading the page gave HTTP ${g.status}`); doc = JSON.parse(g.text); } finally { await tab.close().catch(() => {}); } } finally { await browser.close().catch(() => {}); }
  const items = liveCheckFaults(gridSections(doc), gridOnly(x), { slots: site.__slots ?? {}, extra: extraColours(site) });
  for (const i of items) console.log(i);
  console.log(items.length ? `LIVE CHECK FAILED: ${items.length} item(s)` : 'LIVE CHECK PASSED');
  process.exitCode = items.length ? 1 : 0;
}

/**
 * A FIRST BUILD ON AN EMPTY PAGE (14 Dec 2026, orla In Sync): quick.mjs compares the page after the save with the page
 * before it; an empty page had 0 faults, so EVERY look note of the new page (one-word lines, a face cut, a 1024 button
 * gap) was "new" and the build FAILED, though the grid round judged the same notes non-blocking. A quick fault as the
 * grid round's look line (pure): f = { w, type, px, text } -> "390px: LOOK 1px one-word-line ...".
 */
export const gridLookLine = (f) => `${f.w}px: LOOK ${Math.round(Number(f.px) || 0)}px ${f.type} ${String(f.text ?? '').replace(/\s+/g, ' ')}`.trim();
/** The faults the GRID's blocking rule blocks (pure): blockingFault = scripts/grid-design.mjs blockingFault (the gate's
 *  rule is passed in, not copied), version = the site's check version. */
export const gridBlockingFaults = (faults, blockingFault, version) => (faults ?? []).filter((f) => blockingFault(gridLookLine(f), { version }));
/** The build's count of new faults after its save (pure). out = the save queue's output; emptyBefore = the page had no
 *  block before this save. On an empty page only the new faults the grid's rule blocks count (quick.mjs prints them as
 *  "(N blocking by the grid rule)"); else every new fault counts, as before. -> { count, line } */
// 19 Dec 2026 (samleedesign Home change-only 9: "BUILD FAILED ... 1 new fault(s)" = a 390 pic-cut the page's approved
// exception names): the exceptions were applied only to the summary line, never to the faults themselves. quick.mjs
// now prints each one ("NEW AFTER SAVE <fault>"); keep(lines) -> the lines NOT accepted (exceptions.mjs applyExceptions).
// When every new fault is printed, only the kept ones count. Old code: an excepted new fault still failed the build.
export function liveNewFaults(out, { emptyBefore = false, keep = null } = {}) {
  const all = Number(/after save: (\d+) new fault/.exec(out ?? '')?.[1] ?? 0);
  const items = [...String(out ?? '').matchAll(/^(?:\[[^\]]*\])?\s*NEW AFTER SAVE (.+?)\s*$/gm)].map((m) => m[1]);
  if (keep && all && items.length === all) {
    const kept = keep(items); const accepted = items.length - kept.length;
    if (accepted && (!emptyBefore || !kept.length)) return { count: kept.length, accepted, line: kept.length ? `LIVE CHECK: ${kept.length} new fault(s) after the save (see the save log; ${accepted} accepted by an approved exception): ${kept.slice(0, 2).join(' | ')}` : null };
  }
  const blk = /after save: \d+ new fault\(s\) vs before \((\d+) blocking by the grid rule\)/.exec(out ?? '');
  if (!emptyBefore || !blk || !all) return { count: all, line: all ? `LIVE CHECK: ${all} new fault(s) after the save (see the save log)` : null };
  const n = Number(blk[1]);
  return { count: n, line: n ? `LIVE CHECK: ${n} new fault(s) after the save that the grid's rule blocks (an empty page before; ${all - n} look note(s) not counted; see the save log)` : null, notes: all - n };
}
