/**
 * Authored coordinate-state reads and writes share one validated core with code.
 * Optional axis selects a native XYZ channel, with native Z as the default.
 * Grounded is derived contact state, never an authored boolean override.
 * Missing ground data remains absent; a failed read never changes its variable.
 */
import { readZState, setZPosition, setZVelocity, setGroundHeight } from './systems/movement.js';
import { copyActionTarget, resolveActionTargets } from './systems/action-targets.js';
import { findCameraTarget } from './transform.js';
import { validVariableName, variableType, setVariable } from './variables.js';

export const Z_ACTIONS = Object.freeze(['copyZStateToVariable', 'setZPosition', 'setZVelocity', 'setGroundHeight', 'clearGroundHeight']);
export const Z_READ_FIELDS = Object.freeze(['z', 'velocity', 'grounded', 'groundHeight']);

/** Detach an action without coercing values or inventing missing floor data.
 * @param {object} action Plain rule leaf. @returns {object} Validated copy.
 */
export function copyZAction(action) {
  if (!action || !Z_ACTIONS.includes(action.kind)) throw new TypeError('Invalid Z action.');
  const { kind, axis } = action;
  if (axis !== undefined && !['x','y','z'].includes(axis)) throw new TypeError('Invalid state axis.');
  const channel = axis === undefined ? {} : {axis};
  if (kind === 'copyZStateToVariable') {
    if (typeof action.nodeId !== 'string' || !action.nodeId || !Z_READ_FIELDS.includes(action.field)
        || !validVariableName(action.variable)) throw new TypeError('Z read needs a node, field and variable.');
    return { kind, nodeId:action.nodeId, field:action.field, variable:action.variable, ...channel };
  }
  if (kind !== 'clearGroundHeight' && !Number.isFinite(action.value)) throw new TypeError('Z write needs a finite value.');
  const target = copyActionTarget(action.target);
  return { kind, ...channel, ...(kind !== 'clearGroundHeight' && {value:action.value}), ...(target !== undefined && {target}) };
}

/** Execute the same leaf used by visual rules, with ordinary target semantics.
 * Position and speed use the selected local axis; support height is world data.
 * The field named z retains its public slot while axis selects its coordinate.
 * A floor read with no authored floor consumes the event without writing a value.
 * @param {object} world Live root. @param {object} owner Rule owner.
 * @param {object} action Plain rule leaf. @returns {number} Accepted operations.
 */
export function executeZAction(world, owner, action) {
  let leaf;
  try { leaf = copyZAction(action); } catch { return 0; }
  if (leaf.kind === 'copyZStateToVariable') {
    const node = findCameraTarget(world, leaf.nodeId);
    if (!node) return 0;
    const value = readZState(node,leaf.axis)[leaf.field];
    const type = leaf.field === 'grounded' ? 'boolean' : 'number';
    // Check type before calling the general variable writer, which rejects mismatches.
    if (variableType(world, leaf.variable) !== type || (type === 'number' && !Number.isFinite(value))) return 0;
    return Number(setVariable(world, leaf.variable, value));
  }
  let count = 0;
  for (const node of resolveActionTargets(world, owner, leaf.target)) {
    if (leaf.kind === 'setZPosition') count += Number(setZPosition(node, leaf.value, leaf.axis));
    else if (leaf.kind === 'setZVelocity') count += Number(setZVelocity(node, leaf.value, leaf.axis));
    else count += Number(setGroundHeight(node, leaf.kind === 'clearGroundHeight' ? undefined : leaf.value, leaf.axis));
  }
  return count;
}
