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

---

## FULGOR — Guardiano dei Cieli

Gioco open world 3D nel browser in stile "eroe in armatura volante": indossi l'armatura
**FULGOR Mk-II**, decolli dalla piattaforma della Torre FULGOR e difendi la città di
**Nova Porto** dagli sciami di droni. Personaggio, città e nemici sono originali.

### Come si gioca

Apri `index.html` da un server statico, per esempio:

```bash
python3 -m http.server 8000
```

poi vai su <http://localhost:8000> e scegli **GIOCA**.

**Versione a file singolo:** `dist/fulgor.html` contiene tutto (codice, three.js, modelli 3D)
in un unico file HTML: basta scaricarlo e aprirlo con un doppio clic, senza server.
Dopo aver modificato il codice o i modelli rigeneralo con:

```bash
python3 tools/build_single_html.py
```

| Comando | Azione |
| --- | --- |
| Mouse | guarda / mira |
| W A S D | muoviti (a terra cammini, in aria voli in hover) |
| Spazio | decolla / sali |
| C oppure Ctrl | scendi / atterra (anche sui tetti) |
| Shift | boost supersonico (consuma energia); a terra corri |
| A A / D D (doppio tocco) | schivata a vite laterale |
| Click sinistro | repulsori dai palmi (alternati destra/sinistra) |
| Click destro oppure F | micro-missili a ricerca sui bersagli agganciati (fino a 4) |
| Q (tieni premuto) | raggio pettorale |
| Rotellina | distanza della camera |
| Frecce | ruota la camera senza mouse |
| H | comandi · M audio · Esc pausa |

### Menu e impostazioni

Dal titolo (o dalla pausa) si aprono **Impostazioni** e **Comandi**. Le impostazioni restano salvate nel browser:

- **Qualità grafica** Bassa / Media / Alta / Ultra: risoluzione, ombre, bagliore e antialiasing.
- **Risoluzione dinamica**: se i frame rallentano abbassa la risoluzione e la rialza quando c'è margine.
- Sensibilità del mouse, campo visivo, asse Y invertito, volume e contatore FPS.

### Cosa c'è nel mondo

- **Nova Porto**, città circolare di oltre 2 km attraversata da un **fiume** con argini, lungofiume verde e 13 ponti.
  Al centro la Torre FULGOR in una piazza, attorno anelli e viali radiali. Ci sono un **centro** di grattacieli,
  un **quartiere degli affari**, una fascia di palazzi medi e quartieri residenziali con giardini. A nord-ovest c'è la **città vecchia**
  con vicoli in porfido e case con tetti in coppi. Un **parco** ha un laghetto, e a sud il **porto** si apre su una baia
  con moli, gru, container e magazzini. Attorno ci sono colline, montagne innevate e il mare. Puoi atterrare su qualsiasi tetto.
- **Ondate di droni** sempre più numerose, con droni corazzati dalla seconda ondata in poi.
- **24 nuclei energetici** sparsi su tetti, parchi e colline: ricaricano energia e armatura.
- **Corsa ad anelli** che parte dalla torre, scende tra i grattacieli e risale il fiume, con cronometro e record.
- **Piattaforma della Torre FULGOR**: atterraci sopra per riparare l'armatura e ricaricare i missili.
- Animazioni a molle smorzate per ogni articolazione: decollo accovacciato, inclinazione in virata, posa orizzontale
  nel boost, schivata a vite, frenata, atterraggio da supereroe, ali estensibili e scie di vapore ed energia.
- Bang sonico oltre i 380 km/h, ombre dinamiche, bloom, radar, bussola e HUD da visore.
- Effetti sonori sintetizzati in tempo reale (WebAudio), senza file audio.

### Prestazioni

- Gli edifici, gli alberi e i lampioni (circa 6000 istanze) sono raggruppati in una `BatchedMesh` per materiale:
  17 chiamate di disegno per tutta la città, con culling per singola istanza anche nel passaggio delle ombre.
- Ogni giunto dell'armatura è un'unica mesh con un materiale "uber" (colore e PBR per vertice).
- I nuclei energetici sono istanziati, l'HUD tocca il DOM solo quando un valore cambia e il radar si ridisegna a 24 Hz.
- Passo temporale levigato e risoluzione dinamica per un'andatura costante.

### Modelli 3D con Blender

Tutti i modelli sono generati proceduralmente con l'API Python di Blender dallo script
[`blender/build_assets.py`](blender/build_assets.py) ed esportati in glTF (`assets/models/*.glb`):

| File | Contenuto |
| --- | --- |
| `fulgor.glb` | armatura del protagonista modellata con sezioni a superellisse e piastre, vernice con clearcoat, articolazioni separate (bacino, spalle, gomiti, polsi, anche, ginocchia, caviglie, ali) e punti FX per propulsori di piedi, palmi, zaino e petto: il gioco le anima proceduralmente |
| `drone.glb` | drone nemico con 4 rotori indipendenti e bocche da fuoco |
| `city_kit.glb` | edifici modulari (vetro, uffici, residenze, case della città vecchia, magazzini), la Torre FULGOR con piattaforma di atterraggio, gru, container, lampioni e alberi; texture delle facciate generate nello script; collisori `COL_*` letti dal motore |
| `props.glb` | nucleo energetico e anello da corsa |

Per rigenerarli dopo una modifica allo script:

```bash
blender -b -P blender/build_assets.py -- --out assets/models
```

In alternativa, senza installare Blender, con il modulo Python `bpy`:

```bash
pip install bpy
python blender/build_assets.py --out assets/models --preview anteprime
```

L'opzione `--preview` renderizza anche delle anteprime con Cycles.

### Grafica con Higgsfield

L'artwork della schermata del titolo è pensato per essere generato con Higgsfield. Il gioco funziona anche senza:
la schermata del titolo mostra la scena 3D dal vivo.

1. Genera un'immagine 16:9 con un prompt simile a questo:

   > Cinematic video game key art, wide shot: an original sci-fi armored exosuit hero hovering above a futuristic
   > coastal megacity at golden hour sunset. Sleek angular armor in gunmetal grey and deep cobalt blue with glowing
   > cyan energy seams, faceted helmet with a single horizontal glowing cyan visor slit, hexagonal chest core, boot and
   > back thrusters with blue-white jet flames. Glass skyscrapers, bay water, small orange-eyed drones in the distance.
   > Volumetric light, no text, no logos.

2. Salvala come `assets/art/keyart.jpg`.
3. In `src/main.js` imposta `const KEYART = 'assets/art/keyart.jpg';`.

### Struttura

```
index.html            HUD, schermate e import map
src/main.js           avvio, ciclo di gioco, mira, armi, menu e stati (titolo, pausa, sconfitta)
src/settings.js       impostazioni salvate, preset di qualità, risoluzione dinamica
src/city.js           pianta della città: fiume, quartieri, strade, lotti, ponti, moli, alberi
src/world.js          cielo, terreno, acqua, geometria della città, BatchedMesh, collisioni e raycast
src/player.js         armatura: volo, camminata, animazioni a molle, propulsori, camera
src/merge.js          fusione delle mesh dei giunti con il materiale "uber"
src/trails.js         scie a nastro (vapore ed energia)
src/weapons.js        repulsori, micro-missili, raggio pettorale, proiettili nemici
src/enemies.js        IA dei droni e ondate
src/missions.js       nuclei energetici e corsa ad anelli
src/hud.js            barre, radar, bussola, agganci
src/particles.js      esplosioni, scintille, fumo, scie
src/audio.js          effetti sonori sintetizzati
blender/              script Blender e texture generate
vendor/three/         three.js r187 (licenza MIT)
tools/                build_single_html.py: crea dist/fulgor.html
dist/fulgor.html      il gioco intero in un solo file HTML
```
