import { composeWorldTransform } from './transform.js';

/**
 * Optional deterministic rest policy. Speeds are world units/s and radians/s;
 * the half-second window filters transient collision stops. State lives only in
 * weak maps, never on nodes, templates or project records. No clock is read.
 * Boolean true is shorthand; false and absence preserve the old numerical path.
 */
export const SLEEP_DEFAULTS = Object.freeze({enabled:true,linearThreshold:0.01,angularThreshold:0.001,seconds:0.5});
const states = new WeakMap(), frames = new WeakMap();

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
  const s=states.get(node);
  if (s) { s.asleep=false; s.rest=0; s.reason=reason; s.woken=true; }
}
export const isSleeping = node => states.get(node)?.asleep === true;

/** Fresh play on a reused root has the same awake start as project loading. */
export function resetSleep(world) {
  frames.delete(world);
  function visit(node){states.delete(node);node.children.forEach(visit);}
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
  if (!servo) return JSON.stringify([node.transform,behaviors,node.collisionParts]);
  // Tuning is not motion. Exclude caps and anchor from the wake signature;
  // target, enabled, space, mass, Drift and every other write remain observable.
  const {speed,strength,targetAnchor,...motionServo} = servo;
  return JSON.stringify([node.transform,{...behaviors,physics:{...behaviors.physics,
    positionServo:motionServo}},node.collisionParts]);
}
function speed(node,parent) {
  let x=0,y=0;
  for (const b of Object.values(node.behaviors ?? {})) if (b.kind==='drift' || b.kind==='bounce') {x+=b.vx;y+=b.vy;}
  return Math.hypot(parent[0]*x+parent[2]*y,parent[1]*x+parent[3]*y);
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
  function visit(node,parent,owner) {
    present.add(node);
    if (driving(node,hasGlide)) activeNodes.add(node);
    const policy=copySleep(node.behaviors?.physics?.sleep);
    if (policy && policy.enabled) {
      let s=states.get(node);
      if (!s) {s={asleep:false,rest:0,reason:'new',woken:false};states.set(node,s);}
      const signature=stamp(node);
      if (s.signature !== undefined && (signature!==s.signature || s.parent!==owner)) wakeBody(node,'motion or parenting write');
      s.parent=owner; s.start={...node.transform.position}; s.angle=node.transform.rotation.z;
      s.policy=policy; s.active=driving(node,hasGlide); s.woken=false;
      if (s.active) wakeBody(node,'active drive');
      rows.push({node,parent,s});
    } else { states.delete(node); }
    const matrix=composeWorldTransform(parent,node.transform);
    for (const child of node.children) visit(child,matrix,node);
  }
  visit(world,[1,0,0,1,0,0],null);
  const f={rows,dt,integrated:0,skipped:0,contacts:[],activeNodes,previous:previous?.contacts ?? []};
  frames.set(world,f);
  const byNode=new Map(rows.map(r=>[r.node,r]));
  for (const [a,b] of f.previous) for (const [m,n] of [[a,b],[b,a]]) {
    const r=byNode.get(m), other=byNode.get(n);
    // Removal or an instantaneous support edit invalidates a sleeping rest.
    if (other && (!present.has(m) || previous?.poses?.get(m)!==JSON.stringify(m.transform))) wakeBody(n,'contact support changed');
    if (other && !isSleeping(m) && (r?.s.active || speed(m,r?.parent ?? [1,0,0,1,0,0])>other.s.policy.linearThreshold
      || Math.abs(m.behaviors?.physics?.spin ?? 0)>other.s.policy.angularThreshold)) wakeBody(n,'moving contact');
  }
}

/**
 * Called at an admitted solid contact before correction/traction. Fresh moving
 * contacts wake immediately; persistent quiet gravity supports do not chatter.
 * A zero-speed newborn overlapping a sleeper also counts as a fresh touch.
 */
export function touchSleep(world,a,b,velocity) {
  const f=frames.get(world); if (!f) return;
  const old=f.previous.some(([x,y])=>x===a&&y===b || x===b&&y===a);
  if (!f.contacts.some(([x,y])=>x===a&&y===b || x===b&&y===a)) f.contacts.push([a,b]);
  for (const [m,n] of [[a,b],[b,a]]) {
    if (!isSleeping(n) || isSleeping(m)) continue;
    const v=velocity?.get(m) ?? [0,0];
    const moving=Math.hypot(...v)>0;
    if ((!old && (moving || m.behaviors?.physics)) || f.activeNodes.has(m)
        || (!m.behaviors?.physics && moving)) wakeBody(n,old?'moving contact':'new contact');
  }
}

/**
 * Live joint endpoint identities are supplied by the joint solver, not IDs.
 * An awake dynamic endpoint or enabled motor prevents its partner sleeping.
 * Static world anchors do not count as awake bodies. No island merge is used.
 */
export function connectSleep(a,b,motor=false) {
  for (const [m,n] of [[a,b],[b,a]]) {
    if (motor || m?.behaviors?.physics && !isSleeping(m)) {
      const s=states.get(n); if(s) {s.active=true;wakeBody(n,'awake joint or motor');}
    }
  }
}

/**
 * End after final collision response, before rules. Gravity resting on geometry
 * is recognized from collision-corrected pose and velocity, not the gravity
 * flag. Relative local travel excludes parent carry, while speed uses the full
 * parent linear transform. No pose snap and no hidden residual impulse exist.
 */
export function finishSleepFrame(world) {
  const f=frames.get(world); if (!f) return;
  for (const {node,parent,s} of f.rows) {
    const p=node.transform.position, dx=p.x-s.start.x,dy=p.y-s.start.y;
    const travel=Math.hypot(parent[0]*dx+parent[2]*dy,parent[1]*dx+parent[3]*dy)/f.dt;
    const angular=Math.abs(node.transform.rotation.z-s.angle)/f.dt;
    if (!s.asleep) {
      const quiet=!s.active && !s.woken && speed(node,parent)<s.policy.linearThreshold
        && Math.abs(node.behaviors?.physics?.spin ?? 0)<s.policy.angularThreshold
        && travel<s.policy.linearThreshold && angular<s.policy.angularThreshold;
      s.rest=quiet?s.rest+f.dt:0;
      if (s.rest+1e-12>=s.policy.seconds) {s.asleep=true;s.reason='settled';}
    }
    s.signature=stamp(node);
  }
  f.poses=new Map(f.contacts.flatMap(pair=>pair.map(node=>[node,JSON.stringify(node.transform)])));
}
