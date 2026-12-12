/**
 * Direct canonical transform-door contracts. These do not claim whole-record
 * admission or a codec migration. Both production doors now take canonical data.
 * Broken assumption: the former old door is replaced here by frozen arithmetic.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Transform, composeWorldTransform, composeCanonicalWorldTransform } from '../src/transform.js';
/** Frozen old-chart oracle, never delegated to a production door. */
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
  let a=identity(),b=identity(),frozen=identity();
  for (let i=0;i<180;i++) {
    const old = new Transform({position:{x:i*0.125,y:-i*0.25,z:i*0.03125},
      rotation:{z:i*0.017},scale:{x:i%2?-1.001:0.999,y:1.002,z:0.998}});
    const transported = new Transform(canonical(old));
    const left=calls(),right=calls(),snapshot=JSON.stringify(transported);
    frozen=frozenCanvasTransform(frozen,old,left);
    a=composeWorldTransform(a,transported);
    b=composeCanonicalWorldTransform(b,transported,right);
    assert.deepEqual(b,a);
    assert.deepEqual(b,frozen);
    assert.ok(Object.is(b.z,frozen.z));
    assert.ok(Object.is(b.scaleZ,frozen.scaleZ));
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
    const frozen=frozenCanvasTransform(identity(),old);
    const a=composeWorldTransform(identity(),new Transform(canonical(old)));
    const b=composeCanonicalWorldTransform(identity(),new Transform(canonical(old)));
    assert.deepEqual(b,a);
    assert.deepEqual(b.affine,a.affine);
  }
});
