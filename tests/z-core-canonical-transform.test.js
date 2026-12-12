/**
 * Direct canonical transform-door contracts. These do not claim whole-record
 * admission or a codec migration; the old published door remains unchanged.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Transform, composeWorldTransform, composeCanonicalWorldTransform } from '../src/transform.js';
const identity = () => [1,0,0,1,0,0];
const canonical = t => ({position:{x:t.position.x,y:t.position.z,z:-t.position.y},
  rotation:{x:0,y:t.rotation.z,z:0},scale:{x:t.scale.x,y:t.scale.z,z:t.scale.y}});
const calls = () => {const rows=[];return {rows,translate:(...a)=>rows.push(['translate',...a]),
  rotate:(...a)=>rows.push(['rotate',...a]),scale:(...a)=>rows.push(['scale',...a])};};

test('canonical transform record roundtrips without remapping authored height', () => {
  const record = {position:{x:3,y:7,z:23},rotation:{x:0,y:0.25,z:0},scale:{x:2,y:4,z:3}};
  const before = JSON.stringify(record);
  const live = new Transform(record), clone = live.clone();
  assert.deepEqual(JSON.parse(JSON.stringify(clone)),record);
  const matrix = composeCanonicalWorldTransform(identity(),clone);
  assert.equal(matrix.affine[3],3);
  assert.equal(matrix.affine[7],7);
  assert.equal(matrix.affine[11],23);
  assert.equal(matrix[5],-23);
  clone.position.z = 99;
  assert.equal(live.position.z,23);
  assert.equal(JSON.stringify(record),before);
});

test('canonical transform door matches old door geometry and projection commands', () => {
  let a=identity(),b=identity();
  for (let i=0;i<180;i++) {
    const old = new Transform({position:{x:i*0.125,y:-i*0.25,z:i*0.03125},
      rotation:{z:i*0.017},scale:{x:i%2?-1.001:0.999,y:1.002,z:0.998}});
    const transported = new Transform(canonical(old));
    const left=calls(),right=calls(),snapshot=JSON.stringify(transported);
    a=composeWorldTransform(a,old,left);
    b=composeCanonicalWorldTransform(b,transported,right);
    assert.deepEqual(b,a);
    assert.deepEqual(b.affine,a.affine);
    assert.ok(Object.is(b.z,a.z));
    assert.ok(Object.is(b.scaleZ,a.scaleZ));
    assert.deepEqual(right.rows,left.rows);
    assert.equal(JSON.stringify(transported),snapshot);
  }
});

test('canonical transform door retains default and collapsed-scale geometry', () => {
  for (const sx of [0,-0,1,-1]) {
    const old=new Transform({position:{x:-0,y:0,z:0},scale:{x:sx,y:0,z:-2}});
    const a=composeWorldTransform(identity(),old);
    const b=composeCanonicalWorldTransform(identity(),new Transform(canonical(old)));
    assert.deepEqual(b,a);
    assert.deepEqual(b.affine,a.affine);
  }
});
