$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$server='roberto@209.126.12.205'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')
$Host.UI.RawUI.WindowTitle='SABERO - Reparar servicios y guardado'
$remote='/tmp/sabero-services-release-'+[guid]::NewGuid().ToString('N')
& ssh.exe @opts $server "umask 077 && mkdir $remote"
& scp.exe @opts services-release.sh services-release.tgz "${server}:$remote/"
& ssh.exe @opts -tt $server "sudo -v && sudo -n bash $remote/services-release.sh" | Tee-Object -FilePath (Join-Path $PSScriptRoot 'services-release.log')
Read-Host 'Pulsa Enter para cerrar'
