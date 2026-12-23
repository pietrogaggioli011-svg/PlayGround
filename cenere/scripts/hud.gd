extends CanvasLayer
## Interfaccia di gioco: barre, fiaschette, anime, aggancio, messaggi, schermate.

const SER := "res://assets/fonts/cinzel-latin-400-normal.woff2"
const SERB := "res://assets/fonts/cinzel-latin-700-normal.woff2"
const TXT := "res://assets/fonts/eb-garamond-latin-400-normal.woff2"
var root := Control.new()
var draw := Control.new()
var over := ColorRect.new()
var big_l := Label.new()
var big_bg := ColorRect.new()
var area_l := Label.new()
var toast_l := Label.new()
var lore_p := PanelContainer.new()
var lore_l := Label.new()
var prompt_p := PanelContainer.new()
var prompt_l := Label.new()
var souls_l := Label.new()
var hurt_v := 0.0
var _hp_t := 1.0
var _boss: Boss
var _boss_t := 1.0
var _boss_a := 0.0
var _dm := {}
var _souls := 0.0
var fx := ColorRect.new()
var f_ser: Font
var f_serb: Font
var f_txt: Font
var _tw_big: Tween
var _tw_area: Tween
var _tw_toast: Tween
var shown := true

func _ready() -> void:
	layer = 5
	process_mode = Node.PROCESS_MODE_ALWAYS
	Game.hud = self
	f_ser = load(SER)
	f_serb = load(SERB)
	f_txt = load(TXT)
	fx.set_anchors_preset(Control.PRESET_FULL_RECT)
	fx.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sm := ShaderMaterial.new()
	sm.shader = load("res://shaders/post.gdshader")
	fx.material = sm
	add_child(fx)
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	draw.set_anchors_preset(Control.PRESET_FULL_RECT)
	draw.mouse_filter = Control.MOUSE_FILTER_IGNORE
	draw.draw.connect(_draw_hud)
	root.add_child(draw)
	_lab(souls_l, f_ser, 26, Color(.93, .90, .82))
	souls_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	souls_l.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	souls_l.offset_left = -240
	souls_l.offset_right = -58
	souls_l.offset_top = -78
	souls_l.offset_bottom = -40
	root.add_child(souls_l)
	_lab(area_l, f_ser, 44, Color(.94, .90, .82))
	_center(area_l, .20)
	area_l.modulate.a = 0
	root.add_child(area_l)
	_lab(toast_l, f_txt, 26, Color(.95, .92, .85))
	_center(toast_l, .70)
	toast_l.modulate.a = 0
	root.add_child(toast_l)
	for p in [[prompt_p, prompt_l, 24, .80], [lore_p, lore_l, 27, .60]]:
		var sb := StyleBoxTexture.new()
		sb.texture = _bar_tex()
		sb.set_content_margin_all(12)
		sb.content_margin_left = 90
		sb.content_margin_right = 90
		p[0].add_theme_stylebox_override("panel", sb)
		_lab(p[1], f_txt, p[2], Color(.95, .92, .86))
		p[0].add_child(p[1])
		p[0].set_anchors_preset(Control.PRESET_CENTER)
		p[0].anchor_top = p[3]
		p[0].anchor_bottom = p[3]
		p[0].grow_horizontal = Control.GROW_DIRECTION_BOTH
		p[0].visible = false
		root.add_child(p[0])
	big_bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	big_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var bm := ShaderMaterial.new()
	bm.shader = load("res://shaders/band.gdshader")
	big_bg.material = bm
	big_bg.modulate.a = 0
	add_child(big_bg)
	_lab(big_l, f_ser, 92, Color.WHITE)
	_center(big_l, .47)
	big_l.modulate.a = 0
	add_child(big_l)
	over.color = Color.BLACK
	over.set_anchors_preset(Control.PRESET_FULL_RECT)
	over.mouse_filter = Control.MOUSE_FILTER_IGNORE
	over.modulate.a = 0
	add_child(over)
	Game.souls_changed.connect(func(_v: int) -> void: pass)
	Game.area_entered.connect(area)
	Game.toast.connect(toast)
	Game.lore.connect(lore)

func _bar_tex() -> GradientTexture2D:
	var g := Gradient.new()
	g.offsets = PackedFloat32Array([0, .25, .75, 1])
	g.colors = PackedColorArray([Color(0, 0, 0, 0), Color(0, 0, 0, .72), Color(0, 0, 0, .72), Color(0, 0, 0, 0)])
	var t := GradientTexture2D.new()
	t.gradient = g
	return t

func _lab(l: Label, f: Font, s: int, c: Color) -> void:
	l.add_theme_font_override("font", f)
	l.add_theme_font_size_override("font_size", s)
	l.add_theme_color_override("font_color", c)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, .8))
	l.add_theme_constant_override("shadow_offset_y", 2)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

func _center(l: Label, y: float) -> void:
	l.set_anchors_preset(Control.PRESET_FULL_RECT)
	l.anchor_top = y
	l.anchor_bottom = y
	l.offset_top = -60
	l.offset_bottom = 60
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE

func hurt(k: float) -> void: hurt_v = clampf(hurt_v + .45 + k, 0, 1)
func damage(e: Enemy, v: float) -> void:
	var o: Array = _dm.get(e, [0.0, 0.0])
	_dm[e] = [o[0] + v, 1.8]
func boss(b: Boss) -> void:
	if b == null:
		var t := create_tween()
		t.tween_interval(2.0)
		t.tween_property(self, "_boss_a", 0.0, 1.0)
		t.tween_callback(func() -> void: _boss = null)
	else:
		_boss = b
		_boss_t = 1.0
		_boss_a = 0.0
		create_tween().tween_property(self, "_boss_a", 1.0, 1.0)

func clear_boss() -> void:
	_boss = null
	_boss_a = 0.0

func big(t: String, c: Color, hold := 2.8) -> void:
	if _tw_big:
		_tw_big.kill()
	big_l.text = t
	big_l.add_theme_color_override("font_color", c)
	big_l.pivot_offset = Vector2(get_viewport().get_visible_rect().size.x / 2, 60)
	big_l.scale = Vector2.ONE * .94
	_tw_big = create_tween()
	_tw_big.tween_property(big_l, "modulate:a", 1.0, .9)
	_tw_big.parallel().tween_property(big_bg, "modulate:a", 1.0, .7)
	_tw_big.parallel().tween_property(big_l, "scale", Vector2.ONE * 1.03, hold + 1.4)
	_tw_big.chain().tween_property(big_l, "modulate:a", 0.0, .8)
	_tw_big.parallel().tween_property(big_bg, "modulate:a", 0.0, .8)

func area(t: String) -> void:
	if _tw_area:
		_tw_area.kill()
	area_l.text = t
	_tw_area = create_tween()
	_tw_area.tween_property(area_l, "modulate:a", 1.0, 1.2)
	_tw_area.tween_interval(2.0)
	_tw_area.tween_property(area_l, "modulate:a", 0.0, 1.4)

func toast(t: String) -> void:
	if _tw_toast:
		_tw_toast.kill()
	toast_l.text = t
	_tw_toast = create_tween()
	_tw_toast.tween_property(toast_l, "modulate:a", 1.0, .25)
	_tw_toast.tween_interval(2.6)
	_tw_toast.tween_property(toast_l, "modulate:a", 0.0, .7)

var _lore_pos := Vector3.ZERO
func lore(t: String) -> void:
	lore_l.text = t
	lore_p.visible = true
	_lore_pos = Game.player.global_position
	Sfx.ui("ui_move", -8, .7)

func fade(to: float, d: float) -> void:
	var t := create_tween()
	t.tween_property(over, "modulate:a", to, d)
	await t.finished

func set_prompt(t: String) -> void:
	prompt_p.visible = t != ""
	if t != "":
		prompt_l.text = "%s  —  %s" % [Game.key_name("interact"), t]

func _process(d: float) -> void:
	var rd := d
	hurt_v = maxf(hurt_v - rd * 1.6, 0)
	var p: Player = Game.player
	root.visible = shown and p != null
	if p == null:
		return
	if lore_p.visible and _lore_pos.distance_to(p.global_position) > 1.9:
		lore_p.visible = false
	var k := clampf(p.hp / p.hp_max, 0, 1)
	_hp_t = maxf(k, move_toward(_hp_t, k, rd * .35)) if hurt_v < .3 else maxf(_hp_t, k)
	if _boss:
		var bk := clampf(_boss.hp / _boss.hp_max, 0, 1) if is_instance_valid(_boss) else 0.0
		_boss_t = maxf(bk, move_toward(_boss_t, bk, rd * .10))
	_souls = lerpf(_souls, Game.souls, 1 - exp(-8 * rd))
	souls_l.text = "%d" % roundi(_souls)
	for e in _dm.keys():
		_dm[e][1] -= rd
		if _dm[e][1] <= 0 or not is_instance_valid(e):
			_dm.erase(e)
	var m: ShaderMaterial = fx.material
	m.set_shader_parameter("hurt", hurt_v)
	m.set_shader_parameter("low", clampf(1.0 - k / .3, 0, 1) if not p.dead else 0.0)
	m.set_shader_parameter("dead", move_toward(float(m.get_shader_parameter("dead") if m.get_shader_parameter("dead") != null else 0.0), 1.0 if p.dead else 0.0, rd * .5))
	draw.queue_redraw()

func _bar(r: Rect2, k: float, trail: float, c: Color, frame := true) -> void:
	draw.draw_rect(r.grow(3), Color(0, 0, 0, .55))
	draw.draw_rect(r, Color(.07, .06, .06, .85))
	draw.draw_rect(Rect2(r.position, Vector2(r.size.x * trail, r.size.y)), Color(.80, .62, .28))
	var f := Rect2(r.position, Vector2(r.size.x * k, r.size.y))
	draw.draw_rect(f, c)
	draw.draw_rect(Rect2(f.position, Vector2(f.size.x, r.size.y * .35)), Color(1, 1, 1, .13))
	if frame:
		draw.draw_rect(r.grow(2), Color(.62, .54, .42, .85), false, 1.5)
		for x in [r.position.x - 6, r.end.x + 6]:
			var o := Vector2(x, r.get_center().y)
			var h := r.size.y * .5 + 3
			draw.draw_colored_polygon(PackedVector2Array([o + Vector2(0, -h), o + Vector2(5, 0), o + Vector2(0, h), o + Vector2(-5, 0)]), Color(.72, .62, .46))

func _draw_hud() -> void:
	var p: Player = Game.player
	if p == null:
		return
	var sz := draw.size
	_bar(Rect2(62, 46, 3.5 * p.hp_max, 15), clampf(p.hp / p.hp_max, 0, 1), _hp_t, Color(.60, .07, .05))
	_bar(Rect2(62, 72, 2.9 * p.st_max, 10), clampf(p.stamina / p.st_max, 0, 1), 0, Color(.24, .47, .20) if not p.exhausted else Color(.42, .38, .16))
	# fiaschette
	var o := Vector2(84, sz.y - 92)
	var n: int = Game.data.estus
	draw.draw_circle(o, 38, Color(0, 0, 0, .5))
	draw.draw_arc(o, 38, 0, TAU, 48, Color(.62, .54, .42, .85), 1.5, true)
	var gl := Color(1, .55, .12) if n > 0 else Color(.25, .24, .23)
	draw.draw_colored_polygon(PackedVector2Array([o + Vector2(-5, -22), o + Vector2(5, -22), o + Vector2(5, -9), o + Vector2(15, 4), o + Vector2(15, 17), o + Vector2(8, 23), o + Vector2(-8, 23), o + Vector2(-15, 17), o + Vector2(-15, 4), o + Vector2(-5, -9)]), Color(.55, .52, .46, .55))
	draw.draw_colored_polygon(PackedVector2Array([o + Vector2(-11, 3), o + Vector2(11, 3), o + Vector2(12, 16), o + Vector2(6, 20), o + Vector2(-6, 20), o + Vector2(-12, 16)]), gl)
	draw.draw_string(f_ser, o + Vector2(20, 34), str(n), HORIZONTAL_ALIGNMENT_LEFT, -1, 26, Color(.95, .92, .85))
	# anime
	var q := Vector2(sz.x - 44, sz.y - 59)
	draw.draw_circle(q, 6, Color(.85, .92, 1, .9))
	draw.draw_circle(q, 11, Color(.7, .85, 1, .18))
	var cam: Camera3D = Game.camera.cam
	# aggancio
	var t: Fighter = Game.camera.target
	if t and is_instance_valid(t):
		var w := t.get_global_transform_interpolated().origin + Vector3.UP * t.height * .62
		if not cam.is_position_behind(w):
			var s := cam.unproject_position(w)
			draw.draw_circle(s, 9, Color(0, 0, 0, .25))
			draw.draw_circle(s, 4.5, Color(1, .95, .85, .95))
	for e in get_tree().get_nodes_in_group("nemici"):
		if e.is_boss or (e.hp_show <= 0 and e != t) or (e.dead and not _dm.has(e)):
			continue
		var w: Vector3 = e.get_global_transform_interpolated().origin + Vector3.UP * (e.height + .32)
		if cam.is_position_behind(w):
			continue
		var s := cam.unproject_position(w)
		_bar(Rect2(s.x - 48, s.y, 96, 5), clampf(e.hp / e.hp_max, 0, 1), 0, Color(.62, .08, .06), false)
		if _dm.has(e):
			draw.draw_string(f_ser, s + Vector2(52, 8), str(roundi(_dm[e][0])), HORIZONTAL_ALIGNMENT_LEFT, -1, 20, Color(1, .95, .85, clampf(_dm[e][1], 0, 1)))
	if _boss and _boss_a > 0.0:
		draw.draw_set_transform(Vector2.ZERO)
		var W := minf(sz.x * .56, 980)
		var r := Rect2((sz.x - W) / 2, sz.y - 118, W, 14)
		var bk := clampf(_boss.hp / _boss.hp_max, 0, 1) if is_instance_valid(_boss) else 0.0
		draw.draw_string(f_ser, r.position + Vector2(0, -14), "Vesper, Re di Cenere", HORIZONTAL_ALIGNMENT_LEFT, -1, 26, Color(.95, .90, .82, _boss_a))
		if _boss_a > .3:
			_bar(r, bk, _boss_t, Color(.60, .07, .05))
		if is_instance_valid(_boss) and _dm.has(_boss):
			draw.draw_string(f_ser, Vector2(r.end.x - 60, r.position.y - 14), str(roundi(_dm[_boss][0])), HORIZONTAL_ALIGNMENT_RIGHT, 60, 24, Color(1, .95, .85, clampf(_dm[_boss][1], 0, 1)))
