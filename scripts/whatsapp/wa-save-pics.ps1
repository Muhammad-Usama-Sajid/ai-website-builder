# Saves pictures from the open WhatsApp viewer as <prefix>-N.jpeg, Right arrow between them; stops when a picture equals
# the previous one (end of the media). If a Save As dialog is already open, it is used first.
param([string]$dst, [string]$prefix = 'photo', [int]$start = 3, [int]$max = 10)
. "$PSScriptRoot\wa-ui.ps1"
Add-Type @'
using System; using System.Runtime.InteropServices;
public class W4 { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); }
'@
$dlgCond = New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, 'Save As')
function Get-Dlg { $AE::RootElement.FindFirst($TS::Descendants, $dlgCond) }
function Fill-Dlg($dlg, [string]$path) {
  $h = [IntPtr]$dlg.Current.NativeWindowHandle
  for ($k = 0; $k -lt 5 -and [W4]::GetForegroundWindow() -ne $h; $k++) { [W4]::SetForegroundWindow($h) | Out-Null; Start-Sleep -Milliseconds 400 }
  if ([W4]::GetForegroundWindow() -ne $h) { return $false }
  Set-Clipboard -Value $path
  [System.Windows.Forms.SendKeys]::SendWait('%n'); Start-Sleep -Milliseconds 300
  [System.Windows.Forms.SendKeys]::SendWait('^a'); [System.Windows.Forms.SendKeys]::SendWait('^v'); Start-Sleep -Milliseconds 400
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 2
  $true
}
$prev = Get-ChildItem $dst -Filter '*.jpeg' | Sort-Object LastWriteTime | Select-Object -Last 1
for ($i = $start; $i -lt $start + $max; $i++) {
  $dlg = Get-Dlg
  if (-not $dlg) {
    $doc = Get-WaDoc
    $c = New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, 'Save as...')
    $btn = $doc.FindAll($TS::Descendants, $c) | Where-Object { $_.Current.BoundingRectangle.Y -lt 140 } | Select-Object -First 1
    if (-not $btn) { "viewer closed; stopped"; break }
    Invoke-El $btn | Out-Null
    for ($k = 0; $k -lt 20 -and -not $dlg; $k++) { Start-Sleep -Milliseconds 400; $dlg = Get-Dlg }
    if (-not $dlg) { "no Save As dialog; stopped"; break }
  }
  $new = Join-Path $dst ("{0}-{1}.jpeg" -f $prefix, $i)
  if (-not (Fill-Dlg $dlg $new)) { "could not focus the dialog; stopped"; break }
  if (-not (Test-Path $new)) { "not saved: $new"; break }
  if ($prev -and (Get-FileHash $new).Hash -eq (Get-FileHash $prev.FullName).Hash) { Remove-Item $new; "same as $($prev.Name): end of the pictures"; break }
  "saved: $(Split-Path $new -Leaf)"
  $prev = Get-Item $new
  $w = Get-Process WhatsApp.Root | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  [W4]::SetForegroundWindow($w.MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 500
  $nx = (Get-WaDoc).FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, 'Next'))); if (-not $nx) { 'no Next button; end'; break }; Invoke-El $nx | Out-Null; Start-Sleep -Milliseconds 1500
}


