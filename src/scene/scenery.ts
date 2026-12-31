import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { UNDERWATER_GLSL, type Underwater } from './underwater.ts';

const VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;     // rgb tint, a = how freely it sways
attribute vec4 tint;      // per instance: rgb, a = sway phase
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform float uTime;
uniform float uSway;
uniform float uSwaySpeed;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vTint;
varying vec3 vLocal;

void main() {
  #include<instancesVertex>
  vec4 wp = finalWorld * vec4(position, 1.0);
  float ph = tint.a * 6.283 + wp.x * 0.13 + wp.z * 0.1;
  // The wave travels up the plant, so tips trail behind the stem.
  float lag = position.y * 0.32;
  float t = uTime * uSwaySpeed;
  float s = sin(t + ph - lag) + 0.35 * sin(t * 2.3 + ph * 1.7 - lag * 1.6);
  float c = cos(t * 0.8 + ph * 1.3 - lag);
  wp.xz += vec2(s, c * 0.6) * uSway * color.a;
  vWorld = wp.xyz;
  vNormal = mat3(finalWorld) * normal;
  vTint = color.rgb * tint.rgb;
  vLocal = position;
  gl_Position = viewProjection * wp;
}
`;

const FRAGMENT = `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vTint;
varying vec3 vLocal;
uniform float uTranslucent;
uniform float uGlow;
uniform float uRough;
${UNDERWATER_GLSL}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uEye - vWorld);
  // Leaves are single sheets: light whichever side faces us.
  if (uTranslucent > 0.5 && dot(N, V) < 0.0) N = -N;
  vec3 albedo = vTint;
  float dist = length(uEye - vWorld);

  // Leaves right in front of the lens dissolve rather than block the view.
  if (uTranslucent > 0.5 && smoothstep(1.5, 6.0, dist) < hash(gl_FragCoord.xy * 0.37)) discard;

  #ifdef SAND
    // Wind-blown ridges, bent by noise, fading out on slopes and with distance.
    float bend = noise(vWorld.xz * 0.12) * 7.0;
    float k = vWorld.x * 1.5 + vWorld.z * 0.8 + bend;
    float near = exp(-dist * 0.03) * smoothstep(0.75, 0.97, N.y);
    N = normalize(N - vec3(0.88, 0.0, 0.47) * cos(k * 1.8) * 0.2 * near);
    albedo *= 0.94 + 0.06 * sin(k * 1.8) * near;
    albedo *= 0.88 + 0.16 * noise(vWorld.xz * 0.7) + 0.12 * (hash(floor(vWorld.xz * 26.0)) - 0.5) * exp(-dist * 0.06);
  #else
    // Break up flat surfaces: speckle in object space, roughness in the normal.
    float grain = noise(vLocal.xz * 9.0 + vLocal.y * 7.0) + 0.5 * noise(vLocal.xy * 23.0 + vLocal.z * 17.0);
    N = normalize(N + (vec3(grain, noise(vLocal.yz * 11.0), noise(vLocal.zx * 13.0)) - vec3(0.75, 0.5, 0.5)) * uRough);
    albedo *= 1.0 + (grain - 0.75) * uRough * 0.8;
  #endif

  vec3 col = albedo * light(N, vWorld, 0.25 + uTranslucent * 0.5);
  // Thin tissue lights up when the sun is behind it.
  float back = pow(max(dot(-V, uSunDir), 0.0), 2.0) * 0.8 + max(dot(-N, uSunDir), 0.0) * 0.5;
  col += albedo * uSun * back * uTranslucent * 0.55 * (0.5 + caustics(vWorld));
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += waterColor(reflect(-V, N)) * rim * 0.35;
  col += vTint * uGlow;
  gl_FragColor = vec4(haze(col, vWorld), 1.0);
}
`;

export interface SceneryStyle {
  sway?: number;
  swaySpeed?: number;
  translucent?: number;
  glow?: number;
  rough?: number;
  sand?: boolean;
  doubleSided?: boolean;
}

/** Material for everything that isn't a swimmer: ground, rock, coral, plants, crabs, food. */
export function sceneryMaterial(name: string, water: Underwater, s: SceneryStyle = {}): ShaderMaterial {
  const m = water.material(name, {
    vertex: VERTEX, fragment: FRAGMENT,
    attributes: ['position', 'normal', 'color', 'tint'],
    uniforms: ['uSway', 'uSwaySpeed', 'uTranslucent', 'uGlow', 'uRough'],
    defines: s.sand ? ['#define SAND'] : []
  });
  m.setFloat('uSway', s.sway ?? 0);
  m.setFloat('uSwaySpeed', s.swaySpeed ?? 1);
  m.setFloat('uTranslucent', s.translucent ?? 0);
  m.setFloat('uGlow', s.glow ?? 0);
  m.setFloat('uRough', s.rough ?? 0);
  m.backFaceCulling = !(s.doubleSided ?? true);
  return m;
}

export interface Placement {
  x: number; y: number; z: number;
  scale: number;
  stretch?: number;
  yaw: number;
  tilt?: number;
  tint: [number, number, number];
  phase?: number;
}

/** Draws one mesh at many fixed places in a single call. */
export function scatter(mesh: Mesh, places: Placement[]) {
  if (places.length === 0) { mesh.setEnabled(false); return; }
  const matrices = new Float32Array(places.length * 16);
  const tints = new Float32Array(places.length * 4);
  const m = new Matrix();
  places.forEach((p, i) => {
    Matrix.ComposeToRef(
      new Vector3(p.scale, p.scale * (p.stretch ?? 1), p.scale),
      Quaternion.RotationYawPitchRoll(p.yaw, p.tilt ?? 0, 0),
      new Vector3(p.x, p.y, p.z), m
    );
    m.copyToArray(matrices, i * 16);
    tints.set([...p.tint, p.phase ?? 0], i * 4);
  });
  mesh.thinInstanceSetBuffer('matrix', matrices, 16, true);
  mesh.thinInstanceSetBuffer('tint', tints, 4, true);
}
