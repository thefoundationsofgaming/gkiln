import { stringifyProjectData } from '../../src/project-json.js';
import { composeWorldTransform } from '../../src/transform.js';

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
    // Decode the complete native graph before consuming either history edge.
    // A rejected coordinate, captured action or catalog leaves both stacks intact.
    undo(prepare = snapshot => snapshot) {
      const entry = past.at(-1);
      if (!entry) return null;
      const restored = prepare(entry.before);
      past.pop();future.push(entry);
      return restored;
    },
    redo(prepare = snapshot => snapshot) {
      const entry = future.at(-1);
      if (!entry) return null;
      const restored = prepare(entry.after);
      future.pop();past.push(entry);
      return restored;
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
    if (box && Math.abs(x-(box.cx ?? 0)) <= box.w / 2 && Math.abs(y-(box.cy ?? 0)) <= box.h / 2) return row;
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
  const x=e+a*(box?.cx ?? 0)+c*(box?.cy ?? 0), y=f+b*(box?.cx ?? 0)+d*(box?.cy ?? 0);
  return { left: x - w, right: x + w, top: y - h, bottom: y + h };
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
  if (![a,b,c,d,x,y].every(Number.isFinite)) return null;
  const det = a * d - b * c;
  if (!det || !Number.isFinite(det)) return null;
  const local = { x: (d * x - c * y) / det, y: (a * y - b * x) / det };
  return [local.x,local.y].every(Number.isFinite) ? local : null;
}

/**
 * Apply an absolute gesture sample to frozen starting poses. Use only the
 * outermost selection entries: descendants already inherit the edit.
 * @param {object} state Editor edit API.
 * @param {object[]} poses Initial world origins, parent matrices and local poses.
 * @param {object} pivot Shared world center.
 * @param {object} change Optional world translation, radians and uniform scale.
 */
export function transformGroup(state, poses, pivot, { dx = 0, dy = 0, angle = 0, factor = 1, placement = false, rotationGesture = false } = {}) {
  if (![pivot.x,pivot.y,dx,dy,angle,factor].every(Number.isFinite)) return false;
  const c = Math.cos(angle), s = Math.sin(angle), prepared = [];
  // Prepare every selected root before the first write. A collapsed or
  // nonfinite parent must never leave a partially transformed selection.
  for (const { node, matrix, parent, rotation, scale, axisParent = parent } of poses) {
    const x = matrix.e - pivot.x, y = matrix.f - pivot.y;
    const local = parentDelta(parent, pivot.x + dx + factor * (c * x - s * y) - parent.e,
      pivot.y + dy + factor * (s * x + c * y) - parent.f);
    if (!local) return false;
    // The frozen source basis defines the requested angular edit. A live
    // parent may differ; only its inverse converts that world axis to local.
    // A rotated axis stays representable even if inherited shear does not.
    const u = axisParent.a * Math.cos(rotation) + axisParent.c * Math.sin(rotation);
    const v = axisParent.b * Math.cos(rotation) + axisParent.d * Math.sin(rotation);
    const axis = parentDelta(parent, c * u - s * v, s * u + c * v);
    const degrees = (angle && axis ? Math.atan2(axis.y, axis.x) : rotation) * 180 / Math.PI;
    const sx = scale.x * factor, sz = scale.z * factor;
    if (!axis || ![degrees,sx,sz].every(Number.isFinite)) return false;
    prepared.push({node,local,degrees,sx,sz});
  }
  for (const {node,local,degrees,sx,sz} of prepared) {
    // Only Move gestures quantize positions; rotating and scaling keep their pivot.
    state.moveNode(node, local, placement);
    state.rotateNode(node, degrees, rotationGesture);
    state.scaleNode(node, sx, sz);
  }
  return true;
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

/**
 * Read detached project-owned editing preferences. Missing fields gain defaults.
 * Invalid explicit values are rejected before a project or setting can change.
 * @param {object} root Scene root or project envelope.
 * @returns {{snapEnabled:boolean,gridSize:number,rotationStep:number,gridType:string,nodeSnapThreshold:number}} Plain data.
 */
export function readEditorSettings(root = {}) {
  const data = root.editorSettings ?? {};
  const { snapEnabled = true, gridSize = 10, rotationStep = 15, gridType = 'square', nodeSnapThreshold = 6 } = data;
  if (typeof data !== 'object' || Array.isArray(data)
      || typeof snapEnabled !== 'boolean' || !Number.isFinite(gridSize) || gridSize <= 0
      || !['square', 'isometric'].includes(gridType) || !Number.isFinite(nodeSnapThreshold) || nodeSnapThreshold < 0
      || !Number.isFinite(rotationStep) || rotationStep < 0) {
    throw new Error('Invalid editor snap settings.');
  }
  return { snapEnabled, gridSize, rotationStep, gridType, nodeSnapThreshold };
}

/**
 * Update a workspace choice atomically. Existing positions are never moved.
 * @param {object} root Editable scene root.
 * @param {object} patch Any subset of snapEnabled, gridSize, rotationStep, gridType and nodeSnapThreshold.
 * @returns {boolean} Whether a valid setting changed.
 */
export function setEditorSettings(root, patch) {
  if (!patch || typeof patch !== 'object' || Object.keys(patch).some(key =>
    !['snapEnabled', 'gridSize', 'rotationStep', 'gridType', 'nodeSnapThreshold'].includes(key))) return false;
  try {
    const before = readEditorSettings(root);
    const after = readEditorSettings({ editorSettings: { ...before, ...patch } });
    if (stringifyProjectData(before) === stringifyProjectData(after)) return false;
    root.editorSettings = after;
    return true;
  } catch { return false; }
}

/**
 * Quantize local XY using the single coordinate quantizer. Never mutate input.
 * Creation, paste, duplication and Move use this helper; imports do not.
 * @param {object} root Scene root or project envelope.
 * @param {{x:number,y:number}} point Parent-local position in pixels.
 * @returns {{x:number,y:number}} Detached position, free when snap is off.
 */
export function snapPosition(root, { x, y }) {
  const { snapEnabled, gridSize, gridType } = readEditorSettings(root);
  return snapEnabled ? snapGridPoint({ x, y }, gridSize, gridType) : { x, y };
}

/**
 * Quantize an absolute local gesture angle, not an inspector entry or runtime.
 * Zero step or disabled snapping preserves the supplied angle exactly.
 * @param {object} root Scene root or project envelope.
 * @param {number} degrees Local angle in degrees, including negative turns.
 * @returns {number} Nearest step multiple, with the same tie rule as placement.
 */
export function snapRotation(root, degrees) {
  const { snapEnabled, rotationStep } = readEditorSettings(root);
  return snapEnabled ? snapCoordinate(degrees, rotationStep) : degrees;
}

/**
 * Convert a world point to diamond coordinates. A cell's basis is (s,s/2)
 * and (-s,s/2), so a full diamond is twice as wide as it is tall.
 * @param {{x:number,y:number}} point World point. @param {number} size Cell size.
 * @returns {{u:number,v:number}} Exact inverse of latticeToWorld.
 */
export function worldToLattice({ x, y }, size) {
  return { u: x / (2 * size) + y / size, v: y / size - x / (2 * size) };
}

/** Convert diamond coordinates back to world XY, without rounding.
 * @param {{u:number,v:number}} point Lattice point. @param {number} size Cell size.
 */
export function latticeToWorld({ u, v }, size) {
  return { x: size * (u - v), y: size * (u + v) / 2 };
}

/** Round lattice coordinates, with Math.round ties toward positive infinity.
 * Square preserves the existing independent XY quantizer exactly.
 * @param {object} point World point. @param {number} size Positive cell size.
 * @param {string} type Square or isometric. @returns {object} Detached world point.
 */
export function snapGridPoint(point, size, type = 'square') {
  if (type === 'square') return { x: snapCoordinate(point.x, size), y: snapCoordinate(point.y, size) };
  const { u, v } = worldToLattice(point, size);
  return latticeToWorld({ u: Math.round(u), v: Math.round(v) }, size);
}

/**
 * Build headless world entries using the renderer's composed transform seam.
 * The optional bounds callback lets the visual editor measure text exactly.
 * @param {object} root Scene root. @param {Function} boundsFor Text measurement.
 * @returns {object[]} Parent-before-child entries, excluding the scene root.
 */
export function worldEntries(root, boundsFor = node => node.shape?.kind === 'text'
  ? { w: Math.max(12, node.shape.template.length * node.shape.fontSize * .6), h: node.shape.fontSize * 1.2 } : undefined) {
  const rows = [];
  const matrix = values => Object.fromEntries(['a','b','c','d','e','f'].map((key, i) => [key, values[i]]));
  function visit(node, parent, include) {
    const values = composeWorldTransform(parent, node.transform);
    if (include) rows.push({ node, parent: matrix(parent), matrix: matrix(values), bounds: boundsFor(node) });
    node.children.forEach(child => visit(child, values, true));
  }
  visit(root, [1,0,0,1,0,0], false);
  return rows;
}

/**
 * Resolve the nearest edge/center pair independently on each world axis.
 * Descendants and the dragged node never attract their own ancestor. Distance
 * ties use ascending code-unit node id, then target anchor and moving anchor
 * order (minimum, center, maximum). Zero threshold disables node attraction.
 * @param {object} moving Tentative world AABB. @param {object[]} targets Entries.
 * @param {object} node Dragged node. @param {number} threshold World units.
 * @param {boolean} suppressed Held Control key, independent of grid snapping.
 * @param {object[]} excludedRoots Other moving roots, never stationary targets.
 * @returns {{dx:number,dy:number,guides:object[]}} Corrections and world guides.
 */
export function snapBounds(moving, targets, node, threshold, suppressed = false, excludedRoots = []) {
  const excluded = new Set();
  function exclude(current) { excluded.add(current); current.children.forEach(exclude); }
  exclude(node);
  excludedRoots.forEach(exclude);
  // Session-only source identity locates the guide on its native depth plane.
  // It is diagnostic evidence, never an authored coordinate or persisted field.
  const guides = [], result = { dx: 0, dy: 0, guides };
  if (suppressed || threshold <= 0) return result;
  const ordered = targets.filter(row => !excluded.has(row.node) && row.node.shape)
    .slice().sort((a,b) => String(a.node.id) < String(b.node.id) ? -1 : String(a.node.id) > String(b.node.id) ? 1 : 0);
  for (const [axis, min, max, delta] of [['x','left','right','dx'], ['y','top','bottom','dy']]) {
    const anchors = box => [box[min], (box[min] + box[max]) / 2, box[max]];
    let best = null;
    for (const row of ordered) for (const target of anchors(nodeBounds(row))) for (const source of anchors(moving)) {
      const correction = target - source, distance = Math.abs(correction);
      if (distance <= threshold && (!best || distance < best.distance)) best = { axis, value: target, sourceId:node.id, targetId: row.node.id, correction, distance };
    }
    if (best) { result[delta] = best.correction; guides.push(best); }
  }
  return result;
}

/**
 * Resolve a proposed parent-local node origin through grid and node attraction.
 * Square keeps the prior local-grid behavior. Isometric uses world diamond
 * intersections. Node anchors measured from the unsnapped AABB override the
 * grid independently per attracted axis; rotation is already in that AABB.
 * No history is written here: the caller owns the one gesture transaction.
 * @param {object} root Workspace. @param {object} node Attached moving node.
 * @param {object} point Proposed local XY. @param {object} options Suppression and entries.
 * @returns {{position:object,guides:object[]}} Detached local origin and guides.
 */
export function snapNodePlacement(root, node, point, { suppressed = false, entries = worldEntries(root), excludedRoots = [] } = {}) {
  const settings = readEditorSettings(root), row = entries.find(entry => entry.node === node);
  if (!settings.snapEnabled || !row) return { position: { ...point }, guides: [] };
  const p = row.parent;
  const world = { x: p.a * point.x + p.c * point.y + p.e, y: p.b * point.x + p.d * point.y + p.f };
  // A Move sample is absolute. Derive bounds at its requested origin directly;
  // subtracting the prior origin then adding it back leaks rounding from the
  // preceding sample into repeated magnet corrections. Targets stay frozen.
  const moving = nodeBounds({ ...row, matrix: { ...row.matrix, e: world.x, f: world.y } });
  const attraction = snapBounds(moving, entries, node, settings.nodeSnapThreshold, suppressed, excludedRoots);
  const localGrid = snapGridPoint(point, settings.gridSize);
  const grid = settings.gridType === 'isometric' ? snapGridPoint(world, settings.gridSize, 'isometric')
    : { x: p.a * localGrid.x + p.c * localGrid.y + p.e, y: p.b * localGrid.x + p.d * localGrid.y + p.f };
  const next = { x: attraction.guides.some(g => g.axis === 'x') ? world.x + attraction.dx : grid.x,
    y: attraction.guides.some(g => g.axis === 'y') ? world.y + attraction.dy : grid.y };
  return { position: parentDelta(p, next.x - p.e, next.y - p.f) ?? { ...point }, guides: attraction.guides };
}
