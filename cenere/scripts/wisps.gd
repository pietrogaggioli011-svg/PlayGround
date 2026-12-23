extends Node3D
## Anime che lasciano il caduto e raggiungono il giocatore.
var amount := 50
var _p := []
var _mm: MultiMeshInstance3D
var _t := 0.0

func start(from: Vector3) -> void:
	top_level = true
	_mm = MultiMeshInstance3D.new()
	var m := MultiMesh.new()
	m.transform_format = MultiMesh.TRANSFORM_3D
	m.use_colors = true
	var q := QuadMesh.new()
	m.mesh = q
	var n := clampi(amount / 6, 8, 40)
	m.instance_count = n
	_mm.multimesh = m
	_mm.material_override = Vfx.mat("glow", 1.0, 2.6, 1, 0.0)
	_mm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_mm.custom_aabb = AABB(Vector3(-500, -100, -500), Vector3(1000, 300, 1000))
	add_child(_mm)
	for i in n:
		var a := randf() * TAU
		_p.append({"p": from + Vector3(cos(a) * randf() * .5, randf_range(-.3, .7), sin(a) * randf() * .5), "v": Vector3(cos(a) * randf_range(.5, 2), randf_range(1.2, 3.2), sin(a) * randf_range(.5, 2)), "d": randf_range(.35, .9), "s": randf_range(.05, .13), "on": true})
	_draw_w()

func _process(d: float) -> void:
	_t += d
	var alive := false
	for w in _p:
		if not w.on:
			continue
		alive = true
		if _t < w.d or Game.player == null:
			w.v *= exp(-1.6 * d)
		else:
			var to: Vector3 = Game.player.global_position + Vector3.UP * 1.1 - w.p
			var sp: float = 5.0 + (_t - float(w.d)) * 14.0
			w.v = w.v.lerp(to.normalized() * sp, 1.0 - exp(-7.0 * d))
			if to.length() < .45 or _t > 5.0:
				w.on = false
		w.p += w.v * d
	_draw_w()
	if not alive:
		queue_free()

func _draw_w() -> void:
	for i in _p.size():
		var w: Dictionary = _p[i]
		var s: float = w.s * (1.0 if w.on else 0.0)
		_mm.multimesh.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ONE * maxf(s, .0001)), w.p))
		_mm.multimesh.set_instance_color(i, Color(.85, .92, 1.0, .9))
