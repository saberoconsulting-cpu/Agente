@echo off
rem Sube el paquete y despliega en el VPS en un solo paso. Pide la contrasena de roberto (y la de sudo).
rem No reintenta si SSH se cierra: el despliegue remoto podria seguir activo.
setlocal EnableDelayedExpansion
set "verifyKnowledge=0"
if "%SABERO_VERIFY_KNOWLEDGE_DELETION%"=="1" set "verifyKnowledge=1"
cd /d "%~dp0.."

if not exist deploy\agente-plataforma.tar.gz (
  echo No existe deploy\agente-plataforma.tar.gz. Generalo primero con: bash deploy/package-deploy.sh
  exit /b 1
)

echo.
echo === 1/2 Subiendo paquete y script al servidor ===
rem No transferir credenciales R2 locales; el despliegue conserva las del servidor.
type nul > deploy\r2.env.tmp
scp deploy\agente-plataforma.tar.gz deploy\agente-plataforma.tar.gz.sha256 deploy\deploy-production.sh deploy\r2.env.tmp roberto@209.126.12.205:/tmp/
set "scpResult=!errorlevel!"
del /q deploy\r2.env.tmp 2>nul
if not "!scpResult!"=="0" (
  echo ERROR: no se pudo subir. Revisa la contrasena e intenta de nuevo.
  exit /b 1
)

echo.
echo === 2/2 Desplegando ===
ssh -t roberto@209.126.12.205 "sudo docker ps -aq --filter name=provisioner-run | xargs -r sudo docker rm -f; sudo SKIP_ATTACH=1 VERIFY_KNOWLEDGE_DELETION=%verifyKnowledge% bash /tmp/deploy-production.sh"
if errorlevel 255 (
  echo.
  echo La conexion se cerro. No repitas el despliegue hasta comprobar si sigue activo en el servidor.
  exit /b 255
)
if errorlevel 1 (
  echo ERROR: el despliegue fallo. El sitio puede seguir mostrando la version anterior.
  exit /b 1
)

echo.
echo === Comprobando salud ===
curl -fsS https://agente.saberoconsulting.com/api/v1/health
if errorlevel 1 exit /b 1
echo.
echo === Verificando retorno de TikTok ===
curl -fsS -o NUL "https://agente.saberoconsulting.com/tiktok/complete?status=error"
if errorlevel 1 (
  echo ERROR: la pagina de retorno de TikTok no esta publicada.
  exit /b 1
)
echo.
echo === Verificando que la correccion de Google esta publicada ===
curl -fsSI https://agente.saberoconsulting.com | findstr /i /c:"Cross-Origin-Opener-Policy: same-origin-allow-popups"
if errorlevel 1 (
  echo ERROR: el sitio no devuelve la cabecera de la correccion. Ejecuta deploy\diagnostico-picker.bat.
  exit /b 1
)
echo.
endlocal
