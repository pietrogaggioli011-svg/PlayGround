shader_type canvas_item;
uniform sampler2D scr : hint_screen_texture, filter_linear_mipmap;
uniform float hurt = 0.0; uniform float low = 0.0; uniform float dead = 0.0;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void fragment() {
	vec2 c = SCREEN_UV - 0.5; float r = dot(c, c); vec2 o = c * r * (0.006 + 0.03 * hurt);
	vec3 a = vec3(texture(scr, SCREEN_UV - o).r, texture(scr, SCREEN_UV).g, texture(scr, SCREEN_UV + o).b);
	float v = smoothstep(0.12, 0.62, r); a *= 1.0 - v * 0.85;
	float l = dot(a, vec3(0.299, 0.587, 0.114)); a = mix(a, vec3(l) * vec3(1.05, 0.97, 0.93), dead * 0.85 + low * 0.25);
	a = mix(a, vec3(0.32, 0.01, 0.01), clamp(smoothstep(0.10, 0.60, r) * (hurt * 0.8 + low * (0.28 + 0.12 * sin(TIME * 5.0))), 0.0, 1.0));
	a *= 1.0 - dead * 0.35; a += (h(FRAGCOORD.xy + fract(TIME) * 100.0) - 0.5) * 0.022; COLOR = vec4(a, 1.0);
}
