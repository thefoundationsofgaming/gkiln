/**
 * One shared deterministic Play pass for editor and standalone player.
 * Input sampling and rendering stay outside the simulation. Call once with
 * dt zero for worldStart, then at the shared clock's fixed 1/60 second step.
 */
import { update } from './systems/movement.js';
import { collectTouches } from './systems/collision.js';
import { runRules } from './systems/rules.js';
import { updateAnimations } from './animation.js';
import { consumeTaps } from './key-state.js';

/** Advance the exact ordered passes, returning the next keyboard snapshot.
 * @param {object} world Disposable runtime tree, never the authored tree.
 * @param {number} dt Simulation seconds.
 * @param {object} frame First-frame flag, keys, sound sink and camera adapter.
 * @returns {object} Keyboard state with one-step taps consumed.
 */
export function stepPlay(world, dt, { first, keys, schedule, camera }) {
  update(world, dt);
  const pairs = collectTouches(world, dt);
  runRules(world, pairs, first, keys, dt, schedule);
  const next = consumeTaps(keys);
  updateAnimations(world, dt);
  camera(world, dt);
  return next;
}
