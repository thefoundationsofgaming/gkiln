import test from 'node:test';
import assert from 'node:assert/strict';
import { createKeyState, reduceKey, consumeTaps } from '../src/key-state.js';
import { Node } from '../src/node.js';
import { collectTouches } from '../src/systems/collision.js';
import { runRules } from '../src/systems/rules.js';

function scene() {
  const world = new Node('Scene');
  const a = new Node('Rectangle'), b = new Node('Circle');
  a.shape = { kind: 'rect', w: 10, h: 10, color: '#000000' };
  b.shape = { kind: 'circle', r: 5, color: '#ffffff' };
  b.id = 'target';
  world.addChild(a);
  world.addChild(b);
  return { world, a, b };
}
const start = then => ({ when: { kind: 'worldStart' }, then });
const touch = (target, then) => ({ when: { kind: 'touch', target }, then });

test('rules: touch anything destroys after the walk without skipping siblings', () => {
  const { world, a, b } = scene();
  a.rules = [touch('anything', { kind: 'destroy' })];
  b.rules = [touch('anything', { kind: 'changeColor', color: '#123456' })];
  runRules(world, collectTouches(world), false);
  assert.equal(world.children.length, 1);
  assert.equal(world.children[0], b);
  assert.equal(b.shape.color, '#123456');
});

test('rules: touch specific matches only the named ID and repeats while touching', () => {
  const { world, a, b } = scene();
  a.rules = [touch('target', { kind: 'push', vx: 1, vy: 0 })];
  b.id = 'other';
  runRules(world, collectTouches(world), false);
  assert.equal(a.behaviors, undefined);
  b.id = 'target';
  for (let i = 0; i < 2; i++) runRules(world, collectTouches(world), false);
  assert.equal(a.behaviors.drift.vx, 2);
});

test('rules: world start pushes once and creates drift on a stationary shape', () => {
  const { world, a } = scene();
  a.rules = [start({ kind: 'push', vx: 3, vy: -2 })];
  runRules(world, [], true);
  runRules(world, [], false);
  assert.deepEqual(a.behaviors.drift, { kind: 'drift', vx: 3, vy: -2 });
});

test('rules: reverse negates, push adds, and stop zeroes movement', () => {
  const { world, a } = scene();
  const drift = { kind: 'drift', vx: 4, vy: -3 };
  a.behaviors = { drift };
  a.rules = [start({ kind: 'reverse' })];
  runRules(world, [], true);
  assert.deepEqual([drift.vx, drift.vy], [-4, 3]);
  a.rules = [start({ kind: 'push', vx: 2, vy: 5 })];
  runRules(world, [], true);
  assert.deepEqual([drift.vx, drift.vy], [-2, 8]);
  a.rules = [start({ kind: 'stop' })];
  runRules(world, [], true);
  assert.deepEqual([drift.vx, drift.vy], [0, 0]);
});

test('rules: no matching condition leaves the world untouched', () => {
  const { world, a, b } = scene();
  b.transform.position.x = 50;
  a.rules = [touch('anything', { kind: 'destroy' }), start({ kind: 'stop' })];
  const before = JSON.stringify(world);
  runRules(world, collectTouches(world), false);
  assert.equal(JSON.stringify(world), before);
});

/** Advance the same input snapshot used by both play surfaces. */
function keyboardScene(mode) {
  const { world, a, b } = scene();
  a.rules = [{ when: { kind: 'key', code: 'ArrowUp', label: 'Up Arrow', mode },
    then: { kind: 'push', vx: 1, vy: 0 } }];
  let keys = createKeyState();
  return { a, b, event(type, repeat) { keys = reduceKey(keys, { type, code: 'ArrowUp', repeat }); },
    frame() {
      runRules(world, collectTouches(world), false, keys);
      keys = consumeTaps(keys);
    } };
}

test('rules: held key pushes each frame until release and coexists with touch', () => {
  const { a, b, event, frame } = keyboardScene('held');
  b.rules = [touch('anything', { kind: 'changeColor', color: '#112233' })];
  frame();
  assert.equal(a.behaviors?.drift, undefined);
  assert.equal(b.shape.color, '#112233');
  event('press');
  frame();
  frame();
  assert.equal(a.behaviors.drift.vx, 2);
  event('release');
  frame();
  assert.equal(a.behaviors.drift.vx, 2);
});

test('rules: tapped key fires once per physical press, never on repeat', () => {
  const { a, event, frame } = keyboardScene('tapped');
  frame();
  assert.equal(a.behaviors?.drift, undefined);
  event('press');
  frame();
  event('press', true);
  frame();
  assert.equal(a.behaviors.drift.vx, 1);
  event('release');
  event('press');
  event('release');
  event('press');
  frame();
  frame();
  assert.equal(a.behaviors.drift.vx, 3);
});
