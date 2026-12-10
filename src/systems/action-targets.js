/**
 * Action addressing is plain project data, resolved fresh for every firing.
 * A missing target means the owner. Names and tags are exact, case-sensitive
 * strings; explicit empty selectors match nothing rather than falling back.
 * This module has no runtime registry and no DOM dependencies.
 */
export const TARGETED_ACTIONS = Object.freeze(['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy', 'cancelQueuedByLabel', 'dropThroughOneWay', 'destroy']);

/**
 * Detach an optional selector without coercion or trimming meaningful names.
 * @param {{kind:'name'|'tag',value:string}|undefined} target Saved selector.
 * @returns {object|undefined} Detached selector, or undefined for the owner.
 * @throws {TypeError} When a supplied selector is malformed.
 */
export function copyActionTarget(target) {
  if (target === undefined) return undefined;
  if (!target || !['name', 'tag'].includes(target.kind) || typeof target.value !== 'string') {
    throw new TypeError('Invalid action target');
  }
  return { kind: target.kind, value: target.value };
}

/**
 * Resolve against the current tree, parent before children, without caching.
 * Retired subtrees remain physically attached until the rule pass sweeps them,
 * but cannot be found by another action in that same pass.
 * @param {object} world Disposable play tree root.
 * @param {object} owner Rule owner, used only when target is absent.
 * @param {object|undefined} target Exact name or tag selector.
 * @param {Set<object>} [retired] Nodes already destroyed this pass.
 * @returns {object[]} Every live match in tree order.
 */
export function resolveActionTargets(world, owner, target, retired = new Set()) {
  let selector;
  try { selector = copyActionTarget(target); } catch { return []; }
  const result = [];
  function visit(node) {
    if (retired.has(node)) return;
    if (!selector ? node === owner : selector.value !== '' && (selector.kind === 'name'
      ? node.name === selector.value : node.tags?.includes(selector.value))) result.push(node);
    for (const child of node.children) visit(child);
  }
  visit(world);
  return result;
}
