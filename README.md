# CFRecRouter

**Gravador ASIO · Player MIDI-SysEx · MIDI Router** — por **Synth Patch Vault**

![CFRecRouter](docs/tela.jpg)

App para Windows que junta, numa tela com cara de equipamento de rack:

- **Gravador ASIO** — grava em ASIO (feito para a Audient iD14), estéreo, 44,1 kHz / 24-bit, direto em `Músicas\Amostras`. O arquivo é finalizado ao parar. Medidores de LED, seletor de entradas (Analógica, ADAT 1–2 a 7–8, Loopback) com indicação de sinal, limitador com lookahead, normalização, detector de clipes na fonte e player de conferência com forma de onda.
- **Player MIDI** — toca arquivos `.mid` (formatos 0/1, RMI), com andamento de 25% a 200%, repetição e SysEx do arquivo.
- **Envio SysEx** — envia `.syx` (ou o SysEx de um `.mid`) com perfis de velocidade por aparelho (Roland D-50, JV/XP, Waldorf microQ, Kawai K3, Yamaha AN1x, Alesis Ion).
- **MIDI Router** — patchbay com cabos entre fontes e destinos, com canal, transposição e bloqueios por cabo.

## Usar

Baixe o **CFRecRouter_Portatil.zip** na página de [Releases](../../releases), descompacte e dê dois cliques em `CFRecRouter.exe`. Não precisa instalar nada. Abre numa janela própria do Chrome ou do Edge (necessários para o Web MIDI).

| Atalho | Ação |
|---|---|
| Espaço | gravar / parar |
| P | tocar / pausar o Player |
| L | ouvir a última gravação |

Registro de erros: `%LOCALAPPDATA%\CFRecRouter\cfrecrouter.log`.

## Como funciona

- `src/cfrecrouter.py` — motor local em Python (sounddevice com ASIO, soundfile, numpy). Serve a interface em `http://127.0.0.1:8765` e encerra sozinho quando a janela fecha (salvando uma gravação em andamento).
- `src/cfrecrouter.html` — a interface inteira num arquivo (gerado por `tools/build.py`).
- `launcher/` — código do `CFRecRouter.exe` (C, compilado com MinGW): inicia `runtime\pythonw.exe -I app\cfrecrouter.py`.

## Montar

- **Pasta portátil, a partir do Linux:** `WINPY=/caminho/python-windows build/montar_portatil.sh` (usa MinGW e o Python 3.12 para Windows do python-build-standalone).
- **Executável único, no Windows:** `build/Gerar CFRecRouter.exe (PyInstaller).bat`.
- **Rodar direto em Python:** `Iniciar sem exe (Python).bat` ou `python src/cfrecrouter.py` (`--demo` gera um sinal de teste sem placa).
- **Editar a interface:** altere `tools/template.html`, `tools/router.js` ou `tools/grav.js` e rode `python tools/build.py`.

## Arquivos de imagem

| Arquivo | O que é |
|---|---|
| `CFRecRouter.ico` | ícone do app (janela e executável) |
| `assets/originais/` | logomarca Synth Patch Vault, ícone em alta resolução e .ico originais |
| `assets/logo_placa_recorte.png` | recorte da logomarca usado na placa do chassi |
| `tools/logo.jpg`, `tools/icon_painel.jpg`, `tools/fav.png` | versões embutidas na interface |
| `docs/tela.jpg`, `docs/cabecalho.jpg` | capturas da Rev. 4.1 |
| `docs/proposta_visual_aprovada.jpg`, `docs/proposta_visual.html` | proposta visual aprovada (13/12/2026) |

## Histórico

Veja [CHANGELOG.md](CHANGELOG.md).
