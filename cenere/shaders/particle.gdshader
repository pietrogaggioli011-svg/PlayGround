shader_type spatial;
render_mode blend_premul_alpha, depth_draw_never, cull_disabled, unshaded, shadows_disabled, fog_disabled;
// Particelle: atlante opzionale, additivo o alfa, fusione morbida con la profondità, stiramento lungo la velocità
uniform sampler2D tex : source_color, filter_linear_mipmap;
uniform sampler2D depth_tex : hint_depth_texture, filter_nearest;
uniform float additive = 0.0;
uniform vec2 atlas = vec2(1.0);
uniform float soft = 0.4;
uniform float energy = 1.0;
uniform bool stretch = false;
uniform float near_fade = 0.6;
uniform bool use_rgb = false;
varying flat vec2 cell;
void vertex() {
	float s = length(MODEL_MATRIX[0].xyz);
	if (stretch) {
		vec3 up = normalize(MODEL_MATRIX[1].xyz); vec3 c = MODEL_MATRIX[3].xyz; vec3 v = normalize(INV_VIEW_MATRIX[3].xyz - c); vec3 sd = normalize(cross(up, v));
		MODELVIEW_MATRIX = VIEW_MATRIX * mat4(vec4(sd * s, 0.0), vec4(up * length(MODEL_MATRIX[1].xyz), 0.0), vec4(cross(sd, up) * s, 0.0), vec4(c, 1.0));
	} else {
		float a = INSTANCE_CUSTOM.x; mat4 r = mat4(vec4(cos(a), -sin(a), 0.0, 0.0), vec4(sin(a), cos(a), 0.0, 0.0), vec4(0.0, 0.0, 1.0, 0.0), vec4(0.0, 0.0, 0.0, 1.0));
		mat4 b = INV_VIEW_MATRIX; b[3] = MODEL_MATRIX[3]; MODELVIEW_MATRIX = VIEW_MATRIX * b * r * mat4(vec4(s, 0.0, 0.0, 0.0), vec4(0.0, s, 0.0, 0.0), vec4(0.0, 0.0, s, 0.0), vec4(0.0, 0.0, 0.0, 1.0));
	}
	float n = floor(fract(INSTANCE_CUSTOM.w * 7.31 + float(INSTANCE_ID) * 0.37) * atlas.x * atlas.y); cell = vec2(mod(n, atlas.x), floor(n / atlas.x));
}
void fragment() {
	vec4 t = texture(tex, (UV + cell) / atlas);
	float a = (use_rgb ? t.r : t.a) * COLOR.a;
	if (soft > 0.0) {
		float d = texture(depth_tex, SCREEN_UV).x;
		vec4 vp = INV_PROJECTION_MATRIX * vec4(vec3(SCREEN_UV * 2.0 - 1.0, OUTPUT_IS_SRGB ? d * 2.0 - 1.0 : d), 1.0);
		a *= clamp((VERTEX.z - vp.z / vp.w) / soft, 0.0, 1.0);
	}
	a *= smoothstep(near_fade * 0.25, near_fade, -VERTEX.z);
	ALBEDO = COLOR.rgb * energy * a; ALPHA = a * (1.0 - additive);
}
