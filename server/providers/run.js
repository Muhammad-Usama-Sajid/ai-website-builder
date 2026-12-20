import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../util.js';

/** An empty working directory so the CLIs have no project files to read. */
export function sandboxDir() {
  const dir = path.join(DATA, 'sandbox');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Locate a globally installed npm CLI and return how to launch it without a
 * shell (a shell would mangle JSON arguments on Windows).
 */
export function resolveGlobalBin(pkg, binName) {
  const roots = [
    process.env.APPDATA && path.join(process.env.APPDATA, 'npm', 'node_modules'),
    path.join(path.dirname(process.execPath), 'node_modules'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules'),
  ].filter(Boolean);
  for (const root of roots) {
    const pkgDir = path.join(root, pkg);
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    } catch {
      continue;
    }
    const rel = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.[binName];
    if (!rel) continue;
    const target = path.join(pkgDir, rel);
    if (!fs.existsSync(target)) continue;
    return /\.(c|m)?js$/.test(target)
      ? { command: process.execPath, prefix: [target] }
      : { command: target, prefix: [] };
  }
  return null;
}

/** Run a process to completion, feeding `input` on stdin. Never rejects on a non-zero exit. */
export function runProcess(command, args, { input = '', cwd, timeoutMs = 600000, env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, windowsHide: true, env: env ? { ...process.env, ...env } : process.env });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
    child.stdin.on('error', () => { /* the process exited before reading stdin */ });
    child.stdin.end(input);
  });
}
