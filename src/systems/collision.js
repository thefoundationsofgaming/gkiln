import { composeWorldTransform } from '../transform.js';

/** Play-only pair history. Weak ownership never adds fields to project nodes. */
const overlaps = new WeakMap();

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
  overlaps.set(world, (overlaps.get(world) ?? []).filter(pair => !pair.some(node => removed.has(node))));
}

/** Discard history when a caller reuses a root for a fresh play session. */
export function resetOverlaps(world) { overlaps.delete(world); }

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
  return { node, kind: s.kind, x: m[4], y: m[5],
    u: [m[0]*u, m[1]*u], v: [m[2]*v, m[3]*v] };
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
  resolvePhysics(world,dt);
  const shapes = [];
  function visit(node,parent) {
    const matrix = composeWorldTransform(parent,node.transform);
    if (node.shape?.kind === 'rect' || node.shape?.kind === 'circle') shapes.push(collisionShape(node,matrix));
    for (const child of node.children) visit(child,matrix);
  }
  visit(world,[1,0,0,1,0,0]);
  const pairs = [];
  for (let i=0;i<shapes.length;i++) for (let j=i+1;j<shapes.length;j++) {
    if (shapesTouch(shapes[i],shapes[j])) pairs.push([shapes[i].node,shapes[j].node]);
  }
  const edges = overlapEdges(overlaps.get(world) ?? [],pairs);
  overlaps.set(world,pairs.slice());
  Object.defineProperty(pairs,'edges',{value:edges});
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
    if (node.shape?.kind === 'rect' || node.shape?.kind === 'circle') {
      result.push({shape:collisionShape(node,m),parent,node});
    }
    for (const child of node.children) visit(child,m);
  }
  visit(world,[1,0,0,1,0,0]);
  return result;
}

/**
 * Translate a world vector into parent-local coordinates, without changing z.
 * A singular parent cannot represent arbitrary world translations and is fixed.
 */
function localVector(parent,x,y) {
  const [a,b,c,d] = parent, determinant = a*d-b*c;
  return determinant ? [(d*x-c*y)/determinant,(a*y-b*x)/determinant] : null;
}
const solid = entry => entry.node.behaviors?.physics?.kind === 'physics'
  && localVector(entry.parent,0,0) ? entry.node.behaviors.physics : null;

/** Apply a world correction through the full inverse parent linear transform. */
function translate(entry,x,y) {
  const v = localVector(entry.parent,x,y);
  if (v) { entry.node.transform.position.x += v[0]; entry.node.transform.position.y += v[1]; }
}

/**
 * Reflect only incoming Drift normal velocity. Each node owns its restitution;
 * no momentum transfers to a stationary partner and no Drift record is created.
 * Exponential tangent damping composes over play time, independent of frame count.
 * Friction is a rate in inverse seconds: 1 leaves exp(-seconds) of the tangent.
 * Scripted glides are never read or rewritten. Drift is stored in parent space,
 * so both projection and damping operate in world space before converting back.
 */
function respondVelocity(entry,normal,dt) {
  const settings = solid(entry), drift = entry.node.behaviors?.drift;
  if (!settings || drift?.kind !== 'drift') return;
  const [a,b,c,d] = entry.parent;
  const v = [a*drift.vx+c*drift.vy,b*drift.vx+d*drift.vy];
  const incoming = dot(v,normal), outgoing = incoming > 0 ? -incoming*settings.bounce : incoming;
  const damping = Math.exp(-settings.friction*dt);
  const x = normal[0]*outgoing+(v[0]-normal[0]*incoming)*damping;
  const y = normal[1]*outgoing+(v[1]-normal[1]*incoming)*damping;
  [drift.vx,drift.vy] = localVector(entry.parent,x,y);
}

/**
 * Opt-in discrete response, called only with a positive play-clock delta.
 * Full corrections, not soft percentages, run in stable tree-pair order. Revisit
 * pairs displaced by later corrections up to a bounded 32 sweeps; impossible
 * packed scenes can remain constrained, rather than hanging the play loop.
 * A scale-relative roundoff threshold avoids chasing microscopic penetration.
 * Ordinary isolated pairs separate in one correction. No solid means no writes.
 * @param {object} world Disposable live root. @param {number} dt Play seconds.
 */
export function resolvePhysics(world,dt) {
  if (!(dt > 0) || !Number.isFinite(dt)) return;
  let entries = responseShapes(world);
  if (!entries.some(solid)) return;
  for (let sweep=0;sweep<32;sweep++) {
    let changed = false;
    for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) {
      const a = entries[i], b = entries[j], pa = solid(a), pb = solid(b);
      if (!pa && !pb) continue;
      const hit = contactTranslation(a.shape,b.shape);
      const tolerance = 1e-10*Math.max(1,length(a.shape.u),length(a.shape.v),length(b.shape.u),length(b.shape.v));
      if (!hit || hit.depth <= tolerance) continue;
      // Normalize inverse masses before summing to avoid overflow for tiny mass.
      const smallest = Math.min(pa?.mass ?? Infinity,pb?.mass ?? Infinity);
      const wa = pa ? smallest/pa.mass : 0, wb = pb ? smallest/pb.mass : 0;
      const [x,y] = hit.normal.map(n=>n*hit.depth);
      if (pa) translate(a,-x*wa/(wa+wb),-y*wa/(wa+wb));
      if (pb) translate(b,x*wb/(wa+wb),y*wb/(wa+wb));
      changed = true;
      entries = responseShapes(world);
    }
    if (!changed) break;
  }
  // Damping runs once per final contacting pair, never once per solver sweep.
  for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) {
    const a = entries[i], b = entries[j];
    if (!solid(a) && !solid(b)) continue;
    const hit = contactTranslation(a.shape,b.shape);
    if (!hit) continue;
    respondVelocity(a,hit.normal,dt);
    respondVelocity(b,hit.normal.map(n=>-n),dt);
  }
}
