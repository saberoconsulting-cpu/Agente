@echo off
rem Revision de solo lectura de los pagos de Izipay registrados en produccion. No cambia nada.
setlocal
cd /d "%~dp0.."
scp deploy\revisar-pagos.sh roberto@209.126.12.205:/tmp/
if errorlevel 1 exit /b 1
ssh -t roberto@209.126.12.205 "sudo bash /tmp/revisar-pagos.sh > /tmp/revision-pagos.txt 2>&1; rm -f /tmp/revisar-pagos.sh; tail -2 /tmp/revision-pagos.txt"
scp roberto@209.126.12.205:/tmp/revision-pagos.txt deploy\revision-pagos.txt
endlocal
