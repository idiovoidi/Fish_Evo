import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { fbm, lerp, smoothstep } from '../sim/math.ts';
import { terrainHeight } from '../sim/terrain.ts';
import type { Occluder } from './reef.ts';
import { sceneryMaterial, scatter } from './scenery.ts';
import type { Underwater } from './underwater.ts';

const EXTENT = 190;
const N = 240;

/** Grid lines bunch up towards the middle, where the camera is. */
const spread = (t: number) => { const s = t * 2 - 1; return EXTENT * (0.42 * s + 0.58 * s * s * s); };

export function buildSeabed(scene: Scene, water: Underwater, occluders: Occluder[]) {
  const side = N + 1;
  const positions = new Float32Array(side * side * 3);
  const colors = new Float32Array(side * side * 4);
  const normals = new Float32Array(side * side * 3);
  const indices: number[] = [];
  const shade = contactShade(occluders);

  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const x = spread(i / N), z = spread(j / N), y = terrainHeight(x, z);
      const v = j * side + i, e = 0.4;
      positions.set([x, y, z], v * 3);
      const gx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
      const gz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
      const l = Math.hypot(gx, 1, gz);
      normals.set([-gx / l, 1 / l, -gz / l], v * 3);

      const stone = smoothstep(0.55, 1.2, Math.hypot(gx, gz));
      const patch = fbm(x * 0.09, z * 0.09, 3, 21);
      const k = lerp(0.8, 1.12, patch) * (1 - shade(x, z));
      colors.set([lerp(0.47, 0.19, stone) * k, lerp(0.38, 0.175, stone) * k, lerp(0.25, 0.15, stone) * k, 0], v * 4);
      if (i < N && j < N) indices.push(v, v + 1, v + side, v + 1, v + side + 1, v + side);
    }
  }

  const mesh = new Mesh('seabed', scene);
  Object.assign(new VertexData(), { positions, normals, colors, indices }).applyToMesh(mesh);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.material = sceneryMaterial('sand', water, { sand: true });
  scatter(mesh, [{ x: 0, y: 0, z: 0, scale: 1, yaw: 0, tint: [1, 1, 1] }]);
}

/** Cheap ambient occlusion: darkens sand near the foot of anything standing on it. */
function contactShade(occluders: Occluder[]) {
  const CELL = 6;
  const cells = new Map<string, Occluder[]>();
  for (const o of occluders) {
    const reach = Math.ceil(o.radius / CELL);
    const cx = Math.floor(o.x / CELL), cz = Math.floor(o.z / CELL);
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        const key = `${cx + i},${cz + j}`;
        const list = cells.get(key);
        if (list) list.push(o); else cells.set(key, [o]);
      }
    }
  }
  return (x: number, z: number) => {
    let open = 1;
    for (const o of cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const d = Math.hypot(o.x - x, o.z - z) / o.radius;
      if (d < 1) open *= 1 - o.strength * (1 - d) ** 1.5;
    }
    return Math.min(0.75, 1 - open);
  };
}
