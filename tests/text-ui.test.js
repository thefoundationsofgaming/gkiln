/**
 * Text and screen UI contracts execute in ordinary CI. Browser measurements are
 * injected as fixed widths; no font metric is allowed to change simulation.
 * Real editor APIs, project codecs, input reducers and rules are under test.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { createEditorUI } from '../editor/js/editor-ui.js';
import { serializeScene, deserializeScene, validateProject, copyRule } from '../editor/js/project.js';
import { getVariable, setVariable } from '../src/variables.js';
import { runRules } from '../src/systems/rules.js';
import { createKeyState, reduceKey, consumeTaps } from '../src/key-state.js';
import { collectTouches, collisionShapes } from '../src/systems/collision.js';
import { update } from '../src/systems/movement.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { ANCHORS, FONT_STACKS, copyText, setWorldText, copyUI, copyUIElement,
  putUI, removeUI, uiRect, wrapText, drawText, drawUI, hitUIButton, bindUIInput,
  showUI, uiVisible, copyTextAction, executeTextAction } from '../src/text-ui.js';
const make = name => new Node(name);
const makeUI=(kind='label',fields={})=>copyUIElement({id:kind,kind,...fields});
function fixture() {
  const s=createEditorState(), n=s.addNode('text');
  s.createVariable('caption','I','string');
  s.putUI(makeUI('label'));s.putUI(makeUI('button'));
  return {s,n,w:s.root};
}
const click={kind:'uiClick',id:'button'};
const input=()=>({...createKeyState(),uiClicks:['button']});
const rule=(id,then,conditions)=>({id,when:click,then,...(conditions && {conditions})});

test('text is an ordinary identified parented node and roundtrips all fields',()=>{
  const {s,n,w}=fixture(), p=s.addNode('rect');
  const fields={template:'hello\nworld',fontFamily:'serif',fontSize:23,fontWeight:'bold',color:'#123456',align:'right',wrapWidth:92,screenSizeLock:true};
  assert.equal(s.setWorldText(n,fields),true);
  p.addChild(n);w.children.splice(w.children.indexOf(n),1);
  n.transform.position.x=17;
  const project=serializeScene(w), restored=deserializeScene(project,make);
  const text=restored.children.find(e=>e.name==='Rectangle').children[0];
  assert.equal(text.kind,'text');assert.deepEqual(copyText(text.shape),fields);
  assert.equal(text.transform.position.x,17);assert.equal(text.behaviors,undefined);
  assert.deepEqual(serializeScene(restored),project);
});

test('UI codec migrates thirteen without mutation and current data roundtrips back to live nodes',()=>{
  const {w}=fixture(), project=serializeScene(w), old=structuredClone(project);
  old.schemaVersion=13;delete old.ui;const before=JSON.stringify(old);
  assert.deepEqual(validateProject(old).ui,[]);assert.equal(JSON.stringify(old),before);
  // Catalog admission shares canonical publication, not the historical envelope.
  assert.equal(validateProject(old).schemaVersion, 18);
  assert.deepEqual(serializeScene(deserializeScene(project,make)),project);
  const empty=serializeScene(new Node('Scene'));assert.deepEqual(empty.ui,[]);
  assert.deepEqual(deserializeScene(empty,make),new Node('Scene'));
});
for(const [i,anchor] of ANCHORS.entries()) test('viewport anchor '+anchor,()=>{
  const e=makeUI('label',{anchor,size:{w:100,h:40},offset:{x:7,y:-3}});
  assert.deepEqual(uiRect(e,900,640),{x:(i%3)*400+7,y:Math.floor(i/3)*300-3,w:100,h:40});
});
for(const family of Object.keys(FONT_STACKS)) test('browser font stack '+family,()=>{
  const fonts=[],ctx={save(){},restore(){},fillText(){},set font(v){fonts.push(v);}};
  drawText(ctx,{...copyText(),fontFamily:family,template:'A'},new Node());
  assert.equal(fonts[0],'normal 32px '+FONT_STACKS[family]);
});
test('manual wrapping uses only supplied widths, hard breaks and progress on long words',()=>{
  const measure=s=>[...s].length*10;
  assert.deepEqual(wrapText('',30,measure),[]);
  assert.deepEqual(wrapText('ab cd',30,measure),['ab','cd']);
  assert.deepEqual(wrapText('abcd',20,measure),['ab','cd']);
  assert.deepEqual(wrapText('a\n\nb',0,measure),['a','','b']);
  assert.deepEqual(wrapText('abc',1,measure),['a','b','c']);
  assert.deepEqual(wrapText('ab cd',0,()=>{throw Error('Must not measure unwrapped text');}),['ab cd']);
});
test('empty content paints nothing and missing fields normalize without a font load',()=>{
  let paints=0;drawText({save(){},restore(){},fillText(){paints++;}}, {},new Node());
  assert.equal(paints,0);assert.equal(copyText().fontFamily,'sans');
  assert.equal(copyUIElement({id:'x',kind:'label'}).visible,true);
  assert.throws(()=>copyText({fontFamily:'remote-font'}));
  assert.throws(()=>copyText({fontSize:0}));assert.throws(()=>copyUI(null));
});
for(const layer of ['world','ui']) test('literal variable and color actions share code/rule semantics '+layer,()=>{
  const {s,n,w}=fixture(),id=layer==='world'?n.id:'label';
  const recipient=()=>layer==='world'?n.shape:w.ui.find(e=>e.id==='label');
  const a={kind:'setText',layer,id,value:'literal'};
  assert.equal(executeTextAction(w,a),true);assert.equal(recipient().template,'literal');
  assert.equal(s.addRule(n,rule('copy',{kind:'setText',layer,id,variable:'caption'})),true);
  runRules(w,[],true,input());assert.equal(recipient().template,'I');
  setVariable(w,'caption','II');runRules(w,[],false,input());assert.equal(recipient().template,'II');
  assert.equal(executeTextAction(w,{kind:'setTextColor',layer,id,color:'#abcdef'}),true);
  assert.equal(recipient().color,'#abcdef');
  assert.equal(executeTextAction(w,{...a,id:'missing'}),false);
  assert.equal(executeTextAction(w,{...a,variable:'missing'}),false);
});
test('button events fan out once per rule and failed targets/conditions spend the event',()=>{
  const {s,n,w}=fixture();
  s.addRule(n,rule('append',{kind:'appendVariable',variable:'caption',value:'I'}));
  s.addRule(n,rule('missing',{kind:'setText',layer:'ui',id:'future',value:'late'}));
  s.addRule(n,rule('gate',{kind:'hideUI',layer:'ui',id:'label'},[{kind:'isExactly',variable:'caption',value:'never'}]));
  let keys=input();runRules(w,[],true,keys);keys=consumeTaps(keys);
  assert.equal(getVariable(w,'caption'),'II');
  s.putUI(makeUI('label',{id:'future',template:'authored'}));
  runRules(w,[],false,keys);assert.equal(w.ui.find(e=>e.id==='future').template,'authored');
  assert.equal(getVariable(w,'caption'),'II');assert.equal(uiVisible(w,w.ui[0]),true);
});
test('UI input and keys preserve each other and consume as one snapshot',()=>{
  let state=input();state=reduceKey(state,{type:'press',code:'KeyA'});
  state=reduceKey(state,{type:'release',code:'KeyA'});assert.deepEqual(state.uiClicks,['button']);
  const spent=consumeTaps(state);assert.deepEqual(spent.uiClicks,[]);assert.deepEqual(spent.taps,[]);
});
test('runtime show/hide does not serialize and Stop discards all presentation changes',()=>{
  const {w,n,s}=fixture();const before=serializeScene(w), play=deserializeScene(before,make);
  const label=play.ui[0];assert.equal(showUI(play,label.id,false),true);
  assert.equal(uiVisible(play,label),false);assert.equal(label.visible,true);
  assert.equal(serializeScene(play).ui[0].visible,true);
  executeTextAction(play,{kind:'setText',layer:'world',id:n.id,value:'runtime'});
  executeTextAction(play,{kind:'setText',layer:'ui',id:'label',value:'runtime'});
  assert.deepEqual(serializeScene(s.root),before);
  const again=deserializeScene(before,make);assert.equal(uiVisible(again,again.ui[0]),true);
  assert.deepEqual(serializeScene(again),before);
});
test('render-only text admits no body parts or physics even through direct geometry edits',()=>{
  const {s,n,w}=fixture();s.setGravity({x:0,y:100});
  assert.equal(s.attachBehavior(n,{kind:'physics',mass:1}),false);
  assert.equal(s.setCollisionParts(n,[{x:0,y:0,w:10,h:10}]),false);
  n.collisionParts=[{x:0,y:0,w:100,h:100}];
  n.behaviors={physics:{kind:'physics',mass:1,angularResponse:true,spin:1}};
  assert.deepEqual(collisionShapes(n,[1,0,0,1,0,0]),[]);
  const before=structuredClone(n.transform);update(w,1/60);collectTouches(w,1/60);
  assert.deepEqual(n.transform.position,before.position);assert.equal(n.transform.rotation.z,before.rotation.z);
});
test('all editor-settable UI fields use atomic code setters and detached serialized data',()=>{
  const {s,w}=fixture();
  for(const kind of ['label','panel','button']) {
    const e=makeUI(kind,{name:'Custom',anchor:'bottom-right',offset:{x:-3,y:7},size:{w:81,h:62},visible:false,
      template:'caption',fontFamily:'monospace',fontSize:17,fontWeight:'bold',align:'center',wrapWidth:44,screenSizeLock:true,color:'#135790',
      fill:'#123456',borderColor:'#fedcba',borderThickness:4});
    assert.deepEqual(s.putUI(e),e);const saved=serializeScene(w).ui.find(x=>x.id===kind);assert.deepEqual(saved,e);
    const old=JSON.stringify(w.ui);assert.equal(s.putUI({...e,size:{w:0,h:1}}),false);assert.equal(JSON.stringify(w.ui),old);
  }
  const detached=serializeScene(w);detached.ui[0].offset.x=99;assert.notEqual(w.ui[0].offset.x,99);
  assert.equal(removeUI(w,'panel'),true);assert.equal(removeUI(w,'missing'),false);
});
test('click hit regions use canvas coordinates and never enqueue paused or stopped',()=>{
  const {w}=fixture();w.ui.find(e=>e.id==='button').offset={x:20,y:30};
  const handlers=new Map(),canvas={width:400,height:300,getBoundingClientRect:()=>({left:10,top:10,width:200,height:150}),
    addEventListener:(k,f)=>handlers.set(k,f),removeEventListener:k=>handlers.delete(k)};
  let state=createKeyState(),active=false;
  const dispose=bindUIInput(canvas,w,()=>active,update=>{state=update(state);});
  const click=()=>{const event={clientX:25,clientY:30,pointerId:1};handlers.get('pointerdown')(event);handlers.get('pointerup')(event);};
  click();assert.equal(state.uiClicks,undefined);active=true;click();assert.deepEqual(state.uiClicks,['button']);
  active=false;click();assert.equal(state.uiClicks.length,1);dispose();assert.equal(handlers.size,0);
  showUI(w,'button',false);assert.equal(hitUIButton(w,30,40,400,300),null);
});
test('UI draws after the camera restore and text zoom lock cancels camera zoom only',()=>{
  const {w,n}=fixture(),calls=[];
  setWorldText(n,{template:'WORLD',screenSizeLock:true});w.ui[0].template='SCREEN';
  const ctx=new Proxy({}, {get:(o,k)=>k==='measureText'?s=>({width:s.length*8}):(...args)=>calls.push([k,...args]),set:()=>true});
  const renderer=createRenderer2D({width:900,height:600,getContext:()=>ctx});
  const before=serializeScene(w);renderer.draw(w,{x:40,y:50,zoom:2});
  const world=calls.findIndex(c=>c[0]==='fillText'&&c[1]==='WORLD'),screen=calls.findIndex(c=>c[0]==='fillText'&&c[1]==='SCREEN');
  assert.ok(screen>world);assert.ok(calls.some(c=>c[0]==='scale'&&c[1]===0.5&&c[2]===0.5));
  assert.deepEqual(serializeScene(w),before);
});
test('UI click and text leaves serialize inside sequences without narrowing fields',()=>{
  const {s,n,w}=fixture();const a={kind:'setText',layer:'ui',id:'label',variable:'caption'};
  const r=rule('sequence',{kind:'sequence',actions:[a,{kind:'hideUI',layer:'ui',id:'button'}]});
  assert.equal(s.addRule(n,r),true);assert.deepEqual(copyRule(r),r);
  assert.deepEqual(serializeScene(deserializeScene(serializeScene(w),make)),serializeScene(w));
});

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
  getAttribute(key) { return this.attrs[key]; }
  get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); }
  addEventListener(type, fn) { (this.events[type] ??= []).push(fn); }
  emit(type, event = {}) { let stopped=false; const e = { button: 0, pointerId: 1, detail: 0, target: this, preventDefault() {}, stopImmediatePropagation(){stopped=true;}, ...event }; for (const fn of this.events[type] ?? []) {fn(e);if(stopped)break;} }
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
function uiFixture(view = { x: 0, y: 0, zoom: 1 }, errors = [], hooks = {}) {
  const doc = new Element(), shell = new Element(); doc.append(shell);
  doc.createElement = tag => new Element(tag);
  for (const id of ['viewport', 'tree', 'inspector', 'palette', 'tool-status', 'help', 'asset-list', 'dock-ui', 'tab-ui']) { const e = new Element(); e.id = id; shell.append(e); }
  const toolbar = new Element(); toolbar.className = 'toolbar'; shell.append(toolbar);
  for (const tool of ['select', 'move', 'rotate', 'scale']) { const button = new Element('button'); button.dataset.tool = tool; toolbar.append(button); }
  const canvas = doc.querySelector('#viewport'); canvas.width = 806; canvas.height = 606;
  const state = createEditorState();
  // Older grid and group tests isolate the square quantizer from new magnets.
  state.setEditorSettings({ nodeSnapThreshold: 0 });
  const api = createEditorUI(doc, state, { view, error: message => errors.push(message), ...hooks });
  const palette = doc.querySelector('#palette');
  const choose = tool => doc.emit('click', { target: toolbar.all().find(n => n.dataset.tool === tool) });
  const pointer = (target, type, x, y) => target.emit(type, { clientX: x, clientY: y });
  const drop = (kind, x, y) => { const button = new Element('button'); button.dataset.shape = kind;
    palette.emit('pointerdown', { target: button }); pointer(doc, 'pointerup', x, y); return state.selection; };
  const activate = kind => { const button = new Element('button'); button.dataset.shape = kind; palette.emit('click', { target: button, detail: 0 }); return state.selection; };
  const field = label => doc.querySelector('#inspector').all().find(n => n.tagName === 'label' && n.textContent === label)?.children.find(n => n.tagName === 'input');
  return { state, doc, canvas, api, choose, pointer, drop, activate, field };
}


/** Mounted controls, not lookalike setters, prove inspector/code parity. */
test('mounted UI dock creates all primitives and full inspector fields use code parity',()=>{
  const {state,doc,api}=uiFixture();
  const click=label=>{const b=doc.all().find(e=>e.tagName==='button'&&e.textContent===label);assert.ok(b,label);b.onclick();};
  const edit=(label,value)=>{const input=doc.querySelector('#inspector').all().find(e=>e.attrs?.['aria-label']===label);assert.ok(input,label);input.value=String(value);input.onchange();};
  click('Add UI label');
  const id=state.root.ui[0].id;
  for(const [label,value] of [['UI name','Counter'],['Anchor','bottom-right'],['Offset x',-20],['Offset y',9],['UI size w',220],['UI size h',70],['Authored visibility','false'],['Content','Score: {score}'],['Font family','serif'],['Font weight','bold'],['Font size',19],['Text color','#123456'],['Text alignment','center'],['Wrap width (0 means no wrap)',100],['Screen size lock','true']]) edit(label,value);
  assert.deepEqual(state.root.ui[0],makeUI('label',{id,name:'Counter',anchor:'bottom-right',offset:{x:-20,y:9},size:{w:220,h:70},visible:false,template:'Score: {score}',fontFamily:'serif',fontWeight:'bold',fontSize:19,color:'#123456',align:'center',wrapWidth:100,screenSizeLock:true}));
  click('Add UI panel');edit('Fill','#654321');edit('Border color (blank means none)','#abcdef');edit('Border thickness',3);
  assert.equal(state.root.ui[1].borderThickness,3);
  click('Add UI button');assert.equal(state.root.ui[2].kind,'button');
  const world=state.addNode('text');state.selectNode(world);api.refresh();
  edit('Content','World sign');edit('Font family','monospace');edit('Wrap width (0 means no wrap)',60);
  assert.equal(world.shape.template,'World sign');assert.equal(world.shape.fontFamily,'monospace');assert.equal(world.shape.wrapWidth,60);
});
test('mounted UI drag changes only anchored screen offsets and shares gesture boundaries',()=>{
  let begins=0,ends=0;const {state,doc,canvas,api,pointer}=uiFixture(undefined,[],{beginGesture(){begins++;},endGesture(){ends++;}});
  state.putUI(makeUI('panel',{offset:{x:20,y:30}}));api.refresh();
  doc.querySelector('#tab-ui').setAttribute('aria-selected','true');
  pointer(canvas,'pointerdown',30,40);pointer(doc,'pointermove',55,80);pointer(doc,'pointerup',55,80);
  assert.deepEqual(state.root.ui[0].offset,{x:45,y:70});assert.equal(begins,1);assert.equal(ends,1);assert.equal(state.root.children.length,0);
});

test('mounted text source selector authors a string variable action and UI click trigger',()=>{
  const {state,doc,api}=uiFixture();const n=state.addNode('text');state.selectNode(n);
  state.createVariable('caption','ready','string');state.putUI(makeUI('label'));state.putUI(makeUI('button'));
  state.addRule(n,{when:{kind:'worldStart'},then:{kind:'setText',layer:'ui',id:'label',value:''}});api.refresh();
  const edit=(label,value)=>{const e=doc.all().find(e=>e.tagName==='label'&&e.children[0]===label)?.children.find(e=>typeof e==='object'&&['input','select'].includes(e.tagName));assert.ok(e,label);e.value=value;e.onchange();};
  edit('Text source','variable');assert.equal(n.rules[0].then.variable,'caption');
  edit('String variable','caption');edit('When','uiClick');
  assert.deepEqual(n.rules[0].when,{kind:'uiClick',id:'button'});
  runRules(state.root,[],true,input());assert.equal(state.root.ui[0].template,'ready');
});

test('optional player diagnostics cannot paint over screen UI',()=>{
  const {w}=fixture(),calls=[];w.ui[0].template='final UI';
  const ctx=new Proxy({}, {get:(o,k)=>k==='measureText'?s=>({width:s.length*8}):(...args)=>calls.push([k,...args]),set:()=>true});
  const renderer=createRenderer2D({width:900,height:600,getContext:()=>ctx});
  renderer.drawPlay(w,ctx=>ctx.fillText('diagnostic',0,0));
  const text=calls.filter(c=>c[0]==='fillText').map(c=>c[1]);assert.ok(text.indexOf('final UI')>text.indexOf('diagnostic'));
});

/** Canvas mount replacement retires listeners and contacts, not authored data. */
for(const sameRoot of [false,true])test('UI canvas mount owner survives late cleanup '+sameRoot,()=>{
  const {w}=fixture(),other=sameRoot?w:fixture().w;
  const handlers=new Map(),canvas={width:400,height:300,getBoundingClientRect:()=>({left:0,top:0,width:400,height:300}),
    addEventListener(k,f){if(!handlers.has(k))handlers.set(k,new Set());handlers.get(k).add(f);},
    removeEventListener(k,f){handlers.get(k)?.delete(f);}};
  const emit=(kind,id=1)=>{for(const fn of [...(handlers.get(kind)??[])])fn({pointerId:id,clientX:30,clientY:30});};
  const before=serializeScene(w),seen=[];
  const mount=(root,label)=>bindUIInput(canvas,root,()=>true,update=>seen.push([label,update(createKeyState()).uiClicks]));
  const old=mount(w,'old');emit('pointerdown');
  const current=mount(other,'current');old();emit('pointerup');assert.deepEqual(seen,[]);
  emit('pointerdown');emit('pointerup');assert.deepEqual(seen,[['current',['button']]]);
  old();const latest=mount(w,'latest');current();emit('pointerdown');emit('pointerup');
  assert.deepEqual(seen,[['current',['button']],['latest',['button']]]);
  latest();latest();emit('pointerdown');emit('pointerup');assert.equal(seen.length,2);
  for(const set of handlers.values())assert.equal(set.size,0);
  assert.deepEqual(serializeScene(w),before);
});

/** Separate canvases remain independent even when they share one graph. */
test('UI binding replacement is canvas-local',()=>{
  const {w}=fixture(),seen=[];
  const makeCanvas=()=>{const listeners=new Map();return {width:400,height:300,getBoundingClientRect:()=>({left:0,top:0,width:400,height:300}),addEventListener(k,f){if(!listeners.has(k))listeners.set(k,new Set());listeners.get(k).add(f);},removeEventListener(k,f){listeners.get(k)?.delete(f);},emit(k){for(const f of [...listeners.get(k)])f({pointerId:7,clientX:30,clientY:30});}};};
  const a=makeCanvas(),b=makeCanvas(),bind=(c,label)=>bindUIInput(c,w,()=>true,()=>seen.push(label));
  const old=bind(a,'old'),second=bind(b,'second');a.emit('pointerdown');b.emit('pointerdown');
  const next=bind(a,'next');old();a.emit('pointerup');b.emit('pointerup');assert.deepEqual(seen,['second']);
  a.emit('pointerdown');a.emit('pointerup');assert.deepEqual(seen,['second','next']);next();second();
});
