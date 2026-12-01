# End-to-end test: start the real app, type into a real WinForms text box with simulated key
# presses (SendKeys -> SendInput), and check the text that actually arrived.
# Run with Windows PowerShell in STA mode:  powershell -STA -File tests/e2e.ps1
param([string]$Exe = "build/bangla-keyboard.exe", [string]$Cases = "tests/e2e-cases.txt")
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
Add-Type -AssemblyName System.Windows.Forms
Remove-Item -Path 'HKCU:\Software\chugc\BanglaKeyboard' -Recurse -ErrorAction SilentlyContinue

$app = Start-Process -FilePath (Resolve-Path $Exe) -PassThru
Start-Sleep -Seconds 2
if ($app.HasExited) { throw "app exited early with code $($app.ExitCode)" }

$form = New-Object System.Windows.Forms.Form
$form.TopMost = $true; $form.Width = 700; $form.Height = 200; $form.Text = 'e2e'
$box = New-Object System.Windows.Forms.TextBox
$box.Multiline = $true; $box.Dock = 'Fill'
$box.Font = New-Object System.Drawing.Font 'Nirmala UI', 14
$form.Controls.Add($box); $form.Show()

function Pump([int]$ms) {
  $end = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $end) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 15 }
}
function Key([char]$c) {
  switch ($c) { '<' { '{BACKSPACE}' } '|' { '{F12}' } '^' { '{^}' } '+' { '{+}' } '%' { '{%}' } '~' { '{~}' } '(' { '{(}' } ')' { '{)}' } default { [string]$c } }
}

$failed = 0; $total = 0
foreach ($line in Get-Content -Path $Cases -Encoding UTF8) {
  if (-not $line -or $line.StartsWith('#')) { continue }
  $keys, $want = $line -split "`t", 2
  $box.Clear(); $form.Activate(); [void]$box.Focus(); Pump 300
  foreach ($c in $keys.ToCharArray()) { [System.Windows.Forms.SendKeys]::SendWait((Key $c)); Pump 80 }
  Pump 600
  $got = $box.Text
  $total++
  if ($got -ceq $want) { Write-Host "ok   $keys" }
  else {
    $failed++
    $hex = ($got.ToCharArray() | ForEach-Object { '{0:X4}' -f [int]$_ }) -join ' '
    Write-Host "FAIL $keys -> got [$hex], want [$(($want.ToCharArray() | ForEach-Object { '{0:X4}' -f [int]$_ }) -join ' ')]"
  }
}
$form.Close()
Stop-Process -Id $app.Id -Force
Write-Host "$total typing cases, $failed failed"
if ($failed) { exit 1 }
