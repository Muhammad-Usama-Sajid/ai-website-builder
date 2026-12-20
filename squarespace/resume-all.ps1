# AUTO-RESUME after a reboot or crash (26 Nov 2026: the PC rebooted unexpectedly at 02:26 and 8 hours were lost).
# Runs at Windows logon (scheduled task "SqspBuilderResume"). Starts the tool server, the shared browser (9555) and the
# tab watchdog if they are not running (the old per-site SWEEP restart was removed on 1 Dec 2026, see below).
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$log = Join-Path $root 'data\builder\resume.log'
function Say($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) }
Say 'resume-all: start'
$procs = Get-CimInstance Win32_Process -Filter "name='node.exe'" | ForEach-Object { $_.CommandLine }
if (-not ($procs | Where-Object { $_ -match 'server[\/]index\.js' })) { Start-Process node -ArgumentList 'server\index.js' -WorkingDirectory $root -WindowStyle Hidden; Say 'server started' }
if (-not ($procs | Where-Object { $_ -match 'shared-browser\.js' })) { Start-Process node -ArgumentList 'squarespace/shared-browser.js','9555' -WorkingDirectory $root -WindowStyle Hidden; Say 'shared browser started'; Start-Sleep -Seconds 25 }
if (-not ($procs | Where-Object { $_ -match 'tab-watchdog\.mjs' })) { Start-Process node -ArgumentList 'squarespace/tab-watchdog.mjs' -WorkingDirectory $root -WindowStyle Hidden; Say 'tab watchdog started' }
# (1 Dec 2026 clean-up: the old SWEEP chain of 25-26 Nov - sweep.sh, finish-page3.sh, phone-check.js, visual-compare.js -
# is archived in archive/cleanup-2026-12-01/. Unfinished work now resumes from data/trello-sync/inbox.md through
# scripts/auto-work.mjs; a page is finished with squarespace/finish-page.mjs.)
# Then reopen Claude Code (owner, 26 Nov 2026: "if it shuts down or restarts it should power on, open and continue by itself"):
# a Windows Terminal window continues the last conversation in the user's folder with a 'continue' prompt.
# Switch off by deleting data/builder/auto-claude.on
if (Test-Path (Join-Path $root 'data/builder/auto-claude.on')) {
  Start-Sleep -Seconds 20
  $prompt = 'The PC restarted and the runs were resumed automatically (see sqsp-builder/data/builder/resume.log). Continue the work from sqsp-builder/knowledge/STATUS.md: watch both sites, look at every finished page by eye, fix causes, keep going until every page is perfect.'
  Start-Process -FilePath 'wt.exe' -ArgumentList @('-d', $root, 'powershell.exe', '-NoExit', '-Command', ('claude --continue "' + $prompt + '"'))
  Say 'Claude Code reopened (continue)'
}
Say 'resume-all: done'
