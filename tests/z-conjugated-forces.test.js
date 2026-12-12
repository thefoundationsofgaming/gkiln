/**
 * Frozen force-transport contracts for the canonical movement dependency.
 * These exercise real movement but do not claim an authored-basis cutover.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { composeWorldTransform, worldTransformAffine, solveZUpVector } from '../src/transform.js';
import { toZUpTransform, toZUpBehavior, toZUpGravity } from '../src/z-up-authored.js';
import { update, readZState } from '../src/systems/movement.js';

/** Frozen pre-run composition. Never delegate oracle arithmetic to production. */
function compose(p,t) {
  const [a,b,c,d,x,y]=p, u=Math.cos(t.rotation.z),v=Math.sin(t.rotation.z);
  const m=[(a*u+c*v)*t.scale.x,(b*u+d*v)*t.scale.x,
    (c*u-a*v)*t.scale.y,(d*u-b*v)*t.scale.y,
    a*t.position.x+c*t.position.y+x,b*t.position.x+d*t.position.y+y];
  m.z=(p.z ?? 0)+(p.scaleZ ?? 1)*t.position.z;
  m.scaleZ=(p.scaleZ ?? 1)*t.scale.z;
  return m;
}
/** Frozen gravity kick, including independent singular-subspace behavior. */
function kick(m,g,scale,dt,v) {
  const [a,b,c,d]=m,det=a*d-b*c;
  if (!scale || !(det || (g.z && (m.scaleZ ?? 1)))) return {...v};
  const x=g.x*scale*dt,y=g.y*scale*dt;
  const vx=v.vx+(det?(d*x-c*y)/det:0),vy=v.vy+(det?(a*y-b*x)/det:0);
  const sz=m.scaleZ ?? 1,dz=g.z&&sz?g.z*scale*dt/sz:0,vz=(v.vz ?? 0)+dz;
  return [vx,vy,vz].every(Number.isFinite)
    ? {...v,vx,vy,...((v.vz !== undefined||dz)&&{vz})} : {...v};
}
/** Static ancestors isolate the force inverse from unrelated solver state. */
function fixture(sx=1,sy=1,sz=1) {
  const w=new Node('World'),p=new Node('Parent'),n=new Node('Body');
  w.id='world';p.id='parent';n.id='body';w.addChild(p);p.addChild(n);
  Object.assign(w.transform.position,{x:17,y:-9,z:3});w.transform.rotation.z=.21;
  Object.assign(w.transform.scale,{x:1.2,y:.8,z:-2});
  Object.assign(p.transform.position,{x:-5,y:13,z:7});p.transform.rotation.z=-.37;
  Object.assign(p.transform.scale,{x:sx,y:sy,z:sz});
  n.behaviors={physics:{kind:'physics',mass:1,bounce:0,friction:0},
    drift:{kind:'drift',vx:2,vy:-3}};
  return {w,p,n,m:compose(compose([1,0,0,1,0,0],w.transform),p.transform)};
}

/** Admit only the live side once. Frozen fixtures and force arithmetic stay old. */
function admit(root) {
  function visit(node) {
    Object.assign(node.transform,toZUpTransform(node.transform));
    node.behaviors=Object.fromEntries(Object.entries(node.behaviors ?? {}).map(([key,value])=>[key,toZUpBehavior(value)]));
    node.children.forEach(visit);
  }
  visit(root);root.gravity=toZUpGravity(root.gravity);
}
const nativePoint=p=>({x:p.x,y:p.z,z:-p.y});
const nativeVelocity=v=>({kind:v.kind,vx:v.vx,vy:v.vz ?? 0,vz:-v.vy});

test('canonical inverse preserves exact frozen arithmetic through 180 parent levels',()=>{
  let old=[1,0,0,1,0,0],current=[1,0,0,1,0,0];
  for(let i=0;i<180;i++) {
    const t={position:{x:Math.sin(i)*17,y:Math.cos(i)*11,z:i%3-1},
      rotation:{z:Math.sin(i)*.2},scale:{x:.999,y:1.001,z:.98}};
    old=compose(old,t);current=composeWorldTransform(current,toZUpTransform(t));
    const [a,b,c,d]=old,det=a*d-b*c,x=Math.sin(i)*7,y=Math.cos(i)*3,z=i-90;
    const local=solveZUpVector(worldTransformAffine(current),{x,y:z,z:-y});
    assert.deepEqual(local,{plane:{x:(d*x-c*y)/det,z:-((a*y-b*x)/det)},depth:z/old.scaleZ});
  }
});

test('canonical inverse reports each collapsed subspace without mutating geometry',()=>{
  for(const scale of [{x:0,y:2,z:3},{x:-2,y:0,z:-3},{x:2,y:-4,z:0}]) {
    const n=new Node('Frame');Object.assign(n.transform.scale,scale);
    const m=worldTransformAffine(composeWorldTransform([1,0,0,1,0,0],toZUpTransform(n.transform)));
    const before=structuredClone(m),v={x:3,y:5,z:-7},saved={...v};
    const result=solveZUpVector(m,v);
    assert.equal(result.plane===null,scale.x===0||scale.y===0);
    assert.equal(result.depth===null,scale.z===0);
    assert.deepEqual(m,before);assert.deepEqual(v,saved);
  }
});

test('production gravity and integration match frozen zero-depth traces exactly',()=>{
  for(const [sx,sy,sz] of [[1,1,1],[-2,3,-4],[2,-3,0],[0,3,2]]) {
    const {w,n,m}=fixture(sx,sy,sz);w.gravity={x:2.3,y:9.7};
    let v={...n.behaviors.drift},p={...n.transform.position};
    const gravity={...w.gravity};admit(w);
    for(let i=0;i<240;i++) {
      const dt=[1/60,1/240,1/30][i%3];v=kick(m,gravity,1,dt,v);
      p.x+=v.vx*dt;p.y+=v.vy*dt;p.z+=(v.vz ?? 0)*dt;
      update(w,dt);assert.deepEqual(n.behaviors.drift,nativeVelocity(v));assert.deepEqual(n.transform.position,nativePoint(p));
      assert.equal(Object.hasOwn(v,'vz'),false);assert.equal(n.behaviors.drift.vy,0);
    }
  }
});

test('production XYZ gravity preserves signed reflection and partial collapse traces',()=>{
  for(const [sx,sy,sz] of [[-2,3,-4],[0,3,2],[2,3,0],[0,0,0]]) {
    const {w,n,m}=fixture(sx,sy,sz);w.gravity={x:-2,y:7,z:-11};
    n.behaviors.drift.vz=4;n.behaviors.physics.gravityScale=.75;
    let v={...n.behaviors.drift},p={...n.transform.position};
    const gravity={...w.gravity};admit(w);
    for(let i=0;i<180;i++) {
      const dt=[1/60,1/90][i%2];v=kick(m,gravity,.75,dt,v);
      p.x+=v.vx*dt;p.y+=v.vy*dt;p.z+=(v.vz ?? 0)*dt;
      update(w,dt);assert.deepEqual(n.behaviors.drift,nativeVelocity(v));assert.deepEqual(n.transform.position,nativePoint(p));
    }
  }
});

/** Frozen pre-run origin servo. No shared inverse or composer in the oracle. */
function steer(m,servo,p,drift,dt) {
  const [a,b,c,d,px,py]=m,det=a*d-b*c;
  if(!det)return {...drift};
  const t=servo.targetSpace==='local'
    ? {x:a*servo.target.x+c*servo.target.y+px,y:b*servo.target.x+d*servo.target.y+py}:servo.target;
  const dx=t.x-(a*p.x+c*p.y+px),dy=t.y-(b*p.x+d*p.y+py);
  const distance=Math.hypot(dx,dy),kick=servo.strength*dt;
  const vx=a*drift.vx+c*drift.vy,vy=b*drift.vx+d*drift.vy;
  const energy=2*servo.strength*distance;
  const approach=Math.min(servo.speed,distance?energy/(Math.sqrt(energy+kick*kick)+kick):0);
  const tx=distance?dx/distance*approach:0,ty=distance?dy/distance*approach:0;
  const change=Math.hypot(tx-vx,ty-vy),fraction=change?Math.min(1,kick/change):0;
  const x=vx+(tx-vx)*fraction,y=vy+(ty-vy)*fraction;
  const lx=(d*x-c*y)/det,ly=(a*y-b*x)/det;
  return [lx,ly].every(Number.isFinite)?{...drift,vx:lx,vy:ly}:{...drift};
}

test('production servo local and world traces match frozen inverse with gravity and depth',()=>{
  for(const targetSpace of ['local','world']) {
    const {w,n,m}=fixture(-2,3,-4);w.gravity={x:2,y:8,z:-3};
    const servo={enabled:true,target:{x:30,y:40},targetSpace,speed:120,strength:360};
    n.behaviors.physics.positionServo=servo;n.behaviors.drift.vz=2;
    let v={...n.behaviors.drift},p={...n.transform.position};
    const gravity={...w.gravity};admit(w);
    for(let i=0;i<1200;i++) {
      const dt=[1/240,1/30,1/90,1/60][i%4];
      v=steer(m,servo,p,kick(m,gravity,1,dt,v),dt);
      p.x+=v.vx*dt;p.y+=v.vy*dt;p.z+=(v.vz ?? 0)*dt;
      update(w,dt);assert.deepEqual(n.behaviors.drift,nativeVelocity(v));assert.deepEqual(n.transform.position,nativePoint(p));
    }
  }
});

test('production force overflow rejects atomically without materializing depth',()=>{
  const {w,n}=fixture();w.gravity={x:Number.MAX_VALUE,y:2,z:3};
  const v={...n.behaviors.drift};update(w,4);
  assert.deepEqual(n.behaviors.drift,v);
  assert.deepEqual(n.transform.position,{x:8,y:-12,z:0});
});

test('floor samples canonical independent axis with reflected ancestors and one landing',()=>{
  const {w,n,m}=fixture(2,3,4);
  n.transform.position.z=2;n.behaviors.drift={kind:'drift',vx:0,vy:0,vz:1};
  const height=m.z-20;n.behaviors.physics.groundHeight=height;
  let landings=0;
  for(let i=0;i<180;i++) {
    update(w,1/60);const state=readZState(n);if(state.landed)landings++;
    if(state.grounded)assert.equal(m.z+n.transform.position.z*m.scaleZ,height);
  }
  assert.equal(landings,1);assert.equal(readZState(n).grounded,true);
  assert.equal(n.behaviors.drift.vz,0);
});
