@echo off
chcp 65001 >nul
title CFRecRouter (modo Python)
cd /d "%~dp0"
set "PY=python"
where py >nul 2>nul && set "PY=py"
%PY% -c "import sounddevice, soundfile, numpy" >nul 2>nul || %PY% -m pip install --user --upgrade sounddevice soundfile numpy
%PY% "src\cfrecrouter.py"
if errorlevel 1 pause
