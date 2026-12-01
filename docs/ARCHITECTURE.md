# ELEMENTAL WARS: THE AWAKENING — Architecture & module contracts

This document is the **contract** between all modules. Every module must implement exactly the API
described for it, and may only rely on the APIs described here for other modules.
If something you need is missing, implement a safe fallback inside your own file and mention it in your report.

## 1. Runtime & global rules

- Engine: **Three.js r160 UMD** loaded from `https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js` (global `THREE`).
  No ES modules, no `import`, no bundler: classic `<script>` files so the game runs from `file://` and inside the Claude artifact sandbox.
  `three/examples/jsm` is NOT available (no EffectComposer, no BufferGeometryUtils, no GLTFLoader): write what you need.
- No network assets of any kind (no images, fonts files, audio files, models) except Google Fonts CSS (`fonts.googleapis.com`) with fallbacks.
  Everything (textures, sounds, models) is generated procedurally at runtime.
- Every file is wrapped like this and registers itself on the global namespace:
  ```js
  (function () { 'use strict'; const EW = window.EW = window.EW || {}; /* ... */ EW.something = {...}; })();
  ```
- **No heavy work at load time.** Expose `init(...)`; `js/main.js` calls inits in order.
- Must never throw at runtime: guard optional dependencies (`if (EW.audio) ...`). One uncaught error stops the game loop.
- **Performance rules**: no per-frame allocations in hot paths (reuse vectors, pool objects); never change the number of lights
  in the scene after init (it recompiles every material) — use a fixed pool of lights whose intensity goes to 0; cache materials
  and geometries (never create a material per particle/effect instance); dispose what you create (`EW.util.disposeObject`);
  keep draw calls low (merge static parts, use InstancedMesh/Points).
- UI language: **Italian**. Ultimate names stay in English as given (e.g. `DRAGON APOCALYPSE`).
- Units: meters, seconds. Y is up. Ground height is 0 except platforms (`EW.world.groundAt`).
- Characters face **+Z** in local space. A fighter's `yaw` is applied as `root.rotation.y = yaw`; forward = `(sin yaw, 0, cos yaw)`.
  The character's **left** side is local **+X**.
- Simulation: fixed **60 Hz** tick (`EW.TICK = 1/60`). Frame data is expressed in ticks. Rendering runs on requestAnimationFrame.
- Time: VFX and animation advance with *game* time (slowed by slow‑motion); post effects, UI and audio scheduling use *real* time.

## 2. Files, load order, ownership

| Order | File | Owner | Global |
|---|---|---|---|
| 1 | `js/core/util.js` | core (exists) | `EW.util`, `EW.events`, `EW.ELEMENTS`, `EW.TICK` |
| 2 | `js/core/settings.js` | core (exists) | `EW.settings` |
| 3 | `js/core/engine.js` | core | `EW.engine` |
| 4 | `js/core/world.js` | core | `EW.world`, `EW.ARENAS` |
| 5 | `js/render/post.js` | **Technical Artist agent** | `EW.post` |
| 6 | `js/fx/vfx.js` | **VFX agent** | `EW.vfx` |
| 7 | `js/audio/audio.js` | **Sound agent** | `EW.audio` |
| 8 | `js/game/skeleton.js` | core (exists) | `EW.skeleton` |
| 9 | `js/game/anim.js` | **Animator agent** | `EW.anim` |
| 10 | `js/game/rig.js`, `js/game/looks.js` | **Character Artist agent** | `EW.rig`, `EW.looks` |
| 11 | `js/game/roster.js` | core (exists) | `EW.roster` |
| 12 | `js/core/input.js` | core | `EW.input` |
| 13 | `js/game/combat.js` | core | `EW.combat` |
| 14 | `js/game/cinematic.js`, `js/game/camera.js` | core | `EW.cine`, `EW.cam` |
| 15 | `js/game/moves-common.js` | core | `EW.moves` |
| 16 | `js/game/chars/<id>.js` (12 files) | **Moveset agents (wave 2)** | registers via `EW.roster.registerMoves` |
| 17 | `js/game/ai.js` | **AI agent (wave 2)** | `EW.ai` |
| 18 | `js/game/match.js`, `js/game/preview.js`, `js/game/explore.js` | core | `EW.match`, `EW.preview`, `EW.portraits`, `EW.explore` |
| 19 | `js/ui/ui.js`, `css/ui.css` | **UI agent** | `EW.ui` |
| 20 | `js/game/modes.js` | **UI agent** | `EW.modes` |
| 21 | `js/main.js` | core | boot |

**Ownership rule:** an agent creates/edits ONLY the files it owns (plus its own test files under `dev/<module>/` and its scratchpad).
Do not edit other modules, `index.html`, or this document. Do not run `git commit`/`git push` — the lead integrates and commits.

## 3. Shared data (exists)

- `EW.ELEMENTS[key] = { name, c1, c2, glow }` (hex ints). Keys: `fire ice thunder earth water wind shadow light magma venom time dragon neutral`.
- `EW.roster.list` → 12 character definitions: `{ id, name, title, element, color, color2, archetype, weapon, voice, bio, playstyle, stats, ratings, ultimate:{name, desc}, ai, kit, moveList }`.
  Ids: `ignis frost thunder terra aqua aeris umbra lumen magnus venom chronos dracon`.
- `EW.settings` → `get(key)`, `set(key, value)`, `on((key, value) => …)`, `schema` (array of `{key, section:'audio'|'graphics'|'gameplay', label, type:'slider'|'toggle'|'select', min,max,step, options:[[value,label]], def}`), `PRESETS`, `isTouch`, `lowEnd`.
  Keys used by modules: `audio.master audio.music audio.sfx audio.voice audio.ambient audio.announcer`,
  `gfx.preset gfx.resolution gfx.dynamicRes gfx.shadows gfx.vfx gfx.particles gfx.post gfx.bloom gfx.motionBlur gfx.dof gfx.chromatic gfx.godrays gfx.outlines gfx.details gfx.shake gfx.showFps`,
  `game.difficulty game.rounds game.timer game.damageNumbers game.cinematicUltimates game.vibration game.intros`.
- `EW.events` global bus (`on/once/off/emit`). Events emitted by core: `hit`, `block`, `parry`, `perfectDodge`, `counter`, `guardBreak`, `ko`,
  `ultimate:start`, `ultimate:end`, `match:roundStart`, `match:fight`, `match:roundEnd`, `match:end`, `menu` (see Input), `settings:change`.

## 4. Skeleton contract (exists: `js/game/skeleton.js`)

`EW.skeleton.create({ proportions?, scale? })` → `{ root, pivot, joints, dims, names }`.
Joints (all `THREE.Group`, rest rotation identity): `hips spine chest neck head shoulderL elbowL handL shoulderR elbowR handR thighL kneeL footL thighR kneeR footR`.
Read the header comment of `skeleton.js` for axis/sign conventions (they are binding for rig and anim).
`pivot` sits at hip height; whole-body flips/rolls/knockdowns rotate the pivot. Lying on the back = `pivot.rotation.x = -PI/2`, `pivot.position.y ≈ 0.2`.

## 5. `EW.rig` + `EW.looks` — Character Artist (`js/game/rig.js`, `js/game/looks.js`)

```
EW.rig.build(charId, { outlines = settings 'gfx.outlines', lod = 'high'|'low' } = {}) → rig
rig = {
  id, root, pivot, joints,            // from EW.skeleton.create (rig may pass custom proportions/scale per character)
  dims: { ...skeleton dims, bodyRadius, headRadius, limbRadius },   // radii used by combat hurtboxes (meters, unscaled)
  sockets: { weaponR, weaponL, back, head, chest, hipL, hipR, ... },  // Object3D children of joints
  weapons: { R: Object3D|null, L: Object3D|null },   // weapon.userData.base / .tip : Vector3 (weapon-local) for trails & blade hitboxes
  chains: [ { name, joints: [Object3D,...], stiffness, damping, gravity, drag } ],  // capes, hair, scarves, tails, wings → simulated by anim
  materials: [Material],          // every per-instance material that should flash when hit
  glowMaterials: [Material],      // elemental emissive parts (intensity follows energy/ultimate)
  setFlash(color, amount),        // 0..1 hit flash on all body materials
  setGlow(intensity),             // 0..2 elemental glow
  setHand(side 'L'|'R', shape 'relaxed'|'fist'|'open'|'grip'|'claw'),
  setVisible(bool),
  update(dt, t),                  // self-animated accessories only (floating gears, flickering flames, dripping venom…) — NOT the skeleton
  dispose(),
}
EW.looks[charId] = { … }          // data used by build(): proportions, palette, parts. Format is the rig agent's choice.
```

## 6. `EW.anim` — Animator (`js/game/anim.js`)

```
EW.anim.create(rig, { style = charId }) → animator
animator.setLocomotion({ speed, localX, localZ, grounded, vy, run, blocking })   // called every tick by combat
animator.play(name | clipObject, { fade = 0.08, duration?, hitTime?, speed = 1, loop = false, layer = 'full'|'upper' })
   // duration: stretch the clip to this many seconds; hitTime: time-warp so clip.hit lands exactly at hitTime (seconds)
animator.stop(fade = 0.12)        // back to locomotion
animator.update(dt)               // dt in game seconds (already scaled by the fighter's time scale); applies pose, IK, secondary motion
animator.setLookAt(Vector3|null)  // head/chest aim
animator.setGround(fn(x, z) → groundY | null)   // foot IK
animator.setHandIK('L'|'R', Vector3|null, weight = 1)
animator.impulse(worldDir: Vector3, strength)   // hit recoil + secondary-motion kick
animator.current → { name, time, duration, done }
EW.anim.define(name, clip)        // register a clip (moveset agents use this for custom moves)
EW.anim.has(name), EW.anim.clips
```
**Clip format** (data, easy to author):
```
{ duration: 0.6, loop: false, hit: 0.45,          // hit = normalized time of the impact key (for time-warp)
  mask: 'full'|'upper',
  keys: [ { t: 0, ease: 'inOut'|'in'|'out'|'linear'|'back',
            pose: { joint: [rx, ry, rz], …, pivot: [rx, ry, rz], pivotPos: [x, y, z], hipsPos: [x, y, z] },
            hands: { L: 'fist', R: 'open' } } , … ] }
```
Missing joints in a key = rest. Name resolution: `play('jab')` uses `'jab@<style>'` if defined, else `'jab'`.

**Clips that combat will request (must exist, generic versions at least):**
- Locomotion (internal, per style): idle, walk (forward/back/strafe), run, sprint, jump rise, fall, airborne idle.
- `block` (loop), `block_hit`, `parry`, `guard_break`, `stagger` (loop), `frozen` (loop)
- `dodge_back`, `dodge_left`, `dodge_right`, `dodge_forward` (roll), `dash`, `air_dash`
- `jump`, `double_jump` (flip), `land`, `land_heavy`
- `hit_high`, `hit_mid`, `hit_low`, `hit_back`, `hit_heavy`, `air_hit`
- `launched` (loop, airborne tumble), `fall` (loop), `knockdown` (impact → lying), `lie` (loop), `getup`, `tech_roll`, `wall_splat`, `ground_bounce`
- `grab`, `grab_whiff`, `throw`, `grabbed` (loop), `thrown`, `grab_break`
- `intro`, `victory`, `defeat`, `taunt`, `ko`, `charge` (loop), `ult_start`, `ult_pose` (loop)
- Attack library (each with `hit`): `jab cross hook uppercut elbow knee front_kick side_kick roundhouse spin_kick axe_kick sweep rising_kick flying_kick palm double_palm slash_h slash_h_back slash_v slash_diag slash_up thrust spin_slash dual_slash_x dual_flurry smash_overhead smash_side ground_pound claw_swipe claw_double throw_projectile lob cast_forward cast_up cast_down cast_spread summon air_kick air_slash air_spike dive counter_strike flurry staff_twirl fan_sweep`
- Per-character style variants for idle/walk/run/block/intro/victory/defeat/taunt for all 12 styles (`style` = char id).

## 7. `EW.vfx` — VFX Artist (`js/fx/vfx.js`)

All positions are `THREE.Vector3` (world). Elements are keys of `EW.ELEMENTS`. Every function returns quickly and never throws.
```
EW.vfx.init(scene, camera, renderer)
EW.vfx.update(dt)                         // game-time dt
EW.vfx.setQuality({ density: 0.25..1.5, level: 'low'|'medium'|'high'|'ultra' })   // also listen to settings gfx.vfx / gfx.particles
EW.vfx.clear()                            // remove everything (end of match)

EW.vfx.hit({ pos, dir, element, strength: 'light'|'medium'|'heavy'|'ultimate', blocked, parried, counter })
EW.vfx.cast(pos, element, size = 1)       // casting flash at a hand
EW.vfx.explosion(pos, { element, radius = 2, strength = 1 })
EW.vfx.shockwave(pos, { element, color, radius = 4, dur = .5, ground = true })   // expanding ring (ground or facing camera)
EW.vfx.dust(pos, { amount = 1, dir })     // footstep/dash dust
EW.vfx.landing(pos, strength = 1)
EW.vfx.trail(getA: () => Vector3, getB: () => Vector3, { element, color, width, life = .22 }) → { stop() }   // ribbon between 2 moving points (blade base/tip)
EW.vfx.projectile({ element, variant: 'orb'|'shard'|'blade'|'lance'|'rock'|'flask'|'wave'|'bolt', size = 1 }) → { object, dispose() }
      // object is already in the scene; the caller moves/orients it every tick (+Z of object = travel direction); vfx emits its trail itself
EW.vfx.lightning(from, to, { color, branches = 3, dur = .25, width = 1 })
EW.vfx.beam(from, to, { element, width = .5, dur = .5 }) → { set(from, to), stop() }
EW.vfx.decal(pos, { type: 'scorch'|'frost'|'crack'|'puddle'|'poison'|'glyph'|'lava', radius = 2, dur = 4, element })
EW.vfx.zone(pos, { element, radius = 3, dur = 3 }) → { stop(), setPos(v) }      // persistent area visual (poison mist, ice field, time field…)
EW.vfx.pillar(pos, { element, radius = 1.5, height = 12, dur = 1 })             // eruption / light pillar / geyser
EW.vfx.spikes(pos, { element: 'ice'|'earth'|..., count = 8, radius = 2.5, height = 2, dur = 1.2 })
EW.vfx.status(target3D: Object3D, type: 'burn'|'freeze'|'shock'|'poison'|'slow'|'wet', dur) → { stop() }   // freeze = ice crystal encasing
EW.vfx.aura(target3D, element, { intensity = 1 }) → { set(intensity), stop() }   // ultimate-ready / charging aura
EW.vfx.afterimage(object3D, { color, dur = .4 })   // ghost copy of a rig (perfect dodge, teleports, shadow clones)
EW.vfx.superFlash(pos, element)           // energy converging (ultimate activation)
EW.vfx.ko(pos, element)
EW.vfx.flashLight(pos, { color, intensity = 3, dur = .2, distance = 10 })   // pooled point lights (fixed pool)
EW.vfx.emit(preset, pos, { count, dir, spread, speed, color, size, life })     // low-level particles; presets per element + generic
EW.vfx.emitter(preset, { follow: Object3D | () => Vector3, rate, color, size }) → { stop() }
```

## 8. `EW.post` — Technical Artist (`js/render/post.js`)

Rendering into render targets disables three's tone mapping (r153+): the final composite must apply ACES Filmic
(exposure = `renderer.toneMappingExposure`) and linear→sRGB. When post is disabled, fall back to `renderer.render(scene, camera)`.
```
EW.post.init(renderer, scene, camera)
EW.post.setSize(width, height)                 // CSS px; internal resolution = size * pixelRatio * resolutionScale
EW.post.render(realDt)                         // replaces renderer.render every frame
EW.post.setQuality({ enabled, bloom, motionBlur, dof, chromatic, godrays, resolutionScale })   // also listen to settings gfx.*
EW.post.setSun(dirVector3)                     // world direction toward the sun (god rays, lens flare)
EW.post.flash(color = 0xffffff, intensity = 1, dur = .2)
EW.post.shockwave(worldPos, { strength = .5, dur = .6, radius = .5 })   // screen distortion ring
EW.post.heat(worldPos, { radius = .15, dur = .5 })                       // heat haze
EW.post.chromatic(amount = 1, dur = .3)
EW.post.radialBlur(amount = 1, dur = .3, worldPos = null)
EW.post.grade({ saturation = 1, contrast = 1, exposure = 1, tint = [r,g,b], tintAmount = 0, vignette = .25 }, dur = .3)   // persistent until changed
EW.post.resetGrade(dur = .3)
EW.post.dof({ enabled, focusDistance, focusRange, maxBlur })            // used by cinematics only
EW.post.info → { enabled, internalWidth, internalHeight }
```

## 9. `EW.audio` — Sound Designer (`js/audio/audio.js`)

Procedural WebAudio only. `init()` is called on the first user gesture; before that every call must be a silent no-op.
```
EW.audio.init()
EW.audio.update(realDt)
EW.audio.setListener(camera)                  // every frame
EW.audio.setEnvironment({ reverb: 0..1, size: 'small'|'medium'|'large'|'open' })
EW.audio.play(name, { pos, vol = 1, pitch = 1 })   // generic: jump land dash dodge grab throw tech guard_break wall ko perfect_dodge parry counter
                                                    //   charge_start ult_ready burn freeze shock poison slow menu_whoosh
EW.audio.hit({ element, strength, blocked, parried, counter, pos, weapon: 'fist'|'blade'|'blunt'|'claw'|'staff' })
EW.audio.swing({ weight: 'light'|'heavy', weapon, element, pos })
EW.audio.element(element, kind: 'cast'|'projectile'|'impact'|'explosion'|'charge'|'aura'|'big'|'whoosh', { pos, size = 1 })
EW.audio.loop(name, { pos, vol, follow }) → { set({ vol, pitch, pos }), stop(fade) }   // e.g. 'fire_loop' 'wind_loop' 'electric_loop' 'poison_loop' 'water_loop' 'time_loop'
EW.audio.voice(voiceId, kind: 'light'|'heavy'|'special'|'hurt'|'hurtHeavy'|'ko'|'ultimate'|'victory'|'intro'|'taunt'|'effort', { pos })
      // voiceId = roster voice: male_fierce female_cold male_sharp male_deep female_regal female_light male_whisper female_noble male_giant male_raspy male_elder male_beast
EW.audio.ultimate(charId, phase: 'start'|'charge'|'release'|'impact'|'end', { pos })   // distinctive per character
EW.audio.footstep({ pos, surface: 'stone'|'grass'|'water'|'wood'|'sand', weight = 1 })
EW.audio.ui(kind: 'move'|'select'|'back'|'start'|'error'|'tick'|'confirm_big')
EW.audio.announce(kind: 'round'|'fight'|'ko'|'perfect'|'timeup'|'win'|'draw', arg)   // arg: round number / winner name
EW.audio.music.play(track: 'menu'|'select'|'battle'|'boss'|'victory'|'defeat'|'explore'|'training'|null)   // crossfade; null = stop
EW.audio.music.setIntensity(0..1)
EW.audio.music.stinger(kind: 'ultimate'|'ko'|'round')
EW.audio.duck(amount = .5, dur = 1)
EW.audio.setTimeScale(scale)                   // slow motion feel (optional pitch/filter on sfx+music)
EW.audio.ambient(set: 'valley'|'water'|'forest'|'peak'|'temple'|null)
```

## 10. Input (core: `js/core/input.js`)

Per player slot (0, 1) the input produces each tick an **intent** (world space after camera conversion):
`{ moveX, moveZ (len ≤ 1), run, block, pressed: { light, heavy, special1, special2, defensive, grab, dodge, dash, jump, ultimate } }`.
AI controllers produce the same intent object. Default bindings — P1 keyboard: WASD move, Space jump, J light, K heavy, L special 1,
I special 2, O defensive, U grab (or block+light), Q dodge, E block (hold), Shift dash/run, F ultimate, Esc/P pause.
P2 keyboard: arrows move, Numpad1/`,` light, Numpad2/`.` heavy, Numpad3/`/` special 1, Numpad6/`;` special 2, Numpad4/`[` defensive,
Numpad5/`'` grab, Numpad0/`]` jump, Enter block, NumpadDecimal/`\` dodge, RightShift dash, NumpadAdd/`=` ultimate.
Gamepad (standard): stick/D‑pad move, A jump, X light, Y heavy, B special 1, RT special 2, LT defensive, RB block, LB dodge, L3 dash, R3 (or LT+RT) ultimate, Start pause; grab = block + light.

Menu navigation is unified: `EW.events.emit('menu', { action, player, device })` with action
`up down left right confirm back pause tabPrev tabNext` (keyboard: arrows/WASD, Enter/Space/J = confirm, Esc/Backspace/K = back, Q/E = tabs;
gamepad: D-pad/stick, A confirm, B back, LB/RB tabs, Start pause). Touch: the UI writes held states into
`EW.input.touch = { moveX, moveY, buttons: { light, heavy, special1, special2, defensive, grab, dodge, dash, jump, block, ultimate } }` (booleans = held).
`EW.input.describe()` → `[{ action, label, p1, p2, pad }]` for the Controls tab.

## 11. Core gameplay APIs used by the UI (core implements)

```
EW.match.start(config) ; config = {
  mode: 'versus'|'arcade'|'survival'|'tournament'|'training',
  arena: arenaId,
  fighters: [ { charId, control: 'human'|'ai', player: 0|1, difficulty: 'easy'|'normal'|'hard'|'expert' }, { … } ],
  rounds: 1|3|5, timer: seconds (0 = infinite), hpStart: [1, 1] (fractions, survival carries HP),
  training: { dummy: 'idle'|'block'|'randomBlock'|'jump'|'cpu', infiniteHp, infiniteEnergy, infiniteUltimate, showHitboxes, showFrameData },
  onEnd(result) }
result = { winner: 0|1|null, roundsWon: [a, b], hpLeft: [f, f], stats: { damage:[a,b], maxCombo:[a,b], hits:[a,b], parries:[a,b], perfectDodges:[a,b], ultimates:[a,b], time }, fighters: [charId, charId] }
EW.match.pause() / resume() / restart() / quit() ; EW.match.running ; EW.match.paused ; EW.match.setTraining(opts)
EW.match.simulate(charA, charB, difficulty) → { winner: 0|1, score: '2-1' }    // instant result for AI-vs-AI tournament matches
EW.explore.start({ charId, onExit }) / stop() / pause() / resume() ; EW.explore.running
EW.preview.menu()                         // main menu background: camera fly-over + AI demo fight
EW.preview.characters([idP1|null, idP2|null], { focus: 0|1|null })   // 3D character preview on a podium
EW.preview.arena(arenaId)                 // camera shows that arena
EW.preview.stop()
EW.portraits.get(charId) → dataURL|null   // rendered after boot; event 'portraits:ready'
EW.ARENAS → [ { id, name, desc, center: [x,y,z], radius } ]
EW.input.describe(), EW.input.touch, EW.input.vibrate(slot, strength, ms)
```

## 12. `EW.ui` + `EW.modes` — UI/UX agent (`js/ui/ui.js`, `css/ui.css`, `js/game/modes.js`)

DOM overlay inside `<div id="ui">` (the WebGL canvas lives in `<div id="game">`). Core calls these HUD functions:
```
EW.ui.init()
EW.ui.hud.show({ fighters: [ { name, title, element, color, portrait, charId }, … ], rounds, timer, mode })
EW.ui.hud.hide()
EW.ui.hud.update({ p: [ { hp, maxHp, stamina, maxStamina, energy, maxEnergy, ult, roundsWon, status: ['burn', …], ultReady } , … ],
                   timer: seconds|null, combo: [ { count, damage } | null, … ] })   // every frame; update DOM only when values change
EW.ui.hud.announce(text, { sub, style: 'round'|'fight'|'ko'|'perfect'|'timeup'|'win'|'draw', dur })
EW.ui.hud.popup(slot, text, { color })   // 'CONTRATTACCO!' 'PARATA PERFETTA' 'SCHIVATA PERFETTA' 'GUARDIA ROTTA' 'PRESA SPEZZATA' 'IMPATTO A MURO'
EW.ui.hud.damage(x, y, value, { kind: 'normal'|'heavy'|'counter'|'blocked'|'heal' })   // CSS px
EW.ui.hud.introCard(slot, { name, title, color, element })   // fighter presentation during intros
EW.ui.hud.ultimateCard({ name, ult, color, element, portrait, side: 0|1 }, dur)   // cinematic name card
EW.ui.hud.letterbox(on)
EW.ui.hud.skipHint(on)
EW.ui.hud.frameData({ move, startup, active, recovery, onHit, onBlock, damage })    // training
EW.ui.explore.show() / hide() / update({ hp, maxHp, energy, stamina, ult, ultReady, score, kos, orbs, orbsTotal }) / area(name, sub) / message(text, dur)
EW.ui.explore.minimap → <canvas> 340×340 that core draws into
EW.ui.touchControls(layout: 'fight'|'explore'|null)   // on-screen joystick + buttons, writes EW.input.touch
EW.ui.toast(text, dur) ; EW.ui.fps(value|null) ; EW.ui.loading(progress 0..1, text) ; EW.ui.loadingDone()
EW.modes.boot()                           // called by main.js when everything is ready → title screen
```

## 13. Combat (core) — summary for reference

`EW.combat` runs fighters (state machine + frame data), hit/hurt boxes (spheres/capsules from joints and weapons), hitstop,
knockback, juggles, air combos, wall splats, knockdowns, perfect parry/dodge, grabs, counter-hits, stamina, elemental energy,
ultimate meter, projectiles, zones, status effects (burn freeze shock poison slow wet). It calls `EW.anim`, `EW.vfx`, `EW.audio`,
`EW.post`, `EW.cam`. Moveset authoring is documented in `docs/MOVES_GUIDE.md` (written before wave 2).

## 14. Testing

Chromium + Playwright are preinstalled; the CDN is blocked inside the container, so use the helper that serves three.js locally:
```js
const { launch } = require('/home/user/PlayGround/tools/browser.js');
const { browser, page, errors } = await launch({ url: 'dev/<module>/test.html', width: 960, height: 540 });
```
WebGL runs on SwiftShader (CPU): expect 2–10 fps. Test at small sizes, take JPEG screenshots into your scratchpad and look at them.
Every module ships a test page under `dev/<module>/` that loads `../../js/core/util.js` etc. with relative paths.
Report honestly what you verified and what you could not verify.
