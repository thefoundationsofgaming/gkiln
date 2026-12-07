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
