extends Node
## Collaudo automatico (solo con --bot=...): fotografie dei luoghi o partita giocata dal computer.

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	run.call_deferred()

func shot(n: String) -> void:
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(OS.get_environment("SHOTS") + "/" + n + ".png")
	print("foto ", n, " ", Time.get_ticks_msec() / 1000.0)

func run() -> void:
	var m: Node = Game.main
	m._load.visible = false
	if Game.bot.begins_with("tour"):
		m.begin()
		m.hud.over.modulate.a = 0
		var V := {
			"cimitero": [-7, -15.5, 2.3, 1.5, 40, 14.5], "falo": [3.2, 1.0, 1.6, 0, 9, 1.2], "scala": [2, 12, 2.0, 0, 34, 7], "sentiero": [-27, 12, 3.0, -29, 30, 3.5],
			"corte": [-3, 34, 6.4, 1, 62, 11], "corte2": [14, 40, 7.0, -10, 56, 6.0], "navata": [0, 62.5, 6.3, 0, 100, 9.0], "navata2": [9.5, 70, 6.5, -8, 90, 8], "arena": [0, 112, 6.5, 0, 148, 8.0], "arena2": [-14, 140, 7, 6, 125, 5]}
		var part := Game.bot.trim_prefix("tour").split(",", false)
		for k in V:
			if part.size() and not k in part:
				continue
			var v: Array = V[k]
			m._tcam.fov = 62
			m._tcam.make_current()
			m._tcam.look_at_from_position(Level.at(v[0], v[1], v[2]), Level.at(v[3], v[4], v[5]))
			for i in 9:
				await get_tree().process_frame
			await shot("tour_" + k)
		get_tree().quit()
	else:
		await load("res://scripts/bot_play.gd").new().run(self)
