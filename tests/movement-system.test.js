/** Headless examples for the first gameplay pass. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { update } from '../src/systems/movement.js';

/** Attach test data directly, just as a shape is attached to a node. */
function moving(kind, x, y, vx, vy) {
  const node = new Node();
  Object.assign(node.transform.position, { x, y });
  node.behaviors = { [kind]: { kind, vx, vy } };
  return node;
}

test('drift uses seconds and does not move a node without behavior data', () => {
  const world = new Node();
  const node = moving('drift', 20, 30, 8, -4);
  world.addChild(node);
  update(world, 0.5);
  assert.deepEqual(node.transform.position, { x: 24, y: 28, z: 0 });
  assert.deepEqual(world.transform.position, { x: 0, y: 0, z: 0 });
});

for (const [axis, edge, direction] of [['x', 0, -1], ['x', 960, 1], ['y', 0, -1], ['y', 600, 1]]) {
  test('bounce reflects at ' + axis + '=' + edge, () => {
    const node = moving('bounce', 100, 100, 0, 0);
    node.shape = { kind: 'circle', r: 10 };
    node.transform.position[axis] = edge - 12 * direction;
    node.behaviors.bounce['v' + axis] = 8 * direction;
    update(node, 1);
    assert.equal(node.transform.position[axis], edge - 16 * direction);
    assert.equal(node.behaviors.bounce['v' + axis], -8 * direction);
  });
}

test('nested behavior runs and a zero delta changes nothing', () => {
  const world = new Node();
  const parent = new Node();
  const child = moving('bounce', 2, 15, -10, 0);
  parent.addChild(child);
  world.addChild(parent);
  update(world, 0);
  assert.equal(child.transform.position.x, 2);
  assert.equal(child.behaviors.bounce.vx, -10);
  update(world, 1);
  assert.equal(child.transform.position.x, 8);
  assert.equal(child.behaviors.bounce.vx, 10);
});
