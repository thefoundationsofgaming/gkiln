/** Conjugated geometry contracts. These do not claim runtime migration. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { composeWorldTransform, composeZUpWorldTransform, transformZUpPoint } from '../src/transform.js';
import { Node } from '../src/node.js';
import { snapshotNode } from '../editor/js/project.js';
import { spawnAction, runRules } from '../src/systems/rules.js';
import { toZUpTransform } from '../src/z-up-authored.js';

/** Compare exact finite values, including their signed-zero representation. */
function same(actual, expected) { assert.ok(Object.is(actual, expected), actual + ' !== ' + expected); }

test('conjugated Z is rotated into X and is not independent metadata', () => {
  const parent = composeZUpWorldTransform(null, {rotation:{y:Math.PI/2},scale:{x:2,z:3}});
  const child = composeZUpWorldTransform(parent, {position:{z:4}});
  same(child[3], 12);
  assert.ok(Math.abs(child[11]) < 1e-14);
  const point = transformZUpPoint(parent,{z:4});
  same(point.x,child[3]);
  same(point.z,child[11]);
  assert.equal(parent.length,12);
  assert.equal(child.length,12);
});

test('conjugated nested zero-depth composition keeps exact projected position traces', () => {
  let old = [1,0,0,1,0,0], next = null;
  for (let i=1;i<=120;i++) {
import test from 'node:test';
import assert from 'node:assert/strict';
import { composeWorldTransform, composeZUpWorldTransform, transformZUpPoint } from '../src/transform.js';
import { Node } from '../src/node.js';
import { snapshotNode } from '../editor/js/project.js';
import { spawnAction, runRules } from '../src/systems/rules.js';
import { toZUpTransform } from '../src/z-up-authored.js';

/** Compare exact finite values, including their signed-zero representation. */
function same(actual, expected) { assert.ok(Object.is(actual, expected), actual + ' !== ' + expected); }

test('conjugated Z is rotated into X and is not independent metadata', () => {
  const parent = composeZUpWorldTransform(null, {rotation:{y:Math.PI/2},scale:{x:2,z:3}});
  const child = composeZUpWorldTransform(parent, {position:{z:4}});
  same(child[3], 12);
  assert.ok(Math.abs(child[11]) < 1e-14);
  const point = transformZUpPoint(parent,{z:4});
  same(point.x,child[3]);
  same(point.z,child[11]);
  assert.equal(parent.length,12);
  assert.equal(child.length,12);
});

test('conjugated nested zero-depth composition keeps exact projected position traces', () => {
  let old = [1,0,0,1,0,0], next = null;
  for (let i=1;i<=120;i++) {
    const transform = {position:{x:i*1.125,y:21-i*0.375,z:0},
      rotation:{z:Math.sin(i)*0.27},scale:{x:1.002,y:0.997,z:1}};
    old=frozenCanvasTransform(old,transform);
    next=composeZUpWorldTransform(next,toZUpTransform(transform));
    same(next[3],old[4]);
    same(-next[11],old[5]);
    same(next[0],old[0]);
    same(-next[8],old[1]);
    same(-next[2],old[2]);
    same(next[10],old[3]);
  }
});

test('conjugated depth translation and zero scale remain affine data', () => {
  const parent=composeZUpWorldTransform(null,{position:{x:3,y:5,z:7},scale:{x:2,y:0,z:-3}});
  const child=composeZUpWorldTransform(parent,{position:{x:4,y:100,z:6}});
  assert.deepEqual(transformZUpPoint(child,{}),{x:11,y:5,z:-11});
  assert.deepEqual(transformZUpPoint(child,{x:1,y:9,z:2},true),{x:2,y:0,z:-6});
});

test('conjugated composition and point evaluation do not mutate inputs', () => {
  const parent=Object.freeze(composeZUpWorldTransform(null,{}));
  const local=Object.freeze({position:Object.freeze({x:2,y:3,z:4}),rotation:Object.freeze({y:0.3}),scale:Object.freeze({z:2})});
  const snapshot=JSON.stringify([parent,local]);
  const matrix=composeZUpWorldTransform(parent,local);
  transformZUpPoint(matrix,Object.freeze({x:1,y:2,z:3}));
  assert.equal(JSON.stringify([parent,local]),snapshot);
  assert.notEqual(matrix,parent);
});

/** Frozen pre-run arithmetic. It must not delegate to production composition. */
function frozenCanvasTransform(parent, transform, context) {
  const { position: p, rotation, scale } = transform;
  const [a,b,c,d,x,y] = parent;
  const u = Math.cos(rotation.z), v = Math.sin(rotation.z);
  if (context) {
    context.translate(p.x, p.y);
    context.rotate(rotation.z);
    context.scale(scale.x, scale.y);
  }
  // Postmultiplication matches Canvas: local scale, rotation, translation.
  const matrix = [(a*u+c*v)*scale.x, (b*u+d*v)*scale.x,
    (c*u-a*v)*scale.y, (d*u-b*v)*scale.y,
    a*p.x+c*p.y+x, b*p.x+d*p.y+y];
  // A missing parent Z chain is the identity, including a valid zero scale.
  Object.defineProperties(matrix, {
    z: { value: (parent.z ?? 0) + (parent.scaleZ ?? 1) * (p.z ?? 0) },
    scaleZ: { value: (parent.scaleZ ?? 1) * (scale.z ?? 1) },
  });
  return matrix;
}

test('production boundary projects canonical geometry exactly like frozen arithmetic', () => {
  let old=[1,0,0,1,0,0], current=[1,0,0,1,0,0];
  for (let i=0;i<180;i++) {
    const t={position:{x:Math.sin(i)*17,y:Math.cos(i)*11,z:i%3-1},
      rotation:{x:0,y:0,z:Math.sin(i)*0.2},scale:{x:0.999,y:1.001,z:0.98}};
    old=frozenCanvasTransform(old,t);
    // Broken assumption: the production door now consumes canonical fixtures.
    current=composeWorldTransform(current,toZUpTransform(t));
    assert.deepEqual(current,old);
    same(current.z,old.z);
    same(current.scaleZ,old.scaleZ);
    assert.equal(current.affine.length,12);
  }
});

/** Exercise real spawn admission with an independent frozen parent inverse. */
test('conjugated spawn placement and velocity retain exact frozen admission', () => {
  for (const space of ['local','world']) for (const angle of [0.17,-0.8,1.3]) {
    const root=new Node('Root'), parent=new Node('Parent'), owner=new Node('Owner'), source=new Node('Copy');
    root.addChild(parent); parent.addChild(owner);
    source.transform.position.z=7;
    Object.assign(root.transform.position,{x:18,y:-11}); root.transform.rotation.z=0.31;
    Object.assign(root.transform.scale,{x:1.2,y:0.75});
    Object.assign(parent.transform.position,{x:100,y:200}); parent.transform.rotation.z=angle;
    Object.assign(parent.transform.scale,{x:-4,y:3});
    Object.assign(owner.transform.position,{x:1,y:2}); owner.transform.rotation.z=-0.27;
    Object.assign(owner.transform.scale,{x:2,y:5});
    const rm=frozenCanvasTransform([1,0,0,1,0,0],root.transform);
    const pm=frozenCanvasTransform(rm,parent.transform), om=frozenCanvasTransform(pm,owner.transform);
    const [a,b,c,d,x,y]=pm, det=a*d-b*c;
    const vector=(vx,vy)=>space==='local' ? [om[0]*vx+om[2]*vy,om[1]*vx+om[3]*vy] : [vx,vy];
    const [ox,oy]=vector(3,4), dx=om[4]+ox-x, dy=om[5]+oy-y;
    const [vx,vy]=vector(5,6);
    owner.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(snapshotNode(source),
      {atOwner:true,space,x:3,y:4,initialVelocity:{x:5,y:6},parent:{kind:'name',value:'Parent'}})}];
    runRules(root,[],true);
    const born=parent.children.at(-1);
    assert.notEqual(born,owner);
    same(born.transform.position.x,(d*dx-c*dy)/det);
    same(born.transform.position.y,(a*dy-b*dx)/det);
    same(born.behaviors.drift.vx,(d*vx-c*vy)/det);
    same(born.behaviors.drift.vy,(a*vy-b*vx)/det);
    same(born.transform.position.z,7);
    const composed=composeWorldTransform(composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],root.transform),parent.transform),born.transform);
    same(composed.affine[3],composed[4]);
    same(composed.affine[11],-composed[5]);
  }
});

test('conjugated spawn admission rejects a collapsed parent without a partial birth', () => {
  const root=new Node('Root'), owner=new Node('Owner'), source=new Node('Copy');
  root.addChild(owner); root.transform.scale.y=0;
  owner.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(snapshotNode(source),{atOwner:true,space:'local',x:3,y:4})}];
  runRules(root,[],true);
  assert.deepEqual(root.children,[owner]);
});

/** Old chart records belong at schema 17 admission, not the runtime door. */
test('schema 17 transport retains the old door position equivalence', () => {
  const old={position:{x:0,y:11,z:-1},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1}};
  const frozen=frozenCanvasTransform([1,0,0,1,0,0],old);
  const accepted=toZUpTransform(old);
  const current=composeWorldTransform([1,0,0,1,0,0],accepted);
  assert.deepEqual(current,frozen);
  same(current.z,frozen.z);
  same(current.scaleZ,frozen.scaleZ);
  assert.deepEqual(old.position,{x:0,y:11,z:-1});
});
    
