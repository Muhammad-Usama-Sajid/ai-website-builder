# Reads the visible text of the WhatsApp Desktop window through Windows UI Automation (read-only, no clicks).
#   powershell -File wa-read.ps1 [-Out file.txt]
param([string]$Out = '')
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]$env:WAPID)
$win = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
if (-not $win) { 'WhatsApp window not found'; exit 1 }
$walker = [System.Windows.Automation.TreeWalker]::RawViewWalker
$lines = New-Object System.Collections.Generic.List[string]
function Walk($el, $depth) {
  if ($depth -gt 60 -or $lines.Count -gt 6000) { return }
  try {
    $n = $el.Current.Name; $t = $el.Current.ControlType.ProgrammaticName -replace 'ControlType\.', ''
    if ($n -and $n.Trim().Length -gt 0) { $lines.Add(('{0}{1}: {2}' -f (' ' * [Math]::Min($depth, 30)), $t, ($n -replace '\s+', ' '))) }
  } catch {}
  $c = $walker.GetFirstChild($el)
  while ($c) { Walk $c ($depth + 1); $c = $walker.GetNextSibling($c) }
}
Walk $win 0
if ($Out) { $lines | Set-Content -Encoding utf8 $Out; "lines: $($lines.Count) -> $Out" } else { $lines }

