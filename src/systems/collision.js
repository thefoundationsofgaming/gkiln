import { tilemapColliders } from '../tilemap.js';
import { finishSleepFrame, touchSleep, isSleeping, resetSleep } from '../sleep.js';
import { angularPivot, centerMoment, usesMassCenter } from '../mass-properties.js';
import { collisionAdmission } from '../collision-layers.js';
import { copyCollisionParts } from '../collision-parts.js';
import { composeWorldTransform } from '../transform.js';


/** Maximum total spin kick per resolved body pair, in radians per second. */
export const MAX_CONTACT_SPIN_CHANGE = 20;
// Narrow-phase geometry and raster collider recipes stay projected XY.
// Only authored position, velocity and angular bridges use canonical XZ/Y.
const inertiaWarnings = new WeakSet();

/**
 * Compute mass moment about the active pivot. COM is an explicit opt-in;
 * the legacy origin arithmetic below is kept unchanged for absent or false.
 * The visible base contributes even when collision parts replace its collider.
 * Each part contributes independently, including sensor parts as authored mass.
 * In composed world geometry a box is m*(|u|^2+|v|^2)/3 and an ellipse
 * is m*(|u|^2+|v|^2)/4, where u and v are half-axis vectors.
 * Add m*|offset|^2 for each part. Identity transforms give the familiar
 * box m*(w*w+h*h)/12 and circle m*r*r/2 formulas.
 * @param {object} node Body. @param {number[]} parent Composed parent matrix.
 * @returns {number} World-space mass moment; nonfinite results fail safe.
 */
export function momentOfInertia(node,parent=[1,0,0,1,0,0]) {
  if (usesMassCenter(node)) return centerMoment(node,parent);
  const mass = node.behaviors?.physics?.mass ?? 1;
  const m = composeWorldTransform(parent,node.transform);
  const square = (x,y) => x*x+y*y;
  const box = (w,h) => (square(m[0]*w,m[1]*w)+square(m[2]*h,m[3]*h))/12;
  const s = node.shape;
  let inertia = s?.kind === 'rect' ? mass*box(s.w,s.h)
    : s?.kind === 'circle' ? mass*s.r*s.r*(square(m[0],m[1])+square(m[2],m[3]))/4 : 0;
  for (const p of copyCollisionParts(node.collisionParts) ?? []) {
    inertia += (p.mass ?? mass)*(box(p.w,p.h)+square(m[0]*p.x+m[2]*p.y,m[1]*p.x+m[3]*p.y));
  }
  return inertia;
}

/**
 * Choose a deterministic contact patch midpoint, not either shape's center.
 * Normal supports locate the plane; intersected tangent supports locate the
 * patch. This makes a centered face strike torque-free and retains off-center
 * leverage. Curves use exact affine supports, not an axis-aligned substitute.
 * Angular-off pairs skip this work entirely, preserving their numerical path.
 */
function angularContact(hit,a,b) {
  if (!a.origin && !b.origin) return hit;
  const n = hit.normal, t = [-n[1],n[0]];
  const along = (s,d) => dot(support(s,d),t);
  const low = Math.max(along(a,t.map(v=>-v)),along(b,t.map(v=>-v)));
  const high = Math.min(along(a,t),along(b,t));
  const tangent = (low+high)/2;
  const normal = (dot(support(a,n),n)+dot(support(b,n.map(v=>-v)),n))/2;
  const point = [n[0]*normal+t[0]*tangent,n[1]*normal+t[1]*tangent];
  return {...hit,armA:a.origin && sub(point,a.origin),armB:b.origin && sub(point,b.origin)};
}

/**
 * Apply a summed world angular impulse for a collision or hinge correction.
 * The shared clamp and reflected-parent sign keep both response paths identical.
 * @param {object} entry Body and composed parent. @param {number} impulse cross(r,J).
 * Apply the summed correction, restitution and friction angular impulse once.
 * No orientation changes inside collision: linear collision keeps final authority.
 * Reflection of a parent reverses the sign of its child's local rotation axis.
 * Zero/nonfinite inertia warns once per live body and never poisons spin.
 */
export function applyContactSpin(entry,impulse) {
  const p = solid(entry);
  if (p?.angularResponse !== true) return;
  const inertia = momentOfInertia(entry.node,entry.parent);
  if (!(inertia > 0) || !Number.isFinite(inertia)) {
    if (!inertiaWarnings.has(entry.node)) {
      inertiaWarnings.add(entry.node);
      console.warn('Angular response suspended: zero or nonfinite inertia for '+entry.node.name);
    }
    return;
  }
  const [a,b,c,d] = entry.parent;
  const delta = Math.max(-MAX_CONTACT_SPIN_CHANGE,Math.min(MAX_CONTACT_SPIN_CHANGE,impulse/inertia));
  const spin = (p.spin ?? 0)+delta*Math.sign(a*d-b*c);
  if (Number.isFinite(spin) && delta) p.spin = spin;
}

/** Play-only pair history. Weak ownership never adds fields to project nodes. */
const overlaps = new WeakMap();
/** Prior touching part indices prevent filter edits from inventing legacy exits. */
const overlapMembers = new WeakMap();
/** Resolved impacts belong to this pass only, including swept first contacts. */
const impacts = new WeakMap();

/** Maximum collision passes after a drop request, independent of elapsed time. */
export const DROP_THROUGH_FRAMES = 30;
/** One weakly held countdown per recipient, never part of authored node data. */
const oneWayPasses = new WeakMap();

/**
 * Refresh a recipient's single drop-through window without touching velocity.
 * Collision, not a timer or serialized flag, owns clearance and expiry.
 * @param {object} node Live recipient. @returns {boolean} Whether accepted.
 */
export function beginOneWayPass(node) {
  if (!node?.transform) return false;
  oneWayPasses.set(node, DROP_THROUGH_FRAMES);
  return true;
}

/** Detached diagnostic countdown; zero means ordinary one-way admission. */
export function readOneWayPass(node) { return oneWayPasses.get(node) ?? 0; }

/**
 * Finish each collision pass after response and detection have used its state.
 * Inclusive contact counts as overlap so a resting request gets its first fall.
 * Only admitted partner pairs count; sensors remain geometry for clearance but
 * never acquire response. A fully clear body or an exhausted countdown expires.
 * @param {object[]} entries Final composed bodies. @param {function} admits Layer gate.
 */
function finishOneWayPasses(world, entries, admits) {
  // A recipient can lose its last collider during play. No geometry means clear,
  // not a countdown that silently stops advancing outside the collider list.
  const byNode = new Map(entries.map(entry => [entry.node,entry]));
  const nodes = [];
  const visit = node => { nodes.push(node); node.children.forEach(visit); };
  visit(world);
  for (const node of nodes) {
    const entry = byNode.get(node) ?? {node,shapes:[]};
    const remaining = oneWayPasses.get(entry.node);
    if (remaining === undefined) continue;
    const touching = entries.some(other => other.node !== entry.node
      && admits(entry.node,other.node) && entry.shapes.some(shape =>
        other.shapes.some(part => admits(shape,part) && part.oneWay && shapesTouch(shape,part))));
    if (!touching || remaining <= 1) oneWayPasses.delete(entry.node);
    else oneWayPasses.set(entry.node,remaining - 1);
  }
}

/**
 * Compare collision snapshots by node identity without repeating detection math.
 * @param {Array<[object, object]>} previous Previous collision pairs.
 * @param {Array<[object, object]>} current Current collision pairs.
 * @returns {{begins: Array, ends: Array}} Ordered, detached edge queues.
 */
export function overlapEdges(previous, current) {
  const contains = (pairs, a, b) => pairs.some(([x, y]) => x === a && y === b || x === b && y === a);
  return { begins: current.filter(([a, b]) => !contains(previous, a, b)),
    ends: previous.filter(([a, b]) => !contains(current, a, b)) };
}

/**
 * Forget removed subtrees without synthesizing exit events for dead nodes.
 * @param {object} world Disposable play root.
 * @param {Set<object>} removed All removed nodes including descendants.
 */
export function forgetOverlaps(world, removed) {
  for (const node of removed) oneWayPasses.delete(node);
  overlaps.set(world, (overlaps.get(world) ?? []).filter(pair => !pair.some(node => removed.has(node))));
  overlapMembers.set(world,(overlapMembers.get(world) ?? []).filter(record => !removed.has(record.a) && !removed.has(record.b)));
}

/** Discard history when a caller reuses a root for a fresh play session. */
export function resetOverlaps(world) {
  resetSleep(world);
  rotationFrames.delete(world);
  overlaps.delete(world); overlapMembers.delete(world); motionFrames.delete(world);
  const visit = node => { oneWayPasses.delete(node); node.children.forEach(visit); };
  visit(world);
}

/**
 * Build the exact affine image of a centered primitive. Rectangles may become
 * parallelograms under nonuniform ancestor scale; circles may become ellipses.
 * Keeping both basis vectors avoids silently discarding shear or reflection.
 * @param {object} node Scene node. @param {number[]} m World affine matrix.
 * @returns {object} Ephemeral geometry, not serialized node data.
 */
export function collisionShape(node, m) {
  const s = node.shape, rect = s.kind === 'rect';
  const u = rect ? s.w / 2 : s.r, v = rect ? s.h / 2 : s.r;
  return { node, ...(node.behaviors?.physics?.angularResponse === true && {origin:angularPivot(node,m)}), ...(node.behaviors?.physics?.sensor === true && {sensor:true}),
    ...(node.behaviors?.physics?.oneWay === true && {oneWay:localUp(m)}), kind: s.kind, x: m[4], y: m[5],
    u: [m[0]*u, m[1]*u], v: [m[2]*v, m[3]*v] };
}

/**
 * Expand optional local rectangles through the node's full composed transform.
 * Each authored layer travels with its geometry so every narrow-phase path
 * shares mutual admission before measuring contact or impact strength.
 * The fallback deliberately calls the original primitive builder unchanged.
 * @param {object} node Scene node. @param {number[]} m World affine matrix.
 * @returns {object[]} Geometry in stable authored part order.
 */
export function collisionShapes(node,m) {
  // Render-only nodes never enter broad phase, even after direct data edits.
  if (node.kind === 'text' || node.shape?.kind === 'text') return [];
  const parts = copyCollisionParts(node.collisionParts);
  if (!parts?.length) return node.shape?.kind === 'rect' || node.shape?.kind === 'circle'
    ? [collisionShape(node,m)] : [];
  return parts.map(p => ({...collisionShape({shape:{kind:'rect',w:p.w,h:p.h}},m),node,
    ...(node.behaviors?.physics?.angularResponse === true && {origin:angularPivot(node,m)}),
    ...(p.layer !== undefined && {layer:p.layer}),
    ...(p.mass !== undefined && {mass:p.mass}),
    ...((p.sensor === true || node.behaviors?.physics?.sensor === true) && {sensor:true}),
    ...((p.oneWay ?? node.behaviors?.physics?.oneWay) === true && {oneWay:localUp(m)}),
    x:m[4]+m[0]*p.x+m[2]*p.y, y:m[5]+m[1]*p.x+m[3]*p.y}));
}

/**
 * Choose response geometry only. A body sensor stamps every ephemeral part;
 * filtering here prevents separation, bounce, friction and implicit wall response.
 * Detection retains the unfiltered geometry and stable authored pair order.
 * @param {object[]} shapes Composed primitives. @returns {object[]} Solid parts.
 */
const responseParts = shapes => shapes.filter(shape => !shape.sensor);
/** Composed local up, including ancestor rotation, reflection and scale. */
function localUp(m) {
  const size = Math.hypot(m[2],m[3]);
  return size ? [-m[2]/size,-m[3]/size] : [0,0];
}

/**
 * A one-way primitive exposes only its local-up supporting face. Require the
 * other shape to begin wholly above that plane, approach it or rest on it, and
 * contact its outward side. Sideways and underside overlaps never recover out.
 * The captured start plane makes deep downward steps land while upward passage
 * cannot become a correction on the following solver revisit. Tiny roundoff at
 * a resting face is tolerated; no persistent latch or serialized state exists.
 * @param {object} platform Captured one-way geometry, or an ordinary primitive.
 * @param {object} other Captured partner. @param {number[]} outward Contact normal.
 * @param {number[]} travel Partner displacement relative to platform.
 * @returns {boolean} Whether this face admits full ordinary solid response.
 */
function allowsFace(platform,other,outward,travel) {
  if (!platform.oneWay) return true;
  // The partner opts out of this face only, never a normal solid sibling.
  if (oneWayPasses.has(other.node)) return false;
  const up = platform.oneWay;
  const tolerance = 1e-10*Math.max(1,length(platform.u),length(platform.v),length(other.u),length(other.v));
  return dot(outward,up) > 1e-8 && dot(travel,up) <= tolerance
    && dot(sub(support(other,up.map(v=>-v)),support(platform,up)),up) >= -tolerance;
}

/** Both partners must permit response; sensors always win over one-way flags. */
function allowsResponse(a,b,hit,travel) {
  return !a.sensor && !b.sensor
    && allowsFace(a,b,hit.normal,travel.map(v=>-v))
    && allowsFace(b,a,hit.normal.map(v=>-v),travel);
}

/** Shallowest admitted part pair, preserving legacy arithmetic and tie order. */
function responseContact(a,b,aa=a,bb=b,travel=[0,0],admits=()=>true) {
  let best = null;
  for (let x=0;x<a.length;x++) for (let y=0;y<b.length;y++) {
    if (!admits(a[x],b[y]) || a[x].sensor || b[y].sensor) continue;
    const hit = contactTranslation(a[x],b[y]);
    if (hit && allowsResponse(aa[x],bb[y],hit,travel)
        && (!best || hit.depth < best.depth)) best = angularContact({...hit,massA:a[x].mass,massB:b[y].mass},a[x],b[y]);
  }
  return best;
}

/** Choose one shallowest part contact; equal depths retain authored pair order. */
export function compoundContact(a,b,admits=()=>true) {
  let best = null;
  for (const x of a) for (const y of b) {
    if (!admits(x,y)) continue;
    const hit = contactTranslation(x,y);
    if (hit && (!best || hit.depth < best.depth)) best = hit;
  }
  return best;
}

/** Frame-start geometry is play-only and consumed by the next collision pass. */
const motionFrames = new WeakMap();
/** Maximum angular interval before extent refinement, two degrees in radians. */
export const ROTATIONAL_SWEEP_STEP = Math.PI/90;
/** At most 64 coarse poses and 16 first-contact refinements per admitted pair. */
export const ROTATIONAL_SWEEP_CAP = 64;
const rotationFrames = new WeakMap();

/**
 * Count intervals from unwrapped travel and the smallest collider half-width
 * relative to its farthest pivot extent. No wall-dependent or random budget.
 * The hard cap bounds work, so arbitrarily thin features can still be missed.
 * @param {number} angle Absolute accumulated radians along the parent path.
 * @param {object[]} shapes Final composed parts. @param {number[]} pivot World XY.
 * @returns {number} Deterministic interval count, zero for stationary geometry.
 */
export function rotationalSampleCount(angle,shapes,pivot) {
  if (!angle) return 0;
  const extent = Math.max(1e-12,...shapes.map(s=>Math.hypot(s.x-pivot[0],s.y-pivot[1])+length(s.u)+length(s.v)));
  const width = Math.min(...shapes.flatMap(s=>[length(s.u),length(s.v)]).filter(n=>n>0));
  const step = Math.min(ROTATIONAL_SWEEP_STEP,Math.atan2(width,extent));
  return Math.min(ROTATIONAL_SWEEP_CAP,Math.max(1,Math.ceil(Math.abs(angle)/step)));
}

/**
 * Weak, single-pass local angle snapshots retain full turns, including motors
 * and glides. World orientation cannot be unwrapped from endpoint matrices.
 * Paths include every ancestor so reflection, shear and COM use the renderer's
 * exact composition. Position and scale use their END values: no linear sweep
 * is added here. The existing independent translation solver remains intact.
 */
function captureRotationFrame(world) {
  const frame = new Map();
  function visit(node,path) {
    const chain = [...path,node];
    frame.set(node,{angle:node.transform.rotation.y,chain});
    node.children.forEach(child=>visit(child,chain));
  }
  visit(world,[]); rotationFrames.set(world,frame);
}

/** Detached sampled geometry, anchored at the final active world pivot. */
function rotationPose(entry,frame,time) {
  const record = frame?.get(entry.node);
  if (!record || entry.node.behaviors?.physics?.rotationalSweep !== true || isSleeping(entry.node)) return null;
  let matrix = [1,0,0,1,0,0], parent = matrix, travel = 0;
  for (const node of record.chain) {
    const old = frame.get(node).angle, delta = node.transform.rotation.y-old;
    travel += Math.abs(delta);
    parent = matrix;
    matrix = composeWorldTransform(parent,{...node.transform,rotation:{...node.transform.rotation,y:old+delta*time}});
  }
  if (!travel) return null;
  const pivot = angularPivot(entry.node,composeWorldTransform(entry.parent,entry.node.transform));
  const at = angularPivot(entry.node,matrix);
  matrix[4] += pivot[0]-at[0]; matrix[5] += pivot[1]-at[1];
  const shapes = collisionShapes(entry.node,matrix);
  return {shapes,parent,matrix,pivot,travel,chain:record.chain,
    count:rotationalSampleCount(travel,entry.shapes,pivot)};
}

/**
 * Earliest sampled contact in stable part order. Sixteen bisections refine the
 * first hitting interval; this is sampled coverage, not an analytic arc TOI.
 * Solid policy uses the original one-way faces and measured frame travel.
 * Sensors share the same poses but never enter response or clamp a transform.
 */
function rotationalContact(a,b,frame,old,velocity,dt,sensors=false) {
  const ra = rotationPose(a,frame,1), rb = rotationPose(b,frame,1);
  const count = Math.max(ra?.count ?? 0,rb?.count ?? 0);
  if (!count) return null;
  const admits = frame.admits;
  const travel = sub(velocity.get(a.node),velocity.get(b.node)).map(v=>v*dt);
  const at = time => {
    const aa = rotationPose(a,frame,time)?.shapes ?? a.shapes;
    const bb = rotationPose(b,frame,time)?.shapes ?? b.shapes;
    let best = null;
    for (let x=0;x<aa.length;x++) for (let y=0;y<bb.length;y++) {
      if (!admits(aa[x],bb[y])) continue;
      if (sensors ? !(aa[x].sensor || bb[y].sensor || aa[x].oneWay || bb[y].oneWay) : aa[x].sensor || bb[y].sensor) continue;
      const hit = contactTranslation(aa[x],bb[y]);
      if (!hit || (!sensors && !allowsResponse(old?.get(a.node)?.[x] ?? aa[x],old?.get(b.node)?.[y] ?? bb[y],hit,travel))) continue;
      if (!best || hit.depth < best.depth) best = angularContact({...hit,massA:aa[x].mass,massB:bb[y].mass},aa[x],bb[y]);
    }
    return best;
  };
  // A motor can press again from last pass's contact. Keep the time-zero
  // barrier for inward motion, but allow an outward bounce to leave freely.
  const initial=at(0);
  if (initial) {
    const next=at(1/(count*65536));
    if (next && next.depth>initial.depth+1e-12) return {...initial,time:0,rotation:true};
  }
  for (let sample=1;sample<=count;sample++) {
    let hit = at(sample/count);
    if (!hit) continue;
    let lo=(sample-1)/count,hi=sample/count;
    for (let k=0;k<16;k++) {
      const mid=(lo+hi)/2, candidate=at(mid);
      if (candidate) {hi=mid;hit=candidate;} else lo=mid;
    }
    return {...hit,time:hi,rotation:true};
  }
  return null;
}

/**
 * Collision owns final orientation. Clamp the contributing local angle path,
 * then restore the contacted body's endpoint pivot through the inverse parent.
 * Parent-driven rotation may therefore be truncated too, never a hidden joint
 * rewrite. Contact arms and inertia are evaluated in this actual contact pose.
 */
function clampRotation(entries,frame,time) {
  const poses=entries.map(entry=>rotationPose(entry,frame,time));
  const angles=new Map();
  for (const pose of poses) if (pose) for (const node of pose.chain) {
    const old=frame.get(node).angle;
    angles.set(node,old+(node.transform.rotation.y-old)*time);
  }
  for (const [node,angle] of angles) node.transform.rotation.y=angle;
  entries.forEach((entry,index)=>{
    const pose=poses[index]; if (!pose) return;
    let matrix=[1,0,0,1,0,0],parent=matrix;
    for (const node of pose.chain) {parent=matrix;matrix=composeWorldTransform(parent,node.transform);}
    const at=angularPivot(entry.node,matrix);
    translate({...entry,parent},pose.pivot[0]-at[0],pose.pivot[1]-at[1]);
  });
}

/** Contact normal angular impulse, delivered through the existing spin clamp. */
function rotationalImpulse(a,b,hit) {
  const ends = [[a,hit.armA,1],[b,hit.armB,-1]].map(([entry,arm,sign])=>{
    const p=solid(entry), inertia=p?.angularResponse === true ? momentOfInertia(entry.node,entry.parent) : 0;
    const handed=Math.sign(entry.parent[0]*entry.parent[3]-entry.parent[1]*entry.parent[2]);
    return {entry,p,sign,handed,c:cross(arm ?? [0,0],hit.normal),inverse:inertia>0 && Number.isFinite(inertia)?1/inertia:0};
  });
  const speed=ends.reduce((s,e)=>s+e.sign*e.c*(e.p?.spin ?? 0)*e.handed,0);
  const inverse=ends.reduce((s,e)=>s+e.c*e.c*e.inverse,0);
  if (!(speed>0 && inverse>0)) return [0,0];
  return ends.map(e=>-e.sign*e.c*speed*(1+(e.p?.bounce ?? 0))/inverse);
}


/**
 * Snapshot every composed collider before movement, including ancestor motion.
 * Queue, Drift and any other translation therefore share one measured segment.
 * @param {object} world Disposable root, never serialized.
 */
export function capturePhysicsFrame(world) {
  motionFrames.set(world,new Map(responseShapes(world).map(e=>[e.node,e.shapes])));
  captureRotationFrame(world);
}

const dot = (a,b) => a[0]*b[0]+a[1]*b[1];
const sub = (a,b) => [a[0]-b[0], a[1]-b[1]];
const cross = (a,b) => a[0]*b[1]-a[1]*b[0];
const center = a => [a.x,a.y];
const length = a => Math.hypot(...a);

/** Radius only when the affine image is still a true circle. */
function radius(a) {
  if (a.kind !== 'circle') return null;
  const u = length(a.u), v = length(a.v), e = 32*Number.EPSILON;
  return Math.abs(u-v) <= e*Math.max(u,v) && Math.abs(dot(a.u,a.v)) <= e*u*v ? u : null;
}
/** Inclusive floating contact; axis-aligned rectangle legacy checks stay exact. */
const within = (distance, limit) => distance <= limit + 32*Number.EPSILON*Math.max(1,distance,limit);

/** Four face normals implement SAT, also for sheared world rectangles. */
function rectangles(a,b) {
  const delta = sub(center(b),center(a));
  const axes = [a.u,a.v,b.u,b.v].map(([x,y]) => [-y,x]);
  // A collapsed box still has a point or segment as its visible closed shape.
  if (!cross(a.u,a.v) || !cross(b.u,b.v)) axes.push([1,0],[0,1]);
  const aligned = [a,b].every(s => s.u[1] === 0 && s.v[0] === 0);
  return axes.every(axis => {
    const d = Math.abs(dot(delta,axis));
    const r = [a.u,a.v,b.u,b.v].reduce((n,v) => n+Math.abs(dot(v,axis)),0);
    return aligned ? d <= r : within(d,r);
  });
}

/** Closest point on an orthogonal box, in its own unit-axis coordinates. */
function circleBox(circle, r, box) {
  const u = length(box.u), v = length(box.v);
  if (!u || !v || Math.abs(dot(box.u,box.v)) > 32*Number.EPSILON*u*v) return null;
  const p = sub(center(circle),center(box));
  const x = Math.max(0,Math.abs(dot(p,box.u)/u)-u);
  const y = Math.max(0,Math.abs(dot(p,box.v)/v)-v);
  return within(Math.hypot(x,y),r);
}

/** Exact support point of an affine rectangle or ellipse in a direction. */
function support(a,d) {
  const u = dot(a.u,d), v = dot(a.v,d);
  const n = Math.hypot(u,v);
  const x = a.kind === 'rect' ? Math.sign(u) : n ? u/n : 0;
  const y = a.kind === 'rect' ? Math.sign(v) : n ? v/n : 0;
  return [a.x+x*a.u[0]+y*a.v[0],a.y+x*a.u[1]+y*a.v[1]];
}
/** Reduce a simplex to the closest segment endpoint or interior point. */
function segment(a,b) {
  const ab = sub(b,a), n = dot(ab,ab);
  const t = n ? Math.max(0,Math.min(1,-dot(a,ab)/n)) : 0;
  return { points: t === 0 ? [a] : t === 1 ? [b] : [a,b],
    q: [a[0]+t*ab[0],a[1]+t*ab[1]] };
}
/**
 * Distance-form GJK for the affine cases, without polygonizing circles.
 * This is needed only when inherited scaling turns circles into ellipses or
 * rectangles into sheared boxes. A fixed iteration cap and relative spatial
 * tolerance keep the headless and browser paths deterministic. Ordinary circles
 * and oriented boxes use the analytic tests above, not this numerical fallback.
 */
function affineContact(a,b) {
  const point = d => sub(support(a,d),support(b,[-d[0],-d[1]]));
  let points = [point([1,0])], q = points[0];
  const epsilon = 1e-10*Math.max(1,length(a.u),length(a.v),length(b.u),length(b.v));
  for (let i=0;i<128;i++) {
    const n = length(q);
    if (n <= epsilon) return true;
    const p = point([-q[0],-q[1]]);
    if (dot(q,p) > 0 && n*n-dot(q,p) <= epsilon*n) return false;
    points.push(p);
    if (points.length === 2) ({points,q} = segment(...points));
    else {
      const [x,y,z] = points;
      const signs = [[x,y],[y,z],[z,x]].map(([s,t]) => cross(sub(t,s),[-s[0],-s[1]]));
      if (Math.abs(cross(sub(y,x),sub(z,x))) > 0 &&
          (signs.every(v=>v>=0) || signs.every(v=>v<=0))) return true;
      const nearest = [segment(x,y),segment(y,z),segment(z,x)]
        .sort((s,t)=>dot(s.q,s.q)-dot(t.q,t.q))[0];
      ({points,q} = nearest);
    }
  }
  return length(q) <= epsilon;
}

/**
 * Inclusive contact for two world-space primitives, with no session side effects.
 * @param {object} a Geometry from collisionShape.
 * @param {object} b Geometry from collisionShape. @returns {boolean} Contact.
 */
export function shapesTouch(a,b) {
  if (a.kind === 'rect' && b.kind === 'rect') return rectangles(a,b);
  const ar = radius(a), br = radius(b);
  if (ar !== null && br !== null) return within(Math.hypot(a.x-b.x,a.y-b.y),ar+br);
  if (ar !== null && b.kind === 'rect') {
    const hit = circleBox(a,ar,b); if (hit !== null) return hit;
  }
  if (br !== null && a.kind === 'rect') {
    const hit = circleBox(b,br,a); if (hit !== null) return hit;
  }
  return affineContact(a,b);
}

/**
 * Collect unordered inclusive contacts in parent-before-child tree order.
 * Every ancestor participates exactly as in rendering, through the shared
 * composition function. Only rectangle and circle primitives are eligible.
 * Edges and snapshot ownership retain the existing session-only array API.
 * @param {object} world Root of the play tree.
 * @param {number} [dt=0] Play seconds. Omit for legacy detection-only calls.
 * @returns {Array<[object, object]>} Live pairs with non-enumerable edge queues.
 */
export function collectTouches(world, dt = 0) {
  const admits = collisionAdmission(world);
  const start = motionFrames.get(world) ?? new Map(responseShapes(world).map(e => [e.node,e.shapes]));
  const before = [];
  const initial = [...start];
  for (let i=0;i<initial.length;i++) for (let j=i+1;j<initial.length;j++) {
    if (!admits(initial[i][0],initial[j][0])) continue;
    if (compoundContact(initial[i][1],initial[j][1],admits)) before.push([initial[i][0],initial[j][0]]);
  }
  impacts.delete(world);
  resolvePhysics(world,dt);
  const entries = responseShapes(world), pairs = [];
  for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) {
    if (!admits(entries[i].node,entries[j].node)) continue;
    if (compoundContact(entries[i].shapes,entries[j].shapes,admits)) pairs.push([entries[i].node,entries[j].node]);
  }
  // A distant admitted sibling cannot keep a now-filtered old contact eligible
  // for an exit. Remember only indices, then apply today's gate to those parts.
  const byNode = new Map(entries.map(entry => [entry.node,entry.shapes]));
  const history = overlapMembers.get(world) ?? [];
  const previous = (overlaps.get(world) ?? []).filter(([a,b]) => {
    const record = history.find(item => item.a === a && item.b === b);
    if (!record) return admits(a,b);
    const aa = byNode.get(a), bb = byNode.get(b);
    return record.members.some(([x,y]) => aa?.[x] && bb?.[y] && admits(aa[x],bb[y]));
  });
  const edges = overlapEdges(previous,pairs);
  overlapMembers.set(world,pairs.map(([a,b]) => {
    const aa = byNode.get(a), bb = byNode.get(b), members = [];
    for (let x=0;x<aa.length;x++) for (let y=0;y<bb.length;y++) {
      if (admits(aa[x],bb[y]) && shapesTouch(aa[x],bb[y])) members.push([x,y]);
    }
    return {a,b,members};
  }));
  overlaps.set(world,pairs.slice());
  Object.defineProperty(pairs,'edges',{value:edges});
  // Keep isTouching and legacy overlap history unchanged. Collision events use
  // frame-start geometry and solver contacts, deduplicated by whole body pair.
  const current = pairs.slice();
  const strengths = new Map();
  const remember = (a,b,speed) => {
    if (!strengths.has(a)) strengths.set(a,new Map());
    strengths.get(a).set(b,speed);
  };
  for (const pair of impacts.get(world) ?? []) {
    remember(pair[0],pair[1],pair.impactSpeed);
    if (!current.some(([a,b]) => a === pair[0] && b === pair[1])) current.push(pair);
  }
  // Sensors and one-way geometry observe realized travel after solid truncation.
  // They never join the response queue and never discard residual travel. A
  // sensor beyond a blocking wall is therefore not crossed. Transient crossings
  // contribute collision begins only, as existing swept solid impacts do; ends
  // compare frame-start touching against this frame, not a synthetic history.
  if (dt > 0 && Number.isFinite(dt)) {
    for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) {
      const a = entries[i], b = entries[j], aa = start.get(a.node), bb = start.get(b.node);
      if (!admits(a.node,b.node)) continue;
      if (!aa || !bb || aa.length !== a.shapes.length || bb.length !== b.shapes.length) continue;
      const rotation=rotationFrames.get(world);
      if (rotation) {
        rotation.admits=admits;
        const velocity=new Map([[a.node,[0,0]],[b.node,[0,0]]]);
        const arc=rotationalContact(a,b,rotation,start,velocity,dt,true);
        if (arc) {
          if (!current.some(([x,y])=>x===a.node && y===b.node)) current.push([a.node,b.node]);
          touchSleep(world,a.node,b.node,velocity);
        }
      }
      let crossed = false, speed;
      for (let x=0;x<aa.length && !crossed;x++) for (let y=0;y<bb.length;y++) {
        if (!admits(aa[x],bb[y])) continue;
        if (!aa[x].sensor && !bb[y].sensor && !aa[x].oneWay && !bb[y].oneWay) continue;
        const travel = sub(sub(center(a.shapes[x]),center(aa[x])),
          sub(center(b.shapes[y]),center(bb[y])));
        const hit = sweepTranslation(aa[x],bb[y],travel);
        if (hit) { crossed = true; speed = Math.max(0,dot(travel,hit.normal)/dt); break; }
      }
      if (crossed && !strengths.get(a.node)?.has(b.node)) remember(a.node,b.node,speed);
      if (crossed && !current.some(([x,y]) => x === a.node && y === b.node)) current.push([a.node,b.node]);
    }
  }
  // Metadata is non-enumerable: pair consumers still see precisely two nodes.
  // Stationary sensor overlaps have no speed; a measured crossing has one.
  const collisionEdges = overlapEdges(before,current);
  for (const pair of collisionEdges.begins) {
    const speed = strengths.get(pair[0])?.get(pair[1]);
    // A swept solver pair may already own immutable strength metadata. Reuse
    // it instead of redefining it when rotation separates the settled shapes.
    if (speed !== undefined && !Object.hasOwn(pair,'impactSpeed')) {
      Object.defineProperty(pair,'impactSpeed',{value:speed,configurable:true});
    }
  }
  Object.defineProperty(pairs,'collisionEdges',{value:collisionEdges});
  impacts.delete(world);
  finishOneWayPasses(world,entries,admits);
  if (dt > 0) finishSleepFrame(world,pairs);
  rotationFrames.delete(world);
  return pairs;
}

/**
 * Match an overlap partner without changing collision bounds or pair history.
 * Missing or blank filters retain the legacy any-node meaning.
 * @param {object} other Partner node. @param {object} filter Name or tag selection.
 * @returns {boolean} True when this live label matches.
 */
export function matchesOverlap(other, filter = {}) {
  if (filter.filter === 'tag') return !filter.tag || (other.tags ?? []).includes(filter.tag);
  return !filter.name || other.name === filter.name;
}

/**
 * Query only the latest collision snapshot, never run another detection pass.
 * @param {object} world Play root. @param {object} owner Rule owner.
 * @param {object} filter Name or tag selection. @returns {boolean} Current contact.
 */
export function isTouching(world, owner, filter = {}) {
  return (overlaps.get(world) ?? []).some(([a, b]) =>
    a === owner ? matchesOverlap(b, filter) : b === owner && matchesOverlap(a, filter));
}

/**
 * Minimum separating translation for the same affine primitives as detection.
 * The unit normal points from a toward b; move a opposite it by depth. Boxes
 * and true circles use exact SAT candidate directions, including circle corners.
 * Ellipses use their exact support map with deterministic angular refinement,
 * not polygonized collision bounds. Coincident centers break ties in axis order.
 * @param {object} a First collisionShape. @param {object} b Second shape.
 * @returns {{normal:number[],depth:number}|null} Inclusive contact or no overlap.
 */
export function contactTranslation(a,b) {
  if (!shapesTouch(a,b)) return null;
  const delta = sub(center(b),center(a)), axes = [];
  const add = v => { const n = length(v); if (n) axes.push([v[0]/n,v[1]/n]); };
  const ar = radius(a), br = radius(b);
  for (const s of [a,b]) if (s.kind === 'rect') {
    add([-s.u[1],s.u[0]]); add([-s.v[1],s.v[0]]);
  }
  if (ar !== null && br !== null) add(delta);
  for (const [c,r,box] of [[a,ar,b],[b,br,a]]) {
    if (r === null || box.kind !== 'rect') continue;
    for (const x of [-1,1]) for (const y of [-1,1]) {
      add([box.x+x*box.u[0]+y*box.v[0]-c.x,
        box.y+x*box.u[1]+y*box.v[1]-c.y]);
    }
  }
  if (!axes.length) add([1,0]);
  const depth = n => dot(sub(support(a,n),support(b,[-n[0],-n[1]])),n);
  let best = { normal: [1,0], depth: Infinity };
  const consider = n => { const d = depth(n); if (d < best.depth) best = {normal:n,depth:d}; };
  for (const n of axes) { consider(n); consider([-n[0],-n[1]]); }
  if ((a.kind === 'circle' && ar === null) || (b.kind === 'circle' && br === null)) {
    // Refine every sampled local minimum so a narrow secondary basin is not lost.
    const count = 128, step = 2*Math.PI/count;
    const at = angle => [Math.cos(angle),Math.sin(angle)];
    const samples = Array.from({length:count},(_,i)=>depth(at(i*step)));
    for (let i=0;i<count;i++) {
      if (samples[i] > samples[(i+count-1)%count] || samples[i] > samples[(i+1)%count]) continue;
      let lo = (i-1)*step, hi = (i+1)*step;
      for (let k=0;k<64;k++) {
        const x = lo+(hi-lo)/3, y = hi-(hi-lo)/3;
        if (depth(at(x)) <= depth(at(y))) hi = y; else lo = x;
      }
      consider(at((lo+hi)/2));
    }
  }
  return {normal:best.normal,depth:Math.max(0,best.depth)};
}

/** Recompose after corrections, since moving an ancestor also moves its children. */
function responseShapes(world) {
  const result = [];
  function visit(node,parent) {
    const m = composeWorldTransform(parent,node.transform);
    const shapes = collisionShapes(node,m);
    if (shapes.length) result.push({shapes,parent,node});
    for (const child of node.children) visit(child,m);
    // Virtual static cells share the map matrix, never authored children.
    for (const child of tilemapColliders(node)) visit(child,m);
  }
  visit(world,[1,0,0,1,0,0]);
  return result;
}

/**
 * Invert a projected world vector into local X/-Z, preserving independent Y.
 * A singular parent cannot represent arbitrary world translations and is fixed.
 */
function localVector(parent,x,y) {
  const [a,b,c,d] = parent, determinant = a*d-b*c;
  return determinant ? [(d*x-c*y)/determinant,(a*y-b*x)/determinant] : null;
}
const body = entry => entry.node.kind !== 'text' && entry.node.shape?.kind !== 'text' && entry.node.behaviors?.physics?.kind === 'physics'
  && localVector(entry.parent,0,0) ? entry.node.behaviors.physics : null;

/** Sleeping geometry stays present, but only awake sides accept response. */
const solid = entry => !isSleeping(entry.node) && body(entry);

/** Apply a world correction through the full inverse parent linear transform. */
function translate(entry,x,y) {
  const v = localVector(entry.parent,x,y);
  if (v) { entry.node.transform.position.x += v[0]; entry.node.transform.position.z -= v[1]; }
}

/**
 * Reflect only incoming Drift normal velocity. Each node owns its restitution;
 * no momentum transfers to a stationary partner and no Drift record is created.
 * Exponential tangent damping composes over play time, independent of frame count.
 * Friction is a rate in inverse seconds: 1 leaves exp(-seconds) of the tangent.
 * Scripted glides are never read or rewritten. Drift is stored in parent space,
 * so both projection and damping operate in world space before converting back.
 */
function respondVelocity(entry,normal,dt,traction=false) {
  const settings = solid(entry), drift = entry.node.behaviors?.drift;
  if (!settings || drift?.kind !== 'drift') return;
  const [a,b,c,d] = entry.parent;
  const v = [a*drift.vx+-c*(drift.vz ?? 0),b*drift.vx+-d*(drift.vz ?? 0)];
  const incoming = dot(v,normal), outgoing = incoming > 0 ? -incoming*settings.bounce : incoming;
  const damping = traction ? 1 : Math.exp(-settings.friction*dt);
  const x = normal[0]*outgoing+(v[0]-normal[0]*incoming)*damping;
  const y = normal[1]*outgoing+(v[1]-normal[1]*incoming)*damping;
  const local = localVector(entry.parent,x,y);
  drift.vx = local[0]; drift.vz = -local[1];
  // The actual node-owned linear impulse includes normal stopping/bounce and tangent friction.
  return [(x-v[0])*settings.mass,(y-v[1])*settings.mass];
}

/**
 * Exchange contact slip through a node-owned Drift response, not impact torque.
 * One traction-enabled angular endpoint activates the pair. Only angular physics
 * endpoints accept reactions; angular-off and nonphysics partners are kinematic
 * surfaces. Their measured frame velocity still contributes to relative slip.
 * The contact arm is measured from the active pivot, COM only when opted in.
 *
 * Friction remains an inverse-second rate. The larger endpoint coefficient sets
 * the pair budget: remove at most 1-exp(-friction*dt) of current slip. The exact
 * effective inverse mass includes cross(arm,tangent)^2/inertia at each movable
 * endpoint. This bounds the impulse by both that budget and the no-slip impulse.
 * Unlike correction/impact torque this response has no twenty-radian clamp:
 * its coupled linear and angular changes must use the same slip-limited impulse.
 * @param {object} a First response entry. @param {object} b Second entry.
 * @param {object} hit Already admitted, resolved contact with origin arms.
 * @param {Map} velocity Incoming measured world translation velocities.
 * @param {number} dt Positive fixed step in seconds.
 */
function respondTraction(a,b,hit,velocity,dt) {
  const t = [-hit.normal[1],hit.normal[0]];
  const endpoint = (entry,arm) => {
    const p = solid(entry), parent = entry.parent;
    const sign = Math.sign(parent[0]*parent[3]-parent[1]*parent[2]);
    const inertia = p?.angularResponse === true ? momentOfInertia(entry.node,parent) : 0;
    const movable = p?.angularResponse === true && inertia > 0 && Number.isFinite(inertia);
    const spin = p?.angularResponse === true ? (p.spin ?? 0)*sign : 0;
    return {entry,p,arm:arm ?? [0,0],sign,spin,
      inverseMass:movable ? 1/p.mass : 0, inverseInertia:movable ? 1/inertia : 0};
  };
  const aa = endpoint(a,hit.armA), bb = endpoint(b,hit.armB);
  const contactSpeed = e => dot(velocity.get(e.entry.node),t)+e.spin*cross(e.arm,t);
  const slip = contactSpeed(aa)-contactSpeed(bb);
  const effective = [aa,bb].reduce((sum,e)=>sum+e.inverseMass+cross(e.arm,t)**2*e.inverseInertia,0);
  if (!effective || !Number.isFinite(effective) || !Number.isFinite(slip) || !slip) return;
  const rate = Math.max(aa.p?.friction ?? 0,bb.p?.friction ?? 0);
  const budget = Math.min(1,Math.max(0,-Math.expm1(-rate*dt)));
  const impulse = -slip/effective*budget;
  if (!Number.isFinite(impulse) || !impulse) return;
  for (const [e,j] of [[aa,impulse],[bb,-impulse]]) {
    if (!e.inverseMass) continue;
    const delta = t.map(v=>v*j*e.inverseMass);
    const local = localVector(e.entry.parent,...delta);
    const old = e.entry.node.behaviors.drift;
    const vx = (old?.vx ?? 0)+local[0], vy = -(old?.vz ?? 0)+local[1];
    const spin = (e.p.spin ?? 0)+cross(e.arm,t)*j*e.inverseInertia*e.sign;
    if (![vx,vy,spin].every(Number.isFinite)) continue;
    // A spin-only wheel acquires its first node-owned linear response here.
    e.entry.node.behaviors.drift = {kind:'drift',vx,vy:e.entry.node.behaviors.drift?.vy ?? 0,vz:-vy};
    e.p.spin = spin;
    velocity.set(e.entry.node,velocity.get(e.entry.node).map((v,i)=>v+delta[i]));
  }
}

/**
 * Brake only the matched rolling mode, after the unmodified traction impulse.
 * Let u = dot(vA-vB,t), z = omegaA*cA-omegaB*cB, c = cross(arm,t).
 * Match(u,z) = sign(u)*min(abs(u),abs(z)) when u*z < 0, else zero.
 * Record the match BEFORE traction so pure sliding earns no extra deceleration
 * from spin created by that same traction impulse. Recompute after traction and
 * cap the signed decrement d by both matches and rho*dt. Never cross zero.
 *
 * L = sum(1/m), H = sum(c*c/I). Linear impulse P = -d/L and rolling
 * couple impulse Q = d/H give dvA = t*P/mA, dvB = -t*P/mB,
 * domegaA = cA*Q/IA, domegaB = -cB*Q/IB. Thus du = -d and dz = d:
 * rolling slows but tangential contact slip u+z is unchanged outside the
 * numerical settling band. When both modes are at most 1e-8 units/second and
 * rho*dt covers both, finish du=-u and dz=-z together, reducing residual slip
 * to zero. Pure sliding still fails the pre-existing-match gate. A single ordinary
 * traction impulse would instead CREATE slip while braking a no-slip wheel.
 * Each relative kinetic-mode energy decreases since abs(d) <= abs(u),abs(z).
 * Equal opposite linear impulses conserve pair linear momentum for two dynamic
 * endpoints. Rolling couples dissipate angular motion, not angular momentum.
 * Static/kinematic partners absorb reaction, as in traction; measured ancestor
 * and scripted motion remain external drives, never rewritten by this response.
 * Arms use the active COM or origin and reflection maps world spin to local.
 * Changes are prepared atomically so an unrepresentable endpoint cannot break
 * the slip-preserving pair. Collision still changes velocity, not orientation.
 * @param {object} a First admitted endpoint. @param {object} b Second endpoint.
 * @param {object} hit Contact patch and active-pivot arms.
 * @param {Map} velocity Measured world translation, updated by traction.
 * @param {number} dt Positive play seconds.
 */
function respondRollingTraction(a,b,hit,velocity,dt) {
  const t = [-hit.normal[1],hit.normal[0]];
  const endpoint = (entry,arm,direction) => {
    const p = solid(entry), parent = entry.parent;
    const sign = Math.sign(parent[0]*parent[3]-parent[1]*parent[2]);
    const inertia = p?.angularResponse === true ? momentOfInertia(entry.node,parent) : 0;
    const movable = p?.angularResponse === true && sign && inertia > 0 && Number.isFinite(inertia);
    return {entry,p,sign,direction,c:cross(arm ?? [0,0],t),
      inverseMass:movable ? 1/p.mass : 0,inverseInertia:movable ? 1/inertia : 0};
  };
  const ends = [endpoint(a,hit.armA,1),endpoint(b,hit.armB,-1)];
  const modes = () => ({
    u:dot(sub(velocity.get(a.node),velocity.get(b.node)),t),
    z:ends.reduce((s,e)=>s+e.direction*e.c*(e.p?.angularResponse === true ? (e.p.spin ?? 0)*e.sign : 0),0)
  });
  const match = ({u,z}) => u*z < 0 ? Math.sign(u)*Math.min(Math.abs(u),Math.abs(z)) : 0;
  const before = match(modes());
  // Slip gets its entire existing friction budget first, with no changed math.
  respondTraction(a,b,hit,velocity,dt);
  const rho = Math.max(...ends.map(e=>e.inverseMass && Number.isFinite(e.p.rollingResistance)
    && e.p.rollingResistance > 0 ? e.p.rollingResistance : 0));
  const friction = Math.max(...ends.map(e=>e.p?.friction ?? 0));
  const L = ends.reduce((s,e)=>s+e.inverseMass,0);
  const H = ends.reduce((s,e)=>s+e.c*e.c*e.inverseInertia,0);
  const current = modes(), after = match(current);
  if (!(rho > 0 && friction > 0 && L > 0 && H > 0) || before*after <= 0
      || ![L,H,before,after].every(Number.isFinite)) return;
  const d = Math.sign(after)*Math.min(Math.abs(before),Math.abs(after),rho*dt);
  // Below this numerical speed floor, finish both matched modes together.
  // This is not a sleeping body or a weaker friction budget for sliding.
  const settling = Math.max(Math.abs(current.u),Math.abs(current.z)) <= 1e-8
    && rho*dt >= Math.max(Math.abs(current.u),Math.abs(current.z));
  const P = -(settling ? current.u : d)/L;
  const Q = (settling ? -current.z : d)/H;
  const changes = [];
  for (const e of ends) {
    if (!e.inverseMass) continue;
    const delta = t.map(v=>v*P*e.direction*e.inverseMass);
    const local = localVector(e.entry.parent,...delta);
    if (!local) return;
    const old = e.entry.node.behaviors.drift;
    let vx = (old?.vx ?? 0)+local[0], vy = -(old?.vz ?? 0)+local[1];
    let spin = (e.p.spin ?? 0)+e.direction*e.c*Q*e.inverseInertia*e.sign;
    const other = ends.find(partner=>partner !== e);
    const [a,b,c,d] = e.entry.parent;
    // Exact rest for an isolated, node-owned roll on a stationary surface.
    // Measured displacement has roundoff; do not preserve it as endless Drift.
    // Never erase appreciable normal motion, parent carry or surface drive.
    if (settling && !other.inverseMass && (other.p?.spin ?? 0) === 0
        && velocity.get(other.entry.node).every(value=>value === 0)
        && Math.hypot(a*vx+c*vy,b*vx+d*vy) <= 1e-8
        && Math.abs(spin*e.c) <= 1e-8) {
      delta[0] = -(a*(old?.vx ?? 0)+-c*(old?.vz ?? 0));
      delta[1] = -(b*(old?.vx ?? 0)+-d*(old?.vz ?? 0));
      vx = 0; vy = 0; spin = 0;
    }
    if (![vx,vy,spin].every(Number.isFinite)) return;
    changes.push({e,delta,vx,vy,spin});
  }
  for (const {e,delta,vx,vy,spin} of changes) {
    e.entry.node.behaviors.drift = {kind:'drift',vx,vy:e.entry.node.behaviors.drift?.vy ?? 0,vz:-vy};
    e.p.spin = spin;
    velocity.set(e.entry.node,velocity.get(e.entry.node).map((v,i)=>v+delta[i]));
  }
}

/**
 * Closest Minkowski point for smooth affine primitives, without polygonization.
 * GJK reduces the simplex in a stable order. The separation vector supplies the
 * supporting plane used for conservative translation advancement below.
 */
function separation(a,b) {
  const point = d => sub(support(a,d),support(b,[-d[0],-d[1]]));
  let points = [point([1,0])], q = points[0];
  const epsilon = 1e-12*Math.max(1,length(a.u),length(a.v),length(b.u),length(b.v));
  for (let i=0;i<128;i++) {
    const n = length(q);
    if (n <= epsilon) return {distance:0,normal:[1,0]};
    const p = point([-q[0],-q[1]]);
    if (n*n-dot(q,p) <= epsilon*n) return {distance:n,normal:q.map(v=>-v/n)};
    points.push(p);
    if (points.length === 2) ({points,q} = segment(...points));
    else {
      const [x,y,z] = points;
      const signs = [[x,y],[y,z],[z,x]].map(([s,t])=>cross(sub(t,s),[-s[0],-s[1]]));
      if (Math.abs(cross(sub(y,x),sub(z,x))) > 0 &&
          (signs.every(v=>v>=0) || signs.every(v=>v<=0))) return {distance:0,normal:q.map(v=>-v/n)};
      ({points,q} = [segment(x,y),segment(y,z),segment(z,x)]
        .sort((s,t)=>dot(s.q,s.q)-dot(t.q,t.q))[0]);
    }
  }
  const n = length(q);
  return {distance:n,normal:n?q.map(v=>-v/n):[1,0]};
}

/**
 * First translation impact over a normalized frame using relative displacement.
 * Rectangles use exact swept SAT, true circles use a quadratic, and other affine
 * primitives use support-distance conservative advancement. No time sampling or
 * bounding-box substitution is used. Orientation and scale stay at frame start.
 * @param {object} a Start geometry. @param {object} b Start geometry.
 * @param {number[]} travel Displacement of a minus displacement of b.
 * @returns {{time:number,normal:number[]}|null} First incoming contact, or no hit.
 */
export function sweepTranslation(a,b,travel) {
  const initial = contactTranslation(a,b);
  if (initial) {
    const tolerance = 1e-10*Math.max(1,length(a.u),length(a.v),length(b.u),length(b.v));
    // Penetrating starts retain discrete recovery. An incoming edge is a hit at
    // zero time, so a scripted target cannot cross the wall on the next frame.
    return initial.depth <= tolerance && dot(travel,initial.normal) > 0
      ? {time:0,normal:initial.normal} : null;
  }
  if (a.kind === 'rect' && b.kind === 'rect') {
    let enter = 0, exit = 1, normal = null;
    const axes = [a.u,a.v,b.u,b.v].map(([x,y])=>[-y,x]);
    if (!cross(a.u,a.v) || !cross(b.u,b.v)) axes.push([1,0],[0,1]);
    for (const axis of axes) {
      const n = length(axis); if (!n) continue;
      const unit = axis.map(v=>v/n), d = dot(sub(center(b),center(a)),unit);
      const r = [a.u,a.v,b.u,b.v].reduce((sum,v)=>sum+Math.abs(dot(v,unit)),0);
      const velocity = dot(travel,unit);
      if (!velocity) { if (Math.abs(d)>r) return null; continue; }
      const t0 = (d-r)/velocity, t1 = (d+r)/velocity;
      const first = Math.min(t0,t1), last = Math.max(t0,t1);
      if (first >= enter) { enter = first; normal = unit.map(v=>v*Math.sign(velocity)); }
      exit = Math.min(exit,last);
      if (enter > exit) return null;
    }
    return normal && enter >= 0 && enter <= 1 ? {time:enter,normal} : null;
  }
  const ar = radius(a), br = radius(b);
  if (ar !== null && br !== null) {
    const d = sub(center(a),center(b)), aa = dot(travel,travel);
    const bb = dot(d,travel), cc = dot(d,d)-(ar+br)**2, disc = bb*bb-aa*cc;
    if (!aa || bb >= 0 || disc < 0) return null;
    const time = cc/(-bb+Math.sqrt(disc));
    if (time < 0 || time > 1) return null;
    const n = sub(center(b),[a.x+travel[0]*time,a.y+travel[1]*time]), size = length(n);
    return {time,normal:n.map(v=>v/size)};
  }
  let time = 0, normal = [1,0];
  const epsilon = 1e-10*Math.max(1,length(a.u),length(a.v),length(b.u),length(b.v));
  for (let i=0;i<128;i++) {
    const moved = {...a,x:a.x+travel[0]*time,y:a.y+travel[1]*time};
    const gap = separation(moved,b);
    if (gap.distance <= epsilon) return {time,normal};
    normal = gap.normal;
    const closing = dot(travel,normal);
    if (closing <= 0) return null;
    time += gap.distance/closing;
    if (time > 1) return null;
  }
  return null;
}

/** Earliest part-pair impact, with stable authored-order ties. */
function sweptContact(a,b,old,admits) {
  const previousA = old.get(a.node), previousB = old.get(b.node);
  if (!previousA || !previousB || previousA.length !== a.shapes.length || previousB.length !== b.shapes.length) return null;
  const aa = responseParts(previousA), bb = responseParts(previousB);
  const currentA = responseParts(a.shapes), currentB = responseParts(b.shapes);
  if (!aa.length || !bb.length) return null;
  // A compound that began penetrating is a discrete-recovery case as a whole,
  // not a new swept hit from a different trailing part later in the same frame.
  const tolerance = 1e-10*Math.max(1,...[...aa,...bb].flatMap(s=>[length(s.u),length(s.v)]));
  const da = sub(center(currentA[0]),center(aa[0])), db = sub(center(currentB[0]),center(bb[0]));
  const travel = sub(da,db);
  // An open one-way overlap must not suppress a solid trailing part's sweep.
  if (aa.some(x=>bb.some(y=>{
    if (!admits(x,y)) return false;
    const hit = contactTranslation(x,y);
    return hit && hit.depth > tolerance && allowsResponse(x,y,hit,travel);
  }))) return null;
  let best = null;
  for (const x of aa) for (const y of bb) {
    if (!admits(x,y)) continue;
    const hit = sweepTranslation(x,y,travel);
    if (hit && allowsResponse(x,y,hit,travel) && (!best || hit.time < best.time)) {
      const at = (s,d) => ({...s,x:s.x+d[0]*hit.time,y:s.y+d[1]*hit.time,
        ...(s.origin && {origin:s.origin.map((v,i)=>v+d[i]*hit.time)})});
      best = angularContact({...hit,travel,massA:x.mass,massB:y.mass},at(x,da),at(y,db));
    }
  }
  return best;
}

/**
 * Resolve translation impacts first, then legacy overlap constraints. Each
 * compound node pair receives at most one shallowest-part separation per frame.
 * Legacy isolated primitives retain bounded constraint revisits. Response uses
 * the chosen normal once per pair, never once per part or solver iteration.
 * Residual frame travel is discarded at impact, not integrated as a ricochet.
 * @param {object} world Disposable live root. @param {number} dt Play seconds.
 */
export function resolvePhysics(world,dt) {
  if (!(dt > 0) || !Number.isFinite(dt)) return;
  const old = motionFrames.get(world); motionFrames.delete(world);
  const admits = collisionAdmission(world);
  const rotation = rotationFrames.get(world);
  if (rotation) rotation.admits = admits;
  let entries = responseShapes(world);
  if (!entries.some(body)) return;
  // Capture incoming world velocity before any separation or bounce. Measured
  // translation includes ancestor motion, gravity and scripted movement too.
  const velocity = new Map(entries.map(entry => {
    const previous = old?.get(entry.node)?.[0], now = entry.shapes[0];
    const drift = entry.node.behaviors?.drift;
    const [a,b,c,d] = entry.parent;
    return [entry.node, previous ? sub(usesMassCenter(entry.node) ? now.origin : center(now),
      usesMassCenter(entry.node) ? previous.origin : center(previous)).map(v=>v/dt)
      : [a*(drift?.vx ?? 0)+-c*(drift?.vz ?? 0),b*(drift?.vx ?? 0)+-d*(drift?.vz ?? 0)]];
  }));
  // Keep gates tied to the original frame, not to geometry after a correction.
  const gatedContact = (a,b) => responseContact(a.shapes,b.shapes,
    old?.get(a.node),old?.get(b.node),
    sub(velocity.get(a.node),velocity.get(b.node)).map(v=>v*dt),admits);
  const contacts = new Map(), corrected = new Set();
  const torque = new Map();
  const resolved = [];
  impacts.set(world,resolved);
  const key = (i,j) => i+':'+j;
  /**
   * Weight this chosen contact, not the body as a whole. Scaling by the
   * smaller effective mass avoids inverse overflow for tiny positive values.
   * Missing part mass takes the exact legacy arithmetic path. Walls stay fixed;
   * joints, Drift restitution and tangent damping keep their node contracts.
   * @param {object} a First body. @param {object} b Second body.
   * @param {number[]} vector World correction. @param {object} hit Chosen parts.
   */
  function separate(a,b,vector,hit,id) {
    touchSleep(world,a.node,b.node,velocity);
    const pa = solid(a), pb = solid(b);
    const ma = pa ? hit.massA ?? pa.mass : Infinity;
    const mb = pb ? hit.massB ?? pb.mass : Infinity;
    const smallest = Math.min(ma,mb);
    const wa = pa ? smallest/ma : 0, wb = pb ? smallest/mb : 0;
    if (!wa && !wb) return;
    const kicks = torque.get(id) ?? [0,0];
    if (hit.armA && pa) kicks[0] += cross(hit.armA,vector.map(v=>-v*wa/(wa+wb)*ma/dt));
    if (hit.armB && pb) kicks[1] += cross(hit.armB,vector.map(v=>v*wb/(wa+wb)*mb/dt));
    torque.set(id,kicks);
    if (pa) translate(a,-vector[0]*wa/(wa+wb),-vector[1]*wa/(wa+wb));
    if (pb) translate(b,vector[0]*wb/(wa+wb),vector[1]*wb/(wa+wb));
  }
  if (rotation) {
    const events=[];
    for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) {
      const a=entries[i],b=entries[j];
      if (!admits(a.node,b.node) || (!body(a) && !body(b))) continue;
      const hit=rotationalContact(a,b,rotation,old,velocity,dt);
      if (hit) events.push({i,j,...hit});
    }
    events.sort((a,b)=>a.time-b.time || a.i-b.i || a.j-b.j);
    for (const event of events) {
      const {i,j}=event,a=entries[i],b=entries[j],id=key(i,j);
      const hit=rotationalContact(a,b,rotation,old,velocity,dt);
      if (!hit) continue;
      touchSleep(world,a.node,b.node,velocity);
      // Snapshot both paths before committing either side of a shared ancestor.
      clampRotation([a,b],rotation,hit.time);
      entries=responseShapes(world);
      const aa=entries[i],bb=entries[j];
      const actual=responseContact(aa.shapes,bb.shapes,old?.get(a.node),old?.get(b.node),
        sub(velocity.get(a.node),velocity.get(b.node)).map(v=>v*dt),admits) ?? hit;
      const contact={...actual,time:hit.time,rotation:true};
      torque.set(id,rotationalImpulse(aa,bb,contact));
      contacts.set(id,contact);corrected.add(id);
    }
  }
  if (old) {
    const events = [];
    for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) {
      if (!admits(entries[i].node,entries[j].node)) continue;
      if (!body(entries[i]) && !body(entries[j])) continue;
      if (rotation && (rotationPose(entries[i],rotation,1) || rotationPose(entries[j],rotation,1))) continue;
      const hit = sweptContact(entries[i],entries[j],old,admits);
      if (hit) events.push({i,j,...hit});
    }
    events.sort((a,b)=>a.time-b.time || a.i-b.i || a.j-b.j);
    for (const event of events) {
      const {i,j} = event, a = entries[i], b = entries[j];
      // Re-read the remaining segment after any earlier pair correction.
      const hit = sweptContact(a,b,old,admits); if (!hit) continue;
      separate(a,b,hit.travel.map(v=>v*(1-hit.time)),hit,key(i,j));
      contacts.set(key(i,j),hit); corrected.add(key(i,j));
      entries = responseShapes(world);
    }
  }
  for (let pass=0;pass<32;pass++) {
    let changed = false;
    for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) {
      const a = entries[i], b = entries[j], id = key(i,j);
      if (!admits(a.node,b.node)) continue;
      if (!body(a) && !body(b)) continue;
      const compound = a.node.collisionParts?.length || b.node.collisionParts?.length;
      if (corrected.has(id) && (compound || contacts.get(id)?.time !== undefined)) continue;
      const hit = gatedContact(a,b);
      const tolerance = 1e-10*Math.max(1,...[...a.shapes,...b.shapes].flatMap(s=>[length(s.u),length(s.v)]));
      if (!hit || hit.depth <= tolerance) continue;
      separate(a,b,hit.normal.map(n=>n*hit.depth),hit,id);
      contacts.set(id,hit); corrected.add(id); changed = true;
      entries = responseShapes(world);
    }
    if (!changed) break;
  }
  for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) {
    const a = entries[i], b = entries[j];
    if (!admits(a.node,b.node)) continue;
    if (!body(a) && !body(b)) continue;
    // Qualify a resting edge only from an admitted solid contact at the final
    // pose. A swept hit may already have bounced away, or only sensor parts may
    // still overlap. Neither is a support edge merely because an event exists.
    const finalHit = gatedContact(a,b);
    const hit = contacts.get(key(i,j)) ?? finalHit;
    if (!hit) continue;
    touchSleep(world,a.node,b.node,velocity,!!finalHit);
    const pair = [a.node,b.node];
    Object.defineProperty(pair,'impactSpeed',{value:Math.max(0,
      dot(sub(velocity.get(a.node),velocity.get(b.node)),hit.normal))});
    resolved.push(pair);
    const traction = [a,b].some(e=>solid(e)?.angularResponse === true && solid(e)?.traction === true);
    // Preserve the exact old arithmetic when neither endpoint opts in.
    const ja = respondVelocity(a,hit.normal,dt,traction), jb = respondVelocity(b,hit.normal.map(n=>-n),dt,traction);
    const kicks = torque.get(key(i,j)) ?? [0,0];
    applyContactSpin(a,kicks[0]+(hit.armA && ja ? cross(hit.armA,ja) : 0));
    applyContactSpin(b,kicks[1]+(hit.armB && jb ? cross(hit.armB,jb) : 0));
    if (traction) {
      // Disabled/absent resistance calls the exact pre-existing numerical path.
      const rolling = [a,b].some(e=>solid(e)?.rollingResistance > 0);
      if (rolling) respondRollingTraction(a,b,hit,velocity,dt);
      else respondTraction(a,b,hit,velocity,dt);
    }
  }
}
