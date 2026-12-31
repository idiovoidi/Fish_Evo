import type { Scene } from '@babylonjs/core/scene';
import { CRAB, FOOD, SHARK } from '../sim/config.ts';
import { fishTraits, sharkTraits, type Body } from '../sim/entities.ts';
import { bodyColor, normalised } from '../sim/genome.ts';
import { clamp, lerp } from '../sim/math.ts';
import { speedOf } from '../sim/steering.ts';
import type { World, WorldEvent } from '../sim/world.ts';
import { crabShape, pelletShape } from './models/small.ts';
import { fishShape } from './models/fish.ts';
import { sharkShape } from './models/shark.ts';
import { sceneryMaterial } from './scenery.ts';
import { Batch, swimmerMaterial } from './swimmer.ts';
import type { Underwater } from './underwater.ts';

const MAX_FISH = 420;
/** Model lengths, for picking and framing. */
export const FISH_LENGTH = 1.05;
export const FISH_SCALE = 0.78;
export const SHARK_SCALE = 0.95;

/** Smoothed visual state. The simulation neither knows nor cares about it. */
interface Pose {
  yaw: number; pitch: number; roll: number;
  bend: number; phase: number; flash: number;
  seen: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Creatures {
  private readonly fish: Batch;
  private readonly sharks: Batch;
  private readonly crabs: Batch;
  private readonly pellets: Batch;
  private poses = new Map<number, Pose>();
  private frame = 0;

  constructor(scene: Scene, water: Underwater) {
    const fish = fishShape().build('fish', scene);
    fish.material = swimmerMaterial('fish', water, { stroke: 0.16, wave: 3 });
    const shark = sharkShape().build('shark', scene);
    shark.material = swimmerMaterial('shark', water, { stroke: 0.2, wave: 1.7, shark: true });
    const crab = crabShape().build('crab', scene);
    crab.material = sceneryMaterial('crab', water, { rough: 0.2 });
    const pellet = pelletShape().build('pellet', scene);
    pellet.material = sceneryMaterial('pellet', water, { glow: 0.55 });

    this.fish = new Batch(fish, MAX_FISH, ['skin', 'motion', 'build']);
    this.sharks = new Batch(shark, SHARK.maxCount * 2, ['skin', 'motion', 'build']);
    this.crabs = new Batch(crab, CRAB.count, ['tint']);
    this.pellets = new Batch(pellet, FOOD.maxCount + 200, ['tint']);
  }

  /** Forget smoothing when the world is replaced. */
  reset() {
    this.poses.clear();
  }

  onEvent(e: WorldEvent) {
    if (e.type !== 'eat' || e.id === undefined) return;
    const pose = this.poses.get(e.id);
    if (pose) pose.flash = 1;
  }

  /**
   * `ahead` is how far (seconds) the frame is past the last simulation step;
   * bodies are carried forward along their velocity so motion stays smooth.
   * `dt` is simulated time since the last frame.
   */
  draw(world: World, ahead: number, dt: number) {
    this.frame++;

    this.fish.begin();
    for (const f of world.fish) {
      if (!Number.isFinite(f.deadFor)) continue;
      const g = f.genome;
      const dead = f.deadFor >= 0;
      const speed = speedOf(f);
      const scale = fishTraits.scale(f);
      const pose = this.pose(f, dt, dead ? 0 : 7);
      pose.phase += dt * (2.5 + (speed / Math.sqrt(scale)) * 2.6) * (dead ? 0 : 1);
      if (dead) pose.roll += (Math.PI * 0.94 - pose.roll) * Math.min(1, dt * 1.6);
      const gulp = 1 + 0.16 * Math.sin(pose.flash * Math.PI);
      const fade = dead ? clamp((9 - f.deadFor) / 2, 0.02, 1) : 1;
      const [r, gr, b] = bodyColor(g);
      this.fish.add(
        f.x + f.vx * ahead, f.y + f.vy * ahead, f.z + f.vz * ahead,
        pose.yaw, pose.pitch, pose.roll, scale * FISH_SCALE * gulp * fade,
        r * r, gr * gr, b * b, dead ? clamp(1 - f.deadFor / 2, 0, 1) : lerp(0.45, 1, clamp(fishTraits.energyFraction(f) * 3, 0, 1)),
        pose.phase, dead ? 0.1 : lerp(0.55, 1.25, clamp(speed / g.speed, 0, 1)), pose.bend, pose.flash * 0.6,
        lerp(-1, 1, normalised('speed', g.speed)), normalised('sense', g.sense), g.vividness, g.pattern
      );
    }
    this.fish.end();

    this.sharks.begin();
    for (const s of world.sharks) {
      const dead = s.deadFor >= 0;
      const speed = speedOf(s);
      const pose = this.pose(s, dt, dead ? 0 : 4.5);
      pose.phase += dt * (1.2 + speed * 0.75) * (dead ? 0 : 1);
      if (dead) pose.roll += (Math.PI * 0.9 - pose.roll) * Math.min(1, dt * 0.8);
      const fade = dead ? clamp((SHARK_DEATH_SECONDS - s.deadFor) / 3, 0.02, 1) : 1;
      const tone = normalised('speed', s.speed);
      this.sharks.add(
        s.x + s.vx * ahead, s.y + s.vy * ahead, s.z + s.vz * ahead,
        pose.yaw, pose.pitch, pose.roll, sharkTraits.scale(s) * SHARK_SCALE * fade,
        lerp(0.085, 0.05, tone), lerp(0.105, 0.08, tone), lerp(0.12, 0.125, tone), dead ? 0.2 : 1,
        pose.phase, dead ? 0.1 : lerp(0.6, 1.3, clamp(speed / s.speed, 0, 1)), pose.bend, 0,
        lerp(-0.4, 0.4, tone), 0, 0, 0
      );
    }
    this.sharks.end();

    this.crabs.begin();
    for (const c of world.crabs) {
      const pose = this.poses.get(c.id) ?? this.newPose(c);
      pose.seen = this.frame;
      const speed = Math.hypot(c.vx, c.vz);
      pose.phase += dt * speed * 9;
      // Crabs walk sideways.
      if (speed > 0.1) pose.yaw += wrap(Math.atan2(c.vx, c.vz) + Math.PI / 2 - pose.yaw) * Math.min(1, dt * 3);
      this.crabs.add(
        c.x + c.vx * ahead, c.y + Math.abs(Math.sin(pose.phase)) * 0.05, c.z + c.vz * ahead,
        pose.yaw, 0, Math.sin(pose.phase) * 0.05, c.scale * 0.75,
        0.62, 0.13, 0.06, 0
      );
    }
    this.crabs.end();

    this.pellets.begin();
    for (const p of world.pellets) {
      const fade = p.settled > 0 ? clamp((FOOD.settledLife - p.settled) / 5, 0.05, 1) : 1;
      this.pellets.add(p.x, p.settled > 0 ? p.y : p.y + p.vy * ahead, p.z, p.id, p.id * 0.7 + world.time * 0.4, 0, fade, 0.85, 0.6, 0.24, 0);
    }
    this.pellets.end();

    if (this.frame % 300 === 0) {
      for (const [id, pose] of this.poses) if (pose.seen < this.frame - 5) this.poses.delete(id);
    }
  }

  private newPose(b: Body): Pose {
    const pose = { yaw: Math.atan2(b.vx, b.vz), pitch: 0, roll: 0, bend: 0, phase: b.id * 1.7, flash: 0, seen: 0 };
    this.poses.set(b.id, pose);
    return pose;
  }

  /** Eases the heading towards the direction of travel, banking and bending into turns. */
  private pose(b: Body, dt: number, agility: number): Pose {
    const p = this.poses.get(b.id) ?? this.newPose(b);
    p.seen = this.frame;
    p.flash = Math.max(0, p.flash - dt * 2.5);
    const flat = Math.hypot(b.vx, b.vz);
    if (dt === 0) return p;
    const k = 1 - Math.exp(-dt * agility);
    if (agility && flat > 0.05) {
      const turn = wrap(Math.atan2(b.vx, b.vz) - p.yaw);
      p.yaw += turn * k;
      p.bend += (clamp(turn * 0.9, -0.6, 0.6) - p.bend) * k;
      p.roll += (clamp(-turn * 0.7, -0.5, 0.5) - p.roll) * k;
    }
    p.pitch += (-Math.atan2(b.vy, flat + 0.5) * 0.75 * (agility ? 1 : 0) - p.pitch) * (agility ? k : Math.min(1, dt));
    return p;
  }
}

const SHARK_DEATH_SECONDS = 14;
