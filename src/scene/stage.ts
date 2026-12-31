import { Engine } from '@babylonjs/core/Engines/engine';
import { Color4 } from '@babylonjs/core/Maths/math';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import { Scene } from '@babylonjs/core/scene';
import type { World } from '../sim/world.ts';
import { Atmosphere } from './atmosphere.ts';
import { CameraRig } from './camera.ts';
import { Creatures } from './creatures.ts';
import { plantFlora } from './flora.ts';
import { buildReef, type Occluder } from './reef.ts';
import { buildSeabed } from './seabed.ts';
import { Underwater } from './underwater.ts';
import { WaterBody } from './water.ts';

const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Everything on the canvas. Reads the world each frame and never changes it. */
export class Stage {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly rig: CameraRig;
  readonly creatures: Creatures;
  effects = true;
  private readonly atmosphere = new Atmosphere();
  private readonly underwater: Underwater;
  private readonly water: WaterBody;
  private readonly pipeline: DefaultRenderingPipeline;
  private readonly resolution = { scale: 1, slow: 0, best: 1 };

  static async create(canvas: HTMLCanvasElement, progress: (label: string, done: number) => void): Promise<Stage> {
    progress('Filling the sea', 0.1);
    await breathe();
    const engine = new Engine(canvas, false, { preserveDrawingBuffer: true, stencil: false, powerPreference: 'high-performance' });
    const scene = new Scene(engine);
    const occluders: Occluder[] = [];
    const atmosphere = new Atmosphere();
    const underwater = new Underwater(scene, atmosphere);
    progress('Growing coral', 0.3);
    await breathe();
    buildReef(scene, underwater, occluders);
    progress('Planting kelp', 0.6);
    await breathe();
    plantFlora(scene, underwater, occluders);
    progress('Settling the sand', 0.8);
    await breathe();
    buildSeabed(scene, underwater, occluders);
    return new Stage(canvas, engine, scene, atmosphere, underwater);
  }

  private constructor(canvas: HTMLCanvasElement, engine: Engine, scene: Scene, atmosphere: Atmosphere, underwater: Underwater) {
    this.engine = engine;
    this.scene = scene;
    this.atmosphere = atmosphere;
    this.underwater = underwater;
    scene.autoClear = true;
    scene.clearColor = new Color4(0, 0.05, 0.1, 1);
    scene.skipPointerMovePicking = true;
    this.water = new WaterBody(scene, underwater);
    this.creatures = new Creatures(scene, underwater);
    this.rig = new CameraRig(scene, canvas);
    this.pipeline = this.post();

    this.resolution.best = 1 / Math.min(window.devicePixelRatio || 1, 1.75);
    this.resolution.scale = this.resolution.best;
    engine.setHardwareScalingLevel(this.resolution.scale);
    window.addEventListener('resize', () => engine.resize());
  }

  private post(): DefaultRenderingPipeline {
    const p = new DefaultRenderingPipeline('post', true, this.scene, [this.rig.camera]);
    p.samples = 4;
    p.bloomEnabled = true;
    p.bloomThreshold = 0.7;
    p.bloomWeight = 0.35;
    p.bloomKernel = 72;
    p.bloomScale = 0.5;
    p.imageProcessingEnabled = true;
    const ip = p.imageProcessing;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.25;
    ip.contrast = 1.12;
    ip.vignetteEnabled = true;
    ip.vignetteWeight = 1.6;
    ip.vignetteColor = new Color4(0, 0.01, 0.03, 0);
    return p;
  }

  setEffects(on: boolean) {
    this.effects = on;
    this.pipeline.bloomEnabled = on;
    this.pipeline.samples = on ? 4 : 1;
    this.water.setEffects(on);
  }

  /** `dt` is real seconds, `simDt` simulated seconds since the last frame. */
  render(world: World, ahead: number, dt: number, simDt: number) {
    this.adaptResolution(dt);
    this.atmosphere.update(world.hour, world.daylight);
    this.rig.update(dt);
    this.creatures.draw(world, ahead, simDt);
    this.scene.activeCamera = this.rig.camera;
    this.rig.camera.computeWorldMatrix();
    this.underwater.update(dt);
    this.scene.render();
  }

  /** Renders fewer pixels if the machine can't hold a steady frame rate. */
  private adaptResolution(dt: number) {
    const r = this.resolution;
    if (dt > 0.2 || document.hidden) return;
    r.slow = dt > 1 / 40 ? r.slow + dt : Math.max(0, r.slow - dt * 2);
    if (r.slow > 2.5 && r.scale < 2) {
      r.slow = 0;
      r.scale = Math.min(2, r.scale * 1.3);
      this.engine.setHardwareScalingLevel(r.scale);
    }
  }
}
