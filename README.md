# Fob War

Jogo de artilharia por turnos para Android. Cada jogador tem uma base (FOB) com um canhão.
Ajuste o ângulo e a força, leve o vento em conta e destrua a base inimiga, passando por cima
da montanha, das ilhas flutuantes e das barreiras de aço.

## Como jogar

- **Mirar:** toque em qualquer lugar da tela e arraste para trás, como um estilingue.
  A direção define o ângulo e a distância define a força.
- **Atirar:** solte o dedo.
- **Vento:** a seta no topo mostra a direção e a força do vento, que muda a cada turno.
- **Terreno:** a terra é destruída pelas explosões. O aço (cinza listrado) é indestrutível.

O campo é bem mais largo que a tela: a câmera acompanha o tiro (e o avião) e volta para a base
de quem vai atirar. O minimapa no topo mostra o campo inteiro.

## Clima

O clima pode mudar durante a partida (a cada 3 turnos há chance de troca, anunciada na tela):

| Clima      | Efeito                                                                     |
| ---------- | -------------------------------------------------------------------------- |
| Limpo      | Vento constante                                                            |
| Rajadas    | O vento oscila enquanto o tiro voa; a CPU erra um pouco mais               |
| Tempestade | Vento 60% mais forte, chuva e trovões                                      |
| Neblina    | Esconde a base inimiga e o minimapa; a CPU erra bem mais                   |
- **Modos:** 1 jogador contra a CPU (Fácil, Normal, Difícil) ou 2 jogadores no mesmo celular.

## Campanha

10 fases contra a CPU, duas em cada mapa, na ordem Pradaria, Deserto, Neve, Cidade e Ilhas.
A cada fase a CPU mira melhor e a base inimiga aguenta mais (de 80 a 160 de vida); algumas fases
têm vento mais forte, e na batalha final a CPU tem munição extra. Vencer uma fase libera a próxima.

Estrelas por fase:
- ★ vencer
- ★ terminar com mais de 50% da vida
- ★ vencer em até N tiros (o número aparece no fim da fase)

O progresso fica salvo no próprio aparelho.

## Armas

Toque numa arma na barra de baixo para trocar (no computador, teclas 1 a 5). A munição é por partida.

| Arma          | Munição | O que faz                                              |
| ------------- | ------- | ------------------------------------------------------ |
| Granada       | ∞       | Tiro padrão                                            |
| Pesada        | 1       | Cratera enorme e mais dano                             |
| Fragmentação  | 2       | Divide em 5 bombinhas no ponto mais alto do voo        |
| Teleguiado    | 1       | Depois de meio segundo vira um míssil que persegue a base inimiga (pode bater em obstáculos) |
| Quicante      | 2       | Quica até 3 vezes no terreno antes de explodir         |
| Bombardeiro   | 1       | Toque para chamar o avião, que cruza o céu; toque de novo para soltar a bomba. A bomba sai com a velocidade do avião e o vento desvia a queda. Se não soltar, perde a bomba |
| Morteiros     | 1       | Três tiros em sequência, um pouco espalhados. Cada um faz menos dano, mas juntos cobrem uma área maior |
| Fumaça        | 1       | Não causa dano. Se cair perto do inimigo, atrapalha a mira dele por 2 turnos (a CPU erra bem mais; um jogador perde a linha de mira) |
| Escudo        | 1       | Toque para ativar: gasta o turno e protege a sua base, absorvendo até 50 de dano por 2 turnos do inimigo |

## Mapas

Escolha no menu (ou deixe em Aleatório). Cada mapa é gerado de novo a cada partida.

| Mapa      | Obstáculos                                                              |
| --------- | ----------------------------------------------------------------------- |
| Pradaria  | Montanha de terra, ilhas flutuantes, pilar de aço                        |
| Deserto   | Planalto de rocha, arco de pedra, pirâmide; vento mais forte             |
| Neve      | Pico alto com espinhos de gelo, blocos de gelo flutuantes, neve caindo   |
| Cidade    | Prédios de concreto, antena e passarela de aço                           |
| Ilhas     | Mar entre as bases (tiro na água não explode), rochedo e ilhotas         |

Materiais: terra/areia/neve é destruída fácil; rocha, gelo e concreto resistem (cratera menor);
aço (cinza listrado) é indestrutível.

## Rodar no navegador

```bash
npm install
npm start        # abre em http://localhost:8080
```

## Versão para computador (Windows, Linux e Mac)

A pasta `desktop/` empacota o mesmo jogo como app de computador (Electron).

Baixar pronto: a página [Releases › Fob War - última versão](https://github.com/Whookan/Fob-War/releases/tag/ultima-versao)
tem sempre os arquivos mais novos (computador e Android), com link direto e sem precisar de login.
A cada push, o GitHub Actions gera:
- **Windows**: `FobWar-1.0.0-win-x64.exe` (portátil, roda sem instalar) e `FobWar-Setup-1.0.0.exe` (instalador);
- **Linux**: `FobWar-1.0.0-linux-x86_64.AppImage` (dê permissão de execução e abra);
- **Mac**: `.dmg`. Sem assinatura da Apple: na primeira vez, clique com o botão direito no app e escolha Abrir.

Controles no computador:

| Ação                        | Mouse                          | Teclado                 |
| --------------------------- | ------------------------------ | ----------------------- |
| Mirar e definir a força     | Clique e arraste para trás     | ↑ ↓ ângulo, ← → força (Shift = ajuste fino) |
| Atirar                      | Solte o botão                  | Espaço ou Enter         |
| Trocar a arma               | Clique na arma embaixo         | 1 a 9, ou Q / E         |
| Bombardeiro / escudo        | Clique na tela                 | Espaço                  |
| Menu                        | Botão ☰                        | Esc                     |
| Tela cheia                  |                                | F11                     |

Rodar e gerar localmente:

```bash
cd desktop
npm install
npm start            # abre o jogo numa janela
npm run dist:win     # ou dist:linux / dist:mac; o resultado fica em desktop/dist
```

## Gerar o app Android

O app usa [Capacitor](https://capacitorjs.com/) para empacotar o jogo web como app Android.
Requisitos: Node.js 24+, JDK 21 e Android Studio (Android SDK).

```bash
npm install
npm run android  # sincroniza e abre o projeto no Android Studio
npm run apk      # ou gera o APK de debug direto: android/app/build/outputs/apk/debug/
```

Cada push e cada pull request também geram um APK de debug no GitHub Actions
(aba **Actions** → execução → artefato `fob-war-debug-apk`), pronto para instalar no celular.

## Sons (ElevenLabs)

Os efeitos e a trilha foram gerados no ElevenLabs (efeitos com Sound Effects v3, trilha com Music v2.5)
e ficam em `www/sounds/`. No menu dá para ligar e desligar a música e os efeitos separadamente.

| Arquivo          | Quando toca               |
| ---------------- | ------------------------- |
| `fire.mp3`       | disparo do canhão         |
| `explosion.mp3`  | explosão do projétil      |
| `hit.mp3`        | base atingida / quique    |
| `turn.mp3`       | início de cada turno      |
| `win.mp3`        | fim de partida            |
| `music.mp3`      | trilha de fundo, em loop  |
| `plane.mp3`      | motor do bombardeiro (loop) |
| `bombfall.mp3`   | assobio da bomba caindo   |

Para trocar um som, basta substituir o arquivo com o mesmo nome. Se algum faltar,
o jogo usa um som sintetizado no lugar.

## Estrutura

```
www/            jogo (HTML, CSS, JS puro, sem build)
  js/game.js    lógica, física, IA e desenho
  js/audio.js   sons
android/        projeto Android gerado pelo Capacitor
```
