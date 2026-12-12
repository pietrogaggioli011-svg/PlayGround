# PlayGround

<!-- omgithub:readme:start -->
## 🚀 Build, play, and remix with OMGithub

**Created using [OMGithub.com](https://go.ondev.store/).**

[![OMGithub](https://img.shields.io/badge/OMGithub-Open%20project-orange?style=for-the-badge)](https://go.ondev.store/pietrogaggioli011-svg/PlayGround)
[![GitHub](https://img.shields.io/badge/GitHub-Source-181717?logo=github&style=for-the-badge)](https://github.com/pietrogaggioli011-svg/PlayGround)

- 🎮 [Open the project](https://go.ondev.store/pietrogaggioli011-svg/PlayGround).
- ✨ [Remix this project](https://go.ondev.store/pietrogaggioli011-svg/PlayGround?remix=1).
- 💻 [Explore the source](https://github.com/pietrogaggioli011-svg/PlayGround).
- 🛠️ [Check build runs](https://github.com/pietrogaggioli011-svg/PlayGround/actions).
- 🐛 [Report an issue](https://github.com/pietrogaggioli011-svg/PlayGround/issues).
- 👤 [Explore the creator's projects](https://go.ondev.store/pietrogaggioli011-svg).
- 🌍 [Create with OMGithub](https://go.ondev.store/).
<!-- omgithub:readme:end -->

## Avengers: Age of Chaos (fan game non ufficiale)

Gioco d'azione 3D per browser (Three.js + Vite, audio Web Audio procedurale). Modelli, effetti e suoni sono generati dal codice: nessun asset ufficiale. Progetto amatoriale senza scopo di lucro, non affiliato ai detentori dei diritti.

### Eroi giocabili

| Eroe | Stile | Sinistro | Destro | Q | E |
|------|-------|----------|--------|---|---|
| Iron Man | volo, boost, attacchi a distanza | repulsori | raggio caricato | micro-missili | Unibeam |
| Hulk | forza bruta, super salti | combo di pugni | pugno caricato | battito d'onda | rabbia |
| Thor | martello, fulmini, volo | combo col martello | lancio/richiamo del martello | catena di fulmini | tempesta |
| Captain America | agilità, scudo | combo | lancio dello scudo (rimbalzi) | carica con lo scudo | schianto |

Comandi comuni: WASD movimento, Spazio salto (Thor: due volte per volare; Hulk: tieni premuto per il super salto), Shift scatto/schivata, R guardia (premuto al momento giusto: parata perfetta e contrattacco), Tab aggancio bersaglio, F finisher, Esc pausa. Dal menu si sceglie l'eroe con le schede o con i tasti 1–4.

### Combattimento avanzato

- **Combo aeree** (Hulk, Thor, Captain America): lancia un nemico in aria con l'ultimo colpo della combo, salta e premi il tasto sinistro. Tre colpi sospesi, l'ultimo schianta il nemico a terra con un'onda d'urto che colpisce chi è vicino.
- **Rango di stile** D → C → B → A → S: cresce variando i colpi, con parate perfette, schivate all'ultimo istante, combo aeree e finisher; cala col tempo e quando vieni colpito. Il rango moltiplica il punteggio.

### Il boss: Kragor, Signore del Vuoto

L'ultima ondata porta all'arena del boss (segui la colonna di luce e l'indicatore sullo schermo). Entrando si alza una barriera e Kragor arriva da un portale. Lo scontro ha tre fasi:

1. Attacchi corpo a corpo con la lama (parabili), schianti ad area, salti sull'eroe e onde d'energia.
2. Kragor si protegge con uno scudo e richiama servitori: sconfiggili per abbattere lo scudo e stordirlo. Aggiunge sfere del vuoto a ricerca e un raggio laser rotante.
3. Infuriato: attacchi più rapidi e pioggia di meteore (esci dai cerchi rossi).

A vita zero Kragor cade in ginocchio: avvicinati e premi F per il colpo finale.

### Sviluppo

```bash
npm install
npm run dev      # server di sviluppo
npm run build    # build in dist/
npm test         # test end-to-end in Chromium headless (screenshot in tests/screens/)
```

`node tests/smoke.mjs phase5` esegue solo gli scenari di una fase (`phase1` … `phase5`).
