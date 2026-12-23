@echo off
chcp 65001 >nul
title Videokê de Boteco

echo.
echo ==========================================================
echo                VIDEOKÊ DE BOTECO (PC)
echo ==========================================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :NO_NODE

for /f "delims=" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Node.js detectado: %NODE_VER%
echo [DICA] Se o Firewall do Windows perguntar, permita em "Redes Privadas"
echo        para que os celulares no Wi-Fi consigam abrir o QR Code.
echo.

cd /d "%~dp0"
start /b "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3456"
node server.js

echo.
echo Servidor encerrado.
pause
exit /b 0

:NO_NODE
echo [ERRO] O Node.js nao foi encontrado neste computador.
echo.
echo Para instalar em 1 minuto:
echo   1. Acesse https://nodejs.org
echo   2. Baixe e instale a versao LTS recomendada
echo   3. Feche esta janela e abra o INICIAR-VIDEOKE.bat novamente
echo.
pause
exit /b 1
