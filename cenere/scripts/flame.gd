extends Node3D
## Fiamma: strati di shader, scintille, fumo e luce tremolante.
var size := 1.0
var energy := 2.0
var rng := 9.0
var shadows := false
var light: OmniLight3D
var _t := randf() * 100.0
var level := 1.0

func _ready() -> void:
	for i in 3:
		var m := MeshInstance3D.new()
		var q := QuadMesh.new()
		q.size = Vector2(1, 1)
		q.center_offset = Vector3(0, .5, 0)
		m.mesh = q
		var s := ShaderMaterial.new()
		s.shader = Vfx.shader("flame")
		s.set_shader_parameter("noise", Vfx.tex.noise)
		s.set_shader_parameter("seed", randf() * 10.0)
		s.set_shader_parameter("speed", 1.1 + i * .35)
		s.set_shader_parameter("energy", [1.5, 1.7, 1.4][i])
		m.material_override = s
		m.scale = Vector3([.95, .70, .48][i], [1.25, 1.0, .62][i], 1) * size
		m.position = Vector3(0, -.05 * size, 0)
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(m)
	var p := Vfx.emitter({"mat": Vfx.mat("glow", 1.0, 5.0, 1, 0.0), "once": false, "n": 14, "life": 1.8, "pre": 2.0, "sphere": .22 * size, "dir": Vector3.UP, "spread": 16.0, "v0": .5 * size, "v1": 1.7 * size, "grav": Vector3(0, .5, 0), "turb": 1.4, "s0": .012, "s1": .034, "ramp": Vfx.grad([Color(1, .7, .35, 0), Color(1, .5, .15, 1), Color(.7, .08, .01, 0)], [0, .15, 1])})
	add_child(p)
	if size > .6:
		var k := Vfx.emitter({"mat": Vfx.mat("smoke", 0.0, 1.0, 2, .6), "once": false, "n": 9, "life": 3.2, "pre": 3.0, "sphere": .14 * size, "dir": Vector3.UP, "spread": 8.0, "v0": .6, "v1": 1.1, "grav": Vector3(.15, .1, 0), "s0": .35 * size, "s1": .6 * size, "spin": 20.0, "sc": [Vector2(0, .5), Vector2(1, 2.2)], "ramp": Vfx.grad([Color(.05, .045, .045, 0), Color(.05, .045, .045, .22), Color(.08, .08, .08, 0)], [0, .3, 1])})
		k.position.y = size * .7
		add_child(k)
	light = OmniLight3D.new()
	light.light_color = Color(1, .50, .20)
	light.omni_range = rng
	light.omni_attenuation = 1.25
	light.position.y = .55 * size + .15
	light.shadow_enabled = shadows and Game.settings.quality >= 1
	light.shadow_bias = .06
	light.distance_fade_enabled = true
	light.distance_fade_begin = 34.0
	light.distance_fade_length = 10.0
	light.distance_fade_shadow = 24.0
	light.light_volumetric_fog_energy = 1.6
	add_child(light)

func _process(d: float) -> void:
	_t += d
	var f := .84 + .10 * sin(_t * 11.0) * sin(_t * 7.3) + .07 * sin(_t * 23.0 + 1.3) + .05 * sin(_t * 3.1)
	light.light_energy = energy * f * level
	light.position.x = sin(_t * 9.0) * .03
	light.position.z = cos(_t * 8.0) * .03
