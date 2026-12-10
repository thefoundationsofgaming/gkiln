import { composeWorldTransform } from './transform.js';

/**
 * Distance and slider constraints shared by authoring, serialization and play. Endpoints
 * are {nodeId, x, y} local offsets or {x, y} fixed world points. This is a
 * translation-only solver: attachment offsets do not impart angular momentum.
 * Springs kick Drift before movement. Rigid projection follows movement and
 * precedes collision, so walls win any unsatisfiable joint/contact conflict.
 * Missing lists do no work and add no serialized or runtime project fields.
 */
export const MAX_JOINTS = 64;
export const JOINT_ITERATIONS = 8;
export const JOINT_CORRECTION = 0.8;
const bindings = new WeakMap();
const identity = [1,0,0,1,0,0];
const finite = n => Number.isFinite(n) && n >= 0;

/** Validate and detach one endpoint without coercing strings or infinities. */
function endpoint(e) {
  if (!e || !Number.isFinite(e.x ?? 0) || !Number.isFinite(e.y ?? 0)
      || (e.nodeId !== undefined && (typeof e.nodeId !== 'string' || !e.nodeId))) {
    throw new TypeError('Joint endpoint requires finite coordinates and a node identity or world point.');
  }
  return { ...(e.nodeId !== undefined && {nodeId:e.nodeId}), x:e.x ?? 0, y:e.y ?? 0 };
}

/**
 * Copy optional project data atomically. Names are unique, order is solver order.
 * Targets are explicit in saved data; addJoint alone supplies author-time length.
 * @param {object[]|undefined} value Authored list. @returns {object[]|undefined}
 */
export function copyJoints(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_JOINTS) throw new TypeError('At most 64 joints are allowed.');
  const names = new Set();
  return value.map(j => {
    if (!j || typeof j.name !== 'string' || !j.name.trim() || names.has(j.name)
        || !['RIGID','SPRING','SLIDER'].includes(j.kind) || (j.kind !== 'SLIDER' && !finite(j.distance))) {
      throw new TypeError('Joint requires a unique name, supported kind and finite nonnegative distance for distance links.');
    }
    names.add(j.name);
    const a = endpoint(j.a), b = endpoint(j.b);
    if (!a.nodeId && !b.nodeId) throw new TypeError('A joint needs at least one node endpoint.');
    const stiffness = j.stiffness ?? 30, damping = j.damping ?? 6;
    if (!finite(stiffness) || !finite(damping)) throw new TypeError('Joint stiffness and damping must be finite and nonnegative.');
    if (j.kind === 'SLIDER') {
      const axis = j.axis ?? {x:1,y:0}, mode = j.mode ?? 'RIGID';
      const size = Math.hypot(axis?.x,axis?.y);
      if (!['RIGID','SPRING'].includes(mode) || !Number.isFinite(axis?.x)
          || !Number.isFinite(axis?.y) || !Number.isFinite(size) || !(size > 0)) {
        throw new TypeError('Slider requires RIGID or SPRING mode and a finite nonzero axis.');
      }
      const {minTravel,maxTravel} = j;
      if ((minTravel !== undefined && !Number.isFinite(minTravel))
          || (maxTravel !== undefined && !Number.isFinite(maxTravel))
          || (minTravel !== undefined && maxTravel !== undefined && minTravel > maxTravel)) {
        throw new TypeError('Slider travel limits must be finite, with minTravel <= maxTravel.');
      }
      return {name:j.name,kind:j.kind,mode,a,b,axis:{x:axis.x,y:axis.y},
        ...(minTravel !== undefined && {minTravel}), ...(maxTravel !== undefined && {maxTravel}),
        ...(mode === 'SPRING' && {stiffness,damping})};
    }
    return {name:j.name,kind:j.kind,a,b,distance:j.distance,
      ...(j.kind === 'SPRING' && {stiffness,damping})};
  });
}

/** Compose the same parent matrices as rendering, in stable tree order. */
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
  if (!e.nodeId) return {x:e.x,y:e.y,node:null,parent:identity,ancestors:[]};
  const row = map.get(e.nodeId);
  if (!row) return null;
  const m = row.matrix;
  return {...row,x:m[4]+m[0]*e.x+m[2]*e.y,y:m[5]+m[1]*e.x+m[3]*e.y};
}

/** Read detached world points for the selected editor gizmo or code tools. */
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
  const x = m[0]*j.axis.x+m[2]*j.axis.y, y = m[1]*j.axis.x+m[3]*j.axis.y;
  const size = Math.hypot(x,y);
  return size > 0 && Number.isFinite(size) ? {x:x/size,y:y/size} : null;
}

/** Same-body constraints are legal and deliberately inert, with visible feedback. */
export function jointWarning(joint,world) {
  if (joint.kind === 'SLIDER' && world && !jointAxis(world,joint)) {
    return 'Composed slider axis is zero or nonfinite. Solving is suspended until the axis is representable.';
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
  if (copied === undefined) delete world.joints;
  else world.joints = copied;
  return true;
}

/**
 * Add one joint with current separation as the distance default. Sliders default
 * to A-local +X, unbounded travel and RIGID mode, without a distance field. Code may call
 * this after spawning once concrete live ids exist; spawn rule templates do not
 * carry cross-instance joints. Returns the detached accepted definition.
 */
export function addJoint(world,definition) {
  const a = endpoint(definition.a), b = endpoint(definition.b);
  const points = jointPoints(world,{a,b});
  if (!points) throw new TypeError('Joint endpoint node not found.');
  const j = {...definition,a,b,distance:definition.distance ?? Math.hypot(points.b.x-points.a.x,points.b.y-points.a.y)};
  setJoints(world,[...(world.joints ?? []),j]);
  return world.joints[world.joints.length-1];
}

/** Convert a world displacement or velocity into parent-local coordinates. */
function local(row,x,y) {
  const [a,b,c,d] = row.parent, det = a*d-b*c;
  if (!det) return null;
  const v = [(d*x-c*y)/det,(a*y-b*x)/det];
  return v.every(Number.isFinite) ? v : null;
}

/** Physics mass belongs to the whole node. Singular parents are immovable. */
function mass(row) {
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
    x += a*v.vx+c*v.vy; y += b*v.vx+d*v.vy;
  }
  return [x,y];
}

/** Apply only representable finite velocity updates, never poison future frames. */
function kick(row,x,y) {
  if (mass(row) === Infinity) return;
  const v = local(row,x,y), old = row.node.behaviors.drift ?? {kind:'drift',vx:0,vy:0};
  if (v && [old.vx+v[0],old.vy+v[1]].every(Number.isFinite)) {
    row.node.behaviors.drift = {...old,vx:old.vx+v[0],vy:old.vy+v[1]};
  }
}

/** Finite translation only; no rotation, torque or per-part mass is implied. */
function shift(row,x,y) {
  const v = local(row,x,y), p = row.node?.transform.position;
  if (p && v && [p.x+v[0],p.y+v[1]].every(Number.isFinite)) { p.x+=v[0]; p.y+=v[1]; }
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
  for (let pass=0;pass<JOINT_ITERATIONS;pass++) for (const j of active) {
    if (jointWarning(j)) continue;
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
}

/**
 * Project one slider visit, recomposing after each authored constraint. Rigid
 * transverse error uses the distance solver's 80 percent correction; springs
 * keep their transverse freedom. Stops clamp signed B-minus-A world travel in
 * the same eight-iteration pass, with inverse-mass sharing and no restitution.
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
  const outward=(travel <= (j.minTravel ?? -Infinity) && along < 0)
    || (travel >= (j.maxTravel ?? Infinity) && along > 0) ? along : 0;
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
