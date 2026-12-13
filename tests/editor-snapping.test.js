import { composeWorldTransform, projectWorldTransform, worldTransformAffine } from '../src/transform.js';
import { importAsset, replaceAsset, listAssetVersions } from '../src/assets.js';
/**
 * Deterministic editor snapping contracts. The small DOM and affine adapters
 * exercise the real palette, toolbar, inspector and pointer handlers headlessly.
 * Runtime comparisons use the real systems, not a second snapping algorithm.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorState } from '../editor/js/editor-state.js';
import { createEditorUI, drawIsometricGrid } from '../editor/js/editor-ui.js';
import { Node } from '../src/node.js';
import { serializeScene, deserializeScene, validateProject, saveWorkspace, loadWorkspace } from '../editor/js/project.js';
import { readEditorSettings, setEditorSettings, snapPosition, snapRotation, createHistory, transformGroup, worldEntries, nodeBounds, snapBounds, snapNodePlacement, worldToLattice, latticeToWorld, snapGridPoint, parentDelta } from '../editor/js/workspace-tools.js';
import { update } from '../src/systems/movement.js';
import { collectTouches } from '../src/systems/collision.js';
import { runRules } from '../src/systems/rules.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { createLoop } from '../src/loop.js';

const defaults = { snapEnabled: true, gridSize: 10, rotationStep: 15, gridType: 'square', nodeSnapThreshold: 6 };
const make = name => new Node(name);
const xy = node => [node.transform.position.x, -node.transform.position.z];
const angle = node => node.transform.rotation.y * 180 / Math.PI;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, actual + ' != ' + expected);

/** A minimal affine DOMMatrix adapter for the actual viewport hit testing. */
class Matrix {
  constructor(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) { Object.assign(this, { a, b, c, d, e, f }); }
  multiply(m) { return new Matrix(this.a*m.a + this.c*m.b, this.b*m.a + this.d*m.b,
    this.a*m.c + this.c*m.d, this.b*m.c + this.d*m.d,
    this.a*m.e + this.c*m.f + this.e, this.b*m.e + this.d*m.f + this.f); }
  translate(x, y) { return this.multiply(new Matrix(1, 0, 0, 1, x, y)); }
  rotate(degrees) { const r = degrees*Math.PI/180, c = Math.cos(r), s = Math.sin(r); return this.multiply(new Matrix(c, s, -s, c)); }
  scale(x, y) { return this.multiply(new Matrix(x, 0, 0, y)); }
  inverse() { const k = this.a*this.d-this.b*this.c; return new Matrix(this.d/k, -this.b/k, -this.c/k, this.a/k,
    (this.c*this.f-this.d*this.e)/k, (this.b*this.e-this.a*this.f)/k); }
  transformPoint({ x, y }) { return { x: this.a*x+this.c*y+this.e, y: this.b*x+this.d*y+this.f }; }
}
globalThis.DOMMatrix = Matrix;

/** Only DOM boundaries are faked. Model operations and event handlers are real. */
class Element {
  constructor(tag = 'div') { this.tagName = tag; this.children = []; this.style = {}; this.dataset = {}; this.events = {}; this.attrs = {}; }
  append(...nodes) { for (const node of nodes) { if (typeof node === 'object') { node.parentElement = this; } this.children.push(node); } }
  replaceChildren(...nodes) { this.children = []; this._text = ''; this.append(...nodes); }
  set textContent(value) { this._text = String(value); this.children = []; }
  get textContent() { return (this._text ?? '') + this.children.map(n => typeof n === 'string' ? n : n.textContent).join(''); }
  setAttribute(key, value) { this.attrs[key] = value; }
  get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); }
  addEventListener(type, fn) { (this.events[type] ??= []).push(fn); }
  emit(type, event = {}) { const e = { button: 0, pointerId: 1, detail: 0, target: this, preventDefault() {}, ...event }; for (const fn of this.events[type] ?? []) fn(e); }
  all() { return this.children.filter(n => typeof n === 'object').flatMap(n => [n, ...n.all()]); }
  matches(selector) { return selector[0] === '#' ? this.id === selector.slice(1)
    : selector === '[data-tool]' ? !!this.dataset.tool : selector === '[data-shape]' ? !!this.dataset.shape
    : selector === '.toolbar' ? this.className === 'toolbar' : selector === this.tagName; }
  querySelector(selector) { return this.all().find(n => n.matches(selector)) ?? null; }
  querySelectorAll(selector) { return this.all().filter(n => n.matches(selector)); }
  closest(selector) { if (selector.includes('[data-tool]') && this.dataset.tool) return this; return this.matches(selector) ? this : null; }
  insertBefore(node, before) { node.parentElement = this; this.children.splice(this.children.indexOf(before), 0, node); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(n => n !== this); }
  focus() {}
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }
  getContext() { return { save() {}, restore() {}, measureText: () => ({ width: 48 }) }; }
}

/** Build just the shell required by the production UI, with no network or clock. */
function uiFixture(view = { x: 0, y: 0, zoom: 1 }, errors = [], hooks = {}) {
  const doc = new Element(), shell = new Element(); doc.append(shell);
  doc.createElement = tag => new Element(tag);
  for (const id of ['viewport', 'tree', 'inspector', 'palette', 'tool-status', 'help', 'asset-list']) { const e = new Element(); e.id = id; shell.append(e); }
  const toolbar = new Element(); toolbar.className = 'toolbar'; shell.append(toolbar);
  for (const tool of ['select', 'move', 'rotate', 'scale']) { const button = new Element('button'); button.dataset.tool = tool; toolbar.append(button); }
  const canvas = doc.querySelector('#viewport'); canvas.width = 806; canvas.height = 606;
  const state = createEditorState();
  // Older grid and group tests isolate the square quantizer from new magnets.
  state.setEditorSettings({ nodeSnapThreshold: 0 });
  const api = createEditorUI(doc, state, { view, error: message => errors.push(message), ...hooks });
  const palette = doc.querySelector('#palette');
  const choose = tool => doc.emit('click', { target: toolbar.all().find(n => n.dataset.tool === tool) });
  const pointer = (target, type, x, y) => target.emit(type, { clientX: x, clientY: y });
  const drop = (kind, x, y) => { const button = new Element('button'); button.dataset.shape = kind;
    palette.emit('pointerdown', { target: button }); pointer(doc, 'pointerup', x, y); return state.selection; };
  const activate = kind => { const button = new Element('button'); button.dataset.shape = kind; palette.emit('click', { target: button, detail: 0 }); return state.selection; };
  const field = label => doc.querySelector('#inspector').all().find(n => n.tagName === 'label' && n.textContent === label)?.children.find(n => n.tagName === 'input');
  return { state, doc, canvas, api, choose, pointer, drop, activate, field };
}

test('project snapping defaults and code API return detached settings', () => {
  const state = createEditorState(); assert.deepEqual(state.readEditorSettings(), defaults);
  const copy = state.readEditorSettings(); copy.gridSize = 999;
  assert.deepEqual(readEditorSettings(state.root), defaults);
  assert.equal(state.setEditorSettings({ gridSize: 2.5, rotationStep: 7.5 }), true);
  assert.equal(setEditorSettings(state.root, { gridSize: 2.5 }), false);
  assert.deepEqual(snapPosition(state.root, { x: 4.1, y: -4.1 }), { x: 5, y: -5 });
  assert.equal(snapRotation(state.root, 23), 22.5);
});

for (const patch of [{ gridSize: 0 }, { gridSize: -1 }, { gridSize: Infinity }, { gridSize: NaN },
  { rotationStep: -1 }, { rotationStep: Infinity }, { rotationStep: NaN }, { snapEnabled: 'yes' }, { unknown: 1 }]) {
  test('invalid settings patch is atomic: ' + JSON.stringify(patch), () => {
    const state = createEditorState(), before = serializeScene(state.root);
    assert.equal(state.setEditorSettings(patch), false); assert.deepEqual(serializeScene(state.root), before);
  });
}

test('settings serialize roundtrip and autosave without changing node data', () => {
  const state = createEditorState(), node = state.addNode('rect');
  state.moveNode(node, { x: 13, y: -27 }); state.rotateNode(node, 23);
  const world = serializeScene(state.root).world;
  state.setEditorSettings({ ...defaults, snapEnabled: false, gridSize: 3.25, rotationStep: 0 });
  const saved = serializeScene(state.root), restored = deserializeScene(saved, make);
  assert.deepEqual(saved.editorSettings, { ...defaults, snapEnabled: false, gridSize: 3.25, rotationStep: 0 });
  assert.deepEqual(serializeScene(restored), saved); assert.deepEqual(saved.world, world);
  let value; const storage = { setItem: (_, text) => { value = text; }, getItem: () => value };
  saveWorkspace('Snap workshop', state.root, storage);
  assert.deepEqual(loadWorkspace(storage).editorSettings, saved.editorSettings);
  const bad = structuredClone(saved); bad.editorSettings.gridSize = 0;
  assert.throws(() => validateProject(bad), /Invalid editor snap/);
});

for (const schema of [8, 9, 10]) test('old project gains defaults without snapping saved data: ' + schema, () => {
  const state = createEditorState(), node = state.addNode('circle');
  state.moveNode(node, { x: 13, y: -27 }); state.rotateNode(node, 23);
  state.createVariable('score', 7); state.attachBehavior(node, { kind: 'drift', vx: 3, vy: -2 });
  state.addRule(node, { id: 'color', when: { kind: 'worldStart' }, then: { kind: 'changeColor', color: '#123456' } });
  const old = serializeScene(state.root); old.schemaVersion = schema; delete old.editorSettings;
  // Freeze an authored XY fixture, not native data mislabeled as an old chart.
  Object.assign(old.world.children[0], { position: { x: 13, y: -27, z: 0 },
    rotation: { x: 0, y: 0, z: 23 * Math.PI / 180 },
    behaviors: [{ kind: 'drift', vx: 3, vy: -2 }] });
  if (schema < 10) old.variables.forEach(v => delete v.type);
  if (schema < 9) { delete old.world.tags; delete old.world.children[0].tags; }
  const original = JSON.stringify(old), next = validateProject(old);
  assert.equal(JSON.stringify(old), original); assert.equal(next.schemaVersion, 18);
  assert.deepEqual(next.editorSettings, defaults);
  assert.deepEqual(next.world.children[0].position, { x: 13, y: 0, z: 27 });
  assert.deepEqual(next.world.children[0].rotation, { x: 0, y: 23 * Math.PI / 180, z: -0 });
  assert.deepEqual(next.world.children[0].rules, old.world.children[0].rules);
  assert.deepEqual(next.world.children[0].behaviors, [{ kind: 'drift', vx: 3, vy: 0, vz: 2 }]);
  assert.deepEqual(next.variables, [{ name: 'score', type: 'number', start: 7 }]);
  assert.deepEqual(serializeScene(deserializeScene(next, make)), next);
});

for (const kind of ['rect', 'circle', 'text']) test('actual palette drop and keyboard creation snap: ' + kind, () => {
  const ui = uiFixture({ x: 7, y: -3, zoom: 2 });
  assert.deepEqual(xy(ui.drop(kind, 254, 192)), [120, 100]);
  assert.deepEqual(xy(ui.activate(kind)), [200, 150]);
  const child = ui.state.addNode(kind, { x: 13, y: -27 }, ui.state.selection);
  assert.deepEqual(xy(child), [10, -30]);
});

for (const gridSize of [2.5, 5, 10, 16, 32]) test('actual Move samples land on grid: ' + gridSize, () => {
  const ui = uiFixture(); ui.state.setEditorSettings({ gridSize });
  const node = ui.drop('rect', 201, 201); node.transform.position.y = 9;
  const [x, y] = xy(node); ui.choose('move'); ui.pointer(ui.canvas, 'pointerdown', x, y);
  for (const [dx, dy] of [[3, -7], [14, 19], [-23, -31]]) {
    ui.pointer(ui.doc, 'pointermove', x+dx, y+dy);
    close(node.transform.position.x/gridSize, Math.round((x+dx)/gridSize));
    close(-node.transform.position.z/gridSize, Math.round((y+dy)/gridSize));
  }
  ui.pointer(ui.doc, 'pointerup', x-23, y-31); assert.equal(node.transform.position.y, 9);
});

test('actual Rotate gesture quantizes absolute angles while typed 23 stays exact', () => {
  const ui = uiFixture(), node = ui.drop('rect', 200, 200);
  ui.state.rotateNode(node, 7); ui.api.refresh(); ui.choose('rotate');
  ui.pointer(ui.canvas, 'pointerdown', 240, 200);
  ui.pointer(ui.doc, 'pointermove', 230, 221); ui.pointer(ui.doc, 'pointerup', 230, 221);
  close(angle(node), 45); assert.deepEqual(xy(node), [200, 200]);
  const input = ui.field('Rotation (deg)'); input.value = '23'; input.oninput();
  assert.equal(node.transform.rotation.y, 23*(Math.PI/180));
  ui.state.applyInspectorProperty([node.id], 'rotation', -23);
  assert.equal(node.transform.rotation.y, -23*(Math.PI/180));
});

test('toolbar zero step and disabled snap preserve free gestures and placements', () => {
  const ui = uiFixture(), node = ui.drop('rect', 200, 200);
  const step = ui.doc.querySelector('#rotation-snap-step'); step.value = '0'; step.onchange();
  ui.choose('rotate'); ui.pointer(ui.canvas, 'pointerdown', 240, 200);
  ui.pointer(ui.doc, 'pointermove', 230, 220); ui.pointer(ui.doc, 'pointerup', 230, 220);
  close(angle(node), Math.atan2(20, 30)*180/Math.PI);
  ui.doc.querySelector('#move-snap').onclick();
  assert.equal(ui.state.readEditorSettings().snapEnabled, false);
  const free = ui.drop('circle', 123, 237); assert.deepEqual(xy(free), [123, 237]);
  ui.choose('move'); ui.pointer(ui.canvas, 'pointerdown', 123, 237);
  ui.pointer(ui.doc, 'pointermove', 126, 232); ui.pointer(ui.doc, 'pointerup', 126, 232);
  assert.deepEqual(xy(free), [126, 232]);
  step.value = '15'; step.onchange(); ui.choose('rotate');
  ui.pointer(ui.canvas, 'pointerdown', 146, 232); ui.pointer(ui.doc, 'pointermove', 146, 239);
  ui.pointer(ui.doc, 'pointerup', 146, 239); close(angle(free), Math.atan2(7, 20)*180/Math.PI);
});

test('actual paste and duplicate controls snap roots but preserve child geometry', () => {
  const ui = uiFixture(), node = ui.drop('rect', 100, 100);
  ui.state.moveNode(node, { x: 103, y: 107 });
  const child = ui.state.addNode('circle', {}, node); ui.state.moveNode(child, { x: 3, y: 7 });
  ui.state.selectNode(node); ui.api.refresh();
  ui.doc.querySelector('#selection-c').onclick(); ui.doc.querySelector('#selection-v').onclick();
  const pasted = ui.state.selection; assert.deepEqual(xy(pasted), [120, 130]); assert.deepEqual(xy(pasted.children[0]), [3, 7]);
  ui.state.moveNode(pasted, { x: 123, y: 137 }); ui.doc.querySelector('#selection-d').onclick();
  assert.deepEqual(xy(ui.state.selection), [140, 160]);
  ui.doc.querySelector('#move-snap').onclick(); ui.state.moveNode(ui.state.selection, { x: 143, y: 167 });
  ui.doc.querySelector('#selection-d').onclick(); assert.deepEqual(xy(ui.state.selection), [163, 187]);
});

test('snapped placement and settings undo redo use complete project snapshots', () => {
  const state = createEditorState(), node = state.addNode('rect'), history = createHistory();
  state.moveNode(node, { x: 13, y: 27 }); const before = JSON.stringify(serializeScene(state.root));
  state.moveNode(node, { x: 37, y: -23 }, true); const after = JSON.stringify(serializeScene(state.root));
  history.record(before, after);
  assert.deepEqual(xy(deserializeScene(history.undo(), make).children[0]), [13, 27]);
  assert.deepEqual(xy(deserializeScene(history.redo(), make).children[0]), [40, -20]);
  state.setEditorSettings({ gridSize: 4, rotationStep: 0 }); const settings = JSON.stringify(serializeScene(state.root));
  history.record(after, settings); assert.equal(history.undo(), after); assert.equal(history.redo(), settings);
});

test('group gesture API snaps each selected local origin and preserves native Y', () => {
  const state = createEditorState(); state.setEditorSettings({ nodeSnapThreshold: 0 });
  const a = state.addNode('rect'), b = state.addNode('circle');
  state.moveNode(a, { x: 13, y: 27 }); state.moveNode(b, { x: 36, y: 42 });
  const poses = [a,b].map(node => ({ node, parent: new Matrix(), matrix: new Matrix().translate(...xy(node)), rotation: 0, scale: { x: 1, y: 1, z: 1 } }));
  transformGroup(state, poses, { x: 0, y: 0 }, { dx: 3, dy: -1, placement: true });
  assert.deepEqual([xy(a),xy(b)], [[20,30],[40,40]]);
});

test('editor choices never quantize runtime movement collision rules or rendering', () => {
  const state = createEditorState(), node = state.addNode('rect', { x: 100, y: 100 });
  node.id = 'mover'; state.addNode('circle', { x: 130, y: 100 }).id = 'other';
  // Editor creation already admits projected placement into the native model.
  const projectedPosition=n=>[n.transform.position.x,-n.transform.position.z];
  state.addRule(node, { id: 'glide', when: { kind: 'worldStart' }, then: { kind: 'moveBy', dx: 23, dz: 7, seconds: 1, easing: 'linear' } });
  const source = serializeScene(state.root), worlds = [deserializeScene(source, make), deserializeScene(source, make)];
  setEditorSettings(worlds[1], { snapEnabled: false, gridSize: 3, rotationStep: 0 });
  const records = [[], []];
  const renderers = records.map(log => createRenderer2D({ width: 800, height: 600,
    getContext: () => new Proxy({}, { get: (_, name) => (...args) => { log.push([name, ...args]); } }) }));
  worlds.forEach(root => runRules(root, collectTouches(root), true));
  for (const dt of [0, .25, .25, .5]) {
    worlds.forEach((root,i) => { update(root, dt); const pairs = collectTouches(root); runRules(root, pairs, false, undefined, dt); renderers[i].draw(root); });
    assert.deepEqual(serializeScene(worlds[0]).world, serializeScene(worlds[1]).world);
    assert.deepEqual(records[0], records[1]);
  }
  assert.deepEqual(projectedPosition(worlds[0].children[0]), [123, 93]); assert.deepEqual(serializeScene(state.root), source);
  // Pause and Stop use the unchanged scheduler; no editor quantizer runs per frame.
  let frame; const runtime = deserializeScene(source, make);
  runRules(runtime, [], true);
  const loop = createLoop({ update: dt => update(runtime, dt), draw() {}, requestFrame: fn => { frame = fn; return 1; }, cancelFrame() {} });
  loop.start(); frame(0); frame(250); const position = projectedPosition(runtime.children[0]);
  loop.pause(); frame(5000); assert.deepEqual(projectedPosition(runtime.children[0]), position);
  loop.resume(); frame(6000); frame(6250); close(runtime.children[0].transform.position.x, 111.5);
  loop.stop(); frame(9000); close(runtime.children[0].transform.position.x, 111.5);
});

/**
 * Group inspector regression coverage exercises production handlers, not a second UI.
 * Stable IDs address logic copies; position edits use the established outer roots.
 */
function groupFixture() {
  const ui = uiFixture();
  const a = ui.state.addNode('rect', { x: 100, y: 100 });
  const b = ui.state.addNode('rect', { x: 250, y: 180 });
  const c = ui.state.addNode('circle', { x: 400, y: 250 });
  a.name = 'First'; b.name = 'Second'; c.name = 'Third';
  ui.state.selectNodes([a, b, c]); ui.api.refresh();
  const click = label => {
    const button = ui.doc.querySelector('#inspector').all().find(n => n.tagName === 'button' && n.textContent === label);
    assert.ok(button, 'Missing control: ' + label); button.onclick();
  };
  return { ...ui, a, b, c, ids: [a.id, b.id, c.id], click };
}

test('group inspector selection presents honest union and relative move controls', () => {
  const ui = groupFixture();
  assert.deepEqual(ui.state.selectionNodes, [ui.a, ui.b, ui.c]);
  assert.equal(ui.doc.querySelector('#tree').all().filter(n => n.attrs['aria-pressed'] === 'true').length, 3);
  assert.ok(ui.field('Move group X by')); assert.ok(ui.field('Move group Y by'));
  assert.equal(ui.field('X'), undefined); assert.equal(ui.field('Name'), undefined);
  const text = ui.doc.querySelector('#inspector').textContent;
  assert.match(text, /union/); assert.match(text, /first available copy/); assert.match(text, /missing items are skipped/);
  assert.equal(ui.a.name, 'First'); assert.equal(ui.b.name, 'Second');
});

for (const delta of [{ x: -13.25, y: 7.125 }, { x: 0.1, y: -0.5 }, { x: -100, y: -200 }]) {
  test('group delta preserves every offset without collapsing: ' + JSON.stringify(delta), () => {
    const ui = groupFixture(), before = [ui.a, ui.b, ui.c].map(xy);
    assert.equal(ui.state.shiftSelection(delta), true);
    for (const [index, node] of [ui.a, ui.b, ui.c].entries()) {
      close(node.transform.position.x, before[index][0] + delta.x);
      close(-node.transform.position.z, before[index][1] + delta.y);
    }
    close(ui.b.transform.position.x - ui.a.transform.position.x, before[1][0] - before[0][0]);
    assert.notDeepEqual(xy(ui.a), xy(ui.b));
  });
}

test('actual group delta fields commit once on change, reset, and match code API', () => {
  const ui = groupFixture(), x = ui.field('Move group X by');
  assert.equal(x.oninput, undefined); x.value = '-3.75'; x.onchange();
  assert.deepEqual([xy(ui.a), xy(ui.b), xy(ui.c)], [[96.25,100],[246.25,180],[396.25,250]]);
  assert.equal(x.value, '0');
  const y = ui.field('Move group Y by'); y.value = '2.125'; y.onchange();
  assert.equal(ui.state.shiftSelection({ x: 3.75, y: -2.125 }), true);
  assert.deepEqual([xy(ui.a), xy(ui.b), xy(ui.c)], [[100,100],[250,180],[400,250]]);
  const before = serializeScene(ui.state.root);
  assert.equal(ui.state.shiftSelection({ x: Infinity, y: 0 }), false);
  assert.deepEqual(serializeScene(ui.state.root), before);
});

test('group delta edits only outer roots in each parent local frame and preserves native Y', () => {
  const state = createEditorState(); state.setEditorSettings({ nodeSnapThreshold: 0 });
  const parent = state.addNode('rect', { x: 100, y: 100 });
  const child = state.addNode('circle', { x: 20, y: 30 }, parent);
  const otherParent = state.addNode('rect'); state.rotateNode(otherParent, 90); state.scaleNode(otherParent, 2, -1);
  const cousin = state.addNode('circle', { x: -20, y: 40 }, otherParent);
  cousin.transform.position.y = 9;
  state.selectNodes([parent, child, cousin]);
  assert.equal(state.shiftSelection({ x: -1.5, y: 3.25 }), true);
  assert.deepEqual(xy(parent), [98.5,103.25]); assert.deepEqual(xy(child), [20,30]);
  assert.deepEqual(xy(cousin), [-21.5,43.25]); assert.equal(cousin.transform.position.y, 9);
});

test('actual group Move still snaps each root using project grid settings', () => {
  const ui = groupFixture(); ui.state.selectNodes([ui.a,ui.b]); ui.api.refresh();
  ui.state.setEditorSettings({ gridSize: 16 }); ui.choose('move');
  ui.pointer(ui.canvas, 'pointerdown', 100, 100);
  ui.pointer(ui.doc, 'pointermove', 107, 93); ui.pointer(ui.doc, 'pointerup', 107, 93);
  assert.deepEqual([xy(ui.a),xy(ui.b)], [[112,96],[256,176]]);
  ui.state.setEditorSettings({ snapEnabled: false });
  ui.state.shiftSelection({ x: -0.5, y: 1.25 }, true);
  assert.deepEqual([xy(ui.a),xy(ui.b)], [[111.5,97.25],[255.5,177.25]]);
});

test('group behavior controls add independent copies and runtime moves each owner', () => {
  const ui = groupFixture(); ui.click('Attach Drift to all');
  const nodes = [ui.a,ui.b,ui.c];
  assert.notEqual(ui.a.behaviors.drift, ui.b.behaviors.drift);
  assert.notEqual(ui.b.behaviors.drift, ui.c.behaviors.drift);
  const before = nodes.map(xy); update(ui.state.root, 0.5);
  nodes.forEach((node,i) => assert.deepEqual(xy(node), [before[i][0]+40,before[i][1]+22.5]));
  const input = ui.field('Drift vx'); assert.equal(input.oninput, null); input.value = '-12.5'; input.onchange();
  nodes.forEach(node => assert.equal(node.behaviors.drift.vx, -12.5));
});

test('group behavior union edits preserve differing siblings and skip missing copies', () => {
  const ui = groupFixture();
  ui.state.attachBehavior(ui.a, { kind: 'drift', vx: 10, vy: 20 });
  ui.state.attachBehavior(ui.b, { kind: 'drift', vx: -5, vy: -8 }); ui.api.refresh();
  const first = ui.state.readInspectorGroup(ui.ids); first.behaviors.drift.vx = 999;
  assert.equal(ui.a.behaviors.drift.vx, 10);
  const input = ui.field('Drift vx'); input.value = '7.5'; input.onchange();
  assert.deepEqual(ui.a.behaviors.drift, { kind: 'drift', vx: 7.5, vy: 20 });
  assert.deepEqual(ui.b.behaviors.drift, { kind: 'drift', vx: 7.5, vy: -8 }); assert.equal(ui.c.behaviors, undefined);
  ui.click('Remove Drift'); assert.equal(ui.a.behaviors, undefined); assert.equal(ui.b.behaviors, undefined);
  assert.equal(ui.c.behaviors, undefined);
});

test('group rule controls add independent owner rules and each fires at runtime', () => {
  const ui = groupFixture(); ui.click('Add rule');
  const [a,b,c] = [ui.a,ui.b,ui.c].map(node => node.rules[0]);
  assert.notEqual(a,b); assert.notEqual(a.when,b.when); assert.notEqual(a.then,b.then);
  assert.equal(new Set([a.id,b.id,c.id]).size, 3);
  const before = ui.state.readInspectorGroup(ui.ids).rules[0];
  const next = { ...before, when: { kind: 'worldStart' }, then: { kind: 'changeColor', color: '#123456' } };
  assert.equal(ui.state.editInspectorGroup(ui.ids, 'editRule', 0, next, before), true);
  const preview = deserializeScene(serializeScene(ui.state.root), make);
  preview.children.forEach(node => { node.shape.color = '#ffffff'; });
  runRules(preview, [], true);
  preview.children.forEach(node => assert.equal(node.shape.color, '#123456'));
  assert.deepEqual([ui.a.rules[0].id,ui.b.rules[0].id,ui.c.rules[0].id], [a.id,b.id,c.id]);
});

test('actual shared rule setting edits every slot copy and preserves other settings', () => {
  const ui = groupFixture();
  [ui.a,ui.b].forEach((node,i) => ui.state.addRule(node, { when: { kind: 'every', seconds: i+1 }, then: { kind: 'push', vx: i+10, vy: i+20 } }));
  ui.api.refresh();
  const vx = ui.field('vx'); vx.value = '-2.5'; vx.onchange();
  assert.equal(ui.a.rules[0].then.vx, -2.5); assert.equal(ui.b.rules[0].then.vx, -2.5);
  assert.equal(ui.a.rules[0].then.vy, 20); assert.equal(ui.b.rules[0].then.vy, 21);
  assert.equal(ui.a.rules[0].when.seconds, 1); assert.equal(ui.b.rules[0].when.seconds, 2);
  assert.equal(ui.c.rules, undefined);
  ui.click('Remove rule'); assert.equal(ui.a.rules, undefined); assert.equal(ui.b.rules, undefined); assert.equal(ui.c.rules, undefined);
});

test('group API rejects invalid edits atomically and leaves unrelated data intact', () => {
  const ui = groupFixture(); ui.a.tags = ['friend'];
  ui.state.editInspectorGroup(ui.ids, 'addBehavior', null, { kind: 'drift', vx: 1, vy: 2 });
  const before = serializeScene(ui.state.root), prior = ui.a.behaviors;
  assert.equal(ui.state.editInspectorGroup(ui.ids, 'addRule', null, { when: { kind: 'worldStart' }, then: { kind: 'changeColor', color: 'bad' } }), false);
  assert.deepEqual(serializeScene(ui.state.root), before); assert.equal(ui.a.behaviors, prior);
  assert.equal(ui.state.editInspectorGroup([...ui.ids,'missing'], 'removeBehavior', 'drift'), false);
  assert.deepEqual(serializeScene(ui.state.root), before);
});

for (const operation of ['delta', 'addBehavior', 'editBehavior', 'removeBehavior', 'addRule', 'editRule', 'removeRule']) {
  test('one group history step restores all and redo reapplies: ' + operation, () => {
    const ui = groupFixture(), state = ui.state, history = createHistory();
    state.editInspectorGroup(ui.ids, 'addBehavior', null, { kind: 'drift', vx: 1, vy: 2 });
    state.editInspectorGroup(ui.ids, 'addRule', null, { when: { kind: 'worldStart' }, then: { kind: 'changeColor', color: '#123456' } });
    const before = JSON.stringify(serializeScene(state.root));
    const sample = state.readInspectorGroup(ui.ids);
    if (operation === 'delta') state.shiftSelection({ x: -2.5, y: 3.125 });
    if (operation === 'addBehavior') state.editInspectorGroup(ui.ids, operation, null, { kind: 'pulse', speed: 1, amount: 0.2 });
    if (operation === 'editBehavior') state.editInspectorGroup(ui.ids, operation, 'drift', { ...sample.behaviors.drift, vx: 20 }, sample.behaviors.drift);
    if (operation === 'removeBehavior') state.editInspectorGroup(ui.ids, operation, 'drift');
    if (operation === 'addRule') state.editInspectorGroup(ui.ids, operation, null, { when: { kind: 'worldStart' }, then: { kind: 'stop' } });
    if (operation === 'editRule') state.editInspectorGroup(ui.ids, operation, 0, { ...sample.rules[0], then: { kind: 'changeColor', color: '#abcdef' } }, sample.rules[0]);
    if (operation === 'removeRule') state.editInspectorGroup(ui.ids, operation, 0);
    const after = JSON.stringify(serializeScene(state.root)); assert.notEqual(after,before);
    history.record(before, after); assert.equal(history.undo(), before); assert.equal(history.canUndo, false);
    assert.equal(history.redo(), after); assert.equal(history.canRedo, false);
    assert.deepEqual(serializeScene(deserializeScene(after, make)), JSON.parse(after));
  });
}

test('single-node inspector retains absolute coordinates names and immediate logic fields', () => {
  const ui = groupFixture(); ui.state.selectNode(ui.a); ui.api.refresh();
  assert.equal(ui.field('Move group X by'), undefined);
  const x = ui.field('X'); x.value = '-1.25'; x.oninput(); assert.deepEqual(xy(ui.a), [-1.25,100]);
  assert.deepEqual(xy(ui.b), [250,180]);
  const name = ui.field('Name'); name.value = 'Only first'; name.oninput(); assert.equal(ui.a.name,'Only first'); assert.equal(ui.b.name,'Second');
  ui.click('Attach Drift'); const vx = ui.field('Drift vx'); assert.equal(typeof vx.oninput,'function');
  vx.value = '3.25'; vx.oninput(); assert.equal(ui.a.behaviors.drift.vx,3.25); assert.equal(ui.b.behaviors,undefined);
});

test('group edits round trip without changing schema or untouched older input', () => {
  const ui = groupFixture(), old = serializeScene(ui.state.root), original = JSON.stringify(old);
  ui.state.shiftSelection({ x: -1.25, y: 2.5 });
  ui.click('Attach Pulse to all'); ui.click('Add rule');
  const project = serializeScene(ui.state.root);
  assert.equal(project.schemaVersion, old.schemaVersion); assert.equal(JSON.stringify(old), original);
  assert.deepEqual(serializeScene(deserializeScene(project, make)), project);
  assert.deepEqual(serializeScene(deserializeScene(old, make)), old);
  assert.deepEqual(project.world.children.map(node => node.name), ['First','Second','Third']);
});


/** Exercise the real action selector and factor controls, not a substitute API. */
test('scale by visual controls share factors by default and expose separate XZ', () => {
  const errors = [], ui = uiFixture(undefined, errors), node = ui.activate('rect');
  ui.state.addRule(node, { id: 'scale-ui', when: { kind: 'worldStart' }, then: { kind: 'stop' } });
  ui.api.refresh();
  const select = label => ui.doc.querySelector('#inspector').all().find(n => n.tagName === 'label'
    && n.children[0] === label)?.children.find(n => n.tagName === 'select');
  const then = select('Then');
  const names = then.children.map(option => option.value);
  assert.equal(names[names.indexOf('scaleTo') + 1], 'scaleBy');
  then.value = 'scaleBy'; then.onchange();
  assert.deepEqual(node.rules[0].then, { kind: 'scaleBy', x: 1, z: 1, seconds: 1, easing: 'linear' });
  const factor = ui.field('Factor'); factor.value = '1.5'; factor.oninput();
  assert.deepEqual([node.rules[0].then.x, node.rules[0].then.z], [1.5, 1.5]);
  for (const value of ['0', '-2']) {
    const bad = ui.field('Factor'); bad.value = value; bad.oninput();
    assert.match(errors.at(-1), /Scale by factor X must be a finite positive number greater than zero/);
    assert.equal(node.rules[0].then.x, 1.5);
  }
  const toggle = ui.field('Separate factors'); toggle.checked = true; toggle.emit('change');
  const x = ui.field('Factor X'); x.value = '2'; x.oninput();
  const y = ui.field('Factor Z'); y.value = '0.5'; y.oninput();
  assert.deepEqual([node.rules[0].then.x, node.rules[0].then.z], [2, 0.5]);
  const seconds = ui.field('Seconds'); seconds.value = '2'; seconds.oninput();
  const easing = select('Easing'); easing.value = 'ease-in'; easing.onchange();
  const saved = serializeScene(ui.state.root), play = deserializeScene(saved, make);
  runRules(play, [], true); update(play, 1);
  assert.deepEqual(play.children[0].transform.scale, { x: 1.25, y: 1, z: 0.875 });
  assert.deepEqual(serializeScene(deserializeScene(saved, make)), saved);
});


test('separate scale factors can return immediately to the uniform field', () => {
  const ui = uiFixture(), node = ui.activate('rect');
  ui.state.addRule(node, { when: { kind: 'worldStart' }, then: { kind: 'scaleBy', x: 2, z: 3, seconds: 1, easing: 'linear' } });
  ui.api.refresh(); const toggle = ui.field('Separate factors');
  toggle.checked = false; toggle.emit('change');
  assert.equal(ui.field('Factor').value, 2);
  assert.equal(ui.field('Factor X'), undefined);
  assert.deepEqual([node.rules[0].then.x, node.rules[0].then.z], [2, 2]);
});

/** Creation workshop contracts use actual editor pointer handlers and shared math. */
function magneticFixture(hooks = {}) {
  const ui = uiFixture(undefined, [], hooks);
  const target = ui.state.addNode('rect', { x: 100, y: 100 }); target.id = 'target';
  const moving = ui.state.addNode('rect', { x: 400, y: 300 }); moving.id = 'moving';
  ui.state.setEditorSettings({ nodeSnapThreshold: 6 });
  ui.state.selectNode(moving); ui.api.refresh();
  return { ...ui, target, moving };
}

for (const [x, expected, anchor] of [[204,200,150], [104,100,50], [154,150,100]]) {
  test('nearest world anchors resolve edges and centers: ' + x, () => {
    const { state, moving } = magneticFixture();
    state.moveNode(moving, { x, y: 300 }, true);
    close(moving.transform.position.x, expected);
    assert.equal(state.snapGuides.find(g => g.axis === 'x').value, anchor);
    assert.equal(state.snapGuides.find(g => g.axis === 'x').targetId, 'target');
  });
}

for (const distance of [0, 1, 5.999, 6, 6.001, -6, -6.001]) {
  test('node threshold is inclusive in world units: ' + distance, () => {
    const node = new Node('Moving'); node.shape = { kind:'rect', w:2, h:2 }; node.id='moving';
    const target = new Node('Target'); target.shape = { kind:'rect', w:2, h:2 }; target.id='target';
    const row = { node:target, matrix:{a:1,b:0,c:0,d:1,e:100,f:100} };
    // A zero-size probe makes every source anchor identical.
    const point = { left:99-distance,right:99-distance,top:0,bottom:0 };
    const result = snapBounds(point,[row],node,6);
    const nearest = Math.min(...[99,100,101].map(x=>Math.abs(x-point.left)));
    assert.equal(result.guides.some(g=>g.axis==='x'), nearest<=6);
    if(nearest<=6) close(Math.abs(result.dx),nearest);
  });
}

test('equidistant candidates use node id then target and moving anchor order', () => {
  const moving = new Node('Probe'); moving.id='moving';
  const makeRow = (id,x) => { const node=new Node(id); node.id=id; node.shape={kind:'rect',w:2,h:2};
    return {node,matrix:{a:1,b:0,c:0,d:1,e:x,f:100}}; };
  const a=makeRow('a',96),z=makeRow('z',104),box={left:100,right:100,top:0,bottom:0};
  for(const rows of [[z,a],[a,z]]) {
    const result=snapBounds(box,rows,moving,6);
    assert.equal(result.guides[0].targetId,'a'); assert.equal(result.dx,-3);
  }
});

test('descendants and every other moving root are excluded as targets', () => {
  const {state,moving,target}=magneticFixture();
  const child=state.addNode('rect',{},moving); child.id='child';
  const rows=worldEntries(state.root).filter(row=>row.node!==target);
  assert.deepEqual(snapBounds(nodeBounds(rows.find(r=>r.node===moving)),rows,moving,100).guides,[]);
  const all=worldEntries(state.root);
  assert.deepEqual(snapBounds(nodeBounds(all.find(r=>r.node===moving)),all,moving,1000,false,[target]).guides,[]);
});

for (const [parentAngle,nodeAngle,sx,sy] of [[0,45,2,.5],[60,35,2,.5],[-25,-70,-1.5,3]]) {
  test('composed AABBs snap rotated scaled parented nodes: '+[parentAngle,nodeAngle,sx,sy],()=>{
    const state=createEditorState(); state.setEditorSettings({snapEnabled:false});
    const parent=state.addNode('rect',{x:210,y:120}); state.rotateNode(parent,parentAngle); state.scaleNode(parent,sx,sy);
    const node=state.addNode('rect',{x:30,y:40},parent); state.rotateNode(node,nodeAngle);
    const rows=worldEntries(state.root),row=rows.find(r=>r.node===node),box=nodeBounds(row);
    const target=new Node('Attractor'); target.id='a'; target.shape={kind:'rect',w:2,h:2};
    const attraction={node:target,matrix:{a:1,b:0,c:0,d:1,e:box.right+4,f:10000}};
    state.setEditorSettings({snapEnabled:true,nodeSnapThreshold:3,gridSize:.0001});
    const resolved=snapNodePlacement(state.root,node,{x:30,y:40},{entries:[row,attraction]});
    const worldX=row.parent.a*resolved.position.x+row.parent.c*resolved.position.y+row.parent.e;
    close(worldX,row.matrix.e+3); assert.equal(resolved.guides[0].value,box.right+3);
    // Independent corner expansion agrees with the shared rect AABB.
    const m=row.matrix,w=node.shape.w/2,h=node.shape.h/2;
    const corners=[[-w,-h],[-w,h],[w,-h],[w,h]].map(([x,y])=>({x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f}));
    close(box.left,Math.min(...corners.map(p=>p.x))); close(box.bottom,Math.max(...corners.map(p=>p.y)));
  });
}

test('held Control suppresses node guides during actual Move but retains grid',()=>{
  const ui=magneticFixture(); ui.choose('move'); ui.pointer(ui.canvas,'pointerdown',400,300);
  ui.doc.emit('pointermove',{clientX:204,clientY:300,ctrlKey:false});
  assert.equal(ui.moving.transform.position.x,200); assert.ok(ui.api.snapEvidence.guides.length);
  ui.doc.emit('pointermove',{clientX:204,clientY:300,ctrlKey:true});
  assert.deepEqual(ui.api.snapEvidence.guides,[]); assert.equal(ui.moving.transform.position.x,200);
  ui.doc.emit('pointermove',{clientX:206,clientY:300,ctrlKey:true}); assert.equal(ui.moving.transform.position.x,210);
  ui.doc.emit('pointermove',{clientX:206,clientY:300,ctrlKey:false}); assert.equal(ui.moving.transform.position.x,200);
  ui.pointer(ui.doc,'pointerup',206,300); assert.equal(ui.api.snapEvidence.active,false);
});

test('snap-on-create uses same targets and suppression API as Move',()=>{
  const {state}=magneticFixture();
  const snapped=state.addNode('rect',{x:204,y:800}); close(snapped.transform.position.x,200);
  const free=state.addNode('rect',{x:206,y:1000},state.root,{suppressed:true}); close(free.transform.position.x,210);
  state.moveNode(free,{x:204,y:1000},true); close(free.transform.position.x,200);
});

test('many magnetic samples stay inside one actual drag workspace transaction',()=>{
  const history=createHistory(); let before,ui,begins=0,ends=0;
  ui=magneticFixture({beginGesture(){begins++;before=JSON.stringify(serializeScene(ui.state.root));},
    endGesture(){ends++;history.record(before,JSON.stringify(serializeScene(ui.state.root)));}});
  ui.choose('move'); ui.pointer(ui.canvas,'pointerdown',400,300);
  for(const x of [230,211,206,204,201]) ui.pointer(ui.doc,'pointermove',x,300);
  assert.equal(history.canUndo,false); assert.equal(begins,1);
  ui.pointer(ui.doc,'pointerup',204,300); assert.equal(ends,1);
  const after=JSON.stringify(serializeScene(ui.state.root)); assert.notEqual(before,after);
  assert.equal(history.undo(),before); assert.equal(history.canUndo,false); assert.equal(history.redo(),after);
});

for(const size of [1,2.5,10,32,100]) {
  for(const [u,v] of [[0,0],[1,0],[0,1],[-3,2],[7,-5],[.25,-.75]]) {
    test('diamond forward and inverse mapping '+[size,u,v],()=>{
      const point=latticeToWorld({u,v},size),back=worldToLattice(point,size);
      close(back.u,u);close(back.v,v);
      assert.deepEqual(snapGridPoint(point,size,'isometric'),latticeToWorld({u:Math.round(u),v:Math.round(v)},size));
    });
  }
  test('isometric create and parented Move settle on world intersections '+size,()=>{
    const state=createEditorState();state.setEditorSettings({snapEnabled:false});
    const parent=state.addNode('rect',{x:13,y:27});state.rotateNode(parent,33);state.scaleNode(parent,2,.7);
    state.setEditorSettings({snapEnabled:true,gridType:'isometric',gridSize:size,nodeSnapThreshold:0});
    const node=state.addNode('circle',{x:17.25,y:-31.75},parent);
    const checkNode=()=>{const m=worldEntries(state.root).find(r=>r.node===node).matrix;
      const p=worldToLattice({x:m.e,y:m.f},size);close(p.u,Math.round(p.u));close(p.v,Math.round(p.v));};
    checkNode();state.moveNode(node,{x:-12.4,y:45.6},true);checkNode();
    const saved=serializeScene(state.root);assert.deepEqual(serializeScene(deserializeScene(saved,make)),saved);
  });
  test('square quantizer unchanged '+size,()=>{
    for(const point of [{x:17.25,y:-31.75},{x:0,y:0},{x:-5,y:5}])
      assert.deepEqual(snapGridPoint(point,size),{x:Math.round(point.x/size)*size||0,y:Math.round(point.y/size)*size||0});
  });
}

test('actual grid type and threshold controls have code parity and deterministic roundtrip',()=>{
  const ui=magneticFixture(),type=ui.doc.querySelector('#grid-type'),threshold=ui.doc.querySelector('#node-snap-threshold');
  type.value='isometric';type.onchange();threshold.value='0';threshold.onchange();
  assert.equal(ui.state.readEditorSettings().gridType,'isometric');
  assert.equal(ui.state.readEditorSettings().nodeSnapThreshold,0);
  const created=ui.drop('circle',337,251),lattice=worldToLattice({x:created.transform.position.x,y:-created.transform.position.z},10);
  close(lattice.u,Math.round(lattice.u));close(lattice.v,Math.round(lattice.v));
  ui.choose('move');ui.pointer(ui.canvas,'pointerdown',created.transform.position.x,-created.transform.position.z);
  ui.pointer(ui.doc,'pointermove',352,267);ui.pointer(ui.doc,'pointerup',352,267);
  const final=worldToLattice({x:created.transform.position.x,y:-created.transform.position.z},10);close(final.u,Math.round(final.u));close(final.v,Math.round(final.v));
  const source=serializeScene(ui.state.root);assert.deepEqual(serializeScene(deserializeScene(source,make)),source);
});

test('absent new settings mean square and modest node threshold without moving old data',()=>{
  const state=createEditorState(),node=state.addNode('rect');state.moveNode(node,{x:13,y:27});
  const old=serializeScene(state.root);delete old.editorSettings.gridType;delete old.editorSettings.nodeSnapThreshold;
  const source=JSON.stringify(old),loaded=deserializeScene(old,make);
  assert.equal(JSON.stringify(old),source);assert.deepEqual(xy(loaded.children[0]),[13,27]);
  assert.equal(readEditorSettings(loaded).gridType,'square');assert.equal(readEditorSettings(loaded).nodeSnapThreshold,6);
});

for(const patch of [{gridType:'hexagonal'},{gridType:null},{nodeSnapThreshold:-1},{nodeSnapThreshold:Infinity}])
  test('invalid new snap settings are atomic '+JSON.stringify(patch),()=>{
    const state=createEditorState(),before=serializeScene(state.root);
    assert.equal(state.setEditorSettings(patch),false);assert.deepEqual(serializeScene(state.root),before);
  });

test('node anchors take precedence over iso only on attracted axes; rotation remains independent',()=>{
  const ui=magneticFixture();ui.state.setEditorSettings({gridType:'isometric',rotationStep:15});
  ui.state.moveNode(ui.target,{x:103,y:101});ui.state.moveNode(ui.moving,{x:207,y:400},true);
  close(ui.moving.transform.position.x,203);ui.state.rotateNode(ui.moving,23,true);close(angle(ui.moving),30);
  const saved=serializeScene(ui.state.root);assert.deepEqual(serializeScene(deserializeScene(saved,make)),saved);
});

/** The visual controls invoke the same catalog and geometry APIs as code. */
test('actual catalog restore control is one non-destructive workspace edit',()=>{
  let changes=0;const ui=uiFixture(undefined,[],{changed(){changes++;}});
  const asset=importAsset(ui.state.root,'First','data:image/png;base64,AAAA');
  replaceAsset(ui.state.root,asset.id,'data:image/png;base64,BBBB','Second');
  replaceAsset(ui.state.root,asset.id,'data:image/png;base64,CCCC','Third');ui.api.refresh();
  const control=ui.doc.querySelector('#asset-list').all().find(n=>n.tagName==='button'&&n.textContent==='Restore snapshot 1: First');
  assert.ok(control);assert.equal(control.disabled,false);control.onclick();
  assert.equal(changes,1);assert.equal(ui.state.root.assets[0].id,asset.id);
  assert.equal(ui.state.root.assets[0].name,'First');
  assert.deepEqual(listAssetVersions(ui.state.root,asset.id).map(s=>s.name),['First','Second','Third']);
});

test('active magnetic guides render at the snapped world anchor through the camera',()=>{
  const ui=magneticFixture();ui.choose('move');ui.pointer(ui.canvas,'pointerdown',400,300);
  ui.pointer(ui.doc,'pointermove',204,300);
  const calls=[],ctx=new Proxy({}, {get:(_,key)=>(...args)=>calls.push([key,...args])});
  ui.api.drawSelection(ctx);
  assert.ok(calls.some(([kind,x,y])=>kind==='moveTo'&&x===150&&y===0));
  assert.ok(calls.some(([kind,x,y])=>kind==='lineTo'&&x===150&&y===ui.canvas.height));
  assert.ok(ui.api.snapEvidence.guides.some(g=>g.value===150));
  ui.pointer(ui.doc,'pointerup',204,300);assert.deepEqual(ui.api.snapEvidence.guides,[]);
});

test('isometric overlay draws two diagonal line families without changing square rendering',()=>{
  const ui=uiFixture(),calls=[],ctx=new Proxy({}, {get:(_,key)=>(...args)=>calls.push([key,...args])});
  ui.api.drawSelection(ctx);assert.equal(calls.filter(c=>c[0]==='lineTo').length,0);
  ui.state.setEditorSettings({gridType:'isometric',gridSize:32});ui.api.drawSelection(ctx);
  const segments=[];for(let i=1;i<calls.length;i++)if(calls[i][0]==='lineTo'&&calls[i-1][0]==='moveTo')segments.push([calls[i][1]-calls[i-1][1],calls[i][2]-calls[i-1][2]]);
  assert.ok(segments.some(([x,y])=>Math.abs(y/x-.5)<1e-10));
  assert.ok(segments.some(([x,y])=>Math.abs(y/x+.5)<1e-10));
});

test('magnetic placement replay is deterministic with stable candidate identities',()=>{
  function replay(){const ui=magneticFixture();for(const point of [{x:204,y:300},{x:106,y:104},{x:154,y:206}])ui.state.moveNode(ui.moving,point,true);
    return JSON.stringify({position:ui.moving.transform.position,guides:ui.state.snapGuides});}
  assert.equal(replay(),replay());
});

/** Mounted absolute fields retain native depth while editing the native plane. */
test('mounted native XYZ and scale controls retain independent depth channels',()=>{
  const ui=uiFixture(),node=ui.drop('rect',100,120);
  ui.state.setNodeDepth(node,7);node.transform.scale.y=4;
  ui.state.scaleNode(node,2,3);ui.api.refresh();
  assert.equal(Number(ui.field('Y').value),7);
  assert.equal(Number(ui.field('Z').value),-120);
  assert.equal(Number(ui.field('Scale Z').value),3);
  const x=ui.field('Scale X');x.value='5';x.oninput();
  assert.deepEqual(node.transform.scale,{x:5,y:4,z:3});
  const z=ui.field('Scale Z');z.value='6';z.oninput();
  assert.deepEqual(node.transform.scale,{x:5,y:4,z:6});
  const height=ui.field('Z');height.value='11';height.oninput();
  assert.deepEqual(node.transform.position,{x:100,y:7,z:11});
  const depth=ui.field('Y');depth.value='9';depth.oninput();
  assert.deepEqual(node.transform.position,{x:100,y:9,z:11});
});

for(const pitch of [0,.4,-.6]) test('mounted selection and movement keep the inherited native depth plane '+pitch,()=>{
 const view={x:20,y:30,zoom:2,pitch},errors=[],ui=uiFixture(view,errors),s=ui.state;
 s.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
 const parent=s.addNode('rect'),child=s.addNode('rect',undefined,parent);
 Object.assign(parent.transform.position,{x:100,y:7,z:-80});parent.transform.rotation.y=.3;parent.transform.scale.x=-1.2;parent.transform.scale.z=.8;
 Object.assign(child.transform.position,{x:30,y:13,z:-20});child.transform.rotation.y=-.2;
 const base=composeWorldTransform([1,0,0,1,0,0],s.root.transform),pw=composeWorldTransform(base,parent.transform);
 const world=composeWorldTransform(pw,child.transform),m=projectWorldTransform(world,pitch),p=projectWorldTransform(pw,pitch);
 const plane=Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,p[i]]));
 if(pitch!==0)plane.f=Math.sin(pitch)*worldTransformAffine(world)[7]-Math.cos(pitch)*worldTransformAffine(pw)[11];
 const x=m[4]*view.zoom+view.x,y=m[5]*view.zoom+view.y;
 ui.choose('select');ui.pointer(ui.canvas,'pointerdown',x,y);assert.equal(s.selection,child);
 const transforms=[],ctx=new Proxy({transform(...a){transforms.push(a);}},{get:(o,k)=>o[k]??(()=>{})});
 ui.api.drawSelection(ctx);assert.deepEqual(transforms[0],[m[0]*2,m[1]*2,m[2]*2,m[3]*2,x,y]);
 ui.choose('move');ui.pointer(ui.canvas,'pointerdown',x,y);
 const dx=((x+24-view.x)/2)-((x-view.x)/2),dy=((y+18-view.y)/2)-((y-view.y)/2);
 const expected=parentDelta(plane,m[4]+dx-plane.e,m[5]+dy-plane.f),depth=child.transform.position.y;
 ui.pointer(ui.doc,'pointermove',x+24,y+18);ui.pointer(ui.doc,'pointerup',x+24,y+18);
 assert.deepEqual(child.transform.position,{x:expected.x,y:depth,z:-expected.y});assert.deepEqual(errors,[]);
});

/** Creation uses the same root plane as rendering, not a screen XY guess. */
for(const pitch of [0,.4,-.6]) for(const door of ['drop','keyboard'])
 test('mounted palette inverts the pitched authored root '+[pitch,door],()=>{
  const view={x:20,y:30,zoom:2,pitch},errors=[],ui=uiFixture(view,errors),s=ui.state;
  s.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
  Object.assign(s.root.transform.position,{x:11,y:7,z:-13});
  s.root.transform.rotation.y=.2;s.root.transform.scale.x=1.5;s.root.transform.scale.z=.8;
  const pixel=door==='drop'?{x:254,y:192}:{x:403,y:303};
  const world=composeWorldTransform([1,0,0,1,0,0],s.root.transform);
  const [a,b,c,d,e,f]=projectWorldTransform(world,pitch);
  const expected=parentDelta({a,b,c,d},(pixel.x-view.x)/view.zoom-e,(pixel.y-view.y)/view.zoom-f);
  const node=door==='drop'?ui.drop('rect',pixel.x,pixel.y):ui.activate('rect');
  assert.deepEqual(node.transform.position,{x:expected.x,y:0,z:-expected.y});
  const m=projectWorldTransform(composeWorldTransform(world,node.transform),pitch);
  close(view.x+m[4]*view.zoom,pixel.x);close(view.y+m[5]*view.zoom,pixel.y);
  assert.deepEqual(errors,[]);
 });

test('collapsed authored root plane refuses both palette creation doors',()=>{
 const ui=uiFixture({x:0,y:0,zoom:1,pitch:.4});
 ui.state.root.transform.scale.z=0;
 const count=ui.state.listNodes().length;
 ui.drop('circle',100,120);ui.activate('rect');
 assert.equal(ui.state.listNodes().length,count);
});

/** Camera pitch changes rays, never the authored rotation/scale metric. */
for(const pitch of [0,.4,-.6]) for(const tool of ['rotate','scale'])
 test('mounted '+tool+' uses canonical inherited poses '+pitch,()=>{
  const view={x:20,y:30,zoom:2,pitch},errors=[],ui=uiFixture(view,errors),s=ui.state;
  s.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
  const parent=s.addNode('rect',{x:100,y:70}),node=s.addNode('rect',{x:30,y:40},parent);
  Object.assign(parent.transform.position,{y:13});parent.transform.rotation.y=.2;
  parent.transform.scale.x=1.5;parent.transform.scale.z=.8;
  node.transform.position.y=17;node.transform.rotation.y=.1;s.selectNode(node);ui.api.refresh();
  const row=worldEntries(s.root).find(r=>r.node===node),pivot={x:row.matrix.e,y:row.matrix.f};
  const native=composeWorldTransform(composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],s.root.transform),parent.transform),node.transform),depth=worldTransformAffine(native)[7];
  const m=projectWorldTransform(native,pitch),start={x:view.x+(m[4]+m[0]*10)*2,y:view.y+(m[5]+m[1]*10)*2};
  const end={x:start.x+13,y:start.y+19};
  const ray=p=>{const x=(p.x-view.x)/2,y=(p.y-view.y)/2;return {x,y:pitch===0?y:(y-Math.sin(pitch)*depth)/Math.cos(pitch)};};
  const a=ray(start),b=ray(end),radius=Math.hypot(a.x-pivot.x,a.y-pivot.y);
  const change=tool==='rotate'?{angle:Math.atan2(b.y-pivot.y,b.x-pivot.x)-Math.atan2(a.y-pivot.y,a.x-pivot.x)}:
   {factor:Math.max(.01,Math.hypot(b.x-pivot.x,b.y-pivot.y)/radius)};
  const expected=[],actual=[],methods=['moveNode','rotateNode','scaleNode'],probe={};
  for(const method of methods){probe[method]=(...args)=>expected.push([method,...args]);const original=s[method];s[method]=(...args)=>{actual.push([method,...args]);return original(...args);};}
  transformGroup(probe,[{...row,rotation:node.transform.rotation.y,scale:{...node.transform.scale}}],pivot,{...change,rotationGesture:tool==='rotate'});
  ui.choose(tool);ui.pointer(ui.canvas,'pointerdown',start.x,start.y);ui.pointer(ui.doc,'pointermove',end.x,end.y);ui.pointer(ui.doc,'pointerup',end.x,end.y);
  assert.deepEqual(actual,expected);assert.equal(node.transform.position.y,17);assert.deepEqual(errors,[]);
 });

/** Pitched rays invert locally; snapping still compares canonical world units. */
for(const pitch of [0,.4,-.6]) for(const gridType of ['square','isometric'])
 test('mounted pitched Move uses canonical snap targets '+[pitch,gridType],()=>{
  const view={x:20,y:30,zoom:2,pitch},errors=[],ui=uiFixture(view,errors),s=ui.state;
  s.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
  const target=s.addNode('rect',{x:100,y:100}),moving=s.addNode('rect',{x:210,y:205});
  s.root.transform.position.y=15;target.transform.position.y=-31;moving.transform.position.y=8;
  s.setEditorSettings({snapEnabled:true,nodeSnapThreshold:6,gridType,gridSize:10});s.selectNode(moving);ui.api.refresh();
  const pw=composeWorldTransform([1,0,0,1,0,0],s.root.transform),world=composeWorldTransform(pw,moving.transform),m=projectWorldTransform(world,pitch);
  const values=projectWorldTransform(pw,pitch),plane=Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
  if(pitch!==0)plane.f=Math.sin(pitch)*worldTransformAffine(world)[7]-Math.cos(pitch)*worldTransformAffine(pw)[11];
  const delta={x:-6,y:-5},x=view.x+m[4]*2,y=view.y+m[5]*2;
  const dx=(x+delta.x*2-view.x)/2-(x-view.x)/2,dy=(y+delta.y*2-view.y)/2-(y-view.y)/2;
  const candidate=parentDelta(plane,m[4]+dx-plane.e,m[5]+dy-plane.f);
  const expected=snapNodePlacement(s.root,moving,candidate,{entries:worldEntries(s.root),excludedRoots:[moving]});
  ui.choose('move');ui.pointer(ui.canvas,'pointerdown',x,y);ui.pointer(ui.doc,'pointermove',x+delta.x*2,y+delta.y*2);ui.pointer(ui.doc,'pointerup',x+delta.x*2,y+delta.y*2);
  assert.deepEqual(moving.transform.position,{x:expected.position.x,y:8,z:-expected.position.y});
  assert.deepEqual(s.snapGuides,expected.guides);assert.deepEqual(errors,[]);
 });

/** The visible diamond grid is the projection of the canonical world lattice. */
for(const pitch of [0,.4,-.6]) test('pitched authoring lattice retains exact world intersections '+pitch,()=>{
 const canvas={width:100,height:100},view={x:0,y:0,zoom:1,pitch},size=10,tilt=pitch===0?1:Math.cos(pitch),actual=[];
 const ctx=new Proxy({moveTo:(...p)=>actual.push(p),lineTo:(...p)=>actual.push(p)},{get:(o,k)=>o[k]??(()=>{})});
 drawIsometricGrid(ctx,canvas,view,size);
 const maxY=100/tilt,lowU=0,highU=Math.ceil(5+maxY/size),lowV=-5,highV=Math.ceil(maxY/size),expected=[];
 const point=(u,v)=>{const p=latticeToWorld({u,v},size);return [p.x,pitch===0?p.y:p.y*tilt];};
 for(let u=lowU;u<=highU;u++)expected.push(point(u,lowV),point(u,highV));
 for(let v=lowV;v<=highV;v++)expected.push(point(lowU,v),point(highU,v));
 assert.deepEqual(actual,expected);
});

/** Real Alt-drag parenting delegates to the native XYZ hierarchy solver. */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
 test('mounted pitched reparent preserves native world origin or rejects atomically '+[pitch,collapsed],()=>{
  const view={x:20,y:30,zoom:1,pitch},errors=[],ui=uiFixture(view,errors),s=ui.state;
  s.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
  const parent=s.addNode('rect',{x:50,y:50}),child=s.addNode('rect',{x:60,y:60},parent),target=s.addNode('rect',{x:280,y:120});
  parent.transform.position.y=9;parent.transform.scale.y=2;child.transform.position.y=7;
  target.transform.position.y=-11;target.transform.scale.x=2;target.transform.scale.y=collapsed?0:-2;target.transform.scale.z=.5;
  const compose=node=>{const p=node===child?composeWorldTransform([1,0,0,1,0,0],parent.transform):[1,0,0,1,0,0];return composeWorldTransform(p,node.transform);};
  const before=worldTransformAffine(compose(child)),saved=serializeScene(s.root);
  const screen=node=>{const m=projectWorldTransform(compose(node),pitch);return {x:view.x+m[4],y:view.y+m[5]};};
  const a=screen(child),b=screen(target);s.selectNode(child);ui.api.refresh();ui.choose('move');
  ui.canvas.emit('pointerdown',{clientX:a.x,clientY:a.y,altKey:true});
  ui.pointer(ui.doc,'pointermove',b.x,b.y);ui.pointer(ui.doc,'pointerup',b.x,b.y);
  if(collapsed){assert.deepEqual(serializeScene(s.root),saved);assert.deepEqual(errors,['Cannot parent to a collapsed transform.']);}
  else{
   assert.ok(target.children.includes(child));assert.ok(!parent.children.includes(child));
   const after=worldTransformAffine(composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],target.transform),child.transform));
   assert.deepEqual([after[3],after[7],after[11]],[before[3],before[7],before[11]]);assert.deepEqual(errors,[]);
  }
 });

/** Guides display canonical alignment on the moving body's native depth plane. */
for(const pitch of [0,.4,-.6]) test('mounted magnetic guide retains source depth '+pitch,()=>{
 const view={x:20,y:30,zoom:2,pitch},errors=[],ui=uiFixture(view,errors),s=ui.state;
 s.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
 const target=s.addNode('rect',{x:100,y:100}),moving=s.addNode('rect',{x:210,y:169});
 s.root.transform.position.y=15;target.transform.position.y=-31;moving.transform.position.y=8;
 s.setEditorSettings({snapEnabled:true,nodeSnapThreshold:6,gridSize:10});s.selectNode(moving);ui.api.refresh();
 const m=projectWorldTransform(composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],s.root.transform),moving.transform),pitch);
 const x=view.x+m[4]*2,y=view.y+m[5]*2;
 ui.choose('move');ui.pointer(ui.canvas,'pointerdown',x,y);ui.pointer(ui.doc,'pointermove',x-12,y-10);
 const guide=s.snapGuides.find(g=>g.axis==='y');assert.ok(guide);assert.equal(guide.sourceId,moving.id);
 const saved=serializeScene(s.root),calls=[],ctx=new Proxy({moveTo:(...p)=>calls.push(['move',...p]),lineTo:(...p)=>calls.push(['line',...p])},{get:(o,k)=>o[k]??(()=>{})});
 ui.api.drawSelection(ctx);
 const height=pitch===0?guide.value:Math.sin(pitch)*23+Math.cos(pitch)*guide.value,screenY=view.y+height*view.zoom;
 assert.ok(calls.some(c=>c[0]==='move'&&c[1]===0&&Object.is(c[2],screenY)));
 assert.ok(calls.some(c=>c[0]==='line'&&c[1]===ui.canvas.width&&Object.is(c[2],screenY)));
 assert.deepEqual(serializeScene(s.root),saved);assert.deepEqual(errors,[]);
 ui.pointer(ui.doc,'pointerup',x-12,y-10);
});

import { stringifyProjectData } from '../src/project-json.js';

/** Complete native history restore, including selected support and dormant data. */
test('prepared undo redo restore every native coordinate without aliasing or zero normalization',()=>{
  const root=new Node('Scene'),body=new Node('Body');root.addChild(body);
  body.transform.position={x:-0,y:-0,z:-0};
  body.transform.scale={x:0,y:-0,z:-2};
  body.behaviors={physics:{kind:'physics',groundHeight:-0,groundAxis:'y'}};
  body.rules=[{id:'state',when:{kind:'worldStart'},then:{kind:'setZPosition',value:-0,axis:'y'}}];
  const history=createHistory(),before=stringifyProjectData(serializeScene(root,'History'));
  body.transform.position={x:11,y:7,z:-19};
  const after=stringifyProjectData(serializeScene(root,'History'));history.record(before,after);
  const prepare=snapshot=>({snapshot,world:deserializeScene(validateProject(JSON.parse(snapshot)),make)});
  const undo=history.undo(prepare);
  assert.equal(undo.snapshot,before);
  assert.equal(stringifyProjectData(serializeScene(undo.world,'History')),before);
  undo.world.children[0].transform.position.y=99;
  const redo=history.redo(prepare);
  assert.equal(stringifyProjectData(serializeScene(redo.world,'History')),after);
  const again=history.undo(prepare);
  assert.ok(Object.is(again.world.children[0].transform.position.y,-0));
  assert.ok(Object.is(again.world.children[0].behaviors.physics.groundHeight,-0));
  assert.equal(again.world.children[0].rules[0].then.axis,'y');
});

test('failed complete-graph preparation consumes neither undo nor redo edge',()=>{
  const history=createHistory();history.record('before','after');
  const reject=()=>{throw new TypeError('Invalid native graph');};
  assert.throws(()=>history.undo(reject),TypeError);
  assert.equal(history.canUndo,true);assert.equal(history.canRedo,false);
  assert.equal(history.undo(),'before');
  assert.throws(()=>history.redo(reject),TypeError);
  assert.equal(history.canUndo,false);assert.equal(history.canRedo,true);
  assert.equal(history.redo(),'after');
});

/** Read a real inspector select by its fixed label in the semantic DOM adapter. */
function inspectorSelect(ui,label) {
  return ui.doc.querySelector('#inspector').all().find(n=>n.tagName==='label' && n.children[0]===label)?.children.find(n=>n.tagName==='select');
}

test('actual physics inspector names and edits the selected native support normal',()=>{
  const ui=uiFixture(),node=ui.drop('rect',200,200);
  ui.state.attachBehavior(node,{kind:'physics',groundAxis:'y',groundHeight:-0});ui.api.refresh();
  assert.ok(ui.field('World Y ground height'));
  assert.equal(ui.field('World Z ground height'),undefined);
  const axis=inspectorSelect(ui,'Ground axis');assert.equal(axis.value,'y');
  axis.value='x';axis.onchange();
  assert.equal(node.behaviors.physics.groundAxis,'x');
  assert.ok(Object.is(node.behaviors.physics.groundHeight,-0));
  assert.ok(ui.field('World X ground height'));
});

test('actual state action inspector edits native channels without changing signed values',()=>{
  const ui=uiFixture(),node=ui.drop('rect',200,200);
  ui.state.addRule(node,{id:'state-axis',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}});ui.api.refresh();
  assert.ok(ui.field('Y value'));
  const axis=inspectorSelect(ui,'State axis');assert.equal(axis.value,'y');
  axis.value='x';axis.onchange();
  assert.equal(node.rules[0].then.axis,'x');assert.ok(Object.is(node.rules[0].then.value,-0));
  assert.ok(ui.field('X value'));
});

test('grouped native support edits retain distinct signed heights and collapsed transforms',()=>{
  const ui=groupFixture(),nodes=[ui.a,ui.b,ui.c];
  nodes.forEach((node,i)=>{
    node.transform.scale[['x','y','z'][i]]=-0;
    ui.state.attachBehavior(node,{kind:'physics',groundAxis:'y',groundHeight:i===1?0:-0});
  });
  const transforms=nodes.map(n=>Object.assign(Object.create(Object.getPrototypeOf(n.transform)),structuredClone(n.transform)));ui.api.refresh();
  const axis=inspectorSelect(ui,'Ground axis');assert.equal(axis.value,'y');
  axis.value='x';axis.onchange();
  nodes.forEach((node,i)=>{
    assert.equal(node.behaviors.physics.groundAxis,'x');
    assert.ok(Object.is(node.behaviors.physics.groundHeight,i===1?0:-0));
    assert.deepEqual(node.transform,transforms[i]);
  });
});

/** A bad selected plane rejects the whole native code transaction before writes. */
for (const bad of ['collapsed','nonfinite','overflow']) test('group transform preflight is atomic for '+bad,()=>{
  const calls=[],state={moveNode:(...a)=>calls.push(['move',...a]),rotateNode:(...a)=>calls.push(['rotate',...a]),scaleNode:(...a)=>calls.push(['scale',...a])};
  const pose=name=>({node:{name},matrix:{e:10,f:20},parent:{a:1,b:0,c:0,d:1,e:0,f:0},rotation:-0,scale:{x:-0,y:7,z:1}});
  const a=pose('first'),b=pose('second');
  if(bad==='collapsed')b.parent.d=0;
  if(bad==='nonfinite')b.parent.a=Infinity;
  if(bad==='overflow'){b.parent.a=Number.MAX_VALUE;b.parent.d=Number.MAX_VALUE;}
  assert.equal(transformGroup(state,[a,b],{x:0,y:0},{dx:3,dy:4}),false);
  assert.deepEqual(calls,[]);
});

/** Mounted Move never commits a valid member before discovering a collapsed one. */
for(const pitch of [0,.4,-.6]) test('mounted mixed-parent group rejects its degenerate plane atomically '+pitch,()=>{
  const errors=[],ui=uiFixture({x:0,y:0,zoom:1,pitch},errors),s=ui.state;
  s.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
  const a=s.addNode('rect',{x:120,y:100}),parent=s.addNode('rect',{x:400,y:300}),b=s.addNode('rect',{x:20,y:10},parent);
  a.transform.position.y=-0;b.transform.position.y=17;parent.transform.scale.x=0;
  s.selectNodes([a,b]);ui.api.refresh();
  const world=composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],s.root.transform),a.transform),m=projectWorldTransform(world,pitch);
  const before=stringifyProjectData(serializeScene(s.root));
  ui.choose('move');ui.pointer(ui.canvas,'pointerdown',m[4],m[5]);
  ui.pointer(ui.doc,'pointermove',m[4]+13,m[5]+7);ui.pointer(ui.doc,'pointerup',m[4]+13,m[5]+7);
  assert.equal(stringifyProjectData(serializeScene(s.root)),before);
  assert.deepEqual(errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);
});

/** Inverse admission rejects overflow instead of manufacturing a finite zero. */
test('native parent inverse refuses nonfinite and overflow without changing signed finite arithmetic',()=>{
  assert.equal(parentDelta({a:Infinity,b:0,c:0,d:1},1,1),null);
  assert.equal(parentDelta({a:Number.MAX_VALUE,b:0,c:0,d:Number.MAX_VALUE},1,1),null);
  assert.deepEqual(parentDelta({a:1,b:0,c:0,d:1},-0,-0),{x:0,y:0});
});
