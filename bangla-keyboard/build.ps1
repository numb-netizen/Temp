# Windows build: icon -> resources -> bangla-keyboard.exe (static, no runtime needed) -> engine tests.
# Needs MinGW-w64 gcc/windres (preinstalled on GitHub Windows runners; or install MSYS2/WinLibs).
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force build | Out-Null
if (-not (Get-Command gcc -ErrorAction SilentlyContinue)) {
  foreach ($d in 'C:\mingw64\bin', 'C:\msys64\mingw64\bin', 'C:\msys64\ucrt64\bin') {
    if (Test-Path "$d\gcc.exe") { $env:PATH = "$d;$env:PATH"; break }
  }
}
gcc --version | Select-Object -First 1
& ./tools/make-icon.ps1 -Out build/icon.ico
windres -I src -i src/app.rc -o build/app.res.o --input-format=rc --output-format=coff
if ($LASTEXITCODE) { throw 'windres failed' }
$flags = '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror'
gcc @flags -municode -mwindows -static -s -o build/bangla-keyboard.exe src/main.c src/typing.c src/engine.c build/app.res.o -luser32 -lshell32 -lgdi32 -ladvapi32
if ($LASTEXITCODE) { throw 'gcc failed' }
gcc @flags -o build/engine_test.exe tests/engine_test.c src/engine.c
if ($LASTEXITCODE) { throw 'gcc (tests) failed' }
gcc @flags -o build/typing_test.exe tests/typing_test.c src/typing.c src/engine.c
if ($LASTEXITCODE) { throw 'gcc (tests) failed' }
gcc @flags -municode -o build/e2e_driver.exe tests/e2e_driver.c -luser32 -ladvapi32
if ($LASTEXITCODE) { throw 'gcc (typing test) failed' }
& ./build/engine_test.exe tests/vectors.txt
if ($LASTEXITCODE) { throw 'engine tests failed' }
& ./build/typing_test.exe tests/e2e-cases.txt
if ($LASTEXITCODE) { throw 'typing tests failed' }
Write-Host "Built build/bangla-keyboard.exe ($((Get-Item build/bangla-keyboard.exe).Length) bytes)"
