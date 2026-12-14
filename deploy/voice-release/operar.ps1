param([string]$Task='diagnostico')
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$server='roberto@209.126.12.205'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')
$Host.UI.RawUI.WindowTitle="SABERO AUDIO - $Task"
$dir='/tmp/sabero-audio-'+[guid]::NewGuid().ToString('N')
$dir | Set-Content "$Task-dir.txt" -Encoding ascii
'Esperando Enter' | Set-Content "$Task-estado.txt"
try {
 Read-Host 'Pulsa ENTER para iniciar. Solo ingresa la clave de roberto al ver [sudo] password'
 'Conectando' | Set-Content "$Task-estado.txt"
 & ssh.exe @opts $server "umask 077 && mkdir $dir"
 if($LASTEXITCODE){throw 'SSH error'}
 $items=@("$Task.sh")
 if($Task -eq 'corregir'){$items+='fix.tgz'}
 $lines=$items | ForEach-Object {(Get-FileHash -LiteralPath $_).Hash.ToLower()+'  '+$_}
 (($lines -join "`n")+"`n") | Set-Content "$Task.sha256" -Encoding ascii -NoNewline
 $hash=(Get-FileHash "$Task.sha256").Hash.ToLower()
 & scp.exe @opts @items "$Task.sha256" "${server}:$dir/"
 if($LASTEXITCODE){throw 'SCP error'}
 & ssh.exe @opts -tt -o ServerAliveInterval=20 $server "umask 077; set -o pipefail; cd $dir && echo '$hash  $Task.sha256' | sha256sum -c - && sha256sum -c $Task.sha256 && sudo -v && sudo -n bash $dir/$Task.sh 2>&1 | tee salida.log"
 if($LASTEXITCODE){throw "Error $LASTEXITCODE"}
 'OK' | Set-Content "$Task-estado.txt"
} catch { $_.Exception.Message | Set-Content "$Task-estado.txt"; Write-Host $_.Exception.Message; Read-Host 'Enter para cerrar' }
