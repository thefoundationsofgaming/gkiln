/** Play-only pair history. Weak ownership never adds fields to project nodes. */
const overlaps = new WeakMap();

/**
 * Compare collision snapshots by node identity without repeating detection math.
 * @param {Array<[object, object]>} previous Previous collision pairs.
 * @param {Array<[object, object]>} current Current collision pairs.
 * @returns {{begins: Array, ends: Array}} Ordered, detached edge queues.
 */
export function overlapEdges(previous, current) {
  const contains = (pairs, a, b) => pairs.some(([x, y]) => x === a && y === b || x === b && y === a);
  return { begins: current.filter(([a, b]) => !contains(previous, a, b)),
    ends: previous.filter(([a, b]) => !contains(current, a, b)) };
}

/**
 * Forget removed subtrees without synthesizing exit events for dead nodes.
 * @param {object} world Disposable play root.
 * @param {Set<object>} removed All removed nodes including descendants.
 */
export function forgetOverlaps(world, removed) {
  overlaps.set(world, (overlaps.get(world) ?? []).filter(pair => !pair.some(node => removed.has(node))));
}

/** Discard history when a caller reuses a root for a fresh play session. */
export function resetOverlaps(world) { overlaps.delete(world); }

/**
 * Collect unordered pairs of touching shapes for this frame of play.
 * phase 5 step 1 uses axis-aligned bounds for rectangles and circles.
 * Rotation is ignored. Like bounce, ancestor offsets use translation only.
 * Touch repeats every frame that bounds overlap, including edge contact.
 * @param {object} world Root of the play tree.
 * @returns {Array<[object, object]>} Pairs of live node references in tree order.
 */
export function collectTouches(world) {
  const bounds = [];
  function visit(node, px, py) {
    const { position, scale } = node.transform;
    const x = px + position.x, y = py + position.y;
    const shape = node.shape;
    if (shape?.kind === 'rect' || shape?.kind === 'circle') {
      // Absolute extents keep mirrored shapes collidable without rotating bounds.
      const w = Math.abs(scale.x) * (shape.kind === 'rect' ? shape.w / 2 : shape.r);
      const h = Math.abs(scale.y) * (shape.kind === 'rect' ? shape.h / 2 : shape.r);
      bounds.push({ node, x, y, w, h });
    }
    for (const child of node.children) visit(child, x, y);
  }
  visit(world, 0, 0);
  const pairs = [];
  for (let i = 0; i < bounds.length; i++) {
    const a = bounds[i];
    for (let j = i + 1; j < bounds.length; j++) {
      const b = bounds[j];
      if (Math.abs(a.x - b.x) <= a.w + b.w && Math.abs(a.y - b.y) <= a.h + b.h) pairs.push([a.node, b.node]);
    }
  }
  const edges = overlapEdges(overlaps.get(world) ?? [], pairs);
  overlaps.set(world, pairs.slice());
  // Non-enumerable queues preserve the existing array contract and JSON shape.
  Object.defineProperty(pairs, 'edges', { value: edges });
  return pairs;
}

/**
 * Match an overlap partner without changing collision bounds or pair history.
 * Missing or blank filters retain the legacy any-node meaning.
 * @param {object} other Partner node. @param {object} filter Name or tag selection.
 * @returns {boolean} True when this live label matches.
 */
export function matchesOverlap(other, filter = {}) {
  if (filter.filter === 'tag') return !filter.tag || (other.tags ?? []).includes(filter.tag);
  return !filter.name || other.name === filter.name;
}

/**
 * Query only the latest collision snapshot, never run another detection pass.
 * @param {object} world Play root. @param {object} owner Rule owner.
 * @param {object} filter Name or tag selection. @returns {boolean} Current contact.
 */
export function isTouching(world, owner, filter = {}) {
  return (overlaps.get(world) ?? []).some(([a, b]) =>
    a === owner ? matchesOverlap(b, filter) : b === owner && matchesOverlap(a, filter));
}
