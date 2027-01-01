@echo off
chcp 65001 >nul
title Karaokê C.Maki (Modo 4G)

echo.
echo ==========================================================
echo            KARAOKÊ C.MAKI (PC) — MODO 4G / INTERNET
echo ==========================================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :NO_NODE

for /f "delims=" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Node.js detectado: %NODE_VER%

set HAS_CF=0
where cloudflared >nul 2>nul
if not errorlevel 1 set HAS_CF=1
if exist "%~dp0cloudflared.exe" set HAS_CF=1
if exist "%~dp0cloudflared-windows-amd64.exe" set HAS_CF=1
if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\cloudflared.exe" set HAS_CF=1
if exist "%ProgramFiles%\cloudflared\cloudflared.exe" set HAS_CF=1
if exist "%ProgramFiles(x86)%\cloudflared\cloudflared.exe" set HAS_CF=1

if "%HAS_CF%"=="0" (
  echo [AVISO] cloudflared nao encontrado neste PC.
  echo         O app vai abrir normalmente no Wi-Fi local.
  echo         Para liberar o QR Code 4G, instale uma vez no CMD:
  echo           winget install --id Cloudflare.cloudflared
  echo.
) else (
  echo [OK] cloudflared pronto! O QR Code da TV vai mudar para 4G sozinho.
  echo.
)

cd /d "%~dp0"
start /b "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3456"
node server.js --tunnel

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
echo   3. Feche esta janela e abra o INICIAR-4G.bat novamente
echo.
pause
exit /b 1
