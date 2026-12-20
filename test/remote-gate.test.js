// The board through the Cloudflare tunnel needs the board password (owner, 30 Nov 2026: phone app, Cloudflare).
// Requests from this PC stay open as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { checkPassword, hashPassword, isOpenPath, isRemote, makeGate, readCookie } from '../server/remote-gate.js';

function serve(gate) {
  const server = http.createServer(async (req, res) => {
    if (await gate.check(req, res, new URL(req.url, 'http://x'))) return;
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('board');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

function call(server, { method = 'GET', url = '/app/', headers = {}, body } = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body) req.end(body); else req.end();
  });
}

const TUNNEL = { 'cf-connecting-ip': '203.0.113.7', host: 'board.example.com' };

test('the password is stored only as a hash and checked exactly', () => {
  const h = hashPassword('green tea 42');
  assert.ok(!JSON.stringify(h).includes('green tea'));
  assert.ok(checkPassword('green tea 42', h));
  assert.ok(!checkPassword('green tea 43', h));
  assert.ok(!checkPassword(undefined, h));
  assert.ok(!checkPassword('x', null));
});

test('only tunnel requests are remote; the open paths are the sign-in page, manifest and icons', () => {
  assert.ok(isRemote({ headers: { 'cf-connecting-ip': '1.2.3.4', host: '127.0.0.1:4317' } }));
  assert.ok(isRemote({ headers: { host: 'board.example.com' } }));
  assert.ok(!isRemote({ headers: { host: '127.0.0.1:4317' } }));
  assert.ok(isOpenPath('/login') && isOpenPath('/app/manifest.webmanifest') && isOpenPath('/app/icons/app-192.png'));
  assert.ok(!isOpenPath('/api/jobs') && !isOpenPath('/app/') && !isOpenPath('/app/icons/../../data/secrets/trello.json'));
  assert.equal(readCookie({ headers: { cookie: 'a=1; sb_session=abc%3D' } }), 'abc=');
});

test('from the PC nothing changes; from the tunnel the board needs the password', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-gate-'));
  fs.writeFileSync(path.join(dir, 'board-login.json'), JSON.stringify(hashPassword('right pass')));
  const server = await serve(makeGate({ dir }));
  t.after(() => server.close());

  assert.equal((await call(server)).body, 'board', 'the PC opens the board as before');

  const page = await call(server, { headers: { ...TUNNEL, accept: 'text/html' } });
  assert.equal(page.status, 303);
  assert.equal(page.headers.location, '/login');
  assert.equal((await call(server, { url: '/api/jobs', headers: TUNNEL })).status, 401, 'no data without the password');
  assert.equal((await call(server, { url: '/app/manifest.webmanifest', headers: TUNNEL })).body, 'board');

  const form = { 'content-type': 'application/x-www-form-urlencoded' };
  const wrong = await call(server, { method: 'POST', url: '/login', headers: { ...TUNNEL, ...form }, body: 'password=nope' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.headers['set-cookie'], undefined);

  const ok = await call(server, { method: 'POST', url: '/login', headers: { ...TUNNEL, ...form }, body: 'password=right+pass' });
  assert.equal(ok.status, 303);
  const cookie = ok.headers['set-cookie'][0];
  assert.match(cookie, /^sb_session=[\w-]+; .*HttpOnly; Secure; SameSite=Lax/);
  const token = cookie.split(';')[0].split('=')[1];
  assert.ok(!fs.readFileSync(path.join(dir, 'board-sessions.json'), 'utf8').includes(token), 'only a hash of the session is kept');

  const inside = await call(server, { url: '/api/jobs', headers: { ...TUNNEL, cookie: `sb_session=${token}` } });
  assert.equal(inside.body, 'board');
  assert.equal((await call(server, { url: '/api/jobs', headers: { ...TUNNEL, cookie: 'sb_session=made-up' } })).status, 401);
});

test('five wrong passwords lock that address for 15 minutes', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-gate-'));
  fs.writeFileSync(path.join(dir, 'board-login.json'), JSON.stringify(hashPassword('right pass')));
  let clock = Date.parse('2026-12-01T10:00:00Z');
  const server = await serve(makeGate({ dir, now: () => clock }));
  t.after(() => server.close());
  const post = (pw) => call(server, { method: 'POST', url: '/login', headers: TUNNEL, body: `password=${pw}` });
  for (let i = 0; i < 5; i++) assert.equal((await post('bad')).status, 401);
  assert.equal((await post('right+pass')).status, 429, 'locked even with the right password');
  clock += 16 * 60 * 1000;
  assert.equal((await post('right+pass')).status, 303);
});

test('with no password set, nobody gets in from the tunnel', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-gate-'));
  const server = await serve(makeGate({ dir }));
  t.after(() => server.close());
  assert.equal((await call(server, { method: 'POST', url: '/login', headers: TUNNEL, body: 'password=' })).status, 503);
  assert.equal((await call(server, { url: '/api/jobs', headers: TUNNEL })).status, 401);
});
