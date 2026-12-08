import { serializeScene, deserializeScene, snapshotNode } from '../editor/js/project.js';
import { importAsset } from '../src/assets.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { update as move } from '../src/systems/movement.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createKeyState, reduceKey, consumeTaps } from '../src/key-state.js';
import { Node } from '../src/node.js';
import { collectTouches } from '../src/systems/collision.js';
import { spawnAction, SPAWN_CAP, runRules } from '../src/systems/rules.js';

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

/** Exercise spawn through the same snapshots and passes used by Play. */
test('spawn: detached template creates a moving, rendered and collidable play node only', () => {
  const { world, a, b } = scene();
  importAsset(world, 'Appearance', 'data:image/png;base64,AAAA');
  b.assetId = 'image-1';
  b.behaviors = { drift: { kind: 'drift', vx: 2, vy: 0 } };
  b.rules = [{ id: 'on-touch', ...touch('anything', { kind: 'changeColor', color: '#abcdef' }) },
    { id: 'on-key', when: { kind: 'key', code: 'KeyD', label: 'D', mode: 'tapped' }, then: { kind: 'destroy' } }];
  a.rules = [{ id: 'birth', ...start(spawnAction(snapshotNode(b), { x: 1 })) }];
  b.shape.color = '#111111';
  world.children.pop();
  const saved = JSON.stringify(serializeScene(world));
  const play = deserializeScene(saved, name => new Node(name));
  runRules(play, [], true);
  const born = play.children[1];
  assert.equal(born.assetId, 'image-1');
  assert.equal(born.shape.color, '#ffffff');
  assert.equal(born.behaviors.drift.vx, 2);
  assert.notEqual(born.id, b.id);
  let circles = 0;
  const ctx = new Proxy({}, { get: (_, key) => key === 'arc' ? () => circles++ : () => {} });
  createRenderer2D({ getContext: () => ctx, ownerDocument: { createElement: () => ({ complete: false }) }, width: 20, height: 20 }).draw(play);
  assert.equal(circles, 1);
  move(play, 0.5);
  assert.equal(born.transform.position.x, 2);
  const pairs = collectTouches(play);
  assert.ok(pairs.some(pair => pair.includes(born)));
  runRules(play, pairs, false);
  assert.equal(born.shape.color, '#abcdef');
  runRules(play, [], false, { held: new Set(), taps: ['KeyD'] });
  assert.equal(play.children.length, 1);
  assert.equal(JSON.stringify(serializeScene(world)), saved);
});

test('spawn: default touch cooldown uses simulation time and touched position', () => {
  const { world, a, b } = scene();
  b.transform.position.x = 4;
  a.rules = [touch(b.id, spawnAction(snapshotNode(b), { x: 3, y: -2 }))];
  const pairs = [[a, b]];
  runRules(world, pairs, true);
  assert.equal(world.children[2].transform.position.x, 7);
  assert.equal(world.children[2].transform.position.y, -2);
  runRules(world, pairs, false, undefined, 0.499);
  assert.equal(world.children.length, 3);
  runRules(world, pairs, false, undefined, 0.001);
  assert.equal(world.children.length, 4);
});

test('spawn: cumulative cap survives removals and IDs are unique', () => {
  const { world, a, b } = scene();
  a.id = 'spawn-1';
  a.rules = [touch(b.id, spawnAction(snapshotNode(b), { cooldown: 0 }))];
  const ids = new Set([a.id, b.id]);
  for (let i = 0; i < SPAWN_CAP; i++) {
    runRules(world, [[a, b]], false);
    const born = world.children.pop();
    assert.ok(!ids.has(born.id));
    ids.add(born.id);
  }
  runRules(world, [[a, b]], false);
  assert.equal(world.children.length, 2);
});
