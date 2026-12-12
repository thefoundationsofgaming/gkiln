/** Conjugated geometry contracts. These do not claim runtime migration. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { composeWorldTransform, composeZUpWorldTransform, transformZUpPoint } from '../src/transform.js';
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
    old=composeWorldTransform(old,transform);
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
