$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$server='roberto@209.126.12.205'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes')
$Host.UI.RawUI.WindowTitle='SABERO AUDIO - Publicacion con sudo'
$dir=(Get-Content remoto.txt -Raw).Trim()
if ($dir -notmatch '^/tmp/sabero-audio-[0-9a-f]{32}$') {throw 'Ruta no valida'}
Read-Host 'Pulsa ENTER cuando tengas la clave lista. Espera el aviso de password para escribirla'
'En curso' | Set-Content resultado.txt
try {
 Write-Host 'SABERO AUDIO - publicar. Ingresa la clave de sudo para roberto solo en esta ventana.'
 $files=@('audio.tgz','base.sha256','nuevos.txt','release.sh','planes.sql')
 $lines=$files | ForEach-Object { (Get-FileHash -Algorithm SHA256 -LiteralPath $_).Hash.ToLower()+'  '+$_ }
 (($lines -join "`n")+"`n") | Set-Content manifest.sha256 -Encoding ascii -NoNewline
 $hash=(Get-FileHash -Algorithm SHA256 -LiteralPath 'manifest.sha256').Hash.ToLower()
 & scp.exe @opts -o StrictHostKeyChecking=yes -o ConnectTimeout=12 @files manifest.sha256 "${server}:$dir/"
 if ($LASTEXITCODE) {throw 'No se pudo transferir el paquete'}
 'Subido' | Set-Content resultado.txt
 & ssh.exe @opts -tt -o StrictHostKeyChecking=yes -o ServerAliveInterval=20 -o ConnectTimeout=12 $server "set -o pipefail; umask 077; cd $dir && echo '$hash  manifest.sha256' | sha256sum -c - && sha256sum -c manifest.sha256 && sudo -v && sudo -n bash $dir/release.sh 2>&1 | tee $dir/progreso.log"
 if ($LASTEXITCODE) {throw "Error de publicacion SSH ($LASTEXITCODE). Revisa las ultimas lineas."}
 'Publicado' | Set-Content resultado.txt
 & curl.exe -fsS --max-time 12 https://agente.saberoconsulting.com/api/v1/health/ready
 if ($LASTEXITCODE) {throw 'Publicado. Fallo la comprobacion externa.'}
 'OK' | Set-Content resultado.txt
 Write-Host 'Publicacion completada.'
} catch { $_.Exception.Message | Set-Content resultado.txt; Write-Host $_.Exception.Message; Read-Host 'Pulsa Enter para cerrar' }
