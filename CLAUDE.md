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
- Numa sessão na nuvem, o proxy do GitHub só aceita `git push` de branch e chamadas REST com JSON: não cria repositório, não envia tag, não cria nem edita lançamento, não envia binário.
- Caminho que funcionou (v4.1): navegador integrado do app do Claude, logado na conta do dono (o login fica salvo).
  1. Criar/editar o lançamento pela página do GitHub (`/releases/new?tag=vX.Y&target=main&title=...&body=...` já preenche).
  2. Para anexar o zip: enviar o arquivo num branch temporário (`git push origin release-assets`), e na página de edição, com JavaScript, baixar de `raw.githubusercontent.com/.../release-assets/CFRecRouter_Portatil.zip`, pôr num `DataTransfer` e atribuir ao `input#releases-upload` (disparar `change`); depois clicar em "Update release".
  3. Conferir por `gh api repos/chlfeijao/CFRecRouter/releases/tags/vX.Y` e pelo SHA-256 do download público.
  4. Apagar o branch temporário em `/branches/all` (só o botão da linha `release-assets`).
- O controle de tela não alcança a janela de escolher arquivo do app do Claude, e não digita em terminais.
