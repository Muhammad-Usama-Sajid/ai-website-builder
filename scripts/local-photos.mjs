// LOCAL PHOTOS FOR DRAWINGS (owner 8 Dec 2026: "Slow look rounds: use local copies of photos for drawings (no remote
// loading)"). A drawing (grid page, look round, design picture) is a local file, but its photos can be web addresses
// (Squarespace CDN pictures in code parts, loading=lazy): each one was fetched again at every width of every round, and a
// look round of a page with many of them took over 10 minutes. localPhotos(tab) serves every web picture the tab asks
// for from a LOCAL file instead:
//   1. the client's own photo of the same file name (design/img/<name>.jpg = .../content/v1/.../<name>.jpg), else
//   2. the photo cache data/photo-cache/<hash>.<ext> (fetched ONCE, the first time a drawing asks for it).
// Only for drawings; a LIVE page check never uses it (it must see what visitors see).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PHOTO_CACHE = path.join(ROOT, 'data', 'photo-cache');
const PIC = /\.(jpe?g|png|webp|gif|avif)$/i;
/** A web address that is a picture (pure). */
export const isWebPicture = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && (PIC.test(x.pathname) || /(^|\.)images\.squarespace-cdn\.com$/i.test(x.hostname)); } catch { return false; } };
/** The picture's file name (pure): the last part of its path, decoded and lower case. */
export const pictureName = (u) => { try { return decodeURIComponent(new URL(u).pathname.split('/').pop() ?? '').toLowerCase(); } catch { return ''; } };
/** The cache file for a web picture (pure). */
export const cacheFile = (u, cache = PHOTO_CACHE) => { const ext = (PIC.exec(new URL(u).pathname)?.[1] ?? 'img').toLowerCase(); return path.join(cache, `${crypto.createHash('sha1').update(u).digest('hex').slice(0, 20)}.${ext}`); };

/** Every picture file under the folders, by file name (lower case). */
export function localIndex(dirs) {
  const out = new Map();
  const walk = (d, depth) => { let list; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) { const p = path.join(d, e.name); if (e.isDirectory()) { if (depth < 4 && !/^(node_modules|\.git|grid-rounds|rounds|backups?)$/i.test(e.name)) walk(p, depth + 1); } else if (PIC.test(e.name) && !out.has(e.name.toLowerCase())) out.set(e.name.toLowerCase(), p); } };
  for (const d of dirs.filter(Boolean)) walk(d, 0);
  return out;
}

/** Serves the tab's web pictures from local files (see the top). Returns the counts { local, cached, fetched, failed }. */
export async function localPhotos(tab, { dirs = [], cache = PHOTO_CACHE } = {}) {
  const index = localIndex(dirs); const n = { local: 0, cached: 0, fetched: 0, failed: 0 };
  await tab.route((u) => isWebPicture(String(u)), async (route) => {
    const u = route.request().url();
    try {
      const own = index.get(pictureName(u));
      if (own) { n.local += 1; return await route.fulfill({ path: own }); }
      const c = cacheFile(u, cache);
      if (fs.existsSync(c)) { n.cached += 1; return await route.fulfill({ path: c }); }
      const r = await route.fetch(); const body = await r.body();
      if (r.ok() && body.length) { fs.mkdirSync(cache, { recursive: true }); fs.writeFileSync(c, body); n.fetched += 1; }
      return await route.fulfill({ response: r, body });
    } catch { n.failed += 1; return route.abort().catch(() => {}); }
  });
  return n;
}
