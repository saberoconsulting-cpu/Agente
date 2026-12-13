@echo off
scp deploy\diagnostico-imagenes.sh roberto@209.126.12.205:/tmp/
ssh -t roberto@209.126.12.205 "sudo bash /tmp/diagnostico-imagenes.sh"
pause
