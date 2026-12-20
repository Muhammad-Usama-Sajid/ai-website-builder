// THE TOOL'S OWN PYTHON AND FFMPEG (owner, 4 Dec 2026: "the tool must not use anything from the video editor's
// project folder; give the tool its own Python setup inside the tool folder, with only the packages it needs").
// Python = <tool>/.venv (made from the PC's normal Python, packages from requirements.txt only).
// ffmpeg = <tool>/tools/ffmpeg/bin (the free ffmpeg build, checked by its SHA-256).
// Both are made by `node scripts/setup-local-tools.mjs`. SQSP_PYTHON / SQSP_FFMPEG may name another program, but only
// one inside the tool folder or a normal PC install (an allow-list: another project's folder is never accepted).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIN = process.platform === 'win32';
export const OWN_PYTHON = path.join(ROOT, '.venv', WIN ? 'Scripts' : 'bin', WIN ? 'python.exe' : 'python');
export const OWN_FFMPEG = path.join(ROOT, 'tools', 'ffmpeg', 'bin', WIN ? 'ffmpeg.exe' : 'ffmpeg');
const SETUP = 'node scripts/setup-local-tools.mjs';

const norm = (p) => path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const inside = (file, dir) => { const f = norm(file); const d = norm(dir); return f === d || f.startsWith(`${d}/`); };

/** The places a program may come from: the tool folder, and the PC's normal installs of that kind. */
export function allowedRoots(kind, env = process.env) {
  const roots = [ROOT];
  const local = env.LOCALAPPDATA; const pf = env.ProgramFiles;
  if (kind === 'python' && local) roots.push(path.join(local, 'Programs', 'Python'), path.join(local, 'Python'));
  if (kind === 'ffmpeg' && local) roots.push(path.join(local, 'Microsoft', 'WinGet'));
  if (pf) roots.push(pf);
  return roots;
}

/** -> the program path for `kind` ('python' | 'ffmpeg'); throws with the fix when it is missing or not allowed. */
export function toolPath(kind, { env = process.env, exists = fs.existsSync } = {}) {
  const own = kind === 'python' ? OWN_PYTHON : OWN_FFMPEG;
  const name = kind === 'python' ? 'SQSP_PYTHON' : 'SQSP_FFMPEG';
  const asked = env[name];
  if (asked) {
    if (!path.isAbsolute(asked)) throw new Error(`${name}="${asked}": give the full path of the program (the tool's own: ${own})`);
    if (!allowedRoots(kind, env).some((r) => inside(asked, r))) {
      throw new Error(`${name}="${asked}" is outside the tool folder and the PC's normal installs. The tool uses only its own ${kind} (${own}; make it with: ${SETUP}).`);
    }
    if (!exists(asked)) throw new Error(`${name}="${asked}" does not exist`);
    return asked;
  }
  if (!exists(own)) throw new Error(`the tool's own ${kind} is missing (${own}). Make it with: ${SETUP}`);
  return own;
}

export const pythonPath = (o) => toolPath('python', o);
export const ffmpegPath = (o) => toolPath('ffmpeg', o);
