@echo off
rem Sube SOLO la linea GOOGLE_PICKER_API_KEY de backend\.env.production y recrea el backend. Pide la contrasena (SCP, SSH y sudo).
setlocal
cd /d "%~dp0.."
findstr /b "GOOGLE_PICKER_API_KEY=" backend\.env.production > deploy\picker.env.tmp
scp deploy\picker.env.tmp deploy\actualizar-clave-picker.sh roberto@209.126.12.205:/tmp/
set "r=%errorlevel%"
del /q deploy\picker.env.tmp 2>nul
if not "%r%"=="0" (echo ERROR: no se pudo subir. & exit /b 1)
ssh -t roberto@209.126.12.205 "sudo bash /tmp/actualizar-clave-picker.sh; rm -f /tmp/actualizar-clave-picker.sh /tmp/picker.env.tmp"
endlocal
