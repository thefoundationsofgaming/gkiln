/**
 * Typed variable contracts through the actual project, rule and visual APIs.
 * Engine time is advanced explicitly. Canvas records rendered strings. A tiny
 * DOM boundary records controls and invokes their real handlers without a browser,
 * dependencies, timers or a duplicate implementation of game logic.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { createEditorUI } from '../editor/js/editor-ui.js';
import { serializeScene, deserializeScene, validateProject, copyRule } from '../editor/js/project.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { runRules } from '../src/systems/rules.js';
import { createVariable, getVariable, setVariable, changeVariable, resetVariableValues,
  copyPositionToVariables, copyPositionReadAction, variableAction, copyConditions, conditionsPass, interpolateText, validateVariableRule } from '../src/variables.js';

const make = name => new Node(name);
const start = { kind: 'worldStart' };
const tap = { kind: 'key', mode: 'tapped', code: 'KeyN', label: 'n' };
const keys = { held: new Set(), taps: ['KeyN'] };
const setName = value => variableAction('setVariable', 'playerName', value, 'string');
const eq = value => ({ kind: 'isExactly', variable: 'playerName', value });
/** Fresh real document with both variable kinds and one text node. */
function fixture() {
  const state = createEditorState();
  state.createVariable('playerName', 'Guest', 'string'); state.createVariable('score', 2);
  const node = state.addNode('text');
  state.setTextTemplate(node, 'Hello {playerName}: {score} {unknown}');
  return { state, node, root: state.root };
}

test('typed definitions default, roundtrip and reject unsupported starts without coercion', () => {
  const state = createEditorState();
  assert.equal(state.createVariable('text', undefined, 'string'), true);
  assert.equal(state.createVariable('number'), true);
  assert.deepEqual(state.listVariables(), [{ name: 'text', type: 'string', start: '' }, { name: 'number', type: 'number', start: 0 }]);
  assert.equal(state.createVariable('wrong', 0, 'string'), false);
  assert.equal(state.createVariable('wrong', '0', 'number'), false);
  assert.equal(state.createVariable('wrong', '', 'boolean'), false);
  assert.equal(state.setVariableStart('text', '007'), true);
  assert.throws(() => state.setVariableStart('text', 7), /requires string/);
  assert.throws(() => state.setVariableStart('number', '7'), /requires number/);
  assert.equal(state.createVariable('text', 1), false);
  const project = serializeScene(state.root);
  /* The coordinated public boundary publishes canonical 18. */ assert.equal(project.schemaVersion, 18);
  assert.deepEqual(serializeScene(deserializeScene(project, make)), project);
  assert.equal(state.listVariables()[0].type, 'string');
});

for (const schema of [8, 9, 10]) test('absent type migrates as number from schema ' + schema + ' without mutating input', () => {
  const { state, root, node } = fixture(); state.removeVariable('playerName');
  state.addRule(node, { id: 'old', when: start, then: variableAction('changeVariable', 'score', 3) });
  const old = serializeScene(root); old.schemaVersion = schema; delete old.variables[0].type;
  const before = JSON.stringify(old), next = validateProject(old);
  assert.equal(JSON.stringify(old), before);
  assert.deepEqual(next.variables, [{ name: 'score', type: 'number', start: 2 }]);
  const loaded = deserializeScene(old, make); runRules(loaded, [], true);
  assert.equal(getVariable(loaded, 'score'), 5);
});

test('string session reset and exports keep only starts, not runtime text', () => {
  const { root } = fixture(); const saved = JSON.stringify(serializeScene(root));
  resetVariableValues(root); setVariable(root, 'playerName', 'Runtime only');
  assert.equal(getVariable(root, 'playerName'), 'Runtime only');
  assert.equal(JSON.stringify(serializeScene(root)), saved);
  runRules(root, [], true); assert.equal(getVariable(root, 'playerName'), 'Guest');
  const fresh = deserializeScene(JSON.parse(saved), make); runRules(fresh, [], true);
  assert.equal(getVariable(fresh, 'playerName'), 'Guest');
});

test('set dispatch and direct code API agree for string and number literals', () => {
  const { state, root, node } = fixture(); const direct = fixture().state;
  for (const [name, value, type] of [['playerName', '007', 'string'], ['score', -4, 'number']]) {
    assert.equal(state.addRule(node, { id: name, when: start, then: variableAction('setVariable', name, value, type) }), true);
    assert.equal(direct.setVariable(name, value), true);
  }
  runRules(root, [], true);
  assert.equal(getVariable(root, 'playerName'), direct.getVariable('playerName'));
  assert.equal(getVariable(root, 'score'), direct.getVariable('score'));
  assert.equal(copyRule(node.rules[0]).then.value, '007');
});

test('typed API errors and authoring/import rejection cover incompatible operations', () => {
  const { state, root, node } = fixture();
  assert.throws(() => changeVariable(root, 'playerName', 1), /requires a number variable/);
  assert.throws(() => state.changeVariable('playerName', 1), /requires a number variable/);
  assert.throws(() => variableAction('changeVariable', 'playerName', 1, 'string'), /requires a number variable/);
  assert.throws(() => setVariable(root, 'playerName', 4), /requires string/);
  assert.throws(() => state.setVariable('score', '4'), /requires number/);
  const invalid = [
    { then: { kind: 'changeVariable', variable: 'playerName', value: 1 } },
    { then: { kind: 'setVariable', variable: 'playerName', value: 1 } },
    { then: setName('ok'), conditions: [{ kind: 'isExactly', variable: 'score', value: '2' }] },
    ...['exactly', 'atLeast', 'atMost'].map(kind => ({ then: setName('ok'), conditions: [{ kind, variable: 'playerName', value: 2 }] }))
  ];
  for (const data of invalid) {
    assert.throws(() => validateVariableRule(root, data.then, data.conditions), TypeError);
    assert.equal(state.addRule(node, { id: 'bad', when: start, ...data }), false);
    const project = serializeScene(root); project.world.rules.push({ id: 'bad', when: start, ...data });
    assert.throws(() => validateProject(project));
  }
  assert.throws(() => copyConditions([eq(2)]), /Invalid variable condition/);
  assert.equal(conditionsPass(root, [{ kind: 'atLeast', variable: 'playerName', value: 0 }]), false);
  assert.equal(conditionsPass(root, [{ kind: 'exactly', variable: 'score', value: '2' }]), false);
});

for (const mode of ['ALL', 'ANY']) for (const name of ['Guest', 'guest', '']) for (const numberMatches of [false, true]) {
  test(mode + ' mixed typed conditions with ' + JSON.stringify(name) + ' and number match ' + numberMatches, () => {
    const { state, root, node } = fixture();
    const conditions = [eq(name), { kind: 'exactly', variable: 'score', value: numberMatches ? 2 : 3 }];
    const expected = mode === 'ALL' ? name === 'Guest' && numberMatches : name === 'Guest' || numberMatches;
    const data = { id: 'gate', when: tap, then: { kind: 'changeColor', color: '#00ff00' }, conditionMode: mode, conditions };
    assert.equal(state.addRule(node, data), true);
    const copy = copyRule(node.rules[0]); copy.conditions[0].value = 'detached';
    assert.equal(node.rules[0].conditions[0].value, name);
    runRules(root, [], true); runRules(root, [], false, keys);
    assert.equal(conditionsPass(root, conditions, mode), expected);
    assert.equal(node.shape.color, expected ? '#00ff00' : '#fff4e4');
  });
}

test('string rename preserves actions, conditions, text and runtime value through codec', () => {
  const { state, root, node } = fixture();
  state.addRule(node, { id: 'set', when: tap, then: setName('Ada') });
  state.addRule(node, { id: 'gate', when: tap, then: { kind: 'changeColor', color: '#00ff00' }, conditions: [eq('Ada')] });
  resetVariableValues(root); setVariable(root, 'playerName', 'Before rename');
  assert.equal(state.renameVariable('playerName', 'hero'), true);
  assert.equal(getVariable(root, 'hero'), 'Before rename');
  const loaded = deserializeScene(serializeScene(root), make); runRules(loaded, [], true); runRules(loaded, [], false, keys);
  assert.equal(getVariable(loaded, 'hero'), 'Ada');
  assert.equal(loaded.children[0].shape.color, '#00ff00');
  assert.equal(interpolateText(loaded.children[0].shape.template, loaded), 'Hello Ada: 2 {unknown}');
});

test('string conditions recheck in order and a failed once event is consumed', () => {
  const { state, root, node } = fixture();
  state.addRule(node, { id: 'consumed', when: { kind: 'after', seconds: 1 }, then: variableAction('changeVariable', 'score', 100), conditions: [eq('Ada')] });
  state.addRule(node, { id: 'set', when: { kind: 'after', seconds: 1 }, then: setName('Ada') });
  state.addRule(node, { id: 'later', when: { kind: 'after', seconds: 1 }, then: variableAction('changeVariable', 'score', 1), conditions: [eq('Ada')] });
  runRules(root, [], true); runRules(root, [], false, undefined, 1); runRules(root, [], false, undefined, 1);
  assert.equal(getVariable(root, 'score'), 3);
});

test('actual renderer interpolates exact mixed strings and unknown names after rule dispatch', () => {
  const { state, root, node } = fixture(), strings = [];
  const context = new Proxy({}, { get: (_, key) => key === 'fillText' ? text => strings.push(text) : () => {} });
  const renderer = createRenderer2D({ width: 960, height: 600, getContext: () => context });
  state.addRule(node, { id: 'name', when: tap, then: setName('Ada {score}') });
  const saved = JSON.stringify(serializeScene(root));
  runRules(root, [], true); renderer.drawPlay(root);
  runRules(root, [], false, keys); renderer.drawPlay(root);
  assert.deepEqual(strings, ['Hello Guest: 2 {unknown}', 'Hello Ada {score}: 2 {unknown}']);
  assert.equal(JSON.stringify(serializeScene(root)), saved);
});

/**
 * Minimal DOM boundary, not a UI model. Stores nodes and calls the real handlers.
 * Only selectors used on mount are supported; unsupported selectors match nothing.
 */
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.dataset = {}; this.value = ''; this._text = ''; }
  get textContent() { return this._text + this.children.map(c => typeof c === 'string' ? c : c.textContent).join(''); }
  set textContent(value) { this._text = String(value); this.children = []; }
  get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); }
  append(...items) { for (const item of items) { this.children.push(item); if (typeof item !== 'string') item.parentElement = this; } }
  replaceChildren(...items) { this.children = []; this._text = ''; this.append(...items); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this); }
  insertBefore(child, before) { child.parentElement = this; this.children.splice(this.children.indexOf(before), 0, child); }
  setAttribute(key, value) { this[key] = value; }
  addEventListener() {}
  all() { return this.children.filter(c => typeof c !== 'string').flatMap(c => [c, ...c.all()]); }
  querySelectorAll(selector) { return this.all().filter(e => selector.startsWith('#') ? e.id === selector.slice(1) : e.tag === selector); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
/** Mount the actual panel with a selected real node and inspect its controls. */
function visual() {
  const { state, node } = fixture(), doc = new Element('document'), errors = [];
  doc.createElement = tag => new Element(tag);
  const host = new Element('main'); doc.append(host);
  for (const id of ['viewport', 'tree', 'inspector', 'palette', 'tool-status', 'help']) { const e = new Element('div'); e.id = id; host.append(e); }
  const toolbar = new Element('div'); host.append(toolbar);
  const query = doc.querySelector.bind(doc); doc.querySelector = selector => selector === '.toolbar' ? toolbar : query(selector);
  state.selectNode(node);
  const controls = createEditorUI(doc, state, { error: message => errors.push(message) });
  const field = label => doc.all().find(e => e.tag === 'label' && e.children[0] === label)?.children.find(e => typeof e !== 'string' && ['input', 'select'].includes(e.tag));
  const button = label => doc.all().find(e => e.tag === 'button' && e.textContent === label);
  return { state, node, doc, errors, controls, field, button };
}

test('actual visual creation uses literal text, fixed types and numeric input for numbers', () => {
  const v = visual();
  assert.equal(v.field('New variable starting value').type, 'number');
  const type = v.field('New variable type'); type.value = 'string'; type.onchange();
  assert.equal(v.field('New variable starting value').type, 'text');
  assert.equal(v.field('New variable starting value').value, '');
  v.field('New variable name').value = 'code'; v.field('New variable starting value').value = '007';
  v.button('Add variable').onclick();
  assert.deepEqual(v.state.listVariables().at(-1), { name: 'code', type: 'string', start: '007' });
  assert.equal(v.doc.all().filter(e => e.tag === 'select' && e.parentElement.children[0] === 'Variable type').length, 0);
});

test('actual rule UI has typed literals, string-only comparison and number-only change targets', () => {
  const v = visual();
  v.state.addRule(v.node, { id: 'set', when: start, then: setName('Guest'), conditions: [eq('Guest')] }); v.controls.refresh();
  assert.equal(v.field('Text literal').type, 'text'); assert.equal(v.field('Compare text').type, 'text');
  assert.deepEqual(v.field('Comparison').children.map(e => e.value), ['isExactly', 'isNotExactly']);
  v.field('Text literal').value = '007'; v.field('Text literal').oninput();
  assert.equal(v.node.rules[0].then.value, '007');
  v.field('Then').value = 'changeVariable'; v.field('Then').onchange();
  assert.equal(v.node.rules[0].then.variable, 'score');
  assert.deepEqual(v.field('Variable').children.map(e => e.value), ['score']);
  assert.equal(v.field('Number').type, 'number');
  v.state.removeVariable('score'); v.state.removeRule(v.node, 'set');
  v.state.addRule(v.node, { id: 'string', when: start, then: setName('Guest') }); v.controls.refresh();
  v.field('Then').value = 'changeVariable'; v.field('Then').onchange();
  assert.equal(v.node.rules[0].then.kind, 'setVariable');
  assert.match(v.errors.at(-1), /Change variable.*require numbers/);
});

/** Exercise the real checkbox through the same minimal document used by mount. */
for (const kind of ['moveBy', 'moveTo']) test('actual queued ' + kind + ' checkbox preserves API parity and unchecks cleanly', () => {
  const v = visual();
  const then = kind === 'moveBy' ? { kind, dx: 40, dz: -20, seconds: 2, easing: 'smooth' }
    : { kind, x: 40, z: -20, seconds: 2, easing: 'smooth' };
  v.state.addRule(v.node, { id: 'queue', when: start, then });
  v.controls.refresh();
  const checkbox = () => v.doc.all().find(e => e.tag === 'label'
    && e.textContent === 'Wait for the current move to finish')?.children.find(e => e.tag === 'input');
  assert.equal(checkbox().type, 'checkbox');
  assert.equal(checkbox().checked, false);
  checkbox().checked = true; checkbox().onchange();
  assert.deepEqual(v.node.rules[0].then, { ...then, queued: true });
  const saved = serializeScene(v.state.root);
  assert.deepEqual(serializeScene(deserializeScene(saved, make)), saved);
  v.controls.refresh();
  assert.equal(checkbox().checked, true);
  checkbox().checked = false; checkbox().onchange();
  assert.deepEqual(v.node.rules[0].then, then);
  assert.equal('queued' in v.node.rules[0].then, false);
  v.field('Then').value = 'rotateBy'; v.field('Then').onchange();
  assert.equal(checkbox(), undefined);
  assert.deepEqual(v.errors, []);
});

/** Actual mounted condition controls, not a parallel renderer or mocked rule core. */
test('visual groups toggle modes and move members in and out through list buttons', () => {
  const v = visual();
  v.state.addRule(v.node, { id: 'mixed-ui', when: start, then: setName('Guest') }); v.controls.refresh();
  v.button('Add condition group').onclick();
  assert.equal(v.node.rules[0].conditions[0].kind, 'group');
  assert.equal(v.node.rules[0].conditions[0].conditions.length, 1);
  v.field('Condition mode').value = 'ANY'; v.field('Condition mode').onchange();
  v.field('Group mode').value = 'ANY'; v.field('Group mode').onchange();
  assert.equal(v.node.rules[0].conditionMode, 'ANY'); assert.equal(v.node.rules[0].conditions[0].mode, 'ANY');
  v.button('Add variable condition to group').onclick();
  assert.equal(v.node.rules[0].conditions[0].conditions.length, 2);
  v.button('Add is not touching condition').onclick();
  assert.equal(v.node.rules[0].conditions[1].kind, 'isNotTouching');
  v.button('Move into group 1').onclick();
  assert.equal(v.node.rules[0].conditions.length, 1);
  assert.equal(v.node.rules[0].conditions[0].conditions.length, 3);
  v.button('Move out of group').onclick();
  assert.equal(v.node.rules[0].conditions[0].conditions.length, 2);
  assert.equal(v.node.rules[0].conditions[1].kind, 'isTouching');
  assert.deepEqual(v.errors, []);
});
test('visual group removal never leaves an empty unit and touch negation toggles', () => {
  const v = visual();
  v.state.addRule(v.node, { id: 'group-ui', when: start, then: setName('Guest') }); v.controls.refresh();
  v.button('Add condition group').onclick();
  v.field('Touch test').value = 'isNotTouching'; v.field('Touch test').onchange();
  assert.equal(v.node.rules[0].conditions[0].conditions[0].kind, 'isNotTouching');
  v.button('Move out of group').onclick();
  assert.equal(v.node.rules[0].conditions.length, 1);
  assert.equal(v.node.rules[0].conditions[0].kind, 'isNotTouching');
  v.button('Remove condition').onclick(); assert.deepEqual(v.node.rules[0].conditions, []);
});
test('visual append offers both types and retains literal brace template', () => {
  const v = visual();
  v.state.addRule(v.node, { id: 'append-ui', when: start, then: setName('Guest') }); v.controls.refresh();
  v.field('Then').value = 'appendVariable'; v.field('Then').onchange();
  assert.equal(v.node.rules[0].then.kind, 'appendVariable');
  assert.deepEqual(v.field('Variable').children.map(e => e.value), ['playerName', 'score']);
  v.field('Variable').value = 'playerName'; v.field('Variable').onchange();
  assert.equal(v.field('Append template').type, 'text');
  v.field('Append template').value = '{score}!'; v.field('Append template').oninput();
  assert.equal(v.node.rules[0].then.value, '{score}!');
  runRules(v.state.root, [], true);
  assert.equal(getVariable(v.state.root, 'playerName'), 'Guest2!');
});

/** Dispatch real drag handlers with deterministic browser-event boundaries. */
function dragControl(v, handleLabel, dropLabel) {
  const source = v.doc.all().find(e => e.tag === 'button' && e.textContent === handleLabel);
  const target = v.doc.all().find(e => e.className === 'rule-drop' && e.textContent === dropLabel);
  assert.ok(source, handleLabel); assert.ok(target, dropLabel);
  const event = { preventDefault() {}, stopPropagation() {}, dataTransfer: { setData() {} } };
  source.ondragstart(event); target.ondragover(event); target.ondrop(event);
}

test('nested visual controls author recursive groups and prune empty ancestors', () => {
  const v = visual();
  v.state.addRule(v.node, { id: 'nested-ui', when: start, then: setName('Guest') }); v.controls.refresh();
  v.button('Add condition group').onclick(); v.button('Add nested group').onclick();
  assert.equal(v.node.rules[0].conditions[0].conditions[1].kind, 'group');
  const removals = v.doc.all().filter(e => e.tag === 'button' && e.textContent === 'Remove condition');
  removals[1].onclick();
  assert.equal(v.node.rules[0].conditions[0].conditions.length, 1);
  assert.deepEqual(v.errors, []);
});

test('visual negation and numeric append use shared runtime semantics', () => {
  const v = visual();
  v.state.addRule(v.node, { id: 'numeric-ui', when: start, then: setName('Guest'),
    conditions: [{ kind: 'isExactly', variable: 'playerName', value: 'Other' }] }); v.controls.refresh();
  v.field('Comparison').value = 'isNotExactly'; v.field('Comparison').onchange();
  v.field('Then').value = 'appendVariable'; v.field('Then').onchange();
  v.field('Variable').value = 'score'; v.field('Variable').onchange();
  v.field('Append template').value = '{score}'; v.field('Append template').oninput();
  runRules(v.state.root, [], true);
  assert.equal(getVariable(v.state.root, 'score'), 4);
  assert.deepEqual(v.errors, []);
});

test('actual drag controls reorder rules, entries, groups and sequence actions', () => {
  const v = visual();
  v.state.addRule(v.node, { id: 'first', when: start, then: { kind: 'setVariable', variable: 'score', value: 5 },
    conditions: [{ kind: 'group', mode: 'ALL', conditions: [{ kind: 'exactly', variable: 'score', value: 2 }] },
      { kind: 'isNotExactly', variable: 'playerName', value: 'Other' }] });
  v.state.addRule(v.node, { id: 'second', when: start, then: { kind: 'appendVariable', variable: 'score', value: 1 } });
  v.controls.refresh();
  dragControl(v, 'Drag entry 2', 'Drop entry at end of 1');
  assert.equal(v.node.rules[0].conditions.length, 1);
  dragControl(v, 'Drag entry 1.2', 'Drop entry at end of conditions');
  assert.equal(v.node.rules[0].conditions.length, 2);
  dragControl(v, 'Drag entry 1', 'Drop entry at end of conditions');
  assert.equal(v.node.rules[0].conditions[1].kind, 'group');
  dragControl(v, 'Drag rule 1', 'Drop rule at end');
  assert.deepEqual(v.node.rules.map(r => r.id), ['second', 'first']);
  runRules(v.state.root, [], true);
  assert.equal(getVariable(v.state.root, 'score'), 3);
  v.state.setRuleActions(v.node, 'second', [{ kind: 'setVariable', variable: 'score', value: 7 },
    { kind: 'appendVariable', variable: 'score', value: 2 }]); v.controls.refresh();
  dragControl(v, 'Drag action 1', 'Drop action at end');
  assert.deepEqual(v.node.rules[0].then.actions.map(a => a.kind), ['appendVariable', 'setVariable']);
  assert.deepEqual(v.errors, []);
});

/** Native position reads preserve independent depth and height atomically. */
test('position variable bridge copies XYZ and rejects partial invalid writes', () => {
  const {state,node,root}=fixture();
  for(const name of ['savedX','savedY','savedZ']) state.createVariable(name,99);
  Object.assign(node.transform.position,{x:12,y:34,z:-56});
  const action=copyPositionReadAction({kind:'copyPositionToVariables',nodeId:node.id,xVariable:'savedX',yVariable:'savedY',zVariable:'savedZ'});
  assert.deepEqual(copyRule({when:start,then:action}).then,action);
  assert.equal(copyPositionToVariables(root,node.id,'savedX','savedY','savedZ'),true);
  assert.deepEqual(['savedX','savedY','savedZ'].map(name=>getVariable(root,name)),[12,34,-56]);
  node.transform.position.x=777;
  assert.equal(copyPositionToVariables(root,node.id,'savedX','savedY','playerName'),false);
  assert.equal(getVariable(root,'savedX'),12);
  assert.equal(copyPositionToVariables(root,node.id,'savedX','savedY','savedY'),false);
  assert.throws(()=>copyPositionReadAction({...action,zVariable:'savedY'}));
});

/** Mounted selection and the shared pass must agree on the native height channel. */
test('mounted position Z destination dispatches and clears without touching depth', () => {
  const v=visual();
  for(const name of ['savedX','savedY','savedZ']) v.state.createVariable(name,0);
  Object.assign(v.node.transform.position,{x:12,y:34,z:-56});
  v.state.addRule(v.node,{id:'position',when:start,then:{kind:'copyPositionToVariables',nodeId:v.node.id,xVariable:'savedX',yVariable:'savedY'}});
  v.controls.refresh();
  const height=v.field('Z destination variable');
  height.value='savedZ';height.onchange();
  assert.equal(v.node.rules[0].then.zVariable,'savedZ');
  runRules(v.state.root,[],true);
  assert.deepEqual(['savedX','savedY','savedZ'].map(name=>getVariable(v.state.root,name)),[12,34,-56]);
  v.controls.refresh();
  const clear=v.field('Z destination variable');
  clear.value='';clear.onchange();
  assert.equal('zVariable' in v.node.rules[0].then,false);
  assert.equal(v.node.transform.position.y,34);
  assert.deepEqual(v.errors,[]);
});

/** Independent optional-channel proof. Partial writes select data channels,
 * never infer height from a variable name or silently require a depth output.
 */
test('native position partial XZ and Z-only destinations validate and persist atomically',()=>{
  const {state,node,root}=fixture();for(const name of ['savedX','savedZ'])state.createVariable(name,99);
  node.transform.position={x:-0,y:123,z:-42};
  for(const then of [{kind:'copyPositionToVariables',nodeId:node.id,xVariable:'savedX',zVariable:'savedZ'},
    {kind:'copyPositionToVariables',nodeId:node.id,zVariable:'savedZ'}]) {
    assert.deepEqual(copyPositionReadAction(then),then);
    assert.deepEqual(copyRule({when:start,then}).then,then);
  }
  assert.equal(copyPositionToVariables(root,node.id,'savedX',undefined,'savedZ'),true);
  assert.ok(Object.is(getVariable(root,'savedX'),-0));assert.equal(getVariable(root,'savedZ'),-42);
  assert.equal(copyPositionToVariables(root,node.id,undefined,undefined,'savedZ'),true);
  setVariable(root,'savedX',77);
  assert.equal(copyPositionToVariables(root,node.id,'savedX',undefined,'playerName'),false);
  assert.equal(getVariable(root,'savedX'),77);
  assert.equal(copyPositionToVariables(root,node.id),false);
  assert.throws(()=>copyPositionReadAction({kind:'copyPositionToVariables',nodeId:node.id}));
  assert.throws(()=>copyPositionReadAction({kind:'copyPositionToVariables',nodeId:node.id,xVariable:'savedX',zVariable:'savedX'}));
});

test('mounted partial position controls remove depth and preserve renamed native height references',()=>{
  const v=visual();for(const name of ['savedX','savedY','savedZ'])v.state.createVariable(name,99);
  v.node.transform.position={x:12,y:34,z:-56};
  v.state.addRule(v.node,{id:'partial',when:start,then:{kind:'copyPositionToVariables',nodeId:v.node.id,xVariable:'savedX',yVariable:'savedY',zVariable:'savedZ'}});
  v.controls.refresh();const depth=v.field('Y destination variable');depth.value='';depth.onchange();
  assert.equal('yVariable' in v.node.rules[0].then,false);
  assert.equal(v.state.renameVariable('savedZ','height'),true);
  assert.equal(v.node.rules[0].then.zVariable,'height');
  runRules(v.state.root,[],true);
  assert.deepEqual(['savedX','savedY','height'].map(n=>getVariable(v.state.root,n)),[12,99,-56]);
  const saved=serializeScene(v.state.root),restored=deserializeScene(saved,make);
  assert.deepEqual(restored.children[0].rules[0].then,v.node.rules[0].then);
  assert.deepEqual(v.errors,[]);
});

import { startInput,queueTouch,sampleInput } from '../src/input.js';
test('mounted touch XZ controls reach the actual shared native rule pass and switch screen axes honestly',()=>{
  const v=visual();for(const name of ['savedX','savedY','savedZ'])v.state.createVariable(name,99);
  v.state.addRule(v.node,{id:'touch',when:{kind:'touchBegin',target:'screen'},then:{kind:'copyTouchToVariables',space:'world',xVariable:'savedX',yVariable:'savedY'}});
  v.controls.refresh();let field=v.field('Touch Y destination');field.value='';field.onchange();
  v.controls.refresh();field=v.field('Touch Z destination');field.value='savedZ';field.onchange();
  assert.deepEqual(v.node.rules[0].then,{kind:'copyTouchToVariables',space:'world',xVariable:'savedX',zVariable:'savedZ'});
  const stop=startInput(v.state.root);queueTouch(v.state.root,'begin',1,{x:12,y:34},960,600,{zoom:1,x:0,y:0});sampleInput(v.state.root);
  runRules(v.state.root,[],true);
  assert.deepEqual(['savedX','savedY','savedZ'].map(n=>getVariable(v.state.root,n)),[12,99,-34]);
  v.controls.refresh();field=v.field('Touch coordinate space');field.value='screen';field.onchange();
  assert.deepEqual(v.node.rules[0].then,{kind:'copyTouchToVariables',space:'screen',xVariable:'savedX',yVariable:'savedZ'});
  v.controls.refresh();assert.equal(v.field('Touch Z destination'),undefined);
  stop();assert.deepEqual(v.errors,[]);
});

import { runtimeCamera,executeCameraAction } from '../src/play-camera.js';
for(const kind of ['cameraMoveTo','cameraSetOffset'])test('mounted native XYZ '+kind+' fields reach the real camera pass',()=>{
  const v=visual();v.state.addRule(v.node,{id:'camera-xyz',when:start,then:{kind,x:1,y:2,z:3}});v.controls.refresh();
  for(const [axis,value] of [['X',11],['Y',22],['Z',33]]) {
    const input=v.field('Camera '+(kind==='cameraMoveTo'?'point ':'offset ')+axis);
    assert.ok(input,axis);input.value=String(value);input.oninput();
  }
  const then=v.node.rules[0].then;
  assert.deepEqual([then.x,then.y,then.z],[11,22,33]);
  const other=new Node('Other');executeCameraAction(other,then);runRules(v.state.root,[],true);
  const actual=runtimeCamera(v.state.root),expected=runtimeCamera(other);
  assert.deepEqual(kind==='cameraMoveTo'?actual.position:[actual.offsetX,actual.offsetY,actual.offsetZ],
    kind==='cameraMoveTo'?expected.position:[expected.offsetX,expected.offsetY,expected.offsetZ]);
  assert.deepEqual(v.errors,[]);
});

import { toZUpPositionReadAction,toZUpTouchReadAction } from '../src/z-up-authored.js';
/** Scalar uses do not acquire coordinate semantics during authored transport. */
for(const oldY of [0,-0,123.5,-123.5])test('old scalar read values survive native height sign transport '+String(oldY)+(Object.is(oldY,-0)?' negative zero':''),()=>{
  const {state,node,root}=fixture();for(const name of ['readX','readY'])state.createVariable(name,99);
  node.transform.position={x:12,y:456,z:-oldY};
  const old={kind:'copyPositionToVariables',nodeId:node.id,xVariable:'readX',yVariable:'readY'},before=structuredClone(old);
  const then=toZUpPositionReadAction(old);assert.deepEqual(old,before);
  assert.deepEqual(then,{kind:old.kind,nodeId:node.id,xVariable:'readX',zVariable:'readY',multipliers:{z:-1}});
  state.addRule(node,{id:'mapped',when:start,then});runRules(root,[],true);
  assert.equal(getVariable(root,'readX'),12);assert.ok(Object.is(getVariable(root,'readY'),oldY));
  const touch=toZUpTouchReadAction({kind:'copyTouchToVariables',space:'world',xVariable:'readX',yVariable:'readY'});
  state.setRuleActions(node,'mapped',[touch]);
  const stop=startInput(root);queueTouch(root,'begin',1,{x:12,y:oldY},960,600,{zoom:1,x:0,y:0});sampleInput(root);
  node.rules[0].when={kind:'touchBegin',target:'screen'};runRules(root,[],false);
  assert.ok(Object.is(getVariable(root,'readY'),oldY));
  const saved=serializeScene(root),restored=deserializeScene(saved,make);
  assert.deepEqual(restored.children[0].rules[0].then,node.rules[0].then);stop();
});

test('authored mapped read products reject invalid or overflowing write sets atomically',()=>{
  const {state,node,root}=fixture();for(const name of ['readX','readZ'])state.createVariable(name,99);
  node.transform.position={x:12,y:0,z:Number.MAX_VALUE};
  assert.equal(copyPositionToVariables(root,node.id,'readX',undefined,'readZ',{z:2}),false);
  assert.deepEqual(['readX','readZ'].map(n=>getVariable(root,n)),[99,99]);
  for(const multipliers of [{z:Infinity},{y:-1},{q:2},[],null]) {
    assert.throws(()=>copyPositionReadAction({kind:'copyPositionToVariables',nodeId:node.id,xVariable:'readX',zVariable:'readZ',multipliers}));
    assert.equal(copyPositionToVariables(root,node.id,'readX',undefined,'readZ',multipliers),false);
  }
  assert.deepEqual(toZUpTouchReadAction({kind:'copyTouchToVariables',space:'screen',xVariable:'readX',yVariable:'readZ'}),
    {kind:'copyTouchToVariables',space:'screen',xVariable:'readX',yVariable:'readZ'});
  assert.throws(()=>toZUpPositionReadAction({kind:'copyPositionToVariables',nodeId:node.id,xVariable:'readX'}));
});

test('mounted authored read multipliers reach shared rules and clear with their absent axes',()=>{
  const v=visual();for(const name of ['readX','readZ'])v.state.createVariable(name,99);
  v.node.transform.position={x:12,y:34,z:-56};
  v.state.addRule(v.node,{id:'mapped-ui',when:start,then:{kind:'copyPositionToVariables',nodeId:v.node.id,xVariable:'readX',zVariable:'readZ'}});
  v.controls.refresh();let control=v.field('Z read multiplier');control.value='-1';control.oninput();
  assert.deepEqual(v.node.rules[0].then.multipliers,{z:-1});runRules(v.state.root,[],true);
  assert.equal(getVariable(v.state.root,'readZ'),56);
  v.controls.refresh();control=v.field('Z destination variable');control.value='';control.onchange();
  assert.equal('zVariable' in v.node.rules[0].then,false);assert.equal('multipliers' in v.node.rules[0].then,false);
  const touch=toZUpTouchReadAction({kind:'copyTouchToVariables',space:'world',xVariable:'readX',yVariable:'readZ'});
  v.state.addRule(v.node,{...v.node.rules[0],then:touch});v.controls.refresh();
  control=v.field('Touch coordinate space');control.value='screen';control.onchange();
  assert.deepEqual(v.node.rules[0].then.multipliers,{y:-1});
  assert.equal(v.node.rules[0].then.yVariable,'readZ');assert.equal('zVariable' in v.node.rules[0].then,false);
  assert.deepEqual(v.errors,[]);
});
