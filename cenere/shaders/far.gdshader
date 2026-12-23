shader_type spatial;
render_mode unshaded, fog_disabled, shadows_disabled;
uniform vec3 col : source_color = vec3(0.05, 0.055, 0.07);
uniform vec3 haze : source_color = vec3(0.20, 0.19, 0.21);
uniform float y0 = -30.0; uniform float y1 = 45.0;
varying vec3 wp; varying vec3 wn;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; wn = normalize(MODEL_NORMAL_MATRIX * NORMAL); }
void fragment() { float h = smoothstep(y0, y1, wp.y); ALBEDO = mix(haze, col * (0.8 + 0.5 * clamp(dot(wn, normalize(vec3(0.3, 0.6, -0.8))), 0.0, 1.0)), h * 0.85); }
