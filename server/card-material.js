// Everything the owner put on a card, gathered for Claude: the description and comments in full, the text
// of attached documents (also inside zip / rar archives: .md .txt .html .docx .pptx .xlsx, .pdf when
// pdftotext is installed), the pictures (attached, inside archives, or linked), and the pages behind links.
// Owner, 2026-11-23: "it didn't read the comments, didn't open the files and the links".
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { jobDir } from './store.js';

const TEXT_EXT = /\.(md|markdown|txt|csv|json|html?|xml|rtf|eml)$/i;
const OFFICE_EXT = /\.(docx|pptx|xlsx|odt)$/i;
const ARCHIVE_EXT = /\.(zip|rar|7z|tar|tgz|gz)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
const MAX_TEXT = 180000; // characters of text in total (about 45k tokens)
const MAX_PART = 60000; // characters from one source
const MAX_IMAGES = 24;
const MAX_IMAGE_BYTES = 4_500_000;
const MAX_LINKS = 20;
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
// Windows tar opens zip and old rar files only; RAR5 (what WinRAR makes today) needs WinRAR's UnRAR or 7-Zip.
const RAR_TOOLS = [
  ['C:\\Program Files\\WinRAR\\UnRAR.exe', (f, d) => ['x', '-y', '-o+', '-inul', f, `${d}\\`]],
  ['C:\\Program Files (x86)\\WinRAR\\UnRAR.exe', (f, d) => ['x', '-y', '-o+', '-inul', f, `${d}\\`]],
  ['C:\\Program Files\\7-Zip\\7z.exe', (f, d) => ['x', '-y', `-o${d}`, f]],
];

/** jpeg / png / webp / gif from the first bytes, or null. */
export function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.length > 8 && buf.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length > 6 && buf.toString('latin1', 0, 3) === 'GIF') return 'image/gif';
  return null;
}

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

/** Readable text of an HTML page: no scripts, styles or tags. */
export function htmlText(html) {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
  const meta = [...html.matchAll(/<meta[^>]+(?:name|property)=["'](?:description|og:description|og:title)["'][^>]*content=["']([^"']*)["']/gi)].map((m) => m[1]);
  const body = html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ');
  return decode([title, ...meta, body].join('\n')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

/** Unpack an archive (zip / rar / docx …) into `dir` with the system tar (bsdtar reads zip and rar). */
function unpack(file, dir) {
  fs.mkdirSync(dir, { recursive: true });
  if (/\.(rar|7z)$/i.test(file)) {
    for (const [exe, args] of RAR_TOOLS) {
      if (!fs.existsSync(exe) || (/\.7z$/i.test(file) && !/7z\.exe$/i.test(exe))) continue;
      try { execFileSync(exe, args(file, dir), { windowsHide: true, stdio: 'ignore', timeout: 120000 }); return; } catch { /* try the next tool */ }
    }
  }
  execFileSync(TAR, ['-xf', file, '-C', dir], { windowsHide: true, stdio: 'ignore', timeout: 60000 });
}

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '__MACOSX') out.push(...walk(p)); } else out.push(p);
  }
  return out;
}

/** Text of a Word / PowerPoint / Excel / OpenDocument file (they are zip files of XML). */
function officeText(file, tmp) {
  unpack(file, tmp);
  const all = walk(tmp);
  const pick = (re) => all.filter((p) => re.test(p.replace(/\\/g, '/'))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const parts = [...pick(/word\/document\.xml$/), ...pick(/ppt\/slides\/slide\d+\.xml$/), ...pick(/xl\/sharedStrings\.xml$/), ...pick(/(^|\/)content\.xml$/)];
  return parts.map((p) => decode(fs.readFileSync(p, 'utf8')
    .replace(/<\/(w:p|a:p|text:p|si)>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, ''))).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function pdfText(file) {
  try {
    return execFileSync('pdftotext', ['-layout', file, '-'], { windowsHide: true, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { return null; }
}

const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;

/**
 * { text, images: [{ name, type, data }], read: [names], unread: [names + why] } for one card.
 * Text is labelled by source so Claude can tell the owner's words from the client's documents.
 */
export async function gatherCardMaterial(job, { links = true } = {}) {
  const parts = [];
  const images = [];
  const read = [];
  const unread = [];
  let used = 0;
  const addText = (label, text) => {
    const t = String(text ?? '').replace(/\r/g, '').trim();
    if (!t) return;
    const room = Math.max(0, Math.min(MAX_PART, MAX_TEXT - used));
    if (!room) { unread.push(`${label} (no room left: the card's text is very long)`); return; }
    const piece = t.length > room ? `${t.slice(0, room)}\n[… cut here: ${t.length - room} more characters]` : t;
    used += piece.length;
    parts.push(`=== ${label} ===\n${piece}`);
    read.push(label);
  };
  // Pictures are collected first and the most useful kept: design references from links, then logos,
  // then the rest in the order they were attached.
  const addImage = (name, buf, rank = 3) => {
    const type = imageType(buf);
    if (!type) return false;
    if (buf.length > MAX_IMAGE_BYTES) { unread.push(`${name} (picture too large to send)`); return true; }
    if (images.some((i) => i.data.equals(buf))) return true; // the same picture twice
    images.push({ name, type, data: buf, rank: /logo|wordmark|brand|mark/i.test(name) ? Math.min(rank, 2) : rank, order: images.length });
    return true;
  };

  addText('CARD DESCRIPTION (written by the studio owner)', job.description);
  (job.comments ?? []).slice().sort((a, b) => String(a.createdAt ?? a.at ?? '').localeCompare(String(b.createdAt ?? b.at ?? '')))
    .forEach((c, i) => addText(`OWNER'S COMMENT ${i + 1}`, c.text));

  const filesDir = path.join(jobDir(job.id), 'files');
  const work = path.join(jobDir(job.id), 'unpacked');
  fs.rmSync(work, { recursive: true, force: true });

  const readFile = (file, name, depth = 0) => {
    try {
      if (IMAGE_EXT.test(name)) { if (!addImage(name, fs.readFileSync(file))) unread.push(`${name} (not a picture the tool can send)`); return; }
      if (TEXT_EXT.test(name)) {
        const raw = fs.readFileSync(file, 'utf8');
        addText(`FILE: ${name}`, /\.html?$/i.test(name) ? htmlText(raw) : raw);
        return;
      }
      if (OFFICE_EXT.test(name)) { addText(`FILE: ${name}`, officeText(file, path.join(work, `office-${read.length}-${images.length}-${Math.random().toString(36).slice(2, 7)}`))); return; }
      if (/\.pdf$/i.test(name)) { const t = pdfText(file); if (t) addText(`FILE: ${name}`, t); else unread.push(`${name} (PDF: install pdftotext to read PDFs)`); return; }
      if (ARCHIVE_EXT.test(name) && depth < 2) {
        const dir = path.join(work, `archive-${Math.random().toString(36).slice(2, 9)}`);
        try { unpack(file, dir); } catch { unread.push(`${name} (could not open the archive)`); return; }
        read.push(`ARCHIVE: ${name}`);
        for (const inner of walk(dir)) readFile(inner, `${name} > ${path.relative(dir, inner).replace(/\\/g, '/')}`, depth + 1);
        return;
      }
      unread.push(`${name} (file type not read)`);
    } catch (err) {
      unread.push(`${name} (${err.message.split('\n')[0]})`);
    }
  };
  for (const a of job.attachments ?? []) {
    if (a.kind === 'file' && a.stored) readFile(path.join(filesDir, a.stored), a.name);
  }

  // Links: attached link cards, plus every web address written in the description or comments.
  const urls = new Set((job.attachments ?? []).filter((a) => a.kind === 'link' && /^https?:/i.test(a.url ?? '')).map((a) => a.url));
  // Comments first (the owner pastes his references there), then the description. Two links pasted
  // with no space between them ("...&shttps://...") are split (owner's Bloom card, 2026-11-23: two of
  // his five references were lost that way and nobody was told).
  for (const t of [...(job.comments ?? []).map((c) => c.text), job.description]) {
    for (const raw of String(t ?? '').match(URL_RE) ?? []) {
      for (const u of raw.split(/(?=https?:\/\/)/i)) if (/^https?:\/\/[^/]+\.[^/]/i.test(u)) urls.add(u.replace(/[.,;:!?]+$/, ''));
    }
  }
  // Pictures and design shots before ordinary pages; e-mail signatures and social profiles last (they
  // rarely answer a bot). Nothing is cut silently: links over the limit are listed as not read.
  const kind = (u) => (/\.(png|jpe?g|webp|gif)(\?|$)|cdn\.dribbble|dribbble\.com\/shots|behance\.net|envatousercontent|gstatic\.com\/images|pinimg|pinterest|figma\.com/i.test(u) ? 0
    : /avg\.com|email-signature|linkedin\.com|unsubscribe|mailto:/i.test(u) ? 2 : 1);
  const ordered = [...urls].sort((a, b) => kind(a) - kind(b));
  for (const u of ordered.slice(MAX_LINKS)) unread.push(`${u} (link limit of ${MAX_LINKS} reached)`);
  urls.clear();
  for (const u of ordered.slice(0, MAX_LINKS)) if (kind(u) < 2) urls.add(u); else unread.push(`${u} (skipped: e-mail signature or social profile)`);
  // Shared design shots are often thumbnails (Dribbble "?resize=400x300"): ask for a large version instead.
  const fullSize = (u) => {
    try {
      const x = new URL(u);
      if (/(^|.)cdn.dribbble.com$/i.test(x.hostname)) return `${x.origin}${x.pathname}?resize=1600x0`;
    } catch { /* not a URL */ }
    return u;
  };
  for (const url of links ? urls : []) {
    try {
      const res = await fetch(fullSize(url), { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 (site-builder; reads a link the owner shared)' } });
      if (!res.ok) { unread.push(`${url} (the site answered ${res.status})`); continue; }
      const type = res.headers.get('content-type') ?? '';
      const buf = Buffer.from(await res.arrayBuffer());
      if (/^image\//i.test(type) || imageType(buf)) { if (!addImage(`Design reference (picture from link) ${url}`, buf, 1)) unread.push(`${url} (picture format not supported)`); continue; }
      if (/html|text/i.test(type)) {
        const html = buf.toString('utf8');
        addText(`WEB PAGE: ${url}`, htmlText(html).slice(0, 15000));
        // The page's main picture (Dribbble, Behance, Pinterest … put the shot in og:image).
        const og = /<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1];
        if (og) {
          try {
            const r2 = await fetch(new URL(og, url), { signal: AbortSignal.timeout(20000) });
            if (r2.ok) addImage(`Main picture of the linked page ${url}`, Buffer.from(await r2.arrayBuffer()), 2);
          } catch { /* the page text is still there */ }
        }
        continue;
      }
      unread.push(`${url} (${type || 'unknown content'})`);
    } catch (err) {
      unread.push(`${url} (${err.name === 'TimeoutError' ? 'no answer in 20 s' : err.message.split('\n')[0]})`);
    }
  }
  images.sort((a, b) => a.rank - b.rank || a.order - b.order);
  for (const extra of images.splice(MAX_IMAGES)) unread.push(`${extra.name} (picture limit of ${MAX_IMAGES} reached)`);
  for (const i of images) read.push(`PICTURE: ${i.name}`);
  return { text: parts.join('\n\n'), images: images.map(({ name, type, data }) => ({ name, type, data })), read, unread };
}

/**
 * The client's own documents on the card (files and archives, not the owner's comments or web pages),
 * for the copy step: where the client wrote the site's text, it is used word for word (owner, 2026-11-23:
 * "if the client already gave a lot of content text we will use his exactly").
 */
export async function clientDocumentsText(job, max = 70000) {
  if (!(job.attachments ?? []).some((a) => a.kind === 'file')) return '';
  const { text } = await gatherCardMaterial(job, { links: false });
  const docs = text.split(/\n\n(?==== )/).filter((p) => p.startsWith('=== FILE: '));
  const out = docs.join('\n\n');
  return out.length > max ? `${out.slice(0, max)}\n[… the rest of the client's documents was cut]` : out;
}

/** True when the card holds more than the form: a description, comments, files or links. */
export const hasCardMaterial = (job) => Boolean(String(job.description ?? '').trim() || (job.comments ?? []).length || (job.attachments ?? []).length);
