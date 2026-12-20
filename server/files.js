import fs from 'node:fs';
import path from 'node:path';
import { jobDir, saveJob } from './store.js';
import { DATA, HttpError, newId } from './util.js';

export const MAX_FILE = 25 * 1024 * 1024;
const MAX_BACKGROUND = 10 * 1024 * 1024;
const BACKGROUNDS_DIR = path.join(DATA, 'backgrounds');
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

const filesDir = (jobId) => path.join(jobDir(jobId), 'files');

/** A file name that is safe on disk and still recognisable. */
function safeName(name) {
  const clean = String(name ?? '').normalize('NFKC').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120);
  return clean && clean !== '.' && clean !== '..' ? clean : 'file';
}

/** Read the request body to a file, stopping at `limit` bytes. */
async function receive(req, target, limit) {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > limit) throw new HttpError(413, `That file is too large (${Math.round(limit / 1048576)} MB at most)`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const out = fs.createWriteStream(target);
  let size = 0;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) throw new HttpError(413, `That file is too large (${Math.round(limit / 1048576)} MB at most)`);
      if (!out.write(chunk)) await new Promise((resolve) => out.once('drain', resolve));
    }
    await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
  } catch (err) {
    out.destroy();
    fs.rmSync(target, { force: true });
    throw err;
  }
  if (size === 0) {
    fs.rmSync(target, { force: true });
    throw new HttpError(400, 'That file is empty');
  }
  return size;
}

export async function addFileAttachment(job, req) {
  if (job.attachments.length >= 100) throw new HttpError(409, 'This card has reached its limit of 100 attachments');
  const name = safeName(decodeURIComponent(String(req.headers['x-file-name'] ?? 'file')));
  const type = String(req.headers['content-type'] ?? 'application/octet-stream').split(';')[0].trim().slice(0, 100);
  const id = newId();
  const stored = `${id}-${name}`;
  const size = await receive(req, path.join(filesDir(job.id), stored), MAX_FILE);
  const attachment = { id, kind: 'file', name, type, size, stored, addedAt: new Date().toISOString() };
  job.attachments.push(attachment);
  // The first image added becomes the cover, as long as the card has none.
  if (!job.cover && IMAGE_TYPES[type]) job.cover = { attachmentId: id };
  saveJob(job);
  return attachment;
}

export function addLinkAttachment(job, { url, text }) {
  if (job.attachments.length >= 100) throw new HttpError(409, 'This card has reached its limit of 100 attachments');
  let href;
  try {
    href = new URL(String(url ?? '').trim());
  } catch {
    throw new HttpError(400, 'That is not a valid link');
  }
  if (!['http:', 'https:', 'mailto:'].includes(href.protocol)) throw new HttpError(400, 'Only web and email links can be attached');
  const attachment = {
    id: newId(),
    kind: 'link',
    name: String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || href.href.slice(0, 200),
    url: href.href.slice(0, 2000),
    addedAt: new Date().toISOString(),
  };
  job.attachments.push(attachment);
  saveJob(job);
  return attachment;
}

export function renameAttachment(job, attachmentId, name) {
  const attachment = job.attachments.find((a) => a.id === attachmentId);
  if (!attachment) throw new HttpError(404, 'Attachment not found');
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!clean) throw new HttpError(400, 'An attachment needs a name');
  attachment.name = clean;
  saveJob(job);
  return attachment;
}

export function removeAttachment(job, attachmentId) {
  const attachment = job.attachments.find((a) => a.id === attachmentId);
  if (!attachment) throw new HttpError(404, 'Attachment not found');
  if (attachment.kind === 'file') fs.rmSync(path.join(filesDir(job.id), attachment.stored), { force: true });
  job.attachments = job.attachments.filter((a) => a.id !== attachmentId);
  if (job.cover?.attachmentId === attachmentId) job.cover = null;
  saveJob(job);
}

/** Copy file attachments onto a copied card, so each card owns its own files. */
export function copyFiles(from, to) {
  for (const attachment of from.attachments.filter((a) => a.kind === 'file')) {
    const id = newId();
    const stored = `${id}-${attachment.name}`;
    try {
      fs.mkdirSync(filesDir(to.id), { recursive: true });
      fs.copyFileSync(path.join(filesDir(from.id), attachment.stored), path.join(filesDir(to.id), stored));
      to.attachments.push({ ...attachment, id, stored, addedAt: new Date().toISOString() });
    } catch {
      // A missing source file is skipped rather than failing the copy.
    }
  }
  saveJob(to);
}

/** The file on disk for an attachment, with the headers to send it with. */
export function attachmentFile(job, attachmentId, download) {
  const attachment = job.attachments.find((a) => a.id === attachmentId && a.kind === 'file');
  if (!attachment) throw new HttpError(404, 'Attachment not found');
  const file = path.join(filesDir(job.id), attachment.stored);
  if (!fs.existsSync(file)) throw new HttpError(404, 'The file is missing from disk');
  // Images and PDFs open in the browser; anything else downloads, so no page from a file can run here.
  const inline = !download && (IMAGE_TYPES[attachment.type] || attachment.type === 'application/pdf');
  const type = inline ? attachment.type : 'application/octet-stream';
  const disposition = `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(attachment.name)}`;
  return { file, headers: { 'Content-Type': type, 'Content-Disposition': disposition, 'X-Content-Type-Options': 'nosniff' } };
}

// ------------------------------------------------------------------ board photos

export async function saveBackground(boardId, req) {
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim();
  const ext = IMAGE_TYPES[type];
  if (!ext) throw new HttpError(400, 'Use a JPG, PNG, WebP or GIF image');
  for (const old of fs.existsSync(BACKGROUNDS_DIR) ? fs.readdirSync(BACKGROUNDS_DIR) : []) {
    if (old.startsWith(`${boardId}.`)) fs.rmSync(path.join(BACKGROUNDS_DIR, old), { force: true });
  }
  const name = `${boardId}${ext}`;
  await receive(req, path.join(BACKGROUNDS_DIR, name), MAX_BACKGROUND);
  return name;
}

export function backgroundFile(board) {
  if (!board.backgroundImage) throw new HttpError(404, 'This board has no photo');
  const file = path.join(BACKGROUNDS_DIR, path.basename(board.backgroundImage));
  if (!fs.existsSync(file)) throw new HttpError(404, 'The photo is missing from disk');
  const type = Object.entries(IMAGE_TYPES).find(([, ext]) => file.endsWith(ext))?.[0] ?? 'application/octet-stream';
  return { file, headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' } };
}

export function removeBackground(board) {
  if (board.backgroundImage) fs.rmSync(path.join(BACKGROUNDS_DIR, path.basename(board.backgroundImage)), { force: true });
}
