@echo off
chcp 65001 >nul
title CFRecRouter - diagnostico
cd /d "%~dp0"
echo Abrindo o CFRecRouter com as mensagens visiveis...
"runtime\python.exe" -I "app\cfrecrouter.py"
echo.
echo Se apareceu algum erro acima, copie e envie para analise.
pause
