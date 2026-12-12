import { stringifyProjectData } from './project-json.js';
import { composeWorldTransform } from './transform.js';

/**
 * Optional deterministic rest policy. Speeds are world units/s and radians/s;
 * the half-second window filters transient collision stops. State lives only in
 * weak maps, never on nodes, templates or project records. No clock is read.
 * Boolean true is shorthand; false and absence preserve the old numerical path.
 */
export const SLEEP_DEFAULTS = Object.freeze({enabled:true,linearThreshold:0.01,angularThreshold:0.001,seconds:0.5});
const states = new WeakMap(), frames = new WeakMap(), owners = new WeakMap();
let jointEdges = () => [];

/**
 * Install the joint solver's identity-aware reader without a module cycle.
 * The reader uses the movement pass index, never a second scene traversal.
 * It must return current live endpoint objects and motor gates, not saved IDs.
 * @param {Function} reader Runtime-only joint edge reader.
 */
export function registerSleepJoints(reader) { jointEdges=reader; }
const dynamic = node => node?.behaviors?.physics?.kind === 'physics';
function addPair(index,a,b) {
  if(!index.has(a))index.set(a,new Set());
  if(!index.has(b))index.set(b,new Set());
  index.get(a).add(b);index.get(b).add(a);
}
function pairIndex(pairs) {const index=new Map();for(const [a,b] of pairs)addPair(index,a,b);return index;}
const hasPair=(index,a,b)=>index.get(a)?.has(b) === true;

/**
 * Rebuild adjacency from today's joints and the latest admitted resting
 * contacts. No island ID is stored on a node. Insertion order is deterministic.
 * Static endpoints never bridge dynamic bodies. Missing policy still bridges.
 * @param {object} f Current runtime frame. @returns {Map} Dynamic adjacency.
 */
function graph(f,seeds=[],includeAwake=true) {
  const joints=jointEdges(f.world,f.index),links=new Map();
  for(const [a,b] of joints)if(dynamic(a)&&dynamic(b)&&a!==b)addPair(links,a,b);
  // The contact index stores edges, not islands. Only components reached from
  // awake members or explicit wakes need traversal. Dormant islands do not
  // become frame-wide work just because decorative scene nodes were added.
  const queue=[...seeds];
  if(includeAwake)queue.push(...f.awake);
  const result=new Map(),seen=new Set(queue);
  for(let i=0;i<queue.length;i++){
    const node=queue[i];if(!dynamic(node)||!f.present.has(node))continue;
    for(const index of [links,f.restingIndex])for(const next of index.get(node)??[]){
      if(!dynamic(next)||!f.present.has(next))continue;
      addPair(result,node,next);
      if(!seen.has(next)){seen.add(next);queue.push(next);}
    }
  }
  return result;
}
function component(node,edges) {
  const found=new Set([node]),queue=[node];
  for (let i=0;i<queue.length;i++) for (const next of edges.get(queue[i]) ?? []) {
    if (!found.has(next)) {found.add(next);queue.push(next);}
  }
  return queue;
}
function wakeOne(node,reason,reset=true) {
  if(dynamic(node))owners.get(node)?.awake.add(node);
  const s=states.get(node);
  if (s) {s.asleep=false;if(reset){s.rest=0;s.woken=true;}s.reason=reason;}
}

/**
 * Membership can split or merge without discarding earned personal windows.
 * Mixed awake/sleep groups become wholly awake before any response shares.
 * Only explicit wakes reset all members; waiting for a peer retains rest.
 */
function reconcile(f,edges=graph(f)) {
  const seen=new Set();
  for (const node of edges.keys()) {
    if (seen.has(node)) continue;
    const group=component(node,edges);group.forEach(n=>seen.add(n));
    if (group.some(n=>!isSleeping(n))) for (const n of group) {
      if (isSleeping(n)) wakeOne(n,'island awaiting rest',false);
    }
  }
  return edges;
}

/** Validate authoring data atomically and retain optional absence exactly. */
export function copySleep(value) {
  if (value === undefined || value === false) return value;
  if (value === true) return {...SLEEP_DEFAULTS};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result = {...SLEEP_DEFAULTS,...value};
  if (typeof result.enabled !== 'boolean' || !['linearThreshold','angularThreshold','seconds']
    .every(key=>Number.isFinite(result[key]) && result[key]>0)) return null;
  return Object.fromEntries(Object.keys(SLEEP_DEFAULTS).map(key=>[key,result[key]]));
}

/** Read-only detached runtime diagnostics; never grants authoring a sleep flag. */
export function readSleepState(node) {
  const s=states.get(node);
  return {enabled:!!node?.behaviors?.physics?.sleep && node.behaviors.physics.sleep.enabled !== false,
    asleep:s?.asleep ?? false,restSeconds:s?.rest ?? 0,reason:s?.reason ?? 'new'};
}

/** Lossless wake: never clear Drift, spin, glides or transform on this path. */
export function wakeBody(node,reason='write') {
  const f=owners.get(node);
  for (const member of f ? component(node,graph(f,[node],false)) : [node]) wakeOne(member,reason);
}
export const isSleeping = node => states.get(node)?.asleep === true;

/** Fresh play on a reused root has the same awake start as project loading. */
export function resetSleep(world) {
  frames.delete(world);
  function visit(node){states.delete(node);owners.delete(node);node.children.forEach(visit);}
  visit(world);
}

/** Counter counts actual movement visits, not geometry, rules or tree traversal. */
export function readSleepWork(world) {
  const f=frames.get(world);
  return {integrated:f?.integrated ?? 0,skipped:f?.skipped ?? 0};
}
export function countSleepWork(world,node) {
  const f=frames.get(world); if (f) f[isSleeping(node)?'skipped':'integrated']++;
}

/** Small deterministic write stamp. Color, timers and rules are not motion. */
function stamp(node) {
  const behaviors = node.behaviors, servo = behaviors?.physics?.positionServo;
  // Authored signatures distinguish sign-only edits without changing solver math.
  if (!servo) return stringifyProjectData([node.transform,behaviors,node.collisionParts]);
  // Tuning is not motion. Exclude caps and anchor from the wake signature;
  // target, enabled, space, mass, Drift and every other write remain observable.
  const {speed,strength,targetAnchor,...motionServo} = servo;
  return stringifyProjectData([node.transform,{...behaviors,physics:{...behaviors.physics,
    positionServo:motionServo}},node.collisionParts]);
}
function speed(node,parent) {
  let x=0,y=0,z=0;
  for (const b of Object.values(node.behaviors ?? {})) if (b.kind==='drift' || b.kind==='bounce') {x+=b.vx;y+=b.vy;z+=b.vz ?? 0;}
  // Measure canonical XZ in the projected plane and Y on its independent chain.
  // Island identities and adjacency are positionless and remain unchanged.
  return Math.hypot(parent[0]*x-parent[2]*z,parent[1]*x-parent[3]*z,(parent.scaleZ ?? 1)*y);
}
function driving(node,hasGlide) {
  // Nonvelocity behaviors and glides are active authors of transforms. Even a
  // blocked servo stays active until released, avoiding steering/sleep chatter.
  return hasGlide(node) || node.behaviors?.physics?.positionServo?.enabled === true
    || Object.values(node.behaviors ?? {}).some(b=>!['physics','drift','bounce'].includes(b.kind) && (b.speed || b.amount));
}

/**
 * Start after accepting dt but before joints or gravity. A local pose stamp
 * deliberately ignores ancestor carry. Parent identity changes do wake a child.
 * Existing contact partners wake on deliberate resumed movement, not on the
 * temporary gravity kick that collision removes from a resting support pair.
 */
export function beginSleepFrame(world,dt,hasGlide=()=>false) {
  const previous=frames.get(world), rows=[],present=new Set(),activeNodes=new Set();
  const f={world,rows,dt,integrated:0,skipped:0,contacts:[],activeNodes,awake:new Set(),
    previous:previous?.contacts ?? [],resting:previous?.resting ?? [],restingIndex:previous?.restingIndex ?? new Map(),present,index:new Map(),
    previousPairs:pairIndex(previous?.contacts ?? []),contactPairs:new Map(),
    previousSolid:pairIndex(previous?.finalSolid ?? []),finalSolid:[],finalSolidPairs:new Map()};
  // Collect write wakes until the existing traversal has indexed every peer.
  // This adds no second scene walk and never integrates a partly awake island.
  const pending=[];frames.set(world,f);
  function visit(node,parent,owner) {
    present.add(node);f.index.set(node.id,node);owners.set(node,f);
    if (driving(node,hasGlide)) activeNodes.add(node);
    const policy=copySleep(node.behaviors?.physics?.sleep);
    if (policy && policy.enabled) {
      let s=states.get(node);
      if (!s) {s={asleep:false,rest:0,reason:'new',woken:false};states.set(node,s);}
      const signature=stamp(node);
      if (s.signature !== undefined && (signature!==s.signature || s.parent!==owner)) pending.push([node,'motion or parenting write']);
      s.parent=owner; s.start={...node.transform.position}; s.angle=node.transform.rotation.y;
      s.policy=policy; s.active=driving(node,hasGlide); s.woken=false;
      if (s.active) pending.push([node,'active drive']);
      rows.push({node,parent,s});
    } else { states.delete(node); }
    if(dynamic(node) && !isSleeping(node))f.awake.add(node);
    const matrix=composeWorldTransform(parent,node.transform);
    for (const child of node.children) visit(child,matrix,node);
  }
  visit(world,[1,0,0,1,0,0],null);
  // Batch boundary wakes so many driven members do not rebuild the graph
  // once per member. Each connected component is visited at most once here.
  const boundaryEdges=graph(f,pending.map(([node])=>node)),woken=new Set();
  for(const [node,reason] of pending) {
    if(woken.has(node))continue;
    for(const member of component(node,boundaryEdges)){woken.add(member);wakeOne(member,reason);}
  }
  // A detected boundary write resets earned rest but this supplied dt still
  // counts when its resulting motion is quiet, matching the solo contract.
  for(const {s} of rows)s.woken=false;
  reconcile(f,boundaryEdges);
  const byNode=new Map(rows.map(r=>[r.node,r]));
  for (const [a,b] of f.previous) for (const [m,n] of [[a,b],[b,a]]) {
    const r=byNode.get(m), other=byNode.get(n);
    // Removal or an instantaneous support edit invalidates a sleeping rest.
    if (other && (!present.has(m) || previous?.poses?.get(m)!==stringifyProjectData(m.transform))) wakeBody(n,'contact support changed');
    if (other && !isSleeping(m) && (r?.s.active || speed(m,r?.parent ?? [1,0,0,1,0,0])>other.s.policy.linearThreshold
      || Math.abs(m.behaviors?.physics?.spin ?? 0)>other.s.policy.angularThreshold)) wakeBody(n,'moving contact');
  }
}

/**
 * Called at an admitted solid contact before correction/traction. Fresh moving
 * contacts wake immediately; persistent quiet gravity supports do not chatter.
 * A zero-speed newborn overlapping a sleeper also counts as a fresh touch.
 */
export function touchSleep(world,a,b,velocity,finalSolid=false) {
  const f=frames.get(world); if (!f) return;
  const old=hasPair(f.previousPairs,a,b);
  if(!hasPair(f.contactPairs,a,b)){f.contacts.push([a,b]);addPair(f.contactPairs,a,b);}
  if(finalSolid && !hasPair(f.finalSolidPairs,a,b)){
    f.finalSolid.push([a,b]);addPair(f.finalSolidPairs,a,b);
  }
  for (const [m,n] of [[a,b],[b,a]]) {
    if (!isSleeping(n) || isSleeping(m)) continue;
    const v=velocity?.get(m) ?? [0,0];
    const moving=Math.hypot(...v)>0;
    if ((!old && (moving || m.behaviors?.physics)) || f.activeNodes.has(m)
        || (!m.behaviors?.physics && moving)) wakeBody(n,old?'moving contact':'new contact');
  }
}

/**
 * Called before joint force shares, after all current endpoints are indexed.
 * Awake peers inside an island no longer veto each other's personal windows.
 * Motors still veto the whole island, including a world-anchored motor.
 */
export function connectSleep(a,b,motor=false) {
  if (motor) for (const n of [a,b]) {
    const s=states.get(n);if(s)s.active=true;
    wakeBody(n,'joint motor');
  }
}

/**
 * End after final collision response, before rules. Gravity resting on geometry
 * is recognized from collision-corrected pose and velocity, not the gravity
 * flag. Relative local travel excludes parent carry, while speed uses the full
 * parent linear transform. No pose snap and no hidden residual impulse exist.
 */
export function finishSleepFrame(world,finalContacts=[]) {
  const f=frames.get(world); if (!f) return;
  for (const {node,parent,s} of f.rows) {
    const p=node.transform.position, dx=p.x-s.start.x,dy=p.y-s.start.y,dz=p.z-s.start.z;
    const travel=Math.hypot(parent[0]*dx-parent[2]*dz,parent[1]*dx-parent[3]*dz,(parent.scaleZ ?? 1)*dy)/f.dt;
    const angular=Math.abs(node.transform.rotation.y-s.angle)/f.dt;
    if (!s.asleep) {
      const quiet=!s.active && !s.woken && speed(node,parent)<s.policy.linearThreshold
        && Math.abs(node.behaviors?.physics?.spin ?? 0)<s.policy.angularThreshold
        && travel<s.policy.linearThreshold && angular<s.policy.angularThreshold;
      s.rest=quiet?s.rest+f.dt:0;
      s.qualified=quiet;
    }
    s.signature=stamp(node);
  }
  // Only solid contacts still present at the end of two consecutive passes
  // qualify. A swept bounce that departs this pass is never a resting edge.
  const finalPairs=pairIndex(finalContacts);
  f.resting=f.finalSolid.filter(([a,b])=>dynamic(a) && dynamic(b)
    && hasPair(f.previousSolid,a,b) && hasPair(finalPairs,a,b));
  f.restingIndex=pairIndex(f.resting);
  const edges=reconcile(f),seen=new Set();
  for (const {node} of f.rows) {
    if(seen.has(node) || isSleeping(node))continue;
    const group=component(node,edges);group.forEach(n=>seen.add(n));
    const canSleep=group.every(n=>{
      const s=states.get(n);
      return s && (isSleeping(n) || s.qualified && s.rest+1e-12>=s.policy.seconds);
    });
    for(const n of group) {
      const s=states.get(n);if(!s)continue;
      s.asleep=!!canSleep;
      if(canSleep){s.reason='island settled';f.awake.delete(n);}else if(dynamic(n))f.awake.add(n);
    }
  }
  f.poses=new Map(f.contacts.flatMap(pair=>pair.map(node=>[node,stringifyProjectData(node.transform)])));
}
