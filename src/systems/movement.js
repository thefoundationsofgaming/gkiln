/**
 * Behavior library. Saved records contain only parameters; transient phase and
 * starting scale belong to disposable play nodes, never to project JSON.
 */
const runtime = new WeakMap();

/**
 * Copy and validate one supported behavior record for code and inspector edits.
 * @param {object} data Plain behavior settings.
 * @returns {object|null} Detached parameters, or null for invalid settings.
 */
export function copyBehavior(data) {
  const { kind, vx, vy, speed, turn, target, distance, amount } = data ?? {};
  const nonnegative = n => Number.isFinite(n) && n >= 0;
  if (kind === 'drift' || kind === 'bounce') {
    return [vx, vy].every(Number.isFinite) ? { kind, vx, vy } : null;
  }
  if (!nonnegative(speed)) return null;
  if (kind === 'wander' && nonnegative(turn)) return { kind, speed, turn };
  if (kind === 'pulse' && nonnegative(amount) && amount < 1) return { kind, speed, amount };
  if (typeof target !== 'string') return null;
  if (kind === 'seek') return { kind, target, speed };
  if (kind === 'follow' && nonnegative(distance)) return { kind, target, speed, distance };
  return null;
}

/**
 * Movement is the first entry in the frame's printed order: movement, collision, rules, render.
 * Each system gets a separate pass over the ordered scene tree and does one job.
 * This pass reads attached behavior data and updates preview transforms only.
 * The preview world is fixed at the launch canvas backing size, 960 by 600 world
 * units. CSS resizing does not move its walls. Bounds assume editor-authored
 * transforms (translation only); imported scaling and rotation are not modeled.
 * @param {import('../node.js').Node} world Root of the disposable scene tree.
 * @param {number} dt Elapsed time in seconds.
 */
export function update(world, dt) {
  if (!(dt > 0) || !Number.isFinite(dt)) return;

  // Capture target positions before anyone moves so traversal order cannot bias pursuit.
  const targets = new Map();
  function index(node, x, y) {
    x += node.transform.position.x;
    y += node.transform.position.y;
    if (node.id) targets.set(node.id, { node, x, y });
    for (const child of node.children) index(child, x, y);
  }
  index(world, 0, 0);

  function visit(node, parentX, parentY) {
    const p = node.transform.position;
    for (const behavior of Object.values(node.behaviors ?? {})) {
      // A glide owns XY until it lands; pulse may still animate scale.
      if (glides.has(node) && behavior.kind !== 'pulse') continue;
      if (behavior.kind !== 'drift' && behavior.kind !== 'bounce') {
        applyBehavior(node, behavior, dt, targets, parentX, parentY);
        continue;
      }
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
    advanceMove(node, dt);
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

/**
 * Apply one library behavior in the movement pass. Pulse updates scale here
 * alongside position so downstream systems see the same frame transform.
 * Pursuit uses translated world origins, matching the preview movement bounds.
 */
function applyBehavior(node, data, dt, targets, parentX, parentY) {
  const { position, scale } = node.transform;
  if (data.kind === 'seek' || data.kind === 'follow') {
    const target = targets.get(data.target);
    if (!target || target.node === node) return;
    const dx = target.x - parentX - position.x;
    const dy = target.y - parentY - position.y;
    const gap = Math.hypot(dx, dy);
    const step = Math.min(data.speed * dt, gap - (data.distance ?? 0));
    // Follow trails behind: it does not push away when already inside the gap.
    if (step > 0) {
      position.x += dx / gap * step;
      position.y += dy / gap * step;
    }
    return;
  }
  if (data.kind !== 'wander' && data.kind !== 'pulse') return;
  if (!runtime.has(node)) runtime.set(node, { elapsed: 0, baseX: scale.x, baseY: scale.y });
  const state = runtime.get(node);
  if (data.kind === 'wander') {
    // Sample a smooth deterministic heading at the midpoint of the frame.
    const heading = Math.PI * Math.sin((state.wander ?? 0) * data.turn + dt * data.turn / 2);
    position.x += Math.cos(heading) * data.speed * dt;
    position.y += Math.sin(heading) * data.speed * dt;
    state.wander = (state.wander ?? 0) + dt;
  } else {
    state.elapsed += dt;
    const factor = 1 + data.amount * Math.sin(2 * Math.PI * data.speed * state.elapsed);
    scale.x = state.baseX * factor;
    scale.y = state.baseY * factor;
  }
}

/**
 * Timed local-position actions share this DOM-free movement pass with rules.
 * Weak keys keep elapsed time and endpoints outside all project snapshots.
 */
const glides = new WeakMap();
export const MOVE_EASINGS = Object.freeze(['linear', 'ease-in', 'ease-out', 'smooth']);

/**
 * Validate and detach a serializable move definition for both authoring doors.
 * @param {object} data Action with local coordinates, seconds and easing.
 * @returns {object|null} Supported plain settings, or null without mutation.
 */
export function copyMoveAction(data) {
  const { kind, seconds, easing } = data ?? {};
  if (!['moveBy', 'moveTo'].includes(kind) || !Number.isFinite(seconds)
      || seconds < 0 || !MOVE_EASINGS.includes(easing)) return null;
  const axes = kind === 'moveBy' ? ['dx', 'dy'] : ['x', 'y'];
  if (!axes.every(key => Number.isFinite(data[key]))) return null;
  return { kind, [axes[0]]: data[axes[0]], [axes[1]]: data[axes[1]], seconds, easing };
}

/**
 * Start or replace a rule owner's glide from its current local position.
 * Invalid input leaves the previous glide alone. Zero seconds writes instantly.
 * @param {object} node Disposable play node, never the editing workspace.
 * @param {object} definition Serializable move settings.
 * @returns {boolean} Whether the action was accepted.
 */
export function startMove(node, definition) {
  const action = copyMoveAction(definition);
  if (!node?.transform || !action) return false;
  const p = node.transform.position;
  const x = action.kind === 'moveBy' ? p.x + action.dx : action.x;
  const y = action.kind === 'moveBy' ? p.y + action.dy : action.y;
  if (![p.x, p.y, x, y].every(Number.isFinite)) return false;
  glides.delete(node);
  if (action.seconds === 0) Object.assign(p, { x, y });
  else glides.set(node, { fromX: p.x, fromY: p.y, x, y,
    seconds: action.seconds, easing: action.easing, elapsed: 0 });
  return true;
}

/** Cancel a node's pending glide, keeping its current position. */
export function cancelMove(node) { return glides.delete(node); }

/** Find only in the supplied play tree, never in an editor-global registry. */
function moveById(world, id, action) {
  if (typeof id !== 'string' || !id) return false;
  function find(node) {
    if (node.id === id) return node;
    for (const child of node.children) { const found = find(child); if (found) return found; }
  }
  const node = find(world);
  return node ? startMove(node, action) : false;
}

/**
 * Glide by an offset in local parent space through the same core as rules.
 * @param {object} world Disposable play root advanced by update(world, dt).
 * @param {string} id Stable node ID in that tree.
 * @param {{dx:number,dy:number,seconds:number,easing?:string}} options Move settings.
 * @returns {boolean} Whether a matching node accepted the move.
 */
export function moveBy(world, id, { dx, dy, seconds, easing = 'linear' }) {
  return moveById(world, id, { kind: 'moveBy', dx, dy, seconds, easing });
}

/**
 * Glide to an absolute local position, not a world-space position.
 * @param {object} world Disposable play root advanced by update(world, dt).
 * @param {string} id Stable node ID in that tree.
 * @param {{x:number,y:number,seconds:number,easing?:string}} options Move settings.
 * @returns {boolean} Whether a matching node accepted the move.
 */
export function moveTo(world, id, { x, y, seconds, easing = 'linear' }) {
  return moveById(world, id, { kind: 'moveTo', x, y, seconds, easing });
}

/** Advance from captured endpoints, avoiding accumulated interpolation error. */
function advanceMove(node, dt) {
  const glide = glides.get(node);
  if (!glide) return;
  glide.elapsed = Math.min(glide.seconds, glide.elapsed + dt);
  const t = glide.elapsed / glide.seconds;
  const u = glide.easing === 'ease-in' ? t * t
    : glide.easing === 'ease-out' ? t * (2 - t)
    : glide.easing === 'smooth' ? t * t * (3 - 2 * t) : t;
  // Assign exact endpoints on completion, even for extreme coordinate ranges.
  Object.assign(node.transform.position, t === 1 ? { x: glide.x, y: glide.y }
    : { x: glide.fromX * (1 - u) + glide.x * u, y: glide.fromY * (1 - u) + glide.y * u });
  if (t === 1) glides.delete(node);
}
