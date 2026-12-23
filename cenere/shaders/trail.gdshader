shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded, shadows_disabled, fog_disabled;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;
uniform vec3 col : source_color = vec3(0.75, 0.80, 0.9); uniform float energy = 0.55; uniform float fire = 0.0;
void fragment() { float n = texture(noise, vec2(UV.x * 0.7 - TIME * 0.6 * fire, UV.y * 0.5)).g; float a = COLOR.a * pow(UV.y, 1.4) * smoothstep(1.0, 0.93, UV.y); a *= mix(1.0, smoothstep(0.35, 0.7, n) * 2.2, fire);
	ALBEDO = col * energy * a; ALPHA = a; }
