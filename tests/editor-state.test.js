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

import { Node } from '../src/node.js';
import { assignAsset, importAsset, removeAsset, renameAsset } from '../src/assets.js';
import { deserializeScene, serializeScene } from '../editor/js/project.js';
import { createHistory, HISTORY_LIMIT, hitTest, screenToWorld, worldToScreen, zoomAt } from '../editor/js/workspace-tools.js';

const touchRule = { id: 'sample', when: { kind: 'touch', target: 'anything' }, then: { kind: 'push', vx: 8, vy: 0 } };
const drift = { kind: 'drift', vx: 8, vy: 0 };
const image = 'data:image/png;base64,AAAA';

// Run the same full project codec and history used by the editor for each edit.
for (const [label, edit] of Object.entries({
  create: s => s.addNode('circle'),
  'create child': (s, n) => s.addNode('circle', { x: 3, y: 4 }, n),
  'delete subtree': (s, n) => s.deleteNode(n),
  move: (s, n) => s.moveNode(n, { x: -12, y: 100 }),
  rotate: (s, n) => s.rotateNode(n, 38),
  scale: (s, n) => s.scaleNode(n, 2, 3),
  rename: (s, n) => s.renameNode(n, 'Renamed'),
  dimensions: (s, n) => s.setShapeProperty(n, 'w', 99),
  color: (s, n) => s.setShapeProperty(n, 'color', '#123456'),
  'attach rule': (s, n) => s.addRule(n, { ...touchRule, id: 'another' }),
  'edit rule': (s, n) => s.addRule(n, { ...touchRule, then: { ...touchRule.then, vx: 23 } }),
  'remove rule': (s, n) => s.removeRule(n, touchRule.id),
  'attach behavior': (s, n) => s.attachBehavior(n, { kind: 'bounce', vx: 7, vy: 2 }),
  'edit behavior': (s, n) => s.attachBehavior(n, { ...drift, vx: 23 }),
  'remove behavior': (s, n) => s.detachBehavior(n, drift.kind),
  'import asset': s => importAsset(s.root, 'Other', image),
  'rename asset': (s, n, id) => renameAsset(s.root, id, 'Renamed image'),
  'remove assigned asset': (s, n, id) => removeAsset(s.root, id),
  'assign asset': (s, n, id, other) => assignAsset(s.root, other, id),
  'unassign asset': (s, n) => assignAsset(s.root, n, null),
})) {
  test('workspace history round trip: ' + label, () => {
    const state = createEditorState();
    const node = state.addNode('rect');
    const child = state.addNode('circle', {}, node);
    const { id } = importAsset(state.root, 'Original', image);
    assignAsset(state.root, node, id);
    state.addRule(node, touchRule);
    state.attachBehavior(node, drift);
    const snapshot = () => JSON.stringify(serializeScene(state.root));
    const before = snapshot();
    edit(state, node, id, child);
    const after = snapshot();
    const history = createHistory();
    assert.equal(history.record(before, after), true);
    const undo = deserializeScene(JSON.parse(history.undo()), name => new Node(name));
    assert.deepEqual(serializeScene(undo), JSON.parse(before));
    const redo = deserializeScene(JSON.parse(history.redo()), name => new Node(name));
    assert.deepEqual(serializeScene(redo), JSON.parse(after));
  });
}

test('history cap and branching preserve the newest transactions', () => {
  const history = createHistory();
  for (let i = 0; i <= HISTORY_LIMIT; i++) history.record(String(i), String(i + 1));
  for (let i = HISTORY_LIMIT; i > 0; i--) assert.equal(history.undo(), String(i));
  assert.equal(history.undo(), null);
  assert.equal(history.record('1', '1'), false);
  assert.equal(history.redo(), '2');
  history.record('2', 'branch');
  assert.equal(history.canRedo, false);
  assert.equal(history.undo(), '2');
  assert.equal(history.redo(), 'branch');
});

test('viewport transforms round trip and zoom maintains its anchor at both limits', () => {
  const point = { x: -33.2, y: 62.1 };
  const near = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-9);
  for (const zoom of [.25, .4, 1, 2.5, 8]) {
    const view = { x: 120 * zoom, y: -37 / zoom, zoom };
    near(screenToWorld(view, worldToScreen(view, point)), point);
    for (const [factor, limit] of [[.001, .25], [100, 8]]) {
      const next = zoomAt(view, point, factor);
      assert.equal(next.zoom, limit);
      near(screenToWorld(next, point), screenToWorld(view, point));
    }
  }
});

test('transformed selection picks the topmost shape in node space', () => {
  const view = { x: -250, y: 90, zoom: 3 };
  // Model a translated and scaled node, including the inverse used by the UI.
  const matrix = { inverse: () => ({ transformPoint: ({ x, y }) => ({ x: (x - 60) / 2, y: (y - 120) / 4 }) }) };
  const back = { node: { shape: { kind: 'rect', w: 18, h: 20 } }, matrix };
  const front = { node: { shape: { kind: 'circle', r: 6 } }, matrix };
  const pick = (x, y) => hitTest(view, worldToScreen(view, { x, y }), [back, front]);
  assert.equal(pick(60, 120), front);
  assert.equal(pick(76, 120), back);
  assert.equal(pick(120, 140), undefined);
});
