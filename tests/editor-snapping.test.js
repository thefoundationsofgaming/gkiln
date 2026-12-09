/**
 * Deterministic editor snapping contracts. The small DOM and affine adapters
 * exercise the real palette, toolbar, inspector and pointer handlers headlessly.
 * Runtime comparisons use the real systems, not a second snapping algorithm.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorState } from '../editor/js/editor-state.js';
import { createEditorUI } from '../editor/js/editor-ui.js';
import { Node } from '../src/node.js';
import { serializeScene, deserializeScene, validateProject, saveWorkspace, loadWorkspace } from '../editor/js/project.js';
import { readEditorSettings, setEditorSettings, snapPosition, snapRotation, createHistory, transformGroup } from '../editor/js/workspace-tools.js';
import { update } from '../src/systems/movement.js';
import { collectTouches } from '../src/systems/collision.js';
import { runRules } from '../src/systems/rules.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { createLoop } from '../src/loop.js';

const defaults = { snapEnabled: true, gridSize: 10, rotationStep: 15 };
const make = name => new Node(name);
const xy = node => [node.transform.position.x, node.transform.position.y];
const angle = node => node.transform.rotation.z * 180 / Math.PI;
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
function uiFixture(view = { x: 0, y: 0, zoom: 1 }) {
  const doc = new Element(), shell = new Element(); doc.append(shell);
  doc.createElement = tag => new Element(tag);
  for (const id of ['viewport', 'tree', 'inspector', 'palette', 'tool-status', 'help']) { const e = new Element(); e.id = id; shell.append(e); }
  const toolbar = new Element(); toolbar.className = 'toolbar'; shell.append(toolbar);
  for (const tool of ['select', 'move', 'rotate', 'scale']) { const button = new Element('button'); button.dataset.tool = tool; toolbar.append(button); }
  const canvas = doc.querySelector('#viewport'); canvas.width = 806; canvas.height = 606;
  const state = createEditorState(), api = createEditorUI(doc, state, { view });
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
  state.setEditorSettings({ snapEnabled: false, gridSize: 3.25, rotationStep: 0 });
  const saved = serializeScene(state.root), restored = deserializeScene(saved, make);
  assert.deepEqual(saved.editorSettings, { snapEnabled: false, gridSize: 3.25, rotationStep: 0 });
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
  if (schema < 10) old.variables.forEach(v => delete v.type);
  if (schema < 9) { delete old.world.tags; delete old.world.children[0].tags; }
  const original = JSON.stringify(old), next = validateProject(old);
  assert.equal(JSON.stringify(old), original); assert.equal(next.schemaVersion, 11);
  assert.deepEqual(next.editorSettings, defaults);
  assert.deepEqual(next.world.children[0].position, { x: 13, y: -27, z: 0 });
  assert.deepEqual(next.world.children[0].rotation, old.world.children[0].rotation);
  assert.deepEqual(next.world.children[0].rules, old.world.children[0].rules);
  assert.deepEqual(next.world.children[0].behaviors, old.world.children[0].behaviors);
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
  const node = ui.drop('rect', 201, 201); node.transform.position.z = 9;
  const [x, y] = xy(node); ui.choose('move'); ui.pointer(ui.canvas, 'pointerdown', x, y);
  for (const [dx, dy] of [[3, -7], [14, 19], [-23, -31]]) {
    ui.pointer(ui.doc, 'pointermove', x+dx, y+dy);
    close(node.transform.position.x/gridSize, Math.round((x+dx)/gridSize));
    close(node.transform.position.y/gridSize, Math.round((y+dy)/gridSize));
  }
  ui.pointer(ui.doc, 'pointerup', x-23, y-31); assert.equal(node.transform.position.z, 9);
});

test('actual Rotate gesture quantizes absolute angles while typed 23 stays exact', () => {
  const ui = uiFixture(), node = ui.drop('rect', 200, 200);
  ui.state.rotateNode(node, 7); ui.api.refresh(); ui.choose('rotate');
  ui.pointer(ui.canvas, 'pointerdown', 240, 200);
  ui.pointer(ui.doc, 'pointermove', 230, 221); ui.pointer(ui.doc, 'pointerup', 230, 221);
  close(angle(node), 45); assert.deepEqual(xy(node), [200, 200]);
  const input = ui.field('Rotation (deg)'); input.value = '23'; input.oninput();
  assert.equal(node.transform.rotation.z, 23*(Math.PI/180));
  ui.state.applyInspectorProperty([node.id], 'rotation', -23);
  assert.equal(node.transform.rotation.z, -23*(Math.PI/180));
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

test('group gesture API snaps each selected local origin and preserves Z', () => {
  const state = createEditorState(), a = state.addNode('rect'), b = state.addNode('circle');
  state.moveNode(a, { x: 13, y: 27 }); state.moveNode(b, { x: 36, y: 42 });
  const poses = [a,b].map(node => ({ node, parent: new Matrix(), matrix: new Matrix().translate(...xy(node)), rotation: 0, scale: { x: 1, y: 1 } }));
  transformGroup(state, poses, { x: 0, y: 0 }, { dx: 3, dy: -1, placement: true });
  assert.deepEqual([xy(a),xy(b)], [[20,30],[40,40]]);
});

test('editor choices never quantize runtime movement collision rules or rendering', () => {
  const state = createEditorState(), node = state.addNode('rect', { x: 100, y: 100 });
  node.id = 'mover'; state.addNode('circle', { x: 130, y: 100 }).id = 'other';
  state.addRule(node, { id: 'glide', when: { kind: 'worldStart' }, then: { kind: 'moveBy', dx: 23, dy: -7, seconds: 1, easing: 'linear' } });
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
  assert.deepEqual(xy(worlds[0].children[0]), [123, 93]); assert.deepEqual(serializeScene(state.root), source);
  // Pause and Stop use the unchanged scheduler; no editor quantizer runs per frame.
  let frame; const runtime = deserializeScene(source, make);
  runRules(runtime, [], true);
  const loop = createLoop({ update: dt => update(runtime, dt), draw() {}, requestFrame: fn => { frame = fn; return 1; }, cancelFrame() {} });
  loop.start(); frame(0); frame(250); const position = xy(runtime.children[0]);
  loop.pause(); frame(5000); assert.deepEqual(xy(runtime.children[0]), position);
  loop.resume(); frame(6000); frame(6250); close(runtime.children[0].transform.position.x, 111.5);
  loop.stop(); frame(9000); close(runtime.children[0].transform.position.x, 111.5);
});
