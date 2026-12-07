$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$server = 'roberto@209.126.12.205'
$remote = '/tmp/sabero-wa-read-' + [Guid]::NewGuid().ToString('N')
try {
  Write-Host 'Copia de solo lectura. Primero SSH y sudo, luego SSH para descargar.'
  $files = 'backend/src/modules/database/database.service.ts backend/src/modules/whatsapp/whatsapp-connections.controller.ts backend/src/modules/whatsapp/whatsapp-connections.service.ts backend/src/modules/whatsapp/whatsapp.service.ts frontend/src/lib/integrations.ts frontend/src/features/integrations/links.tsx'
  & ssh.exe -t -o ConnectTimeout=10 $server "umask 077 && mkdir $remote && sudo tar -C /opt/sabero -czf - $files > $remote/base-produccion.tar.gz && printf 'Copia creada.\n'"
  if ($LASTEXITCODE -ne 0) { throw "El servidor no pudo crear la copia. SSH: $LASTEXITCODE" }
  & scp.exe -o ConnectTimeout=10 "${server}:$remote/base-produccion.tar.gz" base-produccion.tar.gz
  if ($LASTEXITCODE -ne 0) { throw "No se pudo descargar la copia. SCP: $LASTEXITCODE" }
  & tar.exe -tzf base-produccion.tar.gz
  if ($LASTEXITCODE -ne 0) { throw 'La copia descargada no es un archivo válido.' }
  'OK' | Set-Content -LiteralPath 'lectura.txt'
} catch {
  $_.Exception.Message | Set-Content -LiteralPath 'lectura.txt'
  Write-Host $_.Exception.Message -ForegroundColor Red
}