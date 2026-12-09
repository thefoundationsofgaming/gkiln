/**
 * Camera contract proof with real project codecs, state API, renderer and clock.
 * No browser, random sampling, sleeping, or approximate frame-time assertions.
 * Numeric comparisons allow only floating-point rounding of closed-form answers.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { advanceCamera, cameraView, clampPlayZoom, readPlaySettings,
  setCameraSmoothing, setDefaultPlayZoom, playCameraSession, setPlayZoom } from '../src/play-camera.js';
import { setCameraTarget, clearCameraTarget, playCameraView } from '../src/transform.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { createLoop } from '../src/loop.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';
import { bindPlayZoom, mountPlaySettings } from '../editor/js/play-camera-controls.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10,
  actual + ' differs from ' + expected);
function fixture() {
  const root = new Node('World'), target = new Node('Target');
  target.id = 'target';
  target.transform.position.x = 100;
  target.transform.position.y = -40;
  root.addChild(target);
  setCameraTarget(root, target.id);
  let view;
  const context = new Proxy({}, { get: (_, key) => key === 'setTransform'
    ? (zoom, b, c, d, x, y) => { view = { zoom, x, y }; } : () => {} });
  const renderer = createRenderer2D({ width: 960, height: 600, getContext: () => context });
  return { root, target, renderer, view: () => view };
}

test('catch-up positions equal closed form at known play seconds', () => {
  for (const seconds of [0, 0.25, 1, 2, 5]) {
    const actual = advanceCamera({ x: 0, y: 0 }, { x: 100, y: -40 }, seconds, 2);
    near(actual.x, 100 * (1 - Math.exp(-seconds / 2)));
    near(actual.y, -40 * (1 - Math.exp(-seconds / 2)));
  }
});

test('zero catch-up reproduces exact hard lock including nested target transforms', () => {
  const { root, target, renderer, view } = fixture();
  root.transform.rotation.z = 0.3;
  target.transform.scale.x = 2;
  for (const dt of [0, 0.001, 1]) {
    renderer.updatePlay(root, dt);
    renderer.drawPlay(root);
    assert.deepEqual(view(), playCameraView(root, 960, 600));
  }
});

test('different frame schedules reach the same stationary target landing', () => {
  const land = schedule => schedule.reduce((p, dt) => advanceCamera(p, { x: 100, y: -40 }, dt, 2), { x: 0, y: 0 });
  const a = land([0.1, 0.2, 0.7, 1]), b = land(Array(80).fill(0.025));
  near(a.x, b.x);
  near(a.y, b.y);
  near(a.x, 100 * (1 - Math.exp(-1)));
});

test('real loop pauses mid-catch-up and resumes using play seconds only', () => {
  const { root, renderer, view } = fixture();
  setCameraSmoothing(root, 2);
  let tick;
  const loop = createLoop({ requestFrame(fn) { tick = fn; }, cancelFrame() {},
    update: dt => renderer.updatePlay(root, dt), draw: () => renderer.drawPlay(root) });
  loop.start(); tick(0); tick(500);
  near(view().x, 480 - 100 * (1 - Math.exp(-0.25)));
  const held = { ...view() };
  loop.pause(); tick(5000); tick(10000);
  assert.deepEqual(view(), held);
  loop.resume(); tick(12000);
  assert.deepEqual(view(), held);
  tick(12500);
  near(view().x, 480 - 100 * (1 - Math.exp(-0.5)));
  loop.stop();
});

test('zoom clamps exactly at both bounds and rejects nonfinite input', () => {
  assert.equal(clampPlayZoom(-10), 0.25);
  assert.equal(clampPlayZoom(100), 4);
  assert.equal(clampPlayZoom(1), 1);
  for (const n of [NaN, Infinity, -Infinity]) assert.throws(() => clampPlayZoom(n));
});

test('missing fields preserve hard lock and unit starting zoom', () => {
  for (const root of [{}, { playSettings: {} }]) {
    assert.deepEqual(readPlaySettings(root), { cameraSmoothing: 0, defaultPlayZoom: 1 });
    assert.equal(playCameraSession(root).zoom, 1);
  }
});

test('old project migration adds defaults without mutating sounds or input', () => {
  const old = serializeScene(new Node('World'));
  old.schemaVersion = 6;
  delete old.playSettings;
  const before = JSON.stringify(old);
  const next = validateProject(old);
  assert.equal(next.schemaVersion, 10);
  assert.deepEqual(next.playSettings, { cameraSmoothing: 0, defaultPlayZoom: 1 });
  assert.equal(JSON.stringify(old), before);
  assert.deepEqual(next.sounds, old.sounds);
  assert.deepEqual(serializeScene(deserializeScene(old, name => new Node(name))).playSettings, next.playSettings);
});

test('settings survive export import while player zoom remains disposable', () => {
  const root = new Node('World');
  setCameraSmoothing(root, 1.5); setDefaultPlayZoom(root, 2);
  const preview = deserializeScene(serializeScene(root), name => new Node(name));
  assert.equal(playCameraSession(preview).zoom, 2);
  setPlayZoom(preview, 3);
  assert.equal(serializeScene(preview).playSettings.defaultPlayZoom, 2);
  const restarted = deserializeScene(serializeScene(root), name => new Node(name));
  assert.equal(playCameraSession(restarted).zoom, 2);
  assert.deepEqual(readPlaySettings(restarted), readPlaySettings(root));
});

test('clearing target immediately restores fixed view with no lingering smoothing', () => {
  const { root, renderer, view } = fixture();
  setCameraSmoothing(root, 2);
  renderer.updatePlay(root, 1); renderer.drawPlay(root);
  clearCameraTarget(root);
  renderer.drawPlay(root);
  assert.deepEqual(view(), { zoom: 1, x: 0, y: 0 });
  setPlayZoom(root, 2); renderer.updatePlay(root, 1); renderer.drawPlay(root);
  assert.deepEqual(view(), { zoom: 2, x: -480, y: -300 });
});

test('zoom pivots on followed node or fixed screen center', () => {
  const p = { x: 30, y: -12 }, t = { x: 100, y: -40 };
  const a = cameraView(p, t, 960, 600, 1), b = cameraView(p, t, 960, 600, 3);
  near(t.x + a.x, t.x * b.zoom + b.x);
  near(t.y + a.y, t.y * b.zoom + b.y);
  assert.deepEqual(cameraView(p, null, 960, 600, 2), { zoom: 2, x: -480, y: -300 });
});

test('render-only camera work never mutates serializable world or editor view', () => {
  const { root, renderer } = fixture();
  setCameraSmoothing(root, 2);
  const before = JSON.stringify(serializeScene(root));
  const editorView = { zoom: 0.7, x: 12, y: 34 };
  renderer.draw(root, editorView);
  renderer.updatePlay(root, 1); setPlayZoom(root, 4); renderer.drawPlay(root);
  assert.equal(JSON.stringify(serializeScene(root)), before);
  assert.deepEqual(editorView, { zoom: 0.7, x: 12, y: 34 });
});

/** Minimal browser adapter double: events execute the real visual handlers. */
class Element extends EventTarget {
  constructor() { super(); this.children = []; this.value = ''; }
  append(...items) { this.children.push(...items); }
  querySelector() { return null; }
  checkValidity() { return this.value !== '' && Number(this.value) >= Number(this.min)
    && (!this.max || Number(this.value) <= Number(this.max)); }
}
function browser(run) {
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { createElement: () => new Element() };
  globalThis.window = new EventTarget();
  try { run(); } finally {
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
  }
}
function send(target, type, data) {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, data); target.dispatchEvent(event);
}

test('visual fields and code API produce identical serialized play settings', () => browser(() => {
  const visual = createEditorState(), code = createEditorState();
  const panel = mountPlaySettings(new Element(), visual);
  const inputs = panel.children.filter(child => child.children?.length).map(label => label.children[0]);
  inputs[0].value = '1.5'; send(inputs[0], 'change', {});
  inputs[1].value = '2'; send(inputs[1], 'change', {});
  code.setCameraSmoothing(1.5); code.setDefaultPlayZoom(2);
  assert.deepEqual(serializeScene(visual.root).playSettings, serializeScene(code.root).playSettings);
  assert.deepEqual(readPlaySettings(visual.root), { cameraSmoothing: 1.5, defaultPlayZoom: 2 });
  inputs[0].value = '-2'; send(inputs[0], 'change', {});
  assert.equal(readPlaySettings(visual.root).cameraSmoothing, 1.5);
}));

test('real wheel and key adapters clamp, respect pause, and clean up on Stop', () => browser(() => {
  const root = new Node('World'), canvas = new Element();
  let paused = false;
  const off = bindPlayZoom(canvas, root, () => paused);
  for (let i = 0; i < 20; i++) send(canvas, 'wheel', { deltaY: -1 });
  assert.equal(playCameraSession(root).zoom, 4);
  for (let i = 0; i < 30; i++) send(window, 'keydown', { key: '-' });
  assert.equal(playCameraSession(root).zoom, 0.25);
  send(window, 'keydown', { key: '+' });
  assert.equal(playCameraSession(root).zoom, 0.3125);
  paused = true; send(canvas, 'wheel', { deltaY: -1 });
  assert.equal(playCameraSession(root).zoom, 0.3125);
  paused = false; off(); send(window, 'keydown', { key: '+' });
  assert.equal(playCameraSession(root).zoom, 0.3125);
  assert.equal(readPlaySettings(root).defaultPlayZoom, 1);
}));

test('invalid catch-up cannot silently enter project data', () => {
  const root = new Node('World');
  for (const n of [-1, NaN, Infinity]) assert.throws(() => setCameraSmoothing(root, n));
  const bad = serializeScene(root); bad.playSettings.cameraSmoothing = -1;
  assert.throws(() => validateProject(bad));
});
