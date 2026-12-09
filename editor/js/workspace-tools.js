/**
 * Headless workspace history and editor viewport math. Neither affects the
 * exported schema or the disposable play world.
 */
export const HISTORY_LIMIT = 64;

/**
 * Record a complete before and after pair at a transaction boundary. Strings
 * are immutable snapshots; equal snapshots do not clear the redo branch.
 * @param {number} limit Maximum number of retained undo steps.
 */
export function createHistory(limit = HISTORY_LIMIT) {
  const past = [];
  const future = [];
  return {
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    record(before, after) {
      if (before === after) return false;
      past.push({ before, after });
      if (past.length > limit) past.shift();
      future.length = 0;
      return true;
    },
    undo() {
      const entry = past.pop();
      if (!entry) return null;
      future.push(entry);
      return entry.before;
    },
    redo() {
      const entry = future.pop();
      if (!entry) return null;
      past.push(entry);
      return entry.after;
    },
  };
}

/** Project world coordinates into canvas backing pixels. */
export function worldToScreen(view, point) {
  return { x: point.x * view.zoom + view.x, y: point.y * view.zoom + view.y };
}

/** Recover world coordinates from canvas backing pixels. */
export function screenToWorld(view, point) {
  return { x: (point.x - view.x) / view.zoom, y: (point.y - view.y) / view.zoom };
}

/** Clamp magnification without moving the world point under the pointer. */
export function zoomAt(view, point, factor) {
  const anchor = screenToWorld(view, point);
  const zoom = Math.max(0.25, Math.min(8, view.zoom * factor));
  return { zoom, x: point.x - zoom * anchor.x, y: point.y - zoom * anchor.y };
}

/** Pick the topmost shape by projecting the pointer through view and node space. */
export function hitTest(view, pointer, entries) {
  const world = screenToWorld(view, pointer);
  for (let i = entries.length - 1; i >= 0; i--) {
    const row = entries[i];
    const shape = row.node.shape;
    const { x, y } = row.matrix.inverse().transformPoint(world);
    if (shape?.kind === 'circle' && Math.hypot(x, y) <= shape.r) return row;
    const box = row.bounds ?? (shape?.kind === 'rect' ? shape : null);
    if (box && Math.abs(x) <= box.w / 2 && Math.abs(y) <= box.h / 2) return row;
  }
}

/** World bounds of a node. Ellipse extents account for rotation and scale. */
export function nodeBounds({ node, bounds, matrix: { a, b, c, d, e, f } }) {
  const s = node.shape;
  const box = bounds ?? (s?.kind === 'rect' ? s : null);
  const w = s?.kind === 'circle' ? s.r * Math.hypot(a, c)
    : box ? (Math.abs(a) * box.w + Math.abs(c) * box.h) / 2 : 0;
  const h = s?.kind === 'circle' ? s.r * Math.hypot(b, d)
    : box ? (Math.abs(b) * box.w + Math.abs(d) * box.h) / 2 : 0;
  return { left: e - w, right: e + w, top: f - h, bottom: f + h };
}

/** Return nodes whose complete world bounds fit between two world points. */
export function marqueeNodes(entries, start, end) {
  return entries.filter(row => {
    const { left, right, top, bottom } = nodeBounds(row);
    return left >= Math.min(start.x, end.x) && right <= Math.max(start.x, end.x)
      && top >= Math.min(start.y, end.y) && bottom <= Math.max(start.y, end.y);
  }).map(row => row.node);
}

/** Find the midpoint of the combined world bounds of a nonempty selection. */
export function groupCenter(entries) {
  const bounds = entries.map(nodeBounds);
  return {
    x: (Math.min(...bounds.map(b => b.left)) + Math.max(...bounds.map(b => b.right))) / 2,
    y: (Math.min(...bounds.map(b => b.top)) + Math.max(...bounds.map(b => b.bottom))) / 2,
  };
}

/** Convert a world vector into parent space without including translation. */
export function parentDelta({ a, b, c, d }, x, y) {
  const det = a * d - b * c;
  return det ? { x: (d * x - c * y) / det, y: (a * y - b * x) / det } : null;
}

/**
 * Apply an absolute gesture sample to frozen starting poses. Use only the
 * outermost selection entries: descendants already inherit the edit.
 * @param {object} state Editor edit API.
 * @param {object[]} poses Initial world origins, parent matrices and local poses.
 * @param {object} pivot Shared world center.
 * @param {object} change Optional world translation, radians and uniform scale.
 */
export function transformGroup(state, poses, pivot, { dx = 0, dy = 0, angle = 0, factor = 1 } = {}) {
  const c = Math.cos(angle), s = Math.sin(angle);
  for (const { node, matrix, parent, rotation, scale } of poses) {
    const x = matrix.e - pivot.x, y = matrix.f - pivot.y;
    const local = parentDelta(parent, pivot.x + dx + factor * (c * x - s * y) - parent.e,
      pivot.y + dy + factor * (s * x + c * y) - parent.f);
    if (!local) continue;
    state.moveNode(node, local);
    // A rotated axis stays representable even if inherited shear does not.
    const u = parent.a * Math.cos(rotation) + parent.c * Math.sin(rotation);
    const v = parent.b * Math.cos(rotation) + parent.d * Math.sin(rotation);
    const axis = parentDelta(parent, c * u - s * v, s * u + c * v);
    state.rotateNode(node, (angle ? Math.atan2(axis.y, axis.x) : rotation) * 180 / Math.PI);
    state.scaleNode(node, scale.x * factor, scale.y * factor);
  }
}

/**
 * Quantize a world coordinate or delta to the nearest grid line.
 * @param {number} value Signed world coordinate.
 * @param {number} size Positive finite grid spacing.
 * @returns {number} Snapped value; invalid spacing leaves it unchanged.
 */
export function snapCoordinate(value, size) {
  if (!Number.isFinite(size) || size <= 0) return value;
  const snapped = Math.round(value / size) * size;
  return Number.isFinite(snapped) ? snapped || 0 : value;
}

/**
 * Derive a shared world translation for Move. A lone node lands on the grid;
 * a group quantizes only the delta so its relative offsets stay intact.
 * @param {{x:number,y:number}} delta Raw world translation.
 * @param {number} size Grid spacing.
 * @param {{x:number,y:number}|null} origin Single node's starting world origin.
 * @returns {{dx:number,dy:number}} Translation for transformGroup.
 */
export function snapMove(delta, size, origin = null) {
  const { x = 0, y = 0 } = origin ?? {};
  return { dx: snapCoordinate(x + delta.x, size) - x,
    dy: snapCoordinate(y + delta.y, size) - y };
}
