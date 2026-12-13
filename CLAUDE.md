# Como trabalhar neste projeto

CFRecRouter — Gravador ASIO + Player MIDI-SysEx + MIDI Router, da Synth Patch Vault. Responda em português.

## Regras do dono do projeto
- A cada alteração no programa: **mudar a revisão** (número de versão) e entregar um **relatório de ajustes e consertos**.
- Onde a revisão aparece: `tools/template.html` (comentário do topo, cabeçalho `m2` e rodapé), `src/cfrecrouter.py` (docstring e linha impressa no início), `launcher/res.rc`, `build/versao.txt`, `build/LEIA-ME.txt`, `CHANGELOG.md`.
- "Gravar junto" e "cauda" foram removidos a pedido; não recolocar sem pedido.
- Antes de mudar o motor ou a interface, leia `docs/DECISOES.md`.

## Onde fica cada coisa
- `src/cfrecrouter.py` — motor (ASIO, gravação, processamento, servidor local, abrir pasta).
- `src/cfrecrouter.html` — **gerado**: não edite à mão. Edite `tools/template.html` (marcação e estilo), `tools/router.js` (MIDI Router), `tools/grav.js` (gravador) e os ajustes em `tools/build.py`, depois rode `python tools/build.py`.
- `launcher/` — código do `CFRecRouter.exe`.
- `build/montar_portatil.sh` — monta `dist/CFRecRouter_Portatil.zip` no Linux (MinGW + Python 3.12 para Windows do python-build-standalone em `$WINPY`).

## Testar sem hardware
- `python src/cfrecrouter.py --demo --no-browser --manter-aberto` e abrir `http://127.0.0.1:8765/`.
- O modo demo simula uma placa de 12 entradas com sinal nos pares 3–4 e 7–8.
- Para o MIDI Router, simular portas sobrescrevendo `navigator.requestMIDIAccess` no navegador de teste.

## Lançamentos
- Tag `vX.Y` com o `CFRecRouter_Portatil.zip` (somente Windows) como arquivo do lançamento.
