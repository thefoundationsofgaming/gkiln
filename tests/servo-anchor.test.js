/**
 * COM anchor contracts exercise production movement, full affine mass geometry,
 * rule writes, detached persistence and sleep in ordinary headless CI.
 * Fixed IDs and explicit step schedules make every trajectory reproducible.
 * The independent COM observation uses a known distribution: base mass one at
 * zero plus part mass three at X forty, giving local COM (30,0).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { copyBehavior, update } from '../src/systems/movement.js';
import { composeWorldTransform } from '../src/transform.js';
import { collectTouches } from '../src/systems/collision.js';
import { readSleepState } from '../src/sleep.js';
import { setServoTargetAction, setNodeServoTarget } from '../src/servo-actions.js';
import { runRules, spawnAction } from '../src/systems/rules.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';
const I=[1,0,0,1,0,0];
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,a+' != '+b);
const schedules=[[1/60],[1/240,1/30,1/90,1/60]];
/** Known off-origin distribution, with no contacts or external acceleration. */
function fixture(anchor='com',space='world',extra={}) {
  const w=new Node('World'),p=new Node('Parent'),n=new Node('Body');
  w.id='world';p.id='parent';n.id='body';w.addChild(p);p.addChild(n);
  n.shape={kind:'rect',w:10,h:10,color:'#ffffff'};
  n.collisionParts=[{x:40,y:0,w:10,h:10,mass:3}];
  n.behaviors={physics:copyBehavior({kind:'physics',mass:1,gravityScale:0,
    angularResponse:true,centerOfMass:true,spin:2,
    positionServo:{enabled:true,target:{x:0,y:0,z:-(0)},speed:120,strength:360,
      ...(anchor!==undefined && {targetAnchor:anchor}),targetSpace:space},...extra})};
  n.transform.position.x=-30;
  return {w,p,n};
}
/** Independent full-affine observation of origin and the known local COM. */
function observe({w,n}) {
  let answer;
  function visit(node,parent) {
    const m=composeWorldTransform(parent,node.transform);
    if(node===n)answer={origin:[m[4],m[5]],com:[m[4]+m[0]*30,m[5]+m[1]*30]};
    for(const child of node.children)visit(child,m);
  }
  visit(w,I);return answer;
}
function run(f,schedule,count=1800){for(let i=0;i<count;i++)update(f.w,schedule[i%schedule.length]);}
for(const schedule of schedules) {
  test('COM anchor spinning hold and origin contrast '+schedule,()=>{
    const com=fixture(),origin=fixture('origin');let maxError=0,minOrigin=Infinity,maxOrigin=-Infinity,minContrast=Infinity;
    for(let i=0;i<3600;i++){
      const dt=schedule[i%schedule.length];update(com.w,dt);update(origin.w,dt);
      const a=observe(com),b=observe(origin);
      maxError=Math.max(maxError,Math.hypot(...a.com));
      minOrigin=Math.min(minOrigin,a.origin[0]);maxOrigin=Math.max(maxOrigin,a.origin[0]);
      near(Math.hypot(...a.origin),30);near(com.n.behaviors.physics.spin,2);
      if(i>1800)minContrast=Math.min(minContrast,Math.hypot(...b.origin));
    }
    assert.ok(maxError<1e-7,'COM does not accumulate drift: '+maxError);
    assert.ok(maxOrigin-minOrigin>59,'origin visibly orbits');
    assert.ok(minContrast>.1,'origin anchor cannot continuously hold while COM spin moves origin: '+minContrast);
    console.log('anchor proof',JSON.stringify({schedule,maxError,originSpan:maxOrigin-minOrigin,minContrast}));
  });
  for(const anchor of ['origin','com'])for(const space of ['world','local'])
    test('independent anchor and space '+anchor+' '+space+' '+schedule,()=>{
      const f=fixture(anchor,space,{spin:0});
      f.w.transform.scale.x=2;f.w.transform.rotation.y=.2;
      Object.assign(f.p.transform.position,{x:10,y:0,z:-(-7)});f.p.transform.rotation.y=.7;
      Object.assign(f.p.transform.scale,{x:-2,y:1,z:3});
      f.n.behaviors.physics.positionServo.target={x:4,y:0,z:-(8)};run(f,schedule);
      const m=composeWorldTransform(composeWorldTransform(I,f.w.transform),f.p.transform);
      const target=space==='local'?[m[0]*4+m[2]*8+m[4],m[1]*4+m[3]*8+m[5]]:[4,8];
      const q=observe(f)[anchor];near(q[0],target[0]);near(q[1],target[1]);
    });
  test('COM-off exact origin parity and absent anchor legacy parity '+schedule,()=>{
    for(const extra of [{centerOfMass:false},{angularResponse:false}]){
      const a=fixture('com','world',extra),b=fixture('origin','world',extra),c=fixture('origin','world',extra);
      delete c.n.behaviors.physics.positionServo.targetAnchor;
      for(let i=0;i<600;i++){
        const dt=schedule[i%schedule.length];for(const f of [a,b,c])update(f.w,dt);
        assert.deepEqual(a.n.transform,b.n.transform);assert.deepEqual(b.n.transform,c.n.transform);
        assert.deepEqual(a.n.behaviors.drift,b.n.behaviors.drift);assert.deepEqual(b.n.behaviors.drift,c.n.behaviors.drift);
      }
    }
    const a=fixture('origin'),b=fixture('origin');delete b.n.behaviors.physics.positionServo.targetAnchor;
    for(let i=0;i<600;i++){update(a.w,schedule[i%schedule.length]);update(b.w,schedule[i%schedule.length]);assert.deepEqual(a.n.transform,b.n.transform);assert.deepEqual(a.n.behaviors.drift,b.n.behaviors.drift);}
  });
  test('moving parent COM local mark rides beyond corrective speed '+schedule,()=>{
    const f=fixture('com','local');f.p.behaviors={drift:{kind:'drift',vx:1000,vy:0,vz:-(-500)}};
    f.n.behaviors.physics.positionServo.speed=1;
    for(let i=0;i<900;i++){
      update(f.w,schedule[i%schedule.length]);const q=observe(f).com;
      near(q[0],f.p.transform.position.x);near(q[1],(-f.p.transform.position.z));
      assert.ok(Math.hypot(f.n.behaviors.drift.vx,(-f.n.behaviors.drift.vz))<=1+1e-7);
    }
    assert.ok(f.p.transform.position.x>1000);near(f.n.behaviors.physics.spin,2);
  });
  test('anchor replay and saved resumption identical '+schedule,()=>{
    function trace(){const f=fixture();f.n.behaviors.physics.positionServo.target={x:100,y:0,z:-(30)};const out=[];
      for(let i=0;i<180;i++){if(i===40)f.n.behaviors.physics.positionServo.targetAnchor='origin';if(i===80)f.n.behaviors.physics.positionServo.targetAnchor='com';update(f.w,schedule[i%schedule.length]);out.push(JSON.stringify(serializeScene(f.w)));}return out;}
    assert.deepEqual(trace(),trace());
    const f=fixture();f.n.behaviors.physics.positionServo.target={x:150,y:0,z:-(-20)};run(f,schedule,30);
    const saved=serializeScene(f.w),w=deserializeScene(saved,name=>new Node(name));
    for(let i=30;i<180;i++){update(f.w,schedule[i%schedule.length]);update(w,schedule[i%schedule.length]);assert.deepEqual(serializeScene(f.w),serializeScene(w));}
  });
}
test('COM distance feeds unchanged desired velocity envelope and acceleration cap without torque',()=>{
  for(const [distance,speed,strength,dt] of [[.01,120,360,.1],[1000,3,360,.1],[20,120,2,.1]]){
    const f=fixture();f.n.behaviors.physics.positionServo={enabled:true,target:{x:distance,y:0,z:-(0)},targetAnchor:'com',speed,strength};
    const k=strength*dt,E=2*strength*distance,approach=Math.min(speed,E/(Math.sqrt(E+k*k)+k));
    update(f.w,dt);near(f.n.behaviors.drift.vx,Math.min(k,approach));near((-f.n.behaviors.drift.vz),0);
    near(observe(f).com[0],Math.min(k,approach)*dt);near(f.n.behaviors.physics.spin,2);
    near(f.n.transform.rotation.y,2*dt);
  }
});
test('anchor-only rule tuning and direct tuning never wake; retarget wakes; active prevents sleep',()=>{
  const f=fixture('origin','world',{spin:0,centerOfMass:false,sleep:true});
  f.n.behaviors.physics.positionServo.enabled=false;
  const step=()=>{update(f.w,.1);collectTouches(f.w,.1);};for(let i=0;i<15;i++)step();
  assert.equal(readSleepState(f.n).asleep,true);
  const target={...f.n.behaviors.physics.positionServo.target};
  setNodeServoTarget(f.n,setServoTargetAction(target,{targetAnchor:'com'}));
  assert.equal(readSleepState(f.n).asleep,true);step();assert.equal(readSleepState(f.n).asleep,true);
  f.n.behaviors.physics.positionServo.targetAnchor='origin';step();assert.equal(readSleepState(f.n).asleep,true);
  setNodeServoTarget(f.n,setServoTargetAction({x:10,y:0,z:-(0)},{targetAnchor:'com',on:true}));
  assert.equal(readSleepState(f.n).asleep,false);for(let i=0;i<15;i++){step();assert.equal(readSleepState(f.n).asleep,false);}
});
test('mid-chase anchor changes aimed point next pass with same Drift channel',()=>{
  const f=fixture('origin','world',{spin:0});f.n.transform.position.x=0;
  update(f.w,.1);near(f.n.behaviors.drift.vx,0);
  f.n.behaviors.physics.positionServo.targetAnchor='com';update(f.w,.1);
  assert.ok(f.n.behaviors.drift.vx<0);near(f.n.behaviors.physics.spin,0);
});
for(const bad of [null,'COM','center',1,false,{},[]])test('invalid anchor rejects '+JSON.stringify(bad),()=>{
  assert.equal(copyBehavior({kind:'physics',positionServo:{target:{x:0,y:0,z:-(0)},targetAnchor:bad}}),null);
  assert.throws(()=>setServoTargetAction({x:0,y:0,z:-(0)},{targetAnchor:bad}),/origin or com/);
  const s=createEditorState(),n=s.addNode('rect'),before=serializeScene(s.root);
  assert.equal(s.attachBehavior(n,{kind:'physics',positionServo:{target:{x:0,y:0,z:-(0)},targetAnchor:bad}}),false);
  assert.deepEqual(serializeScene(s.root),before);
  const data=structuredClone(before);data.world.children[0].behaviors=[{kind:'physics',positionServo:{target:{x:0,y:0,z:-(0)},targetAnchor:bad}}];
  assert.throws(()=>validateProject(data));
});
test('rules anchor and Leave preserve identity order and preview persistence',()=>{
  const f=fixture(),servo=f.n.behaviors.physics.positionServo,keys=Object.keys(servo);
  const fire=action=>{f.n.rules=[{id:'write',when:{kind:'worldStart'},then:action}];runRules(f.w,[],true);};
  fire(setServoTargetAction({x:3,y:0,z:-(4)}));assert.equal(servo.targetAnchor,'com');
  fire(setServoTargetAction({x:8,y:0,z:-(9)},{targetAnchor:'origin',targetSpace:'local'}));
  assert.equal(f.n.behaviors.physics.positionServo,servo);assert.deepEqual(Object.keys(servo),keys);
  assert.equal(servo.targetAnchor,'origin');assert.equal(servo.targetSpace,'local');near(servo.speed,120);near(servo.strength,360);
  const authored=serializeScene(f.w),play=deserializeScene(authored,name=>new Node(name));
  setNodeServoTarget(play.children[0].children[0],setServoTargetAction({x:1,y:0,z:-(2)},{targetAnchor:'com'}));
  assert.deepEqual(serializeScene(f.w),authored);
  const resumed=deserializeScene(serializeScene(play),name=>new Node(name));
  assert.equal(resumed.children[0].children[0].behaviors.physics.positionServo.targetAnchor,'com');
  assert.equal(deserializeScene(authored,name=>new Node(name)).children[0].children[0].behaviors.physics.positionServo.targetAnchor,'origin');
});
test('recipes round-trip anchor as detached plain data with no ID remap',()=>{
  const s=createEditorState(),source=s.addNode('rect');source.id='source';
  s.attachBehavior(source,{kind:'physics',positionServo:{enabled:true,target:{x:3,y:0,z:-(4)},targetAnchor:'com',targetSpace:'local'}});
  s.addRule(source,{when:{kind:'worldStart'},then:setServoTargetAction({x:3,y:0,z:-(4)},{targetAnchor:'com'})});
  const captured=s.makeSpawnAction(source),saved=serializeScene(s.root);
  assert.deepEqual(serializeScene(deserializeScene(saved,name=>new Node(name))),saved);
  const w=new Node('World'),owner=new Node('Owner');w.addChild(owner);
  owner.rules=[{id:'spawn',when:{kind:'worldStart'},then:spawnAction(captured.template)}];runRules(w,[],true);
  const born=w.children.at(-1);assert.notEqual(born.id,'source');
  assert.equal(born.behaviors.physics.positionServo.targetAnchor,'com');assert.equal(born.rules[0].then.targetAnchor,'com');
  born.behaviors.physics.positionServo.targetAnchor='origin';
  assert.equal(captured.template.behaviors[0].positionServo.targetAnchor,'com');
});
test('old project without servo stays byte identical through load and movement',()=>{
  const w=new Node('World'),n=new Node('Old');w.id='world';n.id='old';w.addChild(n);
  n.behaviors={physics:copyBehavior({kind:'physics',gravityScale:0})};
  const saved=serializeScene(w),copy=deserializeScene(saved,name=>new Node(name));
  run({w},[1/60],100);run({w:copy},[1/60],100);
  assert.deepEqual(serializeScene(w),saved);assert.deepEqual(serializeScene(copy),saved);
});
