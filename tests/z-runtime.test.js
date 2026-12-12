/**
 * Executable additive Z runtime contracts. These do not open the basis migration
 * gate: planar collision, rules and projection still require conversion.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Transform, composeWorldTransform } from '../src/transform.js';
import { Node } from '../src/node.js';
import { copyBehavior, copyGravity, update } from '../src/systems/movement.js';
import { finishSleepFrame, isSleeping } from '../src/sleep.js';

const identity = () => [1,0,0,1,0,0];
function scene(vz = 3) {
  const world = new Node('World'), body = new Node('Body');
  body.behaviors = { drift: {kind:'drift',vx:2,vy:4,vz},
    physics: {kind:'physics',mass:1,bounce:0,friction:0} };
  world.addChild(body);
  return {world,body};
}

test('Z chain composes parent translation and scale without changing Canvas entries', () => {
  const parent = composeWorldTransform(identity(), new Transform({position:{x:3,y:5,z:7},scale:{z:2}}));
  const child = composeWorldTransform(parent, new Transform({position:{x:11,y:13,z:17},scale:{z:3}}));
  assert.deepEqual([...child], [1,0,0,1,14,18]);
  assert.equal(child.z, 41);
  assert.equal(child.scaleZ, 6);
  assert.deepEqual(Object.keys(child), ['0','1','2','3','4','5']);
});

test('zero Z scale is not replaced by identity', () => {
  const parent = composeWorldTransform(identity(), new Transform({position:{z:7},scale:{z:0}}));
  const child = composeWorldTransform(parent, new Transform({position:{z:17},scale:{z:3}}));
  assert.equal(child.z, 7);
  assert.equal(child.scaleZ, 0);
});

test('planar transform values and context operations stay identical', () => {
  const calls = [], context = Object.fromEntries(['translate','rotate','scale'].map(k=>[k,(...v)=>calls.push([k,...v])]));
  const value = composeWorldTransform(identity(), new Transform({position:{x:2,y:3},scale:{x:4,y:5}}), context);
  assert.deepEqual(value, [4,0,0,5,2,3]);
  assert.equal(value.z, 0);
  assert.equal(value.scaleZ, 1);
  assert.deepEqual(calls, [['translate',2,3],['rotate',0],['scale',4,5]]);
});

test('drift and bounce validate optional Z without authoring absent values', () => {
  for (const kind of ['drift','bounce']) {
    assert.deepEqual(copyBehavior({kind,vx:1,vy:2}), {kind,vx:1,vy:2});
    assert.deepEqual(copyBehavior({kind,vx:1,vy:2,vz:0}), {kind,vx:1,vy:2,vz:0});
    assert.equal(copyBehavior({kind,vx:1,vy:2,vz:NaN}), null);
  }
});

test('gravity validates optional Z and preserves absence', () => {
  assert.deepEqual(copyGravity({x:0,y:4}), {x:0,y:4});
  assert.deepEqual(copyGravity({x:0,y:0,z:-9}), {x:0,y:0,z:-9});
  assert.throws(()=>copyGravity({x:0,y:0,z:Infinity}), TypeError);
  assert.equal(copyGravity(undefined), undefined);
});

test('fixed step integrates positive Z velocity and negative Z gravity', () => {
  const {world,body} = scene(3);
  world.gravity = {x:0,y:0,z:-2};
  update(world, 0.5);
  assert.deepEqual(body.transform.position, {x:1,y:2,z:1});
  assert.equal(body.behaviors.drift.vz, 2);
});

test('world Z gravity is converted through the parent scale', () => {
  const {world,body} = scene(0);
  world.transform.scale.z = 2;
  world.gravity = {x:0,y:0,z:-8};
  update(world, 0.5);
  assert.equal(body.behaviors.drift.vz, -2);
  assert.equal(body.transform.position.z, -1);
});

test('collapsed parent Z scale receives no unrepresentable Z impulse', () => {
  const {world,body} = scene(0);
  world.transform.scale.z = 0;
  world.gravity = {x:0,y:0,z:-8};
  update(world, 0.5);
  assert.equal(body.behaviors.drift.vz, 0);
  assert.equal(body.transform.position.z, 0);
});

test('two identical Z dynamics runs have identical every-step traces', () => {
  function trace() {
    const {world,body} = scene(13), result = [];
    world.gravity = {x:0,y:0,z:-9.8};
    for (let i=0;i<120;i++) {
      update(world,1/60);
      result.push([body.transform.position.z,body.behaviors.drift.vz]);
    }
    return result;
  }
  const a = trace(), b = trace();
  assert.deepEqual(a,b);
  assert.notEqual(a[0][0],a[119][0]);
});

test('moving solely in Z cannot earn a sleep window', () => {
  const {world,body} = scene(3);
  body.behaviors.drift.vx = body.behaviors.drift.vy = 0;
  body.behaviors.physics.sleep = true;
  for (let i=0;i<90;i++) {update(world,1/60);finishSleepFrame(world);}
  assert.equal(isSleeping(body),false);
  assert.ok(body.transform.position.z > 4);
});
