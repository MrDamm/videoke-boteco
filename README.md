# Karaokê C.Maki

Karaokê da família **Camargo & Maki** para PC — **zero dependências externas (`npm install` não é necessário)**, com busca direta de karaokê no YouTube (sem chave de API), **QR Code para a galera pedir música pelo celular no Wi-Fi**, **códigos clássicos de 4 dígitos** e **placar real de 0 a 100** analisando o microfone em tempo real.

---

## Como rodar no Windows

1. Tenha o **Node.js 18+** instalado (baixe a versão LTS em [nodejs.org](https://nodejs.org)).
2. Dê dois cliques em **`INICIAR-VIDEOKE.bat`**.
3. O navegador vai abrir automaticamente a tela da TV (`http://localhost:3456`).
4. Se o **Firewall do Windows** perguntar, marque **"Redes privadas"** e clique em permitir — assim os celulares no mesmo Wi-Fi abrem o QR Code sem bloqueio.

> **Linux / macOS:** rode `chmod +x iniciar-videoke.sh && ./iniciar-videoke.sh` (ou `node server.js`).

---

## Modo 4G / Internet (sem precisar do mesmo Wi-Fi)

Quer que a galera peça música pelo **próprio 4G/5G**, sem entrar no seu Wi-Fi e sem liberar porta no Firewall?

1. **Instale o `cloudflared` (só 1 vez no PC):**
   ```cmd
   winget install --id Cloudflare.cloudflared
   ```
   *(Sem `winget`? Baixe `cloudflared-windows-amd64.exe` em [github.com/cloudflare/cloudflared/releases/latest](https://github.com/cloudflare/cloudflared/releases/latest) e coloque na pasta do app.)*
2. **Dê dois cliques em `INICIAR-4G.bat`** *(Linux/macOS: `./iniciar-4g.sh` ou `node server.js --tunnel`)*.
3. Em poucos segundos, o app abre um link temporário `https://....trycloudflare.com` e **troca o QR Code da TV automaticamente** para o modo **4G / Internet ATIVO**.
4. Também dá para ligar/desligar pelo botão **`Ativar QR Code 4G`** direto na tela da TV e usar **`Copiar Link`** para mandar no grupo do WhatsApp!

> Se o `cloudflared` não estiver instalado (ou cair a internet), o app continua funcionando normalmente pelo Wi-Fi local. Fechou a janela do terminal, o link temporário morre na hora.

---

## Como ligar com a JBL PartyBox Encore Essential 2 + Receptor A'GOLD

Esse é o setup com **zero atraso (latência)** na voz:

1. **Cabo Y (1 P10 Fêmea Mono → 2 P10 Macho Mono)** + adaptador **P10 Fêmea → P2 Macho** (verifique se não já veio um na caixinha do A'GOLD).
2. Conecte o **receptor A'GOLD** na entrada P10 fêmea do cabo Y:
   - **Ponta 1 (P10 Macho):** direto na entrada **MIC** da **JBL PartyBox Encore Essential 2** (voz ao vivo, zero atraso, com eco da JBL).
   - **Ponta 2 (P10 + adaptador P2):** na entrada **azul (Line-In)** do PC — ou na **rosa (Mic)** deixando o volume de entrada do Windows em **~30–40%** para não estourar.
3. **Importante no Windows:** deixe **"Escutar o dispositivo" DESLIGADO** nas configurações de gravação do microfone. O app também **nunca** devolve o som do microfone nas caixas: ele só escuta em silêncio para dar a nota de 0 a 100.
4. **Som do YouTube (PC → JBL):** pode usar Bluetooth ou um cabo **P2–P2** na entrada **AUX IN** da JBL (por cabo a letra fica perfeitamente cravada com o áudio).
5. **Dica anti-chiado:** se a JBL estiver fora da tomada (na bateria), evita ruído de aterramento entre caixa e PC.

No app, clique em **Microfone → Cabo Y / Direto → Conectar Microfone → Calibrar Silêncio (2,5s)**.

> Quer testar antes de comprar o cabo Y? Use o modo **Ambiente / Caixa** com o microfone do próprio notebook/headset, ou clique em **Testar Tela de Nota** para ver a roleta e os efeitos sonoros.

---

## Dois modos de pontuação

Ao abrir o app, você escolhe o clima da festa (e pode trocar quando quiser pelo botão **Modo** na barra superior):

- **Boteco Zoeira *(padrão)*:** nota leve e aleatória estilo videokê de bar (com notas altas surpresa a cada poucas músicas!), frases divertidas e **sem** medidor de voz (`CANTANDO`), `cents` ou boletim técnico na tela principal — foco total na música e na diversão.
- **Competitivo:** placar técnico sincero de **0 a 100**, com o medidor de voz ao vivo e as 4 barras detalhadas abaixo (Presença Vocal, Afinação, Estabilidade & Melodia e Fraseado & Dinâmica).
- **Temporizador no canto do vídeo:** nos dois modos, um contador discreto mostra quanto tempo falta para a música acabar (`FALTA`, tempo decorrido/total e barra de progresso).

## Como funciona a nota (Competitivo: 0 a 100)

O motor de áudio (`public/audio-scorer.js`) usa detecção de frequência fundamental **YIN** em tempo real (faixa vocal de 75 Hz a 1050 Hz) e combina 4 critérios:

- **Presença Vocal (0–30 pts):** quanto da música realmente teve voz cantada (quem larga o microfone na mesa vai perto de 0).
- **Afinação (0–35 pts):** quão perto cada nota cantada está do centro de uma nota musical real (Dó, Dó#, Ré...), com penalidade para gritos/ruído sem tom.
- **Estabilidade & Melodia (0–25 pts):** sustentar notas com firmeza + usar notas variadas (trava anti-trapaça para quem faz *"aaaaah"* numa nota só a música inteira!).
- **Fraseado & Dinâmica (0–10 pts):** alternância natural entre frases cantadas e pausas para respirar, sem estourar o microfone (*clipping*).

### Faixas de reação do boteco (Competitivo)
- **0–25:** Silêncio Constrangedor *(trombone triste + grilos)*
- **26–49:** Valeu a Coragem *(ba-dum-tss!)*
- **50–74:** Rei do Churrasco *(aplausos)*
- **75–89:** Show de Boteco *(fanfarra + confete)*
- **90–100:** Lenda do C.Maki *(fanfarra completa + chuva de confete!)*

---

## Atalhos de teclado na Tela da TV

- `Espaço`: Pausar / Retomar o vídeo
- `F`: Entrar / Sair do **Modo Cinema** (vídeo 100% em tela cheia)
- `E`: **Encerrar e Dar Nota** na música atual
- `N`: Pular para a próxima da fila
- `Esc`: Fechar janelas/overlays

---

## Códigos Clássicos pré-carregados

| Código | Música | Artista |
| :--- | :--- | :--- |
| `0101` | Evidências | Chitãozinho & Xororó |
| `0102` | Boate Azul | Bruno & Marrone |
| `0103` | Garçom | Reginaldo Rossi |
| `0104` | Cheia de Manias | Raça Negra |
| `0105` | Dormi na Praça | Bruno & Marrone |
| `0106` | Anna Júlia | Los Hermanos |
| `0107` | Tempo Perdido | Legião Urbana |
| `0108` | Sinônimos | Chitãozinho & Xororó |
| `0109` | Fio de Cabelo | Chitãozinho & Xororó |
| `0110` | Mulher de Fases | Raimundos |
| `0111` | Medo Bobo | Maiara & Maraisa |
| `0112` | Deixa Acontecer | Grupo Revelação |

Você pode cadastrar seus próprios códigos de 4 dígitos direto pelo celular na aba **Clássicos** em `/controle`.

---

## Testes automatizados do algoritmo de nota

```bash
npm test
```

Roda 13 cenários automatizados (7 cenários sintéticos do modo Competitivo — silêncio, ruído/grito, nota única repetida, cantar só 2s, desafinado, amador e afinado — mais 6 cenários do modo Boteco Zoeira, incluindo aleatoriedade, nota alta surpresa periódica e silêncio com microfone ligado).

## Observação sobre YouTube

Alguns canais do YouTube desabilitam a reprodução incorporada fora do site. Quando isso acontece, o app exibe automaticamente o botão **"Tentar outra versão karaokê"**, buscando e tocando outra versão na hora.
