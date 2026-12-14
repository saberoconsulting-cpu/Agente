$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$server='roberto@209.126.12.205'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')
$Host.UI.RawUI.WindowTitle='SABERO - Reparar mensajes entrantes'
$remote='/tmp/sabero-inbound-'+[guid]::NewGuid().ToString('N')
try {
  & ssh.exe @opts $server "umask 077 && mkdir $remote"
  if ($LASTEXITCODE) { throw 'No se creó la carpeta temporal' }
  & scp.exe @opts inbound-fix.sh "${server}:$remote/fix.sh"
  if ($LASTEXITCODE) { throw 'No se transfirió el script' }
  & ssh.exe @opts -tt $server "sudo -v && sudo -n bash $remote/fix.sh" | Tee-Object -FilePath (Join-Path $PSScriptRoot 'inbound-fix.log')
  if ($LASTEXITCODE) { throw "La reparación terminó con error $LASTEXITCODE" }
} catch { Write-Host $_.Exception.Message }
Read-Host 'Pulsa Enter para cerrar'
