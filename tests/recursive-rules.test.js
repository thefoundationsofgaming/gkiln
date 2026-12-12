import { stringifyProjectData } from '../src/project-json.js';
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


/**
 * Choreography extras exercise production APIs with exact fake-clock frames.
 * No wall sleeps, browser rendering, network fixtures or replacement queue core.
 */
import { readQueueState, enqueueMove, startMove, update as advanceQueues,
  setQueueDepthLimit, cancelMove } from '../src/systems/movement.js';
import { listSequencePresets, putSequencePreset, deleteSequencePreset,
  expandSequenceActions } from '../src/rule-authoring.js';
import { cancelInspectorQueue, mountQueueInspector } from '../editor/js/editor-ui.js';
import { createLoop } from '../src/loop.js';

const segment = (label = 'first', extra = {}) => ({ kind: 'moveBy', dx: 8, dz: 0,
  seconds: 2, easing: 'linear', queued: true, label, ...extra });
function queueFixture() {
  const root = new Node('Scene'), actor = new Node('Actor'), other = new Node('Other');
  actor.id = 'actor'; other.id = 'other'; actor.tags = ['cast']; other.tags = ['cast'];
  root.addChild(actor); root.addChild(other); return { root, actor, other };
}
function queueActions(node) {
  const snapshot = readQueueState(node);
  return Object.fromEntries(Object.entries(snapshot.channels).map(([channel, queue]) => [channel,
    [queue.running?.action ?? null, ...queue.queued.map(({ segmentId, ...action }) => action)]]));
}

test('queue inspector snapshot identifies running work and detached FIFO timing', () => {
  const { root, actor } = queueFixture();
  for (const action of [segment('first', { loop: true }), segment('second', { easing: 'smooth' }), segment('third')]) {
    assert.deepEqual(enqueueMove(actor, action), { accepted: true, reason: '' });
  }
  const before = readQueueState(actor).channels.position;
  advanceQueues(root, 0.5);
  const middle = readQueueState(actor).channels.position;
  assert.equal(middle.running.segmentId, before.running.segmentId);
  assert.equal(middle.running.action.kind, 'moveBy'); assert.equal(middle.running.action.label, 'first');
  assert.equal(middle.running.action.loop, true);
  assert.equal(middle.running.elapsed, 0.5); assert.equal(middle.running.remaining, 1.5);
  assert.equal(middle.running.progress, 0.25);
  assert.deepEqual(middle.queued.map(action => action.label), ['second', 'third']);
  assert.equal(middle.queued[0].seconds, 2); assert.equal(middle.queued[0].easing, 'smooth');
  const nextId = middle.queued[0].segmentId;
  middle.running.action.label = 'tampered'; middle.queued.pop();
  assert.equal(readQueueState(actor).channels.position.running.action.label, 'first');
  advanceQueues(root, 1.5);
  assert.equal(readQueueState(actor).channels.position.running.segmentId, nextId);
  assert.deepEqual(readQueueState(actor).channels.position.queued.map(action => action.label), ['third', 'first']);
});

test('inspector times freeze across paused fake frames and cancel remains available', () => {
  const { root, actor } = queueFixture(); let frame;
  enqueueMove(actor, segment('loop', { loop: true })); enqueueMove(actor, segment('loop'));
  const loop = createLoop({ update: dt => advanceQueues(root, dt), draw() {},
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame() {} });
  loop.start(); frame(0); frame(500); const frozen = readQueueState(actor);
  loop.pause(); frame(9000); assert.deepEqual(readQueueState(actor), frozen);
  assert.equal(cancelInspectorQueue(actor, 'loop'), true);
  const cancelled = readQueueState(actor).channels.position;
  assert.equal(cancelled.running.action.loop, false); assert.equal(cancelled.running.elapsed, 0.5);
  assert.equal(cancelled.queued.length, 0);
  loop.resume(); frame(10000); frame(11500);
  assert.equal(readQueueState(actor).channels.position.running, null); loop.stop();
});

for (const limit of [0, 1, 2]) test('waiting cap excludes active segment and rejects explicitly at ' + limit, () => {
  const { actor } = queueFixture(); setQueueDepthLimit(actor, limit);
  assert.equal(enqueueMove(actor, segment()).accepted, true);
  for (let index = 0; index < limit; index++) assert.equal(enqueueMove(actor, segment('wait' + index)).accepted, true);
  const denied = enqueueMove(actor, segment('denied'));
  assert.equal(denied.accepted, false); assert.match(denied.reason, /Queue depth limit reached for position/);
  assert.equal(readQueueState(actor).channels.position.queued.length, limit);
  assert.equal(readQueueState(actor).rejections.position.action.label, 'denied');
  assert.equal(enqueueMove(actor, { kind: 'rotateBy', degrees: 90, seconds: 2, easing: 'linear', queued: true }).accepted, true);
  assert.equal(enqueueMove(actor, segment('replacement', { queued: false, label: undefined })).accepted, true);
  assert.equal(readQueueState(actor).channels.position.queued.length, 0);
});

test('absent cap is unlimited, lowering preserves accepted work and absent removes cap', () => {
  const { actor } = queueFixture();
  for (let i = 0; i < 60; i++) assert.equal(enqueueMove(actor, segment()).accepted, true);
  assert.equal(readQueueState(actor).channels.position.queued.length, 59);
  setQueueDepthLimit(actor, 1); assert.equal(readQueueState(actor).channels.position.queued.length, 59);
  assert.equal(enqueueMove(actor, segment()).accepted, false);
  setQueueDepthLimit(actor, undefined); assert.equal(enqueueMove(actor, segment()).accepted, true);
  assert.equal(Object.hasOwn(actor, 'queueDepthLimit'), false);
});

for (const invalid of [-1, 0.5, Infinity, NaN, '2', null]) test('invalid queue cap rejects atomically: ' + String(invalid), () => {
  const { actor } = queueFixture(); setQueueDepthLimit(actor, 2);
  assert.throws(() => setQueueDepthLimit(actor, invalid), TypeError); assert.equal(actor.queueDepthLimit, 2);
});

test('loop re-entry at a full cap is rejected visibly rather than overflowing', () => {
  const { root, actor } = queueFixture(); setQueueDepthLimit(actor, 1);
  enqueueMove(actor, segment('repeat', { loop: true })); enqueueMove(actor, segment('waiting'));
  advanceQueues(root, 2);
  const state = readQueueState(actor);
  assert.equal(state.channels.position.running.action.label, 'waiting');
  assert.equal(state.channels.position.queued.length, 0);
  assert.match(state.rejections.position.reason, /loop re-entry rejected/);
});

test('caps and shared presets roundtrip while runtime queue state never serializes', () => {
  const { root, actor } = queueFixture(); setQueueDepthLimit(actor, 2);
  putSequencePreset(root, { id: 'p', name: 'Shared', actions: [segment()] });
  actor.rules = [{ id: 'r', when: start, then: { kind: 'runPreset', presetId: 'p' } }];
  enqueueMove(actor, segment()); advanceQueues(root, 0.5);
  const saved = serializeScene(root), decoded = deserializeScene(JSON.stringify(saved), make);
  assert.deepEqual(serializeScene(decoded), saved);
  assert.equal(decoded.children[0].queueDepthLimit, 2);
  assert.equal(readQueueState(decoded.children[0]).channels.position.running, null);
  assert.deepEqual(listSequencePresets(decoded), listSequencePresets(root));
  const old = queueFixture(); const legacy = deserializeScene(serializeScene(old.root), make);
  assert.equal(Object.hasOwn(legacy, 'sequencePresets'), false);
  assert.equal(Object.hasOwn(legacy.children[0], 'queueDepthLimit'), false);
  assert.deepEqual(listSequencePresets(legacy), []);
});

test('shared identities update every reference and referenced deletion is blocked', () => {
  const { root, actor, other } = queueFixture();
  putSequencePreset(root, { id: 'shared', name: 'First', actions: [segment('old')] });
  for (const node of [actor, other]) node.rules = [{ id: node.id, when: start, then: { kind: 'runPreset', presetId: 'shared' } }];
  assert.equal(deleteSequencePreset(root, 'shared').deleted, false);
  putSequencePreset(root, { id: 'shared', name: 'Renamed', actions: [segment('new'), segment('tail')] });
  runRules(root, [], true);
  for (const node of [actor, other]) assert.deepEqual(queueActions(node).position.map(action => action?.label), ['new', 'tail']);
  actor.rules = []; other.rules = [];
  assert.deepEqual(deleteSequencePreset(root, 'shared'), { deleted: true, reason: '' });
});

for (const nested of [{ kind: 'runPreset', presetId: 'self' }, { kind: 'sequence', actions: [segment()] }]) {
  test('preset nesting and cycles reject at authoring: ' + nested.kind, () => {
    const { root } = queueFixture();
    assert.throws(() => putSequencePreset(root, { id: 'self', name: 'Cycle', actions: [nested] }), /nesting and cycles/);
    assert.equal(Object.hasOwn(root, 'sequencePresets'), false);
  });
}

test('preset enqueue order equals handwritten sequence and references are not copied', () => {
  const a = queueFixture(), b = queueFixture(); const actions = [segment('one'), segment('two'),
    { kind: 'rotateBy', degrees: 90, seconds: 2, easing: 'smooth', queued: true, label: 'turn' }];
  putSequencePreset(a.root, { id: 'p', name: 'Plan', actions });
  a.actor.rules = [{ id: 'r', when: start, then: { kind: 'runPreset', presetId: 'p' } }];
  b.actor.rules = [{ id: 'r', when: start, then: { kind: 'sequence', actions } }];
  runRules(a.root, [], true); runRules(b.root, [], true);
  assert.deepEqual(queueActions(a.actor), queueActions(b.actor));
  for (const dt of [0.25, 0.75, 1, 2]) { advanceQueues(a.root, dt); advanceQueues(b.root, dt);
    assert.deepEqual(a.actor.transform, b.actor.transform); }
  assert.deepEqual(a.actor.rules[0].then, { kind: 'runPreset', presetId: 'p' });
});

for (const selector of [undefined, { kind: 'name', value: 'Other' }, { kind: 'tag', value: 'cast' }, { kind: 'name', value: 'missing' }]) {
  test('spanning step resolves deterministically: ' + JSON.stringify(selector), () => {
    const { root, actor, other } = queueFixture();
    actor.transform.rotation.y = Math.PI / 2; other.transform.rotation.y = 0.75;
    actor.transform.scale.x = 3; const transforms = [actor, other].map(node => structuredClone(node.transform));
    actor.rules = [{ id: 'span', when: start, then: { kind: 'sequence', actions: [
      segment('a', selector === undefined ? {} : { target: selector }),
      segment('b', selector === undefined ? {} : { target: selector })] } }];
    runRules(root, [], true);
    const recipients = selector === undefined ? [actor] : selector.value === 'cast' ? [actor, other] : selector.value === 'Other' ? [other] : [];
    for (const node of [actor, other]) {
      const queue = queueActions(node).position;
      assert.deepEqual(queue.map(action => action?.label), recipients.includes(node) ? ['a', 'b'] : [undefined]);
    }
    advanceQueues(root, 1);
    for (const [index, node] of [actor, other].entries()) {
      assert.equal(node.transform.position.x, recipients.includes(node) ? 4 : 0);
      assert.deepEqual(node.transform.rotation, transforms[index].rotation);
      assert.deepEqual(node.transform.scale, transforms[index].scale);
    }
  });
}

test('cross-node order enqueues immediately, respects recipient cap, and keeps parent transforms local', () => {
  const { root, actor, other } = queueFixture(); root.children.splice(1, 1); actor.addChild(other);
  actor.transform.rotation.y = 1; actor.transform.position.x = 100; setQueueDepthLimit(other, 0);
  actor.rules = [{ id: 'span', when: start, then: { kind: 'sequence', actions: [
    segment('parent', { target: { kind: 'name', value: 'Actor' } }),
    segment('child', { target: { kind: 'name', value: 'Other' } }),
    segment('denied', { target: { kind: 'name', value: 'Other' } })] } }];
  runRules(root, [], true);
  const first = readQueueState(actor).channels.position.running;
  const second = readQueueState(other).channels.position.running;
  assert.ok(first.segmentId < second.segmentId); assert.equal(first.elapsed, 0); assert.equal(second.elapsed, 0);
  assert.equal(readQueueState(other).channels.position.queued.length, 0);
  assert.match(readQueueState(other).rejections.position.reason, /limit/);
  advanceQueues(root, 1); assert.equal(actor.transform.position.x, 104); assert.equal(other.transform.position.x, 4);
  assert.equal(actor.transform.rotation.y, 1);
});

test('general leaf targets survive codec and color/stop use exact recipients', () => {
  const { root, actor, other } = queueFixture(); other.shape = { kind: 'rect', w: 10, h: 10, color: '#000000' };
  actor.rules = [{ id: 'r', when: start, then: { kind: 'sequence', actions: [
    segment('move', { target: { kind: 'name', value: 'Other' } }),
    { kind: 'changeColor', color: '#ff0000', target: { kind: 'tag', value: 'cast' } },
    { kind: 'stop', target: { kind: 'name', value: 'Other' } }] } }];
  const copy = deserializeScene(serializeScene(root), make); runRules(copy, [], true);
  assert.equal(copy.children[1].shape.color, '#ff0000');
  assert.equal(readQueueState(copy.children[1]).channels.position.running, null);
  assert.deepEqual(copy.children[0].rules[0].then, actor.rules[0].then);
});

test('editor APIs validate shared data and run preset rules through the same codec', () => {
  const state = createEditorState(), node = state.addNode('rect');
  state.setQueueDepthLimit(node, 1);
  assert.equal(state.putSequencePreset({ id: 'p', name: 'P', actions: [segment()] }), true);
  assert.equal(state.addRule(node, { id: 'r', when: start, then: { kind: 'runPreset', presetId: 'p' } }), true);
  assert.equal(state.deleteSequencePreset('p').deleted, false);
  assert.throws(() => state.putSequencePreset({ id: 'bad', name: 'Bad', actions: [segment('bad', { seconds: -1 })] }));
  const play = deserializeScene(serializeScene(state.root), make); runRules(play, [], true);
  assert.equal(readQueueState(play.children[0]).channels.position.running.action.label, 'first');
  assert.equal(readQueueState(node).channels.position.running, null);
});


/** A tiny DOM seam drives the production panel, not a replacement inspector. */
class QueuePanelElement {
  constructor(tag) { this.tagName = tag; this.children = []; this.dataset = {}; this.listeners = {}; this.value = ''; this.textContent = ''; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = [...children]; }
  setAttribute(key, value) { this[key] = value; }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  remove() { this.removed = true; }
}

test('mounted inspector renders the shared snapshot and its actual cancel control preserves active timing', () => {
  const { root, actor } = queueFixture(); let renderFrame;
  enqueueMove(actor, segment('loop', { loop: true })); enqueueMove(actor, segment('loop'));
  const doc = { createElement: tag => new QueuePanelElement(tag) }, host = new QueuePanelElement('aside');
  const panel = mountQueueInspector(doc, host, { getRoot: () => root, getSelectedId: () => actor.id,
    requestFrame: callback => { renderFrame = callback; return 1; }, cancelFrame() {} });
  advanceQueues(root, 0.5); renderFrame();
  assert.deepEqual(panel.inspect(), readQueueState(actor));
  const frozen = panel.inspect(); renderFrame(); assert.deepEqual(panel.inspect(), frozen);
  const controls = host.children[0].children;
  assert.match(controls[5].children[1].children[1].textContent, /elapsed 0.500 s/);
  assert.equal(controls[5].children[1].children[2].value, 0.25);
  controls[2].children[0].value = 'loop'; controls[3].listeners.click();
  assert.equal(panel.inspect().channels.position.running.action.loop, false);
  assert.equal(panel.inspect().channels.position.running.elapsed, 0.5);
  assert.equal(panel.inspect().channels.position.queued.length, 0);
  assert.match(controls[4].textContent, /without re-entry/);
  panel.dispose(); assert.equal(host.children[0].removed, true);
});

for (const action of [segment('moveBy'), { ...segment('moveTo'), kind: 'moveTo', x: 8, z: 0 },
  { kind: 'rotateBy', degrees: 45, seconds: 2, easing: 'linear', queued: true },
  { kind: 'rotateTo', degrees: 45, seconds: 2, easing: 'linear', queued: true },
  { kind: 'scaleTo', x: 2, z: 2, seconds: 2, easing: 'linear', queued: true },
  { kind: 'scaleBy', x: 2, z: 2, seconds: 2, easing: 'linear', queued: true }]) {
  test('every transform channel shares admission and inspection: ' + action.kind, () => {
    const { actor } = queueFixture(); setQueueDepthLimit(actor, 0);
    assert.equal(enqueueMove(actor, action).accepted, true);
    assert.equal(enqueueMove(actor, action).accepted, false);
    const channel = action.kind.startsWith('move') ? 'position' : action.kind.startsWith('rotate') ? 'rotation' : 'scale';
    assert.equal(readQueueState(actor).channels[channel].running.action.kind, action.kind);
    assert.equal(readQueueState(actor).channels[channel].queued.length, 0);
  });
}

test('preset rename and duplicate retain identities without shared mutable aliases', () => {
  const { root } = queueFixture();
  const first = putSequencePreset(root, { id: 'one', name: 'Original', actions: [segment()] });
  putSequencePreset(root, { ...first, id: 'two', name: 'Copy' });
  first.actions[0].dx = 999;
  const read = listSequencePresets(root); read[0].actions[0].label = 'tampered';
  putSequencePreset(root, { ...listSequencePresets(root)[0], name: 'Renamed' });
  assert.deepEqual(listSequencePresets(root).map(p => [p.id, p.name, p.actions[0].dx, p.actions[0].label]),
    [['one', 'Renamed', 8, 'first'], ['two', 'Copy', 8, 'first']]);
});

test('deleting an identity referenced in a preset spawn template is blocked', () => {
  const { root } = queueFixture();
  putSequencePreset(root, { id: 'used', name: 'Used', actions: [segment()] });
  const template = { name: 'Birth', rules: [{ id: 'captured', when: start, then: { kind: 'runPreset', presetId: 'used' } }], children: [] };
  putSequencePreset(root, { id: 'spawner', name: 'Spawner', actions: [{ kind: 'spawn', template }] });
  assert.equal(deleteSequencePreset(root, 'used').deleted, false);
  assert.equal(deleteSequencePreset(root, 'spawner').deleted, true);
  assert.equal(deleteSequencePreset(root, 'used').deleted, true);
});

test('one preset firing gate precedes all leaves even when an early leaf changes its condition', () => {
  const state = createEditorState(), actor = state.addNode('rect'); state.createVariable('score', 0);
  state.putSequencePreset({ id: 'gated', name: 'Gated', actions: [set(1), segment('after-write')] });
  state.addRule(actor, { id: 'gate', when: start, conditions: [eq(0)], then: { kind: 'runPreset', presetId: 'gated' } });
  runRules(state.root, [], true);
  assert.equal(getVariable(state.root, 'score'), 1);
  assert.equal(readQueueState(actor).channels.position.running.action.label, 'after-write');
});


test('spawned templates and descendants retain their own authored queue caps', () => {
  const { root, actor, other } = queueFixture(); setQueueDepthLimit(other, 0);
  const child = new Node('Child'); child.id = 'child'; setQueueDepthLimit(child, 1); other.addChild(child);
  const template = serializeScene(root).world.children[1];
  actor.rules = [{ id: 'birth', when: start, then: { kind: 'spawn', template } }];
  runRules(root, [], true);
  const born = root.children.at(-1); assert.notEqual(born, other);
  assert.equal(born.queueDepthLimit, 0); assert.equal(born.children[0].queueDepthLimit, 1);
  assert.equal(enqueueMove(born, segment()).accepted, true);
  assert.equal(enqueueMove(born, segment()).accepted, false);
  for (const accepted of [true, true, false]) assert.equal(enqueueMove(born.children[0], segment()).accepted, accepted);
});

test('presets detach signed native payloads through nested captured trees and project snapshots',()=>{
 const root=new Node('World'),tree=new Node('Template'),child=new Node('Inherited');tree.addChild(child);
 Object.assign(child.transform.position,{x:-0,y:-0,z:-0});Object.assign(child.transform.scale,{x:-0,y:1,z:-0});
 child.behaviors={drift:{kind:'drift',vx:-0,vy:-0,vz:-0}};
 child.rules=[{id:'nested',when:{kind:'worldStart'},then:{kind:'cameraSetOffset',x:-0,y:-0,z:-0}}];
 const template=serializeScene(tree).world,preset={id:'signed',name:'Signed tree',actions:[{kind:'spawn',template}]};
 const expected=structuredClone(preset),accepted=putSequencePreset(root,preset);
 assert.deepEqual(accepted,expected);assert.deepEqual(listSequencePresets(root),[expected]);
 accepted.actions[0].template.children[0].position.z=99;assert.deepEqual(listSequencePresets(root),[expected]);
 const project=serializeScene(root),encoded=stringifyProjectData(project),restored=deserializeScene(encoded,make);
 assert.deepEqual(listSequencePresets(restored),[expected]);assert.deepEqual(serializeScene(restored),project);
});
test('native height and floor preset actions use the ordinary shared rule path',()=>{
 const s=createEditorState(),n=s.addNode('rect');s.attachBehavior(n,{kind:'physics'});s.createVariable('height',0);
 const actions=[{kind:'setZPosition',value:7},{kind:'setZVelocity',value:9},{kind:'setGroundHeight',value:-0},
 {kind:'copyZStateToVariable',nodeId:n.id,field:'groundHeight',variable:'height'},{kind:'clearGroundHeight'}];
 assert.equal(s.putSequencePreset({id:'native',name:'Native height',actions}),true);
 assert.equal(s.addRule(n,{id:'native-run',when:{kind:'worldStart'},then:{kind:'runPreset',presetId:'native'}}),true);
 const world=deserializeScene(stringifyProjectData(serializeScene(s.root)),make);runRules(world,[],true);
 assert.equal(world.children[0].transform.position.z,7);assert.equal(world.children[0].behaviors.drift.vz,9);
 assert.ok(Object.is(getVariable(world,'height'),-0));assert.equal(world.children[0].behaviors.physics.groundHeight,undefined);
});

/** Detached observations retain authored signs without sharing queue records. */
test('queue snapshots and rejected actions retain signed numeric data exactly', () => {
  const { actor } = queueFixture(); setQueueDepthLimit(actor, 1);
  const first = segment('signed running', { dx: -0, dz: -0 });
  const second = segment('signed queued', { dx: -0, dz: -0 });
  const denied = segment('signed rejection', { dx: -0, dz: -0 });
  assert.equal(enqueueMove(actor, first).accepted, true);
  assert.equal(enqueueMove(actor, second).accepted, true);
  assert.equal(enqueueMove(actor, denied).accepted, false);
  const snapshot = readQueueState(actor);
  for (const action of [snapshot.channels.position.running.action,
    snapshot.channels.position.queued[0], snapshot.rejections.position.action]) {
    assert.ok(Object.is(action.dx, -0)); assert.ok(Object.is(action.dz, -0));
  }
  snapshot.channels.position.running.action.dx = 9;
  snapshot.channels.position.queued[0].dz = 9;
  snapshot.rejections.position.action.dx = 9;
  const again = readQueueState(actor);
  assert.ok(Object.is(again.channels.position.running.action.dx, -0));
  assert.ok(Object.is(again.channels.position.queued[0].dz, -0));
  assert.ok(Object.is(again.rejections.position.action.dx, -0));
});
