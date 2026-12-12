import { wakeBody } from './sleep.js';
/**
 * Rule-addressable position servo settings. This module changes plain
 * authored data only; the movement system remains the sole steering authority.
 * No recipient selector is supported: target is a coordinate, not a node reference.
 */

/**
 * Validate and detach a stored servo action before copying or firing it.
 * Like copyPositionServo, all three canonical coordinates must be finite numeric values.
 * @param {object} action Serializable leaf, with required target and optional on.
 * @returns {object} Detached action with no implicit enabled-state override.
 * @throws {TypeError} Invalid coordinates or a nonboolean explicit on flag.
 */
export function copyServoTargetAction(action) {
  if (action?.kind !== 'setServoTarget' || !action.target
      || ![action.target.x,action.target.y,action.target.z].every(Number.isFinite)) {
    throw new TypeError('Position servo target requires finite X, Y and Z.');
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
  return {kind:'setServoTarget',target:{x:action.target.x,y:action.target.y,z:action.target.z},
    ...(action.on !== undefined && {on:action.on}),
    ...(action.targetSpace !== undefined && {targetSpace:action.targetSpace}),
    ...(action.targetAnchor !== undefined && {targetAnchor:action.targetAnchor})};
}

/**
 * Build the same leaf as the Rules panel. Local coordinates use the parent frame.
 * Omitted targetSpace preserves an existing space; first use defaults to world.
 * Omitted on preserves an existing enabled state; first use opts in, like motors.
 * @param {{x:number,y:number,z:number}} target Required finite target coordinates.
 * Anchor chooses the body point independently of the target coordinate frame.
 * Omitted anchor leaves it unchanged, defaulting to origin on first use.
 * @param {{on?:boolean,targetSpace?:'world'|'local',targetAnchor?:'origin'|'com'}} [options] Explicit overrides only.
 * @returns {object} Detached serializable rule action.
 */
export function setServoTargetAction(target,{on,targetSpace,targetAnchor} = {}) {
  return copyServoTargetAction({kind:'setServoTarget',target,
    ...(on !== undefined && {on}),
    ...(targetSpace !== undefined && {targetSpace}),
    ...(targetAnchor !== undefined && {targetAnchor})});
}

/**
 * Write only the firing actor's own physics servo. Rules run after movement, so
 * steering begins next pass. Disabling never erases Drift or cancels a glide.
 * Existing records and property order survive: only target and explicit enabled
 * and targetSpace change. Missing servo plus off is a silent no-op, like stop on no mover.
 * Missing physics cannot drive: follow the motor's once-per-firing explanation.
 * Singular parent transforms are left to movement's once-per-live-body warning;
 * this action must not add a second warning for the same impossibility.
 * @param {object} actor Exact live rule owner, not a name or tag lookup.
 * @param {object} action Validated storage leaf.
 * @returns {boolean} Whether an existing physics body accepted a servo write.
 */
export function setNodeServoTarget(actor,action) {
  const accepted = copyServoTargetAction(action);
  const physics = actor.behaviors?.physics;
  if (!physics?.positionServo && accepted.on === false) return false;
  if (!physics) {
    console.warn('setServoTarget: acting node has no physics body.');
    return false;
  }
  // An anchor-only edit is tuning, not a retarget. Preserve the old wake behavior
  // for ordinary target actions, including a deliberately repeated target.
  const old = physics.positionServo;
  const anchorOnly = old && accepted.targetAnchor !== undefined
    && old.target.x === accepted.target.x && old.target.y === accepted.target.y && old.target.z === accepted.target.z
    && (accepted.on === undefined || accepted.on === old.enabled)
    && (accepted.targetSpace === undefined || accepted.targetSpace === old.targetSpace);
  if (!physics.positionServo) {
    // First use opts into the field defaults without replacing the physics body.
    physics.positionServo = {enabled:true,target:accepted.target,speed:120,strength:360};
  } else {
    physics.positionServo.target = accepted.target;
    if (accepted.on !== undefined) physics.positionServo.enabled = accepted.on;
  }
  if (!anchorOnly) wakeBody(actor,'servo retarget');
  // Space is plain data, not a node ID. Preserve absence and existing key order.
  if (accepted.targetSpace !== undefined) physics.positionServo.targetSpace = accepted.targetSpace;
  if (accepted.targetAnchor !== undefined) physics.positionServo.targetAnchor = accepted.targetAnchor;
  return true;
}

/**
 * Validate a detached servo tuning leaf at every admission boundary.
 * Undefined value is Leave unchanged. Explicit values use the Physics panel's
 * positive finite numeric class. Validation finishes before any live write.
 * @param {object} action A setServoSpeed or setServoStrength storage leaf.
 * @returns {object} Serializable leaf without an invented value or target.
 * @throws {TypeError} Unknown tuning kind or invalid explicit value.
 */
export function copyServoTuningAction(action) {
  if (!['setServoSpeed','setServoStrength'].includes(action?.kind)
      || (action.value !== undefined && (!Number.isFinite(action.value) || action.value <= 0))) {
    throw new TypeError('Position servo tuning requires a positive finite value.');
  }
  return {kind:action.kind,...(action.value !== undefined && {value:action.value})};
}

/**
 * Build a corrective Drift speed cap action, in world units per second.
 * @param {number} [value] Positive finite cap; omission means Leave unchanged.
 * @returns {object} The exact leaf authored by the Rules panel.
 */
export function setServoSpeedAction(value) {
  return copyServoTuningAction({kind:'setServoSpeed',value});
}

/**
 * Build an acceleration cap action, in world units per second squared.
 * @param {number} [value] Positive finite cap; omission means Leave unchanged.
 * @returns {object} The exact leaf authored by the Rules panel.
 */
export function setServoStrengthAction(value) {
  return copyServoTuningAction({kind:'setServoStrength',value});
}

/**
 * Tune the exact firing actor's existing servo in place, including when off.
 * No target is invented when a servo is missing. No wake, Drift reset, immediate
 * steering, space change or enabled-state change is a consequence of tuning.
 * Like target writes, live data is snapshot-serializable but Play uses a detached
 * copy, so Stop discards preview tuning and leaves the authoring tree unchanged.
 * @param {object} actor Exact live rule owner.
 * @param {object} action Tuning leaf, revalidated before mutation.
 * @returns {boolean} Whether an existing servo accepted an explicit value.
 */
export function setNodeServoTuning(actor,action) {
  const accepted = copyServoTuningAction(action);
  if (accepted.value === undefined) return false;
  const servo = actor.behaviors?.physics?.positionServo;
  if (!servo) {
    console.warn(accepted.kind+': acting node has no position servo.');
    return false;
  }
  // This is data, not motion. The next movement pass reads the new cap.
  servo[accepted.kind === 'setServoSpeed' ? 'speed' : 'strength'] = accepted.value;
  return true;
}
