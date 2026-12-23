extends RefCounted
## Partita giocata dal computer per il collaudo. Modi: partita, boss, morte, tecnica, foto:<scena>
var b: Node
var p: Player
var L: Level
var m: Node
var ok := 0
var bad := 0
var log_t := 0.0

func check(n: String, c: bool, x: Variant = "") -> void:
	if c: ok += 1
	else: bad += 1
	print("  [", "OK" if c else "ERRORE", "] ", n, " ", x)

func wait(s: float) -> void: await b.get_tree().create_timer(s, false).timeout
func frame() -> void: await b.get_tree().physics_frame

func bind() -> void:
	L = Game.level
	p = Game.player
	p.bot_dir = Vector3.ZERO

func run(x: Node) -> void:
	b = x
	m = Game.main
	var mode := Game.bot
	bind()
	match mode.get_slice(":", 0):
		"partita": await full()
		"partita2": await full2()
		"boss": await boss_only()
		"morte": await death()
		"tecnica": await tech()
		"foto": await load("res://scripts/bot_foto.gd").new().run(self, mode.get_slice(":", 1))
	print("RISULTATO ", mode, ": ", ok, " ok, ", bad, " errori, t=", snappedf(Game.data.time, .1))
	b.get_tree().quit(1 if bad else 0)

func begin() -> void:
	m._load.visible = false
	m.begin()
	p.revive(Level.at(0, -13.5, .1), 0.0)
	await wait(.3)

func near_enemy(r: float) -> Fighter:
	var best: Fighter = null
	var bd := r
	for e: Fighter in b.get_tree().get_nodes_in_group("nemici"):
		if e.dead or not e.targetable or absf(e.global_position.y - p.global_position.y) > 2.0:
			continue
		var d := e.global_position.distance_to(p.global_position)
		if d < bd:
			bd = d
			best = e
	return best

func go(x: float, y: float, h: float, tol := 1.0, limit := 60.0, fight := true) -> bool:
	var t := 0.0
	var goal := Level.at(x, y, h)
	var stuck := 0.0
	var last := p.global_position
	while t < limit:
		await frame()
		t += 1.0 / 60
		if p.dead:
			return false
		if fight:
			var e := near_enemy(5.0)
			if e:
				p.bot_dir = Vector3.ZERO
				await duel(e)
				continue
		var g := Vector2(goal.x - p.global_position.x, goal.z - p.global_position.z)
		if g.length() < tol:
			p.bot_dir = Vector3.ZERO
			p.bot_sprint = false
			return true
		var path := NavigationServer3D.map_get_path(p.get_world_3d().navigation_map, p.global_position, goal, true)
		var n := goal
		for q in path:
			if Vector2(q.x - p.global_position.x, q.z - p.global_position.z).length() > .6:
				n = q
				break
		var d := n - p.global_position
		d.y = 0
		p.bot_dir = d.normalized()
		stuck += 1.0 / 60
		if stuck > 3.0:
			if p.global_position.distance_to(last) < .8:
				print("    bloccato a ", p.global_position, " verso ", goal, " stato ", p.st, " percorso ", path.size())
				if path.size() > 1: print("    percorso: ", path.slice(0, 4))
				p.press("roll")
			last = p.global_position
			stuck = 0.0
	p.bot_dir = Vector3.ZERO
	print("    non raggiunto: ", goal, " da ", p.global_position)
	return false

func use() -> void:
	for i in 240:
		if p.st == Player.S.MOVE:
			break
		await frame()
	m.bot_use = true
	await wait(.15)
	if m.bot_use:
		print("    nessuna interazione a ", p.global_position)
	m.bot_use = false

func duel(e: Fighter, limit := 90.0) -> void:
	var t := 0.0
	var cam: CameraRig = Game.camera
	while is_instance_valid(e) and not e.dead and not p.dead and t < limit:
		await frame()
		t += 1.0 / 60
		cam.target = e
		var to := e.global_position - p.global_position
		to.y = 0
		var d := to.length()
		var threat := false
		var th := 99.0
		if e.st == "attack":
			for k in ["hit", "hit2", "hit3"]:
				var w: Variant = e.e(k)
				if w and e.ct < w[1]:
					th = (w[0] - e.ct) / e.cspeed
					break
			threat = th < .24 and d < 7.5
		p.bot_dir = Vector3.ZERO
		if threat and p.st == Player.S.MOVE and p.stamina > 5.0:
			p.bot_dir = to.normalized().rotated(Vector3.UP, PI / 2 * (1 if randf() < .5 else -1))
			p.press("roll")
			await frame()
			continue
		if p.hp < p.hp_max * .6 and Game.data.estus > 0 and e.st != "attack" and p.st == Player.S.MOVE:
			p.press("heal")
			await wait(.3)
			continue
		if d > e.radius + 1.55:
			p.bot_dir = to.normalized()
		elif (e.st != "attack" or th > .75 or e.riposte_open) and p.stamina > 24.0 and p._buf == "":
			p.press("attack")
	p.bot_dir = Vector3.ZERO
	cam.target = null
	if not p.dead:
		print("    abbattuto ", e.kind if is_instance_valid(e) else "?", " in ", snappedf(t, .1), "s vita ", roundi(p.hp))
	await wait(.4)

func wait_fight(s: float) -> void:
	var t := 0.0
	while t < s and not p.dead:
		await frame()
		t += 1.0 / 60
		var e := near_enemy(5.0)
		if e:
			await duel(e)

func full() -> void:
	seed(5)
	await begin()
	check("giocatore a terra", p.is_on_floor(), p.global_position)
	check("raggiunge il falò", await go(0, 4.2, 0, .5))
	await use()
	await wait(2.2)
	check("falò acceso", L.fires.cimitero.flame != null)
	check("portone chiuso dal basso", await go(0, 29.6, 4.0, .9))
	await use()
	check("portone resta chiuso", not Game.flag("portone"))
	check("imbocca il sentiero", await go(-17, 2.2, 0))
	check("sale il sentiero", await go(-27, 42, 3.9, 1.2, 90))
	check("entra nella corte", await go(-14, 49.0, 4, 1.2, 60))
	check("raggiunge il portone", await go(0, 32.6, 4, .7, 90))
	await use()
	await wait_fight(4.2)
	check("scorciatoia aperta", Game.flag("portone"))
	check("scorciatoia percorribile", await go(0, 24, 1.5, 1.0, 30))
	print("    anime ", Game.souls, " fiaschette ", Game.data.estus)

func full2() -> void:
	seed(6)
	Game.data.vig = 16
	await begin()
	p.revive(Level.at(0, 33, 4.1), 0.0)
	check("attraversa la corte ed entra in navata", await go(0, 62.5, 4, 1.0, 120))
	check("raggiunge l'altare", await go(-7.4, 104.4, 4, .7, 150))
	await use()
	await wait(2.2)
	check("secondo falò", L.fires.navata.flame != null)
	print("    anime ", Game.souls, " fiaschette ", Game.data.estus)
	await use()
	await wait(4.0)
	check("riposa", m.menus.open() and Game.data.fire == "navata")
	m.menus.levelup()
	m.menus.back()
	m.leave_fire()
	await wait(1.5)
	check("si rialza", p.st == Player.S.MOVE, p.st)
	check("raggiunge la nebbia", await go(0, 107.6, 4, .8, 60, false))

func fight_boss() -> void:
	check("raggiunge la nebbia", await go(0, 107.6, 4, .8, 60, false))
	await use()
	await wait(5.0)
	check("oltre la nebbia", p.global_position.z < -111.0, p.global_position)
	await wait(3.5)
	check("il boss si alza", L.boss != null and L.boss.active, L.boss.st)
	p.god = true
	var bs := L.boss
	var seen := {}
	var t0: float = Game.data.time
	var spy := func() -> void:
		var q: Boss = L.boss if is_instance_valid(L.boss) else null
		if q and q.st == "attack": seen[q.clip] = seen.get(q.clip, 0) + 1
	b.get_tree().physics_frame.connect(spy)
	var hp0 := p.hp
	p.god = false
	p.hp = 100000.0
	await duel(bs, 420.0)
	print("    danni subiti dal boss: ", roundi(100000.0 - p.hp))
	p.hp = hp0
	b.get_tree().physics_frame.disconnect(spy)
	check("boss sconfitto", Game.flag("boss"), "in %.0fs fase %d colpi visti %s" % [Game.data.time - t0, bs.phase if is_instance_valid(bs) else 2, seen.keys()])
	await wait(8.5)
	check("falò finale", L.has_node("FaloFinale"))
	check("lo raggiunge", await go(0, 129.0, 4, .5, 30, false))
	await use()
	await wait(8.0)
	check("finale", not m.playing and m.menus.open())
	m.to_title()
	await wait(6.0)
	check("torna al titolo", m.menus.open() and not m.playing)

func boss_only() -> void:
	seed(9)
	await begin()
	p.revive(Level.at(0, 106.5, 4.1), 0.0)
	await wait(.5)
	await fight_boss()

func death() -> void:
	seed(3)
	await begin()
	Game.souls = 777
	p.revive(Level.at(4, 4, .1), 0.0)
	await wait(.2)
	p.receive_hit({"dmg": 30.0, "from": p.global_position + Vector3(0, 0, -1), "src": p})
	check("danno ricevuto", p.hp < p.hp_max and p.st == Player.S.HIT, p.hp)
	await wait(1.0)
	p.receive_hit({"dmg": 900.0, "from": p.global_position + Vector3(0, 0, -1), "src": p})
	check("morto", p.dead and Game.souls == 0)
	await wait(8.5)
	check("risorto", not p.dead and p.hp == p.hp_max and Game.data.deaths == 1, p.global_position)
	check("macchia presente", L.stain != null and int(Game.data.stain[3]) == 777)
	check("la raggiunge", await go(4, 4, 0, 1.0, 20))
	await use()
	await wait(1.0)
	check("anime recuperate", Game.souls == 777 and Game.data.stain == null, Game.souls)
	# caduta nel vuoto
	p.revive(Level.at(40, 0, 2.0), 0.0)
	await wait(6.0)
	check("caduta mortale", p.dead)
	await wait(7.0)
	check("risorto dopo la caduta", not p.dead)
	# salvataggio
	var bot := Game.bot
	Game.bot = ""
	Game.data.vig = 14
	Game.souls = 1234
	Game.save_game()
	Game.new_data()
	check("azzerato", Game.souls == 0 and Game.data.vig == 10)
	check("ricaricato", Game.load_game() and Game.souls == 1234 and Game.data.vig == 14 and typeof(Game.data.vig) == TYPE_INT)
	Game.bot = bot
	DirAccess.remove_absolute(Game.SAVE)
	# livello
	Game.souls = 100000
	var hp0 := p.hp_max
	m.menus.bonfire("x")
	m.menus.levelup()
	await wait(.1)
	for x: Button in m.menus._stack.back().find_children("*", "Button", true, false):
		if x.text.begins_with("Vigore"):
			x.pressed.emit()
			break
	await wait(.1)
	check("livello salito", p.hp_max > hp0 and Game.data.level == 2, p.hp_max)
	m.menus.close_all()

func spawn(k: String, x: float, y: float, yaw := 180.0) -> Enemy:
	var e := Enemy.new().setup(k)
	L.actors.add_child(e)
	e.position = Level.at(x, y, .15)
	e.rotation.y = deg_to_rad(yaw)
	e.home = e.position
	return e

func tech() -> void:
	seed(2)
	await begin()
	for e in b.get_tree().get_nodes_in_group("nemici"):
		e.queue_free()
	await wait(.1)
	p.revive(Level.at(0, -2, .1), 0.0)
	var e := spawn("hollow", 0, -.4)
	e.set_physics_process(false)
	await wait(.3)
	var h0 := e.hp
	p.press("attack")
	await wait(.6)
	check("attacco leggero colpisce", e.hp < h0, h0 - e.hp)
	check("resistenza spesa", p.stamina < p.st_max)
	h0 = e.hp
	p.press("attack")
	await wait(.6)
	check("combo 2", p.clip == "atk2" and e.hp < h0, p.clip)
	await wait(2.0)
	var y0 := p.global_position
	p.bot_dir = Vector3.BACK
	p.press("roll")
	await wait(.2)
	check("invulnerabile nel rotolamento", p.receive_hit({"dmg": 10.0, "from": e.global_position, "src": e}) == "iframe")
	p.bot_dir = Vector3.ZERO
	await wait(.8)
	check("il rotolamento sposta", p.global_position.distance_to(y0) > 3.0, p.global_position.distance_to(y0))
	p.revive(Level.at(0, -2, .1), 0.0)
	await wait(.3)
	p.bot_block = true
	await wait(.3)
	var hp0 := p.hp
	var r := p.receive_hit({"dmg": 20.0, "from": e.global_position, "src": e})
	check("scudo para", r == "block" and p.hp == hp0 and p.stamina < p.st_max, r)
	await wait(.6)
	r = p.receive_hit({"dmg": 20.0, "from": p.global_position + Vector3(0, 0, 3), "src": e})
	check("colpo alle spalle passa", r == "hit", r)
	p.bot_block = false
	await wait(1.0)
	e.queue_free()
	e = spawn("halberdier", 0, .2)
	p.revive(Level.at(0, -2, .1), 0.0)
	await wait(.3)
	e.set_physics_process(true)
	e.start_attack("atk_a")
	while e.ct < e.ev.atk_a.hit[0] - .12:
		await frame()
	p.press("parry")
	await wait(.3)
	check("parata riuscita", e.riposte_open and e.st == "stagger", e.st)
	h0 = e.hp
	await wait(.5)
	p.press("attack")
	await wait(1.0)
	check("contrattacco critico", h0 - e.hp > 80, h0 - e.hp)
	await wait(1.5)
	p.hp = 20
	p.god = true
	var es: int = Game.data.estus
	e.queue_free()
	p.press("heal")
	await wait(1.8)
	check("fiaschetta", p.hp > 50 and Game.data.estus == es - 1, p.hp)
	p.stamina = 1.5
	p.press("attack")
	await wait(.2)
	check("resistenza negativa blocca", not p.can_act())
	await wait(3.5)
	check("resistenza rigenerata", p.stamina > 60, p.stamina)
	e = spawn("hollow", 0, 6)
	e.rotation.y = PI
	p.revive(Level.at(0, -2, .1), 0.0)
	await wait(4.0)
	check("il nemico nota e insegue", e.st in ["chase", "strafe", "attack", "recover"], e.st)
	await wait(6.0)
	e.receive_hit({"dmg": 999.0, "poise": 1.0, "point": e.global_position, "dir": Vector3.FORWARD, "src": p})
	var s0 := Game.souls
	await wait(6.0)
	check("anime ricevute", Game.souls == s0 + 60, Game.souls)
	var ar: Boss = L.boss
	check("boss fermo prima della nebbia", ar == null or not is_instance_valid(ar) or ar.st == "kneel")
