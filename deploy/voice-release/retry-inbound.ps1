$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$server='roberto@209.126.12.205'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')
$Host.UI.RawUI.WindowTitle='SABERO - Recuperar mensajes entrantes'
$remote='/tmp/sabero-retry-'+[guid]::NewGuid().ToString('N')
& ssh.exe @opts $server "umask 077 && mkdir $remote"
& scp.exe @opts retry-inbound.sh "${server}:$remote/retry.sh"
& ssh.exe @opts -tt $server "sudo -v && sudo -n bash $remote/retry.sh" | Tee-Object -FilePath (Join-Path $PSScriptRoot 'retry-inbound.log')
Read-Host 'Pulsa Enter para cerrar'
