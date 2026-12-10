/**
 * Recursive rules language contracts through the real runtime and authoring API.
 * Every clock tick and event is explicit. No canvas, timer, network or dependency
 * participates in these assertions. Identity checks prevent reorder from silently
 * cloning records, and codec/history checks use complete workspace snapshots.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { createHistory } from '../editor/js/workspace-tools.js';
import { serializeScene, deserializeScene, validateProject, copyRule } from '../editor/js/project.js';
import { runRules } from '../src/systems/rules.js';
import { copyConditions, conditionsPass, createVariable, getVariable, setVariable,
  appendVariable, variableAction, renameVariable } from '../src/variables.js';
import { moveRule, moveCondition, moveAction, moveRecord, actionEntries } from '../src/rule-authoring.js';

const start = { kind: 'worldStart' };
const group = (conditions, mode = 'ALL') => ({ kind: 'group', mode, conditions });
const eq = (value = 0) => ({ kind: 'exactly', variable: 'score', value });
const text = (value = '', kind = 'isExactly', variable = 'word') => ({ kind, variable, value });
const add = value => ({ kind: 'appendVariable', variable: 'score', value });
const set = value => ({ kind: 'setVariable', variable: 'score', value });
const make = label => new Node(label);
function fixture() {
  const state = createEditorState(); state.createVariable('score', 0); state.createVariable('word', '', 'string');
  const node = state.addNode('rect');
  return { state, node, root: state.root };
}
function nest(entry, depth, mode = 'ALL') {
  for (let index = 0; index < depth; index++) entry = group([entry], mode);
  return entry;
}
function attach(state, node, id, then, conditions = [], when = start) {
  assert.equal(state.addRule(node, { id, when, then, conditions }), true);
}

for (const depth of [1, 2, 4, 8]) for (const outer of ['ALL', 'ANY']) for (const inner of ['ALL', 'ANY']) {
  for (const a of [false, true]) for (const b of [false, true]) for (const c of [false, true]) {
    test('recursive truth table ' + [depth, outer, inner, a, b, c].join(' '), () => {
      const { root } = fixture();
      const leaves = [eq(a ? 0 : 1), eq(b ? 0 : 1)];
      const unit = nest(group(leaves, inner), depth - 1, inner);
      const expectedInner = inner === 'ALL' ? a && b : a || b;
      const expected = outer === 'ALL' ? expectedInner && c : expectedInner || c;
      assert.equal(conditionsPass(root, [unit, eq(c ? 0 : 1)], outer), expected);
      assert.deepEqual(copyConditions([unit]), [unit]);
    });
  }
}

for (const mode of ['ALL', 'ANY']) for (const match of [false, true]) test('eight singleton transparency ' + mode + match, () => {
  const { root } = fixture();
  assert.equal(conditionsPass(root, [nest(eq(match ? 0 : 1), 8, mode)]), match);
});

test('eight group levels import and nine reject with a plain depth error', () => {
  const { state, node, root } = fixture();
  attach(state, node, 'eight', add(1), [nest(eq(), 8)]);
  const project = serializeScene(root);
  assert.deepEqual(deserializeScene(project, make).children[0].rules[0].conditions, [nest(eq(), 8)]);
  assert.throws(() => copyConditions([nest(eq(), 9)]), /at most 8/);
  project.world.rules.push({ id: 'nine', when: start, then: add(1), conditions: [nest(eq(), 9)] });
  assert.throws(() => validateProject(project), /at most 8/);
});

for (let depth = 1; depth <= 8; depth++) test('empty group rejected at level ' + depth, () => {
  const { state, node, root } = fixture();
  const conditions = [nest(group([]), depth - 1)];
  assert.throws(() => copyConditions(conditions), /at least one/);
  assert.equal(state.addRule(node, { id: 'bad', when: start, then: add(1), conditions }), false);
  const project = serializeScene(root); project.world.rules.push({ id: 'bad', when: start, then: add(1), conditions });
  assert.throws(() => validateProject(project));
  assert.equal(conditionsPass(root, conditions), false);
});

for (const invalid of [null, [], { kind: 'group', conditions: 'bad' }, group([null]), group([eq()], 'MAYBE'),
  { kind: 'group', mode: 'ALL' }, { kind: 'isNotExactly', variable: 'word', value: 1 }]) {
  test('malformed recursive entry rejects ' + JSON.stringify(invalid), () => {
    assert.throws(() => copyConditions([invalid]));
    assert.equal(conditionsPass(fixture().root, [invalid]), false);
  });
}

for (const when of [start, { kind: 'after', seconds: 1 }]) test('failed nested group consumes ' + when.kind, () => {
  const { state, node, root } = fixture();
  attach(state, node, 'gate', add(10), [nest(eq(1), 5, 'ANY')], when);
  runRules(root, [], true); runRules(root, [], false, undefined, 1);
  setVariable(root, 'score', 1); runRules(root, [], false, undefined, 1);
  assert.equal(getVariable(root, 'score'), 1);
});

test('nested groups recheck for each queued firing after earlier writes', () => {
  const { state, node, root } = fixture();
  attach(state, node, 'ticks', add(1), [nest(eq(), 4)], { kind: 'every', seconds: 1 });
  runRules(root, [], true); runRules(root, [], false, undefined, 5);
  assert.equal(getVariable(root, 'score'), 1);
});

test('old one-level and flat rule bytes remain unchanged through codec', () => {
  const { state, node, root } = fixture();
  attach(state, node, 'old', set(3), [group([eq(), eq(1)], 'ANY')]);
  const before = JSON.stringify(node.rules.map(copyRule));
  assert.equal(JSON.stringify(deserializeScene(serializeScene(root), make).children[0].rules), before);
  runRules(root, [], true); assert.equal(getVariable(root, 'score'), 3);
});

for (const variable of ['word', 'missing']) for (const actual of ['', 'Case', 'case']) for (const expected of ['', 'Case', 'other']) {
  test('string exact negation ' + JSON.stringify([variable, actual, expected]), () => {
    const { state, node, root } = fixture(); state.setVariableStart('word', actual);
    const positive = text(expected, 'isExactly', variable), negative = text(expected, 'isNotExactly', variable);
    assert.equal(conditionsPass(root, [negative]), !conditionsPass(root, [positive]));
    attach(state, node, 'negative', add(1), [negative]);
    runRules(root, [], true);
    assert.equal(getVariable(root, 'score'), Number(!conditionsPass(root, [positive])));
  });
}

for (const kind of ['isExactly', 'isNotExactly']) test('failed string comparison consumes once event ' + kind, () => {
  const { state, node, root } = fixture();
  attach(state, node, 'once', add(1), [text(kind === 'isExactly' ? 'later' : '')], { kind: 'after', seconds: 1 });
  // Explicitly switch the authored comparison kind, using the real validated API.
  state.addRule(node, { ...node.rules[0], conditions: [text(kind === 'isExactly' ? 'later' : '', kind)] });
  runRules(root, [], true); runRules(root, [], false, undefined, 1);
  setVariable(root, 'word', 'later'); runRules(root, [], false, undefined, 1);
  assert.equal(getVariable(root, 'score'), 0);
});

for (const value of [2, -3.5, 0, '2', ' 2.5 ', '1e2', '{score}']) test('numeric append finite input ' + value, () => {
  const { state, node, root } = fixture(); state.setVariableStart('score', 4);
  attach(state, node, 'add', variableAction('appendVariable', 'score', value, 'number'));
  runRules(root, [], true);
  const expected = 4 + (value === '{score}' ? 4 : Number(value));
  assert.equal(getVariable(root, 'score'), expected);
  const direct = fixture(); direct.state.setVariableStart('score', 4);
  assert.equal(direct.state.appendVariable('score', value), true);
  assert.equal(direct.state.getVariable('score'), expected);
});

for (const value of ['', ' ', 'no', 'Infinity', Infinity, NaN, true, null, {}, []]) test('numeric append rejects atomically ' + String(value), () => {
  const { state, node, root } = fixture();
  assert.throws(() => appendVariable(root, 'score', value), /finite/);
  assert.equal(getVariable(root, 'score'), 0);
  assert.equal(state.addRule(node, { id: 'bad', when: start, then: add(value) }), false);
});

test('numeric dynamic rejection and overflow do not corrupt session or stop later actions', () => {
  const { state, node, root } = fixture();
  attach(state, node, 'dynamic', { kind: 'sequence', actions: [add('{word}'), add('{missing}'), add(1)] });
  runRules(root, [], true); assert.equal(getVariable(root, 'score'), 1);
  setVariable(root, 'score', Number.MAX_VALUE);
  assert.throws(() => appendVariable(root, 'score', Number.MAX_VALUE), /finite/);
  assert.equal(getVariable(root, 'score'), Number.MAX_VALUE);
  assert.throws(() => appendVariable(root, 'word', 3), /text/);
});

test('templates resolve once, self references precede append, and strings never coerce inputs', () => {
  const { state, node, root } = fixture(); state.setVariableStart('word', '{score}');
  attach(state, node, 'text', { kind: 'appendVariable', variable: 'word', value: '{word}/{unknown}' });
  runRules(root, [], true);
  assert.equal(getVariable(root, 'word'), '{score}{score}/{unknown}');
  assert.equal(variableAction('appendVariable', 'word', 3, 'string'), null);
});

test('rule reorder changes firing order and preserves records and references', () => {
  const { state, node, root } = fixture();
  attach(state, node, 'set', set(5)); attach(state, node, 'add', add(2));
  const first = node.rules[0], last = node.rules[1], before = JSON.stringify(node.rules);
  runRules(root, [], true); assert.equal(getVariable(root, 'score'), 7);
  assert.equal(state.moveRule(node, 0, 2), true);
  assert.equal(node.rules[0], last); assert.equal(node.rules[1], first);
  runRules(root, [], true); assert.equal(getVariable(root, 'score'), 5);
  assert.equal(moveRule(node, 1, 0), true); assert.equal(JSON.stringify(node.rules), before);
});

test('condition and group moves preserve contents, prune sources and reject cycles and depth', () => {
  const { state, node } = fixture();
  attach(state, node, 'move', add(1), [group([eq(), text('', 'isNotExactly')]), group([eq(1)])]);
  const rule = node.rules[0], first = rule.conditions[0], leaf = first.conditions[0];
  assert.equal(state.moveCondition(node, rule.id, [0, 0], [1], 1), true);
  assert.equal(rule.conditions[1].conditions[1], leaf);
  assert.equal(moveCondition(rule, [0], [1], 0), true);
  assert.equal(rule.conditions.length, 1);
  assert.equal(rule.conditions[0].conditions[0], first);
  assert.equal(state.moveCondition(node, rule.id, [0, 0], [], 1), true);
  assert.equal(rule.conditions[1], first);
  assert.equal(moveCondition(rule, [1, 0], [], 0), true);
  assert.equal(rule.conditions.length, 2); // The now empty group was removed.
  const before = JSON.stringify(rule);
  assert.equal(moveCondition(rule, [1], [1, 0], 0), false);
  assert.equal(moveCondition(rule, [0], [], 99), false);
  assert.equal(JSON.stringify(rule), before);
  const deep = { conditions: [nest(eq(), 8), group([eq()])] };
  assert.equal(moveCondition(deep, [1], Array(8).fill(0), 1), false);
});

test('entry and action reordering retain exact object identity and API parity', () => {
  const { state, node, root } = fixture();
  attach(state, node, 'sequence', { kind: 'sequence', actions: [set(5), add(2)] }, [eq(), eq(1)]);
  const rule = node.rules[0], condition = rule.conditions[0], action = rule.then.actions[0];
  assert.equal(state.moveCondition(node, rule.id, [0], [], 2), true);
  assert.equal(rule.conditions[1], condition);
  state.addRule(node, { ...rule, conditions: [] });
  const live = node.rules[0], savedAction = live.then.actions[0];
  runRules(root, [], true); assert.equal(getVariable(root, 'score'), 7);
  assert.equal(state.moveAction(node, live.id, 0, 2), true);
  assert.equal(live.then.actions[1], savedAction);
  runRules(root, [], true); assert.equal(getVariable(root, 'score'), 5);
  assert.equal(moveAction(live, 1, 0), true);
  assert.deepEqual(live.then.actions, [action, add(2)]);
});

test('invalid and no-op positional moves never mutate data', () => {
  const list = [{ id: 'a' }, { id: 'b' }], before = JSON.stringify(list);
  for (const [from, to] of [[-1, 0], [2, 0], [0, 3], [0, 0], [0, 1], [0.5, 1]]) assert.equal(moveRecord(list, from, to), false);
  assert.equal(JSON.stringify(list), before);
  for (const then of [{ kind: 'sequence', actions: [] }, { kind: 'sequence', actions: [{ kind: 'sequence', actions: [] }] }]) assert.throws(() => actionEntries(then));
});

test('whole-workspace history restores reorders through the real portable codec', () => {
  const { state, node, root } = fixture(); attach(state, node, 'a', set(5)); attach(state, node, 'b', add(2));
  const history = createHistory(), before = JSON.stringify(serializeScene(root));
  state.moveRule(node, 0, 2); const after = JSON.stringify(serializeScene(root));
  history.record(before, after);
  const undone = deserializeScene(JSON.parse(history.undo()), make);
  assert.deepEqual(undone.children[0].rules.map(r => r.id), ['a', 'b']);
  assert.equal(JSON.stringify(serializeScene(undone)), before);
  assert.equal(history.redo(), after);
});

test('all new records roundtrip and replay deterministically including recursive rename', () => {
  const { state, node, root } = fixture(); state.setVariableStart('word', 'ready');
  attach(state, node, 'all', { kind: 'sequence', actions: [set(2), add('{score}'),
    { kind: 'appendVariable', variable: 'word', value: '{word}/{score}' }] },
    [group([group([text('other', 'isNotExactly'), eq(99)], 'ANY'), eq()], 'ALL')]);
  const project = serializeScene(root), bytes = JSON.stringify(project), outputs = [];
  for (let repeat = 0; repeat < 3; repeat++) {
    const loaded = deserializeScene(project, make);
    runRules(loaded, [], true); outputs.push([getVariable(loaded, 'score'), getVariable(loaded, 'word')]);
    assert.equal(JSON.stringify(serializeScene(loaded)), bytes);
  }
  assert.deepEqual(outputs, [[4, 'readyready/4'], [4, 'readyready/4'], [4, 'readyready/4']]);
  assert.deepEqual(copyRule(node.rules[0]), node.rules[0]);
  assert.equal(renameVariable(root, 'score', 'points'), true);
  assert.equal(node.rules[0].then.actions[1].value, '{points}');
  assert.equal(node.rules[0].conditions[0].conditions[0].conditions[1].variable, 'points');
});

/** Fresh-node sequences and supplied identity must obey singular-rule boundaries. */
test('sequence first attachment accepts valid IDs and rejects malformed IDs atomically', () => {
  const { state, node } = fixture();
  for (const id of ['', 5, null]) assert.equal(state.addRule(node, { id, when: start, then: { kind: 'sequence', actions: [set(1)] } }), false);
  attach(state, node, 'first-sequence', { kind: 'sequence', actions: [set(1), add(2)] });
  assert.equal(node.rules.length, 1);
});
