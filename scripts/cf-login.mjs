// Cloudflare (wrangler) sign-in that works on this PC (19 Dec 2026).
// Problem: wrangler login waits on [::1]:8976 only; Chrome sends the Allow reply to 127.0.0.1:8976 -> lost.
// Fix: a bridge 127.0.0.1:8976 -> [::1]:8976 runs while `wrangler login` opens the OWNER's default browser
// (his own profile, avanti account 9fce9957...). The owner clicks Allow himself within ~2 minutes.
// Use: node scripts/cf-login.mjs   then check: npx wrangler whoami
import net from 'node:net';
import { spawn } from 'node:child_process';

const bridge = net.createServer((c) => {
  const up = net.connect({ host: '::1', port: 8976 });
  c.pipe(up).pipe(c);
  up.on('error', () => c.destroy());
  c.on('error', () => up.destroy());
});
bridge.on('error', (e) => console.log('bridge not started (' + e.code + '); going on without it'));
bridge.listen(8976, '127.0.0.1', () => {
  console.log('bridge 127.0.0.1:8976 -> [::1]:8976 up');
  const w = spawn('npx', ['wrangler', 'login'], {
    stdio: 'inherit', shell: true, env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
  });
  console.log('OWNER: click Allow on the Cloudflare page in your browser now (about 2 minutes).');
  w.on('exit', (code) => { bridge.close(); process.exit(code ?? 1); });
});
