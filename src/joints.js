import { connectSleep, isSleeping, registerSleepJoints } from './sleep.js';
import { angularPivot, rotateAboutMassCenter, usesMassCenter } from './mass-properties.js';
import { composeWorldTransform } from './transform.js';
import { momentOfInertia, applyContactSpin } from './systems/collision.js';

/**
 * Distance, slider and hinge constraints shared by authoring, serialization and play. Endpoints
 * are canonical {nodeId, x, y, z} local offsets or {x, y, z} world points. This is a
 * translation-only distance/slider solver. HINGE alone carries anchor torque.
 * Springs kick Drift before movement. Rigid projection follows movement and
 * precedes collision, so walls win any unsatisfiable joint/contact conflict.
 * Missing lists do no work and add no serialized or runtime project fields.
 */
export const MAX_JOINTS = 64;
export const JOINT_ITERATIONS = 8;
export const JOINT_CORRECTION = 0.8;
// Default relative acceleration: one full turn per second squared, stored radians.
export const DEFAULT_MOTOR_STRENGTH = 2*Math.PI;
/** Slider acceleration uses world units per second squared, without angle conversion. */
export const DEFAULT_SLIDER_MOTOR_STRENGTH = 360;
/** Approach speeds at or below this band stop instead of reflecting.
 * Units follow the constrained coordinate: radians/s for hinges, world units/s
 * for sliders. This is numerical settling, not sleep or a saved solver flag.
 */
export const LIMIT_BOUNCE_THRESHOLD = 1e-8;

/**
 * Return the extra cancellation needed for restitution at a projected stop.
 * For a free constrained mode vAfter=-e*vBefore, so |vAfter|<=|vBefore|
 * and EAfter=e*e*EBefore<=EBefore for 0<=e<=1. External motors and loads
 * can add work between impacts; decay is not a promise about powered systems.
 * Locked equal bounds have no free direction in which to rebound.
 * @param {object} j Validated hinge or slider. @param {number} speed Approach.
 * @param {boolean} locked Whether both bounds lock the coordinate.
 * @returns {number} Additional relative velocity cancellation, or exact zero.
 */
function stopRebound(j,speed,locked) {
  return j.limitBounce > 0 && !locked && Math.abs(speed) > LIMIT_BOUNCE_THRESHOLD
    ? speed*j.limitBounce : 0;
}

const bindings = new WeakMap();

/**
 * Supply sleep with the same identity retirement rule as live(). The current
 * movement index is already available, so reading edges adds no scene walk.
 * World anchors and nonphysics endpoints cannot merge dynamic islands. Motor
 * flags remain visible before force sharing, including newly authored joints.
 */
registerSleepJoints((world,index)=>(world.joints ?? []).flatMap(j=>{
  const a=index.get(j.a.nodeId),b=index.get(j.b.nodeId),prior=bindings.get(j);
  if (j.a.nodeId && !a || j.b.nodeId && !b
      || prior && (prior[0]!==a && (prior[0] || a) || prior[1]!==b && (prior[1] || b))) return [];
  return [[a,b,j.motorEnabled === true]];
}));
const identity = [1,0,0,1,0,0];
const finite = n => Number.isFinite(n) && n >= 0;

/** Validate and detach one endpoint without coercing strings or infinities. */
function endpoint(e) {
  if (!e || !Number.isFinite(e.x ?? 0) || !Number.isFinite(e.y ?? 0) || !Number.isFinite(e.z ?? 0)
      || (e.nodeId !== undefined && (typeof e.nodeId !== 'string' || !e.nodeId))) {
    throw new TypeError('Joint endpoint requires finite coordinates and a node identity or world point.');
  }
  return { ...(e.nodeId !== undefined && {nodeId:e.nodeId}), x:e.x ?? 0, y:e.y ?? 0, z:e.z ?? 0 };
}

/**
 * Copy optional project data atomically. Nonempty names are unique, order is solver order.
 * Absent, empty and whitespace-only names are legal but not name-addressable.
 * Targets are explicit in saved data; addJoint alone supplies author-time length.
 * @param {object[]|undefined} value Authored list. @returns {object[]|undefined}
 */
export function copyJoints(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_JOINTS) throw new TypeError('At most 64 joints are allowed.');
  const names = new Set();
  return value.map(j => {
    if (!j || (j.name !== undefined && typeof j.name !== 'string') || (j.name?.trim() && names.has(j.name))
        || !['RIGID','SPRING','SLIDER','HINGE'].includes(j.kind) || (['RIGID','SPRING'].includes(j.kind) && !finite(j.distance))) {
      throw new TypeError('Joint requires a unique name, supported kind and finite nonnegative distance for distance links.');
    }
    if (j.name?.trim()) names.add(j.name);
    const a = endpoint(j.a), b = endpoint(j.b);
    if (!a.nodeId && !b.nodeId) throw new TypeError('A joint needs at least one node endpoint.');
    const stiffness = j.stiffness ?? 30, damping = j.damping ?? 6;
    if (!finite(stiffness) || !finite(damping)) throw new TypeError('Joint stiffness and damping must be finite and nonnegative.');
    if ((j.kind === 'HINGE' || j.kind === 'SLIDER') && j.limitBounce !== undefined
        && !(Number.isFinite(j.limitBounce) && j.limitBounce >= 0 && j.limitBounce <= 1)) {
      throw new TypeError('Joint limitBounce must be a finite fraction from 0 to 1.');
    }
    if (j.kind === 'HINGE') {
      const {minAngle,maxAngle,referenceAngle,motorEnabled,motorSpeed,motorStrength} = j;
      if ((motorEnabled !== undefined && typeof motorEnabled !== 'boolean')
          || (motorSpeed !== undefined && !Number.isFinite(motorSpeed))
          || (motorStrength !== undefined && !(Number.isFinite(motorStrength) && motorStrength > 0))) {
        throw new TypeError('Hinge motor needs boolean motorEnabled, finite motorSpeed and positive finite motorStrength.');
      }
      if ((j.mode !== undefined && j.mode !== 'RIGID')
          || [minAngle,maxAngle,referenceAngle].some(v=>v !== undefined && !Number.isFinite(v))
          || (minAngle !== undefined && maxAngle !== undefined && minAngle > maxAngle)) {
        throw new TypeError('Hinge requires RIGID mode and finite minAngle <= maxAngle.');
      }
      return {...(j.name !== undefined && {name:j.name}),kind:j.kind,a,b,
        ...(minAngle !== undefined && {minAngle}), ...(maxAngle !== undefined && {maxAngle}),
        ...(referenceAngle !== undefined && {referenceAngle}),
        ...(j.limitBounce !== undefined && {limitBounce:j.limitBounce}),
        ...(motorEnabled !== undefined && {motorEnabled}),
        ...(motorSpeed !== undefined && {motorSpeed}),
        ...(motorStrength !== undefined && {motorStrength})};
    }
    if (j.kind === 'SLIDER') {
      const axis = j.axis ?? {x:1,y:0,z:0}, mode = j.mode ?? 'RIGID';
      const size = Math.hypot(axis?.x,axis?.z ?? 0);
      if (!['RIGID','SPRING'].includes(mode) || !Number.isFinite(axis?.x)
          || !Number.isFinite(axis?.y ?? 0) || !Number.isFinite(axis?.z ?? 0) || !Number.isFinite(size) || !(size > 0)) {
        throw new TypeError('Slider requires RIGID or SPRING mode and a finite nonzero axis.');
      }
      const {minTravel,maxTravel,motorEnabled,motorSpeed,motorStrength} = j;
      if ((motorEnabled !== undefined && typeof motorEnabled !== 'boolean')
          || (motorSpeed !== undefined && !Number.isFinite(motorSpeed))
          || (motorStrength !== undefined && !(Number.isFinite(motorStrength) && motorStrength > 0))) {
        throw new TypeError('Slider motor needs boolean motorEnabled, finite motorSpeed and positive finite motorStrength.');
      }
      if ((minTravel !== undefined && !Number.isFinite(minTravel))
          || (maxTravel !== undefined && !Number.isFinite(maxTravel))
          || (minTravel !== undefined && maxTravel !== undefined && minTravel > maxTravel)) {
        throw new TypeError('Slider travel limits must be finite, with minTravel <= maxTravel.');
      }
      return {...(j.name !== undefined && {name:j.name}),kind:j.kind,mode,a,b,axis:{x:axis.x,y:axis.y ?? 0,z:axis.z ?? 0},
        ...(minTravel !== undefined && {minTravel}), ...(maxTravel !== undefined && {maxTravel}),
        ...(j.limitBounce !== undefined && {limitBounce:j.limitBounce}),
        ...(motorEnabled !== undefined && {motorEnabled}),
        ...(motorSpeed !== undefined && {motorSpeed}),
        ...(motorStrength !== undefined && {motorStrength}),
        ...(mode === 'SPRING' && {stiffness,damping})};
    }
    return {...(j.name !== undefined && {name:j.name}),kind:j.kind,a,b,distance:j.distance,
      ...(j.kind === 'SPRING' && {stiffness,damping})};
  });
}

/** Compose the same parent matrices as rendering, in stable tree order. */

/**
 * Validate optional template-local joint records in storage units. Endpoint keys
 * refer only to IDs inside this captured subtree, never to the live project.
 * An absent recipe stays absent, including on old snapshots and project loads.
 * @param {object} template Serialized subtree. @returns {object[]|undefined}
 * @throws {TypeError} Invalid fields, duplicate keys or an unmapped endpoint.
 */
export function copyJointRecipes(template) {
  const recipes = copyJoints(template.jointRecipes);
  if (recipes === undefined) return undefined;
  const ids = new Set();
  function visit(data) {
    if (data.id !== undefined) {
      if (ids.has(data.id)) throw new TypeError('Joint recipe has duplicate node keys.');
      ids.add(data.id);
    }
    for (const child of data.children) visit(child);
  }
  visit(template);
  for (const j of recipes) for (const e of [j.a,j.b]) {
    if (!e.nodeId || !ids.has(e.nodeId)) throw new TypeError('Joint recipe endpoint mapping missing.');
  }
  return recipes;
}

/**
 * Capture only joints with both node endpoints inside the snapshot selection.
 * The editor currently selects one source subtree; a container captures a group.
 * World anchors and one-endpoint links are intentionally excluded, not dangled.
 * @param {object} world Authoring root. @param {object} template Detached snapshot.
 * @returns {object} The same snapshot, with optional detached jointRecipes.
 */
export function captureJointRecipes(world,template) {
  const ids = new Set();
  function visit(data) { if (data.id !== undefined) ids.add(data.id); data.children.forEach(visit); }
  visit(template);
  const selected = (world.joints ?? []).filter(j => j.a.nodeId && j.b.nodeId
    && ids.has(j.a.nodeId) && ids.has(j.b.nodeId));
  if (selected.length) template.jointRecipes = copyJoints(selected);
  return template;
}

/**
 * Install a complete admitted birth through setJoints, preserving old record
 * identities and their retirement guards. The caller attaches the whole subtree
 * first and rolls it back if this validation throws. No partial joint mutation.
 * Recipe values already use radians; addJoint's degree conversion must not run.
 * @param {object} world Live root containing the newborn endpoints.
 * @param {object[]} recipes Remapped, uniquely named records in authored order.
 */
export function installJointRecipes(world,recipes) {
  if (!recipes.length) return;
  const prior = world.joints ?? [];
  const shadow = { ...world };
  setJoints(shadow,[...prior,...recipes]);
  const added = shadow.joints.slice(prior.length), map = entries(world);
  for (const j of added) bindings.set(j,[attachment(j.a,map).node,attachment(j.b,map).node]);
  world.joints = [...prior,...added];
  for (const j of added) {
    const warning = jointWarning(j,world);
    if (warning) console.warn('Spawn joint: '+warning);
  }
}

function entries(world) {
  const map = new Map();
  function visit(node,parent,ancestors) {
    const matrix = composeWorldTransform(parent,node.transform);
    map.set(node.id,{node,parent,matrix,ancestors});
    for (const child of node.children) visit(child,matrix,[...ancestors,node]);
  }
  visit(world,identity,[]);
  return map;
}

/** Resolve a local attachment through every ancestor or keep a world anchor. */
function attachment(e,map) {
  if (!e.nodeId) return {x:e.x,y:-(e.z ?? 0),node:null,parent:identity,ancestors:[]};
  const row = map.get(e.nodeId);
  if (!row) return null;
  const m = row.matrix;
  return {...row,x:m[4]+m[0]*e.x+-m[2]*(e.z ?? 0),y:m[5]+m[1]*e.x+-m[3]*(e.z ?? 0)};
}

/** Read detached projected world points for the selected editor gizmo or code tools. */
export function jointPoints(world,joint) {
  const map = entries(world), a = attachment(joint.a,map), b = attachment(joint.b,map);
  return a && b ? {a:{x:a.x,y:a.y},b:{x:b.x,y:b.y}} : null;
}

/**
 * Compose A-local rail direction without translation, then normalize to world
 * units. Reflection and shear follow rendering. A collapsed or overflowing axis
 * suspends this joint for this solve, rather than inventing a replacement rail.
 * @param {object} world Scene root. @param {object} joint Slider definition.
 * @returns {{x:number,y:number}|null} Unit world axis or unrepresentable axis.
 */
export function jointAxis(world,joint) {
  const a = attachment(joint.a,entries(world));
  return a ? axisAt(joint,a) : null;
}

/** Shared axis arithmetic for gizmos, warnings, spring kicks and projection. */
function axisAt(j,a) {
  const m = a.matrix ?? identity;
  const x = m[0]*j.axis.x+-m[2]*(j.axis.z ?? 0), y = m[1]*j.axis.x+-m[3]*(j.axis.z ?? 0);
  const size = Math.hypot(x,y);
  return size > 0 && Number.isFinite(size) ? {x:x/size,y:y/size} : null;
}

/** Same-body constraints are legal and deliberately inert, with visible feedback. */
export function jointWarning(joint,world) {
  if (joint.kind === 'SLIDER' && world && !jointAxis(world,joint)) {
    return 'Composed slider axis is zero or nonfinite. Solving is suspended until the axis is representable.';
  }
  if (joint.kind === 'HINGE' && world) {
    const map=entries(world), a=attachment(joint.a,map), b=attachment(joint.b,map);
    if (a && b && mass(a) === Infinity && mass(b) === Infinity) {
      return 'Both endpoints are immovable. This joint is a no-op.';
    }
  }
  return joint.a.nodeId && joint.a.nodeId === joint.b.nodeId
    ? 'Both endpoints belong to the same body. This joint is a no-op.' : '';
}

/**
 * Replace all joints through one validated authoring door. Unknown node ids
 * reject rather than silently binding to a future spawn. Undefined removes data.
 */
export function setJoints(world,value) {
  const copied = copyJoints(value), map = entries(world);
  if (copied?.some(j=>[j.a,j.b].some(e=>e.nodeId && !map.has(e.nodeId)))) {
    throw new TypeError('Joint endpoint node not found.');
  }
  // Persist the authored zero pose, not the pose on the first running frame.
  for (const j of copied ?? []) if (j.kind === 'HINGE' && j.referenceAngle === undefined) {
    j.referenceAngle = relativeAngle(attachment(j.a,map),attachment(j.b,map));
  }
  if (copied === undefined) delete world.joints;
  else world.joints = copied;
  return true;
}

/**
 * Add one joint with current separation as the distance default.
 * HINGE minAngle/maxAngle at this code authoring boundary are degrees; validated
 * Motor speed is degrees/s and strength degrees/s^2 here, radians in records.
 * motorEnabled opts in; missing speed means zero and strength defaults to 360.
 * setJoints and serialized records use radians. Equal bounds deliberately lock. Sliders default
 * to A-local +X, unbounded travel and RIGID mode, without a distance field. Code may call
 * this after spawning once concrete live ids exist. Captured jointRecipes use
 * setJoints storage units at birth. Returns the detached accepted definition.
 */
export function addJoint(world,definition) {
  const a = endpoint(definition.a), b = endpoint(definition.b);
  const points = jointPoints(world,{a,b});
  if (!points) throw new TypeError('Joint endpoint node not found.');
  const angles = definition.kind === 'HINGE' ? Object.fromEntries(
    ['minAngle','maxAngle','motorSpeed','motorStrength'].filter(k=>definition[k] !== undefined).map(k=>[k,typeof definition[k] === 'number' ? definition[k]*Math.PI/180 : NaN])) : {};
  const j = {...definition,...angles,a,b,distance:definition.distance ?? Math.hypot(points.b.x-points.a.x,points.b.y-points.a.y)};
  setJoints(world,[...(world.joints ?? []),j]);
  return world.joints[world.joints.length-1];
}

/** Invert projected XY into local X/-Z. Canonical Y is not a planar solver axis. */
function local(row,x,y) {
  const [a,b,c,d] = row.parent, det = a*d-b*c;
  if (!det) return null;
  const v = [(d*x-c*y)/det,(a*y-b*x)/det];
  return v.every(Number.isFinite) ? v : null;
}

/** Physics mass belongs to the whole node. Singular parents are immovable. */
function mass(row) {
  if (isSleeping(row.node)) return Infinity;
  const p = row.node?.behaviors?.physics;
  const value = p?.mass ?? 1;
  return p?.kind === 'physics' && Number.isFinite(value) && value > 0 && local(row,0,0) ? value : Infinity;
}

/**
 * Normalize inverse masses by the smaller mass to avoid overflow on tiny masses,
 * exactly the sharing convention used by collision response.
 */
function weights(a,b) {
  const ma = mass(a), mb = mass(b), m = Math.min(ma,mb);
  if (m === Infinity) return [0,0];
  const x = m/ma, y = m/mb;
  return [x/(x+y),y/(x+y)];
}

/** World velocity includes inherited Drift, as attachments follow ancestors. */
function velocity(row,map) {
  let x=0,y=0;
  for (const n of [...row.ancestors,row.node].filter(Boolean)) {
    const r = map.get(n.id), v = n.behaviors?.drift;
    if (!v || !r) continue;
    const [a,b,c,d] = r.parent;
    x += a*v.vx+-c*(v.vz ?? 0); y += b*v.vx+-d*(v.vz ?? 0);
  }
  return [x,y];
}

/** Apply only representable finite velocity updates, never poison future frames. */
function kick(row,x,y) {
  if (mass(row) === Infinity) return;
  const v = local(row,x,y), old = row.node.behaviors.drift ?? {kind:'drift',vx:0,vy:0};
  if (v && [old.vx+v[0],(old.vz ?? 0)-v[1]].every(Number.isFinite)) {
    row.node.behaviors.drift = {...old,vx:old.vx+v[0],vz:(old.vz ?? 0)-v[1]};
  }
}

/** Finite translation only; no rotation, torque or per-part mass is implied. */
function shift(row,x,y) {
  const v = local(row,x,y), p = row.node?.transform.position;
  if (p && v && [p.x+v[0],p.z-v[1]].every(Number.isFinite)) { p.x+=v[0]; p.z-=v[1]; }
}

/**
 * Bind by object identity once. Removed endpoints retire their joint, even if an
 * id is later reused. No strong global node registry, saved latch or resurrection.
 * Return transient rows; ancestor/descendant pairs use the same ordered tree
 * translation machinery, with projection recomposed each iteration.
 */
function live(world) {
  const map = entries(world), active = [];
  for (const j of world.joints ?? []) {
    const a = attachment(j.a,map), b = attachment(j.b,map), prior = bindings.get(j);
    if (!a || !b || prior && (prior[0] !== a.node || prior[1] !== b.node)) continue;
    bindings.set(j,[a.node,b.node]);
    active.push(j);
  }
  if (active.length !== world.joints.length) world.joints = active;
  return {map,active};
}

/**
 * Semi-implicit Euler spring kick: F = k(length-target) + c(relative radial
 * velocity). Integrate F/m * dt into ordinary Drift before its movement step.
 * Defaults suit unit masses at 1/60 s. No adaptive substeps or stiff-spring claim:
 * keep dt*sqrt(k*(1/ma+1/mb)) well below 2 and dt*c*(1/ma+1/mb) below 2.
 * Very small masses, large steps or stiff settings can be unstable. Invalid
 * arithmetic is rejected, not clamped into a different physical model.
 */
export function applyJointForces(world,dt) {
  if (!world.joints?.length || !(dt > 0) || !Number.isFinite(dt)) return;
  const {map,active} = live(world);
  for (const j of active) {
    // Bindings already reject retired identities. Wake before computing shares.
    connectSleep(attachment(j.a,map)?.node,attachment(j.b,map)?.node,j.motorEnabled === true);
    if (j.kind === 'HINGE' && j.motorEnabled === true) {
      driveHinge(world,j,dt);
      continue;
    }
    if (j.kind === 'SLIDER' && j.motorEnabled === true) driveSlider(world,j,dt);
    if ((j.kind === 'SLIDER' ? j.mode !== 'SPRING' : j.kind !== 'SPRING') || jointWarning(j)) continue;
    const a=attachment(j.a,map), b=attachment(j.b,map);
    const dx=b.x-a.x, dy=b.y-a.y, length=Math.hypot(dx,dy);
    const axis = j.kind === 'SLIDER' ? axisAt(j,a) : null;
    if (j.kind === 'SLIDER' && !axis) continue;
    // Slider springs restore only signed perpendicular offset, never axial travel.
    const nx=axis?-axis.y:length?dx/length:1, ny=axis?axis.x:length?dy/length:0;
    const error=axis?dx*nx+dy*ny:length-j.distance;
    const av=velocity(a,map), bv=velocity(b,map);
    const f=j.stiffness*error+j.damping*((bv[0]-av[0])*nx+(bv[1]-av[1])*ny);
    const ia=mass(a) === Infinity?0:1/mass(a), ib=mass(b) === Infinity?0:1/mass(b);
    if ([f*ia*dt,f*ib*dt].every(Number.isFinite)) {
      kick(a,nx*f*ia*dt,ny*f*ia*dt); kick(b,-nx*f*ib*dt,-ny*f*ib*dt);
    }
  }
}

/**
 * Eight deterministic authored-order projections, each correcting 80 percent of
 * current length error. Remove relative radial Drift by inverse mass sharing;
 * keep tangential motion. Numerical projection dissipates pendulum energy, not
 * a promise of angular dynamics or exact zero error. Collision runs afterward
 * and may leave residual joint error; constraints never disable contact response.
 */
export function solveDistanceJoints(world,dt) {
  if (!world.joints?.length || !(dt > 0) || !Number.isFinite(dt)) return;
  const {active} = live(world);
  const impulses = new Map();
  for (let pass=0;pass<JOINT_ITERATIONS;pass++) for (const j of active) {
    if (jointWarning(j)) continue;
    if (j.kind === 'HINGE') { projectHinge(world,j,dt,impulses); continue; }
    if (j.kind === 'SLIDER') { projectSlider(world,j); continue; }
    if (j.kind !== 'RIGID') continue;
    const map=entries(world), a=attachment(j.a,map), b=attachment(j.b,map);
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
    const nx=length?dx/length:1,ny=length?dy/length:0, [wa,wb]=weights(a,b);
    const error=(length-j.distance)*JOINT_CORRECTION;
    if (!Number.isFinite(error)) continue;
    if (wa) shift(a,nx*error*wa,ny*error*wa);
    if (wb) shift(b,-nx*error*wb,-ny*error*wb);
    const av=velocity(a,map),bv=velocity(b,map),radial=(bv[0]-av[0])*nx+(bv[1]-av[1])*ny;
    if (wa) kick(a,nx*radial*wa,ny*radial*wa);
    if (wb) kick(b,-nx*radial*wb,-ny*radial*wb);
  }
  // One clamp per hinge endpoint per step, not one twenty-unit kick per iteration.
  for (const [joint,kicks] of impulses) {
    const map=entries(world), a=attachment(joint.a,map), b=attachment(joint.b,map);
    if (usesMassCenter(a.node) || usesMassCenter(b.node)) continue;
    if (mass(a) !== Infinity) applyContactSpin(a,kicks[0]);
    if (mass(b) !== Infinity) applyContactSpin(b,kicks[1]);
  }
  for (const joint of active) if (joint.kind === 'HINGE' && !jointWarning(joint,world)) {
    limitHinge(world,joint);
  }
}

/**
 * Drive signed B-minus-A axial Drift once before gravity and linear behaviors.
 * Both authored and stored speeds use world units/s; strength is units/s^2.
 * The existing normalized inverse masses split the relative velocity change:
 * A receives -change*wa and B +change*wb. An immovable partner has zero share.
 * Stops override the acceleration cap for outward motion, including before
 * integration, so a pressed motor cannot repeatedly overshoot and creep.
 * No transverse velocity, position or spin is written here. Rigid projection
 * still enforces the rail after movement; spring mode keeps its soft transverse
 * response. Position servos compete through ordinary Drift without exceptions.
 * @param {object} world Live root. @param {object} j Validated slider record.
 * @param {number} dt Positive finite play seconds, not wall-clock seconds.
 */
function driveSlider(world,j,dt) {
  const map=entries(world),a=attachment(j.a,map),b=attachment(j.b,map);
  const axis=axisAt(j,a); if (!axis) return;
  const [wa,wb]=weights(a,b);
  const av=velocity(a,map),bv=velocity(b,map);
  const relative=(bv[0]-av[0])*axis.x+(bv[1]-av[1])*axis.y;
  const cap=(j.motorStrength ?? DEFAULT_SLIDER_MOTOR_STRENGTH)*dt;
  let change=Math.max(-cap,Math.min(cap,(j.motorSpeed ?? 0)-relative));
  const travel=(b.x-a.x)*axis.x+(b.y-a.y)*axis.y;
  const next=relative+change;
  // A hard stop is a constraint, not a second acceleration-limited controller.
  if ((travel <= (j.minTravel ?? -Infinity) && next < 0)
      || (travel >= (j.maxTravel ?? Infinity) && next > 0)) change=-relative;
  if (!Number.isFinite(change)) return;
  if (wa) kick(a,-change*wa*axis.x,-change*wa*axis.y);
  if (wb) kick(b,change*wb*axis.x,change*wb*axis.y);
}

/**
 * Project one slider visit, recomposing after each authored constraint. Rigid
 * transverse error uses the distance solver's 80 percent correction; springs
 * keep their transverse freedom. Stops clamp signed B-minus-A world travel in
 * the same eight-iteration pass, with inverse-mass sharing. Optional limitBounce
 * reflects approach only; absent and zero preserve dead stops exactly.
 * Only outward axial Drift is removed at a stop; inward motion remains free.
 * Collision follows this pass and can leave residual error at either constraint.
 * @param {object} world Live root. @param {object} j Validated slider record.
 */
function projectSlider(world,j) {
  const map=entries(world), a=attachment(j.a,map), b=attachment(j.b,map);
  const axis=axisAt(j,a); if (!axis) return;
  const [wa,wb]=weights(a,b), nx=-axis.y, ny=axis.x;
  const dx=b.x-a.x, dy=b.y-a.y;
  const travel=dx*axis.x+dy*axis.y;
  const target=Math.max(j.minTravel ?? -Infinity,Math.min(j.maxTravel ?? Infinity,travel));
  const transverse=j.mode === 'RIGID' ? (dx*nx+dy*ny)*JOINT_CORRECTION : 0;
  const axial=travel-target;
  const x=nx*transverse+axis.x*axial, y=ny*transverse+axis.y*axial;
  if (![x,y].every(Number.isFinite)) return;
  if (wa) shift(a,x*wa,y*wa);
  if (wb) shift(b,-x*wb,-y*wb);
  const av=velocity(a,map), bv=velocity(b,map), vx=bv[0]-av[0], vy=bv[1]-av[1];
  const perpendicular=j.mode === 'RIGID' ? vx*nx+vy*ny : 0;
  const along=vx*axis.x+vy*axis.y;
  let outward=(travel <= (j.minTravel ?? -Infinity) && along < 0)
    || (travel >= (j.maxTravel ?? Infinity) && along > 0) ? along : 0;
  // Keep the old arithmetic path exactly when absent or zero.
  // Projection changes position and velocity now, never a deferred impulse.
  if (j.limitBounce > 0) outward+=stopRebound(j,outward,j.minTravel === j.maxTravel);
  const kx=nx*perpendicular+axis.x*outward, ky=ny*perpendicular+axis.y*outward;
  if (wa) kick(a,kx*wa,ky*wa);
  if (wb) kick(b,-kx*wb,-ky*wb);
}

/**
 * Retire destroyed endpoints during the rules destruction sweep, before another
 * firing or export can see a dangling joint. Subtree membership comes from the
 * same removed-node set as movement and collision retirement.
 * @param {object} world Play root. @param {Set<object>} removed Dead subtree.
 */
export function retireJoints(world,removed) {
  if (!world.joints?.length) return;
  const ids = new Set([...removed].map(node=>node.id));
  world.joints = world.joints.filter(j=>[j.a,j.b].every(e=>!e.nodeId || !ids.has(e.nodeId)));
}

/**
 * Unwrapped world turn coordinate. Ancestor reflections reverse descendants'
 * signed turns. Keeping turns unwrapped permits authored limits beyond one lap.
 * This is a rotation coordinate, not polar decomposition of affine shear.
 * @param {object} row Resolved endpoint. @returns {number} Signed radians.
 */
function angleAt(row) {
  let angle=0, sign=1;
  for (const n of [...row.ancestors,row.node].filter(Boolean)) {
    angle += sign*n.transform.rotation.y;
    sign *= Math.sign(n.transform.scale.x*n.transform.scale.z);
  }
  return angle;
}
function relativeAngle(a,b) { return angleAt(b)-angleAt(a); }
function turnSign(row) {
  const [a,b,c,d]=row.parent;
  return Math.sign(a*d-b*c);
}

/**
 * Read the authored zero and A orientation for the editor wedge without changing
 * play state. Both serialized limits and this diagnostic use radians.
 * @param {object} world Scene. @param {object} joint Hinge definition.
 * @returns {{angle:number,base:number}|null} Relative turn and world zero ray.
 */
export function hingeAngles(world,joint) {
  const map=entries(world),a=attachment(joint.a,map),b=attachment(joint.b,map);
  return a && b ? {angle:relativeAngle(a,b)-(joint.referenceAngle ?? 0),
    base:angleAt(a)+(joint.referenceAngle ?? 0)} : null;
}

/** Angular-off and nonphysics endpoints cannot rotate in response to a limit. */
function inverseMoment(row) {
  if (mass(row) === Infinity || row.node.behaviors.physics.angularResponse !== true) return 0;
  const i=momentOfInertia(row.node,row.parent);
  return i > 0 && Number.isFinite(i) ? 1/i : 0;
}

/**
 * Clamp relative turn from the authored pose, with inverse-inertia sharing.
 * Equal bounds deliberately lock. Only outward relative spin is cancelled; a
 * static endpoint absorbs the whole reaction. Optional limitBounce reflects
 * approach during projection, with inverse-inertia sharing. Pre-motor gating
 * remains a dead stop. Equal bounds lock, even with authored restitution.
 * @param {object} world Live root. @param {object} j Validated radians record.
 */
function limitHinge(world,j,rebound=true) {
  if (j.minAngle === undefined && j.maxAngle === undefined) return;
  const map=entries(world),a=attachment(j.a,map),b=attachment(j.b,map);
  const ia=inverseMoment(a),ib=inverseMoment(b),scale=Math.max(ia,ib);
  if (!(scale > 0) || !Number.isFinite(scale)) return;
  const total=ia/scale+ib/scale,wa=(ia/scale)/total,wb=(ib/scale)/total;
  const angle=relativeAngle(a,b)-j.referenceAngle;
  const target=Math.max(j.minAngle ?? -Infinity,Math.min(j.maxAngle ?? Infinity,angle));
  const error=angle-target;
  if (!Number.isFinite(error)) return;
  if (wa) rotateAboutMassCenter(a.node,a.node.transform.rotation.y+error*wa*turnSign(a));
  if (wb) rotateAboutMassCenter(b.node,b.node.transform.rotation.y-error*wb*turnSign(b));
  const spin=row=>[...row.ancestors,row.node].filter(Boolean).reduce((sum,n)=>{
    const r=map.get(n.id),p=n.behaviors?.physics;
    return sum+(p?.angularResponse === true ? (p.spin ?? 0)*turnSign(r) : 0);
  },0);
  let outward=spin(b)-spin(a);
  if ((angle <= (j.minAngle ?? -Infinity) && outward < 0)
      || (angle >= (j.maxAngle ?? Infinity) && outward > 0)) {
    // Motor gating calls with rebound=false: new motor work at an existing
    // stop is held as before. Only projection reflects arriving approach speed.
    if (rebound && j.limitBounce > 0) outward+=stopRebound(j,outward,j.minAngle === j.maxAngle);
    if (wa) a.node.behaviors.physics.spin=(a.node.behaviors.physics.spin ?? 0)+outward*wa*turnSign(a);
    if (wb) b.node.behaviors.physics.spin=(b.node.behaviors.physics.spin ?? 0)-outward*wb*turnSign(b);
  }
}


/**
 * Speed servo on B-minus-A world spin, never a position servo or linear force.
 * The optional acceleration cap is radians per second squared in records;
 * addJoint and the panel accept degrees. Missing strength uses 360 degrees/s^2.
 * Shares are normalized inverse origin inertia, just like hinge stops. Static
 * and angular-off partners absorb reaction without rotating. Gravity stays
 * torque-free, and spin alone cannot roll a wheel through surface friction.
 * @param {object} world Live root. @param {object} j Validated hinge record.
 * @param {number} dt Positive finite seconds, once per movement step.
 */
function driveHinge(world,j,dt) {
  if (jointWarning(j,world)) return;
  const map=entries(world),a=attachment(j.a,map),b=attachment(j.b,map);
  const ia=inverseMoment(a),ib=inverseMoment(b),scale=Math.max(ia,ib);
  if (!(scale > 0) || !Number.isFinite(scale)) return;
  const total=ia/scale+ib/scale,wa=(ia/scale)/total,wb=(ib/scale)/total;
  const spin=row=>[...row.ancestors,row.node].filter(Boolean).reduce((sum,n)=>{
    const r=map.get(n.id),p=n.behaviors?.physics;
    return sum+(p?.angularResponse === true ? (p.spin ?? 0)*turnSign(r) : 0);
  },0);
  const relative=spin(b)-spin(a),cap=(j.motorStrength ?? DEFAULT_MOTOR_STRENGTH)*dt;
  const change=Math.max(-cap,Math.min(cap,(j.motorSpeed ?? 0)-relative));
  if (!Number.isFinite(change)) return;
  if (wa) a.node.behaviors.physics.spin=(a.node.behaviors.physics.spin ?? 0)-change*wa*turnSign(a);
  if (wb) b.node.behaviors.physics.spin=(b.node.behaviors.physics.spin ?? 0)+change*wb*turnSign(b);
  // Cancel outward drive before integration too, avoiding repeated bound overshoot.
  // Post-movement stops still run after anchor torque; collision remains last.
  limitHinge(world,j,false);
}

/**
 * Coincide composed anchors using eight ordinary 80 percent mass projections.
 * Correction impulse is m*worldDisplacement/dt, applied at anchor minus origin.
 * Only HINGE accumulates cross(r,J); distance and slider remain torque-free.
 * Spin changes next movement, never orientation here, except explicit stops.
 * Offset-origin hinges can wobble because there is no center of mass model.
 * @param {object} world Root. @param {object} j Hinge. @param {number} dt Seconds.
 * @param {Map} impulses Per-hinge summed angular impulses for the shared clamp.
 */
function projectHinge(world,j,dt,impulses) {
  if (jointWarning(j,world)) return;
  limitHinge(world,j);
  const map=entries(world),a=attachment(j.a,map),b=attachment(j.b,map);
  if (usesMassCenter(a.node) || usesMassCenter(b.node)) {
    projectMassHinge(world,j,dt,impulses); return;
  }
  const [wa,wb]=weights(a,b),dx=(b.x-a.x)*JOINT_CORRECTION,dy=(b.y-a.y)*JOINT_CORRECTION;
  if (![dx,dy].every(Number.isFinite)) return;
  const sums=impulses.get(j) ?? [0,0];
  for (const [row,w,sign,index] of [[a,wa,1,0],[b,wb,-1,1]]) if (w) {
    const x=dx*w*sign,y=dy*w*sign;
    const rx=row.x-row.matrix[4],ry=row.y-row.matrix[5];
    const impulse=(rx*y-ry*x)*mass(row)/dt;
    if (Number.isFinite(impulse)) sums[index]+=impulse;
    shift(row,x,y);
  }
  impulses.set(j,sums);
  // Cancel relative anchor velocity, including spin's tangential velocity.
  const at=row=>{
    const v=velocity(row,map),p=row.node?.behaviors?.physics;
    const spin=p?.angularResponse === true ? (p.spin ?? 0)*turnSign(row) : 0;
    return [v[0]-spin*(row.y-(row.matrix?.[5] ?? row.y)),
      v[1]+spin*(row.x-(row.matrix?.[4] ?? row.x))];
  };
  const av=at(a),bv=at(b),vx=bv[0]-av[0],vy=bv[1]-av[1];
  if (wa) kick(a,vx*wa,vy*wa);
  if (wb) kick(b,-vx*wb,-vy*wb);
}


/**
 * COM hinges couple linear and angular anchor mobility in a 2 by 2 effective
 * mass solve. Reusing translation-only projection would cancel the pin speed
 * without its angular reaction, feeding the old far-origin wobble. Eight fixed
 * visits still remove 80 percent of positional error; collision remains last.
 * Position corrections rotate about C, while velocity impulses use cross(r,J)
 * with r = world pin minus active pivot. Whole-node mass still owns translation.
 * The accumulated velocity spin kick is clamped once to twenty radians/s per
 * endpoint per step, including repeated visits. No saved solver fields exist.
 * @param {object} world Root. @param {object} j Hinge. @param {number} dt Seconds.
 * @param {Map} impulses Per-step sums and already-applied bounded spin changes.
 */
function projectMassHinge(world,j,dt,impulses) {
  const rows = () => {
    const map=entries(world);
    return {map,ends:[attachment(j.a,map),attachment(j.b,map)].map(row=>{
      const pivot=row.node ? angularPivot(row.node,row.matrix) : [row.x,row.y];
      return {row,r:[row.x-pivot[0],row.y-pivot[1]],im:1/mass(row),ii:inverseMoment(row)};
    })};
  };
  const cross=(r,x,y)=>r[0]*y-r[1]*x;
  const solve=(ends,x,y)=>{
    let xx=0,xy=0,yy=0;
    for (const e of ends) {
      xx+=e.im+e.ii*e.r[1]*e.r[1];
      xy-=e.ii*e.r[0]*e.r[1];
      yy+=e.im+e.ii*e.r[0]*e.r[0];
    }
    const det=xx*yy-xy*xy;
    if (!(det > 0) || !Number.isFinite(det)) return null;
    const result=[(yy*x-xy*y)/det,(xx*y-xy*x)/det];
    return result.every(Number.isFinite) ? result : null;
  };
  let {ends}=rows();
  const correction=solve(ends,(ends[1].row.x-ends[0].row.x)*JOINT_CORRECTION,
    (ends[1].row.y-ends[0].row.y)*JOINT_CORRECTION);
  if (correction) for (const [i,e] of ends.entries()) {
    const sign=i ? -1 : 1, x=correction[0]*sign,y=correction[1]*sign;
    if (e.im) shift(e.row,x*e.im,y*e.im);
    if (e.ii) rotateAboutMassCenter(e.row.node,e.row.node.transform.rotation.y+
      cross(e.r,x,y)*e.ii*turnSign(e.row));
  }
  // Recompose after projection: arms must follow the actual new pin positions.
  const current=rows(),map=current.map; ends=current.ends;
  const speeds=ends.map(e=>{
    const v=velocity(e.row,map),p=e.row.node?.behaviors?.physics;
    const spin=p?.angularResponse === true ? (p.spin ?? 0)*turnSign(e.row) : 0;
    return [v[0]-spin*e.r[1],v[1]+spin*e.r[0]];
  });
  const impulse=solve(ends,speeds[1][0]-speeds[0][0],speeds[1][1]-speeds[0][1]);
  if (!impulse) return;
  const sums=impulses.get(j) ?? [0,0,0,0];
  for (const [i,e] of ends.entries()) {
    const sign=i ? -1 : 1,x=impulse[0]*sign,y=impulse[1]*sign;
    if (e.im) kick(e.row,x*e.im,y*e.im);
    if (!e.ii) continue;
    sums[i]+=cross(e.r,x,y)*e.ii*turnSign(e.row);
    const bounded=Math.max(-20,Math.min(20,sums[i]));
    const p=e.row.node.behaviors.physics,spin=(p.spin ?? 0)+bounded-sums[i+2];
    if (Number.isFinite(spin)) { p.spin=spin; sums[i+2]=bounded; }
  }
  impulses.set(j,sums);
}

/**
 * Validate a detached motor leaf. jointKind defaults to HINGE for old projects.
 * HINGE stores radians/s; explicit SLIDER stores world units/s. The actor
 * owns attachment targeting; jointName narrows it by exact nonempty name.
 * Kind still must match so radians and world units can never cross.
 * Speed is required even when disabling so one rule shape has one contract.
 * @param {object} action Stored leaf. @returns {object} Detached validated leaf.
 */
export function copyJointMotorAction(action) {
  if (action?.kind !== 'setJointMotorSpeed' || !Number.isFinite(action.speed)
      || (action.on !== undefined && typeof action.on !== 'boolean')
      || (action.jointKind !== undefined && !['HINGE','SLIDER'].includes(action.jointKind))
      || (action.jointName !== undefined && (typeof action.jointName !== 'string' || !action.jointName.trim()))
      || action.target !== undefined) {
    throw new TypeError('Motor action requires finite speed, optional boolean on and no target selector.');
  }
  return {kind:'setJointMotorSpeed',speed:action.speed,
    ...(action.jointKind !== undefined && {jointKind:action.jointKind}),
    ...(action.jointName !== undefined && {jointName:action.jointName}),
    ...(action.on !== undefined && {on:action.on})};
}

/**
 * Author signed B-minus-A motor speed, degrees/s by default or world units/s
 * with {jointKind:'SLIDER'}. Separate units never mix across joint kinds.
 * Omit on to retain an existing enabled state. First use on a plain joint opts
 * in unless explicitly off. Zero with motor on brakes the selected relative velocity and holds.
 * @param {number} speed Finite signed speed in the selected kind's authoring units.
 * @param {object} [options] Optional on flag, HINGE or SLIDER jointKind and exact jointName.
 * @returns {object} Validated leaf in radians/s for HINGE or world units/s for SLIDER.
 */
export function jointMotorSpeedAction(speed,{on,jointKind,jointName} = {}) {
  if (!Number.isFinite(speed)) throw new TypeError('Motor speed must be finite.');
  return copyJointMotorAction({kind:'setJointMotorSpeed',speed:jointKind === 'SLIDER' ? speed : speed*Math.PI/180,
    ...(jointKind !== undefined && {jointKind}),
    ...(jointName !== undefined && {jointName}),
    ...(on !== undefined && {on})});
}

/**
 * Apply a rule to live joints of the selected kind attached to this actor.
 * Optional jointName selects one exact unique name, never a detached joint.
 * The absent-selector branch preserves legacy filtering and mutation order.
 * Mutate only motor fields on existing records, preserving endpoint bindings,
 * reference poses, joint order and retirement identity. Rules run after motion;
 * the servo reads these writes on the next movement pass, never mid-solve.
 * Impossible attachments warn once per firing and return zero. Other legacy
 * actions often fail silently; this explicit console warning is the motor rule
 * convention, complementing author-time jointWarning feedback.
 * @param {object} world Scene root. @param {object} actor Firing node.
 * @param {object} action Validated storage-unit leaf. @returns {number} Matching joints set.
 */
export function setAttachedJointMotorSpeed(world,actor,action) {
  const accepted = copyJointMotorAction(action);
  const rows = world.joints?.length ? live(world) : {map:new Map(),active:[]};
  const kind = accepted.jointKind ?? 'HINGE';
  const hinges = rows.active.filter(j => j.kind === kind
    // Keep the same live identity gate for named and legacy actions.
    && (accepted.jointName === undefined || (j.name?.trim() && j.name === accepted.jointName))
    && [j.a,j.b].some(e => e.nodeId && rows.map.get(e.nodeId)?.node === actor));
  if (!hinges.length) {
    console.warn('setJointMotorSpeed: acting node has no attached live '+kind.toLowerCase()+'.');
    return 0;
  }
  for (const j of hinges) {
    const plain = ['motorEnabled','motorSpeed','motorStrength'].every(k => j[k] === undefined);
    if (plain) {
      j.motorEnabled = true;
      j.motorStrength = kind === 'SLIDER' ? DEFAULT_SLIDER_MOTOR_STRENGTH : DEFAULT_MOTOR_STRENGTH;
    }
    j.motorSpeed = accepted.speed;
    if (accepted.on !== undefined) j.motorEnabled = accepted.on;
  }
  return hinges.length;
}
