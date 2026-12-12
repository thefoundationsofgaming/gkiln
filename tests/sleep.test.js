/**
 * Rest contracts run in ordinary deterministic headless CI. These exercise the
 * actual movement/collision/rules order, not a second sleep implementation.
 * Broken assumption: authored motion fixtures now use canonical XZ and Y rotation.
 * Raster shapes, screen pointer samples, rest times and island expectations stay intact.
 * Work counters measure movement visits; collision and rule work remains real.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node, reparentNode } from '../src/node.js';
import { update, copyBehavior, startMove } from '../src/systems/movement.js';
import { collectTouches, resetOverlaps } from '../src/systems/collision.js';
import { runRules } from '../src/systems/rules.js';
import { addJoint } from '../src/joints.js';
import { setNodeServoTarget, setServoTargetAction } from '../src/servo-actions.js';
import { SLEEP_DEFAULTS, copySleep, readSleepState, readSleepWork, wakeBody } from '../src/sleep.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { createEditorUI } from '../editor/js/editor-ui.js';
import { serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';
const asleep=n=>readSleepState(n).asleep;
const step=(w,dt=1/60)=>{update(w,dt);return collectTouches(w,dt);};
function body(name='Crate',sleep=true){
  const n=new Node(name);n.id=name;n.shape={kind:'rect',w:10,h:10,color:'#ffffff'};
  n.behaviors={physics:copyBehavior({kind:'physics',sleep}),drift:{kind:'drift',vx:0,vy:0,vz:0}};
  return n;
}
function fixture(sleep=true){
  const w=new Node('World'),n=body('Crate',sleep),floor=new Node('Ground');
  floor.shape={kind:'rect',w:10000,h:10,color:'#ffffff'};floor.transform.position.z=-10;
  w.addChild(n);w.addChild(floor);w.gravity={x:0,y:0,z:-90};return {w,n,floor};
}
function settle(w,schedule=[1/60],count=120){for(let i=0;i<count;i++)step(w,schedule[i%schedule.length]);}
const motion=n=>[n.transform.position.x,n.transform.position.y,n.transform.position.z,n.transform.rotation.y,n.behaviors.drift?.vx,n.behaviors.drift?.vy,n.behaviors.drift?.vz,n.behaviors.physics?.spin];
for(const schedule of [[1/60],[.013,.027,.009,.031]])test('sleep accumulates simulation time and holds exactly '+schedule,()=>{
  const {w,n}=fixture();let t=0,i=0;
  while(t<.5-1e-12){const dt=Math.min(schedule[i++%schedule.length],.5-t);step(w,dt);t+=dt;
    assert.equal(asleep(n),t>=.5-1e-12);}
  const p=motion(n);for(let k=0;k<300;k++){step(w,schedule[k%schedule.length]);assert.deepEqual(motion(n),p);assert.equal(asleep(n),true);}
  assert.deepEqual(SLEEP_DEFAULTS,{enabled:true,linearThreshold:.01,angularThreshold:.001,seconds:.5});
});
test('a hundred settled crates stop integrating, not colliding',()=>{
  const {w,n}=fixture();for(let i=1;i<100;i++){const b=body('Crate'+i);b.transform.position.x=i*20;w.addChild(b);}
  step(w);assert.deepEqual(readSleepWork(w),{integrated:102,skipped:0});settle(w);step(w);
  assert.deepEqual(readSleepWork(w),{integrated:2,skipped:100});assert.equal(asleep(n),true);
});
for(const schedule of [[1/60],[.013,.027]])test('absent and false are bit-identical old project motion '+schedule,()=>{
  const a=fixture(false),b=fixture(false);delete a.n.behaviors.physics.sleep;
  a.n.behaviors.drift.vx=b.n.behaviors.drift.vx=4;
  for(let i=0;i<150;i++){step(a.w,schedule[i%schedule.length]);step(b.w,schedule[i%schedule.length]);assert.deepEqual(motion(a.n),motion(b.n));}
  assert.equal(asleep(a.n),false);assert.equal(asleep(b.n),false);
  const old=serializeScene(a.w);assert.equal(JSON.stringify(old).includes('sleep'),false);
  assert.deepEqual(serializeScene(deserializeScene(old,name=>new Node(name))),old);
});
test('speed thresholds and sustained quiet reset on resumed motion',()=>{
  const {w,n}=fixture();delete w.gravity;n.behaviors.drift.vx=.02;settle(w);assert.equal(asleep(n),false);
  n.behaviors.drift.vx=0;step(w,.25);assert.equal(asleep(n),false);
  n.behaviors.physics.spin=.002;settle(w);assert.equal(asleep(n),false);
  n.behaviors.physics.spin=0;step(w,.25);assert.equal(asleep(n),false);step(w,.25);assert.equal(asleep(n),true);
});
test('fresh moving contact wakes before correction and preserves impact events',()=>{
  const {w,n}=fixture();settle(w);assert.equal(asleep(n),true);
  // Keep the striker off the ground: the retained time-zero ground sweep
  // discards residual tangential travel independently of sleep.
  const mover=body('Mover',false);mover.transform.position.x=-20;mover.transform.position.z=1;mover.behaviors.physics.gravityScale=0;mover.behaviors.drift.vx=123;w.addChild(mover);
  // Nonintegral travel crosses the face, proving correction sharing as well
  // as exact-touch wake, without assuming legacy momentum exchange.
  let hit=false;
  for(let i=0;i<15;i++){const pairs=step(w);if(pairs.collisionEdges.begins.some(p=>p.includes(n)&&p.includes(mover))){
    assert.equal(asleep(n),false);hit=true;break;}}
  assert.equal(hit,true);assert.ok(n.transform.position.x>0,'sleeping crate must receive its correction share');
  mover.transform.position.x=-100;mover.behaviors.drift.vx=0;settle(w);assert.equal(asleep(n),true);
});
test('sleeping obstacle stops a moving nonphysics Drift too',()=>{
  const {w,n}=fixture();settle(w);const mover=new Node('Kinematic');mover.shape={kind:'rect',w:10,h:10,color:'#ffffff'};
  mover.transform.position.x=-11;mover.behaviors={drift:{kind:'drift',vx:20,vy:0}};w.addChild(mover);
  step(w,.1);assert.equal(asleep(n),false);assert.ok(n.transform.position.x>0);
});
test('sleep leaves overlap color rules and timers running',()=>{
  const {w,n}=fixture();settle(w);n.rules=[{id:'color',when:{kind:'touch',target:'anything'},then:{kind:'changeColor',color:'#123456'}}];
  runRules(w,step(w),false,undefined,1/60);assert.equal(n.shape.color,'#123456');assert.equal(asleep(n),true);
  n.rules=[{id:'timer',when:{kind:'every',seconds:.1},then:{kind:'changeColor',color:'#abcdef'}}];
  for(let i=0;i<12;i++)runRules(w,step(w),false,undefined,1/60);
  assert.equal(n.shape.color,'#abcdef');assert.equal(asleep(n),true);
});
for(const action of [{kind:'push',vx:5,vy:0},{kind:'moveTo',x:20,z:0,seconds:0,easing:'linear'},{kind:'stop'},{kind:'reverse'}])test('rule motion write wakes immediately '+action.kind,()=>{
  const {w,n}=fixture();settle(w);n.rules=[{id:'motion',when:{kind:'worldStart'},then:action}];
  runRules(w,[],true);assert.equal(asleep(n),false);
  if(action.kind==='push'){assert.equal(n.behaviors.drift.vx,5);update(w,1/60);assert.ok(n.transform.position.x>0);collectTouches(w,1/60);}
  if(action.kind==='moveTo')assert.equal(n.transform.position.x,20);
});
test('lossless manual wake retains every motion field and re-sleeps',()=>{
  const {w,n}=fixture();settle(w);n.behaviors.drift.vx=6;n.behaviors.physics.spin=.3;
  const before=motion(n);wakeBody(n,'test');assert.deepEqual(motion(n),before);assert.equal(asleep(n),false);
  n.behaviors.drift.vx=0;n.behaviors.physics.spin=0;settle(w);assert.equal(asleep(n),true);
});
test('servo steering and glides prevent sleep until released and settled',()=>{
  const {w,n}=fixture();settle(w);setNodeServoTarget(n,setServoTargetAction({x:40,y:0,z:0},{on:true}));
  assert.equal(asleep(n),false);settle(w);assert.equal(asleep(n),false);
  setNodeServoTarget(n,setServoTargetAction({x:40,y:0,z:0},{on:false}));n.behaviors.drift.vx=0;settle(w);assert.equal(asleep(n),true);
  assert.equal(startMove(n,{kind:'moveBy',dx:1,dz:0,seconds:1,easing:'linear'}),true);assert.equal(asleep(n),false);
  step(w,.25);assert.equal(asleep(n),false);settle(w);assert.equal(asleep(n),true);
});
test('active behaviors keep bodies awake',()=>{
  const {w,n}=fixture();n.behaviors.wander={kind:'wander',speed:1,turn:0};settle(w);assert.equal(asleep(n),false);
});
test('sleeping child rides moving parent without waking or sleeping it',()=>{
  const w=new Node('World'),p=new Node('Parent'),n=body();w.addChild(p);p.addChild(n);settle(w);assert.equal(asleep(n),true);
  p.behaviors={drift:{kind:'drift',vx:10,vy:0}};const local={...n.transform.position};settle(w);
  assert.deepEqual(n.transform.position,local);assert.equal(asleep(n),true);assert.ok(p.transform.position.x>10);
});
test('sleeping parent does not suspend awake child integration',()=>{
  const w=new Node('World'),p=body('Parent'),n=new Node('Child');delete p.shape;w.addChild(p);p.addChild(n);settle(w);
  n.behaviors={drift:{kind:'drift',vx:10,vy:0}};step(w,.1);assert.equal(asleep(p),true);assert.equal(n.transform.position.x,1);
});
test('parenting changes wake immediately',()=>{
  const {w,n}=fixture();w.id='world';const p=new Node('Parent');p.id='parent';w.addChild(p);settle(w);
  assert.equal(reparentNode(w,n.id,p.id).changed,true);assert.equal(asleep(n),false);
});
for(const kind of ['HINGE','SLIDER'])test('awake connected motor wakes sleeper before force integration '+kind,()=>{
  const {w,n}=fixture();n.behaviors.physics.angularResponse=true;settle(w);
  const a=body('Axle',false);a.behaviors.physics.sensor=true;a.behaviors.physics.gravityScale=0;a.behaviors.physics.angularResponse=true;w.addChild(a);
  addJoint(w,{name:'Drive',kind,a:{nodeId:a.id},b:{nodeId:n.id},...(kind==='SLIDER'?{axis:{x:1,y:0,z:0}}:{}),motorEnabled:true,motorSpeed:10});
  step(w);assert.equal(asleep(n),false);
  assert.ok(kind==='HINGE'?Math.abs(n.behaviors.physics.spin)>0:Math.abs(n.behaviors.drift.vx)>0);
});
test('codec capture and newborns contain policy but never runtime state',()=>{
  const s=createEditorState(),n=s.addNode('rect');s.attachBehavior(n,{kind:'physics',sleep:true});settle(s.root);assert.equal(asleep(n),true);
  const action=s.makeSpawnAction(n),saved=serializeScene(s.root),copy=deserializeScene(saved,name=>new Node(name));
  assert.equal(asleep(copy.children[0]),false);settle(copy);assert.equal(asleep(copy.children[0]),true);
  const owner=new Node('Owner'),w=new Node('World');w.addChild(owner);owner.rules=[{id:'birth',when:{kind:'worldStart'},then:action}];
  runRules(w,[],true);const born=w.children[1];assert.equal(asleep(born),false);settle(w);assert.equal(asleep(born),true);
  for(const data of [saved,action])for(const key of ['restSeconds','asleep','woken','signature'])assert.equal(JSON.stringify(data).includes('"'+key+'"'),false);
});
for(const schedule of [[1/60],[.013,.027,.009]])test('replay and paused continuation have identical sleep schedules '+schedule,()=>{
  const a=fixture(),b=fixture();const run=(from,to)=>{for(let i=from;i<to;i++){const dt=schedule[i%schedule.length];step(a.w,dt);step(b.w,dt);
    assert.deepEqual(motion(a.n),motion(b.n));assert.deepEqual(readSleepState(a.n),readSleepState(b.n));}};
  run(0,17);const held=readSleepState(b.n);assert.deepEqual(readSleepState(b.n),held);run(17,150);
  const resumed=deserializeScene(serializeScene(a.w),name=>new Node(name));assert.equal(asleep(resumed.children[0]),false);
  settle(resumed);assert.equal(asleep(resumed.children[0]),true);assert.deepEqual(motion(resumed.children[0]),motion(a.n));
});
for(const key of ['linearThreshold','angularThreshold','seconds'])for(const value of [0,-1,NaN,Infinity,'1',null])test('invalid rest policy rejects '+key+' '+value,()=>{
  const sleep={...SLEEP_DEFAULTS,[key]:value};assert.equal(copySleep(sleep),null);assert.equal(copyBehavior({kind:'physics',sleep}),null);
  const s=createEditorState(),n=s.addNode('rect'),before=serializeScene(s.root);
  assert.equal(s.attachBehavior(n,{kind:'physics',sleep}),false);assert.deepEqual(serializeScene(s.root),before);
  const bad=structuredClone(before);bad.world.children[0].behaviors=[{kind:'physics',sleep}];assert.throws(()=>validateProject(bad));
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



test('production Physics panel and code share sleep settings and rejection',()=>{
  const f=uiFixture(),n=f.activate('rect');f.state.attachBehavior(n,{kind:'physics'});f.api.refresh();
  let toggle=f.doc.querySelector('#inspector').all().find(e=>e.attrs?.['aria-label']==='Sleep enabled');
  assert.ok(toggle);toggle.checked=true;toggle.onchange();assert.deepEqual(n.behaviors.physics.sleep,SLEEP_DEFAULTS);
  const linear=f.field('Sleep linear threshold');assert.ok(linear);linear.value='0.03';linear.oninput();
  assert.equal(n.behaviors.physics.sleep.linearThreshold,.03);
  const invalid=f.field('Sleep rest seconds');invalid.value='0';invalid.oninput();assert.equal(n.behaviors.physics.sleep.seconds,.5);
  const other=f.state.addNode('rect');f.state.attachBehavior(other,{kind:'physics',sleep:{...SLEEP_DEFAULTS,linearThreshold:.03}});
  assert.deepEqual(n.behaviors.physics,other.behaviors.physics);
});

/** Contacts remain live even when one participant has no integration work. */
for(const kind of ['remove','edit','glide'])test('persistent support wakes on '+kind,()=>{
  const {w,n,floor}=fixture();settle(w);assert.equal(asleep(n),true);
  if(kind==='remove')w.children.splice(w.children.indexOf(floor),1);
  if(kind==='edit')floor.transform.position.z-=20;
  if(kind==='glide')startMove(floor,{kind:'moveBy',dx:1,dz:0,seconds:1,easing:'linear'});
  step(w);assert.equal(asleep(n),false);
  if(kind!=='glide')assert.ok(n.transform.position.z<0);
});
test('fresh play on reused nodes discards earned rest',()=>{
  const {w,n}=fixture();settle(w);assert.equal(asleep(n),true);resetOverlaps(w);assert.equal(asleep(n),false);
  step(w,.25);assert.equal(asleep(n),false);step(w,.25);assert.equal(asleep(n),true);
});
for(const write of ['velocity','position','spin','physics'])test('direct code '+write+' write wakes next movement without clearing it',()=>{
  const {w,n}=fixture();settle(w);
  if(write==='velocity')n.behaviors.drift.vx=7;
  if(write==='position')n.transform.position.x=20;
  if(write==='spin'){n.behaviors.physics.angularResponse=true;n.behaviors.physics.spin=.2;}
  if(write==='physics')n.behaviors.physics.mass=3;
  update(w,1/60);assert.equal(asleep(n),false);
  if(write==='velocity')assert.equal(n.behaviors.drift.vx,7);
  if(write==='position')assert.equal(n.transform.position.x,20);
  if(write==='spin')assert.equal(n.behaviors.physics.spin,.2);
});
test('spawned overlap begins awake and wakes sleeping recipient before response',()=>{
  const {w,n}=fixture();settle(w);const s=createEditorState(),source=s.addNode('rect');source.shape.w=source.shape.h=10;
  s.attachBehavior(source,{kind:'physics',sleep:true});const action=s.makeSpawnAction(source);action.x=-8;action.y=0;
  const owner=new Node('Owner');w.addChild(owner);owner.rules=[{id:'birth',when:{kind:'worldStart'},then:action}];
  runRules(w,[],true);const born=w.children.at(-1);assert.equal(asleep(born),false);
  step(w);assert.equal(asleep(n),false);assert.ok(n.transform.position.x>0);
});
for(const traction of [false,true])test('rolling or traction mover contact wakes before friction response '+traction,()=>{
  const {w,n}=fixture();n.behaviors.physics.angularResponse=true;n.behaviors.physics.traction=true;n.behaviors.physics.friction=1;settle(w);
  const mover=body('Roller',false);mover.transform.position.x=-11;mover.transform.position.z=1;
  Object.assign(mover.behaviors.physics,{gravityScale:0,angularResponse:true,traction,rollingResistance:12,spin:1,friction:1});
  mover.behaviors.drift.vx=20;w.addChild(mover);step(w,.1);assert.equal(asleep(n),false);
  assert.ok(n.transform.position.x>0);assert.ok(Number.isFinite(n.behaviors.physics.spin ?? 0));
});
for(const value of [null,0,1,'true',[],{enabled:1},{enabled:null}])test('sleep rejects malformed enablement '+JSON.stringify(value),()=>{
  assert.equal(copyBehavior({kind:'physics',sleep:value}),null);
});

/**
 * Island acceptance exercises the production movement, solver and rule passes.
 * No mocked graph or alternate timer can satisfy these assertions. Fixtures
 * avoid gravity unless testing contact, isolating grouping from impact policy.
 */
function islandPair(sleepB=true,contact=false) {
  const w=new Node('World'),a=body('Island A'),b=body('Island B',sleepB);
  b.transform.position.x=contact?10:20;w.addChild(a);w.addChild(b);
  if(!contact)addJoint(w,{name:'Island link',kind:'RIGID',a:{nodeId:a.id},b:{nodeId:b.id},distance:20});
  return {w,a,b};
}
const flags=({a,b})=>[asleep(a),asleep(b)];
for(const schedule of [[1/60],[.013,.027,.009,.031]]) {
  test('island restless joint peer vetoes both then settled pair sleeps '+schedule,()=>{
    const f=islandPair();f.b.behaviors.physics.angularResponse=true;f.b.behaviors.physics.spin=.1;
    settle(f.w,schedule);assert.deepEqual(flags(f),[false,false]);
    f.b.behaviors.physics.spin=0;settle(f.w,schedule);assert.deepEqual(flags(f),[true,true]);
  });
  test('island contact pair sleeps and impact wakes both '+schedule,()=>{
    const f=islandPair(true,true);settle(f.w,schedule);assert.deepEqual(flags(f),[true,true]);
    const striker=body('Striker',false);striker.transform.position.x=-11;
    striker.behaviors.drift.vx=20;f.w.addChild(striker);
    const pairs=step(f.w,.1);assert.deepEqual(flags(f),[false,false]);
    assert.ok(pairs.collisionEdges.begins.some(p=>p.includes(striker)&&p.includes(f.a)));
  });
}
test('island explicit wake is immediate lossless and can re-sleep',()=>{
  const f=islandPair();settle(f.w);assert.deepEqual(flags(f),[true,true]);
  const before=[motion(f.a),motion(f.b)];wakeBody(f.b,'island acceptance');
  assert.deepEqual(flags(f),[false,false]);assert.deepEqual([motion(f.a),motion(f.b)],before);
  settle(f.w);assert.deepEqual(flags(f),[true,true]);
});
for(const contact of [false,true])test('island non-enabled member vetoes all '+contact,()=>{
  const f=islandPair(false,contact);settle(f.w);assert.deepEqual(flags(f),[false,false]);
  f.b.behaviors.physics=copyBehavior({kind:'physics',sleep:true});settle(f.w);
  assert.deepEqual(flags(f),[true,true]);
});
for(const kind of ['HINGE','SLIDER'])test('island motor vetoes whole group '+kind,()=>{
  const f=islandPair();f.w.joints=[];
  f.a.behaviors.physics.angularResponse=true;f.b.behaviors.physics.angularResponse=true;
  addJoint(f.w,{name:'Motor',kind,a:{nodeId:f.a.id,x:10},b:{nodeId:f.b.id,x:-10},
    ...(kind==='SLIDER'?{axis:{x:1,y:0,z:0}}:{}),motorEnabled:true,motorSpeed:0});
  settle(f.w);assert.deepEqual(flags(f),[false,false]);
});
test('island overlap rules and timers do not wake settled members',()=>{
  const f=islandPair(true,true);settle(f.w);assert.deepEqual(flags(f),[true,true]);
  f.a.rules=[{id:'island-color',when:{kind:'touch',target:'anything'},then:{kind:'changeColor',color:'#abcdef'}}];
  const pairs=step(f.w);assert.ok(pairs.some(p=>p.includes(f.a)&&p.includes(f.b)));
  runRules(f.w,pairs,false,undefined,1/60);assert.equal(f.a.shape.color,'#abcdef');
  assert.deepEqual(flags(f),[true,true]);
  f.a.rules=[{id:'island-timer',when:{kind:'every',seconds:.1},then:{kind:'changeColor',color:'#123456'}}];
  for(let i=0;i<12;i++)runRules(f.w,step(f.w),false,undefined,1/60);
  assert.equal(f.a.shape.color,'#123456');assert.deepEqual(flags(f),[true,true]);
});
test('island joining a younger member retains each personal window',()=>{
  const f=islandPair();f.w.joints=[];step(f.w,.3);
  wakeBody(f.b,'younger member');step(f.w,.1);
  addJoint(f.w,{kind:'RIGID',a:{nodeId:f.a.id},b:{nodeId:f.b.id},distance:20});
  step(f.w,.1);assert.deepEqual(flags(f),[false,false]);
  assert.ok(readSleepState(f.a).restSeconds>=.5-1e-12);
  assert.ok(readSleepState(f.b).restSeconds<.3);
  step(f.w,.3);assert.deepEqual(flags(f),[true,true]);
});
test('island topology split and rejoin can sleep again without stale membership',()=>{
  const f=islandPair();settle(f.w);const link=f.w.joints[0];f.w.joints=[];
  wakeBody(f.a,'split');assert.deepEqual(flags(f),[false,true]);
  f.w.joints=[link];wakeBody(f.a,'rejoin');assert.deepEqual(flags(f),[false,false]);
  settle(f.w);assert.deepEqual(flags(f),[true,true]);
});
test('island static ground never bridges unrelated dynamic bodies',()=>{
  const {w,n}=fixture();const b=body('Other',false);b.transform.position.x=20;w.addChild(b);
  settle(w);assert.equal(asleep(n),true);assert.equal(asleep(b),false);
});
test('island serialization contains policy but no grouping or earned rest',()=>{
  const f=islandPair();const before=serializeScene(f.w);settle(f.w);assert.deepEqual(flags(f),[true,true]);
  const saved=serializeScene(f.w);assert.deepEqual(saved,before);
  for(const key of ['restSeconds','asleep','island','resting'])assert.equal(JSON.stringify(saved).includes('"'+key+'"'),false);
  const loaded=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(loaded),saved);assert.equal(loaded.children.some(asleep),false);
  settle(loaded);assert.equal(loaded.children.every(asleep),true);
});
for(const schedule of [[1/60],[.013,.027,.009,.031]])test('island deterministic sleep wake replay '+schedule,()=>{
  function run(){const f=islandPair(true,true),history=[];
    for(let i=0;i<180;i++){if(i===90)wakeBody(f.a,'replay');step(f.w,schedule[i%schedule.length]);
      history.push([flags(f),motion(f.a),motion(f.b),readSleepState(f.a),readSleepState(f.b)]);}
    return history;}
  assert.deepEqual(run(),run());
});

/** Graph boundaries use admitted solid support, never event-only overlap. */
for(const part of [false,true])test('island sensor-only contact never bridges '+part,()=>{
  const f=islandPair(false,true);
  if(part)f.b.collisionParts=[{x:0,y:0,w:10,h:10,sensor:true}];
  else f.b.behaviors.physics.sensor=true;
  settle(f.w);assert.equal(asleep(f.a),true);assert.equal(asleep(f.b),false);
  assert.ok(step(f.w).some(p=>p.includes(f.a)&&p.includes(f.b)));
  wakeBody(f.b,'sensor event');assert.equal(asleep(f.a),true);
});
test('island transient bouncing contact can separate then qualify as support',()=>{
  const f=islandPair(false,true);f.b.transform.position.x=30;
  f.b.behaviors.physics.bounce=1;f.b.behaviors.drift.vx=-200;
  step(f.w,.2);settle(f.w);assert.equal(asleep(f.a),true);
  assert.ok(f.b.transform.position.x>20);
  // The impact correction moved A. Rebuild contact relative to its real pose,
  // not the fixture origin, and prove that the intended support actually exists.
  f.b.transform.position.x=f.a.transform.position.x+10;f.b.behaviors.drift.vx=0;
  settle(f.w);assert.ok(step(f.w).some(p=>p.includes(f.a)&&p.includes(f.b)));
  assert.equal(asleep(f.a),false,'persistent disabled support vetoes the rebuilt island');
});
test('island transitive chain sleeps and wakes across both joint edges',()=>{
  const f=islandPair(),c=body('Island C');c.transform.position.x=40;f.w.addChild(c);
  addJoint(f.w,{kind:'RIGID',a:{nodeId:f.b.id},b:{nodeId:c.id},distance:20});
  c.behaviors.physics.angularResponse=true;c.behaviors.physics.spin=.1;
  settle(f.w);assert.deepEqual([asleep(f.a),asleep(f.b),asleep(c)],[false,false,false]);
  c.behaviors.physics.spin=0;settle(f.w);assert.deepEqual([asleep(f.a),asleep(f.b),asleep(c)],[true,true,true]);
  const before=[motion(f.a),motion(f.b),motion(c)];wakeBody(f.a,'transitive wake');
  assert.deepEqual([asleep(f.a),asleep(f.b),asleep(c)],[false,false,false]);
  assert.deepEqual([motion(f.a),motion(f.b),motion(c)],before);
});
test('island transitive contact chain includes a non-enabled endpoint',()=>{
  const f=islandPair(true,true),c=body('Contact C',false);c.transform.position.x=20;f.w.addChild(c);
  settle(f.w);assert.deepEqual([asleep(f.a),asleep(f.b),asleep(c)],[false,false,false]);
  c.behaviors.physics=copyBehavior({kind:'physics',sleep:true});settle(f.w);
  assert.deepEqual([asleep(f.a),asleep(f.b),asleep(c)],[true,true,true]);
  wakeBody(c,'contact chain');assert.deepEqual([asleep(f.a),asleep(f.b),asleep(c)],[false,false,false]);
});

for(const contact of [false,true])test('island disabling a sleeping member wakes and blocks its peers '+contact,()=>{
  const f=islandPair(true,contact);settle(f.w);assert.deepEqual(flags(f),[true,true]);
  f.b.behaviors.physics.sleep=false;step(f.w);
  assert.deepEqual(flags(f),[false,false]);settle(f.w);assert.deepEqual(flags(f),[false,false]);
});
