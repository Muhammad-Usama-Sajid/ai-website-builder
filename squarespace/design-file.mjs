// THE DESIGN PAGE WITH ITS PHOTOS, for every check that opens a free design (finish-page, parts-check, space-compare).
//
// 1 Dec 2026 (Bloom About, finish gate: "3 dark boxes missing", "6 pictures in the design, 5 built", the design side of
// the whole-page pictures full of empty frames): a free design names the client's photos by their upload name
// (src="WhatsApp Image ... .jpeg", src="logo-bloom logo.png"), but on disk they are files/<id>-<name> and the cleaned
// logos. The board shows them through photoFileFor (server/index.js freeDesignPage); the checks opened the bare file,
// so every photo was broken and the gate compared the built page with a design WITHOUT photos.
//
//   designHtml(clientId, page)      -> the design html with every resolvable photo inlined (data: URI)
//   designFileFor(clientId, page)   -> a file path to open in a browser: the original when nothing was missing,
//                                      else data/clients/<id>/design/resolved/free-design-<page>.html (made fresh)
//   assetFile(clientId, name)       -> the file on disk for one src name (design folder, design/img, card photo, logo)
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';

const designDir = (clientId) => path.join(DATA, 'clients', clientId, 'design');

// APPROVED DESIGNS ARE READ-ONLY (owner 8 Dec 2026, after the Stacy Services build: the finish step had moved her
// approved design/free-design-services.html into design/approved/ and written its drawing under the old name, so the
// build's own origin check refused the page). No step moves, renames or overwrites an approved design: the drawing made
// from a block list has its OWN name, design/drawing-<page>.html (same folder, so its photo paths keep working).
const LIST_MARK = /<meta name="layout-list"/i;
/** Where the drawing of a page's block list is written (never an approved design's name). */
export const drawingPath = (dir, page) => path.join(dir, `drawing-${page}.html`);
/** The drawing of a page's block list: design/drawing-<page>.html, else (older pages) free-design-<page>.html when that
 *  file IS a drawing (has the list mark); null when there is none. */
export function drawingOf(dir, page) {
  const f = drawingPath(dir, page); if (fs.existsSync(f)) return f;
  const old = path.join(dir, `free-design-${page}.html`);
  try { return LIST_MARK.test(fs.readFileSync(old, 'utf8')) ? old : null; } catch { return null; }
}
/** The design file the checks open for a page: its list drawing when there is one, else design/free-design-<page>.html. */
export const pageDesignFile = (dir, page) => drawingOf(dir, page) ?? path.join(dir, `free-design-${page}.html`);
/** Refuses to write over an approved design (a page file without the list mark). Throws; returns the file when free. */
export function assertNotApproved(file) {
  let h = null; try { h = fs.readFileSync(file, 'utf8'); } catch { return file; }
  if (!LIST_MARK.test(h)) throw new Error(`APPROVED DESIGN IS READ-ONLY: ${file} is a real design (no list mark); no step may move, rename or overwrite it (owner 8 Dec 2026)`);
  return file;
}

let finderCache = new Map();
async function cardFinder(clientId) {
  if (finderCache.has(clientId)) return finderCache.get(clientId);
  let find = () => null;
  try {
    const job = JSON.parse(fs.readFileSync(path.join(DATA, 'clients', clientId, 'job.json'), 'utf8'));
    const { photoFileFor } = await import('../server/design/compose.js');
    find = photoFileFor(job);
  } catch { /* no card: only the design folder */ }
  finderCache.set(clientId, find);
  return find;
}

/** The file on disk for a design src name, or null. */
export async function assetFile(clientId, name) {
  const dir = designDir(clientId);
  const clean = decodeURIComponent(String(name ?? '').replace(/&amp;/g, '&')).replace(/^\.\//, '');
  const local = path.resolve(dir, clean);
  if (local.startsWith(dir + path.sep) && fs.existsSync(local)) return local;
  const img = path.join(dir, 'img', path.basename(clean));
  if (fs.existsSync(img)) return img;
  const f = (await cardFinder(clientId))(clean);
  return f && fs.existsSync(f) ? f : null;
}

const mime = (f) => (/\.png$/i.test(f) ? 'image/png' : /\.svg$/i.test(f) ? 'image/svg+xml' : /\.webp$/i.test(f) ? 'image/webp' : /\.gif$/i.test(f) ? 'image/gif' : 'image/jpeg');

/**
 * 2 Dec 2026 (Wellness About, gate PHOTO COLOUR): a design photo the OWNER'S RULE replaces on the built site (her own
 * portrait -> the modest placeholder, archive/owner-rules/feedback-no-women-photos.md) is shown REPLACED in the design the checks
 * open, so a check compares the placeholder with the placeholder, not with the forbidden photo.
 * design/photo-replacements.json: { "<page>": { "<src as in the design>": { "file": "<path from the client folder>",
 * "reason": "..." } } }. Nothing else changes; the design file itself stays as approved.
 */
export function photoReplacements(clientId, page) {
  if (!page) return {};
  try { const all = JSON.parse(fs.readFileSync(path.join(designDir(clientId), 'photo-replacements.json'), 'utf8')); return all?.[page] ?? {}; } catch { return {}; }
}

/** Inlines every src that is not found next to the design file (and every replaced one). Returns { html, inlined, missing }. */
export async function inlinePhotos(clientId, html, page = null) {
  const dir = designDir(clientId);
  const names = [...new Set([...String(html).matchAll(/src="(?!https?:|data:)([^"]+)"/g)].map((m) => m[1]))];
  const map = {}; const missing = []; let inlined = 0;
  const rep = photoReplacements(clientId, page);
  for (const n of names) {
    const r = rep[n] ?? rep[n.replace(/&amp;/g, '&')];
    if (r?.file) { const f = path.resolve(DATA, 'clients', clientId, r.file); if (fs.existsSync(f)) { map[n] = `data:${mime(f)};base64,${fs.readFileSync(f).toString('base64')}`; inlined++; continue; } }
    const local = path.resolve(dir, n.replace(/&amp;/g, '&'));
    if (local.startsWith(dir + path.sep) && fs.existsSync(local)) continue; // opens as it is
    const f = await assetFile(clientId, n);
    if (f) { map[n] = `data:${mime(f)};base64,${fs.readFileSync(f).toString('base64')}`; inlined++; } else missing.push(n);
  }
  // data-src-name keeps the file name for the checks that compare WHICH picture it is (parts-check icon signature)
  const out = String(html).replace(/(src=")(?!https?:|data:)([^"]+)"/g, (m, a, n) => (map[n] ? `data-src-name="${n.replace(/"/g, '&quot;')}" ${a}${map[n]}"` : m));
  return { html: out, inlined, missing };
}

export async function designHtml(clientId, page) {
  const file = pageDesignFile(designDir(clientId), page);
  return (await inlinePhotos(clientId, fs.readFileSync(file, 'utf8'), page)).html;
}

/** A path a browser can open with every photo showing. */
export async function designFileFor(clientId, page) {
  const dir = designDir(clientId);
  const file = pageDesignFile(dir, page);
  const { html, inlined } = await inlinePhotos(clientId, fs.readFileSync(file, 'utf8'), page);
  if (!inlined) return file;
  const out = path.join(dir, 'resolved', `free-design-${page}.html`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // relative links / styles keep working from the sub folder
  fs.writeFileSync(out, html.replace(/<head>/i, `<head><base href="../">`));
  return out;
}

/** For a tool given a design FILE PATH (section-compare.mjs): the same file with its photos, when it is a client's free design. */
export async function openableDesign(file) {
  const m = /[\/]clients[\/]([^\/]+)[\/]design[\/]free-design-([^\/]+)\.html$/.exec(path.resolve(file));
  return m ? designFileFor(m[1], m[2]) : path.resolve(file);
}
