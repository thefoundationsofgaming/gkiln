/**
 * Rule-addressable world position servo settings. This module changes plain
 * authored data only; the movement system remains the sole steering authority.
 * No recipient selector is supported: target is a world coordinate, not a node.
 */

/**
 * Validate and detach a stored servo action before copying or firing it.
 * Like copyPositionServo, both coordinates must be finite numeric values.
 * @param {object} action Serializable leaf, with required target and optional on.
 * @returns {object} Detached action with no implicit enabled-state override.
 * @throws {TypeError} Invalid coordinates or a nonboolean explicit on flag.
 */
export function copyServoTargetAction(action) {
  if (action?.kind !== 'setServoTarget' || !action.target
      || ![action.target.x,action.target.y].every(Number.isFinite)) {
    throw new TypeError('Position servo target requires finite X and Y.');
  }
  if (action.on !== undefined && typeof action.on !== 'boolean') {
    throw new TypeError('Position servo action requires optional boolean on.');
  }
  return {kind:'setServoTarget',target:{x:action.target.x,y:action.target.y},
    ...(action.on !== undefined && {on:action.on})};
}

/**
 * Build the same leaf as the Rules panel. Coordinates use world transform units.
 * Omitted on preserves an existing enabled state; first use opts in, like motors.
 * @param {{x:number,y:number}} target Required finite world coordinates.
 * @param {{on?:boolean}} [options] True enables, false releases, absent preserves.
 * @returns {object} Detached serializable rule action.
 */
export function setServoTargetAction(target,{on} = {}) {
  return copyServoTargetAction({kind:'setServoTarget',target,
    ...(on !== undefined && {on})});
}

/**
 * Write only the firing actor's own physics servo. Rules run after movement, so
 * steering begins next pass. Disabling never erases Drift or cancels a glide.
 * Existing records and property order survive: only target and explicit enabled
 * change. Missing servo plus off is a silent no-op, like stop on no mover.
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
  if (!physics.positionServo) {
    // First use opts into the field defaults without replacing the physics body.
    physics.positionServo = {enabled:true,target:accepted.target,speed:120,strength:360};
  } else {
    physics.positionServo.target = accepted.target;
    if (accepted.on !== undefined) physics.positionServo.enabled = accepted.on;
  }
  return true;
}
