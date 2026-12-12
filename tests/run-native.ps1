param([string]$Compiler = 'zig')
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$testExe = Join-Path $env:TEMP 'gascheck-native-safety.exe'
Push-Location $repoRoot
try {
  if ((Split-Path -Leaf $Compiler) -match '^zig(\.exe)?$') {
    & $Compiler c++ -std=c++17 -DGASCHECK_NATIVE_TEST -Itests/native -Ifirmware/include tests/native/safety.cpp -o $testExe
  } else {
    & $Compiler -std=c++17 -DGASCHECK_NATIVE_TEST -Itests/native -Ifirmware/include tests/native/safety.cpp -o $testExe
  }
  if ($LASTEXITCODE -ne 0) { throw 'Native FSM compilation failed' }
  & $testExe
  if ($LASTEXITCODE -ne 0) { throw 'Native FSM assertions failed' }
} finally { Pop-Location }
