# Vespro di Cenere

Soulslike 3D in terza persona, in italiano. Godot 4.7.2 (GDScript, renderer Forward+), modelli e animazioni generati con Blender 5.3.

![Copertina](docs/copertina.jpg)

| | |
|---|---|
| ![Le mura](docs/mura.jpg) | ![La navata](docs/navata.jpg) |
| ![Il cavaliere](docs/cavaliere.jpg) | ![Vesper, Re di Cenere](docs/re.jpg) |

## Che cosa c'è

- Un livello continuo: Cimitero delle Ceneri, sentiero, corte del castello con scorciatoia, navata della cattedrale, arena del boss.
- Combattimento con resistenza: combo, colpo pesante, scudo, parata con contrattacco, colpo alle spalle, rotolata con fotogrammi di invulnerabilità, aggancio del bersaglio, fiaschette.
- Falò, anime, macchia di sangue da recuperare, livelli (Vigore, Tempra, Forza), salvataggio automatico.
- Due tipi di nemico e un boss in due fasi: Vesper, Re di Cenere.
- Effetti: fiamme, scintille, sangue, fumo, scie delle lame, crepe di brace, nebbia volumetrica, eclissi. Suoni e musiche sintetizzati.

## Comandi

| Azione | Tastiera e mouse | Gamepad (nomi Xbox) |
|---|---|---|
| Muovi / guarda | WASD / mouse | Stick sinistro / destro |
| Colpo / colpo pesante | Clic sinistro / F | RB / RT |
| Scudo / parata | Clic destro / Q | LB / LT |
| Rotolata / corsa | Spazio / Shift | B / B tenuto premuto |
| Aggancia il bersaglio | Tab o clic centrale | Clic dello stick destro |
| Fiaschetta / interagisci | R / E | X / A |
| Pausa | Esc | Start |

## Avvio dal sorgente

Apri `cenere/project.godot` con Godot 4.7.2 e premi F5. I preset di esportazione per Windows, Linux e Web sono in `export_presets.cfg` (la cartella `build/` va creata a mano).

## Rigenerare gli asset

Serve Blender come modulo Python (`pip install bpy`). Dalla radice del repository:

| Che cosa | Comando |
|---|---|
| Personaggi e animazioni | `python tools/blender/build_characters.py knight` (o `hollow`, `halberdier`, `king`) |
| Armi | `python tools/blender/build_characters.py weapons` |
| Architettura e arredi | `python tools/blender/env.py portale,rosone kit_architettura` |
| Texture e materiali | `python tools/gen/textures.py`, `python tools/gen/materials.py` |
| Suoni e musiche | `python tools/gen/audio.py sfx` (o `boss`, `amb`, `title`) |
| Navigazione (dopo aver spostato muri o ostacoli) | `godot --headless --path cenere -- --bot=nulla --bake` |

I personaggi partono dal corpo base di MakeHuman/MPFB, che va scaricato a parte. I file `.blend` già pronti sono in `assets_blender/`.

## Collaudi automatici

Un giocatore simulato percorre il gioco e controlla le regole:

```bash
godot --headless --fixed-fps 60 --path cenere -- --bot=tecnica
```

Le prove sono `tecnica`, `morte`, `partita`, `partita2` e `boss`.

## Crediti e licenze

- Corpo umano di base: MakeHuman / MPFB, CC0.
- Caratteri: Cinzel ed EB Garamond, SIL Open Font License (testi in `licenze/`).
- Skill in `.claude/skills/`: raccolta awesome-gamedev-agent-skills (vedi `LICENSE-awesome-gamedev` e `NOTICE-awesome-gamedev`).
- Il resto di modelli, texture, suoni e musiche è generato dagli script in `tools/`.
