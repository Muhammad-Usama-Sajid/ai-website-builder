import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// THE LATEST METHOD EVERYWHERE (owner, 28 Nov 2026: "no old method, always the latest method everywhere,
// literally"). The fast page-data methods only run in the shared browser; without this setting a tool started by
// the board or by hand fell back to the slow editor method in silence (WRK HRD: 3 hours, no page). Every tool and
// every process it starts (the board server included) now uses the shared browser; if it is not running, the tools
// stop with an error instead of using the old method. (The SQSP_OWN_BROWSER opt-out is removed, W3b G1.)
if (!process.env.SQSP_SHARED_CDP) process.env.SQSP_SHARED_CDP = 'http://127.0.0.1:9555';
export const DATA = path.join(ROOT, 'data');
export const CLIENTS = path.join(DATA, 'clients');

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

export const config = readJson(path.join(ROOT, 'config.json'), {});

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Pull the first complete JSON object out of model output that may have
 * prose or code fences around it. Throws if none parses.
 */
export function extractJson(text) {
  const src = String(text ?? '');
  try {
    return JSON.parse(src);
  } catch { /* fall through to scanning */ }
  for (let start = src.indexOf('{'); start !== -1; start = src.indexOf('{', start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < src.length; i++) {
      const ch = src[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(src.slice(start, i + 1));
          } catch {
            break; // this opening brace was not the start of valid JSON
          }
        }
      }
    }
  }
  throw new Error('No valid JSON object found in the model output');
}

/** An error the user can act on from the board (sign in, retry, switch model). */
export class AttentionError extends Error {
  constructor(message, { kind = 'provider', actions = ['retry'] } = {}) {
    super(message);
    this.name = 'AttentionError';
    this.kind = kind;
    this.actions = actions;
  }
}

/** An error that maps to an HTTP status, with a message safe to show the user. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function newId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
