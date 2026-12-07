@echo off
rem Registra el pago de Izipay que no se aplico (reparacion puntual).
setlocal
cd /d "%~dp0.."
scp deploy\reparar-pago.sh roberto@209.126.12.205:/tmp/
if errorlevel 1 exit /b 1
ssh -t roberto@209.126.12.205 "sudo bash /tmp/reparar-pago.sh; rm -f /tmp/reparar-pago.sh"
endlocal
