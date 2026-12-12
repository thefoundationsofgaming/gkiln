/**
 * Schema 17 admission at the codec boundary only. Never imported by runtime.
 * Frozen XY validation must precede the one-time authored basis transport.
 * Keeping these pure copiers separate prevents new runtime XYZ requirements
 * from rejecting valid old saves. No live-state compatibility path exists.
 */
import { copySleep } from './sleep.js';
import { copyActionTarget } from './systems/action-targets.js';

export const MOVE_EASINGS = Object.freeze(['linear', 'ease-in', 'ease-out', 'smooth']);
const actionAxes = Object.freeze({ moveBy: ['dx', 'dy'], moveTo: ['x', 'y'],
  rotateBy: ['degrees'], rotateTo: ['degrees'], scaleTo: ['x', 'y'], scaleBy: ['x', 'y'] });

/** Frozen schema 17 copyBehavior validation; inputs are detached, never advanced. */
export function copyBehavior(data) {
  const { kind, vx, vy, vz, speed, turn, target, distance, amount } = data ?? {};
  // Collision owns impulses; movement alone integrates opted-in spin.
  if (kind === 'physics') {
    const { mass = 1, bounce = 0, friction = 0, gravityScale, sensor, oneWay, angularResponse, traction, rollingResistance, centerOfMass, spin, positionServo, sleep, rotationalSweep, groundHeight } = data;
    const servo = copyPositionServo(positionServo);
    const rest = copySleep(sleep);
    return (groundHeight === undefined || Number.isFinite(groundHeight))
      && (rotationalSweep === undefined || typeof rotationalSweep === 'boolean')
      && rest !== null && servo !== null && (centerOfMass === undefined || typeof centerOfMass === 'boolean')
      && (rollingResistance === undefined || rollingResistance === false
        || (Number.isFinite(rollingResistance) && rollingResistance > 0))
      && (traction === undefined || typeof traction === 'boolean')
      && (angularResponse === undefined || typeof angularResponse === 'boolean')
      && (spin === undefined || Number.isFinite(spin))
      && (oneWay === undefined || typeof oneWay === 'boolean')
      && (sensor === undefined || typeof sensor === 'boolean')
      && (gravityScale === undefined || Number.isFinite(gravityScale))
      && Number.isFinite(mass) && mass > 0
      && [bounce, friction].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
      ? { kind, mass, bounce, friction, ...(gravityScale !== undefined && { gravityScale }),
        ...(sensor !== undefined && { sensor }),
        ...(groundHeight !== undefined && { groundHeight }),
        ...(rotationalSweep !== undefined && { rotationalSweep }),
        ...(angularResponse !== undefined && { angularResponse }),
        ...(centerOfMass !== undefined && { centerOfMass }),
        ...(traction !== undefined && { traction }),
        ...(rollingResistance !== undefined && { rollingResistance }),
        ...(positionServo !== undefined && { positionServo: servo }),
        ...(sleep !== undefined && { sleep: rest }),
        ...(spin !== undefined && { spin }),
        ...(oneWay !== undefined && { oneWay }) } : null;
  }
  const nonnegative = n => Number.isFinite(n) && n >= 0;
  if (kind === 'drift' || kind === 'bounce') {
    return [vx, vy].every(Number.isFinite) && (vz === undefined || Number.isFinite(vz))
      ? { kind, vx, vy, ...(vz !== undefined && { vz }) } : null;
  }
  if (!nonnegative(speed)) return null;
  if (kind === 'wander' && nonnegative(turn)) return { kind, speed, turn };
  if (kind === 'pulse' && nonnegative(amount) && amount < 1) return { kind, speed, amount };
  if (typeof target !== 'string') return null;
  if (kind === 'seek') return { kind, target, speed };
  if (kind === 'follow' && nonnegative(distance)) return { kind, target, speed, distance };
  return null;
}

/** Frozen schema 17 copyPositionServo validation; inputs are detached, never advanced. */
export function copyPositionServo(value) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object') return null;
  const { enabled = false, target, speed = 120, strength = 360, targetSpace, targetAnchor } = value;
  if ((targetAnchor !== undefined && !['origin','com'].includes(targetAnchor))
      || (targetSpace !== undefined && !['world','local'].includes(targetSpace))
      || typeof enabled !== 'boolean' || !target
      || ![target.x,target.y].every(Number.isFinite)
      || !Number.isFinite(speed) || speed <= 0
      || !Number.isFinite(strength) || strength <= 0) return null;
  return { enabled, target: { x:target.x,y:target.y }, speed, strength,
    ...(targetSpace !== undefined && {targetSpace}),
    ...(targetAnchor !== undefined && {targetAnchor}) };
}

/** Frozen schema 17 copyGravity validation; inputs are detached, never advanced. */
export function copyGravity(value) {
  if (value === undefined) return undefined;
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)
      || (value.z !== undefined && !Number.isFinite(value.z))) {
    throw new TypeError('Gravity requires finite X and Y.');
  }
  return { x:value.x, y:value.y, ...(value.z !== undefined && { z:value.z }) };
}

/** Frozen schema 17 scaleByError validation; inputs are detached, never advanced. */
export function scaleByError(data) {
  for (const axis of ['x', 'y']) {
    if (!Number.isFinite(data?.[axis]) || data[axis] <= 0) {
      return 'Scale by factor ' + axis.toUpperCase() + ' must be a finite positive number greater than zero; received ' + String(data?.[axis]) + '.';
    }
  }
  return null;
}

/** Frozen schema 17 queueActionError validation; inputs are detached, never advanced. */
export function queueActionError(action) {
  if (action.kind === 'cancelQueuedByLabel') return null;
  if (action.queued !== undefined && typeof action.queued !== 'boolean') return 'Queued must be a boolean.';
  if (action.label !== undefined && (!action.queued || typeof action.label !== 'string' || !action.label.trim())) {
    return 'A label requires a queued action and a nonblank string name.';
  }
  if (action.loop !== undefined && (!action.queued || typeof action.loop !== 'boolean')) {
    return 'Loop requires a queued action and a boolean flag.';
  }
  return null;
}

/** Frozen schema 17 copyMoveAction validation; inputs are detached, never advanced. */
export function copyMoveAction(data) {
  // Drop is an instantaneous position-queue command, not a transform segment.
  if (data?.kind === 'dropThroughOneWay') {
    if (queueActionError(data) || data.loop === true) return null;
    try {
      const target = copyActionTarget(data.target);
      return { kind:data.kind, ...(target !== undefined && {target}),
        ...(data.queued !== undefined && {queued:data.queued}),
        ...(data.label !== undefined && {label:data.label}) };
    } catch { return null; }
  }
  if (data?.kind === 'cancelQueuedByLabel') {
    if (typeof data.label !== 'string' || !data.label.trim()) return null;
    try {
      const target = copyActionTarget(data.target);
      return { kind: data.kind, label: data.label, ...(target !== undefined && { target }) };
    } catch { return null; }
  }
  const { kind, seconds, easing } = data ?? {};
  const axes = actionAxes[kind];
  if (!axes || !Number.isFinite(seconds) || seconds < 0
      || !MOVE_EASINGS.includes(easing) || !axes.every(key => Number.isFinite(data[key]))) return null;
  if (kind === 'scaleBy' && scaleByError(data)) return null;
  if (queueActionError(data)) return null;
  let target;
  try { target = copyActionTarget(data.target); } catch { return null; }
  return { ...Object.fromEntries([['kind', kind], ...axes.map(key => [key, data[key]]),
    ['seconds', seconds], ['easing', easing]]), ...(target !== undefined && { target }),
    ...(data.queued !== undefined && { queued: data.queued }),
    ...(data.label !== undefined && { label: data.label }),
    ...(data.loop !== undefined && { loop: data.loop }) };
}

/** Frozen schema 17 servo target admission, before basis transport. */
export function copyServoTargetAction(action) {
  if (action?.kind !== 'setServoTarget' || !action.target
      || ![action.target.x,action.target.y].every(Number.isFinite)) {
    throw new TypeError('Position servo target requires finite X and Y.');
  }
  if (action.on !== undefined && typeof action.on !== 'boolean') {
    throw new TypeError('Position servo action requires optional boolean on.');
  }
  if (action.targetSpace !== undefined && !['world','local'].includes(action.targetSpace)) {
    throw new TypeError('Position servo action requires world or local targetSpace.');
  }
  if (action.targetAnchor !== undefined && !['origin','com'].includes(action.targetAnchor)) {
    throw new TypeError('Position servo action requires origin or com targetAnchor.');
  }
  return {kind:'setServoTarget',target:{x:action.target.x,y:action.target.y},
    ...(action.on !== undefined && {on:action.on}),
    ...(action.targetSpace !== undefined && {targetSpace:action.targetSpace}),
    ...(action.targetAnchor !== undefined && {targetAnchor:action.targetAnchor})};
}
