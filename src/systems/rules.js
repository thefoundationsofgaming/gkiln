import { resetVariableValues, conditionsPass, setVariable, changeVariable } from '../variables.js';
import { startMove, cancelMove } from './movement.js';
import { Node } from '../node.js';

/** Maximum births per play tree, including children and destroyed births. */
export const SPAWN_CAP = 500;
/** Default cooldown for each touch spawn rule, in milliseconds. */
export const TOUCH_SPAWN_COOLDOWN = 500;
const sessions = new WeakMap();

/** Build a detached action from a serialized node snapshot and optional controls. */
export function spawnAction(template, { x, y, cooldown } = {}) {
  return { kind: 'spawn', template: JSON.parse(JSON.stringify(template)),
    ...(x !== undefined && { x }), ...(y !== undefined && { y }),
    ...(cooldown !== undefined && { cooldown }) };
}

/** Create a serializable rule action targeting a stable sound catalog ID. */
export function playSoundAction(soundId, { cooldown } = {}) {
  if (typeof soundId !== 'string' || !soundId.trim()) throw new TypeError('Expected a sound ID');
  if (cooldown !== undefined && (!Number.isFinite(cooldown) || cooldown < 0)) {
    throw new RangeError('Invalid sound cooldown');
  }
  return { kind: 'playSound', soundId, ...(cooldown !== undefined && { cooldown }) };
}

/**
 * Apply attached when and then rules to a disposable play tree only.
 * Nodes and their rules run in tree and array order against the same touch snapshot.
 * @param {object} world Root of the play copy.
 * @param {Array<[object, object]>} pairs Touch pairs collected this frame.
 * @param {boolean} firstFrame True only on the first frame of play.
 * @param {{held: Set<string>, taps: string[]}} [keys] Shared keyboard snapshot for this frame.
 * @param {number} [dt=0] Elapsed simulation time in seconds.
 * @param {function(object): void} [scheduleSound] Receives detached playback cues.
 */
export function runRules(world, pairs, firstFrame, keys, dt = 0, scheduleSound) {
  if (firstFrame || !sessions.has(world)) {
    sessions.set(world, { count: 0, serial: 0, time: 0, last: new WeakMap(), timers: new WeakMap() });
    resetVariableValues(world);
  }
  const session = sessions.get(world);
  const elapsed = Number.isFinite(dt) ? Math.max(0, dt) * 1000 : 0;
  session.time += elapsed;
  const pending = [];
  let reserved;
  const positions = new Map();
  function locate(node, x, y) {
    const pos = node.transform.position;
    const here = { x: x + pos.x, y: y + pos.y };
    positions.set(node, here);
    for (const child of node.children) locate(child, here.x, here.y);
  }
  locate(world, 0, 0);
import { startMove, cancelMove } from './movement.js';
import { forgetOverlaps } from './collision.js';
import { Node } from '../node.js';

/** Maximum births per play tree, including children and destroyed births. */
export const SPAWN_CAP = 500;
/** Default cooldown for each touch spawn rule, in milliseconds. */
export const TOUCH_SPAWN_COOLDOWN = 500;
const sessions = new WeakMap();

/** Build a detached action from a serialized node snapshot and optional controls. */
export function spawnAction(template, { x, y, cooldown } = {}) {
  return { kind: 'spawn', template: JSON.parse(JSON.stringify(template)),
    ...(x !== undefined && { x }), ...(y !== undefined && { y }),
    ...(cooldown !== undefined && { cooldown }) };
}

/** Create a serializable rule action targeting a stable sound catalog ID. */
export function playSoundAction(soundId, { cooldown } = {}) {
  if (typeof soundId !== 'string' || !soundId.trim()) throw new TypeError('Expected a sound ID');
  if (cooldown !== undefined && (!Number.isFinite(cooldown) || cooldown < 0)) {
    throw new RangeError('Invalid sound cooldown');
  }
  return { kind: 'playSound', soundId, ...(cooldown !== undefined && { cooldown }) };
}

/**
 * Apply attached when and then rules to a disposable play tree only.
 * Nodes and their rules run in tree and array order against the same touch snapshot.
 * @param {object} world Root of the play copy.
 * @param {Array<[object, object]>} pairs Touch pairs collected this frame.
 * @param {boolean} firstFrame True only on the first frame of play.
 * @param {{held: Set<string>, taps: string[]}} [keys] Shared keyboard snapshot for this frame.
 * @param {number} [dt=0] Elapsed simulation time in seconds.
 * @param {function(object): void} [scheduleSound] Receives detached playback cues.
 */
export function runRules(world, pairs, firstFrame, keys, dt = 0, scheduleSound) {
  if (firstFrame || !sessions.has(world)) {
    sessions.set(world, { count: 0, serial: 0, time: 0, last: new WeakMap(), timers: new WeakMap() });
    resetVariableValues(world);
  }
  const session = sessions.get(world);
  const elapsed = Number.isFinite(dt) ? Math.max(0, dt) * 1000 : 0;
  session.time += elapsed;
  const pending = [];
  let reserved;
  const positions = new Map();
  function locate(node, x, y) {
    const pos = node.transform.position;
    const here = { x: x + pos.x, y: y + pos.y };
    positions.set(node, here);
    for (const child of node.children) locate(child, here.x, here.y);
  }
  locate(world, 0, 0);
  function spawn(rule, anchor) {
    const { when, then } = rule;
    const wait = then.cooldown ?? (when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0);
    if (session.time - (session.last.get(rule) ?? -Infinity) < wait || session.count >= SPAWN_CAP) return;
    const entries = [then.template];
    for (let i = 0; i < entries.length; i++) {
      if (session.count + entries.length > SPAWN_CAP) return;
      for (const child of entries[i].children) {
        if (session.count + entries.length >= SPAWN_CAP) return;
        entries.push(child);
      }
    }
    if (!reserved) {
      reserved = new Set();
      const collect = node => { reserved.add(node.id); node.children.forEach(collect); };
      collect(world);
    }
    // Allocate every ID before rebuilding so internal touch and behavior targets follow the clone.
    const ids = new Map();
    const fresh = new Map();
    for (const data of entries) {
      let id;
      do { id = 'spawn-' + (++session.serial); } while (reserved.has(id));
      reserved.add(id);
      fresh.set(data, id);
      if (data.id !== undefined) ids.set(data.id, id);
    }
    function build(data) {
      const node = new Node(data.name);
      node.id = fresh.get(data);
      for (const key of ['position', 'rotation', 'scale']) Object.assign(node.transform[key], data[key]);
      if (data.assetId !== undefined) node.assetId = data.assetId;
      if (data.shape) node.shape = { ...data.shape };
      node.behaviors = Object.fromEntries(data.behaviors.map(b => [b.kind, { ...b, ...(ids.has(b.target) && { target: ids.get(b.target) }) }]));
      node.rules = JSON.parse(JSON.stringify(data.rules));
      for (const { when } of node.rules) if (ids.has(when.target)) when.target = ids.get(when.target);
      for (const child of data.children) node.addChild(build(child));
      return node;
    }
    const born = build(then.template);
    const origin = positions.get(anchor);
    const rootPosition = positions.get(world);
    born.transform.position.x = origin.x - rootPosition.x + (then.x ?? 0);
    born.transform.position.y = origin.y - rootPosition.y + (then.y ?? 0);
    session.count += entries.length;
    session.last.set(rule, session.time);
    pending.push(born);
  }
  function playSound(rule) {
    const { when, then } = rule;
    const wait = then.cooldown ?? (when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0);
    if (session.time - (session.last.get(rule) ?? -Infinity) < wait) return;
    const sound = world.sounds?.find(entry => entry.id === then.soundId);
    if (!sound) return;
    session.last.set(rule, session.time);
    // Simulation time and the detached recipe are sufficient for any audio backend.
    scheduleSound?.({ sound: { ...sound }, time: session.time / 1000 });
  }
  const touches = new Map();
  for (const [a, b] of pairs) {
    if (!touches.has(a)) touches.set(a, []);
    if (!touches.has(b)) touches.set(b, []);
    touches.get(a).push(b);
    touches.get(b).push(a);
  }
  // Keep distinct presses queued between frames, even for the same key.
  const taps = new Map();
  for (const code of keys?.taps ?? []) taps.set(code, (taps.get(code) ?? 0) + 1);
  const destroyed = new Set();
  function visit(node) {
    if (destroyed.has(node)) return;
    for (const rule of node.rules ?? []) {
      if (destroyed.has(node)) break;
      const { when, then } = rule;
      const touched = when.kind === 'touch' && touches.get(node)?.find(other => when.target === 'anything' || other.id === when.target);
      const matches = when.kind === 'worldStart' ? firstFrame : touched;
      // Read the snapshot without consuming it so matching sibling rules also fire.
      let count = when.kind === 'key' && when.code ? (when.mode === 'held'
        ? Number(keys?.held.has(when.code) ?? false) : taps.get(when.code) ?? 0) : Number(Boolean(matches));
      if (when.kind === 'overlapBegins' || when.kind === 'overlapEnds') {
        // Consume the collision pass queue, never detect overlaps here.
        const queue = pairs.edges?.[when.kind === 'overlapBegins' ? 'begins' : 'ends'] ?? [];
        count = queue.filter(([a, b]) => {
          if (destroyed.has(a) || destroyed.has(b)) return false;
          const other = a === node ? b : b === node ? a : null;
          return other && (!when.name || other.name === when.name);
        }).length;
      }
      if (when.kind === 'every' || when.kind === 'after') {
        // Count scheduled boundaries, not frames. Failed conditions still consume
        // an event. Absolute deadlines prevent frame rounding from accumulating.
        const interval = when.seconds * 1000;
        let timer = session.timers.get(rule);
        if (!timer) {
          timer = { origin: firstFrame ? 0 : session.time - elapsed, fired: 0 };
          session.timers.set(rule, timer);
        }
        const due = Math.floor((session.time - timer.origin + 1e-7) / interval);
        count = Number.isFinite(interval) && interval > 0
          ? Math.max(0, (when.kind === 'after' ? Math.min(1, due) : due) - timer.fired) : 0;
        timer.fired += count;
      }
      for (let i = 0; i < count; i++) {
        if (destroyed.has(node)) break;
        // Recheck for each queued tap or timer tick, never cache a whole frame.
        if (!conditionsPass(world, rule.conditions)) continue;
        if (then.kind === 'setVariable') setVariable(world, then.variable, then.value);
        else if (then.kind === 'changeVariable') changeVariable(world, then.variable, then.value);
        else if (then.kind === 'spawn') spawn(rule, touched || node);
        else if (then.kind === 'playSound') playSound(rule);
        else if (['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo'].includes(then.kind)) startMove(node, then);
        else if (then.kind === 'destroy') {
          // Mark the entire subtree immediately, sweep after ordered dispatch.
          if (node !== world) {
            const mark = item => { destroyed.add(item); item.children.forEach(mark); };
            mark(node);
            forgetOverlaps(world, destroyed);
          }
        } else if (then.kind === 'changeColor') {
          if (node.shape) node.shape.color = then.color;
        } else {
          // Stop cancels pending position ownership as well as velocity.
          if (then.kind === 'stop') cancelMove(node);
          const movers = Object.values(node.behaviors ?? {}).filter(b => b.kind === 'drift' || b.kind === 'bounce');
          if (then.kind === 'push') {
            // Apply one impulse, not one per behavior, because movement sums them.
            node.behaviors ??= {};
            const mover = movers[0] ?? (node.behaviors.drift = { kind: 'drift', vx: 0, vy: 0 });
            mover.vx += then.vx;
            mover.vy += then.vy;
          } else for (const mover of movers) {
            if (then.kind === 'stop') mover.vx = mover.vy = 0;
            if (then.kind === 'reverse') { mover.vx = -mover.vx; mover.vy = -mover.vy; }
          }
        }
      }
    }
    for (const child of node.children) visit(child);
  }
  function sweep(parent) {
    for (let i = parent.children.length - 1; i >= 0; i--) {
      const child = parent.children[i];
      if (destroyed.has(child)) { parent.children.splice(i, 1); child.parent = null; }
      else sweep(child);
    }
  }
  visit(world);
  if (destroyed.size) sweep(world);
  // New nodes render immediately and enter movement, collision, and rules next frame.
  for (const born of pending) world.addChild(born);
}
  
