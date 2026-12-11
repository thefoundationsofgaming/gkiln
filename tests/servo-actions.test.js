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
const leaf=(target={x:120,y:0},options)=>setServoTargetAction(target,options);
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
  assert.deepEqual(n.behaviors.physics.positionServo,{enabled:true,target:{x:120,y:0},speed:120,strength:360});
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
  const {w,n}=fixture({enabled:false,target:{x:1,y:2},speed:77,strength:155});
  const p=n.behaviors.physics,s=p.positionServo;s.authoredNote='keep';
  const keys=Object.keys(s);n.behaviors.drift={kind:'drift',vx:23,vy:-4};const d=n.behaviors.drift;
  fire(w,n,leaf({x:700,y:300}));assert.equal(s.enabled,false);
  fire(w,n,leaf({x:700,y:300},{on:true}));assert.equal(s.enabled,true);
  fire(w,n,leaf({x:900,y:400},{on:false}));assert.equal(s.enabled,false);
  assert.equal(n.behaviors.physics,p);assert.equal(p.positionServo,s);assert.deepEqual(Object.keys(s),keys);
  assert.equal(s.speed,77);assert.equal(s.strength,155);assert.equal(s.authoredNote,'keep');assert.equal(n.behaviors.drift,d);
  update(w,0.1);near(n.transform.position.x,2.3);near(n.transform.position.y,-0.4);
  assert.equal(n.behaviors.drift,d);assert.deepEqual(d,{kind:'drift',vx:23,vy:-4});
});
for(const varying of [false,true])test('rule target drives under speed and acceleration caps '+varying,()=>{
  const {w,n}=fixture();fire(w,n,leaf({x:72,y:96}));let velocity={vx:0,vy:0},travel=0;
  for(let i=0;i<1600;i++){
    const dt=varying?[1/240,1/30,1/90,1/60][i%4]:1/60;
    update(w,dt);const d=n.behaviors.drift,p=n.transform.position;
    assert.ok(Math.hypot(d.vx,d.vy)<=120+1e-8);
    assert.ok(Math.hypot(d.vx-velocity.vx,d.vy-velocity.vy)<=360*dt+1e-8);
    const along=(p.x*72+p.y*96)/120;assert.ok(along>=travel-1e-8&&along<=120+1e-7);
    travel=along;velocity={vx:d.vx,vy:d.vy};
  }
  near(n.transform.position.x,72);near(n.transform.position.y,96);
  near(n.behaviors.drift.vx,0);near(n.behaviors.drift.vy,0);
});
test('effects wait for the next movement pass and other node servos stay untouched',()=>{
  const {w,n}=fixture();const other=new Node('Other');other.id='other';w.addChild(other);
  other.behaviors={physics:copyBehavior({kind:'physics',positionServo:{enabled:false,target:{x:4,y:5}}})};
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
  for(const axis of ['x','y']){
    const target={x:1,y:2,[axis]:bad};
    assert.throws(()=>leaf(target),/Position servo target requires finite X and Y/);
    assert.throws(()=>copyServoTargetAction({kind:'setServoTarget',target}),/finite X and Y/);
    const s=createEditorState(),n=s.addNode('rect');assert.equal(s.addRule(n,rule({kind:'setServoTarget',target})),false);
    const p=serializeScene(s.root);p.world.children[0].rules=[rule({kind:'setServoTarget',target})];
    assert.throws(()=>validateProject(p));
  }
});
test('invalid on rejects atomically and coordinate objects are detached',()=>{
  const {n}=fixture();for(const on of [null,1,'on'])assert.throws(()=>setNodeServoTarget(n,{...leaf(),on}),/optional boolean on/);
  assert.equal(n.behaviors.physics.positionServo,undefined);const target={x:3,y:4},a=leaf(target);target.x=90;assert.equal(a.target.x,3);
  setNodeServoTarget(n,a);a.target.x=88;assert.equal(n.behaviors.physics.positionServo.target.x,3);
});
test('capture spawn and project round trips carry detached servo actions as plain data',()=>{
  const s=createEditorState(),n=s.addNode('rect');s.attachBehavior(n,{kind:'physics',gravityScale:0});
  assert.equal(s.addRule(n,rule(leaf({x:700,y:300}))),true);
  const saved=serializeScene(s.root);assert.deepEqual(serializeScene(deserializeScene(saved,name=>new Node(name))),saved);
  const recipe=s.makeSpawnAction(n,{atOwner:true});n.rules[0].then.target.x=999;
  assert.equal(recipe.template.rules[0].then.target.x,700);
  const owner=new Node('Launcher'),w=new Node('World');owner.id='launcher';w.addChild(owner);
  owner.rules=[{id:'birth',when:{kind:'worldStart'},then:recipe}];runRules(w,[],true);
  const born=w.children[1];assert.ok(born);assert.equal(born.rules[0].then.target.x,700);
  runRules(w,[],false,press);assert.deepEqual(born.behaviors.physics.positionServo.target,{x:700,y:300});
  assert.notEqual(born.rules[0].then.target,recipe.template.rules[0].then.target);
  update(w,1/60);assert.ok(born.transform.position.x>0);
  assert.equal(JSON.parse(JSON.stringify(snapshotNode(born))).rules[0].then.kind,'setServoTarget');
});
test('sequences and presets retain actor scope and ordered last writer wins',()=>{
  const {w,n}=fixture();putSequencePreset(w,{id:'marks',name:'Marks',actions:[leaf({x:4,y:5}),leaf({x:8,y:9},{on:false})]});
  fire(w,n,{kind:'runPreset',presetId:'marks',target:{kind:'name',value:'Missing'}});
  assert.deepEqual(n.behaviors.physics.positionServo.target,{x:8,y:9});assert.equal(n.behaviors.physics.positionServo.enabled,false);
  fire(w,n,{kind:'sequence',actions:[leaf({x:10,y:11},{on:true}),leaf({x:12,y:13})]});
  assert.deepEqual(n.behaviors.physics.positionServo.target,{x:12,y:13});assert.equal(n.behaviors.physics.positionServo.enabled,true);
});
test('fixed and varying replay and resumed snapshots are deterministic',()=>{
  function trace(){const {w,n}=fixture();const out=[];for(let i=0;i<120;i++){
    if(i%30===0)fire(w,n,leaf({x:i+60,y:30}));update(w,[1/60,1/30,1/120][i%3]);
    out.push([n.transform.position.x,n.transform.position.y,n.behaviors.drift.vx,n.behaviors.drift.vy]);
  }return out;}
  assert.deepEqual(trace(),trace());const {w,n}=fixture();fire(w,n);for(let i=0;i<25;i++)update(w,1/60);
  const saved=serializeScene(w),copy=deserializeScene(saved,name=>new Node(name));
  for(let i=0;i<100;i++){update(w,1/60);update(copy,1/60);}assert.deepEqual(serializeScene(copy),serializeScene(w));
});
test('unused action support leaves legacy projects bit identical without hidden fields',()=>{
  const {w,n}=fixture();n.behaviors.drift={kind:'drift',vx:12,vy:0};
  const saved=serializeScene(w),copy=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(copy),saved);assert.equal(JSON.stringify(saved).includes('positionServo'),false);
  for(let i=0;i<60;i++){update(w,1/60);runRules(w,[],i===0);update(copy,1/60);}
  near(n.transform.position.x,12);assert.deepEqual(serializeScene(w),serializeScene(copy));
});
