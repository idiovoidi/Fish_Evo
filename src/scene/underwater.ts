import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import { Rng } from '../sim/rng.ts';
import { smoothstep } from '../sim/math.ts';
import { SURFACE } from '../sim/terrain.ts';
import type { Atmosphere } from './atmosphere.ts';

/**
 * The one lighting model. Every material in the scene includes this, so rocks,
 * fish and open water agree on colour, caustics and how things fade with
 * distance. `haze` fades into exactly what the backdrop shows in that direction,
 * which is why there is no visible horizon line.
 */
export const UNDERWATER_GLSL = `
uniform float uTime;
uniform float uDaylight;
uniform vec3 uEye;
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uAmbient;
uniform vec3 uHorizon;
uniform vec3 uDeep;
uniform vec3 uUp;
uniform sampler2D uCaustics;

const float SURFACE_Y = ${SURFACE.toFixed(1)};

vec3 waterColor(vec3 dir) {
  vec3 c = mix(uHorizon, uDeep, smoothstep(0.02, -0.55, dir.y));
  c = mix(c, uUp, smoothstep(0.02, 0.95, dir.y));
  float s = max(dot(dir, uSunDir), 0.0);
  return c + uSun * vec3(0.5, 0.8, 0.75) * (pow(s, 5.0) * 0.05 + pow(s, 40.0) * 0.12);
}

/** How much light survives a path of length d. Red goes first. */
vec3 transmit(float d) {
  return exp(-d * vec3(0.03, 0.021, 0.0185));
}

vec3 haze(vec3 color, vec3 wp) {
  vec3 v = wp - uEye;
  float d = max(length(v), 0.001);
  return mix(waterColor(v / d), color, transmit(d));
}

float caustics(vec3 wp) {
  // Follow the light back up to where it crossed the surface.
  vec2 p = (wp.xz + uSunDir.xz / uSunDir.y * (SURFACE_Y - wp.y)) * 0.052;
  float a = texture2D(uCaustics, p + uTime * vec2(0.011, 0.007)).r;
  float b = texture2D(uCaustics, p * 1.27 + vec2(0.37, 0.61) - uTime * vec2(0.008, 0.012)).r;
  return min(a, b);
}

/** Sun with caustics plus water light from all around. wrap softens the terminator. */
vec3 light(vec3 N, vec3 wp, float wrap) {
  float depth = max(SURFACE_Y - wp.y, 0.0);
  vec3 through = exp(-depth * vec3(0.014, 0.008, 0.008));
  float ndl = max((dot(N, uSunDir) + wrap) / (1.0 + wrap), 0.0);
  // Settle to the average brightness far off, before the pattern visibly repeats.
  float web = mix(0.13, caustics(wp), exp(-length(wp - uEye) * 0.022));
  vec3 sun = uSun * through * ndl * (0.4 + web * 2.6);
  vec3 sky = uAmbient * mix(vec3(0.22, 0.26, 0.3), vec3(1.0), N.y * 0.5 + 0.5);
  return sun + sky;
}
`;

const UNIFORMS = ['uTime', 'uDaylight', 'uEye', 'uSunDir', 'uSun', 'uAmbient', 'uHorizon', 'uDeep', 'uUp'];

export interface UnderwaterOptions {
  vertex: string;
  fragment: string;
  attributes: string[];
  uniforms?: string[];
  defines?: string[];
  /** Adds light instead of covering what's behind (rays, motes). */
  additive?: boolean;
}

/** Creates materials that share the underwater uniforms and keeps them current. */
export class Underwater {
  /** Seconds, for ambient motion. Runs even while the simulation is paused. */
  time = 0;
  private readonly materials: ShaderMaterial[] = [];
  private readonly caustics: RawTexture;
  private readonly scene: Scene;
  private readonly atmosphere: Atmosphere;

  constructor(scene: Scene, atmosphere: Atmosphere) {
    this.scene = scene;
    this.atmosphere = atmosphere;
    this.caustics = causticTexture(scene);
  }

  material(name: string, o: UnderwaterOptions): ShaderMaterial {
    const m = new ShaderMaterial(name, this.scene, { vertexSource: o.vertex, fragmentSource: o.fragment }, {
      attributes: o.attributes,
      uniforms: ['world', 'view', 'viewProjection', ...UNIFORMS, ...(o.uniforms ?? [])],
      samplers: ['uCaustics'],
      defines: o.defines ?? [],
      needAlphaBlending: o.additive ?? false
    });
    m.setTexture('uCaustics', this.caustics);
    if (o.additive) {
      m.alphaMode = Constants.ALPHA_ADD;
      m.disableDepthWrite = true;
      m.backFaceCulling = false;
    }
    this.materials.push(m);
    return m;
  }

  update(dt: number) {
    this.time += dt;
    const a = this.atmosphere;
    const eye = this.scene.activeCamera!.globalPosition;
    for (const m of this.materials) {
      m.setFloat('uTime', this.time);
      m.setFloat('uDaylight', a.daylight);
      m.setVector3('uEye', eye);
      m.setVector3('uSunDir', a.sunDirection);
      m.setColor3('uSun', a.sun);
      m.setColor3('uAmbient', a.ambient);
      m.setColor3('uHorizon', a.horizon);
      m.setColor3('uDeep', a.deep);
      m.setColor3('uUp', a.up);
    }
  }
}

/** Tileable web of light: bright along the borders between warped Voronoi cells. */
function causticTexture(scene: Scene): RawTexture {
  const size = 256, cells = 7;
  const rng = new Rng(31);
  const points = Array.from({ length: cells * cells }, () => [rng.next(), rng.next()]);
  const data = new Uint8Array(size * size * 4);
  const TAU = Math.PI * 2;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = px / size, v = py / size;
      const x = (u + 0.018 * Math.sin(TAU * (v * 3 + 0.2)) + 0.01 * Math.sin(TAU * (v * 5 + u * 2))) * cells;
      const y = (v + 0.018 * Math.sin(TAU * (u * 3 + 0.7)) + 0.01 * Math.sin(TAU * (u * 5 - v * 2))) * cells;
      const cx = Math.floor(x), cy = Math.floor(y);
      let f1 = 9, f2 = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const p = points[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)];
          const d = Math.hypot(cx + i + p[0] - x, cy + j + p[1] - y);
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
        }
      }
      const edge = 1 - smoothstep(0, 0.34, f2 - f1);
      const value = Math.min(1, edge * edge * 0.85 + 0.12 * (1 - f1));
      data.fill(Math.round(value * 255), (py * size + px) * 4, (py * size + px) * 4 + 4);
    }
  }
  const texture = RawTexture.CreateRGBATexture(data, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 8;
  return texture;
}
