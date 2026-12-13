/**
 * Deterministic headless proofs for timed local movement, authoring and lifecycle.
 * Broken assumption: local vertical channels now use Z, rotation uses Y.
 * These are local interpolation fixtures, not projected or migration traces.
 * Numeric scalar samples, durations, queue semantics and independent-axis values
 * are retained while fixture coordinate labels follow the canonical contract.
 * The fake frame scheduler supplies exact play-clock times, never wall sleeps.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { update, moveBy, moveTo, rotateBy, rotateTo, scaleTo, scaleBy, scaleByError, startMove, copyMoveAction, cancelQueuedByLabel, cancelMove, retireMove } from '../src/systems/movement.js';
import { runRules, executeNodeAction } from '../src/systems/rules.js';
import { createLoop } from '../src/loop.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, copyRule, validateProject } from '../editor/js/project.js';

/** A translated parent proves that endpoints are local, not world coordinates. */
function scene() {
  const world = new Node('World'), parent = new Node('Parent'), node = new Node('Mover');
  parent.transform.position.x = 200;
  node.id = 'mover';
  Object.assign(node.transform.position, { x: 10, z: 20 });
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
    const action = kind === 'moveBy' ? { kind, dx: 80, dz: -40, seconds: 2, easing }
      : { kind, x: 90, z: -20, seconds: 2, easing };
    assert.equal(startMove(node, action), true);
    update(world, 0);
    assert.equal(node.transform.position.x, 10);
    for (const u of values) {
      update(world, 0.5);
      assert.deepEqual(node.transform.position, { x: 10 + 80*u, z: 20 - 40*u, y: 0 });
    }
    update(world, 0.5);
    assert.deepEqual(node.transform.position, { x: 90, z: -20, y: 0 });
    update(world, 10);
    assert.equal(node.transform.position.x, 90);
  });
}
for (const kind of ['moveBy', 'moveTo']) test(kind + ' rule and by-ID API share identical movement', () => {
  const a = scene(), b = scene();
  const options = kind === 'moveBy' ? { dx: 80, dz: -40, seconds: 2, easing: 'smooth' }
    : { x: 90, z: -20, seconds: 2, easing: 'smooth' };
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
  moveBy(world, 'mover', { dx: 80, dz: 0, seconds: 2, easing: 'smooth' });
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
  moveBy(world, 'mover', { dx: 80, dz: 0, seconds: 2 }); update(world, 0.5);
  node.rules = [{ when: { kind: 'worldStart' }, then: { kind: 'stop' } }];
  runRules(world, [], true); update(world, 10);
  assert.equal(node.transform.position.x, 30);
});

test('stopping a play loop discards pending movement with its disposable world', () => {
  const { world, node } = scene(); let frame;
  const loop = createLoop({ update: dt => update(world, dt), draw() {},
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
  moveBy(world, 'mover', { dx: 80, dz: 0, seconds: 2 });
  loop.start(); frame(0); frame(500); loop.stop(); frame(5000);
  assert.equal(node.transform.position.x, 30);
  assert.equal(scene().node.transform.position.x, 10);
});

test('replacement starts from current interpolated position without queueing', () => {
  const { world, node } = scene();
  moveBy(world, 'mover', { dx: 80, dz: 0, seconds: 2 }); update(world, 0.5);
  assert.equal(node.transform.position.x, 30);
  moveTo(world, 'mover', { x: 70, z: 40, seconds: 1 }); update(world, 0.5);
  assert.deepEqual(node.transform.position, { x: 50, z: 30, y: 0 });
  update(world, 0.5); update(world, 4);
  assert.deepEqual(node.transform.position, { x: 70, z: 40, y: 0 });
});

for (const kind of ['moveBy', 'moveTo']) test(kind + ' zero seconds replaces immediately', () => {
  const { world, node } = scene();
  moveBy(world, 'mover', { dx: 800, dz: 0, seconds: 8 }); update(world, 1);
  const options = kind === 'moveBy' ? { dx: 5, dz: -5, seconds: 0 } : { x: 115, z: 15, seconds: 0 };
  (kind === 'moveBy' ? moveBy : moveTo)(world, 'mover', options);
  assert.deepEqual(node.transform.position, { x: 115, z: 15, y: 0 });
  update(world, 20); assert.equal(node.transform.position.x, 115);
});

test('glide owns position over wander and velocity but pulse still runs', () => {
  const { world, node } = scene();
  node.behaviors = { drift: { kind: 'drift', vx: 500, vz: 500 },
    wander: { kind: 'wander', speed: 100, turn: 1 }, pulse: { kind: 'pulse', speed: 1, amount: 0.2 } };
  moveBy(world, 'mover', { dx: 80, dz: 0, seconds: 2 }); update(world, 0.5);
  assert.deepEqual(node.transform.position, { x: 30, z: 20, y: 0 });
  update(world, 1.5); assert.equal(node.transform.position.x, 90);
  delete node.behaviors.wander; update(world, 1); assert.equal(node.transform.position.x, 590);
});

test('authoring and project roundtrip preserve actions but not runtime progress', () => {
  const state = createEditorState();
  const node = state.addNode('rect');
  for (const kind of ['moveBy', 'moveTo']) {
    const then = kind === 'moveBy' ? { kind, dx: 80, dz: -40, seconds: 2, easing: 'smooth' }
      : { kind, x: 90, z: -20, seconds: 2, easing: 'ease-in' };
    assert.equal(state.addRule(node, { when: { kind: 'worldStart' }, then }), true);
    assert.deepEqual(copyRule(node.rules.at(-1)).then, then);
  }
  const saved = serializeScene(state.root);
  const play = deserializeScene(saved, name => new Node(name));
  const mover = play.children[0];
  startMove(mover, { kind: 'moveBy', dx: 80, dz: 0, seconds: 2, easing: 'linear' });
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
  moveBy(world, 'mover', { dx: 80, dz: 0, seconds: 2 });
  assert.equal(moveTo(world, 'missing', { x: 0, z: 0, seconds: 0 }), false);
  assert.equal(startMove(node, { kind: 'moveTo', x: 0, z: 0, seconds: -1, easing: 'linear' }), false);
  assert.equal(copyMoveAction({ kind: 'moveBy', dx: NaN, dz: 0, seconds: 1, easing: 'linear' }), null);
  assert.equal(copyMoveAction({ kind: 'moveTo', x: 0, z: 0, seconds: 1, easing: 'spring' }), null);
  update(world, 2); assert.equal(node.transform.position.x, 90);
});

/** Transform channel proofs use exact binary fractions and unwrapped radians. */
const transforms = { rotateBy, rotateTo, scaleTo };
for (const [easing, values] of Object.entries(samples)) {
  for (const kind of Object.keys(transforms)) test(kind + ' exact transform clock: ' + easing, () => {
    const { world, node } = scene();
    const options = kind === 'scaleTo' ? { x: 9, z: -3, seconds: 2, easing }
      : { degrees: 720, seconds: 2, easing };
    assert.equal(transforms[kind](world, 'mover', options), true);
    for (const u of values) {
      update(world, 0.5);
      if (kind === 'scaleTo') assert.deepEqual(node.transform.scale, { x: 1 + 8*u, z: 1 - 4*u, y: 1 });
      else assert.equal(node.transform.rotation.y, 4 * Math.PI * u);
    }
    update(world, 0.5);
    if (kind === 'scaleTo') assert.deepEqual(node.transform.scale, { x: 9, z: -3, y: 1 });
    else assert.equal(node.transform.rotation.y, 4 * Math.PI);
    const landed = structuredClone(node.transform); update(world, 10);
    assert.deepEqual({ ...node.transform }, { ...landed });
  });
}
for (const kind of Object.keys(transforms)) {
  test(kind + ' tapped rule and code API execute the same core', () => {
    const a = scene(), b = scene();
    const options = kind === 'scaleTo' ? { x: 3, z: 5, seconds: 2, easing: 'smooth' }
      : { degrees: -720, seconds: 2, easing: 'smooth' };
    a.node.transform.rotation.y = b.node.transform.rotation.y = Math.PI;
    a.node.rules = [{ when: { kind: 'key', mode: 'tapped', code: 'KeyR' }, then: { kind, ...options } }];
    runRules(a.world, [], true, { held: new Set(), taps: ['KeyR'] });
    assert.equal(transforms[kind](b.world, 'mover', options), true);
    for (const dt of [0.5, 0.5, 0.5, 0.5, 4]) {
      update(a.world, dt); update(b.world, dt);
      assert.deepEqual(a.node.transform, b.node.transform);
    }
    if (kind !== 'scaleTo') assert.equal(a.node.transform.rotation.y,
      kind === 'rotateBy' ? -3 * Math.PI : -4 * Math.PI);
  });
  test(kind + ' replaces from the current value and zero seconds cancels only its channel', () => {
    const { world, node } = scene();
    const scale = kind === 'scaleTo';
    transforms[kind](world, 'mover', scale ? { x: 9, z: 5, seconds: 2 }
      : { degrees: 720, seconds: 2 });
    update(world, 0.5);
    const before = scale ? { ...node.transform.scale } : node.transform.rotation.y;
    transforms[kind](world, 'mover', scale ? { x: 7, z: 9, seconds: 1 }
      : { degrees: -360, seconds: 1 });
    const end = scale ? null : (kind === 'rotateBy' ? before : 0) - 2 * Math.PI;
    update(world, 0.5);
    if (scale) assert.deepEqual(node.transform.scale, { x: (before.x + 7)/2, z: (before.z + 9)/2, y: 1 });
    else assert.equal(node.transform.rotation.y, before/2 + end/2);
    update(world, 0.5);
    if (scale) assert.deepEqual(node.transform.scale, { x: 7, z: 9, y: 1 });
    else assert.equal(node.transform.rotation.y, end);
    moveBy(world, 'mover', { dx: 80, dz: 0, seconds: 1 });
    transforms[kind](world, 'mover', scale ? { x: 0, z: -2, seconds: 0 }
      : { degrees: 180, seconds: 0 });
    const instant = scale ? { ...node.transform.scale } : node.transform.rotation.y;
    if (scale) assert.deepEqual(instant, { x: 0, z: -2, y: 1 });
    else assert.equal(instant, (kind === 'rotateBy' ? end : 0) + Math.PI);
    update(world, 10);
    assert.equal(node.transform.position.x, 90);
    if (scale) assert.deepEqual(node.transform.scale, instant);
    else assert.equal(node.transform.rotation.y, instant);
  });
}

test('all transform channels run independently and land together', () => {
  const { world, node } = scene();
  moveTo(world, 'mover', { x: 90, z: -20, seconds: 2 });
  rotateBy(world, 'mover', { degrees: 720, seconds: 2 });
  scaleTo(world, 'mover', { x: 9, z: 5, seconds: 2 });
  update(world, 0.5);
  assert.deepEqual(node.transform.position, { x: 30, z: 10, y: 0 });
  assert.equal(node.transform.rotation.y, Math.PI);
  assert.deepEqual(node.transform.scale, { x: 3, z: 2, y: 1 });
  update(world, 1.5);
  assert.equal(node.transform.position.x, 90);
  assert.equal(node.transform.rotation.y, 4 * Math.PI);
  assert.deepEqual(node.transform.scale, { x: 9, z: 5, y: 1 });
});

test('pause holds rotation and scale and resume lands without paused wall time', () => {
  const { world, node } = scene(); let frame;
  const loop = createLoop({ update: dt => update(world, dt), draw() {},
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
  rotateBy(world, 'mover', { degrees: 720, seconds: 2, easing: 'smooth' });
  scaleTo(world, 'mover', { x: 9, z: 5, seconds: 2, easing: 'smooth' });
  loop.start(); frame(0); frame(500);
  assert.equal(node.transform.rotation.y, 4 * Math.PI * 0.15625);
  assert.equal(node.transform.scale.x, 2.25);
  const held = structuredClone(node.transform);
  loop.pause(); frame(9000); assert.deepEqual({ ...node.transform }, { ...held });
  loop.resume(); frame(10000); assert.deepEqual({ ...node.transform }, { ...held });
  frame(11500); assert.equal(node.transform.rotation.y, 4 * Math.PI);
  assert.deepEqual(node.transform.scale, { x: 9, z: 5, y: 1 });
  loop.stop(); frame(20000); assert.equal(node.transform.rotation.y, 4 * Math.PI);
});

test('Stop rule cancels every transform channel at its current values', () => {
  const { world, node } = scene();
  rotateBy(world, 'mover', { degrees: 720, seconds: 2 });
  scaleTo(world, 'mover', { x: 9, z: 5, seconds: 2 });
  update(world, 0.5); const held = structuredClone(node.transform);
  node.rules = [{ when: { kind: 'worldStart' }, then: { kind: 'stop' } }];
  runRules(world, [], true); update(world, 10);
  assert.deepEqual({ ...node.transform }, { ...held });
});

test('pulse phase and scale writes pause during scale ownership and resume next pass', () => {
  const { world, node } = scene();
  node.behaviors = { pulse: { kind: 'pulse', speed: 1, amount: 0.25 } };
  update(world, 0.25); assert.equal(node.transform.scale.x, 1.25);
  scaleTo(world, 'mover', { x: 5.25, z: 9.25, seconds: 1 });
  update(world, 0.5); assert.deepEqual(node.transform.scale, { x: 3.25, z: 5.25, y: 1 });
  update(world, 0.5); assert.deepEqual(node.transform.scale, { x: 5.25, z: 9.25, y: 1 });
  update(world, 0.5); assert.equal(node.transform.scale.x, 0.75);
  scaleTo(world, 'mover', { x: 10, z: 10, seconds: 4 }); update(world, 1);
  node.rules = [{ when: { kind: 'worldStart' }, then: { kind: 'stop' } }];
  runRules(world, [], true); update(world, 0.5);
  assert.equal(node.transform.scale.x, 1.25);
});

test('transform authoring roundtrip preserves definitions but never runtime progress', () => {
  const state = createEditorState(), node = state.addNode('rect');
  for (const kind of Object.keys(transforms)) {
    const then = kind === 'scaleTo' ? { kind, x: 3, z: -2, seconds: 2, easing: 'ease-out' }
      : { kind, degrees: -720, seconds: 2, easing: 'smooth' };
    assert.equal(state.addRule(node, { when: { kind: 'worldStart' }, then }), true);
    assert.deepEqual(copyRule(node.rules.at(-1)).then, then);
  }
  const saved = serializeScene(state.root);
  const play = deserializeScene(saved, name => new Node(name));
  assert.deepEqual(serializeScene(play), saved);
  runRules(play, [], true); update(play, 0.5);
  const snapshot = serializeScene(play);
  const restored = deserializeScene(snapshot, name => new Node(name));
  const held = structuredClone(restored.children[0].transform);
  update(restored, 10);
  assert.deepEqual({ ...restored.children[0].transform }, { ...held });
  assert.deepEqual(serializeScene(state.root), saved);
  for (const patch of [{ degrees: NaN }, { seconds: -1 }, { easing: 'spring' }]) {
    const bad = structuredClone(saved);
    Object.assign(bad.world.children[0].rules[0].then, patch);
    assert.throws(() => validateProject(bad));
  }
});

/**
 * Opt-in choreography shares the existing channel runtime and play clock.
 * Exact binary fractions keep timing deterministic in CI, including overshoot.
 * Owners and targets are real disposable nodes so retirement uses rule dispatch.
 */
function queueScene() {
  const world = new Node('World'), owner = new Node('Owner'), node = new Node('Mover');
  owner.id = 'owner'; node.id = 'mover'; node.tags = ['actors'];
  world.addChild(owner); world.addChild(node);
  return { world, owner, node };
}
const queuedBy = (dx, dz = 0, seconds = 1, easing = 'linear') =>
  ({ kind: 'moveBy', dx, dz, seconds, easing, queued: true });
const pos = node => [node.transform.position.x, node.transform.position.z];

for (const [easing, half] of Object.entries({ linear: 0.5, 'ease-in': 0.25, 'ease-out': 0.75, smooth: 0.5 })) {
  test('queued FIFO preserves segment duration and easing: ' + easing, () => {
    const { world, node } = queueScene();
    startMove(node, { ...queuedBy(80, 0, 2), queued: false });
    startMove(node, queuedBy(0, 40, 1, easing));
    startMove(node, queuedBy(-20, 0, 0.5));
    update(world, 1); assert.deepEqual(pos(node), [40, 0]);
    update(world, 1); assert.deepEqual(pos(node), [80, 0]);
    update(world, 0.5); assert.deepEqual(pos(node), [80, 40 * half]);
    update(world, 0.5); assert.deepEqual(pos(node), [80, 40]);
    update(world, 0.25); assert.deepEqual(pos(node), [70, 40]);
    update(world, 0.25); assert.deepEqual(pos(node), [60, 40]);
  });
}

test('queued idle starts immediately and detaches its definition', () => {
  const { world, node } = queueScene(), action = queuedBy(80);
  assert.equal(startMove(node, action), true); action.dx = 999;
  update(world, 0.5); assert.deepEqual(pos(node), [40, 0]);
});

test('queued absolute endpoints and zero-time entries drain at the same boundary', () => {
  const { world, node } = queueScene();
  startMove(node, queuedBy(80));
  startMove(node, queuedBy(0, 40, 0));
  startMove(node, { kind: 'moveTo', x: 20, z: 20, seconds: 1, easing: 'linear', queued: true });
  update(world, 1); assert.deepEqual(pos(node), [80, 40]);
  update(world, 0.5); assert.deepEqual(pos(node), [50, 30]);
  update(world, 0.5); assert.deepEqual(pos(node), [20, 20]);
});

test('overshoot traverses multiple queued boundaries without frame gaps', () => {
  const { world, node } = queueScene();
  startMove(node, queuedBy(80)); startMove(node, queuedBy(0, 40)); startMove(node, queuedBy(-80));
  update(world, 2.5); assert.deepEqual(pos(node), [40, 40]);
  update(world, 0.5); assert.deepEqual(pos(node), [0, 40]);
});

for (const seconds of [0, 1]) test('replace clears running and waiting moves, duration ' + seconds, () => {
  const { world, node } = queueScene();
  startMove(node, queuedBy(80)); startMove(node, queuedBy(0, 40));
  update(world, 0.5);
  startMove(node, { kind: 'moveTo', x: 7, z: 9, seconds, easing: 'linear' });
  update(world, 20); assert.deepEqual(pos(node), [7, 9]);
});

test('position queues leave rotation and scale independent', () => {
  const { world, node } = queueScene();
  startMove(node, queuedBy(80)); startMove(node, queuedBy(0, 40));
  rotateBy(world, 'mover', { degrees: 180, seconds: 2 });
  scaleTo(world, 'mover', { x: 3, z: 5, seconds: 2 });
  update(world, 2);
  assert.deepEqual(pos(node), [80, 40]);
  assert.equal(node.transform.rotation.y, Math.PI);
  assert.deepEqual(node.transform.scale, { x: 3, z: 5, y: 1 });
});

test('pause holds running segment and queue on the exact play clock', () => {
  const { world, node } = queueScene(); let frame;
  const loop = createLoop({ update: dt => update(world, dt), draw() {},
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
  startMove(node, queuedBy(80)); startMove(node, queuedBy(0, 40));
  loop.start(); frame(0); frame(500); assert.deepEqual(pos(node), [40, 0]);
  loop.pause(); frame(9000); assert.deepEqual(pos(node), [40, 0]);
  loop.resume(); frame(10000); assert.deepEqual(pos(node), [40, 0]);
  frame(10500); assert.deepEqual(pos(node), [80, 0]);
  frame(11000); assert.deepEqual(pos(node), [80, 20]); loop.stop();
});

test('Stop empties all queued work and a later queued action starts idle', () => {
  const { world, node } = queueScene();
  startMove(node, queuedBy(80)); startMove(node, queuedBy(0, 40)); update(world, 0.5);
  node.rules = [{ when: { kind: 'worldStart' }, then: { kind: 'stop' } }];
  runRules(world, [], true); update(world, 20); assert.deepEqual(pos(node), [40, 0]);
  startMove(node, queuedBy(20)); update(world, 0.5); assert.deepEqual(pos(node), [50, 0]);
});

test('destroyed target retires queue even if its detached object is retained', () => {
  const { world, owner, node } = queueScene();
  startMove(node, queuedBy(80)); startMove(node, queuedBy(0, 40));
  executeNodeAction(world, owner, { kind: 'destroy', target: { kind: 'tag', value: 'actors' } });
  update(node, 20); assert.deepEqual(pos(node), [0, 0]);
  assert.equal(startMove(node, queuedBy(1)), false);
});

test('destroyed owner drops only its waiting entries, preserving other owners', () => {
  const { world, owner, node } = queueScene();
  const target = { kind: 'tag', value: 'actors' };
  startMove(node, queuedBy(80));
  executeNodeAction(world, owner, { ...queuedBy(0, 40), target });
  startMove(node, queuedBy(20));
  executeNodeAction(world, owner, { kind: 'destroy' });
  update(world, 1.5); assert.deepEqual(pos(node), [90, 0]);
  update(world, 0.5); assert.deepEqual(pos(node), [100, 0]);
});

test('targeted queues use each target channel rather than an owner-wide queue', () => {
  const { world, owner, node } = queueScene();
  const other = new Node('Other'); other.id = 'other'; other.tags = ['actors']; world.addChild(other);
  startMove(node, queuedBy(80, 0, 2));
  assert.equal(executeNodeAction(world, owner, { ...queuedBy(0, 40), target: { kind: 'tag', value: 'actors' } }), 2);
  update(world, 1); assert.deepEqual(pos(node), [40, 0]); assert.deepEqual(pos(other), [0, 40]);
  update(world, 1); assert.deepEqual(pos(node), [80, 0]);
  update(world, 1); assert.deepEqual(pos(node), [80, 40]);
});

for (const kind of ['moveBy', 'moveTo']) test('queued ' + kind + ' code API equals visual rules and roundtrip', () => {
  const a = queueScene(), b = queueScene();
  const then = kind === 'moveBy' ? queuedBy(80) : { kind, x: 80, z: 0, seconds: 1, easing: 'linear', queued: true };
  a.node.rules = [then, queuedBy(0, 40)].map((action, i) => ({ id: 'q' + i, when: { kind: 'worldStart' }, then: action }));
  const saved = serializeScene(a.world), restored = deserializeScene(saved, name => new Node(name));
  assert.deepEqual(serializeScene(restored), saved);
  runRules(a.world, [], true);
  assert.equal((kind === 'moveBy' ? moveBy : moveTo)(b.world, 'mover', then), true);
  moveBy(b.world, 'mover', queuedBy(0, 40));
  for (const dt of [0.25, 0.75, 0.5, 0.5, 5]) {
    update(a.world, dt); update(b.world, dt); assert.deepEqual(pos(a.node), pos(b.node));
  }
  assert.deepEqual(pos(a.node), [80, 40]);
});

test('legacy admission transports the authored chart and preserves absent queue flags', () => {
  const { world, node } = queueScene();
  node.rules = [{ id: 'old', when: { kind: 'worldStart' }, then: { kind: 'moveBy', dx: 80, dz: 0, seconds: 1, easing: 'linear' } }];
  const old = serializeScene(world); old.schemaVersion = 11;
  // Historical queue leaves author dy, never the native dz channel.
  old.world.children[1].rules[0].then={kind:'moveBy',dx:80,dy:0,seconds:1,easing:'linear'};
  const bytes = JSON.stringify(old), migrated = validateProject(old);
  assert.equal(JSON.stringify(old), bytes);
  assert.equal(migrated.schemaVersion, 18);
  assert.deepEqual(migrated.world, { ...old.world, position:{x:0,y:0,z:-0},rotation:{x:0,y:0,z:-0},
    children:old.world.children.map((child,index)=>({...child,position:{x:0,y:0,z:-0},rotation:{x:0,y:0,z:-0},
      rules:index===1?[{...child.rules[0],then:{kind:'moveBy',dx:80,dz:-0,seconds:1,easing:'linear'}}]:child.rules})) });
  assert.equal('queued' in migrated.world.children[1].rules[0].then, false);
  const before = deserializeScene(old, name => new Node(name)), after = deserializeScene(migrated, name => new Node(name));
  runRules(before, [], true); runRules(after, [], true);
  for (const dt of [0.25, 0.5, 0.25]) {
    update(before, dt); update(after, dt); assert.deepEqual(serializeScene(before), serializeScene(after));
  }
});

test('queue timing is deterministic across frame partitions', () => {
  function run(steps) {
    const { world, node } = queueScene();
    for (const action of [queuedBy(80), queuedBy(0, 40, 0), queuedBy(-40, 20, 2, 'ease-in')]) startMove(node, action);
    for (const dt of steps) update(world, dt);
    return pos(node);
  }
  assert.deepEqual(run([2]), run(Array(8).fill(0.25)));
  assert.deepEqual(run([3]), run(Array(12).fill(0.25)));
});

test('queue flag is boolean across transform channels and absent defaults remain absent', () => {
  assert.equal(copyMoveAction({ ...queuedBy(1), queued: 'yes' }), null);
  assert.equal(copyMoveAction({ kind: 'rotateBy', degrees: 90, seconds: 1, easing: 'linear', queued: true }).queued, true);
  const action = { ...queuedBy(1) }; delete action.queued;
  assert.deepEqual(copyMoveAction(action), action);
  assert.deepEqual(copyMoveAction({ ...action, queued: false }), { ...action, queued: false });
});


/**
 * Multiplicative scale proofs use the real movement, rules, codec and play clock.
 * Exact binary fractions keep samples deterministic without timing tolerances.
 * Scale factors are XY data; runtime endpoints and elapsed time never serialize.
 */
const multiply = (x = 1.5, z = x, seconds = 1, easing = 'linear') =>
  ({ kind: 'scaleBy', x, z, seconds, easing });
for (const [easing, values] of Object.entries(samples)) {
  test('scale by captures current XY endpoints on the play clock: ' + easing, () => {
    const { world, node } = scene(); let frame;
    Object.assign(node.transform.scale, { x: 2, z: 4, y: 7 });
    const loop = createLoop({ update: dt => update(world, dt), draw() {},
      requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
    assert.equal(scaleBy(world, 'mover', multiply(3, 0.5, 2, easing)), true);
    assert.deepEqual(node.transform.scale, { x: 2, z: 4, y: 7 });
    loop.start(); frame(0);
    values.forEach((u, i) => {
      frame((i + 1) * 500);
      assert.deepEqual(node.transform.scale, { x: 2 + 4*u, z: 4 - 2*u, y: 7 });
    });
    frame(2000); assert.deepEqual(node.transform.scale, { x: 6, z: 2, y: 7 }); loop.stop();
  });
  test('scale by is deterministic across frame partitions: ' + easing, () => {
    const a = scene(), b = scene();
    for (const entry of [a, b]) scaleBy(entry.world, 'mover', multiply(3, 0.5, 2, easing));
    update(a.world, 1.5); for (let i = 0; i < 6; i++) update(b.world, 0.25);
    assert.deepEqual(a.node.transform.scale, b.node.transform.scale);
    update(a.world, 0.5); update(b.world, 0.5);
    assert.deepEqual(a.node.transform.scale, b.node.transform.scale);
  });
}
test('sequential scale by captures each landing and compounds the product', () => {
  const { world, node } = scene();
  for (const [factor, expected] of [[1.5, 1.5], [1.5, 2.25], [0.5, 1.125]]) {
    assert.equal(scaleBy(world, 'mover', multiply(factor)), true); update(world, 1);
    assert.deepEqual(node.transform.scale, { x: expected, z: expected, y: 1 });
  }
});
for (const seconds of [0, 1, 5]) test('factor one is a legal no-op glide: ' + seconds, () => {
  const { world, node } = scene(); Object.assign(node.transform.scale, { x: 3, z: 7 });
  assert.equal(scaleBy(world, 'mover', multiply(1, 1, seconds)), true);
  update(world, 0.5); update(world, 10);
  assert.deepEqual(node.transform.scale, { x: 3, z: 7, y: 1 });
});
for (const bad of [0, -1, '1.5', NaN, Infinity]) {
  for (const axis of ['x', 'z']) test('invalid scale by factor is rejected atomically: ' + axis + ' ' + bad, () => {
    const { world, node } = scene(); scaleTo(world, 'mover', { x: 5, z: 9, seconds: 2 });
    update(world, 0.5); const held = { ...node.transform.scale };
    const action = { ...multiply(), [axis]: bad };
    assert.match(scaleByError(action), /finite positive number greater than zero/);
    assert.throws(() => scaleBy(world, 'mover', action), /Scale by factor/);
    assert.equal(copyMoveAction(action), null); assert.equal(startMove(node, action), false);
    assert.equal(executeNodeAction(world, node, action), 0);
    assert.deepEqual(node.transform.scale, held);
    update(world, 1.5); assert.deepEqual(node.transform.scale, { x: 5, z: 9, y: 1 });
  });
}
test('scale channel replacements capture the interpolated scale without queueing', () => {
  const { world, node } = scene();
  scaleTo(world, 'mover', { x: 5, z: 9, seconds: 2 }); update(world, 0.5);
  assert.deepEqual(node.transform.scale, { x: 2, z: 3, y: 1 });
  scaleBy(world, 'mover', multiply(3, 2)); update(world, 0.5);
  assert.deepEqual(node.transform.scale, { x: 4, z: 4.5, y: 1 });
  scaleBy(world, 'mover', multiply(0.5)); update(world, 1);
  assert.deepEqual(node.transform.scale, { x: 2, z: 2.25, y: 1 });
  scaleBy(world, 'mover', multiply(10)); update(world, 0.5);
  scaleTo(world, 'mover', { x: 7, z: 8, seconds: 0 }); update(world, 100);
  assert.deepEqual(node.transform.scale, { x: 7, z: 8, y: 1 });
  for (const queued of [true, false]) assert.equal(copyMoveAction({ ...multiply(), queued }).queued, queued);
});
for (const kind of ['name', 'tag']) test('targeted scale by visits every exact match in tree order: ' + kind, () => {
  const { world, node } = scene();
  const first = new Node('Pair'), second = new Node('Pair'), other = new Node('pair');
  first.tags = second.tags = ['actors']; other.tags = ['Actors'];
  world.addChild(first); first.addChild(second); world.addChild(other);
  const order = [];
  for (const [i, target] of [first, second].entries()) {
    let value = i + 2;
    Object.defineProperty(target.transform.scale, 'x', { enumerable: true,
      get: () => value, set: next => { order.push(i); value = next; } });
  }
  const target = { kind, value: kind === 'name' ? 'Pair' : 'actors' };
  assert.equal(executeNodeAction(world, node, { ...multiply(2, 3, 0), target }), 2);
  assert.deepEqual(order, [0, 1]);
  assert.deepEqual([first.transform.scale.x, second.transform.scale.x], [4, 6]);
  assert.deepEqual([first.transform.scale.z, second.transform.scale.z], [3, 3]);
  assert.equal(other.transform.scale.x, 1); assert.equal(node.transform.scale.x, 1);
  assert.equal(executeNodeAction(world, node, { ...multiply(), target: { kind, value: '' } }), 0);
  assert.equal(executeNodeAction(world, node, multiply(2, 2, 0)), 1);
  assert.equal(node.transform.scale.x, 2);
});
test('scale by pause holds exactly and Stop rule cancels pending ownership', () => {
  const { world, node } = scene(); let frame;
  const loop = createLoop({ update: dt => update(world, dt), draw() {},
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
  scaleBy(world, 'mover', multiply(3, 5, 2)); loop.start(); frame(0); frame(500);
  const held = { ...node.transform.scale }; assert.equal(held.x, 1.5);
  loop.pause(); frame(9000); assert.deepEqual(node.transform.scale, held);
  loop.resume(); frame(10000); assert.deepEqual(node.transform.scale, held);
  frame(10500); assert.equal(node.transform.scale.x, 2);
  node.rules = [{ when: { kind: 'worldStart' }, then: { kind: 'stop' } }];
  runRules(world, [], true); frame(20000); assert.equal(node.transform.scale.x, 2); loop.stop();
});
test('scale by preview Stop cannot mutate or resume work in the editing world', () => {
  const state = createEditorState(), node = state.addNode('rect');
  const saved = serializeScene(state.root), play = deserializeScene(saved, name => new Node(name)); let frame;
  const loop = createLoop({ update: dt => update(play, dt), draw() {},
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
  scaleBy(play, node.id, multiply(3)); loop.start(); frame(0); frame(500); loop.stop(); frame(5000);
  assert.equal(play.children[0].transform.scale.x, 2);
  assert.deepEqual(serializeScene(state.root), saved);
  const fresh = deserializeScene(saved, name => new Node(name)); update(fresh, 10);
  assert.equal(fresh.children[0].transform.scale.x, 1);
});
test('scale by pauses pulse phase and writes exactly like scale to', () => {
  const { world, node } = scene(); node.behaviors = { pulse: { kind: 'pulse', speed: 1, amount: 0.25 } };
  update(world, 0.25); assert.equal(node.transform.scale.x, 1.25);
  scaleBy(world, 'mover', multiply(2, 4));
  update(world, 0.5); assert.deepEqual(node.transform.scale, { x: 1.875, z: 3.125, y: 1 });
  update(world, 0.5); assert.deepEqual(node.transform.scale, { x: 2.5, z: 5, y: 1 });
  update(world, 0.5); assert.equal(node.transform.scale.x, 0.75);
});
test('scale by authoring, targeted code API, serialization and rules stay in parity', () => {
  const state = createEditorState(), node = state.addNode('rect'); state.addTag(node, 'actors');
  const then = { ...multiply(1.5, 0.5, 2, 'smooth'), target: { kind: 'tag', value: 'actors' } };
  assert.equal(state.addRule(node, { id: 'scale', when: { kind: 'worldStart' }, then }), true);
  const saved = serializeScene(state.root), play = deserializeScene(saved, name => new Node(name));
  const code = deserializeScene(saved, name => new Node(name));
  assert.deepEqual(serializeScene(play), saved); assert.deepEqual(copyRule(node.rules[0]).then, then);
  runRules(play, [], true); assert.equal(scaleBy(code, node.id, then), true);
  for (const dt of [0.25, 0.75, 1]) { update(play, dt); update(code, dt);
    assert.deepEqual(serializeScene(play), serializeScene(code)); }
  const runtimeCopy = deserializeScene(serializeScene(play), name => new Node(name));
  update(runtimeCopy, 10); assert.equal(runtimeCopy.children[0].transform.scale.x, 1.5);
  const oldBytes = JSON.stringify(saved); assert.deepEqual(validateProject(saved), saved);
  assert.equal(JSON.stringify(saved), oldBytes);
  for (const factor of [0, -2, '2']) {
    const bad = structuredClone(saved); bad.world.children[0].rules[0].then.x = factor;
    assert.throws(() => validateProject(bad), /Scale by factor X/);
    assert.equal(state.addRule(node, { id: 'scale', when: { kind: 'worldStart' }, then: { ...then, x: factor } }), false);
    assert.deepEqual(serializeScene(state.root), saved);
  }
});


test('existing project envelope and old action records remain byte-for-byte unchanged', () => {
  const { world, node } = scene();
  node.rules = [{ id: 'old-scale', when: { kind: 'worldStart' },
    then: { kind: 'scaleTo', x: 2, z: -3, seconds: 1, easing: 'linear' } }];
  const old = serializeScene(world), bytes = JSON.stringify(old);
  const decoded = deserializeScene(old, name => new Node(name));
  assert.deepEqual(validateProject(old), old);
  assert.equal(JSON.stringify(old), bytes);
  assert.equal(JSON.stringify(serializeScene(decoded)), bytes);
  assert.equal('queued' in decoded.children[0].children[0].rules[0].then, false);
  runRules(decoded, [], true); update(decoded, 1);
  assert.deepEqual(decoded.children[0].children[0].transform.scale, { x: 2, z: -3, y: 1 });
});

/**
 * Choreography proofs exercise public helpers, visual authoring, rule dispatch,
 * serialization and the same fake play clock used by the actual preview loop.
 * Nothing depends on wall time, browser layout, dependencies or private state.
 */
const choreoHelpers = { moveBy, moveTo, rotateBy, rotateTo, scaleBy, scaleTo };
const turn = (degrees, seconds = 1, extra = {}) =>
  ({ kind: 'rotateBy', degrees, seconds, easing: 'linear', queued: true, ...extra });
const grow = (x, seconds = 1, extra = {}) =>
  ({ kind: 'scaleBy', x, z: x, seconds, easing: 'linear', queued: true, ...extra });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, actual + ' != ' + expected);
const degreesOf = node => node.transform.rotation.y * 180 / Math.PI;

for (const easing of Object.keys(samples)) {
  for (const channel of ['rotation', 'scale']) test('choreography FIFO duration and easing on play clock: ' + channel + ' ' + easing, () => {
    const { world, node } = scene(); let frame;
    const first = channel === 'rotation' ? turn(80, 2) : grow(5, 2);
    const second = channel === 'rotation' ? turn(40, 1, { easing }) : grow(2, 1, { easing });
    startMove(node, first); startMove(node, second);
    const loop = createLoop({ update: dt => update(world, dt), draw() {},
      requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
    loop.start(); frame(0); frame(1000);
    near(channel === 'rotation' ? degreesOf(node) : node.transform.scale.x, channel === 'rotation' ? 40 : 3);
    frame(2000);
    samples[easing].forEach((u, i) => {
      frame(2250 + i * 250);
      near(channel === 'rotation' ? degreesOf(node) : node.transform.scale.x,
        channel === 'rotation' ? 80 + 40*u : 5 + 5*u);
    });
    frame(3000); near(channel === 'rotation' ? degreesOf(node) : node.transform.scale.x, channel === 'rotation' ? 120 : 10);
    loop.stop();
  });
}
for (const kind of Object.keys(choreoHelpers)) test('queued idle authoring code parity and metadata roundtrip: ' + kind, () => {
  const state = createEditorState(), owner = state.addNode('rect');
  const options = { seconds: 1, easing: 'smooth', queued: true, label: 'dance', loop: true,
    ...(kind.startsWith('rotate') ? { degrees: 80 } : kind === 'moveBy' ? { dx: 40, dz: 20 } : { x: 2, z: 4 }) };
  const then = { kind, ...options };
  assert.equal(state.addRule(owner, { id: 'dance', when: { kind: 'worldStart' }, then }), true);
  const saved = serializeScene(state.root), bytes = JSON.stringify(saved);
  const visual = deserializeScene(saved, name => new Node(name));
  const code = deserializeScene(saved, name => new Node(name));
  assert.deepEqual(serializeScene(visual), saved);
  assert.deepEqual(copyRule(owner.rules[0]).then, then);
  runRules(visual, [], true);
  assert.equal(choreoHelpers[kind](code, owner.id, options), true);
  for (const dt of [0.25, 0.75, 0.5, 1, 0.5]) {
    update(visual, dt); update(code, dt);
    assert.deepEqual(visual.children[0].transform, code.children[0].transform);
  }
  assert.notEqual(JSON.stringify(visual.children[0].transform), JSON.stringify(owner.transform));
  assert.equal(JSON.stringify(serializeScene(state.root)), bytes);
  assert.equal(JSON.stringify(serializeScene(deserializeScene(saved, name => new Node(name)))), bytes);
});

test('rotation and scale queues start idle immediately and capture relative landing bases', () => {
  const { world, node } = scene();
  startMove(node, turn(80)); startMove(node, turn(40));
  startMove(node, grow(2)); startMove(node, grow(3));
  update(world, 0.5); near(degreesOf(node), 40); assert.equal(node.transform.scale.x, 1.5);
  update(world, 1); near(degreesOf(node), 100); assert.equal(node.transform.scale.x, 4);
  update(world, 0.5); near(degreesOf(node), 120); assert.equal(node.transform.scale.x, 6);
});
for (const replaced of ['position', 'rotation', 'scale']) test('replacement clears only its own queue: ' + replaced, () => {
  const { world, node } = scene(); node.transform.position.x = 0;
  for (const action of [queuedBy(80), queuedBy(40), turn(80), turn(40), grow(2), grow(3)]) startMove(node, action);
  update(world, 0.5);
  const replacement = replaced === 'position' ? { kind: 'moveTo', x: -20, z: 0 }
    : replaced === 'rotation' ? { kind: 'rotateTo', degrees: -40 } : { kind: 'scaleTo', x: 4, z: 8 };
  startMove(node, { ...replacement, seconds: 0.5, easing: 'linear' });
  update(world, 1.5);
  near(node.transform.position.x, replaced === 'position' ? -20 : 120);
  near(degreesOf(node), replaced === 'rotation' ? -40 : 120);
  near(node.transform.scale.x, replaced === 'scale' ? 4 : 6);
});

test('all queued channels hold with pause and resume through the real play clock', () => {
  const { world, node } = scene(); let frame;
  for (const action of [turn(80), turn(40), grow(2), grow(3)]) startMove(node, action);
  const loop = createLoop({ update: dt => update(world, dt), draw() {},
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
  loop.start(); frame(0); frame(500); const held = JSON.stringify(node.transform);
  loop.pause(); frame(9000); assert.equal(JSON.stringify(node.transform), held);
  loop.resume(); frame(10000); assert.equal(JSON.stringify(node.transform), held);
  frame(11500); near(degreesOf(node), 120); assert.equal(node.transform.scale.x, 6); loop.stop();
});
for (const ending of ['stop', 'destroy']) test('choreography lifecycle retires active and queued work: ' + ending, () => {
  const { world, node } = scene();
  for (const action of [turn(80), turn(40), grow(2), grow(3)]) startMove(node, action);
  update(world, 0.5); const held = JSON.stringify(node.transform);
  if (ending === 'destroy') executeNodeAction(world, node, { kind: 'destroy' });
  else { node.rules = [{ when: { kind: 'worldStart' }, then: { kind: 'stop' } }]; runRules(world, [], true); }
  update(world, 10); assert.equal(JSON.stringify(node.transform), held);
  assert.equal(startMove(node, turn(10)), ending !== 'destroy');
});
for (const kind of ['name', 'tag']) test('rotate scale and cancellation resolve every target in tree order: ' + kind, () => {
  const { world, node } = scene(), child = new Node('Mover'); node.addChild(child);
  node.tags = child.tags = ['actors'];
  const target = { kind, value: kind === 'name' ? 'Mover' : 'actors' };
  const order = [];
  for (const [index, item] of [node, child].entries()) {
    let y = 0;
    Object.defineProperty(item.transform.rotation, 'y', { enumerable: true, get: () => y,
      set: value => { y = value; order.push(index); } });
  }
  assert.equal(executeNodeAction(world, node, { ...turn(80, 0), target }), 2);
  assert.deepEqual(order, [0, 1]);
  for (const action of [turn(80), turn(400, 1, { label: 'cut' }), grow(2), grow(9, 1, { label: 'cut' })]) {
    assert.equal(executeNodeAction(world, node, { ...action, target }), 2);
  }
  assert.equal(cancelQueuedByLabel(world, node.id, { label: 'cut', target }), true);
  update(world, 3);
  for (const item of [node, child]) { near(degreesOf(item), 160); assert.equal(item.transform.scale.x, 2); }
});

test('retired owners cannot restart targeted loops or queued scale and rotation', () => {
  const { world, node } = scene(), owner = new Node('Conductor'); world.addChild(owner);
  const target = { kind: 'name', value: 'Mover' };
  for (const action of [turn(80), grow(2)]) startMove(node, action);
  for (const action of [turn(400, 1, { loop: true }), grow(9, 1, { loop: true })]) executeNodeAction(world, owner, { ...action, target });
  executeNodeAction(world, owner, { kind: 'destroy' }); update(world, 4);
  near(degreesOf(node), 80); assert.equal(node.transform.scale.x, 2);
});

test('cancel label removes only matching waiting entries across all channels', () => {
  const { world, node } = scene(); node.transform.position.x = 0;
  for (const action of [queuedBy(80), turn(80), grow(2)]) {
    startMove(node, { ...action, label: 'cut' });
    startMove(node, { ...action, label: 'cut' });
    startMove(node, { ...action, label: 'keep' });
    startMove(node, action);
  }
  update(world, 0.5); const held = JSON.stringify(node.transform);
  assert.equal(executeNodeAction(world, node, { kind: 'cancelQueuedByLabel', label: 'missing' }), 1);
  assert.equal(cancelQueuedByLabel(world, node.id, { label: 'cut' }), true);
  assert.equal(JSON.stringify(node.transform), held);
  update(world, 0.5); near(degreesOf(node), 80); assert.equal(node.transform.scale.x, 2);
  update(world, 2); near(degreesOf(node), 240); assert.equal(node.transform.scale.x, 8); assert.equal(node.transform.position.x, 240);
});

for (const field of ['label', 'loop']) for (const queued of [undefined, false]) test('reject unqueued ' + field + ' without state change: ' + queued, () => {
  const { world, node } = scene(); startMove(node, turn(80)); startMove(node, turn(40));
  const action = { ...turn(900), queued, [field]: field === 'label' ? 'bad' : true };
  if (queued === undefined) delete action.queued;
  assert.equal(copyMoveAction(action), null);
  const held = JSON.stringify(node.transform);
  assert.throws(() => executeNodeAction(world, node, action), /requires a queued action/);
  assert.throws(() => rotateBy(world, node.id, action), /requires a queued action/);
  assert.equal(JSON.stringify(node.transform), held);
  const state = createEditorState(), edited = state.addNode('rect');
  const before = serializeScene(state.root);
  assert.equal(state.addRule(edited, { when: { kind: 'worldStart' }, then: action }), false);
  assert.deepEqual(serializeScene(state.root), before);
  update(world, 2); near(degreesOf(node), 120);
});

for (const channel of ['position', 'rotation', 'scale']) test('loop joins the back and label cancellation stops its waiting turn: ' + channel, () => {
  const { world, node } = scene(); node.transform.position.x = 0;
  const a = channel === 'rotation' ? turn(80) : channel === 'scale' ? grow(2) : queuedBy(80);
  const read = () => channel === 'rotation' ? degreesOf(node) : channel === 'scale' ? node.transform.scale.x : node.transform.position.x;
  startMove(node, { ...a, label: 'orbit', loop: true });
  startMove(node, { ...a, seconds: 2, label: 'bridge' });
  update(world, 1); near(read(), channel === 'scale' ? 2 : 80);
  update(world, 2); near(read(), channel === 'scale' ? 4 : 160);
  // The loop runs again only after the bridge, and recaptures its relative base.
  update(world, 1); near(read(), channel === 'scale' ? 8 : 240);
  startMove(node, { ...a, seconds: 2, label: 'survivor' });
  update(world, 1); near(read(), channel === 'scale' ? 16 : 320);
  assert.equal(cancelQueuedByLabel(world, node.id, { label: 'orbit' }), true);
  update(world, 10); near(read(), channel === 'scale' ? 32 : 400);
});
for (const ending of ['stop', 'replace', 'destroy']) test('loop ends through lifecycle: ' + ending, () => {
  const { world, node } = scene(); startMove(node, turn(80, 1, { label: 'orbit', loop: true }));
  update(world, 2); near(degreesOf(node), 160);
  if (ending === 'replace') startMove(node, { kind: 'rotateTo', degrees: 30, seconds: 1, easing: 'linear' });
  else if (ending === 'stop') cancelMove(node);
  else retireMove(node);
  update(world, 20); near(degreesOf(node), ending === 'replace' ? 30 : 160);
});

test('cancellation has identical code and visual serialization paths', () => {
  const state = createEditorState(), node = state.addNode('rect');
  for (const [i, then] of [turn(80), turn(400, 1, { label: 'cut', loop: true }), grow(2), grow(9, 1, { label: 'cut' })].entries()) {
    assert.equal(state.addRule(node, { id: 'start' + i, when: { kind: 'worldStart' }, then }), true);
  }
  const then = { kind: 'cancelQueuedByLabel', label: 'cut', target: { kind: 'name', value: node.name } };
  assert.equal(state.addRule(node, { id: 'cancel', when: { kind: 'after', seconds: 0.5 }, then }), true);
  const saved = serializeScene(state.root), a = deserializeScene(saved, name => new Node(name)), b = deserializeScene(saved, name => new Node(name));
  assert.deepEqual(serializeScene(a), saved); assert.deepEqual(copyRule(node.rules.at(-1)).then, then);
  runRules(a, [], true); runRules(b, [], true);
  update(a, 0.5); update(b, 0.5); runRules(a, [], false, undefined, 0.5);
  assert.equal(cancelQueuedByLabel(b, node.id, then), true);
  update(a, 10); update(b, 10); assert.deepEqual(a.children[0].transform, b.children[0].transform);
  near(degreesOf(a.children[0]), 80); assert.equal(a.children[0].transform.scale.x, 2);
});

for (const loop of [false, true]) test('cross-channel choreography deterministic across frame partitions: loop ' + loop, () => {
  function run(steps) {
    const { world, node } = scene();
    for (const action of [turn(80, 1, { loop, label: 'dance' }), turn(40, 0.5, { easing: 'ease-in' }),
      grow(2, 1, { loop, label: 'dance' }), grow(0.5, 0.5, { easing: 'smooth' })]) startMove(node, action);
    steps.forEach(dt => update(world, dt)); return node.transform;
  }
  const a = run([3]), b = run(Array(12).fill(0.25));
  near(a.rotation.y, b.rotation.y); near(a.scale.x, b.scale.x);
});

test('instant queued entries and zero-duration loops cannot hang the movement pass', () => {
  const { world, node } = scene();
  startMove(node, turn(80)); startMove(node, turn(40, 0)); startMove(node, turn(20));
  update(world, 1.5); near(degreesOf(node), 130);
  cancelMove(node); startMove(node, grow(2, 0, { loop: true, label: 'instant' }));
  update(world, 0.25); assert.ok(Number.isFinite(node.transform.scale.x));
  cancelMove(node); const held = node.transform.scale.x; update(world, 100); assert.equal(node.transform.scale.x, held);
});

/**
 * Owner ruling: cancellation preserves the running interpolation, but removes
 * its permission to re-enter. The existing action flag is the only loop state.
 * Positive-duration exact clock samples prove that cancel is not replacement.
 */
for (const channel of ['position', 'rotation', 'scale']) {
  for (const [easing, values] of Object.entries(samples)) test('active loop cancel keeps landing duration and easing: ' + channel + ' ' + easing, () => {
    const { world, node } = scene(); node.transform.position.x = 0;
    const action = channel === 'rotation' ? turn(80, 2, { easing, loop: true, label: 'orbit' })
      : channel === 'scale' ? grow(5, 2, { easing, loop: true, label: 'orbit' })
      : { ...queuedBy(80, 0, 2, easing), loop: true, label: 'orbit' };
    const read = () => channel === 'rotation' ? degreesOf(node) : channel === 'scale' ? node.transform.scale.x : node.transform.position.x;
    const expected = u => channel === 'scale' ? 1 + 4*u : 80*u;
    startMove(node, action); update(world, 0.5); near(read(), expected(values[0]));
    const held = read(); cancelQueuedByLabel(world, node.id, { label: 'orbit' }); near(read(), held);
    update(world, 0.5); near(read(), expected(values[1]));
    update(world, 0.5); near(read(), expected(values[2]));
    update(world, 0.5); near(read(), expected(1));
    update(world, 20); near(read(), expected(1));
    // Runtime suppression never mutates the caller's serializable definition.
    assert.equal(action.loop, true);
  });
}

test('active matching loops stop re-entry across channels while other queues survive', () => {
  const { world, node } = scene(); node.transform.position.x = 0;
  for (const action of [queuedBy(80), turn(80), grow(2)]) {
    startMove(node, { ...action, label: 'orbit', loop: true });
    startMove(node, { ...action, label: 'orbit', loop: true });
    startMove(node, { ...action, label: 'keep' });
    startMove(node, action);
  }
  update(world, 0.5);
  executeNodeAction(world, node, { kind: 'cancelQueuedByLabel', label: 'orbit' });
  update(world, 0.5); near(degreesOf(node), 80); assert.equal(node.transform.scale.x, 2);
  update(world, 2); near(degreesOf(node), 240); assert.equal(node.transform.scale.x, 8); assert.equal(node.transform.position.x, 240);
  update(world, 20); near(degreesOf(node), 240); assert.equal(node.transform.scale.x, 8);
});

test('cancel missing labels never suppresses another active loop', () => {
  const { world, node } = scene();
  startMove(node, turn(80, 1, { label: 'keep', loop: true }));
  update(world, 0.5); cancelQueuedByLabel(world, node.id, { label: 'missing' });
  update(world, 2.5); near(degreesOf(node), 240);
});

test('active looping named run cancels through both visual rules and code helpers', () => {
  const state = createEditorState(), node = state.addNode('rect');
  for (const [i, then] of [turn(80, 1, { loop: true, label: 'dance' }), turn(40, 1, { loop: true, label: 'dance' })].entries()) {
    assert.equal(state.addRule(node, { id: 'dance' + i, when: { kind: 'worldStart' }, then }), true);
  }
  assert.equal(state.addRule(node, { id: 'cancel', when: { kind: 'after', seconds: 2.5 },
    then: { kind: 'cancelQueuedByLabel', label: 'dance' } }), true);
  const saved = serializeScene(state.root), a = deserializeScene(saved, name => new Node(name)), b = deserializeScene(saved, name => new Node(name));
  runRules(a, [], true); runRules(b, [], true);
  update(a, 2.5); update(b, 2.5);
  runRules(a, [], false, undefined, 2.5); cancelQueuedByLabel(b, node.id, { label: 'dance' });
  near(degreesOf(a.children[0]), 160); near(degreesOf(b.children[0]), 160);
  update(a, 0.5); update(b, 0.5); near(degreesOf(a.children[0]), 200);
  update(a, 20); update(b, 20); near(degreesOf(a.children[0]), 200);
  assert.deepEqual(a.children[0].transform, b.children[0].transform);
  assert.deepEqual(serializeScene(state.root), saved);
});
