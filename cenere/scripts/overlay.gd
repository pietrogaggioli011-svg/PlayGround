class_name PoseOverlay
extends SkeletonModifier3D
## Sovrappone alla posa corrente una clip limitata alle ossa indicate (guardia con lo scudo).
var anim: Animation
var weight := 0.0
var time := 0.0
var _tr := []

func setup(a: Animation, bones: Array) -> void:
	anim = a
	var sk := get_skeleton()
	for t in a.get_track_count():
		if a.track_get_type(t) != Animation.TYPE_ROTATION_3D:
			continue
		var b := String(a.track_get_path(t).get_concatenated_subnames())
		for w in bones:
			if b.begins_with(w) or (w == "@l" and b.ends_with("_l")):
				_tr.append([t, sk.find_bone(b)])
				break

func _process_modification_with_delta(d: float) -> void:
	if anim == null or weight <= .001:
		return
	time = fmod(time + d, anim.length)
	var sk := get_skeleton()
	for p in _tr:
		sk.set_bone_pose_rotation(p[1], sk.get_bone_pose_rotation(p[1]).slerp(anim.rotation_track_interpolate(p[0], time), weight))
