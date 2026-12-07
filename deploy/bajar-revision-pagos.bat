@echo off
rem Descarga el resultado de la revision de pagos que ya corrio en el servidor.
setlocal
cd /d "%~dp0.."
scp roberto@209.126.12.205:/tmp/revision-pagos.txt deploy\revision-pagos.txt
endlocal
