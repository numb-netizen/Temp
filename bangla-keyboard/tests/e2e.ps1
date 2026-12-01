# End-to-end test: start the real app, type into a real WinForms text box with simulated key
# presses (SendKeys -> SendInput), and check the text that actually arrived.
# Run with Windows PowerShell in STA mode:  powershell -STA -File tests/e2e.ps1
param([string]$Exe = "build/bangla-keyboard.exe", [string]$Cases = "tests/e2e-cases.txt")
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Fg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
'@
$ci = [bool]$env:GITHUB_ACTIONS
function Report([string]$msg, [switch]$Fail) {
  Write-Host $msg
  if ($ci) { Write-Host ("::{0} title=Typing test::{1}" -f ($(if ($Fail) { 'error' } else { 'notice' })), $msg) }
}
function Hex([string]$s) { ($s.ToCharArray() | ForEach-Object { '{0:X4}' -f [int]$_ }) -join ' ' }

$form = New-Object System.Windows.Forms.Form
$form.TopMost = $true; $form.Width = 700; $form.Height = 200; $form.Text = 'e2e'
$form.StartPosition = 'CenterScreen'
$box = New-Object System.Windows.Forms.TextBox
$box.Multiline = $true; $box.Dock = 'Fill'
$form.Controls.Add($box); $form.Show()

function Pump([int]$ms) {
  $end = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $end) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 15 }
}
function Focus-Box {
  # Windows only lets a process take the foreground in some cases; a tapped Alt key allows it.
  [Fg]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [Fg]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][Fg]::SetForegroundWindow($form.Handle); $form.Activate(); [void]$box.Focus(); Pump 300
  return [Fg]::GetForegroundWindow() -eq $form.Handle
}
function Key([char]$c) {
  switch ($c) { '<' { '{BACKSPACE}' } '|' { '{F12}' } '^' { '{^}' } '+' { '{+}' } '%' { '{%}' } '~' { '{~}' } '(' { '{(}' } ')' { '{)}' } default { [string]$c } }
}
function Type-Text([string]$keys) {
  $box.Clear(); $fg = Focus-Box
  foreach ($c in $keys.ToCharArray()) { [System.Windows.Forms.SendKeys]::SendWait((Key $c)); Pump 80 }
  Pump 600
  return @{ Text = $box.Text; Foreground = $fg }
}

# 1. The harness itself must deliver plain typing before the app is started.
Remove-Item -Path 'HKCU:\Software\chugc\BanglaKeyboard' -Recurse -ErrorAction SilentlyContinue
$plain = Type-Text 'abc 12'
if ($plain.Text -cne 'abc 12') { Report "harness cannot type: got [$($plain.Text)] foreground=$($plain.Foreground)" -Fail; exit 1 }
Report "harness ok (foreground=$($plain.Foreground))"

# 2. Start the app and type real cases.
$app = Start-Process -FilePath (Resolve-Path $Exe) -PassThru
Start-Sleep -Seconds 3
if ($app.HasExited) { Report "app exited early with code $($app.ExitCode)" -Fail; exit 1 }

$failed = 0; $total = 0
foreach ($line in Get-Content -Path $Cases -Encoding UTF8) {
  if (-not $line -or $line.StartsWith('#')) { continue }
  $keys, $want = $line -split "`t", 2
  $r = Type-Text $keys
  $total++
  if ($r.Text -ceq $want) { Write-Host "ok   $keys" }
  else { $failed++; Report "FAIL '$keys' got [$(Hex $r.Text)] want [$(Hex $want)] foreground=$($r.Foreground)" -Fail }
}
$form.Close()
if (-not $app.HasExited) { Stop-Process -Id $app.Id -Force } else { Report "app exited during the test (code $($app.ExitCode))" -Fail; $failed++ }
Report "$total typing cases, $failed failed"
if ($failed) { exit 1 }
