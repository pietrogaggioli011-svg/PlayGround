/* ELEMENTAL WARS — camera director (EW.cam)
   Owner: core. Modes: 'versus' (dynamic side camera framing two fighters), 'explore' (third-person orbit),
   'orbit' (menu fly-over), 'static' (preview shots with blending), 'cine' (driven by EW.cine every frame).
   Trauma-based shake, FOV kicks, world-collision avoidance. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const U = EW.util;
  const { clamp, damp, dampAngle, angDiff } = U;

  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Vector3(), _look = new THREE.Vector3();
  const CAM = EW.cam = {
    mode: 'orbit', trauma: 0, fovKick: 0, baseFov: 50, roll: 0,
    pos: new THREE.Vector3(0, 30, 80), look: new THREE.Vector3(0, 2, 0), fov: 55,
    versus: { a: null, b: null, arena: null, theta: 0, side: 1, dist: 10 },
    explore: { target: null, yaw: 0, pitch: 0.32, dist: 7.5, lock: null },
    orbit: { center: new THREE.Vector3(0, 4, 0), radius: 62, height: 24, speed: 0.06, angle: 0 },
    stat: { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, blend: 0, fromPos: new THREE.Vector3(), fromLook: new THREE.Vector3(), fromFov: 50, t: 1, dur: 1 },
    shot: { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, roll: 0 },
    blendT: 0,       // seconds of smoothing after a mode switch
  };

  CAM.init = function (camera) { CAM.camera = camera; CAM.pos.copy(camera.position); };

  CAM.shake = function (amount) { CAM.trauma = Math.min(1, CAM.trauma + amount * (EW.settings ? EW.settings.get('gfx.shake') : 1)); };
  CAM.kick = function (fov) { CAM.fovKick += fov; };

  /** horizontal camera forward (for camera-relative movement) */
  CAM.forwardXZ = function (out = { x: 0, z: -1 }) {
    const c = CAM.camera; if (!c) return out;
    c.getWorldDirection(_v); const l = Math.hypot(_v.x, _v.z) || 1; out.x = _v.x / l; out.z = _v.z / l; return out;
  };

  CAM.setVersus = function (a, b, arena) {
    const V = CAM.versus; V.a = a; V.b = b; V.arena = arena;
    // initial side from the arena hint
    const hint = arena && arena.cam ? arena.cam : [0, 1];
    V.theta = Math.atan2(hint[0], hint[1]);
    V.snap = true;
    CAM.mode = 'versus'; CAM.blendT = 0.6;
  };
  CAM.setExplore = function (target) { const E = CAM.explore; E.target = target; CAM.mode = 'explore'; CAM.blendT = 0.6; E.yaw = target ? target.yaw + Math.PI : 0; };
  CAM.setOrbit = function (center, radius = 62, height = 24, speed = 0.06) { const O = CAM.orbit; O.center.copy(center); O.radius = radius; O.height = height; O.speed = speed; CAM.mode = 'orbit'; CAM.blendT = 1.2; };
  /** static shot with blending from the current camera */
  CAM.setStatic = function (pos, look, fov = 45, dur = 1.0) {
    const S = CAM.stat; S.fromPos.copy(CAM.pos); S.fromLook.copy(CAM.look); S.fromFov = CAM.fov;
    S.pos.copy(pos); S.look.copy(look); S.fov = fov; S.t = 0; S.dur = Math.max(0.001, dur);
    CAM.mode = 'static';
  };
  /** change the target of the current static shot without restarting its blend */
  CAM.retarget = function (pos, look, fov) { const S = CAM.stat; S.pos.copy(pos); S.look.copy(look); if (fov) S.fov = fov; };
  CAM.cinematic = function (on) { if (on) { CAM.mode = 'cine'; } else { CAM.mode = CAM.prevMode || 'versus'; CAM.blendT = 0.7; CAM.roll = 0; } };
  CAM.beginCine = function () { if (CAM.mode !== 'cine') CAM.prevMode = CAM.mode; CAM.mode = 'cine'; };
  CAM.setShot = function (pos, look, fov = 45, roll = 0) { CAM.shot.pos.copy(pos); CAM.shot.look.copy(look); CAM.shot.fov = fov; CAM.shot.roll = roll; };

  function collide(from, to, minDist = 2.5) {
    if (!EW.world || !EW.world.solidAt) return to;
    const d = from.distanceTo(to); if (d < 0.01) return to;
    for (let s = 0.8; s <= d; s += 0.45) {
      _w.copy(from).lerp(to, s / d);
      if (EW.world.solidAt(_w.x, _w.y, _w.z) || _w.y < EW.world.groundAt(_w.x, _w.z, _w.y + 0.5) + 0.3) { to.copy(from).lerp(to, Math.max(minDist, s - 0.6) / d); break; }
    }
    return to;
  }

  function updateVersus(dt, wantPos, wantLook) {
    const V = CAM.versus, a = V.a, b = V.b; if (!a || !b) return false;
    const ax = a.pos.x, az = a.pos.z, bx = b.pos.x, bz = b.pos.z;
    let dx = bx - ax, dz = bz - az; const sep = Math.hypot(dx, dz) || 0.001; dx /= sep; dz /= sep;
    // perpendicular toward the side we are on
    let nx = -dz, nz = dx;
    const curX = Math.sin(V.theta), curZ = Math.cos(V.theta);
    if (nx * curX + nz * curZ < 0) { nx = -nx; nz = -nz; }
    // slight bias toward player 1's back so the action reads left→right
    const bias = 0.18; const tx = nx - dx * bias, tz = nz - dz * bias;
    const targetTheta = Math.atan2(tx, tz);
    V.theta = V.snap ? targetTheta : dampAngle(V.theta, targetTheta, sep < 2 ? 1.2 : 3.2, dt);
    const hy = Math.max(a.pos.y, b.pos.y), ly = Math.min(a.pos.y, b.pos.y);
    const vsep = hy - ly;
    const dist = clamp(5.6 + sep * 0.78 + vsep * 0.55, 6.8, 21);
    V.dist = V.snap ? dist : damp(V.dist, dist, 3, dt);
    _m.set((ax + bx) / 2, (a.pos.y + b.pos.y) / 2 + 1.15 + vsep * 0.25, (az + bz) / 2);
    wantPos.set(_m.x + Math.sin(V.theta) * V.dist, _m.y + 1.0 + V.dist * 0.16, _m.z + Math.cos(V.theta) * V.dist);
    wantLook.copy(_m);
    collide(_m, wantPos, 4);
    V.snap = false;
    return true;
  }

  function updateExplore(dt, wantPos, wantLook) {
    const E = CAM.explore, t = E.target; if (!t) return false;
    const I = EW.input;
    if (I && I.mouse) {
      if (I.mouse.locked || (I.mouse.buttons & 1) || (I.mouse.buttons & 4)) { E.yaw -= I.mouse.dx * 0.0026; E.pitch = clamp(E.pitch + I.mouse.dy * 0.0024, -0.3, 1.25); }
      I.mouse.dx = 0; I.mouse.dy = 0;
      if (I.mouse.wheel) { E.dist = clamp(E.dist + I.mouse.wheel * 0.01, 3.5, 16); I.mouse.wheel = 0; }
    }
    // right stick
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && pads[0];
    if (p && p.connected && p.axes.length >= 4) {
      const rx = Math.abs(p.axes[2]) > 0.2 ? p.axes[2] : 0, ry = Math.abs(p.axes[3]) > 0.2 ? p.axes[3] : 0;
      E.yaw -= rx * dt * 2.6; E.pitch = clamp(E.pitch + ry * dt * 1.8, -0.3, 1.25);
    }
    if (EW.input && EW.input.touchLook) { E.yaw -= EW.input.touchLook.dx * 0.006; E.pitch = clamp(E.pitch + EW.input.touchLook.dy * 0.005, -0.3, 1.25); EW.input.touchLook.dx = 0; EW.input.touchLook.dy = 0; }
    if (E.lock && !E.lock.dead) {
      const want = Math.atan2(t.pos.x - E.lock.pos.x, t.pos.z - E.lock.pos.z);
      E.yaw = dampAngle(E.yaw, want, 4, dt);
    }
    _m.set(t.pos.x, t.pos.y + 1.55 * t.scale, t.pos.z);
    const cp = Math.cos(E.pitch);
    wantPos.set(_m.x + Math.sin(E.yaw) * cp * E.dist, _m.y + Math.sin(E.pitch) * E.dist, _m.z + Math.cos(E.yaw) * cp * E.dist);
    wantLook.copy(_m);
    collide(_m, wantPos, 1.2);
    return true;
  }

  const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
  CAM.update = function (dt) {
    const cam = CAM.camera; if (!cam) return;
    let fov = CAM.baseFov, ok = false, smoothing = 10, roll = 0;
    switch (CAM.mode) {
      case 'versus': ok = updateVersus(dt, wantPos, wantLook); fov = 48; smoothing = 7; break;
      case 'explore': ok = updateExplore(dt, wantPos, wantLook); fov = 60; smoothing = 14; break;
      case 'orbit': {
        const O = CAM.orbit; O.angle += dt * O.speed;
        wantPos.set(O.center.x + Math.sin(O.angle) * O.radius, O.center.y + O.height + Math.sin(EW.engine.time * 0.2) * 3, O.center.z + Math.cos(O.angle) * O.radius);
        wantLook.copy(O.center); fov = 55; ok = true; smoothing = 2; break;
      }
      case 'static': {
        const S = CAM.stat; S.t = Math.min(S.dur, S.t + dt); const k = U.ease.inOutCubic(S.t / S.dur);
        wantPos.copy(S.fromPos).lerp(S.pos, k); wantLook.copy(S.fromLook).lerp(S.look, k); fov = S.fromFov + (S.fov - S.fromFov) * k;
        // gentle drift for life
        wantPos.x += Math.sin(EW.engine.time * 0.3) * 0.15 * k; wantPos.y += Math.sin(EW.engine.time * 0.23) * 0.08 * k;
        ok = true; smoothing = 0; break;
      }
      case 'cine': wantPos.copy(CAM.shot.pos); wantLook.copy(CAM.shot.look); fov = CAM.shot.fov; roll = CAM.shot.roll; ok = true; smoothing = 0; break;
    }
    if (!ok) return;
    if (CAM.blendT > 0) { CAM.blendT -= dt; smoothing = Math.min(smoothing || 3, 3.5); }
    if (smoothing > 0) {
      const k = 1 - Math.exp(-smoothing * dt);
      CAM.pos.lerp(wantPos, k); CAM.look.lerp(wantLook, Math.min(1, k * 1.3)); CAM.fov += (fov - CAM.fov) * k;
    } else { CAM.pos.copy(wantPos); CAM.look.copy(wantLook); CAM.fov = fov; }
    CAM.roll += (roll - CAM.roll) * Math.min(1, dt * 8);
    // shake
    CAM.trauma = Math.max(0, CAM.trauma - dt * 1.7);
    const sh = CAM.trauma * CAM.trauma, t = EW.engine.time * 40;
    cam.position.copy(CAM.pos);
    if (sh > 0) cam.position.add(_v.set(Math.sin(t * 1.1) * 0.35, Math.sin(t * 1.37 + 1) * 0.3, Math.sin(t * 0.93 + 2) * 0.35).multiplyScalar(sh));
    cam.lookAt(CAM.look);
    if (CAM.roll || sh > 0) cam.rotateZ(CAM.roll + Math.sin(t * 0.77) * 0.035 * sh);
    CAM.fovKick *= Math.exp(-dt * 6);
    const f = CAM.fov + CAM.fovKick;
    if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
  };
})();
