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
- **Modos:** 1 jogador contra a CPU (Fácil, Normal, Difícil) ou 2 jogadores no mesmo celular.

## Rodar no navegador

```bash
npm install
npm start        # abre em http://localhost:8080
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

Os sons atuais são sintetizados no próprio jogo. Para trocar por sons próprios
(por exemplo, gerados no ElevenLabs), coloque arquivos MP3 em `www/sounds/` com estes nomes:

| Arquivo          | Quando toca               |
| ---------------- | ------------------------- |
| `fire.mp3`       | disparo do canhão         |
| `explosion.mp3`  | explosão do projétil      |
| `hit.mp3`        | base atingida             |
| `turn.mp3`       | início de cada turno      |
| `win.mp3`        | fim de partida            |

Se o arquivo existir, ele é usado no lugar do som sintetizado.

## Estrutura

```
www/            jogo (HTML, CSS, JS puro, sem build)
  js/game.js    lógica, física, IA e desenho
  js/audio.js   sons
android/        projeto Android gerado pelo Capacitor
```
