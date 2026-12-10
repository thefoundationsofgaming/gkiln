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
