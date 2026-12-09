/**
 * Deterministic headless proofs for timed local movement, authoring and lifecycle.
 * The fake frame scheduler supplies exact play-clock times, never wall sleeps.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { update, moveBy, moveTo, startMove, copyMoveAction } from '../src/systems/movement.js';
import { runRules } from '../src/systems/rules.js';
import { createLoop } from '../src/loop.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, copyRule, validateProject } from '../editor/js/project.js';

/** A translated parent proves that endpoints are local, not world coordinates. */
function scene() {
  const world = new Node('World'), parent = new Node('Parent'), node = new Node('Mover');
  parent.transform.position.x = 200;
  node.id = 'mover';
  Object.assign(node.transform.position, { x: 10, y: 20 });
  world.addChild(parent); parent.addChild(node);
  return { world, node };
}
const samples = {
  linear: [0.25, 0.5, 0.75],
  'ease-in': [0.0625, 0.25, 0.5625],
  'ease-out': [0.4375, 0.75, 0.9375],
  smooth: [0.15625, 0.5, 0.84375],
};
for (const [easing, values] of Object.entries(samples)) {
  for (const kind of ['moveBy', 'moveTo']) test(kind + ' exact clock samples: ' + easing, () => {
    const { world, node } = scene();
    const action = kind === 'moveBy' ? { kind, dx: 80, dy: -40, seconds: 2, easing }
      : { kind, x: 90, y: -20, seconds: 2, easing };
    assert.equal(startMove(node, action), true);
    update(world, 0);
    assert.equal(node.transform.position.x, 10);
    for (const u of values) {
      update(world, 0.5);
      assert.deepEqual(node.transform.position, { x: 10 + 80*u, y: 20 - 40*u, z: 0 });
    }
    update(world, 0.5);
    assert.deepEqual(node.transform.position, { x: 90, y: -20, z: 0 });
    update(world, 10);
    assert.equal(node.transform.position.x, 90);
  });
}
for (const kind of ['moveBy', 'moveTo']) test(kind + ' rule and by-ID API share identical movement', () => {
  const a = scene(), b = scene();
  const options = kind === 'moveBy' ? { dx: 80, dy: -40, seconds: 2, easing: 'smooth' }
    : { x: 90, y: -20, seconds: 2, easing: 'smooth' };
  a.node.rules = [{ when: { kind: 'key', mode: 'tapped', code: 'KeyG' }, then: { kind, ...options } }];
  runRules(a.world, [], true, { held: new Set(), taps: ['KeyG'] });
  assert.equal((kind === 'moveBy' ? moveBy : moveTo)(b.world, 'mover', options), true);
  for (const dt of [0, 0.25, 0.25, 0.5, 1, 4]) {
    update(a.world, dt); update(b.world, dt);
    assert.deepEqual(a.node.transform.position, b.node.transform.position);
  }
  assert.equal(b.node.transform.position.x, 90);
});

test('pause freezes a glide and resume discards paused wall time', () => {
  const { world, node } = scene();
  let frame;
  const loop = createLoop({ update: dt => update(world, dt), draw() {},
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
  moveBy(world, 'mover', { dx: 80, dy: 0, seconds: 2, easing: 'smooth' });
  loop.start(); frame(0); frame(500);
  assert.equal(node.transform.position.x, 22.5);
  loop.pause(); frame(1000); frame(9000);
  assert.equal(node.transform.position.x, 22.5);
  loop.resume(); frame(10000);
  assert.equal(node.transform.position.x, 22.5);
  frame(11500); assert.equal(node.transform.position.x, 90);
  loop.stop();
});

test('Stop rule cancels a glide at its current position', () => {
  const { world, node } = scene();
  moveBy(world, 'mover', { dx: 80, dy: 0, seconds: 2 }); update(world, 0.5);
  node.rules = [{ when: { kind: 'worldStart' }, then: { kind: 'stop' } }];
  runRules(world, [], true); update(world, 10);
  assert.equal(node.transform.position.x, 30);
});

test('stopping a play loop discards pending movement with its disposable world', () => {
  const { world, node } = scene(); let frame;
  const loop = createLoop({ update: dt => update(world, dt), draw() {},
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
  moveBy(world, 'mover', { dx: 80, dy: 0, seconds: 2 });
  loop.start(); frame(0); frame(500); loop.stop(); frame(5000);
  assert.equal(node.transform.position.x, 30);
  assert.equal(scene().node.transform.position.x, 10);
});

test('replacement starts from current interpolated position without queueing', () => {
  const { world, node } = scene();
  moveBy(world, 'mover', { dx: 80, dy: 0, seconds: 2 }); update(world, 0.5);
  assert.equal(node.transform.position.x, 30);
  moveTo(world, 'mover', { x: 70, y: 40, seconds: 1 }); update(world, 0.5);
  assert.deepEqual(node.transform.position, { x: 50, y: 30, z: 0 });
  update(world, 0.5); update(world, 4);
  assert.deepEqual(node.transform.position, { x: 70, y: 40, z: 0 });
});

for (const kind of ['moveBy', 'moveTo']) test(kind + ' zero seconds replaces immediately', () => {
  const { world, node } = scene();
  moveBy(world, 'mover', { dx: 800, dy: 0, seconds: 8 }); update(world, 1);
  const options = kind === 'moveBy' ? { dx: 5, dy: -5, seconds: 0 } : { x: 115, y: 15, seconds: 0 };
  (kind === 'moveBy' ? moveBy : moveTo)(world, 'mover', options);
  assert.deepEqual(node.transform.position, { x: 115, y: 15, z: 0 });
  update(world, 20); assert.equal(node.transform.position.x, 115);
});

test('glide owns position over wander and velocity but pulse still runs', () => {
  const { world, node } = scene();
  node.behaviors = { drift: { kind: 'drift', vx: 500, vy: 500 },
    wander: { kind: 'wander', speed: 100, turn: 1 }, pulse: { kind: 'pulse', speed: 1, amount: 0.2 } };
  moveBy(world, 'mover', { dx: 80, dy: 0, seconds: 2 }); update(world, 0.5);
  assert.deepEqual(node.transform.position, { x: 30, y: 20, z: 0 });
  update(world, 1.5); assert.equal(node.transform.position.x, 90);
  delete node.behaviors.wander; update(world, 1); assert.equal(node.transform.position.x, 590);
});

test('authoring and project roundtrip preserve actions but not runtime progress', () => {
  const state = createEditorState();
  const node = state.createNode('rect');
  for (const kind of ['moveBy', 'moveTo']) {
    const then = kind === 'moveBy' ? { kind, dx: 80, dy: -40, seconds: 2, easing: 'smooth' }
      : { kind, x: 90, y: -20, seconds: 2, easing: 'ease-in' };
    assert.equal(state.addRule(node, { when: { kind: 'worldStart' }, then }), true);
    assert.deepEqual(copyRule(node.rules.at(-1)).then, then);
  }
  const saved = serializeScene(state.root);
  const play = deserializeScene(saved, name => new Node(name));
  const mover = play.children[0];
  startMove(mover, { kind: 'moveBy', dx: 80, dy: 0, seconds: 2, easing: 'linear' });
  update(play, 0.5);
  const roundtrip = deserializeScene(serializeScene(play), name => new Node(name));
  const x = roundtrip.children[0].transform.position.x;
  update(roundtrip, 10); assert.equal(roundtrip.children[0].transform.position.x, x);
  assert.deepEqual(serializeScene(state.root), saved);
  const bad = structuredClone(saved); bad.world.children[0].rules[0].then.seconds = -1;
  assert.throws(() => validateProject(bad));
});

test('invalid actions and missing IDs leave existing glide untouched', () => {
  const { world, node } = scene();
  moveBy(world, 'mover', { dx: 80, dy: 0, seconds: 2 });
  assert.equal(moveTo(world, 'missing', { x: 0, y: 0, seconds: 0 }), false);
  assert.equal(startMove(node, { kind: 'moveTo', x: 0, y: 0, seconds: -1, easing: 'linear' }), false);
  assert.equal(copyMoveAction({ kind: 'moveBy', dx: NaN, dy: 0, seconds: 1, easing: 'linear' }), null);
  assert.equal(copyMoveAction({ kind: 'moveTo', x: 0, y: 0, seconds: 1, easing: 'spring' }), null);
  update(world, 2); assert.equal(node.transform.position.x, 90);
});
