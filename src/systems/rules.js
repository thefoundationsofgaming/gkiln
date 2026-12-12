import { stringifyProjectData } from '../project-json.js';
import { Z_ACTIONS, executeZAction } from '../z-state-actions.js';
import { INPUT_TRIGGERS, inputTriggerEvents, copyTouchToVariables } from '../input.js';
import { SAVE_ACTIONS, executeSaveAction } from '../player-data.js';
import { TILE_ACTIONS, executeTileAction, copyTilemap } from '../tilemap.js';
import { copySprite, ANIMATION_ACTIONS, executeAnimationAction } from '../animation.js';
import { TEXT_ACTIONS, executeTextAction } from '../text-ui.js';
import { CAMERA_ACTIONS, executeCameraAction } from '../play-camera.js';
import { wakeBody } from '../sleep.js';
import { setNodeServoTarget, setNodeServoTuning } from '../servo-actions.js';
import { retireJoints, setAttachedJointMotorSpeed, copyJointRecipes, installJointRecipes, MAX_JOINTS } from '../joints.js';
import { copyCollisionFilter } from '../collision-layers.js';
import { copyCollisionParts } from '../collision-parts.js';
import { actionEntries, expandSequenceActions } from '../rule-authoring.js';
import { TARGETED_ACTIONS, copyActionTarget, resolveActionTargets } from './action-targets.js';
import { copyPositionToVariables, resetVariableValues, conditionsPass, setVariable, changeVariable, appendVariable } from '../variables.js';
import { startMove, cancelMove, retireMove, applyVelocityAction, readZState } from './movement.js';
import { forgetOverlaps, matchesOverlap } from './collision.js';
import { Node, copyTags } from '../node.js';
import { composeWorldTransform, transformZUpPoint, solveZUpVector } from '../transform.js';

/** Maximum births per play tree, including children and destroyed births. */
export const SPAWN_CAP = 500;
/** Default cooldown for each touch spawn rule, in milliseconds. */
export const TOUCH_SPAWN_COOLDOWN = 500;
const sessions = new WeakMap();

/**
 * Build the same detached spawn recipe used by the visual action editor.
 * Offsets remain relative to the owner, not absolute scene coordinates.
 * Omitted parent preserves additive root landing. A selector requests world-space
 * owner origin plus offsets, converted into each matching parent's local space.
 * @param {object} template Serialized subtree, including attached data.
 * atOwner chooses the actor rather than the touch anchor. Explicit space
 * opts into composed placement; omitted space keeps additive root landing.
 * Local offsets and initialVelocity use the actor full affine linear transform.
 * Drift is converted to birth-parent space once, then existing physics owns it.
 * Offsets and initial velocity are native XYZ in world or actor-local units.
 * @param {object} [options] x, y, z, cooldown, parent, atOwner, space, initialVelocity.
 * @returns {object} Detached serializable action with no implicit parent field.
 */
export function spawnAction(template, { x, y, z, cooldown, parent, atOwner, space, initialVelocity } = {}) {
  if (![x,y,z].every(n => n === undefined || Number.isFinite(n))) throw new TypeError('Spawn offsets require finite coordinates.');
  if (atOwner !== undefined && typeof atOwner !== 'boolean') throw new TypeError('Invalid spawn owner option');
  if (space !== undefined && !['local', 'world'].includes(space)) throw new TypeError('Invalid spawn space');
  if (initialVelocity !== undefined && (!initialVelocity || typeof initialVelocity !== 'object'
      || Array.isArray(initialVelocity) || ![initialVelocity.x, initialVelocity.y, initialVelocity.z].every(Number.isFinite))) {
    throw new TypeError('Spawn initial velocity requires finite X, Y and Z');
  }
  const selector = copyActionTarget(parent);
  // Validate before JSON copying can turn invalid numeric fields into null.
  const recipes = copyJointRecipes(template);
  // Capture the complete inherited recipe with lossless standard -0 tokens.
  const captured = JSON.parse(stringifyProjectData(template));
  if (recipes !== undefined) captured.jointRecipes = recipes;
  return { kind: 'spawn', template: captured,
    ...(x !== undefined && { x }), ...(y !== undefined && { y }), ...(z !== undefined && { z }),
    ...(cooldown !== undefined && { cooldown }),
    ...(atOwner !== undefined && { atOwner }), ...(space !== undefined && { space }),
    ...(initialVelocity !== undefined && { initialVelocity: { x: initialVelocity.x, y: initialVelocity.y, z: initialVelocity.z } }),
    ...(selector !== undefined && { parent: selector }) }; 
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
 * Execute one node-scoped action through the same core used by visual rules.
 * Conditions belong to the caller's owner and are not evaluated on recipients.
 * Destroy retires complete subtrees immediately; ordered rules defer detachment
 * until their pass ends so removing a sibling cannot skip the next owner.
 * @param {object} world Disposable play tree, never the authoring workspace.
 * @param {object} owner Rule owner, used when action.target is absent.
 * @param {object} action Transform or destroy definition with optional target.
 * @param {Set<object>} [retired] Internal rule-pass retirement set.
 * @returns {number} Number of live recipients that accepted the action.
 */
export function executeNodeAction(world, owner, action, retired) {
  if (!TARGETED_ACTIONS.includes(action?.kind)) return 0;
  const destroyed = retired ?? new Set();
  let count = 0;
  for (const target of resolveActionTargets(world, owner, action.target, destroyed)) {
    // An earlier parent match can retire a later descendant in this same list.
    if (destroyed.has(target)) continue;
    if (action.kind !== 'destroy') { count += Number(startMove(target, action, owner)); continue; }
    if (target === world) continue;
    const mark = node => {
      destroyed.add(node);
      retireMove(node);
      node.children.forEach(mark);
    };
    mark(target);
    count++;
  }
  if (action.kind === 'destroy' && destroyed.size) {
    forgetOverlaps(world, destroyed);
    retireJoints(world, destroyed);
    if (!retired) sweepDestroyed(world, destroyed);
  }
  return count;
}

/** Detach retired subtrees only after ordered dispatch has finished. */
function sweepDestroyed(parent, destroyed) {
  for (let i = parent.children.length - 1; i >= 0; i--) {
    const child = parent.children[i];
    if (destroyed.has(child)) { parent.children.splice(i, 1); child.parent = null; }
    else sweepDestroyed(child, destroyed);
  }
}

/**
 * Apply attached when and then rules to a disposable play tree only.
 * Nodes and their rules run in tree and array order against the same touch snapshot.
 * Group results gate each firing, which is consumed even when the group fails.
 * Append resolves brace templates here, after earlier writes in this same pass.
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
  let pendingJoints = 0;
  let reserved;
  const positions = new Map();
  // Snapshot all landing edges before any rule can jump or change a floor.
  const landings = new Set();
  function locate(node, x, y, z) {
    const pos = node.transform.position;
    const here = { x: x + pos.x, y: y + pos.y, z: z + pos.z };
    positions.set(node, here);
    if (readZState(node).landed) landings.add(node);
    for (const child of node.children) locate(child, here.x, here.y, here.z);
  }
  locate(world, 0, 0, 0);
  /** Resolve current composed matrices, including earlier same-pass writes. */
  function matrixOf(target) {
    function walk(node, parent) {
      const matrix = composeWorldTransform(parent, node.transform);
      if (node === target) return matrix;
      for (const child of node.children) {
        const found = walk(child, matrix);
        if (found) return found;
      }
      return null;
    }
    return walk(world, [1, 0, 0, 1, 0, 0]);
  }
  function spawn(rule, anchor, owner) {
    if (rule.then.atOwner) anchor = owner;
    const parents = rule.then.parent === undefined ? [world]
      : resolveActionTargets(world, anchor, rule.then.parent, destroyed);
    // Snapshot recipients before births so tag dispatch stays finite and ordered.
    let spawned = false;
    for (const parent of parents) spawned = spawnOne(rule, anchor, parent, owner) || spawned;
    if (spawned) session.last.set(rule.then, session.time);
  }
  function spawnOne(rule, anchor, parent, owner) {
    const { when, then } = rule;
    const wait = then.cooldown ?? (when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0);
    if (session.time - (session.last.get(rule.then) ?? -Infinity) < wait || session.count >= SPAWN_CAP) return;
    let landing, velocity;
    // Parent selection and local offsets choose semantics, never a schema chart.
    const composed = then.parent !== undefined || then.atOwner === true || then.space !== undefined;
    if (composed || then.initialVelocity !== undefined) {
      const origin = matrixOf(anchor), matrix = matrixOf(parent), actor = matrixOf(owner);
      if (!origin || !matrix || !actor) return;
      const basis = matrix.affine;
      // Points include origin translation. Velocity and offsets never do.
      const vector = point => then.space === 'local'
        ? transformZUpPoint(actor.affine, point, true) : point;
      const local = point => {
        const solved = solveZUpVector(basis, point);
        return solved.plane && (solved.depth !== null || point.y === 0)
          ? {x:solved.plane.x,y:solved.depth ?? 0,z:solved.plane.z} : null;
      };
      if (composed) {
        const offset = vector({x:then.x ?? 0,y:then.y ?? 0,z:then.z ?? 0});
        landing = local({x:origin.affine[3]+offset.x-basis[3],
          y:origin.affine[7]+offset.y-basis[7],z:origin.affine[11]+offset.z-basis[11]});
        if (!landing || !Object.values(landing).every(Number.isFinite)) return;
      }
      if (then.initialVelocity !== undefined) {
        const value = local(vector(then.initialVelocity));
        if (!value || !Object.values(value).every(Number.isFinite)) return;
        velocity = {kind:'drift',vx:value.x,vy:value.y,vz:value.z};
      }
    }
    const entries = [then.template];
    for (let i = 0; i < entries.length; i++) {
      if (session.count + entries.length > SPAWN_CAP) return;
      for (const child of entries[i].children) {
        if (session.count + entries.length >= SPAWN_CAP) return;
        entries.push(child);
      }
    }
    let recipes;
    try { recipes = copyJointRecipes(then.template) ?? []; }
    catch (error) { console.error('Spawn rejected: '+error.message); return; }
    // Like the subtree birth cap, joint capacity admits the whole birth or none.
    // Pending reservations prevent several same-pass births overbooking the pool.
    if ((world.joints?.length ?? 0)+pendingJoints+recipes.length > MAX_JOINTS) return;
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
    // Local captured keys are resolved only through this birth's allocation map.
    const names = new Set([...(world.joints ?? []),...pending.flatMap(p => p.joints)].map(j => j.name));
    // Preserve the established root-id:index:name namespace and colon collision rule.
    // Empty names stay empty, so spawning never makes an unnamed joint addressable.
    const jointNames = new Map();
    const joints = recipes.map((j,index) => {
      if (!j.name?.trim()) return {...j,a:{...j.a,nodeId:ids.get(j.a.nodeId)},b:{...j.b,nodeId:ids.get(j.b.nodeId)}};
      let name = fresh.get(then.template)+':'+index+':'+j.name;
      while (names.has(name)) name += ':';
      names.add(name);
      jointNames.set(j.name,name);
      return {...j,name,a:{...j.a,nodeId:ids.get(j.a.nodeId)},b:{...j.b,nodeId:ids.get(j.b.nodeId)}};
    });
    function build(data) {
      const node = new Node(data.name);
      node.id = fresh.get(data);
      if (data.kind === 'tilemap') {node.kind='tilemap';node.tilemap=copyTilemap(data.tilemap);}
      node.tags = copyTags(data.tags);
      // Spawn preserves authored admission settings just like project decode.
      if (data.queueDepthLimit !== undefined) node.queueDepthLimit = data.queueDepthLimit;
      for (const key of ['position', 'rotation', 'scale']) Object.assign(node.transform[key], data[key]);
      if (data.assetId !== undefined) node.assetId = data.assetId;
      if (data.sprite !== undefined) node.sprite=copySprite(data.sprite);
      if (data.shape) node.shape = { ...data.shape };
      // Spawn owns detached authored parts, never the template array.
      Object.assign(node,copyCollisionFilter(data));
      if (data.collisionParts !== undefined) node.collisionParts = copyCollisionParts(data.collisionParts);
      // Detach nested plain data so each birth owns its servo target, too.
      node.behaviors = Object.fromEntries(data.behaviors.map(b => [b.kind, { ...JSON.parse(stringifyProjectData(b)), ...(ids.has(b.target) && { target: ids.get(b.target) }) }]));
      node.rules = JSON.parse(stringifyProjectData(data.rules));
      // Remap only this recipe's internal joint references. Nested spawn templates
      // own their own namespaces and must not be traversed at this birth.
      for (const rule of node.rules) for (const action of actionEntries(rule.then)) {
        if (action.kind === 'copyZStateToVariable' && ids.has(action.nodeId)) action.nodeId=ids.get(action.nodeId);
        if (TILE_ACTIONS.includes(action.kind) && ids.has(action.map)) action.map=ids.get(action.map);
        if (action.kind === 'setJointMotorSpeed' && jointNames.has(action.jointName))
          action.jointName = jointNames.get(action.jointName);
      }
      for (const { when } of node.rules) if (ids.has(when.target)) when.target = ids.get(when.target);
      for (const child of data.children) node.addChild(build(child));
      return node;
    }
    const born = build(then.template);
    const origin = positions.get(anchor);
    const rootPosition = positions.get(world);
    // Unparented placement retains additive native coordinates, including depth.
    born.transform.position.x = landing?.x ?? origin.x - rootPosition.x + (then.x ?? 0);
    // Omitted depth offset preserves captured independent depth, as before.
    if (then.y !== undefined) born.transform.position.y = landing?.y ?? origin.y - rootPosition.y + then.y;
    born.transform.position.z = landing?.z ?? origin.z - rootPosition.z + (then.z ?? 0);
    // This is a birth-time assignment, never a per-frame acceleration or reset.
    if (velocity) born.behaviors.drift = velocity;
    session.count += entries.length;
    pendingJoints += joints.length;
    pending.push({ born, parent, joints });
    return true;
  }
  function playSound(rule) {
    const { when, then } = rule;
    const wait = then.cooldown ?? (when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0);
    if (session.time - (session.last.get(rule.then) ?? -Infinity) < wait) return;
    const sound = world.sounds?.find(entry => entry.id === then.soundId);
    if (!sound) return;
    session.last.set(rule.then, session.time);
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
      // Floor contact is a fixed-step edge. Sibling rules read the same edge,
      // and failed conditions consume their firing just like collision begins.
      if (when.kind === 'landed') count = Number(landings.has(node));
      if (when.kind === 'uiClick') count = (keys?.uiClicks ?? []).filter(id=>id===when.id).length;
      if (INPUT_TRIGGERS.includes(when.kind)) count = inputTriggerEvents(world,when).length;
      let collisionEvents;
      if (when.kind === 'collidesWith' || when.kind === 'separatesFrom') {
        collisionEvents = (pairs.collisionEdges?.[when.kind === 'collidesWith' ? 'begins' : 'ends'] ?? [])
          .filter(([a,b]) => {
            const other = a === node ? b : b === node ? a : null;
            return other && matchesOverlap(other,when);
          });
        count = collisionEvents.length;
      }
      if (when.kind === 'overlapBegins' || when.kind === 'overlapEnds') {
        // Consume the collision pass queue, never detect overlaps here.
        const queue = pairs.edges?.[when.kind === 'overlapBegins' ? 'begins' : 'ends'] ?? [];
        count = queue.filter(([a, b]) => {
          if (destroyed.has(a) || destroyed.has(b)) return false;
          const other = a === node ? b : b === node ? a : null;
          return other && matchesOverlap(other, when);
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
        // Earlier actions can retire a partner after this queue was counted.
        if (collisionEvents?.[i].some(partner => destroyed.has(partner))) continue;
        // A weak hit is spent, not deferred until an already touching frame.
        // Undefined sensor strength cannot satisfy an explicitly authored gate.
        if (when.kind === 'collidesWith' && when.minImpactSpeed !== undefined
            && !(collisionEvents[i].impactSpeed >= when.minImpactSpeed)) continue;
        // Recheck for each queued tap or timer tick, never cache a whole frame.
        if (!conditionsPass(world, rule.conditions, rule.conditionMode, node)) continue;
        // One gate consumes one event; each leaf action sees earlier writes.
        const actor = node;
        for (const step of expandSequenceActions(world, rule.then)) {
        if (destroyed.has(actor)) break;
        // Transform actions already resolve targets and retain actor ownership.
        // Other leaves use the same exact-name and tag discipline here.
        const recipients = step.kind === 'copyTouchToVariables' || step.kind === 'copyPositionToVariables' || SAVE_ACTIONS.includes(step.kind) || TEXT_ACTIONS.includes(step.kind) || CAMERA_ACTIONS.includes(step.kind) || ['setJointMotorSpeed','setServoTarget','setServoSpeed','setServoStrength'].includes(step.kind) || TARGETED_ACTIONS.includes(step.kind) ? [actor]
          : resolveActionTargets(world, actor, step.target, destroyed);
        for (const node of recipients) {
        const then = step;
        if (destroyed.has(node)) continue;
        // Sleep pauses movement, not rule evaluation or same-value motion writes.
        if (['push','stop','reverse'].includes(then.kind)) wakeBody(node,'rule motion write');
        // Save primitives are global leaves, once per consumed event, never per target.
        if (Z_ACTIONS.includes(then.kind)) executeZAction(world,node,then);
        else if (then.kind === 'copyPositionToVariables') copyPositionToVariables(world,then.nodeId,then.xVariable,then.yVariable,then.zVariable,then.multipliers);
        else if (SAVE_ACTIONS.includes(then.kind)) executeSaveAction(world,then);
        else if (then.kind === 'copyTouchToVariables') copyTouchToVariables(world,then.space,then.xVariable,then.yVariable,then.zVariable,then.multipliers);
        else if (TILE_ACTIONS.includes(then.kind)) executeTileAction(world,then,(name,value)=>setVariable(world,name,value));
        else if (ANIMATION_ACTIONS.includes(then.kind)) executeAnimationAction(world,node,then);
        else if (TEXT_ACTIONS.includes(then.kind)) executeTextAction(world,then);
        else if (CAMERA_ACTIONS.includes(then.kind)) executeCameraAction(world,then);
        else if (['setServoSpeed','setServoStrength'].includes(then.kind)) setNodeServoTuning(actor,then);
        else if (then.kind === 'setServoTarget') setNodeServoTarget(actor,then);
        else if (then.kind === 'setJointMotorSpeed') setAttachedJointMotorSpeed(world,actor,then);
        else if (then.kind === 'setVariable') setVariable(world, then.variable, then.value);
        else if (then.kind === 'appendVariable') {
          // A deferred template can become nonnumeric during play. Reject only this write.
          try { appendVariable(world, then.variable, then.value); } catch (error) {
            if (!(error instanceof TypeError)) throw error;
          }
        }
        else if (then.kind === 'changeVariable') changeVariable(world, then.variable, then.value);
        else if (then.kind === 'spawn') spawn({ when, then }, then.target === undefined ? touched || node : node, node);
        else if (then.kind === 'playSound') playSound({ when, then });
        else if (TARGETED_ACTIONS.includes(then.kind)) executeNodeAction(world, actor, then, destroyed);
        else if (then.kind === 'changeColor') {
          if (node.shape) node.shape.color = then.color;
        } else {
          // One validated core keeps direct code and ordered rule impulses identical.
          applyVelocityAction(node,then);
        }
        }
        }
      }
    }
    for (const child of node.children) visit(child);
  }
  visit(world);
  if (destroyed.size) sweepDestroyed(world, destroyed);
  // New nodes render immediately and enter movement, collision, and rules next frame.
  for (const { born, parent, joints } of pending) {
    // A later destroy in the same pass also retires births queued for that parent.
    if (destroyed.has(parent)) continue;
    parent.addChild(born);
    try { installJointRecipes(world,joints); }
    catch (error) {
      // Validated creation is transactional: no visible half-wired subtree.
      parent.children.splice(parent.children.indexOf(born),1);
      console.error('Spawn rejected: '+error.message);
    }
  }
}
