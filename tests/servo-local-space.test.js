/**
 * Parent-frame position servo regressions run in the ordinary CI node:test suite.
 * Only real movement, rules, codecs and spawn paths are exercised. Analytic marks
 * below are independent hand computations, not expectations made by the helper.
 * Fixed IDs and explicit schedules make replay deterministic and headless.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { copyBehavior, update, startMove } from '../src/systems/movement.js';
import { collectTouches } from '../src/systems/collision.js';
import { composeWorldTransform } from '../src/transform.js';
import { setServoTargetAction, setNodeServoTarget } from '../src/servo-actions.js';
import { runRules, spawnAction } from '../src/systems/rules.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, snapshotNode, validateProject } from '../editor/js/project.js';
const I=[1,0,0,1,0,0];
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,a+' != '+b);
const schedules=[[1/60],[1/240,1/30,1/90,1/60]];
/** Make detached fields exactly through the production physics validator. */
function servo(target={x:30,y:0,z:-(40)},extra={}) {
  return copyBehavior({kind:'physics',gravityScale:0,positionServo:{enabled:true,target,targetSpace:'local',...extra}});
}
function fixture(extra={}) {
  const w=new Node('World'),p=new Node('Parent'),n=new Node('Child');
  w.id='world';p.id='parent';n.id='child';w.addChild(p);p.addChild(n);
  n.behaviors={physics:servo(undefined,extra)};return {w,p,n};
}
/** Resolve actual downward tree geometry independently of servo steering. */
function point(root,n) {
  let answer;
  function visit(node,parent) {
    const m=composeWorldTransform(parent,node.transform);
    if (node === n) answer=[m[4],m[5]];
    for (const child of node.children) visit(child,m);
  }
  visit(root,I);assert.ok(answer,'node is attached');return answer;
}
function run(w,schedule,count=1400) {for(let i=0;i<count;i++)update(w,schedule[i%schedule.length]);}
for(const schedule of schedules) {
  for(const [name,pos,angle,scale,answer] of [
    ['translation',[10,20],0,[1,1],[13,24]],
    ['quarter turn',[10,20],Math.PI/2,[1,1],[6,23]],
    ['scale',[10,20],0,[2,3],[16,32]],
    ['full affine',[10,20],Math.PI/2,[2,3],[-2,26]],
    ['reflection',[10,20],Math.PI/2,[-2,3],[-2,14]]
  ]) test('local servo analytic '+name+' '+schedule,()=>{
    // Local (3,4): scale first, rotate second, translate last.
    const {w,p,n}=fixture({target:{x:3,y:0,z:-(4)}});
    Object.assign(p.transform.position,{x:pos[0],y:0,z:-(pos[1])});p.transform.rotation.y=angle;
    Object.assign(p.transform.scale,{x:scale[0],y:1,z:scale[1]});
    run(w,schedule);const q=point(w,n);near(q[0],answer[0]);near(q[1],answer[1]);
    near(n.transform.position.x,3);near((-n.transform.position.z),4);
  });
  test('local servo composes every ancestor including root '+schedule,()=>{
    const {w,p,n}=fixture({target:{x:3,y:0,z:-(4)}});
    Object.assign(w.transform.position,{x:7,y:0,z:-(-5)});w.transform.scale.x=2;
    Object.assign(p.transform.position,{x:10,y:0,z:-(20)});p.transform.rotation.y=Math.PI/2;
    Object.assign(p.transform.scale,{x:2,y:1,z:3});run(w,schedule);
    // Parent result (-2,26) then root (2*x+7,y-5) gives (3,21).
    near(point(w,n)[0],3);near(point(w,n)[1],21);
  });
  test('parentless local equals world byte for byte motion '+schedule,()=>{
    const a=new Node('Solo'),b=new Node('Solo');a.id=b.id='solo';
    a.behaviors={physics:servo()};b.behaviors={physics:servo(undefined,{targetSpace:'world'})};
    for(let i=0;i<1400;i++){const dt=schedule[i%schedule.length];update(a,dt);update(b,dt);
      assert.deepEqual(a.transform,b.transform);assert.deepEqual(a.behaviors.drift,b.behaviors.drift);}
    near(a.transform.position.x,30);near((-a.transform.position.z),40);
  });
  test('moving parent catches local mark within unchanged caps then holds '+schedule,()=>{
    const {w,p,n}=fixture();p.behaviors={drift:{kind:'drift',vx:35,vy:0,vz:-(-9)}};
    let old=[0,0],elapsed=0;
    for(let i=0;i<1600;i++) {const dt=schedule[i%schedule.length];elapsed+=dt;update(w,dt);
      const d=n.behaviors.drift;assert.ok(Math.hypot(d.vx,(-d.vz))<=120+1e-8);
      assert.ok(Math.hypot(d.vx-old[0],(-d.vz)-old[1])<=360*dt+1e-8);old=[d.vx,(-d.vz)];
    }
    near(n.transform.position.x,30);near((-n.transform.position.z),40);near(Math.hypot(...old),0);
    near(point(w,n)[0],35*elapsed+30);near(point(w,n)[1],-9*elapsed+40);
  });
  test('fast carry is not clamped and world correction cannot beat fast parent '+schedule,()=>{
    const a=fixture({target:{x:0,y:0,z:-(0)}}),b=fixture({target:{x:0,y:0,z:-(0)},targetSpace:'world'});
    for(const f of [a,b])f.p.behaviors={drift:{kind:'drift',vx:300,vy:0,vz:-(0)}};
    run(a.w,schedule,240);run(b.w,schedule,240);
    near(a.n.transform.position.x,0);near(a.n.behaviors.drift.vx,0);
    assert.ok(point(a.w,a.n)[0]>120);assert.ok(point(b.w,b.n)[0]>100);
    assert.ok(b.n.behaviors.drift.vx>=-120-1e-8);
    // Parent carry is not relative Drift. A caught local mark needs no fight.
    b.p.behaviors.drift.vx=0;run(b.w,schedule,3000);near(point(b.w,b.n)[0],0);
  });
  test('rotating parent carries an orbiting local mark and child chases '+schedule,()=>{
    const {w,p,n}=fixture({target:{x:30,y:0,z:-(0)}});
    p.behaviors={physics:copyBehavior({kind:'physics',angularResponse:true,spin:.6})};
    let elapsed=0;for(let i=0;i<1800;i++){const dt=schedule[i%schedule.length];elapsed+=dt;update(w,dt);}
    near(n.transform.position.x,30);near((-n.transform.position.z),0);
    near(point(w,n)[0],30*Math.cos(.6*elapsed));near(point(w,n)[1],30*Math.sin(.6*elapsed));
    near(p.behaviors.physics.spin,.6);assert.equal(n.behaviors.physics.spin,undefined);
  });
  test('absent and explicit world retain exact legacy motion '+schedule,()=>{
    const a=fixture({targetSpace:undefined}),b=fixture({targetSpace:'world'});
    delete a.n.behaviors.physics.positionServo.targetSpace;
    for(const f of [a,b]){f.p.transform.rotation.y=.3;f.p.transform.scale.x=2;
      f.p.behaviors={drift:{kind:'drift',vx:12,vy:0,vz:-(-3)}};f.w.gravity={x:2,y:0,z:-(8)};}
    for(let i=0;i<1000;i++){const dt=schedule[i%schedule.length];update(a.w,dt);update(b.w,dt);
      assert.deepEqual(a.n.transform,b.n.transform);assert.deepEqual(a.n.behaviors.drift,b.n.behaviors.drift);}
    assert.equal(Object.hasOwn(a.n.behaviors.physics.positionServo,'targetSpace'),false);
  });
  test('local deterministic replay and serialized continuation '+schedule,()=>{
    const {w,p}=fixture();p.behaviors={physics:copyBehavior({kind:'physics',angularResponse:true,spin:.2})};
    const saved=serializeScene(w),a=deserializeScene(saved,name=>new Node(name)),b=deserializeScene(saved,name=>new Node(name));
    for(let i=0;i<400;i++){const dt=schedule[i%schedule.length];update(a,dt);update(b,dt);assert.deepEqual(serializeScene(a),serializeScene(b));}
    const resumed=deserializeScene(serializeScene(a),name=>new Node(name));
    for(let i=0;i<200;i++){const dt=schedule[i%schedule.length];update(a,dt);update(resumed,dt);}
    assert.deepEqual(serializeScene(a),serializeScene(resumed));
  });
}
test('local target glides outrank steering then disabling releases retained Drift',()=>{
  const {w,n}=fixture();startMove(n,{kind:'moveTo',x:10,z:0,seconds:1,easing:'linear'});
  update(w,.5);near(n.transform.position.x,5);assert.equal(n.behaviors.drift,undefined);
  update(w,.5);near(n.transform.position.x,10);update(w,1/60);assert.ok(n.behaviors.drift.vx>0);
  const d={...n.behaviors.drift},before={...n.transform.position};n.behaviors.physics.positionServo.enabled=false;
  update(w,.1);assert.deepEqual(n.behaviors.drift,d);near(n.transform.position.x,before.x+d.vx*.1);near((-n.transform.position.z),(-before.z)+(-d.vz)*.1);
});
test('local servo yields to final collision authority',()=>{
  const {w,n}=fixture({target:{x:100,y:0,z:-(0)}});n.shape={kind:'rect',w:2,h:2,color:'#ffffff'};
  const wall=new Node('Wall');wall.shape={kind:'rect',w:2,h:100,color:'#ffffff'};wall.transform.position.x=40;w.addChild(wall);
  for(let i=0;i<900;i++){update(w,1/60);collectTouches(w,1/60);assert.ok(point(w,n)[0]<=38+1e-7);}
  assert.ok(point(w,n)[0]>37.9);
});
test('local servo singular parent retains once per live body warning',()=>{
  const {w,p,n}=fixture();p.transform.scale.x=0;const messages=[],old=console.warn;
  try{console.warn=m=>messages.push(m);run(w,[1/60],10);}finally{console.warn=old;}
  assert.deepEqual(messages,['Position servo: immovable node is a no-op.']);near(n.transform.position.x,0);
});
for(const bad of [null,'parent','LOCAL',1,{},false])test('invalid targetSpace rejects all authoring doors '+JSON.stringify(bad),()=>{
  assert.equal(servo(undefined,{targetSpace:bad}),null);
  assert.throws(()=>setServoTargetAction({x:1,y:0,z:-(2)},{targetSpace:bad}),/world or local targetSpace/);
  const s=createEditorState(),n=s.addNode('rect');const before=serializeScene(s.root);
  assert.equal(s.attachBehavior(n,{kind:'physics',positionServo:{target:{x:1,y:0,z:-(2)},targetSpace:bad}}),false);
  assert.deepEqual(serializeScene(s.root),before);
  const data=structuredClone(before);data.world.children[0].behaviors=[{kind:'physics',positionServo:{target:{x:1,y:0,z:-(2)},targetSpace:bad}}];
  assert.throws(()=>validateProject(data));
});
test('rules write explicit space in place preserve order settings and wait for next pass',()=>{
  const {w,p,n}=fixture();p.transform.position.x=200;const s=n.behaviors.physics.positionServo,keys=Object.keys(s);
  setNodeServoTarget(n,setServoTargetAction({x:4,y:0,z:-(0)}));assert.equal(s.targetSpace,'local');
  const savedSpeed=s.speed,savedStrength=s.strength;
  n.rules=[{id:'retarget',when:{kind:'worldStart'},then:setServoTargetAction({x:0,y:0,z:-(0)},{targetSpace:'world',on:true})}];
  runRules(w,[],true);assert.equal(n.behaviors.physics.positionServo,s);assert.deepEqual(Object.keys(s),keys);
  assert.equal(s.speed,savedSpeed);assert.equal(s.strength,savedStrength);assert.equal(s.targetSpace,'world');
  near(n.transform.position.x,0);assert.equal(n.behaviors.drift,undefined);update(w,.1);assert.ok(n.transform.position.x<0);
  const fresh=new Node('Fresh');fresh.behaviors={physics:copyBehavior({kind:'physics'})};
  setNodeServoTarget(fresh,setServoTargetAction({x:8,y:0,z:-(9)},{targetSpace:'local'}));
  assert.deepEqual(fresh.behaviors.physics.positionServo,{enabled:true,target:{x:8,y:0,z:-(9)},speed:120,strength:360,targetSpace:'local'});
});
test('capture births carry detached local marks into a different parent without ID remapping',()=>{
  const s=createEditorState(),source=s.addNode('rect');source.id='source';
  s.attachBehavior(source,{kind:'physics',positionServo:{enabled:true,target:{x:3,y:0,z:-(4)},targetSpace:'local'}});
  const child=new Node('Nested');child.id='nested';source.addChild(child);child.behaviors={physics:servo({x:2,y:0,z:-(0)})};
  const captured=s.makeSpawnAction(source),snap=snapshotNode(source),saved=serializeScene(s.root);
  const {w,p}=fixture();p.name='New frame';p.transform.position.x=100;p.transform.rotation.y=Math.PI/2;p.transform.scale.x=2;
  const owner=new Node('Owner');owner.id='owner';w.addChild(owner);
  owner.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(captured.template,{parent:{kind:'name',value:'New frame'}})}];
  runRules(w,[],true);const born=p.children.at(-1);assert.notEqual(born.id,'source');
  assert.equal(born.behaviors.physics.positionServo.targetSpace,'local');
  assert.notEqual(born.behaviors.physics.positionServo.target,captured.template.behaviors[0].positionServo.target);
  run(w,[1/60]);near(born.transform.position.x,3);near((-born.transform.position.z),4);
  // New parent maps (3,4) to (96,6); nested mark uses its newborn parent (2,0).
  near(point(w,born)[0],96);near(point(w,born)[1],6);near(born.children[0].transform.position.x,2);
  born.behaviors.physics.positionServo.target.x=90;
  for(const data of [captured.template,snap,saved.world.children[0]])near(data.behaviors[0].positionServo.target.x,3);
});
