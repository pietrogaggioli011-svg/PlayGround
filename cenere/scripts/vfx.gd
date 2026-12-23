extends Node
## Effetti visivi creati da codice: particelle, scie, onde d'urto, sangue, fiamme.

var tex := {}
var _mats := {}
var _sh := {}
var _quad := QuadMesh.new()
var _streak := QuadMesh.new()

func _ready() -> void:
	for n in ["noise", "soft", "glow", "streak", "smoke", "blood", "scorch", "cracks"]:
		tex[n] = load("res://assets/textures/fx_%s.png" % n)
	for n in ["particle", "flame", "trail", "ring", "warn", "fog_gate"]:
		_sh[n] = load("res://shaders/%s.gdshader" % n)
	_streak.size = Vector2(1, 1)

func shader(n: String) -> Shader: return _sh[n]

func mat(t: String, additive: float, energy := 1.0, atlas := 1, soft := 0.4, stretch := false) -> ShaderMaterial:
	var k := "%s%s%s%s%s%s" % [t, additive, energy, atlas, soft, stretch]
	if not _mats.has(k):
		var m := ShaderMaterial.new()
		m.shader = _sh.particle
		m.set_shader_parameter("tex", tex[t])
		m.set_shader_parameter("additive", additive)
		m.set_shader_parameter("energy", energy)
		m.set_shader_parameter("atlas", Vector2(atlas, atlas))
		m.set_shader_parameter("soft", 0.0 if Game.compat else soft)
		m.set_shader_parameter("stretch", stretch)
		m.set_shader_parameter("near_fade", 4.2 if t == "smoke" else .6)
		_mats[k] = m
	return _mats[k]

static func grad(cols: Array, offs: Array) -> GradientTexture1D:
	var g := Gradient.new()
	g.offsets = PackedFloat32Array(offs)
	g.colors = PackedColorArray(cols)
	var t := GradientTexture1D.new()
	t.gradient = g
	t.use_hdr = true
	return t

static func curve(pts: Array) -> CurveTexture:
	var c := Curve.new()
	c.max_value = 4.0
	for p in pts:
		c.add_point(p)
	var t := CurveTexture.new()
	t.curve = c
	return t

func emitter(o: Dictionary) -> GPUParticles3D:
	var p := GPUParticles3D.new()
	var m := ParticleProcessMaterial.new()
	var n: int = o.get("n", 12)
	if Game.settings.quality <= 1:
		n = maxi(1, int(n * [0.45, 0.7][Game.settings.quality]))
	p.amount = n
	p.lifetime = o.get("life", 0.6)
	p.one_shot = o.get("once", true)
	p.explosiveness = o.get("expl", 1.0 if p.one_shot else 0.0)
	p.randomness = 0.3
	p.fixed_fps = 0
	p.interpolate = true
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	p.local_coords = o.get("local", false)
	p.preprocess = o.get("pre", 0.0)
	p.draw_pass_1 = _quad
	p.material_override = o.mat
	var r: float = o.get("aabb", 5.0)
	p.visibility_aabb = AABB(Vector3(-r, -r, -r), Vector3(r, r, r) * 2.0)
	if o.has("box"):
		m.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
		m.emission_box_extents = o.box
	elif o.has("ring"):
		m.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_RING
		m.emission_ring_radius = o.ring
		m.emission_ring_inner_radius = o.get("ring_in", o.ring * 0.85)
		m.emission_ring_height = 0.1
		m.emission_ring_axis = Vector3.UP
	elif o.has("sphere"):
		m.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
		m.emission_sphere_radius = o.sphere
	m.direction = o.get("dir", Vector3.UP)
	m.spread = o.get("spread", 60.0)
	m.initial_velocity_min = o.get("v0", 1.0)
	m.initial_velocity_max = o.get("v1", 3.0)
	m.radial_velocity_min = o.get("rad", 0.0) * 0.5
	m.radial_velocity_max = o.get("rad", 0.0)
	m.gravity = o.get("grav", Vector3.ZERO)
	m.damping_min = o.get("damp", 0.0) * 0.6
	m.damping_max = o.get("damp", 0.0)
	m.scale_min = o.get("s0", 0.1)
	m.scale_max = o.get("s1", 0.2)
	if o.has("sc"):
		m.scale_curve = curve(o.sc)
	m.color_ramp = o.ramp
	m.angle_min = 0.0 if o.get("stretch", false) else -180.0
	m.angle_max = 0.0 if o.get("stretch", false) else 180.0
	if o.has("spin"):
		m.angular_velocity_min = -o.spin
		m.angular_velocity_max = o.spin
	if o.has("turb"):
		m.turbulence_enabled = true
		m.turbulence_noise_strength = o.turb
		m.turbulence_noise_scale = 2.2
		m.turbulence_influence_min = 0.06
		m.turbulence_influence_max = 0.16
	if o.get("stretch", false):
		m.particle_flag_align_y = true
	if o.has("ratio"):
		var q := QuadMesh.new()
		q.size = Vector2(1.0, o.ratio)
		p.draw_pass_1 = q
	p.process_material = m
	return p

func burst(pos: Vector3, o: Dictionary) -> GPUParticles3D:
	if Game.level == null:
		return null
	var p := emitter(o)
	Game.level.add_child(p)
	p.global_position = pos
	p.reset_physics_interpolation()
	p.emitting = true
	get_tree().create_timer(p.lifetime * 1.6 + 0.2).timeout.connect(p.queue_free)
	return p

func flash(pos: Vector3, col: Color, energy: float, rng: float, d: float) -> void:
	var l := OmniLight3D.new()
	l.light_color = col
	l.light_energy = energy
	l.omni_range = rng
	l.light_volumetric_fog_energy = 2.0
	Game.level.add_child(l)
	l.global_position = pos
	var t := l.create_tween()
	t.tween_property(l, "light_energy", 0.0, d).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_QUAD)
	t.tween_callback(l.queue_free)

# ------------------------------------------------------------------ colpi
func sparks(pos: Vector3, dir := Vector3.UP, k := 1.0) -> void:
	burst(pos, {"mat": mat("streak", 1.0, 5.0, 1, 0.0, true), "stretch": true, "ratio": 6.0, "n": int(26 * k), "life": 0.55, "dir": dir, "spread": 62.0, "v0": 2.5, "v1": 9.0 * sqrt(k), "grav": Vector3(0, -14, 0), "damp": 2.0, "s0": 0.010, "s1": 0.026, "ramp": grad([Color(1, .9, .7, 1), Color(1, .55, .2, 1), Color(.9, .15, .03, 0)], [0, .35, 1])})
	burst(pos, {"mat": mat("glow", 1.0, 3.0, 1, 0.0), "n": 1, "life": 0.10, "v0": 0, "v1": 0, "s0": 0.7 * k, "s1": 0.8 * k, "ramp": grad([Color(1, .8, .5, 1), Color(1, .4, .1, 0)], [0, 1])})
	flash(pos, Color(1, .65, .35), 3.0 * k, 5.0, 0.16)

func blood(pos: Vector3, dir: Vector3, k := 1.0) -> void:
	if not Game.settings.blood:
		return
	var c := Color(.16, .010, .008)
	burst(pos, {"mat": mat("blood", 0.0, 1.0, 2, 0.1), "n": int(9 * k), "life": 0.42, "dir": dir, "spread": 40.0, "v0": .8, "v1": 3.2, "grav": Vector3(0, -5, 0), "damp": 2.5, "s0": .16, "s1": .42 * k, "sc": [Vector2(0, .35), Vector2(.3, 1), Vector2(1, 1.35)], "ramp": grad([Color(c, .95), Color(c * .8, .8), Color(c * .5, 0)], [0, .45, 1])})
	burst(pos, {"mat": mat("soft", 0.0, 1.0, 1, 0.0), "n": int(24 * k), "life": 0.7, "dir": dir + Vector3.UP * .35, "spread": 42.0, "v0": 1.5, "v1": 5.5, "grav": Vector3(0, -13, 0), "s0": .018, "s1": .055, "ramp": grad([Color(c, 1), Color(c, 1), Color(c, 0)], [0, .8, 1])})
	if not Game.compat:
		for i in 2:
			splat(pos + dir * randf_range(.3, 1.3) + Vector3(randf_range(-.4, .4), 0, randf_range(-.4, .4)), "blood", Color(.12, .008, .006), randf_range(.45, 1.0) * k, 25.0)

func splat(pos: Vector3, t: String, col: Color, size: float, life: float, emit := 0.0) -> void:
	if Game.compat:
		return
	var q := PhysicsRayQueryParameters3D.create(pos + Vector3.UP * .6, pos + Vector3.DOWN * 3.0, 1)
	var h := Game.level.get_world_3d().direct_space_state.intersect_ray(q)
	if h.is_empty():
		return
	var d := Decal.new()
	if t == "blood":
		var a := AtlasTexture.new()
		d.texture_albedo = _blood_cell(randi() % 4)
		a = null
	else:
		d.texture_albedo = tex[t]
	d.modulate = col
	if emit > 0.0:
		d.texture_emission = tex.cracks
		d.emission_energy = emit
	d.size = Vector3(size, .6, size)
	d.cull_mask = 1
	d.upper_fade = .1
	d.distance_fade_enabled = true
	d.distance_fade_begin = 28.0
	Game.level.add_child(d)
	d.global_position = h.position
	d.rotation.y = randf() * TAU
	var tw := d.create_tween()
	if emit > 0.0:
		tw.tween_property(d, "emission_energy", 0.0, minf(life, 4.0))
	tw.tween_interval(life)
	tw.tween_property(d, "modulate:a", 0.0, 3.0)
	tw.tween_callback(d.queue_free)

var _cells := []
func _blood_cell(i: int) -> Texture2D:
	if _cells.is_empty():
		var im: Image = tex.blood.get_image()
		if im.is_compressed():
			im.decompress()
		var s := im.get_width() / 2
		for k in 4:
			var c := im.get_region(Rect2i((k % 2) * s, (k / 2) * s, s, s))
			c.generate_mipmaps()
			_cells.append(ImageTexture.create_from_image(c))
	return _cells[i]

func dust(pos: Vector3, k := 1.0, col := Color(.30, .28, .27)) -> void:
	burst(pos, {"mat": mat("smoke", 0.0, 1.0, 2, .5), "n": int(8 * k) + 2, "life": .9 + .3 * k, "sphere": .12 * k, "dir": Vector3.UP, "spread": 85.0, "v0": .3, "v1": 1.4 * k, "damp": 1.6, "s0": .25 * k, "s1": .6 * k, "spin": 30.0, "sc": [Vector2(0, .4), Vector2(1, 1.7)], "ramp": grad([Color(col, 0), Color(col, .32), Color(col, 0)], [0, .15, 1])})

func ring(pos: Vector3, radius: float, d := .6, power := 1.0, col := Color(1, .4, .1)) -> void:
	var m := MeshInstance3D.new()
	var q := PlaneMesh.new()
	q.size = Vector2(2, 2) * radius
	m.mesh = q
	var s := ShaderMaterial.new()
	s.shader = _sh.ring
	s.set_shader_parameter("noise", tex.noise)
	s.set_shader_parameter("col", col)
	m.material_override = s
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	Game.level.add_child(m)
	m.global_position = pos + Vector3.UP * .07
	m.set_instance_shader_parameter("power", power)
	var t := m.create_tween()
	t.tween_method(func(v: float) -> void: m.set_instance_shader_parameter("t", v), 0.0, 1.0, d).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_QUAD)
	t.tween_callback(m.queue_free)

func slam(pos: Vector3, k := 1.0, fire := false) -> void:
	dust(pos + Vector3.UP * .1, 2.4 * k)
	burst(pos + Vector3.UP * .1, {"mat": mat("smoke", 0.0, 1.0, 2, .6), "n": int(26 * k), "life": 1.5, "ring": .5 * k, "dir": Vector3.UP, "spread": 20.0, "v0": .2, "v1": 1.0, "rad": 7.0 * k, "damp": 5.0, "s0": .6 * k, "s1": 1.3 * k, "spin": 25.0, "sc": [Vector2(0, .4), Vector2(1, 1.8)], "ramp": grad([Color(.25, .23, .22, 0), Color(.25, .23, .22, .4), Color(.2, .19, .18, 0)], [0, .1, 1])})
	burst(pos + Vector3.UP * .1, {"mat": mat("scorch", 0.0, 1.0, 1, 0.0), "n": int(18 * k), "life": 1.1, "dir": Vector3.UP, "spread": 48.0, "v0": 3.0, "v1": 8.0 * k, "grav": Vector3(0, -17, 0), "s0": .05, "s1": .16 * k, "spin": 400.0, "ramp": grad([Color(.12, .11, .11, 1), Color(.12, .11, .11, 1), Color(.1, .1, .1, 0)], [0, .85, 1])})
	if fire:
		sparks(pos + Vector3.UP * .3, Vector3.UP, 1.6 * k)
		fireburst(pos, k)
	ring(pos, 3.6 * k, .55, 1.0 if fire else .25, Color(1, .4, .1) if fire else Color(.7, .65, .6))
	splat(pos, "cracks", Color(.02, .02, .02, .9), 3.2 * k, 14.0, 5.0 if fire else 0.0)
	Sfx.at("slam", pos, 2.0 + 2.0 * k, randf_range(.92, 1.05))
	var dd := pos.distance_to(Game.player.global_position) if Game.player else 0.0
	Game.shake(clampf(.75 * k - dd * .03, 0.0, .9))

func fireburst(pos: Vector3, k := 1.0) -> void:
	burst(pos, {"mat": mat("smoke", 1.0, .85, 2, .5), "n": int(20 * k), "life": .75, "sphere": .4 * k, "dir": Vector3.UP, "spread": 32.0, "v0": 1.5, "v1": 6.5 * k, "damp": 3.0, "s0": .5 * k, "s1": 1.25 * k, "spin": 90.0, "sc": [Vector2(0, .4), Vector2(.4, 1), Vector2(1, .5)], "ramp": grad([Color(1, .62, .25, .85), Color(1, .27, .045, .75), Color(.45, .05, .01, 0)], [0, .3, 1])})
	burst(pos, {"mat": mat("smoke", 0.0, 1.0, 2, .6), "n": int(10 * k), "life": 1.8, "sphere": .4 * k, "dir": Vector3.UP, "spread": 22.0, "v0": 1.5, "v1": 3.5, "damp": 1.0, "s0": .7 * k, "s1": 1.3 * k, "spin": 30.0, "sc": [Vector2(0, .5), Vector2(1, 1.8)], "ramp": grad([Color(.03, .028, .028, 0), Color(.03, .028, .028, .5), Color(.05, .05, .05, 0)], [0, .3, 1])})
	embers(pos, int(30 * k), 1.6)
	flash(pos + Vector3.UP * .8, Color(1, .42, .13), 6.0 * k, 11.0 * k, .55)

func embers(pos: Vector3, n := 24, life := 1.5) -> void:
	burst(pos, {"mat": mat("glow", 1.0, 5.0, 1, 0.0), "n": n, "life": life, "sphere": .5, "dir": Vector3.UP, "spread": 50.0, "v0": 1.0, "v1": 4.5, "grav": Vector3(0, .8, 0), "damp": 1.4, "turb": 1.6, "s0": .018, "s1": .05, "ramp": grad([Color(1, .75, .4, 1), Color(1, .35, .08, 1), Color(.6, .05, .01, 0)], [0, .6, 1])})

func heal(n: Node3D) -> void:
	var p := emitter({"mat": mat("glow", 1.0, 3.5, 1, 0.0), "n": 46, "life": 1.3, "expl": .3, "ring": .55, "ring_in": .2, "dir": Vector3.UP, "spread": 12.0, "v0": .7, "v1": 2.0, "turb": .8, "s0": .02, "s1": .06, "local": true, "ramp": grad([Color(1, .8, .35, 0), Color(1, .6, .2, 1), Color(1, .3, .05, 0)], [0, .2, 1])})
	n.add_child(p)
	p.emitting = true
	flash(n.global_position + Vector3.UP, Color(1, .6, .25), 3.0, 5.0, 1.1)
	get_tree().create_timer(2.5).timeout.connect(p.queue_free)

func warm_ring(pos: Vector3, radius: float, d: float) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	var q := PlaneMesh.new()
	q.size = Vector2(2, 2) * radius
	m.mesh = q
	var s := ShaderMaterial.new()
	s.shader = _sh.warn
	s.set_shader_parameter("noise", tex.noise)
	s.set_shader_parameter("cracks", tex.cracks)
	m.material_override = s
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	Game.level.add_child(m)
	m.global_position = pos + Vector3.UP * .06
	m.rotation.y = randf() * TAU
	var t := m.create_tween()
	t.tween_method(func(v: float) -> void: m.set_instance_shader_parameter("t", v), 0.0, 1.0, d)
	t.tween_callback(m.queue_free)
	return m

## Colonna di fuoco con preavviso: danneggia il giocatore se è nel raggio.
func eruption(pos: Vector3, radius: float, delay: float, dmg: float, src: Node3D) -> void:
	warm_ring(pos, radius, delay)
	await get_tree().create_timer(delay, false).timeout
	if Game.level == null or not is_instance_valid(src):
		return
	fireburst(pos, radius * .75)
	burst(pos, {"mat": mat("smoke", 1.0, .95, 2, .5), "n": 22, "life": .8, "sphere": radius * .35, "dir": Vector3.UP, "spread": 7.0, "v0": 4.0, "v1": 11.0, "damp": 6.0, "s0": .7, "s1": 1.5, "spin": 120.0, "ramp": grad([Color(1, .62, .25, .9), Color(1, .26, .04, .8), Color(.45, .05, .01, 0)], [0, .35, 1])})
	splat(pos, "scorch", Color(.02, .015, .015, .95), radius * 2.2, 16.0)
	Sfx.at("fire_burst", pos, 3.0, randf_range(.9, 1.1))
	Game.shake(.28)
	var pl := Game.player
	if pl and Vector2(pl.global_position.x - pos.x, pl.global_position.z - pos.z).length() < radius + .2 and absf(pl.global_position.y - pos.y) < 2.6:
		pl.receive_hit({"dmg": dmg, "from": pos, "src": src, "heavy": true, "fire": true, "unblock": true})

func flame(parent: Node3D, pos: Vector3, size: float, light := 2.0, shadows := false, rng := 9.0) -> Node3D:
	var f := preload("res://scripts/flame.gd").new()
	f.size = size
	f.energy = light
	f.shadows = shadows
	f.rng = rng
	f.position = pos
	parent.add_child(f)
	return f

func wisps(from: Vector3, amount: int) -> void:
	var w := preload("res://scripts/wisps.gd").new()
	w.amount = amount
	Game.level.add_child(w)
	w.start(from)
