/**
 * Lock down the document API without importing a DOM or starting a loop.
 * These are the same operations the pointer and inspector use.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorState } from '../editor/js/editor-state.js';

test('add, select, move, rename and edit a shape', () => {
  const state = createEditorState();
  const node = state.addNode('rect', { x: 20, y: 30 });
  assert.equal(state.selection, null);
  assert.deepEqual(state.listNodes(), [{ node, parent: state.root, depth: 0 }]);
  assert.equal(state.selectNode(node), true);
  assert.equal(state.selection, node);
  node.transform.position.z = 7;
  assert.equal(state.moveNode(node, { x: 0, y: -5 }), true);
  assert.deepEqual(node.transform.position, { x: 0, y: -5, z: 7 });
  assert.equal(state.renameNode(node, 'Platform'), true);
  assert.equal(node.name, 'Platform');
  assert.equal(state.setShapeProperty(node, 'w', 55), true);
  assert.equal(node.shape.w, 55);
  assert.equal(state.setShapeProperty(node, 'w', -1), false);
  assert.equal(state.setShapeProperty(node, 'color', '#123456'), true);
  assert.equal(node.shape.color, '#123456');
  assert.notEqual(state.addNode('rect').shape.w, 55);
  assert.equal(state.selectNode(null), true);
  assert.equal(state.selection, null);
});

test('tree order and parenting survive edits and subtree removal', () => {
  const state = createEditorState();
  const parent = state.addNode('rect');
  const child = state.addNode('circle', { x: 3, y: 4 }, parent);
  const sibling = state.addNode('circle');
  state.selectNode(child);
  state.moveNode(parent, { x: 8, y: 9 });
  state.renameNode(parent, 'Parent');
  assert.deepEqual(state.listNodes(), [
    { node: parent, parent: state.root, depth: 0 },
    { node: child, parent, depth: 1 },
    { node: sibling, parent: state.root, depth: 0 },
  ]);
  assert.deepEqual(child.transform.position, { x: 3, y: 4, z: 0 });
  assert.equal(state.deleteNode(parent), true);
  assert.equal(state.selection, null);
  assert.equal(state.selectNode(child), false);
  assert.deepEqual(state.root.children, [sibling]);
  assert.deepEqual(state.listNodes().map(row => row.node), [sibling]);
  state.selectNode(sibling);
  assert.equal(state.deleteNode(parent), false);
  assert.equal(state.selection, sibling);
  assert.equal(state.deleteNode(sibling), true);
  assert.equal(state.selection, null);
  assert.deepEqual(state.listNodes(), []);
});

test('behavior attachments are copied and detach preserves other data', () => {
  const state = createEditorState();
  const node = state.addNode('rect');
  const shape = node.shape;
  const drift = { kind: 'drift', vx: 8, vy: -2 };
  const bounce = { kind: 'bounce', vx: -3, vy: 6 };
  assert.equal(state.attachBehavior(node, drift), true);
  assert.deepEqual(node.behaviors.drift, drift);
  assert.notEqual(node.behaviors.drift, drift);
  assert.equal(state.attachBehavior(node, bounce), true);
  assert.equal(state.detachBehavior(node, 'drift'), true);
  assert.deepEqual(node.behaviors, { bounce });
  assert.equal(node.shape, shape);
  assert.equal(state.detachBehavior(node, 'bounce'), true);
  assert.equal(node.behaviors, undefined);
});

test('missing behavior removal and invalid attachment are no-ops', () => {
  const state = createEditorState();
  const node = state.addNode('circle');
  assert.equal(state.detachBehavior(node, 'drift'), false);
  assert.equal(state.attachBehavior(node, null), false);
  assert.equal(state.attachBehavior(null, { kind: 'drift', vx: 1, vy: 2 }), false);
  assert.equal(node.behaviors, undefined);
});

test('rotate and scale edit only the supported axes', () => {
  const state = createEditorState();
  const node = state.addNode('rect');
  node.transform.rotation.x = 2;
  node.transform.scale.z = 3;
  assert.equal(state.rotateNode(node, 90), true);
  assert.equal(state.scaleNode(node, 2, -.5), true);
  assert.equal(state.rotateNode(node, NaN), false);
  assert.equal(state.scaleNode(node, 1, Infinity), false);
  assert.deepEqual(node.transform.rotation, { x: 2, y: 0, z: Math.PI / 2 });
  assert.deepEqual(node.transform.scale, { x: 2, y: -.5, z: 3 });
  state.deleteNode(node);
  assert.equal(state.rotateNode(node, 0), false);
  assert.equal(state.scaleNode(node, 1, 1), false);
});

test('rule attachments are copied and removal is scoped by ID', () => {
  const state = createEditorState();
  const node = state.addNode('circle');
  const rule = { id: 'first', when: { kind: 'touch', target: 'anything' }, then: { kind: 'push', vx: 8, vy: -2 } };
  assert.equal(state.addRule(node, rule), true);
  assert.deepEqual(node.rules, [rule]);
  rule.then.vx = 0;
  assert.equal(node.rules[0].then.vx, 8);
  assert.equal(state.addRule(node, { ...rule, id: 'second' }), true);
  assert.equal(state.removeRule(node, 'missing'), false);
  assert.equal(state.removeRule(node, 'first'), true);
  assert.deepEqual(node.rules.map(entry => entry.id), ['second']);
  assert.equal(state.removeRule(node, 'second'), true);
  assert.equal(node.rules, undefined);
});
