class_name Level
extends Node3D
## Costruisce il mondo dal kit modulare e ne gestisce lo stato.
## Coordinate del progetto: (x, y) in pianta con y = -Z, quota h.

const E := "res://assets/env/%s.glb"
# Collisioni: forma semplificata in coordinate del pezzo (centro, misure) — "tri" usa la mesh
const COL := {
	"pilastro": ["cyl", .80, 8.0], "pilastro_rotto": ["cyl", .82, 3.0], "tronco_colonna": ["box", Vector3(0, .5, 0), Vector3(2.6, 1.05, 1.15)],
	"parete": ["box", Vector3(0, 5.5, 0), Vector3(6, 11, .95)], "parete_rotta": ["box", Vector3(0, 3, 0), Vector3(6, 6, .95)], "parete_rotta2": ["box", Vector3(0, 4, 0), Vector3(6, 8, .95)],
	"parete_finestra": ["box", Vector3(0, 5.5, 0), Vector3(6, 11, .95)], "parete_finestra2": ["box", Vector3(0, 5.5, 0), Vector3(6, 11, .95)],
	"rosone": ["gate", 14.0, 16.0, 1.2], "portale": ["gate", 14.0, 13.0, 1.5], "porta_mura": ["gate", 6.4, 9.0, 1.4],
	"contrafforte": ["box", Vector3(0, 5, 1), Vector3(1.1, 10, 2.0)], "muro_merlato": ["box", Vector3(0, 3, 0), Vector3(6, 6, 1.15)], "torre": ["cyl", 2.45, 9.5],
	"macerie_a": ["tri"], "macerie_b": ["tri"], "macerie_c": ["tri"], "roccia_a": ["tri"], "roccia_b": ["tri"], "guglia": ["tri"], "trono": ["tri"],
	"lapide_a": ["box", Vector3(0, .5, 0), Vector3(.8, 1.1, .3)], "lapide_b": ["box", Vector3(0, .8, 0), Vector3(.7, 1.6, .4)], "lapide_c": ["box", Vector3(0, .4, 0), Vector3(.65, .9, .3)],
	"sarcofago": ["box", Vector3(0, .6, 0), Vector3(1.25, 1.25, 2.5)], "inferriata": ["box", Vector3(0, .8, 0), Vector3(3, 1.7, .1)], "braciere": ["cyl", .36, 1.4],
	"panca": ["box", Vector3(0, .5, 0), Vector3(2.6, 1.0, .55)], "panca_rotta": ["box", Vector3(0, .25, 0), Vector3(2.4, .5, .6)], "altare": ["box", Vector3(0, .6, 0), Vector3(2.9, 1.25, 1.4)],
	"albero_a": ["cyl", .36, 4.0], "albero_b": ["cyl", .36, 4.0], "statua": ["box", Vector3(0, 2, 0), Vector3(1.8, 4.2, 1.8)], "falo": ["cyl", .30, 1.2],
}
var arena := Vector3(0, 4.0, -131)
var env: Environment
var sun: DirectionalLight3D
var sky_mat: ShaderMaterial
var _tok := []
var _mesh := {}
var _shape := {}
var world := Node3D.new()
var actors := Node3D.new()
var region := NavigationRegion3D.new()
var fires := {}
var doors := []
var fog: MeshInstance3D
var fog_wall: StaticBody3D
var fog_i: Interact
var boss: Boss
var stain: Node3D
var in_boss := false
var _area := ""
var _rng := RandomNumberGenerator.new()
var _t := 0.0

const SPAWNS := [
	["hollow", 12.8, 13.6, 0.0, 120.0, false], ["hollow", -11.2, 9.8, 0.0, 140.0, true],
	["hollow", -28.6, 22.0, 1.9, 190.0, false], ["hollow", -26.0, 39.5, 3.7, 60.0, true],
	["hollow", -8.0, 41.0, 4.0, 90.0, false], ["hollow", 10.0, 53.0, 4.0, 200.0, true], ["halberdier", 2.4, 51.0, 4.0, 180.0, false],
	["hollow", -3.0, 74.0, 4.0, 170.0, false], ["hollow", 8.6, 82.0, 4.0, 120.0, true], ["halberdier", -.5, 90.0, 4.0, 180.0, false],
]

static func at(x: float, y: float, h: float) -> Vector3: return Vector3(x, h, -y)

func _ready() -> void:
	Game.level = self
	_rng.seed = 7
	world.name = "Mondo"
	add_child(region)
	region.add_child(world)
	add_child(actors)
	_environment()
	_build()
	_interactions()
	_navmesh()

# ------------------------------------------------------------------ posa dei pezzi
func mesh_of(n: String) -> Mesh:
	if not _mesh.has(n):
		var s: Node = load(E % n).instantiate()
		var m: MeshInstance3D = s.find_children("*", "MeshInstance3D", true, false)[0]
		_mesh[n] = m.mesh
		s.free()
	return _mesh[n]

func put(n: String, x: float, y: float, h := 0.0, rot := 0.0, sc: Variant = 1.0, col := true, far := 0.0) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	m.mesh = mesh_of(n)
	m.position = at(x, y, h)
	m.rotation.y = deg_to_rad(rot)
	var s: Vector3 = sc if sc is Vector3 else Vector3.ONE * float(sc)
	m.scale = s
	m.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	if far > 0.0:
		m.visibility_range_end = far
		m.visibility_range_end_margin = 4.0
		m.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
	world.add_child(m)
	if col and COL.has(n):
		_collide(m, n, s)
	return m

func _collide(m: MeshInstance3D, n: String, s: Vector3) -> StaticBody3D:
	var c: Array = COL[n]
	var b := StaticBody3D.new()
	b.collision_layer = 1
	b.collision_mask = 0
	b.position = m.position
	b.rotation = m.rotation
	match c[0]:
		"tri":
			if not _shape.has(n):
				_shape[n] = mesh_of(n).get_faces()
			var f: PackedVector3Array = _shape[n]
			var g := PackedVector3Array()
			g.resize(f.size())
			for i in f.size():
				g[i] = f[i] * s
			var t := ConcavePolygonShape3D.new()
			t.set_faces(g)
			_add_shape(b, t, Vector3.ZERO)
		"cyl":
			var q := CylinderShape3D.new()
			q.radius = c[1] * s.x
			q.height = c[2] * s.y
			_add_shape(b, q, Vector3(0, q.height / 2, 0))
		"box":
			_box(b, c[1] * s, c[2] * s)
		"gate":
			var w: float = c[1] * s.x
			var hw := (w - 4.2) / 2.0
			for k in [-1, 1]:
				_box(b, Vector3(k * (2.1 + hw / 2.0), c[2] / 2.0, 0), Vector3(hw, c[2], c[3]))
			_box(b, Vector3(0, (c[2] + 5.4) / 2.0, 0), Vector3(4.4, c[2] - 5.4, c[3]))
	world.add_child(b)
	return b

func _box(b: StaticBody3D, c: Vector3, s: Vector3) -> void:
	var q := BoxShape3D.new()
	q.size = s
	_add_shape(b, q, c)

func _add_shape(b: StaticBody3D, q: Shape3D, p: Vector3) -> void:
	var c := CollisionShape3D.new()
	c.shape = q
	c.position = p
	b.add_child(c)

func solid(x: float, y: float, h: float, size: Vector3, rot := 0.0, tilt := 0.0) -> StaticBody3D:
	var b := StaticBody3D.new()
	b.collision_layer = 1
	b.position = at(x, y, h)
	b.rotation = Vector3(tilt, deg_to_rad(rot), 0)
	_box(b, Vector3.ZERO, size)
	world.add_child(b)
	return b

## Barriera invisibile lungo un segmento.
func fence(x0: float, y0: float, x1: float, y1: float, h := 0.0) -> void:
	var L := Vector2(x1 - x0, y1 - y0).length()
	solid((x0 + x1) / 2, (y0 + y1) / 2, h + 3.0, Vector3(L + .3, 9.0, .3), rad_to_deg(atan2(y1 - y0, x1 - x0)))

func wall_run(n: String, x0: float, y0: float, x1: float, y1: float, h: float, rot: float, alt := "") -> void:
	var L := Vector2(x1 - x0, y1 - y0).length()
	var k := maxi(1, roundi(L / 6.0))
	for i in k:
		var t := (i + .5) / k
		put(alt if alt != "" and _rng.randf() < .4 else n, lerpf(x0, x1, t), lerpf(y0, y1, t), h, rot, Vector3(L / (6.0 * k), 1, 1))

# ------------------------------------------------------------------ atmosfera
func _environment() -> void:
	env = Environment.new()
	var sky := Sky.new()
	sky_mat = ShaderMaterial.new()
	sky_mat.shader = load("res://shaders/sky.gdshader")
	sky_mat.set_shader_parameter("fx_noise", Vfx.tex.noise)
	sky_mat.set_shader_parameter("inline_clouds", Game.compat)
	sky.sky_material = sky_mat
	sky.radiance_size = Sky.RADIANCE_SIZE_128
	sky.process_mode = Sky.PROCESS_MODE_INCREMENTAL
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_sky_contribution = .75
	env.ambient_light_color = Color(.42, .47, .60)
	env.ambient_light_energy = 2.3
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = 1.4
	env.glow_enabled = true
	env.glow_intensity = .55
	env.glow_bloom = .04
	env.glow_hdr_threshold = 1.1
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SCREEN
	env.fog_enabled = true
	env.fog_light_color = Color(.25, .25, .30)
	env.fog_light_energy = .32
	env.fog_sun_scatter = .10
	env.fog_density = .0050
	env.fog_aerial_perspective = .35
	env.fog_sky_affect = .0
	env.fog_height = -2.0
	env.fog_height_density = .10
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.08
	env.adjustment_saturation = 1.06
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	sun = DirectionalLight3D.new()
	sun.light_color = Color(1, .76, .56)
	sun.light_energy = 2.1
	sun.light_angular_distance = .6
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 75.0
	sun.directional_shadow_split_1 = .08
	sun.directional_shadow_split_2 = .2
	sun.directional_shadow_split_3 = .5
	sun.shadow_bias = .04
	sun.shadow_normal_bias = 1.4
	sun.light_volumetric_fog_energy = .75
	add_child(sun)
	sun.look_at_from_position(Vector3(.25, .42, -.87), Vector3.ZERO)
	var fill := DirectionalLight3D.new()
	fill.light_color = Color(.52, .62, .85)
	fill.light_energy = 1.0
	fill.light_specular = .35
	fill.light_volumetric_fog_energy = 0.0
	fill.sky_mode = DirectionalLight3D.SKY_MODE_LIGHT_ONLY
	add_child(fill)
	fill.look_at_from_position(Vector3(-.5, .75, .8), Vector3.ZERO)
	Game.settings_changed.connect(_quality)
	_quality()

func _quality() -> void:
	env.adjustment_brightness = Game.settings.bright
	var q: int = Game.settings.quality
	env.ssao_enabled = q >= 1 and not Game.compat
	env.ssao_radius = 1.4
	env.ssao_intensity = 2.2
	env.ssil_enabled = q >= 3 and not Game.compat
	env.ssr_enabled = q >= 2 and not Game.compat
	env.ssr_max_steps = 48
	env.volumetric_fog_enabled = q >= 1 and not Game.compat
	env.volumetric_fog_density = .010
	env.volumetric_fog_albedo = Color(.62, .70, .86)
	env.volumetric_fog_anisotropy = .55
	env.volumetric_fog_length = 70.0
	env.volumetric_fog_sky_affect = .12
	env.volumetric_fog_ambient_inject = .12
	env.sdfgi_enabled = q >= 3 and not Game.compat
	env.sdfgi_max_distance = 90.0
	env.sdfgi_energy = .8
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS if q <= 1 else DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS

func rage(v: float) -> void:
	var t := create_tween().set_parallel()
	t.tween_method(func(x: float) -> void: sky_mat.set_shader_parameter("rage", x), sky_mat.get_shader_parameter("rage") if sky_mat.get_shader_parameter("rage") != null else 0.0, v, 2.0)
	t.tween_property(sun, "light_color", Color(1, .42, .20) if v > .5 else Color(1, .76, .56), 2.0)
	t.tween_property(env, "fog_light_color", Color(.42, .20, .13) if v > .5 else Color(.25, .25, .30), 2.0)

# ------------------------------------------------------------------ costruzione
func _build() -> void:
	var t := put("terreno", 0, 0, 0, 0, 1.0, false)
	var tb := StaticBody3D.new()
	var ts := ConcavePolygonShape3D.new()
	ts.set_faces(mesh_of("terreno").get_faces())
	_add_shape(tb, ts, Vector3.ZERO)
	world.add_child(tb)
	t.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	for f in [["monti", 0, 60, 0, 0, 1.0], ["castello", -70, 300, 0, 0, 1.6], ["castello", 95, 330, -10, 10, 1.3]]:
		var m := put(f[0], f[1], f[2], f[3], f[4], f[5], false)
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for g in [[-46, 8, -14, 0, 1.0], [48, 22, -18, 60, 1.2], [44, 84, -14, 140, 1.1], [-44, 78, -20, 20, 1.3], [-40, 126, -12, 80, 1.0], [42, 140, -16, 200, 1.2], [-14, 176, -20, 10, 1.4], [30, 178, -24, 300, 1.5], [-34, -38, -14, 50, 1.1], [30, -44, -18, 170, 1.3]]:
		put("guglia", g[0], g[1], g[2], g[3], g[4], false)
	_cemetery()
	_path()
	_court()
	_nave()
	_arena()
	_grass()
	_dustmotes()

func _cemetery() -> void:
	# scalinata 4 x 6 gradini
	for i in 4:
		put("scala", 0, 21.2 + 2.16 * i, 1.0 * i, 0, 1.0, false)
	var L := Vector2(8.64, 4.0).length()
	solid(0, 21.2 + 4.32 - .12, 2.0 - .16, Vector3(7.0, .3, L + .7), 0, atan2(4.0, 8.64))
	for s in [-1, 1]:
		solid(s * 3.72, 25.5, 2.0, Vector3(.5, 7, 9.6))
	fence(-19.4, -18.4, 19.4, -18.4)
	fence(19.4, -18.4, 19.4, 19.4)
	fence(19.4, 19.4, 3.9, 19.4)
	fence(-3.9, 19.4, -19.4, 19.4)
	fence(-19.4, -18.4, -19.4, .2)
	fence(-19.4, 7.8, -19.4, 19.4)
	for x in range(-18, 19, 3):
		if _rng.randf() < .86:
			put("inferriata", x, -18.2, _rng.randf_range(-.12, 0), _rng.randf_range(-3, 3), 1.0, false)
	for y in range(-16, 19, 3):
		if _rng.randf() < .84:
			put("inferriata", 19.1, y, _rng.randf_range(-.12, 0), 90 + _rng.randf_range(-3, 3), 1.0, false)
		if (y < -1 or y > 9) and _rng.randf() < .8:
			put("inferriata", -19.1, y, _rng.randf_range(-.12, 0), 90 + _rng.randf_range(-3, 3), 1.0, false)
	for y in [-13.0, -9.4, -5.8, -2.0, 2.0, 11.6, 15.2]:
		for x in [-15.5, -12.6, -9.7, -6.8, 6.4, 9.3, 12.2, 15.1]:
			var px: float = x + _rng.randf_range(-.4, .4)
			var py: float = y + _rng.randf_range(-.4, .4)
			if _rng.randf() < .24 or (px < -8 and py > -1 and py < 7):
				continue
			put(["lapide_a", "lapide_a", "lapide_b", "lapide_c"][_rng.randi() % 4], px, py, _rng.randf_range(-.12, .0), _rng.randf_range(-9, 9), _rng.randf_range(.95, 1.3), true, 60)
	for p in [[-13.5, 6.8, 0, 100], [13.4, 7.4, 0, 60], [16, -14.6, 0, 20]]:
		put("sarcofago", p[0], p[1], p[2], p[3])
	for p in [["albero_a", -5.6, -7.5, 20], ["albero_b", 11, .2, 120], ["albero_a", 16.6, 13.4, 210], ["albero_b", -16.4, 14.2, 70], ["albero_b", -16.8, -10.6, 300], ["albero_a", 6.5, -16, 160]]:
		put(p[0], p[1], p[2], -.05, p[3], _rng.randf_range(.95, 1.2))
	for p in [[-5.4, 18.6, 1], [5.8, 18.4, 2], [18, 2, 0], [-18.2, 9.4, 1], [-18.4, -4, 2], [17.8, -8, 1]]:
		put(["roccia_a", "roccia_b", "roccia_b"][p[2]], p[0], p[1], .1, _rng.randf() * 360, _rng.randf_range(.8, 1.1))
	put("statua", -6.6, 14.6, 0, 20, .95)
	put("macerie_b", 7.6, 14.4, 0, 0)
	for p in [[-3.9, 20.3], [3.9, 20.3]]:
		put("braciere", p[0], p[1], .05)
		Vfx.flame(world, at(p[0], p[1], 1.15), .85, 2.6, true, 10.0)

func _path() -> void:
	var P := [Vector2(-17, 2), Vector2(-26, 9), Vector2(-29.5, 19), Vector2(-29, 31), Vector2(-27, 42), Vector2(-22, 48.5), Vector2(-15, 49.5)]
	for s in [-1.0, 1.0]:
		var o := []
		for i in P.size():
			var d: Vector2 = (P[mini(i + 1, P.size() - 1)] - P[maxi(i - 1, 0)]).normalized()
			o.append(P[i] + Vector2(-d.y, d.x) * 2.85 * s)
		for i in o.size() - 1:
			if i == o.size() - 2:
				continue
			fence(o[i].x, o[i].y, o[i + 1].x, o[i + 1].y, i * .8)
		for i in range(1, o.size() - 2):
			for k in 2:
				var q: Vector2 = o[i].lerp(o[i + 1], (k + _rng.randf_range(.2, .8)) / 2.0)
				var out: Vector2 = (q - P[i].lerp(P[i + 1], .5)).normalized() * .7
				put(["roccia_a", "roccia_b"][_rng.randi() % 2], q.x + out.x, q.y + out.y, i * .85 - .35, _rng.randf() * 360, _rng.randf_range(.55, .95), false)
	put("tronco_colonna", -27.2, 14.0, .95, 40)
	put("arco_rotto", -29.2, 27.0, 2.3, 0, 1.0, false)
	put("macerie_a", -30.6, 28.6, 2.55, 30, .7)
	put("braciere", -26.9, 33.0, 2.95)
	Vfx.flame(world, at(-26.9, 33.0, 4.08), .8, 2.2, false, 9.0)
	put("albero_b", -31.6, 35.0, 2.9, 20, .8, false)

func _court() -> void:
	const H := 3.9
	wall_run("muro_merlato", -20, 31, -7.0, 31, H, 0)
	wall_run("muro_merlato", 7.0, 31, 20, 31, H, 0)
	for s in [-1, 1]:
		put("torre", s * 5.5, 31.0, H - .1)
		put("torre", s * 5.5, 31.0, H - 8.6, 0, Vector3(1.06, 1, 1.06), false)
	put("porta_mura", 0, 31, 4.0)
	wall_run("muro_merlato", -20, 31.6, -20, 46.3, H, -90)
	put("porta_mura", -20, 49.5, H, -90)
	wall_run("muro_merlato", -20, 52.7, -20, 60, H, -90)
	wall_run("muro_merlato", 20, 31.6, 20, 60, H, 90)
	for s in [-1, 1]:
		put("torre", s * 20, 31, H - .1)
	put("parete_rotta2", -16.4, 60, H, 0)
	put("parete_rotta", 16.4, 60, H, 0)
	for s in [-1, 1]:
		solid(s * 16.5, 60, 9, Vector3(7.4, 12, 1))
	for y in [32.8, 38.8, 44.8, 50.8, 56.8]:
		put("pavimento", 0, y, 4.0, 90 * (int(y) % 4), 1.0, false)
	solid(0, 44.8, 3.86, Vector3(6, .3, 30))
	put("statua", 0, 44.8, 4.0, 0, 1.25)
	for p in [[-7.6, 57.2], [7.6, 57.2], [-3.9, 35.0], [3.9, 35.0]]:
		put("braciere", p[0], p[1], 3.95)
		Vfx.flame(world, at(p[0], p[1], 5.08), .9, 2.8, p[1] > 50, 11.0)
	for p in [["albero_a", -13, 37, 40], ["albero_b", 14.5, 40, 100], ["albero_a", 13, 55.6, 250]]:
		put(p[0], p[1], p[2], 3.8, p[3], 1.1)
	for p in [["sarcofago", -10.5, 52.5, 20], ["sarcofago", -13.6, 54.0, 14], ["sarcofago", 9.5, 36.4, 95], ["macerie_a", -16.4, 57.4, 0], ["macerie_c", 15.8, 57.6, 50], ["macerie_b", -17.6, 35.2, 0], ["macerie_b", 7.6, 47.2, 10], ["tronco_colonna", -8.8, 45.6, 65], ["pilastro_rotto", 11.6, 46.0, 0], ["pilastro_rotto", -11.6, 46.2, 90]]:
		put(p[0], p[1], p[2], 3.9, p[3])
	for y in [38.0, 41.0, 44.0]:
		put("lapide_b", 17.4, y, 3.9, -90, 1.2)
	for s in [-1, 1]:
		var b := put("stendardo", s * 4.6, 59.05, 12.2, 0, 1.0, false)
		b.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON

func _nave() -> void:
	const H := 4.0
	put("portale", 0, 60, H)
	for s in [-1, 1]:
		put("parete", s * 10, 60, H)
		put("parete", s * 10, 109, H)
		for i in 8:
			var y := 63.0 + i * 6
			put("parete_finestra" if _rng.randf() < .7 else "parete_finestra2", s * 12, y, H, 90 * s)
			put("contrafforte", s * 12.45, y - 3.0, H, 90 * s, 1.0, false)
		for i in 7:
			var y := 66.0 + i * 6
			var broken: bool = (s == 1 and i == 2) or (s == -1 and i == 4)
			put("pilastro_rotto" if broken else "pilastro", s * 5, y, H)
			if broken:
				put("tronco_colonna", s * 7.3, y + .8, H, 30 * s)
				put("macerie_a", s * 6.2, y - 1.3, H, 80, .6, false)
		for i in 8:
			var y := 63.0 + i * 6
			var near: bool = (s == 1 and i in [2, 3]) or (s == -1 and i in [4, 5])
			if near:
				continue
			put("arco", s * 5, y, 12.0, 90, 1.0, false)
	for i in 7:
		var y := 66.0 + i * 6
		if i in [2, 4]:
			continue
		if i == 5:
			put("arco_rotto", 0, y, 12.0, 0, Vector3(1.83, 1.35, 1), false)
		else:
			put("arco", 0, y, 12.0, 0, Vector3(1.83, 1.35, 1), false)
	put("rosone", 0, 109, H)
	for ix in 4:
		for iy in 9:
			if iy == 8 and ix in [0, 3]:
				continue
			put("pavimento", -9 + ix * 6, 63 + iy * 6, H, 90 * ((ix * 3 + iy) % 4), 1.0, false)
	solid(0, 85.5, 3.86, Vector3(26, .3, 51))
	for y in [78.0, 90.0]:
		var l := put("lampadario", 0, y, 10.6 if y < 80 else 9.4, _rng.randf() * 360, 1.0, false)
		var o := OmniLight3D.new()
		o.light_color = Color(1, .62, .32)
		o.light_energy = 1.8
		o.omni_range = 11.0
		o.position = l.position + Vector3.UP * .4
		world.add_child(o)
		for k in 12:
			if k % 3:
				var a := l.rotation.y + k / 12.0 * TAU
				_candle(l.position + Vector3(cos(a) * 1.15, .23, -sin(a) * 1.15))
	for i in 5:
		for s in [-1, 1]:
			if _rng.randf() < .7:
				put("panca" if _rng.randf() < .6 else "panca_rotta", s * 2.55, 64.6 + i * 1.7, H, _rng.randf_range(-7, 7), .95)
	for p in [[-8.7, 70, 0], [8.7, 88, 0], [-8.7, 82, 180]]:
		put("sarcofago", p[0], p[1], H, p[2])
	for p in [[-4.0, 71.1], [4.0, 77.2], [-4.0, 83.1], [5.0, 91.2], [-6.1, 101.4], [6.1, 101.2], [9.6, 104.0]]:
		put("candele", p[0], p[1], H, _rng.randf() * 360, 1.25, false, 45)
		var o := OmniLight3D.new()
		o.light_color = Color(1, .60, .30)
		o.light_energy = .9
		o.omni_range = 5.5
		o.position = at(p[0], p[1], H + .6)
		o.distance_fade_enabled = true
		o.distance_fade_begin = 32.0
		world.add_child(o)
		for k in 5:
			_candle(at(p[0] + _rng.randf_range(-.3, .3), p[1] + _rng.randf_range(-.3, .3), H + _rng.randf_range(.22, .40)))
	put("altare", 0, 103.4, H, 0)
	put("statua", -3.9, 106.2, H, 15, .95)
	put("statua", 3.9, 106.2, H, -15, .95)
	for s in [-1, 1]:
		put("stendardo", s * 11.4, 66, 13.5, -90 * s, 1.0, false)
		put("stendardo", s * 11.4, 84, 13.5, -90 * s, 1.0, false)
	put("macerie_c", 9.4, 97.0, H, 120, .8)

func _candle(p: Vector3) -> void:
	var m := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(.05, .13)
	m.mesh = q
	m.position = p
	var s: ShaderMaterial = _shape.get("candle")
	if s == null:
		s = ShaderMaterial.new()
		s.shader = Vfx.shader("flame")
		s.set_shader_parameter("noise", Vfx.tex.noise)
		s.set_shader_parameter("energy", 5.0)
		s.set_shader_parameter("speed", .5)
		_shape["candle"] = s
	m.material_override = s
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	m.visibility_range_end = 45.0
	world.add_child(m)

func _arena() -> void:
	const H := 4.0
	var c := Vector2(0, 131)
	for ix in range(-3, 4):
		for iy in range(-3, 4):
			var p := Vector2(ix * 6, iy * 6)
			if p.length() < 21.0:
				put("pavimento", c.x + p.x, c.y + p.y, H - .001 * absf(ix), 90 * absi((ix * 5 + iy * 3) % 4), 1.0, false)
	var b := StaticBody3D.new()
	var q := CylinderShape3D.new()
	q.radius = 21.4
	q.height = .3
	_add_shape(b, q, Vector3.ZERO)
	b.position = at(0, 131, 3.86)
	world.add_child(b)
	solid(0, 109.6, 3.86, Vector3(5, .3, 4))
	var ok := []
	for i in 16:
		var a := (i + .5) / 16.0 * TAU
		var p := c + Vector2(cos(a), sin(a)) * 19.6
		var south := absf(angle_difference(a, -PI / 2)) < .3
		var whole := not south and _rng.randf() < .62
		if not south:
			put("pilastro" if whole else "pilastro_rotto", p.x, p.y, H, rad_to_deg(a))
			if not whole:
				put(["macerie_a", "tronco_colonna"][_rng.randi() % 2], p.x * .96 + _rng.randf_range(-1, 1), c.y + (p.y - c.y) * .93, H, _rng.randf() * 360, .8)
		ok.append(whole)
	for i in 16:
		var a := (i + .5) / 16.0 * TAU
		var a2 := (i + 1.5) / 16.0 * TAU
		var p := (c + Vector2(cos(a), sin(a)) * 19.6 + c + Vector2(cos(a2), sin(a2)) * 19.6) / 2.0
		if ok[i] and ok[(i + 1) % 16]:
			put("arco", p.x, p.y, 12.0, rad_to_deg((a + a2) / 2.0) + 90, Vector3(1.27, 1.1, 1), false)
	for i in 24:
		var a := (i + .5) / 24.0 * TAU
		if absf(angle_difference(a, -PI / 2)) < .13:
			continue
		solid(cos(a) * 20.9, 131 + sin(a) * 20.9, 7, Vector3(.4, 10, 5.7), rad_to_deg(a))
	for s in [-1, 1]:
		fence(s * 2.3, 109, s * 2.6, 111.2, 4)
	put("trono", 0, 148.2, H, 0, 1.25)
	for p in [[-6.5, 146.5], [6.5, 146.5], [-15.6, 134], [15.6, 134], [-11.4, 119.4], [11.4, 119.4]]:
		put("braciere", p[0], p[1], H, 0, 1.25)
		Vfx.flame(world, at(p[0], p[1], H + 1.45), 1.2, 3.4, p[1] > 140, 13.0)

func _grass() -> void:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for k in 3:
		var a := k * PI / 3.0
		var x := Vector3(cos(a), 0, sin(a)) * .5
		var v := [-x, x, x + Vector3.UP * .75, -x + Vector3.UP * .75]
		var u := [Vector2(0, 1), Vector2(1, 1), Vector2(1, 0), Vector2(0, 0)]
		for i in [0, 1, 2, 0, 2, 3]:
			st.set_uv(u[i])
			st.set_normal(Vector3.UP)
			st.add_vertex(v[i])
	mm.mesh = st.commit()
	mm.mesh.surface_set_material(0, load("res://materials/grass.tres"))
	var xs := []
	var ray := RandomNumberGenerator.new()
	ray.seed = 11
	var faces := mesh_of("terreno").get_faces()
	var grid := {}
	for i in range(0, faces.size(), 3):
		var c := (faces[i] + faces[i + 1] + faces[i + 2]) / 3.0
		var n := (faces[i + 2] - faces[i]).cross(faces[i + 1] - faces[i]).normalized()
		if absf(n.y) > .93 and c.y > -.7 and c.y < 5.0:
			grid[Vector2i(roundi(c.x), roundi(c.z))] = c.y
	var keys := grid.keys()
	var noise := FastNoiseLite.new()
	noise.frequency = .09
	var N := 5200
	for i in N:
		var g: Vector2i = keys[ray.randi() % keys.size()]
		var x := g.x + ray.randf_range(-.6, .6)
		var z := g.y + ray.randf_range(-.6, .6)
		var y := -z
		if noise.get_noise_2d(x, z) < .02 or (absf(x) < 3.2 and y > 18 and y < 60) or (absf(x) < 13.5 and y > 59) or Vector2(x, y - 6).length() < 2.2:
			continue
		var s := ray.randf_range(.45, 1.15)
		xs.append(Transform3D(Basis(Vector3.UP, ray.randf() * TAU).scaled(Vector3(s, s * ray.randf_range(.7, 1.15), s)), Vector3(x, grid[g] - .06, z)))
	mm.instance_count = xs.size()
	for i in xs.size():
		mm.set_instance_transform(i, xs[i])
	var m := MultiMeshInstance3D.new()
	m.multimesh = mm
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(m)

func _dustmotes() -> void:
	for p in [[0, 85, 9, Vector3(11, 5, 24), 90], [0, 131, 8, Vector3(19, 5, 19), 130], [0, 4, 4, Vector3(19, 4, 18), 80], [0, 45, 8, Vector3(18, 4, 14), 80]]:
		var ash: bool = p[1] > 100 or p[1] < 60
		var e := Vfx.emitter({"mat": Vfx.mat("glow", 1.0, 1.1 if not ash else 2.6, 1, .3), "once": false, "n": p[4], "life": 9.0, "pre": 9.0, "box": p[3], "dir": Vector3(.3, .2 if not ash else .6, 0), "spread": 60.0, "v0": .05, "v1": .35, "turb": .5, "aabb": 26.0, "s0": .012, "s1": .032, "ramp": Vfx.grad([Color(1, .75, .5, 0), Color(1, .55 if ash else .8, .25 if ash else .6, .9), Color(1, .4, .2, 0)], [0, .4, 1])})
		e.position = at(p[0], p[1], p[2])
		add_child(e)
	for p in [[-8, -4, .3], [9, 10, .3], [0, 131, 4.3], [-28, 20, 2.0], [4, 48, 4.3], [0, -12, .3]]:
		var e := Vfx.emitter({"mat": Vfx.mat("smoke", 0.0, 1.0, 2, 1.2), "once": false, "n": 14, "life": 12.0, "pre": 12.0, "box": Vector3(9, .2, 8), "dir": Vector3(1, 0, .2), "spread": 30.0, "v0": .1, "v1": .4, "aabb": 16.0, "s0": 3.0, "s1": 6.5, "spin": 5.0, "ramp": Vfx.grad([Color(.42, .39, .40, 0), Color(.42, .39, .40, .055), Color(.42, .39, .40, 0)], [0, .5, 1])})
		e.position = at(p[0], p[1], p[2])
		add_child(e)

# ------------------------------------------------------------------ navigazione
func _navmesh() -> void:
	const PATH := "res://assets/nav.res"
	if ResourceLoader.exists(PATH) and not OS.get_cmdline_user_args().has("--bake"):
		region.navigation_mesh = load(PATH)
		return
	var n := NavigationMesh.new()
	n.geometry_parsed_geometry_type = NavigationMesh.PARSED_GEOMETRY_STATIC_COLLIDERS
	n.geometry_collision_mask = 1
	n.agent_radius = .5
	n.agent_height = 1.9
	n.agent_max_climb = .3
	n.agent_max_slope = 42.0
	n.cell_size = .25
	n.cell_height = .1
	n.filter_baking_aabb = AABB(Vector3(-34, -1.5, -153), Vector3(56, 8.5, 173))
	n.region_min_size = 20
	region.navigation_mesh = n
	region.bake_navigation_mesh(false)
	print("navmesh poligoni: ", n.get_polygon_count())
	if OS.get_cmdline_user_args().has("--bake"):
		ResourceSaver.save(n, PATH)

# ------------------------------------------------------------------ interazioni
func _interactions() -> void:
	_bonfire("cimitero", "Cimitero delle Ceneri", 0, 6, 0.0)
	_bonfire("navata", "Altare Spezzato", -8.6, 105.4, 4.0)
	_gate()
	_foggate()
	for m in [
		[0, -8.2, 0.0, "%s per attaccare, %s per un colpo pesante.\nLa resistenza verde si consuma: respira prima di insistere."  , ["attack", "heavy"]],
		[-1.9, -2.2, 0.0, "%s per rotolare: nel cuore del rotolamento nulla ti tocca.\nTieni %s per alzare lo scudo.", ["roll", "block"]],
		[2.1, 11.6, 0.0, "%s aggancia il nemico. %s un istante prima del colpo lo devia:\npoi colpisci chi barcolla.", ["lock", "parry"]],
		[-14.6, 4.2, 0.0, "Il portone in cima alla scala è sbarrato dall'altro lato.\nIl sentiero sul dirupo sale fin lassù.", []],
		[2.3, 62.4, 4.0, "%s per bere dalla fiaschetta. Attento a quando lo fai.", ["heal"]],
	]:
		_message(m)
	for it in [["anima1", 16.6, -11.6, 0.0], ["anima2", -31.0, 24.4, 2.2], ["estus", 16.8, 52.0, 3.9], ["pietra", 9.8, 105.6, 4.0], ["anima3", -17.4, 40.5, 3.9]]:
		if not Game.flag("ogg_" + it[0]):
			_item(it)

func _message(m: Array) -> void:
	var d := MeshInstance3D.new()
	var q := PlaneMesh.new()
	q.size = Vector2(1.1, .55)
	d.mesh = q
	var s := ShaderMaterial.new()
	s.shader = Vfx.shader("particle")
	var mt := StandardMaterial3D.new()
	mt.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mt.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mt.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mt.disable_fog = true
	mt.albedo_texture = Vfx.tex.cracks
	mt.albedo_color = Color(1.6, .72, .22, .9)
	d.material_override = mt
	d.position = at(m[0], m[1], m[2] + .09)
	d.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(d)
	add_child(Interact.make(d.position, "Leggi il messaggio", 1.5, func() -> void:
		var a := []
		for k in m[4]:
			a.append(Game.key_name(k))
		Game.lore.emit(m[3] % a if a.size() else m[3]), false))

func _item(it: Array) -> void:
	var n := Node3D.new()
	n.position = at(it[1], it[2], it[3] + .12)
	var p := Vfx.emitter({"mat": Vfx.mat("glow", 1.0, 3.0, 1, 0.0), "once": false, "n": 16, "life": 1.6, "sphere": .10, "dir": Vector3.UP, "spread": 14.0, "v0": .2, "v1": .7, "s0": .03, "s1": .10, "ramp": Vfx.grad([Color(.8, .9, 1, 0), Color(.8, .9, 1, .8), Color(.6, .7, 1, 0)], [0, .3, 1])})
	n.add_child(p)
	var l := OmniLight3D.new()
	l.light_color = Color(.75, .85, 1)
	l.light_energy = .8
	l.omni_range = 2.6
	l.position.y = .4
	n.add_child(l)
	add_child(n)
	var i := Interact.make(n.position, "Raccogli", 1.5, func() -> void: pass, true)
	i.action = func() -> void:
		Game.set_flag("ogg_" + it[0])
		match it[0]:
			"estus":
				Game.data.estus_max += 1
				Game.data.estus += 1
				Game.toast.emit("Scheggia di fiaschetta — un sorso in più")
			"pietra":
				Game.data.dmg_mul = 1.15
				Game.toast.emit("Pietra d'ambra — la tua lama è più affilata")
			_:
				Game.souls += 250
				Game.toast.emit("Anima di un soldato perduto — 250 anime")
		Sfx.ui("ui_ok", -4)
		Vfx.embers(n.global_position + Vector3.UP * .4, 14, 1.0)
		n.queue_free()
		i.queue_free()
	add_child(i)

func _bonfire(id: String, title: String, x: float, y: float, h: float) -> void:
	put("falo", x, y, h)
	var f := {"id": id, "title": title, "pos": at(x, y, h), "flame": null}
	fires[id] = f
	var i := Interact.make(f.pos, "", 2.3, func() -> void: pass, false)
	f.i = i
	i.action = func() -> void: Game.main.use_fire(id)
	add_child(i)
	if id in Game.data.fires:
		light_fire(id, false)
	else:
		i.label = "Accendi il falò"

func light_fire(id: String, fx := true) -> void:
	var f: Dictionary = fires[id]
	if f.flame:
		return
	f.flame = Vfx.flame(self, f.pos + Vector3.UP * .22, .95, 3.2, true, 12.0)
	f.i.label = "Riposa al falò"
	Sfx.loop_at("fire_loop", self, f.pos + Vector3.UP * .5, 2.0)
	if fx:
		if not id in Game.data.fires:
			Game.data.fires.append(id)
		Sfx.at("bonfire_lit", f.pos, 3.0)
		Vfx.fireburst(f.pos + Vector3.UP * .4, .9)
		Vfx.ring(f.pos, 5.0, 1.1, .8)
		Game.hud.big("FALÒ ACCESO", Color(1, .66, .30))

func _gate() -> void:
	var l: Array[Node3D] = []
	for s in [0, 1]:
		var h := Node3D.new()
		h.position = at(-2.08 if s == 0 else 2.08, 31.0, 4.02)
		var m := MeshInstance3D.new()
		m.mesh = mesh_of("cancello")
		if s == 1:
			m.scale = Vector3(-1, 1, 1)
		h.add_child(m)
		var b := AnimatableBody3D.new()
		b.sync_to_physics = false
		b.collision_layer = 1
		var c := CollisionShape3D.new()
		var q := BoxShape3D.new()
		q.size = Vector3(2.05, 6.4, .25)
		c.shape = q
		c.position = Vector3(1.02 if s == 0 else -1.02, 3.2, 0)
		b.add_child(c)
		h.add_child(b)
		add_child(h)
		l.append(h)
	doors = l
	if Game.flag("portone"):
		doors[0].rotation.y = 1.75
		doors[1].rotation.y = -1.75
		return
	var a := Interact.make(at(0, 30.0, 4.0), "Apri il portone", 1.4, func() -> void: Game.toast.emit("Non si apre da questo lato"), false)
	var b := Interact.make(at(0, 32.2, 4.0), "Apri il portone", 1.6, func() -> void: pass, true)
	b.action = func() -> void:
		Game.set_flag("portone")
		a.queue_free()
		b.queue_free()
		Sfx.at("door", at(0, 31, 5), 5.0)
		Game.shake(.3)
		Vfx.dust(at(0, 31, 4.2), 2.0)
		var t := create_tween().set_parallel()
		t.tween_property(doors[0], "rotation:y", 1.75, 2.4).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN_OUT)
		t.tween_property(doors[1], "rotation:y", -1.75, 2.4).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN_OUT)
		Game.toast.emit("Scorciatoia aperta")
		Game.save_game()
	add_child(a)
	add_child(b)

func _foggate() -> void:
	fog = MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(4.4, 5.8)
	fog.mesh = q
	var s := ShaderMaterial.new()
	s.shader = Vfx.shader("fog_gate")
	s.set_shader_parameter("noise", Vfx.tex.noise)
	fog.material_override = s
	fog.position = at(0, 108.9, 6.9)
	add_child(fog)
	fog_wall = solid(0, 109, 7, Vector3(4.4, 6, .3))
	fog_wall.reparent(self)
	fog_i = Interact.make(at(0, 107.8, 4.0), "Attraversa la nebbia", 1.9, func() -> void: Game.main.enter_fog(), false)
	add_child(fog_i)
	if Game.flag("boss"):
		_fog(false)

func _fog(on: bool) -> void:
	fog.visible = on
	fog_wall.process_mode = Node.PROCESS_MODE_INHERIT if on else Node.PROCESS_MODE_DISABLED
	fog_wall.collision_layer = 1 if on else 0
	fog_i.enabled = on and not in_boss

# ------------------------------------------------------------------ nemici
func spawn_enemies() -> void:
	for c in actors.get_children():
		c.queue_free()
		c.remove_from_group("nemici")
	_tok.clear()
	for s in SPAWNS:
		var e := Enemy.new().setup(s[0])
		e.sitting = s[5]
		actors.add_child(e)
		e.position = at(s[1], s[2], s[3] + .25)
		e.rotation.y = deg_to_rad(s[4])
		e.home = e.position
		e.reset_physics_interpolation()
	boss = null
	in_boss = false
	if not Game.flag("boss"):
		boss = Boss.new()
		actors.add_child(boss)
		boss.position = at(0, 138, 4.1)
		boss.rotation.y = PI
		boss.home = boss.position
		boss.reset_physics_interpolation()
		_fog(true)
	rage(0.0)

func token(e: Enemy) -> bool:
	_tok = _tok.filter(func(x: Variant) -> bool: return is_instance_valid(x) and not x.dead and x.st == "attack")
	if _tok.size() >= 2 and not e in _tok:
		return false
	if not e in _tok:
		_tok.append(e)
	return true

func release(e: Enemy) -> void: _tok.erase(e)

func start_boss() -> void:
	in_boss = true
	_fog(true)
	Sfx.music("", 1.5)
	if boss:
		boss.begin()

func boss_defeated() -> void:
	Game.set_flag("boss")
	Sfx.music("", 2.5)
	Game.hud.boss(null)
	Game.camera.boss = false
	in_boss = false
	await get_tree().create_timer(3.2, false).timeout
	Sfx.ui("victory", 0)
	Game.hud.big("RE ABBATTUTO", Color(1, .74, .36), 5.0)
	rage(0.0)
	await get_tree().create_timer(3.5, false).timeout
	_fog(false)
	_final_fire()
	Sfx.music("music_ambient", 4.0, -7.0)
	Game.save_game()

func _final_fire() -> void:
	if has_node("FaloFinale"):
		return
	var n := Node3D.new()
	n.name = "FaloFinale"
	add_child(n)
	var m := put("falo", 0, 131, 4.0, 0, 1.25)
	Vfx.fireburst(m.position + Vector3.UP * .4, .6)
	Vfx.flame(self, m.position + Vector3.UP * .2, .6, 2.0, true, 10.0)
	add_child(Interact.make(m.position, "Lega il fuoco", 2.6, func() -> void: Game.main.ending(), true))

# ------------------------------------------------------------------ morte e anime perdute
func on_player_death() -> void:
	var p := Game.player.global_position
	if Game.souls > 0:
		if in_boss:
			p = at(0, 106.8, 4.0)
		elif p.y < -6.0:
			p = _safe
		Game.data.stain = [p.x, p.y, p.z, Game.souls]
	else:
		Game.data.stain = null
	Game.souls = 0
	Game.main.player_died()

func place_stain() -> void:
	if stain:
		stain.queue_free()
		stain = null
	var d: Variant = Game.data.stain
	if d == null:
		return
	stain = Node3D.new()
	stain.position = Vector3(d[0], d[1] + .1, d[2])
	var e := Vfx.emitter({"mat": Vfx.mat("glow", 1.0, 3.0, 1, 0.0), "once": false, "n": 26, "life": 1.8, "ring": .4, "dir": Vector3.UP, "spread": 10.0, "v0": .25, "v1": .9, "turb": .5, "s0": .03, "s1": .09, "ramp": Vfx.grad([Color(.35, 1, .55, 0), Color(.35, 1, .55, .9), Color(.1, .7, .3, 0)], [0, .3, 1])})
	stain.add_child(e)
	var l := OmniLight3D.new()
	l.light_color = Color(.4, 1, .6)
	l.omni_range = 4.0
	l.position.y = .5
	stain.add_child(l)
	add_child(stain)
	var i := Interact.make(Vector3.ZERO, "Recupera le anime perdute", 1.8, func() -> void: pass, false)
	i.action = func() -> void:
		var v: int = int(Game.data.stain[3])
		Game.data.stain = null
		Vfx.wisps(stain.global_position + Vector3.UP * .5, v)
		Sfx.ui("souls", -2)
		Game.souls += v
		Game.hud.big("ANIME RECUPERATE", Color(.55, 1, .7), 2.4)
		stain.queue_free()
		stain = null
	stain.add_child(i)

var _safe := Vector3.ZERO
func _process(d: float) -> void:
	_t += d
	Game.data.time += d
	var p := Game.player
	if p == null:
		return
	if p.is_on_floor():
		_safe = p.global_position
	var y := -p.global_position.z
	var a := "Cimitero delle Ceneri"
	if y > 109.8:
		a = "Trono dell'Eclissi"
	elif y > 60.5:
		a = "Navata dei Penitenti"
	elif y > 31 and p.global_position.x > -20:
		a = "Corte del Giuramento"
	elif p.global_position.x < -19.5:
		a = "Sentiero del Dirupo"
	elif y > 20:
		a = _area if _area != "" else a
	if a != _area:
		if _area != "" or _t > 2.0:
			Game.area_entered.emit(a)
		_area = a
		Sfx.reverb(.22 if "Navata" in a else .06)
