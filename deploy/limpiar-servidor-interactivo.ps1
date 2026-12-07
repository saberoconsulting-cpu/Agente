$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$log = Join-Path $PSScriptRoot 'limpieza-servidor.log'
Start-Transcript -LiteralPath $log -Force | Out-Null
Write-Host 'LIMPIEZA DEL SERVIDOR: escribe tu contrasena cuando la pida (SCP, SSH y sudo).'
& cmd.exe /c deploy\limpiar-servidor.bat
$code = $LASTEXITCODE
try { Stop-Transcript | Out-Null } catch {}
Write-Host "Listo (codigo $code). Puedes cerrar esta ventana; Claude leera el resultado."
