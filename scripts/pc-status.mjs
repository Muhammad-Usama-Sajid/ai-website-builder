// PC + WORK STATUS from facts (owner, 30 Nov 2026: "when I ask what is running, whether the laptop switched off or
// restarted, and which work stopped, the answer must be accurate, reality based"). Read only; no AI.
//   node scripts/pc-status.mjs          plain text report (the reply worker reads it before it answers)
//   node scripts/pc-status.mjs --json   the same as JSON
// Facts: Windows' own event log (start time, unexpected power-offs = Kernel-Power 41 / EventLog 6008), the running
// processes, the inbox lines and their claims, the worker locks, the last Trello sync run.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SYNC = path.join(ROOT, 'data', 'trello-sync');

/** What a running process is, in plain words; null = not work worth listing. */
export function describeProcess(name, cmd) {
  const c = String(cmd ?? '');
  const n = String(name ?? '').toLowerCase();
  const rules = [
    [/auto-work\.mjs.*--owner-comments/, 'website tool: reply worker (answers the owner\'s board comments)'],
    [/auto-work\.mjs/, 'website tool: automatic worker'],
    [/claude(\.exe|\.cmd)?"?\s.*-p\b.*--permission-mode/, 'a Claude session started by the automatic worker'],
    [/trello-sync\.mjs/, 'website tool: Trello sync'],
    [/build-chain[^\s]*\.sh/, 'website build chain'],
    [/(build-card|build-design|update-design|copy-page|exact-place|exact-phone|desktop-layout-data|convert-card)\.js/, 'website build step'],
    [/free-design-build\.mjs/, 'website: free design pages'],
    [/server[\\/]index\.js/, 'website tool: board server'],
    [/shared-browser\.js/, 'website tool: shared browser'],
    [/transcribe\.py/, 'Urdu booklet: transcription'],
    [/seo-command-center.*pytest|seo-command-center.*run_/, 'SEO Command Center: tests or a run'],
    [/VideoEditor.*(run_suite|unittest|pytest)/, 'Video editor: test suite'],
    [/VideoEditor.*main\.py/, 'Video editor app'],
    [/OtherProject-Run/, 'Video editor (stable copy)'],
  ];
  for (const [re, what] of rules) if (re.test(c)) return what;
  if (n === 'ffmpeg.exe') return 'video encode (ffmpeg)';
  return null;
}

/** Claimed open lines whose claim started BEFORE the PC's last start: that work was cut off by the restart. */
export function cutByRestart(lines, bootIso) {
  const boot = Date.parse(bootIso);
  return lines.filter((l) => {
    if (!l.open) return false;
    const m = /-- claimed by (.+?) (\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(l.text);
    return m && Date.parse(`${m[2]}:00Z`) < boot;
  });
}

function ps(script) {
  return execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8', timeout: 60000, windowsHide: true });
}

function systemFacts() {
  const out = ps(`
$os = Get-CimInstance Win32_OperatingSystem
$cpu = (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average
$bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
$ev = @(Get-WinEvent -FilterHashtable @{LogName='System'; Id=41,6008,6005,6006,1074; StartTime=(Get-Date).AddDays(-3)} -ErrorAction SilentlyContinue |
  Select-Object -First 30 | ForEach-Object { @{ at = $_.TimeCreated.ToUniversalTime().ToString('o'); id = $_.Id; text = ($_.Message -split [char]10)[0].Trim() } })
$procs = @(Get-CimInstance Win32_Process -Filter "Name='node.exe' or Name='python.exe' or Name='claude.exe' or Name='bash.exe' or Name='ffmpeg.exe'" |
  ForEach-Object { @{ pid = $_.ProcessId; name = $_.Name; cmd = $_.CommandLine; started = if ($_.CreationDate) { $_.CreationDate.ToUniversalTime().ToString('o') } else { $null } } })
@{
  now = (Get-Date).ToUniversalTime().ToString('o')
  boot = $os.LastBootUpTime.ToUniversalTime().ToString('o')
  freeMemGB = [math]::Round($os.FreePhysicalMemory / 1MB, 1); memGB = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
  cpu = $cpu
  onCharger = if ($bat) { $bat.BatteryStatus -eq 2 } else { $null }; batteryPct = if ($bat) { $bat.EstimatedChargeRemaining } else { $null }
  freeC = [math]::Round((Get-PSDrive C).Free / 1GB, 1); freeD = [math]::Round((Get-PSDrive D -ErrorAction SilentlyContinue).Free / 1GB, 1)
  events = $ev; procs = $procs
} | ConvertTo-Json -Depth 4 -Compress
`);
  return JSON.parse(out);
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const lockState = (file) => {
  try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return { pid: l.pid, since: l.at, running: alive(l.pid) }; } catch { return null; }
};

export async function collect() {
  const sys = systemFacts();
  const { parseInbox } = await import('./auto-work.mjs');
  const inbox = fs.existsSync(path.join(SYNC, 'inbox.md')) ? parseInbox(fs.readFileSync(path.join(SYNC, 'inbox.md'), 'utf8')) : [];
  const open = inbox.filter((l) => l.open);
  let lastSync = null;
  try {
    const log = fs.readFileSync(path.join(SYNC, 'sync.log'), 'utf8').trim().split(/\r?\n/);
    lastSync = log.reverse().find((l) => /^\d{4}-\d{2}-\d{2}T/.test(l))?.slice(0, 24) ?? null;
  } catch { /* none */ }
  const work = (sys.procs ?? []).map((p) => ({ ...p, what: describeProcess(p.name, p.cmd) })).filter((p) => p.what);
  const powerEvents = (sys.events ?? []).map((e) => ({ ...e, kind: { 41: 'UNEXPECTED POWER-OFF (no clean shutdown)', 6008: 'the last shutdown was unexpected', 6005: 'Windows started', 6006: 'clean shutdown', 1074: 'restart or shutdown asked for' }[e.id] ?? e.text }));
  return {
    now: sys.now, lastStart: sys.boot, uptimeHours: Math.round((Date.parse(sys.now) - Date.parse(sys.boot)) / 36e5 * 10) / 10,
    unexpectedPowerOffs3Days: powerEvents.filter((e) => e.id === 41).length,
    powerEvents, cpuPercent: sys.cpu, freeMemoryGB: sys.freeMemGB, memoryGB: sys.memGB, onCharger: sys.onCharger, batteryPct: sys.batteryPct,
    freeDiskGB: { C: sys.freeC, D: sys.freeD },
    running: work.map((p) => ({ what: p.what, pid: p.pid, since: p.started })),
    workers: { main: lockState(path.join(SYNC, 'auto-work.lock')), replies: lockState(path.join(SYNC, 'auto-work-replies.lock')) },
    lastTrelloSync: lastSync,
    openLines: open.map((l) => ({ text: l.text.slice(0, 200), claimed: l.claimed })),
    cutByRestart: cutByRestart(open, sys.boot).map((l) => l.text.slice(0, 200)),
  };
}

export function report(s) {
  const t = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', hour12: false }) + ' PKT' : '-');
  const L = [];
  L.push(`PC STATUS at ${t(s.now)}`);
  L.push(`- PC started: ${t(s.lastStart)} (on for ${s.uptimeHours} h). Unexpected power-offs in the last 3 days: ${s.unexpectedPowerOffs3Days}.`);
  for (const e of s.powerEvents.slice(0, 8)) L.push(`    ${t(e.at)}  ${e.kind}`);
  L.push(`- CPU ${s.cpuPercent}%, free memory ${s.freeMemoryGB} of ${s.memoryGB} GB, free disk C: ${s.freeDiskGB.C} GB, D: ${s.freeDiskGB.D} GB, charger ${s.onCharger === null ? 'n/a' : s.onCharger ? 'yes' : 'NO'}${s.batteryPct != null ? ` (battery ${s.batteryPct}%)` : ''}.`);
  L.push(`- Running now (${s.running.length}):`);
  for (const r of s.running) L.push(`    ${r.what} (pid ${r.pid}, since ${t(r.since)})`);
  const w = (x) => (!x ? 'not running' : x.running ? `running since ${t(x.since)}` : `NOT running (left a lock from ${t(x.since)})`);
  L.push(`- Automatic worker: ${w(s.workers.main)}. Reply worker: ${w(s.workers.replies)}. Last Trello sync: ${t(s.lastTrelloSync)}.`);
  L.push(`- Open work lines (${s.openLines.length}):`);
  for (const o of s.openLines) L.push(`    ${o.claimed ? '[taken] ' : '[waiting] '}${o.text}`);
  L.push(s.cutByRestart.length ? `- CUT OFF BY THE LAST RESTART (${s.cutByRestart.length}):` : '- Nothing was cut off by the last restart.');
  for (const c of s.cutByRestart) L.push(`    ${c}`);
  return L.join('\n');
}

if (process.argv[1] && path.basename(process.argv[1]) === 'pc-status.mjs') {
  const s = await collect();
  console.log(process.argv.includes('--json') ? JSON.stringify(s, null, 1) : report(s));
}
