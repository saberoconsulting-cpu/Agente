Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
Write-Host 'Descargando el resultado: escribe tu contrasena cuando la pida.'
& cmd.exe /c deploy\bajar-revision-pagos.bat
Write-Host 'Listo. Puedes cerrar esta ventana.'
