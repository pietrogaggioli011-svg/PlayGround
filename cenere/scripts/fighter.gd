class_name Fighter
extends CharacterBody3D
## Base comune: modello, animazioni guidate dagli eventi JSON, arma, stoffe, danni.

var kind := ""
var wlen := 1.0
var mscale := 1.0
var hp := 100.0
var hp_max := 100.0
var radius := .38
var height := 1.8
var dead := false

var model: Node3D
var skel: Skeleton3D
var ap: AnimationPlayer
var ev := {}
var clip := ""
var ct := 0.0
var cspeed := 1.0
var grip: BoneAttachment3D
var weapon: Node3D
var trail: BladeTrail
var mesh: MeshInstance3D
var springs: SpringBoneSimulator3D

var _hitset := {}
var _prev := []
var _done := {}
var gravity_v := 0.0
var _step_ph := 0.0
var flash_v := 0.0
var dissolve_v := 0.0

func build_model(k: String, wpn: String, wl: float, sc := 1.0) -> void:
	kind = k
	wlen = wl
	mscale = sc
	model = load("res://assets/models/%s.glb" % k).instantiate()
	model.rotation.y = PI
	model.scale = Vector3.ONE * sc
	add_child(model)
	skel = model.find_child("Skeleton3D", true, false)
	ap = model.find_child("AnimationPlayer", true, false)
	mesh = skel.find_children("*", "MeshInstance3D", true, false)[0]
	mesh.extra_cull_margin = 2.0
	ev = JSON.parse_string(FileAccess.get_file_as_string("res://assets/models/%s_anims.json" % k))
	grip = attach("grip_r")
	if wpn != "":
		weapon = load("res://assets/models/%s.glb" % wpn).instantiate()
		grip.add_child(weapon)
	radius *= sc
	height *= sc

func attach(b: String) -> BoneAttachment3D:
	var a := BoneAttachment3D.new()
	a.bone_name = b
	skel.add_child(a)
	return a

func add_body(r: float, h: float) -> void:
	var c := CollisionShape3D.new()
	var s := CapsuleShape3D.new()
	s.radius = r
	s.height = h
	c.shape = s
	c.position.y = h / 2.0
	add_child(c)
	floor_max_angle = deg_to_rad(50)
	floor_snap_length = .5

func add_springs(chains: Array, legs := true) -> void:
	springs = SpringBoneSimulator3D.new()
	skel.add_child(springs)
	springs.setting_count = chains.size()
	for i in chains.size():
		var c: Array = chains[i]
		springs.set_root_bone_name(i, c[0])
		springs.set_end_bone_name(i, c[1])
		springs.set_extend_end_bone(i, true)
		springs.set_end_bone_length(i, .12)
		springs.set_stiffness(i, c[2])
		springs.set_drag(i, c[3])
		springs.set_gravity(i, c[4])
		springs.set_gravity_direction(i, Vector3.DOWN)
		springs.set_radius(i, .035)
		springs.set_enable_all_child_collisions(i, true)
	if legs:
		for n in [["thigh_l", .105, .30], ["thigh_r", .105, .30], ["calf_l", .085, .26], ["calf_r", .085, .26], ["pelvis", .16, .10], ["spine_02", .17, .10], ["spine_03", .18, .08]]:
			var s := SpringBoneCollisionCapsule3D.new()
			springs.add_child(s)
			s.bone_name = n[0]
			s.radius = n[1]
			s.height = n[2] + n[1] * 2.0
			s.position_offset = Vector3(0, n[2] * .5 + .03, 0)
	var g := SpringBoneCollisionPlane3D.new()
	springs.add_child(g)
	g.position = Vector3(0, .03, 0)

# ------------------------------------------------------------------ animazioni
func play(c: String, blend := .12, sp := 1.0, restart := true) -> void:
	if c == clip and not restart:
		cspeed = sp
		ap.speed_scale = sp
		return
	clip = c
	ct = 0.0
	cspeed = sp
	_done = {}
	_hitset = {}
	_prev = []
	ap.speed_scale = sp
	if restart and ap.current_animation == c:
		ap.stop(true)
	ap.play(c, blend)

func e(k: String, def: Variant = null) -> Variant:
	return ev.get(clip, {}).get(k, def)

func clip_len() -> float: return ev[clip].len
func ended() -> bool: return ct >= clip_len() - .02
func once(k: String, t: float) -> bool:
	if ct >= t and not _done.has(k):
		_done[k] = true
		return true
	return false

func in_win(w: Variant) -> bool: return w != null and ct >= w[0] and ct <= w[1]

func lunge_v() -> float:
	var v := 0.0
	for l in e("lunge", []):
		if ct >= l[0] and ct < l[1]:
			v += l[2] / (l[1] - l[0]) * mscale
	return v * cspeed

func fwd() -> Vector3: return -global_basis.z

func face(dir: Vector3, rate: float, d: float) -> void:
	if dir.length_squared() < .0001:
		return
	rotation.y = lerp_angle(rotation.y, atan2(-dir.x, -dir.z), 1.0 - exp(-rate * d))

func turn(dir: Vector3, deg: float, d: float) -> void:
	if dir.length_squared() < .0001:
		return
	rotation.y = rotate_toward(rotation.y, atan2(-dir.x, -dir.z), deg_to_rad(deg) * d)

func apply_motion(v: Vector3, d: float) -> void:
	if is_on_floor():
		gravity_v = -1.0
	else:
		gravity_v = maxf(gravity_v - 22.0 * d, -30.0)
	velocity = Vector3(v.x, gravity_v, v.z)
	move_and_slide()

func _physics_process(d: float) -> void:
	if clip != "":
		ct += d * cspeed

func steps(sp: float, period: float, vol := -10.0, snd := "step") -> void:
	if sp < .3:
		_step_ph = .35
		return
	_step_ph += get_physics_process_delta_time() * 2.0 / period
	if _step_ph >= 1.0:
		_step_ph -= 1.0
		Sfx.at(snd, global_position, vol + randf_range(-1.5, 1.0))
		if snd == "step_dirt" and sp > 3.0:
			Vfx.dust(global_position + Vector3.UP * .05, .35)

func on_dirt() -> bool:
	return global_position.z > -21.0 or (global_position.x < -21.0)

# ------------------------------------------------------------------ colpi
func do_sweep(targets: Array, info: Dictionary) -> void:
	var active := false
	var idx := 0
	for k in ["hit", "hit2", "hit3"]:
		if in_win(e(k)):
			active = true
			break
		idx += 1
	for k in ["swing", "swing2", "swing3"]:
		var s: Variant = e(k)
		if s != null and once(k, s):
			_hitset = {}
			_prev = []
			on_swing()
	if trail:
		var pre := false
		for k in ["hit", "hit2", "hit3"]:
			var w: Variant = e(k)
			if w != null and ct > w[0] - .07 and ct < w[1] + .05:
				pre = true
		trail.on = pre
	if not active:
		_prev = []
		return
	var x := grip.global_transform
	var a := x * Vector3(0, .12, 0)
	var b := x * Vector3(0, wlen, 0)
	if _prev.is_empty():
		_prev = [a, b]
	var n := clampi(int(_prev[1].distance_to(b) / .22) + 1, 1, 10)
	for t: Fighter in targets:
		if not is_instance_valid(t) or t.dead or _hitset.has(t):
			continue
		var c0 := t.global_position + Vector3.UP * t.radius
		var c1 := t.global_position + Vector3.UP * (t.height - t.radius)
		for i in n:
			var k := float(i + 1) / n
			var p0: Vector3 = _prev[0].lerp(a, k)
			var p1: Vector3 = _prev[1].lerp(b, k)
			var q := Geometry3D.get_closest_points_between_segments(p0, p1, c0, c1)
			if q[0].distance_to(q[1]) < t.radius + .09 * mscale:
				if not _clear(global_position + Vector3.UP * height * .55, t.global_position + Vector3.UP * t.height * .55):
					break
				_hitset[t] = true
				var i2 := info.duplicate()
				i2.point = q[1].lerp(q[0], .8)
				i2.dir = ((p1 - _prev[1]).normalized() + (t.global_position - global_position).normalized() * .8).normalized()
				i2.from = global_position
				i2.src = self
				on_hit(t, t.receive_hit(i2), i2)
				break
	_prev = [a, b]

func _clear(a: Vector3, b: Vector3) -> bool:
	return get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(a, b, 1)).is_empty()

func on_swing() -> void:
	Sfx.at("swing_heavy" if mscale > 1.2 or e("heavy", 0) > 0 else "swing", grip.global_position, -4.0)

func on_hit(_t: Fighter, _r: String, _i: Dictionary) -> void: pass
func receive_hit(_i: Dictionary) -> String: return "none"

func _process(d: float) -> void:
	if flash_v > 0.0:
		flash_v = maxf(flash_v - d * 5.0, 0.0)
		mesh.set_instance_shader_parameter("flash", flash_v)

func dissolve(delay: float, dur: float) -> void:
	var t := create_tween()
	t.tween_interval(delay)
	t.tween_callback(func() -> void:
		var p := Vfx.emitter({"mat": Vfx.mat("glow", 1.0, 5.0, 1, 0.0), "once": false, "n": 60, "life": 1.6, "box": Vector3(.7, .15, .7) * mscale, "dir": Vector3.UP, "spread": 25.0, "v0": .3, "v1": 1.4, "turb": 1.6, "grav": Vector3(0, .4, 0), "s0": .015, "s1": .045, "ramp": Vfx.grad([Color(1, .7, .3, 1), Color(1, .3, .05, 1), Color(.5, .03, 0, 0)], [0, .5, 1])})
		add_child(p)
		p.position.y = .25
		get_tree().create_timer(dur).timeout.connect(func() -> void: p.emitting = false))
	t.tween_method(func(v: float) -> void:
		dissolve_v = v
		for m in [mesh] + (weapon.find_children("*", "MeshInstance3D", true, false) if weapon else []):
			m.set_instance_shader_parameter("dissolve", v), 0.0, 1.0, dur)
	t.tween_callback(func() -> void: model.visible = false)
