/**
 * Crowd authoring contracts. Real model, codec, history, rules and inspector
 * handlers run headlessly. Only DOM and text measurement boundaries are faked.
 * Fixed identities and poses keep comparisons deterministic without a browser.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorState } from '../editor/js/editor-state.js';
import { createEditorUI } from '../editor/js/editor-ui.js';
import { mountJointsPanel, jointOverlayPoint } from '../editor/js/joints-panel.js';
import { Node } from '../src/node.js';
import { composeWorldTransform } from '../src/transform.js';
import { nodeBounds, createHistory } from '../editor/js/workspace-tools.js';
import { serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';
import { runRules } from '../src/systems/rules.js';
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
const make = name => new Node(name);
/** A minimal affine DOMMatrix adapter for the actual viewport hit testing. */
class Matrix {
  constructor(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) { Object.assign(this, { a, b, c, d, e, f }); }
  multiply(m) { return new Matrix(this.a*m.a + this.c*m.b, this.b*m.a + this.d*m.b,
    this.a*m.c + this.c*m.d, this.b*m.c + this.d*m.d,
    this.a*m.e + this.c*m.f + this.e, this.b*m.e + this.d*m.f + this.f); }
  translate(x, y) { return this.multiply(new Matrix(1, 0, 0, 1, x, y)); }
  rotate(degrees) { const r = degrees*Math.PI/180, c = Math.cos(r), s = Math.sin(r); return this.multiply(new Matrix(c, s, -s, c)); }
  scale(x, y) { return this.multiply(new Matrix(x, 0, 0, y)); }
  inverse() { const k = this.a*this.d-this.b*this.c; return new Matrix(this.d/k, -this.b/k, -this.c/k, this.a/k,
    (this.c*this.f-this.d*this.e)/k, (this.b*this.e-this.a*this.f)/k); }
  transformPoint({ x, y }) { return { x: this.a*x+this.c*y+this.e, y: this.b*x+this.d*y+this.f }; }
}
globalThis.DOMMatrix = Matrix;

/** Only DOM boundaries are faked. Model operations and event handlers are real. */
class Element {
  constructor(tag = 'div') { this.tagName = tag; this.children = []; this.style = {}; this.dataset = {}; this.events = {}; this.attrs = {}; }
  append(...nodes) { for (const node of nodes) { if (typeof node === 'object') { node.parentElement = this; } this.children.push(node); } }
  replaceChildren(...nodes) { this.children = []; this._text = ''; this.append(...nodes); }
  set textContent(value) { this._text = String(value); this.children = []; }
  get textContent() { return (this._text ?? '') + this.children.map(n => typeof n === 'string' ? n : n.textContent).join(''); }
  setAttribute(key, value) { this.attrs[key] = value; }
  get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); }
  addEventListener(type, fn) { (this.events[type] ??= []).push(fn); }
  emit(type, event = {}) { const e = { button: 0, pointerId: 1, detail: 0, target: this, preventDefault() {}, ...event }; for (const fn of this.events[type] ?? []) fn(e); }
  all() { return this.children.filter(n => typeof n === 'object').flatMap(n => [n, ...n.all()]); }
  matches(selector) { return selector[0] === '#' ? this.id === selector.slice(1)
    : selector === '[data-tool]' ? !!this.dataset.tool : selector === '[data-shape]' ? !!this.dataset.shape
    : selector === '.toolbar' ? this.className === 'toolbar' : selector === this.tagName; }
  querySelector(selector) { return this.all().find(n => n.matches(selector)) ?? null; }
  querySelectorAll(selector) { return this.all().filter(n => n.matches(selector)); }
  closest(selector) { if (selector.includes('[data-tool]') && this.dataset.tool) return this; return this.matches(selector) ? this : null; }
  insertBefore(node, before) { node.parentElement = this; this.children.splice(this.children.indexOf(before), 0, node); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(n => n !== this); }
  focus() {}
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }
  getContext() { return { save() {}, restore() {}, measureText: () => ({ width: 48 }) }; }
}

/** Build just the shell required by the production UI, with no network or clock. */
function uiFixture(view = { x: 0, y: 0, zoom: 1 }, errors = []) {
  const doc = new Element(), shell = new Element(); doc.append(shell);
  doc.createElement = tag => new Element(tag);
  for (const id of ['viewport', 'tree', 'inspector', 'palette', 'tool-status', 'help']) { const e = new Element(); e.id = id; shell.append(e); }
  const toolbar = new Element(); toolbar.className = 'toolbar'; shell.append(toolbar);
  for (const tool of ['select', 'move', 'rotate', 'scale']) { const button = new Element('button'); button.dataset.tool = tool; toolbar.append(button); }
  const canvas = doc.querySelector('#viewport'); canvas.width = 806; canvas.height = 606;
  const state = createEditorState(), api = createEditorUI(doc, state, { view, error: message => errors.push(message) });
  const palette = doc.querySelector('#palette');
  const choose = tool => doc.emit('click', { target: toolbar.all().find(n => n.dataset.tool === tool) });
  const pointer = (target, type, x, y) => target.emit(type, { clientX: x, clientY: y });
  const drop = (kind, x, y) => { const button = new Element('button'); button.dataset.shape = kind;
    palette.emit('pointerdown', { target: button }); pointer(doc, 'pointerup', x, y); return state.selection; };
  const activate = kind => { const button = new Element('button'); button.dataset.shape = kind; palette.emit('click', { target: button, detail: 0 }); return state.selection; };
  const field = label => doc.querySelector('#inspector').all().find(n => n.tagName === 'label' && n.textContent === label)?.children.find(n => n.tagName === 'input');
  return { state, doc, canvas, api, choose, pointer, drop, activate, field };
}


/** Stable tree fixture includes unequal shape bounds, mirrored scales and rotation. */
function crowd() {
  const state = createEditorState(); state.setEditorSettings({ snapEnabled: false });
  const p = state.addNode('rect', { x: 40, y: -15 }); p.id = 'p';
  p.transform.rotation.y = .63; p.transform.scale.x = 2; p.transform.scale.z = .6;
  const a = state.addNode('rect', { x: -30, y: 70 }, p); a.id = 'a';
  const q = state.addNode('rect', { x: -15, y: 55 }); q.id = 'q';
  q.transform.rotation.y = -.41; q.transform.scale.x = -.8; q.transform.scale.z = 1.7;
  const b = state.addNode('circle', { x: 80, y: -22 }, q); b.id = 'b';
  const c = state.addNode('rect', { x: 170, y: 120 }); c.id = 'c'; c.shape.w = 44;
  // Fixture positions were authored in the old planar chart; retain their projected geometry.
  for(const node of [p,q,a,b,c]) { const y=node.transform.position.y; node.transform.position.y=0; node.transform.position.z=y===0?0:-y; }
  state.selectNodes([c,b,a]);
  return { state, p,q,a,b,c, nodes: [a,b,c] };
}
/** Independent measurement reads the actual composed model after every edit. */
function world(state) {
  const matrices = new Map([[state.root, composeWorldTransform([1,0,0,1,0,0],state.root.transform)]]);
  const result = new Map();
  for (const { node,parent } of state.listNodes()) {
    const m = composeWorldTransform(matrices.get(parent),node.transform); matrices.set(node,m);
    const [a,b,c,d,e,f] = m;
    result.set(node, { x:e,y:f,...nodeBounds({node,matrix:{a,b,c,d,e,f}}) });
  }
  return result;
}
const snapshot = state => JSON.stringify(serializeScene(state.root));
const seed = state => {
  state.createVariable('score',0);
  return { id:'source-rule', when:{kind:'worldStart'}, then:{kind:'changeColor',color:'#123456'},
    conditions:[{kind:'group',mode:'ALL',conditions:[{kind:'atLeast',variable:'score',value:0}]}] };
};

test('rule copy freezes semantics and paste appends independently to every target', () => {
  const {state,a,b,c} = crowd(); a.rules = [seed(state)];
  b.rules = [{id:'existing',when:{kind:'worldStart'},then:{kind:'stop'}}];
  const existing = b.rules[0], before = snapshot(state);
  assert.equal(state.copyRules(a),true); assert.equal(snapshot(state),before);
  a.rules[0].then.color = '#abcdef';
  assert.equal(state.pasteRules([b.id,c.id]),true);
  assert.equal(b.rules[0],existing); assert.equal(b.rules.length,2); assert.equal(c.rules.length,1);
  assert.equal(new Set([a.rules[0].id,b.rules[1].id,c.rules[0].id]).size,3);
  assert.equal(b.rules[1].then.color,'#123456');
  assert.deepEqual(b.rules[1].conditions,c.rules[0].conditions);
  runRules(state.root,[],true);
  assert.equal(b.shape.color,'#123456'); assert.equal(c.shape.color,'#123456');
  b.rules[1].conditions[0].conditions[0].value = 500;
  b.rules[1].then.color = '#000000';
  assert.equal(c.rules[0].conditions[0].conditions[0].value,0);
  assert.equal(c.rules[0].then.color,'#123456');
  assert.equal(state.pasteRules([c.id]),true); assert.equal(c.rules.length,2);
});

test('internal record identities remap but name and tag text copy verbatim', () => {
  const {state,a,b} = crowd();
  a.rules = [{ id:'rule',when:{kind:'touch',target:'condition'},
    conditions:[{id:'group',kind:'group',conditions:[{id:'condition',kind:'isTouching',tag:'rule'}]}],
    then:{id:'action',kind:'destroy',target:{kind:'name',value:'condition'}} }];
  state.copyRules(a); state.pasteRules([b.id]);
  const copy=b.rules[0];
  assert.notEqual(copy.id,'rule'); assert.notEqual(copy.conditions[0].id,'group');
  assert.notEqual(copy.then.id,'action'); assert.equal(copy.when.target,copy.conditions[0].conditions[0].id);
  assert.equal(copy.conditions[0].conditions[0].tag,'rule');
  assert.deepEqual(copy.then.target,{kind:'name',value:'condition'});
  const read=state.readRulesClipboard(); read[0].then.kind='stop';
  assert.equal(state.readRulesClipboard()[0].then.kind,'destroy');
});

test('empty clipboard, detached source and missing target never mutate data', () => {
  const {state,a}=crowd(), before=snapshot(state);
  assert.equal(state.pasteRules(),false); assert.equal(state.copyRules(new Node('Detached')),false);
  state.copyRules(a); assert.equal(state.canPasteRules,false); assert.equal(state.pasteRules(),false);
  a.rules=[seed(state)]; state.copyRules(a);
  const next=snapshot(state); assert.equal(state.pasteRules(['missing']),false); assert.equal(snapshot(state),next);
  assert.ok(before);
});

test('crowd names number in tree order across parents, not selection order', () => {
  const {state,a,b,c,p,q}=crowd(); const names=[p.name,q.name];
  assert.equal(state.renameSelection('Crowd'),true);
  assert.deepEqual([a.name,b.name,c.name],['Crowd','Crowd 2','Crowd 3']);
  assert.deepEqual([p.name,q.name],names); assert.equal(state.renameSelection('Crowd'),false);
});

test('single rename retains literal blanks and duplicate names are still legal', () => {
  const {state,a,b}=crowd(); state.selectNode(a);
  state.renameSelection(''); assert.equal(a.name,'');
  state.renameNode(b,'Same'); state.renameSelection('Same'); assert.equal(a.name,b.name);
  assert.equal(state.renameNode(a,'  literal  '),true); assert.equal(a.name,'  literal  ');
});

test('tag painting adds once, removes silently and preserves all unrelated tags', () => {
  const {state,a,b,c}=crowd(); a.tags=['keep','crowd']; b.tags=['keep'];
  assert.equal(state.paintTag('crowd'),true);
  assert.deepEqual(a.tags,['keep','crowd']); assert.deepEqual(b.tags,['keep','crowd']); assert.deepEqual(c.tags,['crowd']);
  assert.equal(state.paintTag('crowd'),false); assert.equal(state.paintTag('missing',true),false);
  assert.equal(state.paintTag('crowd',true),true); assert.deepEqual(a.tags,['keep']); assert.deepEqual(c.tags,[]);
  const before=snapshot(state); assert.equal(state.paintTag(' invalid '),false); assert.equal(snapshot(state),before);
  state.selectNode(c); assert.equal(state.paintTag('solo'),true); assert.equal(state.paintTag('solo',true),true);
});

for (const mode of ['left','centerX','right','top','middleY','bottom']) test('world AABB alignment under transformed parents: '+mode, () => {
  const {state,nodes,p,q}=crowd(), before=world(state), parents=[structuredClone(p.transform),structuredClone(q.transform)];
  const axis=['left','centerX','right'].includes(mode)?'x':'y';
  const low=axis==='x'?'left':'top', high=axis==='x'?'right':'bottom';
  const target=mode===low?Math.min(...nodes.map(n=>before.get(n)[low]))
    :mode===high?Math.max(...nodes.map(n=>before.get(n)[high]))
    :(Math.min(...nodes.map(n=>before.get(n)[low]))+Math.max(...nodes.map(n=>before.get(n)[high])))/2;
  assert.equal(state.alignSelection(mode),true);
  const after=world(state);
  for (const node of nodes) { close(after.get(node)[mode===low?low:mode===high?high:axis],target);
    close(after.get(node)[axis==='x'?'y':'x'],before.get(node)[axis==='x'?'y':'x']); }
  assert.deepEqual(structuredClone(p.transform),parents[0]); assert.deepEqual(structuredClone(q.transform),parents[1]);
  assert.equal(state.alignSelection(mode),false);
});

for (const [mode,axis] of [['horizontal','x'],['vertical','y']]) test('distribution keeps extreme centers fixed with even spacing: '+mode, () => {
  const {state,nodes}=crowd(); const before=world(state);
  const order=nodes.slice().sort((a,b)=>before.get(a)[axis]-before.get(b)[axis]);
  assert.equal(state.alignSelection(mode),true); const after=world(state);
  close(after.get(order[0])[axis],before.get(order[0])[axis]); close(after.get(order[2])[axis],before.get(order[2])[axis]);
  close(after.get(order[1])[axis],(after.get(order[0])[axis]+after.get(order[2])[axis])/2);
  for(const n of nodes) close(after.get(n)[axis==='x'?'y':'x'],before.get(n)[axis==='x'?'y':'x']);
});

test('selected ancestor and child reach independent world targets exactly once', () => {
  const {state,p,a,c}=crowd(); state.selectNodes([a,c,p]); const before=world(state);
  const target=Math.min(...[p,a,c].map(n=>before.get(n).left));
  assert.equal(state.alignSelection('left'),true); const after=world(state);
  for(const n of [p,a,c]) close(after.get(n).left,target);
});

test('collapsed parent rejects layout atomically and text requires explicit measured bounds', () => {
  const {state,p,a,b}=crowd(); p.transform.scale.x=0;
  const before=snapshot(state); assert.equal(state.alignSelection('left'),false); assert.equal(snapshot(state),before);
  const text=state.addNode('text',{x:333}); state.selectNodes([b,text]);
  assert.equal(state.alignSelection('left'),false);
  assert.equal(state.alignSelection('left',[b.id,text.id],new Map([[text,{w:48,h:38.4}]])),true);
});

test('threshold checks and unknown modes do not edit a project', () => {
  const {state,a,b}=crowd(); state.selectNode(a); let before=snapshot(state);
  for(const mode of ['left','centerX','right','top','middleY','bottom','horizontal','vertical','unknown']) assert.equal(state.alignSelection(mode),false);
  assert.equal(snapshot(state),before); state.selectNodes([a,b]); before=snapshot(state);
  assert.equal(state.alignSelection('horizontal'),false); assert.equal(state.alignSelection('vertical'),false); assert.equal(snapshot(state),before);
});

test('all crowd document edits roundtrip and undo as one complete workspace step', () => {
  const {state,a}=crowd(); a.rules=[seed(state)]; state.copyRules(a);
  const history=createHistory(); const initial=snapshot(state);
  for(const operation of [()=>state.pasteRules(),()=>state.renameSelection('Crew'),()=>state.paintTag('crew'),
    ()=>state.paintTag('crew',true),()=>state.alignSelection('top'),()=>state.alignSelection('horizontal')]) {
    const before=snapshot(state); assert.equal(operation(),true); const after=snapshot(state);
    history.record(before,after); assert.equal(history.undo(),before); assert.equal(history.redo(),after);
    assert.deepEqual(serializeScene(deserializeScene(JSON.parse(after),make)),JSON.parse(after));
  }
  const restored=createEditorState(); Object.assign(restored.root,deserializeScene(JSON.parse(initial),make));
  restored.shareClipboardFrom(state); restored.selectAll(); assert.equal(restored.canPasteRules,true);
  const before=snapshot(restored); assert.equal(before,initial); assert.equal(restored.pasteRules(),true);
  const fresh=createEditorState(); Object.assign(fresh.root,deserializeScene(JSON.parse(initial),make));
  assert.equal(fresh.canPasteRules,false);
  assert.deepEqual(validateProject(JSON.parse(initial)),JSON.parse(initial));
});

test('layout, numbering and tags are deterministic independent of selection order', () => {
  const one=crowd(),two=crowd(); two.state.selectNodes(two.nodes);
  for(const {state} of [one,two]) { state.renameSelection('Crowd'); state.paintTag('test'); state.alignSelection('top'); state.alignSelection('horizontal'); }
  assert.equal(snapshot(one.state),snapshot(two.state));
});

/** Drive actual inspector handlers, then compare against the public code path. */
test('visual controls and code API agree for rule paste, rename, tags and every layout mode', () => {
  const visual=uiFixture(), code=crowd(); Object.assign(visual.state.root,deserializeScene(serializeScene(code.state.root),make));
  const vs=visual.state, cs=code.state;
  const vn=['a','b','c'].map(id=>vs.listNodes().find(row=>row.node.id===id).node);
  vn[0].rules=[seed(vs)]; code.a.rules=[seed(cs)];
  const click=text=>{ const button=visual.doc.querySelector('#inspector').all().find(n=>n.tagName==='button'&&n.textContent===text);
    assert.ok(button,text); assert.equal(!!button.disabled,false,text); button.onclick(); };
  const refresh=()=>visual.api.refresh();
  vs.selectNode(vn[0]); cs.selectNode(code.a); refresh(); click('Copy rules'); cs.copyRules();
  vs.selectNodes(vn); cs.selectNodes(code.nodes); refresh(); click('Paste rules'); cs.pasteRules();
  // Fresh IDs must differ between independent invocations; compare semantics instead.
  const normalized=s=>JSON.parse(snapshot(s),(key,value)=>key==='id'&&String(value).length>20?'fresh':value);
  assert.deepEqual(normalized(vs),normalized(cs));
  const name=visual.field('Selection base name'); name.value='Crowd'; name.onchange(); cs.renameSelection('Crowd');
  for(const remove of [false,true]) { const tag=visual.field('Tag name'); tag.value='crew'; tag.oninput();
    click(remove?'Remove from selection':'Add to selection'); cs.paintTag('crew',remove); }
  for(const [mode,label] of [['left','Align left'],['centerX','Align center X'],['right','Align right'],['top','Align top'],
    ['middleY','Align middle Y'],['bottom','Align bottom'],['horizontal','Distribute horizontally'],['vertical','Distribute vertically']]) {
    click(label); cs.alignSelection(mode); assert.deepEqual(normalized(vs),normalized(cs));
  }
  vs.selectNode(vn[0]); refresh();
  const buttons=visual.doc.querySelector('#inspector').all().filter(n=>n.tagName==='button');
  for(const button of buttons.filter(b=>/^(Align |Distribute )/.test(b.textContent))) assert.equal(button.disabled,true);
  vs.selectNodes(vn.slice(0,2)); refresh();
  for(const button of visual.doc.querySelector('#inspector').all().filter(n=>n.tagName==='button'&&/^Distribute /.test(n.textContent))) assert.equal(button.disabled,true);
});

/** Actual production inspector handlers and code share angular validation. */
test('angular inspector toggle and spin field exactly match code API',()=>{
  const visual=uiFixture(),code=createEditorState();
  const a=visual.activate('rect'),b=code.addNode('rect');
  const click=label=>{const e=visual.doc.querySelector('#inspector').all().find(n=>n.tagName==='button'&&n.textContent===label);assert.ok(e,label);e.onclick();};
  click('Attach Physics');visual.api.refresh();
  code.attachBehavior(b,{kind:'physics',mass:1,bounce:0,friction:0,gravityScale:1});
  const toggle=visual.field('Angular response');assert.ok(toggle);assert.equal(toggle.checked,false);
  toggle.checked=true;toggle.onchange();visual.api.refresh();
  code.attachBehavior(b,{...b.behaviors.physics,angularResponse:true});
  const field=visual.field('Spin (rad/s)');assert.ok(field);field.value='-1.25';field.oninput();
  code.attachBehavior(b,{...b.behaviors.physics,spin:-1.25});assert.deepEqual(a.behaviors,b.behaviors);
  const before=structuredClone(a.behaviors);field.value='Infinity';field.oninput();assert.deepEqual(a.behaviors,before);
  visual.api.refresh();const off=visual.field('Angular response');off.checked=false;off.onchange();
  code.attachBehavior(b,{...b.behaviors.physics,angularResponse:false});assert.deepEqual(a.behaviors,b.behaviors);
});

/** Mounted production hinge controls must serialize exactly like direct code. */
test('mounted hinge panel matches code for anchors degree stops lock and blank freedom',()=>{
  class JointElement extends Element {
    set innerHTML(value) { assert.equal(value,'');this.replaceChildren(); }
  }
  const doc=new JointElement(),host=new JointElement();doc.append(host);
  doc.createElement=tag=>new JointElement(tag);
  const state=createEditorState(),code=createEditorState(),errors=[];
  const a=state.addNode('rect',{x:10,y:20}),b=code.addNode('rect',{x:10,y:20});b.id=a.id;
  // Admit the inherited planar fixture at the native model door, not in the panel.
  for(const node of [a,b]) Object.assign(node.transform.position,{x:10,y:0,z:-20});
  let changed=0;
  const api=mountJointsPanel(doc,host,state,{active:()=>true,changed:()=>changed++,report:e=>errors.push(e),view:{x:0,y:0,zoom:1}});
  const click=text=>{const e=host.all().find(e=>e.tagName==='button'&&e.textContent===text);assert.ok(e,text);e.emit('click');};
  const input=(label,value)=>{const e=host.all().find(e=>e.attrs['aria-label']===label);assert.ok(e,label);e.value=value;e.emit('change');};
  click('Add hinge joint');code.addJoint({name:'Hinge 1',kind:'HINGE',a:{x:10,y:0,z:-20},b:{nodeId:b.id,x:0,y:0}});
  assert.deepEqual(state.root.joints,code.root.joints);
  input('Endpoint B X','2');input('Endpoint B Y','4');input('Endpoint B Z','3');
  input('Minimum angle degrees (blank unbounded)','-30');input('Maximum angle degrees (blank unbounded)','60');
  code.setJoints([{...code.root.joints[0],b:{nodeId:b.id,x:2,y:4,z:3},minAngle:-Math.PI/6,maxAngle:Math.PI/3}]);
  assert.deepEqual(state.root.joints,code.root.joints);
  const arcs=[];api.draw({save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},arc(...args){arcs.push(args);},closePath(){},fill(){},stroke(){},setLineDash(){}});
  assert.equal(arcs.length,3);close(arcs[0][3],-Math.PI/6);close(arcs[0][4],Math.PI/3);
  const codeBlock=host.all().find(e=>e.tagName==='pre').textContent;assert.match(codeBlock,/'HINGE'|"HINGE"/);close(Number(codeBlock.match(/"maxAngle": ([0-9.]+)/)[1]),60);
  input('Minimum angle degrees (blank unbounded)','60');close(state.root.joints[0].minAngle,state.root.joints[0].maxAngle);
  const before=JSON.stringify(state.root.joints);input('Minimum angle degrees (blank unbounded)','90');assert.equal(JSON.stringify(state.root.joints),before);assert.equal(errors.length,1);
  input('Minimum angle degrees (blank unbounded)','');input('Maximum angle degrees (blank unbounded)','');
  assert.equal(state.root.joints[0].minAngle,undefined);assert.equal(state.root.joints[0].maxAngle,undefined);
  assert.ok(changed>=7);click('Remove selected joint');assert.deepEqual(state.root.joints,[]);
});


/** Motor authoring runs the actual panel listeners, not a simulated form. */
test('mounted motor panel matches degree code API and signed free hinge arrow',()=>{
  class JointElement extends Element {set innerHTML(value){assert.equal(value,'');this.replaceChildren();}}
  const doc=new JointElement(),host=new JointElement();doc.append(host);doc.createElement=tag=>new JointElement(tag);
  const state=createEditorState(),code=createEditorState(),errors=[];
  const a=state.addNode('rect',{x:10,y:20}),b=code.addNode('rect',{x:10,y:20});b.id=a.id;
  // Admit the inherited planar fixture at the native model door, not in the panel.
  for(const node of [a,b]) Object.assign(node.transform.position,{x:10,y:0,z:-20});
  const api=mountJointsPanel(doc,host,state,{active:()=>true,changed:()=>{},report:e=>errors.push(e),view:{x:0,y:0,zoom:1}});
  const click=text=>{const e=host.all().find(e=>e.tagName==='button'&&e.textContent===text);assert.ok(e,text);e.emit('click');};
  const input=(label,value)=>{const e=host.all().find(e=>e.attrs['aria-label']===label);assert.ok(e,label);e.value=value;e.emit('change');};
  click('Add hinge joint');input('Hinge motor','on');input('Motor speed degrees per second','-90');
  input('Motor strength degrees per second squared (blank 360)','180');
  code.addJoint({name:'Hinge 1',kind:'HINGE',a:{x:10,y:0,z:-20},b:{nodeId:b.id},motorEnabled:true,motorSpeed:-90,motorStrength:180});
  assert.deepEqual(state.root.joints,code.root.joints);
  const codeBlock=host.all().find(e=>e.tagName==='pre').textContent;
  close(Number(codeBlock.match(/"motorSpeed": (-?[0-9.]+)/)[1]),-90);
  close(Number(codeBlock.match(/"motorStrength": ([0-9.]+)/)[1]),180);
  const lines=[];api.draw({save(){},restore(){},beginPath(){},moveTo(){},lineTo(x,y){lines.push([x,y]);},arc(){},closePath(){},fill(){},stroke(){},setLineDash(){}});
  assert.ok(lines.length>=4,'free motor hinge has signed arrow plus anchor line');
  const before=JSON.stringify(state.root.joints);input('Motor strength degrees per second squared (blank 360)','0');
  assert.equal(JSON.stringify(state.root.joints),before);assert.equal(errors.length,1);
  input('Motor strength degrees per second squared (blank 360)','');
  assert.equal(Object.hasOwn(state.root.joints[0],'motorStrength'),false);
  input('Hinge motor','off');assert.equal(state.root.joints[0].motorEnabled,false);
});


/** Exercise the production rules controls, not a replacement action editor. */
import { jointMotorSpeedAction } from '../src/joints.js';
test('mounted rules panel motor degree fields enabled states and code match shared API',()=>{
  const errors=[],visual=uiFixture(undefined,errors),node=visual.activate('rect');
  const all=()=>visual.doc.querySelector('#inspector').all();
  const click=text=>{const e=all().find(n=>n.tagName==='button'&&n.textContent===text);assert.ok(e,text);e.onclick();};
  const select=(label,value)=>{const e=all().find(n=>n.tagName==='label'&&n.children[0]===label)?.children.find(n=>n.tagName==='select');
    assert.ok(e,label);e.value=value;e.onchange();};
  click('Add rule');select('Then','setJointMotorSpeed');
  assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(90));
  const field=visual.field('Motor speed (degrees/s)');assert.ok(field);field.value='-45';field.oninput();
  assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(-45));
  field.value='Infinity';field.oninput();assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(-45));
  select('Motor on','off');assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(-45,{on:false}));
  select('Motor on','on');assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(-45,{on:true}));
  select('Motor on','unchanged');assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(-45));
  assert.equal(all().some(n=>n.tagName==='label'&&n.children[0]==='Target matching'),false);
  assert.ok(all().some(n=>n.tagName==='pre'&&n.textContent.includes('jointMotorSpeedAction(-45, {})')));
  assert.ok(all().some(n=>n.tagName==='p'&&n.textContent.includes('brakes relative velocity')));
  const stored=serializeScene(visual.state.root);assert.deepEqual(serializeScene(deserializeScene(stored,make)),stored);
  assert.deepEqual(errors,[]);
});


/** Exercise the actual mounted traction listener and the same validated code API. */
test('mounted traction checkbox preserves physics data and matches code API',()=>{
  const errors=[],visual=uiFixture(undefined,errors),code=createEditorState();
  const a=visual.activate('circle'),b=code.addNode('circle');
  const attach=visual.doc.querySelector('#inspector').all().find(n=>n.tagName==='button'&&n.textContent==='Attach Physics');
  attach.onclick();visual.api.refresh();
  code.attachBehavior(b,{kind:'physics',mass:1,bounce:0,friction:0,gravityScale:1});
  assert.equal(Object.hasOwn(a.behaviors.physics,'traction'),false);
  for(const on of [true,false,true]){
    const toggle=visual.field('Traction');assert.ok(toggle);toggle.checked=on;toggle.onchange();
    code.attachBehavior(b,{...b.behaviors.physics,traction:on});assert.deepEqual(a.behaviors,b.behaviors);visual.api.refresh();
  }
  const angular=visual.field('Angular response');angular.checked=true;angular.onchange();
  code.attachBehavior(b,{...b.behaviors.physics,angularResponse:true});assert.deepEqual(a.behaviors,b.behaviors);
  const before=structuredClone(a.behaviors);assert.equal(visual.state.attachBehavior(a,{...a.behaviors.physics,traction:1}),false);
  assert.deepEqual(a.behaviors,before);const saved=serializeScene(visual.state.root);
  assert.deepEqual(serializeScene(deserializeScene(saved,make)),saved);assert.deepEqual(errors,[]);
});


/**
 * The mounted Physics handlers share records with code. Do not refresh between
 * sibling numeric edits: real fields remain mounted and must read current data.
 * The overlay contract measures its actual Canvas drawing calls in world space.
 */
import { drawServoTarget } from '../editor/js/joints-panel.js';
test('mounted position servo fields preserve siblings and match code',()=>{
  const errors=[],visual=uiFixture(undefined,errors),code=createEditorState();
  const a=visual.activate('rect'),b=code.addNode('rect');
  const all=()=>visual.doc.querySelector('#inspector').all();
  all().find(n=>n.tagName==='button'&&n.textContent==='Attach Physics').onclick();
  const toggle=visual.field('Position servo');assert.ok(toggle);toggle.checked=true;toggle.onchange();
  const x=visual.field('Servo target X world'),y=visual.field('Servo target Z world');
  const speed=visual.field('Servo speed'),strength=visual.field('Servo strength');
  assert.ok(x&&y&&speed&&strength);assert.equal(Number(speed.value),120);assert.equal(Number(strength.value),360);
  x.value='320';x.oninput();y.value='-240';y.oninput();
  speed.value='90';speed.oninput();strength.value='180';strength.oninput();
  code.attachBehavior(b,{kind:'physics',gravityScale:1,positionServo:{enabled:true,target:{x:320,y:0,z:-240},speed:90,strength:180}});
  assert.deepEqual(a.behaviors,b.behaviors);
  const before=structuredClone(a.behaviors);
  for(const [field,value] of [[x,'Infinity'],[y,'NaN'],[speed,'0'],[strength,'-1']]) {
    field.value=value;field.oninput();assert.deepEqual(a.behaviors,before);
  }
  const off=visual.field('Position servo');off.checked=false;off.onchange();
  code.attachBehavior(b,{...b.behaviors.physics,positionServo:{...b.behaviors.physics.positionServo,enabled:false}});
  assert.deepEqual(a.behaviors,b.behaviors);
});
test('servo selected target overlay follows world camera and enabled state',()=>{
  const state=createEditorState(),n=state.addNode('rect');
  state.attachBehavior(n,{kind:'physics',positionServo:{enabled:true,target:{x:30,y:0,z:-40}}});
  const calls=[],ctx={save(){},restore(){},beginPath(){},arc(...a){calls.push(['arc',...a]);},
    fill(){},stroke(){},moveTo(...a){calls.push(['move',...a]);},lineTo(...a){calls.push(['line',...a]);}};
  drawServoTarget(ctx,n,{x:10,y:-20,zoom:2});
  assert.deepEqual(calls[0],['arc',70,60,9,0,Math.PI*2]);assert.equal(calls.length,5);
  calls.length=0;n.behaviors.physics.positionServo.enabled=false;drawServoTarget(ctx,n,{x:0,y:0,zoom:1});
  drawServoTarget(ctx,null,{x:0,y:0,zoom:1});assert.deepEqual(calls,[]);
});


/** Slider panel uses the same validated fields and unit boundary as code. */
test('mounted slider motor panel matches world-unit code API and display-only rail arrow',()=>{
  class JointElement extends Element {set innerHTML(value){assert.equal(value,'');this.replaceChildren();}}
  const doc=new JointElement(),host=new JointElement();doc.append(host);doc.createElement=tag=>new JointElement(tag);
  const state=createEditorState(),code=createEditorState(),errors=[];
  const a=state.addNode('rect',{x:10,y:20}),b=code.addNode('rect',{x:10,y:20});b.id=a.id;
  // Admit the inherited planar fixture at the native model door, not in the panel.
  for(const node of [a,b]) Object.assign(node.transform.position,{x:10,y:0,z:-20});
  const api=mountJointsPanel(doc,host,state,{active:()=>true,changed:()=>{},report:e=>errors.push(e),view:{x:0,y:0,zoom:1}});
  const click=text=>{const e=host.all().find(e=>e.tagName==='button'&&e.textContent===text);assert.ok(e,text);e.emit('click');};
  const input=(label,value)=>{const e=host.all().find(e=>e.attrs['aria-label']===label);assert.ok(e,label);e.value=value;e.emit('change');};
  click('Add slider joint');input('Slider motor','on');input('Motor speed units per second','-90');
  input('Motor strength units per second squared (blank 360)','180');
  code.addJoint({name:'Rail 1',kind:'SLIDER',a:{x:10,y:0,z:-20},b:{nodeId:b.id},motorEnabled:true,motorSpeed:-90,motorStrength:180});
  assert.deepEqual(state.root.joints,code.root.joints);
  const codeBlock=host.all().find(e=>e.tagName==='pre').textContent;
  close(Number(codeBlock.match(/"motorSpeed": (-?[0-9.]+)/)[1]),-90);
  close(Number(codeBlock.match(/"motorStrength": ([0-9.]+)/)[1]),180);
  const lines=[];api.draw({save(){},restore(){},beginPath(){},moveTo(){},lineTo(x,y){lines.push([x,y]);},arc(){},closePath(){},fill(){},stroke(){},setLineDash(){}});
  assert.ok(lines.length>=4,'motor slider has signed arrow plus rail and anchor line');
  const before=JSON.stringify(state.root.joints);input('Motor strength units per second squared (blank 360)','0');
  assert.equal(JSON.stringify(state.root.joints),before);assert.equal(errors.length,1);
  input('Motor strength units per second squared (blank 360)','');
  assert.equal(Object.hasOwn(state.root.joints[0],'motorStrength'),false);
  input('Slider motor','off');assert.equal(state.root.joints[0].motorEnabled,false);
});

test('mounted slider motor rules retain kind units and three-state enable flag',()=>{
  const errors=[],visual=uiFixture(undefined,errors),node=visual.activate('rect');
  const all=()=>visual.doc.querySelector('#inspector').all();
  const click=text=>{const e=all().find(n=>n.tagName==='button'&&n.textContent===text);assert.ok(e,text);e.onclick();};
  const select=(label,value)=>{const e=all().find(n=>n.tagName==='label'&&n.children[0]===label)?.children.find(n=>n.tagName==='select');assert.ok(e,label);e.value=value;e.onchange();};
  click('Add rule');select('Then','setJointMotorSpeed');select('Motor joint kind','SLIDER');
  const speed=visual.field('Motor speed (units/s)');assert.ok(speed);speed.value='-24';speed.oninput();
  assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(-24,{jointKind:'SLIDER'}));
  for(const [value,on] of [['off',false],['on',true],['unchanged',undefined]]){
    select('Motor on',value);assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(-24,{jointKind:'SLIDER',on}));
  }
  const saved=serializeScene(visual.state.root);assert.deepEqual(serializeScene(deserializeScene(saved,make)),saved);
  assert.deepEqual(errors,[]);
});

/**
 * Drive real mounted Rules listeners and compare with the public code builder.
 * Only the DOM boundary is faked; both resulting leaves fire through runRules.
 */
import { setServoTargetAction } from '../src/servo-actions.js';
test('mounted servo action target fields and three state on match code and firing',()=>{
  const errors=[],visual=uiFixture(undefined,errors),n=visual.activate('rect');
  const code=createEditorState(),b=code.addNode('rect');
  for(const [s,node] of [[visual.state,n],[code,b]])s.attachBehavior(node,{kind:'physics',gravityScale:0});
  const all=()=>visual.doc.querySelector('#inspector').all();
  const click=text=>{const e=all().find(n=>n.tagName==='button'&&n.textContent===text);assert.ok(e,text);e.onclick();};
  const select=(label,value)=>{const e=all().find(n=>n.tagName==='label'&&n.children[0]===label)?.children.find(n=>n.tagName==='select');assert.ok(e,label);e.value=value;e.onchange();};
  click('Add rule');select('Then','setServoTarget');
  for(const [axis,value] of [['X','700'],['Y','0'],['Z','-300']]){
    const e=visual.field('Servo target '+axis+' unchanged space');assert.ok(e);e.value=value;e.oninput();
  }
  assert.deepEqual(n.rules[0].then,setServoTargetAction({x:700,y:0,z:-300}));
  for(const [value,on] of [['off',false],['on',true],['unchanged',undefined]]){
    select('Servo on',value);const action=setServoTargetAction({x:700,y:0,z:-300},{on});
    assert.deepEqual(n.rules[0].then,action);
    assert.equal(code.addRule(b,{...n.rules[0],then:action}),true);
    runRules(visual.state.root,[],true);runRules(code.root,[],true);
    assert.deepEqual(n.behaviors,b.behaviors);
  }
  const before=structuredClone(n.rules[0].then),x=visual.field('Servo target X unchanged space');
  x.value='Infinity';x.oninput();assert.deepEqual(n.rules[0].then,before);
  const saved=serializeScene(visual.state.root);assert.deepEqual(serializeScene(deserializeScene(saved,make)),saved);
  assert.deepEqual(errors,[]);
});

/** Production Rules controls and code must produce the same named leaf. */
test('mounted named motor selector preserves name across all edits and matches code firing',()=>{
  const errors=[],visual=uiFixture(undefined,errors),node=visual.activate('rect');
  visual.state.addJoint({name:'Door',kind:'HINGE',a:{x:0,y:0},b:{nodeId:node.id}});
  visual.state.addJoint({name:'Other',kind:'HINGE',a:{x:0,y:0},b:{nodeId:node.id}});
  visual.api.refresh();
  const all=()=>visual.doc.querySelector('#inspector').all();
  const click=text=>{const e=all().find(n=>n.tagName==='button'&&n.textContent===text);assert.ok(e,text);e.onclick();};
  const select=(label,value)=>{const e=all().find(n=>n.tagName==='label'&&n.children[0]===label)?.children.find(n=>n.tagName==='select');assert.ok(e,label);e.value=value;e.onchange();return e;};
  click('Add rule');select('Then','setJointMotorSpeed');
  const chooser=select('Motor joint name','Door');assert.ok(chooser.children.some(n=>n.textContent==='Other'));
  const speed=visual.field('Motor speed (degrees/s)');speed.value='-45';speed.oninput();
  for(const [value,on] of [['off',false],['on',true],['unchanged',undefined]]){
    select('Motor on',value);assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(-45,{jointName:'Door',on}));
  }
  select('Motor joint kind','SLIDER');assert.equal(node.rules[0].then.jointName,'Door');
  select('Motor joint kind','HINGE');
  assert.deepEqual(node.rules[0].then,jointMotorSpeedAction(-45,{jointKind:'HINGE',jointName:'Door'}));
  const copy=deserializeScene(serializeScene(visual.state.root),make),actor=copy.children[0];
  actor.rules=[{...actor.rules[0],then:jointMotorSpeedAction(-45,{jointKind:'HINGE',jointName:'Door'})}];
  for(const actor of [node,copy.children[0]])actor.rules[0].when={kind:'worldStart'};
  for(const w of [visual.state.root,copy])runRules(w,[],true);
  close(visual.state.root.joints[0].motorSpeed,-Math.PI/4);
  assert.deepEqual(visual.state.root.joints,copy.joints);
  assert.equal(visual.state.root.joints[1].motorSpeed,undefined);
  assert.equal(all().some(n=>n.tagName==='pre'&&n.textContent.includes('"jointName":"Door"')),true);
  select('Motor joint name','');assert.equal(Object.hasOwn(node.rules[0].then,'jointName'),false);
  assert.deepEqual(errors,[]);
});
test('joint panel keeps multiple unnamed records individually selectable and rejects duplicate names',()=>{
  class JointElement extends Element {set innerHTML(value){assert.equal(value,'');this.replaceChildren();}}
  const doc=new JointElement(),host=new JointElement();doc.createElement=tag=>new JointElement(tag);
  const state=createEditorState(),node=state.addNode('rect'),errors=[];
  mountJointsPanel(doc,host,state,{active:()=>true,changed:()=>{},report:e=>errors.push(e),view:{x:0,y:0,zoom:1}});
  const click=text=>host.all().find(e=>e.tagName==='button'&&e.textContent===text).emit('click');
  const input=(label,value)=>{const e=host.all().find(e=>e.attrs['aria-label']===label);assert.ok(e,label);e.value=value;e.emit('change');};
  click('Add hinge joint');input('Joint name','');click('Add hinge joint');input('Joint name','');
  input('Selected joint','0');input('Joint name','Door');
  input('Selected joint','1');input('Joint name','Door');assert.equal(errors.length,1);
  assert.equal(state.root.joints[0].name,'Door');assert.equal(state.root.joints[1].name,'');
  input('Joint name','Other');assert.equal(state.root.joints[1].name,'Other');
});

/** Real mounted COM controls share the physics validator and part mass API. */
import { centerOfMass } from '../src/mass-properties.js';
import { massCenterReadout, drawMassCenter } from '../editor/js/editor-ui.js';
test('mounted COM switch readout and part edits match code without authoring computed data',()=>{
  const errors=[],visual=uiFixture(undefined,errors),n=visual.activate('rect');
  visual.state.attachBehavior(n,{kind:'physics',angularResponse:true});
  visual.state.setCollisionParts(n,[{x:6,y:0,w:2,h:2,mass:3}]);visual.api.refresh();
  const flag=visual.field('Center of mass');assert.ok(flag);assert.equal(flag.checked,false);
  flag.checked=true;flag.onchange();assert.equal(n.behaviors.physics.centerOfMass,true);
  assert.deepEqual(centerOfMass(n),{x:4.5,y:0,mass:4});
  assert.ok(visual.doc.querySelector('#inspector').textContent.includes(massCenterReadout(n)));
  const code=createEditorState(),b=code.addNode('rect');
  code.attachBehavior(b,{kind:'physics',angularResponse:true,centerOfMass:true});
  code.setCollisionParts(b,[{x:6,y:0,w:2,h:2,mass:3}]);
  assert.deepEqual(n.behaviors,b.behaviors);assert.deepEqual(n.collisionParts,b.collisionParts);
  const saved=JSON.stringify(serializeScene(visual.state.root));
  assert.equal(Object.hasOwn(n,'centerOfMass'),false);assert.equal(saved.includes('distributionMass'),false);
  const off=visual.field('Center of mass');off.checked=false;off.onchange();assert.equal(n.behaviors.physics.centerOfMass,false);
  assert.deepEqual(errors,[]);
});
test('COM display only crosshair composes parent affine and camera without mutations',()=>{
  const n=new Node('Marker');n.shape={kind:'rect',w:2,h:2};n.behaviors={physics:{kind:'physics',mass:1}};
  n.collisionParts=[{x:8,y:0,w:2,h:2}];const before=JSON.stringify(n),calls=[];
  const ctx={save(){},restore(){},beginPath(){},stroke(){},moveTo(...p){calls.push(['move',...p]);},lineTo(...p){calls.push(['line',...p]);}};
  drawMassCenter(ctx,n,{a:0,b:2,c:-3,d:0,e:10,f:20},{x:5,y:7,zoom:2});
  assert.deepEqual(calls,[['move',18,63],['line',32,63],['move',25,56],['line',25,70]]);
  assert.equal(JSON.stringify(n),before);
});


/** A numeric edit must refresh computed text without replacing its focused field. */
test('mounted COM readouts follow valid part and body edits immediately',()=>{
  const visual=uiFixture(),n=visual.activate('rect');
  visual.state.attachBehavior(n,{kind:'physics',angularResponse:true,centerOfMass:true});
  visual.state.setCollisionParts(n,[{x:6,y:0,w:2,h:2,mass:3}]);visual.api.refresh();
  const all=()=>visual.doc.querySelector('#inspector').all();
  const x=all().find(e=>e.attrs['aria-label']==='Part 1 X offset');
  const mass=all().find(e=>e.attrs['aria-label']==='Part 1 mass');
  for(const e of [x,mass]){assert.ok(e);e.setCustomValidity=()=>{};}
  const read=()=>assert.ok(visual.doc.querySelector('#inspector').textContent.includes(massCenterReadout(n)));
  x.value='10';x.oninput();read();assert.equal(all().find(e=>e.attrs['aria-label']==='Part 1 X offset'),x);
  mass.value='9';mass.oninput();read();assert.deepEqual(centerOfMass(n),{x:9,y:0,mass:10});
  const before=JSON.stringify(n.collisionParts);mass.value='0';mass.oninput();read();assert.equal(JSON.stringify(n.collisionParts),before);
  mass.value='';mass.oninput();read();assert.deepEqual(centerOfMass(n),{x:5,y:0,mass:2});
  const bodyMass=visual.field('Physics mass');assert.ok(bodyMass);bodyMass.value='2';bodyMass.oninput();read();
  assert.deepEqual(centerOfMass(n),{x:5,y:0,mass:4});
});

/** Mounted controls, not hand-built lookalikes, must preserve the selected frame. */
test('mounted local servo Physics and Rules controls match code and preserve space',()=>{
  const errors=[],visual=uiFixture(undefined,errors),n=visual.activate('rect');
  visual.state.attachBehavior(n,{kind:'physics'});visual.api.refresh();
  const all=()=>visual.doc.querySelector('#inspector').all();
  const select=(label,value)=>{const e=all().find(n=>n.tagName==='label'&&n.children[0]===label)?.children.find(n=>n.tagName==='select');assert.ok(e,label);e.value=value;e.onchange();};
  const click=text=>{const e=all().find(n=>n.tagName==='button'&&n.textContent===text);assert.ok(e,text);e.onclick();};
  let flag=visual.field('Position servo');flag.checked=true;flag.onchange();
  select('Servo target space','local');
  for(const [axis,value] of [['X','30'],['Y','0'],['Z','-40']]){const e=visual.field('Servo target '+axis+' local');assert.ok(e);e.value=value;e.oninput();}
  const code=createEditorState(),b=code.addNode('rect');
  code.attachBehavior(b,{kind:'physics',positionServo:{enabled:true,target:{x:30,y:0,z:-40},targetSpace:'local',speed:120,strength:360}});
  assert.deepEqual(n.behaviors,b.behaviors);
  click('Add rule');select('Then','setServoTarget');select('Servo action target space','local');
  const x=all().filter(e=>e.tagName==='label'&&e.textContent==='Servo target X local').at(-1)?.children.find(e=>e.tagName==='input');assert.ok(x);x.value='12';x.oninput();
  for(const [value,on] of [['off',false],['on',true],['unchanged',undefined]]){
    select('Servo on',value);assert.deepEqual(n.rules[0].then,setServoTargetAction({x:12,y:0,z:-300},{targetSpace:'local',on}));
  }
  select('Servo action target space','unchanged');assert.equal(Object.hasOwn(n.rules[0].then,'targetSpace'),false);
  runRules(visual.state.root,[],true);assert.equal(n.behaviors.physics.positionServo.targetSpace,'local');
  select('Servo action target space','world');assert.equal(n.rules[0].then.targetSpace,'world');
  assert.deepEqual(errors,[]);
});
test('local target crosshair composes full ancestors each draw without mutating data',()=>{
  const root=new Node('Root'),parent=new Node('Parent'),n=new Node('Child');root.addChild(parent);parent.addChild(n);
  root.transform.position.x=7;root.transform.position.z=5;root.transform.scale.x=2;
  parent.transform.position.x=10;parent.transform.position.z=-20;parent.transform.rotation.y=Math.PI/2;
  parent.transform.scale.x=2;parent.transform.scale.z=3;
  n.behaviors={physics:{kind:'physics',positionServo:{enabled:true,target:{x:3,y:0,z:-4},targetSpace:'local'}}};
  const before=JSON.stringify(serializeScene(root)),arcs=[],ctx={save(){},restore(){},beginPath(){},arc(...p){arcs.push(p);},fill(){},stroke(){},moveTo(){},lineTo(){}};
  drawServoTarget(ctx,n,{x:5,y:7,zoom:2},root);close(arcs[0][0],11);close(arcs[0][1],49);
  assert.equal(JSON.stringify(serializeScene(root)),before);
  parent.transform.position.x+=10;drawServoTarget(ctx,n,{x:5,y:7,zoom:2},root);close(arcs[1][0],51);
  const solo=new Node('Solo');solo.behaviors=n.behaviors;drawServoTarget(ctx,solo,{x:0,y:0,zoom:1});close(arcs[2][0],3);close(arcs[2][1],4);
});

for(const pitch of [0,.4,-.6]) for(const targetSpace of ['world','local']) test('servo diagnostic projects inherited native depth '+targetSpace+' '+pitch,()=>{
 const root=new Node('Root'),parent=new Node('Parent'),node=new Node('Body');root.addChild(parent);parent.addChild(node);
 Object.assign(root.transform.position,{x:12,y:7,z:-20});root.transform.scale.y=2;
 Object.assign(parent.transform.position,{x:3,y:9,z:5});parent.transform.scale.y=-3;parent.transform.rotation.y=.3;
 const target={x:4,y:11,z:-8};node.behaviors={physics:{kind:'physics',positionServo:{enabled:true,targetSpace,target}}};
 const before={root:root.transform.clone(),parent:parent.transform.clone(),node:node.transform.clone(),behaviors:structuredClone(node.behaviors)};
 let p={x:target.x,y:-target.z},depth=target.y;
 if(targetSpace==='local'){
  const m=composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],root.transform),parent.transform);
  p={x:m[0]*target.x-m[2]*target.z+m[4],y:m[1]*target.x-m[3]*target.z+m[5]};depth=m.affine[7]+m.affine[5]*target.y;
 }
 const screenY=pitch===0?p.y:Math.sin(pitch)*depth-Math.cos(pitch)*-p.y;
 const calls=[],ctx=new Proxy({arc(...a){calls.push(a);}},{get:(o,k)=>o[k]??(()=>{})});
 drawServoTarget(ctx,node,{x:5,y:7,zoom:2,pitch},root);
 assert.deepEqual(calls,[[5+p.x*2,7+screenY*2,9,0,Math.PI*2]]);
 assert.deepEqual({root:root.transform,parent:parent.transform,node:node.transform,behaviors:node.behaviors},before);
});

test('inspector batches retain sign-only native behavior edits and untouched siblings',()=>{
 const s=createEditorState(),a=s.addNode('rect'),b=s.addNode('rect'),before={kind:'drift',vx:0,vy:0,vz:0};
 s.attachBehavior(a,before);s.attachBehavior(b,{...before,vy:13});
 assert.equal(s.editInspectorGroup([a.id,b.id],'editBehavior','drift',{...before,vx:-0},before),true);
 assert.ok(Object.is(a.behaviors.drift.vx,-0));assert.ok(Object.is(b.behaviors.drift.vx,-0));assert.equal(b.behaviors.drift.vy,13);
});
test('inspector batches retain sign-only nested camera edits without copying siblings',()=>{
 const s=createEditorState(),a=s.addNode('rect'),b=s.addNode('rect');
 const before={id:'a-rule',when:{kind:'worldStart'},then:{kind:'cameraSetOffset',x:0,y:0,z:0}};
 s.addRule(a,before);s.addRule(b,{...before,id:'b-rule',then:{...before.then,x:13}});
 const next={...before,then:{...before.then,z:-0}};
 assert.equal(s.editInspectorGroup([a.id,b.id],'editRule',0,next,before),true);
 assert.ok(Object.is(a.rules[0].then.z,-0));assert.ok(Object.is(b.rules[0].then.z,-0));assert.equal(b.rules[0].then.x,13);
 assert.equal(a.rules[0].id,'a-rule');assert.equal(b.rules[0].id,'b-rule');
});

/** Joint diagnostics follow native depth without changing planar constraint data. */
import { jointPoints, jointAxis, hingeAngles } from '../src/joints.js';
for(const pitch of [0,.4,-.6]) for(const kind of ['RIGID','HINGE','SLIDER'])
 test('mounted joint overlay projects endpoints and limits '+[pitch,kind],()=>{
  class JointElement extends Element {set innerHTML(v){assert.equal(v,'');this.replaceChildren();}}
  const doc=new JointElement(),host=new JointElement();doc.createElement=t=>new JointElement(t);
  const state=createEditorState(),parent=state.addNode('rect'),node=state.addNode('rect',{},parent),errors=[];
  Object.assign(parent.transform.position,{x:13,y:17,z:-19});parent.transform.scale.y=-2;
  parent.transform.rotation.y=.3;Object.assign(node.transform.position,{x:7,y:11,z:-5});
  const definition={kind,a:{nodeId:node.id,x:3,y:4,z:-9},b:{x:81,y:23,z:-47},
   ...(kind==='RIGID'?{distance:30}:kind==='SLIDER'?{mode:'RIGID',axis:{x:1,y:0,z:-1},minTravel:-20,maxTravel:40,motorEnabled:true,motorSpeed:10}:
    {minAngle:-.2,maxAngle:.5,motorEnabled:true,motorSpeed:1})};
  state.addJoint(definition);
  const view={x:5,y:7,zoom:2,pitch},j=state.root.joints[0],points=jointPoints(state.root,j);
  const before=structuredClone(serializeScene(state.root)),calls=[];
  const api=mountJointsPanel(doc,host,state,{active:()=>true,changed(){},report:e=>errors.push(e),view});
  const ctx=new Proxy({},{get:(_,key)=>(...a)=>calls.push([key,...a])});api.draw(ctx);
  const world=composeWorldTransform(composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],state.root.transform),parent.transform),node.transform);
  const depth=world.affine[7]+world.affine[5]*4;
  const expected=(p,y)=>({x:5+p.x*2,y:7+(pitch===0?p.y:Math.sin(pitch)*y+Math.cos(pitch)*p.y)*2});
  const a=expected(points.a,depth),b=expected(points.b,23);
  assert.deepEqual(jointOverlayPoint(state.root,j.a,points.a,view),a);
  assert.deepEqual(calls.filter(c=>c[0]==='arc'&&c[3]===4),[['arc',a.x,a.y,4,0,Math.PI*2],['arc',b.x,b.y,4,0,Math.PI*2]]);
  if(kind==='HINGE'){
   const angles=hingeAngles(state.root,j),start=angles.base+j.minAngle,end=angles.base+j.maxAngle;
   assert.ok(calls.some(c=>c[0]===(pitch===0?'arc':'ellipse')&&c[1]===a.x&&c[2]===a.y&&c[3]===38));
   if(pitch!==0)assert.deepEqual(calls.find(c=>c[0]==='ellipse'),['ellipse',a.x,a.y,38,38*Math.abs(Math.cos(pitch)),0,start,end,false]);
  }
  if(kind==='SLIDER'){
   const axis=jointAxis(state.root,j);
   for(const t of [-20,40]){
    const p=expected({x:points.a.x+axis.x*t,y:points.a.y+axis.y*t},depth);
    assert.ok(calls.some(c=>(c[0]==='moveTo'||c[0]==='lineTo')&&c[1]===p.x&&c[2]===p.y));
   }
  }
  assert.deepEqual(serializeScene(state.root),before);assert.deepEqual(errors,[]);
 });

/** Group numeric property equality is exact, including signed zero. */
for (const [key,slot] of [['rotation','rotation'],['scaleX','x'],['scaleY','z']]) {
  for (const value of [0,-0]) test('group '+key+' accepts sign-only zero edit '+(Object.is(value,-0)?'negative':'positive'),()=>{
    const state=createEditorState(),parent=state.addNode('rect');parent.id='signed-parent';
    const child=state.addNode('rect',{},parent);child.id='signed-child';
    const nodes=[parent,child],before=nodes.map(node=>structuredClone(node.transform.position));
    for (const node of nodes) {
      node.transform.position.y=-0;
      if (slot==='rotation') node.transform.rotation.y=-value;
      else node.transform.scale[slot]=-value;
    }
    assert.equal(state.applyInspectorProperty(nodes.map(n=>n.id),key,value),true);
    for (const node of nodes) assert.ok(Object.is(slot==='rotation'?node.transform.rotation.y:node.transform.scale[slot],value));
    assert.equal(state.applyInspectorProperty(nodes.map(n=>n.id),key,value),false);
    for (const [i,node] of nodes.entries()) {
      assert.equal(node.transform.position.x,before[i].x);assert.equal(node.transform.position.z,before[i].z);
      assert.ok(Object.is(node.transform.position.y,-0));
    }
    const restored=deserializeScene(serializeScene(state.root),make);
    for (const node of [restored.children[0],restored.children[0].children[0]]) assert.ok(Object.is(slot==='rotation'?node.transform.rotation.y:node.transform.scale[slot],value));
  });
  test('group '+key+' reports mixed signed zeros without changing either node',()=>{
    const state=createEditorState(),a=state.addNode('rect'),b=state.addNode('rect');a.id='a';b.id='b';
    if(slot==='rotation') {a.transform.rotation.y=0;b.transform.rotation.y=-0;}
    else {a.transform.scale[slot]=0;b.transform.scale[slot]=-0;}
    assert.deepEqual(state.readInspectorProperty(['a','b'],key),{supported:true,mixed:true,value:undefined});
    assert.ok(Object.is(slot==='rotation'?a.transform.rotation.y:a.transform.scale[slot],0));
    assert.ok(Object.is(slot==='rotation'?b.transform.rotation.y:b.transform.scale[slot],-0));
  });
}

import { stringifyProjectData } from '../src/project-json.js';
/** Alignment must retain the inverse's exact sign, not canonicalize zero. */
test('group alignment stores negative zero from the actual inverse plane and preserves native depth',()=>{
  const state=createEditorState();state.setEditorSettings({snapEnabled:false});
  const a=state.addNode('rect',{x:0,y:0}),b=state.addNode('rect',{x:20,y:0});a.id='a';b.id='b';
  a.transform.position.z=0;b.transform.position.z=0;b.transform.position.y=-0;
  assert.equal(state.alignSelection('left',['a','b']),true);
  assert.equal(b.transform.position.x,0);assert.ok(Object.is(b.transform.position.z,-0));
  assert.ok(Object.is(b.transform.position.y,-0));
  const text=stringifyProjectData(serializeScene(state.root)),restored=deserializeScene(text,make);
  assert.ok(Object.is(restored.children[1].transform.position.z,-0));
  assert.ok(Object.is(restored.children[1].transform.position.y,-0));
  const history=createHistory(),before=stringifyProjectData(serializeScene(state.root));
  state.moveNode(b,{x:2,y:-3});const after=stringifyProjectData(serializeScene(state.root));history.record(before,after);
  assert.equal(history.undo(),before);assert.equal(history.redo(),after);
});
for(const axis of ['x','z']) for(const zero of [0,-0]) test('group alignment atomically rejects collapsed '+axis+' sign '+(Object.is(zero,-0)?'negative':'positive'),()=>{
  const state=createEditorState(),parent=state.addNode('rect'),child=state.addNode('rect',{x:20,y:5},parent),peer=state.addNode('rect');
  parent.id='parent';child.id='child';peer.id='peer';parent.transform.scale[axis]=zero;child.transform.position.y=-0;
  const before=stringifyProjectData(serializeScene(state.root));
  assert.equal(state.alignSelection('left',['child','peer']),false);
  assert.equal(stringifyProjectData(serializeScene(state.root)),before);
});
test('group alignment does not mistake independent collapsed depth for a collapsed authored plane',()=>{
  const state=createEditorState();state.setEditorSettings({snapEnabled:false});
  const parent=state.addNode('rect'),child=state.addNode('rect',{x:20,y:0},parent),peer=state.addNode('rect');
  parent.id='parent';child.id='child';peer.id='peer';parent.transform.scale.y=0;child.transform.position.y=7;
  assert.equal(state.alignSelection('left',['child','peer']),true);
  assert.equal(child.transform.position.x,0);assert.equal(child.transform.position.y,7);
  assert.equal(parent.transform.scale.y,0);
});
