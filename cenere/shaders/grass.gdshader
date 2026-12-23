shader_type spatial;
render_mode cull_disabled, diffuse_burley;
uniform sampler2D tex : source_color, filter_linear_mipmap_anisotropic;
void vertex() { vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; float k = (1.0 - UV.y); k *= k; VERTEX.x += (sin(TIME * 1.7 + w.x * 0.8 + w.z * 0.5) * 0.07 + sin(TIME * 4.1 + w.x * 3.0) * 0.02) * k; NORMAL = vec3(0.0, 1.0, 0.0); }
void fragment() { vec4 c = texture(tex, UV); if (c.a < 0.45) discard; ALBEDO = c.rgb * 0.7 * mix(0.35, 1.0, 1.0 - UV.y); ROUGHNESS = 0.95; SPECULAR = 0.1; BACKLIGHT = c.rgb * 0.6; }
