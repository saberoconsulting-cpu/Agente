@echo off
rem Revision de solo lectura del VPS: disco, RAM, Docker, copias viejas y bases huerfanas. No cambia nada.
rem El resultado se guarda en el servidor y se descarga completo a deploy\revision-servidor.txt.
setlocal
cd /d "%~dp0.."
scp deploy\revisar-servidor.sh roberto@209.126.12.205:/tmp/
if errorlevel 1 exit /b 1
ssh -t roberto@209.126.12.205 "sudo bash /tmp/revisar-servidor.sh > /tmp/revision-servidor.txt 2>&1; rm -f /tmp/revisar-servidor.sh; tail -3 /tmp/revision-servidor.txt"
scp roberto@209.126.12.205:/tmp/revision-servidor.txt deploy\revision-servidor.txt
endlocal
