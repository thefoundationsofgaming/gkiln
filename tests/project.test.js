/** Exercise the project format with real engine nodes and no browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { serializeScene, deserializeScene, validateProject, exportFile,
  loadWorkspace, saveWorkspace } from '../editor/js/project.js';

const make = name => new Node(name);

test('project round trip preserves the ordered scene and transforms', () => {
  const root = make('Scene');
  const rect = make('Wall');
  const circle = make('Lamp');
  rect.shape = { kind: 'rect', w: 34, h: 19, color: '#ca8766' };
  circle.shape = { kind: 'circle', r: 12, color: '#7fae9b' };
  rect.transform.position = { x: 4, y: -8, z: 7 };
  rect.transform.rotation.z = 0.5;
  circle.transform.scale.y = 2;
  root.addChild(rect);
  rect.addChild(circle);
  root.addChild(make('Marker'));
  const restored = deserializeScene(exportFile('Workshop', root), make);
  assert.deepEqual(restored, root);
  assert.notEqual(restored.children[0].shape, rect.shape);
});

test('accepts schema version 1 and rejects unknown versions honestly', () => {
  const project = serializeScene(make('Scene'));
  assert.equal(project.schemaVersion, 1);
  assert.equal(validateProject(project), project);
  assert.throws(() => validateProject({ ...project, schemaVersion: 2 }), /supports version 1 only/);
});

test('empty workspace survives storage using a fake browser store', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.equal(loadWorkspace(storage), null);
  const root = make('Scene');
  saveWorkspace('Empty', root, storage);
  const project = loadWorkspace(storage);
  assert.equal(project.name, 'Empty');
  assert.deepEqual(deserializeScene(project, make), root);
});
