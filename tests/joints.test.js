/**
 * Distance joint contracts run under the ordinary CI node:test discovery.
 * Every simulation uses deterministic 1/60-second inputs, real motion and
 * collision, hand-derived equilibrium lengths and no wall-clock scheduling.
 * Editor parity calls the same state API mounted by the actual joints panel.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { addJoint, setJoints, copyJoints, jointPoints, jointWarning, MAX_JOINTS, JOINT_CORRECTION, JOINT_ITERATIONS } from '../src/joints.js';
import { copyBehavior, update, startMove, setQueueDepthLimit, readQueueState } from '../src/systems/movement.js';
import { collectTouches } from '../src/systems/collision.js';
import { executeNodeAction, runRules, spawnAction, SPAWN_CAP } from '../src/systems/rules.js';
import { serializeScene, deserializeScene, snapshotNode, validateProject } from '../editor/js/project.js';
import { createEditorState } from '../editor/js/editor-state.js';
const near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<=e,a+' != '+b);
function body(id,x=0,y=0,mass=1) {
  const n=new Node(id);n.id=id;n.shape={kind:'circle',r:1,color:'#ffffff'};
  Object.assign(n.transform.position,{x,y});
  if(mass!==null)n.behaviors={physics:copyBehavior({kind:'physics',mass})};
  return n;
}
function world(...nodes) {const w=new Node('World');for(const n of nodes)w.addChild(n);return w;}
const step=w=>{update(w,1/60);return collectTouches(w,1/60);};
function run(w,n,observe=()=>{}) {for(let i=0;i<n;i++){step(w);observe(i);}}
const length=(w,j=w.joints[0])=>{const p=jointPoints(w,j);return Math.hypot(p.b.x-p.a.x,p.b.y-p.a.y);};
const joint=(w,kind='RIGID',extra={})=>addJoint(w,{name:'Link',kind,a:{nodeId:'a',x:0,y:0},b:{nodeId:'b',x:0,y:0},...extra});

test('rigid correction fraction, target and inverse mass are explicit',()=>{
  const a=body('a',0,0,1),b=body('b',20,0,3),w=world(a,b);
  joint(w,'RIGID',{distance:10});step(w);
  near(length(w),10+10*(1-JOINT_CORRECTION)**JOINT_ITERATIONS,1e-9);
  near(a.transform.position.x/(20-b.transform.position.x),3);
  run(w,120);near(length(w),10,1e-8);
});
test('rigid anchor pendulum swings and numerically settles without torque',()=>{
  const a=body('a',24,32),w=world(a);w.gravity={x:0,y:900};
  joint(w,'RIGID',{b:{x:0,y:0},distance:40});
  let min=24,max=-Infinity,late=0;
  run(w,7200,i=>{if(i<600){min=Math.min(min,a.transform.position.x);max=Math.max(max,a.transform.position.x);}
    if(i>6600)late=Math.max(late,Math.abs(a.transform.position.x));});
  assert.ok(min<-10&&max>10);assert.ok(late<0.1,'late amplitude '+late);near(length(w),40,1e-4);
  near(a.transform.rotation.z,0);
});
test('spring pair oscillates across target and converges with damping',()=>{
  const a=body('a'),b=body('b',20),w=world(a,b);joint(w,'SPRING',{distance:10,stiffness:30,damping:3});
  let min=20;run(w,900,()=>{min=Math.min(min,length(w));});
  assert.ok(min<9);near(length(w),10,1e-5);near(a.behaviors.drift.vx,0,1e-4);
});
test('spring to a nonphysics wall under gravity bounces and settles',()=>{
  const a=body('a',0,10),anchor=body('b',0,0,null),w=world(a,anchor);
  anchor.shape={kind:'rect',w:20,h:2,color:'#ffffff'};w.gravity={x:0,y:200};
  joint(w,'SPRING',{distance:20,stiffness:30,damping:3});
  let max=0;run(w,1200,()=>{max=Math.max(max,a.transform.position.y);});
  assert.ok(max>30);near(a.transform.position.y,20+200/30,1e-5);near(a.behaviors.drift.vy,0,1e-4);
  near(anchor.transform.position.y,0);assert.equal(anchor.behaviors,undefined);
});
test('spring compression into a wall resolves against the wall',()=>{
  const a=body('a',0,0),wall=body('wall',5,0,null),w=world(a,wall);
  wall.shape={kind:'rect',w:2,h:100,color:'#ffffff'};
  joint(w,'SPRING',{b:{x:20,y:0},distance:0,stiffness:30,damping:6});
  run(w,180);assert.ok(a.transform.position.x<=3+1e-8);near(wall.transform.position.x,5);
});
for(const kind of ['RIGID','SPRING'])test(kind+' joint does not suppress partner collision',()=>{
  const a=body('a'),b=body('b',3),w=world(a,b);joint(w,kind,{distance:0});
  run(w,120);assert.ok(length(w)>=2-1e-8);assert.equal(collectTouches(w).length,1);
});
test('nonphysics node is an immovable anchor',()=>{
  const a=body('a',10),b=body('b',0,0,null),w=world(a,b);
  joint(w,'RIGID',{distance:5});run(w,10);near(a.transform.position.x,5);near(b.transform.position.x,0);
});
test('same-body joint is warned, accepted and a complete no-op',()=>{
  const a=body('a',10),w=world(a);const j=joint(w,'SPRING',{b:{nodeId:'a',x:10,y:5},distance:100});
  assert.match(jointWarning(j),/no-op/);const before=JSON.stringify(a);run(w,12);assert.equal(JSON.stringify(a),before);
});
test('destroying an endpoint immediately retires its joint and movement',()=>{
  const a=body('a'),b=body('b',10),w=world(a,b);joint(w);step(w);
  startMove(a,{kind:'moveBy',easing:'linear',dx:10,dy:0,seconds:1});
  assert.equal(executeNodeAction(w,a,{kind:'destroy'}),1);assert.equal(w.joints.length,0);
  assert.equal(startMove(a,{kind:'moveBy',easing:'linear',dx:1,dy:0,seconds:1}),false);run(w,3);
});
test('despawned endpoint cannot rebind to a reused identity',()=>{
  const a=body('a'),b=body('b',10),w=world(a,b);joint(w);step(w);
  w.children.splice(1,1);w.addChild(body('b',50));step(w);assert.equal(w.joints.length,0);
});
test('cap rejects the next joint atomically',()=>{
  const w=world(body('a'),body('b',10));
  for(let i=0;i<MAX_JOINTS;i++)joint(w,'RIGID',{name:'Link '+i});
  const before=JSON.stringify(w.joints);assert.throws(()=>joint(w,'RIGID',{name:'Overflow'}),/64/);
  assert.equal(JSON.stringify(w.joints),before);
});
for(const key of ['distance','stiffness','damping'])for(const value of [NaN,Infinity,-Infinity,-1]) {
  test('reject nonfinite or negative '+key+' '+value,()=>{
    const w=world(body('a'),body('b',10));assert.throws(()=>joint(w,'SPRING',{[key]:value}));
    assert.equal(w.joints,undefined);
  });
}
test('offsets and spring parameters roundtrip and detach',()=>{
  const w=world(body('a'),body('b',20));joint(w,'SPRING',{a:{nodeId:'a',x:2,y:-3},b:{x:40,y:50},distance:9,stiffness:18,damping:2});
  const p=serializeScene(w),copy=deserializeScene(JSON.stringify(p),n=>new Node(n));
  assert.deepEqual(copy.joints,w.joints);assert.deepEqual(serializeScene(copy),p);
  copy.joints[0].a.x=90;assert.equal(w.joints[0].a.x,2);
});
test('local attachments use composed rotation, scale and ancestors',()=>{
  const parent=body('parent',100,200,null),a=body('a',10,0),w=world(parent);
  delete parent.shape;parent.transform.rotation.z=Math.PI/2;parent.transform.scale.x=2;parent.transform.scale.y=3;parent.addChild(a);
  const j=joint(w,'RIGID',{a:{nodeId:'a',x:2,y:3},b:{x:0,y:0}}),p=jointPoints(w,j);
  near(p.a.x,91);near(p.a.y,224);near(j.distance,Math.hypot(91,224));
});
test('absent joints preserve identical motion, collision and serialization',()=>{
  const a=body('a',0),b=body('b',20),w=world(a,b);a.behaviors.drift={kind:'drift',vx:5,vy:0};
  const other=deserializeScene(serializeScene(w),n=>new Node(n));setJoints(other,undefined);
  run(w,180);run(other,180);assert.deepEqual(serializeScene(w),serializeScene(other));
  assert.equal(Object.hasOwn(serializeScene(w),'joints'),false);assert.equal(Object.hasOwn(w,'joints'),false);
});
test('identical timestep sequences produce identical spring and rigid histories',()=>{
  function trial(){const w=world(body('a',0,0),body('b',20,0));joint(w,'SPRING',{distance:10});
    addJoint(w,{name:'Anchor',kind:'RIGID',a:{nodeId:'a',x:0,y:0},b:{x:0,y:-10},distance:10});
    w.gravity={x:0,y:30};const out=[];run(w,300,()=>out.push(JSON.stringify(serializeScene(w))));return out;}
  assert.deepEqual(trial(),trial());
});
test('editor and direct code share authoring validation and deletion retirement',()=>{
  const s=createEditorState(),a=s.addNode('circle',{x:0,y:0}),b=s.addNode('circle',{x:20,y:0});
  const definition={name:'Editor link',kind:'SPRING',a:{nodeId:a.id,x:2,y:3},b:{nodeId:b.id,x:0,y:0}};
  s.addJoint(definition);const clone=deserializeScene(serializeScene(s.root),n=>new Node(n));setJoints(clone,undefined);addJoint(clone,definition);
  assert.deepEqual(clone.joints,s.root.joints);assert.throws(()=>s.setJoints([{...s.root.joints[0],damping:Infinity}]));
  s.deleteNode(b);assert.equal(s.root.joints.length,0);
});
test('unknown references and invalid imported joints reject without mutation',()=>{
  const w=world(body('a'),body('b',10));joint(w);const p=serializeScene(w);p.joints[0].a.nodeId='missing';
  assert.throws(()=>validateProject(p),/endpoint/);assert.throws(()=>setJoints(w,p.joints),/endpoint/);assert.equal(w.joints[0].a.nodeId,'a');
});
test('queue cap still rejects in a jointed world and destroy skips owned waits',()=>{
  const a=body('a'),b=body('b',10),w=world(a,b);joint(w);setQueueDepthLimit(b,1);
  assert.equal(startMove(b,{kind:'moveBy',easing:'linear',dx:1,dy:0,seconds:0.1}),true);
  assert.equal(startMove(b,{kind:'moveBy',easing:'linear',dx:100,dy:0,seconds:1,queued:true},a),true);
  assert.equal(startMove(b,{kind:'moveBy',easing:'linear',dx:1,dy:0,seconds:1,queued:true}),false);
  executeNodeAction(w,a,{kind:'destroy'});run(w,60);assert.equal(readQueueState(b).channels.position.queued.length,0);
  assert.equal(readQueueState(b).channels.position.running,null);
});
test('spawn validation and lifetime cap remain active beside joints',()=>{
  const a=body('a'),w=world(a);joint(w,'RIGID',{b:{x:0,y:-10}});
  assert.throws(()=>spawnAction(snapshotNode(body('template')),{initialVelocity:{x:Infinity,y:0}}));
  a.rules=[{id:'spawn',when:{kind:'every',seconds:1/60},then:spawnAction(snapshotNode(body('template')), {initialVelocity:{x:1,y:0}})}];
  for(let i=0;i<SPAWN_CAP+2;i++)runRules(w,[],i===0,undefined,1/60);
  assert.equal(w.children.length,SPAWN_CAP+1);assert.equal(new Set(w.children.map(n=>n.id)).size,w.children.length);
});
test('optional copier preserves absence and detached defaults',()=>{
  assert.equal(copyJoints(undefined),undefined);const w=world(body('a'),body('b',10));const j=joint(w,'SPRING');
  assert.equal(j.stiffness,30);assert.equal(j.damping,6);near(j.distance,10);assert.deepEqual(copyJoints([j]),[j]);
});
