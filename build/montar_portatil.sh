#!/usr/bin/env bash
# Monta a pasta portátil (CFRecRouter.exe + app + runtime) a partir do Linux, sem Windows.
# Requisitos: mingw-w64 (x86_64-w64-mingw32-gcc / windres), pip, unzip, e o Python 3.12 para Windows
# (python-build-standalone, ...-x86_64-pc-windows-msvc-install_only.tar.gz) extraído em $WINPY.
set -euo pipefail
cd "$(dirname "$0")/.."
WINPY=${WINPY:?defina WINPY com a pasta do Python para Windows extraído}
OUT=dist/CFRecRouter; rm -rf dist; mkdir -p "$OUT/app" dist/tmp
x86_64-w64-mingw32-windres launcher/res.rc -O coff -o dist/tmp/res.o
x86_64-w64-mingw32-gcc -O2 -s -municode -mwindows -static -o "$OUT/CFRecRouter.exe" launcher/launcher.c dist/tmp/res.o
cp src/cfrecrouter.py src/cfrecrouter.html CFRecRouter.ico "$OUT/app/"
cp -r "$WINPY" "$OUT/runtime"
( cd "$OUT/runtime" && rm -rf include libs tcl Scripts Lib/test Lib/idlelib Lib/tkinter Lib/turtledemo Lib/ensurepip Lib/lib2to3 Lib/site-packages/pip* DLLs/_tkinter.pyd DLLs/tcl*.dll DLLs/tk*.dll && find . -name '*.pdb' -delete )
pip download --only-binary=:all: --platform win_amd64 --python-version 3.12 --implementation cp --abi cp312 --abi none --abi abi3 numpy sounddevice soundfile -d dist/tmp/whl
for w in dist/tmp/whl/*.whl; do unzip -q -o "$w" -d "$OUT/runtime/Lib/site-packages"; done
cp "build/Diagnostico (abre com console).bat" "build/LEIA-ME.txt" "$OUT/"
rm -rf dist/tmp
( cd dist && zip -qr -9 CFRecRouter_Portatil.zip CFRecRouter )
echo "Pronto: dist/CFRecRouter_Portatil.zip"
