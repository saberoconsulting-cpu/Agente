$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
Write-Host 'REGISTRO DEL PAGO: escribe tu contrasena cuando la pida (SCP, SSH y sudo).'
& cmd.exe /c deploy\reparar-pago.bat 2>&1 | Tee-Object -FilePath deploy\reparar-pago.txt
Write-Host 'Listo. Puedes cerrar esta ventana.'
