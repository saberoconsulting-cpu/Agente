$ErrorActionPreference='Stop'
$server='roberto@209.126.12.205'
$opts=@('-i',"$HOME\.ssh\sabero_deploy",'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')
$Host.UI.RawUI.WindowTitle='SABERO - Diagnostico WhatsApp'
& ssh.exe @opts -tt $server 'sudo -v && sudo -n docker compose --project-directory /opt/sabero -f /opt/sabero/docker-compose.production.yml ps backend worker && sudo -n docker compose --project-directory /opt/sabero -f /opt/sabero/docker-compose.production.yml logs --since=24h --tail=500 backend worker' | Tee-Object -FilePath 'C:\Users\SAS_SABERO\AGENT-AI\deploy\voice-release\diagnose-tenant.log'
Read-Host 'Pulsa Enter para cerrar'
