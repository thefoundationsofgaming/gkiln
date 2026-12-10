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
import { collectTouches, collisionShape, contactTranslation, isTouching } from '../src/systems/collision.js';
import { copyBehavior, update, startMove } from '../src/systems/movement.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, snapshotNode, validateProject } from '../editor/js/project.js';
import { executeNodeAction, runRules, spawnAction } from '../src/systems/rules.js';
import { createLoop } from '../src/loop.js';
const identity = [1,0,0,1,0,0];
const near = (a,b,e=1e-8) => assert.ok(Math.abs(a-b)<=e, a+' != '+b);
function shape(kind='circle',x=0,y=0) {
  const node = new Node(kind);
  node.shape = kind === 'circle' ? {kind,r:1,color:'#ffffff'} : {kind,w:2,h:2,color:'#ffffff'};
  Object.assign(node.transform.position,{x,y});
  return node;
}
function physics(node,options={}) {
  node.behaviors ??= {};
  node.behaviors.physics = copyBehavior({kind:'physics',...options});
  return node;
}
function drift(node,vx,vy) { node.behaviors ??= {}; node.behaviors.drift={kind:'drift',vx,vy}; return node; }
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
  const a=physics(shape(kind)),b=shape(kind,1,0),root=world(a,b);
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
    const a=physics(shape(kinds[0])),b=shape(kinds[1]);
    for(const n of [a,b]) { n.transform.rotation.z=angle; n.transform.scale.x=2; n.transform.scale.y=2; }
    b.transform.position.x=3*Math.cos(angle); b.transform.position.y=3*Math.sin(angle);
    collectTouches(world(a,b),1/60);
    near(a.transform.position.x,-Math.cos(angle)); near(a.transform.position.y,-Math.sin(angle));
    const hit=contactTranslation(geometry(a),geometry(b));
    assert.ok(!hit || hit.depth<1e-8);
  });
}
test('circle corner separation follows true corner normal',()=>{
  const a=physics(shape('circle',1.3,1.4)),b=shape('rect');
  collectTouches(world(a,b),1/60);
  near(a.transform.position.x,1.6); near(a.transform.position.y,1.8);
});
test('contained circle exits by the shortest face',()=>{
  const a=physics(shape('circle',0.5,0)),b=shape('rect'); b.shape.w=10;b.shape.h=4;
  collectTouches(world(a,b),1/60);
  near(Math.abs(a.transform.position.y),3); near(a.transform.position.x,0.5);
});
test('coincident circles use deterministic finite tie direction',()=>{
  const a=physics(shape()),b=shape(); collectTouches(world(a,b),0.1);
  near(Math.hypot(a.transform.position.x,a.transform.position.y),2);
});
test('inverse mass moves heavy by one quarter and light by three quarters',()=>{
  const a=physics(shape(),{mass:3}),b=physics(shape('circle',1,0));
  collectTouches(world(a,b),0.1); near(a.transform.position.x,-0.25);near(b.transform.position.x,1.75);
});
for(const restitution of [0,0.25,0.5,1]) test('wall normal reflection and tangent preservation '+restitution,()=>{
  const ball=drift(physics(shape('circle',0.5,0),{bounce:restitution}),2,3);
  const wall=shape('rect',2,0);wall.shape.h=100;
  const before=JSON.stringify(wall.transform);
  collectTouches(world(ball,wall),0.1);
  near(ball.transform.position.x,0);near(ball.behaviors.drift.vx,-2*restitution);near(ball.behaviors.drift.vy,3);
  assert.equal(JSON.stringify(wall.transform),before);
});
test('outgoing velocity does not reflect again at an inclusive contact',()=>{
  const ball=drift(physics(shape(),{bounce:1}),-2,3),wall=shape('rect',2,0);
  collectTouches(world(ball,wall),0.1);near(ball.behaviors.drift.vx,-2);
});
test('two solids use their own bounce, never momentum exchange',()=>{
  const a=drift(physics(shape(),{bounce:0.5}),2,3),b=drift(physics(shape('circle',1,0),{bounce:1}),-4,5);
  collectTouches(world(a,b),0.1);near(a.behaviors.drift.vx,-1);near(b.behaviors.drift.vx,4);
  near(a.behaviors.drift.vy,3);near(b.behaviors.drift.vy,5);
});
for(const friction of [0,0.25,1]) test('friction is exponential play-time damping '+friction,()=>{
  function sample(parts) {
    const a=drift(physics(shape(),{friction}),0,8),b=shape('rect',2,0);b.shape.h=100;
    const root=world(a,b);for(const dt of parts) collectTouches(root,dt);
    return a.behaviors.drift.vy;
  }
  near(sample([1]),8*Math.exp(-friction)); near(sample(Array(100).fill(0.01)),sample([1]));
});
test('friction never damps the normal or creates Drift',()=>{
  const a=physics(shape(),{friction:1}),b=shape('rect',2,0),root=world(a,b);
  collectTouches(root,1);assert.equal(a.behaviors.drift,undefined);
  drift(a,-3,4);collectTouches(root,1);near(a.behaviors.drift.vx,-3);near(a.behaviors.drift.vy,4/Math.E);
});
test('parent affine inverse preserves world separation and drift projection',()=>{
  const parent=new Node('Parent');parent.transform.rotation.z=Math.PI/2;parent.transform.scale.x=2;parent.transform.scale.y=2;
  const a=drift(physics(shape(),{bounce:1}),0,-1);parent.addChild(a);
  const wall=shape('rect',2.5,0);wall.shape.h=100;
  const root=world(parent,wall);collectTouches(root,0.1);
  const matrix=composeWorldTransform(composeWorldTransform(identity,parent.transform),a.transform);
  near(matrix[4],-0.5);near(matrix[5],0);near(a.behaviors.drift.vx,0);near(a.behaviors.drift.vy,1);
});
test('affine ellipse and sheared rectangle separate without polygon bounds',()=>{
  const parent=new Node('Parent');parent.transform.scale.x=2;parent.transform.scale.y=0.7;
  const a=physics(shape());a.transform.rotation.z=0.6;parent.addChild(a);
  const b=shape('rect',1.5,0);b.transform.rotation.z=0.4;
  const root=world(parent,b);collectTouches(root,0.1);
  const ga=collisionShape(a,composeWorldTransform(composeWorldTransform(identity,parent.transform),a.transform));
  const hit=contactTranslation(ga,geometry(b));assert.ok(!hit||hit.depth<1e-8);
  assert.ok(Number.isFinite(a.transform.position.x));
});
test('no physics keeps legacy scene data and snapshots bit-identical',()=>{
  const a=drift(shape(),2,3),b=shape('rect',1,0),root=world(a,b);
  const before=JSON.stringify(serializeScene(root));
  const expected=collectTouches(root),actual=collectTouches(root,0.5);
  assert.deepEqual(actual,expected);assert.equal(JSON.stringify(serializeScene(root)),before);
});
test('old project import adds no physics and survives an unchanged round trip',()=>{
  const root=world(shape(),shape('rect',1,0)),old=serializeScene(root);
  const restored=deserializeScene(old,name=>new Node(name));collectTouches(restored,0.1);
  assert.deepEqual(serializeScene(restored),old);
});
test('scripted glide remains active and lands after honest separation',()=>{
  const a=physics(shape()),wall=shape('rect',2,0),root=world(a,wall);
  assert.equal(startMove(a,{kind:'moveBy',dx:4,dy:0,seconds:1,easing:'linear'}),true);
  update(root,0.25);collectTouches(root,0.25);near(a.transform.position.x,0);
  // Separation does not rewrite the captured glide endpoint or its progress.
  update(root,0.75);near(a.transform.position.x,4);assert.equal(a.behaviors.drift,undefined);
});
test('ordinary-speed drifting solids repeatedly separate inside two walls',()=>{
  const a=drift(physics(shape('circle',-2,0),{bounce:1}),3,0);
  const b=drift(physics(shape('circle',2,0),{bounce:1}),-3,0);
  const left=shape('rect',-10,0),right=shape('rect',10,0);left.shape.h=right.shape.h=100;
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
  const a=drift(physics(shape(),{bounce:1,friction:1}),2,3),b=shape('rect',1,0),root=world(a,b);
  const before=JSON.stringify(serializeScene(root));
  for(const dt of [0,-1,NaN,Infinity]) collectTouches(root,dt);
  assert.equal(JSON.stringify(serializeScene(root)),before);
});
test('real pause loop holds response and discards paused wall time',()=>{
  let next;const a=physics(shape()),b=shape('rect',1,0),root=world(a,b);
  const loop=createLoop({update:dt=>collectTouches(root,dt),draw(){},requestFrame:fn=>{next=fn;return 1;},cancelFrame(){}});
  loop.start();next(0);loop.pause();next(1000);near(a.transform.position.x,0);
  loop.resume();next(2000);near(a.transform.position.x,0);next(2010);near(a.transform.position.x,-1);loop.stop();
});
test('destroyed solid is detached and cannot resolve again',()=>{
  const a=physics(shape()),b=shape('rect',1,0),root=world(a,b);
  assert.equal(executeNodeAction(root,a,{kind:'destroy'}),1);
  const before=JSON.stringify(a.transform);assert.equal(collectTouches(root,0.1).length,0);
  assert.equal(JSON.stringify(a.transform),before);near(b.transform.position.x,1);
});
test('spawn copies solid child data and resolves on its next collision pass',()=>{
  const template=physics(shape()),parent=new Node('Nest'),anchor=new Node('Anchor');
  const wall=shape('rect',1,0),root=world(parent,anchor,wall);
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
    const a=drift(physics(shape('circle',0.5,0),{friction:0.7}),0,4),b=shape('rect',2,0);b.shape.h=100;
    const root=world(a,b);for(const dt of parts) collectTouches(root,dt);
    return [a.transform.position.x,a.behaviors.drift.vx,a.behaviors.drift.vy];
  }
  const one=sample([1]),many=sample(Array(60).fill(1/60));one.forEach((v,i)=>near(v,many[i]));
});
