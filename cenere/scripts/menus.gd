extends CanvasLayer
## Menu: titolo, pausa, impostazioni, falò, comandi, finale.

var root := Control.new()
var _stack := []
var theme_g := Theme.new()
const GOLD := Color(.88, .74, .50)
const TXTC := Color(.86, .83, .77)

func _ready() -> void:
	layer = 10
	process_mode = Node.PROCESS_MODE_ALWAYS
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	var f: Font = load("res://assets/fonts/cinzel-latin-400-normal.woff2")
	var g: Font = load("res://assets/fonts/eb-garamond-latin-400-normal.woff2")
	theme_g.default_font = g
	theme_g.default_font_size = 25
	theme_g.set_font("font", "Button", f)
	theme_g.set_font_size("font_size", "Button", 29)
	var e := StyleBoxEmpty.new()
	e.set_content_margin_all(7)
	e.content_margin_left = 44
	e.content_margin_right = 44
	var h := StyleBoxTexture.new()
	var gr := Gradient.new()
	gr.offsets = PackedFloat32Array([0, .3, .7, 1])
	gr.colors = PackedColorArray([Color(.75, .33, .08, 0), Color(.75, .33, .08, .42), Color(.75, .33, .08, .42), Color(.75, .33, .08, 0)])
	var gt := GradientTexture2D.new()
	gt.gradient = gr
	h.texture = gt
	h.set_content_margin_all(7)
	h.content_margin_left = 44
	h.content_margin_right = 44
	for s in ["normal", "disabled"]:
		theme_g.set_stylebox(s, "Button", e)
	for s in ["hover", "focus", "pressed"]:
		theme_g.set_stylebox(s, "Button", h)
	theme_g.set_color("font_color", "Button", TXTC)
	for s in ["font_hover_color", "font_focus_color", "font_pressed_color"]:
		theme_g.set_color(s, "Button", Color(1, .93, .80))
	theme_g.set_color("font_disabled_color", "Button", Color(.45, .43, .40))
	theme_g.set_color("font_color", "Label", TXTC)
	var tr := StyleBoxFlat.new()
	tr.bg_color = Color(.16, .15, .14)
	tr.content_margin_top = 3
	tr.content_margin_bottom = 3
	var fl := StyleBoxFlat.new()
	fl.bg_color = Color(.72, .42, .18)
	theme_g.set_stylebox("slider", "HSlider", tr)
	theme_g.set_stylebox("grabber_area", "HSlider", fl)
	theme_g.set_stylebox("grabber_area_highlight", "HSlider", fl)
	root.theme = theme_g

func open() -> bool: return not _stack.is_empty()

func close_all() -> void:
	for s in _stack:
		s.queue_free()
	_stack.clear()

func back() -> void:
	if _stack.is_empty():
		return
	_stack.pop_back().queue_free()
	if not _stack.is_empty():
		_stack.back().visible = true
		_focus(_stack.back())

func _focus(n: Node) -> void:
	for b in n.find_children("*", "Control", true, false):
		if b.focus_mode == Control.FOCUS_ALL and b.is_visible_in_tree() and not (b is Button and b.disabled):
			b.grab_focus()
			return

func _page(dim := .72, center := true) -> VBoxContainer:
	if not _stack.is_empty():
		_stack.back().visible = false
	var c := Control.new()
	c.set_anchors_preset(Control.PRESET_FULL_RECT)
	var bg := ColorRect.new()
	bg.color = Color(0, 0, 0, dim)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	c.add_child(bg)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 8)
	v.set_anchors_preset(Control.PRESET_CENTER if center else Control.PRESET_CENTER_BOTTOM)
	v.grow_horizontal = Control.GROW_DIRECTION_BOTH
	v.grow_vertical = Control.GROW_DIRECTION_BOTH if center else Control.GROW_DIRECTION_BEGIN
	if not center:
		v.offset_bottom = -70
		v.offset_top = -70
	c.add_child(v)
	root.add_child(c)
	_stack.append(c)
	_later(c)
	return v

func _later(c: Variant) -> void:
	await get_tree().process_frame
	if is_instance_valid(c):
		_focus(c)

func _title(v: Control, t: String, s := 46) -> Label:
	var l := Label.new()
	l.text = t
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.add_theme_font_override("font", load("res://assets/fonts/cinzel-latin-400-normal.woff2"))
	l.add_theme_font_size_override("font_size", s)
	l.add_theme_color_override("font_color", GOLD)
	v.add_child(l)
	var sp := Control.new()
	sp.custom_minimum_size.y = 14
	v.add_child(sp)
	return l

func _btn(v: Control, t: String, cb: Callable, dis := false) -> Button:
	var b := Button.new()
	b.text = t
	b.disabled = dis
	b.pressed.connect(func() -> void:
		Sfx.ui("ui_ok", -8)
		cb.call())
	b.focus_entered.connect(func() -> void: Sfx.ui("ui_move", -12))
	b.mouse_entered.connect(func() -> void:
		if not b.disabled:
			b.grab_focus())
	v.add_child(b)
	return b

func _text(v: Control, t: String, s := 25, c := TXTC) -> Label:
	var l := Label.new()
	l.text = t
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", s)
	l.add_theme_color_override("font_color", c)
	v.add_child(l)
	return l

func title() -> void:
	close_all()
	var v := _page(0.0, false)
	var c: Control = _stack.back()
	var g := TextureRect.new()
	var gr := Gradient.new()
	gr.offsets = PackedFloat32Array([0, .45, 1])
	gr.colors = PackedColorArray([Color(0, 0, 0, .55), Color(0, 0, 0, .05), Color(0, 0, 0, .85)])
	var gt := GradientTexture2D.new()
	gt.gradient = gr
	gt.fill_to = Vector2(0, 1)
	g.texture = gt
	g.set_anchors_preset(Control.PRESET_FULL_RECT)
	c.add_child(g)
	c.move_child(g, 1)
	var t := VBoxContainer.new()
	t.set_anchors_preset(Control.PRESET_CENTER_TOP)
	t.grow_horizontal = Control.GROW_DIRECTION_BOTH
	t.offset_top = 110
	c.add_child(t)
	var l := _title(t, "VESPRO DI CENERE", 104)
	l.add_theme_color_override("font_color", Color(.96, .90, .78))
	l.add_theme_color_override("font_shadow_color", Color(1, .35, .05, .35))
	l.add_theme_constant_override("shadow_outline_size", 26)
	_text(t, "Il sole si è spento. Qualcuno siede ancora sul trono.", 29, Color(.86, .80, .72))
	if Game.has_save():
		_btn(v, "Continua", func() -> void: Game.main.start(false))
	_btn(v, "Nuova partita", func() -> void:
		if Game.has_save():
			confirm("Il viaggio precedente andrà perduto.", func() -> void: Game.main.start(true))
		else:
			Game.main.start(true))
	_btn(v, "Impostazioni", settings)
	_btn(v, "Comandi", controls)
	if not Game.web:
		_btn(v, "Esci", func() -> void: get_tree().quit())

func confirm(t: String, cb: Callable) -> void:
	var v := _page(.85)
	_text(v, t, 30)
	_btn(v, "Annulla", back)
	_btn(v, "Procedi", cb)

func pause() -> void:
	var v := _page()
	_title(v, "Pausa")
	_btn(v, "Riprendi", func() -> void: Game.main.unpause())
	_btn(v, "Impostazioni", settings)
	_btn(v, "Comandi", controls)
	_btn(v, "Torna al titolo", func() -> void: Game.main.to_title())
	if not Game.web:
		_btn(v, "Salva ed esci", func() -> void:
			Game.save_game()
			get_tree().quit())

func _row(v: Control, n: String, w: Control) -> void:
	var h := HBoxContainer.new()
	var l := Label.new()
	l.text = n
	l.custom_minimum_size.x = 330
	h.add_child(l)
	w.custom_minimum_size = Vector2(330, 36)
	w.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	h.add_child(w)
	v.add_child(h)

func settings() -> void:
	var v := _page(.88)
	_title(v, "Impostazioni")
	var qn := ["Bassa", "Media", "Alta", "Ultra"]
	var q := Button.new()
	q.text = "‹  %s  ›" % qn[Game.settings.quality]
	q.pressed.connect(func() -> void:
		Game.settings.quality = (Game.settings.quality + 1) % 4
		q.text = "‹  %s  ›" % qn[Game.settings.quality]
		Game.save_settings())
	_row(v, "Qualità grafica", q)
	for s in [["Luminosità", "bright", .6, 1.8], ["Volume generale", "master", 0.0, 1.0], ["Musica", "music", 0.0, 1.0], ["Effetti", "sfx", 0.0, 1.0], ["Sensibilità mouse", "sens", .2, 3.0], ["Sensibilità stick", "pad_sens", .3, 2.5], ["Vibrazione schermo", "shake", 0.0, 1.5]]:
		var sl := HSlider.new()
		sl.min_value = s[2]
		sl.max_value = s[3]
		sl.step = .05
		sl.value = Game.settings[s[1]]
		var k: String = s[1]
		sl.value_changed.connect(func(x: float) -> void:
			Game.settings[k] = x
			Game.save_settings())
		_row(v, s[0], sl)
	for s in [["Inverti asse verticale", "invert_y"], ["Sangue", "blood"], ["Schermo intero", "fullscreen"], ["Sincronia verticale", "vsync"]]:
		if Game.web and s[1] in ["fullscreen", "vsync"]:
			continue
		var b := Button.new()
		var k: String = s[1]
		b.text = "Sì" if Game.settings[k] else "No"
		b.pressed.connect(func() -> void:
			Game.settings[k] = not Game.settings[k]
			b.text = "Sì" if Game.settings[k] else "No"
			Game.save_settings())
		_row(v, s[0], b)
	_btn(v, "Indietro", back)

func controls() -> void:
	var v := _page(.88)
	_title(v, "Comandi")
	var g := GridContainer.new()
	g.columns = 3
	g.add_theme_constant_override("h_separation", 60)
	g.add_theme_constant_override("v_separation", 3)
	for r in [["", "Tastiera e mouse", "Gamepad"], ["Muoviti", "W A S D", "Stick sinistro"], ["Visuale", "Mouse", "Stick destro"], ["Corri", "Shift", "Tieni B"], ["Rotola / arretra", "Spazio", "B"], ["Attacco", "Mouse sinistro", "RB"], ["Attacco pesante", "F", "RT"], ["Scudo", "Mouse destro", "LB"], ["Parata", "Q", "LT"], ["Aggancia", "Tab o rotella", "R3"], ["Fiaschetta", "R", "X"], ["Interagisci", "E", "A"], ["Pausa", "Esc", "Start"]]:
		for i in 3:
			var l := Label.new()
			l.text = r[i]
			if i == 0 or r[0] == "":
				l.add_theme_color_override("font_color", GOLD)
			g.add_child(l)
	v.add_child(g)
	_btn(v, "Indietro", back)

func bonfire(t: String) -> void:
	close_all()
	var v := _page(.0)
	var c: Control = _stack.back()
	v.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	v.grow_horizontal = Control.GROW_DIRECTION_END
	v.offset_left = 110
	_title(v, t, 40)
	_btn(v, "Sali di livello", levelup)
	for id in Game.data.fires:
		var f: Dictionary = Game.level.fires[id]
		if f.title != t:
			_btn(v, "Viaggia: " + f.title, func() -> void: Game.main.travel(id))
	_btn(v, "Alzati", func() -> void: Game.main.leave_fire())
	c.name = "falo"

func levelup() -> void:
	var v := _page(.55)
	_title(v, "Livello %d" % Game.data.level, 40)
	var cost := Game.level_cost()
	_text(v, "Anime: %d     Costo: %d" % [Game.souls, cost], 27, Color(.85, .92, 1))
	for s in [["vig", "Vigore", "vita %d → %d", Game.max_hp(), 11], ["tem", "Tempra", "resistenza %d → %d", Game.max_st(), 5], ["for", "Forza", "danno %d → %d", Game.damage(), 2.4 * Game.data.dmg_mul]]:
		var k: String = s[0]
		_btn(v, "%s %d    (%s)" % [s[1], Game.data[k], s[2] % [roundi(s[3]), roundi(s[3] + s[4])]], func() -> void:
			Game.souls -= cost
			Game.data[k] += 1
			Game.data.level += 1
			Game.player.refresh_stats(true)
			Game.save_game()
			Sfx.ui("level_up", -3)
			back()
			levelup(), Game.souls < cost)
	_btn(v, "Indietro", back)

func ending() -> void:
	close_all()
	var v := _page(1.0)
	var t: float = Game.data.time
	_title(v, "IL FUOCO È LEGATO", 72)
	_text(v, "Vesper è cenere, e la cenere ricorda.\nTi siedi dove sedeva lui, e aspetti che qualcuno salga la scala.", 31)
	_text(v, "\nTempo  %d:%02d:%02d        Morti  %d        Livello  %d\n" % [int(t) / 3600, (int(t) / 60) % 60, int(t) % 60, Game.data.deaths, Game.data.level], 28, GOLD)
	_btn(v, "Torna al titolo", func() -> void: Game.main.to_title())
