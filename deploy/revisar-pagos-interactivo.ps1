$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$log = Join-Path $PSScriptRoot 'revision-pagos.log'
Start-Transcript -LiteralPath $log -Force | Out-Null
Write-Host 'REVISION DE PAGOS (solo lectura): escribe tu contrasena cuando la pida (SCP, SSH y sudo).'
& cmd.exe /c deploy\revisar-pagos.bat
$code = $LASTEXITCODE
try { Stop-Transcript | Out-Null } catch {}
Write-Host "Listo (codigo $code). Puedes cerrar esta ventana; Claude leera el resultado."
