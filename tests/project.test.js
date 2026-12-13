import { stringifyProjectData } from '../src/project-json.js';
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
  // Publication owns the canonical chart after coordinated cutover.
  assert.equal(project.schemaVersion, 18);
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
  assert.deepEqual(upgraded, { ...legacy, schemaVersion: 18, clips: [], ui: [], camera: {enabled:false,followTarget:null,smoothingX:0,smoothingY:0,smoothingZ:0,offsetX:0,offsetY:0,offsetZ:-0,pitch:0,zoom:1,bounds:null,shake:{strength:8,duration:0.3,seed:1}}, editorSettings: { snapEnabled: true, gridSize: 10, rotationStep: 15, gridType: 'square', nodeSnapThreshold: 6 }, variables: [], playSettings: { cameraSmoothing: 0, defaultPlayZoom: 1 }, sounds: [], assets: [],
    world: { ...world, position: { x: 0, y: 0, z: -0 }, tags: [], behaviors: [], rules: [], children: [{ ...child, position: { x: 4, y: 7, z: 8 }, tags: [], behaviors: [], rules: [] }] } });
  const restored = deserializeScene(JSON.stringify(legacy), make);
  assert.equal(restored.children[0].name, child.name);
  // Old authored Y becomes negative native Z; old depth becomes native Y.
  assert.deepEqual(restored.children[0].transform.position, { x: 4, y: 7, z: 8 });
  assert.deepEqual(child.position, { x: 4, y: -8, z: 7 });
  assert.equal(restored.behaviors, undefined);
  assert.equal(restored.children[0].behaviors, undefined);
});

test('unknown project schema is rejected honestly', () => {
  const project = { ...serializeScene(make('Scene')), schemaVersion: 109 };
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
  assert.equal(upgraded.schemaVersion, 18);
  // Keep the authored source raw; transport velocity and pose exactly once.
  assert.deepEqual(upgraded.world, { ...world, position: { x: 0, y: 0, z: -0 },
    behaviors: [{ kind: 'drift', vx: 4, vy: 0, vz: 1 }], tags: [], rules: [] });
  assert.deepEqual(world.behaviors, [{ kind: 'drift', vx: 4, vy: -1 }]);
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
  root.sounds = [{ id: 'tone', name: 'Tone', kind: 'recipe', waveform: 'sine', frequency: 440,
    endFrequency: 220, duration: 1, volume: 0.25, attack: 0.1, release: 0.2 },
    { id: 'wave', name: 'Wave', kind: 'clip', dataUrl: 'data:audio/wav;base64,UklGRg==', volume: 0.4 }];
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
  assert.equal(upgraded.schemaVersion, 18);
  assert.deepEqual(upgraded.sounds, []);
  // Even a default old pose transports its signed zero. Catalog absence is inert.
  assert.deepEqual(upgraded.world, { ...old.world,
    position: { x: 0, y: 0, z: -0 }, rotation: { x: 0, y: 0, z: -0 } });
  assert.deepEqual(old.world.position, { x: 0, y: 0, z: 0 });
  assert.equal(old.schemaVersion, 4);
  assert.equal('sounds' in old, false);
});

/** Exercise camera controls with real nodes and a deterministic frame clock. */
import { setCameraTarget, clearCameraTarget, playCameraView } from '../src/transform.js';
import { createLoop } from '../src/loop.js';
import { update as moveForCamera } from '../src/systems/movement.js';

function cameraWorld() {
  const root = make('World');
  const a = make('A');
  const b = make('B');
  a.id = 'a';
  b.id = 'b';
  a.transform.position.x = -40;
  a.transform.position.z = -80;
  a.behaviors = [{ kind: 'wander', speed: 42, turn: 1 }];
  root.addChild(a);
  a.addChild(b);
  return { root, a, b };
}

test('play camera centers negative and parented positions across viewport sizes', () => {
  const { root, a, b } = cameraWorld();
  setCameraTarget(root, a.id);
  assert.deepEqual(playCameraView(root, 500, 200), { zoom: 1, x: 290, y: 20 });
  a.transform.scale.x = 2;
  a.transform.rotation.y = Math.PI / 2;
  b.transform.position.x = 10;
  setCameraTarget(root, b.id);
  assert.deepEqual(playCameraView(root, 800, 300), { zoom: 1, x: 440, y: 50 });
});

test('play camera API sets, replaces and clears the requested target', () => {
  const { root } = cameraWorld();
  assert.equal(setCameraTarget(root, 'a'), true);
  assert.equal(setCameraTarget(root, 'missing'), false);
  assert.equal(root.cameraTargetId, 'a');
  assert.equal(setCameraTarget(root, 'b'), true);
  assert.equal(clearCameraTarget(root, 'a'), false);
  assert.equal(root.cameraTargetId, 'b');
  assert.equal(clearCameraTarget(root, 'b'), true);
  assert.equal(playCameraView(root, 500, 200), undefined);
});

test('play camera leaves headless movement and world data unchanged', () => {
  const { root } = cameraWorld();
  const { root: fixed } = cameraWorld();
  setCameraTarget(root, 'a');
  for (const dt of [0, 0.1, 0.2]) {
    moveForCamera(root, dt);
    moveForCamera(fixed, dt);
    playCameraView(root, 500, 200);
    assert.deepEqual(serializeScene(root).world, serializeScene(fixed).world);
  }
});

test('play camera holds during pause and recenters on resume', () => {
  const { root, a } = cameraWorld();
  setCameraTarget(root, 'a');
  let tick, view;
  let draws = 0;
  const loop = createLoop({ requestFrame(fn) { tick = fn; }, update() {}, draw() {
    view = playCameraView(root, 500, 200);
    draws++;
  } });
  loop.start();
  tick(0);
  loop.pause();
  a.transform.position.x = 10;
  tick(200);
  assert.equal(draws, 1);
  assert.equal(view.x, 290);
  loop.resume();
  tick(300);
  assert.equal(draws, 2);
  assert.equal(view.x, 240);
});

test('play camera round trips through workspace storage', () => {
  const { root } = cameraWorld();
  const values = new Map();
  const storage = { setItem: (key, value) => values.set(key, value), getItem: key => values.get(key) };
  setCameraTarget(root, 'b');
  saveWorkspace('Camera', root, storage);
  assert.equal(deserializeScene(loadWorkspace(storage), make).cameraTargetId, 'b');
});

test('projects without a play camera target retain the fixed view', () => {
  const { root } = cameraWorld();
  const restored = deserializeScene(serializeScene(root), make);
  assert.equal(restored.cameraTargetId, undefined);
  assert.equal(playCameraView(restored, 500, 200), undefined);
});

/** Old catalogs acquire recipe tags without mutating the source project. */
test('legacy sound projects migrate all sounds as recipes', () => {
  const project = serializeScene(make('Scene'));
  project.schemaVersion = 5;
  project.sounds = ['one', 'two'].map(id => ({ id, name: id, waveform: 'sine',
    frequency: 440, duration: 1, volume: 0.25, attack: 0.1, release: 0.2 }));
  const restored = deserializeScene(JSON.parse(JSON.stringify(project)), make);
  assert.deepEqual(restored.sounds, project.sounds.map(sound => ({ ...sound, kind: 'recipe' })));
  assert.equal(project.sounds[0].kind, undefined);
});

/** JSON number tokens retain native signs without treating strings as numbers. */
test('project JSON preserves signed zeros and collision-shaped authored strings', () => {
  const data={positive:0,negative:-0,values:[-0,0,1,-1],nested:{value:-0},
    text:'\u0000gkiln-negative-zero',other:'\u0000gkiln-negative-zero:',
    escaped:'"\\u0000gkiln-negative-zero"',ordinary:'-0',
    literal:String.fromCharCode(92)+'u0000gkiln-negative-zero',
    collision:String.fromCharCode(92)+'u0000gkiln-negative-zero:'};
  for(const space of [undefined,2,'  ']) {
    const text=stringifyProjectData(data,space);
    assert.deepEqual(JSON.parse(text),data);
    assert.equal(text,stringifyProjectData(data,space));
    assert.ok(Object.is(JSON.parse(text).negative,-0));
    assert.ok(Object.is(JSON.parse(text).positive,0));
  }
});

/** Ordinary data keeps platform JSON order, escaping and indentation exactly. */
test('project JSON leaves ordinary payload formatting and input unchanged', () => {
  const data=Object.freeze({name:'quoted "name"',array:[1,null,true,'line\ntext'],value:1.25});
  for(const space of [undefined,2]) assert.equal(stringifyProjectData(data,space),JSON.stringify(data,null,space));
  assert.equal(stringifyProjectData(undefined),undefined);
});

/** The real file, storage and codec doors retain authored numerical signs. */
test('project exports workspace saves and behavior copies retain native signed zero', () => {
  const root=make('Scene'),child=make('Signed');root.addChild(child);
  child.transform.position={x:-0,y:0,z:-0};
  child.behaviors={drift:{kind:'drift',vx:-0,vy:0,vz:-0}};
  const expected=serializeScene(root,'Signs');
  const text=exportFile('Signs',root);
  assert.deepEqual(JSON.parse(text),expected);
  assert.deepEqual(serializeScene(deserializeScene(text,make),'Signs'),expected);
  const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  saveWorkspace('Signs',root,storage);
  assert.deepEqual(loadWorkspace(storage),expected);
  assert.ok(Object.is(loadWorkspace(storage).world.children[0].behaviors[0].vz,-0));
});

import { snapshotNode, copyRule } from '../editor/js/project.js';
/** Freeze imports and compare every common nested container identity. */
function freezeProjectGraph(value) {
  if (value && typeof value === 'object') {Object.values(value).forEach(freezeProjectGraph);Object.freeze(value);}
  return value;
}
function assertDetachedProjectGraph(source,accepted) {
  if (!source || typeof source !== 'object' || !accepted || typeof accepted !== 'object') return;
  assert.notStrictEqual(source,accepted);
  for (const key of Object.keys(source)) assertDetachedProjectGraph(source[key],accepted[key]);
}
/** Real rule and catalog birth captures exercise the same validation boundary. */
function persistenceGraph() {
  const root=make('Scene'),body=make('Signed');root.addChild(body);
  body.transform.position={x:-0,y:3,z:-0};
  body.behaviors={drift:{kind:'drift',vx:-0,vy:0,vz:-0}};
  const template=snapshotNode(body);
  const birth={kind:'spawn',template,x:-0,y:0,z:-0,initialVelocity:{x:-0,y:0,z:-0}};
  root.rules=[{id:'births',when:{kind:'worldStart'},then:{kind:'sequence',actions:[birth,{kind:'push',vx:-0,vy:0,vz:-0}]}}];
  root.sequencePresets=[{id:'unused',name:'Unused',actions:[structuredClone(birth)]}];
  return root;
}
test('project admission detaches the complete imported graph including dormant preset births',()=>{
  const source=freezeProjectGraph(serializeScene(persistenceGraph(),'Detached'));
  const before=stringifyProjectData(source),accepted=validateProject(source);
  assert.deepEqual(accepted,source);assertDetachedProjectGraph(source,accepted);
  accepted.world.children[0].position.z=9;
  accepted.sequencePresets[0].actions[0].template.behaviors[0].vz=9;
  accepted.world.rules[0].then.actions[0].template.position.x=9;
  assert.equal(stringifyProjectData(source),before);
  assert.ok(Object.is(source.world.children[0].position.z,-0));
});
test('legacy project admission detaches transforms before upgrade without adding ground',()=>{
  const source=freezeProjectGraph({kind:'gkiln-project',schemaVersion:1,name:'Old',world:{
    name:'Scene',position:{x:-0,y:0,z:-0},children:[{name:'Child',position:{x:1,y:2,z:3},children:[]}]}});
  const accepted=validateProject(source);assertDetachedProjectGraph(source,accepted);
  assert.ok(Object.is(accepted.world.position.x,-0));
  assert.equal(accepted.world.children.length,1);assert.deepEqual(accepted.world.behaviors,[]);
  accepted.world.children[0].position.y=99;assert.equal(source.world.children[0].position.y,2);
});
test('snapshot and rule copies detach complete native birth payloads without normalizing zero',()=>{
  const root=persistenceGraph(),snapshot=snapshotNode(root),rule=copyRule(root.rules[0]);
  assertDetachedProjectGraph(root.rules[0],rule);
  assertDetachedProjectGraph(root.rules[0],snapshot.rules[0]);
  assert.ok(Object.is(rule.then.actions[0].template.position.z,-0));
  snapshot.rules[0].then.actions[0].template.position.z=7;
  assert.ok(Object.is(root.rules[0].then.actions[0].template.position.z,-0));
});
test('save export load and decode retain exact detached native catalogs and birth coordinates',()=>{
  const root=persistenceGraph(),expected=serializeScene(root,'Detached');
  const entries=new Map(),storage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)};
  saveWorkspace('Detached',root,storage);
  assert.equal(entries.get('gkiln.workspace'),exportFile('Detached',root));
  const loaded=loadWorkspace(storage),decoded=deserializeScene(loaded,make);
  assert.deepEqual(loaded,expected);assert.deepEqual(serializeScene(decoded,'Detached'),expected);
  assertDetachedProjectGraph(expected,loaded);assertDetachedProjectGraph(loaded,serializeScene(decoded,'Detached'));
  decoded.sequencePresets[0].actions[0].template.position.z=8;
  assert.ok(Object.is(loaded.sequencePresets[0].actions[0].template.position.z,-0));
  assert.deepEqual(loadWorkspace(storage),expected);
});
test('detached admission still rejects nonfinite native input before any normalization',()=>{
  for (const value of [NaN,Infinity,-Infinity]) {
    const source=serializeScene(make('Scene'));source.world.position.z=value;
    assert.throws(()=>validateProject(source));assert.ok(Object.is(source.world.position.z,value));
  }
});
