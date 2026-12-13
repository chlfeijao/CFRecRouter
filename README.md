<p align="center"><img src="assets/originais/CFRecRouter_icone_alta_resolucao.png" width="140" alt="CFRecRouter"></p>

<h1 align="center">CFRecRouter</h1>
<p align="center"><b>Gravador ASIO · Player MIDI-SysEx · MIDI Router</b><br>por <b>Synth Patch Vault</b> · Windows</p>

<p align="center"><img src="docs/tela.jpg" alt="Painel do CFRecRouter" width="100%"></p>

O **CFRecRouter** junta numa tela só, com cara de equipamento de rack, as ferramentas para gravar amostras de sintetizadores e conversar com eles por MIDI. Feito para quem grava timbres de teclados e módulos (para bancos de samples, MPC etc.) usando uma interface de áudio ASIO, como a Audient iD14.

## O que ele faz

### Gravador ASIO
- Grava direto pelo driver **ASIO** da interface de áudio, em **WAV 44,1 kHz / 24-bit estéreo**.
- Salva sozinho em **Músicas\Amostras** ao apertar STOP, com data e hora no nome.
- Grava em disco durante a captura: se faltar luz, perde no máximo uns 2 segundos.
- **Medidores de LED** com pico e indicador de CLIP, e uma faixa que diz em palavras se o sinal está chegando, fraco, ok ou estourando.
- **Mapa de entradas**: mostra ao mesmo tempo quais entradas têm sinal (analógicas, ADAT 1–8 e Loopback na iD14) e troca de par com um clique.
- Ao parar: **limitador** com lookahead (sem distorção), **normalização** para 0 / −0,3 / −1 dBFS e **detector de clipes na fonte**, que avisa quando o áudio já chegou cortado.
- **Conferência**: player com forma de onda da última gravação (clique para pular), lista das últimas gravações e botão para abrir a pasta.

### Player MIDI
- Toca arquivos **.mid** (formatos 0 e 1, .rmi) nos aparelhos ligados por cabo no patchbay.
- Andamento de 25% a 200% num fader, repetição, e retomada correta de programa, controles e pitch bend ao pular.
- Pode enviar o SysEx do próprio arquivo e esperar cada aparelho terminar de receber (necessário para atualizações de firmware distribuídas em .mid).

### Envio SysEx
- Envia arquivos **.syx** (ou só o SysEx de um .mid), com barra de progresso, estimativa de tempo e reconhecimento do fabricante.
- **Perfis de velocidade por aparelho**, para teclados antigos receberem sem erro: Roland D-50 / D-550, Roland JV / XP, Waldorf microQ, Kawai K3 / K3M, Yamaha AN1x, Alesis Ion e genérico.

### MIDI Router
- **Patchbay** com tomadas DIN: arraste um cabo de uma fonte (teclado controlador, Player, Envio SysEx) até um ou mais aparelhos.
- Por cabo: canal de saída, transposição e bloqueio de Clock, SysEx, Aftertouch, Program Change ou Pitch Bend.
- Botão **PÂNICO** (All Notes Off em todas as saídas) e monitor da última mensagem MIDI.

## Baixar e usar

1. Baixe o **CFRecRouter_Portatil.zip** em [Releases](../../releases/latest) (somente Windows 10/11, 64 bits).
2. Descompacte e dê dois cliques em **CFRecRouter.exe**. Não precisa instalar nada, nem Python.
3. Abre numa janela própria do **Google Chrome** ou do **Microsoft Edge** (necessários para o MIDI). Fechar essa janela encerra o programa.

O `.exe` não tem assinatura digital: na primeira vez o Windows pode avisar "editor desconhecido". Clique em **Mais informações → Executar assim mesmo**.

| Atalho | Ação |
|---|---|
| **Espaço** | gravar / parar |
| **P** | tocar / pausar o Player MIDI |
| **L** | ouvir a última gravação |
| Knobs | arrastar para cima/baixo, roda do mouse ou clique nos lados |

Problemas? Rode `Diagnostico (abre com console).bat` da pasta do programa. O registro de erros fica em `%LOCALAPPDATA%\CFRecRouter\cfrecrouter.log`.

## Requisitos
- Windows 10 ou 11, 64 bits.
- Interface de áudio com driver **ASIO** (desenvolvido e ajustado para a Audient iD14 MkII).
- Google Chrome ou Microsoft Edge.
- Para o MIDI: aparelhos ligados por interface MIDI USB ou teclado controlador USB.

## Para desenvolvedores

| Pasta | Conteúdo |
|---|---|
| `src/` | motor em Python (`cfrecrouter.py`) e interface (`cfrecrouter.html`, gerada) |
| `tools/` | fontes da interface e o gerador `build.py` |
| `launcher/` | código em C do `CFRecRouter.exe` |
| `build/` | montagem da pasta portátil (Linux) e do `.exe` de arquivo único com PyInstaller (Windows) |
| `docs/` | [decisões e aprendizados](docs/DECISOES.md), proposta visual aprovada e capturas de tela |
| `assets/` | logomarca, ícone em alta resolução e `.ico` originais |
| `versions/` | versões anteriores |

Rodar direto do código: `python src/cfrecrouter.py` (precisa de `pip install sounddevice soundfile numpy`). Sem interface de áudio: `python src/cfrecrouter.py --demo`.

Histórico de versões: [CHANGELOG.md](CHANGELOG.md).

---

© Synth Patch Vault. Desenvolvido com o Claude, da Anthropic.
