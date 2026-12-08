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
  return pairs;
}
