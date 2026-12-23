shader_type sky;
render_mode use_half_res_pass;
uniform sampler2D fx_noise : filter_linear_mipmap, repeat_enable;
uniform vec3 sun_dir = vec3(0.25, 0.42, -0.87);
uniform vec3 zenith : source_color = vec3(0.10, 0.12, 0.17);
uniform vec3 horizon : source_color = vec3(0.36, 0.33, 0.34);
uniform vec3 fire : source_color = vec3(1.0, 0.46, 0.16);
uniform float rage = 0.0;
uniform bool inline_clouds = false;
float fbm(vec2 p) { return texture(fx_noise, p).r * 0.55 + texture(fx_noise, p * 2.3 + 0.2).g * 0.3 + texture(fx_noise, p * 6.1).b * 0.15; }
vec4 clouds(vec3 d, float up, float ang) { vec2 p = d.xz / (up + 0.13); float n = fbm(p * 0.045 + TIME * 0.0011); float n2 = fbm(p * 0.09 - TIME * 0.0016 + 0.4); float den = smoothstep(0.42, 0.72, n * 0.7 + n2 * 0.4) * smoothstep(0.0, 0.16, d.y); vec3 cc = mix(vec3(0.012, 0.013, 0.019), vec3(0.075, 0.072, 0.085), n2) + fire * exp(-ang * 4.2) * (0.26 - 0.20 * n); return vec4(cc, den * 0.92); }
void sky() {
	vec3 d = EYEDIR; vec3 s = normalize(sun_dir); float up = max(d.y, 0.0); float c = dot(d, s); float ang = acos(clamp(c, -1.0, 1.0));
	vec3 col = mix(horizon, zenith, pow(smoothstep(-0.05, 0.75, d.y), 0.6));
	col += fire * (exp(-ang * 3.8) * 0.075 + exp(-ang * 11.0) * 0.30);
	if (AT_HALF_RES_PASS) { if (!inline_clouds) { vec4 q = clouds(d, up, ang); COLOR = q.rgb; ALPHA = q.a; } }
	else {
		float r = 0.088; float disk = smoothstep(r, r - 0.004, ang); float ring = exp(-abs(ang - r) * 90.0);
		vec3 t = normalize(cross(s, vec3(0.0, 1.0, 0.0))); vec3 b = cross(t, s); float a = atan(dot(d, b), dot(d, t));
		float rays = texture(fx_noise, vec2(a * 0.32, TIME * 0.004)).g * 0.7 + texture(fx_noise, vec2(a * 1.1, 0.3)).b * 0.3; float cor = exp(-max(ang - r, 0.0) * mix(15.0, 5.0, rays)) * step(r, ang);
		col += fire * (cor * 1.1 + ring * 4.0) + vec3(1.0, 0.8, 0.6) * ring * 2.0;
		vec4 cl = inline_clouds ? clouds(d, up, ang) : AT_CUBEMAP_PASS ? vec4(0.05, 0.048, 0.055, 0.5) : HALF_RES_COLOR; col = mix(col, cl.rgb, cl.a * (1.0 - 0.55 * exp(-ang * 7.0)));
		col = mix(col, vec3(0.004), disk * (1.0 - cl.a * 0.10));
		col = mix(col, col * vec3(1.7, 0.62, 0.42), rage);
		COLOR = mix(horizon * 0.55, col, smoothstep(-0.12, 0.02, d.y));
	}
}
