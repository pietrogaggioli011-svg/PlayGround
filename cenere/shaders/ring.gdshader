shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded, shadows_disabled, fog_disabled;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable; uniform vec3 col : source_color = vec3(1.0, 0.4, 0.1);
instance uniform float t = 0.0; instance uniform float power = 1.0;
void fragment() { vec2 p = UV * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x); float n = texture(noise, vec2(a * 0.48, r * 0.6 - t)).g; float w = 0.22 * (1.0 - t) + 0.02; float k = smoothstep(w, 0.0, abs(r - 0.92 * t - (n - 0.5) * 0.12)) * (0.35 + n * 1.3) * pow(1.0 - t, 1.3);
	ALBEDO = col * k * 4.0 * power; ALPHA = k; }
