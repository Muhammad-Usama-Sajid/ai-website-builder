// TALL PAGE PICTURE (15 Dec 2026, Northwind Delta Home): a full-page picture taller than Chrome's one-picture limit (about
// 16384px; the phone drawing of Home is 16707px) fails with "page.screenshot: Unable to capture screenshot" - it stopped
// look round 23 and the design redraw. A page up to PIECE px tall is taken in one picture as before; a taller one is
// taken in pieces (clip, at most PIECE px each) and joined into ONE jpg (squarespace/stitch-tall.py), so every reader of
// the picture (rounds, card, side by side) keeps its one file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pythonPath } from '../scripts/local-tools.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PIECE = 15000;

/** The clips of a page of width w and height h (pure): one clip per PIECE px, the last one to the page end. */
export function pieceClips(w, h, piece = PIECE) {
  const out = [];
  for (let y = 0; y < h; y += piece) out.push({ x: 0, y, width: w, height: Math.min(piece, h - y) });
  return out;
}

/** A full-page jpg of the tab at `file`, in pieces when the page is taller than PIECE px. -> the number of pieces */
export async function fullPageShot(tab, file, { quality = 80 } = {}) {
  const { w, h } = await tab.evaluate(() => ({ w: document.documentElement.clientWidth, h: Math.ceil(Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)) }));
  if (h <= PIECE) { await tab.screenshot({ path: file, fullPage: true, type: 'jpeg', quality }); return 1; }
  // LAZY PICTURES FIRST (first proof, Northwind Home round 23: a clip below the screen does not load a lazy picture; the
  // book cover showed as an empty tile): every picture loads at once, and the pieces wait for them (max 30 s)
  await tab.evaluate(async () => {
    const imgs = [...document.images];
    for (const i of imgs) { i.loading = 'eager'; if (i.dataset?.src && !i.getAttribute('src')) i.src = i.dataset.src; }
    await Promise.race([Promise.all(imgs.map((i) => (i.complete ? null : new Promise((ok) => { i.addEventListener('load', ok, { once: true }); i.addEventListener('error', ok, { once: true }); })))), new Promise((ok) => setTimeout(ok, 30000))]);
  });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tall-shot-'));
  try {
    const pieces = [];
    for (const [i, clip] of pieceClips(w, h).entries()) {
      const p = path.join(tmp, `piece-${i + 1}.png`);
      await tab.screenshot({ path: p, fullPage: true, clip, type: 'png' });
      pieces.push(p);
    }
    execFileSync(pythonPath(), ['-I', path.join(HERE, 'stitch-tall.py'), file, String(quality), ...pieces], { timeout: 300000, windowsHide: true });
    return pieces.length;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
