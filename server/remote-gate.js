// The board from the phone, through the Cloudflare tunnel (owner, 30 Nov 2026): every request that comes from the
// internet needs the board password. Requests from this PC (127.0.0.1 / localhost, no tunnel header) stay as before.
// Only a scrypt hash of the password is stored (data/secrets/board-login.json); sessions are random tokens of which
// only a SHA-256 is stored (data/secrets/board-sessions.json).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const REMOTE_HOST = 'board.example.com';
export const COOKIE = 'sb_session';
const SESSION_DAYS = 120;
const MAX_FAILS = 5; // per address, per 15 minutes
const FAIL_WINDOW_MS = 15 * 60 * 1000;

/** True when the request came through the tunnel (or asks for the public name): the gate applies. */
export function isRemote(req) {
  return Boolean(req.headers['cf-connecting-ip'] || req.headers['cf-ray']) || req.headers.host === REMOTE_HOST;
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash, algo: 'scrypt-64', setAt: new Date().toISOString() };
}

export function checkPassword(password, stored) {
  if (!stored?.salt || !stored?.hash) return false;
  const got = crypto.scryptSync(String(password ?? ''), stored.salt, 64);
  const want = Buffer.from(stored.hash, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

export function readCookie(req, name = COOKIE) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

/** Files the phone may load before signing in: the sign-in page, the app's name card and its icons. */
export function isOpenPath(pathname) {
  return pathname === '/login' || pathname === '/app/manifest.webmanifest' || /^\/app\/icons\/[\w.-]+\.png$/.test(pathname);
}

const LOGIN_PAGE = (msg = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Board sign in</title>
<link rel="manifest" href="/app/manifest.webmanifest"><link rel="apple-touch-icon" href="/app/icons/app-180.png">
<style>:root{--bg:#f4f5f7;--card:#fff;--text:#1d2125;--muted:#5e6670;--line:#dfe3e8;--accent:#0c66e4;--bad:#b42318}
@media (prefers-color-scheme:dark){:root{--bg:#16181c;--card:#1f2228;--text:#e8eaed;--muted:#a9b0ba;--line:#2e333b;--accent:#579dff;--bad:#f97066}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--text);
font:16px/1.5 system-ui,-apple-system,sans-serif;padding:16px}form{width:100%;max-width:360px;background:var(--card);
border:1px solid var(--line);border-radius:12px;padding:24px}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 16px;color:var(--muted)}
input{width:100%;font:inherit;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--text)}
button{width:100%;margin-top:12px;font:600 16px system-ui;padding:12px;border:0;border-radius:8px;background:var(--accent);color:#fff}
.err{color:var(--bad);margin-top:12px}</style></head><body>
<form method="post" action="/login"><h1>Our board</h1><p>Type the board password.</p>
<input type="password" name="password" autocomplete="current-password" autofocus required aria-label="Board password">
<button type="submit">Sign in</button>${msg ? `<div class="err" role="alert">${msg}</div>` : ''}</form></body></html>`;

/**
 * makeGate({ dir }) -> { check(req, res, url): boolean (true = handled, stop), allowedOrigin(origin) }.
 * dir holds board-login.json and board-sessions.json.
 */
export function makeGate({ dir, now = () => Date.now() } = {}) {
  const loginFile = path.join(dir, 'board-login.json');
  const sessionFile = path.join(dir, 'board-sessions.json');
  const fails = new Map();
  const read = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fb; } };
  const write = (f, v) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 2)); fs.renameSync(`${f}.tmp`, f); };

  function validSession(req) {
    const token = readCookie(req);
    if (!token) return false;
    const s = read(sessionFile, {})[sha(token)];
    return Boolean(s && Date.parse(s.expires) > now());
  }

  function newSession(req) {
    const token = crypto.randomBytes(32).toString('base64url');
    const all = read(sessionFile, {});
    for (const [k, v] of Object.entries(all)) if (!(Date.parse(v.expires) > now())) delete all[k];
    all[sha(token)] = {
      made: new Date(now()).toISOString(),
      expires: new Date(now() + SESSION_DAYS * 864e5).toISOString(),
      device: String(req.headers['user-agent'] ?? '').slice(0, 120),
    };
    write(sessionFile, all);
    return token;
  }

  function tooMany(ip) {
    const list = (fails.get(ip) ?? []).filter((t) => now() - t < FAIL_WINDOW_MS);
    fails.set(ip, list);
    return list.length >= MAX_FAILS;
  }

  async function body(req) {
    let s = '';
    for await (const c of req) { s += c; if (s.length > 4096) break; }
    return new URLSearchParams(s);
  }

  function page(res, status, msg) {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' });
    res.end(LOGIN_PAGE(msg));
  }

  /** Returns true when the gate answered the request itself (sign-in page, refusal), false to let it through. */
  async function check(req, res, url) {
    if (!isRemote(req)) return false;
    const ip = String(req.headers['cf-connecting-ip'] ?? req.socket?.remoteAddress ?? '?');
    if (url.pathname === '/login') {
      if (req.method === 'GET') { page(res, 200); return true; }
      if (req.method !== 'POST') { res.writeHead(405); res.end(); return true; }
      if (tooMany(ip)) { page(res, 429, 'Too many wrong tries. Wait 15 minutes.'); return true; }
      const stored = read(loginFile, null);
      if (!stored) { page(res, 503, 'No board password is set on the PC yet.'); return true; }
      const pw = (await body(req)).get('password');
      if (!checkPassword(pw, stored)) {
        fails.get(ip).push(now());
        page(res, 401, 'Wrong password.');
        return true;
      }
      fails.delete(ip);
      const token = newSession(req);
      res.writeHead(303, {
        Location: '/app/',
        'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`,
        'Cache-Control': 'no-store',
      });
      res.end();
      return true;
    }
    if (isOpenPath(url.pathname) || validSession(req)) return false;
    const wantsPage = req.method === 'GET' && String(req.headers.accept ?? '').includes('text/html');
    if (wantsPage) { res.writeHead(303, { Location: '/login', 'Cache-Control': 'no-store' }); res.end(); return true; }
    res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'Sign in first.' }));
    return true;
  }

  return { check, validSession, loginFile, sessionFile };
}
