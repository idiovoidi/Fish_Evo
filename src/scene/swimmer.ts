import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { UNDERWATER_GLSL, type Underwater } from './underwater.ts';

/**
 * Per instance:
 *   skin   = body rgb, life (1 alive, 0 grey)
 *   motion = swim phase, stroke strength, bend into turns, flash
 *   build  = slenderness -1..1, eye size 0..1, vividness 0..1, pattern 0..1
 */
const VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
attribute vec4 skin;
attribute vec4 motion;
attribute vec4 build;
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform float uStroke;
uniform float uWave;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec3 vLocalN;
varying vec4 vPart;
varying vec4 vSkin;
varying vec4 vBuild;
varying float vFlash;

void main() {
  #include<instancesVertex>
  vec3 p = position;
  vec3 n = normal;

  // Genes shape the body: fast fish are long and slim, sharp-eyed fish have big
  // eyes, and vivid fish grow showier fins.
  float eye = step(0.4, color.g);
  p += n * eye * mix(-0.012, 0.05, build.y);
  p.yz += normalize(vec2(p.y, min(p.z, -0.001) * 0.6) + 0.0001) * color.r * color.a * color.a * build.z * 0.16;
  p *= vec3(1.0 - 0.12 * build.x, 1.0 - 0.24 * build.x, 1.0 + 0.16 * build.x);

  // The stroke travels from head to tail, growing on the way.
  float w = clamp((0.55 - p.z) / 1.5, 0.0, 1.5);
  float amp = uStroke * motion.y * w * w;
  float a = motion.x + p.z * uWave;
  p.x += sin(a) * amp - 0.03 * uStroke * motion.y * sin(motion.x + 1.2);
  // Curve the spine into the turn.
  p.x += motion.z * p.z * abs(p.z) * 0.3;
  float slope = cos(a) * uWave * amp + motion.z * abs(p.z) * 0.6;
  n = normalize(vec3(n.x, n.y, n.z - slope * n.x));

  vec4 wp = finalWorld * vec4(p, 1.0);
  vWorld = wp.xyz;
  vNormal = mat3(finalWorld) * n;
  vLocal = position;
  vLocalN = normal;
  vPart = color;
  vSkin = skin;
  vBuild = build;
  vFlash = motion.w;
  gl_Position = viewProjection * wp;
}
`;

const FRAGMENT = `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec3 vLocalN;
varying vec4 vPart;
varying vec4 vSkin;
varying vec4 vBuild;
varying float vFlash;
${UNDERWATER_GLSL}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float spots(vec2 p) {
  vec2 c = floor(p), f = fract(p) - 0.5;
  vec2 o = (vec2(hash(c), hash(c + 7.3)) - 0.5) * 0.45;
  return smoothstep(0.34, 0.24, length(f - o));
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uEye - vWorld);
  vec3 base = vSkin.rgb;
  float isFin = vPart.r;
  // Fins are single sheets: light whichever side faces us.
  if (isFin > 0.5 && dot(N, V) < 0.0) N = -N;

  #ifdef SHARK
    float backness = smoothstep(-0.05, 0.06, vLocal.y + vLocalN.y * 0.04 + 0.025 * sin(vLocal.z * 5.0));
    vec3 albedo = mix(vec3(0.5, 0.53, 0.53), base, mix(backness, 1.0, isFin));
    float gill = step(0.5, fract((vLocal.z - 0.62) * 14.0)) * step(0.62, vLocal.z) * step(vLocal.z, 0.9)
      * smoothstep(0.16, 0.1, abs(vLocal.y));
    albedo *= 1.0 - 0.45 * gill * (1.0 - isFin);
    float mouth = smoothstep(0.016, 0.006, abs(vLocal.y + 0.09 + (1.45 - vLocal.z) * 0.06)) * step(1.2, vLocal.z) * step(vLocal.z, 1.56);
    albedo *= 1.0 - 0.6 * mouth;
  #else
    float vivid = vBuild.z;
    float show = smoothstep(0.12, 0.75, vivid);
    // pattern gene: bars -> stripes -> spots, blending between neighbours.
    float g = vBuild.w * 2.0;
    float bars = smoothstep(0.1, 0.45, sin(vLocal.z * 8.5 + 0.8 + vLocal.y * 0.8));
    float stripes = smoothstep(0.1, 0.5, sin(vLocal.y * 27.0 + vLocal.z * 1.2));
    float dots_ = spots(vec2(vLocal.z * 6.5, vLocal.y * 7.5));
    float mark = g < 1.0 ? mix(bars, stripes, smoothstep(0.35, 0.65, g)) : mix(stripes, dots_, smoothstep(0.35, 0.65, g - 1.0));
    vec3 accent = mix(base * 0.28, vec3(0.95, 0.9, 0.8), smoothstep(0.35, 0.6, fract(vBuild.w * 5.0)));
    float torso = smoothstep(0.78, 0.55, vLocal.z);
    vec3 body = mix(base, accent, mark * show * torso * 0.85);
    // Dark above, pale below: every fish hides a little.
    body *= mix(1.0, 0.62, smoothstep(0.1, 0.9, vLocalN.y));
    body = mix(body, mix(base, vec3(0.8, 0.85, 0.82), 0.6), smoothstep(0.0, -0.8, vLocalN.y) * 0.75);
    // Overlapping scales, visible up close.
    vec2 sc = vec2(vLocal.z * 26.0, vLocal.y * 30.0);
    sc.y += 0.5 * mod(floor(sc.x), 2.0);
    float scale_ = length(fract(sc) - vec2(0.2, 0.5));
    body *= 0.93 + 0.12 * smoothstep(0.65, 0.3, scale_) * exp(-length(uEye - vWorld) * 0.08);
    float rays = 0.8 + 0.2 * sin(vPart.b * 60.0);
    vec3 finColor = mix(base * 0.9, mix(base, accent, 0.45) * 1.25, vPart.a) * rays;
    finColor = mix(finColor, base * 0.25, smoothstep(0.86, 0.98, vPart.a) * show);
    vec3 albedo = mix(body, finColor, isFin);
  #endif

  // Iris is 0.5, pupil is 1.
  float eye = step(0.4, vPart.g);
  float pupil = step(0.75, vPart.g);
  albedo = mix(albedo, mix(vec3(0.85, 0.72, 0.4), vec3(0.006), pupil), eye);

  float grey = dot(albedo, vec3(0.3, 0.6, 0.1));
  albedo = mix(vec3(grey) * 0.7, albedo, vSkin.a);

  vec3 col = albedo * light(N, vWorld, 0.35);
  vec3 H = normalize(uSunDir + V);
  float wet = mix(1.0, 0.25, isFin);
  col += uSun * pow(max(dot(N, H), 0.0), mix(28.0, 140.0, eye)) * mix(0.16, 0.9, eye) * wet * (0.4 + caustics(vWorld));
  // Fins let light through.
  col += albedo * uSun * isFin * (0.12 + 0.3 * pow(max(dot(-V, uSunDir), 0.0), 2.0));
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += waterColor(reflect(-V, N)) * rim * 0.7 * wet;

  #ifndef SHARK
    // Vivid fish glow faintly after dark.
    col += base * mix(0.15, 1.0, mark * torso) * vivid * vivid * (1.0 - uDaylight) * 0.55 * vSkin.a * (1.0 - eye);
  #endif
  col += mix(base, vec3(1.0, 0.85, 0.6), 0.6) * vFlash * 0.45;
  gl_FragColor = vec4(haze(col, vWorld), 1.0);
}
`;

const scratchMatrix = new Matrix();
const scratchTurn = new Quaternion();
const scratchScale = new Vector3();
const scratchPlace = new Vector3();

/** One mesh drawn many times, with buffers rewritten every frame. */
export class Batch {
  private readonly mesh: Mesh;
  private readonly matrices: Float32Array;
  private readonly extras: { name: string; data: Float32Array }[];
  private count = 0;
  private readonly capacity: number;

  constructor(mesh: Mesh, capacity: number, extras: string[]) {
    this.mesh = mesh;
    this.capacity = capacity;
    this.matrices = new Float32Array(capacity * 16);
    this.extras = extras.map((name) => ({ name, data: new Float32Array(capacity * 4) }));
    mesh.thinInstanceSetBuffer('matrix', this.matrices, 16, false);
    for (const e of this.extras) mesh.thinInstanceSetBuffer(e.name, e.data, 4, false);
    mesh.setEnabled(false);
  }

  begin() {
    this.count = 0;
  }

  /** `extras` are four numbers per extra buffer, in constructor order. */
  add(x: number, y: number, z: number, yaw: number, pitch: number, roll: number, scale: number, ...extras: number[]) {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, scratchTurn);
    scratchScale.setAll(scale);
    scratchPlace.set(x, y, z);
    Matrix.ComposeToRef(scratchScale, scratchTurn, scratchPlace, scratchMatrix);
    scratchMatrix.copyToArray(this.matrices, i * 16);
    for (let e = 0; e < this.extras.length; e++) {
      const { data } = this.extras[e];
      for (let k = 0; k < 4; k++) data[i * 4 + k] = extras[e * 4 + k];
    }
  }

  end() {
    // With zero instances Babylon would draw the bare mesh once at the origin.
    this.mesh.setEnabled(this.count > 0);
    if (this.count === 0) return;
    this.mesh.thinInstanceCount = this.count;
    this.mesh.thinInstanceBufferUpdated('matrix');
    for (const e of this.extras) this.mesh.thinInstanceBufferUpdated(e.name);
  }
}

export function swimmerMaterial(name: string, water: Underwater, style: { stroke: number; wave: number; shark?: boolean }) {
  const m = water.material(name, {
    vertex: VERTEX, fragment: FRAGMENT,
    attributes: ['position', 'normal', 'color', 'skin', 'motion', 'build'],
    uniforms: ['uStroke', 'uWave'],
    defines: style.shark ? ['#define SHARK'] : []
  });
  m.setFloat('uStroke', style.stroke);
  m.setFloat('uWave', style.wave);
  m.backFaceCulling = false;
  return m;
}
