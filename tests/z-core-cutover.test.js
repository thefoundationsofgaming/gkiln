/**
 * Canonical production cutover contracts for the isolated working branch.
 * These tests exercise the real doors, not a substitute movement runner.
 * Passing this file alone is not the whole-runtime migration acceptance gate.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { Transform, composeWorldTransform, composeCanonicalWorldTransform } from '../src/transform.js';
import { update, startMove, copyMoveAction, copyPositionServo, readZState } from '../src/systems/movement.js';
const identity = () => [1,0,0,1,0,0];
/** Build disposable nodes without inventing any authored ground. */
function scene() {
  const world=new Node('World'), body=new Node('Body');
  world.addChild(body);
  return {world,body};
}

test('cutover production reads authored Z as height and Y as depth',()=>{
  const t=new Transform({position:{x:3,y:7,z:23}});
  const m=composeWorldTransform(identity(),t);
  assert.equal(m.affine[3],3);assert.equal(m.affine[7],7);
  assert.equal(m.affine[11],23);assert.equal(m[5],-23);
});

test('cutover explicit and production doors retain exact canonical roundtrips',()=>{
  let a=identity(),b=identity();
  for(let i=0;i<120;i++) {
    const t=new Transform({position:{x:i/8,y:i/16,z:-i/4},rotation:{y:i/32},scale:{x:1.001,y:0.99,z:-1.002}});
    const before=JSON.stringify(t), copy=t.clone();
    a=composeWorldTransform(a,t);b=composeCanonicalWorldTransform(b,copy);
    assert.deepEqual(a,b);assert.deepEqual(a.affine,b.affine);
    assert.equal(JSON.stringify(t),before);assert.deepEqual(copy,t);
  }
});

test('cutover servo admission copies all typed canonical coordinates',()=>{
  const source={enabled:true,target:{x:2,y:3,z:4}};
  const copy=copyPositionServo(source);
  assert.deepEqual(copy.target,source.target);copy.target.z=99;
  assert.equal(source.target.z,4);
  assert.equal(copyPositionServo({...source,target:{x:2,y:3,z:NaN}}),null);
});

test('cutover servo steers Z while retaining independent Y velocity',()=>{
  const {world,body}=scene();
  body.behaviors={physics:{kind:'physics',positionServo:{enabled:true,target:{x:0,y:0,z:10},speed:10,strength:10}},drift:{kind:'drift',vx:0,vy:3,vz:0}};
  update(world,0.1);
  assert.equal(body.behaviors.drift.vy,3);
  assert.ok(body.behaviors.drift.vz>0);assert.ok(body.transform.position.z>0);
});

test('cutover gravity solves canonical plane and independent depth',()=>{
  const {world,body}=scene();
  Object.assign(world.transform.scale,{x:2,y:4,z:2});
  world.gravity={x:8,y:8,z:-8};
  body.behaviors={physics:{kind:'physics'},drift:{kind:'drift',vx:0,vy:0,vz:0}};
  update(world,0.5);
  assert.deepEqual(body.behaviors.drift,{kind:'drift',vx:2,vy:1,vz:-2});
  assert.deepEqual(body.transform.position,{x:1,y:0.5,z:-1});
});

test('cutover glides validate canonical fields and leave depth untouched',()=>{
  const {body}=scene();body.transform.position.y=7;
  const action={kind:'moveBy',dx:2,dz:4,seconds:0,easing:'linear'};
  assert.deepEqual(copyMoveAction(action),action);assert.equal(startMove(body,action),true);
  assert.deepEqual(body.transform.position,{x:2,y:7,z:4});
  assert.equal(copyMoveAction({...action,dz:Infinity}),null);
});

test('cutover rotation and scale glides use Y angle and XZ scale',()=>{
  const {body}=scene();body.transform.scale.y=7;
  assert.equal(startMove(body,{kind:'rotateTo',degrees:90,seconds:0,easing:'linear'}),true);
  assert.equal(body.transform.rotation.y,Math.PI/2);assert.equal(body.transform.rotation.z,0);
  assert.equal(startMove(body,{kind:'scaleTo',x:2,z:3,seconds:0,easing:'linear'}),true);
  assert.deepEqual(body.transform.scale,{x:2,y:7,z:3});
});

test('cutover pursuit and wander use canonical vertical rather than depth',()=>{
  const {world,body}=scene(), target=new Node('Target');target.id='mark';
  target.transform.position.z=10;world.addChild(target);
  body.behaviors={seek:{kind:'seek',target:'mark',speed:2}};
  update(world,0.5);assert.equal(body.transform.position.z,1);assert.equal(body.transform.position.y,0);
  body.behaviors={wander:{kind:'wander',speed:2,turn:1}};
  update(world,0.1);assert.equal(body.transform.position.y,0);
});

test('cutover floor uses world Z and emits a single falling edge',()=>{
  const {world,body}=scene();world.transform.position.z=2;
  body.transform.position.z=1;
  body.behaviors={physics:{kind:'physics',groundHeight:2},drift:{kind:'drift',vx:0,vy:0,vz:-10}};
  update(world,0.2);assert.equal(body.transform.position.z,0);
  assert.equal(readZState(body).landed,true);
  update(world,0.2);assert.equal(readZState(body).landed,false);
});

test('cutover no authored floor means no fabricated contact',()=>{
  const {world,body}=scene();body.transform.position.z=1;
  body.behaviors={physics:{kind:'physics'},drift:{kind:'drift',vx:0,vy:0,vz:-10}};
  update(world,0.2);assert.equal(body.transform.position.z,-1);
  assert.equal(readZState(body).grounded,false);
});
