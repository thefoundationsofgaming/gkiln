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
  a.rules = [touch(b.id, spawnAction(snapshotNode(b), { x: 3, z: 2 }))];
  const pairs = [[a, b]];
  runRules(world, pairs, true);
  assert.equal(world.children[2].transform.position.x, 7);
  assert.equal(-world.children[2].transform.position.z, -2);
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

/**
 * Parent spawning uses the production rule dispatcher and shared affine kernel.
 * Every clock step is explicit. These contracts run in the ordinary CI suite,
 * with no DOM, browser timers, replacement scene model or test-only spawning.
 */
import { composeWorldTransform } from '../src/transform.js';
import { executeNodeAction } from '../src/systems/rules.js';
import { validateProject } from '../editor/js/project.js';

/** Return fresh authoring data with stable IDs for deterministic comparisons. */
function parentScene() {
  const state = createEditorState();
  // Runtime landing tests author exact fixtures, independent of editor magnets.
  state.setEditorSettings({ nodeSnapThreshold: 0 });
  const owner = state.addNode('rect', { x: 40, y: 50 });
  const parent = state.addNode('rect', { x: 100, y: 80 });
  // Editor click coordinates are not native runtime fixture admission.
  Object.assign(owner.transform.position,{x:40,y:0,z:-50});
  Object.assign(parent.transform.position,{x:100,y:0,z:-80});
  owner.id = 'owner'; parent.id = 'parent';
  state.renameNode(owner, 'Creator'); state.renameNode(parent, 'Carrier');
  const source = new Node('Copy');
  source.id = 'source'; source.behaviors = {}; source.rules = [];
  source.shape = { kind: 'circle', r: 3, color: '#123456' };
  return { state, world: state.root, owner, parent, template: snapshotNode(source) };
}
const parentName = { kind: 'name', value: 'Carrier' };
/** Find matrices through the same composition routine as collision and render. */
function parentMatrix(world, target) {
  function walk(node, previous) {
    const here = composeWorldTransform(previous, node.transform);
    if (node === target) return here;
    for (const child of node.children) { const found = walk(child, here); if (found) return found; }
  }
  return walk(world, [1, 0, 0, 1, 0, 0]);
}
function near(actual, expected) { assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' != ' + expected); }
function armParent(f, options = {}) {
  f.owner.rules = [{ id: 'birth', ...start(spawnAction(f.template, options)) }];
}

for (const event of ['worldStart', 'touch', 'key', 'every', 'after']) {
  test('spawn parent omitted preserves root landing for ' + event, () => {
    const f = parentScene();
    f.world.transform.position.x = 11;
    f.owner.transform.rotation.y = 0.7;
    f.owner.transform.scale.x = 2;
    const when = event === 'touch' ? { kind: event, target: f.parent.id }
      : event === 'key' ? { kind: event, code: 'KeyS', label: 's', mode: 'tapped' }
      : ['every', 'after'].includes(event) ? { kind: event, seconds: 1 } : { kind: event };
    const then = spawnAction(f.template, { x: 3, z: 2 });
    assert.ok(!Object.hasOwn(then, 'parent'));
    f.owner.rules = [{ id: 'birth', when, then }];
    runRules(f.world, [[f.owner, f.parent]], true, { held: new Set(), taps: ['KeyS'] }, 1);
    const born = f.world.children.at(-1);
    assert.equal(f.world.children.length, 3);
    assert.equal(born.name, 'Copy');
    assert.equal(born.transform.position.x, (event === 'touch' ? 100 : 40) + 3);
    assert.equal(-born.transform.position.z, (event === 'touch' ? 80 : 50) - 2);
  });
}

test('spawn parent name lands at world offset then follows movement rotation and scale', () => {
  const f = parentScene();
  f.world.transform.position.x = 13; f.world.transform.rotation.y = 0.2;
  f.parent.transform.rotation.y = Math.PI / 2;
  Object.assign(f.parent.transform.scale, { x: 2, y: 1, z: 3 });
  armParent(f, { parent: parentName, x: 7, z: 4 });
  const origin = parentMatrix(f.world, f.owner);
  runRules(f.world, [], true);
  const born = f.parent.children[0];
  let matrix = parentMatrix(f.world, born);
  near(matrix[4], origin[4] + 7); near(matrix[5], origin[5] - 4);
  const local = structuredClone(born.transform);
  f.parent.behaviors = { drift: { kind: 'drift', vx: 12, vy: 0, vz: -6 } };
  move(f.world, 0.5);
  f.parent.transform.rotation.y += 0.4; f.parent.transform.scale.x = 4;
  runRules(f.world, [], false);
  matrix = parentMatrix(f.world, born);
  const expected = composeWorldTransform(parentMatrix(f.world, f.parent), local);
  matrix.forEach((value, i) => near(value, expected[i]));
  assert.notEqual(matrix[4], origin[4] + 7);
  assert.deepEqual(structuredClone(born.transform), local);
});

test('spawn parent rotation composes the full copied child basis', () => {
  const f = parentScene(); f.template.rotation = { x: 0, y: 0.3, z: 0 };
  f.parent.transform.rotation.y = 0.6;
  armParent(f, { parent: parentName }); runRules(f.world, [], true);
  const matrix = parentMatrix(f.world, f.parent.children[0]);
  near(matrix[0], Math.cos(0.9)); near(matrix[1], Math.sin(0.9));
});

test('spawn tag parents dispatch once each in parent-before-child tree order', () => {
  const f = parentScene();
  const nested = new Node('Nested'); nested.tags = ['fleet']; nested.id = 'nested';
  f.parent.tags = ['fleet']; f.parent.addChild(nested);
  armParent(f, { parent: { kind: 'tag', value: 'fleet' }, cooldown: 1000 });
  runRules(f.world, [], true);
  assert.equal(f.parent.children[1].id, 'spawn-1');
  assert.equal(nested.children[0].id, 'spawn-2');
  for (const born of [f.parent.children[1], nested.children[0]]) {
    const matrix = parentMatrix(f.world, born); near(matrix[4], 40); near(matrix[5], 50);
  }
});

test('spawn parent missing selector creates nothing and consumes no IDs', () => {
  const f = parentScene(); armParent(f, { parent: { kind: 'name', value: 'Missing' } });
  runRules(f.world, [], true); assert.equal(f.world.children.length, 2);
  f.owner.rules = [{ id: 'next', when: { kind: 'key', code: 'KeyS', mode: 'tapped' },
    then: spawnAction(f.template, { parent: parentName }) }];
  runRules(f.world, [], false, { taps: ['KeyS'] });
  assert.equal(f.parent.children[0].id, 'spawn-1');
});

test('spawn explicit empty parent matches nothing rather than root or owner', () => {
  const f = parentScene(); armParent(f, { parent: { kind: 'tag', value: '' } });
  runRules(f.world, [], true); assert.equal(f.world.children.length, 2); assert.equal(f.parent.children.length, 0);
});

test('spawn child subtree retires with its parent including pending births', () => {
  const f = parentScene(); armParent(f, { parent: parentName });
  f.owner.rules.push({ id: 'retire', ...start({ kind: 'destroy', target: parentName }) });
  runRules(f.world, [], true); assert.equal(f.world.children.length, 1);
  assert.equal(f.parent.children.length, 0);
});

test('spawn attached descendants are retired by the existing destroy dispatcher', () => {
  const f = parentScene(); armParent(f, { parent: parentName }); runRules(f.world, [], true);
  const born = f.parent.children[0]; const descendant = new Node('Descendant'); born.addChild(descendant);
  const retired = new Set(); executeNodeAction(f.world, f.owner, { kind: 'destroy', target: parentName }, retired);
  assert.ok(retired.has(born)); assert.ok(retired.has(descendant));
});

test('spawned child can spawn its own child on the next frame', () => {
  const f = parentScene();
  const leaf = structuredClone(f.template); leaf.name = 'Leaf'; leaf.id = 'leaf';
  f.template.rules = [{ id: 'nested-birth', when: { kind: 'key', code: 'KeyS', label: 's', mode: 'tapped' },
    then: spawnAction(leaf, { parent: { kind: 'name', value: 'Copy' }, x: 5 }) }];
  armParent(f, { parent: parentName }); runRules(f.world, [], true);
  const born = f.parent.children[0]; assert.equal(born.children.length, 0);
  runRules(f.world, [], false, { taps: ['KeyS'] });
  assert.equal(born.children[0].name, 'Leaf');
  near(parentMatrix(f.world, born.children[0])[4], 45);
});

test('spawn parent copies attached data and remaps internal IDs without sharing', () => {
  const f = parentScene();
  const child = structuredClone(f.template); child.id = 'inside'; child.name = 'Inside';
  f.template.tags = ['copied']; f.template.children.push(child);
  f.template.rules.push({ id: 'touch', when: { kind: 'touch', target: 'inside' }, then: { kind: 'stop' } });
  armParent(f, { parent: parentName }); runRules(f.world, [], true);
  const born = f.parent.children[0];
  assert.deepEqual(born.tags, ['copied']); assert.deepEqual(born.shape, f.template.shape);
  assert.equal(born.rules[0].when.target, born.children[0].id);
  born.tags.push('runtime'); born.shape.color = '#ffffff';
  assert.deepEqual(f.template.tags, ['copied']); assert.equal(f.template.shape.color, '#123456');
});

test('spawn parent selector serialization and visual authoring equal code API', () => {
  const f = parentScene(); const options = { parent: parentName, x: 8, y: -9 };
  const visual = f.state.makeSpawnAction(f.owner, options);
  assert.deepEqual(visual, spawnAction(snapshotNode(f.owner), options));
  assert.equal(f.state.addRule(f.owner, { id: 'birth', ...start(visual) }), true);
  const saved = serializeScene(f.world);
  const restored = deserializeScene(saved, name => new Node(name));
  assert.deepEqual(serializeScene(restored), saved);
  const before = JSON.stringify(saved); runRules(restored, [], true);
  assert.equal(JSON.stringify(serializeScene(f.world)), before);
  assert.equal(restored.children[1].children.length, 1);
});

test('spawn parent absent in older data is never injected by project loading', () => {
  const f = parentScene(); armParent(f);
  for (const schemaVersion of [10, 11, 12]) {
    const saved = serializeScene(f.world); saved.schemaVersion = schemaVersion;
    const restored = deserializeScene(saved, name => new Node(name));
    assert.ok(!Object.hasOwn(restored.children[0].rules[0].then, 'parent'));
    runRules(restored, [], true); assert.equal(restored.children.length, 3);
  }
});

test('spawn parent invalid selectors reject atomically in code editor and import', () => {
  const f = parentScene();
  for (const parent of [null, {}, { kind: 'id', value: 'parent' }, { kind: 'name', value: 4 }]) {
    assert.throws(() => spawnAction(f.template, { parent }), TypeError);
    assert.equal(f.state.addRule(f.owner, { id: 'bad', ...start({ kind: 'spawn', template: f.template, parent }) }), false);
    const saved = serializeScene(f.world);
    saved.world.rules.push({ id: 'bad', ...start({ kind: 'spawn', template: f.template, parent }) });
    assert.throws(() => validateProject(saved));
  }
});

test('spawn parent collapsed transform follows reparent rejection and creates no node', () => {
  const f = parentScene(); f.parent.transform.scale.x = 0;
  armParent(f, { parent: parentName }); runRules(f.world, [], true);
  assert.equal(f.parent.children.length, 0);
});

test('spawn parent deterministic replay preserves IDs transforms and tree order', () => {
  function replay() {
    const f = parentScene(); f.owner.tags = ['fleet']; f.parent.tags = ['fleet'];
    armParent(f, { parent: { kind: 'tag', value: 'fleet' } }); runRules(f.world, [], true);
    return JSON.stringify(serializeScene(f.world));
  }
  assert.equal(replay(), replay());
});

test('spawn parent touch landing remains anchored on the touched node', () => {
  const f = parentScene(); f.parent.transform.rotation.y = 0.7;
  f.owner.rules = [{ id: 'birth', ...touch('parent', spawnAction(f.template, { parent: parentName, x: 4, z: -5 })) }];
  runRules(f.world, [[f.owner, f.parent]], true);
  const matrix = parentMatrix(f.world, f.parent.children[0]);
  near(matrix[4], 104); near(matrix[5], 85);
});

test('spawn parent selector is detached and later same-pass rules see earlier transforms', () => {
  const f = parentScene(); const parent = { ...parentName };
  const then = spawnAction(f.template, { parent }); parent.value = 'Missing';
  f.owner.rules = [{ id: 'move', ...start({ kind: 'moveBy', dx: 20, dz: 0, seconds: 0, easing: 'linear', target: parentName }) },
    { id: 'birth', ...start(then) }];
  runRules(f.world, [], true);
  near(parentMatrix(f.world, f.parent.children[0])[4], 40);
  assert.equal(f.parent.transform.position.x, 120);
});
