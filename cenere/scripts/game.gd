extends Node
## Stato globale: comandi, impostazioni, progressi, salvataggi, hit-stop.

signal souls_changed(value: int)
signal settings_changed
signal toast(text: String)
signal area_entered(title: String)
signal lore(text: String)

const SAVE := "user://salvataggio.json"
const CONF := "user://impostazioni.cfg"

var settings := {"quality": 2, "master": 0.9, "music": 0.7, "sfx": 0.95, "bright": 1.0, "sens": 1.0, "pad_sens": 1.0, "invert_y": false, "shake": 1.0, "fullscreen": true, "vsync": true, "blood": true}
var data := {}
var souls := 0: set = _set_souls
var pad := false
var web := false
var compat := false
var bot := ""   # modalità collaudo
var main: Node
var level: Node3D
var player: Node3D
var hud: CanvasLayer
var camera: Node3D
var _hs := 0

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	web = OS.has_feature("web")
	compat = RenderingServer.get_current_rendering_method() == "gl_compatibility"
	_setup_input()
	new_data()
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--bot="):
			bot = a.trim_prefix("--bot=")
			if OS.has_environment("QUAL"):
				settings.quality = int(OS.get_environment("QUAL"))
	load_settings()

func _input(e: InputEvent) -> void:
	if e is InputEventJoypadButton or (e is InputEventJoypadMotion and absf(e.axis_value) > 0.5):
		pad = true
	elif e is InputEventKey or e is InputEventMouseButton:
		pad = false

# ------------------------------------------------------------------ comandi
func _setup_input() -> void:
	var k := func(c: Key) -> InputEvent:
		var e := InputEventKey.new()
		e.physical_keycode = c
		return e
	var m := func(b: MouseButton) -> InputEvent:
		var e := InputEventMouseButton.new()
		e.button_index = b
		return e
	var j := func(b: JoyButton) -> InputEvent:
		var e := InputEventJoypadButton.new()
		e.button_index = b
		return e
	var ax := func(a: JoyAxis, v: float) -> InputEvent:
		var e := InputEventJoypadMotion.new()
		e.axis = a
		e.axis_value = v
		return e
	var map := {
		"move_f": [k.call(KEY_W), ax.call(JOY_AXIS_LEFT_Y, -1.0)], "move_b": [k.call(KEY_S), ax.call(JOY_AXIS_LEFT_Y, 1.0)],
		"move_l": [k.call(KEY_A), ax.call(JOY_AXIS_LEFT_X, -1.0)], "move_r": [k.call(KEY_D), ax.call(JOY_AXIS_LEFT_X, 1.0)],
		"look_u": [k.call(KEY_UP), ax.call(JOY_AXIS_RIGHT_Y, -1.0)], "look_d": [k.call(KEY_DOWN), ax.call(JOY_AXIS_RIGHT_Y, 1.0)],
		"look_l": [k.call(KEY_LEFT), ax.call(JOY_AXIS_RIGHT_X, -1.0)], "look_r": [k.call(KEY_RIGHT), ax.call(JOY_AXIS_RIGHT_X, 1.0)],
		"roll": [k.call(KEY_SPACE)], "sprint": [k.call(KEY_SHIFT)], "dodge_pad": [j.call(JOY_BUTTON_B)],
		"attack": [m.call(MOUSE_BUTTON_LEFT), j.call(JOY_BUTTON_RIGHT_SHOULDER)],
		"heavy": [k.call(KEY_F), ax.call(JOY_AXIS_TRIGGER_RIGHT, 1.0)],
		"block": [m.call(MOUSE_BUTTON_RIGHT), j.call(JOY_BUTTON_LEFT_SHOULDER)],
		"parry": [k.call(KEY_Q), ax.call(JOY_AXIS_TRIGGER_LEFT, 1.0)],
		"lock": [k.call(KEY_TAB), m.call(MOUSE_BUTTON_MIDDLE), j.call(JOY_BUTTON_RIGHT_STICK)],
		"heal": [k.call(KEY_R), j.call(JOY_BUTTON_X)], "interact": [k.call(KEY_E), j.call(JOY_BUTTON_A)],
		"walk": [k.call(KEY_CTRL)], "pause": [k.call(KEY_ESCAPE), j.call(JOY_BUTTON_START)],
	}
	for a in map:
		if not InputMap.has_action(a):
			InputMap.add_action(a, 0.3)
		for e in map[a]:
			InputMap.action_add_event(a, e)

func key_name(a: String) -> String:
	if pad:
		return {"interact": "A", "attack": "RB", "heavy": "RT", "block": "LB", "parry": "LT", "roll": "B", "heal": "X", "lock": "R3", "sprint": "B (tieni)"}.get(a, "?")
	return {"interact": "E", "attack": "Mouse sx", "heavy": "F", "block": "Mouse dx", "parry": "Q", "roll": "Spazio", "heal": "R", "lock": "Tab", "sprint": "Shift"}.get(a, "?")

# ------------------------------------------------------------------ progressi
func new_data() -> void:
	data = {"souls": 0, "vig": 10, "tem": 10, "for": 10, "level": 1, "estus": 5, "estus_max": 5, "fire": "cimitero", "fires": [], "flags": {}, "stain": null, "deaths": 0, "time": 0.0, "dmg_mul": 1.0}
	souls = 0

func _set_souls(v: int) -> void:
	souls = maxi(v, 0)
	data["souls"] = souls
	souls_changed.emit(souls)

func flag(n: String) -> bool:
	return data.flags.has(n)

func set_flag(n: String) -> void:
	data.flags[n] = true

func level_cost() -> int:
	return int(180 + 70 * (data.level - 1) + 6 * pow(data.level - 1, 2))

func max_hp() -> float: return 100.0 + 11.0 * (data.vig - 10)
func max_st() -> float: return 100.0 + 5.0 * (data.tem - 10)
func damage() -> float: return (25.0 + 2.4 * (data["for"] - 10)) * data.dmg_mul

func has_save() -> bool:
	return FileAccess.file_exists(SAVE)

func save_game() -> void:
	if bot != "":
		return
	var f := FileAccess.open(SAVE + ".tmp", FileAccess.WRITE)
	if f == null:
		push_warning("Salvataggio non riuscito")
		return
	f.store_string(JSON.stringify(data))
	f.close()
	DirAccess.rename_absolute(SAVE + ".tmp", SAVE)

func load_game() -> bool:
	if not has_save():
		return false
	var d: Variant = JSON.parse_string(FileAccess.get_file_as_string(SAVE))
	if typeof(d) != TYPE_DICTIONARY:
		return false
	new_data()
	for k in data:
		if d.has(k):
			var v: Variant = d[k]
			if typeof(data[k]) == TYPE_INT:
				v = int(v)
			data[k] = v
	souls = data.souls
	return true

# ------------------------------------------------------------------ impostazioni
func load_settings() -> void:
	var c := ConfigFile.new()
	if web:
		settings.quality = 1
		settings.fullscreen = false
	if bot == "" and c.load(CONF) == OK:
		for k in settings:
			settings[k] = c.get_value("gioco", k, settings[k])
	apply_settings()

func save_settings() -> void:
	apply_settings()
	if bot != "":
		return
	var c := ConfigFile.new()
	for k in settings:
		c.set_value("gioco", k, settings[k])
	c.save(CONF)

func apply_settings() -> void:
	if bot == "" and DisplayServer.get_name() != "headless":
		if not web:
			var w := DisplayServer.WINDOW_MODE_FULLSCREEN if settings.fullscreen else DisplayServer.WINDOW_MODE_WINDOWED
			if DisplayServer.window_get_mode() != w:
				DisplayServer.window_set_mode(w)
		DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_ENABLED if settings.vsync else DisplayServer.VSYNC_DISABLED)
	var q: int = settings.quality
	var vp := get_viewport()
	vp.scaling_3d_mode = Viewport.SCALING_3D_MODE_BILINEAR if compat else Viewport.SCALING_3D_MODE_FSR2 if q == 0 else Viewport.SCALING_3D_MODE_BILINEAR
	vp.scaling_3d_scale = [0.67, 0.85, 1.0, 1.0][q]
	vp.use_taa = not compat and q >= 1
	vp.msaa_3d = Viewport.MSAA_2X if compat and q >= 1 else Viewport.MSAA_DISABLED
	vp.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if q >= 1 else Viewport.SCREEN_SPACE_AA_DISABLED
	vp.mesh_lod_threshold = [3.0, 2.0, 1.0, 0.7][q]
	RenderingServer.directional_shadow_atlas_set_size([1024, 2048, 4096, 4096][q], true)
	vp.positional_shadow_atlas_size = [1024, 2048, 4096, 4096][q]
	settings_changed.emit()

# ------------------------------------------------------------------ sensazioni
func hitstop(d: float, slow := 0.04) -> void:
	_hs += 1
	var id := _hs
	Engine.time_scale = slow
	await get_tree().create_timer(d, true, false, true).timeout
	if id == _hs:
		Engine.time_scale = 1.0

func shake(t: float) -> void:
	if camera:
		camera.add_trauma(t * settings.shake)

func rumble(weak: float, strong: float, d: float) -> void:
	if pad:
		Input.start_joy_vibration(0, weak, strong, d)
