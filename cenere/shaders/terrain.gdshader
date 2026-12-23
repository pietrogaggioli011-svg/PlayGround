shader_type spatial;
render_mode diffuse_burley;
uniform sampler2D g_a : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D g_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D g_orm : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D r_a : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D r_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D r_orm : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D fx_noise : filter_linear_mipmap, repeat_enable;
varying vec3 wp; varying vec3 wn;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; wn = normalize(MODEL_NORMAL_MATRIX * NORMAL); TANGENT = vec3(1.0, 0.0, 0.0); BINORMAL = vec3(0.0, 0.0, 1.0); }
vec3 tri(sampler2D t, vec3 p, vec3 b) { return texture(t, p.zy).rgb * b.x + texture(t, p.xz).rgb * b.y + texture(t, p.xy).rgb * b.z; }
void fragment() {
	vec3 b = pow(abs(normalize(wn)), vec3(5.0)); b /= b.x + b.y + b.z;
	vec3 pr = wp * 0.17;
	vec4 m = texture(fx_noise, wp.xz * 0.021);
	float k = smoothstep(0.35, 0.65, COLOR.b + (m.g - 0.5) * 0.4 + (1.0 - normalize(wn).y) * 1.1);
	vec3 ga = mix(texture(g_a, wp.xz * 0.42).rgb, texture(g_a, wp.xz * 0.13 + 0.37).rgb, 0.4) * (0.65 + 0.7 * m.r);
	vec3 ra = tri(r_a, pr, b) * (0.6 + 0.8 * texture(fx_noise, wp.xz * 0.05 + wp.y * 0.03).r);
	vec3 go = texture(g_orm, wp.xz * 0.42).rgb; vec3 ro = tri(r_orm, pr, b);
	ALBEDO = mix(ga, ra, k);
	float pud = smoothstep(0.56, 0.70, m.a * 0.8 + (1.0 - go.r) * 0.4) * (1.0 - k);
	ALBEDO *= mix(1.0, 0.40, pud);
	ROUGHNESS = mix(mix(go.g, ro.g, k), 0.06, pud); SPECULAR = 0.4; METALLIC = 0.0;
	vec3 gn = texture(g_n, wp.xz * 0.42).rgb * 2.0 - 1.0; gn.xy *= mix(1.0, 0.08, pud);
	vec3 nx = texture(r_n, pr.zy).rgb * 2.0 - 1.0; vec3 ny = texture(r_n, pr.xz).rgb * 2.0 - 1.0; vec3 nz = texture(r_n, pr.xy).rgb * 2.0 - 1.0;
	vec3 n0 = normalize(wn);
	vec3 rn = normalize(n0 + vec3(0.0, nx.y, nx.x) * b.x * 1.1 + vec3(ny.x, 0.0, -ny.y) * b.y * 1.1 + vec3(nz.x, nz.y, 0.0) * b.z * 1.1);
	vec3 gg = normalize(n0 + vec3(gn.x, 0.0, -gn.y) * 0.9);
	NORMAL = normalize((VIEW_MATRIX * vec4(normalize(mix(gg, rn, k)), 0.0)).xyz);
	AO = mix(go.r, ro.r, k); AO_LIGHT_AFFECT = 0.3;
}
