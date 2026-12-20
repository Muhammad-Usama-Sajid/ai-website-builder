// SITE RECORDER (28 Nov 2026, owner: "make yourself a video-recording extension and keep it in this tool; record
// videos with it whenever needed"). Records the LIVE page while it scrolls (Chrome's own screen stream, through the
// DevTools protocol), so animations, the sticky menu bar and hover-free motion show as a visitor sees them. One pass per
// page, no picture step; works on password-protected sites (the signed-in shared browser, page in a same-origin frame).
// Then joins the pages into ONE video per device with a title card before each page (join-videos.py).
//
//   node squarespace/record-site.mjs <siteUrl> <out dir> <desktop|phone|both> <slug:Page Name> ... [--speed 520]
//        [--limit 14] [--name Site-website]
//   e.g. node squarespace/record-site.mjs https://x.squarespace.com data/clients/<id>/video both home:Home about:About
// Writes <out dir>/pages/<slug>-<device>.mp4, <out dir>/<name>-<device>.mp4 (good quality) and, when bigger than
// --limit MB, <name>-<device>-web.mp4 (for pages that take at most 15 MB per file). Read-only on the site.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pythonPath, ffmpegPath } from '../scripts/local-tools.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const { chromium } = require('playwright-core');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const speedOpt = Number(opt('--speed', 0)); const limit = Number(opt('--limit', 14)); const name = opt('--name', 'website');
const [site, outDir, which, ...pageArgs] = argv;
if (!site || !outDir || !which || !pageArgs.length) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(6, 9).join('\n')); process.exit(2); }
// 4 Dec 2026 (owner): only the tool's own Python and ffmpeg (scripts/local-tools.mjs), never another project's.
const FF = ffmpegPath();
const PY = pythonPath();
const ORIGIN = new URL(site).origin;
const pages = pageArgs.map((a) => { const [slug, ...n] = a.split(':'); return { slug, name: n.join(':') || slug }; });
const DEVICES = { desktop: { w: 1440, h: 900, out: 1280, speed: 520 }, phone: { w: 390, h: 844, out: 390, speed: 420 } };
const devices = which === 'both' ? ['desktop', 'phone'] : [which];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(path.join(outDir, 'pages'), { recursive: true });

/** Encodes the recorded frames at a steady 30 fps (each output frame = the newest screen frame at that moment). */
function encode(frames, t0, t1, file, outW) {
  return new Promise((resolve, reject) => {
    const ff = spawn(FF, ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-',
      '-vf', `scale=${outW}:-2:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-movflags', '+faststart', '-an', file]);
    let err = ''; ff.stderr.on('data', (d) => { err += d; });
    ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg: ${err.slice(0, 300)}`))));
    let k = 0; const n = Math.ceil((t1 - t0) * 30);
    const pump = () => {
      while (k < n) {
        const t = t0 + k / 30; while (frames.i + 1 < frames.list.length && frames.list[frames.i + 1].ts <= t) frames.i++;
        k++; if (!ff.stdin.write(frames.list[frames.i].buf)) { ff.stdin.once('drain', pump); return; }
      }
      ff.stdin.end();
    };
    pump();
  });
}

const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
const tab = await browser.contexts()[0].newPage();
try {
  await tab.goto(`${ORIGIN}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const cdp = await tab.context().newCDPSession(tab);
  // Chrome draws a tab that is not in front only ~2 times a second: the recording tab goes in front and is told it
  // has focus, so it draws every frame
  await tab.bringToFront(); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await cdp.send('Page.setWebLifecycleState', { state: 'active' }).catch(() => {});
  for (const dev of devices) {
    const D = DEVICES[dev]; const speed = speedOpt || D.speed;
    await tab.setViewportSize({ width: D.w, height: D.h });
    for (const p of pages) {
      const T = Date.now();
      await tab.evaluate(({ src, w, h }) => { document.documentElement.innerHTML = '<head><style>html,body{margin:0;overflow:hidden;background:#000}</style></head><body></body>'; const f = document.createElement('iframe'); f.id = 'v'; f.src = src; f.style.cssText = `border:0;display:block;width:${w}px;height:${h}px`; document.body.appendChild(f); }, { src: `${ORIGIN}/${p.slug === 'home' ? '' : p.slug}?nocache=${Date.now()}`, w: D.w, h: D.h });
      let fr = null; for (let i = 0; i < 120 && !fr; i++) { await sleep(500); fr = tab.frames().find((f) => f !== tab.mainFrame() && f.url().startsWith(ORIGIN) && !f.url().endsWith('robots.txt')); }
      if (!fr) throw new Error(`${p.slug}: the page did not load`);
      await fr.waitForLoadState('load', { timeout: 90000 }).catch(() => {});
      // every lazy photo loaded first, then back to the top
      await fr.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); });
      await sleep(1500);
      // FRAME BY FRAME (a live screen stream gave only 2-3 frames a second: Windows lets Chrome draw a hidden or
      // minimised window rarely): the page is scrolled one video frame at a time (speed / 30 px) and each frame is an
      // exact screen picture, so the video is smooth whatever the window does. Scroll animations run as the page scrolls.
      const end = await fr.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      // pictures taken at the video's own width (1440 -> 1280 on desktop): less to draw and to encode
      const clip = { x: 0, y: 0, width: D.w, height: D.h, scale: D.out / D.w };
      const shot = async () => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 85, optimizeForSpeed: true, clip })).data, 'base64');
      const list = []; const HOLD = 45; // 1.5 s at the top and at the bottom
      const first = await shot(); for (let k = 0; k < HOLD; k++) list.push(first);
      for (let y = speed / 30; y < end + speed / 30; y += speed / 30) {
        await fr.evaluate((yy) => new Promise((r) => { scrollTo(0, yy); requestAnimationFrame(() => requestAnimationFrame(r)); }), Math.min(y, end));
        list.push(await shot());
      }
      await sleep(600); const last = await shot(); for (let k = 0; k < HOLD; k++) list.push(last);
      const frames = { list: list.map((buf, k) => ({ ts: k / 30, buf })), i: 0 };
      const file = path.join(outDir, 'pages', `${p.slug}-${dev}.mp4`);
      await encode(frames, 0, list.length / 30, file, D.out);
      console.log(`${p.slug} ${dev}: ${list.length} frames, ${(list.length / 30).toFixed(1)}s, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB (made in ${((Date.now() - T) / 1000).toFixed(0)}s)`);
    }
  }
} finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }

// one video per device, title card before each page
for (const dev of devices) {
  const out = execFileSync(PY, ['-I', path.join(HERE, 'join-videos.py'), FF, path.join(outDir, 'pages'), dev, path.join(outDir, `${name}-${dev}`), String(limit), ...pages.map((p) => `${p.slug}:${p.name}`)], { encoding: 'utf8' });
  process.stdout.write(out);
}
