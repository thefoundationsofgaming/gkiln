import { stringifyProjectData } from '../project-json.js';
import { copySleep, beginSleepFrame, isSleeping, countSleepWork, wakeBody } from '../sleep.js';
import { rotateAboutMassCenter, angularPivot, usesMassCenter } from '../mass-properties.js';
import { applyJointForces, solveDistanceJoints } from '../joints.js';
import { composeWorldTransform, worldTransformAffine, solveZUpVector } from '../transform.js';
import { beginOneWayPass, capturePhysicsFrame } from './collision.js';
import { copyActionTarget, resolveActionTargets } from './action-targets.js';
/**
 * Behavior library. Saved records contain only parameters; transient phase and
 * starting scale belong to disposable play nodes, never to project JSON.
 */
const runtime = new WeakMap();
// Floor contact is disposable play state, never an authored grounded flag.
const groundContacts = new WeakMap();

/**
 * Copy and validate one supported behavior record for code and inspector edits.
 * Optional boolean physics.rotationalSweep enables bounded intermediate arc tests.
 * Absence and false preserve the existing collision path and serialized absence.
 * Optional boolean physics.traction couples spin and Drift at resolved contacts.
 * It is inert unless angularResponse is true; absence preserves legacy records.
 * Optional physics.rollingResistance is false or a positive finite rolling
 * deceleration in world units per second squared. It needs active traction;
 * absence stays absent through capture, spawn and project round trips.
 * Optional physics.centerOfMass selects the computed pivot when angularResponse
 * is true. Gravity and the position servo translate that center without torque.
 * Optional physics.angularResponse opts into rotation; finite spin
 * is radians per second. Missing fields stay absent for legacy byte parity.
 * Spin advances after all linear behaviors and before transform glides.
 * Optional boolean physics.sensor disables every collision response, not motion
 * or gravity. Optional boolean physics.oneWay gates solid response to local top.
 * Preserve absence so legacy serialized records remain unchanged.
 * @param {object} data Plain behavior settings.
 * @returns {object|null} Detached parameters, or null for invalid settings.
 */
export function copyBehavior(data) {
  const { kind, vx, vy, vz, speed, turn, target, distance, amount } = data ?? {};
  // Collision owns impulses; movement alone integrates opted-in spin.
  if (kind === 'physics') {
    const { mass = 1, bounce = 0, friction = 0, gravityScale, sensor, oneWay, angularResponse, traction, rollingResistance, centerOfMass, spin, positionServo, sleep, rotationalSweep, groundHeight, groundAxis } = data;
    const servo = copyPositionServo(positionServo);
    const rest = copySleep(sleep);
    return (groundAxis === undefined || ['x','y','z'].includes(groundAxis))
      && (groundHeight === undefined || Number.isFinite(groundHeight))
      && (rotationalSweep === undefined || typeof rotationalSweep === 'boolean')
      && rest !== null && servo !== null && (centerOfMass === undefined || typeof centerOfMass === 'boolean')
      && (rollingResistance === undefined || rollingResistance === false
        || (Number.isFinite(rollingResistance) && rollingResistance > 0))
      && (traction === undefined || typeof traction === 'boolean')
      && (angularResponse === undefined || typeof angularResponse === 'boolean')
      && (spin === undefined || Number.isFinite(spin))
      && (oneWay === undefined || typeof oneWay === 'boolean')
      && (sensor === undefined || typeof sensor === 'boolean')
      && (gravityScale === undefined || Number.isFinite(gravityScale))
      && Number.isFinite(mass) && mass > 0
      && [bounce, friction].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
      ? { kind, mass, bounce, friction, ...(gravityScale !== undefined && { gravityScale }),
        ...(sensor !== undefined && { sensor }),
        ...(groundHeight !== undefined && { groundHeight }),
        ...(groundAxis !== undefined && { groundAxis }),
        ...(rotationalSweep !== undefined && { rotationalSweep }),
        ...(angularResponse !== undefined && { angularResponse }),
        ...(centerOfMass !== undefined && { centerOfMass }),
        ...(traction !== undefined && { traction }),
        ...(rollingResistance !== undefined && { rollingResistance }),
        ...(positionServo !== undefined && { positionServo: servo }),
        ...(sleep !== undefined && { sleep: rest }),
        ...(spin !== undefined && { spin }),
        ...(oneWay !== undefined && { oneWay }) } : null;
  }
  const nonnegative = n => Number.isFinite(n) && n >= 0;
  if (kind === 'drift' || kind === 'bounce') {
    return [vx, vy].every(Number.isFinite) && (vz === undefined || Number.isFinite(vz))
      ? { kind, vx, vy, ...(vz !== undefined && { vz }) } : null;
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
 * Validate and detach an optional position servo. Absent targetSpace is world.
 * Optional targetAnchor selects origin (default) or com independently of space.
 * COM uses the active mass pivot; without enabled COM it is exactly the origin.
 * Local coordinates use the parent frame, including its full rotation and scale.
 * Speed is world units per second; strength is world units per second squared.
 * Absence stays absent. Both authoring doors reject invalid data atomically.
 * @param {object|undefined} value Plain authored settings.
 * @returns {object|undefined|null} Detached settings, absent, or invalid.
 */
export function copyPositionServo(value) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object') return null;
  const { enabled = false, target, speed = 120, strength = 360, targetSpace, targetAnchor } = value;
  if ((targetAnchor !== undefined && !['origin','com'].includes(targetAnchor))
      || (targetSpace !== undefined && !['world','local'].includes(targetSpace))
      || typeof enabled !== 'boolean' || !target
      || ![target.x,target.y,target.z].every(Number.isFinite)
      || !Number.isFinite(speed) || speed <= 0
      || !Number.isFinite(strength) || strength <= 0) return null;
  return { enabled, target: { x:target.x,y:target.y,z:target.z }, speed, strength,
    ...(targetSpace !== undefined && {targetSpace}),
    ...(targetAnchor !== undefined && {targetAnchor}) };
}

const servoWarnings = new WeakSet();
/**
 * Steer the selected body point, without torque, before linear motion.
 * COM spin leaves the aim point fixed while the origin orbits. Translation uses
 * the same Drift channel for both points; no angular velocity is ever written.
 * Incoming Drift includes external impulses. Limit the world velocity change,
 * not external forces: an excessive push necessarily yields before returning.
 * The braking envelope reserves this step plus continuous stopping distance.
 * It never borrows braking time from an unknown next frame. Landing converges
 * to floating-point tolerance without a position snap or velocity reset.
 * A moving parent relocates the origin first; only relative Drift is controlled.
 * @param {object} node Live body. @param {number[]} parent Composed parent matrix.
 * @param {number} dt Positive finite step, in seconds.
 */
function steerPosition(node,parent,dt) {
  const physics = node.kind === 'text' || node.shape?.kind === 'text' ? null : node.behaviors?.physics, servo = physics?.positionServo;
  if (!servo?.enabled) return;
  const affine = worldTransformAffine(parent);
  const a = affine[0], b = -affine[8], c = -affine[2], d = affine[10];
  const px = affine[3], py = -affine[11], det = a*d-b*c;
  if (!det) {
    // Follow impossible joint actions: explain the no-op, once per live body.
    if (!servoWarnings.has(node)) {
      console.warn('Position servo: immovable node is a no-op.');
      servoWarnings.add(node);
    }
    return;
  }
  if (glides.get(node)?.position) return;
  const p = node.transform.position;
  // The parent matrix is composed by composeWorldTransform after parent motion,
  // the same full affine path used by COM. Identity makes parentless local world.
  // Resolve every pass; never cache a moving mark or change legacy arithmetic.
  const target = servo.targetSpace === 'local'
    ? {x:a*servo.target.x-c*servo.target.z+px,z:-(b*servo.target.x-d*servo.target.z+py)}
    : servo.target;
  // Only enabled COM opts into new arithmetic. Keep legacy and COM-off exact.
  // Compose through every ancestor, just as the mass pivot used by spin does.
  const aim = servo.targetAnchor === 'com' && usesMassCenter(node)
    ? angularPivot(node,composeWorldTransform(parent,node.transform)) : null;
  const dx = target.x-(aim ? aim[0] : a*p.x-c*p.z+px);
  const dy = -target.z-(aim ? aim[1] : b*p.x-d*p.z+py);
  const distance = Math.hypot(dx,dy), kick = servo.strength*dt;
  const drift = node.behaviors.drift ?? {kind:'drift',vx:0,vy:0,vz:0};
  // Work in the projected X/-Z plane to retain the braking arithmetic order.
  // Canonical Y is independent depth and is not steered by this planar servo.
  const vx = a*drift.vx-c*(drift.vz ?? 0), vy = b*drift.vx-d*(drift.vz ?? 0);
  // Solve u*dt + u*u/(2*strength) <= distance. The rational form avoids
  // cancellation near the mark, and remains safe when the next dt shrinks.
  const energy = 2*servo.strength*distance;
  const approach = Math.min(servo.speed,
    distance ? energy/(Math.sqrt(energy+kick*kick)+kick) : 0);
  const tx = distance ? dx/distance*approach : 0;
  const ty = distance ? dy/distance*approach : 0;
  const change = Math.hypot(tx-vx,ty-vy);
  const fraction = change ? Math.min(1,kick/change) : 0;
  const x = vx+(tx-vx)*fraction, y = vy+(ty-vy)*fraction;
  // Both servo and gravity invert the canonical parent, not a second geometry.
  const local = solveZUpVector(affine,{x,y:0,z:-y}).plane;
  const lx = local.x, lz = local.z;
  if ([lx,lz].every(Number.isFinite)) node.behaviors.drift = {...drift,vx:lx,vz:lz};
}

/**
 * Validate an optional world-space acceleration vector. Missing data means off.
 * @param {object|undefined} value Project gravity in world units per second squared.
 * @returns {object|undefined} Detached finite XYZ vector, preserving absence.
 */
export function copyGravity(value) {
  if (value === undefined) return undefined;
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)
      || (value.z !== undefined && !Number.isFinite(value.z))) {
    throw new TypeError('Gravity requires finite X and Y.');
  }
  return { x:value.x, y:value.y, ...(value.z !== undefined && { z:value.z }) };
}

/** Set project gravity atomically; undefined restores absent, off behavior. */
export function setGravity(world,value) {
  const copied = copyGravity(value);
  if (copied === undefined) delete world.gravity;
  else world.gravity = copied;
  return true;
}

/**
 * Apply world acceleration before movement, in parent-before-child order.
 * Drift is parent-local, so invert the composed parent linear transform.
 * Singular parents cannot represent the world vector and receive no impulse.
 * Zero gravity and zero scale create no Drift and preserve old scenes exactly.
 * @param {object} world Live root. @param {number} dt Fixed play step seconds.
 */
function applyGravity(world,dt) {
  const gravity = copyGravity(world.gravity);
  if (!gravity || !(dt > 0) || !Number.isFinite(dt) || (!gravity.x && !gravity.y && !gravity.z)) return;
  function visit(node,parent) {
    const physics = node.kind === 'text' || node.shape?.kind === 'text' ? null : node.behaviors?.physics;
    const scale = physics?.gravityScale ?? 1;
    const affine = worldTransformAffine(parent);
    // Authored acceleration and local velocity are both canonical XYZ.
    // Solve once through the canonical parent, without an old-chart bridge.
    const local = solveZUpVector(affine,{
      x:gravity.x*scale*dt, y:gravity.y*scale*dt, z:(gravity.z ?? 0)*scale*dt,
    });
    if (!isSleeping(node) && physics?.kind === 'physics' && scale
        && (local.plane || (gravity.y && affine[5]))) {
      const drift = node.behaviors.drift ?? { kind:'drift',vx:0,vy:0 };
      const vx = drift.vx+(local.plane?.x ?? 0);
      const dy = gravity.y && affine[5] ? local.depth : 0;
      const vy = drift.vy + dy;
      // A collapsed independent subspace cannot accept an impulse. Absent or
      // zero depth acceleration must not materialize a velocity field.
      const dz = local.plane?.z ?? 0;
      const vz = (drift.vz ?? 0) + dz;
      // Reject an unrepresentable impulse instead of poisoning future frames.
      if ([vx,vy,vz].every(Number.isFinite)) {
        node.behaviors.drift = { ...drift, vx, vy,
          ...((drift.vz !== undefined || dz) && { vz }) };
      }
    }
    const matrix = composeWorldTransform(parent,node.transform);
    for (const child of node.children) visit(child,matrix);
  }
  visit(world,[1,0,0,1,0,0]);
}

/**
 * Read detached selected local motion and the latest world support contact.
 * Optional axis is ordinary XYZ channel data; absent axis selects native Z.
 * Ground height is opt-in ordinary physics data. Absence never creates a floor.
 * Landing is a one-step falling-contact edge, not an authored or consumed flag.
 * @param {object} node Live node. @returns {object} Read-only-by-copy diagnostics.
 */
export function readZState(node, axis = 'z') {
  if (!['x','y','z'].includes(axis)) return null;
  const contact = groundContacts.get(node);
  const movers = Object.values(node.behaviors ?? {}).filter(b => b.kind === 'drift' || b.kind === 'bounce');
  return { z:node.transform.position[axis], velocity:movers.reduce((v,b)=>v+(b['v'+axis] ?? 0),0),
    groundHeight:node.behaviors?.physics?.groundHeight,
    grounded:contact?.grounded ?? false, landed:contact?.landed ?? false };
}

/** Set a finite selected local position through the shared wake boundary. */
export function setZPosition(node, z, axis = 'z') {
  if (!node?.transform || !Number.isFinite(z) || !['x','y','z'].includes(axis)) return false;
  node.transform.position[axis] = z;
  groundContacts.delete(node);
  wakeBody(node,'Z position write');
  return true;
}

/** Replace one summed local velocity channel; other channels stay untouched. */
export function setZVelocity(node, vz, axis = 'z') {
  if (!node?.transform || !Number.isFinite(vz) || !['x','y','z'].includes(axis)) return false;
  node.behaviors ??= {};
  const movers = Object.values(node.behaviors).filter(b => b.kind === 'drift' || b.kind === 'bounce');
  const first = movers[0] ?? (node.behaviors.drift = {kind:'drift',vx:0,vy:0});
  const key = 'v'+axis;
  for (const mover of movers) if (mover[key] !== undefined) mover[key] = 0;
  first[key] = vz;
  groundContacts.delete(node);
  wakeBody(node,'Z velocity write');
  return true;
}

/** Set or remove a selected world support plane with no hidden default floor. */
export function setGroundHeight(node, height, axis) {
  if (axis !== undefined && !['x','y','z'].includes(axis)) return false;
  if (node?.behaviors?.physics?.kind !== 'physics' || (height !== undefined && !Number.isFinite(height))) return false;
  if (height === undefined) delete node.behaviors.physics.groundHeight;
  else node.behaviors.physics.groundHeight = height;
  if (axis === undefined) delete node.behaviors.physics.groundAxis;
  else node.behaviors.physics.groundAxis = axis;
  groundContacts.delete(node);
  wakeBody(node,'ground height write');
  return true;
}

/**
 * Read a world support coordinate without multiplying an absent subspace by zero.
 * The planar sum retains its established evaluation order and signed-zero path.
 * @param {number[]} affine Parent affine. @param {object} p Local position.
 * @param {string} axis Ordinary world support axis. @returns {number} Coordinate.
 */
function supportCoordinate(affine, p, axis) {
  if (axis === 'y') return affine[7] + p.y * affine[5];
  const row = axis === 'x' ? 0 : 8;
  return affine[row+3] + affine[row]*p.x + p.z*affine[row+2];
}

/**
 * Resolve an explicitly authored axis-aligned support plane, never body stacking.
 * groundAxis is ordinary geometry data, default Z. A collapsed selected subspace
 * cannot represent a correction and consumes neither motion nor a landing edge.
 * Existing planar collider support remains a separate downstream pass.
 */
function resolveGround(node, parent, before) {
  const physics = node.behaviors?.physics;
  const height = physics?.groundHeight;
  const axis = physics?.groundAxis ?? 'z';
  const affine = worldTransformAffine(parent);
  const unit = {x:0,y:0,z:0}; unit[axis] = 1;
  const inverse = solveZUpVector(affine,unit);
  const representable = axis === 'y' ? affine[5] !== 0 : !!inverse.plane;
  const previous = groundContacts.get(node);
  const contact = {grounded:false,landed:false};
  groundContacts.set(node,contact);
  if (!Number.isFinite(height) || !representable || physics.sensor === true) return;
  const p = node.transform.position;
  const movers = Object.values(node.behaviors ?? {}).filter(b => b.kind === 'drift' || b.kind === 'bounce');
  const row = axis === 'x' ? 0 : 8;
  const speed = mover => axis === 'y' ? affine[5]*mover.vy
    : affine[row]*mover.vx + affine[row+2]*(mover.vz ?? 0);
  // Independent support sums local speeds before scaling, matching its direct
  // scalar affine contract without changing rounding or signed-zero results.
  const velocity = axis === 'y' ? movers.reduce((v,mover)=>v+mover.vy,0)*affine[5]
    : movers.reduce((v,mover)=>v+speed(mover),0);
  const heightNow = supportCoordinate(affine,p,axis);
  if (velocity <= 0 && before >= height && heightNow <= height) {
    const displacement = {...unit}; displacement[axis] = height-heightNow;
    const correction = solveZUpVector(affine,displacement);
    if (axis === 'y') p.y = (height-affine[7])/affine[5];
    else { p.x += correction.plane.x; p.z += correction.plane.z; }
    // Cancel only the normal component. Tangential channels stay untouched.
    for (const mover of movers) {
      const normal = {...unit}; normal[axis] = speed(mover);
      const stop = solveZUpVector(affine,normal);
      if (axis === 'y') mover.vy = 0;
      else {
        mover.vx -= stop.plane.x;
        if (mover.vz !== undefined || stop.plane.z) mover.vz = (mover.vz ?? 0)-stop.plane.z;
      }
    }
    contact.grounded = true;
    // Resting gravity support is not a falling edge. The edge lasts one step.
    contact.landed = velocity < 0 && before > height && !previous?.grounded;
  }
}

/**
 * Apply the shared velocity action used by rules and direct code.
 * Optional Z is authored only when supplied. Stop and reverse retain absence.
 * Validation precedes every write so invalid impulses cannot partly apply.
 * @param {object} node Live recipient. @param {object} action Push, stop or reverse.
 * @returns {boolean} Whether the action was accepted.
 */
export function applyVelocityAction(node, action) {
  if (!node?.transform || !['push','stop','reverse'].includes(action?.kind)) return false;
  if (action.kind === 'push' && (![action.vx,action.vy].every(Number.isFinite)
      || (action.vz !== undefined && !Number.isFinite(action.vz)))) return false;
  wakeBody(node,'velocity action');
  const movers = Object.values(node.behaviors ?? {}).filter(b => b.kind === 'drift' || b.kind === 'bounce');
  if (action.kind === 'push') {
    node.behaviors ??= {};
    const first = movers[0] ?? (node.behaviors.drift = {kind:'drift',vx:0,vy:0});
    first.vx += action.vx; first.vy += action.vy;
    if (action.vz !== undefined) first.vz = (first.vz ?? 0)+action.vz;
  } else {
    if (action.kind === 'stop') cancelMove(node);
    for (const mover of movers) {
      if (action.kind === 'stop') {
        mover.vx = mover.vy = 0;
        if (mover.vz !== undefined) mover.vz = 0;
      } else {
        mover.vx = -mover.vx; mover.vy = -mover.vy;
        if (mover.vz !== undefined) mover.vz = -mover.vz;
      }
    }
  }
  groundContacts.delete(node);
  return true;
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

  beginSleepFrame(world,dt,node=>glides.has(node));
  // Snapshot composed geometry before any parent or child movement changes it.
  capturePhysicsFrame(world);
  // Springs sample the incoming Drift, before this frame's gravity kick.
  // Both force contributions then share ordinary semi-implicit movement.
  applyJointForces(world,dt);
  applyGravity(world,dt);

  // Capture target positions before anyone moves so traversal order cannot bias pursuit.
  const targets = new Map();
  function index(node, x, y) {
    x += node.transform.position.x;
    y += node.transform.position.z;
    if (node.id) targets.set(node.id, { node, x, y });
    for (const child of node.children) index(child, x, y);
  }
  index(world, 0, 0);

  function visit(node, parentX, parentY, parent) {
    countSleepWork(world,node);
    const p = node.transform.position;
    const affine = worldTransformAffine(parent);
    const beforeZ = supportCoordinate(affine,p,node.behaviors?.physics?.groundAxis ?? 'z');
    if (!isSleeping(node)) {
    steerPosition(node,parent,dt);
    for (const behavior of Object.values(node.behaviors ?? {})) {
      // Each channel owns only its property until the next pass after landing.
      const channels = glides.get(node);
      if (behavior.kind === 'pulse' ? channels?.scale : channels?.position) continue;
      if (behavior.kind !== 'drift' && behavior.kind !== 'bounce') {
        applyBehavior(node, behavior, dt, targets, parentX, parentY);
        continue;
      }
      // Positions and velocities share one parent-local XYZ contract here.
      // Authored chart transport belongs at admission, never inside movement.
      const next = integrateZUpVelocity(p, {
        vx:behavior.vx,vy:behavior.vy,vz:behavior.vz ?? 0,
      },dt);
      p.x = next.x; p.y = next.y; p.z = next.z;
      if (behavior.kind === 'bounce') {
        const shape = node.shape;
        const rx = shape?.kind === 'circle' ? shape.r : (shape?.w ?? 0) / 2;
        const ry = shape?.kind === 'circle' ? shape.r : (shape?.h ?? 0) / 2;
        bounceAxis(p, 'x', behavior, 'vx', parentX, rx, 960);
        bounceAxis(p, 'z', behavior, 'vz', parentY, ry, 600, -1);
      }
    }
    // Fixed order: linear behaviors, spin, authored transform glides.
    // Rotation glides retain final movement authority over their channel.
    const physics = node.kind === 'text' || node.shape?.kind === 'text' ? null : node.behaviors?.physics;
    if (physics?.angularResponse === true && Number.isFinite(physics.spin) && physics.spin) {
      const angle = node.transform.rotation.y + physics.spin * dt;
      if (Number.isFinite(angle)) rotateAboutMassCenter(node,angle);
    }
    advanceMove(node, dt);
    }
    // Ground resolves after all local movement, before existing planar contacts.
    resolveGround(node,parent,beforeZ);
    // Carry the updated parent origin so child walls are in world coordinates.
    const matrix = composeWorldTransform(parent,node.transform);
    for (const child of node.children) visit(child, parentX + p.x, parentY + p.z, matrix);
  }
  visit(world, 0, 0, [1,0,0,1,0,0]);
  // Rigid constraints project before collision so walls retain final authority.
  solveDistanceJoints(world,dt);
}

/** Fold overshoot back into the interval, even after multiple wall crossings. */
function bounceAxis(p, axis, behavior, speed, origin, radius, size, direction = 1) {
  // Viewport walls are screen-projected bounds, not authored axis transport.
  const min = Math.min(radius, size / 2);
  const span = size - 2 * min;
  if (span === 0) {
    // A shape wider than the viewport cannot fit; keep it centered instead.
    p[axis] = direction*min - origin;
    return;
  }
  const period = 2 * span;
  const travel = direction*(p[axis] + origin) - min;
  const phase = ((travel % period) + period) % period;
  p[axis] = direction*(min + Math.min(phase, period - phase)) - origin;
  if (phase === 0) behavior[speed] = direction*Math.abs(behavior[speed] ?? 0);
  else if (phase === span) behavior[speed] = -direction*Math.abs(behavior[speed] ?? 0);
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
    const dy = -(target.y - parentY - position.z);
    const gap = Math.hypot(dx, dy);
    const step = Math.min(data.speed * dt, gap - (data.distance ?? 0));
    // Follow trails behind: it does not push away when already inside the gap.
    if (step > 0) {
      position.x += dx / gap * step;
      position.z -= dy / gap * step;
    }
    return;
  }
  if (data.kind !== 'wander' && data.kind !== 'pulse') return;
  if (!runtime.has(node)) runtime.set(node, { elapsed: 0, baseX: scale.x, baseZ: scale.z });
  const state = runtime.get(node);
  if (data.kind === 'wander') {
    // Sample a smooth deterministic heading at the midpoint of the frame.
    const heading = Math.PI * Math.sin((state.wander ?? 0) * data.turn + dt * data.turn / 2);
    position.x += Math.cos(heading) * data.speed * dt;
    position.z -= Math.sin(heading) * data.speed * dt;
    state.wander = (state.wander ?? 0) + dt;
  } else {
    state.elapsed += dt;
    const factor = 1 + data.amount * Math.sin(2 * Math.PI * data.speed * state.elapsed);
    scale.x = state.baseX * factor;
    scale.z = state.baseZ * factor;
  }
}

/**
 * Independent local transform channels, keyed by disposable play nodes.
 * Only action definitions are project data. Endpoints and progress never serialize.
 */
const glides = new WeakMap();
const queueRejections = new WeakMap();
let nextSegmentId = 1;
// Retirement is distinct from Stop: waiting actions from dead owners are ignored.
const retiredMovers = new WeakSet();
export const MOVE_EASINGS = Object.freeze(['linear', 'ease-in', 'ease-out', 'smooth']);
const actionAxes = Object.freeze({ moveBy: ['dx', 'dz'], moveTo: ['x', 'z'],
  rotateBy: ['degrees'], rotateTo: ['degrees'], scaleTo: ['x', 'z'], scaleBy: ['x', 'z'] });

/**
 * Validate and detach any timed transform action for both authoring doors.
 * The historical name remains compatible with existing move callers.
 * @param {object} data Local coordinates or degrees, seconds, and easing.
 * @returns {object|null} Plain settings, or null without mutation.
 */
export function copyMoveAction(data) {
  // Drop is an instantaneous position-queue command, not a transform segment.
  if (data?.kind === 'dropThroughOneWay') {
    if (queueActionError(data) || data.loop === true) return null;
    try {
      const target = copyActionTarget(data.target);
      return { kind:data.kind, ...(target !== undefined && {target}),
        ...(data.queued !== undefined && {queued:data.queued}),
        ...(data.label !== undefined && {label:data.label}) };
    } catch { return null; }
  }
  if (data?.kind === 'cancelQueuedByLabel') {
    if (typeof data.label !== 'string' || !data.label.trim()) return null;
    try {
      const target = copyActionTarget(data.target);
      return { kind: data.kind, label: data.label, ...(target !== undefined && { target }) };
    } catch { return null; }
  }
  const { kind, seconds, easing } = data ?? {};
  const axes = actionAxes[kind];
  if (!axes || !Number.isFinite(seconds) || seconds < 0
      || !MOVE_EASINGS.includes(easing) || !axes.every(key => Number.isFinite(data[key]))) return null;
  if (kind === 'scaleBy' && scaleByError(data)) return null;
  if (queueActionError(data)) return null;
  let target;
  try { target = copyActionTarget(data.target); } catch { return null; }
  return { ...Object.fromEntries([['kind', kind], ...axes.map(key => [key, data[key]]),
    ['seconds', seconds], ['easing', easing]]), ...(target !== undefined && { target }),
    ...(data.queued !== undefined && { queued: data.queued }),
    ...(data.label !== undefined && { label: data.label }),
    ...(data.loop !== undefined && { loop: data.loop }) };
}

/**
 * Explain invalid queue metadata before any target can be mutated.
 * Labels are exact nonblank strings, meaningful only with queued enabled.
 * Loop is plain data on a queued segment, never a separate runtime plan.
 * @param {object} action Serializable transform action.
 * @returns {string|null} Plain rejection suitable for code and editor feedback.
 */
export function queueActionError(action) {
  if (action.kind === 'cancelQueuedByLabel') return null;
  if (action.queued !== undefined && typeof action.queued !== 'boolean') return 'Queued must be a boolean.';
  if (action.label !== undefined && (!action.queued || typeof action.label !== 'string' || !action.label.trim())) {
    return 'A label requires a queued action and a nonblank string name.';
  }
  if (action.loop !== undefined && (!action.queued || typeof action.loop !== 'boolean')) {
    return 'Loop requires a queued action and a boolean flag.';
  }
  return null;
}

/**
 * Remove matching waiting entries across all channels, preserving active work.
 * Matching active loops finish their captured interpolation, but do not re-enter.
 * Only their loop flag is disabled; duration, easing, endpoints and clock stay put.
 * @param {object} node Disposable target node.
 * @param {string} label Exact serialized sequence name.
 * @returns {boolean} Whether a well-formed cancellation was accepted.
 */
export function cancelQueuedOnNode(node, label) {
  if (!node?.transform || typeof label !== 'string' || !label.trim() || retiredMovers.has(node)) return false;
  for (const glide of Object.values(glides.get(node) ?? {})) {
    if (glide.queue) glide.queue = glide.queue.filter(entry => entry.action.label !== label);
    // The current turn still lands normally. Disable only its future tail entry.
    if (glide.action?.label === label && glide.action.loop) glide.action.loop = false;
  }
  return true;
}

/**
 * Start or replace one property channel from its current interpolated values.
 * Rotation input is degrees; stored local rotation.y remains unwrapped radians.
 * Position, rotation and scale never cancel each other. Invalid input does nothing.
 * @param {object} node Disposable play node, not the editing workspace.
 * Queued actions wait FIFO per channel; replacement discards only that plan.
 * Relative endpoints use the landing position, not the position when enqueued.
 * @param {object} definition Serializable transform action settings.
 * @param {object} [owner=node] Owner used for silent retirement of waiting work.
 * @returns {boolean} Whether the action was accepted.
 */
export function startMove(node, definition, owner = node) {
  const error = definition && queueActionError(definition);
  if (error) throw new TypeError(error);
  const action = copyMoveAction(definition);
  if (!node?.transform || !action || retiredMovers.has(node) || retiredMovers.has(owner)) return false;
  if (action.kind === 'cancelQueuedByLabel') return cancelQueuedOnNode(node, action.label);
  const channel = action.kind === 'dropThroughOneWay' || action.kind.startsWith('move') ? 'position'
    : action.kind.startsWith('rotate') ? 'rotation' : 'scale';
  const channels = glides.get(node) ?? {};
  // Detach definitions now, but capture relative endpoints only at segment start.
  if (action.queued && channels[channel]) {
    const reason = queueDepthError(node, action);
    if (reason) { recordQueueRejection(node, channel, action, reason); return false; }
    (channels[channel].queue ??= []).push({ action, owner, segmentId: nextSegmentId++ });
    return true;
  }
  // Immediate requests do not replace a glide or change position or velocity.
  if (action.kind === 'dropThroughOneWay') { wakeBody(node,'drop through'); return beginOneWayPass(node); }
  const vector = node.transform[channel];
  const axes = channel === 'rotation' ? ['y'] : ['x', 'z'];
  const from = axes.map(axis => vector[axis]);
  const to = channel === 'rotation'
    ? [action.degrees * (Math.PI / 180) + (action.kind === 'rotateBy' ? vector.y : 0)]
    : channel === 'position' && action.kind === 'moveBy'
      ? [vector.x + action.dx, -(-vector.z + -action.dz)]
      // Capture multiplication at dispatch, never when the rule is authored.
      : action.kind === 'scaleBy' ? [vector.x * action.x, vector.z * action.z]
      : [action.x, action.z];
  if (![...from, ...to].every(Number.isFinite)) return false;
  wakeBody(node,'transform action');
  delete channels[channel];
  if (action.seconds === 0 && !action.loop) axes.forEach((axis, i) => { vector[axis] = to[i]; });
  else channels[channel] = { segmentId: nextSegmentId++, axes, from, to, seconds: action.seconds,
    easing: action.easing, elapsed: 0, action, owner };
  // Empty records are removed so finished nodes retain no pending runtime work.
  if (Object.keys(channels).length) glides.set(node, channels);
  else glides.delete(node);
  return true;
}


/** Keep only the most recent rejection per channel, never an unbounded log. */
function recordQueueRejection(node, channel, action, reason) {
  const entries = queueRejections.get(node) ?? {};
  entries[channel] = { action: JSON.parse(stringifyProjectData(action)), reason };
  queueRejections.set(node, entries);
}

/**
 * Read a detached live snapshot without advancing the play clock. Channel order
 * is stable, waiting entries are FIFO, and elapsed/remaining are seconds. The
 * inspector uses this API rather than inspecting private runtime records. Copies
 * prevent UI callers from editing live actions, targets or loop flags by alias.
 * @param {object} node Live node in either player.
 * @returns {object} Node identity, optional cap, and all three channel snapshots.
 */
export function readQueueState(node) {
  const channels = glides.get(node) ?? {};
  const describe = action => action ? JSON.parse(stringifyProjectData(action)) : null;
  return { nodeId: node?.id ?? null, limit: node?.queueDepthLimit ?? null,
    rejections: JSON.parse(stringifyProjectData(queueRejections.get(node) ?? {})),
    channels: Object.fromEntries(['position', 'rotation', 'scale'].map(channel => {
      const running = channels[channel];
      return [channel, { running: running ? { segmentId: running.segmentId, action: describe(running.action),
        elapsed: running.elapsed, remaining: Math.max(0, running.seconds - running.elapsed),
        progress: running.seconds === 0 ? 1 : running.elapsed / running.seconds } : null,
        queued: (running?.queue ?? []).map(entry => ({ ...describe(entry.action), segmentId: entry.segmentId })) }];
    })) };
}

/**
 * Set one waiting-depth cap shared independently by each channel on a node.
 * Undefined removes the setting. Lowering a cap never deletes accepted work;
 * subsequent enqueues reject until there is room. A running segment is free.
 * @param {object} node Authoring or live node. @param {number|undefined} limit Cap.
 * @returns {boolean} True after a valid change. Invalid settings throw atomically.
 */
export function setQueueDepthLimit(node, limit) {
  if (!node || (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0))) {
    throw new TypeError('Queue depth limit must be a nonnegative safe integer or absent.');
  }
  if (limit === undefined) delete node.queueDepthLimit;
  else node.queueDepthLimit = limit;
  return true;
}

/**
 * Explain admission before mutation. Replacement keeps its existing power and
 * never consumes a waiting slot. The result is suitable for visible feedback.
 * @param {object} node Recipient. @param {object} action Transform definition.
 * @returns {string|null} Rejection reason, or null when the cap allows dispatch.
 */
export function queueDepthError(node, action) {
  if (!action?.queued) return null;
  const channel = action.kind === 'dropThroughOneWay' || action.kind?.startsWith('move') ? 'position'
    : action.kind?.startsWith('rotate') ? 'rotation' : 'scale';
  const running = glides.get(node)?.[channel];
  return running && node.queueDepthLimit !== undefined
    && (running.queue?.length ?? 0) >= node.queueDepthLimit
    ? 'Queue depth limit reached for ' + channel + ' (' + node.queueDepthLimit + ').' : null;
}

/**
 * Enqueue through the same core as rules with a plain admission receipt. No
 * rejected segment ever enters a channel. Existing boolean helpers remain
 * compatible; callers needing a reason use this API, including the inspector.
 * @param {object} node Recipient. @param {object} action Segment definition.
 * @param {object} [owner=node] Rule actor for destruction retirement.
 * @returns {{accepted:boolean,reason:string}} Admission receipt.
 */
export function enqueueMove(node, action, owner = node) {
  const reason = queueDepthError(node, action);
  if (reason) { startMove(node, action, owner); return { accepted: false, reason }; }
  const accepted = startMove(node, action, owner);
  return { accepted, reason: accepted ? '' : 'Invalid or retired movement recipient or action.' };
}

/** Cancel all property channels at their current values, including Stop rules. */
export function cancelMove(node) { return glides.delete(node); }

/**
 * Retire a destroyed node and its pending work without a strong node registry.
 * Queues on other targets skip entries owned by this node at dispatch time.
 * @param {object} node Destroyed play node, never an authoring record.
 */
export function retireMove(node) {
  retiredMovers.add(node);
  cancelMove(node);
}

/**
 * Find the owner by stable ID, then resolve options.target in the same play tree.
 * Every transform helper accepts target: {kind: 'name'|'tag', value: string}.
 * Omit it for the owner; a missing match returns false without console output.
 */
function moveById(world, id, action) {
  if (typeof id !== 'string' || !id) return false;
  function find(node) {
    if (node.id === id) return node;
    for (const child of node.children) { const found = find(child); if (found) return found; }
    return null;
  }
  const node = find(world);
  if (!node) return false;
  // Resolve once per call, then use the same per-node channels as visual rules.
  let accepted = false;
  for (const target of resolveActionTargets(world, node, action.target)) {
    accepted = startMove(target, action, node) || accepted;
  }
  return accepted;
}

/**
 * Glide by a local offset through the rule core.
 * @param {object} world Play tree advanced by update.
 * @param {string} id Stable owner ID.
 * @param {{dx:number,dy:number,seconds:number,easing?:string,queued?:boolean,label?:string,loop?:boolean}} options Settings.
 * @returns {boolean} Whether accepted.
 */
export function moveBy(world, id, { dx, dz, seconds, easing = 'linear', target, queued, label, loop }) {
  return moveById(world, id, { kind: 'moveBy', dx, dz, seconds, easing, ...(target !== undefined && { target }), ...(queued !== undefined && { queued }), ...(label !== undefined && { label }), ...(loop !== undefined && { loop }) });
}

/**
 * Glide to a local position through the rule core.
 * @param {object} world Play tree.
 * @param {string} id Stable owner ID.
 * @param {{x:number,z:number,seconds:number,easing?:string,queued?:boolean,label?:string,loop?:boolean}} options Settings.
 * @returns {boolean} Whether accepted.
 */
export function moveTo(world, id, { x, z, seconds, easing = 'linear', target, queued, label, loop }) {
  return moveById(world, id, { kind: 'moveTo', x, z, seconds, easing, ...(target !== undefined && { target }), ...(queued !== undefined && { queued }), ...(label !== undefined && { label }), ...(loop !== undefined && { loop }) });
}

/**
 * Turn by signed degrees without wrapping, allowing multi-turn spins.
 * @param {object} world Play tree.
 * @param {string} id Stable owner ID.
 * @param {{degrees:number,seconds:number,easing?:string,queued?:boolean,label?:string,loop?:boolean}} options Settings.
 * @returns {boolean} Whether accepted by the shared rule core.
 */
export function rotateBy(world, id, { degrees, seconds, easing = 'linear', target, queued, label, loop }) {
  return moveById(world, id, { kind: 'rotateBy', degrees, seconds, easing, ...(target !== undefined && { target }), ...(queued !== undefined && { queued }), ...(label !== undefined && { label }), ...(loop !== undefined && { loop }) });
}

/**
 * Turn to absolute local degrees, not a shortest-arc or normalized angle.
 * @param {object} world Play tree.
 * @param {string} id Stable owner ID.
 * @param {{degrees:number,seconds:number,easing?:string,queued?:boolean,label?:string,loop?:boolean}} options Settings.
 * @returns {boolean} Whether accepted by the shared rule core.
 */
export function rotateTo(world, id, { degrees, seconds, easing = 'linear', target, queued, label, loop }) {
  return moveById(world, id, { kind: 'rotateTo', degrees, seconds, easing, ...(target !== undefined && { target }), ...(queued !== undefined && { queued }), ...(label !== undefined && { label }), ...(loop !== undefined && { loop }) });
}

/**
 * Glide both absolute local scale axes; zero and negative values remain legal.
 * @param {object} world Play tree.
 * @param {string} id Stable owner ID.
 * @param {{x:number,y:number,seconds:number,easing?:string,queued?:boolean,label?:string,loop?:boolean}} options Settings.
 * @returns {boolean} Whether accepted by the shared rule core.
 */
export function scaleTo(world, id, { x, z, seconds, easing = 'linear', target, queued, label, loop }) {
  return moveById(world, id, { kind: 'scaleTo', x, z, seconds, easing, ...(target !== undefined && { target }), ...(queued !== undefined && { queued }), ...(label !== undefined && { label }), ...(loop !== undefined && { loop }) });
}

/**
 * Explain invalid multiplicative factors without coercing creator input.
 * The copier keeps its null-on-invalid contract; code and UI share this message.
 * @param {object} data Per-axis factors in the existing scale X and Z shape.
 * @returns {string|null} Actionable rejection, or null for finite positive factors.
 */
export function scaleByError(data) {
  for (const axis of ['x', 'z']) {
    if (!Number.isFinite(data?.[axis]) || data[axis] <= 0) {
      return 'Scale by factor ' + axis.toUpperCase() + ' must be a finite positive number greater than zero; received ' + String(data?.[axis]) + '.';
    }
  }
  return null;
}

/**
 * Multiply current local scale X and Y over play seconds through the rule core.
 * Factors of one are legal timed no-ops. Y is untouched. Optional queued, label
 * and loop settings use the same per-channel scheduler as position and rotation.
 * Invalid factors throw plainly before target dispatch and cannot mutate a node.
 * @param {object} world Disposable play tree advanced by update.
 * @param {string} id Stable rule owner ID, with optional exact-name or tag targets.
 * @param {{x:number,y:number,seconds:number,easing?:string,target?:object,queued?:boolean,label?:string,loop?:boolean}} options Factors and timing.
 * @returns {boolean} Whether at least one recipient accepted the action.
 * @throws {RangeError} If either factor is not a finite positive number.
 */
export function scaleBy(world, id, { x, z, seconds, easing = 'linear', target, queued, label, loop }) {
  const error = scaleByError({ x, z });
  if (error) throw new RangeError(error);
  return moveById(world, id, { kind: 'scaleBy', x, z, seconds, easing, ...(target !== undefined && { target }), ...(queued !== undefined && { queued }), ...(label !== undefined && { label }), ...(loop !== undefined && { loop }) });
}

/** Advance each channel from captured endpoints, assigning exact final values. */
function advanceMove(node, dt) {
  const channels = glides.get(node);
  if (!channels) return;
  for (const [channel, first] of Object.entries(channels)) {
    let glide = first, remaining = dt;
    // Bound zero-time loop turns per pass without retaining a second plan.
    let instantTurns = (first.queue?.length ?? 0) + 1;
    while (glide) {
      const used = Math.min(remaining, glide.seconds - glide.elapsed);
      remaining -= used;
      glide.elapsed = Math.min(glide.seconds, glide.elapsed + used);
      const t = glide.seconds === 0 ? 1 : glide.elapsed / glide.seconds;
      const u = glide.easing === 'ease-in' ? t * t
        : glide.easing === 'ease-out' ? t * (2 - t)
        : glide.easing === 'smooth' ? t * t * (3 - 2 * t) : t;
      glide.axes.forEach((axis, i) => {
        node.transform[channel][axis] = t === 1 ? glide.to[i]
          : glide.from[i] * (1 - u) + glide.to[i] * u;
      });
      if (t !== 1) break;
      const queue = glide.queue ?? [];
      // Re-entry is an ordinary tail entry; each turn recaptures relative bases.
      if (glide.action?.loop && !retiredMovers.has(glide.owner)
          && (node.queueDepthLimit === undefined || queue.length < node.queueDepthLimit)) {
        queue.push({ action: glide.action, owner: glide.owner, segmentId: nextSegmentId++ });
      }
      else if (glide.action?.loop && !retiredMovers.has(glide.owner)) {
        recordQueueRejection(node, channel, glide.action, 'Queue depth limit reached for ' + channel + ' (' + node.queueDepthLimit + '); loop re-entry rejected.');
      }
      delete channels[channel];
      // Drain invalid owners and instantaneous segments, carrying frame overshoot.
      // This avoids a frame-sized gap and makes choreography independent of FPS.
      let entry;
      while (queue.length) {
        const candidate = queue.shift();
        if (retiredMovers.has(candidate.owner)) continue;
        // Instant commands consume their ordinary FIFO slot, then keep draining.
        // They never manufacture a zero-time loop or strand following segments.
        if (candidate.action.kind === 'dropThroughOneWay') {
          startMove(node,candidate.action,candidate.owner);
          continue;
        }
        entry = candidate; break;
      }
      if (!entry) break;
      // Restore this record before dispatch so other channels survive even when
      // the last completed channel temporarily left the WeakMap empty.
      glides.set(node, channels);
      startMove(node, entry.action, entry.owner);
      glide = glides.get(node)?.[channel];
      if (glide) {
        glide.segmentId = entry.segmentId;
        glide.queue = queue;
        channels[channel] = glide;
        glides.set(node, channels);
      } else {
        // A zero-duration segment lands synchronously; continue with a zero-time
        // placeholder so the next queued entry still starts at this same boundary.
        glide = { axes: [], from: [], to: [], seconds: 1, elapsed: 1, easing: 'linear', queue };
        channels[channel] = glide;
        glides.set(node, channels);
      }
      if (glide && glide.seconds === 0 && --instantTurns <= 0) break;
    }
  }
  if (!Object.keys(channels).length) glides.delete(node);
}

/**
 * Cancel waiting entries on the owner or every exact-name or tag recipient.
 * Running interpolation finishes; matching active loops lose only re-entry.
 * Other labels and unlabeled work remain untouched.
 * @param {object} world Play tree.
 * @param {string} id Stable owner ID.
 * @param {{label:string,target?:object}} options Exact label and optional selector.
 * @returns {boolean} Whether any live target accepted cancellation, even no match.
 */
export function cancelQueuedByLabel(world, id, { label, target }) {
  return moveById(world, id, { kind: 'cancelQueuedByLabel', label, ...(target !== undefined && { target }) });
}

/**
 * Request deliberate passage through every admitted one-way face for at most
 * thirty collision passes, ending earlier at full geometric clearance. Refresh
 * replaces the one countdown. No transform, Drift or saved project data changes.
 * Optional queued waits behind position work with the existing FIFO depth cap;
 * labels allow cancellation before dispatch. Looping requests are invalid.
 * @param {object} world Disposable play tree.
 * @param {string} id Stable owner identity.
 * @param {{target?:object,queued?:boolean,label?:string}} [options] Exact name or tag selector.
 * @returns {boolean} Whether any live recipient accepted the shared command.
 */
export function dropThroughOneWay(world,id,{target,queued,label} = {}) {
  return moveById(world,id,{kind:'dropThroughOneWay',
    ...(target !== undefined && {target}), ...(queued !== undefined && {queued}),
    ...(label !== undefined && {label})});
}

/**
 * Integrate a canonical parent-local velocity without changing either input.
 * The returned position belongs to the same local frame as the input. Compose
 * it with composeZUpWorldTransform for world geometry; never integrate a world
 * displacement into a local position or invert a parent merely to move locally.
 * The X/Z plane uses the conjugated arithmetic order, including signed zero.
 * An omitted independent Y velocity leaves depth untouched, not plus zero.
 * Production integration reads no schema or flags.
 * @param {{x:number,y:number,z:number}} position Canonical local position.
 * @param {{vx:number,vy?:number,vz:number}} velocity Canonical local velocity.
 * @param {number} dt Fixed step in seconds.
 * @returns {{x:number,y:number,z:number}} Detached canonical local position.
 */
export function integrateZUpVelocity(position, velocity, dt) {
  return {
    x: position.x + velocity.vx * dt,
    y: velocity.vy === undefined ? position.y : position.y + velocity.vy * dt,
    z: -(-position.z + -velocity.vz * dt),
  };
}
