// Makes the tool's own Python and ffmpeg inside the tool folder (owner, 4 Dec 2026; see scripts/local-tools.mjs).
//   node scripts/setup-local-tools.mjs [--again]
// 1. Python: <tool>/.venv from the PC's normal Python 3.13 (py launcher), packages from requirements.txt only; then a
//    check that OpenCV's face finder loads.
// 2. ffmpeg: the free "release essentials" build from gyan.dev, its SHA-256 checked, bin/ to <tool>/tools/ffmpeg/bin.
// Free, no account. Run once per PC (knowledge/MOVING.md). --again makes both new.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ROOT, OWN_PYTHON, OWN_FFMPEG } from './local-tools.mjs';

const again = process.argv.includes('--again');
// With stdio 'inherit' execFileSync returns null (the text went to the screen), so '' is returned then.
const run = (cmd, args, o = {}) => String(execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...o }) ?? '').trim();

function pcPython() {
  for (const [cmd, args] of [['py', ['-3.13']], ['py', ['-3']]]) {
    try {
      const exe = run(cmd, [...args, '-c', 'import sys; print(sys.executable)']);
      if (exe && !/WindowsApps/i.test(exe)) return exe;
    } catch { /* next */ }
  }
  throw new Error('no normal Python 3 on this PC (install Python 3.13 from python.org, then run this again)');
}

function setupPython() {
  const venv = path.join(ROOT, '.venv');
  if (again) fs.rmSync(venv, { recursive: true, force: true });
  if (!fs.existsSync(OWN_PYTHON)) {
    const base = pcPython();
    console.log(`python: making ${venv} from ${base}`);
    run(base, ['-m', 'venv', venv], { stdio: 'inherit' });
  }
  run(OWN_PYTHON, ['-m', 'pip', 'install', '--disable-pip-version-check', '-q', '-r', path.join(ROOT, 'requirements.txt')], { stdio: 'inherit' });
  const v = run(OWN_PYTHON, ['-I', '-c', 'import cv2, numpy, sys; cv2.FaceDetectorYN; print(sys.version.split()[0], cv2.__version__, numpy.__version__)']);
  console.log(`python: OK (python, opencv, numpy = ${v})`);
}

async function setupFfmpeg() {
  const dir = path.join(ROOT, 'tools', 'ffmpeg');
  if (again) fs.rmSync(dir, { recursive: true, force: true });
  if (!fs.existsSync(OWN_FFMPEG)) {
    const url = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip';
    fs.mkdirSync(path.join(ROOT, 'tools'), { recursive: true }); // a new PC has no tools/ folder yet
    const work = fs.mkdtempSync(path.join(ROOT, 'tools', 'ffmpeg-download-'));
    try {
      console.log(`ffmpeg: downloading ${url}`);
      const want = (await (await fetch(`${url}.sha256`)).text()).trim().split(/\s+/)[0].toLowerCase();
      const zip = Buffer.from(await (await fetch(url)).arrayBuffer());
      const got = crypto.createHash('sha256').update(zip).digest('hex');
      if (!/^[0-9a-f]{64}$/.test(want) || got !== want) throw new Error(`ffmpeg: SHA-256 differs (${got} vs ${want}); nothing kept`);
      const zf = path.join(work, 'ffmpeg.zip'); fs.writeFileSync(zf, zip);
      // Windows' own tar (bsdtar, reads zip). The Git Bash GNU tar reads "c:\..." as a remote host and stops.
      const winTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
      run(fs.existsSync(winTar) ? winTar : 'tar', ['-xf', zf, '-C', work]);
      const top = fs.readdirSync(work).find((n) => fs.existsSync(path.join(work, n, 'bin', path.basename(OWN_FFMPEG))));
      if (!top) throw new Error('ffmpeg: no bin/ffmpeg in the download');
      fs.mkdirSync(dir, { recursive: true });
      fs.cpSync(path.join(work, top, 'bin'), path.join(dir, 'bin'), { recursive: true });
      for (const f of ['LICENSE', 'README.txt']) if (fs.existsSync(path.join(work, top, f))) fs.copyFileSync(path.join(work, top, f), path.join(dir, f));
      fs.writeFileSync(path.join(dir, 'SOURCE.txt'), `${url}\nsha256 ${got}\n${new Date().toISOString()}\n`);
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }
  const v = run(OWN_FFMPEG, ['-hide_banner', '-version']).split('\n')[0];
  const probe = path.join(path.dirname(OWN_FFMPEG), path.basename(OWN_FFMPEG).replace('ffmpeg', 'ffprobe'));
  if (!fs.existsSync(probe)) throw new Error(`ffmpeg: ffprobe missing (${probe})`);
  if (!/--enable-libx264/.test(run(OWN_FFMPEG, ['-hide_banner', '-buildconf']))) throw new Error('ffmpeg: this build has no libx264 (needed for the site videos)');
  console.log(`ffmpeg: OK (${v})`);
}

setupPython();
await setupFfmpeg();
console.log('setup: the tool uses only its own Python and ffmpeg now');
