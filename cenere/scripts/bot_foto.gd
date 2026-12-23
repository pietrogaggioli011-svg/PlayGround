extends RefCounted
## Fotografie di scene costruite per il controllo visivo.
var t: Object
func fr(n: int) -> void:
	for i in n: await t.b.get_tree().process_frame

func look(a: Vector3, o: Vector3, fov := 45.0) -> void:
	var c: Camera3D = t.m._tcam
	c.fov = fov
	c.make_current()
	c.look_at_from_position(a, o)

func clear() -> void:
	for e in t.b.get_tree().get_nodes_in_group("nemici"):
		if not e.is_boss: e.queue_free()

func run(x: Object, scenes: String) -> void:
	t = x
	var m: Node = t.m
	var p: Player = t.p
	await t.begin()
	m.hud.over.modulate.a = 0
	for s in scenes.split(","):
		match s:
			"cavaliere":
				clear()
				p.revive(Level.at(1.6, 4.4, .05), deg_to_rad(150))
				t.L.light_fire("cimitero", false)
				await fr(12)
				var o := p.global_position
				look(o + Vector3(1.5, 1.5, 2.3), o + Vector3.UP * 1.0)
				await fr(6)
				await t.b.shot("cavaliere")
				look(o + Vector3(-1.6, 1.7, -2.4), o + Vector3.UP * 1.05)
				await fr(6)
				await t.b.shot("cavaliere_retro")
			"gioco":
				p.revive(Level.at(0, -9, .05), 0.0)
				p.cam.cam.make_current()
				p.bot_dir = Vector3.FORWARD
				await fr(26)
				await t.b.shot("gioco_corsa")
				p.bot_dir = Vector3.ZERO
			"duello":
				clear()
				p.revive(Level.at(0, 40, 4.05), 0.0)
				p.cam.cam.make_current()
				var e: Enemy = t.spawn("halberdier", .3, 42.2)
				e.position.y = 4.05
				await fr(6)
				p.cam.target = e
				await fr(16)
				p.press("attack")
				while p.ct < .40 or p.clip != "atk1": await fr(1)
				await t.b.shot("duello_1")
				await fr(4)
				await t.b.shot("duello_2")
				e.start_attack("atk_c")
				p.bot_block = true
				while e.ct < 1.12: await fr(1)
				await t.b.shot("duello_3")
				await fr(4)
				await t.b.shot("duello_4")
				p.bot_block = false
			"vuoto":
				clear()
				var e: Enemy = t.spawn("hollow", 2, 45, 150)
				e.position.y = 4.0
				p.revive(Level.at(3.0, 48.0, 4.05), deg_to_rad(150))
				e.set_physics_process(false)
				var h: Enemy = t.spawn("halberdier", 3.6, 45.4, 150)
				h.position.y = 4.0
				h.set_physics_process(false)
				await fr(12)
				var o := e.global_position
				look(Level.at(3.4, 42.3, 5.3), Level.at(2.8, 45.2, 5.0))
				await fr(6)
				await t.b.shot("nemici")
			"re":
				p.revive(Level.at(0, 127, 4.05), 0.0)
				var k: Boss = t.L.boss
				await fr(6)
				var o := k.global_position
				look(o + Vector3(1.8, 1.6, 5.2), o + Vector3.UP * 1.3)
				await fr(6)
				await t.b.shot("re_inginocchiato")
				k.begin()
				p.god = true
				while not k.active: await fr(1)
				p.cam.cam.make_current()
				p.cam.target = k
				k.st = "ready"
				k._cd = 2.0
				await fr(24)
				await t.b.shot("re_1")
			"re2":
				p.revive(Level.at(0, 131, 4.05), 0.0)
				var k: Boss = t.L.boss
				k._started = true
				k.targetable = true
				k.active = true
				k.phase = 2
				k.ignite()
				m.hud.boss(k)
				p.god = true
				k.position = Level.at(0, 136.4, 4.05)
				p.cam.target = k
				p.cam.boss = true
				p.cam.cam.make_current()
				k.st = "attack"
				k.play("slam", .1)
				while k.ct < 1.26: await fr(1)
				await t.b.shot("re2_1")
				await fr(5)
				await t.b.shot("re2_2")
				await fr(14)
				await t.b.shot("re2_3")
				k.st = "attack"
				k.play("plunge", .1)
				while k.ct < 2.0: await fr(1)
				await t.b.shot("re2_4")
			"falo":
				clear()
				p.revive(Level.at(0, 4.1, .05), 0.0)
				t.L.light_fire("cimitero", false)
				await fr(3)
				p.rest(true)
				await fr(66)
				m.menus.bonfire("Cimitero delle Ceneri")
				await fr(6)
				await t.b.shot("falo_menu")
				Game.souls = 900
				m.menus.levelup()
				await fr(4)
				await t.b.shot("livello")
				m.menus.close_all()
			"titolo":
				Game.bot = ""
				m.title()
				m._tcam.fov = 50
				await fr(90)
				await t.b.shot("titolo")
				m.menus.settings()
				await fr(4)
				await t.b.shot("impostazioni")
				Game.bot = "foto"
			"morte":
				p.revive(Level.at(0, 72, 4.05), 0.0)
				p.cam.cam.make_current()
				await fr(4)
				p.die()
				await fr(100)
				await t.b.shot("morte")
