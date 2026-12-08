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
    if (shape?.kind === 'rect' && Math.abs(x) <= shape.w / 2 && Math.abs(y) <= shape.h / 2) return row;
  }
}
