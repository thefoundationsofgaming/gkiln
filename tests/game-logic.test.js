import { stringifyProjectData } from '../src/project-json.js';
/**
 * Deterministic game logic contracts using real shared engine and editor cores.
 * The injected animation scheduler drives the actual pause/resume loop without
 * sleeping, wall-clock sampling, a DOM, or a second implementation of rules.
 * Canvas is represented only by a recorder at the rendering boundary.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node, validTag, copyTags, addTag, removeTag } from '../src/node.js';
import { collectTouches, isTouching } from '../src/systems/collision.js';
import { createLoop } from '../src/loop.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { runRules } from '../src/systems/rules.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, validateProject, saveWorkspace, loadWorkspace, copyRule } from '../editor/js/project.js';
import { listVariables, createVariable, renameVariable, removeVariable, setVariableStart,
  resetVariableValues, getVariable, setVariable, changeVariable, appendVariable, variableAction,
  copyConditions, conditionsPass, interpolateText, validVariableName } from '../src/variables.js';

const make = name => new Node(name);
const start = { kind: 'worldStart' };
const key = { kind: 'key', code: 'KeyS', label: 's', mode: 'tapped' };
const pressed = { held: new Set(), taps: ['KeyS'] };
function fixture() {
  const state = createEditorState();
  state.createVariable('score');
  const node = state.addNode('text', { x: 100, y: 80 });
  return { state, node, root: state.root };
}
function rule(id, when, then, conditions) {
  return { id, when, then, ...(conditions !== undefined && { conditions }) };
}
const change = (value = 1) => variableAction('changeVariable', 'score', value);

// Definitions are copied out of the project, not an alias to it.
test('number definitions create list rename remove and guard legal names', () => {
  const root = make('World');
  assert.equal(createVariable(root, 'score'), true);
  assert.equal(createVariable(root, 'bonus points', -2), true);
  assert.deepEqual(listVariables(root), [{ name: 'score', type: 'number', start: 0 }, { name: 'bonus points', type: 'number', start: -2 }]);
  const copy = listVariables(root); copy[0].start = 100;
  assert.equal(getVariable(root, 'score'), 0);
  for (const name of ['', ' score', 'score ', '{score}', 'bad\nname']) {
    assert.equal(validVariableName(name), false);
    assert.equal(createVariable(root, name), false);
  }
  assert.equal(createVariable(root, 'score'), false);
  assert.equal(createVariable(root, 'bad', Infinity), false);
  assert.equal(renameVariable(root, 'score', 'points'), true);
  assert.equal(renameVariable(root, 'points', 'bonus points'), false);
  assert.equal(setVariableStart(root, 'points', 3), true);
  assert.equal(removeVariable(root, 'bonus points'), true);
  assert.equal(removeVariable(root, 'missing'), false);
});

test('variable definitions roundtrip through real browser storage codec', () => {
  const { state, root } = fixture(); state.setVariableStart('score', 9);
  const values = new Map();
  const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) };
  saveWorkspace('Score world', root, storage);
  const project = loadWorkspace(storage);
  assert.equal(project.schemaVersion, 18);
  assert.deepEqual(project.variables, [{ name: 'score', type: 'number', start: 9 }]);
  const loaded = deserializeScene(project, make);
  assert.deepEqual(serializeScene(loaded, 'Score world'), project);
  loaded.variables[0].start = 12;
  assert.equal(root.variables[0].start, 9);
});

for (const schema of [5, 6, 7]) test('older schema ' + schema + ' migrates without editing the input', () => {
  const old = serializeScene(make('World'));
  old.schemaVersion = schema; delete old.variables;
  if (schema < 7) delete old.playSettings;
  const before = JSON.stringify(old), next = validateProject(old);
  assert.equal(next.schemaVersion, 18);
  assert.deepEqual(next.variables, []);
  assert.equal(JSON.stringify(old), before);
  // Old zero poses still transport signed zeros, while catalogs stay inert.
  assert.deepEqual(next.world, { ...old.world,
    position: { x: 0, y: 0, z: -0 }, rotation: { x: 0, y: 0, z: -0 } });
  assert.deepEqual(next.assets, old.assets);
  assert.deepEqual(next.sounds, old.sounds);
});

test('runtime numbers reset at each play start and never enter serialized data', () => {
  const { state, root } = fixture(); state.setVariableStart('score', 4);
  const before = JSON.stringify(serializeScene(root));
  runRules(root, [], true);
  assert.equal(getVariable(root, 'score'), 4);
  assert.equal(setVariable(root, 'score', 999), true);
  assert.equal(JSON.stringify(serializeScene(root)), before);
  assert.equal(JSON.stringify(root).includes('999'), false);
  runRules(root, [], true);
  assert.equal(getVariable(root, 'score'), 4);
  assert.equal(setVariable(root, 'unknown', 1), false);
  assert.equal(changeVariable(root, 'score', NaN), false);
  assert.equal(setVariable(root, 'score', Infinity), false);
});

test('set and change actions execute through real rules with signed numbers', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('set', start, variableAction('setVariable', 'score', 8)));
  state.addRule(node, rule('change', key, change(-3)));
  runRules(root, [], true);
  assert.equal(getVariable(root, 'score'), 8);
  runRules(root, [], false, pressed);
  assert.equal(getVariable(root, 'score'), 5);
  runRules(root, [], false, { held: new Set(), taps: ['KeyS', 'KeyS'] });
  assert.equal(getVariable(root, 'score'), -1);
});

for (const [kind, threshold, expected] of [
  ['exactly', 3, true], ['exactly', 4, false],
  ['atLeast', 3, true], ['atLeast', 4, false],
  ['atMost', 3, true], ['atMost', 2, false],
]) test(kind + ' condition ' + (expected ? 'allows' : 'blocks') + ' firing', () => {
  const { state, root, node } = fixture(); state.setVariableStart('score', 3);
  state.addRule(node, rule('gate', key, { kind: 'changeColor', color: '#ff0000' },
    [{ kind, variable: 'score', value: threshold }]));
  runRules(root, [], true);
  runRules(root, [], false, pressed);
  assert.equal(node.shape.color, expected ? '#ff0000' : '#fff4e4');
});

test('conditions AND together and absent conditions preserve old firing', () => {
  const { state, root, node } = fixture(); state.setVariableStart('score', 3);
  state.addRule(node, rule('and', key, { kind: 'changeColor', color: '#ff0000' }, [
    { kind: 'atLeast', variable: 'score', value: 2 },
    { kind: 'atMost', variable: 'score', value: 4 },
  ]));
  runRules(root, [], true); runRules(root, [], false, pressed);
  assert.equal(node.shape.color, '#ff0000');
  node.shape.color = '#ffffff'; setVariable(root, 'score', 5);
  runRules(root, [], false, pressed);
  assert.equal(node.shape.color, '#ffffff');
  state.addRule(node, rule('legacy', key, change()));
  assert.equal(Object.hasOwn(node.rules[1], 'conditions'), false);
  runRules(root, [], false, pressed);
  assert.equal(getVariable(root, 'score'), 6);
});

test('later rules see earlier writes in the same tree and array ordered pass', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('increment', key, change()));
  state.addRule(node, rule('gate', key, { kind: 'changeColor', color: '#00ff00' },
    [{ kind: 'exactly', variable: 'score', value: 2 }]));
  const later = state.addNode('rect');
  state.addRule(later, rule('later-node', key, { kind: 'changeColor', color: '#0000ff' },
    [{ kind: 'exactly', variable: 'score', value: 2 }]));
  runRules(root, [], true);
  runRules(root, [], false, pressed);
  assert.equal(node.shape.color, '#fff4e4'); assert.equal(later.shape.color, '#ca8766');
  runRules(root, [], false, pressed);
  assert.equal(node.shape.color, '#00ff00'); assert.equal(later.shape.color, '#0000ff');
});

test('failed condition waits for next event rather than firing on a value change', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('gate', key, { kind: 'changeColor', color: '#ff0000' },
    [{ kind: 'atLeast', variable: 'score', value: 2 }]));
  runRules(root, [], true, pressed);
  setVariable(root, 'score', 2); runRules(root, [], false);
  assert.equal(node.shape.color, '#fff4e4');
  runRules(root, [], false, pressed); assert.equal(node.shape.color, '#ff0000');
});

test('repeating timer first fires after its interval and catches boundaries without drift', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('timer', { kind: 'every', seconds: 2 }, change()));
  runRules(root, [], true);
  for (const [dt, expected] of [[1.9, 0], [0.1, 1], [1.99, 1], [0.01, 2], [6.1, 5], [1.9, 6]]) {
    runRules(root, [], false, undefined, dt); assert.equal(getVariable(root, 'score'), expected);
  }
});

test('repeating timers preserve boundaries across many fractional frames', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('timer', { kind: 'every', seconds: 0.1 }, change()));
  runRules(root, [], true);
  for (let i = 0; i < 1000; i++) runRules(root, [], false, undefined, 0.01);
  assert.equal(getVariable(root, 'score'), 100);
});

test('real play loop freezes timers on pause and rebases wall time on resume', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('timer', { kind: 'every', seconds: 2 }, change()));
  let tick, first = true;
  const loop = createLoop({ requestFrame(fn) { tick = fn; }, cancelFrame() {}, draw() {},
    update(dt) { runRules(root, [], first, undefined, dt); first = false; } });
  loop.start(); tick(0); tick(1500);
  assert.equal(getVariable(root, 'score'), 0);
  loop.pause(); tick(8000); tick(18000); assert.equal(getVariable(root, 'score'), 0);
  loop.resume(); tick(20000); assert.equal(getVariable(root, 'score'), 0);
  tick(20499); assert.equal(getVariable(root, 'score'), 0);
  tick(20500); assert.equal(getVariable(root, 'score'), 1);
  tick(22500); assert.equal(getVariable(root, 'score'), 2);
  loop.stop();
});

test('once after fires exactly once and failed conditions still consume that event', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('once', { kind: 'after', seconds: 2 }, change(10)));
  state.addRule(node, rule('blocked', { kind: 'after', seconds: 1 }, change(100),
    [{ kind: 'exactly', variable: 'score', value: 10 }]));
  runRules(root, [], true);
  runRules(root, [], false, undefined, 1); assert.equal(getVariable(root, 'score'), 0);
  runRules(root, [], false, undefined, 1); assert.equal(getVariable(root, 'score'), 10);
  runRules(root, [], false, undefined, 100); assert.equal(getVariable(root, 'score'), 10);
});

test('Stop discards timers and a fresh preview starts all clocks and numbers over', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('timer', { kind: 'every', seconds: 2 }, change()));
  state.addRule(node, rule('once', { kind: 'after', seconds: 1 }, change(10)));
  const snapshot = serializeScene(root);
  const old = deserializeScene(snapshot, make);
  runRules(old, [], true); runRules(old, [], false, undefined, 3);
  assert.equal(getVariable(old, 'score'), 11);
  const fresh = deserializeScene(snapshot, make);
  runRules(fresh, [], true); assert.equal(getVariable(fresh, 'score'), 0);
  runRules(fresh, [], false, undefined, 0.999); assert.equal(getVariable(fresh, 'score'), 0);
  runRules(fresh, [], false, undefined, 0.001); assert.equal(getVariable(fresh, 'score'), 10);
  runRules(fresh, [], false, undefined, 1); assert.equal(getVariable(fresh, 'score'), 11);
  assert.equal(getVariable(root, 'score'), 0);
});

test('repeating timer checks conditions anew and later timer rules see writes', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('advance', { kind: 'every', seconds: 2 }, change()));
  state.addRule(node, rule('gate', { kind: 'every', seconds: 2 }, { kind: 'changeColor', color: '#00ff00' },
    [{ kind: 'atLeast', variable: 'score', value: 2 }]));
  runRules(root, [], true); runRules(root, [], false, undefined, 2);
  assert.equal(node.shape.color, '#fff4e4');
  runRules(root, [], false, undefined, 2); assert.equal(node.shape.color, '#00ff00');
});

test('templates compute exact strings every time including repeated and unknown names', () => {
  const { state, root } = fixture(); state.setVariableStart('score', -2.5);
  assert.equal(interpolateText('Score: {score} / {score} {unknown} {}', root), 'Score: -2.5 / -2.5 {unknown} {}');
  resetVariableValues(root); setVariable(root, 'score', 7);
  assert.equal(interpolateText('Score: {score}', root), 'Score: 7');
  assert.equal(interpolateText('No tokens', root), 'No tokens');
});

test('text is a full parentable transformable node and serializes appearance as data', () => {
  const { state, root, node } = fixture();
  const parent = state.addNode('rect');
  state.setTextTemplate(node, 'Total {score}');
  state.setShapeProperty(node, 'fontSize', 48);
  state.setShapeProperty(node, 'color', '#123456');
  state.rotateNode(node, 30); state.scaleNode(node, 2, 3);
  assert.equal(state.reparent(node.id, parent.id).changed, true);
  const next = deserializeScene(serializeScene(root), make);
  assert.deepEqual(next, root);
  assert.equal(next.children[0].children[0].shape.template, 'Total {score}');
});

test('migrated legacy workspace can create text without altering old nodes', () => {
  const old = serializeScene(make('World')); old.schemaVersion = 7; delete old.variables;
  const state = createEditorState(); Object.assign(state.root, deserializeScene(old, make));
  state.createVariable('score', 5); const text = state.addNode('text');
  assert.equal(interpolateText(text.shape.template, state.root), 'Score: 5');
  const loaded = deserializeScene(serializeScene(state.root), make);
  assert.deepEqual(loaded.children[0].shape, text.shape);
});

test('real renderer sends the current computed string to Canvas without mutating project', () => {
  const { root } = fixture(); const strings = [];
  const context = new Proxy({}, { get: (_, name) => name === 'fillText'
    ? text => strings.push(text) : () => {} });
  const renderer = createRenderer2D({ width: 960, height: 600, getContext: () => context });
  const before = JSON.stringify(serializeScene(root));
  renderer.draw(root); resetVariableValues(root);
  for (const n of [1, 2, 3]) { setVariable(root, 'score', n); renderer.drawPlay(root); }
  assert.deepEqual(strings, ['Score: 0', 'Score: 1', 'Score: 2', 'Score: 3']);
  assert.equal(JSON.stringify(serializeScene(root)), before);
});

test('code API and rule dispatch use identical number operations', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('set', start, variableAction('setVariable', 'score', 6)));
  state.addRule(node, rule('change', key, change(-2)));
  runRules(root, [], true); runRules(root, [], false, pressed);
  const code = createEditorState(); code.createVariable('score');
  resetVariableValues(code.root); assert.equal(code.setVariable('score', 6), true);
  assert.equal(code.changeVariable('score', -2), true);
  assert.equal(code.getVariable('score'), getVariable(root, 'score'));
  code.renameVariable('score', 'points'); assert.equal(code.getVariable('points'), 4);
  assert.equal(code.removeVariable('points'), true);
});

test('authoring API preserves detached timer action and condition data', () => {
  const { state, node, root } = fixture();
  const data = rule('timer', { kind: 'every', seconds: 2 }, change(),
    [{ kind: 'atMost', variable: 'score', value: 5 }]);
  assert.equal(state.addRule(node, data), true);
  data.conditions[0].value = -100; data.when.seconds = 100;
  assert.equal(node.rules[0].when.seconds, 2); assert.equal(node.rules[0].conditions[0].value, 5);
  const next = deserializeScene(serializeScene(root), make);
  assert.deepEqual(next.children[0].rules, node.rules);
  const copy = copyRule(node.rules[0]); copy.conditions[0].value = 99;
  assert.equal(node.rules[0].conditions[0].value, 5);
});

test('renaming follows templates and rule references while removal fails closed', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('gate', key, change(), [{ kind: 'atLeast', variable: 'score', value: 0 }]));
  state.renameVariable('score', 'points');
  assert.equal(node.shape.template, 'Score: {points}');
  assert.equal(node.rules[0].then.variable, 'points');
  assert.equal(node.rules[0].conditions[0].variable, 'points');
  state.removeVariable('points'); runRules(root, [], true, pressed);
  assert.equal(conditionsPass(root, node.rules[0].conditions), false);
  assert.equal(interpolateText(node.shape.template, root), 'Score: {points}');
});

test('invalid actions conditions intervals and text appearance are rejected', () => {
  const { state, root, node } = fixture();
  assert.equal(variableAction('setVariable', 'score', '3'), null);
  assert.throws(() => copyConditions([{ kind: 'or', variable: 'score', value: 0 }]));
  assert.equal(state.addRule(node, rule('bad', { kind: 'every', seconds: 0 }, change())), false);
  assert.equal(state.addRule(node, rule('bad', key, change(), [{ kind: 'exactly', variable: 'score', value: Infinity }])), false);
  assert.equal(state.setShapeProperty(node, 'fontSize', 0), false);
  assert.equal(state.setTextTemplate(node, 3), false);
  for (const patch of [{ variables: [{ name: '{bad}', start: 0 }] }, { variables: [{ name: 'x', start: '3' }] }]) {
    assert.throws(() => validateProject({ ...serializeScene(root), ...patch }));
  }
  const project = serializeScene(root); project.world.children[0].shape.fontSize = 0;
  assert.throws(() => validateProject(project));
});


test('editing an existing rule retains conditions through every authoring change', () => {
  const { state, node, root } = fixture();
  state.addRule(node, rule('editable', key, change()));
  const conditions = [{ kind: 'atLeast', variable: 'score', value: 3 }];
  assert.equal(state.addRule(node, { ...node.rules[0], conditions }), true);
  conditions[0].value = 99;
  assert.equal(node.rules[0].conditions[0].value, 3);
  assert.equal(state.addRule(node, { ...node.rules[0], when: { kind: 'every', seconds: 2 } }), true);
  assert.equal(state.addRule(node, { ...node.rules[0], then: variableAction('setVariable', 'score', 7) }), true);
  assert.deepEqual(node.rules[0].conditions, [{ kind: 'atLeast', variable: 'score', value: 3 }]);
  runRules(root, [], true); runRules(root, [], false, undefined, 2);
  assert.equal(getVariable(root, 'score'), 0);
  setVariable(root, 'score', 3); runRules(root, [], false, undefined, 2);
  assert.equal(getVariable(root, 'score'), 7);
  assert.equal(state.addRule(node, { ...node.rules[0], conditions: [] }), true);
  assert.deepEqual(deserializeScene(serializeScene(root), make).children[0].rules[0].conditions, []);
});

/**
 * Whole-list truth tables use the actual rule dispatcher and editor authoring API.
 * No alternate evaluator is used to predict play results.
 */
for (const mode of ['ALL', 'ANY']) for (const a of [false, true]) for (const b of [false, true]) {
  test(mode + ' multiple conditions ' + a + ' ' + b, () => {
    const { state, root, node } = fixture();
    state.createVariable('left', Number(a)); state.createVariable('right', Number(b));
    assert.equal(state.addRule(node, { id: 'matrix', when: start, then: change(), conditionMode: mode,
      conditions: ['left', 'right'].map(variable => ({ kind: 'exactly', variable, value: 1 })) }), true);
    runRules(root, collectTouches(root), true);
    assert.equal(getVariable(root, 'score'), Number(mode === 'ALL' ? a && b : a || b));
    assert.equal(copyRule(node.rules[0]).conditionMode, mode);
  });
}
for (const mode of ['ALL', 'ANY']) for (const truth of [false, true]) {
  test(mode + ' single condition ' + truth, () => {
    const { state, root, node } = fixture();
    state.addRule(node, { id: 'single', when: start, then: change(), conditionMode: mode,
      conditions: [{ kind: 'exactly', variable: 'score', value: truth ? 0 : 1 }] });
    runRules(root, [], true);
    assert.equal(getVariable(root, 'score'), Number(truth));
  });
}
for (const mode of [undefined, 'ALL', 'ANY']) for (const conditions of [undefined, []]) {
  test(String(mode) + ' absent or empty conditions remain unconditional ' + String(conditions), () => {
    const { state, root, node } = fixture();
    state.addRule(node, { id: 'empty', when: start, then: change(), conditionMode: mode, conditions });
    runRules(root, [], true);
    assert.equal(getVariable(root, 'score'), 1);
  });
}

/** Build real collidable nodes; callers drive collision before rules every frame. */
function touchingFixture() {
  const state = createEditorState(); state.createVariable('score');
  const owner = state.addNode('rect', { x: 0, y: 0 });
  const other = state.addNode('circle', { x: 0, y: 0 });
  state.renameNode(other, 'Hazard'); state.addTag(other, 'hazard');
  const root = state.root;
  const frame = (first = false, dt = 0) => runRules(root, collectTouches(root), first, undefined, dt);
  return { state, root, owner, other, frame };
}
for (const [label, selector] of [['any', { filter: 'any' }], ['name', { name: 'Hazard' }], ['tag', { filter: 'tag', tag: 'hazard' }]]) {
  test('is touching ' + label + ' persists and separates using collision state', () => {
    const { root, owner, other } = touchingFixture();
    const conditions = [{ kind: 'isTouching', ...selector }];
    collectTouches(root);
    assert.equal(conditionsPass(root, conditions, 'ALL', owner), true);
    collectTouches(root);
    assert.equal(conditionsPass(root, conditions, 'ANY', owner), true);
    other.transform.position.x = 1000;
    collectTouches(root);
    assert.equal(conditionsPass(root, conditions, 'ALL', owner), false);
  });
  test('is touching ' + label + ' gates timer firings and consumes failures', () => {
    const { state, root, owner, other, frame } = touchingFixture();
    state.addRule(owner, { id: 'timer', when: { kind: 'every', seconds: 1 }, then: change(),
      conditions: [{ kind: 'isTouching', ...selector }] });
    frame(true); frame(false, 1); frame(false, 1);
    assert.equal(getVariable(root, 'score'), 2);
    other.transform.position.x = 1000; frame(false, 2);
    assert.equal(getVariable(root, 'score'), 2);
    other.transform.position.x = 0; frame(false, 0);
    assert.equal(getVariable(root, 'score'), 2);
    frame(false, 1); assert.equal(getVariable(root, 'score'), 3);
  });
}
for (const shape of ['text', 'shapeless']) test('is touching excludes ' + shape + ' owners and partners', () => {
  const { state, root, owner, other } = touchingFixture();
  if (shape === 'text') owner.shape = { kind: 'text', template: 'Text', fontSize: 24, color: '#ffffff' };
  else delete owner.shape;
  collectTouches(root);
  assert.equal(isTouching(root, owner), false);
  assert.equal(isTouching(root, other), false);
  assert.equal(state.addRule(owner, { id: 'gate', when: start, then: change(), conditions: [{ kind: 'isTouching' }] }), true);
  runRules(root, collectTouches(root), true);
  assert.equal(getVariable(root, 'score'), 0);
});

test('tag authoring rejects illegal labels and keeps case and internal spaces', () => {
  const { state, owner } = touchingFixture();
  for (const bad of ['', ' leading', 'trailing ', '{tag}', 'bad\nlabel', 'bad\rlabel', null, 7]) {
    assert.equal(validTag(bad), false);
    assert.equal(state.addTag(owner, bad), false);
    assert.throws(() => copyTags([bad]), /Invalid tags/);
  }
  assert.equal(addTag(owner, 'Boss enemy'), true);
  assert.equal(state.addTag(owner, 'boss enemy'), true);
  assert.equal(addTag(owner, 'Boss enemy'), false);
  assert.deepEqual(copyTags(owner.tags), ['Boss enemy', 'boss enemy']);
  assert.equal(removeTag(owner, 'Boss enemy'), true);
  assert.equal(state.removeTag(owner, 'boss enemy'), true);
  assert.deepEqual(owner.tags, []);
});

test('tags modes and selectors roundtrip without sharing arrays or session memory', () => {
  const { state, root, owner, other, frame } = touchingFixture();
  state.addTag(owner, 'player');
  state.addRule(owner, { id: 'edge', when: { kind: 'overlapBegins', filter: 'tag', tag: 'hazard' }, then: change(),
    conditionMode: 'ANY', conditions: [{ kind: 'isTouching', filter: 'tag', tag: 'hazard' }, { kind: 'exactly', variable: 'score', value: 10 }] });
  const before = serializeScene(root); frame(true); frame();
  assert.equal(getVariable(root, 'score'), 1);
  assert.deepEqual(serializeScene(root), before);
  assert.equal(JSON.stringify(before).includes('edges'), false);
  const restored = deserializeScene(stringifyProjectData(before), make);
  assert.deepEqual(serializeScene(restored), before);
  assert.notEqual(restored.children[0].tags, owner.tags);
  assert.equal(isTouching(restored, restored.children[0]), false);
  assert.equal(isTouching(root, owner, { filter: 'tag', tag: 'hazard' }), true);
  assert.equal(isTouching(root, owner, { filter: 'tag', tag: 'Hazard' }), false);
  other.tags.length = 0;
  assert.equal(isTouching(root, owner, { filter: 'tag', tag: 'hazard' }), false);
});

test('old logic projects migrate empty tags and retain default ALL without mutation', () => {
  const { state, root, owner } = touchingFixture();
  state.addRule(owner, { id: 'legacy', when: start, then: change(), conditions: [
    { kind: 'exactly', variable: 'score', value: 0 }, { kind: 'exactly', variable: 'score', value: 1 }] });
  const old = serializeScene(root); old.schemaVersion = 8;
  const strip = node => { delete node.tags; node.children.forEach(strip); }; strip(old.world);
  const original = JSON.stringify(old), next = validateProject(old);
  assert.equal(JSON.stringify(old), original);
  assert.equal(next.schemaVersion, 18);
  assert.deepEqual(next.world.tags, []);
  for (const node of next.world.children) assert.deepEqual(node.tags, []);
  const restored = deserializeScene(next, make);
  runRules(restored, collectTouches(restored), true);
  assert.equal(getVariable(restored, 'score'), 0);
  assert.deepEqual(next.world.children[0].rules, old.world.children[0].rules);
});

for (const kind of ['overlapBegins', 'overlapEnds']) test(kind + ' tag filters match tagged partners only', () => {
  const { state, root, owner, other, frame } = touchingFixture();
  state.addNode('rect', { x: 0, y: 0 });
  state.addRule(owner, { id: 'tag-edge', when: { kind, filter: 'tag', tag: 'hazard' }, then: change() });
  frame(true); frame();
  assert.equal(getVariable(root, 'score'), kind === 'overlapBegins' ? 1 : 0);
  other.transform.position.x = 1000; frame(); frame();
  assert.equal(getVariable(root, 'score'), 1);
});
for (const selector of [{}, { name: '' }, { filter: 'any' }, { filter: 'tag', tag: '' }]) test('blank or any overlap selector stays any ' + JSON.stringify(selector), () => {
  const { state, root, owner, frame } = touchingFixture();
  state.addNode('rect', { x: 0, y: 0 });
  state.addRule(owner, { id: 'all-edges', when: { kind: 'overlapBegins', ...selector }, then: change() });
  frame(true); assert.equal(getVariable(root, 'score'), 2);
  assert.equal(conditionsPass(root, [{ kind: 'isTouching', ...selector }], 'ALL', owner), true);
});

test('ANY conditions recheck on each queued firing after earlier writes', () => {
  const { state, root, owner, other, frame } = touchingFixture();
  other.transform.position.x = 1000;
  state.addRule(owner, { id: 'recheck', when: { kind: 'every', seconds: 1 }, then: change(), conditionMode: 'ANY', conditions: [
    { kind: 'exactly', variable: 'score', value: 0 }, { kind: 'isTouching', filter: 'tag', tag: 'hazard' }] });
  frame(true); frame(false, 3);
  assert.equal(getVariable(root, 'score'), 1);
  frame(false, 0); assert.equal(getVariable(root, 'score'), 1);
});

test('invalid modes filters and tag project data fail closed at authoring boundaries', () => {
  const { state, root, owner } = touchingFixture();
  assert.equal(state.addRule(owner, { id: 'bad', when: start, then: change(), conditionMode: 'SOME' }), false);
  assert.equal(state.addRule(owner, { id: 'bad', when: start, then: change(), conditions: [{ kind: 'isTouching', filter: 'unknown' }] }), false);
  assert.equal(state.addRule(owner, { id: 'bad', when: { kind: 'overlapBegins', filter: 'tag', tag: '{bad}' }, then: change() }), false);
  for (const tags of [null, 'hazard', [' bad'], [7]]) {
    const project = serializeScene(root); project.world.tags = tags;
    assert.throws(() => validateProject(project), /Invalid gKILN/);
  }
});

/**
 * Mixed-unit logic continuation. All tests use real collision snapshots, rule
 * dispatch, project codecs and authoring APIs, with no clocks or random inputs.
 * Failed units consume events; units never schedule a retry on their own.
 */
const group = (conditions, mode = 'ALL') => ({ kind: 'group', mode, conditions });
const scoreIs = value => ({ kind: 'exactly', variable: 'score', value });
const clearOf = selector => ({ kind: 'isNotTouching', ...selector });

for (const selector of [{}, { name: '' }, { filter: 'any' }, { name: 'Hazard' }, { filter: 'tag', tag: 'hazard' }]) {
  test('not touching negates current contact for ' + JSON.stringify(selector), () => {
    const { root, owner, other } = touchingFixture();
    const data = copyConditions([clearOf(selector)]);
    other.transform.position.x = 1000; collectTouches(root);
    assert.equal(conditionsPass(root, data, 'ALL', owner), true);
    other.transform.position.x = 0; collectTouches(root);
    assert.equal(conditionsPass(root, data, 'ALL', owner), false);
    other.transform.position.x = 1000; collectTouches(root);
    assert.equal(conditionsPass(root, data, 'ANY', owner), true);
  });
}
test('negative touch exact names and tags ignore touching nonmatches', () => {
  const { root, owner } = touchingFixture(); collectTouches(root);
  assert.equal(conditionsPass(root, [clearOf({ name: 'hazard' })], 'ALL', owner), true);
  assert.equal(conditionsPass(root, [clearOf({ filter: 'tag', tag: 'safe' })], 'ALL', owner), true);
});
test('negative touch uses true oriented rectangles and inclusive circle contact', () => {
  const { root, owner, other } = touchingFixture();
  owner.shape = { kind: 'rect', w: 100, h: 4, color: '#ffffff' };
  owner.transform.rotation.y = Math.PI / 4;
  other.shape = { kind: 'circle', r: 2, color: '#ffffff' };
  other.transform.position.x = 30; other.transform.position.z = 30;
  collectTouches(root);
  assert.equal(conditionsPass(root, [clearOf({})], 'ALL', owner), true);
  other.transform.position.z = -30; collectTouches(root);
  assert.equal(conditionsPass(root, [clearOf({})], 'ALL', owner), false);
  owner.shape = { kind: 'circle', r: 2, color: '#ffffff' };
  owner.transform.rotation.y = 0;
  other.transform.position.x = 4; other.transform.position.z = 0; collectTouches(root);
  assert.equal(conditionsPass(root, [clearOf({})], 'ALL', owner), false);
  other.transform.position.x = 4.01; collectTouches(root);
  assert.equal(conditionsPass(root, [clearOf({})], 'ALL', owner), true);
});
test('negative touch is false on begin frame and true on end frame with consumed events', () => {
  const { state, root, owner, other, frame } = touchingFixture();
  for (const kind of ['overlapBegins', 'overlapEnds']) assert.equal(state.addRule(owner, {
    id: kind, when: { kind, name: 'Hazard' }, then: change(kind === 'overlapBegins' ? 100 : 1),
    conditions: [clearOf({ name: 'Hazard' })] }), true);
  other.transform.position.x = 1000; frame(true);
  other.transform.position.x = 0; frame(); assert.equal(getVariable(root, 'score'), 0);
  frame(); assert.equal(getVariable(root, 'score'), 0);
  other.transform.position.x = 1000; frame(); assert.equal(getVariable(root, 'score'), 1);
  frame(); assert.equal(getVariable(root, 'score'), 1);
});
for (const mode of ['ALL', 'ANY']) for (const av of [false, true]) for (const bv of [false, true]) for (const cv of [false, true]) {
  test('group truth table ' + [mode, av, bv, cv].join(' '), () => {
    const { state, root, node } = fixture();
    for (const [name, value] of [['a', av], ['b', bv], ['c', cv]]) state.createVariable(name, Number(value));
    const eq = name => ({ kind: 'exactly', variable: name, value: 1 });
    const conditions = [group([eq('a'), eq('b')]), eq('c')];
    assert.equal(state.addRule(node, { id: 'mixed', when: start, then: change(), conditionMode: mode, conditions }), true);
    runRules(root, [], true);
    const expected = mode === 'ANY' ? (av && bv) || cv : av && bv && cv;
    assert.equal(getVariable(root, 'score'), Number(expected));
    assert.equal(conditionsPass(root, conditions, mode, node), expected);
  });
}
test('single member units are transparent and group modes toggle independently', () => {
  const { root } = fixture();
  for (const mode of ['ALL', 'ANY']) for (const value of [0, 1]) {
    assert.equal(conditionsPass(root, [group([scoreIs(value)], mode)]), conditionsPass(root, [scoreIs(value)]));
  }
  assert.equal(conditionsPass(root, [group([scoreIs(0), scoreIs(1)], 'ALL')]), false);
  assert.equal(conditionsPass(root, [group([scoreIs(0), scoreIs(1)], 'ANY')]), true);
});
test('empty and malformed groups reject authoring and import without changing old data', () => {
  const { state, root, node } = fixture(); const before = JSON.stringify(serializeScene(root));
  for (const conditions of [[group([])], [group([null])], [group([scoreIs(0)], 'SOME')]]) {
    assert.throws(() => copyConditions(conditions), TypeError);
    assert.equal(state.addRule(node, rule('bad-group', start, change(), conditions)), false);
    const data = serializeScene(root); data.world.rules.push(rule('bad', start, change(), conditions));
    assert.throws(() => validateProject(data));
    assert.equal(JSON.stringify(serializeScene(root)), before);
  }
});
test('failed group consumes once event and each queued firing rechecks current writes', () => {
  const { state, root, node } = fixture();
  state.addRule(node, rule('blocked', { kind: 'after', seconds: 1 }, change(100), [group([scoreIs(1), scoreIs(1)])]));
  state.addRule(node, rule('repeat', { kind: 'every', seconds: 1 }, change(), [group([scoreIs(0), scoreIs(0)])]));
  runRules(root, [], true); runRules(root, [], false, undefined, 3);
  assert.equal(getVariable(root, 'score'), 1);
  runRules(root, [], false, undefined, 1); assert.equal(getVariable(root, 'score'), 1);
});
test('append literal templates current-pass reads and direct code parity', () => {
  const { state, root, node } = fixture(); state.createVariable('word', 'word', 'string');
  const append = value => variableAction('appendVariable', 'word', value, 'string');
  state.addRule(node, rule('number', start, variableAction('setVariable', 'score', 7)));
  state.addRule(node, rule('plain', start, append('!')));
  state.addRule(node, rule('template', start, append('{score}/{word}/{unknown}')));
  runRules(root, [], true);
  assert.equal(getVariable(root, 'word'), 'word!7/word!/{unknown}');
  const direct = createEditorState(); direct.createVariable('score'); direct.createVariable('word', 'word', 'string');
  direct.setVariable('score', 7); direct.appendVariable('word', '!'); direct.appendVariable('word', '{score}/{word}/{unknown}');
  assert.equal(direct.getVariable('word'), getVariable(root, 'word'));
  assert.equal(interpolateText('Display {word}', root), 'Display word!7/word!/{unknown}');
});
test('append finite numbers adds while invalid mixed writes remain atomic', () => {
  const { state, root, node } = fixture(); state.createVariable('word', 'safe', 'string');
  assert.equal(appendVariable(root, 'score', '7'), true);
  assert.equal(state.appendVariable('score', 2), true);
  assert.equal(getVariable(root, 'score'), 9);
  assert.deepEqual(variableAction('appendVariable', 'score', '7', 'number'), { kind: 'appendVariable', variable: 'score', value: '7' });
  assert.throws(() => appendVariable(root, 'word', 7), /requires text/);
  assert.throws(() => appendVariable(root, 'score', 'no'), /finite/);
  assert.equal(appendVariable(root, 'missing', '7'), false);
  const before = JSON.stringify(serializeScene(root));
  const bad = rule('bad-append', start, { kind: 'appendVariable', variable: 'score', value: 'no' });
  assert.equal(state.addRule(node, bad), false);
  const project = serializeScene(root); project.world.rules.push(bad); assert.throws(() => validateProject(project));
  assert.equal(getVariable(root, 'score'), 9); assert.equal(getVariable(root, 'word'), 'safe');
  assert.equal(JSON.stringify(serializeScene(root)), before);
});
test('groups negative touch and append roundtrip detach and replay deterministically', () => {
  const { state, root, owner, other } = touchingFixture(); state.createVariable('word', 'word', 'string');
  other.transform.position.x = 1000;
  assert.equal(state.addRule(owner, { id: 'all-three', when: start, then: { kind: 'appendVariable', variable: 'word', value: '{score}' },
    conditionMode: 'ANY', conditions: [group([clearOf({ name: 'Hazard' }), scoreIs(0)]), scoreIs(99)] }), true);
  const saved = serializeScene(root), before = JSON.stringify(saved);
  const outputs = [];
  for (let i = 0; i < 3; i++) {
    const loaded = deserializeScene(saved, make);
    assert.equal(JSON.stringify(serializeScene(loaded)), before);
    runRules(loaded, collectTouches(loaded), true); outputs.push(getVariable(loaded, 'word'));
    assert.equal(JSON.stringify(serializeScene(loaded)), before);
  }
  assert.deepEqual(outputs, ['word0', 'word0', 'word0']);
  const copy = copyRule(owner.rules[0]); copy.conditions[0].conditions[0].name = 'changed';
  assert.equal(owner.rules[0].conditions[0].conditions[0].name, 'Hazard');
  assert.equal(JSON.stringify(saved), before);
});
test('legacy flat rules keep byte-equivalent snapshots and original ALL ANY behavior', () => {
  for (const mode of [undefined, 'ALL', 'ANY']) {
    const { state, root, node } = fixture();
    const flat = { ...rule('legacy', start, change(), [scoreIs(0), scoreIs(9)]), ...(mode && { conditionMode: mode }) };
    state.addRule(node, flat);
    const before = JSON.stringify(serializeScene(root));
    const loaded = deserializeScene(JSON.parse(before), make);
    assert.equal(JSON.stringify(serializeScene(loaded)), before);
    assert.deepEqual(loaded.children[0].rules[0], flat);
    runRules(loaded, [], true); assert.equal(getVariable(loaded, 'score'), mode === 'ANY' ? 1 : 0);
    assert.equal(JSON.stringify(serializeScene(loaded)), before);
  }
});
test('rename reaches group members append destination and append template references', () => {
  const { state, root, node } = fixture(); state.createVariable('word', 'word', 'string');
  state.addRule(node, { id: 'rename-units', when: start, then: { kind: 'appendVariable', variable: 'word', value: '{score}' },
    conditions: [group([scoreIs(0)])] });
  state.renameVariable('score', 'points'); state.renameVariable('word', 'message');
  assert.equal(node.rules[0].conditions[0].conditions[0].variable, 'points');
  assert.equal(node.rules[0].then.value, '{points}'); assert.equal(node.rules[0].then.variable, 'message');
  runRules(root, [], true); assert.equal(getVariable(root, 'message'), 'word0');
});
