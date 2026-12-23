shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx;
// Materiale PBR: colore vertice R=AO, G=usura dei bordi, B=variazione
uniform sampler2D tex_a : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_orm : hint_default_white, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D fx_noise : hint_default_white, filter_linear_mipmap, repeat_enable;
uniform float uv_scale = 0.5;
uniform vec3 tint : source_color = vec3(1.0);
uniform float normal_depth = 1.0;
uniform float rough_mul = 1.0;
uniform float metal_mul = 1.0;
uniform float specular_amt = 0.5;
uniform vec3 wear_color : source_color = vec3(0.7);
uniform float wear_amt = 0.0;
uniform float dirt = 0.4;
uniform float macro = 0.35;
uniform float wet = 0.0;
uniform vec3 ember_color : source_color = vec3(1.0, 0.27, 0.05);
uniform float ember_base = 0.0;
instance uniform float dissolve = 0.0;
instance uniform float ember = 0.0;
instance uniform float flash = 0.0;
varying vec3 wp;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	vec2 uv = UV * uv_scale;
	vec4 m = texture(fx_noise, uv * 0.137 + vec2(0.31));
	if (dissolve > 0.0) {
		float n = texture(fx_noise, UV * 1.7).g * 0.6 + texture(fx_noise, UV * 5.0).b * 0.4;
		float e = n - (dissolve * 1.15 - 0.12);
		if (e < 0.0) discard;
		EMISSION += ember_color * smoothstep(0.10, 0.0, e) * 7.0;
	}
	vec3 a = texture(tex_a, uv).rgb;
	vec3 orm = texture(tex_orm, uv).rgb;
	float ao = COLOR.r;
	a *= tint * mix(1.0, 0.62 + 0.76 * m.r, macro) * mix(0.88, 1.12, COLOR.b);
	float rough = orm.g * rough_mul;
	float metal = orm.b * metal_mul;
	float d = dirt * smoothstep(0.85, 0.25, ao + (m.g - 0.5) * 0.5);
	a = mix(a, a * vec3(0.30, 0.25, 0.21), d);
	rough = mix(rough, 0.92, d * 0.7);
	metal *= 1.0 - d * 0.6;
	float w = wear_amt * smoothstep(0.35, 0.9, COLOR.g * (0.55 + 0.9 * m.g));
	a = mix(a, wear_color, w);
	rough = mix(rough, 0.32, w * step(0.5, metal_mul));
	vec3 nm = texture(tex_n, uv).rgb;
	float nd = normal_depth;
	if (wet > 0.0) {
		float p = smoothstep(0.52, 0.70, texture(fx_noise, wp.xz * 0.045).a * 0.75 + (1.0 - orm.r) * 0.45) * wet;
		rough = mix(rough, 0.07, p); a *= mix(1.0, 0.42, p); nd *= mix(1.0, 0.12, p);
	}
	float em = max(ember, ember_base);
	if (em > 0.0) {
		float n1 = texture(fx_noise, UV * 0.85 + vec2(0.0, TIME * 0.006)).g; float n2 = texture(fx_noise, UV * 2.3).r; float mask = smoothstep(0.62 - 0.30 * min(em, 1.0), 0.80 - 0.18 * min(em, 1.0), texture(fx_noise, UV * 0.42 + 0.17).b);
		float cr = (smoothstep(0.022, 0.0, abs(n1 - 0.5)) + 0.7 * smoothstep(0.014, 0.0, abs(n2 - 0.5)) + 0.10 * smoothstep(0.11, 0.0, abs(n1 - 0.5))) * mask;
		float pulse = 0.72 + 0.28 * sin(TIME * 2.3 + wp.y * 3.0);
		EMISSION += ember_color * cr * em * pulse * (2.2 + 3.0 * COLOR.b);
	}
	EMISSION += vec3(1.0, 0.35, 0.18) * flash * 0.10;
	ALBEDO = a; ROUGHNESS = clamp(rough, 0.05, 1.0); METALLIC = clamp(metal, 0.0, 1.0); SPECULAR = specular_amt;
	NORMAL_MAP = nm; NORMAL_MAP_DEPTH = nd;
	AO = orm.r * ao; AO_LIGHT_AFFECT = 0.35;
}
