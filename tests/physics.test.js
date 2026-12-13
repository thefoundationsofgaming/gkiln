/**
 * Solid response contracts run in the normal CI headless test glob. Expectations
 * come from hand-derived distances, mass ratios and projected velocities, not a
 * second collision implementation. No browser, random input or wall-clock wait.
 * Geometry, editor data, serialization, lifecycle and clock use the real modules.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { composeWorldTransform } from '../src/transform.js';
import { momentOfInertia, MAX_CONTACT_SPIN_CHANGE, collectTouches, collisionShape, contactTranslation, isTouching } from '../src/systems/collision.js';
import { copyBehavior, update, startMove } from '../src/systems/movement.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, snapshotNode, validateProject } from '../editor/js/project.js';
import { executeNodeAction, runRules, spawnAction, SPAWN_CAP } from '../src/systems/rules.js';
import { addJoint, MAX_JOINTS, jointMotorSpeedAction } from '../src/joints.js';
import { setQueueDepthLimit, readQueueState } from '../src/systems/movement.js';
import { createLoop } from '../src/loop.js';
const identity = [1,0,0,1,0,0];
const near = (a,b,e=1e-8) => assert.ok(Math.abs(a-b)<=e, a+' != '+b);
function canonicalShape(kind='circle',x=0,y=0) {
  const node = new Node(kind);
  node.shape = kind === 'circle' ? {kind,r:1,color:'#ffffff'} : {kind,w:2,h:2,color:'#ffffff'};
  Object.assign(node.transform.position,{x,y:0,z:-y});
  return node;
}
function physics(node,options={}) {
  node.behaviors ??= {};
  node.behaviors.physics = copyBehavior({kind:'physics',...options});
  return node;
}
function canonicalDrift(node,vx,vy) { node.behaviors ??= {}; node.behaviors.drift={kind:'drift',vx,vy:0,vz:-vy}; return node; }
function world(...nodes) { const root=new Node('World'); for(const node of nodes) root.addChild(node); return root; }
const geometry = node => collisionShape(node,composeWorldTransform(identity,node.transform));
const step = (root,dt) => { update(root,dt); return collectTouches(root,dt); };

 test('physics defaults and detached code validation',()=>{
  const data={kind:'physics'}, result=copyBehavior(data);
  assert.deepEqual(result,{kind:'physics',mass:1,bounce:0,friction:0});
  result.mass=4; assert.deepEqual(data,{kind:'physics'});
});
for(const options of [{mass:0},{mass:-1},{mass:Infinity},{mass:NaN},{bounce:-0.1},{bounce:1.1},{friction:-1},{friction:Infinity}]) {
  test('invalid physics is rejected '+JSON.stringify(options),()=>assert.equal(copyBehavior({kind:'physics',...options}),null));
}
for(const kind of ['circle','rect']) test(kind+' full separation and stable inclusive edge',()=>{
  const a=physics(canonicalShape(kind)),b=canonicalShape(kind,1,0),root=world(a,b);
  const pairs=collectTouches(root,1/60);
  near(a.transform.position.x,-1); near(b.transform.position.x,1);
  assert.equal(pairs.length,1); assert.equal(pairs.edges.begins.length,1);
  assert.equal(isTouching(root,a),true);
  assert.equal(collectTouches(root,1/60).edges.begins.length,0);
  b.transform.position.x=4;
  assert.equal(collectTouches(root,1/60).edges.ends.length,1);
});
for(const angle of [0,Math.PI/6,Math.PI/4]) for(const kinds of [['rect','rect'],['circle','rect'],['rect','circle']]) {
  test('rotated scaled separation '+kinds+' '+angle,()=>{
    const a=physics(canonicalShape(kinds[0])),b=canonicalShape(kinds[1]);
    for(const n of [a,b]) { n.transform.rotation.y=angle; n.transform.scale.x=2; n.transform.scale.z=2; }
    b.transform.position.x=3*Math.cos(angle); b.transform.position.z=-3*Math.sin(angle);
    collectTouches(world(a,b),1/60);
    near(a.transform.position.x,-Math.cos(angle)); near((-a.transform.position.z),-Math.sin(angle));
    const hit=contactTranslation(geometry(a),geometry(b));
    assert.ok(!hit || hit.depth<1e-8);
  });
}
test('circle corner separation follows true corner normal',()=>{
  const a=physics(canonicalShape('circle',1.3,1.4)),b=canonicalShape('rect');
  collectTouches(world(a,b),1/60);
  near(a.transform.position.x,1.6); near((-a.transform.position.z),1.8);
});
test('contained circle exits by the shortest face',()=>{
  const a=physics(canonicalShape('circle',0.5,0)),b=canonicalShape('rect'); b.shape.w=10;b.shape.h=4;
  collectTouches(world(a,b),1/60);
  near(Math.abs((-a.transform.position.z)),3); near(a.transform.position.x,0.5);
});
test('coincident circles use deterministic finite tie direction',()=>{
  const a=physics(canonicalShape()),b=canonicalShape(); collectTouches(world(a,b),0.1);
  near(Math.hypot(a.transform.position.x,(-a.transform.position.z)),2);
});
test('inverse mass moves heavy by one quarter and light by three quarters',()=>{
  const a=physics(canonicalShape(),{mass:3}),b=physics(canonicalShape('circle',1,0));
  collectTouches(world(a,b),0.1); near(a.transform.position.x,-0.25);near(b.transform.position.x,1.75);
});
for(const restitution of [0,0.25,0.5,1]) test('wall normal reflection and tangent preservation '+restitution,()=>{
  const ball=canonicalDrift(physics(canonicalShape('circle',0.5,0),{bounce:restitution}),2,3);
  const wall=canonicalShape('rect',2,0);wall.shape.h=100;
  const before=JSON.stringify(wall.transform);
  collectTouches(world(ball,wall),0.1);
  near(ball.transform.position.x,0);near(ball.behaviors.drift.vx,-2*restitution);near((-ball.behaviors.drift.vz),3);
  assert.equal(JSON.stringify(wall.transform),before);
});
test('outgoing velocity does not reflect again at an inclusive contact',()=>{
  const ball=canonicalDrift(physics(canonicalShape(),{bounce:1}),-2,3),wall=canonicalShape('rect',2,0);
  collectTouches(world(ball,wall),0.1);near(ball.behaviors.drift.vx,-2);
});
test('two solids use their own bounce, never momentum exchange',()=>{
  const a=canonicalDrift(physics(canonicalShape(),{bounce:0.5}),2,3),b=canonicalDrift(physics(canonicalShape('circle',1,0),{bounce:1}),-4,5);
  collectTouches(world(a,b),0.1);near(a.behaviors.drift.vx,-1);near(b.behaviors.drift.vx,4);
  near((-a.behaviors.drift.vz),3);near((-b.behaviors.drift.vz),5);
});
for(const friction of [0,0.25,1]) test('friction is exponential play-time damping '+friction,()=>{
  function sample(parts) {
    const a=canonicalDrift(physics(canonicalShape(),{friction}),0,8),b=canonicalShape('rect',2,0);b.shape.h=100;
    const root=world(a,b);for(const dt of parts) collectTouches(root,dt);
    return (-a.behaviors.drift.vz);
  }
  near(sample([1]),8*Math.exp(-friction)); near(sample(Array(100).fill(0.01)),sample([1]));
});
test('friction never damps the normal or creates Drift',()=>{
  const a=physics(canonicalShape(),{friction:1}),b=canonicalShape('rect',2,0),root=world(a,b);
  collectTouches(root,1);assert.equal(a.behaviors.drift,undefined);
  canonicalDrift(a,-3,4);collectTouches(root,1);near(a.behaviors.drift.vx,-3);near((-a.behaviors.drift.vz),4/Math.E);
});
test('parent affine inverse preserves world separation and drift projection',()=>{
  const parent=new Node('Parent');parent.transform.rotation.y=Math.PI/2;parent.transform.scale.x=2;parent.transform.scale.z=2;
  const a=canonicalDrift(physics(canonicalShape(),{bounce:1}),0,-1);parent.addChild(a);
  const wall=canonicalShape('rect',2.5,0);wall.shape.h=100;
  const root=world(parent,wall);collectTouches(root,0.1);
  const matrix=composeWorldTransform(composeWorldTransform(identity,parent.transform),a.transform);
  near(matrix[4],-0.5);near(matrix[5],0);near(a.behaviors.drift.vx,0);near((-a.behaviors.drift.vz),1);
});
test('affine ellipse and sheared rectangle separate without polygon bounds',()=>{
  const parent=new Node('Parent');parent.transform.scale.x=2;parent.transform.scale.z=0.7;
  const a=physics(canonicalShape());a.transform.rotation.y=0.6;parent.addChild(a);
  const b=canonicalShape('rect',1.5,0);b.transform.rotation.y=0.4;
  const root=world(parent,b);collectTouches(root,0.1);
  const ga=collisionShape(a,composeWorldTransform(composeWorldTransform(identity,parent.transform),a.transform));
  const hit=contactTranslation(ga,geometry(b));assert.ok(!hit||hit.depth<1e-8);
  assert.ok(Number.isFinite(a.transform.position.x));
});
test('no physics keeps legacy scene data and snapshots bit-identical',()=>{
  const a=canonicalDrift(canonicalShape(),2,3),b=canonicalShape('rect',1,0),root=world(a,b);
  const before=JSON.stringify(serializeScene(root));
  const expected=collectTouches(root),actual=collectTouches(root,0.5);
  assert.deepEqual(actual,expected);assert.equal(JSON.stringify(serializeScene(root)),before);
});
test('old project import adds no physics and survives an unchanged round trip',()=>{
  const root=world(canonicalShape(),canonicalShape('rect',1,0)),old=serializeScene(root);
  const restored=deserializeScene(old,name=>new Node(name));collectTouches(restored,0.1);
  assert.deepEqual(serializeScene(restored),old);
});
test('scripted glide remains active and lands after honest separation',()=>{
  const a=physics(canonicalShape()),wall=canonicalShape('rect',2,0),root=world(a,wall);
  assert.equal(startMove(a,{kind:'moveBy',dx:4,dz:0,seconds:1,easing:'linear'}),true);
  update(root,0.25);collectTouches(root,0.25);near(a.transform.position.x,0);
  // Separation does not rewrite the captured glide endpoint or its progress.
  update(root,0.75);near(a.transform.position.x,4);assert.equal(a.behaviors.drift,undefined);
});
test('ordinary-speed drifting solids repeatedly separate inside two walls',()=>{
  const a=canonicalDrift(physics(canonicalShape('circle',-2,0),{bounce:1}),3,0);
  const b=canonicalDrift(physics(canonicalShape('circle',2,0),{bounce:1}),-3,0);
  const left=canonicalShape('rect',-10,0),right=canonicalShape('rect',10,0);left.shape.h=right.shape.h=100;
  const root=world(left,a,b,right);let flips=0,previous=a.behaviors.drift.vx;
  for(let i=0;i<1600;i++) {
    step(root,1/120);const ax=a.transform.position.x,bx=b.transform.position.x;
    assert.ok(bx-ax>=2-1e-8);assert.ok(ax>=-8-1e-8 && bx<=8+1e-8);
    if(a.behaviors.drift.vx!==previous) flips++;
    previous=a.behaviors.drift.vx;
  }
  assert.ok(flips>=4);
});
test('zero delta and invalid deltas freeze response',()=>{
  const a=canonicalDrift(physics(canonicalShape(),{bounce:1,friction:1}),2,3),b=canonicalShape('rect',1,0),root=world(a,b);
  const before=JSON.stringify(serializeScene(root));
  for(const dt of [0,-1,NaN,Infinity]) collectTouches(root,dt);
  assert.equal(JSON.stringify(serializeScene(root)),before);
});
test('real pause loop holds response and discards paused wall time',()=>{
  let next;const a=physics(canonicalShape()),b=canonicalShape('rect',1,0),root=world(a,b);
  const loop=createLoop({update:dt=>collectTouches(root,dt),draw(){},requestFrame:fn=>{next=fn;return 1;},cancelFrame(){}});
  loop.start();next(0);loop.pause();next(1000);near(a.transform.position.x,0);
  loop.resume();next(2000);near(a.transform.position.x,0);next(2010);near(a.transform.position.x,-1);loop.stop();
});
test('destroyed solid is detached and cannot resolve again',()=>{
  const a=physics(canonicalShape()),b=canonicalShape('rect',1,0),root=world(a,b);
  assert.equal(executeNodeAction(root,a,{kind:'destroy'}),1);
  const before=JSON.stringify(a.transform);assert.equal(collectTouches(root,0.1).length,0);
  assert.equal(JSON.stringify(a.transform),before);near(b.transform.position.x,1);
});
test('spawn copies solid child data and resolves on its next collision pass',()=>{
  const template=physics(canonicalShape()),parent=new Node('Nest'),anchor=new Node('Anchor');
  const wall=canonicalShape('rect',1,0),root=world(parent,anchor,wall);
  anchor.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(snapshotNode(template),{parent:{kind:'name',value:'Nest'}})}];
  runRules(root,[],true,undefined,0.1);
  assert.equal(parent.children.length,1);const born=parent.children[0];
  assert.deepEqual(born.behaviors.physics,template.behaviors.physics);
  assert.notEqual(born.behaviors.physics,template.behaviors.physics);
  collectTouches(root,0.1);near(born.transform.position.x,-1);
});
test('visual authoring API and code data round trip preserve all physics options',()=>{
  const state=createEditorState(),n=state.addNode('circle');
  assert.equal(state.attachBehavior(n,{kind:'physics'}),true);
  assert.deepEqual(n.behaviors.physics,copyBehavior({kind:'physics'}));
  assert.equal(state.attachBehavior(n,{kind:'physics',mass:7,bounce:0.6,friction:0.2}),true);
  const saved=serializeScene(state.root);assert.ok(validateProject(saved));
  const restored=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(restored.children[0].behaviors,n.behaviors);
  assert.equal(state.attachBehavior(n,{kind:'physics',mass:0}),false);
  assert.equal(n.behaviors.physics.mass,7);
  assert.equal(state.detachBehavior(n,'physics'),true);
});
test('separation and contact friction compose across frame partitions',()=>{
  function sample(parts) {
    const a=canonicalDrift(physics(canonicalShape('circle',0.5,0),{friction:0.7}),0,4),b=canonicalShape('rect',2,0);b.shape.h=100;
    const root=world(a,b);for(const dt of parts) collectTouches(root,dt);
    return [a.transform.position.x,a.behaviors.drift.vx,(-a.behaviors.drift.vz)];
  }
  const one=sample([1]),many=sample(Array(60).fill(1/60));one.forEach((v,i)=>near(v,many[i]));
});

/** Pending angular, traction and servo fixtures retain their named conversion boundary. */
function shape(kind='circle',x=0,y=0) {
  const node = new Node(kind);
  node.shape = kind === 'circle' ? {kind,r:1,color:'#ffffff'} : {kind,w:2,h:2,color:'#ffffff'};
  Object.assign(node.transform.position,{x,y});
  return node;
}
function drift(node,vx,vy) { node.behaviors ??= {}; node.behaviors.drift={kind:'drift',vx,vy}; return node; }

/**
 * Angular contracts: origin moments, actual linear impulse torque and opt-in
 * compatibility. Hand-derived expectations do not call the solver for answers.
 * These tests execute in the same CI glob as the historical physics tests.
 */
function angularBox(name,x=0,y=0,w=10,h=10,options={}) {
  const n=physics(canonicalShape('rect',x,y),{angularResponse:true,...options});
  n.name=name;n.id=name;n.shape={kind:'rect',w,h,color:'#ffffff'};return n;
}
const spin=n=>n.behaviors?.physics?.spin ?? 0;
function strike(axis,side,offset,options={}) {
  const a=angularBox('a',0,0,10,10,options);
  const b=canonicalShape('rect',axis==='x'?side*5.5:offset,axis==='y'?side*5.5:offset);
  const w=world(a,b);collectTouches(w,1);return {a,b,w};
}
for(const axis of ['x','y'])for(const side of [-1,1])for(const offset of [-3,3]) {
  test('angular off-center sign '+axis+' '+side+' '+offset,()=>{
    const {a,b}=strike(axis,side,offset);
    const sign=axis==='x'?Math.sign(offset*side):-Math.sign(offset*side);
    assert.equal(Math.sign(spin(a)),sign);near(b.transform.rotation.y,0);
  });
}
for(const axis of ['x','y'])for(const side of [-1,1])test('centered strike no spin '+axis+side,()=>{
  const {a}=strike(axis,side,0);near(spin(a),0);
});
test('box circle and compound origin inertia use documented mass basis',()=>{
  const a=angularBox('a',0,0,4,6,{mass:3});near(momentOfInertia(a),13);
  a.shape={kind:'circle',r:2};near(momentOfInertia(a),6);
  a.collisionParts=[{x:5,y:0,w:2,h:4,mass:2},{x:0,y:3,w:4,h:2}];
  near(momentOfInertia(a),6+2*((4+16)/12+25)+3*((16+4)/12+9));
  a.transform.scale.x=2;a.transform.scale.z=3;
  near(momentOfInertia(a),3*4*(4+9)/4+2*((16+144)/12+100)+3*((64+36)/12+81));
});
test('greater inertia spins less for identical correction impulse',()=>{
  const light=strike('x',1,3),heavy=strike('x',1,3);
  const a=angularBox('a');a.collisionParts=[{x:100,y:100,w:1,h:1,mass:1000},{x:0,y:0,w:10,h:10,mass:1}];
  const wall=canonicalShape('rect',5.5,3);collectTouches(world(a,wall),1);
  assert.ok(Math.abs(spin(a))<Math.abs(spin(light.a)));near(spin(light.a),spin(heavy.a));
});
test('spin integrates radians after linear Drift before glides',()=>{
  const a=canonicalDrift(angularBox('a',0,0,2,2,{spin:2}),3,4),w=world(a);
  for(let i=0;i<120;i++)update(w,1/120);
  near(a.transform.rotation.y,2);near(a.transform.position.x,3);near((-a.transform.position.z),4);
  startMove(a,{kind:'rotateTo',degrees:90,seconds:1,easing:'linear'});
  update(w,0.5);near(a.transform.rotation.y,(2+Math.PI/2)/2);
});
for(const value of [NaN,Infinity,-Infinity,'1',null])test('reject invalid spin '+String(value),()=>{
  assert.equal(copyBehavior({kind:'physics',spin:value}),null);
});
for(const value of [0,1,'true',null])test('reject invalid angular flag '+String(value),()=>{
  assert.equal(copyBehavior({kind:'physics',angularResponse:value}),null);
});
test('absent fields preserve exact default record and dormant spin does not integrate',()=>{
  assert.deepEqual(copyBehavior({kind:'physics'}),{kind:'physics',mass:1,bounce:0,friction:0});
  const a=physics(canonicalShape(),{spin:2}),w=world(a);update(w,1);near(a.transform.rotation.y,0);near(spin(a),2);
});
for(const mode of ['hit','sweep','correction'])test('angular absent retains exact legacy '+mode,()=>{
  const samples=[];
  for(const angular of [undefined,false]) {
    const a=canonicalDrift(physics(canonicalShape('rect'),{bounce:0.7,friction:0.4,...(angular!==undefined&&{angularResponse:angular})}),mode==='sweep'?100:2,3);
    const b=canonicalShape('rect',mode==='correction'?1:5,0),w=world(a,b);b.shape.h=100;
    const out=[];
    for(let i=0;i<5;i++){step(w,0.1);out.push([structuredClone(a.transform),{...a.behaviors.drift},spin(a)]);}
    samples.push(out);
  }
  assert.deepEqual(samples[0],samples[1]);
});
test('normal stop and restitution impulse add their own offset torque',()=>{
  function sample(bounce){const a=canonicalDrift(angularBox('a',0,0,10,10,{bounce}),2,0),b=canonicalShape('rect',6,3);collectTouches(world(a,b),1);return spin(a);}
  const inertia=100/6;near(sample(0),6/inertia);near(sample(1),12/inertia);
});
test('tangent friction impulse torques even with no incoming normal',()=>{
  const a=canonicalDrift(angularBox('a',0,0,10,10,{friction:1}),0,2),b=canonicalShape('rect',6,0);
  collectTouches(world(a,b),1);near(spin(a),5*2*(Math.exp(-1)-1)/(100/6));
});
test('two angular bodies receive own correction shares and inertia',()=>{
  const a=angularBox('a',0,0,10,10),b=angularBox('b',5.5,3,2,2,{mass:3}),w=world(a,b);
  collectTouches(w,1);near(spin(a),3*0.5*0.75/(100/6));
  // The small body is struck through its centered face, not a fake center-to-center arm.
  near(spin(b),0);near(a.transform.position.x,-0.375);near(b.transform.position.x,5.625);
});
test('both offset angular partners receive nonzero own torque',()=>{
  const a=angularBox('a'),b=angularBox('b',5.5,3,2,2);
  b.collisionParts=[{x:0,y:2,w:2,h:2,mass:2}];
  collectTouches(world(a,b),1);assert.notEqual(spin(a),0);assert.notEqual(spin(b),0);
});
test('per-contact clamp bounds summed impulses',()=>{
  const {a}=strike('x',1,3);a.transform.position.x=0;
  a.behaviors.drift={kind:'drift',vx:1e9,vy:0,vz:-1e9};a.behaviors.physics.bounce=1;a.behaviors.physics.friction=1;
  a.behaviors.physics.spin=0;collectTouches(world(a,canonicalShape('rect',5.5,3)),1);
  assert.ok(Math.abs(spin(a))<=MAX_CONTACT_SPIN_CHANGE);near(Math.abs(spin(a)),MAX_CONTACT_SPIN_CHANGE);
});
test('zero inertia contact warns once and remains finite',()=>{
  const a=angularBox('point',0,0,0,0),b=canonicalShape('rect'),w=world(a,b),warnings=[];
  const original=console.warn;console.warn=(...x)=>warnings.push(x.join(' '));
  try{collectTouches(w,1);collectTouches(w,1);}finally{console.warn=original;}
  near(spin(a),0);assert.equal(warnings.length,1);assert.match(warnings[0],/inertia/);
});
test('gravity acts at origin and adds no spin',()=>{
  const a=angularBox('a'),w=world(a);a.collisionParts=[{x:50,y:20,w:2,h:2,mass:100}];w.gravity={x:3,y:0,z:-4};
  for(let i=0;i<20;i++)step(w,0.1);near(spin(a),0);near(a.transform.rotation.y,0);
});
test('codec snapshots captured templates and spawned instances preserve detached angular data',()=>{
  const s=createEditorState(),a=s.addNode('rect');a.id='source';
  assert.equal(s.attachBehavior(a,{kind:'physics',angularResponse:true,spin:-2}),true);
  const snapshot=snapshotNode(a);assert.equal(snapshot.behaviors[0].spin,-2);
  const anchor=s.addNode('circle');anchor.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(snapshot)}];
  const saved=serializeScene(s.root);/* The coordinated public boundary publishes canonical 18. */ assert.equal(saved.schemaVersion, 18);assert.ok(validateProject(saved));
  const restored=deserializeScene(saved,name=>new Node(name));assert.deepEqual(serializeScene(restored),saved);
  runRules(restored,[],true,undefined,0.1);const born=restored.children.at(-1);
  assert.equal(spin(born),-2);assert.equal(born.behaviors.physics.angularResponse,true);
  born.behaviors.physics.spin=5;assert.equal(spin(a),-2);assert.equal(snapshot.behaviors[0].spin,-2);
  const invalid=structuredClone(saved);invalid.world.children[0].behaviors[0].spin=Infinity;assert.throws(()=>validateProject(invalid));
});
for(const kind of ['RIGID','SPRING','SLIDER'])test('angular bodies retain translation-only '+kind+' joint semantics',()=>{
  const a=angularBox('a',20,20,2,2,{traction:true}),w=world(a);
  addJoint(w,{name:'Link',kind,...(kind==='SLIDER'&&{mode:'RIGID',axis:{x:1,y:0,z:0}}),a:{x:0,y:0,z:0},b:{nodeId:'a',x:2,y:0,z:-3},distance:10});
  for(let i=0;i<10;i++)step(w,1/60);near(spin(a),0);near(a.transform.rotation.y,0);
});
test('angular sensor detects but never torques either partner',()=>{
  const {a,b}=strike('x',1,3,{sensor:true});near(spin(a),0);near(a.transform.position.x,0);near(b.transform.position.x,5.5);
});
test('spin advances composed sensor and one-way geometry',()=>{
  const parent=new Node('Parent'),a=angularBox('a',0,0,10,2,{spin:Math.PI/2,oneWay:true,sensor:true});parent.addChild(a);
  parent.transform.rotation.y=Math.PI/4;const w=world(parent);update(w,1);
  const matrix=composeWorldTransform(composeWorldTransform(identity,parent.transform),a.transform),s=collisionShape(a,matrix);
  near(s.oneWay[0],Math.SQRT1_2);near(s.oneWay[1],Math.SQRT1_2);assert.equal(s.sensor,true);near(a.transform.rotation.y,Math.PI/2);
});
test('angular queue cap destroy retirement and spawn capacity remain protected',()=>{
  const a=angularBox('a',0,0,10,10,{traction:true}),w=world(a);setQueueDepthLimit(a,1);
  const action={kind:'rotateBy',degrees:90,seconds:1,easing:'linear'};
  startMove(a,action);assert.equal(startMove(a,{...action,queued:true}),true);assert.equal(startMove(a,{...action,queued:true}),false);
  assert.equal(executeNodeAction(w,a,{kind:'destroy'}),1);assert.equal(startMove(a,action),false);assert.equal(readQueueState(a).channels.rotation.running,null);
});
test('angular replay is byte deterministic for a fixed timestep history',()=>{
  function replay(){const a=canonicalDrift(angularBox('a',0,0,10,10,{bounce:0.5,friction:0.3}),10,1),b=canonicalShape('rect',12,3),w=world(a,b),out=[];
    for(let i=0;i<180;i++){step(w,[0.01,0.02,0.015][i%3]);out.push(JSON.stringify(serializeScene(w)));}return out;}
  assert.deepEqual(replay(),replay());
});


/**
 * Rolling contracts use the real fixed-step collision path. A unit circle on a
 * wide static floor has origin arm (0,1), so no slip is vx = spin in screen
 * coordinates. Assertions compare measurable state, never a second solver.
 */
function rollingFixture(options={}) {
  const wheel=physics(canonicalShape(),{angularResponse:true,traction:true,friction:1,...options});
  wheel.id='rolling-wheel';
  const floor=canonicalShape('rect',0,2);floor.shape.w=100000;
  return {wheel,floor,root:world(wheel,floor)};
}
for(const value of [0,1,'true',null,NaN])test('traction rejects nonboolean '+String(value),()=>{
  assert.equal(copyBehavior({kind:'physics',traction:value}),null);
});
for(const sign of [-1,1])test('traction spin drives linear rolling with no overshoot '+sign,()=>{
  const {wheel,root}=rollingFixture({spin:sign*3});
  const slips=[];
  for(let i=0;i<1200;i++){
    step(root,1/60);const vx=wheel.behaviors.drift?.vx ?? 0;
    slips.push(sign*(wheel.behaviors.physics.spin-vx));
  }
  assert.ok(wheel.transform.position.x*sign>10);
  assert.ok(wheel.behaviors.drift.vx*sign>0.9);
  near(wheel.behaviors.drift.vx,wheel.behaviors.physics.spin,1e-6);
  assert.ok(slips.every((v,i)=>v>=-1e-8 && (!i||v<=slips[i-1]+1e-8)));
});
for(const sign of [-1,1])test('shoved traction wheel gains matching spin '+sign,()=>{
  const {wheel,root}=rollingFixture();canonicalDrift(wheel,sign*3,0);
  for(let i=0;i<1200;i++)step(root,1/60);
  near(wheel.behaviors.drift.vx,sign*2,1e-6);
  near(wheel.behaviors.physics.spin,sign*2,1e-6);
});
test('traction low friction budget retains slip and zero friction does nothing',()=>{
  for(const friction of [0,0.01]){
    const {wheel,root}=rollingFixture({spin:3,friction});step(root,1);
    const vx=wheel.behaviors.drift?.vx ?? 0;
    near(vx,1-Math.exp(-friction));
    near(wheel.behaviors.physics.spin,3-2*vx);
    assert.ok(wheel.behaviors.physics.spin-vx>2.9);
  }
});
test('nonphysics and angular-off floors absorb the full rolling reaction',()=>{
  const samples=[];
  for(const asPhysics of [false,true]){
    const {wheel,floor,root}=rollingFixture({spin:3});
    if(asPhysics)physics(floor,{mass:100,friction:0});
    collectTouches(root,1);samples.push([wheel.behaviors.drift.vx,wheel.behaviors.physics.spin]);
    assert.equal(floor.behaviors?.drift,undefined);near(floor.transform.position.x,0);
  }
  assert.deepEqual(samples[0],samples[1]);near(samples[0][0],1-Math.exp(-1));
});
for(const angularResponse of [false,true])test('traction false and absent keep exact old response '+angularResponse,()=>{
  const runs=[];
  for(const traction of [undefined,false]){
    const {wheel,root}=rollingFixture({angularResponse,spin:3,friction:0.7,...(traction===undefined?{}:{traction})});
    if(traction===undefined)delete wheel.behaviors.physics.traction;
    canonicalDrift(wheel,2,0);const states=[];
    for(let i=0;i<90;i++){step(root,1/60);states.push([wheel.transform.position.x,(-wheel.transform.position.z),wheel.transform.rotation.y,{...wheel.behaviors}]);}
    // Compare numerical response separately from the intentionally present flag.
    runs.push(states.map(s=>[...s.slice(0,3),s[3].drift.vx,s[3].physics.spin]));
  }
  assert.deepEqual(...runs);
});
test('traction flag alone does not activate angular-off wheel',()=>{
  const {wheel,root}=rollingFixture({angularResponse:false,spin:3});step(root,1);
  assert.equal(wheel.behaviors.drift,undefined);near(wheel.behaviors.physics.spin,3);
});
for(const sensor of [true,false])test('traction bypasses sensors and upward one-way passes '+sensor,()=>{
  const {wheel,floor,root}=rollingFixture({spin:3});
  if(sensor)physics(floor,{sensor:true});
  else {physics(floor,{oneWay:true});wheel.transform.position.z=-3;canonicalDrift(wheel,0,-1);}
  step(root,0.1);near(wheel.behaviors.drift?.vx ?? 0,0);near(wheel.behaviors.physics.spin,3);
});
test('traction chosen part mass composes with origin inertia',()=>{
  const values=[];
  for(const mass of [1,8]){
    const {wheel,root}=rollingFixture({spin:3});
    wheel.collisionParts=[{x:0,y:0,w:1,h:2,mass}];
    collectTouches(root,1);values.push(wheel.behaviors.drift.vx);
    const inertia=momentOfInertia(wheel);
    near(wheel.behaviors.drift.vx,3*(1-Math.exp(-1))/(1+1/inertia));
  }
  assert.ok(values[1]>values[0]);
});
for(const sign of [-1,1])test('hinge speed motor drives translating traction wheel '+sign,()=>{
  const {wheel,root}=rollingFixture();
  const axle=physics(canonicalShape('circle'),{gravityScale:0,sensor:true});axle.id='axle';axle.shape.r=0.1;root.addChild(axle);
  addJoint(root,{name:'Drive',kind:'HINGE',a:{nodeId:axle.id},b:{nodeId:wheel.id},motorEnabled:true,motorSpeed:sign*90});
  for(let i=0;i<3600;i++)step(root,1/60);
  assert.ok(wheel.transform.position.x*sign>20);
  assert.ok(wheel.behaviors.drift.vx*sign>1.5);
  near(wheel.behaviors.drift.vx,wheel.behaviors.physics.spin,1e-4);
});
test('traction codec snapshot template and spawned flag are detached',()=>{
  const s=createEditorState(),wheel=s.addNode('circle');wheel.id='traction-source';
  s.attachBehavior(wheel,{kind:'physics',angularResponse:true,traction:true,spin:3,friction:1});
  const snapshot=snapshotNode(wheel);assert.equal(snapshot.behaviors[0].traction,true);
  const anchor=s.addNode('circle');anchor.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(snapshot)}];
  const saved=serializeScene(s.root),restored=deserializeScene(saved,n=>new Node(n));
  assert.deepEqual(serializeScene(restored),saved);runRules(restored,[],true,undefined,0.1);
  const born=restored.children.at(-1);assert.equal(born.behaviors.physics.traction,true);
  born.behaviors.physics.traction=false;assert.equal(snapshot.behaviors[0].traction,true);
  const invalid=structuredClone(saved);invalid.world.children[0].behaviors[0].traction=1;
  assert.throws(()=>validateProject(invalid));
});
test('traction replay is deterministic across serialization boundary',()=>{
  const {root}=rollingFixture({spin:3});const saved=serializeScene(root);
  const replay=()=>{const w=deserializeScene(saved,n=>new Node(n)),states=[];
    for(let i=0;i<240;i++){step(w,[0.01,0.02,0.015][i%3]);states.push(serializeScene(w));}return states;};
  assert.deepEqual(replay(),replay());
});

/** Pair permissions gate rolling before an impulse or a Drift can be created. */
test('traction obeys mutual body and part collision layer gates',()=>{
  for(const part of [false,true]){
    const {wheel,floor,root}=rollingFixture({spin:3});root.collisionLayers=['Default','Ghost'];
    if(part)wheel.collisionParts=[{x:0,y:0,w:1,h:2,layer:'Ghost'}];
    else wheel.collisionLayer='Ghost';
    floor.collidesWithLayers=['Default'];collectTouches(root,1);
    assert.equal(wheel.behaviors.drift,undefined);near(wheel.behaviors.physics.spin,3);
    floor.collidesWithLayers=['Ghost'];collectTouches(root,1);assert.ok(wheel.behaviors.drift.vx>0);
  }
});
test('moving nonphysics platform contributes measured relative surface velocity',()=>{
  const {wheel,floor,root}=rollingFixture();canonicalDrift(floor,2,0);
  for(let i=0;i<1200;i++)step(root,1/60);
  near(wheel.behaviors.drift.vx-wheel.behaviors.physics.spin,2,1e-6);
  near(floor.behaviors.drift.vx,2);assert.ok(wheel.transform.position.x>1);
});
test('two angular endpoints share equal opposite rolling momentum',()=>{
  const a=physics(canonicalShape(),{angularResponse:true,traction:true,spin:3,friction:1});
  const b=physics(canonicalShape('circle',0,2),{angularResponse:true});
  collectTouches(world(a,b),1);
  near(a.behaviors.drift.vx+b.behaviors.drift.vx,0);
  near(a.behaviors.drift.vx,0.5*(1-Math.exp(-1)));
  near(a.behaviors.drift.vx-b.behaviors.drift.vx-a.behaviors.physics.spin-b.behaviors.physics.spin,-3*Math.exp(-1));
});
test('rolling clamp is no-slip budget not the impact spin clamp',()=>{
  const {wheel,root}=rollingFixture({spin:1000});collectTouches(root,1);
  assert.ok(1000-wheel.behaviors.physics.spin>MAX_CONTACT_SPIN_CHANGE);
  near(wheel.behaviors.physics.spin-wheel.behaviors.drift.vx,1000*Math.exp(-1));
});
test('collision remains final over an impossible traction hinge projection',()=>{
  const {wheel,root}=rollingFixture({spin:3});
  addJoint(root,{name:'Pin',kind:'HINGE',a:{x:0,y:0,z:-0.5},b:{nodeId:wheel.id}});
  for(let i=0;i<30;i++){step(root,1/60);assert.ok((-wheel.transform.position.z)<=1e-8);}
});
test('hinge locked limits outrank outward motor drive with traction enabled',()=>{
  const {wheel,root}=rollingFixture();
  addJoint(root,{name:'Locked',kind:'HINGE',a:{x:0,y:0},b:{nodeId:wheel.id},minAngle:0,maxAngle:0,motorEnabled:true,motorSpeed:90});
  for(let i=0;i<120;i++)step(root,1/60);
  near(wheel.transform.rotation.y,0);near(wheel.behaviors.physics.spin ?? 0,0);near(wheel.transform.position.x,0);
});


/** Rules consume the post-contact world and do not integrate a second solve. */
test('motor rule follows rolling response and takes effect next movement',()=>{
  const {wheel,root}=rollingFixture({spin:3});
  const axle=physics(canonicalShape(),{sensor:true});axle.id='rule-axle';root.addChild(axle);
  addJoint(root,{name:'Rule drive',kind:'HINGE',a:{nodeId:axle.id},b:{nodeId:wheel.id}});
  wheel.rules=[{id:'reverse',when:{kind:'worldStart'},then:jointMotorSpeedAction(-90,{on:true})}];
  const pairs=step(root,1/60);
  const spinAfter=wheel.behaviors.physics.spin,velocityAfter=wheel.behaviors.drift.vx;
  assert.ok(velocityAfter>0);assert.ok(spinAfter<3);
  runRules(root,pairs,true,undefined,1/60);
  near(wheel.behaviors.physics.spin,spinAfter);near(wheel.behaviors.drift.vx,velocityAfter);
  near(root.joints[0].motorSpeed,-Math.PI/2);assert.equal(root.joints[0].motorEnabled,true);
  update(root,1/60);assert.ok(wheel.behaviors.physics.spin<spinAfter);
});
test('traction templates retain atomic subtree birth caps and queue admission',()=>{
  const template=physics(canonicalShape(),{angularResponse:true,traction:true,spin:3,friction:1});
  template.queueDepthLimit=0;const child=canonicalShape();child.queueDepthLimit=1;template.addChild(child);
  const owner=new Node('Launcher'),root=world(owner);
  owner.rules=[{id:'birth',when:{kind:'key',code:'KeyS',mode:'tapped'},then:spawnAction(snapshotNode(template))}];
  for(let i=0;i<SPAWN_CAP/2+2;i++)runRules(root,[],i===0,{taps:['KeyS']});
  assert.equal(root.children.length,1+SPAWN_CAP/2);
  const born=root.children.at(-1);assert.equal(born.id,'spawn-'+(SPAWN_CAP-1));
  assert.equal(born.children[0].id,'spawn-'+SPAWN_CAP);assert.equal(born.behaviors.physics.traction,true);
  const action={kind:'moveBy',dx:1,dz:0,seconds:1,easing:'linear'};
  assert.equal(startMove(born,action),true);assert.equal(startMove(born,{...action,queued:true}),false);
  assert.equal(executeNodeAction(root,born,{kind:'destroy'}),1);assert.equal(startMove(born,action),false);
});

/**
 * Position servo contracts run through the real movement, collision, project
 * and editor APIs in the normal headless CI glob. Fixed steps make replay exact.
 * The measured speed and vector acceleration assertions bound the actual profile,
 * not merely its final point. External pushes are intentionally not speed-clipped.
 */
const servoData = (target={x:120,y:0}, extra={}) => ({enabled:true,target:{x:target.x,y:0,z:-target.y},speed:120,strength:360,...extra});
function servoFixture(options={}) {
  const n=physics(canonicalShape(),{positionServo:servoData(),...options});n.id='servo-body';
  const root=world(n);return {n,root};
}
function servoRun(root,count=600,dt=1/60) {for(let i=0;i<count;i++)update(root,dt);}
for(const target of [{x:120,y:0},{x:-120,y:0},{x:72,y:96},{x:0.001,y:0}]) {
  test('servo bounded no-overshoot landing '+JSON.stringify(target),()=>{
    const {n,root}=servoFixture({positionServo:servoData(target)}), dt=1/60;
    let vx=0,vy=0,prior=Math.hypot(target.x,target.y),peak=0,accel=0;
    for(let i=0;i<900;i++) {
      update(root,dt);const v=n.behaviors.drift,p=n.transform.position;
      const speed=Math.hypot(v.vx,(-v.vz)),a=Math.hypot(v.vx-vx,(-v.vz)-vy)/dt;
      assert.ok(speed<=120+1e-9);assert.ok(a<=360+1e-8);
      const gap=Math.hypot(target.x-p.x,target.y-(-p.z));
      assert.ok(gap<=prior+1e-10);assert.ok(p.x*target.x+(-p.z)*target.y<=target.x**2+target.y**2+1e-8);
      peak=Math.max(peak,speed);accel=Math.max(accel,a);prior=gap;vx=v.vx;vy=(-v.vz);
    }
    near(n.transform.position.x,target.x);near((-n.transform.position.z),target.y);
    near(vx,0);near(vy,0);assert.ok(peak>0);
    if(Math.hypot(target.x,target.y)>100){near(peak,120);near(accel,360);}
  });
}
test('servo pushed through rules returns after release and excessive impulse yields',()=>{
  const {n,root}=servoFixture();servoRun(root);
  n.rules=[{id:'push-once',when:{kind:'worldStart'},then:{kind:'push',vx:600,vy:0}}];
  runRules(root,[],true);
  const old=n.transform.position.x;update(root,1/60);
  assert.ok(n.transform.position.x>old);near(n.behaviors.drift.vx,594);
  servoRun(root,1800);near(n.transform.position.x,120);near(n.behaviors.drift.vx,0);
});
test('servo external acceleration beyond strength yields then recovers',()=>{
  const {n,root}=servoFixture();servoRun(root);
  for(let i=0;i<60;i++){n.behaviors.drift.vx+=12;update(root,1/60);}
  assert.ok(n.transform.position.x>120);assert.ok(n.behaviors.drift.vx>=360-1e-8);
  servoRun(root,1800);near(n.transform.position.x,120);
});
test('servo cancels affordable gravity with zero equilibrium offset',()=>{
  const {n,root}=servoFixture();root.gravity={x:0,y:0,z:-90};servoRun(root,1800);
  near(n.transform.position.x,120);near((-n.transform.position.z),0);near((-n.behaviors.drift.vz),0);
});
test('servo has no torque under angular response',()=>{
  const {n,root}=servoFixture({angularResponse:true,spin:0.75});servoRun(root,120);
  near(n.behaviors.physics.spin,0.75);near(n.transform.rotation.y,1.5);
});
test('servo and hinge coexist with constraint authority',()=>{
  const {n,root}=servoFixture({angularResponse:true,spin:1});
  addJoint(root,{name:'Pinned',kind:'HINGE',a:{x:0,y:0},b:{nodeId:n.id}});
  servoRun(root,240);assert.ok(Math.abs(n.transform.position.x)<0.001);near(n.behaviors.physics.spin,1);
});
test('collision wall retains final authority over servo and hinge',()=>{
  const {n,root}=servoFixture();const wall=canonicalShape('rect',40,0);wall.shape.h=100;root.addChild(wall);
  for(let i=0;i<900;i++){step(root,1/60);assert.ok(n.transform.position.x<=38+1e-7);}
  assert.ok(n.transform.position.x>37.9);
});
test('servo on singular parent warns once and is a no-op',()=>{
  const {n,root}=servoFixture();root.transform.scale.x=0;
  const warn=console.warn,messages=[];console.warn=x=>messages.push(x);
  try{servoRun(root,10);}finally{console.warn=warn;}
  assert.deepEqual(messages,['Position servo: immovable node is a no-op.']);
  near(n.transform.position.x,0);assert.equal(n.behaviors.drift,undefined);
});
for(const bad of [{target:{x:NaN,y:0}},{target:{x:0,y:Infinity}},{speed:Infinity},{speed:0},{strength:NaN},{strength:-1},{enabled:1}]) {
  test('servo validation rejects '+JSON.stringify(bad),()=>{
    assert.equal(copyBehavior({kind:'physics',positionServo:servoData(undefined,bad)}),null);
    const s=createEditorState(),n=s.addNode('circle');
    assert.equal(s.attachBehavior(n,{kind:'physics',positionServo:servoData(undefined,bad)}),false);
  });
}
test('servo absent and disabled have identical legacy movement and no hidden velocity',()=>{
  const a=servoFixture(),b=servoFixture({positionServo:servoData(undefined,{enabled:false})});
  delete a.n.behaviors.physics.positionServo;
  for(const f of [a,b]){canonicalDrift(f.n,12,-3);f.root.gravity={x:1,y:0,z:-2};}
  for(let i=0;i<120;i++){
    update(a.root,1/60);update(b.root,1/60);
    assert.deepEqual(a.n.transform,b.n.transform);assert.deepEqual(a.n.behaviors.drift,b.n.behaviors.drift);
  }
  assert.equal(Object.hasOwn(copyBehavior({kind:'physics'}),'positionServo'),false);
});
test('position glide wins its channel and drift resumes with servo next pass',()=>{
  const {n,root}=servoFixture();startMove(n,{kind:'moveTo',x:30,z:0,seconds:1,easing:'linear'});
  update(root,0.5);near(n.transform.position.x,15);assert.equal(n.behaviors.drift,undefined);
  update(root,0.5);near(n.transform.position.x,30);update(root,1/60);assert.ok(n.transform.position.x>30);
  servoRun(root);near(n.transform.position.x,120);
});
test('moving parent relocates child before world servo steers back',()=>{
  const {n,root}=servoFixture({positionServo:servoData({x:0,y:0})});canonicalDrift(root,60,0);
  update(root,1/60);near(root.transform.position.x,1);assert.ok(n.transform.position.x<0);
  assert.ok(root.transform.position.x+n.transform.position.x>0);
  root.behaviors.drift.vx=0;servoRun(root);near(root.transform.position.x+n.transform.position.x,0);
});
test('rotated scaled parent uses world velocity and acceleration caps',()=>{
  const {n,root}=servoFixture();root.transform.rotation.y=Math.PI/2;root.transform.scale.x=2;
  let prior=[0,0];
  for(let i=0;i<900;i++){
    update(root,1/60);const d=n.behaviors.drift,v=[-(-d.vz),2*d.vx];
    assert.ok(Math.hypot(...v)<=120+1e-8);assert.ok(Math.hypot(v[0]-prior[0],v[1]-prior[1])*60<=360+1e-7);prior=v;
  }
  near(-(-n.transform.position.z),120);near(2*n.transform.position.x,0);
});
test('servo editor code parity detached capture recipes and independent births',()=>{
  const s=createEditorState(),source=s.addNode('circle');source.id='servo-source';
  const data={kind:'physics',positionServo:servoData()};assert.equal(s.attachBehavior(source,data),true);
  data.positionServo.target.x=999;near(source.behaviors.physics.positionServo.target.x,120);
  const captured=snapshotNode(source),saved=serializeScene(s.root);
  source.behaviors.physics.positionServo.target.x=400;
  near(captured.behaviors[0].positionServo.target.x,120);
  const decoded=deserializeScene(saved,name=>new Node(name));
  near(decoded.children[0].behaviors.physics.positionServo.target.x,120);
  decoded.children[0].behaviors.physics.positionServo.target.x=500;
  near(saved.world.children[0].behaviors[0].positionServo.target.x,120);
  const owner=new Node('Owner'),root=world(owner);
  owner.rules=[{id:'birth',when:{kind:'key',code:'KeyS',mode:'tapped'},then:spawnAction(captured)}];
  runRules(root,[],true,{taps:['KeyS']});runRules(root,[],false,{taps:['KeyS']});
  const first=root.children[1],second=root.children[2];servoRun(root);
  near(first.transform.position.x,120);near(second.transform.position.x,120);
  first.behaviors.physics.positionServo.target.x=900;
  near(second.behaviors.physics.positionServo.target.x,120);near(captured.behaviors[0].positionServo.target.x,120);
  const invalid=structuredClone(saved);invalid.world.children[0].behaviors[0].positionServo.strength=Infinity;
  assert.throws(()=>validateProject(invalid));
});
test('servo exact deterministic replay across project serialization',()=>{
  const {root}=servoFixture(),saved=serializeScene(root);
  const copies=[0,1].map(()=>deserializeScene(saved,name=>new Node(name)));
  for(let i=0;i<900;i++){
    for(const tree of copies)update(tree,1/60);
    assert.deepEqual(serializeScene(copies[0]),serializeScene(copies[1]));
  }
});

test('disabling servo immediately releases its retained Drift',()=>{
  const {n,root}=servoFixture();update(root,1/60);
  const v=n.behaviors.drift.vx,p=n.transform.position.x;
  n.behaviors.physics.positionServo.enabled=false;update(root,1/60);
  near(n.behaviors.drift.vx,v);near(n.transform.position.x,p+v/60);
});
test('servo travels with captured internal joint recipes',()=>{
  const s=createEditorState(),source=s.addNode('circle');source.id='servo-recipe';
  const child=new Node('Child');child.id='servo-child';source.addChild(child);
  s.attachBehavior(source,{kind:'physics',positionServo:servoData()});
  s.addJoint({name:'Internal',kind:'RIGID',a:{nodeId:source.id},b:{nodeId:child.id},distance:0});
  const action=s.makeSpawnAction(source),owner=new Node('Owner'),root=world(owner);
  owner.rules=[{id:'birth',when:{kind:'worldStart'},then:action}];runRules(root,[],true);
  assert.equal(root.joints.length,1);assert.equal(root.children[1].behaviors.physics.positionServo.enabled,true);
  near(root.children[1].behaviors.physics.positionServo.target.x,120);
});


/**
 * Actual editor clocks vary their step. A landing must not reserve braking for
 * a future frame of the same duration. These deterministic schedules include
 * abrupt long-to-short changes and the measured browser-frame scale.
 */
for(const schedule of [[1/20,1/240],[0.0166,0.0167,0.0167,0.0083,0.0333],[1/1000,1/15,1/60]]) {
  test('servo variable-step rest approach never crosses the world mark '+schedule,()=>{
    const {n,root}=servoFixture({positionServo:servoData({x:700,y:300})});
    Object.assign(n.transform.position,{x:480,y:0,z:-300});
    let prior=480,vx=0,vy=0;
    for(let i=0;i<2400;i++){
      const dt=schedule[i%schedule.length];update(root,dt);
      const p=n.transform.position,v=n.behaviors.drift;
      assert.ok(p.x>=prior-1e-10);assert.ok(p.x<=700+1e-10);near((-p.z),300);
      assert.ok(Math.hypot(v.vx,(-v.vz))<=120+1e-8);
      assert.ok(Math.hypot(v.vx-vx,(-v.vz)-vy)<=360*dt+1e-8);
      prior=p.x;vx=v.vx;vy=(-v.vz);
    }
    near(n.transform.position.x,700);near(vx,0);near(vy,0);
  });
}

/** A linear rail motor may feed ordinary contact traction, never direct torque. */
for(const [name,deltas] of Object.entries({fixed:[1/60],varying:[1/120,1/30,1/50]}))test('slider motor coexists with admitted traction contact '+name,()=>{
  const {wheel,root}=rollingFixture();
  addJoint(root,{name:'Powered rail',kind:'SLIDER',a:{x:0,y:0},b:{nodeId:wheel.id},
    motorEnabled:true,motorSpeed:3,motorStrength:10});
  for(let i=0;i<1200;i++)step(root,deltas[i%deltas.length]);
  assert.ok(wheel.transform.position.x>10);assert.ok(wheel.behaviors.drift.vx>1);
  assert.ok(wheel.behaviors.physics.spin>1,'contact, not the motor, supplies wheel spin');
  near((-wheel.transform.position.z),0,1e-5);
  const saved=serializeScene(root),restored=deserializeScene(saved,name=>new Node(name));
  for(let i=0;i<90;i++){const dt=deltas[i%deltas.length];step(root,dt);step(restored,dt);}
  assert.deepEqual(serializeScene(restored),serializeScene(root));
});
