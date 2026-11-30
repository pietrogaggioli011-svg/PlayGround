# PlayGround

## 🦾 IRON PROTOCOL

Action game 3D di volo e combattimento in armatura tecnologica, ambientato nella città procedurale di **Nova Meridian**.
Funziona nel browser (WebGL2) senza installazioni né build: tutto il motore è in `src/`, Three.js è incluso in `vendor/`.

### Avvio rapido (file unico)

Apri `dist/iron-protocol.html` con un doppio clic: contiene tutto il gioco in un solo file e non serve nessun server.
Per rigenerarlo dopo aver modificato il codice:

```bash
npm install --no-save esbuild
node tools/build-standalone.mjs
```

### Avvio per lo sviluppo

Con i sorgenti in `src/` serve un server HTTP statico (i moduli ES non si caricano da `file://`):

```bash
python3 -m http.server 8000
```

Poi apri `http://localhost:8000` in Chrome, Edge o Firefox.

### Comandi

| Tastiera / mouse | Controller | Azione |
|---|---|---|
| Mouse | Stick destro | Orientamento e mira |
| W / S | Stick sinistro | Avanti / indietro (S ad alta velocità frena) |
| A / D | Stick sinistro | Laterale |
| Spazio | A | Decollo verticale / sali |
| Ctrl / C | B | Scendi |
| Shift | LB / L3 | Boost (scalda i propulsori); a terra: corsa |
| W A S D a terra | Stick sinistro | Camminata (con Shift: corsa) |
| X | RB | Frenata aerea |
| Q / E | X (+ stick) | Schivata a tonneau (breve invulnerabilità) |
| Click sinistro | RT | Repulsori |
| Click destro (tieni e rilascia) | LT | Aggancio multiplo e lancio micro-missili |
| F | Y | Uniraggio |
| V | R3 | Distanza camera |
| Esc / P | Start | Pausa |

### Contenuti

- **PLAY**: 5 missioni (tutorial di volo con anelli olografici, difesa del relè a ondate, inseguimento aereo, soccorso sui tetti in fiamme, boss TITAN in tre fasi).
- **FREE ROAM**: esplorazione libera con orario (alba, giorno, tramonto, notte), meteo (sereno, nuvoloso, temporale con pioggia e fulmini), ciclo giorno/notte e pattuglie nemiche che danno crediti.
- **ARMOR CUSTOMIZATION**: 6 schemi colore, 6 potenziamenti acquistabili con i crediti, diagnostica (maschera, propulsori, pose, lanciamissili).
- **A.U.R.A.** (`src/game/Aura.js`): assistente di bordo con personalità — brillante, ironica e leale. Commenta decolli, atterraggi eroici, schianti, combo di abbattimenti, record di velocità, schivate, meteo e orario, chiacchiera nei momenti di calma e cambia intonazione in base all'emozione (entusiasta, preoccupata, sarcastica, orgogliosa…). Le battute ruotano senza ripetizioni e le emergenze hanno la precedenza sulle chiacchiere. Parla in italiano con la sintesi vocale del browser (sottotitoli sincronizzati, saluto nel menu, avvisi in combattimento). Nelle impostazioni puoi attivarla o disattivarla, scegliere la voce e regolarne il volume. Chrome ed Edge includono voci italiane; su altri browser serve una voce italiana installata nel sistema.
- **SETTINGS**: qualità, risoluzione (nativa / 1080p / 1440p / 4K) e scala di rendering, FOV, sensibilità, inverti Y, vibrazione, volumi, intensità del tremolio camera, riduzione dei flash.

### Struttura

```
src/core      renderer (HDR, bloom, post-process), input, audio sintetizzato, impostazioni, salvataggi
src/world     cielo fisico, nuvole, meteo, città procedurale, materiali delle facciate
src/armor     armatura procedurale con rig, pose, propulsori
src/player    fisica di volo, camera in terza persona
src/combat    proiettili, missili, armi, nemici e IA
src/fx        particelle ed effetti (esplosioni, detriti, scie, onde d'urto)
src/game      orchestrazione del gioco e missioni
src/ui        HUD, menu, laboratorio 3D
```

### Animazioni

Le animazioni sono procedurali e a strati (`src/armor/Animator.js`, `src/armor/Clips.js`):

- **posa base** con dissolvenza morbida tra hovering, volo, boost, frenata;
- **camminata e corsa** con ciclo del passo procedurale (falcata proporzionata alla velocità, bacino che oscilla e ruota, braccia in controfase, passi metallici, piccoli passi girando sul posto);
- **blend space dell'hovering**: il corpo e gli arti reagiscono alla direzione del movimento (avanti, indietro, di lato, su, giù);
- **clip cinematografiche** a keyframe con easing (anticipazione → azione → recupero): decollo in due tempi
  (accovacciata e slancio), preparazione all'atterraggio, atterraggio in tre punti con sguardo in alto e risalita,
  scatto del boost, carica dell'uniraggio, lancio dei missili, gesti d'attesa, risveglio nel menu;
- **moto secondario**: gli arti trascinano con accelerazioni e virate, vibrazione da spinta, oscillazione in hovering;
- **molle del secondo ordine** su ogni giunto (follow-through e leggero overshoot), rinculo dei repulsori,
  contraccolpi quando si viene colpiti, schivata a tonneau;
- **regia della camera**: spinte di FOV, inclinazione nelle virate, inquadratura dal basso al decollo,
  rotazione di tre quarti durante l'atterraggio, rallentatore sugli atterraggi da grande altezza e sulla caduta del Titan.

Le pose chiave seguono lo storyboard generato con Higgsfield: `docs/storyboard-pose-chiave.jpg`.

### Armatura HD generata con Higgsfield

`assets/models/armor_hd.glb` è un modello 3D generato con Higgsfield (Tripo, text-to-3D con texture PBR, ridotte a 1024 px WebP).
Il modello è statico: `src/armor/RigidSkin.js` lo divide automaticamente in piastre rigide agganciate ai giunti del rig
(con calibrazione automatica di braccia e gambe), così segue tutte le pose di volo e combattimento.
In ARMOR CUSTOMIZATION puoi scegliere tra *Armatura HD* e *Armatura procedurale* (quest'ultima supporta gli schemi colore).

### Sostituire i modelli procedurali

Metti un file `.glb` in `assets/models/` e indica il percorso in `assets/manifest.json` (es. `"armor": "assets/models/armor.glb"`).
Il modello deve essere in posa A o T; `armorYaw` corregge l'orientamento (il fronte deve guardare verso +Z).
Viene diviso in piastre rigide e montato sul rig esistente: propulsori, luci, HUD e fisica restano attivi.

### Versione classica

Il primo gioco 2D, *Armatura d'Acciaio*, è in `classic/`.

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
