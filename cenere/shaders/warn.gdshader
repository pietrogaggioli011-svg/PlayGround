shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded, shadows_disabled, fog_disabled;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable; uniform sampler2D cracks : filter_linear_mipmap; instance uniform float t = 0.0;
void fragment() { vec2 p = UV * 2.0 - 1.0; float r = length(p); float n = texture(noise, UV * 0.8 + TIME * 0.05).g; float c = texture(cracks, UV).a; float edge = smoothstep(0.10, 0.0, abs(r - 0.92)) * smoothstep(0.3, 0.7, n + 0.2);
	float k = (c * smoothstep(t * 1.15, t * 1.15 - 0.3, r) * 1.4 + edge * 0.8 + smoothstep(1.0, 0.0, r) * 0.25 * t * n) * smoothstep(1.0, 0.94, r); ALBEDO = mix(vec3(1.0, 0.18, 0.03), vec3(1.0, 0.65, 0.25), t * c) * k * (1.2 + 3.5 * t); ALPHA = clamp(k, 0.0, 1.0); }
