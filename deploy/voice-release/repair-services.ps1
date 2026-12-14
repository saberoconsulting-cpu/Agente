$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$server='roberto@209.126.12.205'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')
$Host.UI.RawUI.WindowTitle='SABERO - Limpiar servicios duplicados'
$remote='/tmp/sabero-repair-services-'+[guid]::NewGuid().ToString('N')
& ssh.exe @opts $server "umask 077 && mkdir $remote"
& scp.exe @opts repair-services.sh "${server}:$remote/repair.sh"
& ssh.exe @opts -tt $server "sudo -v && sudo -n bash $remote/repair.sh" | Tee-Object -FilePath (Join-Path $PSScriptRoot 'repair-services.log')
Read-Host 'Pulsa Enter para cerrar'
