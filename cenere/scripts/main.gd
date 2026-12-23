extends Node
## Flusso: caricamento → titolo → gioco → morte/riposo → finale.

var level: Level
var player: Player
var rig: CameraRig
var hud: CanvasLayer
var menus: CanvasLayer
var playing := false
var _tcam: Camera3D
var _t := 0.0
var _load: Label
var _busy := false

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	Game.main = self
	hud = preload("res://scripts/hud.gd").new()
	add_child(hud)
	menus = preload("res://scripts/menus.gd").new()
	add_child(menus)
	hud.over.modulate.a = 1.0
	_load = Label.new()
	hud._lab(_load, hud.f_ser, 30, Color(.7, .62, .5))
	hud._center(_load, .5)
	_load.text = "Le braci si risvegliano…"
	hud.add_child(_load)
	await get_tree().process_frame
	await get_tree().process_frame
	await _world()
	if Game.bot != "":
		add_child(load("res://scripts/bot.gd").new())
	else:
		title()

func _world() -> void:
	if level:
		level.queue_free()
		Game.player = null
		Game.camera = null
		await get_tree().process_frame
		await get_tree().process_frame
	level = Level.new()
	level.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(level)
	player = Player.new()
	level.add_child(player)
	rig = CameraRig.new()
	level.add_child(rig)
	rig.player = player
	player.cam = rig
	Game.player = player
	player.revive(Level.at(0, -13.5, .1), 0.0)
	player.set_state(Player.S.LOCKED)
	level.spawn_enemies()
	level.place_stain()
	_tcam = Camera3D.new()
	_tcam.fov = 50
	_tcam.far = 900
	level.add_child(_tcam)
	await _warm()

## Mostra una volta tutti gli effetti dietro lo schermo nero, così gli shader sono pronti.
func _warm() -> void:
	var p := Level.at(0, -9, 1.2)
	_tcam.make_current()
	_tcam.look_at_from_position(p + Vector3(0, 1, 5), p)
	await get_tree().process_frame
	Vfx.sparks(p)
	Vfx.blood(p, Vector3.RIGHT)
	Vfx.fireburst(p, .5)
	Vfx.dust(p)
	Vfx.ring(p, 1.0)
	Vfx.warm_ring(p, 1.0, .3)
	Vfx.splat(p, "cracks", Color(0, 0, 0, .2), .5, .1, 1.0)
	for i in 6:
		await get_tree().process_frame
	if DisplayServer.get_name() != "headless":
		await get_tree().create_timer(.4).timeout

func title() -> void:
	playing = false
	hud.shown = false
	player.visible = false
	_load.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	_tcam.make_current()
	menus.title()
	Sfx.music("music_title", 1.0, -3.0)
	Sfx.ambience(true, -14)
	hud.fade(0.0, 2.2)

func _process(d: float) -> void:
	_t += d
	if not playing:
		if _tcam and _tcam.is_current() and Game.bot == "" and is_instance_valid(level):
			var o := Level.at(-1.6 + sin(_t * .05) * .9, -14.6, 2.0 + sin(_t * .08) * .2)
			var az := .27 + sin(_t * .04) * .05
			var el := .395 + sin(_t * .031) * .02
			_tcam.look_at_from_position(o, o + Vector3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)))
		return
	if get_tree().paused:
		return
	# nel browser Esc libera il puntatore senza arrivare al gioco: lo trattiamo come pausa
	if Game.web:
		var cap := Input.mouse_mode == Input.MOUSE_MODE_CAPTURED
		if _was_cap and not cap and not menus.open() and not _busy and not player.dead:
			get_tree().paused = true
			Sfx.muffle(true)
			menus.pause()
		_was_cap = cap
	# interazioni
	var best: Interact = null
	if not player.dead and player.st == Player.S.MOVE and not menus.open() and not _busy:
		var bd := 1e9
		for i: Interact in get_tree().get_nodes_in_group("interazioni"):
			var dd := i.global_position.distance_to(player.global_position)
			if i.enabled and dd < i.r and dd < bd and i.label != "":
				bd = dd
				best = i
	hud.set_prompt(best.label if best else "")
	if best and (Input.is_action_just_pressed("interact") or bot_use):
		bot_use = false
		var b := best
		if b.anim:
			player.interact_anim(func() -> void:
				if is_instance_valid(b):
					b.action.call(), b.global_position)
		else:
			b.action.call()

var bot_use := false
var _was_cap := false

func _input(e: InputEvent) -> void:
	if e.is_action_pressed("pause"):
		if menus.open():
			if playing and get_tree().paused and menus._stack.size() == 1:
				unpause()
			elif menus._stack.size() > 1:
				menus.back()
			get_viewport().set_input_as_handled()
		elif playing and not player.dead and not _busy:
			get_tree().paused = true
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
			Sfx.muffle(true)
			menus.pause()
			get_viewport().set_input_as_handled()
	elif playing and not menus.open() and e is InputEventMouseButton and e.pressed and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED and Game.bot == "":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		get_viewport().set_input_as_handled()

func _notification(w: int) -> void:
	if w == NOTIFICATION_APPLICATION_FOCUS_OUT and playing and not menus.open() and not get_tree().paused and Game.bot == "" and player and not player.dead and not _busy:
		get_tree().paused = true
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		menus.pause()

func unpause() -> void:
	menus.close_all()
	Sfx.muffle(false)
	get_tree().paused = false
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func start(fresh: bool) -> void:
	if _busy:
		return
	_busy = true
	menus.close_all()
	Sfx.music("", 1.5)
	await hud.fade(1.0, 1.2)
	if fresh:
		Game.new_data()
		Game.save_game()
	else:
		Game.load_game()
	_load.visible = true
	await _world()
	_load.visible = false
	var first := fresh
	if first:
		player.revive(Level.at(0, -13.5, .1), PI if false else 0.0)
	else:
		_to_fire()
	begin()
	if first:
		Game.lore.emit("Alzati, senza nome. Il falò ti aspetta.")
	_busy = false

func begin() -> void:
	playing = true
	hud.shown = true
	player.visible = true
	player.to_move()
	rig.cam.make_current()
	rig.snap()
	if Game.bot == "":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	Sfx.music("music_ambient", 3.0, -7.0)
	Sfx.ambience(true)
	level._area = ""
	level._t = 5.0
	if Game.flag("boss"):
		level._final_fire()
	hud.fade(0.0, 1.6)

func _to_fire() -> void:
	var f: Dictionary = level.fires[Game.data.fire]
	var o := Vector3(0, .1, 1.9) if Game.data.fire == "cimitero" else Vector3(1.9, .1, .5)
	var p: Vector3 = f.pos + o
	var t: Vector3 = f.pos - p
	player.revive(p, atan2(-t.x, -t.z))
	level._safe = p

func use_fire(id: String) -> void:
	var f: Dictionary = level.fires[id]
	if f.flame == null:
		player.interact_anim(func() -> void: level.light_fire(id), f.pos)
		Game.data.fire = id
		Game.save_game()
		return
	_busy = true
	Game.data.fire = id
	var t: Vector3 = f.pos - player.global_position
	player.rotation.y = atan2(-t.x, -t.z)
	player.rest(true)
	rig.target = null
	Sfx.ui("heal", -6, .8)
	await get_tree().create_timer(1.3).timeout
	await hud.fade(1.0, .5)
	level.spawn_enemies()
	player.refresh_stats(true)
	Game.save_game()
	await get_tree().create_timer(.25).timeout
	await hud.fade(0.0, .6)
	if Game.bot == "":
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	menus.bonfire(f.title)
	_busy = false

func leave_fire() -> void:
	menus.close_all()
	if Game.bot == "":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	player.rest(false)

func travel(id: String) -> void:
	menus.close_all()
	_busy = true
	await hud.fade(1.0, .8)
	Game.data.fire = id
	_to_fire()
	level.spawn_enemies()
	Game.save_game()
	if Game.bot == "":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	await hud.fade(0.0, 1.0)
	_busy = false

func enter_fog() -> void:
	if _busy:
		return
	_busy = true
	level.fog_i.enabled = false
	Sfx.at("fog_gate", player.global_position, 2.0)
	player.set_state(Player.S.LOCKED)
	player.play("walk", .3, 1.0)
	rig.target = null
	var a := Level.at(0, 107.4, 4.02)
	var b := Level.at(0, 112.6, 4.02)
	var y0 := player.rotation.y
	var p0 := player.global_position
	var t := create_tween().set_process_mode(Tween.TWEEN_PROCESS_PHYSICS)
	t.tween_method(func(k: float) -> void:
		player.global_position = p0.lerp(a, minf(k * 4.0, 1.0)) if k < .25 else a.lerp(b, (k - .25) / .75)
		player.rotation.y = lerp_angle(y0, 0.0, minf(k * 4.0, 1.0)), 0.0, 1.0, 4.2)
	var c := create_tween()
	c.tween_method(func(k: float) -> void: rig.yaw = lerp_angle(rig.yaw, 0.0, k), 0.0, 1.0, 1.5)
	await t.finished
	player.to_move()
	_busy = false
	level.start_boss()

func player_died() -> void:
	_busy = true
	Sfx.music("", 1.2)
	Sfx.ui("death", 0)
	Engine.time_scale = 1.0
	await get_tree().create_timer(1.1).timeout
	hud.big("SEI MORTO", Color(.62, .07, .05), 2.6)
	await get_tree().create_timer(3.4).timeout
	await hud.fade(1.0, 1.1)
	hud.clear_boss()
	rig.boss = false
	_to_fire()
	level.spawn_enemies()
	level.place_stain()
	Game.save_game()
	Sfx.music("music_ambient", 3.0, -7.0)
	await get_tree().create_timer(.5).timeout
	_busy = false
	hud.fade(0.0, 1.2)

func ending() -> void:
	_busy = true
	Game.save_game()
	Vfx.fireburst(player.global_position + player.fwd() * 1.5 + Vector3.UP * .5, 1.6)
	Sfx.ui("bonfire_lit", 2)
	Sfx.music("music_title", 3.0, -2.0)
	await get_tree().create_timer(1.8).timeout
	await hud.fade(1.0, 2.5)
	playing = false
	hud.shown = false
	hud.over.modulate.a = 0.0
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	menus.ending()
	_busy = false

func to_title() -> void:
	Game.save_game()
	menus.close_all()
	get_tree().paused = false
	Sfx.muffle(false)
	await hud.fade(1.0, .8)
	playing = false
	hud.clear_boss()
	await _world()
	title()
