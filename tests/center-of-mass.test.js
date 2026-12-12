/**
 * Mass-center contracts execute under ordinary CI node:test discovery. Analytic
 * answers are hand-computable additive masses, not a second physics solver.
 * Broken assumption: world motion now uses canonical XZ and rotation Y.
 * Raster part centers and all hand-derived projected expectations stay unchanged.
 * Every trajectory uses explicit fixed or varying steps and stable identities.
 * No browser, dependencies, randomness or wall-clock scheduling is required.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { composeWorldTransform } from '../src/transform.js';
import { centerOfMass, centerMoment, angularPivot, rotateAboutMassCenter, usesMassCenter } from '../src/mass-properties.js';
import { copyCollisionParts } from '../src/collision-parts.js';
import { copyBehavior, update, startMove } from '../src/systems/movement.js';
import { momentOfInertia, collisionShapes, collectTouches, applyContactSpin, MAX_CONTACT_SPIN_CHANGE } from '../src/systems/collision.js';
import { addJoint, jointPoints, hingeAngles } from '../src/joints.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { snapshotNode, serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';
import { runRules } from '../src/systems/rules.js';
const identity=[1,0,0,1,0,0];
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,a+' != '+b);
function body(options={}) {
  const n=new Node('Body');n.id='body';n.shape={kind:'rect',w:2,h:2,color:'#ffffff'};
  n.behaviors={physics:copyBehavior({kind:'physics',angularResponse:true,centerOfMass:true,...options})};
  return n;
}
function world(n) { const w=new Node('World');w.id='world';w.addChild(n);return w; }
function pivot(n,parent=identity) { return angularPivot(n,composeWorldTransform(parent,n.transform)); }
function step(w,dt) { update(w,dt);collectTouches(w,dt); }
function door(enabled=true,gravity=false) {
  const n=body({centerOfMass:enabled});n.shape={kind:'rect',w:20,h:80,color:'#ffffff'};
  Object.assign(n.transform.position,{x:200,y:0,z:-200});
  n.collisionParts=[{x:50,y:0,w:20,h:80,mass:1},{x:70,y:0,w:20,h:80,mass:3}];
  const w=world(n);if(gravity)w.gravity={x:0,y:0,z:-90};
  const j=addJoint(w,{name:'Door pin',kind:'HINGE',a:{x:240,y:0,z:-160},b:{nodeId:n.id,x:40,y:0,z:40}});
  return {w,n,j};
}

test('COM hand layout includes the visible base without area weighting',()=>{
  const n=body({mass:2});n.collisionParts=[{x:6,y:0,w:2,h:2,mass:2}];
  assert.deepEqual(centerOfMass(n),{x:3,y:0,mass:4});
  near(centerMoment(n),116/3);near(momentOfInertia(n),116/3);
  n.behaviors.physics.centerOfMass=false;near(momentOfInertia(n),224/3);
  // Same reference point and mass, a much larger box: COM must not move.
  n.collisionParts[0].w=200;near(centerOfMass(n).x,3);
});
test('COM unequal explicit masses and inherited defaults have exact answers',()=>{
  const n=body();n.collisionParts=[{x:4,y:0,w:2,h:2},{x:10,y:0,w:2,h:2,mass:2}];
  assert.deepEqual(centerOfMass(n),{x:6,y:0,mass:4});near(centerMoment(n),224/3);
  delete n.collisionParts[1].mass;near(centerOfMass(n).x,14/3);near(centerOfMass(n).mass,3);
  n.collisionParts[1].sensor=true;near(centerOfMass(n).x,14/3);
});
test('COM circle base uses the established ellipse contribution',()=>{
  const n=body({mass:2});n.shape={kind:'circle',r:2,color:'#ffffff'};
  n.collisionParts=[{x:4,y:0,w:2,h:2,mass:2}];
  near(centerOfMass(n).x,2);near(centerMoment(n),64/3);
});
test('zero distribution mass falls back to origin and invalid authored zeros still reject',()=>{
  const n=body();delete n.shape;assert.deepEqual(centerOfMass(n),{x:0,y:0,mass:0});
  near(centerMoment(n),0);assert.equal(copyBehavior({kind:'physics',mass:0}),null);
  assert.throws(()=>copyCollisionParts([{x:0,y:0,w:2,h:2,mass:0}]));
});
for(const scale of [[2,3],[-2,3],[1,1]])test('parallel-axis shift agrees with origin total under affine parent '+scale,()=>{
  const n=body({mass:2});n.collisionParts=[{x:6,y:2,w:4,h:2,mass:3}];
  n.transform.rotation.y=.31;n.transform.scale.x=.7;
  const parentNode=new Node('Parent');parentNode.transform.rotation.y=.4;
  parentNode.transform.scale.x=scale[0];parentNode.transform.scale.z=scale[1];
  const parent=composeWorldTransform(identity,parentNode.transform),m=composeWorldTransform(parent,n.transform),c=centerOfMass(n);
  const shifted=centerMoment(n,parent);n.behaviors.physics.centerOfMass=false;
  near(momentOfInertia(n,parent)-c.mass*((m[0]*c.x+m[2]*c.y)**2+(m[1]*c.x+m[3]*c.y)**2),shifted,1e-7);
});
for(const value of [0,1,'true',null])test('COM rejects a nonboolean flag '+String(value),()=>{
  assert.equal(copyBehavior({kind:'physics',centerOfMass:value}),null);
});
test('COM is explicit and angular-off remains origin based',()=>{
  const n=body({angularResponse:false});n.collisionParts=[{x:8,y:0,w:2,h:2}];
  assert.equal(usesMassCenter(n),false);assert.deepEqual(pivot(n),[0,0]);
  assert.equal(Object.hasOwn(copyBehavior({kind:'physics'}),'centerOfMass'),false);
});
for(const schedule of [[1/60],[1/20,1/240,1/90]])test('free spin conserves world COM and spin without phantom drift '+schedule,()=>{
  const n=body({spin:2});n.collisionParts=[{x:8,y:-2,w:2,h:2,mass:3}];const w=world(n),initial=pivot(n);
  let elapsed=0;for(let i=0;i<600;i++){const dt=schedule[i%schedule.length];elapsed+=dt;update(w,dt);
    near(pivot(n)[0],initial[0],1e-9);near(pivot(n)[1],initial[1],1e-9);}
  near(n.transform.rotation.y,2*elapsed);near(n.behaviors.physics.spin,2);
  assert.equal(n.behaviors.drift,undefined);assert.ok(Math.hypot(n.transform.position.x,(-n.transform.position.z))>1);
});
test('gravity accelerates COM equally and is torque free by pivot choice',()=>{
  const n=body({spin:.5});n.collisionParts=[{x:8,y:2,w:2,h:2,mass:3}];const w=world(n),initial=pivot(n);
  w.gravity={x:2,y:0,z:-9};let vx=0,vy=0,x=initial[0],y=initial[1];
  for(let i=0;i<120;i++){const dt=[1/120,1/30][i%2];vx+=2*dt;vy+=9*dt;x+=vx*dt;y+=vy*dt;update(w,dt);}
  near(pivot(n)[0],x);near(pivot(n)[1],y);near(n.behaviors.physics.spin,.5);
});
test('servo keeps the existing world origin target and never writes spin',()=>{
  const n=body({spin:.5,positionServo:{enabled:true,target:{x:120,y:0,z:-50},speed:120,strength:360}});
  n.collisionParts=[{x:8,y:0,w:2,h:2,mass:3}];const w=world(n);
  for(let i=0;i<300;i++)update(w,1/60);near(n.behaviors.physics.spin,.5);
  assert.ok(n.behaviors.drift);near(n.transform.rotation.y,2.5);
});
test('parent carry composes COM like any local point including reflection',()=>{
  const n=body({spin:1});n.collisionParts=[{x:8,y:0,w:2,h:2}];const w=world(n);
  w.transform.scale.x=-2;w.transform.scale.z=3;w.transform.rotation.y=.4;
  w.behaviors={drift:{kind:'drift',vx:5,vy:0,vz:2}};const start=pivot(n,composeWorldTransform(identity,w.transform));
  for(let i=0;i<60;i++)update(w,1/60);
  const end=pivot(n,composeWorldTransform(identity,w.transform));near(end[0],start[0]+5);near(end[1],start[1]-2);
});
test('position glides retain authored final movement authority',()=>{
  const n=body({spin:1}),w=world(n);n.collisionParts=[{x:8,y:0,w:2,h:2}];
  startMove(n,{kind:'moveTo',x:30,z:-40,seconds:1,easing:'linear'});update(w,1);
  near(n.transform.position.x,30);near((-n.transform.position.z),40);near(n.transform.rotation.y,1);
});
test('actual impact contact uses patch minus COM and retains the twenty radian clamp',()=>{
  const n=body();n.collisionParts=[{x:4,y:0,w:2,h:2,mass:3}];const w=world(n),floor=new Node('Floor');
  floor.shape={kind:'rect',w:30,h:2,color:'#ffffff'};floor.transform.position.z=-1.9;w.addChild(floor);
  const shapes=collisionShapes(n,composeWorldTransform(identity,n.transform));assert.deepEqual(shapes[0].origin,[3,0]);
  collectTouches(w,.1);near(n.behaviors.physics.spin,-9/44,1e-7);
  applyContactSpin({node:n,parent:identity},1e12);near(n.behaviors.physics.spin,MAX_CONTACT_SPIN_CHANGE-9/44,1e-7);
  applyContactSpin({node:n,parent:identity},-1e12);near(n.behaviors.physics.spin,-9/44,1e-7);
});
test('traction uses COM contact arm and hand-derived effective mass',()=>{
  const n=body({spin:3,traction:true,friction:1});n.collisionParts=[{x:0,y:4,w:2,h:2,mass:3}];
  const w=world(n),floor=new Node('Floor');floor.shape={kind:'rect',w:30,h:2,color:'#ffffff'};
  floor.transform.position.z=-6;w.addChild(floor);collectTouches(w,1);
  const inertia=44/3,j=6/(1+4/inertia)*(1-Math.exp(-1));
  near(n.behaviors.drift.vx,j);near(n.behaviors.physics.spin,3-2*j/inertia);
});
for(const schedule of [[1/60],[1/120,1/30,1/90]])test('edge pinned far-origin door kicks then brakes to rest '+schedule,()=>{
  const {w,n,j}=door();j.motorEnabled=true;j.motorSpeed=Math.PI/2;j.motorStrength=2*Math.PI;
  let peak=0,lateMotion=0,prior={...n.transform.position};
  for(let i=0;i<1200;i++){
    if(i===60)j.motorSpeed=0;update(w,schedule[i%schedule.length]);
    const p=jointPoints(w,j);peak=Math.max(peak,Math.hypot(p.a.x-p.b.x,p.a.y-p.b.y));
    if(i>1000)lateMotion=Math.max(lateMotion,Math.hypot(n.transform.position.x-prior.x,n.transform.position.z-prior.z));
    prior={...n.transform.position};
  }
  assert.ok(peak<1e-4);assert.ok(n.transform.rotation.y>.5);near(n.behaviors.physics.spin,0);near(lateMotion,0);
});
test('COM door gravity turns toward its actual mass not the remote origin',()=>{
  const a=door(true,true),b=door(false,true);update(a.w,1/60);update(b.w,1/60);
  assert.ok(a.n.behaviors.physics.spin>0);assert.ok(b.n.behaviors.physics.spin<0);
  // This compares a real legacy path, not a claim that its already-small pin
  // residual was large. Free undamped pendulums need not reach exact sleep.
  for(let i=0;i<6000;i++)update(a.w,1/60);
  assert.ok(Math.abs(a.n.behaviors.physics.spin)<.5);
  const p=jointPoints(a.w,a.j);assert.ok(Math.hypot(p.a.x-p.b.x,p.a.y-p.b.y)<1e-4);
});
test('COM limits block outward motors and permit inward drive',()=>{
  const {w,n,j}=door();j.minAngle=0;j.maxAngle=0;j.motorEnabled=true;j.motorSpeed=2;j.motorStrength=20;
  for(let i=0;i<120;i++)update(w,1/60);near(hingeAngles(w,j).angle,0);near(n.behaviors.physics.spin,0);
  j.minAngle=-1;j.maxAngle=0;j.motorSpeed=-1;for(let i=0;i<30;i++)update(w,1/60);
  assert.ok(hingeAngles(w,j).angle<-.1);assert.ok(hingeAngles(w,j).angle>=-1-1e-7);
});
test('collision retains final positional authority over COM hinge',()=>{
  const n=body(),w=world(n),wall=new Node('Wall');n.collisionParts=[{x:0,y:0,w:2,h:2}];
  wall.shape={kind:'rect',w:2,h:20,color:'#ffffff'};wall.transform.position.x=1;w.addChild(wall);
  addJoint(w,{name:'Impossible',kind:'HINGE',a:{x:0,y:0},b:{nodeId:n.id}});step(w,1/60);
  assert.ok(n.transform.position.x<=-1+1e-7);
});
test('capture spawn and codec preserve masses and flag without phantom computed fields',()=>{
  const s=createEditorState(),n=s.addNode('rect');n.id='source';n.shape.w=2;n.shape.h=2;
  s.attachBehavior(n,{kind:'physics',angularResponse:true,centerOfMass:true,spin:.5});
  s.setCollisionParts(n,[{x:6,y:0,w:2,h:2,mass:3}]);const c=centerOfMass(n);
  const saved=serializeScene(s.root),snap=snapshotNode(n),action=s.makeSpawnAction(n);
  const restored=deserializeScene(saved,name=>new Node(name));assert.deepEqual(centerOfMass(restored.children[0]),c);
  const owner=new Node('Owner'),w=world(owner);owner.rules=[{id:'birth',when:{kind:'worldStart'},then:action}];
  runRules(w,[],true);const born=w.children[1];assert.deepEqual(centerOfMass(born),c);
  assert.equal(born.behaviors.physics.centerOfMass,true);assert.notEqual(born.collisionParts,n.collisionParts);
  for(const data of [saved,snap,action]){const text=JSON.stringify(data);assert.equal(text.includes('distributionMass'),false);assert.equal(text.includes('angularPivot'),false);}
  assert.equal(Object.hasOwn(born,'centerOfMass'),false);assert.equal(Object.hasOwn(born,'inertia'),false);
  born.collisionParts[0].mass=9;assert.equal(snap.collisionParts[0].mass,3);
  const invalid=structuredClone(saved);invalid.world.children[0].behaviors[0].centerOfMass=1;assert.throws(()=>validateProject(invalid));
});
for(const schedule of [[1/60],[1/120,1/30,1/90]])test('COM deterministic replay and serialized resumption '+schedule,()=>{
  const {w}=door();w.joints[0].motorEnabled=true;w.joints[0].motorSpeed=.7;
  const saved=serializeScene(w),copies=[0,1].map(()=>deserializeScene(saved,name=>new Node(name)));
  for(let i=0;i<120;i++){const dt=schedule[i%schedule.length];for(const c of copies)step(c,dt);assert.deepEqual(serializeScene(copies[0]),serializeScene(copies[1]));}
  const resumed=deserializeScene(serializeScene(copies[0]),name=>new Node(name));
  for(let i=0;i<120;i++){const dt=schedule[i%schedule.length];step(copies[0],dt);step(resumed,dt);}
  assert.deepEqual(serializeScene(resumed),serializeScene(copies[0]));
});
test('absent and false COM retain bit-identical legacy transforms impulses and codec absence',()=>{
  const a=door(false,true),b=door(false,true);delete a.n.behaviors.physics.centerOfMass;
  for(let i=0;i<300;i++){const dt=[1/60,1/120,1/30][i%3];step(a.w,dt);step(b.w,dt);
    assert.deepEqual(a.n.transform,b.n.transform);assert.deepEqual(a.n.behaviors.drift,b.n.behaviors.drift);near(a.n.behaviors.physics.spin,b.n.behaviors.physics.spin,0);}
  assert.equal(JSON.stringify(serializeScene(a.w)).includes('centerOfMass'),false);
  const old=serializeScene(a.w);assert.deepEqual(serializeScene(deserializeScene(old,name=>new Node(name))),old);
});
