shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded, shadows_disabled;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable; uniform float fade = 1.0;
void fragment() { vec2 u = UV; float n = texture(noise, vec2(u.x * 0.8 + sin(TIME * 0.13) * 0.1, u.y * 0.5 + TIME * 0.045)).r; float m = texture(noise, vec2(u.x * 1.9 - TIME * 0.02, u.y * 1.0 + TIME * 0.09)).g; float k = n * 0.6 + m * 0.4;
	float e = smoothstep(0.0, 0.10, u.x) * smoothstep(1.0, 0.90, u.x); ALBEDO = mix(vec3(0.28, 0.22, 0.20), vec3(1.0, 0.80, 0.58), smoothstep(0.35, 0.72, k)) * 1.05; ALPHA = clamp(smoothstep(0.18, 0.62, k) * 0.75 + 0.30, 0.0, 1.0) * mix(0.75, 1.0, e) * fade; }
