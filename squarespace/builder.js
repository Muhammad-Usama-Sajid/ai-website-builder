// Builds sections in the Squarespace editor from a plan, then checks the saved page against it.
// Uses the skills learned on the practice site (practice.js). Every block is tracked by its own
// Squarespace id, so it is always clear which block is being placed or checked.
//
// A section plan:
//   { theme: 'light', blocks: [
//       { type: 'text',   html: '<h2>…</h2><p>…</p>', col: [2, 14], row: [1, 4] },
//       { type: 'code',   html: '<div>…</div>',        col: [15, 26], row: [1, 6] },
//       { type: 'button', text: 'Book a visit', link: '/contact', col: [2, 7], row: [5, 6] },
//       { type: 'image',  file: 'C:/…/photo.jpg',      col: [15, 26], row: [1, 8] } ] }
// col/row are Fluid Engine grid lines [start, end] (26 columns: 1 and 26 are the side gutters).
//
//   node squarespace/builder.js test      builds a sample section on a new practice page and checks it
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { renderComponent } from '../server/design/components.js';
import { step, checkStop, checkSaveRefused, withSaveLock } from './runtime.js';
import { clockProblem } from './browser.js';
import {
  practiceBrowser, createBlankPage, renamePage, previewOf, openPracticePage, enterEdit, saveAndRead,
  openBlockMenu, pickBlockType, gridLines, openSectionSettings, wheelIntoView, sectionRect,
} from './practice.js';

/** Runs in the page: where block `i` is (top/bottom in the page's own view). */
function blockRect(i) { const el = document.querySelector(`.fe-block-${i}`); if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- reading the page

/** Runs in the page: content sections (never header/footer) with their blocks, ids and grid places. */
export function readSections() {
  return [...document.querySelectorAll('section[data-section-id]')].filter((s) => !s.closest('footer, header')).map((s) => ({
    id: s.getAttribute('data-section-id'),
    theme: s.getAttribute('data-section-theme') || null,
    blocks: [...s.querySelectorAll('.fe-block')].map((fe) => {
      const id = ([...fe.classList].find((c) => /^fe-block-./.test(c)) || '').replace('fe-block-', '');
      const b = fe.querySelector('.sqs-block');
      const cs = getComputedStyle(fe);
      const img = fe.querySelector('img');
      return {
        id,
        type: (b?.getAttribute('data-definition-name') || '').replace('website.components.', ''),
        text: (fe.innerText || '').trim().slice(0, 200),
        // Code or text that is really there (a code block can show only a picture, with no text).
        hasContent: (fe.querySelector('.sqs-code-container, .sqs-html-content')?.innerHTML.trim().length ?? 0) > 0,
        html: fe.querySelector('.sqs-html-content')?.innerHTML.slice(0, 2000) ?? null,
        href: fe.querySelector('a')?.getAttribute('href') ?? null,
        img: img ? (img.currentSrc || img.src || img.dataset.src || '').slice(0, 120) : null,
        col: [Number(cs.gridColumnStart), Number(cs.gridColumnEnd)],
        row: [Number(cs.gridRowStart), Number(cs.gridRowEnd)],
      };
    }),
  }));
}

export const sectionsNow = (page) => previewOf(page).evaluate(readSections);

/** Ids of all content blocks right now, to find the one just added. */
async function blockIds(page) {
  return new Set((await sectionsNow(page)).flatMap((s) => s.blocks.map((b) => b.id)));
}

// ---------------------------------------------------------------- placing blocks by id

async function boxOf(page, id) {
  const f = previewOf(page);
  const fbox = await (await f.frameElement()).boundingBox();
  await wheelIntoView(page, blockRect, id);
  const r = await f.evaluate((i) => { const el = document.querySelector(`.fe-block-${i}`); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }, id);
  return r ? { ...r, x: r.x + fbox.x, y: r.y + fbox.y, fbox } : null;
}

/**
 * A point (screen coordinates) inside block `id` where that block is the one on top, so a click
 * there selects it and not an overlapping block. Prefers the middle; avoids the edges (handles).
 */
export async function pointIn(page, id, attempt = 0) {
  const f = previewOf(page);
  const fbox = await (await f.frameElement()).boundingBox();
  await wheelIntoView(page, blockRect, id);
  // Candidate points where this block is on top inside the page…
  const points = await f.evaluate((i) => {
    const el = document.querySelector(`.fe-block-${i}`);
    if (!el) return [];
    const r = el.getBoundingClientRect();
    const out = [];
    for (const fy of [0.5, 0.35, 0.65, 0.25, 0.75, 0.1, 0.9, 0.04, 0.96]) for (const fx of [0.5, 0.3, 0.7, 0.2, 0.8, 0.06, 0.94, 0.02, 0.98]) {
      const vt = Math.max(r.top, 75); const vb = Math.min(r.bottom, innerHeight - 30);
      const x = r.left + r.width * fx; const y = vt + (vb - vt) * fy;
      const hit = document.elementFromPoint(x, y);
      if (hit && hit.closest('.fe-block') === el) out.push({ x, y });
    }
    return out;
  }, id);
  // …and not under one of the editor's own floating buttons (ADD SECTION, toolbars) above the page.
  for (const p of points) {
    const x = fbox.x + p.x; const y = fbox.y + p.y;
    const clear = await page.evaluate(([px, py]) => { const hit = document.elementFromPoint(px, py); return !!hit && hit.tagName === 'IFRAME'; }, [x, y]);
    if (clear) return { x, y };
  }
  // The editor pins toolbars near the top of the window: scroll so the block moves down, and try again.
  if (attempt < 3) {
    await page.mouse.move(fbox.x + fbox.width / 2, fbox.y + fbox.height / 2);
    await page.mouse.wheel(0, -220);
    await sleep(500);
    return pointInNoWheel(page, id, attempt + 1);
  }
  throw new Error(`block ${id} is covered (by other blocks or the editor's buttons) everywhere, so it cannot be clicked`);
}

/** pointIn without first scrolling the block to its usual place (used when retrying lower down). */
async function pointInNoWheel(page, id, attempt) {
  const f = previewOf(page);
  const fbox = await (await f.frameElement()).boundingBox();
  const points = await f.evaluate((i) => {
    const el = document.querySelector(`.fe-block-${i}`);
    if (!el) return [];
    const r = el.getBoundingClientRect();
    const out = [];
    for (const fy of [0.5, 0.35, 0.65, 0.25, 0.75, 0.1, 0.9, 0.04, 0.96]) for (const fx of [0.5, 0.3, 0.7, 0.2, 0.8, 0.06, 0.94, 0.02, 0.98]) {
      const vt = Math.max(r.top, 75); const vb = Math.min(r.bottom, innerHeight - 30);
      if (vb <= vt) continue;
      const x = r.left + r.width * fx; const y = vt + (vb - vt) * fy;
      const hit = document.elementFromPoint(x, y);
      if (hit && hit.closest('.fe-block') === el) out.push({ x, y });
    }
    return out;
  }, id);
  for (const p of points) {
    const x = fbox.x + p.x; const y = fbox.y + p.y;
    if (await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName === 'IFRAME', [x, y])) return { x, y };
  }
  if (attempt < 3) {
    await page.mouse.move(fbox.x + fbox.width / 2, fbox.y + fbox.height / 2);
    await page.mouse.wheel(0, -220);
    await sleep(500);
    return pointInNoWheel(page, id, attempt + 1);
  }
  throw new Error(`block ${id} is covered (by other blocks or the editor's buttons) everywhere, so it cannot be clicked`);
}

export async function spanOf(page, id) {
  return previewOf(page).evaluate((i) => {
    const el = document.querySelector(`.fe-block-${i}`);
    const cs = getComputedStyle(el);
    const span = { c1: Number(cs.gridColumnStart), c2: Number(cs.gridColumnEnd), r1: Number(cs.gridRowStart), r2: Number(cs.gridRowEnd) };
    if (Object.values(span).every(Number.isFinite)) return span;
    // A fresh block can report "auto": work out its lines from where it sits in its section's grid.
    const fe = el.closest('.fluid-engine');
    const g = getComputedStyle(fe);
    const r = fe.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    const lines = (sizes, gap, start) => { const out = [start]; for (const v of sizes) out.push(out[out.length - 1] + v + gap); return out; };
    const xs = lines(g.gridTemplateColumns.split(' ').map(parseFloat), parseFloat(g.columnGap) || 0, r.left);
    const ys = lines(g.gridTemplateRows.split(' ').map(parseFloat), parseFloat(g.rowGap) || 0, r.top);
    const nearest = (arr, v) => arr.reduce((best, x, k) => (Math.abs(x - v) < Math.abs(arr[best] - v) ? k : best), 0) + 1;
    return { c1: nearest(xs, b.left), c2: nearest(xs, b.right + (parseFloat(g.columnGap) || 0)), r1: nearest(ys, b.top), r2: nearest(ys, b.bottom + (parseFloat(g.rowGap) || 0)) };
  }, id);
}

const lineAt = (arr, k) => (k < arr.length ? arr[k] : arr[arr.length - 1] + (k - arr.length + 1) * (arr[arr.length - 1] - arr[arr.length - 2]));


/** After a drag: continue as soon as the blocks stop moving (two equal readings), at most 2.5 s. */
async function settle(page) {
  const snap = () => previewOf(page).evaluate(() => [...document.querySelectorAll('.fe-block')].map((b) => { const r = b.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`; }).join('|')).catch(() => '');
  let last = await snap(); let same = 0;
  for (let i = 0; i < 12 && same < 2; i++) { await sleep(200); const now = await snap(); same = now === last ? same + 1 : 0; last = now; }
}

/** Drags block `id` so its top-left sits on grid lines (col, row); reads back and re-aims. */
/**
 * How far from the window's top and bottom a drag may end. 220px keeps the editor from auto-scrolling
 * mid-drag; the FOOTER sets it lower: it is the bottom of the page (nothing left to scroll), so its
 * lower rows always sit near the window's bottom edge.
 */
export const DRAG = { edge: 220 };
/**
 * MOVE.keysOnly (25 Nov, phone stage): only the keyboard places blocks, no mouse-drag fallback. A drag round
 * scrolls the block into view and searches a free point to grab (up to ~80s each, 8 rounds per move); in
 * Mobile View the phone stage crawled through one section for the whole 40-minute limit. A stage whose time
 * budget is used up switches this on, so every remaining move takes seconds and the page still finishes.
 */
export const MOVE = { keysOnly: false, gen: 0 };
/** A move given up by its caller (time limit: MOVE.gen was raised) stops at its next round instead of dragging on in the background. */
const alive = (g) => { if (MOVE.gen !== g) throw new Error('move cancelled (time limit)'); };

export async function moveTo(page, id, sectionIndex, col, row) {
  const g0 = MOVE.gen;
  // Keyboard first (arrow keys, exact grid steps, no grabbing); the mouse drag below is the fallback.
  if (!process.env.SQSP_NO_KEYS) {
    const s0 = await spanOf(page, id);
    const k = await keyPlace(page, id, [col, col + (s0.c2 - s0.c1)], [row, row + (s0.r2 - s0.r1)], { tall: true }).catch(() => s0);
    if (k.c1 === col && k.r1 === row) return k;
    if (MOVE.keysOnly) return k;
  }
  let aim = { col, row };
  let lastSpan = null; let still = 0; // two drags that change nothing: the editor keeps it there, stop
  for (let i = 0; i < 8; i++) {
    alive(g0);
    const b = await boxOf(page, id);
    const g = await previewOf(page).evaluate(gridLines, sectionIndex);
    const pt = await pointIn(page, id); // a point where this block is on top (middle if possible)
    const grab = { x: pt.x - b.x, y: pt.y - b.y };
    const from = pt;
    const to = { x: b.fbox.x + lineAt(g.xs, aim.col - 1) + grab.x + 2, y: b.fbox.y + lineAt(g.ys, aim.row - 1) + grab.y + 2 };
    // A target more than a window away (long phone sections): go as far as the window allows this
    // time; the next round continues from there.
    const minY = b.fbox.y + DRAG.edge; const maxY = b.fbox.y + b.fbox.height - DRAG.edge; // away from the edges, where the editor auto-scrolls during a drag
    const hop = to.y < minY || to.y > maxY;
    if (hop) to.y = Math.max(minY, Math.min(maxY, to.y));
    for (const [k, v] of Object.entries({ fromX: from.x, fromY: from.y, toX: to.x, toY: to.y })) if (!Number.isFinite(v)) throw new Error(`bad position ${k}=${v} (block ${JSON.stringify(b)}, grid rows ${g.ys?.length}, cols ${g.xs?.length}, raw rows "${g.raw}", fluid grids on page ${g.sections}, aim ${JSON.stringify(aim)}, ys ${JSON.stringify((g.ys || []).slice(0, 4).map(Math.round))})`);
    // Deselect first: clicking a text block that is already selected puts it in typing mode, and the
    // drag would then select its words instead of moving the block.
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await sleep(300);
    // Press and move straight away (no click first): a click on a block holding text, followed by a
    // press, starts text editing instead of moving the block.
    await page.mouse.move(from.x, from.y);
    await sleep(300);
    await page.mouse.down();
    await page.mouse.move(from.x + 5, from.y + 5, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 25 });
    await sleep(150);
    await page.mouse.up();
    await settle(page);
    const s = await spanOf(page, id);
    if (s.c1 === col && s.r1 === row) return s;
    const key = `${s.c1}-${s.c2} ${s.r1}-${s.r2}`; still = key === lastSpan ? still + 1 : 0; lastSpan = key;
    if (still >= 2) break;
    // After a partial hop the aim stays the target itself; otherwise correct it by the miss.
    aim = hop ? { col, row } : { col: Math.min(26, Math.max(1, aim.col + (col - s.c1))), row: Math.max(1, aim.row + (row - s.r1)) };
  }
  return spanOf(page, id);
}

/**
 * Places block `id` on grid lines col [start, end], row [start, end] with Squarespace's own KEYBOARD
 * shortcuts (support.squarespace.com, "Squarespace keyboard shortcuts and tips" > Fluid Engine):
 * arrow keys move a selected block one grid cell, Ctrl + arrow keys resize it from its right / bottom
 * edge. The block is selected by giving it focus (no click), so a block lying under another one is no
 * problem and nothing is dragged (no auto-scroll, no drops between sections). Works the same in Mobile
 * View. The editor drops key presses that come too fast, so every round reads the place back and
 * corrects. Shrinks first, then moves, then grows, so a move never runs into the grid's edge.
 * `tall`: the height is left alone (text and code may be taller than planned).
 * Returns the span reached; the caller falls back to dragging if it is not the target.
 * Never press Shift + arrow (that changes the block's LAYER) or Delete here.
 */
export async function keyPlace(page, id, col, row, { tall = false, gap = 170, rounds = 5 } = {}) {
  const g0 = MOVE.gen;
  const press = async (key, n) => { for (let k = 0; k < n; k++) { alive(g0); await page.keyboard.press(key); await sleep(gap); } };
  const focus = async () => {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await sleep(200);
    const ok = await previewOf(page).evaluate((i) => { const el = document.querySelector(`.fe-block-${i}`); if (!el) return false; el.focus({ preventScroll: false }); return el.matches(':focus-within'); }, id).catch(() => false);
    if (!ok) throw new Error(`block ${id} could not be selected with the keyboard (focus)`);
    await sleep(250);
  };
  let s = await spanOf(page, id);
  for (let r = 0; r < rounds; r++) {
    const dw = (col[1] - col[0]) - (s.c2 - s.c1);
    const dh = tall ? 0 : (row[1] - row[0]) - (s.r2 - s.r1);
    const dx = col[0] - s.c1; const dy = row[0] - s.r1;
    if (!dx && !dy && !dw && !dh) return s;
    await focus();
    if (dw < 0) await press('Control+ArrowLeft', -dw);
    if (dh < 0) await press('Control+ArrowUp', -dh);
    if (dx) await press(dx > 0 ? 'ArrowRight' : 'ArrowLeft', Math.abs(dx));
    if (dy) await press(dy > 0 ? 'ArrowDown' : 'ArrowUp', Math.abs(dy));
    if (dw > 0) await press('Control+ArrowRight', dw);
    if (dh > 0) await press('Control+ArrowDown', dh);
    await settle(page);
    const before = s;
    s = await spanOf(page, id);
    if (JSON.stringify(s) === JSON.stringify(before)) break; // no key had any effect: let the caller drag
  }
  await page.keyboard.press('Escape').catch(() => {});
  return s;
}

/** Drags block `id`'s bottom-right corner to grid lines (colEnd, rowEnd); reads back and re-aims. */
/** True if nothing of the editor's own (toolbars, ADD SECTION…) sits over this screen point. */
async function clearAt(page, x, y) {
  return page.evaluate(([px, py]) => { const hit = document.elementFromPoint(px, py); return !!hit && hit.tagName === 'IFRAME'; }, [x, y]);
}

/** Drags from one screen point to another, with the mouse pressed. */
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 3, from.y + 3, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 25 });
  await sleep(150);
  await page.mouse.up();
  await settle(page);
}

/**
 * Resizes block `id` so it ends at grid lines (colEnd, rowEnd). Width and height are set
 * separately, with the right-middle handle and the bottom-middle handle (the far corner can be
 * off-screen or under the editor's section toolbar), each read back and re-aimed.
 */
export async function resizeTo(page, id, sectionIndex, colEnd, rowEnd) {
  const g0 = MOVE.gen;
  // Keyboard first (Ctrl + arrow keys); the handle drags below are the fallback.
  if (!process.env.SQSP_NO_KEYS) {
    const s0 = await spanOf(page, id);
    const k = await keyPlace(page, id, [s0.c1, colEnd], [s0.r1, rowEnd]).catch(() => s0);
    if (k.c2 === colEnd && k.r2 === rowEnd) return k;
    if (MOVE.keysOnly) return k;
  }
  // The resize handles sit at the exact middle of each edge: bring that point on screen first.
  const handle = async (side) => {
    const sel = await pointIn(page, id);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); // not in typing mode
    await sleep(300);
    await page.mouse.click(sel.x, sel.y);
    await sleep(600);
    // Scroll so the handle sits in the lower, clear part of the window: the editor pins its section
    // toolbar near the top, and a handle under it cannot be grabbed.
    for (let k = 0; k < 12; k++) {
      const fr0 = previewOf(page);
      const fb0 = await (await fr0.frameElement()).boundingBox();
      const y = await fr0.evaluate((args) => { const r = document.querySelector(`.fe-block-${args.i}`).getBoundingClientRect(); return args.side === 'right' ? r.top + r.height / 2 : r.bottom; }, { i: id, side });
      const low = fb0.height * 0.45; const high = fb0.height - 120;
      if (y >= low && y <= high) break;
      await page.mouse.move(fb0.x + fb0.width / 2, fb0.y + fb0.height / 2);
      await page.mouse.wheel(0, Math.round(y - (low + high) / 2));
      await sleep(450);
    }
    // Read the box without scrolling again (boxOf would scroll the block's top back into view).
    const fr = previewOf(page);
    const fbox = await (await fr.frameElement()).boundingBox();
    const rr = await fr.evaluate((i) => { const r = document.querySelector(`.fe-block-${i}`).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }, id);
    const b = { x: fbox.x + rr.x, y: fbox.y + rr.y, width: rr.width, height: rr.height, fbox };
    const from = side === 'right' ? { x: b.x + b.width, y: b.y + b.height / 2 } : { x: b.x + b.width / 2, y: b.y + b.height };
    return { b, from };
  };
  // Width
  let aim = colEnd;
  for (let i = 0; i < 4; i++) {
    alive(g0);
    const s0 = await spanOf(page, id);
    if (s0.c2 === colEnd) break;
    const { b, from } = await handle('right');
    const g = await previewOf(page).evaluate(gridLines, sectionIndex);
    // The outermost grid line of a full-width section lies just past the window's right edge: aim at
    // the last pixel instead (the editor snaps to that line).
    const to = { x: Math.min(b.fbox.x + lineAt(g.xs, aim - 1) - g.colGap / 2, b.fbox.x + b.fbox.width - 3), y: from.y };
    if (![from.x, from.y, to.x].every(Number.isFinite)) throw new Error('bad position while widening a block');
    if (!(await clearAt(page, from.x, from.y)) || !(await clearAt(page, to.x, to.y))) {
      // Something of the editor's is in the way: scroll a little and try again.
      await page.mouse.move(b.fbox.x + b.fbox.width / 2, b.fbox.y + b.fbox.height / 2);
      await page.mouse.wheel(0, i % 2 ? -160 : 160);
      await sleep(500);
      continue;
    }
    await drag(page, from, to);
    const s = await spanOf(page, id);
    aim = Math.min(27, Math.max(2, aim + (colEnd - s.c2)));
  }
  // Height (text and code blocks may stay taller than planned: their content needs the room)
  aim = rowEnd;
  for (let i = 0; i < 4; i++) {
    alive(g0);
    const s0 = await spanOf(page, id);
    if (s0.r2 === rowEnd) break;
    const { b, from } = await handle('bottom');
    const g = await previewOf(page).evaluate(gridLines, sectionIndex);
    const to = { x: from.x, y: b.fbox.y + lineAt(g.ys, aim - 1) - g.rowGap / 2 };
    if (![from.x, from.y, to.y].every(Number.isFinite)) throw new Error('bad position while sizing a block');
    if (!(await clearAt(page, from.x, from.y))) {
      await page.mouse.move(b.fbox.x + b.fbox.width / 2, b.fbox.y + b.fbox.height / 2);
      await page.mouse.wheel(0, 200);
      await sleep(500);
      continue;
    }
    await drag(page, from, to);
    const s = await spanOf(page, id);
    if (s.r2 === s0.r2 && s.r2 > rowEnd) break; // content keeps it taller: that is allowed
    aim = Math.max(2, aim + (rowEnd - s.r2));
  }
  return spanOf(page, id);
}

// ---------------------------------------------------------------- adding blocks

/** Removes one block (click it, block toolbar Remove) and checks that it is gone. */
async function removeBlockById(page, id) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(300);
    const pt = await pointIn(page, id);
    await page.mouse.click(pt.x, pt.y); await sleep(1100);
    const rm = page.getByRole('button', { name: 'Remove', exact: true }).filter({ visible: true });
    if (await rm.count()) { await rm.first().click({ timeout: 5000 }); await sleep(1500); }
    if (await previewOf(page).evaluate((i) => !document.querySelector(`.fe-block-${i}`), id)) return;
  }
  throw new Error(`block ${id} could not be removed`);
}

/** Adds one block of the plan to section `sectionIndex` and returns its id. */
// The editor's own draft save ("Saving..." under the page title) ignores a block chosen while it runs (25 Nov:
// adds failed with "found 0" whenever the title said Saving...): wait for it to end first (max 45s).
async function waitNotSaving(page) {
  for (let i = 0; i < 45; i++) {
    const busy = await page.evaluate(() => /saving/i.test(document.body.innerText.slice(0, 2000))).catch(() => false);
    if (!busy) return;
    await sleep(1000);
  }
}

export async function addBlock(page, sectionIndex, blk, { viaBlock = false } = {}) {
  const typeName = { text: 'Text', code: 'Code', button: 'Button', image: 'Image', shape: 'Shape', line: 'Line', video: 'Video', newsletter: 'Newsletter', accordion: 'Accordion', form: 'Form', map: 'Map', scheduling: 'Scheduling' }[blk.type];
  if (!typeName) throw new Error(`unknown block type "${blk.type}"`);
  let added = [];
  for (let attempt = 1; attempt <= 2 && added.length !== 1; attempt++) {
    await waitNotSaving(page);
    const before = await blockIds(page);
    const frame = await openBlockMenu(page, sectionIndex, { viaBlock });
    await waitNotSaving(page);
    await pickBlockType(frame, typeName);
    await sleep(2500);
    added = [...(await blockIds(page))].filter((i) => !before.has(i));
    if (added.length === 0 && attempt === 1) { await page.keyboard.press('Escape').catch(() => {}); await sleep(3000); } // nothing came: once more after the save
  }
  // No block at all: name the cause when it is the PC clock (25 Nov, see browser.js clockSkew).
  if (added.length !== 1) { const clock = added.length === 0 ? await clockProblem() : ''; throw new Error(`expected one new block, found ${added.length}${clock ? ` | ${clock}` : ''}`); }
  const id = added[0];
  const where = (await sectionsNow(page)).findIndex((sec) => sec.blocks.some((x) => x.id === id));
  if (where !== sectionIndex) {
    // Self-repair (2026-11-23): the Add Block button used belonged to another section (its toolbar
    // stays pinned). Remove the stray block and add it again, selecting the section through one of
    // its own blocks. If the stray block can't be removed, stop: the section is left without saving.
    const msg = `the new ${blk.type} block went into section ${where + 1}, not section ${sectionIndex + 1}`;
    if (viaBlock) throw new Error(msg);
    try { await removeBlockById(page, id); } catch (e) { throw new Error(`${msg}; removing it failed (${e.message.split(String.fromCharCode(10))[0]})`); }
    console.log(`  NOTE: ${msg}; removed it, adding it again through section ${sectionIndex + 1}'s own block`);
    return addBlock(page, sectionIndex, blk, { viaBlock: true });
  }
  // The new block is selected; fill it in.
  if (blk.type === 'text' && blk.fillNow) {
    await page.getByRole('button', { name: 'Write', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
    await sleep(1000);
    await previewOf(page).evaluate((h) => {
      const el = document.activeElement;
      if (!el?.isContentEditable) throw new Error('the text block is not ready for typing');
      const dt = new DataTransfer();
      dt.setData('text/html', h);
      dt.setData('text/plain', h.replace(/<[^>]+>/g, ' '));
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, blk.html);
    await sleep(1000);
  } else if (blk.type === 'code' && blk.fillNow) {
    // A plan can name a library component; it is rendered into the code block's HTML here.
    if (!blk.html && blk.component) blk.html = renderComponent(blk.component, blk.props ?? {}, blk.componentTheme, { tone: blk.tone ?? 'light', key: `kx-${id.slice(-8)}` });
    await fillCode(page, id, blk.html); // finds the Edit button wherever the editor puts it
  } else if (blk.type === 'button') {
    await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
    await sleep(1800);
    // The panel opens on the LAST tab used (often Design, where the first field is Opacity):
    // go to Content and type into the field labelled "Text".
    const content = page.getByRole('tab', { name: 'Content', exact: true }).filter({ visible: true }).first();
    if (await content.count()) { await content.click({ timeout: 5000 }); await sleep(900); }
    // FAIL-FAST (25 Nov: a button took 4.5-9 minutes in the loop's editor fallback, texts and pictures ~30s): every
    // wait here is bounded (10s), and the link panel is found the way the editor shows it: "ATTACH LINK" when the
    // button has no link, "Edit"/"EDIT" when it has one; its field's placeholder is "Enter link..."; Enter closes it.
    const t0 = Date.now(); const lap = (what) => { const s = Math.round((Date.now() - t0) / 1000); if (s >= 10) console.log(`    (button: ${what} after ${s}s)`); };
    const text = page.getByRole('textbox', { name: 'Text', exact: true }).or(page.getByLabel('Text', { exact: true })).filter({ visible: true }).first();
    await text.click({ timeout: 10000 });
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText(blk.text);
    lap('label');
    if (blk.link) {
      // inside the block's settings panel only (the block toolbar has an "Edit" button of its own)
      const form = page.locator('[data-test="website_component-block-editor-form"]').filter({ visible: true }).first();
      const opener = form.getByRole('button', { name: /^(attach link|edit link|edit)$/i }).or(form.getByText(/^(attach link|edit link|edit)$/i)).filter({ visible: true }).first();
      const field = page.locator('input[placeholder^="Enter link" i], input[type="url"]').filter({ visible: true }).first();
      if (!(await field.count())) { await opener.click({ timeout: 10000 }); await field.waitFor({ timeout: 10000 }); }
      await field.click({ timeout: 10000 });
      await page.keyboard.press('Control+A');
      await page.keyboard.insertText(blk.link);
      await page.keyboard.press('Enter'); // Enter applies the link and closes the link dialog
      await sleep(600);
      lap('link');
    }
  } else if (blk.type === 'image' && blk.file) {
    await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
    await sleep(1800);
    const input = page.locator('input[type="file"]');
    if (await input.count()) await input.first().setInputFiles(blk.file);
    else {
      const chooser = page.waitForEvent('filechooser', { timeout: 15000 });
      await page.getByRole('button', { name: /upload|add image|replace|select/i }).filter({ visible: true }).first().click({ timeout: 10000 });
      await (await chooser).setFiles(blk.file);
    }
    for (let i = 0; i < 30; i++) {
      const s = (await sectionsNow(page)).flatMap((x) => x.blocks).find((x) => x.id === id);
      if (s?.img && /squarespace-cdn|images\.squarespace|static1/.test(s.img)) break;
      await sleep(2000);
    }
  }
  await page.keyboard.press('Escape');
  await sleep(1000);
  return id;
}

/** Adds a blank Fluid Engine section at the end of the page content; returns its index. */
export async function addSection(page) {
  const count = (await sectionsNow(page)).length;
  if (count === 0) {
    await previewOf(page).getByRole('button', { name: /^add section$/i }).first().click({ timeout: 15000 });
  } else {
    // Select the last section by an empty spot in it (a click on a block would select the block),
    // then use the "ADD SECTION" button under it.
    const f = previewOf(page);
    const fbox = await (await f.frameElement()).boundingBox();
    await wheelIntoView(page, sectionRect, -1);
    const r = await f.evaluate(() => {
      const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header')).pop();
      const b = sec.getBoundingClientRect();
      const vt = Math.max(b.top, 80); const vb = Math.min(b.bottom, innerHeight - 40);
      for (const fy of [0.5, 0.3, 0.7, 0.2, 0.85]) for (const fx of [0.6, 0.75, 0.45, 0.9, 0.3]) {
        const y = vt + (vb - vt) * fy;
        const el = document.elementFromPoint(b.left + b.width * fx, y);
        if (el && sec.contains(el) && !el.closest('.fe-block, button, a')) return { x: b.left + b.width * fx, y };
      }
      // A section full of blocks: its side margins (outside the grid) are always empty.
      for (const fy of [0.5, 0.3, 0.7, 0.85]) for (const x of [b.right - 6, b.left + 6]) {
        const y = vt + (vb - vt) * fy;
        const el = document.elementFromPoint(x, y);
        if (el && sec.contains(el) && !el.closest('.fe-block, button, a')) return { x, y };
      }
      return { x: b.left + 10, y: b.top + b.height - 10 };
    });
    // Select it (hover first, then click; tried up to 3 times), then use the ADD SECTION button that appears.
    let target = null;
    for (let attempt = 0; attempt < 3 && !target; attempt++) {
      if (attempt === 0) {
        await page.mouse.move(fbox.x + r.x, fbox.y + r.y);
        await sleep(500);
        await page.mouse.click(fbox.x + r.x, fbox.y + r.y);
      } else {
        // A section fully covered by blocks (a full-bleed hero photo + gradient, Bloom 2026-11-23) has no empty
        // spot: select it THROUGH a block (focus the last block, Escape -> its section is selected).
        // Click a block with the mouse (selects it), then Escape: Squarespace then selects the block's section.
        const pt = await f.evaluate(() => {
          const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header')).pop();
          const bl = [...sec.querySelectorAll('.fe-block')].find((x) => x.getBoundingClientRect().height > 30) ?? sec.querySelector('.fe-block');
          if (!bl) return null;
          bl.scrollIntoView({ block: 'center' });
          const r2 = bl.getBoundingClientRect();
          return { x: r2.left + r2.width / 2, y: r2.top + Math.min(r2.height / 2, 60) };
        }).catch(() => null);
        if (pt) { await page.mouse.click(fbox.x + pt.x, fbox.y + pt.y); await sleep(1200); }
        await page.keyboard.press('Escape');
        await sleep(600);
        if (attempt === 2) { await page.keyboard.press('Escape'); }
      }
      await sleep(1500);
      const adds = page.locator('[data-test="section-add-button"]').filter({ visible: true });
      const any = page.getByRole('button', { name: /^add section$/i }).filter({ visible: true });
      if (await adds.count()) target = adds.last();
      else if (await any.count()) target = any.last();
      else { await page.keyboard.press('Escape'); await sleep(800); }
    }
    if (!target) throw new Error('the last section could not be selected to add a section after it');
    await target.click({ timeout: 10000 });
  }
  await page.waitForSelector('[data-test="catalog-dialog"]', { timeout: 20000 });
  await page.locator('[data-test="catalog-dialog"] [data-test="add-blank-options-button"]').click({ timeout: 15000 });
  await sleep(1500);
  await page.locator('[data-test="blank-section-option"]').click({ timeout: 10000 });
  await sleep(4000);
  const now = (await sectionsNow(page)).length;
  if (now !== count + 1) throw new Error(`the new section did not appear (${count} -> ${now})`);
  return now - 1;
}

export async function setTheme(page, sectionIndex, theme) {
  await openSectionSettings(page, sectionIndex);
  await page.getByRole('button', { name: /^colou?rs$/i }).or(page.getByRole('tab', { name: /^colou?rs$/i })).filter({ visible: true }).first().click({ timeout: 8000 });
  await sleep(1500);
  await page.locator(`[data-test="theme-card-${theme}"]`).first().click({ timeout: 8000 });
  await sleep(1500);
  await page.keyboard.press('Escape');
  await sleep(1000);
}

// ---------------------------------------------------------------- build + check

/**
 * Opens the code editor of code block `id`. The block is selected by keyboard focus; its toolbar's Edit
 * button can be in the editor OR inside the page preview frame (it was in the frame on draftsite, so a
 * search on the editor alone timed out). Fallbacks: Enter twice (Squarespace shortcut: Enter on a selected
 * block moves to its toolbar, Enter again presses Edit), then a click and a double-click.
 */
export async function openCodeEditor(page, id) {
  const open = async () => (await page.locator('.cm-content').filter({ visible: true }).count()) > 0;
  // A code panel still open from the block before would be taken for this block's editor (and the new
  // code pasted into the wrong block): close every open panel first.
  for (let k = 0; k < 5 && (await open()); k++) {
    await page.keyboard.press('Escape'); await sleep(700);
    if (await open()) { await page.mouse.click(5, 300); await sleep(700); }
  }
  if (await open()) throw new Error('a code panel from an earlier block would not close');
  const select = async () => {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(400);
    await previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i}`)?.focus(), id).catch(() => {});
    await sleep(700);
  };
  const editIn = (where) => where.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first();
  const attempts = [
    async () => { await select(); const b = editIn(previewOf(page)); if (await b.count()) await b.click({ timeout: 8000 }); },
    async () => { await select(); const b = editIn(page); if (await b.count()) await b.click({ timeout: 8000 }); },
    async () => { await select(); await page.keyboard.press('Enter'); await sleep(900); await page.keyboard.press('Enter'); },
    async () => { await page.keyboard.press('Escape'); const pt = await pointIn(page, id); await page.mouse.click(pt.x, pt.y); await sleep(900); const b = editIn(previewOf(page)); if (await b.count()) await b.click({ timeout: 8000 }); else await page.mouse.dblclick(pt.x, pt.y); },
  ];
  for (const a of attempts) {
    await a().catch(() => {});
    await sleep(1500);
    if (await open()) return;
  }
  throw new Error(`the code editor of block ${id} did not open`);
}

/** Puts the code into code block `id` (its code editor opened by openCodeEditor). */
export async function fillCode(page, id, html) {
  await openCodeEditor(page, id);
  const cm = page.locator('.cm-content').filter({ visible: true }).first();
  await cm.waitFor({ timeout: 15000 });
  // Focus, not a click: a long code's editor is taller than its panel, so a click at its middle lands
  // off-screen and times out (draftsite, 16k-character hero code).
  await cm.evaluate((el) => el.focus());
  await sleep(300);
  if (!(await cm.evaluate((el) => el.contains(document.activeElement) || el === document.activeElement))) await cm.click({ position: { x: 30, y: 8 }, timeout: 8000 });
  await page.keyboard.press('Control+A');
  // The new code goes in as a PASTE event on the code editor (it replaces the selection). Typing or
  // keyboard.insertText only reach the tab in FRONT: with several page tabs working at once the other
  // tabs' blocks were emptied and never refilled. A paste event works in any tab, and nothing is typed
  // (typing would also auto-close tags).
  const pasted = await cm.evaluate((el, text) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return el.innerText.length;
  }, html).catch(() => -1);
  await sleep(800);
  if (pasted < 0) { await page.keyboard.press('Delete'); await page.keyboard.insertText(html); await sleep(800); }
  await page.keyboard.press('Escape');
  await sleep(900);
  // Read back on the PAGE (the code editor only draws the lines on screen, so its text proves nothing):
  // the block must now show the new code's own words.
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim().toLowerCase();
  const words = norm(html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ')).slice(0, 40);
  // The block's own code also counts: its HTML must hold the new code's first class name. With several tabs
  // working, Squarespace can take well over 8 s to redraw a block (it showed "" while the code was in).
  const marker = (html.match(/class="([a-z][\w-]{3,})/i) || [])[1] ?? null;
  if (words || marker) {
    let shown = '';
    for (let i = 0; i < 30; i++) {
      const r = await previewOf(page).evaluate(([b, mk]) => { const el = document.querySelector(`.fe-block-${b}`); return { text: el?.innerText ?? '', has: !!(mk && el && el.innerHTML.includes(mk)) }; }, [id, marker]).catch(() => ({ text: '', has: false }));
      shown = norm(r.text);
      if (r.has) return;
      if (words && shown.replace(/[^a-z0-9]/g, '').includes(words.replace(/[^a-z0-9]/g, '').slice(0, 25))) return;
      await sleep(1000);
    }
    const diag = await previewOf(page)?.evaluate((b) => ({ exists: !!document.querySelector(`.fe-block-${b}`), blocks: document.querySelectorAll('.fe-block').length, url: location.pathname }), id).catch((e) => ({ err: String(e).slice(0, 80) }));
    await page.screenshot({ path: path.join(DATA, 'builder', 'evidence', `${new Date().toISOString().replace(/[:.]/g, '-')}-fillcode.png`) }).catch(() => {});
    throw new Error(`block ${id} does not show the new code (class "${marker}", text "${words.slice(0, 30)}…") after 30 s; it shows "${shown.slice(0, 50)}" | ${JSON.stringify(diag)} | cm open: ${await page.locator('.cm-content').filter({ visible: true }).count()}`);
  }
}

/** Pastes the formatted text into text block `id` (selected by a click on it, then its Write button). */
export async function fillText(page, id, html) {
  await waitNotSaving(page); // a text clicked during the editor's draft save does not take the cursor (25 Nov)
  await page.keyboard.press('Escape');
  await sleep(500);
  // A stray page-wide selection (left by an earlier failed try) hides the block toolbar: clear it.
  await previewOf(page).evaluate(() => window.getSelection()?.removeAllRanges()).catch(() => {});
  await page.evaluate(() => window.getSelection()?.removeAllRanges()).catch(() => {});
  // An open block settings panel (left by the step before) takes the click and the cursor never comes
  // ("nothing was typed" on every text block of a rebuilt section, 2026-11-21): close it first.
  const panel = page.locator('[data-test="website_component-block-editor-form"]').filter({ visible: true });
  const closePanels = async () => {
    for (let k = 0; k < 3 && (await panel.count().catch(() => 0)); k++) {
      await page.keyboard.press('Escape'); await sleep(500);
      if (await panel.count().catch(() => 0)) { await page.mouse.click(450, 27); await sleep(700); }
    }
  };
  await closePanels();
  // A text covered everywhere (a card text under its picture or shape) cannot be clicked: its editor is in
  // the page anyway, so it is focused directly.
  const pt = await pointIn(page, id).catch((e) => { if (/covered/.test(String(e?.message))) return null; throw e; });
  if (!pt) {
    await previewOf(page).evaluate((bid) => document.querySelector(`.fe-block-${bid} .ProseMirror, .fe-block-${bid} [contenteditable="true"]`)?.focus(), id).catch(() => {});
    await sleep(700);
  } else {
    await page.mouse.click(pt.x, pt.y);
    await sleep(900);
    if (await panel.count().catch(() => 0)) { await closePanels(); await page.mouse.click(pt.x, pt.y); await sleep(900); }
    const write = page.getByRole('button', { name: 'Write', exact: true }).filter({ visible: true }).first();
    if (await write.count()) await write.click({ timeout: 10000 });
    else { await page.mouse.dblclick(pt.x, pt.y); await sleep(900); } // no toolbar: a double-click starts typing too
  }
  // Wait for the text cursor; if it does not come, click inside the block to put it there.
  const ready = () => previewOf(page).evaluate((bid) => { const a = document.activeElement; return !!a?.isContentEditable && !!a.closest(`.fe-block-${bid}`); }, id).catch(() => false);
  for (let i = 0; i < 10 && !(await ready()); i++) {
    await sleep(500);
    if (i === 3 || i === 7) { await closePanels(); const p = await pointIn(page, id).catch(() => null); if (p) { await page.mouse.dblclick(p.x, p.y); await sleep(900); } }
    // Squarespace's newer text editor (Tiptap/ProseMirror, seen on Northwind 2026-11-23): after a block is
    // moved and resized, neither "Write" nor clicks give it the cursor, and the block's Design/Animation
    // popover can take the clicks. Focusing its editor directly works (probed: click+Enter and
    // double-click failed, focus() typed).
    if (i === 1 || i === 5) {
      const design = page.getByRole('tab', { name: 'Animation', exact: true }).filter({ visible: true });
      for (let k = 0; k < 3 && (await design.count().catch(() => 0)); k++) { await page.keyboard.press('Escape'); await sleep(600); }
      await previewOf(page).evaluate((bid) => document.querySelector(`.fe-block-${bid} .ProseMirror, .fe-block-${bid} [contenteditable="true"]`)?.focus(), id).catch(() => {});
      await sleep(700);
    }
  }
  // Never select-all outside the block: that selects the whole page and breaks the next step.
  if (!(await ready())) { await page.keyboard.press('Escape'); throw new Error('the text block did not take the cursor (nothing was typed)'); }
  // Replace, never add to, what is already in the block.
  await page.keyboard.press('Control+A');
  await sleep(300);
  await previewOf(page).evaluate((h) => {
    const el = document.activeElement;
    if (!el?.isContentEditable) throw new Error('the text block is not ready for typing');
    const dt = new DataTransfer();
    dt.setData('text/html', h);
    dt.setData('text/plain', h.replace(/<[^>]+>/g, ' '));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, html);
  await sleep(1000);
  await page.keyboard.press('Escape');
  await sleep(900);
}

/** Clicks Save and waits until it greys out (the page stays in edit mode). */
export async function saveNow(page) {
  const save = page.locator('[data-test="frameToolbarSave"]');
  // Open panels (code editor, block settings, library) can swallow the click: close them first.
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(400); }
  if (!(await save.isEnabled().catch(() => false))) return; // nothing unsaved (greyed out)
  // Saves of all tabs go one after another (the save queue in runtime.js).
  return withSaveLock(() => saveClick(page, save));
}

async function saveClick(page, save) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (!(await save.isEnabled().catch(() => false))) return; // nothing unsaved (greyed out)
    await checkSaveRefused(page);
    await save.click({ timeout: 15000 });
    for (let i = 0; i < 40 && (await save.isEnabled().catch(() => false)); i++) { await sleep(1000); await checkSaveRefused(page); }
    if (!(await save.isEnabled().catch(() => false))) return; // saved: the button greyed out
    await page.mouse.click(450, 27); await sleep(1000); // click the empty top bar, then try again
  }
  throw new Error('Save did not go through (the Save button stayed active)');
}

/** Builds one section from its plan on the page being edited. Returns the block ids in plan order. */
export async function buildSection(page, plan, log = console.log) {
  let sectionIndex;
  sectionIndex = await step('add section', () => addSection(page), { page, label: 'adding a new section' });
  log(`  section ${sectionIndex + 1} added`);
  if (plan.theme) { await step('set section theme', () => setTheme(page, sectionIndex, plan.theme), { page, label: `section ${sectionIndex + 1} colour theme` }); log(`  colour theme: ${plan.theme}`); }
  const ids = [];
  for (const [i, blk] of plan.blocks.entries()) {
    const where = `section ${sectionIndex + 1}, block ${i + 1} (${blk.type}${blk.component ? ` ${blk.component}` : ''})`;
    let id;
    // Not retried: a retry could add a second block. A failure here stops the section (nothing unsaved is kept).
    id = await step(`add ${blk.type} block`, () => addBlock(page, sectionIndex, blk), { page, retries: 0, label: `${where}, adding it` });
    // Position and size, checked together: resizing can shift a block's top edge, so it is
    // moved back and the size checked again, until both match the plan.
    let s = null;
    for (let round = 0; round < 3; round++) {
      checkStop();
      await step('move block', () => moveTo(page, id, sectionIndex, blk.col[0], blk.row[0]), { page, label: `${where}, placing it` });
      if (blk.type === 'text' || blk.type === 'code') {
        // Placed and sized while still empty (a block full of pasted text will not drag);
        // the text is pasted after, and grows downward from the planned top-left.
        s = await step('resize block', () => resizeTo(page, id, sectionIndex, blk.col[1], blk.row[1]), { page, label: `${where}, sizing it` });
        if (s.c1 === blk.col[0] && s.r1 === blk.row[0] && s.c2 === blk.col[1]) break;
      } else {
        s = await step('resize block', () => resizeTo(page, id, sectionIndex, blk.col[1], blk.row[1]), { page, label: `${where}, sizing it` });
        if (s.c1 === blk.col[0] && s.r1 === blk.row[0] && s.c2 === blk.col[1] && s.r2 === blk.row[1]) break;
      }
    }
    try {
      if (blk.type === 'text') { await step('fill text', () => fillText(page, id, blk.html), { page, label: `${where}, writing its text` }); s = await spanOf(page, id); }
      if (blk.type === 'code') {
        if (!blk.html && blk.component) blk.html = renderComponent(blk.component, blk.props ?? {}, blk.componentTheme, { tone: blk.tone ?? 'light', key: `kx-${id.slice(-8)}` });
        await step('fill code', () => fillCode(page, id, blk.html), { page, label: `${where}, putting in its code` });
        s = await spanOf(page, id);
      }
    } catch (e) { throw new Error(`${where}, filling it in: ${e.message.split(String.fromCharCode(10))[0]}`); }
    log(`  block ${i + 1} (${blk.type}) at columns ${s.c1}-${s.c2}, rows ${s.r1}-${s.r2}`);
    ids.push(id);
  }
  return { sectionIndex, ids };
}

/** Compares the saved section with its plan, block by block. */
export function compareSection(plan, saved, ids) {
  const issues = [];
  const notes = [];
  if (plan.theme && saved.theme !== plan.theme) issues.push(`colour theme is "${saved.theme}", plan says "${plan.theme}"`);
  for (const [i, blk] of plan.blocks.entries()) {
    const b = saved.blocks.find((x) => x.id === ids[i]);
    const name = `block ${i + 1} (${blk.type})`;
    if (!b) { issues.push(`${name} is missing`); continue; }
    const marginOnly = blk.type === 'text' && blk.col[1] === 26 && b.col[1] === 27 && b.col[0] === blk.col[0];
    if (marginOnly) notes.push(`${name} reaches into the right margin (columns ${b.col.join('-')}); its text does not`);
    else if (b.col[0] !== blk.col[0] || b.col[1] !== blk.col[1]) issues.push(`${name} columns ${b.col.join('-')}, plan ${blk.col.join('-')}`);
    if (b.row[0] !== blk.row[0]) issues.push(`${name} starts at row ${b.row[0]}, plan ${blk.row[0]}`);
    else if (b.row[1] !== blk.row[1]) {
      // A text block taller than planned is its text needing more room: a note for the designer, not a build fault.
      if (blk.type === 'text' || blk.type === 'code') notes.push(`${name} takes rows ${b.row.join('-')} for its content (plan gave ${blk.row.join('-')})`);
      else issues.push(`${name} rows ${b.row.join('-')}, plan ${blk.row.join('-')}`);
    }
    const words = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (blk.type === 'text' && !words(b.text).includes(words(blk.html).slice(0, 30))) issues.push(`${name} text differs: "${b.text.slice(0, 50)}"`);
    if (blk.type === 'button' && (b.text !== blk.text || (blk.link && !String(b.href).includes(blk.link)))) issues.push(`${name} is "${b.text}" -> ${b.href}`);
    if (blk.type === 'image' && !/squarespace-cdn|images\.squarespace|static1/.test(b.img ?? '')) issues.push(`${name} has no uploaded picture`);
    if (blk.type === 'code' && !b.text) issues.push(`${name} shows nothing`);
  }
  return { issues, notes };
}

/**
 * Builds every section of a page plan on page `urlId` (practice site), saves once, reads the
 * saved page back and compares each section with its plan. `componentTheme` styles library components.
 */
export async function buildPage(ctx, urlId, pagePlan, componentTheme, log = console.log, { from = 1 } = {}) {
  const page = await enterEdit(ctx, urlId);
  const built = [];
  const already = (await sectionsNow(page)).length; // sections built by an earlier run
  for (const [i, sec] of pagePlan.sections.entries()) {
    if (i + 1 < from) { built.push({ sectionIndex: already - (from - 1) + i, ids: null }); continue; }
    log(`Section ${i + 1} of ${pagePlan.sections.length}${sec.purpose ? ` (${sec.purpose})` : ''}`);
    // A plan from the design step already carries them (server/design/themes.js prepareForBuild), matching its mockup.
    for (const blk of sec.blocks) if (blk.type === 'code') { blk.componentTheme ??= componentTheme; blk.tone ??= ['dark', 'dark-bold', 'black', 'black-bold'].includes(sec.theme) ? 'dark' : 'light'; }
    built.push(await buildSection(page, sec, log));
    await step('save', () => saveNow(page), { page, label: `saving section ${i + 1}` }); // progress is kept even if a later section fails
    checkStop();
    log(`  saved`);
  }
  await saveAndRead(ctx, page, urlId);
  const { page: v, frame } = await openPracticePage(ctx, urlId);
  const saved = await frame.evaluate(readSections);
  await v.close();
  const report = pagePlan.sections.map((sec, i) => (built[i].ids ? { section: i + 1, ...compareSection(sec, saved[built[i].sectionIndex] ?? { blocks: [] }, built[i].ids) } : { section: i + 1, issues: [], notes: ['built by an earlier run, not re-checked'] }));
  return report;
}

async function testPage() {
  const { DEMO_THEMES } = await import('../server/design/demo.js');
  const urlId = process.argv[3];
  if (!urlId) throw new Error('give an empty practice page address, e.g. new-page-5');
  const pic = path.join(DATA, 'editor-map', 'zz-practice.jpg');
  const plan = {
    title: 'ZZ page test',
    sections: [
      { purpose: 'hero', theme: 'light', blocks: [
        { type: 'code', component: 'eyebrow', props: { text: 'Now booking for spring', align: 'left', variant: 'soft', dot: true }, col: [2, 10], row: [2, 3] },
        { type: 'text', html: '<h1>Fitted furniture for rooms where nothing is square</h1><p>Measured on site, built in our workshop, hand-painted in your home.</p>', col: [2, 14], row: [4, 9] },
        { type: 'button', text: 'Book a visit', link: '/contact', col: [2, 7], row: [11, 12] },
        { type: 'image', file: pic, col: [15, 26], row: [2, 12] },
      ] },
      { purpose: 'stats', theme: 'dark', blocks: [
        { type: 'code', component: 'stats', props: { variant: 'divided', items: [{ value: 2014, plain: true, label: 'Building since' }, { value: 3, label: 'Joiners' }, { value: 5, suffix: '-year', label: 'Guarantee' }] }, col: [2, 26], row: [2, 6] },
      ] },
    ],
  };
  const { hidden, ctx } = await practiceBrowser();
  try {
    const report = await buildPage(ctx, urlId, plan, DEMO_THEMES.joinery);
    let ok = true;
    for (const r of report) {
      for (const n of r.notes) console.log(`  note (section ${r.section}): ${n}`);
      for (const x of r.issues) { ok = false; console.log(`  DIFFERENCE (section ${r.section}): ${x}`); }
    }
    const { page: v } = await openPracticePage(ctx, urlId);
    await v.screenshot({ path: path.join(DATA, 'editor-map', 'builder-page-test.jpg'), type: 'jpeg', quality: 60, fullPage: true });
    await v.close();
    console.log(ok ? 'CHECK OK: every section matches its plan' : 'CHECK: differences listed above');
  } finally {
    await hidden.close();
  }
}

async function test() {
  const name = `ZZ Builder Test ${new Date().toISOString().slice(5, 16).replace(/[-:T]/g, '')}`;
  const useUrl = process.argv[3] ?? null; // an existing practice page to build on (else a new one is made)
  const pic = path.join(DATA, 'editor-map', 'zz-practice.jpg');
  if (!fs.existsSync(pic)) throw new Error(`no test picture at ${pic}`);
  const plan = {
    theme: 'light',
    blocks: [
      { type: 'text', html: '<h2>Fitted furniture for rooms where nothing is square</h2><p>Measured on site, built in our own workshop, fitted and hand-painted in your home.</p>', col: [2, 13], row: [2, 6] },
      { type: 'button', text: 'Book a visit', link: '/contact', col: [2, 7], row: [7, 8] },
      { type: 'image', file: pic, col: [15, 26], row: [1, 9] },
    ],
  };
  const { hidden, ctx } = await practiceBrowser();
  try {
    let urlId = useUrl;
    if (!urlId) {
      console.log(`Creating page "${name}"…`);
      const made = await createBlankPage(ctx, name);
      urlId = made.added?.[0]?.url;
      if (!urlId) throw new Error('the new page was not found in the page list');
      await made.page.close();
      await renamePage(ctx, 'New Page', name, urlId);
    }
    console.log(`Building one section on /${urlId}…`);
    const page = await enterEdit(ctx, urlId);
    const { sectionIndex, ids } = await buildSection(page, plan);
    await saveAndRead(ctx, page, urlId);
    const { page: v, frame } = await openPracticePage(ctx, urlId);
    const saved = (await frame.evaluate(readSections))[sectionIndex];
    await v.screenshot({ path: path.join(DATA, 'editor-map', 'builder-test.jpg'), type: 'jpeg', quality: 60 });
    await v.close();
    const { issues, notes } = compareSection(plan, saved, ids);
    for (const n of notes) console.log(`  note: ${n}`);
    console.log(issues.length ? `CHECK: ${issues.length} differences:\n  - ${issues.join('\n  - ')}` : 'CHECK OK: the saved section matches the plan block for block');
  } finally {
    await hidden.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'builder.js') {
  if (process.argv[2] === 'test-page') testPage().catch((e) => { console.error('Page test failed:', e.message.split('\n')[0]); process.exitCode = 1; });
  else if (process.argv[2] === 'test') test().catch((e) => { console.error('Builder test failed:', e.message.split('\n')[0]); process.exitCode = 1; });
  else console.log('Usage: node squarespace/builder.js test [practice page address, e.g. new-page-2]');
}

// ---------------------------------------------------------------- vertical alignment (owner's rule, 2026-11-24)

/** A block's vertical alignment as the page shows it: 'top' | 'center' | 'bottom'. */
export const vAlignOf = (page, id) => previewOf(page).evaluate((i) => {
  const b = document.querySelector(`.fe-block-${i} .sqs-block`);
  const j = b ? getComputedStyle(b).justifyContent : '';
  return j === 'flex-end' ? 'bottom' : j === 'center' ? 'center' : 'top';
}, id);

/**
 * Sets a text or line block's vertical alignment with the editor's own "Align Vertically" control and
 * reads it back from the page. Returns true when it changed something. Throws when it did not take.
 */
export async function setVAlign(page, id, align) {
  if ((await vAlignOf(page, id)) === align) return false;
  const name = { top: 'Align Top', center: 'Align Center', bottom: 'Align Bottom' }[align];
  if (!name) throw new Error(`unknown vertical alignment "${align}"`);
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(300);
    // Select by a click; a block covered by others is selected by keyboard focus instead.
    const pt = await pointIn(page, id).catch(() => null);
    if (pt && attempt < 2) { await page.mouse.click(pt.x, pt.y); await sleep(1000); }
    else { await previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i}`)?.focus({ preventScroll: false }), id); await sleep(1000); }
    const open = page.locator('[aria-label="Align Vertically"]').filter({ visible: true }).first();
    if (!(await open.count())) continue;
    await open.click({ timeout: 5000 }).catch(() => {}); await sleep(700);
    await page.locator(`[aria-label="${name}"]`).filter({ visible: true }).first().click({ timeout: 5000 }).catch(() => {});
    await sleep(900);
    if ((await vAlignOf(page, id)) === align) { await page.keyboard.press('Escape'); await sleep(300); return true; }
  }
  throw new Error(`block ${id}: vertical alignment did not become ${align}`);
}

// ---------------------------------------------------------------- fast keyboard placement (phone stage, 25 Nov)
// MEASURED in Mobile View on a loaded PC (25 Nov): a block answers to the arrow keys only while it is the
// SELECTED one (data-is-selected="true") AND holds the keyboard focus. Selecting by focus takes 0.3-3 s; the
// focus can fall back to the page body when the editor redraws the block (then every key is lost, silently).
// One arrow key = one grid cell, and the editor needs 0.2-1.2 s to redraw before it takes the next one: keys
// sent faster are dropped. So every key is sent only after the previous one has SHOWN on the grid, from inside
// the page (no round trip per key): 0.2-0.5 s per cell, where fixed 170 ms pauses lost keys and a mouse drag
// took 20 s. Moving down past the last row adds rows by itself. A text block cannot be made shorter than its words.

/** Runs in the page: is block `i` selected, and where is the keyboard focus? */
function feSelectState(i) {
  const el = document.querySelector(`.fe-block-${i}`);
  if (!el) return null;
  const a = document.activeElement;
  const inside = !!a && el.contains(a);
  return { selected: el.getAttribute('data-is-selected') === 'true', focus: a === el, inside, typing: inside && a !== el && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) };
}

/**
 * Runs in the page: sends up to `n` arrow keys (with Ctrl when `ctrl`: resize) to block `id`, each one only
 * after the one before has changed the block's grid place. Stops after `tries` keys in a row without effect
 * (the editor refuses the move: grid edge, text cannot be shorter) or when `budgetMs` is used.
 * Returns { done, note, at: "c1,c2,r1,r2", ms }.
 */
function feKeys({ id, key, ctrl, n, stepMs, tries, budgetMs }) {
  const codes = { ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39 };
  const find = () => document.querySelector(`.fe-block-${id}`);
  const read = () => { const el = find(); if (!el) return null; const c = getComputedStyle(el); return `${c.gridColumnStart},${c.gridColumnEnd},${c.gridRowStart},${c.gridRowEnd}`; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  return (async () => {
    const t00 = performance.now(); let done = 0; let miss = 0; let note = null;
    while (done < n) {
      if (performance.now() - t00 > budgetMs) { note = 'time'; break; }
      const el = find();
      if (!el) { note = 'gone'; break; }
      const a = document.activeElement;
      if (a !== el) {
        if (a && el.contains(a) && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { note = 'typing'; break; }
        if (!a || !el.contains(a)) { el.focus(); await wait(80); }
      }
      if (el.getAttribute('data-is-selected') !== 'true') {
        let ok = false;
        for (let w = 0; w < 50 && !ok; w++) { await wait(60); ok = find()?.getAttribute('data-is-selected') === 'true'; }
        if (!ok) { note = 'not selected'; break; }
        continue;
      }
      const before = read();
      const target = document.activeElement && el.contains(document.activeElement) ? document.activeElement : el;
      const init = { key, code: key, keyCode: codes[key], which: codes[key], bubbles: true, cancelable: true, composed: true, ctrlKey: !!ctrl };
      target.dispatchEvent(new KeyboardEvent('keydown', init));
      target.dispatchEvent(new KeyboardEvent('keyup', init));
      let moved = false; const t0 = performance.now();
      while (performance.now() - t0 < stepMs) { await wait(12); if (read() !== before) { moved = true; break; } }
      if (moved) { done++; miss = 0; } else if (++miss >= tries) { note = 'no effect'; break; }
    }
    return { done, note, at: read(), ms: Math.round(performance.now() - t00) };
  })();
}

/**
 * Makes block `id` the selected block with the keyboard focus on it (no click: a covered block is no problem),
 * and CONFIRMS it (data-is-selected and the focus), waiting as long as the editor needs. A click is the last
 * resort. Throws when the block cannot be selected.
 */
export async function selectForKeys(page, id, { waitMs = 6000 } = {}) {
  const f = () => previewOf(page);
  const state = () => f().evaluate(feSelectState, id).catch(() => null);
  let st = await state();
  if (!st) throw new Error(`block ${id} is not on the page`);
  if (st.selected && st.focus) return true;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (st?.typing || attempt > 0) { await page.keyboard.press('Escape').catch(() => {}); await sleep(200); }
    await f().evaluate((i) => document.querySelector(`.fe-block-${i}`)?.focus({ preventScroll: false }), id).catch(() => {});
    const t0 = Date.now();
    while (Date.now() - t0 < waitMs) {
      st = await state();
      if (st?.selected && st.focus) return true;
      // The editor redrew the block and the focus fell back to the page: give it the focus again.
      if (st && !st.inside) await f().evaluate((i) => document.querySelector(`.fe-block-${i}`)?.focus({ preventScroll: true }), id).catch(() => {});
      await sleep(80);
    }
  }
  // Last resort: a real click on a point where this block is on top, then the focus on the block itself.
  const pt = await pointIn(page, id).catch(() => null);
  if (pt) {
    await page.keyboard.press('Escape').catch(() => {}); await sleep(200);
    await page.mouse.click(pt.x, pt.y); await sleep(600);
    await f().evaluate((i) => { const el = document.querySelector(`.fe-block-${i}`); if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true }); }, id).catch(() => {});
    for (let k = 0; k < 40; k++) { st = await state(); if (st?.selected && st.inside && !st.typing) return true; await sleep(80); }
  }
  throw new Error(`block ${id} could not be selected (focus and click both failed)`);
}

/**
 * Puts block `id` on grid lines col [start, end], row [start, end] with the editor's own arrow keys, every key
 * confirmed on the grid before the next (see the measurements above). Narrows and shortens first, then moves,
 * then widens and lengthens. `tall`: the height is left alone. `atLeast`: a block that holds words (text, form)
 * may stay TALLER than planned when the editor refuses to shorten it (its content needs the rows).
 * Works in Mobile View and on desktop. Never Shift + arrow (layer), never Delete.
 * Returns the span reached: { c1, c2, r1, r2, ok, floor, steps, ms }. Throws on its time limit (`budgetMs`).
 */
export async function fastPlace(page, id, col, row, { tall = false, atLeast = false, budgetMs = 90000, stepMs = 2500 } = {}) {
  const g0 = MOVE.gen; const t0 = Date.now();
  let floor = false; let steps = 0; let inPage = !process.env.SQSP_REAL_KEYS;
  const hit = (s) => s.c1 === col[0] && s.c2 === col[1] && s.r1 === row[0] && (tall || s.r2 === row[1] || (atLeast && floor && s.r2 > row[1]));
  const timeUp = () => { if (Date.now() - t0 > budgetMs) throw new Error(`placing block ${id} took more than ${Math.round(budgetMs / 1000)}s (time limit)`); };
  const flat = (s) => `${s.c1},${s.c2},${s.r1},${s.r2}`;
  const realKeys = async (key, ctrl, n, tries) => {
    let done = 0; let miss = 0; let note = null;
    while (done < n) {
      alive(g0); timeUp();
      const before = flat(await spanOf(page, id));
      await page.keyboard.press(ctrl ? `Control+${key}` : key);
      let moved = false; const t1 = Date.now();
      while (Date.now() - t1 < stepMs) { await sleep(40); if (flat(await spanOf(page, id)) !== before) { moved = true; break; } }
      if (moved) { done++; miss = 0; } else if (++miss >= tries) { note = 'no effect'; break; }
    }
    return { done, note };
  };
  const run = async (key, ctrl, n, tries = 2) => {
    if (n <= 0) return { done: 0, note: null };
    let r = null; let sent = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      alive(g0); timeUp();
      const left = budgetMs - (Date.now() - t0);
      r = inPage
        ? await previewOf(page).evaluate(feKeys, { id, key, ctrl, n: n - sent, stepMs, tries, budgetMs: Math.max(1500, Math.min(left, (n - sent) * 3000 + 5000)) }).catch((e) => ({ done: 0, note: String(e.message).split(String.fromCharCode(10))[0] }))
        : await realKeys(key, ctrl, n - sent, tries);
      sent += r.done; steps += r.done;
      // The block lost its selection (or went into typing mode): select it again and send the rest.
      if ((r.note === 'not selected' || r.note === 'typing') && sent < n) { await selectForKeys(page, id); continue; }
      break;
    }
    return { done: sent, note: r?.note ?? null };
  };
  let s = await spanOf(page, id);
  for (let round = 0; round < 5 && !hit(s); round++) {
    alive(g0); timeUp();
    const was = flat(s);
    await selectForKeys(page, id);
    if (col[1] - col[0] < s.c2 - s.c1) { await run('ArrowLeft', true, (s.c2 - s.c1) - (col[1] - col[0])); s = await spanOf(page, id); }
    if (!tall && !floor && row[1] - row[0] < s.r2 - s.r1) {
      const want = (s.r2 - s.r1) - (row[1] - row[0]);
      const r = await run('ArrowUp', true, want, 1);
      if (r.done < want) floor = true; // its content needs the rows
      s = await spanOf(page, id);
    }
    if (s.c1 !== col[0]) { await run(col[0] > s.c1 ? 'ArrowRight' : 'ArrowLeft', false, Math.abs(col[0] - s.c1)); s = await spanOf(page, id); }
    if (s.r1 !== row[0]) { await run(row[0] > s.r1 ? 'ArrowDown' : 'ArrowUp', false, Math.abs(row[0] - s.r1)); s = await spanOf(page, id); }
    if (col[1] - col[0] > s.c2 - s.c1) { await run('ArrowRight', true, (col[1] - col[0]) - (s.c2 - s.c1)); s = await spanOf(page, id); }
    if (!tall && row[1] - row[0] > s.r2 - s.r1) { await run('ArrowDown', true, (row[1] - row[0]) - (s.r2 - s.r1)); s = await spanOf(page, id); }
    if (flat(s) === was) {
      // A round in which no key did anything: once more with real key presses, then give up.
      if (inPage) { inPage = false; continue; }
      break;
    }
  }
  return { ...s, ok: hit(s), floor, steps, ms: Date.now() - t0 };
}
