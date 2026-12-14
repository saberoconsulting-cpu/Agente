$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$server='roberto@209.126.12.205'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')
$Host.UI.RawUI.WindowTitle='SABERO - Verificar recepcion'
$remote='/tmp/sabero-check-'+[guid]::NewGuid().ToString('N')
& ssh.exe @opts $server "umask 077 && mkdir $remote"
& scp.exe @opts check-inbound.sh "${server}:$remote/check.sh"
& ssh.exe @opts -tt $server "sudo -v && sudo -n bash $remote/check.sh" | Tee-Object -FilePath (Join-Path $PSScriptRoot 'check-inbound.log')
Read-Host 'Pulsa Enter para cerrar'
