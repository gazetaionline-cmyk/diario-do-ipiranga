@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   Jornal Interativo - Ambiente de Teste
echo ==========================================
echo.

if not exist "node_modules" (
  echo Instalando dependencias...
  call npm install
)

echo Iniciando servidor de desenvolvimento e abrindo o navegador...
echo Pressione Ctrl+C para encerrar.
echo.
call npm run dev -- --open
pause
