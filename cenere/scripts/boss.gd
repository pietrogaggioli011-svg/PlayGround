class_name Boss
extends Enemy
## Vesper, Re di Cenere: due fasi, fuoco, salti, eruzioni.

var active := false
var phase := 1
var _chain := 0
var _last := ""
var _far_t := 0.0
var _erupt_t := 9.0
var fires: Array[Node3D] = []
var _started := false

func _ready() -> void:
	def = {"hp": 1080.0, "poise": 170.0, "dmg": 34.0, "souls": 6000, "wpn": "spadone_re", "wlen": 1.66, "sight": 60.0, "walk": 1.9, "run": 5.2, "reach": 3.4, "rest": [.35, 1.1], "metal": true, "atk": []}
	kind = "king"
	is_boss = true
	build_model("king", "spadone_re", 1.66, 1.62)
	radius = .62
	height = 3.2
	stop_d = 1.0
	add_body(.6, 3.1)
	collision_layer = 4
	collision_mask = 1 | 2
	hp_max = def.hp
	hp = hp_max
	poise = def.poise
	souls_v = def.souls
	add_springs([["cape_l_1", "cape_l_5", .45, .6, 1.0], ["cape_c_1", "cape_c_5", .4, .6, 1.0], ["cape_r_1", "cape_r_5", .45, .6, 1.0], ["tabf_1", "tabf_3", .6, .6, .9], ["tabb_1", "tabb_3", .6, .6, .9]])
	trail = BladeTrail.make(grip, .5, 1.66, Color(1, .60, .35), .55)
	add_child(trail)
	add_to_group("nemici")
	add_child(nav)
	targetable = false
	home = global_position
	home_yaw = rotation.y
	st = "kneel"
	play("kneel", 0.0)
	mesh.set_instance_shader_parameter("ember", .10)

func begin() -> void:
	if _started:
		return
	_started = true
	st = "rise"
	stt = 0.0
	play("rise", .3)
	Sfx.at("boss_grunt", global_position, 2.0, .8)
	Game.camera.boss = true
	await get_tree().create_timer(1.1, false).timeout
	Sfx.music("music_boss", 1.2, -4.0)
	Game.hud.boss(self)
	targetable = true

func think(d: float) -> Vector3:
	var p: Player = Game.player
	var dd := player_d()
	if st == "kneel":
		return Vector3.ZERO
	if p.dead:
		if st != "vinto":
			st = "vinto"
			play("idle", .4)
		return Vector3.ZERO
	match st:
		"rise":
			turn(to_player(), 60, d)
			if ended():
				active = true
				_ready_up(.3)
		"ready":
			turn(to_player(), 200, d)
			if _cd <= 0.0:
				_choose(dd)
				return Vector3.ZERO
			if dd > 7.0:
				return _nav_to(p.global_position, def.run, "run", d)
			var r := to_player().normalized()
			var m: Vector3 = r.cross(Vector3.UP) * _side * .7 + r * clampf(dd - 3.6, -.5, 1.0)
			_vel = _vel.lerp(m.limit_length(1.0) * def.walk, 1 - exp(-5 * d))
			var fwdish := dd > 4.6
			play("walk" if fwdish else "strafe", .3, clampf(_vel.length() / (ev.walk.speed if fwdish else ev.strafe.speed) / mscale, .6, 1.5), false)
			_foot(_vel.length(), 1.2)
			return _vel
		"close":
			_far_t += d
			if dd < 4.2 or _far_t > 1.6:
				_choose(dd)
				return Vector3.ZERO
			_foot(def.run, .6)
			return _nav_to(p.global_position, def.run, "run", d)
		"attack":
			return _boss_attack(d, dd)
		"roar":
			turn(to_player(), 80, d)
			if once("r", e("roar")):
				Sfx.at("roar", global_position, 7.0)
				Game.shake(.9)
				Vfx.ring(global_position, 9.0, .9, 1.4)
				Vfx.embers(global_position + Vector3.UP * 2, 90, 2.4)
				ignite()
				if dd < 5.0:
					p.receive_hit({"dmg": 16.0, "from": global_position, "src": self, "heavy": true, "unblock": true})
				_ring_eruptions()
			if ended():
				_ready_up(.2)
		"hit":
			if ended():
				_ready_up(.1)
		"stagger":
			if ended():
				riposte_open = false
				poise = def.poise
				_ready_up(.0)
		"grabbed":
			if stt > 2.0:
				riposte_open = false
				_ready_up(.3)
	return Vector3.ZERO

func _foot(sp: float, per: float) -> void:
	_step_ph += get_physics_process_delta_time() * 2.0 / per
	if sp > .4 and _step_ph >= 1.0:
		_step_ph = 0.0
		Sfx.at("land", global_position, -5.0, randf_range(.8, .95))
		Vfx.dust(global_position, .6)
		if player_d() < 9.0:
			Game.shake(.10)

func _ready_up(cd: float) -> void:
	st = "ready"
	stt = 0.0
	_cd = cd
	_side = 1.0 if randf() < .5 else -1.0
	play("idle", .3)

func _choose(dd: float) -> void:
	if phase == 1 and hp < hp_max * .56:
		phase = 2
		st = "roar"
		stt = 0.0
		play("roar", .25)
		return
	var o := {}
	if dd < 4.8:
		o = {"combo": 1.2, "slam": .8, "spin": .7, "thrust": .25}
		if fwd().angle_to(to_player()) > 1.4:
			o = {"spin": 2.0, "combo": .4}
	elif dd < 9.0:
		o = {"thrust": 1.1, "slam": .6, "leap": .7, "combo": .3}
	else:
		o = {"leap": 1.0, "thrust": .6, "run": .7}
	if phase == 2:
		o["plunge"] = .55 if dd > 3.5 else .25
		if o.has("leap"):
			o.leap += .3
	o.erase(_last)
	var tot := 0.0
	for k in o:
		tot += o[k]
	var r := randf() * tot
	for k in o:
		r -= o[k]
		if r <= 0.0:
			_last = k
			if k == "run":
				st = "close"
				_far_t = 0.0
			else:
				st = "attack"
				stt = 0.0
				_vel = Vector3.ZERO
				play(k, .2, 1.0 if phase == 1 else 1.10)
				_leap_d = clampf(dd - 2.4, .5, 10.0)
				Sfx.at("boss_grunt", global_position, 0.0, randf_range(.9, 1.1))
			return

var _leap_d := 4.0
func _boss_attack(d: float, dd: float) -> Vector3:
	var wins := []
	for k in ["hit", "hit2", "hit3"]:
		if e(k) != null:
			wins.append(e(k))
	var track := false
	var prev := 0.0
	for w in wins:
		if ct >= prev and ct < w[0] - .20:
			track = true
		prev = w[1] + .05
	if track:
		turn(to_player(), 150 if phase == 1 else 185, d)
	do_sweep([Game.player], {"dmg": def.dmg * float(e("dmg", 1.0)) * (1.12 if phase == 2 else 1.0), "heavy": clip in ["slam", "leap", "spin"] or (clip == "combo" and ct > 2.0)})
	var s: Variant = e("slam")
	if s != null and once("slam", s):
		var tip := (grip.global_transform * Vector3(0, wlen * .85, 0)) * Vector3(1, 0, 1) + Vector3(0, global_position.y, 0)
		Vfx.slam(tip, 1.25 if clip != "combo" else .95, phase == 2)
		var pp: Vector3 = Game.player.global_position
		if clip != "combo" and Vector2(pp.x - tip.x, pp.z - tip.z).length() < 2.7 and Game.player.is_on_floor() and not _hitset.has(Game.player):
			Game.player.receive_hit({"dmg": def.dmg * .7, "from": tip, "src": self, "heavy": true})
		if phase == 2 and clip in ["slam", "combo"]:
			_line(tip, fwd(), 5 if clip == "slam" else 3)
	var c: Variant = e("cast")
	if c != null and once("cast", c):
		Vfx.slam(global_position + fwd() * 1.6, 1.1, true)
		_barrage()
	if ended():
		_chain += 1
		_ready_up(randf_range(.55, 1.25) if phase == 1 else randf_range(.25, .8))
		return Vector3.ZERO
	var v := lunge_v() * .72
	var air: Variant = e("air")
	if in_win(air):
		return fwd() * _leap_d / (air[1] - air[0]) * cspeed
	elif clip == "leap":
		v = 0.0
	if dd < 2.1:
		v = 0.0
	return fwd() * v

func on_swing() -> void:
	Sfx.at("swing_heavy", grip.global_position, 4.0, .85)
	if phase == 2:
		Sfx.at("fire_burst", grip.global_position, -8.0, 1.4)

func ignite() -> void:
	mesh.set_instance_shader_parameter("ember", .85)
	for m in weapon.find_children("*", "MeshInstance3D", true, false):
		m.set_instance_shader_parameter("ember", 1.6)
	trail.queue_free()
	trail = BladeTrail.make(grip, .35, 1.75, Color(1, .36, .08), 1.7, 1.0)
	add_child(trail)
	for i in 4:
		var f := Vfx.flame(grip, Vector3(0, .45 + i * .36, 0), .34, 1.6 if i == 2 else 0.0, false, 9.0)
		fires.append(f)
	Game.level.rage(1.0)

func _line(from: Vector3, dir: Vector3, n: int) -> void:
	for i in n:
		Vfx.eruption(from + dir * (1.9 * (i + 1)), 1.25, .42 + i * .16, 26.0, self)

func _ring_eruptions() -> void:
	for i in 8:
		var a := i / 8.0 * TAU
		Vfx.eruption(global_position + Vector3(cos(a), 0, sin(a)) * 6.0, 1.5, 1.0 + .05 * i, 26.0, self)

func _barrage() -> void:
	for k in 3:
		var pp: Vector3 = Game.player.global_position
		var vel: Vector3 = Game.player.velocity * Vector3(1, 0, 1)
		Vfx.eruption(_in_arena(pp + vel * .45), 1.7, .85, 28.0, self)
		for i in 4:
			var a := randf() * TAU
			Vfx.eruption(_in_arena(pp + Vector3(cos(a), 0, sin(a)) * randf_range(3.2, 7.5)), 1.5, randf_range(.8, 1.15), 28.0, self)
		await get_tree().create_timer(.62, false).timeout
		if dead or Game.player.dead or not is_inside_tree():
			return

func _in_arena(p: Vector3) -> Vector3:
	var c: Vector3 = Game.level.arena
	var o := Vector3(p.x - c.x, 0, p.z - c.z).limit_length(19.0)
	return Vector3(c.x + o.x, c.y, c.z + o.z)

func on_poise_break(_i: Dictionary) -> void:
	stagger()
	Sfx.at("boss_grunt", global_position, 4.0, .75)
	Game.shake(.4)

func grabbed(p: Player) -> void:
	super(p)

func die(i: Dictionary) -> void:
	dead = true
	hp = 0.0
	riposte_open = false
	trail.on = false
	st = "dead"
	collision_layer = 0
	collision_mask = 1
	play("death", .15)
	Sfx.at("roar", global_position, 5.0, .8)
	Game.hitstop(.5, .18)
	Game.shake(.9)
	for f in fires:
		if is_instance_valid(f):
			f.create_tween().tween_property(f, "scale", Vector3.ONE * .01, 1.5)
			f.create_tween().tween_property(f, "level", 0.0, 1.5)
	reward()
	dissolve(3.2, 3.4)
	Game.level.boss_defeated()
