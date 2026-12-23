shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded, shadows_disabled, fog_disabled;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;
uniform float energy = 3.0; uniform float speed = 1.0; uniform float seed = 0.0;
uniform vec3 c0 : source_color = vec3(1.0, 0.16, 0.02); uniform vec3 c1 : source_color = vec3(1.0, 0.62, 0.18);
void vertex() { vec3 c = MODEL_MATRIX[3].xyz; vec3 f = INV_VIEW_MATRIX[3].xyz - c; f.y = 0.0; f = normalize(f); vec3 r = cross(vec3(0.0, 1.0, 0.0), f); float sx = length(MODEL_MATRIX[0].xyz); float sy = length(MODEL_MATRIX[1].xyz);
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(vec4(r * sx, 0.0), vec4(0.0, sy, 0.0, 0.0), vec4(f * sx, 0.0), vec4(c, 1.0)); }
void fragment() {
	vec2 u = vec2(UV.x, 1.0 - UV.y); float t = TIME * speed + seed;
	float n1 = texture(noise, vec2(u.x * 0.55 + seed, u.y * 0.40 - t * 0.55)).r; float n2 = texture(noise, vec2(u.x * 1.1 - seed, u.y * 0.8 - t * 0.95)).g;
	float n = n1 * 0.62 + n2 * 0.38; float x = (u.x - 0.5) * 2.0 + (n - 0.5) * 0.75 * u.y;
	float w = mix(0.62, 0.05, pow(u.y, 0.85)) * smoothstep(0.0, 0.10, u.y + 0.05); float d = 1.0 - abs(x) / max(w, 0.001);
	float f = clamp(d * 1.25 + (n - 0.55) * 2.3 - u.y * 0.9, 0.0, 1.0) * smoothstep(1.0, 0.7, u.y) * smoothstep(0.0, 0.12, u.y);
	vec3 c = mix(c0, c1, smoothstep(0.1, 0.75, f)) + vec3(1.0, 0.85, 0.55) * smoothstep(0.75, 1.0, f) * 0.6;
	ALBEDO = c * f * energy; ALPHA = clamp(f * 1.4, 0.0, 1.0);
}
