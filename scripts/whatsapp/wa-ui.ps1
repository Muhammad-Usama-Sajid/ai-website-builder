# Small UI Automation helpers for the WhatsApp Desktop window (owner allowed PC control, 30 Nov 2026).
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
function Get-WaDoc {
  $p = Get-Process msedgewebview2 | Where-Object { $_.MainWindowTitle -match 'WhatsApp' } | Select-Object -First 1
  $c = New-Object System.Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $p.Id)
  $AE::RootElement.FindFirst($TS::Descendants, $c)
}
function Find-ByName($scope, [string]$name, [int]$index = 0) {
  $c = New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $name)
  $all = $scope.FindAll($TS::Descendants, $c)
  if ($all.Count -le $index) { return $null }
  $all[$index]
}
function Find-Like($scope, [string]$pattern) {
  $all = $scope.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($e in $all) { try { if ($e.Current.Name -like $pattern) { return $e } } catch {} }
  $null
}
function Invoke-El($el) {
  $p = $null
  if ($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke(); return 'invoked' }
  'no invoke pattern'
}
function Show-Wa {
  Add-Type @'
using System; using System.Runtime.InteropServices;
public class W { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); }
'@ -ErrorAction SilentlyContinue
  $w = Get-Process WhatsApp.Root | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  [W]::ShowWindow($w.MainWindowHandle, 9) | Out-Null; [W]::SetForegroundWindow($w.MainWindowHandle) | Out-Null
}
# Save-dialog: put a full path in the "File name" box and press Save.
function Complete-SaveDialog([string]$fullPath, [int]$waitSec = 10) {
  $deadline = (Get-Date).AddSeconds($waitSec); $dlg = $null
  while (-not $dlg -and (Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 500
    $c = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Window)
    foreach ($w in $AE::RootElement.FindAll($TS::Descendants, $c)) { try { if ($w.Current.Name -match '^Save|Save As') { $dlg = $w; break } } catch {} }
  }
  if (-not $dlg) { return 'no save dialog' }
  $edit = $null
  $ec = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  foreach ($e in $dlg.FindAll($TS::Descendants, $ec)) { try { if ($e.Current.Name -match 'File name') { $edit = $e; break } } catch {} }
  if (-not $edit) { return 'no file name box' }
  $vp = $null; $edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp) | Out-Null
  $vp.SetValue($fullPath)
  $save = Find-ByName $dlg 'Save'
  if (-not $save) { $edit.SetFocus(); [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') } else { Invoke-El $save | Out-Null }
  "saved request: $fullPath"
}
