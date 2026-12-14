$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$server='roberto@209.126.12.205'
$dir='/tmp/sabero-audio-'+[guid]::NewGuid().ToString('N')
$files=(Get-Content files.txt) -join ' '
if ($files -notmatch '^[a-zA-Z0-9 ./_-]+$') {throw 'Lista no valida'}
$Host.UI.RawUI.WindowTitle='SABERO AUDIO - sudo roberto'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes')
'Esperando Enter' | Set-Content lectura.txt
Read-Host 'Cuando tengas la clave lista pulsa ENTER. Espera el aviso de password antes de escribirla'
'En curso' | Set-Content lectura.txt
try {
 Write-Host 'SABERO AUDIO - revision previa sin cambios. Solo escribe la clave de roberto al ver [sudo] password for roberto:'
 & ssh.exe @opts -E ssh-deploy.log -tt -o StrictHostKeyChecking=yes -o ConnectTimeout=12 $server "umask 077 && mkdir $dir && sudo -v && (df -h /opt; free -m; nproc; sudo docker ps --format '{{.Names}} {{.Status}}'; sudo docker compose version) > $dir/estado.txt && sudo tar -C /opt/sabero -czf - $files docker-compose.production.yml platform/compose.yml > $dir/base.tgz"
 if ($LASTEXITCODE) {Get-Content ssh-deploy.log -Tail 3 -ErrorAction SilentlyContinue; throw "No se pudo verificar el servidor por SSH ($LASTEXITCODE)"}
 & scp.exe @opts -o StrictHostKeyChecking=yes "${server}:$dir/base.tgz" "${server}:$dir/estado.txt" .
 if ($LASTEXITCODE) {throw 'No se pudo descargar el codigo'}
 $dir | Set-Content remoto.txt -Encoding ascii
 'OK' | Set-Content lectura.txt
 Write-Host 'Revision lista.'
} catch { $_.Exception.Message | Set-Content lectura.txt; Write-Host $_.Exception.Message; Read-Host 'Pulsa Enter para cerrar' }
