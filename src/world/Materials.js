// Materiali procedurali della città: facciate con finestre generate nello shader (nessuna texture,
// nitide a qualsiasi distanza, con anti-aliasing via derivate), asfalto con segnaletica e acqua.
import * as THREE from 'three';

const commonVert = (instanced) => /* glsl */`
  varying vec3 vWPos;
  varying vec3 vWNormal;
`;

// Inietta il calcolo di posizione/normale nel mondo (anche per InstancedMesh).
function patchVertex(shader) {
  shader.vertexShader = commonVert() + shader.vertexShader.replace('#include <worldpos_vertex>', /* glsl */`
    #include <worldpos_vertex>
    {
      vec4 wp = vec4(transformed, 1.0);
      vec3 wn = objectNormal;
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
        wn = mat3(instanceMatrix) * wn;
      #endif
      wp = modelMatrix * wp;
      vWPos = wp.xyz;
      vWNormal = normalize(mat3(modelMatrix) * wn);
    }
  `);
}

export const cityUniforms = {
  uNight: { value: 0 },
  uWet: { value: 0 },
  uTime: { value: 0 },
};

/**
 * Facciata di edificio.
 * style.glass: 1 = curtain wall continua, 0 = muratura con finestre.
 */
export function makeFacadeMaterial(style) {
  const mat = new THREE.MeshStandardMaterial({
    color: style.wall,
    roughness: style.wallRough ?? 0.75,
    metalness: style.wallMetal ?? 0.1,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = cityUniforms.uNight;
    shader.uniforms.uWet = cityUniforms.uWet;
    shader.uniforms.uGlassCol = { value: new THREE.Color(style.glassColor) };
    shader.uniforms.uLitCol = { value: new THREE.Color(style.lit ?? 0xffc98a) };
    shader.uniforms.uWinW = { value: style.winW ?? 3.2 };
    shader.uniforms.uFloorH = { value: style.floorH ?? 3.8 };
    shader.uniforms.uGlass = { value: style.glass ? 1 : 0 };
    shader.uniforms.uLitAmount = { value: style.litAmount ?? 0.45 };
    patchVertex(shader);
    shader.fragmentShader = /* glsl */`
      uniform float uNight, uWet, uWinW, uFloorH, uGlass, uLitAmount;
      uniform vec3 uGlassCol, uLitCol;
      varying vec3 vWPos;
      varying vec3 vWNormal;
      float fh21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float fWin; float fLit; float fRoof; float fRnd;
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        {
          vec3 an = abs(vWNormal);
          fRoof = step(0.75, an.y);
          bool xFace = an.x > an.z;
          vec2 fc = xFace ? vec2(vWPos.z, vWPos.y) : vec2(vWPos.x, vWPos.y);
          float faceSeed = xFace ? floor(vWPos.x * 0.5) : floor(vWPos.z * 0.5);
          vec2 cell = vec2(fc.x / uWinW, fc.y / uFloorH);
          vec2 id = floor(cell);
          vec2 f = fract(cell);
          // Finestre: muratura -> riquadri; curtain wall -> vetro con montanti sottili.
          float wMason = step(0.14, f.x) * step(f.x, 0.86) * step(0.25, f.y) * step(f.y, 0.88);
          float wGlass = step(0.035, f.x) * step(0.06, f.y) * step(f.y, 0.96);
          float win = mix(wMason, wGlass, uGlass);
          // Anti-aliasing: a distanza il motivo sfuma nel valore medio.
          vec2 fw = fwidth(cell);
          float aa = clamp(1.0 - max(fw.x, fw.y) * 1.6, 0.0, 1.0);
          float avg = mix(0.45, 0.85, uGlass);
          win = mix(avg, win, aa);
          float lobby = 1.0 - step(5.5, vWPos.y);
          win = mix(win, 0.92, lobby * (1.0 - fRoof));
          win *= (1.0 - fRoof);
          fWin = win;
          fRnd = fh21(id + faceSeed * 3.17);
          float litBase = step(1.0 - uLitAmount, fRnd);
          fLit = mix(uLitAmount, litBase, aa) * win;
          fLit = max(fLit, lobby * (1.0 - fRoof) * 0.9);
          vec3 glass = uGlassCol * (0.75 + 0.5 * fh21(id * 1.3 + faceSeed));
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, win);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.085, 0.09), fRoof);
        }
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.06 + 0.08 * fRnd, fWin);
        roughnessFactor = mix(roughnessFactor, 0.85, fRoof);
        roughnessFactor *= mix(1.0, 0.55, uWet);
      `)
      .replace('#include <metalnessmap_fragment>', /* glsl */`
        #include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.85, fWin);
      `)
      .replace('#include <emissivemap_fragment>', /* glsl */`
        #include <emissivemap_fragment>
        {
          float flick = 0.65 + 0.7 * fract(fRnd * 7.31);
          vec3 lc = mix(uLitCol, vec3(0.75, 0.88, 1.0), step(0.8, fract(fRnd * 13.7)));
          totalEmissiveRadiance += lc * fLit * flick * mix(0.04, 2.4, uNight);
        }
      `);
  };
  mat.customProgramCacheKey = () => 'facade' + (style.glass ? 'g' : 'm');
  return mat;
}

export function makeGroundMaterial(layout) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = cityUniforms.uNight;
    shader.uniforms.uWet = cityUniforms.uWet;
    shader.uniforms.uPitch = { value: layout.pitch };
    shader.uniforms.uRoad = { value: layout.road };
    shader.uniforms.uHalf = { value: layout.half };
    shader.uniforms.uLampGap = { value: layout.lampGap };
    patchVertex(shader);
    shader.fragmentShader = /* glsl */`
      uniform float uNight, uWet, uPitch, uRoad, uHalf, uLampGap;
      varying vec3 vWPos;
      varying vec3 vWNormal;
      float gh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
      float gRough; float gEmis; vec3 gEmisCol;
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        {
          vec2 p = vWPos.xz;
          vec2 local = mod(p + uHalf, uPitch);
          float inside = step(abs(p.x), uHalf + uRoad) * step(abs(p.y), uHalf + uRoad);
          bool rx = local.x < uRoad;   // strada che corre lungo Z
          bool rz = local.y < uRoad;   // strada che corre lungo X
          vec3 asphalt = vec3(0.045, 0.047, 0.052) * (0.85 + 0.3 * gn(p * 0.35)) * (0.9 + 0.2 * gn(p * 3.0));
          vec3 walk = vec3(0.32, 0.31, 0.3) * (0.9 + 0.15 * gn(p * 1.5));
          vec3 plaza = vec3(0.24, 0.235, 0.23) * (0.85 + 0.2 * step(0.5, fract(p.x * 0.25) ) * step(0.5, fract(p.y * 0.25)) + 0.1 * gn(p));
          vec3 col = plaza;
          gRough = 0.8;
          // Marciapiedi: fascia di 6 m attorno al lotto.
          float edge = min(min(local.x - uRoad, uPitch - local.x), min(local.y - uRoad, uPitch - local.y));
          if (!rx && !rz && edge < 6.0) col = walk;
          if (rx || rz) {
            col = asphalt; gRough = 0.92;
            float along = rx ? p.y : p.x;
            float across = rx ? local.x : local.y;
            float other = rx ? local.y : local.x;
            bool inter = rx && rz;
            if (!inter) {
              float c = abs(across - uRoad * 0.5);
              // Doppia linea gialla centrale.
              float yel = (1.0 - step(0.12, abs(c - 0.25)));
              // Linee di corsia tratteggiate.
              float lane = (1.0 - step(0.1, abs(c - 7.0))) * step(fract(along / 12.0), 0.5);
              col = mix(col, vec3(0.75, 0.55, 0.12), yel * 0.9);
              col = mix(col, vec3(0.7), lane * 0.8);
              // Strisce pedonali appena fuori dall'incrocio.
              float zebra = step(uRoad, other) * step(other, uRoad + 4.5) + step(uPitch - 4.5, other);
              zebra *= step(0.5, fract(across / 1.6)) * step(2.0, across) * step(across, uRoad - 2.0);
              col = mix(col, vec3(0.72), zebra * 0.85);
            }
          }
          // Fuori città: lungomare.
          if (inside < 0.5) { col = vec3(0.2, 0.21, 0.19) * (0.8 + 0.3 * gn(p * 0.2)); gRough = 0.85; }
          diffuseColor.rgb = col;
          // Pozze di luce dei lampioni (calcolate in modo periodico, coerenti con le istanze).
          float lz = abs(fract((p.y + uLampGap * 0.5) / uLampGap) - 0.5) * uLampGap;
          float lx = abs(fract((p.x + uLampGap * 0.5) / uLampGap) - 0.5) * uLampGap;
          float dxa = abs(local.x - (uRoad - 4.0));
          float dza = abs(local.y - (uRoad - 4.0));
          float pool = exp(-(dxa * dxa + lz * lz) / 70.0) + exp(-(dza * dza + lx * lx) / 70.0);
          gEmis = pool * inside;
          gEmisCol = vec3(1.0, 0.72, 0.42);
        }
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        #include <roughnessmap_fragment>
        roughnessFactor = gRough;
        // Strade bagnate durante il temporale: riflessi a chiazze.
        float puddle = smoothstep(0.45, 0.7, gn(vWPos.xz * 0.08));
        roughnessFactor = mix(roughnessFactor, mix(0.35, 0.05, puddle), uWet);
      `)
      .replace('#include <metalnessmap_fragment>', /* glsl */`
        #include <metalnessmap_fragment>
        metalnessFactor = mix(0.0, 0.35, uWet);
      `)
      .replace('#include <emissivemap_fragment>', /* glsl */`
        #include <emissivemap_fragment>
        totalEmissiveRadiance += gEmisCol * gEmis * uNight * 0.55;
      `);
  };
  mat.customProgramCacheKey = () => 'ground';
  return mat;
}

export function makeWaterMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x0a1820, roughness: 0.06, metalness: 0.35 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = cityUniforms.uTime;
    patchVertex(shader);
    shader.fragmentShader = /* glsl */`
      uniform float uTime;
      varying vec3 vWPos;
      varying vec3 vWNormal;
    ` + shader.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */`
      #include <normal_fragment_maps>
      {
        vec2 p = vWPos.xz;
        float t = uTime;
        vec2 g = vec2(
          sin(p.x * 0.05 + t * 1.1) * 0.5 + sin(p.x * 0.13 + p.y * 0.07 + t * 1.7) * 0.3 + sin(p.y * 0.31 - t * 2.3) * 0.12,
          cos(p.y * 0.06 + t * 0.9) * 0.5 + cos(p.x * 0.11 - p.y * 0.09 + t * 1.3) * 0.3 + cos(p.x * 0.27 + t * 2.1) * 0.12);
        vec3 wn = normalize(vec3(g.x * 0.12, 1.0, g.y * 0.12));
        normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
      }
    `);
  };
  mat.customProgramCacheKey = () => 'water';
  return mat;
}
