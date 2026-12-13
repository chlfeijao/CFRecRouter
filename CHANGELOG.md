# Histórico de revisões

## Rev. 4.1 — 13/12/2026
- Trocar de driver ASIO e voltar para o da iD14 não dá mais "Failed to load ASIO driver": o PortAudio é reiniciado a cada troca (ele só carrega um driver ASIO por vez) e o dispositivo é lembrado pelo nome. "Reconectar" também reinicia o PortAudio.
- "Abrir pasta" abre o Explorador já com a última gravação selecionada e traz essa janela para a frente.
- Ícone do painel em alta resolução e 100% maior (116 px), com nome e linhas de texto realinhados ao lado; display do dispositivo sem cortes.

## Rev. 4.0 — 13/12/2026
- Visual de equipamento: rack de aço escovado grafite, logomarca Synth Patch Vault no chassi, displays VFD, medidores de LED, botões iluminados, knobs e chaves de alavanca, patchbay com tomadas DIN e cabos com volume.
- Nome **CFRecRouter** e ícone próprio; executável portátil (`CFRecRouter.exe` + `app` + `runtime`).
- Sem janela de console: erros em caixa de aviso e em `%LOCALAPPDATA%\CFRecRouter\cfrecrouter.log`; abre como janela de aplicativo no Chrome/Edge.
- Removidos "Gravar junto" e "cauda" do Player.

## Rev. 3.2
- Nome "Gravador/Player MIDI-SysEx/MIDI Router".

## Rev. 3.1
- Player de conferência das gravações (forma de onda, clique para pular, tecla L); pausa sozinho ao gravar.

## Rev. 3.0
- Gravador ASIO e MIDI Router numa tela só, servidos pelo motor local; fechar a página encerra o motor.

## Gravador (G1.x)
- G1.0 gravação ASIO 44,1 kHz / 24-bit em Músicas\Amostras · G1.1 indicador de sinal · G1.2 driver aberto uma vez com todas as entradas + mapa de entradas · G1.3 nomes ADAT/Loopback, limitador, normalização, detector de clipes · G1.4 player de conferência.

## MIDI Router (1.0 – 2.0)
- 1.0 roteamento por botões · 1.1 cabos estilo MIDI-OX · 2.0 Player de .mid, Envio SysEx, perfis de velocidade por destino, fila por saída, temporizador em Worker.
