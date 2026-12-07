$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$server = 'roberto@209.126.12.205'
try {
  Write-Host 'Despliegue de WhatsApp. Introduce la contraseña de SSH o sudo cuando aparezca el aviso.'
  $remote = (& ssh.exe -o ConnectTimeout=10 $server 'mktemp -d /tmp/sabero-wa.XXXXXXXX' | Select-Object -Last 1)
  if ($LASTEXITCODE -ne 0 -or $remote -notmatch '^/tmp/sabero-wa\.[a-zA-Z0-9]+$') { throw 'No se pudo iniciar la sesión SSH.' }
  & scp.exe -o ConnectTimeout=10 sabero-wa.patch sabero-wa.patch.sha256 deploy-sabero-wa.sh "${server}:$remote/"
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo transferir el paquete.' }
  & ssh.exe -tt -o ConnectTimeout=10 $server "sudo bash $remote/deploy-sabero-wa.sh $remote/sabero-wa.patch $remote/sabero-wa.patch.sha256"
  if ($LASTEXITCODE -ne 0) { throw 'El servidor detuvo el despliegue. Revisa el mensaje anterior.' }
  & curl.exe -fsS 'https://agente.saberoconsulting.com/api/v1/health/ready'
  if ($LASTEXITCODE -ne 0) { throw 'El despliegue terminó, pero falló la comprobación pública.' }
  'OK' | Set-Content -LiteralPath 'resultado.txt'
} catch {
  $_.Exception.Message | Set-Content -LiteralPath 'resultado.txt'
  Write-Host $_.Exception.Message -ForegroundColor Red
}