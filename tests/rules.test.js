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

/**
 * Collision edge and retirement contracts using the real movement, collision,
 * rules, editor codec, camera resolver, and injected animation scheduler.
 * Frame indices are deterministic; no wall clock or alternate detector is used.
 */
import { createEditorState } from '../editor/js/editor-state.js';
import { createLoop } from '../src/loop.js';
import { resetOverlaps, overlapEdges } from '../src/systems/collision.js';
import { getVariable, setVariable } from '../src/variables.js';
import { playCameraView } from '../src/transform.js';

function pickupScene() {
  const state = createEditorState();
  state.createVariable('score');
  const player = state.addNode('rect', { x: 100, y: 100 });
  const coin = state.addNode('circle', { x: 200, y: 100 });
  state.renameNode(player, 'Player'); state.renameNode(coin, 'Coin');
  player.shape = { kind: 'rect', w: 10, h: 10, color: '#ffffff' };
  coin.shape = { kind: 'circle', r: 5, color: '#ffff00' };
  return { state, root: state.root, player, coin };
}
const edgeRule = (id, kind = 'overlapBegins', name = 'Player', value = 1) => ({ id,
  when: { kind, name }, then: { kind: 'changeVariable', variable: 'score', value } });
function edgeStep(root, first = false, dt = 0, sound) {
  move(root, dt, { width: 1000, height: 1000 });
  const pairs = collectTouches(root);
  runRules(root, pairs, first, undefined, dt, sound);
  return pairs;
}

test('overlap edges: sliding enters on exact frame, lingers, exits, and reenters', () => {
  const { root, player, coin } = pickupScene();
  coin.rules = [edgeRule('begin'), edgeRule('end', 'overlapEnds', 'Player', 10)];
  player.behaviors = { drift: { kind: 'drift', vx: 30, vy: 0 } };
  edgeStep(root, true);
  for (let frame = 1; frame <= 3; frame++) {
    const pairs = edgeStep(root, false, 1);
    assert.equal(getVariable(root, 'score'), frame === 3 ? 1 : 0);
    assert.equal(pairs.edges.begins.length, frame === 3 ? 1 : 0);
  }
  player.behaviors.drift.vx = 0;
  for (let i = 0; i < 5; i++) edgeStep(root);
  assert.equal(getVariable(root, 'score'), 1);
  player.transform.position.x = 180;
  edgeStep(root); edgeStep(root);
  assert.equal(getVariable(root, 'score'), 11);
  player.transform.position.x = 200; edgeStep(root);
  assert.equal(getVariable(root, 'score'), 12);
});

test('overlap edges: identity comparison is pure and ignores pair orientation', () => {
  const a = {}, b = {}, c = {};
  assert.deepEqual(overlapEdges([[a, b]], [[b, a], [a, c]]), { begins: [[a, c]], ends: [] });
});

test('overlap filters: exact name, blank any, and multiple pairs per firing', () => {
  const { state, root, player, coin } = pickupScene();
  coin.transform.position.x = 100;
  const other = state.addNode('circle', { x: 100, y: 100 });
  state.renameNode(other, 'Other');
  coin.rules = [edgeRule('exact'), edgeRule('any', 'overlapBegins', '', 10),
    edgeRule('missing', 'overlapBegins', 'Absent', 1000)];
  edgeStep(root, true);
  assert.equal(getVariable(root, 'score'), 21);
  player.transform.position.x = 400; edgeStep(root);
  assert.equal(getVariable(root, 'score'), 21);
});

test('overlap eligibility: shapeless and text nodes never enter or exit', () => {
  const { root, player, coin } = pickupScene();
  delete coin.shape; player.transform.position.x = 200;
  coin.rules = [edgeRule('begin'), edgeRule('end', 'overlapEnds')];
  assert.equal(edgeStep(root, true).length, 0);
  coin.shape = { kind: 'text', template: 'Score: {score}', fontSize: 20, color: '#ffffff' };
  assert.equal(edgeStep(root).length, 0);
  assert.equal(getVariable(root, 'score'), 0);
});

test('overlap conditions consume a failed touch and later ordered rules see writes', () => {
  const { root, player, coin } = pickupScene();
  const gated = edgeRule('gate'); gated.conditions = [{ kind: 'exactly', variable: 'score', value: 1 }];
  coin.rules = [gated]; player.transform.position.x = 200;
  edgeStep(root, true); setVariable(root, 'score', 1); edgeStep(root);
  assert.equal(getVariable(root, 'score'), 1);
  player.transform.position.x = 100; edgeStep(root);
  coin.rules.push({ id: 'later', when: { kind: 'overlapBegins', name: 'Player' },
    conditions: [{ kind: 'exactly', variable: 'score', value: 2 }],
    then: { kind: 'changeColor', color: '#00ff00' } });
  player.transform.position.x = 200; edgeStep(root);
  assert.equal(getVariable(root, 'score'), 2);
  assert.equal(coin.shape.color, '#00ff00');
});

test('overlap pause freezes collision dispatch and resume preserves contact history', () => {
  const { root, player, coin } = pickupScene(); coin.rules = [edgeRule('begin')];
  let tick, first = true;
  const loop = createLoop({ requestFrame(fn) { tick = fn; }, cancelFrame() {}, draw() {},
    update(dt) { edgeStep(root, first, dt); first = false; } });
  loop.start(); tick(0); loop.pause();
  player.transform.position.x = 200; tick(10000);
  assert.equal(getVariable(root, 'score'), 0);
  loop.resume(); tick(20000); tick(21000);
  assert.equal(getVariable(root, 'score'), 1);
  loop.pause(); tick(30000); loop.resume(); tick(40000);
  assert.equal(getVariable(root, 'score'), 1); loop.stop();
});

test('overlap memory stays out of JSON and fresh Stop copies start clean', () => {
  const { root, player, coin } = pickupScene(); player.transform.position.x = 200;
  coin.rules = [edgeRule('begin')];
  const saved = serializeScene(root), before = JSON.stringify(saved);
  edgeStep(root, true); edgeStep(root);
  assert.equal(JSON.stringify(serializeScene(root)), before);
  const fresh = deserializeScene(saved, name => new Node(name));
  assert.equal(edgeStep(fresh, true).edges.begins.length, 1);
  assert.equal(getVariable(fresh, 'score'), 1);
  resetOverlaps(root); assert.equal(edgeStep(root, true).edges.begins.length, 1);
});

test('destroy retires descendants and all remaining queued owner events immediately', () => {
  const { state, root, player, coin } = pickupScene(); player.transform.position.x = 200;
  const child = state.addNode('circle', { x: 0, y: 0 }, coin);
  coin.rules = [{ id: 'die', when: { kind: 'overlapBegins', name: '' }, then: { kind: 'destroy' } },
    edgeRule('never')];
  child.rules = [{ id: 'child-never', when: { kind: 'worldStart' },
    then: { kind: 'changeVariable', variable: 'score', value: 100 } }];
  const saved = serializeScene(root), original = JSON.stringify(saved);
  const play = deserializeScene(saved, name => new Node(name));
  edgeStep(play, true);
  assert.equal(play.children.length, 1);
  assert.equal(getVariable(play, 'score'), 0);
  assert.equal(collectTouches(play).edges.ends.length, 0);
  assert.equal(JSON.stringify(serializeScene(root)), original);
  const restored = deserializeScene(saved, name => new Node(name));
  assert.equal(restored.children.length, 2); assert.equal(restored.children[1].children.length, 1);
});

test('destroy camera target falls back to existing fixed view', () => {
  const { state, root, player, coin } = pickupScene(); player.transform.position.x = 200;
  state.setCameraTarget(coin.id);
  assert.ok(playCameraView(root, 800, 600));
  coin.rules = [{ id: 'die', when: { kind: 'overlapBegins', name: 'Player' }, then: { kind: 'destroy' } }];
  edgeStep(root, true);
  assert.equal(playCameraView(root, 800, 600), undefined);
});

test('spawned pickup starts with fresh overlap identity after prior pickup destruction', () => {
  const { root, player, coin } = pickupScene(); player.transform.position.x = 200;
  coin.rules = [edgeRule('score'), { id: 'die', when: { kind: 'overlapBegins', name: 'Player' }, then: { kind: 'destroy' } }];
  const template = snapshotNode(coin);
  player.rules = [{ id: 'birth', when: { kind: 'key', code: 'KeyS', label: 's', mode: 'tapped' },
    then: spawnAction(template) }];
  edgeStep(root, true); assert.equal(getVariable(root, 'score'), 1);
  runRules(root, collectTouches(root), false, { held: new Set(), taps: ['KeyS'] });
  assert.equal(root.children.length, 2);
  edgeStep(root); edgeStep(root);
  assert.equal(root.children.length, 1); assert.equal(getVariable(root, 'score'), 2);
});

test('code API overlap rules and destroy roundtrip through the same authoring codec', () => {
  const { state, root, player, coin } = pickupScene(); player.transform.position.x = 200;
  assert.equal(state.addRule(coin, edgeRule('score')), true);
  assert.equal(state.addRule(coin, { id: 'die', when: { kind: 'overlapBegins', name: 'Player' }, then: { kind: 'destroy' } }), true);
  assert.equal(state.addRule(coin, { ...edgeRule('invalid'), when: { kind: 'overlapEnds', name: 4 } }), false);
  const saved = serializeScene(root), play = deserializeScene(saved, name => new Node(name));
  edgeStep(play, true); assert.equal(getVariable(play, 'score'), 1);
  assert.equal(play.children.length, 1); assert.equal(root.children.length, 2);
});
