extends Node
## Riproduzione audio: bus, suoni 2D/3D a pool, musica con dissolvenza.

const SETS := {"swing": 3, "swing_heavy": 2, "hit_flesh": 3, "hit_metal": 3, "block": 2, "step": 4, "step_dirt": 3, "boss_grunt": 2, "hollow_grunt": 2}
var _s := {}
var _p3: Array[AudioStreamPlayer3D] = []
var _p2: Array[AudioStreamPlayer] = []
var _i3 := 0
var _i2 := 0
var _mus: AudioStreamPlayer
var _mus_b: AudioStreamPlayer
var _amb: AudioStreamPlayer
var _track := ""

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	for b in ["Musica", "Effetti", "Ambiente"]:
		AudioServer.add_bus()
		AudioServer.set_bus_name(AudioServer.bus_count - 1, b)
		AudioServer.set_bus_send(AudioServer.bus_count - 1, "Master")
	var lim := AudioEffectHardLimiter.new()
	lim.ceiling_db = -1.0
	AudioServer.add_bus_effect(0, lim)
	var rv := AudioEffectReverb.new()
	rv.room_size = 0.75
	rv.wet = 0.0
	rv.damping = 0.6
	AudioServer.add_bus_effect(AudioServer.get_bus_index("Effetti"), rv)
	var lp := AudioEffectLowPassFilter.new()
	lp.cutoff_hz = 700
	AudioServer.add_bus_effect(AudioServer.get_bus_index("Musica"), lp)
	AudioServer.set_bus_effect_enabled(AudioServer.get_bus_index("Musica"), 0, false)
	for n in SETS:
		var r := AudioStreamRandomizer.new()
		for i in SETS[n]:
			r.add_stream(-1, load("res://assets/audio/%s%d.ogg" % [n, i + 1]))
		r.random_pitch = 1.09
		r.random_volume_offset_db = 1.5
		_s[n] = r
	for i in 28:
		var p := AudioStreamPlayer3D.new()
		p.bus = "Effetti"
		p.unit_size = 6.0
		p.max_distance = 55.0
		p.attenuation_filter_cutoff_hz = 9000
		add_child(p)
		_p3.append(p)
	for i in 10:
		var p := AudioStreamPlayer.new()
		p.bus = "Effetti"
		add_child(p)
		_p2.append(p)
	_mus = AudioStreamPlayer.new()
	_mus_b = AudioStreamPlayer.new()
	_amb = AudioStreamPlayer.new()
	for p in [_mus, _mus_b]:
		p.bus = "Musica"
		add_child(p)
	_amb.bus = "Ambiente"
	add_child(_amb)
	Game.settings_changed.connect(_vol)

func _vol() -> void:
	var f := func(x: float) -> float: return linear_to_db(maxf(x * x, 0.0001))
	AudioServer.set_bus_volume_db(0, f.call(Game.settings.master))
	AudioServer.set_bus_volume_db(AudioServer.get_bus_index("Musica"), f.call(Game.settings.music))
	AudioServer.set_bus_volume_db(AudioServer.get_bus_index("Effetti"), f.call(Game.settings.sfx))
	AudioServer.set_bus_volume_db(AudioServer.get_bus_index("Ambiente"), f.call(Game.settings.sfx))

func stream(n: String) -> AudioStream:
	if not _s.has(n):
		_s[n] = load("res://assets/audio/%s.ogg" % n)
	return _s[n]

func at(n: String, pos: Vector3, db := 0.0, pitch := 1.0) -> void:
	var p := _p3[_i3]
	_i3 = (_i3 + 1) % _p3.size()
	p.stream = stream(n)
	p.volume_db = db
	p.pitch_scale = pitch
	p.global_position = pos
	p.play()

func ui(n: String, db := 0.0, pitch := 1.0) -> void:
	var p := _p2[_i2]
	_i2 = (_i2 + 1) % _p2.size()
	p.stream = stream(n)
	p.volume_db = db
	p.pitch_scale = pitch
	p.play()

func loop_at(n: String, parent: Node3D, pos: Vector3, db := 0.0, dist := 16.0) -> AudioStreamPlayer3D:
	var p := AudioStreamPlayer3D.new()
	p.stream = stream(n)
	p.bus = "Ambiente"
	p.volume_db = db
	p.unit_size = 3.0
	p.max_distance = dist
	p.position = pos
	parent.add_child(p)
	p.play(randf() * 5.0)
	return p

func music(n: String, fade := 2.0, db := -4.0) -> void:
	if n == _track:
		return
	_track = n
	var o := _mus
	_mus = _mus_b
	_mus_b = o
	if not o.playing and n == "":
		return
	var t := create_tween().set_parallel()
	if o.playing:
		t.tween_property(o, "volume_db", -60.0, fade)
		t.tween_callback(o.stop).set_delay(fade)
	if n != "":
		_mus.stream = stream(n)
		_mus.volume_db = -40.0
		_mus.play()
		t.tween_property(_mus, "volume_db", db, fade * 0.7).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_EXPO)

func ambience(on: bool, db := -8.0) -> void:
	if on and not _amb.playing:
		_amb.stream = stream("wind_loop")
		_amb.volume_db = db
		_amb.play()
	elif not on:
		_amb.stop()

func muffle(on: bool) -> void:
	AudioServer.set_bus_effect_enabled(AudioServer.get_bus_index("Musica"), 0, on)

func reverb(w: float) -> void:
	var r: AudioEffectReverb = AudioServer.get_bus_effect(AudioServer.get_bus_index("Effetti"), 0)
	create_tween().tween_property(r, "wet", w, 1.5)
