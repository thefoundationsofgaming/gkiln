/**
 * gKILN walking skeleton, pre-canon. The founding scene model ruling
 * may reshape or replace this module. Nothing here is canon.
 * Check the provisional child list and its use of the existing Transform.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { Transform } from '../src/transform.js';

test('children update in insertion order with the same delta', () => {
  const root = new Node('root');
  const seen = [];
  class RecordingNode extends Node {
    update(dt) {
      seen.push([this.name, dt]);
      // Keep traversal intact so this also checks the nested child.
      super.update(dt);
    }
  }
  const a = new RecordingNode('a');
  const b = new RecordingNode('b');
  a.addChild(new RecordingNode('nested'));
  root.addChild(a);
  root.addChild(b);
  assert.deepEqual(root.children, [a, b]);
  root.update(0.125);
  assert.deepEqual(seen, [['a', 0.125], ['nested', 0.125], ['b', 0.125]]);
});

test('each node gets its own default Transform', () => {
  const { transform } = new Node();
  assert.ok(transform instanceof Transform);
  assert.deepEqual(transform.position, { x: 0, y: 0, z: 0 });
  assert.deepEqual(transform.rotation, { x: 0, y: 0, z: 0 });
  assert.deepEqual(transform.scale, { x: 1, y: 1, z: 1 });
  transform.position.x = 5;
  assert.equal(new Node().transform.position.x, 0);
});
