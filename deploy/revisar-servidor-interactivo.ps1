$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$log = Join-Path $PSScriptRoot 'revision-servidor.log'
Start-Transcript -LiteralPath $log -Force | Out-Null
Write-Host 'REVISION DEL SERVIDOR (solo lectura): escribe tu contrasena cuando la pida (SCP, SSH y sudo).'
& cmd.exe /c deploy\revisar-servidor.bat
$code = $LASTEXITCODE
try { Stop-Transcript | Out-Null } catch {}
Write-Host "Listo (codigo $code). Puedes cerrar esta ventana; Claude leera el resultado."
