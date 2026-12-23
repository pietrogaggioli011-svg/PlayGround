@tool
extends EditorScenePostImport
## Assegna i materiali del progetto in base al nome e pulisce le tracce inutili.
func _post_import(scene: Node) -> Object:
	_walk(scene)
	return scene

func _walk(n: Node) -> void:
	if n is MeshInstance3D and n.mesh:
		for i in n.mesh.get_surface_count():
			var m: Material = n.mesh.surface_get_material(i)
			if m:
				var p := "res://materials/%s.tres" % m.resource_name
				if ResourceLoader.exists(p):
					n.mesh.surface_set_material(i, load(p))
				else:
					push_warning("Materiale mancante: " + m.resource_name)
	if n is AnimationPlayer:
		for a in n.get_animation_list():
			var an: Animation = n.get_animation(a)
			for t in range(an.get_track_count() - 1, -1, -1):
				var s := str(an.track_get_path(t))
				var ty := an.track_get_type(t)
				if ":cape" in s or ":tab" in s or ty == Animation.TYPE_SCALE_3D or (ty == Animation.TYPE_POSITION_3D and not s.ends_with(":pelvis")):
					an.remove_track(t)
			if String(a) in ["idle", "walk", "jog", "sprint", "run", "strafe", "jog_f", "jog_b", "jog_l", "jog_r", "block", "sit_idle", "kneel"] or (String(a) == "sit" and an.length > 3.0):
				an.loop_mode = Animation.LOOP_LINEAR
	for c in n.get_children():
		_walk(c)
