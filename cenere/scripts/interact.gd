class_name Interact
extends Node3D
## Punto di interazione: raggio, etichetta e azione.
var label := ""
var r := 1.8
var action: Callable
var enabled := true
var anim := true

static func make(pos: Vector3, l: String, rad: float, a: Callable, an := true) -> Interact:
	var i := Interact.new()
	i.position = pos
	i.label = l
	i.r = rad
	i.action = a
	i.anim = an
	return i

func _ready() -> void: add_to_group("interazioni")
