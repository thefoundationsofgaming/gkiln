/**
 * Rolling-resistance contracts execute in the ordinary node:test CI discovery.
 * Unit-circle analytic cases use radius 1, mass 1 and inertia 1/2. A no-slip
 * speed of 2 with deceleration 1/2 stops in 4 seconds and travels 4 units in
 * continuous time. Movement is explicit Euler before collision braking, so
 * fixed h adds v0*h/2 to that distance. Variable steps keep the same speed law.
 * No dependencies, random values, browser clocks or duplicated solver code.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { copyBehavior, update } from '../src/systems/movement.js';
import { collectTouches, momentOfInertia, MAX_CONTACT_SPIN_CHANGE } from '../src/systems/collision.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, snapshotNode, validateProject } from '../editor/js/project.js';
import { runRules } from '../src/systems/rules.js';
import { addJoint } from '../src/joints.js';
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,a+' != '+b);
function fixture(options={}) {
  const wheel=new Node('Wheel');wheel.id='wheel';wheel.shape={kind:'circle',r:1,color:'#ffffff'};
  wheel.behaviors={physics:copyBehavior({kind:'physics',angularResponse:true,traction:true,
    friction:1,spin:2,rollingResistance:.5,...options}),drift:{kind:'drift',vx:2,vy:0}};
  const floor=new Node('Floor');floor.id='floor';floor.shape={kind:'rect',w:100000,h:2,color:'#ffffff'};
  floor.transform.position.y=2;const root=new Node('World');root.id='world';root.addChild(wheel);root.addChild(floor);
  return {wheel,floor,root};
}
const step=(w,dt)=>{update(w,dt);collectTouches(w,dt);};
const state=n=>[n.transform.position.x,n.transform.position.y,n.transform.rotation.z,
  n.behaviors.drift?.vx ?? 0,n.behaviors.drift?.vy ?? 0,n.behaviors.physics.spin ?? 0];
const vx=n=>n.behaviors.drift?.vx ?? 0;
const spin=n=>n.behaviors.physics.spin ?? 0;
const energy=n=>n.behaviors.physics.mass*vx(n)**2/2+momentOfInertia(n)*spin(n)**2/2;
for(const value of [0,-1,NaN,Infinity,-Infinity,null,true,'1',{},[]])test('rolling coefficient rejects '+String(value),()=>{
  assert.equal(copyBehavior({kind:'physics',rollingResistance:value}),null);
  const s=createEditorState(),n=s.addNode('circle'),before=serializeScene(s.root);
  assert.equal(s.attachBehavior(n,{kind:'physics',rollingResistance:value}),false);
  assert.deepEqual(serializeScene(s.root),before);
  const bad=structuredClone(before);bad.world.children[0].behaviors=[{kind:'physics',rollingResistance:value}];
  assert.throws(()=>validateProject(bad));
});
for(const value of [false,.001,12,100000])test('rolling coefficient accepts '+value,()=>{
  assert.equal(copyBehavior({kind:'physics',rollingResistance:value}).rollingResistance,value);
});
test('rolling absence does not create an opt-in or phantom fields',()=>{
  assert.deepEqual(copyBehavior({kind:'physics'}),{kind:'physics',mass:1,bounce:0,friction:0});
});
test('hand-computable contact deceleration and no orientation rewrite',()=>{
  const {wheel,root}=fixture();const initial=state(wheel);collectTouches(root,.25);
  near(vx(wheel),1.875);near(spin(wheel),1.875);
  assert.deepEqual(state(wheel).slice(0,3),initial.slice(0,3));
  near(energy(wheel),.75*1.875**2);assert.equal(MAX_CONTACT_SPIN_CHANGE,20);
});
for(const sign of [-1,1])for(const centerOfMass of [false,true])test('fixed-step coast stops at four seconds and holds '+sign+' COM '+centerOfMass,()=>{
  const {wheel,root}=fixture({centerOfMass,spin:sign*2});wheel.behaviors.drift.vx=sign*2;
  for(let i=0;i<400;i++){step(root,.01);near(vx(wheel),sign*Math.max(0,2-.005*(i+1)),1e-7);near(spin(wheel),vx(wheel),1e-7);}
  near(wheel.transform.position.x,sign*4.01,1e-7);near(vx(wheel),0,1e-7);near(spin(wheel),0,1e-7);
  const x=wheel.transform.position.x;for(let i=0;i<200;i++)step(root,.01);
  near(wheel.transform.position.x,x,1e-7);near(vx(wheel),0,1e-7);near(spin(wheel),0,1e-7);
});
for(const schedule of [[1/60],[1/20,1/240,1/90],[.0166,.0167,.0083,.0333]])test('varying-step analytic speed and replay '+schedule,()=>{
  const {root}=fixture(),saved=serializeScene(root);
  const a=deserializeScene(saved,n=>new Node(n)),b=deserializeScene(saved,n=>new Node(n));let elapsed=0;
  for(let i=0;i<600;i++){const dt=schedule[i%schedule.length];elapsed+=dt;step(a,dt);step(b,dt);
    near(vx(a.children[0]),Math.max(0,2-.5*elapsed),1e-7);
    assert.deepEqual(serializeScene(a),serializeScene(b));}
  const resumed=deserializeScene(serializeScene(a),n=>new Node(n));
  for(let i=0;i<100;i++){step(a,.01);step(resumed,.01);}assert.deepEqual(serializeScene(a),serializeScene(resumed));
});
for(const traction of [false,true])test('absent and false resistance bit-identical including traction '+traction,()=>{
  const a=fixture({traction,rollingResistance:false,spin:3}),b=fixture({traction,rollingResistance:false,spin:3});
  delete a.wheel.behaviors.physics.rollingResistance;
  for(let i=0;i<300;i++){const dt=[1/60,1/120,1/30][i%3];step(a.root,dt);step(b.root,dt);assert.deepEqual(state(a.wheel),state(b.wheel));}
  const saved=serializeScene(a.root);assert.equal(JSON.stringify(saved).includes('rollingResistance'),false);
  assert.deepEqual(serializeScene(deserializeScene(saved,n=>new Node(n))),saved);
});
for(const options of [{traction:false},{angularResponse:false},{friction:0}])test('resistance inactive without active traction '+JSON.stringify(options),()=>{
  const a=fixture(options),b=fixture({...options,rollingResistance:false});
  for(let i=0;i<120;i++){step(a.root,1/60);step(b.root,1/60);assert.deepEqual(state(a.wheel),state(b.wheel));}
});
test('pure sliding gets full traction first and no extra deceleration that contact',()=>{
  const a=fixture({spin:0}),b=fixture({spin:0,rollingResistance:false});
  collectTouches(a.root,.25);collectTouches(b.root,.25);assert.deepEqual(state(a.wheel),state(b.wheel));
  const j=2*(1-Math.exp(-.25))/3;near(vx(a.wheel),2-j);near(spin(a.wheel),2*j);
});
for(const speed of [-3,-.00001,0,.00001,3])for(const angular of [-2,0,2])test('resistance cannot increase contact slip or kinetic energy '+speed+' '+angular,()=>{
  const a=fixture({spin:angular,rollingResistance:100}),b=fixture({spin:angular,rollingResistance:false});
  a.wheel.behaviors.drift.vx=b.wheel.behaviors.drift.vx=speed;
  collectTouches(a.root,.25);collectTouches(b.root,.25);
  near(vx(a.wheel)-spin(a.wheel),vx(b.wheel)-spin(b.wheel),1e-9);
  assert.ok(energy(a.wheel)<=energy(b.wheel)+1e-9);
});
for(const speed of [-1e-12,1e-12])test('near-zero stop clamp has no sign flip or oscillation '+speed,()=>{
  const {wheel,root}=fixture({spin:speed});wheel.behaviors.drift.vx=speed;
  collectTouches(root,1/60);near(vx(wheel),0,1e-25);near(spin(wheel),0,1e-25);
  for(let i=0;i<100;i++)collectTouches(root,1/60);near(vx(wheel),0,1e-25);near(spin(wheel),0,1e-25);
});
test('larger coefficient stops faster without adding a default to code data',()=>{
  const a=fixture({rollingResistance:.5}),b=fixture({rollingResistance:1});
  for(let i=0;i<200;i++){step(a.root,.01);step(b.root,.01);}
  near(vx(a.wheel),1);near(vx(b.wheel),0);assert.ok(b.wheel.transform.position.x<a.wheel.transform.position.x);
});
test('inverse mass and inertia shares preserve linear momentum with rolling couples',()=>{
  const {wheel,floor,root}=fixture({mass:2});floor.shape={kind:'circle',r:1,color:'#ffffff'};
  floor.behaviors={physics:copyBehavior({kind:'physics',angularResponse:true,mass:4,friction:1,spin:0}),drift:{kind:'drift',vx:0,vy:0}};
  const before=energy(wheel)+energy(floor);collectTouches(root,.25);
  near(vx(wheel),2-1/12);near(vx(floor),1/24);
  near(spin(wheel),2-1/12);near(spin(floor),-1/24);
  near(2*vx(wheel)+4*vx(floor),4);near(vx(wheel)-vx(floor)-spin(wheel)-spin(floor),0);
  assert.ok(energy(wheel)+energy(floor)<before);
});
test('off-origin COM uses the two-unit patch arm, not the five-unit origin arm',()=>{
  const {wheel,floor,root}=fixture({centerOfMass:true,spin:2});wheel.shape={kind:'rect',w:2,h:2,color:'#ffffff'};
  wheel.collisionParts=[{x:0,y:4,w:2,h:2,mass:3}];floor.transform.position.y=6;
  wheel.behaviors.drift.vx=4;collectTouches(root,.25);
  near(vx(wheel),3.875);near(spin(wheel),1.9375);near(vx(wheel)-2*spin(wheel),0);
});
for(const sign of [-1,1])test('motor-driven wheel overcomes rolling resistance '+sign,()=>{
  const {wheel,root}=fixture({spin:0,rollingResistance:.1});wheel.behaviors.drift.vx=0;
  const axle=new Node('Axle');axle.id='axle';axle.shape={kind:'circle',r:.1,color:'#ffffff'};
  axle.behaviors={physics:copyBehavior({kind:'physics',sensor:true,gravityScale:0})};root.addChild(axle);
  addJoint(root,{name:'Drive',kind:'HINGE',a:{nodeId:'axle'},b:{nodeId:'wheel'},motorEnabled:true,motorSpeed:sign*90});
  for(let i=0;i<2400;i++)step(root,1/60);
  assert.ok(sign*vx(wheel)>1);assert.ok(sign*wheel.transform.position.x>20);
});
test('uphill gravity kick is unchanged and torque-free; resistance only decays',()=>{
  const a=fixture(),b=fixture({rollingResistance:false});a.root.gravity=b.root.gravity={x:-.2,y:0};
  update(a.root,.25);update(b.root,.25);assert.deepEqual(state(a.wheel),state(b.wheel));
  near(vx(a.wheel),1.95);near(spin(a.wheel),2);
  collectTouches(a.root,.25);collectTouches(b.root,.25);
  assert.ok(vx(a.wheel)>=0 && vx(a.wheel)<vx(b.wheel));assert.ok(spin(a.wheel)>=0);
  near(vx(a.wheel)-spin(a.wheel),vx(b.wheel)-spin(b.wheel));
});
for(const sensor of [true,false])test('sensors and bypassed upward one-way contacts exempt '+sensor,()=>{
  const {wheel,floor,root}=fixture();floor.behaviors={physics:copyBehavior({kind:'physics',...(sensor?{sensor:true}:{oneWay:true})})};
  if(!sensor){wheel.transform.position.y=3;wheel.behaviors.drift.vy=-1;}
  step(root,.1);near(vx(wheel),2);near(spin(wheel),2);
});
test('capture and independent newborns retain only detached plain physics coefficient',()=>{
  const s=createEditorState(),n=s.addNode('circle');s.attachBehavior(n,{kind:'physics',angularResponse:true,traction:true,rollingResistance:12});
  const snap=snapshotNode(n),action=s.makeSpawnAction(n),saved=serializeScene(s.root);
  assert.deepEqual(serializeScene(deserializeScene(saved,n=>new Node(n))),saved);
  const owner=new Node('Owner'),root=new Node('World');root.addChild(owner);
  owner.rules=[{id:'birth',when:{kind:'key',code:'KeyB',mode:'tapped'},then:action}];
  runRules(root,[],true,{taps:['KeyB']});runRules(root,[],false,{taps:['KeyB']});
  assert.equal(root.children.length,3);const a=root.children[1],b=root.children[2];
  assert.equal(a.behaviors.physics.rollingResistance,12);assert.equal(b.behaviors.physics.rollingResistance,12);
  a.behaviors.physics.rollingResistance=99;
  assert.equal(b.behaviors.physics.rollingResistance,12);assert.equal(snap.behaviors[0].rollingResistance,12);
  assert.equal(action.template.behaviors[0].rollingResistance,12);
  assert.equal(Object.hasOwn(a,'rollingResistance'),false);assert.equal(Object.hasOwn(a,'rollingSpeed'),false);
});


/** Numerical settling is only for an already matched rolling contact. */
for (const schedule of [[1/60],[1/20,1/240,1/90]]) test('pushed wheel reaches exact rest and holds '+schedule,()=>{
  const {wheel,floor,root}=fixture({spin:0,rollingResistance:12});
  wheel.shape.r=20;floor.transform.position.y=21;wheel.behaviors.drift.vx=90;
  let stopped=false;
  for(let i=0;i<3600;i++){
    step(root,schedule[i%schedule.length]);
    assert.ok(vx(wheel)>=-1e-8);assert.ok(spin(wheel)>=-1e-8);
    if(vx(wheel)===0 && spin(wheel)===0){stopped=true;break;}
  }
  assert.ok(stopped,'must reach actual zero, not merely a small exponential tail');
  const settled=state(wheel);
  for(let i=0;i<240;i++){step(root,schedule[i%schedule.length]);assert.deepEqual(state(wheel),settled);}
});
test('numerical mixed rolling residual dissipates slip but a pure slider retains its full old budget',()=>{
  for(const angular of [0,2e-10]){
    const a=fixture({spin:angular}),b=fixture({spin:angular,rollingResistance:false});
    a.wheel.behaviors.drift.vx=b.wheel.behaviors.drift.vx=1e-9;
    collectTouches(a.root,1/60);collectTouches(b.root,1/60);
    if(!angular)assert.deepEqual(state(a.wheel),state(b.wheel));
    else {assert.equal(vx(a.wheel),0);assert.equal(spin(a.wheel),0);assert.ok(energy(a.wheel)<=energy(b.wheel));}
  }
});


/**
 * Fixed contact geometry with downslope gravity isolates rolling deceleration from
 * the legacy full-residual sweep correction and its impact torque. The next
 * contract separately compares a normal-gravity impact against the old path.
 */
for (const schedule of [[1/60],[1/120,1/90,1/240]]) test('uphill contact impulse under tangential gravity stays nonreversing '+schedule,()=>{
  const angle=-.2,t=[Math.cos(angle),Math.sin(angle)];
  const a=fixture(),b=fixture({rollingResistance:false});
  for(const f of [a,b]){
    f.floor.transform.rotation.z=angle;
    f.wheel.transform.position.x=2*Math.sin(angle);
    f.wheel.transform.position.y=2-2*Math.cos(angle);
    f.wheel.behaviors.drift.vx=2*t[0];f.wheel.behaviors.drift.vy=2*t[1];
    f.root.gravity={x:-.2*t[0],y:-.2*t[1]};
  }
  let prior=2;
  for(let i=0;i<60;i++){
    const dt=schedule[i%schedule.length];
    for(const f of [a,b]){
      const old={...f.wheel.behaviors.drift},angular=spin(f.wheel);
      update(f.root,dt);
      near(f.wheel.behaviors.drift.vx,old.vx+f.root.gravity.x*dt);
      near(f.wheel.behaviors.drift.vy,old.vy+f.root.gravity.y*dt);
      near(spin(f.wheel),angular);
      // Hold the analytic contact geometry fixed so floating point sweep
      // corrections cannot be mistaken for the contact brake being tested.
      f.wheel.transform.position.x=2*Math.sin(angle);
      f.wheel.transform.position.y=2-2*Math.cos(angle);
      collectTouches(f.root,dt);
    }
    const tangent=n=>n.behaviors.drift.vx*t[0]+n.behaviors.drift.vy*t[1];
    const speed=tangent(a.wheel);
    assert.ok(speed>=-1e-8 && speed<=prior+1e-7,JSON.stringify({i,speed,prior,spin:spin(a.wheel),state:state(a.wheel)}));assert.ok(spin(a.wheel)>=-1e-8);
    assert.ok(speed<=tangent(b.wheel)+1e-7);prior=speed;
  }
  assert.ok(prior<1.8);
});
test('explicit zero-spin stationary physics surface permits exact numerical rest',()=>{
  const {wheel,floor,root}=fixture({spin:2e-10});wheel.behaviors.drift.vx=1e-9;
  floor.behaviors={physics:copyBehavior({kind:'physics',spin:0})};
  collectTouches(root,1/60);assert.equal(vx(wheel),0);assert.equal(spin(wheel),0);
});

test('incline normal impacts retain old torque while resistance itself adds no energy',()=>{
  const angle=-.2,t=[Math.cos(angle),Math.sin(angle)];
  const a=fixture(),b=fixture({rollingResistance:false});
  for(const f of [a,b]){
    f.floor.transform.rotation.z=angle;
    f.wheel.transform.position.x=2*Math.sin(angle);
    f.wheel.transform.position.y=2-2*Math.cos(angle);
    f.wheel.behaviors.drift.vx=2*t[0];f.wheel.behaviors.drift.vy=2*t[1];
    f.root.gravity={x:0,y:.9};update(f.root,1/60);
    near(spin(f.wheel),2);collectTouches(f.root,1/60);
  }
  const tangent=n=>n.behaviors.drift.vx*t[0]+n.behaviors.drift.vy*t[1];
  const kinetic=n=>n.behaviors.physics.mass*Math.hypot(n.behaviors.drift.vx,n.behaviors.drift.vy)**2/2
    +momentOfInertia(n)*spin(n)**2/2;
  // Normal gravity can trigger the existing sweep at time zero. That solver
  // discards all residual travel, including tangent travel, and its correction
  // contributes impact torque. Do not attribute that legacy kick to resistance
  // or silently change collision authority in a rolling-resistance contract.
  assert.ok(tangent(a.wheel)>=0 && tangent(a.wheel)<=tangent(b.wheel)+1e-8);
  assert.ok(kinetic(a.wheel)<=kinetic(b.wheel)+1e-8);
  near(tangent(a.wheel)-spin(a.wheel),tangent(b.wheel)-spin(b.wheel));
  assert.ok(Math.abs(spin(a.wheel)-2)<=MAX_CONTACT_SPIN_CHANGE);
});
