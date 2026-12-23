class_name BladeTrail
extends MeshInstance3D
## Scia della lama costruita dai punti reali percorsi dall'arma.
var blade: Node3D
var len0 := .35
var len1 := 1.0
var on := false
var life := .16
var _pts := []
var _im := ImmediateMesh.new()

static func make(b: Node3D, l0: float, l1: float, col: Color, energy: float, fire := 0.0) -> BladeTrail:
	var t := BladeTrail.new()
	t.blade = b
	t.len0 = l0
	t.len1 = l1
	var m := ShaderMaterial.new()
	m.shader = Vfx.shader("trail")
	m.set_shader_parameter("noise", Vfx.tex.noise)
	m.set_shader_parameter("col", col)
	m.set_shader_parameter("energy", energy)
	m.set_shader_parameter("fire", fire)
	t.material_override = m
	if fire > 0.0:
		t.life = .26
	return t

func _ready() -> void:
	top_level = true
	mesh = _im
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	custom_aabb = AABB(Vector3(-500, -100, -500), Vector3(1000, 300, 1000))
	process_priority = 50

func _process(d: float) -> void:
	global_transform = Transform3D.IDENTITY
	for p in _pts:
		p[2] += d
	while not _pts.is_empty() and _pts[0][2] > life:
		_pts.pop_front()
	if on and is_instance_valid(blade) and blade.is_inside_tree():
		var x := blade.global_transform
		_pts.append([x * Vector3(0, len0, 0), x * Vector3(0, len1, 0), 0.0])
	_im.clear_surfaces()
	if _pts.size() < 3:
		return
	_im.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	var n := _pts.size()
	for i in n - 1:
		for s in 3:
			var t := s / 3.0
			var a: Vector3 = _cr(i, t, 0)
			var b: Vector3 = _cr(i, t, 1)
			var al: float = clampf(1.0 - lerpf(_pts[i][2], _pts[i + 1][2], t) / life, 0, 1)
			var u := (i + t) / n
			_im.surface_set_color(Color(1, 1, 1, al * al))
			_im.surface_set_uv(Vector2(u, 0))
			_im.surface_add_vertex(a)
			_im.surface_set_color(Color(1, 1, 1, al * al))
			_im.surface_set_uv(Vector2(u, 1))
			_im.surface_add_vertex(b)
	_im.surface_end()

func _cr(i: int, t: float, k: int) -> Vector3:
	var n := _pts.size()
	var p0: Vector3 = _pts[maxi(i - 1, 0)][k]
	var p1: Vector3 = _pts[i][k]
	var p2: Vector3 = _pts[i + 1][k]
	var p3: Vector3 = _pts[mini(i + 2, n - 1)][k]
	return p1.cubic_interpolate(p2, p0, p3, t)
