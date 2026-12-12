import { Z_ACTIONS } from './z-state-actions.js';
import { stringifyProjectData } from './project-json.js';
/**
 * Plain-data rule authoring shared by visual dragging and script. Moves use
 * insertion gaps in the original list, retain record identity, and never copy.
 * Condition paths are zero-based indices from a rule's outer conditions list.
 * A destination path names the group receiving the entry; [] names the outer
 * list. Invalid moves are atomic. Empty source groups are pruned afterwards.
 */

/** Return the ordered leaf actions, preserving old single-action records. */
export function actionEntries(then) {
  if (then?.kind !== 'sequence') return [then];
  if (!Array.isArray(then.actions) || !then.actions.length
      || then.actions.some(action => !action || typeof action !== 'object' || action.kind === 'sequence')) {
    throw new TypeError('An action sequence requires a nonempty list of leaf actions.');
  }
  return then.actions;
}

/**
 * Move one record to an original-list insertion gap. Out-of-range and no-op
 * moves return false. The exact object, including IDs and references, travels.
 * @param {object[]} list Authored list. @param {number} from Source index.
 * @param {number} to Destination gap, including list.length. @returns {boolean}
 */
export function moveRecord(list, from, to) {
  if (!Array.isArray(list) || !Number.isInteger(from) || !Number.isInteger(to)
      || from < 0 || from >= list.length || to < 0 || to > list.length || to === from || to === from + 1) return false;
  const record = list.splice(from, 1)[0];
  list.splice(to > from ? to - 1 : to, 0, record);
  return true;
}

/** Reorder a node's rules; cross-node movement is deliberately not supported. */
export function moveRule(node, from, to) { return moveRecord(node.rules, from, to); }

/** Reorder actions without replacing an action's target or other contents. */
export function moveAction(rule, from, to) { return moveRecord(actionEntries(rule.then), from, to); }

/** Resolve a list using the original tree before any removal shifts indices. */
function entryList(entries, path) {
  if (!Array.isArray(path) || path.some(index => !Number.isInteger(index) || index < 0)) return null;
  for (const index of path) {
    if (entries?.[index]?.kind !== 'group') return null;
    entries = entries[index].conditions;
  }
  return Array.isArray(entries) ? entries : null;
}

/** Remove newly empty units bottom-up; singleton groups remain transparent. */
export function pruneEmptyGroups(entries) {
  for (let index = entries.length - 1; index >= 0; index--) {
    if (entries[index].kind !== 'group') continue;
    pruneEmptyGroups(entries[index].conditions);
    if (!entries[index].conditions.length) entries.splice(index, 1);
  }
  return entries;
}

/** Count only groups. The outer list is not a group level. */
function groupDepth(entry) {
  return entry.kind === 'group' ? 1 + Math.max(0, ...entry.conditions.map(groupDepth)) : 0;
}

/**
 * Move a condition or complete group within one rule, including into and out of
 * groups. Reject cycles and overdeep placements before touching either list.
 * @param {object} rule Rule record. @param {number[]} from Full source path.
 * @param {number[]} parent Destination group path. @param {number} to Original gap.
 * @returns {boolean} Whether a position changed.
 */
export function moveCondition(rule, from, parent, to) {
  if (!Array.isArray(from) || !from.length) return false;
  const source = entryList(rule.conditions, from.slice(0, -1));
  const destination = entryList(rule.conditions, parent);
  const index = from.at(-1), entry = source?.[index];
  if (!entry || !Number.isInteger(index) || index < 0 || !destination || !Number.isInteger(to)
      || to < 0 || to > destination.length) return false;
  // A group cannot become its own ancestor, even through a deeper descendant.
  if (parent.length >= from.length && from.every((part, i) => parent[i] === part)) return false;
  if (parent.length + groupDepth(entry) > 8) return false;
  if (source === destination) return moveRecord(source, index, to);
  source.splice(index, 1);
  destination.splice(to, 0, entry);
  pruneEmptyGroups(rule.conditions);
  return true;
}

/**
 * Copy the shared project catalog. Presets are identity records, never copied
 * into referencing rules. Only leaf actions are legal, so nesting and cycles
 * cannot be authored, even through a sequence wrapper. Values stay plain JSON.
 * @param {object} root Project or scene root. @returns {object[]} Detached catalog.
 */
export function listSequencePresets(root) {
  const catalog = root.sequencePresets ?? [];
  if (!Array.isArray(catalog)) throw new TypeError('Sequence presets must be a list.');
  const ids = new Set();
  const kinds = [...Z_ACTIONS, 'copyTouchToVariables','copyPositionToVariables','saveToSlot','loadFromSlot','clearSlot','setTile','fillTiles','readTile','setText','setTextColor','showUI','hideUI','cameraFollow','cameraStopFollowing','cameraZoomTo','cameraMoveTo','cameraShake','cameraSetOffset','setServoSpeed', 'setServoStrength', 'setServoTarget', 'changeColor', 'destroy', 'stop', 'reverse', 'push', 'spawn',
    'setJointMotorSpeed', 'dropThroughOneWay', 'playSound', 'moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy',
    'cancelQueuedByLabel', 'setVariable', 'changeVariable', 'appendVariable'];
  return catalog.map(preset => {
    if (!preset || typeof preset.id !== 'string' || !preset.id.trim() || ids.has(preset.id)
        || typeof preset.name !== 'string' || !preset.name.trim()
        || !Array.isArray(preset.actions) || !preset.actions.length
        || preset.actions.some(action => !action || !kinds.includes(action.kind))) {
      throw new TypeError('A preset needs a unique identity, a name and leaf actions; nesting and cycles are forbidden.');
    }
    ids.add(preset.id);
    // Catalog detachment includes inherited spawn trees and signed native data.
    // Standard -0 tokens preserve values without teaching actions about schemas.
    return JSON.parse(stringifyProjectData(preset));
  });
}

/**
 * Create or edit a shared definition atomically. Existing references keep their
 * identity and therefore read new actions at the next firing. Call with a new
 * identity and a copied definition to duplicate; names are display text only.
 * @param {object} root Project root. @param {object} preset Full definition.
 * @returns {object} Detached accepted definition. Invalid catalogs throw.
 */
export function putSequencePreset(root, preset) {
  const catalog = listSequencePresets(root);
  const index = catalog.findIndex(entry => entry.id === preset?.id);
  if (index < 0) catalog.push(preset); else catalog[index] = preset;
  const validated = listSequencePresets({ sequencePresets: catalog });
  root.sequencePresets = validated;
  return JSON.parse(stringifyProjectData(validated.find(entry => entry.id === preset.id)));
}

/** Find live authored references, including captured spawn templates. */
export function sequencePresetReferences(root, id) {
  const references = [];
  function visit(node) {
    for (const rule of node.rules ?? []) for (const action of actionEntries(rule.then)) {
      if (action?.kind === 'runPreset' && action.presetId === id) references.push({ nodeId: node.id ?? null, ruleId: rule.id });
      if (action?.kind === 'spawn' && action.template) visit(action.template);
    }
    for (const child of node.children ?? []) visit(child);
  }
  visit(root.world ?? root);
  // Preset-owned spawn templates are authored rules too, even before first use.
  for (const preset of listSequencePresets(root)) for (const action of preset.actions) {
    if (action.kind === 'spawn' && action.template) visit(action.template);
  }
  return references;
}

/**
 * Block deletion while any authored rule refers to the identity. Silent dangling
 * references would change a game on the next firing, so the UI explains the block.
 * @returns {{deleted:boolean,reason:string}} Explicit authoring receipt.
 */
export function deleteSequencePreset(root, id) {
  const references = sequencePresetReferences(root, id);
  if (references.length) return { deleted: false, reason: 'Preset is referenced by ' + references.length + ' rule action(s).' };
  const catalog = listSequencePresets(root);
  if (!catalog.some(entry => entry.id === id)) return { deleted: false, reason: 'Preset not found.' };
  root.sequencePresets = catalog.filter(entry => entry.id !== id);
  return { deleted: true, reason: '' };
}

/**
 * Expand one firing after its condition gate. Expansion is enqueue order, not
 * completion order. Missing runtime identities are no-ops; authoring rejects them.
 * A target on runPreset supplies defaults only for leaves without a target.
 * @param {object} root Scene root. @param {object} then Rule action or sequence.
 * @returns {object[]} Ordered leaves, resolved from the current shared catalog.
 */
export function expandSequenceActions(root, then) {
  const catalog = listSequencePresets(root);
  return actionEntries(then).flatMap(action => {
    if (action?.kind !== 'runPreset') return [action];
    const preset = catalog.find(entry => entry.id === action.presetId);
    return (preset?.actions ?? []).map(leaf => ({ ...leaf,
      // Motor leaves always address the firing actor, never preset node selectors.
      ...(!['setJointMotorSpeed','setServoTarget','setServoSpeed','setServoStrength'].includes(leaf.kind) && leaf.target === undefined && action.target !== undefined && { target: action.target }) }));
  });
}
