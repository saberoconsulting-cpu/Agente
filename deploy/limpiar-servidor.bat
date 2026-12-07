@echo off
rem Limpieza puntual del VPS: cache de Docker, copias viejas de .env en /tmp y diario del sistema. No toca datos ni contenedores.
setlocal
cd /d "%~dp0.."
scp deploy\limpiar-servidor.sh roberto@209.126.12.205:/tmp/
if errorlevel 1 exit /b 1
ssh -t roberto@209.126.12.205 "sudo bash /tmp/limpiar-servidor.sh > /tmp/limpieza-servidor.txt 2>&1; rm -f /tmp/limpiar-servidor.sh; tail -14 /tmp/limpieza-servidor.txt"
endlocal
