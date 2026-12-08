/**
 * Movement is the first entry in the frame's printed order: movement, render.
 * Each system gets a separate pass over the ordered scene tree and does one job.
 * This pass reads attached behavior data and updates preview transforms only.
 * The v0 world is fixed at the launch canvas backing size, 960 by 600 world
 * units. CSS resizing does not move its walls. Bounds assume editor-authored
 * transforms (translation only); imported scaling and rotation are not modeled.
 * @param {import('../node.js').Node} world Root of the disposable scene tree.
 * @param {number} dt Elapsed time in seconds.
 */
export function update(world, dt) {
  if (!(dt > 0) || !Number.isFinite(dt)) return;

  function visit(node, parentX, parentY) {
    const p = node.transform.position;
    for (const behavior of Object.values(node.behaviors ?? {})) {
      if (behavior.kind !== 'drift' && behavior.kind !== 'bounce') continue;
      p.x += behavior.vx * dt;
      p.y += behavior.vy * dt;
      if (behavior.kind === 'bounce') {
        const shape = node.shape;
        const rx = shape?.kind === 'circle' ? shape.r : (shape?.w ?? 0) / 2;
        const ry = shape?.kind === 'circle' ? shape.r : (shape?.h ?? 0) / 2;
        bounceAxis(p, 'x', behavior, 'vx', parentX, rx, 960);
        bounceAxis(p, 'y', behavior, 'vy', parentY, ry, 600);
      }
    }
    // Carry the updated parent origin so child walls are in world coordinates.
    for (const child of node.children) visit(child, parentX + p.x, parentY + p.y);
  }
  visit(world, 0, 0);
}

/** Fold overshoot back into the interval, even after multiple wall crossings. */
function bounceAxis(p, axis, behavior, speed, origin, radius, size) {
  const min = Math.min(radius, size / 2);
  const span = size - 2 * min;
  if (span === 0) {
    // A shape wider than the viewport cannot fit; keep it centered instead.
    p[axis] = min - origin;
    return;
  }
  const period = 2 * span;
  const travel = p[axis] + origin - min;
  const phase = ((travel % period) + period) % period;
  p[axis] = min + Math.min(phase, period - phase) - origin;
  if (phase === 0) behavior[speed] = Math.abs(behavior[speed]);
  else if (phase === span) behavior[speed] = -Math.abs(behavior[speed]);
  else if (phase > span) behavior[speed] *= -1;
}
