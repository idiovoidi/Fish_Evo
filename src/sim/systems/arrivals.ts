import { FISH, RESCUE } from '../config.ts';
import type { World } from '../world.ts';

/** The reef is not sealed: when a species dies out, newcomers eventually find it. */
export function arrivalSystem(world: World, dt: number) {
  if (!world.conditions.arrivals) {
    world.fishAbsent = world.sharksAbsent = 0;
    return;
  }
  const alive = world.livingFish;
  world.fishAbsent = alive < RESCUE.minFish ? world.fishAbsent + dt : 0;
  if (world.fishAbsent > RESCUE.fishDelay) {
    world.fishAbsent = 0;
    world.addSchool(FISH.founders.perSchool * 2);
    world.emit({ type: 'fish-arrive', x: 0, y: 0, z: 0 });
  }

  const wanted = world.livingSharks === 0 && alive >= RESCUE.preyForShark;
  world.sharksAbsent = wanted ? world.sharksAbsent + dt : 0;
  if (world.sharksAbsent > RESCUE.sharkDelay) {
    world.sharksAbsent = 0;
    world.addShark();
    world.emit({ type: 'shark-arrive', x: 0, y: 0, z: 0 });
  }
}
