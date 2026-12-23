shader_type spatial;
render_mode cull_disabled, diffuse_burley;
uniform sampler2D tex_a : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_orm : hint_default_white, filter_linear_mipmap, repeat_enable;
uniform sampler2D fx_noise : hint_default_white, filter_linear_mipmap, repeat_enable;
uniform float uv_scale = 1.5;
uniform vec3 tint : source_color = vec3(1.0);
uniform vec3 trim_color : source_color = vec3(0.45, 0.30, 0.10);
uniform float tear = 1.0;
uniform float wind = 0.0;
uniform float ember_edge = 0.0;
uniform vec3 ember_color : source_color = vec3(1.0, 0.27, 0.05);
instance uniform float dissolve = 0.0;
instance uniform float ember = 0.0;
instance uniform float flash = 0.0;
void vertex() {
	if (wind > 0.0) { vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; float k = clamp(-VERTEX.y * 0.25, 0.0, 1.2); VERTEX.z += (sin(TIME * 1.3 + w.x + VERTEX.y * 1.4) * 0.12 + sin(TIME * 2.9 + VERTEX.y * 3.0 + w.z) * 0.04) * k * wind; }
}
void fragment() {
	vec2 uv = UV * uv_scale;
	float n = texture(fx_noise, UV * vec2(2.6, 0.9)).g * 0.65 + texture(fx_noise, UV * vec2(8.0, 3.0)).b * 0.35;
	float edge = COLOR.b * 1.25 - n * tear;
	if (edge < 0.0) discard;
	float hole = texture(fx_noise, UV * 1.9 + 0.4).r;
	if (hole < 0.13 * tear) discard;
	if (dissolve > 0.0) { float e = n - (dissolve * 1.15 - 0.12); if (e < 0.0) discard; EMISSION += ember_color * smoothstep(0.10, 0.0, e) * 7.0; }
	vec4 m = texture(fx_noise, UV * 0.55);
	vec3 a = texture(tex_a, uv).rgb * tint * (0.55 + 0.9 * m.r);
	a = mix(a, a * vec3(0.35, 0.30, 0.27), smoothstep(0.45, 0.0, edge) * 0.8);
	vec3 orm = texture(tex_orm, uv).rgb;
	float em = max(ember, ember_edge) * smoothstep(0.10, 0.0, edge) * (0.6 + 0.4 * sin(TIME * 4.0 + UV.x * 9.0));
	EMISSION += ember_color * em * 5.0 + vec3(1.0, 0.35, 0.18) * flash * 0.06;
	ALBEDO = a; ROUGHNESS = 0.93; METALLIC = 0.0; SPECULAR = 0.25;
	NORMAL_MAP = texture(tex_n, uv).rgb; NORMAL_MAP_DEPTH = 1.0;
	AO = orm.r * COLOR.r; AO_LIGHT_AFFECT = 0.4;
	BACKLIGHT = a * 0.55;
}
