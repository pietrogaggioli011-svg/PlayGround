class_name CameraRig
extends Node3D
## Camera in terza persona con aggancio del bersaglio, collisione e vibrazione.
var cam := Camera3D.new()
var player: Node3D
var target: Fighter
var yaw := 0.0
var pitch := -.18
var dist := 3.9
var _len := 3.9
var _pos := Vector3.ZERO
var _trauma := 0.0
var _noise := FastNoiseLite.new()
var _shape := SphereShape3D.new()
var boss := false
var cine := false
var _side := .42

func _ready() -> void:
	top_level = true
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	cam.fov = 62
	cam.near = .08
	cam.far = 900
	add_child(cam)
	cam.make_current()
	_noise.frequency = 1.0
	_shape.radius = .22
	Game.camera = self

func snap() -> void:
	_pos = _focus()
	_len = dist
	yaw = player.rotation.y
	pitch = -.18
	target = null

func _focus() -> Vector3:
	return player.get_global_transform_interpolated().origin + Vector3.UP * 1.52

func add_trauma(t: float) -> void:
	_trauma = minf(_trauma + t, 1.0)

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and not cine:
		var s: float = .0021 * Game.settings.sens
		# pixel dello schermo: la sensibilità non deve dipendere dalla grandezza della finestra
		var r: Vector2 = e.screen_relative
		if Game.web and r.length() > 400.0:
			return # alcuni browser mandano scatti anomali col puntatore catturato
		if target:
			if absf(r.x) > 60:
				cycle(signf(r.x))
			return
		yaw -= r.x * s
		pitch -= r.y * s * (-1.0 if Game.settings.invert_y else 1.0)
		pitch = clampf(pitch, -1.25, .75)

var _cyc := 0.0
func _process(d: float) -> void:
	if player == null:
		return
	var rd := d / maxf(Engine.time_scale, .01)
	_cyc = maxf(_cyc - rd, 0.0)
	var f := _focus()
	_pos = Vector3(lerpf(_pos.x, f.x, 1 - exp(-14 * d)), lerpf(_pos.y, f.y, 1 - exp(-9 * d)), lerpf(_pos.z, f.z, 1 - exp(-14 * d)))
	if _pos.distance_to(f) > 4.0:
		_pos = f
	var v := Input.get_vector("look_l", "look_r", "look_u", "look_d")
	if not is_instance_valid(target) or (target and (target.dead or target.global_position.distance_to(player.global_position) > 24.0)):
		var was := target != null
		target = null
		if was and not player.dead:
			lock_on(12.0)
	if target:
		var tp := target.get_global_transform_interpolated().origin + Vector3.UP * target.height * .60
		var to := tp - _pos
		var fl := Vector2(to.x, to.z).length()
		yaw = lerp_angle(yaw, atan2(-to.x, -to.z), 1 - exp(-8.0 * d))
		pitch = lerpf(pitch, clampf(atan2(to.y, maxf(fl, 1.0)) * .55 - (.23 if boss else .16), -.75, .35), 1 - exp(-6.0 * d))
		if absf(v.x) > .7 and _cyc <= 0.0:
			cycle(signf(v.x))
			_cyc = .4
	elif not cine:
		yaw -= v.x * 2.7 * rd * Game.settings.pad_sens
		pitch = clampf(pitch - v.y * 1.9 * rd * Game.settings.pad_sens * (-1.0 if Game.settings.invert_y else 1.0), -1.25, .75)
	var want := dist + (1.5 if boss else 0.0)
	var b := Basis.from_euler(Vector3(pitch, yaw, 0))
	_side = lerpf(_side, 1.05 if boss and target else .42, 1 - exp(-2.0 * d))
	var side := b.x * _side
	var hit := _cast(_pos, side + b.z * want)
	var L := want * hit
	_len = L if L < _len else lerpf(_len, L, 1 - exp(-4.0 * d))
	global_position = _pos + (side + b.z * want) * (_len / want)
	basis = b
	_trauma = maxf(_trauma - rd * 1.5, 0.0)
	var s := _trauma * _trauma
	var t := Time.get_ticks_msec() * .022
	cam.position = Vector3(_noise.get_noise_2d(t, 0), _noise.get_noise_2d(0, t), 0) * s * .28
	cam.rotation = Vector3(_noise.get_noise_2d(t, 50) * .055, _noise.get_noise_2d(50, t) * .055, _noise.get_noise_2d(t, 99) * .07) * s
	var sp := Vector2(player.velocity.x, player.velocity.z).length()
	cam.fov = lerpf(cam.fov, 62.0 + clampf((sp - 4.5) * 2.2, 0, 5), 1 - exp(-4 * d))

func _cast(o: Vector3, m: Vector3) -> float:
	var q := PhysicsShapeQueryParameters3D.new()
	q.shape = _shape
	q.transform = Transform3D(Basis.IDENTITY, o)
	q.motion = m
	q.collision_mask = 1
	var r := get_world_3d().direct_space_state.cast_motion(q)
	return clampf(r[0], .12, 1.0)

func _cands(rng: float) -> Array:
	var out := []
	for e: Fighter in get_tree().get_nodes_in_group("nemici"):
		if e.dead or not e.targetable:
			continue
		var to := e.global_position + Vector3.UP * e.height * .6 - cam.global_position
		if e.global_position.distance_to(player.global_position) > rng:
			continue
		var q := PhysicsRayQueryParameters3D.create(player.global_position + Vector3.UP * 1.5, e.global_position + Vector3.UP * e.height * .7, 1)
		if not get_world_3d().direct_space_state.intersect_ray(q).is_empty():
			continue
		var l := cam.global_basis.inverse() * to
		out.append([e, atan2(l.x, -l.z), to.length()])
	return out

func lock_on(rng := 20.0) -> bool:
	var best: Fighter = null
	var bs := 1e9
	for c in _cands(rng):
		if absf(c[1]) > 1.1:
			continue
		var s: float = absf(c[1]) * 9.0 + c[2] * .6
		if s < bs:
			bs = s
			best = c[0]
	target = best
	return best != null

func toggle() -> void:
	if target:
		target = null
	elif not lock_on():
		yaw = player.rotation.y
		pitch = -.18
	else:
		Sfx.ui("ui_move", -8)

func cycle(dir: float) -> void:
	if _cyc > 0.0:
		return
	_cyc = .3
	var best: Fighter = null
	var bs := 1e9
	for c in _cands(20.0):
		if c[0] != target and signf(c[1]) == dir and absf(c[1]) < bs:
			bs = absf(c[1])
			best = c[0]
	if best:
		target = best

func flat_basis() -> Basis:
	return Basis(Vector3.UP, yaw)
