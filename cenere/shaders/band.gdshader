shader_type canvas_item;
void fragment() { float y = abs(UV.y - 0.47) / 0.15; COLOR = vec4(0.0, 0.0, 0.0, smoothstep(1.0, 0.35, y) * 0.82 * COLOR.a); }
