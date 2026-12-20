// PICTURE FILE TYPE CHECK (30 Nov 2026, Lumo's build): photos taken from a client's live site come from the image
// CDN, which sends WEBP to a browser that accepts it, even for a ".png"/".jpg" address. Saved under the .png/.jpg name,
// Squarespace refuses every one of them ("ImageTypeNotRecognized" by page data, "could not upload the picture" in the
// editor): New Home of Lumo's got 14 empty picture blocks and the build stopped. Now every upload first checks the
// file's real type (its first bytes) and, when it does not match the name, uploads a real PNG/JPG copy made by Chrome
// (the original is never changed).
//   node squarespace/picture-type.mjs check <dir|file ...>          list the files whose bytes do not match the name
//   node squarespace/picture-type.mjs fix <dir|file ...>            convert them IN PLACE (originals kept in
//                                                                   <dir>/picture-type-originals/)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const EXT = { '.png': 'png', '.jpg': 'jpg', '.jpeg': 'jpg', '.gif': 'gif', '.webp': 'webp' };
const MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/** The real picture type from the first bytes: 'png' | 'jpg' | 'gif' | 'webp' | null. */
export function realType(bytes) {
  const b = Buffer.from(bytes.subarray ? bytes.subarray(0, 12) : bytes);
  if (b.length >= 8 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}
/** The type the file NAME promises ('png' | 'jpg' | 'gif' | 'webp' | null). */
export const nameType = (file) => EXT[path.extname(String(file)).toLowerCase()] ?? null;
/** Does the file need a converted copy? (a picture name whose bytes are another picture type) */
export function needsFix(file, bytes) {
  const want = nameType(file), got = realType(bytes);
  return Boolean(want && got && want !== got);
}

/** Converts picture bytes to `want` ('png' | 'jpg') in a browser page (canvas). Returns a Buffer. */
export async function convertInPage(page, bytes, want) {
  const b64 = await page.evaluate(async ({ src, mime }) => {
    const blob = await (await fetch(src)).blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d');
    if (mime === 'image/jpeg') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(bmp, 0, 0);
    const out = await new Promise((r) => c.toBlob(r, mime, 0.92));
    const buf = new Uint8Array(await out.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, { src: `data:image/webp;base64,${Buffer.from(bytes).toString('base64')}`, mime: MIME[want === 'jpg' ? 'jpg' : 'png'] });
  const out = Buffer.from(b64, 'base64');
  if (realType(out) !== (want === 'jpg' ? 'jpg' : 'png')) throw new Error('the browser did not convert the picture');
  return out;
}

let ownBrowser = null;
async function convertPage() {
  const { chromium } = require('playwright-core');
  ownBrowser ??= await chromium.launch({ channel: 'chrome', headless: true });
  return ownBrowser.newPage();
}
export async function closeConverter() { if (ownBrowser) { await ownBrowser.close().catch(() => {}); ownBrowser = null; } }

/**
 * The file to upload: `file` itself when its bytes match its name, else a converted copy (real PNG for .png/.gif/.webp
 * names, real JPEG for .jpg) in <dir>/picture-type-fixed/ with the same name. `page` = an open browser page to convert
 * in (else a small headless Chrome is started). `log` reports the fix.
 */
export async function uploadableFile(file, { page = null, log = () => {} } = {}) {
  const bytes = fs.readFileSync(file);
  if (!needsFix(file, bytes)) return file;
  const want = nameType(file) === 'jpg' ? 'jpg' : 'png';
  const outDir = path.join(path.dirname(file), 'picture-type-fixed');
  const out = path.join(outDir, path.basename(file).replace(/\.(png|gif|webp)$/i, '.png'));
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(file).mtimeMs) return out;
  const p = page ?? await convertPage();
  try { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(out, await convertInPage(p, bytes, want)); }
  finally { if (!page) await p.close().catch(() => {}); }
  log(`  PICTURE TYPE: ${path.basename(file)} is really ${realType(bytes).toUpperCase()}; uploading a real ${want.toUpperCase()} copy (${path.relative(process.cwd(), out)})`);
  return out;
}

// ------------------------------------------------------------------ CLI
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, ...targets] = process.argv.slice(2);
  if (!['check', 'fix'].includes(cmd) || !targets.length) { console.log('usage: picture-type.mjs check|fix <dir|file ...>'); process.exit(2); }
  const files = targets.flatMap((t) => (fs.statSync(t).isDirectory() ? fs.readdirSync(t).map((f) => path.join(t, f)) : [t]))
    .filter((f) => fs.statSync(f).isFile() && nameType(f));
  let bad = 0;
  try {
    for (const f of files) {
      const bytes = fs.readFileSync(f);
      if (!needsFix(f, bytes)) continue;
      bad++;
      console.log(`${f}: named ${nameType(f)}, really ${realType(bytes)}`);
      if (cmd === 'fix') {
        const keep = path.join(path.dirname(f), 'picture-type-originals'); fs.mkdirSync(keep, { recursive: true });
        const backup = path.join(keep, path.basename(f));
        if (!fs.existsSync(backup)) fs.copyFileSync(f, backup);
        const p = await convertPage();
        try { fs.writeFileSync(f, await convertInPage(p, bytes, nameType(f) === 'jpg' ? 'jpg' : 'png')); } finally { await p.close(); }
        console.log(`  fixed: now a real ${realType(fs.readFileSync(f))} (original in ${keep})`);
      }
    }
  } finally { await closeConverter(); }
  console.log(`${files.length} picture file(s) looked at, ${bad} with the wrong type${cmd === 'fix' ? ' (fixed)' : ''}`);
}
