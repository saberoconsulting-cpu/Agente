$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$server='roberto@209.126.12.205'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')
$Host.UI.RawUI.WindowTitle='SABERO - Revisar servicios de empresa'
$remote='/tmp/sabero-services-'+[guid]::NewGuid().ToString('N')
& ssh.exe @opts $server "umask 077 && mkdir $remote"
& scp.exe @opts inspect-services.sh "${server}:$remote/inspect.sh"
& ssh.exe @opts -tt $server "sudo -v && sudo -n bash $remote/inspect.sh" | Tee-Object -FilePath (Join-Path $PSScriptRoot 'inspect-services.log')
Read-Host 'Pulsa Enter para cerrar'
