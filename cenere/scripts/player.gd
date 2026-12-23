class_name Player
extends Fighter
## Il Cavaliere: movimento, resistenza, combo, schivata, guardia, parata, fiaschetta.

enum S { MOVE, ATTACK, ROLL, PARRY, DRINK, HIT, KNOCK, DEAD, REST, ACT, RIPOSTE, LOCKED }
const COST := {"atk1": 17.0, "atk2": 17.0, "atk3": 22.0, "heavy": 32.0, "run_atk": 22.0, "riposte": 0.0}
const DMG := {"atk1": 1.0, "atk2": 1.05, "atk3": 1.35, "heavy": 1.95, "run_atk": 1.2, "riposte": 4.2}
const POISE := {"atk1": 20.0, "atk2": 20.0, "atk3": 32.0, "heavy": 55.0, "run_atk": 26.0, "riposte": 0.0}

var st := S.MOVE
var stamina := 100.0
var st_max := 100.0
var _st_wait := 0.0
var _buf := ""
var _buf_t := 0.0
var cam: CameraRig
var shield: Node3D
var flask: Node3D
var overlay: PoseOverlay
var blocking := false
var _roll_dir := Vector3.FORWARD
var _speed := 0.0
var _vel := Vector3.ZERO
var _inv := 0.0
var _press_dodge := -1.0
var _heal_left := 0.0
var _rip: Fighter
var _act_cb: Callable
var _knock := Vector3.ZERO
var exhausted := false
var god := false
var bot_dir := Vector3.INF
var bot_sprint := false
var bot_block := false

func _ready() -> void:
	build_model("knight", "spada_lunga", 1.0)
	add_body(.34, 1.78)
	collision_layer = 2
	collision_mask = 1 | 4
	shield = load("res://assets/models/scudo.glb").instantiate()
	var sa := attach("shield_l")
	sa.add_child(shield)
	shield.rotation.z = PI / 2.0
	flask = load("res://assets/models/fiaschetta.glb").instantiate()
	grip.add_child(flask)
	flask.visible = false
	overlay = PoseOverlay.new()
	skel.add_child(overlay)
	overlay.setup(ap.get_animation("block"), ["clavicle_l", "upperarm_l", "lowerarm_l", "hand_l", "clavicle_r", "upperarm_r", "lowerarm_r", "hand_r", "spine_02", "spine_03"])
	add_springs([["cape_l_1", "cape_l_5", .55, .55, .85], ["cape_c_1", "cape_c_5", .5, .55, .85], ["cape_r_1", "cape_r_5", .55, .55, .85], ["tabf_1", "tabf_3", .7, .6, .8], ["tabb_1", "tabb_3", .7, .6, .8]])
	trail = BladeTrail.make(grip, .35, 1.0, Color(.80, .86, 1.0), .5)
	add_child(trail)
	var lamp := OmniLight3D.new()
	lamp.light_color = Color(1, .86, .72)
	lamp.light_energy = .75
	lamp.omni_range = 7.5
	lamp.omni_attenuation = 1.4
	lamp.light_specular = .6
	lamp.light_volumetric_fog_energy = 0.0
	lamp.position = Vector3(.8, 2.5, 1.7)
	add_child(lamp)
	refresh_stats(true)
	play("idle", 0.0)

func refresh_stats(full := false) -> void:
	hp_max = Game.max_hp()
	st_max = Game.max_st()
	if full:
		hp = hp_max
		stamina = st_max
		Game.data.estus = Game.data.estus_max

func _unhandled_input(ev2: InputEvent) -> void:
	if st == S.DEAD or st == S.REST or st == S.LOCKED or st == S.ACT:
		return
	for a in ["attack", "heavy", "parry", "heal"]:
		if ev2.is_action_pressed(a):
			press(a)
	if ev2.is_action_pressed("roll"):
		press("roll")
	if ev2.is_action_pressed("dodge_pad"):
		_press_dodge = 0.0
	if ev2.is_action_released("dodge_pad"):
		if _press_dodge >= 0.0 and _press_dodge < .24:
			press("roll")
		_press_dodge = -1.0
	if ev2.is_action_pressed("lock"):
		cam.toggle()

func press(a: String) -> void:
	_buf = a
	_buf_t = .42

func wish() -> Vector3:
	if bot_dir != Vector3.INF:
		return bot_dir
	var v := Input.get_vector("move_l", "move_r", "move_f", "move_b")
	if v.length() > 1.0:
		v = v.normalized()
	return cam.flat_basis() * Vector3(v.x, 0, v.y)

func use_st(v: float) -> void:
	stamina -= v
	_st_wait = .75
	if stamina <= 0.0:
		stamina = maxf(stamina, -25.0)
		_st_wait = 1.25

func can_act() -> bool: return stamina > 1.0

func set_state(s: S) -> void:
	st = s
	if s != S.DRINK:
		flask.visible = false
		weapon.visible = true
	collision_mask = 1 if s == S.ROLL or s == S.RIPOSTE else 1 | 4

func _physics_process(d: float) -> void:
	super(d)
	_buf_t -= d
	if _buf_t <= 0.0:
		_buf = ""
	if _press_dodge >= 0.0:
		_press_dodge += d
	_inv = maxf(_inv - d, 0.0)
	_st_wait -= d
	var sprinting := false
	var w := wish()
	var tgt := cam.target if cam else null
	var want_block := (Input.is_action_pressed("block") and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED or bot_block) and st == S.MOVE and stamina > 0.0
	blocking = want_block
	overlay.weight = move_toward(overlay.weight, 1.0 if blocking else 0.0, d * 9.0)
	var v := Vector3.ZERO
	match st:
		S.MOVE:
			if _try_buffer(w):
				pass
			else:
				sprinting = _move(d, w, tgt)
				v = _vel
		S.ATTACK:
			_vel = Vector3.ZERO
			if ct < float(e("hit")[0]) - .06:
				var to := w
				if tgt:
					to = tgt.global_position - global_position
				elif w.length() < .2:
					to = _assist()
				to.y = 0
				face(to, 9.0 if tgt else 6.0, d)
			v = fwd() * lunge_v()
			if tgt and _flat(tgt) < tgt.radius + .75:
				v = Vector3.ZERO
			do_sweep(get_tree().get_nodes_in_group("nemici"), {"dmg": Game.damage() * DMG[clip], "poise": POISE[clip], "heavy": e("heavy", 0) >= 2})
			if ct >= e("cancel") and _try_buffer(w):
				pass
			elif ct >= e("cancel") + .12 and w.length() > .3 or ended():
				to_move()
		S.ROLL:
			v = _roll_dir * lunge_v()
			if clip == "roll":
				face(_roll_dir, 22.0, d)
				if once("land", .52):
					Vfx.dust(global_position, .5)
			if ct >= e("cancel") and _try_buffer(w):
				pass
			elif ct >= e("cancel") + .06 and w.length() > .3 or ended():
				to_move()
		S.PARRY:
			if tgt:
				face(tgt.global_position - global_position, 12.0, d)
			if ct >= e("cancel") and _try_buffer(w) or ended():
				if st == S.PARRY:
					to_move()
		S.DRINK:
			_move_slow(d, w, tgt)
			v = _vel
			if once("sip", e("sip")):
				if Game.data.estus > 0:
					Game.data.estus -= 1
					_heal_left = hp_max * .46
					Vfx.heal(self)
					Sfx.at("heal", global_position, -6.0)
			if ct >= e("cancel") and _try_buffer(w) or ended():
				if st == S.DRINK:
					to_move()
		S.HIT:
			_knock *= exp(-6.0 * d)
			v = _knock
			if ct > .40 and _try_buffer(w):
				pass
			elif ended():
				to_move()
		S.KNOCK:
			_knock *= exp(-3.2 * d)
			v = _knock
			if ended():
				_inv = .35
				to_move()
		S.ACT:
			if clip == "touch" and once("act", e("act")) and _act_cb.is_valid():
				_act_cb.call()
			if ended() and st == S.ACT:
				to_move()
		S.RIPOSTE:
			if is_instance_valid(_rip):
				face(_rip.global_position - global_position, 20.0, d)
				if _flat(_rip) > _rip.radius + .85:
					v = fwd() * lunge_v()
				if once("stab", e("hit")[0]):
					var i := {"dmg": Game.damage() * DMG.riposte, "poise": 0.0, "riposte": true, "src": self, "from": global_position, "point": _rip.global_position + Vector3.UP * _rip.height * .6, "dir": fwd()}
					_rip.receive_hit(i)
					Sfx.at("riposte", global_position, 2.0)
					Game.hitstop(.13)
					Game.shake(.6)
					Game.rumble(.6, 1.0, .25)
			if ct >= e("cancel") and _try_buffer(w) or ended():
				if st == S.RIPOSTE:
					to_move()
	# resistenza e cura
	if _st_wait <= 0.0 and not sprinting:
		stamina = minf(stamina + (46.0 * (.35 if blocking else 1.0)) * d, st_max)
	if _heal_left > 0.0 and not dead:
		var h := minf(_heal_left, hp_max * .8 * d)
		_heal_left -= h
		hp = minf(hp + h, hp_max)
	if st != S.LOCKED and st != S.REST:
		apply_motion(v, d)
	if global_position.y < -14.0 and not dead:
		hp = 0.0
		die()

func _flat(t: Node3D) -> float:
	return Vector2(t.global_position.x - global_position.x, t.global_position.z - global_position.z).length()

func _assist() -> Vector3:
	var best := Vector3.ZERO
	var bd := 3.2
	for n: Fighter in get_tree().get_nodes_in_group("nemici"):
		if n.dead:
			continue
		var to := n.global_position - global_position
		if to.length() < bd and fwd().angle_to(Vector3(to.x, 0, to.z)) < 1.0:
			bd = to.length()
			best = to
	return best

func to_move() -> void:
	set_state(S.MOVE)
	_vel = Vector3.ZERO
	play("idle", .2)

func _try_buffer(w: Vector3) -> bool:
	if _buf == "":
		return false
	var a := _buf
	match a:
		"attack", "heavy":
			if not can_act():
				return false
			_buf = ""
			blocking = false
			if a == "attack" and _find_riposte():
				set_state(S.RIPOSTE)
				_inv = 1.7
				play("riposte", .08)
				_rip.grabbed(self)
				return true
			var c := "heavy" if a == "heavy" else "atk1"
			if a == "attack":
				if st == S.ATTACK:
					c = {"atk1": "atk2", "atk2": "atk3", "atk3": "atk1", "run_atk": "atk2", "heavy": "atk2"}.get(clip, "atk1")
				elif st == S.MOVE and _speed > 4.8:
					c = "run_atk"
			set_state(S.ATTACK)
			use_st(COST[c])
			play(c, .09 if c != "run_atk" else .06)
			if w.length() > .3 and cam.target == null:
				rotation.y = lerp_angle(rotation.y, atan2(-w.x, -w.z), .6)
			return true
		"roll":
			if not can_act():
				return false
			_buf = ""
			set_state(S.ROLL)
			if w.length() > .25:
				_roll_dir = w.normalized()
				use_st(19.0)
				play("roll", .05)
				Sfx.at("roll", global_position, -5.0)
			else:
				_roll_dir = fwd()
				use_st(11.0)
				play("backstep", .05)
				Sfx.at("step", global_position, -4.0)
			return true
		"parry":
			if not can_act():
				return false
			_buf = ""
			set_state(S.PARRY)
			use_st(9.0)
			play("parry", .05)
			Sfx.at("swing", global_position, -10.0, .85)
			return true
		"heal":
			_buf = ""
			if Game.data.estus <= 0:
				Sfx.ui("ui_no", -6)
				return false
			set_state(S.DRINK)
			play("drink", .15)
			weapon.visible = false
			flask.visible = true
			Sfx.at("drink", global_position, -6.0)
			return true
	return false

func _find_riposte() -> bool:
	for n: Fighter in get_tree().get_nodes_in_group("nemici"):
		if n.dead or not n.riposte_open:
			continue
		var to := n.global_position - global_position
		if _flat(n) < n.radius + 1.9 and fwd().angle_to(Vector3(to.x, 0, to.z)) < 1.3:
			_rip = n
			return true
	return false

func _move(d: float, w: Vector3, tgt: Fighter) -> bool:
	var L := w.length()
	var held := bot_sprint or Input.is_action_pressed("sprint") or _press_dodge > .24
	if stamina <= 0.0:
		exhausted = true
	elif stamina > 22.0:
		exhausted = false
	var sprint := held and L > .5 and not blocking and not exhausted
	if sprint:
		use_st(11.0 * d)
		_st_wait = .45
	var sp := 0.0
	if L > .12:
		sp = 5.9 if sprint else (1.5 if L < .5 or Input.is_action_pressed("walk") else 3.65)
		if blocking:
			sp = minf(sp, 2.1)
	var dir := w.normalized() if L > .12 else Vector3.ZERO
	var strafe := tgt != null and not sprint
	if strafe:
		var to := tgt.global_position - global_position
		to.y = 0
		face(to, 13.0, d)
		sp = minf(sp, 3.0)
	elif L > .12:
		face(dir, 12.0, d)
	_vel = _vel.lerp(dir * sp, 1 - exp(-(14.0 if L > .1 else 11.0) * d))
	_speed = _vel.length()
	if _speed < .35:
		play("idle", .22, 1.0, false)
		steps(0, 1)
		return sprint
	if strafe:
		var l := global_basis.inverse() * _vel
		var c := "jog_f"
		if absf(l.x) > absf(l.z) * 1.05:
			c = "jog_r" if l.x > 0 else "jog_l"
		elif l.z > 0:
			c = "jog_b"
		var s: float = clampf(_speed / ev[c].speed, .5, 1.75)
		play(c, .18, s, false)
		steps(_speed, ev[c].len / s, -13.0, "step_dirt" if on_dirt() else "step")
	else:
		var c := "sprint" if _speed > 4.8 else "jog" if _speed > 2.2 else "walk"
		var s: float = clampf(_speed / ev[c].speed, .6, 1.6)
		play(c, .2, s, false)
		steps(_speed, ev[c].len / s, -11.0 if c != "sprint" else -7.0, "step_dirt" if on_dirt() else "step")
	return sprint

func _move_slow(d: float, w: Vector3, tgt: Fighter) -> void:
	if tgt:
		face(tgt.global_position - global_position, 6.0, d)
	elif w.length() > .2:
		face(w, 5.0, d)
	_vel = _vel.lerp(w * .9, 1 - exp(-8 * d))

# ------------------------------------------------------------------ danni
func receive_hit(i: Dictionary) -> String:
	if dead or st == S.REST or st == S.LOCKED or st == S.ACT or st == S.RIPOSTE:
		return "none"
	if _inv > 0.0 or (st == S.ROLL and in_win(e("iframe"))) or st == S.KNOCK:
		return "iframe"
	var to: Vector3 = i.from - global_position
	to.y = 0
	var front := fwd().angle_to(to) < 1.35
	var un: bool = i.get("unblock", false)
	if st == S.PARRY and in_win(e("parry")) and front and not un and i.src.has_method("parried") and i.src.parried():
		Vfx.sparks(global_position + Vector3.UP * 1.3 + fwd() * .55, -to.normalized() + Vector3.UP, 2.2)
		Sfx.at("parry", global_position, 3.0)
		Game.hitstop(.16)
		Game.shake(.45)
		Game.rumble(.4, .9, .2)
		_inv = .5
		ct = maxf(ct, e("cancel"))
		return "parry"
	var dmg: float = i.dmg
	if blocking and front and not un:
		use_st(dmg * (1.0 if not i.get("heavy", false) else 1.35))
		Vfx.sparks(global_position + Vector3.UP * 1.2 + to.normalized() * .55, to.normalized() + Vector3.UP * .6, 1.0)
		Sfx.at("block", global_position, 0.0)
		Game.shake(.28)
		Game.rumble(.3, .4, .12)
		_knock = -to.normalized() * 2.6
		if stamina > 0.0:
			set_state(S.HIT)
			play("block_hit", .05)
			ct = .0
			return "block"
		dmg *= .55
	if not god:
		hp -= dmg
	_heal_left = 0.0
	Vfx.blood(i.get("point", global_position + Vector3.UP * 1.2), i.get("dir", -to.normalized()), 1.2)
	Sfx.at("hit_flesh", global_position, 0.0)
	Sfx.at("hit_metal", global_position, -9.0, .8)
	Sfx.at("player_hurt", global_position, -6.0, randf_range(.94, 1.06))
	Game.shake(.5 if not i.get("heavy", false) else .75)
	Game.rumble(.5, .8, .2)
	Game.hud.hurt(dmg / hp_max)
	flash_v = .6
	if trail:
		trail.on = false
	if hp <= 0.0:
		die()
		return "hit"
	if i.get("heavy", false):
		rotation.y = atan2(-to.x, -to.z)
		_knock = -to.normalized() * 7.0
		set_state(S.KNOCK)
		play("knock", .05)
	else:
		_knock = -to.normalized() * 3.4
		set_state(S.HIT)
		_inv = .38
		play("hit", .05)
	return "hit"

func die() -> void:
	if dead:
		return
	dead = true
	hp = 0.0
	set_state(S.DEAD)
	if trail:
		trail.on = false
	play("death", .1)
	Game.data.deaths += 1
	Game.level.on_player_death()

func interact_anim(cb: Callable, look := Vector3.INF) -> void:
	set_state(S.ACT)
	_act_cb = cb
	_vel = Vector3.ZERO
	if look != Vector3.INF:
		var t := look - global_position
		rotation.y = atan2(-t.x, -t.z)
	play("touch", .15)

func busy() -> bool: return st != S.MOVE

func rest(on: bool) -> void:
	if on:
		set_state(S.REST)
		_vel = Vector3.ZERO
		play("sit", .25)
		await get_tree().create_timer(1.4, false).timeout
		if st == S.REST:
			play("sit_idle", .3)
	else:
		play("stand", .2)
		await get_tree().create_timer(1.1, false).timeout
		if st == S.REST:
			to_move()

func on_hit(t: Fighter, r: String, i: Dictionary) -> void:
	if r == "none":
		return
	var h: bool = i.heavy or clip == "atk3"
	Game.hitstop(.085 if h else .05)
	Game.shake(.36 if h else .2)
	Game.rumble(.25, .55 if h else .3, .1)

func revive(pos: Vector3, yaw: float) -> void:
	dead = false
	global_position = pos
	rotation.y = yaw
	velocity = Vector3.ZERO
	reset_physics_interpolation()
	refresh_stats(true)
	_buf = ""
	_heal_left = 0.0
	to_move()
	cam.snap()
	if springs:
		springs.reset()
