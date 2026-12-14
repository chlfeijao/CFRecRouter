# Decisões e aprendizados

Registro das escolhas feitas durante o desenvolvimento do CFRecRouter (13/12/2026), do porquê de cada uma e do que se aprendeu nos testes. Leia antes de mudar o motor ou a interface.

## Arquitetura

**Interface HTML + motor local em Python, não um app só HTML.**
Navegadores não acessam drivers ASIO (o Web Audio usa WASAPI no Windows) e não gravam numa pasta sem pedir autorização a cada vez. O motor Python (sounddevice com ASIO, soundfile, numpy) faz o áudio e serve a interface em `http://127.0.0.1:8765`. `localhost` conta como origem segura, então o Web MIDI do MIDI Router funciona na mesma página.

**Chrome ou Edge, como janela de aplicativo (`--app=`).**
O Web MIDI só existe nesses navegadores. O motor procura o Chrome e depois o Edge; sem nenhum dos dois, abre o navegador padrão (o MIDI não funciona nele).

**Fechar a janela encerra o motor.**
A página manda sinal de vida a cada 2 s (por um Worker, que não é freado com a aba em segundo plano) e um "tchau" (`sendBeacon`) ao fechar. O motor espera 4 s: recarregar a página ou outra janela aberta o mantém vivo. Sem sinal por 120 s, também encerra. Antes de sair, salva uma gravação em andamento. `--manter-aberto` desliga isso.

**Executável portátil = lançador em C + Python embutido.**
O PyInstaller precisa rodar no Windows e o Wine não funciona no ambiente de build usado (o `wineserver` quebra ao iniciar: `sock_init: shutdown() causes EOF`). Solução: `launcher/launcher.c`, compilado com MinGW no Linux, com ícone e propriedades de versão, que inicia `runtime\pythonw.exe -I app\cfrecrouter.py`. O `runtime` é o Python 3.12 para Windows do python-build-standalone (Astral), enxugado, com as rodas Windows do PyPI extraídas em `Lib/site-packages`. `-I` isola de qualquer Python instalado na máquina. Quem preferir um `.exe` de arquivo único pode usar `build/Gerar CFRecRouter.exe (PyInstaller).bat` no Windows.

**Sem console no executável.**
Erros vão para uma caixa de aviso do Windows e para `%LOCALAPPDATA%\CFRecRouter\cfrecrouter.log`.

## Gravação

**Formato fixo: WAV 44,1 kHz / 24-bit / estéreo, em `Músicas\Amostras`.**
A pasta "Músicas" é obtida pelo Windows (`SHGetKnownFolderPath`), então funciona mesmo redirecionada para o OneDrive.

**O arquivo é gravado em disco durante a captura, não só no STOP.**
Fica como `.wav.gravando`, com o cabeçalho WAV atualizado a cada 2 s (`SFC_UPDATE_HEADER_NOW`). Numa queda de energia perde-se no máximo ~2 s; na próxima abertura o arquivo vira `_recuperado.wav`. No STOP é renomeado (ou processado) para o `.wav` final.

**O stream ASIO fica sempre aberto.**
Isso dá medidores ao vivo antes de gravar e REC instantâneo (sem perder o começo). Gravar só liga a fila de escrita.

**O driver ASIO é aberto uma vez com todas as entradas.**
O par gravado é escolhido no callback. Abrir só o par (`channel_selectors`) e reabrir a cada troca de par travava o driver da Audient ("Driver ASIO ocupado"). Com o driver aberto inteiro, trocar de par é instantâneo e dá para medir as 12 entradas ao mesmo tempo (mapa de entradas).

**O PortAudio só carrega um driver ASIO por vez.**
Depois de usar outro driver ASIO, voltar ao da iD14 dava `Failed to load ASIO driver [ASIO error 0]`. Correção (Rev. 4.1): ao trocar de dispositivo e no "Reconectar", reiniciar o PortAudio (`sd._terminate()` / `sd._initialize()`) e lembrar o dispositivo pelo nome, porque os números mudam a cada reinício. Também se reinicia sozinho na 2ª falha seguida ao abrir.

**Entradas da Audient iD14 MkII no ASIO: 12.**
1–2 analógicas, 3–10 ADAT (mostradas como ADAT 1–2 a 7–8) e 11–12 Loopback (o áudio que o próprio PC está tocando).

## Processamento ao parar

**Um limitador não conserta um clipe.**
Se o sinal estourou no conversor (da iD14 ou do aparelho ADAT), ele já chega cortado ao software. Por isso há um detector de clipes na fonte (≥ 3 amostras seguidas em fundo de escala), que avisa para regravar com menos ganho.

**Limitador com lookahead, calculado depois da gravação.**
Ganho em blocos de 16 amostras, mínimo à frente de 5 ms, release exponencial de 80 ms e média móvel causal (garante que nenhum pico passe do limiar). Não distorce porque o ganho muda devagar. Para bateria e percussão, use −1 dB ou desligado; limiar baixo achata o ataque.

**Normalização para 0,0 / −0,3 / −1,0 dBFS.**
0,0 é o padrão pedido. Gravações acima de 30 min só são normalizadas (em blocos), sem limitador, para não estourar a memória.

**Se o processamento falhar, o take é salvo sem processar.** Nunca se perde a gravação.

## Diagnóstico de estalos (13/12/2026)

Um take com estalos leves e som "sujo", sem clipe, foi analisado:

- Saltos de uma amostra para a outra (até 20% da escala) e picos de 1–2 amostras, na maioria **no L e no R na mesma amostra**.
- **Fora da grade de buffer**: nenhum tamanho de bloco de 16 a 2048 amostras explicava as posições. Logo, não eram falhas de buffer do PC (essas perdem blocos inteiros).
- O limitador não cria saltos de uma amostra (o ganho muda gradualmente).

Conclusão: corrupção no link digital **ADAT**, tipicamente clock fora de sincronia. Correção: na iD14, *Clock Source = ADAT* e o aparelho de origem no clock interno, ambos a 44,1 kHz. O segundo take, já sincronizado, ficou inconclusivo porque o timbre tinha bordas abruptas próprias (degraus que se repetem igual em todo ciclo). **Pendente:** gravar uma nota simples e sustentada (seno/flauta, sem efeitos) pelo ADAT para confirmar.

Método útil para próximas análises: comparar cada ciclo da onda com o vizinho. Um defeito aparece num ciclo só; o timbre se repete em todos.

## Interface

**Visual de equipamento de rack** (aprovado em 13/12/2026, ver `proposta_visual_aprovada.jpg`): aço escovado grafite claro, logomarca Synth Patch Vault numa placa parafusada, displays VFD (ciano no gravador e no player, violeta no SysEx, âmbar nos perfis), medidores de LED, botões iluminados, knobs e chaves de alavanca, patchbay com tomadas DIN e cabos com volume.

**Os controles físicos comandam elementos HTML escondidos.** Knobs mudam um `<select>` escondido; chaves de alavanca são `<input type=checkbox>`; o fader de andamento é um `<input type=range>`. A lógica dos dois apps originais ficou intacta.

**Os dois códigos vivem isolados na mesma página.** O do gravador roda dentro de uma função própria (os dois usavam `$`, `S`, `render`).

**Atalhos:** Espaço = gravar/parar, P = tocar/pausar o Player, L = ouvir a gravação. O Espaço era do Player antes da junção e passou para o gravador.

**Tamanho fixo (Rev. 4.2, pedido do usuário):** nenhum painel pode mudar de altura durante o uso, exceto o patchbay do MIDI Router, que cresce com as entradas e saídas disponíveis. Textos eventuais (status, avisos, erros) ficam em linhas de altura fixa, cortados com "…", ou aparecem por cima de outra área (o erro do driver cobre o mapa de entradas). Listas têm altura fixa e rolam. Ao criar uma classe CSS nova, conferir se o nome já existe: `.low` era ao mesmo tempo o estado "sem sinal" e a área de baixo da tela, e isso quebrava a faixa de status em três linhas. Teste: medir a altura de `#rx`, `#plCard` e `#sxCard` com sinal, sem sinal, com erro e com a lista cheia.

**Fonte:** Bahnschrift (do Windows), que lembra serigrafia DIN de equipamento.

**Ícone do painel em alta resolução** (Rev. 4.1): 116 px na tela, imagem de 348 px.

## Pedidos do usuário que mudaram o rumo

- "Gravar junto" (REC sincronizado com o Player, com cauda) foi feito na Rev. 3.0 e **removido na 4.0** a pedido do usuário, por não ver sentido. Não recolocar sem pedido.
- O nome passou por "Gravador ASIO", "Gravador/Player MIDI-SysEx/MIDI Router" e ficou **CFRecRouter**.
- "Modelo SPV-3" (código de modelo da proposta) foi tirado: o nome do app cumpre esse papel.

## Testes

Feitos sem hardware: motor em `--demo` (sinal de teste com 12 entradas), portas MIDI simuladas no navegador (Playwright) e um `sounddevice` falso que imita a regra do PortAudio de um driver ASIO por vez. **Nada foi testado com a iD14 nem no Windows pelo desenvolvedor**; os primeiros testes reais são do usuário.

## Pendências

- Confirmar no hardware: troca de driver ASIO na iD14 e "Abrir pasta" vindo para a frente.
- Take de tom simples pelo ADAT para fechar o diagnóstico de estalos.
- Medir no hardware a menor pausa segura de SysEx para microQ, K3, AN1x e Ion (valores atuais são conservadores).
