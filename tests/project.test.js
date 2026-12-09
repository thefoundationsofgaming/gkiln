/** Exercise the project format with real engine nodes and no browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { importAsset, listAssets, assignAsset, renameAsset, removeAsset } from '../src/assets.js';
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

test('validates the current project schema', () => {
  const project = serializeScene(make('Scene'));
  assert.equal(project.schemaVersion, 5);
  assert.deepEqual(validateProject(project), project);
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

test('Current project round trip preserves detached movement behaviors', () => {
  const root = make('Scene');
  const child = make('Mover');
  root.addChild(child);
  const drift = { kind: 'drift', vx: 25, vy: -10 };
  const bounce = { kind: 'bounce', vx: -80, vy: 45 };
  child.behaviors = { drift, bounce };
  const file = exportFile('Workshop', root);
  assert.deepEqual(JSON.parse(file).world.children[0].behaviors, [drift, bounce]);
  const restored = deserializeScene(file, make);
  assert.deepEqual(restored, root);
  assert.notEqual(restored.children[0].behaviors.drift, drift);
  assert.notEqual(restored.children[0].behaviors.bounce, bounce);
});

test('schema 1 imports and upgrades without inventing behaviors', () => {
  const child = { name: 'Marker', position: { x: 4, y: -8, z: 7 }, children: [] };
  const world = { name: 'Scene', position: { x: 0, y: 0, z: 0 }, children: [child] };
  const legacy = { kind: 'gkiln-project', schemaVersion: 1, name: 'Workshop', world };
  const upgraded = validateProject(legacy);
  assert.equal(legacy.schemaVersion, 1);
  assert.deepEqual(upgraded, { ...legacy, schemaVersion: 5, sounds: [], assets: [],
    world: { ...world, behaviors: [], rules: [], children: [{ ...child, behaviors: [], rules: [] }] } });
  const restored = deserializeScene(JSON.stringify(legacy), make);
  assert.equal(restored.children[0].name, child.name);
  assert.deepEqual(restored.children[0].transform.position, child.position);
  assert.equal(restored.behaviors, undefined);
  assert.equal(restored.children[0].behaviors, undefined);
});

test('unknown project schema is rejected honestly', () => {
  const project = { ...serializeScene(make('Scene')), schemaVersion: 99 };
  assert.throws(() => validateProject(project), /Unsupported gKILN project schema version/);
});

test('rule round trip preserves targets and detached action parameters', () => {
  const root = make('Scene');
  const target = make('Target');
  target.id = 'target';
  root.addChild(target);
  const actor = make('Actor');
  root.addChild(actor);
  actor.rules = [
    { id: 'color', when: { kind: 'worldStart' }, then: { kind: 'changeColor', color: '#abcdef' } },
    { id: 'push', when: { kind: 'touch', target: target.id }, then: { kind: 'push', vx: -2, vy: 3 } },
  ];
  const restored = deserializeScene(exportFile('Workshop', root), make);
  assert.deepEqual(restored, root);
  assert.notEqual(restored.children[1].rules[1].then, actor.rules[1].then);
});

test('older movement projects upgrade with behaviors and no rules', () => {
  const world = { name: 'Scene', position: { x: 0, y: 0, z: 0 }, children: [],
    behaviors: [{ kind: 'drift', vx: 4, vy: -1 }] };
  const original = { kind: 'gkiln-project', schemaVersion: 2, name: 'Workshop', world };
  const upgraded = validateProject(original);
  assert.equal(upgraded.schemaVersion, 5);
  assert.deepEqual(upgraded.world, { ...world, rules: [] });
  assert.equal(original.world.rules, undefined);
});

/** Exercise actual JSON export and import for every library record. */
test('behavior library survives project JSON round trip', () => {
  const root = make('Scene');
  const subject = make('Subject');
  const target = make('Target');
  target.id = 'goal';
  root.addChild(subject);
  root.addChild(target);
  subject.behaviors = {
    wander: { kind: 'wander', speed: 12, turn: 2 },
    seek: { kind: 'seek', speed: 24, target: 'goal' },
    follow: { kind: 'follow', speed: 48, target: 'goal', distance: 5 },
    pulse: { kind: 'pulse', speed: 0.5, amount: 0.4 },
  };
  const restored = deserializeScene(exportFile('Library', root), make);
  assert.deepEqual(restored.children[0].behaviors, subject.behaviors);
  assert.notEqual(restored.children[0].behaviors.pulse, subject.behaviors.pulse);
  assert.equal(restored.children[1].id, 'goal');
});

/** A tiny embedded PNG exercises the full JSON path without browser globals. */
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/q0AAAAASUVORK5CYII=';

test('embedded image and appearance survive the project file round trip', () => {
  const root = make('Scene');
  const node = make('Sprite');
  root.addChild(node);
  const asset = importAsset(root, 'Sprite', image);
  assert.equal(assignAsset(root, node, asset.id), true);
  const json = exportFile('Art', root);
  const project = JSON.parse(json);
  assert.deepEqual(validateProject(project).assets, [asset]);
  assert.deepEqual(listAssets(deserializeScene(json, make)), [asset]);
  assert.equal(deserializeScene(json, make).children[0].assetId, asset.id);
  assert.throws(() => validateProject({ ...project, assets: [] }), /Invalid gKILN/);
});

test('older rule projects upgrade to an empty image catalog', () => {
  const { assets, ...old } = serializeScene(make('Old'));
  old.schemaVersion = 3;
  assert.deepEqual(validateProject(old).assets, []);
  assert.equal(Object.hasOwn(old, 'assets'), false);
});

test('image assignment preserves shapes and removal clears references', () => {
  const root = make('Scene');
  const node = make('Sprite');
  node.shape = { kind: 'circle', r: 10, color: '#ffffff' };
  root.addChild(node);
  const asset = importAsset(root, 'Old', image);
  assert.equal(assignAsset(root, node, 'missing'), false);
  assert.equal(assignAsset(root, node, asset.id), true);
  assert.equal(renameAsset(root, asset.id, 'New'), true);
  assert.equal(node.assetId, asset.id);
  assert.equal(assignAsset(root, node, null), true);
  assert.equal(node.assetId, undefined);
  assert.equal(assignAsset(root, node, asset.id), true);
  assert.equal(removeAsset(root, asset.id), true);
  assert.equal(node.assetId, undefined);
  assert.equal(node.shape.r, 10);
});

/** Exercise the sound library through the same storage path as autosave. */
test('sounds survive workspace save and load', () => {
  const root = make('Scene');
  root.sounds = [{ id: 'tone', name: 'Tone', waveform: 'sine', frequency: 440,
    endFrequency: 220, duration: 1, volume: 0.25, attack: 0.1, release: 0.2 }];
  const values = new Map();
  const storage = { setItem: (k, v) => values.set(k, v), getItem: k => values.get(k) ?? null };
  saveWorkspace('Workshop', root, storage);
  const restored = deserializeScene(loadWorkspace(storage), make);
  assert.deepEqual(restored.sounds, root.sounds);
  assert.notEqual(restored.sounds[0], root.sounds[0]);
});

test('legacy asset projects acquire an empty sound library', () => {
  const { sounds, ...old } = serializeScene(make('Scene'));
  old.schemaVersion = 4;
  const upgraded = validateProject(old);
  assert.equal(upgraded.schemaVersion, 5);
  assert.deepEqual(upgraded.sounds, []);
  assert.deepEqual(upgraded.world, old.world);
  assert.equal(old.schemaVersion, 4);
  assert.equal('sounds' in old, false);
});
