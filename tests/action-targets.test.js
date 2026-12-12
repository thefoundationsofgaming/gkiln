/**
 * Targeted action contract tests run headlessly in the normal CI test command.
 * Broken assumption: action fixtures now address canonical XZ and Y rotation.
 * Editor placement calls remain screen XY; selector and lifecycle assertions stay intact.
 * Fake clock timestamps drive pauses and replacements without wall-time sleeps.
 * Trees, codecs, collision, rules and movement are the real production modules.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { copyRule, serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';
import { runRules, executeNodeAction } from '../src/systems/rules.js';
import { update, moveBy, moveTo, rotateBy, rotateTo, scaleTo } from '../src/systems/movement.js';
import { resolveActionTargets, copyActionTarget } from '../src/systems/action-targets.js';
import { collectTouches } from '../src/systems/collision.js';
import { createLoop } from '../src/loop.js';
import { getVariable } from '../src/variables.js';
import { playCameraView } from '../src/transform.js';

const definitions = {
  moveBy: { dx: 80, dz: 40 }, moveTo: { x: 80, z: 40 },
  rotateBy: { degrees: 90 }, rotateTo: { degrees: 90 }, scaleTo: { x: 3, z: 5 }, destroy: {}
};
const helpers = { moveBy, moveTo, rotateBy, rotateTo, scaleTo };
const named = { kind: 'name', value: 'Door' };
const tagged = { kind: 'tag', value: 'spinner' };
const action = (kind, target, seconds = 0) => ({ kind, ...definitions[kind],
  ...(kind !== 'destroy' && { seconds, easing: 'linear' }), ...(target !== undefined && { target }) });
let ruleSerial = 0;
const rule = then => ({ id: 'target-test-' + (++ruleSerial), when: { kind: 'worldStart' }, then });
function fixture() {
  const state = createEditorState();
  const owner = state.addNode('rect', { x: 0, y: 0 });
  const a = state.addNode('rect', { x: 0, y: 0 });
  const b = state.addNode('rect', { x: 0, y: 0 });
  const bystander = state.addNode('rect', { x: 300, y: 300 });
  state.renameNode(owner, 'Button'); state.renameNode(a, 'Door'); state.renameNode(b, 'Door');
  state.addTag(a, 'spinner'); state.addTag(b, 'spinner');
  return { state, world: state.root, owner, a, b, bystander };
}
function changed(node, kind) {
  if (kind === 'destroy') return node.parent === null;
  if (kind.startsWith('move')) return node.transform.position.x === 80 && node.transform.position.z === 40;
  if (kind.startsWith('rotate')) return node.transform.rotation.y === Math.PI / 2;
  return node.transform.scale.x === 3 && node.transform.scale.z === 5;
}
for (const kind of Object.keys(definitions)) {
  for (const [label, target] of [['owner', undefined], ['name', named], ['tag', tagged]]) {
    test(kind + ' targets ' + label + ' through ordered rules', () => {
      const { world, owner, a, b, bystander } = fixture();
      const original = structuredClone(bystander.transform);
      owner.rules = [rule(action(kind, target))];
      runRules(world, [], true);
      assert.equal(changed(owner, kind), label === 'owner');
      assert.equal(changed(a, kind), label !== 'owner');
      assert.equal(changed(b, kind), label !== 'owner');
      assert.deepEqual({ ...bystander.transform }, { ...original });
    });
  }
  test(kind + ' direct code dispatch equals visual authoring and project roundtrip', () => {
    const left = fixture(), right = fixture();
    const then = action(kind, named, kind === 'destroy' ? 0 : 2);
    assert.equal(left.state.addRule(left.owner, { id: 'targeted', ...rule(then) }), true);
    assert.deepEqual(copyRule(left.owner.rules[0]).then, then);
    const saved = serializeScene(left.world);
    const play = deserializeScene(saved, name => new Node(name));
    runRules(play, [], true);
    assert.equal(executeNodeAction(right.world, right.owner, then), 2);
    if (kind !== 'destroy') {
      assert.equal(helpers[kind](left.world, left.owner.id, { ...definitions[kind], seconds: 2, target: named }), true);
      for (const dt of [0.25, 0.75, 1, 3]) {
        update(play, dt); update(right.world, dt); update(left.world, dt);
        assert.deepEqual({ ...play.children[1].transform }, { ...right.a.transform });
        assert.deepEqual({ ...left.a.transform }, { ...right.a.transform });
      }
    } else assert.deepEqual(play.children.map(n => n.name), right.world.children.map(n => n.name));
    assert.deepEqual(saved.world.children[0].rules[0].then, then);
  });
  test(kind + ' no-match and empty tag are silent no-ops', () => {
    const { world, owner } = fixture();
    const before = JSON.stringify(serializeScene(world));
    const errors = [], oldError = console.error, oldWarn = console.warn, oldLog = console.log;
    console.error = console.warn = console.log = (...args) => errors.push(args);
    try {
      for (const target of [{ kind: 'name', value: 'Typo' }, { kind: 'tag', value: '' },
        { kind: 'tag', value: 'Spinner' }]) assert.equal(executeNodeAction(world, owner, action(kind, target)), 0);
    } finally { console.error = oldError; console.warn = oldWarn; console.log = oldLog; }
    assert.deepEqual(errors, []);
    assert.equal(JSON.stringify(serializeScene(world)), before);
  });
}

test('every duplicate match executes in parent-before-child tree order', () => {
  const { world, owner, a, b } = fixture();
  world.children.splice(world.children.indexOf(b), 1);
  a.addChild(b);
  const seen = [];
  for (const node of [a, b]) {
    let x = 0;
    Object.defineProperty(node.transform.position, 'x', { enumerable: true,
      get: () => x, set(value) { seen.push(node); x = value; } });
  }
  assert.deepEqual(resolveActionTargets(world, owner, named), [a, b]);
  owner.rules = [rule(action('moveBy', named))]; runRules(world, [], true);
  assert.deepEqual(seen, [a, b]);
});

for (const kind of Object.keys(helpers)) test(kind + ' targeted glide pauses, replaces across owners and stops with play clock', () => {
  const { world, owner, a, b } = fixture();
  owner.rules = [rule(action(kind, named, 2))];
  runRules(world, [], true);
  let tick;
  const loop = createLoop({ update: dt => update(world, dt), draw() {},
    requestFrame(fn) { tick = fn; return 1; }, cancelFrame() {} });
  loop.start(); tick(0); tick(500);
  const held = structuredClone(a.transform);
  loop.pause(); tick(10000);
  assert.deepEqual({ ...a.transform }, { ...held });
  // A different owner replaces the same recipient's existing channel.
  b.rules = [rule(action(kind, named, 1))]; owner.rules = [];
  runRules(world, [], true);
  loop.resume(); tick(20000);
  assert.deepEqual({ ...a.transform }, { ...held });
  tick(20500);
  const channel = kind.startsWith('move') ? 'position' : kind.startsWith('rotate') ? 'rotation' : 'scale';
  const key = channel === 'rotation' ? 'y' : 'x';
  const from = held[channel][key];
  const to = kind === 'moveBy' ? from + 80 : kind === 'rotateBy' ? from + Math.PI / 2
    : kind === 'moveTo' ? 80 : kind === 'rotateTo' ? Math.PI / 2 : 3;
  assert.equal(a.transform[channel][key], from + (to - from) / 2);
  const stopped = structuredClone(a.transform);
  loop.stop(); tick(50000);
  assert.deepEqual({ ...a.transform }, { ...stopped });
  // A fresh play copy has no pending runtime state from the discarded preview.
  const fresh = deserializeScene(serializeScene(world), name => new Node(name));
  const freshBefore = structuredClone(fresh.children[1].transform);
  update(fresh, 20);
  assert.deepEqual({ ...fresh.children[1].transform }, { ...freshBefore });
});

test('owner touching and variable conditions gate actions on a distant recipient', () => {
  const { state, world, owner, a, b, bystander } = fixture();
  state.createVariable('score', 1);
  a.transform.position.x = b.transform.position.x = 500;
  owner.rules = [{ ...rule(action('moveTo', named)), conditions: [
    { kind: 'atLeast', variable: 'score', value: 1 }, { kind: 'isTouching', name: 'Contact' }] }];
  state.renameNode(bystander, 'Contact');
  bystander.transform.position.x = bystander.transform.position.y = 0;
  runRules(world, collectTouches(world), true);
  assert.equal(a.transform.position.x, 80);
  // Recipients touch Contact now but the owner does not: the event is consumed.
  owner.transform.position.x = 900;
  a.transform.position.x = b.transform.position.x = 0;
  runRules(world, collectTouches(world), true);
  assert.equal(a.transform.position.x, 0);
});

test('later owners observe earlier targeted moves and ordered relative writes', () => {
  const { world, owner, a, b } = fixture();
  owner.rules = [rule({ ...action('moveTo', named), x: 100 })];
  a.rules = [rule({ ...action('moveBy', { kind: 'name', value: 'Door' }), dx: 20, dz: 0 })];
  b.rules = [rule({ ...action('moveBy'), dx: 3, dz: 0 })];
  runRules(world, [], true);
  assert.equal(a.transform.position.x, 120);
  assert.equal(b.transform.position.x, 123);
});

test('destroyed targets and descendants retire immediately without skipping later siblings', () => {
  const { state, world, owner, a, b, bystander } = fixture();
  state.createVariable('score');
  const child = state.addNode('rect', { x: 0, y: 0 }, a);
  const change = rule({ kind: 'changeVariable', variable: 'score', value: 1 });
  a.rules = [change]; child.rules = [change]; b.rules = [change]; bystander.rules = [change];
  owner.rules = [rule(action('destroy', named)), rule(action('moveTo', named))];
  const saved = serializeScene(world);
  runRules(world, collectTouches(world), true);
  assert.equal(getVariable(world, 'score'), 1);
  assert.equal(a.parent, null); assert.equal(b.parent, null);
  assert.equal(child.transform.position.x, 0);
  assert.equal(collectTouches(world).edges.ends.length, 0);
  assert.equal(executeNodeAction(world, owner, action('moveBy', named)), 0);
  const restored = deserializeScene(saved, name => new Node(name));
  assert.equal(restored.children.length, 4); assert.equal(restored.children[1].children.length, 1);
});

test('targeted destruction of followed node falls back to fixed view and Stop copy restores it', () => {
  const { state, world, owner, a } = fixture();
  state.setCameraTarget(a.id);
  owner.rules = [rule(action('destroy', named))];
  const saved = serializeScene(world);
  assert.ok(playCameraView(world, 960, 600));
  runRules(world, [], true);
  assert.equal(playCameraView(world, 960, 600), undefined);
  const restored = deserializeScene(saved, name => new Node(name));
  assert.ok(playCameraView(restored, 960, 600));
});

test('overlap action destroys a different named node once contact begins', () => {
  const { world, owner, a, b, bystander } = fixture();
  a.transform.position.x = b.transform.position.x = 500;
  bystander.name = 'Contact'; bystander.transform.position.x = bystander.transform.position.y = 0;
  owner.rules = [{ when: { kind: 'overlapBegins', name: 'Contact' }, then: action('destroy', named) }];
  runRules(world, collectTouches(world), true);
  assert.equal(a.parent, null); assert.equal(b.parent, null); assert.equal(world.children.includes(owner), true);
});

test('canonical action envelopes preserve selector absence and current schema', () => {
  const { state, world, owner } = fixture();
  const before = serializeScene(world).schemaVersion;
  for (const kind of Object.keys(definitions)) {
    const then = action(kind);
    assert.equal(state.addRule(owner, { id: kind, ...rule(then) }), true);
    assert.deepEqual(copyRule(owner.rules.at(-1)).then, then);
    assert.equal(Object.hasOwn(copyRule(owner.rules.at(-1)).then, 'target'), false);
  }
  const saved = serializeScene(world);
  assert.equal(saved.schemaVersion, before);
  assert.deepEqual(serializeScene(deserializeScene(saved, name => new Node(name))), saved);
});

test('invalid selectors reject authoring and imports without coercion', () => {
  const { state, world, owner } = fixture();
  for (const target of [null, 'Door', { kind: 'id', value: 'Door' }, { kind: 'name', value: 7 }]) {
    assert.throws(() => copyActionTarget(target));
    assert.equal(state.addRule(owner, { id: 'bad', ...rule(action('destroy', target)) }), false);
    assert.equal(state.addRule(owner, { id: 'bad', ...rule(action('moveTo', target)) }), false);
    const saved = serializeScene(world);
    saved.world.children[0].rules = [{ id: 'bad', ...rule(action('destroy', target)) }];
    assert.throws(() => validateProject(saved));
  }
});
