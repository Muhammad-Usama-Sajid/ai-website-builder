// Owner, 4 Dec 2026: "the tool must not use anything from the video editor's project folder. Give the tool its own
// Python setup inside the tool folder (or the PC's normal Python), with only the packages it needs."
// Before: quick.mjs (faces) and record-site.mjs ran the video editor's .venv Python, transcribe-voice.py ran the video
// editor's ffmpeg, and "ffmpeg from the PATH" found the video editor's copy too. Now: scripts/local-tools.mjs only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, OWN_PYTHON, OWN_FFMPEG, toolPath } from '../scripts/local-tools.mjs';

const HERE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['squarespace', 'squarespace/recipes', 'scripts', 'scripts/whatsapp', 'server', 'server/design', 'shopify'];
const CODE = /\.(mjs|js|cjs|py|sh|cmd|bat|ps1|vbs)$/;
const files = DIRS.flatMap((d) => {
  const dir = path.join(ROOT, d);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => CODE.test(f)).map((f) => path.join(dir, f)) : [];
});

test('the tool root is this folder', () => assert.equal(ROOT, HERE_ROOT));

test('no tool file holds a path into the video editor\'s folders (its project folder, its .venv, its ffmpeg)', () => {
  const bad = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8'); const rel = path.relative(ROOT, f);
    if (/transfer[\\/]+VideoEditor/i.test(src)) bad.push(`${rel}: the video editor's project folder`);
    if (/AppData[\\/]+Local[\\/]+[^"'\n]*Tools[\\/]+ffmpeg/i.test(src)) bad.push(`${rel}: another program's ffmpeg`);
    if (f.endsWith('.py') && /otherproject/i.test(src)) bad.push(`${rel}: the video editor's name`);
  }
  assert.deepEqual(bad, []);
});

test('Python and ffmpeg are chosen in ONE place (scripts/local-tools.mjs); no bare "python" / "ffmpeg" program', () => {
  const bad = [];
  for (const f of files.filter((x) => /\.(mjs|js|cjs)$/.test(x))) {
    const rel = path.relative(ROOT, f).replace(/\\/g, '/');
    if (rel === 'scripts/local-tools.mjs') continue;
    const code = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
    if (/process\.env\.(SQSP_PYTHON|SQSP_FFMPEG|PYEXE)\b/.test(code)) bad.push(`${rel}: reads the path itself`);
    if (/(execFileSync|execFile|spawnSync|spawn)\(\s*['"](python3?|py|ffmpeg|ffprobe)(\.exe)?['"]/i.test(code)) bad.push(`${rel}: runs a bare program name`);
  }
  assert.deepEqual(bad, []);
});

test('local-tools: the default is the tool\'s own Python / ffmpeg inside the tool folder', () => {
  const env = { LOCALAPPDATA: 'C:/U/AppData/Local', ProgramFiles: 'C:/Program Files' };
  assert.equal(toolPath('python', { env, exists: () => true }), OWN_PYTHON);
  assert.equal(toolPath('ffmpeg', { env, exists: () => true }), OWN_FFMPEG);
  assert.ok(OWN_PYTHON.startsWith(path.join(ROOT, '.venv')));
  assert.ok(OWN_FFMPEG.startsWith(path.join(ROOT, 'tools', 'ffmpeg')));
  assert.throws(() => toolPath('ffmpeg', { env, exists: () => false }), /setup-local-tools\.mjs/);
});

test('local-tools: another project\'s Python / ffmpeg is refused, even when named on purpose', () => {
  const env = { LOCALAPPDATA: 'C:/U/AppData/Local', ProgramFiles: 'C:/Program Files' };
  const yes = () => true;
  for (const p of ['D:/projects/other-app/.venv/Scripts/python.exe', 'D:\\projects\\other-project\\venv\\Scripts\\python.exe', 'python']) {
    assert.throws(() => toolPath('python', { env: { ...env, SQSP_PYTHON: p }, exists: yes }), /SQSP_PYTHON/, p);
  }
  for (const p of ['C:/U/AppData/Local/Other App Tools/ffmpeg/ffmpeg.exe', 'C:/U/AppData/Local/Programs/Python/ffmpeg.exe', 'ffmpeg']) {
    assert.throws(() => toolPath('ffmpeg', { env: { ...env, SQSP_FFMPEG: p }, exists: yes }), /SQSP_FFMPEG/, p);
  }
  // the PC's normal installs are allowed (owner: "or the PC's normal Python")
  const pcPy = 'C:/U/AppData/Local/Programs/Python/Python313/python.exe';
  assert.equal(toolPath('python', { env: { ...env, SQSP_PYTHON: pcPy }, exists: yes }), pcPy);
  const pfFf = 'C:/Program Files/ffmpeg/bin/ffmpeg.exe';
  assert.equal(toolPath('ffmpeg', { env: { ...env, SQSP_FFMPEG: pfFf }, exists: yes }), pfFf);
});

test('the tool\'s own Python has exactly the packages of requirements.txt and loads the face finder', { skip: !fs.existsSync(OWN_PYTHON) && 'no .venv on this PC yet (node scripts/setup-local-tools.mjs)' }, () => {
  const out = execFileSync(OWN_PYTHON, ['-I', '-c', 'import cv2, numpy; cv2.FaceDetectorYN; print(cv2.__file__); print(numpy.__version__)'], { encoding: 'utf8' });
  assert.ok(path.resolve(out.split(/\r?\n/)[0]).toLowerCase().startsWith(ROOT.toLowerCase()), 'OpenCV comes from the tool folder');
  const want = fs.readFileSync(path.join(ROOT, 'requirements.txt'), 'utf8').split(/\r?\n/).filter((l) => /^[\w-]+==/.test(l));
  const have = execFileSync(OWN_PYTHON, ['-m', 'pip', 'freeze', '--disable-pip-version-check'], { encoding: 'utf8' }).toLowerCase();
  for (const w of want) assert.ok(have.includes(w.toLowerCase()), `${w} installed`);
});

test('join-videos.py finds ffprobe next to ffmpeg in any letter case (the old code needed "ffmpeg.EXE")', { skip: !fs.existsSync(OWN_PYTHON) && 'no .venv' }, () => {
  const code = `import importlib.util,sys; s=importlib.util.spec_from_file_location('jv', sys.argv[1]); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.probe_of(sys.argv[2])); print(m.probe_of(sys.argv[3]))`;
  const out = execFileSync(OWN_PYTHON, ['-I', '-B', '-c', code, path.join(ROOT, 'squarespace', 'join-videos.py'), 'C:\\t\\bin\\ffmpeg.exe', 'C:\\t\\bin\\ffmpeg.EXE'], { encoding: 'utf8' }).split(/\r?\n/);
  assert.equal(out[0], 'C:\\t\\bin\\ffprobe.exe');
  assert.equal(out[1], 'C:\\t\\bin\\ffprobe.EXE');
});
