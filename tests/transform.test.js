import assert from 'node:assert/strict';
import test from 'node:test';
import { Transform } from '../src/transform.js';

test('defaults to the identity transform', () => {
  const transform = new Transform();
  assert.deepEqual(transform.position, { x: 0, y: 0, z: 0 });
  assert.deepEqual(transform.rotation, { x: 0, y: 0, z: 0 });
  assert.deepEqual(transform.scale, { x: 1, y: 1, z: 1 });
});

test('sets and reads every axis of position, rotation, and scale', () => {
  const transform = new Transform();
  const values = {
    position: { x: 4, y: -5, z: 6 },
    rotation: { x: Math.PI, y: -Math.PI / 2, z: Math.PI / 4 },
    scale: { x: 0, y: 2, z: 3 },
  };
  for (const [field, vector] of Object.entries(values)) {
    for (const [axis, value] of Object.entries(vector)) transform[field][axis] = value;
    assert.deepEqual(transform[field], vector);
  }
  assert.deepEqual(new Transform(values), transform);
});

test('clones all values without sharing mutable vectors', () => {
  const original = new Transform({ position: { z: 3 }, rotation: { z: 1 }, scale: { z: 2 } });
  const copy = original.clone();
  assert.deepEqual(copy, original);
  assert.notEqual(copy, original);
  for (const field of ['position', 'rotation', 'scale']) {
    assert.notEqual(copy[field], original[field]);
    copy[field].z += 10;
  }
  assert.deepEqual([original.position.z, original.rotation.z, original.scale.z], [3, 1, 2]);
});
