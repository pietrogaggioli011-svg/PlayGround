shader_type spatial;
render_mode cull_disabled;
uniform sampler2D tex_a : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D tex_n : hint_normal, filter_linear_mipmap;
uniform float glow = 1.6;
void fragment() { vec4 a = texture(tex_a, UV); ALBEDO = a.rgb * 0.35; ROUGHNESS = mix(0.8, 0.18, a.a); METALLIC = 0.0; NORMAL_MAP = texture(tex_n, UV).rgb; EMISSION = a.rgb * a.rgb * glow * a.a; BACKLIGHT = a.rgb * a.a; }
