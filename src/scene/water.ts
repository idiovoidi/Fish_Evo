import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { TAU } from '../sim/math.ts';
import { Rng } from '../sim/rng.ts';
import { SURFACE, terrainHeight } from '../sim/terrain.ts';
import { Shape } from './geometry.ts';
import { UNDERWATER_GLSL, type Underwater } from './underwater.ts';

/** Backdrop, the surface seen from below, sun rays, drifting motes and bubbles. */
export class WaterBody {
  private readonly extras: Mesh[] = [];

  constructor(scene: Scene, water: Underwater) {
    this.backdrop(scene, water);
    this.surface(scene, water);
    this.extras.push(this.rays(scene, water), this.motes(scene, water), this.bubbles(scene, water));
  }

  setEffects(on: boolean) {
    for (const m of this.extras) m.setEnabled(on);
  }

  private backdrop(scene: Scene, water: Underwater) {
    const mesh = new Shape().blob([0, 0, 0], [420, 420, 420], () => [1, 1, 1, 1], 24, 16).build('backdrop', scene);
    mesh.infiniteDistance = true;
    const m = water.material('backdrop', {
      attributes: ['position'],
      vertex: `
        precision highp float;
        attribute vec3 position; uniform mat4 world; uniform mat4 viewProjection; varying vec3 vWorld;
        void main() { vec4 p = world * vec4(position, 1.0); vWorld = p.xyz; gl_Position = viewProjection * p; }`,
      fragment: `
        precision highp float; varying vec3 vWorld;
        ${UNDERWATER_GLSL}
        void main() { gl_FragColor = vec4(waterColor(normalize(vWorld - uEye)), 1.0); }`
    });
    m.backFaceCulling = false;
    m.disableDepthWrite = true;
    mesh.material = m;
    mesh.renderingGroupId = 0;
    mesh.alphaIndex = -1;
  }

  /** Looking up: bright sky inside Snell's window, mirrored water outside it. */
  private surface(scene: Scene, water: Underwater) {
    const mesh = new Shape().surface(1, 1, (u, v) => [(u - 0.5) * 900, SURFACE, (v - 0.5) * 900], () => [1, 1, 1, 1]).build('surface', scene);
    const m = water.material('surface', {
      attributes: ['position'],
      vertex: `
        precision highp float;
        attribute vec3 position; uniform mat4 world; uniform mat4 viewProjection; varying vec3 vWorld;
        void main() { vec4 p = world * vec4(position, 1.0); vWorld = p.xyz; gl_Position = viewProjection * p; }`,
      fragment: `
        precision highp float; varying vec3 vWorld;
        ${UNDERWATER_GLSL}
        vec2 slope(vec2 p) {
          float t = uTime;
          return vec2(
            cos(p.x * 0.42 + p.y * 0.21 + t * 0.9) * 0.42 + cos(p.x * 1.1 - p.y * 0.8 + t * 1.5) * 0.5 + cos(p.x * 2.7 + p.y * 1.9 - t * 2.1) * 0.4,
            cos(p.y * 0.5 - p.x * 0.17 + t * 0.8) * 0.42 + cos(p.y * 1.3 + p.x * 0.6 - t * 1.4) * 0.5 + cos(p.y * 2.5 - p.x * 2.2 + t * 1.9) * 0.4);
        }
        void main() {
          vec3 dir = normalize(vWorld - uEye);
          float calm = exp(-length(vWorld - uEye) * 0.012);
          vec2 s = slope(vWorld.xz) * 0.16 * (0.35 + 0.65 * calm);
          vec3 N = normalize(vec3(s.x, 1.0, s.y));
          float up = dot(dir, N);
          float window = smoothstep(0.5, 0.78, up);
          vec3 below = waterColor(reflect(dir, -N));
          vec3 sky = uUp * 1.5 + uSun * 0.16;
          float sun = pow(max(dot(normalize(dir + vec3(s.x, 0.0, s.y) * 0.9), uSunDir), 0.0), 90.0);
          vec3 col = mix(below * 0.9, sky, window) + uSun * sun * 1.6;
          col += uUp * texture2D(uCaustics, vWorld.xz * 0.035 + s * 0.5).r * 0.3;
          gl_FragColor = vec4(haze(col, vWorld), 1.0);
        }`
    });
    m.backFaceCulling = false;
    mesh.material = m;
  }

  /** Long quads lined up with the sun that always turn their face to the camera. */
  private rays(scene: Scene, water: Underwater): Mesh {
    const rng = new Rng(12);
    const mesh = quads('rays', scene, 34, () => {
      const a = rng.next() * TAU, r = Math.sqrt(rng.next()) * 58;
      return [Math.cos(a) * r, rng.range(1.2, 5), Math.sin(a) * r, rng.next()];
    });
    mesh.material = water.material('rays', {
      attributes: ['position', 'uv', 'color'], additive: true,
      vertex: `
        precision highp float;
        attribute vec3 position; attribute vec2 uv; attribute vec4 color;
        uniform mat4 viewProjection; uniform float uTime; uniform vec3 uEye; uniform vec3 uSunDir;
        varying vec2 vUv; varying vec3 vWorld; varying float vSeed;
        void main() {
          vec3 top = vec3(color.x, ${SURFACE.toFixed(1)}, color.z);
          top.xz += sin(uTime * 0.07 + color.a * 40.0) * 5.0;
          float along = uv.y * 44.0;
          vec3 p = top - uSunDir * along;
          vec3 side = normalize(cross(uSunDir, uEye - p));
          p += side * (uv.x - 0.5) * color.y * (1.0 + uv.y * 1.4);
          vUv = uv; vWorld = p; vSeed = color.a;
          gl_Position = viewProjection * vec4(p, 1.0);
        }`,
      fragment: `
        precision highp float; varying vec2 vUv; varying vec3 vWorld; varying float vSeed;
        ${UNDERWATER_GLSL}
        void main() {
          float across = sin(vUv.x * 3.14159);
          float streak = 0.55 + 0.45 * sin(vUv.x * 19.0 + vSeed * 60.0 + uTime * 0.3);
          float fade = pow(1.0 - vUv.y, 1.3) * smoothstep(0.0, 0.05, vUv.y);
          float breathe = 0.5 + 0.5 * sin(uTime * 0.31 + vSeed * 50.0);
          float d = length(vWorld - uEye);
          float a = across * across * streak * fade * breathe * smoothstep(2.0, 14.0, d) * exp(-d * 0.022);
          gl_FragColor = vec4(uSun * vec3(0.35, 0.75, 0.8) * a * 0.085, 1.0);
        }`
    });
    return mesh;
  }

  /** Plankton. Lives in a box that wraps around the camera, so it is never used up. */
  private motes(scene: Scene, water: Underwater): Mesh {
    const rng = new Rng(5);
    const mesh = quads('motes', scene, 1100, () => [rng.next() * 60, rng.next() * 60, rng.next() * 60, rng.next()]);
    mesh.material = water.material('motes', {
      attributes: ['position', 'uv', 'color'], additive: true,
      vertex: `
        precision highp float;
        attribute vec3 position; attribute vec2 uv; attribute vec4 color;
        uniform mat4 view; uniform mat4 viewProjection; uniform float uTime; uniform vec3 uEye;
        varying vec2 vUv; varying float vFade; varying float vSeed;
        void main() {
          vec3 drift = vec3(uTime * 0.25, -uTime * 0.12, uTime * 0.1) + 0.7 * sin(uTime * 0.2 + color.a * vec3(40.0, 70.0, 90.0));
          vec3 p = mod(color.xyz + drift - uEye + 30.0, 60.0) - 30.0;
          float d = length(p);
          vFade = smoothstep(30.0, 12.0, d) * smoothstep(1.0, 4.0, d) * step(p.y + uEye.y, ${(SURFACE - 0.5).toFixed(1)});
          vec3 right = vec3(view[0][0], view[1][0], view[2][0]), up = vec3(view[0][1], view[1][1], view[2][1]);
          float size = mix(0.025, 0.075, color.a * color.a);
          p += uEye + (right * (uv.x - 0.5) + up * (uv.y - 0.5)) * size * 2.0;
          vUv = uv; vSeed = color.a;
          gl_Position = viewProjection * vec4(p, 1.0);
        }`,
      fragment: `
        precision highp float; varying vec2 vUv; varying float vFade; varying float vSeed;
        ${UNDERWATER_GLSL}
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float dot_ = smoothstep(1.0, 0.0, r);
          // After dark a few of them flash blue-green.
          float spark = pow(max(sin(uTime * 0.9 + vSeed * 300.0), 0.0), 18.0) * step(0.7, fract(vSeed * 17.0)) * (1.0 - uDaylight);
          vec3 c = (uSun * 0.1 + uAmbient * 0.25) + vec3(0.1, 1.1, 0.95) * spark * 1.6;
          gl_FragColor = vec4(c * dot_ * dot_ * vFade, 1.0);
        }`
    });
    return mesh;
  }

  /** Columns of bubbles from a few vents in the seabed. */
  private bubbles(scene: Scene, water: Underwater): Mesh {
    const rng = new Rng(404);
    const vents = [[-11, 9], [14, -12], [-24, -18], [25, 20]].map(([x, z]) => ({ x, z, y: terrainHeight(x, z) }));
    const mesh = quads('bubbles', scene, 130, (i) => { const v = vents[i % vents.length]; return [v.x, v.y, v.z, rng.next()]; });
    mesh.material = water.material('bubbles', {
      attributes: ['position', 'uv', 'color'], additive: true,
      vertex: `
        precision highp float;
        attribute vec3 position; attribute vec2 uv; attribute vec4 color;
        uniform mat4 view; uniform mat4 viewProjection; uniform float uTime; uniform vec3 uEye;
        varying vec2 vUv; varying float vFade;
        void main() {
          float seed = color.a;
          float height = ${SURFACE.toFixed(1)} - color.y;
          float rise = fract(seed * 7.13 + uTime * (0.09 + 0.04 * fract(seed * 31.0)));
          vec3 p = vec3(color.x, color.y + rise * height, color.z);
          float wander = 0.15 + rise * 1.5;
          p.x += sin(rise * 26.0 + seed * 90.0) * 0.16 + (fract(seed * 53.0) - 0.5) * wander;
          p.z += cos(rise * 21.0 + seed * 70.0) * 0.16 + (fract(seed * 97.0) - 0.5) * wander;
          float size = mix(0.05, 0.2, fract(seed * 11.0)) * (0.6 + rise * 0.7);
          vec3 right = vec3(view[0][0], view[1][0], view[2][0]), up = vec3(view[0][1], view[1][1], view[2][1]);
          p += (right * (uv.x - 0.5) + up * (uv.y - 0.5)) * size;
          vFade = smoothstep(0.0, 0.04, rise) * smoothstep(1.0, 0.94, rise) * exp(-length(p - uEye) * 0.022);
          vUv = uv;
          gl_Position = viewProjection * vec4(p, 1.0);
        }`,
      fragment: `
        precision highp float; varying vec2 vUv; varying float vFade;
        ${UNDERWATER_GLSL}
        void main() {
          vec2 q = vUv * 2.0 - 1.0;
          float r = length(q);
          float rim = smoothstep(0.55, 0.9, r) * smoothstep(1.0, 0.92, r);
          float glint = smoothstep(0.3, 0.0, length(q - vec2(-0.35, 0.4)));
          gl_FragColor = vec4((uUp * 0.9 + uSun * 0.12) * (rim * 0.7 + glint + 0.05 * step(r, 1.0)) * vFade, 1.0);
        }`
    });
    return mesh;
  }
}

/** Unplaced quads: `data(i)` goes to all four corners and the vertex shader does the rest. */
function quads(name: string, scene: Scene, count: number, data: (i: number) => number[]): Mesh {
  const positions = new Float32Array(count * 12), uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let i = 0; i < count; i++) {
    const d = data(i);
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { uvs.push(u, v); colors.push(...d); }
    const b = i * 4;
    indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const mesh = new Mesh(name, scene);
  Object.assign(new VertexData(), { positions, uvs, colors, indices }).applyToMesh(mesh);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  return mesh;
}
