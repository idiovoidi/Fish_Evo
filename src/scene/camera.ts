import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { clamp, type Vec3 } from '../sim/math.ts';
import { SURFACE, terrainHeight } from '../sim/terrain.ts';

const HOME = { target: new Vector3(-5, 9, 4), alpha: -1.1, beta: 1.46, radius: 25 };
const IDLE_SPEED = 0.022;
const IDLE_AFTER = 5;

export interface Projected { x: number; y: number; distance: number; /** Pixels per world unit there. */ scale: number }

/** Orbit camera that stays in the water, drifts when left alone, and can follow a creature. */
export class CameraRig {
  readonly camera: ArcRotateCamera;
  drift = true;
  private following: (() => Vec3 | null) | null = null;
  private wantedRadius: number | null = null;
  private idle = 100;
  private readonly scene: Scene;

  constructor(scene: Scene, canvas: HTMLCanvasElement) {
    this.scene = scene;
    const cam = new ArcRotateCamera('camera', HOME.alpha, HOME.beta, HOME.radius, HOME.target.clone(), scene);
    cam.lowerRadiusLimit = 3;
    cam.upperRadiusLimit = 85;
    cam.lowerBetaLimit = 0.3;
    cam.upperBetaLimit = 2.5;
    cam.minZ = 0.2;
    cam.maxZ = 900;
    cam.fov = 0.85;
    cam.wheelDeltaPercentage = 0.01;
    cam.pinchDeltaPercentage = 0.01;
    cam.panningSensibility = 70;
    cam.angularSensibilityX = cam.angularSensibilityY = 1100;
    cam.inertia = 0.88;
    cam.attachControl(canvas, true);
    this.camera = cam;

    const touched = () => { this.idle = 0; };
    canvas.addEventListener('pointerdown', touched);
    canvas.addEventListener('wheel', () => { touched(); this.wantedRadius = null; }, { passive: true });
  }

  follow(target: (() => Vec3 | null) | null, radius?: number) {
    this.following = target;
    if (target && radius) this.wantedRadius = Math.min(this.camera.radius, radius);
  }

  /** Back to the opening view. */
  home() {
    this.following = null;
    this.wantedRadius = HOME.radius;
    this.camera.target.copyFrom(HOME.target);
    this.camera.beta = HOME.beta;
  }

  update(dt: number) {
    const cam = this.camera;
    this.idle += dt;
    const moving = Math.abs(cam.inertialAlphaOffset) + Math.abs(cam.inertialBetaOffset) > 1e-4;
    if (moving) this.idle = 0;
    if (this.drift && this.idle > IDLE_AFTER) cam.alpha += IDLE_SPEED * dt * clamp((this.idle - IDLE_AFTER) / 3, 0, 1);

    const goal = this.following?.();
    if (goal) {
      const k = 1 - Math.exp(-dt * 4);
      cam.target.x += (goal.x - cam.target.x) * k;
      cam.target.y += (goal.y - cam.target.y) * k;
      cam.target.z += (goal.z - cam.target.z) * k;
    }
    if (this.wantedRadius !== null) {
      cam.radius += (this.wantedRadius - cam.radius) * (1 - Math.exp(-dt * 3));
      if (Math.abs(cam.radius - this.wantedRadius) < 0.05) this.wantedRadius = null;
    }
    this.stayInWater();
  }

  private stayInWater() {
    const cam = this.camera, t = cam.target;
    const r = Math.hypot(t.x, t.z);
    if (r > 50) { t.x *= 50 / r; t.z *= 50 / r; }
    t.y = clamp(t.y, terrainHeight(t.x, t.z) + 0.6, SURFACE - 1.5);

    const highest = (SURFACE - 1 - t.y) / cam.radius;
    if (highest < 1) cam.beta = Math.max(cam.beta, Math.acos(clamp(highest, -1, 1)));
    const eyeX = t.x + cam.radius * Math.cos(cam.alpha) * Math.sin(cam.beta);
    const eyeZ = t.z + cam.radius * Math.sin(cam.alpha) * Math.sin(cam.beta);
    const lowest = (terrainHeight(eyeX, eyeZ) + 1.1 - t.y) / cam.radius;
    if (lowest > -1 && lowest < 1) cam.beta = Math.min(cam.beta, Math.acos(lowest));
  }

  /** World position to CSS pixels, or null if behind the camera. */
  project(p: Vec3): Projected | null {
    const engine = this.scene.getEngine();
    const canvas = engine.getRenderingCanvas()!;
    const eye = this.camera.globalPosition;
    const distance = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
    const v = Vector3.TransformCoordinates(new Vector3(p.x, p.y, p.z), this.scene.getTransformMatrix());
    const f = Vector3.TransformCoordinates(new Vector3(p.x, p.y, p.z), this.camera.getViewMatrix());
    if (f.z <= 0) return null;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * h, distance, scale: h / 2 / Math.tan(this.camera.fov / 2) / Math.max(f.z, 0.1) };
  }

  /** The point `distance` along the view ray through a CSS pixel, kept inside the water. */
  pointAt(px: number, py: number, distance = this.camera.radius): Vec3 {
    const canvas = this.scene.getEngine().getRenderingCanvas()!;
    const inverse = Matrix.Invert(this.scene.getTransformMatrix());
    const far = Vector3.TransformCoordinates(
      new Vector3((px / canvas.clientWidth) * 2 - 1, 1 - (py / canvas.clientHeight) * 2, 0.9), inverse);
    const eye = this.camera.globalPosition;
    const dir = far.subtract(eye).normalize();
    let p = eye;
    // March so a click on the seabed lands on it instead of underneath.
    for (let d = 1; d <= distance; d += 0.5) {
      const next = eye.add(dir.scale(d));
      if (next.y < terrainHeight(next.x, next.z) + 0.8 || next.y > SURFACE - 1) break;
      p = next;
    }
    return { x: p.x, y: p.y, z: p.z };
  }
}
