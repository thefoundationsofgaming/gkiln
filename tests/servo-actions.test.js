/**
 * Servo action contracts execute in the ordinary CI headless test discovery.
 * Real rules, movement, project codecs and recipes own all behavior below.
 * Fixed IDs and explicit fixed or varying steps make replay independent of time.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { copyBehavior, update } from '../src/systems/movement.js';
import { runRules, spawnAction } from '../src/systems/rules.js';
import { setServoTargetAction, copyServoTargetAction, setNodeServoTarget } from '../src/servo-actions.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, snapshotNode, validateProject } from '../editor/js/project.js';
import { putSequencePreset } from '../src/rule-authoring.js';
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,a+' != '+b);
const key={kind:'key',code:'KeyT',label:'t',mode:'tapped'};
const press={held:new Set(),taps:['KeyT']};
const leaf=(target={x:120,y:0,z:-(0)},options)=>setServoTargetAction(target,options);
const rule=then=>({id:'retarget',when:key,then});
function fixture(servo) {
  const w=new Node('World'),n=new Node('Lift');w.id='world';n.id='lift';w.addChild(n);
  n.shape={kind:'rect',w:10,h:10,color:'#ffffff'};
  n.behaviors={physics:copyBehavior({kind:'physics',gravityScale:0,
    ...(servo!==undefined&&{positionServo:servo})})};
  return {w,n};
}
function fire(w,n,action=leaf()) {n.rules=[rule(action)];runRules(w,[],false,press);}
for(const on of [undefined,true])test('servo rule first use enables default field '+String(on),()=>{
  const {w,n}=fixture();fire(w,n,leaf(undefined,{on}));
  assert.deepEqual(n.behaviors.physics.positionServo,{enabled:true,target:{x:120,y:0,z:-(0)},speed:120,strength:360});
  assert.equal(n.behaviors.drift,undefined);near(n.transform.position.x,0);
  update(w,1/60);assert.ok(n.transform.position.x>0);
});
test('off without a servo or physics is a silent nonmaterializing no-op',()=>{
  const {w,n}=fixture();const before=JSON.stringify(n.behaviors),messages=[],warn=console.warn;
  try{console.warn=m=>messages.push(m);fire(w,n,leaf(undefined,{on:false}));
    assert.equal(JSON.stringify(n.behaviors),before);delete n.behaviors.physics;
    fire(w,n,leaf(undefined,{on:false}));assert.deepEqual(n.behaviors,{});
  }finally{console.warn=warn;}
  assert.deepEqual(messages,[]);
});
test('missing physics follows deliberate motor warning once per firing',()=>{
  const {w,n}=fixture();delete n.behaviors.physics;const messages=[],warn=console.warn;
  try{console.warn=m=>messages.push(m);fire(w,n);fire(w,n);}finally{console.warn=warn;}
  assert.equal(messages.length,2);assert.match(messages[0],/no physics body/);assert.deepEqual(n.behaviors,{});
});
test('three state on writes in place preserves authored keys and Drift on release',()=>{
  const {w,n}=fixture({enabled:false,target:{x:1,y:0,z:-(2)},speed:77,strength:155});
  const p=n.behaviors.physics,s=p.positionServo;s.authoredNote='keep';
  const keys=Object.keys(s);n.behaviors.drift={kind:'drift',vx:23,vy:0,vz:-(-4)};const d=n.behaviors.drift;
  fire(w,n,leaf({x:700,y:0,z:-(300)}));assert.equal(s.enabled,false);
  fire(w,n,leaf({x:700,y:0,z:-(300)},{on:true}));assert.equal(s.enabled,true);
  fire(w,n,leaf({x:900,y:0,z:-(400)},{on:false}));assert.equal(s.enabled,false);
  assert.equal(n.behaviors.physics,p);assert.equal(p.positionServo,s);assert.deepEqual(Object.keys(s),keys);
  assert.equal(s.speed,77);assert.equal(s.strength,155);assert.equal(s.authoredNote,'keep');assert.equal(n.behaviors.drift,d);
  update(w,0.1);near(n.transform.position.x,2.3);near((-n.transform.position.z),-0.4);
  assert.equal(n.behaviors.drift,d);assert.deepEqual(d,{kind:'drift',vx:23,vy:0,vz:-(-4)});
});
for(const varying of [false,true])test('rule target drives under speed and acceleration caps '+varying,()=>{
  const {w,n}=fixture();fire(w,n,leaf({x:72,y:0,z:-(96)}));let velocity={vx:0,vy:0},travel=0;
  for(let i=0;i<1600;i++){
    const dt=varying?[1/240,1/30,1/90,1/60][i%4]:1/60;
    update(w,dt);const d=n.behaviors.drift,p=n.transform.position;
    assert.ok(Math.hypot(d.vx,(-d.vz))<=120+1e-8);
    assert.ok(Math.hypot(d.vx-velocity.vx,(-d.vz)-velocity.vy)<=360*dt+1e-8);
    const along=(p.x*72+(-p.z)*96)/120;assert.ok(along>=travel-1e-8&&along<=120+1e-7);
    travel=along;velocity={vx:d.vx,vy:(-d.vz)};
  }
  near(n.transform.position.x,72);near((-n.transform.position.z),96);
  near(n.behaviors.drift.vx,0);near((-n.behaviors.drift.vz),0);
});
test('effects wait for the next movement pass and other node servos stay untouched',()=>{
  const {w,n}=fixture();const other=new Node('Other');other.id='other';w.addChild(other);
  other.behaviors={physics:copyBehavior({kind:'physics',positionServo:{enabled:false,target:{x:4,y:0,z:-(5)}}})};
  const before=JSON.stringify(other.behaviors);update(w,0.1);fire(w,n);
  near(n.transform.position.x,0);assert.equal(n.behaviors.drift,undefined);
  update(w,0.1);assert.ok(n.transform.position.x>0);assert.equal(JSON.stringify(other.behaviors),before);
});
test('immovable retarget firings defer exclusively to servo once per live body warning',()=>{
  const {w,n}=fixture();w.transform.scale.x=0;const messages=[],warn=console.warn;
  try{console.warn=m=>messages.push(m);for(let i=0;i<4;i++){fire(w,n);update(w,1/60);}}
  finally{console.warn=warn;}
  assert.deepEqual(messages,['Position servo: immovable node is a no-op.']);near(n.transform.position.x,0);
});
for(const bad of [NaN,Infinity,-Infinity,'4',undefined])test('finite target validation rejects '+String(bad),()=>{
  for(const axis of ['x','y','z']){
    const target={x:1,y:0,z:-2,[axis]:bad};
    assert.throws(()=>leaf(target),/Position servo target requires finite X, Y and Z/);
    assert.throws(()=>copyServoTargetAction({kind:'setServoTarget',target}),/finite X, Y and Z/);
    const s=createEditorState(),n=s.addNode('rect');assert.equal(s.addRule(n,rule({kind:'setServoTarget',target})),false);
    const p=serializeScene(s.root);p.world.children[0].rules=[rule({kind:'setServoTarget',target})];
    assert.throws(()=>validateProject(p));
  }
});
test('invalid on rejects atomically and coordinate objects are detached',()=>{
  const {n}=fixture();for(const on of [null,1,'on'])assert.throws(()=>setNodeServoTarget(n,{...leaf(),on}),/optional boolean on/);
  assert.equal(n.behaviors.physics.positionServo,undefined);const target={x:3,y:0,z:-(4)},a=leaf(target);target.x=90;assert.equal(a.target.x,3);
  setNodeServoTarget(n,a);a.target.x=88;assert.equal(n.behaviors.physics.positionServo.target.x,3);
});
test('capture spawn and project round trips carry detached servo actions as plain data',()=>{
  const s=createEditorState(),n=s.addNode('rect');s.attachBehavior(n,{kind:'physics',gravityScale:0});
  assert.equal(s.addRule(n,rule(leaf({x:700,y:0,z:-(300)}))),true);
  const saved=serializeScene(s.root);assert.deepEqual(serializeScene(deserializeScene(saved,name=>new Node(name))),saved);
  const recipe=s.makeSpawnAction(n,{atOwner:true});n.rules[0].then.target.x=999;
  assert.equal(recipe.template.rules[0].then.target.x,700);
  const owner=new Node('Launcher'),w=new Node('World');owner.id='launcher';w.addChild(owner);
  owner.rules=[{id:'birth',when:{kind:'worldStart'},then:recipe}];runRules(w,[],true);
  const born=w.children[1];assert.ok(born);assert.equal(born.rules[0].then.target.x,700);
  runRules(w,[],false,press);assert.deepEqual(born.behaviors.physics.positionServo.target,{x:700,y:0,z:-(300)});
  assert.notEqual(born.rules[0].then.target,recipe.template.rules[0].then.target);
  update(w,1/60);assert.ok(born.transform.position.x>0);
  assert.equal(JSON.parse(JSON.stringify(snapshotNode(born))).rules[0].then.kind,'setServoTarget');
});
test('sequences and presets retain actor scope and ordered last writer wins',()=>{
  const {w,n}=fixture();putSequencePreset(w,{id:'marks',name:'Marks',actions:[leaf({x:4,y:0,z:-(5)}),leaf({x:8,y:0,z:-(9)},{on:false})]});
  fire(w,n,{kind:'runPreset',presetId:'marks',target:{kind:'name',value:'Missing'}});
  assert.deepEqual(n.behaviors.physics.positionServo.target,{x:8,y:0,z:-(9)});assert.equal(n.behaviors.physics.positionServo.enabled,false);
  fire(w,n,{kind:'sequence',actions:[leaf({x:10,y:0,z:-(11)},{on:true}),leaf({x:12,y:0,z:-(13)})]});
  assert.deepEqual(n.behaviors.physics.positionServo.target,{x:12,y:0,z:-(13)});assert.equal(n.behaviors.physics.positionServo.enabled,true);
});
test('fixed and varying replay and resumed snapshots are deterministic',()=>{
  function trace(){const {w,n}=fixture();const out=[];for(let i=0;i<120;i++){
    if(i%30===0)fire(w,n,leaf({x:i+60,y:0,z:-(30)}));update(w,[1/60,1/30,1/120][i%3]);
    out.push([n.transform.position.x,(-n.transform.position.z),n.behaviors.drift.vx,(-n.behaviors.drift.vz)]);
  }return out;}
  assert.deepEqual(trace(),trace());const {w,n}=fixture();fire(w,n);for(let i=0;i<25;i++)update(w,1/60);
  const saved=serializeScene(w),copy=deserializeScene(saved,name=>new Node(name));
  for(let i=0;i<100;i++){update(w,1/60);update(copy,1/60);}assert.deepEqual(serializeScene(copy),serializeScene(w));
});
test('unused action support leaves legacy projects bit identical without hidden fields',()=>{
  const {w,n}=fixture();n.behaviors.drift={kind:'drift',vx:12,vy:0,vz:-(0)};
  const saved=serializeScene(w),copy=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(copy),saved);assert.equal(JSON.stringify(saved).includes('positionServo'),false);
  for(let i=0;i<60;i++){update(w,1/60);runRules(w,[],i===0);update(copy,1/60);}
  near(n.transform.position.x,12);assert.deepEqual(serializeScene(w),serializeScene(copy));
});

/**
 * Tuning contracts use production builders, rule dispatch, movement and codec.
 * Fixed identities and explicit schedules make every assertion reproducible.
 * Only the mounted panel's DOM boundary is doubled below, not its handlers.
 */
import { setServoSpeedAction, setServoStrengthAction, copyServoTuningAction, setNodeServoTuning } from '../src/servo-actions.js';
import { readSleepState } from '../src/sleep.js';
import { collectTouches } from '../src/systems/collision.js';
import { createEditorUI } from '../editor/js/editor-ui.js';
const tuneBuilders=[setServoSpeedAction,setServoStrengthAction];
function tunedFixture(enabled=true) {
  return fixture({enabled,target:{x:1000000,y:0,z:-(0)},speed:10,strength:1000000});
}
for(const dt of [.1,1/60,1/37])test('speed rule changes far-mark closure from 10 to 40 units per second dt='+dt,()=>{
  const {w,n}=tunedFixture();update(w,dt);near(n.transform.position.x,10*dt);
  const target=n.behaviors.physics.positionServo.target,drift=n.behaviors.drift,before=n.transform.position.x;
  fire(w,n,setServoSpeedAction(40));
  assert.equal(n.behaviors.physics.positionServo.target,target);assert.equal(n.behaviors.drift,drift);
  near(n.transform.position.x,before);update(w,dt);near(n.transform.position.x-before,40*dt);
});
for(const varying of [false,true])test('strength rule changes pull against 100 units per second squared load '+varying,()=>{
  for(const strength of [20,200]){
    const {w,n}=tunedFixture();w.gravity={x:-100,y:0,z:-(0)};n.behaviors.physics.gravityScale=1;
    fire(w,n,{kind:'sequence',actions:[setServoSpeedAction(1000),setServoStrengthAction(strength)]});
    let expectedV=0,expectedX=0;
    for(let i=0;i<6;i++){
      const dt=varying?[.1,.03,.07][i%3]:.1;
      expectedV+=(strength-100)*dt;expectedX+=expectedV*dt;update(w,dt);
      near(n.behaviors.drift.vx,expectedV);near(n.transform.position.x,expectedX);
    }
    assert.equal(n.transform.position.x>0,strength===200);
  }
});
test('both tuning leaves take effect next movement pass without replacing target or Drift',()=>{
  const {w,n}=tunedFixture();update(w,.1);const before=n.transform.position.x;
  const servo=n.behaviors.physics.positionServo,target=servo.target,drift=n.behaviors.drift;
  fire(w,n,{kind:'sequence',actions:[setServoSpeedAction(40),setServoStrengthAction(200)]});
  assert.equal(n.behaviors.physics.positionServo,servo);assert.equal(servo.target,target);
  assert.equal(n.behaviors.drift,drift);near(n.transform.position.x,before);
  update(w,.1);near(n.behaviors.drift.vx,30);near(n.transform.position.x-before,3);
  update(w,.1);near(n.behaviors.drift.vx,40);
});
for(const build of tuneBuilders)test('omitted and explicit undefined Leave unchanged are exact no-ops '+build.name,()=>{
  const {w,n}=tunedFixture(false),before=JSON.stringify(n.behaviors);
  for(const action of [build(),build(undefined),{kind:build().kind}]){
    fire(w,n,action);assert.equal(JSON.stringify(n.behaviors),before);
    assert.equal(Object.hasOwn(copyServoTuningAction(action),'value'),false);
  }
  const missing=fixture(),raw=JSON.stringify(missing.n.behaviors);
  fire(missing.w,missing.n,build());assert.equal(JSON.stringify(missing.n.behaviors),raw);
});
for(const build of tuneBuilders)for(const value of [0,-1,NaN,Infinity,-Infinity,'4',null,true])test('tuning admission rejects without corruption '+build.name+' '+String(value),()=>{
  const {n}=tunedFixture(),before=JSON.stringify(n.behaviors),action={kind:build().kind,value};
  assert.throws(()=>build(value),/positive finite/);assert.throws(()=>copyServoTuningAction(action),/positive finite/);
  assert.throws(()=>setNodeServoTuning(n,action),/positive finite/);assert.equal(JSON.stringify(n.behaviors),before);
  const s=createEditorState(),a=s.addNode('rect');assert.equal(s.addRule(a,rule(action)),false);
  const saved=serializeScene(s.root);saved.world.children[0].rules=[rule(action)];assert.throws(()=>validateProject(saved));
});
test('off servo accepts both dials, keeps local space and uses them when enabled',()=>{
  const {w,n}=tunedFixture(false),servo=n.behaviors.physics.positionServo;
  servo.targetSpace='local';fire(w,n,{kind:'sequence',actions:[setServoSpeedAction(30),setServoStrengthAction(100)]});
  update(w,.1);near(n.transform.position.x,0);assert.equal(servo.enabled,false);assert.equal(servo.targetSpace,'local');
  fire(w,n,leaf(servo.target,{on:true}));update(w,.1);near(n.behaviors.drift.vx,10);near(n.transform.position.x,1);
});
test('missing servo warns once per explicit firing without inventing a target or physics',()=>{
  const {w,n}=fixture(),messages=[],warn=console.warn,before=JSON.stringify(n.behaviors);
  try{console.warn=m=>messages.push(m);fire(w,n,setServoSpeedAction(30));delete n.behaviors.physics;fire(w,n,setServoStrengthAction(50));}
  finally{console.warn=warn;}
  assert.equal(messages.length,2);assert.match(messages[0],/no position servo/);assert.equal(n.behaviors.physics,undefined);
  assert.equal(before.includes('positionServo'),false);
});
test('later rules observe earlier tuning writes in the same pass on the exact actor',()=>{
  const {w,n}=tunedFixture(),other=tunedFixture().n;other.id='other';w.addChild(other);
  const servo=n.behaviors.physics.positionServo,seen=[];let strength=servo.strength;
  Object.defineProperty(servo,'strength',{enumerable:true,configurable:true,get:()=>strength,set:v=>{seen.push(servo.speed);strength=v;}});
  n.rules=[rule(setServoSpeedAction(33)),{...rule(setServoStrengthAction(99)),id:'second'},
    {...rule(leaf({x:222,y:0,z:-(0)})),id:'third'}];runRules(w,[],false,press);
  assert.deepEqual(seen,[33]);assert.equal(servo.speed,33);assert.equal(servo.strength,99);
  assert.deepEqual(servo.target,{x:222,y:0,z:-(0)});assert.equal(other.behaviors.physics.positionServo.speed,10);
});
test('tuning never wakes alone including next pass, active servo prevents sleep, retarget wakes',()=>{
  const {w,n}=tunedFixture(false);n.behaviors.physics.sleep=true;
  const step=()=>{update(w,.1);collectTouches(w,.1);};for(let i=0;i<12;i++)step();
  assert.equal(readSleepState(n).asleep,true);
  fire(w,n,{kind:'sequence',actions:[setServoSpeedAction(20),setServoStrengthAction(90)]});
  assert.equal(readSleepState(n).asleep,true);for(let i=0;i<12;i++){step();assert.equal(readSleepState(n).asleep,true);}
  fire(w,n,leaf({x:0,y:0,z:-(0)},{on:true}));assert.equal(readSleepState(n).asleep,false);
  for(let i=0;i<12;i++){step();assert.equal(readSleepState(n).asleep,false);}
});
for(const build of tuneBuilders)test('tuning persistence matches target: detached Play discarded, explicit live snapshot retained '+build.name,()=>{
  const {w,n}=tunedFixture(),authored=serializeScene(w);
  n.rules=[rule(build(27))];const original=serializeScene(w),play=deserializeScene(original,name=>new Node(name));
  runRules(play,[],false,press);assert.deepEqual(serializeScene(w),original);
  const key=build===setServoSpeedAction?'speed':'strength';assert.equal(play.children[0].behaviors.physics.positionServo[key],27);
  const resumed=deserializeScene(serializeScene(play),name=>new Node(name));
  assert.equal(resumed.children[0].behaviors.physics.positionServo[key],27);
  const secondPlay=deserializeScene(original,name=>new Node(name));assert.equal(secondPlay.children[0].behaviors.physics.positionServo[key],n.behaviors.physics.positionServo[key]);
  const targetPlay=deserializeScene(authored,name=>new Node(name));fire(targetPlay,targetPlay.children[0],leaf({x:27,y:0,z:-(0)}));
  assert.equal(deserializeScene(serializeScene(targetPlay),name=>new Node(name)).children[0].behaviors.physics.positionServo.target.x,27);
  assert.deepEqual(serializeScene(w),original);
});
for(const schedule of [[1/60],[.01,.03,.02,1/90]])test('tuning replay and serialized resumption identical '+schedule,()=>{
  function trace(){const {w,n}=tunedFixture();const out=[];for(let i=0;i<120;i++){
    if(i%17===0)fire(w,n,{kind:'sequence',actions:[setServoSpeedAction(20+i),setServoStrengthAction(100+i)]});
    update(w,schedule[i%schedule.length]);out.push([n.transform.position.x,n.behaviors.drift.vx]);}return out;}
  assert.deepEqual(trace(),trace());const {w,n}=tunedFixture();fire(w,n,setServoSpeedAction(73));
  for(let i=0;i<25;i++)update(w,schedule[i%schedule.length]);
  const copy=deserializeScene(serializeScene(w),name=>new Node(name));
  for(let i=25;i<100;i++){update(w,schedule[i%schedule.length]);update(copy,schedule[i%schedule.length]);}
  assert.deepEqual(serializeScene(w),serializeScene(copy));
});
test('tuning actions roundtrip through presets and capture without adding recipe fields',()=>{
  const s=createEditorState(),n=s.addNode('rect');s.attachBehavior(n,{kind:'physics',positionServo:{enabled:false,target:{x:0,y:0,z:-(0)},speed:10,strength:20}});
  const actions=[setServoSpeedAction(30),setServoStrengthAction(),setServoStrengthAction(90)];
  assert.equal(s.addRule(n,rule({kind:'sequence',actions})),true);putSequencePreset(s.root,{id:'tune',name:'Tune',actions});
  const saved=serializeScene(s.root);assert.deepEqual(serializeScene(deserializeScene(saved,name=>new Node(name))),saved);
  assert.deepEqual(s.makeSpawnAction(n).template.rules[0].then.actions,actions);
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




/** Exercise the real picker, Leave selector and numeric handlers, not copied UI logic. */
for(const [kind,build,key] of [['setServoSpeed',setServoSpeedAction,'speed'],['setServoStrength',setServoStrengthAction,'strength']])test('mounted Rules panel and code agree '+kind,()=>{
  const f=uiFixture(),n=f.activate('rect');f.state.attachBehavior(n,{kind:'physics',positionServo:{enabled:true,target:{x:1000000,y:0,z:-(0)},speed:10,strength:1000000}});
  f.state.addRule(n,rule(leaf()));f.api.refresh();
  const all=()=>f.doc.querySelector('#inspector').all();
  const select=label=>all().find(e=>e.tagName==='label' && e.textContent.startsWith(label))?.children.find(e=>e.tagName==='select');
  const ruleField=label=>all().filter(e=>e.tagName==='label' && e.textContent===label).at(-1)?.children.find(e=>e.tagName==='input');
  let picker=select('Then');assert.ok(picker);picker.value=kind;picker.onchange();
  const label=key==='speed'?'Servo speed':'Servo strength';
  assert.ok(ruleField(label));ruleField(label).value='44';ruleField(label).oninput();assert.deepEqual(n.rules[0].then,build(44));
  ruleField(label).value='0';ruleField(label).oninput();assert.deepEqual(n.rules[0].then,build(44));
  assert.equal(all().some(e=>e.tagName==='label' && e.textContent.startsWith('Target matching')),false);
  let mode=select(label+' write');mode.value='unchanged';mode.onchange();assert.deepEqual(n.rules[0].then,build());
  mode=select(label+' write');mode.value='set';mode.onchange();
  ruleField(label).value='55';ruleField(label).oninput();assert.deepEqual(n.rules[0].then,build(55));
  const play=deserializeScene(serializeScene(f.state.root),name=>new Node(name));runRules(play,[],false,press);
  assert.equal(play.children[0].behaviors.physics.positionServo[key],55);
});

/** Real Physics and Rules anchor selectors share builders and retain each other. */
test('mounted servo anchor selectors match code across space on and Leave edits',()=>{
  const f=uiFixture(),n=f.activate('rect');
  f.state.attachBehavior(n,{kind:'physics',positionServo:{enabled:true,target:{x:3,y:0,z:-(4)},targetSpace:'local'}});
  f.state.addRule(n,rule(leaf({x:3,y:0,z:-(4)},{targetSpace:'local',on:false})));f.api.refresh();
  const all=()=>f.doc.querySelector('#inspector').all();
  const select=label=>all().find(e=>e.tagName==='label' && e.textContent.startsWith(label))?.children.find(e=>e.tagName==='select');
  let picker=select('Servo target anchor');assert.ok(picker);picker.value='com';picker.onchange();
  assert.equal(n.behaviors.physics.positionServo.targetAnchor,'com');
  assert.equal(n.behaviors.physics.positionServo.targetSpace,'local');
  picker=select('Servo action target anchor');assert.ok(picker);picker.value='com';picker.onchange();
  assert.deepEqual(n.rules[0].then,leaf({x:3,y:0,z:-(4)},{targetSpace:'local',on:false,targetAnchor:'com'}));
  picker=select('Servo action target space');picker.value='world';picker.onchange();
  assert.equal(n.rules[0].then.targetAnchor,'com');
  picker=select('Servo on');picker.value='on';picker.onchange();
  assert.deepEqual(n.rules[0].then,leaf({x:3,y:0,z:-(4)},{targetSpace:'world',on:true,targetAnchor:'com'}));
  const input=all().filter(e=>e.tagName==='label' && e.textContent==='Servo target X world').at(-1)?.children.find(e=>e.tagName==='input');
  assert.ok(input);input.value='17';input.oninput();assert.equal(n.rules[0].then.targetAnchor,'com');
  picker=select('Servo action target anchor');picker.value='unchanged';picker.onchange();
  assert.deepEqual(n.rules[0].then,leaf({x:17,y:0,z:-(4)},{targetSpace:'world',on:true}));
  picker=select('Servo action target anchor');picker.value='origin';picker.onchange();
  assert.equal(n.rules[0].then.targetAnchor,'origin');
});
