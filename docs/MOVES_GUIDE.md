# ELEMENTAL WARS — Moveset & Ultimate authoring guide

Read `docs/ARCHITECTURE.md` first. This guide documents the **real** combat API implemented in
`js/game/combat.js`, `js/game/cinematic.js` and `js/game/moves-common.js` (read those files too — they are the source of truth).

## 1. File template

One file per character: `js/game/chars/<id>.js` (already listed in `index.html`).
```js
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const C = () => EW.combat;              // always access lazily
  const H = EW.moves.H;                   // hitbox helpers (front, bone, blade, around)
  const moves = { /* see §2 */ };
  EW.roster.registerMoves('ignis', {
    weapon: 'blade',                      // impact sound family: 'fist'|'blade'|'blunt'|'claw'|'staff'
    moves,
    moveList: EW.moves.moveListFrom(moves),   // or a hand-written [{ key, name, input, desc }]
    // optional passive hooks:
    init(f) {}, onReset(f) {}, onTick(f) {}, onHitDealt(f, target, info, hit) {}, onHitTaken(f, attacker, info, hit) {},
    onIntro(f) {}, onVictory(f) {},
  });
})();
```
`f.data` is a free object for per-fighter state (stacks, cooldowns, clones…). Never keep state in module-level variables
(two copies of the same character can fight each other).

## 2. Move keys and inputs

| key | input | notes |
|---|---|---|
| `l1 l2 l3 l4` | light, light… | ground light chain via `next: 'l2'` etc. (l4 optional) |
| `h` | heavy | neutral heavy |
| `hf` | heavy while running | optional |
| `launcher` | heavy pressed during a light chain | should launch (`launch:true`, up ≈ 11) and set `jumpCancel: true` |
| `dashAttack` | light during a dash/run | optional gap closer |
| `al1 al2 al3` | light in the air | `air: true`, chain via `next` |
| `ah` | heavy in the air | spike / dive (`air: true`) |
| `s1`, `s2` | special 1 / special 2 | ground; `as1`/`as2` for air versions (or `airOK: true` on s1/s2) |
| `def` | defensive skill | unique per character (shield, counter stance, teleport, armor…) |
| `grab` / `throw` | grab (block+light or U) | optional custom grab/throw (`throw.hit`, `throw.onThrow(f, t)`) |
| `counter` | light/heavy right after a perfect parry | optional custom counter strike |
| `ult` | ultimate (meter 100) | `{ name, range, damage, sequence(seq) }` see §6 |

## 3. Move schema
```js
{
  name: 'Lama Ardente', desc: 'testo per la lista mosse',
  type: 'light'|'heavy'|'special'|'defensive'|'air'|'grab'|'counter'|'ultimate',   // drives defaults (cancels, voice, hitstop, meter)
  anim: 'slash_h',                 // clip name (see anim.js) or a clip object; time-warped so the clip's `hit` = first active frame
  frames: [startup, active, recovery],   // ticks @60 Hz. Light 5–8 startup, heavy 12–18, specials 10–20
  cost: { energy: 20, stamina: 0 },
  air: false,                      // air move (ends on landing with `landing` ticks of recovery)
  gravity: 1,                      // gravity multiplier while the move runs (air combos float with ~0.3–0.4)
  tracking: 0.5,                   // turning toward the target during startup (0..1); track:false disables the initial snap
  motion: [{ from: 0, to: 8, dist: 1.2 }, { from: 6, y: 9 }],   // root motion: forward meters over a tick range; y = set vertical velocity
  passThrough: false,              // allow root motion through the target
  hits: [ hit, … ],                // hit windows, see below
  trail: 'weaponR'|'weaponL'|'weapons'|'handR'|'handL'|'footR'|'footL'|['handR','footL'],
  armor: [fromTick, toTick],       // super armor (hits don't interrupt, damage ×0.75)
  invuln: [fromTick, toTick],      // strike invulnerable
  next: 'l2',                      // light chain
  jumpCancel: true,                // launchers: jump on hit to follow up in the air
  cancel: { on: 'hit'|'contact'|'block'|'any'|'never', from: tick, into: ['chain','heavy','special','ultimate'] },  // defaults per type
  landing: 6,                      // air moves: landing recovery ticks
  element: 'fire',                 // default = fighter element
  weapon: 'blade',                 // override impact sound family
  voice: 'special'|null,           // override voice line ('light','heavy','special','effort')
  sfx: 'none',                     // suppress the automatic swing whoosh
  onStart(f, ctx), onTick(f, t, ctx), onHit(f, target, info, ctx), onEnd(f, ctx), onLand(f, ctx),
  ai: { range: [min, max], use: ['poke','combo','launcher','ender','projectile','zone','gapclose','antiair','punish','reversal','escape','air','grab','buff','trap'] },
}
```
**Hit data** (also used by projectiles/zones/cinematic hits):
```js
{
  from, to,                        // tick window (default = active frames)
  shape: 'sphere'|'capsule'|'blade', bone: 'root'|'handR'|'handL'|'footR'|'footL'|'head'|…, offset: [x, y, z], offset2: [x,y,z], radius,
                                   // root frame: x = fighter's LEFT, y = up, z = forward (scaled by fighter size)
  weapon: 'R'|'L', extend: .1,     // for shape 'blade' (capsule along rig.weapons.R/L base→tip)
  damage,                          // base damage (×attacker power × defender defense × combo scaling)
  strength: 'light'|'medium'|'heavy'|'ultimate',   // hitstop, VFX/SFX size, shake
  hitstun, blockstun,              // ticks (defaults by strength: 17/21/25 and 9/13/17)
  knock: [back m/s, up m/s],       // pushback; `up` only matters with launch or vs airborne targets
  launch: true,                    // grounded target goes airborne (juggle)
  knockdown: true,                 // target falls and stays down on landing
  groundBounce: true,              // airborne target bounces once on landing (combo extender)
  pull: 3,                         // pull toward the attacker (vortex)
  level: 'mid'|'high'|'low'|'unblockable',
  chip: 0.12, guardDamage: 20,     // block chip damage fraction; stamina drain on block
  juggle: 1,                       // juggle points (limit 14 per combo)
  multi: 6, maxHits: 4,            // multi-hit: re-hit every N ticks inside the window
  status: { type: 'burn'|'freeze'|'shock'|'poison'|'slow'|'wet', dur: 180, power: 1 },   // freeze builds 3 stacks → frozen solid
  otg: true,                       // can hit a knocked-down target
  ignoreJuggle: true, noCounter: true, vfx: false, sfx: false, meter: 1,
  onHit(attacker, target, info), onBlock(attacker, target),
}
```
Mechanics that already exist (use them): combo damage scaling, counter-hit (+20% dmg, +40% stun when hitting during startup),
perfect parry → stagger + counter window, perfect dodge → attacker slowed, grabs + tech, wall splat (strong knockback into the
arena edge), ground bounce, tech roll, wake-up invulnerability, guard break (stamina), wet (+25% from thunder/ice), shattering
frozen targets (+30%), dodge-cancel (35 stamina + 15 energy during any move after startup).

## 4. Combat helper API (`EW.combat` / `EW.combat.api`)

```
C.projectile(f, { pos, dir, speed=22, radius=.4, life=90, gravity=0, vy, homing=0 (rad/s), pierce=false, flat=true,
                  visual: { element, variant: 'orb'|'shard'|'blade'|'lance'|'rock'|'flask'|'wave'|'bolt', size } | Object3D,
                  hit: {...}, onHit(p, target, result), onExpire(p), onTick(p), destroyOnWorld=true, reflectable=true, clash=true, explode=true })
C.zone(f, { pos, radius=3, height=3, life=180, every=20, delay=0, hit: {...}|null, follow: fighter|null, affects: 'enemies'|'all'|'allies',
            visual: { element, radius } | false, onTick(z, fighter), onEnd(z) })
C.applyStatus(target, type, durTicks, power, src)          C.addBuff(f, name, ticks, data) / C.endBuff(f, name)
  buffs understood by combat: armor {mult}, guard (auto-block, no stamina loss), reflect (projectiles), counterStance {onTrigger(f, attacker, hit)},
  damageUp {mult}, damageDown {mult}; any buff may have tick(f, b) and onEnd(f) and fx (handle stopped on end)
C.startMove(f, key, move) / C.doMove(f, key)               C.resolveHit(attacker, target, hit, { pos, dir })
C.addEnergy(f, n) / C.addUlt(f, n)                         C.api.heal(f, n)
C.api.teleport(f, pos, face=true)                          C.api.behind(target, dist) → Vector3
C.dist(a, b) / C.dirTo(a, b) → {x, z}                      C.enemiesOf(f)
C.slowmo(scale, realSeconds) / C.freeze(realSeconds)       C.shake(amount)
C.api.animPlay(f, clip, opts)                              C.toNeutral(f) / C.setState(f, state, dur)
C.fx(fnName, ...args)  → safe call into EW.vfx  (e.g. C.fx('explosion', pos, { element: 'fire', radius: 3 }))
C.sfx(fnName, ...args) → safe call into EW.audio (e.g. C.sfx('element', 'fire', 'cast', { pos }))
C.post(fnName, ...args)→ safe call into EW.post
f.point(x, y, z) → world point in the fighter frame (x = left!)   f.jointPos('handR') → Vector3   f.forward()
f.target, f.pos, f.vel, f.yaw, f.grounded, f.state, f.move, f.mt (ticks into move), f.energy, f.ult, f.stamina, f.hp, f.maxHp,
f.status, f.buffs, f.data, f.rig (joints, weapons, sockets, setGlow…), f.anim, f.scale, f.element, f.def
```
Always use `C.fx/C.sfx/C.post` (they never throw even if a module is missing). Create effects with the VFX API instead of
building particle systems yourself; for unique set-pieces (a dragon, a titan, a tidal wave…) you may build your own meshes
(cache geometries/materials at module level, register them with `seq.track(obj)` so they are disposed).

## 5. Balance targets

HP ≈ 900–1200 (roster). Light 25–40 dmg, heavy 65–90, specials 60–130 (cost 15–35 energy), defensive 25–30 energy,
throw ≈ 95, ultimate total ≈ 300–360 before scaling. A full optimal combo (lights → launcher → air → special) should do
≈ 220–300. Projectiles 18–26 m/s. Keep every character distinct in **gameplay**, not only visuals: unique mechanics,
ranges, mobility and defensive tools (see `playstyle` in roster.js).

## 6. Ultimates (cinematic sequences)

`ult: { name: 'DRAGON APOCALYPSE', range: 14, damage: 330, sequence(seq) { … } }` — `sequence` is called once when the
ultimate connects; it builds a timeline that `EW.cine` plays in real time while the fight is frozen
(read the header of `js/game/cinematic.js` and the generic example `genericUltimate` in `moves-common.js`).
```
seq.at(t, fn) · seq.during(t0, t1, (k, dt, seq) => …) · seq.shot(t0, t1, { pos:[a,b], look:[a,b], fov:[a,b], roll:[a,b], ease, dof })
seq.hit(t, { damage, … }) · seq.anim(t, fighter, clip, opts) · seq.move(t0, t1, fighter, toPos, ease) · seq.track(obj) · seq.end(t)
seq.user · seq.target · seq.center · seq.el · seq.p(fighter, x, y, z) · seq.v(x, y, z) · seq.mid(y)
```
Requirements for every ultimate (from the creative director):
1. cinematic camera shots (2–5 cuts/moves, use `pos`/`look` functions so shots follow moving fighters);
2. a characteristic pose (`ult_pose` or a custom clip); 3. elemental energy build-up (aura, particles, sound `C.sfx('ultimate', id, 'charge')`);
4. the environment reacts (post grade/tint, shockwaves, decals, light flashes, shaking);
5. an exclusive animation / set-piece unique to the character (dragon, titan, giant bolt, tidal wave, tornado, shadow army…);
6. the devastating attack; 7. impact with big VFX/SFX (`C.sfx('ultimate', id, 'impact')`, `C.post('shockwave'…)`, flash);
8. return to the fight (`seq.end(t)`; the runner restores the camera). Total length 3.5–6 s. Sum of `seq.hit` damage ≈ `damage`.
Sequences are skippable automatically (remaining hits are applied); never depend on `during` callbacks for gameplay state.
The target ends knocked down (or launched if left in the air).

## 7. Testing

- Logic: `node tools/sim-test.js ignis:frost,frost:ignis 90` runs headless CPU-vs-CPU matches (fast, no rendering) and prints
  results, event counts and page errors. Write your own harness under `dev/moves/<your-agent>/` to force every move and the
  ultimate of each of your characters (e.g. `EW.combat.doMove(f, 's1')`, `f.ult = 100; EW.combat.startUltimate(f)`,
  then step `EW.match.update(1/60)` and assert hits/damage/no exceptions).
- Visual: use `tools/browser.js` (SwiftShader, slow) to screenshot key frames of each special and of each ultimate shot.
- Modules from the wave‑1 agents (rig, anim, vfx, audio, post) are arriving in parallel; until a file exists a fallback is used
  (debug skeleton, no VFX). Re-run your visual checks once they appear and adapt to the real clip names (top of `js/game/anim.js`).
