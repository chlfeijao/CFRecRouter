@echo off
chcp 65001 >nul
title Gerar CFRecRouter.exe
cd /d "%~dp0"
echo.
echo  ==========================================================
echo   CFRecRouter Rev. 4.0 - gerador do executavel portatil
echo  ==========================================================
echo.

set "PY=python"
where py >nul 2>nul && set "PY=py"
%PY% --version >nul 2>nul || (
  echo  Python nao encontrado. Instale em https://www.python.org/downloads/
  echo  e marque "Add python.exe to PATH" na instalacao.
  pause
  exit /b 1
)

echo  [1/3] Instalando os componentes (so demora na primeira vez)...
%PY% -m pip install --user --upgrade pyinstaller sounddevice soundfile numpy || goto erro

echo.
echo  [2/3] Montando o CFRecRouter.exe (1 a 3 minutos)...
set "WK=%TEMP%\cfrecrouter_build"
%PY% -m PyInstaller --noconfirm --clean --onefile --windowed ^
  --name CFRecRouter --icon "..\CFRecRouter.ico" --version-file "versao.txt" ^
  --add-data "..\src\cfrecrouter.html;." --add-data "..\CFRecRouter.ico;." ^
  --collect-all sounddevice --collect-all _sounddevice_data ^
  --collect-all soundfile --collect-all _soundfile_data ^
  --workpath "%WK%\work" --distpath "%WK%\dist" --specpath "%WK%" ^
  "..\src\cfrecrouter.py" || goto erro

echo.
echo  [3/3] Copiando para esta pasta...
copy /y "%WK%\dist\CFRecRouter.exe" "..\CFRecRouter.exe" >nul || goto erro
rmdir /s /q "%WK%" 2>nul

echo.
echo  PRONTO: CFRecRouter.exe criado nesta pasta.
echo  Ele e portatil: pode copiar so o .exe para qualquer pasta ou PC com Windows.
echo.
pause
exit /b 0

:erro
echo.
echo  *** Algo deu errado. Copie as mensagens acima e envie para analise. ***
pause
exit /b 1
