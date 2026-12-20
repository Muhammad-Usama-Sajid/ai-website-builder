// WIX PHOTO UPLOAD from this PC (16 Dec 2026, first Wix job; tested: 60 photos + 17 SVG icons, all READY).
// The Wix MCP's UploadImageToWixSite needs each file as base64 inside the chat (too big for many photos) or a public
// URL. So: the MCP (ExecuteWixAPI) makes one signed upload URL per file (Media Manager "Generate File Upload URL",
// fileName + parentFolderId set) and returns { urls: { <name>: <uploadUrl> } }; Claude Code saves a big answer to a
// file by itself. This script reads that file and PUTs each local file to its URL (the bytes never pass the chat).
// Keep each MCP call to about 25 URLs (about 3,400 characters each): a longer answer is cut at 100,000 characters,
// and only the complete URLs in it are used (the rest: ask again for the missing names).
//   node wix/upload-media.mjs <saved MCP answer file> <folder with the files> <media.json to update> [--ext .jpg]
// media.json gets { files: { <name>: { id, url, w, h, status } } } (merged; names already uploaded are skipped).
import fs from 'node:fs';
import path from 'node:path';

/** Complete upload URLs in a saved MCP answer, also when the answer was cut off (pure). -> [[name, url]] */
export function parseUploadUrls(raw) {
  const out = [];
  for (const m of String(raw).matchAll(/"([\w.&' -]+)":"(https:\/\/upload\.wixmp\.com\/[^"]+)"/g)) out.push([m[1], m[2]]);
  return out;
}

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

if (process.argv[1] && path.basename(process.argv[1]) === 'upload-media.mjs') {
  const [answerFile, dir, mediaFile] = process.argv.slice(2);
  const ext = process.argv.includes('--ext') ? process.argv[process.argv.indexOf('--ext') + 1] : '.jpg';
  if (!answerFile || !dir || !mediaFile) { console.log('usage: node wix/upload-media.mjs <answer file> <folder> <media.json> [--ext .jpg]'); process.exit(1); }
  const media = fs.existsSync(mediaFile) ? JSON.parse(fs.readFileSync(mediaFile, 'utf8')) : {};
  media.files ??= {};
  let ok = 0, failed = 0;
  for (const [name, url] of parseUploadUrls(fs.readFileSync(answerFile, 'utf8'))) {
    if (media.files[name]?.id) continue;
    const file = path.join(dir, name + ext);
    if (!fs.existsSync(file)) { console.log(`NO FILE ${file}`); failed++; continue; }
    const r = await fetch(url, { method: 'PUT', headers: { 'Content-Type': MIME[ext] ?? 'application/octet-stream' }, body: fs.readFileSync(file) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.file?.id) {
      const im = j.file.media?.image?.image;
      media.files[name] = { id: j.file.id, url: j.file.url, w: im?.width, h: im?.height, type: j.file.mediaType, status: j.file.operationStatus };
      ok++;
    } else { console.log(`FAILED ${name}: ${r.status} ${JSON.stringify(j).slice(0, 200)}`); failed++; }
  }
  fs.writeFileSync(mediaFile, JSON.stringify(media, null, 2));
  console.log(`uploaded ${ok}, failed ${failed}, in media.json ${Object.keys(media.files).length}`);
}
