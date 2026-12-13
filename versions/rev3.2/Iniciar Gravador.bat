@echo off
chcp 65001 >nul
title Gravador / Player MIDI-SysEx / MIDI Router
cd /d "%~dp0"

set "PY=python"
where py >nul 2>nul && set "PY=py"
%PY% --version >nul 2>nul || (
  echo Python nao encontrado. Instale em https://www.python.org/downloads/
  echo Marque a opcao "Add python.exe to PATH" na instalacao.
  pause
  exit /b 1
)

%PY% -c "import sounddevice, soundfile, numpy" >nul 2>nul || (
  echo Instalando dependencias - so na primeira vez...
  %PY% -m pip install --user --upgrade sounddevice soundfile numpy
)

%PY% gravador_asio.py
if errorlevel 1 pause
