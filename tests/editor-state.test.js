import { stringifyProjectData } from '../src/project-json.js';
/**
 * Lock down the document API without importing a DOM or starting a loop.
 * These are the same operations the pointer and inspector use.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorState } from '../editor/js/editor-state.js';

/** Legacy geometry fixtures opt out explicitly; default snapping has its own suite. */
function freeEditorState() {
  const state = createEditorState();
  state.setEditorSettings({ snapEnabled: false });
  return state;
}

test('add, select, move, rename and edit a shape', () => {
  const state = freeEditorState();
  const node = state.addNode('rect', { x: 20, y: 30 });
  assert.equal(state.selection, null);
  assert.deepEqual(state.listNodes(), [{ node, parent: state.root, depth: 0 }]);
  assert.equal(state.selectNode(node), true);
  assert.equal(state.selection, node);
  node.transform.position.y = 7;
  assert.equal(state.moveNode(node, { x: 0, y: -5 }), true);
  assert.deepEqual(node.transform.position, { x: 0, y: 7, z: 5 });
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
  const state = freeEditorState();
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
  assert.deepEqual(child.transform.position, { x: 3, y: 0, z: -4 });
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
  const state = freeEditorState();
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
  const state = freeEditorState();
  const node = state.addNode('circle');
  assert.equal(state.detachBehavior(node, 'drift'), false);
  assert.equal(state.attachBehavior(node, null), false);
  assert.equal(state.attachBehavior(null, { kind: 'drift', vx: 1, vy: 2 }), false);
  assert.equal(node.behaviors, undefined);
});

test('rotate and scale edit only the supported axes', () => {
  const state = freeEditorState();
  const node = state.addNode('rect');
  node.transform.rotation.x = 2;
  node.transform.scale.y = 3;
  assert.equal(state.rotateNode(node, 90), true);
  assert.equal(state.scaleNode(node, 2, -.5), true);
  assert.equal(state.rotateNode(node, NaN), false);
  assert.equal(state.scaleNode(node, 1, Infinity), false);
  assert.deepEqual(node.transform.rotation, { x: 2, y: Math.PI / 2, z: 0 });
  assert.deepEqual(node.transform.scale, { x: 2, y: 3, z: -.5 });
  state.deleteNode(node);
  assert.equal(state.rotateNode(node, 0), false);
  assert.equal(state.scaleNode(node, 1, 1), false);
});

test('rule attachments are copied and removal is scoped by ID', () => {
  const state = freeEditorState();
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
import { createHistory, snapCoordinate, snapMove, groupCenter, marqueeNodes, transformGroup, HISTORY_LIMIT, hitTest, screenToWorld, worldToScreen, zoomAt } from '../editor/js/workspace-tools.js';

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
    const state = freeEditorState();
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


// Use the same world-space operations as the editor without a canvas or DOM.

const groupMatrix = (e = 0, f = 0) => ({ a: 1, b: 0, c: 0, d: 1, e, f });
const position = node => [node.transform.position.x, -node.transform.position.z];
const pose = node => ({ node, parent: groupMatrix(), matrix: groupMatrix(...position(node)),
  rotation: node.transform.rotation.y, scale: { ...node.transform.scale } });

test('marquee encloses full world bounds under pan and zoom in either direction', () => {
  const state = freeEditorState();
  const a = state.addNode('rect', { x: 50, y: 45 });
  const b = state.addNode('circle', { x: 130, y: 45 });
  for (const view of [{ zoom: 1, x: 0, y: 0 }, { zoom: 2.5, x: -100, y: 75 }]) {
    const points = [{ x: -1, y: 0 }, { x: 140, y: 90 }]
      .map(p => screenToWorld(view, worldToScreen(view, p)));
    assert.deepEqual(marqueeNodes([pose(a), pose(b)], points[1], points[0]), [a]);
  }
});

test('toggle selection, select all, clear and reduce selected parent and child to one edit root', () => {
  const state = freeEditorState();
  const a = state.addNode('rect');
  const b = state.addNode('circle', {}, a);
  state.selectNode(a);
  state.toggleNode(b);
  assert.equal(state.selection, b);
  state.toggleNode(a);
  assert.deepEqual(state.selectionNodes, [b]);
  state.selectAll();
  assert.deepEqual(state.selectionNodes, [a, b]);
  assert.deepEqual(state.selectedRoots().map(row => row.node), [a]);
  state.selectNode(null);
  assert.deepEqual(state.selectionNodes, []);
});

test('group move, rotation and scale use frozen poses and the shared bounds center', () => {
  const state = freeEditorState();
  const a = state.addNode('rect', { x: 50, y: 50 });
  const b = state.addNode('rect', { x: 150, y: 50 });
  const poses = [pose(a), pose(b)];
  const pivot = groupCenter(poses);
  assert.deepEqual(pivot, { x: 100, y: 50 });
  transformGroup(state, poses, pivot, { dx: 10, dy: -5 });
  assert.deepEqual([position(a), position(b)], [[60, 45], [160, 45]]);
  transformGroup(state, poses, pivot, { angle: Math.PI / 2 });
  assert.deepEqual([position(a), position(b)], [[100, 0], [100, 100]]);
  assert.equal(a.transform.rotation.y, Math.PI / 2);
  transformGroup(state, poses, pivot, { factor: 2 });
  assert.deepEqual([position(a), position(b)], [[0, 50], [200, 50]]);
  assert.deepEqual(b.transform.scale, { x: 2, y: 1, z: 2 });
});

test('copy freezes subtrees, offsets roots, assigns fresh identities and keeps reference ids', () => {
  const state = freeEditorState();
  const a = state.addNode('rect', { x: 10, y: 30 });
  const b = state.addNode('circle', { x: 7, y: 8 }, a);
  a.id = 'parent'; b.id = 'child'; b.assetId = 'sprite';
  b.behaviors = { custom: { kind: 'custom', rate: 3 } };
  b.rules = [{ id: 'touch', when: { kind: 'touch', target: 'parent' }, then: { kind: 'playSound', soundId: 'beep', cooldown: 1 } }];
  b.transform.rotation.y = .5;
  state.selectAll();
  assert.equal(state.copySelection(), true);
  b.behaviors.custom.rate = 9;
  const [copy] = state.pasteSelection();
  const child = copy.children[0];
  assert.equal(copy.children.length, 1);
  assert.deepEqual(position(copy), [30, 50]);
  assert.deepEqual(position(child), [7, 8]);
  assert.deepEqual(child.transform, b.transform);
  assert.equal(child.assetId, 'sprite');
  assert.equal(child.behaviors.custom.rate, 3);
  assert.deepEqual(child.rules[0].when, b.rules[0].when);
  assert.deepEqual(child.rules[0].then, b.rules[0].then);
  assert.equal(new Set([a.id, b.id, copy.id, child.id]).size, 4);
  assert.deepEqual(state.selectionNodes, [copy]);
});

test('history restores one complete group gesture and one paste per undo', () => {
  const state = freeEditorState();
  const a = state.addNode('rect');
  const b = state.addNode('rect', { x: 100 });
  state.selectAll();
  const history = createHistory();
  const snap = () => stringifyProjectData(serializeScene(state.root));
  const before = snap();
  const poses = [pose(a), pose(b)];
  const pivot = groupCenter(poses);
  transformGroup(state, poses, pivot, { dx: 10 });
  transformGroup(state, poses, pivot, { dx: 20 });
  const moved = snap();
  history.record(before, moved);
  state.duplicateSelection();
  history.record(moved, snap());
  const restorePositions = snapshot => deserializeScene(snapshot, name => new Node(name)).children.map(position);
  assert.deepEqual(restorePositions(history.undo()), [[20, 0], [120, 0]]);
  assert.deepEqual(restorePositions(history.undo()), [[0, 0], [100, 0]]);
  assert.equal(history.undo(), null);
});


/** Create two transformed parents and a stable child for engine and gesture tests. */
function parentingFixture() {
  const scene = freeEditorState();
  const from = scene.addNode('rect', { x: 10, y: 20 });
  const to = scene.addNode('rect', { x: -5, y: 8 });
  const child = scene.addNode('circle', { x: 3, y: -4 }, from);
  from.id = 'from'; to.id = 'to'; child.id = 'child';
  from.transform.scale.x = 2;
  to.transform.scale.z = 2;
  return { scene, from, to, child };
}

test('grid quantizes signed coordinates on a custom spacing', () => {
  assert.equal(snapCoordinate(-17, 6), -18);
  assert.equal(snapCoordinate(14, 6), 12);
  assert.deepEqual(snapMove({ x: 3, y: -5 }, 6, { x: 2, y: 1 }), { dx: 4, dy: -7 });
});

test('snapped group movement keeps relative world arrangement', () => {
  const state = freeEditorState();
  const a = state.addNode('rect', { x: 2, y: 3 });
  const b = state.addNode('circle', { x: 9, y: -2 });
  const parent = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const poses = [a, b].map(node => ({ node, parent, matrix: { e: node.transform.position.x,
    f: -node.transform.position.z }, rotation: 0, scale: { x: 1, y: 1, z: 1 } }));
  transformGroup(state, poses, { x: 0, y: 0 }, snapMove({ x: 7, y: -10 }, 6));
  assert.deepEqual(a.transform.position, { x: 8, y: 0, z: 9 });
  assert.deepEqual(b.transform.position, { x: 15, y: 0, z: 14 });
});

test('reparent keeps world position across non-origin scaled parents', () => {
  const { scene, from, to, child } = parentingFixture();
  assert.equal(scene.reparent('child', 'to').changed, true);
  assert.deepEqual(from.children, []);
  assert.deepEqual(to.children, [child]);
  assert.deepEqual(child.transform.position, { x: 21, y: 0, z: -4 });
});

test('detach to the root keeps world position', () => {
  const { scene, child } = parentingFixture();
  assert.equal(scene.reparent('child', null).changed, true);
  assert.equal(scene.root.children.at(-1), child);
  assert.deepEqual(child.transform.position, { x: 16, y: 0, z: -16 });
});

test('descendant and self drops are rejected without modifying the tree', () => {
  const { scene } = parentingFixture();
  const before = serializeScene(scene.root);
  assert.match(scene.reparent('from', 'child').reason, /descendant/);
  assert.equal(scene.reparent('child', 'child').changed, false);
  assert.deepEqual(serializeScene(scene.root), before);
});

test('reparent is one history step restoring the exact local transform', () => {
  const { scene, to, child } = parentingFixture();
  child.transform.rotation.y = 0.7;
  child.transform.scale.x = -3;
  const history = createHistory();
  const before = JSON.stringify(serializeScene(scene.root));
  assert.equal(scene.reparentSelection(child, to).changed, true);
  history.record(before, JSON.stringify(serializeScene(scene.root)));
  const restored = deserializeScene(JSON.parse(history.undo()), name => new Node(name));
  assert.equal(restored.children[0].children[0].id, 'child');
  assert.equal(JSON.stringify(serializeScene(restored)), before);
  assert.equal(history.canUndo, false);
});

test('gesture adapter and ID-based reparent produce the same snapshot', () => {
  const code = parentingFixture();
  const gesture = parentingFixture();
  assert.deepEqual(gesture.scene.reparentSelection(gesture.child, gesture.to), code.scene.reparent('child', 'to'));
  assert.deepEqual(serializeScene(gesture.scene.root), serializeScene(code.scene.root));
});

test('reparented hierarchy survives project save and load', () => {
  const { scene, to, child } = parentingFixture();
  delete child.id;
  assert.equal(scene.reparentSelection(child, to).changed, true);
  const saved = JSON.parse(JSON.stringify(serializeScene(scene.root)));
  const restored = deserializeScene(saved, name => new Node(name));
  assert.equal(restored.children[1].children[0].id, child.id);
  assert.deepEqual(serializeScene(restored), saved);
});


/** Exercise the shared inspector API with the same project snapshots used by Undo. */
test('absolute inspector edits detect mixed values, isolate targets and survive project round trips', () => {
  const state = freeEditorState();
  const a = state.addNode('rect', { x: 5, y: 10 });
  const b = state.addNode('rect', { x: 25, y: 40 });
  const c = state.addNode('circle', { x: 45, y: 60 });
  const other = state.addNode('rect');
  state.selectNodes([a, b, c]);
  state.setShapeProperty(b, 'color', '#234567');
  state.setShapeProperty(c, 'color', '#345678');
  const ids = [a.id, b.id, c.id];
  const snap = () => JSON.stringify(serializeScene(state.root));
  const before = snap();
  const history = createHistory();
  assert.deepEqual(state.readInspectorProperty(ids, 'color'), { supported: true, mixed: true, value: undefined });
  assert.equal(state.applyInspectorProperty(ids, 'color', '#123456'), true);
  history.record(before, snap());
  assert.equal(history.undo(), before);
  assert.equal(history.canUndo, false);
  assert.deepEqual([a, b, c].map(node => node.shape.color), Array(3).fill('#123456'));
  assert.equal(other.shape.color, '#ca8766');
  assert.deepEqual(state.readInspectorProperty(ids, 'color'), { supported: true, mixed: false, value: '#123456' });
  assert.equal(state.applyInspectorProperty(ids, 'w', 50), false);
  assert.equal(a.shape.w, 100);
  assert.equal(state.applyInspectorProperty(ids, 'x', 50), false);
  const pair = ids.slice(0, 2);
  for (const [key, value] of [['rotation', 90], ['w', 56], ['h', 32]]) {
    assert.equal(state.applyInspectorProperty(pair, key, value), true);
    assert.equal(state.readInspectorProperty(pair, key).value, value);
  }
  assert.deepEqual([other.shape.w, other.shape.h, other.transform.rotation.y, c.transform.rotation.y], [100, 64, 0, 0]);
  assert.deepEqual([a, b, c].map(({ transform }) => [transform.position.x, -transform.position.z]), [[5, 10], [25, 40], [45, 60]]);
  const restored = deserializeScene(JSON.parse(snap()), name => new Node(name));
  assert.deepEqual(serializeScene(restored), JSON.parse(snap()));
});

/** Native depth is authored independently from projected editor placement. */
test('native editor depth survives create Move paste shifts and planar edits', () => {
  const state = freeEditorState(), node = state.addNode('rect', {x:12,y:18});
  assert.equal(state.setNodeDepth(node, 7), true);
  assert.equal(state.setNodeDepth(node, Infinity), false);
  assert.equal(state.setNodeDepth(new Node('Detached'), 3), false);
  state.moveNode(node, {x:21,y:-13});
  state.rotateNode(node, 30); state.scaleNode(node, 2, 3);
  state.selectNode(node); state.shiftSelection({x:2,y:4});
  assert.deepEqual(node.transform.position, {x:23,y:7,z:9});
  assert.deepEqual(node.transform.scale, {x:2,y:1,z:3});
  const [copy] = (state.copySelection(), state.pasteSelection());
  assert.deepEqual(copy.transform.position, {x:43,y:7,z:-11});
});

/** Reparenting solves independent depth through all ancestors before mutation. */
test('native reparent preserves independent world depth and rejects collapsed depth', () => {
  const {scene,from,to,child} = parentingFixture();
  from.transform.position.y=3; from.transform.scale.y=2;
  to.transform.position.y=-5; to.transform.scale.y=-4;
  child.transform.position.y=7;
  assert.equal(scene.reparent('child','to').changed,true);
  assert.deepEqual(child.transform.position,{x:21,y:-5.5,z:-4});
  const before=JSON.stringify(serializeScene(scene.root));
  from.transform.scale.y=0;
  const collapsed=JSON.stringify(serializeScene(scene.root));
  assert.equal(scene.reparent('child','from').changed,false);
  assert.equal(JSON.stringify(serializeScene(scene.root)),collapsed);
  assert.notEqual(before,collapsed);
});
