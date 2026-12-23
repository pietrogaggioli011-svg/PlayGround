class_name Enemy
extends Fighter
## Macchina a stati: riposo → allerta → inseguimento → studio (gira attorno) → attacco → recupero.

const DEF := {
	"hollow": {"hp": 74.0, "poise": 10.0, "dmg": 21.0, "souls": 60, "wpn": "spada_rugginosa", "wlen": .70, "sight": 13.0, "walk": 1.0, "run": 3.4, "reach": 1.75, "rest": [.7, 1.9], "atk": [["atk_a", 2.6, 1.0], ["atk_b", 3.0, .8]], "metal": false},
	"halberdier": {"hp": 215.0, "poise": 58.0, "dmg": 29.0, "souls": 260, "wpn": "alabarda", "wlen": 1.42, "sight": 15.0, "walk": 1.15, "run": 3.1, "reach": 2.4, "rest": [.6, 1.5], "atk": [["atk_a", 3.3, 1.0], ["atk_b", 4.6, .9], ["atk_c", 3.5, .7]], "metal": true},
}
var def := {}
var st := "idle"
var stt := 0.0
var home := Vector3.ZERO
var home_yaw := 0.0
var sitting := false
var targetable := true
var riposte_open := false
var poise := 10.0
var _poise_t := 0.0
var nav := NavigationAgent3D.new()
var _cd := 0.0
var _side := 1.0
var _knock := Vector3.ZERO
var _vel := Vector3.ZERO
var _react := 0.0
var _lost := 0.0
var hp_show := 0.0
var souls_v := 0
var is_boss := false
var stop_d := 1.2

func setup(k: String) -> Enemy:
	kind = k
	return self

func _ready() -> void:
	def = DEF[kind]
	build_model(kind, def.wpn, def.wlen)
	add_body(.36, 1.8)
	collision_layer = 4
	collision_mask = 1 | 2 | 4
	hp_max = def.hp
	hp = hp_max
	poise = def.poise
	souls_v = def.souls
	if kind == "halberdier":
		height = 1.95
		add_springs([["tabf_1", "tabf_3", .7, .6, .8], ["tabb_1", "tabb_3", .7, .6, .8]])
	trail = BladeTrail.make(grip, def.wlen * .45, def.wlen, Color(1, .84, .7), .32)
	add_child(trail)
	add_to_group("nemici")
	nav.path_desired_distance = .6
	nav.target_desired_distance = .8
	add_child(nav)
	home = global_position
	home_yaw = rotation.y
	_side = 1.0 if randf() < .5 else -1.0
	_go("sit" if sitting else "idle")
	ap.seek(randf() * 2.0)

func _go(s: String) -> void:
	st = s
	stt = 0.0
	match s:
		"sit": play("sit", .2)
		"idle", "alert": play("idle", .25)

func player_d() -> float:
	var p := Game.player.global_position - global_position
	return Vector2(p.x, p.z).length()

func to_player() -> Vector3:
	var t := Game.player.global_position - global_position
	t.y = 0
	return t

func sees() -> bool:
	var p: Player = Game.player
	if p.dead:
		return false
	var dd := player_d()
	if absf(p.global_position.y - global_position.y) > 3.2 or dd > def.sight:
		return false
	var hear := 2.4 if p._speed < 2.0 else 5.0 if p._speed < 4.6 else 8.0
	if dd > hear and fwd().angle_to(to_player()) > 1.15:
		return false
	if sitting and st == "sit" and dd > 5.5:
		return false
	return _clear(global_position + Vector3.UP * 1.6, p.global_position + Vector3.UP * 1.3)

func alert_now() -> void:
	if st in ["idle", "sit", "return"]:
		_go("alert")
		_react = randf_range(.25, .5)

func _physics_process(d: float) -> void:
	super(d)
	stt += d
	_cd -= d
	hp_show = maxf(hp_show - d, 0.0)
	if Game.player == null:
		return
	_poise_t -= d
	if _poise_t <= 0.0:
		poise = minf(poise + def.poise * d * .5, def.poise)
	var v := Vector3.ZERO
	if not dead:
		v = think(d)
	_knock *= exp(-6.0 * d)
	apply_motion(v + _knock, d)

func think(d: float) -> Vector3:
	var p: Player = Game.player
	var dd := player_d()
	match st:
		"idle", "sit":
			if sees():
				_go("alert")
				_react = randf_range(.25, .5)
				for o in get_tree().get_nodes_in_group("nemici"):
					if o != self and o.global_position.distance_to(global_position) < 6.5:
						o.alert_now()
		"alert":
			turn(to_player(), 260, d)
			if once("voce", .05):
				Sfx.at("hollow_grunt", global_position, -4.0, .8 if kind == "halberdier" else 1.0)
			if stt > _react + (.5 if sitting else 0.0):
				sitting = false
				_go("chase")
		"chase":
			if p.dead or dd > def.sight * 1.9 or global_position.distance_to(home) > 34.0:
				_go("return")
				return Vector3.ZERO
			if dd < def.reach + 1.2 and _clear(global_position + Vector3.UP, p.global_position + Vector3.UP):
				_go("strafe")
				_cd = randf_range(.1, .7)
				return Vector3.ZERO
			return _nav_to(p.global_position, def.run, "run", d)
		"strafe":
			turn(to_player(), 240, d)
			if p.dead:
				_go("return")
				return Vector3.ZERO
			if dd > def.reach + 3.0:
				_go("chase")
				return Vector3.ZERO
			if _cd <= 0.0 and fwd().angle_to(to_player()) < .6 and Game.level.token(self):
				if _pick(dd):
					return Vector3.ZERO
			var r := to_player().normalized()
			var dir := r.cross(Vector3.UP) * _side
			if stt > 2.2:
				stt = 0.0
				_side = -_side if randf() < .6 else _side
			var want: float = def.reach + (.2 if _cd < .4 else 1.0)
			var rad := clampf(dd - want, -1.0, 1.0)
			var m: Vector3 = dir * .8 + r * rad * 1.3
			_vel = _vel.lerp(m.limit_length(1.0) * def.walk * 1.25, 1 - exp(-6 * d))
			play("walk" if rad > .5 else "strafe", .25, clampf(_vel.length() / ev.strafe.speed, .6, 1.7), false)
			steps(_vel.length(), 1.0, -17.0)
			return _vel
		"attack":
			return attack_step(d)
		"recover":
			if stt > .25:
				_go("strafe")
				_cd = randf_range(def.rest[0], def.rest[1])
		"hit":
			if ended():
				_go("strafe")
				_cd = randf_range(.0, .5)
		"stagger":
			if ended():
				riposte_open = false
				poise = def.poise
				_go("strafe")
				_cd = .2
		"grabbed":
			if stt > 1.7:
				_go("strafe")
				riposte_open = false
				poise = def.poise
		"return":
			if sees() and global_position.distance_to(home) < 26.0:
				_go("chase")
				return Vector3.ZERO
			if global_position.distance_to(home) < 1.2:
				_go("idle")
				return Vector3.ZERO
			return _nav_to(home, def.walk * 1.3, "walk", d)
	return Vector3.ZERO

func _pick(dd: float) -> bool:
	var tot := 0.0
	var ok := []
	for a in def.atk:
		if dd <= a[1]:
			ok.append(a)
			tot += a[2]
	if ok.is_empty():
		_cd = .2
		return false
	var r := randf() * tot
	for a in ok:
		r -= a[2]
		if r <= 0.0:
			start_attack(a[0])
			return true
	return false

func start_attack(c: String, sp := 1.0) -> void:
	st = "attack"
	stt = 0.0
	_vel = Vector3.ZERO
	play(c, .15, sp)
	Sfx.at("hollow_grunt", global_position, -9.0, .75 if kind == "halberdier" else 1.05)

func attack_step(d: float) -> Vector3:
	var h: Variant = e("hit")
	var t0: float = h[0] if h else 0.0
	if ct < t0 - .16:
		turn(to_player(), 170, d)
	elif e("hit2") != null and ct > h[1] and ct < e("hit2")[0] - .16:
		turn(to_player(), 170, d)
	do_sweep([Game.player], {"dmg": def.dmg * float(e("dmg", 1.0)), "heavy": e("slam") != null})
	var s: Variant = e("slam")
	if s != null and once("slam", s):
		Vfx.slam((grip.global_transform * Vector3(0, wlen, 0)) * Vector3(1, 0, 1) + Vector3(0, global_position.y, 0), .7 * mscale)
	if ended():
		finish_attack()
		return Vector3.ZERO
	var v := lunge_v()
	if player_d() < stop_d + radius:
		v = 0.0
	return fwd() * v

func finish_attack() -> void:
	Game.level.release(self)
	_go("recover")
	play("idle", .3)

func _nav_to(p: Vector3, sp: float, c: String, d: float) -> Vector3:
	if nav.target_position.distance_to(p) > .5:
		nav.target_position = p
	var n := nav.get_next_path_position()
	var dir := n - global_position
	dir.y = 0
	if dir.length() < .05 or nav.is_navigation_finished():
		dir = p - global_position
		dir.y = 0
	dir = dir.normalized()
	for o: Node3D in get_tree().get_nodes_in_group("nemici"):
		if o != self and not o.dead:
			var a := global_position - o.global_position
			a.y = 0
			if a.length() < 1.6 and a.length() > .01:
				dir += a.normalized() * (1.6 - a.length()) * .7
	dir = dir.normalized()
	turn(dir, 420, d)
	_vel = _vel.lerp(dir * sp, 1 - exp(-7 * d))
	var s: float = clampf(_vel.length() / ev[c].speed, .5, 2.0)
	play(c, .22, s, false)
	steps(_vel.length(), ev[c].len / s, -13.0, "step_dirt" if on_dirt() else "step")
	return _vel

# ------------------------------------------------------------------ danni
func parried() -> bool:
	if st != "attack" or is_boss and e("slam") != null and clip != "combo":
		return false
	stagger()
	return true

func stagger() -> void:
	Game.level.release(self)
	if trail:
		trail.on = false
	st = "stagger"
	stt = 0.0
	riposte_open = true
	play("stagger", .08)

func grabbed(p: Player) -> void:
	st = "grabbed"
	stt = 0.0
	var t := p.global_position - global_position
	rotation.y = atan2(-t.x, -t.z)

func receive_hit(i: Dictionary) -> String:
	if dead or not targetable:
		return "none"
	hp -= i.dmg
	hp_show = 6.0
	var pt: Vector3 = i.point
	Vfx.blood(pt, i.dir, 1.0 + (.8 if i.get("heavy", false) or i.get("riposte", false) else 0.0))
	Sfx.at("hit_flesh", pt, 1.0)
	if def.metal:
		Sfx.at("hit_metal", pt, -4.0)
		Vfx.sparks(pt, i.dir + Vector3.UP * .4, .6)
	flash_v = 1.0
	mesh.set_instance_shader_parameter("flash", 1.0)
	Game.hud.damage(self, i.dmg)
	if hp <= 0.0:
		die(i)
		return "hit"
	if i.get("riposte", false):
		riposte_open = false
		poise = def.poise
		play("hit", .05, .55)
		st = "grabbed"
		stt = .6
		_knock = i.dir * 2.0
		return "hit"
	if st == "stagger":
		return "hit"
	poise -= i.poise
	_poise_t = 3.0
	if poise <= 0.0:
		poise = def.poise
		on_poise_break(i)
	elif st in ["idle", "sit", "alert", "return"]:
		sitting = false
		_go("chase")
	return "hit"

func on_poise_break(i: Dictionary) -> void:
	Game.level.release(self)
	if trail:
		trail.on = false
	_knock = i.dir * (3.0 if kind == "hollow" else 1.6)
	_knock.y = 0
	st = "hit"
	stt = 0.0
	sitting = false
	play("hit", .05)
	if randf() < .5:
		Sfx.at("hollow_grunt", global_position, -6.0, .8 if kind == "halberdier" else 1.1)

func die(i: Dictionary) -> void:
	dead = true
	hp = 0.0
	riposte_open = false
	Game.level.release(self)
	if trail:
		trail.on = false
	st = "dead"
	collision_layer = 0
	collision_mask = 1
	_knock = i.dir * 2.4
	_knock.y = 0
	play("death", .08)
	Sfx.at("hollow_death", global_position, -2.0, .78 if kind == "halberdier" else 1.0)
	reward()
	dissolve(clip_len() + .6, 2.4)

func reward() -> void:
	var s := souls_v
	get_tree().create_timer(.5, false).timeout.connect(func() -> void:
		if Game.level:
			Vfx.wisps(global_position + Vector3.UP * .7, s)
			Sfx.at("souls", global_position, -4.0))
	get_tree().create_timer(1.6, false).timeout.connect(func() -> void: Game.souls += s)
