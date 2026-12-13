import { stringifyProjectData } from '../src/project-json.js';
/**
 * Distance joint contracts run under the ordinary CI node:test discovery.
 * Every simulation uses deterministic 1/60-second inputs, real motion and
 * collision, hand-derived equilibrium lengths and no wall-clock scheduling.
 * Editor parity calls the same state API mounted by the actual joints panel.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { addCollisionLayer, setCollisionFilter } from '../src/collision-layers.js';
import { Node } from '../src/node.js';
import { addJoint, setJoints, copyJoints, jointPoints, jointWarning, jointAxis, hingeAngles, solveDistanceJoints, MAX_JOINTS, JOINT_CORRECTION, JOINT_ITERATIONS } from '../src/joints.js';
import { copyBehavior, update, startMove, setQueueDepthLimit, readQueueState } from '../src/systems/movement.js';
import { collectTouches } from '../src/systems/collision.js';
import { executeNodeAction, runRules, spawnAction, SPAWN_CAP } from '../src/systems/rules.js';
import { serializeScene, deserializeScene, snapshotNode, validateProject } from '../editor/js/project.js';
import { createEditorState } from '../editor/js/editor-state.js';
const near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<=e,a+' != '+b);
function body(id,x=0,y=0,mass=1) {
  const n=new Node(id);n.id=id;n.shape={kind:'circle',r:1,color:'#ffffff'};
  Object.assign(n.transform.position,{x,y:0,z:y===0?0:-y});
  if(mass!==null)n.behaviors={physics:copyBehavior({kind:'physics',mass})};
  return n;
}
function world(...nodes) {const w=new Node('World');for(const n of nodes)w.addChild(n);return w;}
const step=w=>{update(w,1/60);return collectTouches(w,1/60);};
function run(w,n,observe=()=>{}) {for(let i=0;i<n;i++){step(w);observe(i);}}
const length=(w,j=w.joints[0])=>{const p=jointPoints(w,j);return Math.hypot(p.b.x-p.a.x,p.b.y-p.a.y);};
const joint=(w,kind='RIGID',extra={})=>addJoint(w,{name:'Link',kind,a:{nodeId:'a',x:0,y:0,z:0},b:{nodeId:'b',x:0,y:0,z:0},...extra});

test('rigid correction fraction, target and inverse mass are explicit',()=>{
  const a=body('a',0,0,1),b=body('b',20,0,3),w=world(a,b);
  joint(w,'RIGID',{distance:10});step(w);
  near(length(w),10+10*(1-JOINT_CORRECTION)**JOINT_ITERATIONS,1e-9);
  near(a.transform.position.x/(20-b.transform.position.x),3);
  run(w,120);near(length(w),10,1e-8);
});
test('rigid anchor pendulum swings and numerically settles without torque',()=>{
  const a=body('a',24,32),w=world(a);w.gravity={x:0,y:0,z:-(900)};
  joint(w,'RIGID',{b:{x:0,y:0,z:0},distance:40});
  let min=24,max=-Infinity,late=0;
  run(w,7200,i=>{if(i<600){min=Math.min(min,a.transform.position.x);max=Math.max(max,a.transform.position.x);}
    if(i>6600)late=Math.max(late,Math.abs(a.transform.position.x));});
  assert.ok(min<-10&&max>10);assert.ok(late<0.1,'late amplitude '+late);near(length(w),40,1e-4);
  near(a.transform.rotation.y,0);
});
test('spring pair oscillates across target and converges with damping',()=>{
  const a=body('a'),b=body('b',20),w=world(a,b);joint(w,'SPRING',{distance:10,stiffness:30,damping:3});
  let min=20;run(w,900,()=>{min=Math.min(min,length(w));});
  assert.ok(min<9);near(length(w),10,1e-5);near(a.behaviors.drift.vx,0,1e-4);
});
test('spring to a nonphysics wall under gravity bounces and settles',()=>{
  const a=body('a',0,10),anchor=body('b',0,0,null),w=world(a,anchor);
  anchor.shape={kind:'rect',w:20,h:2,color:'#ffffff'};w.gravity={x:0,y:0,z:-(200)};
  joint(w,'SPRING',{distance:20,stiffness:30,damping:3});
  let max=0;run(w,1200,()=>{max=Math.max(max,(-a.transform.position.z));});
  assert.ok(max>30);near((-a.transform.position.z),20+200/30,1e-5);near((-a.behaviors.drift.vz),0,1e-4);
  near((-anchor.transform.position.z),0);assert.equal(anchor.behaviors,undefined);
});
test('spring compression into a wall resolves against the wall',()=>{
  const a=body('a',0,0),wall=body('wall',5,0,null),w=world(a,wall);
  wall.shape={kind:'rect',w:2,h:100,color:'#ffffff'};
  joint(w,'SPRING',{b:{x:20,y:0,z:0},distance:0,stiffness:30,damping:6});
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
  const a=body('a',10),w=world(a);const j=joint(w,'SPRING',{b:{nodeId:'a',x:10,y:0,z:-(5)},distance:100});
  assert.match(jointWarning(j),/no-op/);const before=JSON.stringify(a);run(w,12);assert.equal(JSON.stringify(a),before);
});
test('destroying an endpoint immediately retires its joint and movement',()=>{
  const a=body('a'),b=body('b',10),w=world(a,b);joint(w);step(w);
  startMove(a,{kind:'moveBy',easing:'linear',dx:10,dz:0,seconds:1});
  assert.equal(executeNodeAction(w,a,{kind:'destroy'}),1);assert.equal(w.joints.length,0);
  assert.equal(startMove(a,{kind:'moveBy',easing:'linear',dx:1,dz:0,seconds:1}),false);run(w,3);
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
  const w=world(body('a'),body('b',20));joint(w,'SPRING',{a:{nodeId:'a',x:2,y:0,z:-(-3)},b:{x:40,y:0,z:-(50)},distance:9,stiffness:18,damping:2});
  const p=serializeScene(w),copy=deserializeScene(JSON.stringify(p),n=>new Node(n));
  assert.deepEqual(copy.joints,w.joints);assert.deepEqual(serializeScene(copy),p);
  copy.joints[0].a.x=90;assert.equal(w.joints[0].a.x,2);
});
test('local attachments use composed rotation, scale and ancestors',()=>{
  const parent=body('parent',100,200,null),a=body('a',10,0),w=world(parent);
  delete parent.shape;parent.transform.rotation.y=Math.PI/2;parent.transform.scale.x=2;parent.transform.scale.z=3;parent.addChild(a);
  const j=joint(w,'RIGID',{a:{nodeId:'a',x:2,y:0,z:-(3)},b:{x:0,y:0,z:0}}),p=jointPoints(w,j);
  near(p.a.x,91);near(p.a.y,224);near(j.distance,Math.hypot(91,224));
});
test('absent joints preserve identical motion, collision and serialization',()=>{
  const a=body('a',0),b=body('b',20),w=world(a,b);a.behaviors.drift={kind:'drift',vx:5,vy:0,vz:0};
  const other=deserializeScene(serializeScene(w),n=>new Node(n));setJoints(other,undefined);
  run(w,180);run(other,180);assert.deepEqual(serializeScene(w),serializeScene(other));
  assert.equal(Object.hasOwn(serializeScene(w),'joints'),false);assert.equal(Object.hasOwn(w,'joints'),false);
});
test('identical timestep sequences produce identical spring and rigid histories',()=>{
  function trial(){const w=world(body('a',0,0),body('b',20,0));joint(w,'SPRING',{distance:10});
    addJoint(w,{name:'Anchor',kind:'RIGID',a:{nodeId:'a',x:0,y:0,z:0},b:{x:0,y:0,z:-(-10)},distance:10});
    w.gravity={x:0,y:0,z:-(30)};const out=[];run(w,300,()=>out.push(JSON.stringify(serializeScene(w))));return out;}
  assert.deepEqual(trial(),trial());
});
test('editor and direct code share authoring validation and deletion retirement',()=>{
  const s=createEditorState(),a=s.addNode('circle',{x:0,y:0}),b=s.addNode('circle',{x:20,y:0});
  const definition={name:'Editor link',kind:'SPRING',a:{nodeId:a.id,x:2,y:0,z:-(3)},b:{nodeId:b.id,x:0,y:0,z:0}};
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
  assert.equal(startMove(b,{kind:'moveBy',easing:'linear',dx:1,dz:0,seconds:0.1}),true);
  assert.equal(startMove(b,{kind:'moveBy',easing:'linear',dx:100,dz:0,seconds:1,queued:true},a),true);
  assert.equal(startMove(b,{kind:'moveBy',easing:'linear',dx:1,dz:0,seconds:1,queued:true}),false);
  executeNodeAction(w,a,{kind:'destroy'});run(w,60);assert.equal(readQueueState(b).channels.position.queued.length,0);
  assert.equal(readQueueState(b).channels.position.running,null);
});
test('spawn validation and lifetime cap remain active beside joints',()=>{
  const a=body('a'),w=world(a);joint(w,'RIGID',{b:{x:0,y:0,z:-(-10)}});
  assert.throws(()=>spawnAction(snapshotNode(body('template')),{initialVelocity:{x:Infinity,y:0,z:0}}));
  a.rules=[{id:'spawn',when:{kind:'every',seconds:1/60},then:spawnAction(snapshotNode(body('template')), {initialVelocity:{x:1,y:0,z:0}})}];
  for(let i=0;i<SPAWN_CAP+2;i++)runRules(w,[],i===0,undefined,1/60);
  assert.equal(w.children.length,SPAWN_CAP+1);assert.equal(new Set(w.children.map(n=>n.id)).size,w.children.length);
});
test('optional copier preserves absence and detached defaults',()=>{
  assert.equal(copyJoints(undefined),undefined);const w=world(body('a'),body('b',10));const j=joint(w,'SPRING');
  assert.equal(j.stiffness,30);assert.equal(j.damping,6);near(j.distance,10);assert.deepEqual(copyJoints([j]),[j]);
});

/** Slider contracts exercise the real shared passes, never a substitute solver. */
const slider=(w,extra={})=>addJoint(w,{name:'Rail',kind:'SLIDER',
  a:{x:0,y:0,z:0},b:{nodeId:'b',x:0,y:0,z:0},...extra});
const travel=(w,j=w.joints[0])=>{const p=jointPoints(w,j),u=jointAxis(w,j);
  return (p.b.x-p.a.x)*u.x+(p.b.y-p.a.y)*u.y;};

test('slider rigid corrects perpendicular drift by eight partial visits and leaves axial travel free',()=>{
  const b=body('b',10,10),w=world(b);b.behaviors.drift={kind:'drift',vx:6,vy:0,vz:-(9)};slider(w);step(w);
  near(b.transform.position.x,10.1);near((-b.transform.position.z),10.15*0.2**8,1e-10);
  assert.ok((-b.transform.position.z)>0,'partial projection must not claim zero error');
  near(b.behaviors.drift.vx,6);near((-b.behaviors.drift.vz),0);
});
test('slider rigid inverse mass moves the lighter endpoint three times farther',()=>{
  const a=body('a',0,0,1),b=body('b',20,10,3),w=world(a,b);
  slider(w,{a:{nodeId:'a',x:0,y:0,z:0}});step(w);
  near((-a.transform.position.z),3*(10-(-b.transform.position.z)));
  near((-b.transform.position.z)-(-a.transform.position.z),10*0.2**8,1e-9);
  near(a.transform.position.x,0);near(b.transform.position.x,20);
});
test('slider world diagonal rail carries gravity freely down to an inelastic stop',()=>{
  const b=body('b'),w=world(b);w.gravity={x:0,y:0,z:-(120)};
  slider(w,{axis:{x:1,y:0,z:-(1)},minTravel:0,maxTravel:30});
  step(w);assert.ok(b.transform.position.x>0&&(-b.transform.position.z)>0);
  run(w,600);near(travel(w),30);near(b.transform.position.x,30/Math.SQRT2,1e-5);
  near((-b.transform.position.z),30/Math.SQRT2,1e-5);near(b.behaviors.drift.vx,0,1e-5);near((-b.behaviors.drift.vz),0,1e-5);
});
test('slider spring crosses the rail and converges while axial Drift remains free',()=>{
  const b=body('b',10,12),w=world(b);b.behaviors.drift={kind:'drift',vx:2,vy:0,vz:0};
  slider(w,{mode:'SPRING',stiffness:30,damping:3});let low=Infinity;
  run(w,1200,()=>{low=Math.min(low,(-b.transform.position.z));});
  assert.ok(low<-1);near((-b.transform.position.z),0,1e-6);near((-b.behaviors.drift.vz),0,1e-6);
  near(b.transform.position.x,50,1e-8);near(b.behaviors.drift.vx,2);
});
for(const mode of ['RIGID','SPRING'])for(const sign of [-1,1])test('slider '+mode+' clamps '+(sign<0?'minimum':'maximum')+' and admits inward Drift',()=>{
  const b=body('b',sign*20),w=world(b);b.behaviors.drift={kind:'drift',vx:sign*6,vy:0,vz:0};
  slider(w,{mode,minTravel:-5,maxTravel:5});step(w);near(b.transform.position.x,sign*5);near(b.behaviors.drift.vx,0);
  b.behaviors.drift.vx=-sign*6;step(w);near(b.transform.position.x,sign*4.9);near(b.behaviors.drift.vx,-sign*6);
});
test('slider equal limits pin axial travel without a motor or bounce',()=>{
  const b=body('b',20,5),w=world(b);slider(w,{minTravel:3,maxTravel:3});step(w);near(travel(w),3);
});
test('slider node rail follows composed anchor rotation reflection scale and local offset',()=>{
  const parent=body('parent',100,200,null),a=body('a',0,0,null),b=body('b',120,210),w=world(parent,b);
  delete parent.shape;delete a.shape;parent.addChild(a);parent.transform.scale.x=-2;
  const j=slider(w,{a:{nodeId:'a',x:2,y:0,z:0}});near(jointAxis(w,j).x,-1);step(w);near((-b.transform.position.z),200,1e-4);
  parent.transform.rotation.y=Math.PI/2;step(w);
  near(jointAxis(w,j).x,0);near(jointAxis(w,j).y,-1);near(jointPoints(w,j).a.y,196);
  near(b.transform.position.x,100,1e-4);near(a.transform.position.x,0);
});
for(const mode of ['RIGID','SPRING'])test('slider '+mode+' rail cannot pull through a wall',()=>{
  const b=body('b'),wall=body('wall',0,5,null),w=world(b,wall);wall.shape={kind:'rect',w:100,h:2,color:'#ffffff'};
  slider(w,{mode,a:{x:0,y:0,z:-(20)}});run(w,240);
  assert.ok((-b.transform.position.z)<=3+1e-8);near((-wall.transform.position.z),5);
  assert.ok(Math.abs((-b.transform.position.z)-20)>10,'wall retains final authority');
});
for(const mode of ['RIGID','SPRING'])test('slider '+mode+' partners still collide',()=>{
  const a=body('a'),b=body('b',3),w=world(a,b);slider(w,{mode,a:{nodeId:'a',x:0,y:0,z:0},maxTravel:0});
  const pairs=step(w);assert.ok(pairs.some(([x,y])=>x===a&&y===b));near(length(w),2);
});
for(const mode of ['RIGID','SPRING'])test('slider '+mode+' same-body is legal warned and inert',()=>{
  const b=body('b',20,10),w=world(b);const j=slider(w,{mode,a:{nodeId:'b',x:10,y:0,z:-(20)},minTravel:100});
  assert.match(jointWarning(j,w),/no-op/);const before=serializeScene(w);run(w,30);assert.deepEqual(serializeScene(w),before);
});
test('slider destroy and detached identity reuse retire instead of rebinding',()=>{
  const b=body('b',20),w=world(b);slider(w);step(w);executeNodeAction(w,b,{kind:'destroy'});assert.equal(w.joints.length,0);
  const c=body('b',30);w.addChild(c);slider(w);step(w);w.children=w.children.filter(n=>n!==c);w.addChild(body('b',30));step(w);
  assert.equal(w.joints.length,0);
});
test('sliders and distance joints share the sixty-four-entry atomic cap',()=>{
  const w=world(body('a'),body('b',10));
  for(let i=0;i<MAX_JOINTS;i++)i%2?slider(w,{name:'Rail '+i}):joint(w,'RIGID',{name:'Link '+i});
  const before=JSON.stringify(w.joints);assert.throws(()=>slider(w,{name:'Overflow'}),/64/);assert.equal(JSON.stringify(w.joints),before);
});
for(const axis of [{x:0,y:0,z:0},{x:Infinity,y:0,z:-(1)},{x:NaN,y:0,z:0},{x:1,y:0,z:-(-Infinity)},{x:'1',y:0,z:0}])test('slider rejects invalid authored axis '+JSON.stringify(axis),()=>{
  const w=world(body('b'));assert.throws(()=>slider(w,{axis}),/axis/);assert.equal(w.joints,undefined);
});
for(const key of ['stiffness','damping','minTravel','maxTravel'])for(const value of [NaN,Infinity,-Infinity])test('slider rejects nonfinite '+key+' '+value,()=>{
  const w=world(body('b'));assert.throws(()=>slider(w,{mode:'SPRING',[key]:value}));assert.equal(w.joints,undefined);
});
test('slider rejects inverted limits negative spring constants and invalid modes',()=>{
  const w=world(body('b'));for(const extra of [{minTravel:2,maxTravel:1},{stiffness:-1},{damping:-1},{mode:'MOTOR'}])assert.throws(()=>slider(w,extra));
});
test('slider composed zero axis warns suspends and resumes after transform recovery',()=>{
  const a=body('a',0,0,null),b=body('b',10,20),w=world(a,b);delete a.shape;
  const j=slider(w,{a:{nodeId:'a',x:0,y:0,z:0}});a.transform.scale.x=0;
  assert.equal(jointAxis(w,j),null);assert.match(jointWarning(j,w),/suspended/);step(w);near((-b.transform.position.z),20);
  a.transform.scale.x=1;step(w);near((-b.transform.position.z),20*0.2**8);assert.equal(jointWarning(j,w),'');
});
for(const mode of ['RIGID','SPRING'])test('slider '+mode+' codec preserves axes signed limits offsets and spring parameters',()=>{
  const w=world(body('b'));slider(w,{mode,axis:{x:2,y:0,z:-(-3)},a:{x:5,y:0,z:-(6)},b:{nodeId:'b',x:7,y:0,z:-(-8)},minTravel:-20,maxTravel:40,stiffness:18,damping:2});
  const p=serializeScene(w),c=deserializeScene(stringifyProjectData(p),n=>new Node(n));assert.deepEqual(serializeScene(c),p);assert.deepEqual(c.joints,w.joints);
  c.joints[0].axis.x=99;assert.equal(w.joints[0].axis.x,2);/* The coordinated public boundary publishes canonical 18. */ assert.equal(p.schemaVersion, 18);
  const invalid=structuredClone(p);invalid.joints[0].axis.x=null;assert.throws(()=>validateProject(invalid));
});
test('slider absent limits and default local X remain absent and explicit as intended',()=>{
  const w=world(body('b'));const j=slider(w);assert.deepEqual(j.axis,{x:1,y:0,z:0});assert.equal(j.mode,'RIGID');
  for(const key of ['distance','minTravel','maxTravel','stiffness','damping'])assert.equal(Object.hasOwn(j,key),false);
  assert.deepEqual(copyJoints([j]),[j]);
});
test('slider editor and code parity include invalid admission and deletion retirement',()=>{
  const s=createEditorState(),b=s.addNode('circle',{x:20,y:30});
  const definition={name:'Editor rail',kind:'SLIDER',mode:'SPRING',a:{x:0,y:0,z:0},b:{nodeId:b.id,x:2,y:0,z:-(3)},axis:{x:1,y:0,z:-(1)},minTravel:-5,maxTravel:60,stiffness:20,damping:3};
  s.addJoint(definition);const c=deserializeScene(serializeScene(s.root),n=>new Node(n));setJoints(c,undefined);addJoint(c,definition);assert.deepEqual(c.joints,s.root.joints);
  assert.throws(()=>s.setJoints([{...s.root.joints[0],axis:{x:0,y:0,z:0}}]));s.deleteNode(b);assert.equal(s.root.joints.length,0);
});
test('slider queue caps and destroy retirement preserve waiting-owner semantics',()=>{
  const a=body('a'),b=body('b',20),w=world(a,b);slider(w,{a:{nodeId:'a',x:0,y:0,z:0}});setQueueDepthLimit(b,1);
  const move={kind:'moveBy',easing:'linear',dx:1,dz:0,seconds:0.1};startMove(b,move);
  assert.equal(startMove(b,{...move,queued:true},a),true);assert.equal(startMove(b,{...move,queued:true}),false);
  executeNodeAction(w,a,{kind:'destroy'});run(w,60);assert.equal(w.joints.length,0);assert.equal(readQueueState(b).channels.position.running,null);
});
test('slider repeated variable timestep histories are deterministic',()=>{
  function trial(){const w=world(body('b',10,12));slider(w,{mode:'SPRING',axis:{x:1,y:0,z:-(1)},minTravel:-5,maxTravel:30});w.gravity={x:0,y:0,z:-(20)};
    const out=[];for(let i=0;i<180;i++){const dt=[1/60,1/120,1/50][i%3];update(w,dt);collectTouches(w,dt);out.push(JSON.stringify(serializeScene(w)));}return out;}
  assert.deepEqual(trial(),trial());
});

/**
 * Hinge regressions run in the same headless CI suite as collision and rules.
 * Fixtures deliberately put the door origin at the pin; offset-origin tests
 * assert the documented correction torque without promising a COM solver.
 */
const hinge=(w,extra={})=>addJoint(w,{name:'Pin',kind:'HINGE',
  a:{x:0,y:0,z:0},b:{nodeId:'b',x:0,y:0,z:0},...extra});
const angular=(n,spin=0)=>{Object.assign(n.behaviors.physics,{angularResponse:true,spin});return n;};

for(const sign of [-1,1])test('hinged door struck off center swings in correct direction '+sign,()=>{
  const b=angular(body('b')),s=body('striker',-1.5,sign*4),w=world(b,s);
  b.shape={kind:'rect',w:2,h:12,color:'#ffffff'};
  s.behaviors.drift={kind:'drift',vx:60,vy:0,vz:0};hinge(w);
  step(w);assert.ok(b.behaviors.physics.spin*sign<0);
  step(w);assert.ok(b.transform.rotation.y*sign<0);
});
test('hinge holds anchors under load while origin-centered free spin continues',()=>{
  const b=angular(body('b'),2),w=world(b);w.gravity={x:120,y:0,z:-(300)};hinge(w);
  run(w,120);assert.ok(length(w)<0.00001);near(b.transform.rotation.y,4,1e-10);
});
for(const enabled of [false,true])for(const sign of [-1,1])test('hinge correction torque opt-in '+enabled+' direction '+sign,()=>{
  const b=body('b',0,sign*3),w=world(b);b.behaviors.physics.angularResponse=enabled;
  hinge(w,{b:{nodeId:'b',x:2,y:0,z:0}});solveDistanceJoints(w,1/60);
  near(length(w),Math.hypot(2,3)*0.2**8,1e-10);
  if(enabled){assert.ok(b.behaviors.physics.spin*sign<0);assert.ok(Math.abs(b.behaviors.physics.spin)<=20);}
  else assert.equal(b.behaviors.physics.spin,undefined);
});
for(const kind of ['RIGID','SPRING','SLIDER'])test('offset '+kind+' remains torque-free with angular endpoints',()=>{
  const b=angular(body('b',0,5)),w=world(b);
  addJoint(w,{name:'Legacy',kind,a:{x:0,y:0,z:0},b:{nodeId:'b',x:2,y:0,z:0},distance:0});
  run(w,20);near(b.behaviors.physics.spin,0);near(b.transform.rotation.y,0);
});
test('free hinge preserves unconstrained unwrapped spin over multiple turns',()=>{
  const b=angular(body('b'),7),w=world(b);const j=hinge(w);run(w,240);
  near(b.transform.rotation.y,28,1e-10);near(b.behaviors.physics.spin,7);
  assert.equal(j.minAngle,undefined);assert.equal(j.maxAngle,undefined);
});
for(const sign of [-1,1])test('hinge bound clamps outward and admits inward '+sign,()=>{
  const b=angular(body('b'),sign*3),w=world(b);const j=hinge(w,{minAngle:-30,maxAngle:30});
  run(w,90);near(hingeAngles(w,j).angle,sign*Math.PI/6);near(b.behaviors.physics.spin,0);
  b.behaviors.physics.spin=-sign*2;step(w);
  near(hingeAngles(w,j).angle,sign*(Math.PI/6-2/60));near(b.behaviors.physics.spin,-sign*2);
});
test('equal hinge bounds intentionally lock without bounce or motor',()=>{
  const b=angular(body('b'),5),w=world(b);const j=hinge(w,{minAngle:0,maxAngle:0});
  run(w,120);near(hingeAngles(w,j).angle,0);near(b.behaviors.physics.spin,0);
});
test('hinge limits are relative to authored pose before first movement',()=>{
  const b=angular(body('b'),4),w=world(b);b.transform.rotation.y=1.2;
  const j=hinge(w,{minAngle:0,maxAngle:45});near(j.referenceAngle,1.2);
  run(w,120);near(b.transform.rotation.y,1.2+Math.PI/4);near(hingeAngles(w,j).angle,Math.PI/4);
});
test('hinge offsets compose parent rotation scale and local rotation at every solve',()=>{
  const parent=body('parent',100,200,null),b=body('b',10,0),w=world(parent);delete parent.shape;
  parent.transform.rotation.y=Math.PI/2;parent.transform.scale.x=2;parent.transform.scale.z=3;
  parent.addChild(b);b.transform.rotation.y=Math.PI/2;
  const j=hinge(w,{a:{x:94,y:0,z:-(220)},b:{nodeId:'b',x:2,y:0,z:0}});
  near(length(w,j),0);b.transform.position.z=-(4);solveDistanceJoints(w,1/60);
  near(length(w,j),12*0.2**8,1e-8);
});
test('two angular hinge endpoints share locked turn and spin by inertia',()=>{
  const a=angular(body('a',0,0,1)),b=angular(body('b',0,0,3)),w=world(a,b);
  hinge(w,{a:{nodeId:'a',x:0,y:0,z:0},minAngle:0,maxAngle:0});
  b.transform.rotation.y=1;b.behaviors.physics.spin=4;solveDistanceJoints(w,1/60);
  near(a.transform.rotation.y,0.75);near(b.transform.rotation.y,0.75);
  near(a.behaviors.physics.spin,3);near(b.behaviors.physics.spin,3);
});
test('hinge nonphysics endpoint stays fixed and absorbs limit reaction',()=>{
  const a=body('a',10,20,null),b=angular(body('b',10,20),3),w=world(a,b);
  const before=JSON.stringify(a);hinge(w,{a:{nodeId:'a',x:0,y:0,z:0},minAngle:0,maxAngle:0});
  run(w,20);assert.equal(JSON.stringify(a),before);near(b.behaviors.physics.spin,0);
});
for(const same of [true,false])test('hinge warned inert endpoint pair '+same,()=>{
  const a=body('a',10,20,null),b=body('b',30,40,null),w=world(a,b);
  const j=hinge(w,{a:{nodeId:'a',x:0,y:0,z:0},b:{nodeId:same?'a':'b',x:3,y:0,z:-(2)}});
  assert.match(jointWarning(j,w),/no-op/);const before=serializeScene(w);run(w,10);assert.deepEqual(serializeScene(w),before);
});
test('hinges distance and sliders share one atomic sixty-four cap',()=>{
  const w=world(body('a'),body('b',10));
  for(let i=0;i<64;i++)addJoint(w,{name:'Mixed '+i,kind:['HINGE','RIGID','SLIDER'][i%3],a:{nodeId:'a'},b:{nodeId:'b'}});
  const before=JSON.stringify(w.joints);assert.throws(()=>hinge(w),/64/);assert.equal(JSON.stringify(w.joints),before);
});
test('hinge destroy and replaced identity retire with no resurrection',()=>{
  const b=body('b'),w=world(b);hinge(w);step(w);executeNodeAction(w,b,{kind:'destroy'});assert.equal(w.joints.length,0);
  const c=body('b');w.addChild(c);hinge(w);step(w);w.children=[];w.addChild(body('b'));step(w);assert.equal(w.joints.length,0);
});
test('hinge codec snapshots and template records roundtrip authored radians',()=>{
  const b=angular(body('b')),w=world(b);b.transform.rotation.y=0.3;hinge(w,{minAngle:-10,maxAngle:50});
  const p=serializeScene(w),c=deserializeScene(stringifyProjectData(p),n=>new Node(n));
  assert.deepEqual(serializeScene(c),p);assert.deepEqual(copyJoints(c.joints),w.joints);
  assert.deepEqual(snapshotNode(c.children[0]),snapshotNode(b));
  const template=spawnAction(snapshotNode(b));assert.deepEqual(template.template,snapshotNode(b));
  /* The coordinated public boundary publishes canonical 18. */ assert.equal(p.schemaVersion, 18);near(c.joints[0].maxAngle,50*Math.PI/180);
});
for(const extra of [{minAngle:10,maxAngle:-10},{mode:'SPRING'},{minAngle:Infinity},{maxAngle:NaN},{minAngle:'2'}])test('hinge rejects invalid authoring '+JSON.stringify(extra),()=>{
  const w=world(body('b'));assert.throws(()=>hinge(w,extra));assert.equal(w.joints,undefined);
});
test('hinge collisions retain final positional authority over the pin',()=>{
  const b=angular(body('b')),wall=body('wall',0,0,null),w=world(b,wall);wall.shape={kind:'rect',w:100,h:2,color:'#ffffff'};
  hinge(w);step(w);assert.ok(length(w)>1);near((-wall.transform.position.z),0);assert.equal(collectTouches(w).length,1);
});
test('hinge code and editor state use the same validation and deletion retirement',()=>{
  const s=createEditorState(),b=s.addNode('circle',{x:20,y:30});
  const d={name:'Door',kind:'HINGE',a:{x:20,y:0,z:-(30)},b:{nodeId:b.id},minAngle:-20,maxAngle:70};
  s.addJoint(d);const c=deserializeScene(serializeScene(s.root),n=>new Node(n));setJoints(c,undefined);addJoint(c,d);
  assert.deepEqual(c.joints,s.root.joints);assert.throws(()=>s.setJoints([{...s.root.joints[0],minAngle:2,maxAngle:1}]));
  s.deleteNode(b);assert.equal(s.root.joints.length,0);
});
test('hinge deterministic variable-step replay preserves serialized histories',()=>{
  function trial(){const b=angular(body('b'),2),w=world(b);hinge(w,{minAngle:-10,maxAngle:30});w.gravity={x:15,y:0,z:-(20)};
    return [1/60,1/30,0,1/120,0.2,1/60,1/60].map(dt=>{update(w,dt);collectTouches(w,dt);return JSON.stringify(serializeScene(w));});}
  assert.deepEqual(trial(),trial());
});
test('hinge world retains queue and spawn protections and sensor gates',()=>{
  const b=angular(body('b')),w=world(b);hinge(w);setQueueDepthLimit(b,0);
  assert.equal(startMove(b,{kind:'moveBy',dx:1,dz:0,seconds:1,queued:true}),false);
  assert.throws(()=>spawnAction(snapshotNode(b),{initialVelocity:{x:Infinity,y:0,z:0}}));
  const sensor=body('sensor');sensor.behaviors.physics.sensor=true;w.addChild(sensor);step(w);near(length(w),0);
  executeNodeAction(w,b,{kind:'destroy'});assert.equal(w.joints.length,0);
});

/** Hinge projection never bypasses contact admission or one-way response gates. */
for(const admitted of [false,true])test('hinge preserves mutual layer permission '+admitted,()=>{
  const b=angular(body('b')),wall=body('wall',1,0,null),w=world(b,wall);hinge(w);
  addCollisionLayer(w,'Door');addCollisionLayer(w,'Wall');
  setCollisionFilter(b,{collisionLayer:'Door',collidesWithLayers:['Wall']});
  setCollisionFilter(wall,{collisionLayer:'Wall',collidesWithLayers:admitted?['Door']:['Wall']});
  const pairs=step(w);assert.equal(pairs.length,admitted?1:0);
  near(b.transform.position.x,admitted?-1:0);near(wall.transform.position.x,1);
});
for(const side of [-1,1])test('hinged body respects one-way platform side '+side,()=>{
  // Begin clear of the plane, then let the hinge pull into it this frame.
  // Initially penetrating one-way shapes deliberately do not invent support.
  const b=angular(body('b',0,side*3)),floor=body('floor',0,0,null),w=world(b,floor);
  floor.shape={kind:'rect',w:20,h:2,color:'#ffffff'};
  floor.collisionParts=[{x:0,y:0,w:20,h:2,oneWay:true}];
  hinge(w,{a:{x:0,y:0,z:-(side*1.5)}});step(w);
  near((-b.transform.position.z),side<0?-2:1.5);near((-floor.transform.position.z),0);
});


/**
 * Motor contracts execute in ordinary CI, using the production movement,
 * collision, codec and editor-state APIs. No timers or stand-in solver are used.
 * Origin-centered fixtures isolate the speed servo from anchor-correction torque.
 */
const motor=(w,extra={})=>hinge(w,{motorEnabled:true,motorSpeed:90,...extra});
for(const sign of [-1,1])test('motor accelerates to signed target and holds '+sign,()=>{
  const b=angular(body('b')),w=world(b);motor(w,{motorSpeed:sign*90});
  for(let i=1;i<=120;i++){
    step(w);near(b.behaviors.physics.spin,sign*Math.min(i*6,90)*Math.PI/180,1e-10);
  }
  assert.ok(b.transform.rotation.y*sign>2);
  near(b.transform.position.x,0);near((-b.transform.position.z),0);
});
for(const sign of [-1,1])test('motor strength caps relative acceleration '+sign,()=>{
  const b=angular(body('b')),w=world(b);motor(w,{motorSpeed:sign*180,motorStrength:30});
  for(let i=1;i<=60;i++){step(w);near(b.behaviors.physics.spin,sign*i*0.5*Math.PI/180,1e-10);}
});
test('motor shares angular change by inverse origin inertia',()=>{
  const a=angular(body('a',0,0,1)),b=angular(body('b',0,0,3)),w=world(a,b);
  a.behaviors.physics.sensor=true;b.behaviors.physics.sensor=true;
  motor(w,{a:{nodeId:'a'},motorSpeed:120,motorStrength:60});step(w);
  near(a.behaviors.physics.spin,-0.75*Math.PI/180);near(b.behaviors.physics.spin,0.25*Math.PI/180);
  run(w,150);near(b.behaviors.physics.spin-a.behaviors.physics.spin,120*Math.PI/180);
});
for(const partner of ['world','nonphysics','angular-off'])test('motor full reaction with '+partner,()=>{
  const a=body('a',0,0,partner==='nonphysics'?null:3),b=angular(body('b')),w=world(a,b);
  if(a.behaviors?.physics)a.behaviors.physics.sensor=true;b.behaviors.physics.sensor=true;
  motor(w,{a:partner==='world'?{x:0,y:0,z:0}:{nodeId:'a'},motorStrength:60});step(w);
  near(b.behaviors.physics.spin,Math.PI/180);near(a.transform.rotation.y,0);
  assert.equal(a.behaviors?.physics?.spin,undefined);
});
for(const sign of [-1,1])test('motor limit holds without jitter and reverses inward '+sign,()=>{
  const b=angular(body('b')),w=world(b);motor(w,{motorSpeed:sign*90,minAngle:-30,maxAngle:30});
  run(w,120);const at=b.transform.rotation.y;
  near(at,sign*Math.PI/6);near(b.behaviors.physics.spin,0);
  run(w,600,()=>{assert.equal(b.transform.rotation.y,at);near(b.behaviors.physics.spin,0);});
  setJoints(w,[{...w.joints[0],motorSpeed:-sign*Math.PI/2}]);step(w);
  assert.ok((b.transform.rotation.y-at)*sign<0);assert.ok(b.behaviors.physics.spin*sign<0);
});
test('locked powered hinge holds the authored zero pose exactly',()=>{
  const b=angular(body('b')),w=world(b);b.transform.rotation.y=0.7;
  motor(w,{minAngle:0,maxAngle:0});run(w,240);
  near(b.transform.rotation.y,0.7);near(b.behaviors.physics.spin,0);
});
for(const limited of [false,true])test('motor off is bit identical to absent motor '+limited,()=>{
  const trials=[];
  for(const off of [false,true]){
    const b=angular(body('b'),1.7),w=world(b);
    hinge(w,{...(limited&&{minAngle:-10,maxAngle:30}),...(off&&{motorEnabled:false,motorSpeed:999,motorStrength:1})});
    const out=[];for(let i=0;i<160;i++){step(w);out.push([b.transform.rotation.y,b.behaviors.physics.spin,b.transform.position.x,(-b.transform.position.z)]);}
    trials.push(out);
  }
  assert.deepEqual(trials[0],trials[1]);
});
for(const extra of [{motorSpeed:NaN},{motorSpeed:Infinity},{motorSpeed:-Infinity},{motorSpeed:'90'},
  {motorStrength:0},{motorStrength:-1},{motorStrength:NaN},{motorStrength:Infinity},{motorStrength:'30'},{motorEnabled:1}])
test('motor rejects invalid authoring '+String(Object.entries(extra)[0]),()=>{
  const w=world(body('b'));assert.throws(()=>motor(w,extra));assert.equal(w.joints,undefined);
});
test('motor optional defaults stay absent in serialized data',()=>{
  const b=angular(body('b')),w=world(b);hinge(w);
  for(const key of ['motorEnabled','motorSpeed','motorStrength'])assert.equal(Object.hasOwn(w.joints[0],key),false);
  setJoints(w,[{...w.joints[0],motorEnabled:true}]);run(w,60);near(b.behaviors.physics.spin,0);
  assert.equal(w.joints[0].motorStrength,undefined);
});
test('motor project snapshots roundtrip radians and node templates stay isolated',()=>{
  const b=angular(body('b')),w=world(b);motor(w,{motorSpeed:-45,motorStrength:180,minAngle:-30,maxAngle:60});
  const p=serializeScene(w),c=deserializeScene(JSON.stringify(p),n=>new Node(n));
  assert.deepEqual(serializeScene(c),p);assert.deepEqual(snapshotNode(c),snapshotNode(w));
  assert.deepEqual(copyJoints(c.joints),w.joints);
  // Joints are project-owned, not spawn-recipe data. Node templates retain spin
  // but must not invent cross-instance endpoint identities or motor records.
  const captured=spawnAction(snapshotNode(b));assert.deepEqual(captured.template,snapshotNode(b));
  near(c.joints[0].motorSpeed,-Math.PI/4);near(c.joints[0].motorStrength,Math.PI);
});
test('motor editor and code API parity includes speed changes and validation',()=>{
  const s=createEditorState(),b=s.addNode('circle',{x:20,y:30});
  const d={name:'Powered door',kind:'HINGE',a:{x:20,y:0,z:-(30)},b:{nodeId:b.id},motorEnabled:true,motorSpeed:-90,motorStrength:180,minAngle:-60,maxAngle:0};
  s.addJoint(d);const c=deserializeScene(serializeScene(s.root),n=>new Node(n));setJoints(c,undefined);addJoint(c,d);
  assert.deepEqual(c.joints,s.root.joints);
  const changed={...s.root.joints[0],motorSpeed:Math.PI};s.setJoints([changed]);setJoints(c,[changed]);
  assert.deepEqual(c.joints,s.root.joints);assert.throws(()=>s.setJoints([{...changed,motorStrength:0}]));
  s.deleteNode(b);assert.equal(s.root.joints.length,0);
});
test('powered hinge leaves final positional authority to collision',()=>{
  const b=angular(body('b')),wall=body('wall',0,0,null),w=world(b,wall);
  wall.shape={kind:'rect',w:100,h:2,color:'#ffffff'};motor(w);step(w);
  assert.ok(length(w)>1);near((-wall.transform.position.z),0);assert.equal(collectTouches(w).length,1);
});
test('powered hinge shares the cap and retires destroyed identities',()=>{
  const b=angular(body('b')),w=world(b);for(let i=0;i<64;i++)motor(w,{name:'Motor '+i});
  assert.throws(()=>motor(w),/64/);executeNodeAction(w,b,{kind:'destroy'});assert.equal(w.joints.length,0);
});
for(const kind of ['RIGID','SPRING'])test('motor fields cannot power '+kind,()=>{
  const b=angular(body('b')),w=world(b);
  addJoint(w,{name:'Passive',kind,a:{x:0,y:0,z:0},b:{nodeId:'b'},distance:0,motorEnabled:true,motorSpeed:90});
  run(w,60);near(b.behaviors.physics.spin,0);assert.equal(w.joints[0].motorEnabled,undefined);
});
test('powered hinge deterministic variable-step replay and resumed snapshot agree',()=>{
  function trial(){const b=angular(body('b')),w=world(b);motor(w,{minAngle:-10,maxAngle:45});
    const out=[];for(let i=0;i<180;i++){const dt=[1/60,1/120,1/50][i%3];update(w,dt);collectTouches(w,dt);out.push(JSON.stringify(serializeScene(w)));}return out;}
  assert.deepEqual(trial(),trial());
  const b=angular(body('b')),w=world(b);motor(w);run(w,20);
  const c=deserializeScene(serializeScene(w),n=>new Node(n));run(w,120);run(c,120);assert.deepEqual(serializeScene(c),serializeScene(w));
});
for(const admitted of [false,true])test('powered hinge preserves mutual layer gates '+admitted,()=>{
  const b=angular(body('b')),wall=body('wall',1,0,null),w=world(b,wall);motor(w);
  addCollisionLayer(w,'Door');addCollisionLayer(w,'Wall');setCollisionFilter(b,{collisionLayer:'Door',collidesWithLayers:['Wall']});
  setCollisionFilter(wall,{collisionLayer:'Wall',collidesWithLayers:admitted?['Door']:['Wall']});
  assert.equal(step(w).length,admitted?1:0);
});
for(const side of [-1,1])test('powered hinge preserves one-way plane gate '+side,()=>{
  const b=angular(body('b',0,side*3)),floor=body('floor',0,0,null),w=world(b,floor);
  floor.shape={kind:'rect',w:20,h:2,color:'#ffffff'};
  floor.collisionParts=[{x:0,y:0,w:20,h:2,oneWay:true}];
  motor(w,{a:{x:0,y:0,z:-(side*1.5)}});step(w);
  near((-b.transform.position.z),side<0?-2:1.5);near((-floor.transform.position.z),0);
});
test('powered hinge retains spawn and queue admission protections',()=>{
  const b=angular(body('b')),w=world(b);motor(w);setQueueDepthLimit(b,0);
  assert.equal(startMove(b,{kind:'moveBy',dx:1,dz:0,seconds:1,queued:true}),false);
  assert.throws(()=>spawnAction(snapshotNode(b),{initialVelocity:{x:Infinity,y:0,z:0}}));
  const sensor=body('sensor');sensor.behaviors.physics.sensor=true;w.addChild(sensor);step(w);near(length(w),0);
});


/**
 * Motor rule contracts run through the real rule, movement and codec passes in
 * ordinary CI. Fixed identities, explicit deltas and reduced keyboard snapshots
 * make every result repeatable. No browser clock or alternate solver is used.
 */
import { jointMotorSpeedAction, copyJointMotorAction, setAttachedJointMotorSpeed,
  DEFAULT_MOTOR_STRENGTH } from '../src/joints.js';
import { createKeyState, reduceKey, consumeTaps } from '../src/key-state.js';
import { createVariable, getVariable, setVariable } from '../src/variables.js';
import { putSequencePreset } from '../src/rule-authoring.js';
const motorKey={kind:'key',code:'KeyO',label:'o',mode:'tapped'};
const motorPress={held:new Set(),taps:['KeyO']};
const motorRule=(then,extra={})=>({id:'drive',when:motorKey,then,...extra});
function ruleDoor(pair=false) {
  const b=angular(body('b')),a=angular(body('a')),w=world(a,b);w.id='world';
  a.behaviors.physics.sensor=b.behaviors.physics.sensor=true;
  hinge(w,pair?{a:{nodeId:'a'}}:{});
  return {w,a,b};
}
function keyDrive(w,b,speed,options={}) {
  b.rules=[motorRule(jointMotorSpeedAction(speed,options))];
  runRules(w,[],false,motorPress);
}
test('key motor rule creates a plain hinge motor then pair reaches authored relative speed',()=>{
  const {w,a,b}=ruleDoor(true),j=w.joints[0];
  keyDrive(w,b,90);assert.equal(w.joints[0],j);
  assert.equal(j.motorEnabled,true);near(j.motorSpeed,Math.PI/2);
  near(j.motorStrength,DEFAULT_MOTOR_STRENGTH);
  near(b.behaviors.physics.spin,0);near(a.behaviors.physics.spin,0);
  run(w,120);near(b.behaviors.physics.spin-a.behaviors.physics.spin,Math.PI/2);
  assert.ok(b.transform.rotation.y>0);assert.ok(a.transform.rotation.y<0);
});
test('motor rule off stores speed and unchanged retains off until explicit reenable',()=>{
  const {w,b}=ruleDoor();keyDrive(w,b,90,{on:false});run(w,20);
  near(b.behaviors.physics.spin,0);assert.equal(w.joints[0].motorEnabled,false);
  keyDrive(w,b,-60);assert.equal(w.joints[0].motorEnabled,false);run(w,20);near(b.behaviors.physics.spin,0);
  keyDrive(w,b,-60,{on:true});run(w,60);near(b.behaviors.physics.spin,-Math.PI/3);
  keyDrive(w,b,120,{on:false});const spin=b.behaviors.physics.spin;run(w,20);
  near(b.behaviors.physics.spin,spin);near(w.joints[0].motorSpeed,2*Math.PI/3);
});
test('zero speed with on is a relative spin brake that holds, not a position servo',()=>{
  const {w,a,b}=ruleDoor(true);keyDrive(w,b,120);run(w,100);
  keyDrive(w,b,0,{on:true});run(w,60);
  near(b.behaviors.physics.spin-a.behaviors.physics.spin,0);
  const angle=b.transform.rotation.y-a.transform.rotation.y;
  run(w,120);near(b.transform.rotation.y-a.transform.rotation.y,angle);assert.ok(angle>1);
});
test('no attached hinge warns once per firing and otherwise preserves project bytes',()=>{
  const b=angular(body('b')),w=world(b);w.id='world';b.rules=[motorRule(jointMotorSpeedAction(45))];
  const before=JSON.stringify(serializeScene(w)),warn=console.warn,messages=[];
  try {console.warn=message=>messages.push(message);runRules(w,[],false,motorPress);}
  finally {console.warn=warn;}
  assert.equal(messages.length,1);assert.match(messages[0],/no attached live hinge/);
  assert.equal(JSON.stringify(serializeScene(w)),before);assert.equal(w.joints,undefined);
});
for(const end of ['a','b'])test('motor action counts either attached endpoint '+end,()=>{
  const {w,a,b}=ruleDoor(true);keyDrive(w,end==='a'?a:b,-45);near(w.joints[0].motorSpeed,-Math.PI/4);
});
test('motor rule changes all attached hinges and leaves unrelated kinds and strength alone',()=>{
  const {w,b}=ruleDoor();hinge(w,{name:'Other',a:{nodeId:'b'},b:{nodeId:'a'},motorEnabled:false,motorStrength:30});
  addJoint(w,{name:'Distance',kind:'RIGID',a:{nodeId:'a'},b:{nodeId:'b'}});
  keyDrive(w,b,30);assert.equal(w.joints.length,3);near(w.joints[0].motorSpeed,Math.PI/6);
  near(w.joints[1].motorSpeed,Math.PI/6);assert.equal(w.joints[1].motorEnabled,false);
  near(w.joints[1].motorStrength,Math.PI/6);assert.equal(w.joints[2].motorSpeed,undefined);
});
for(const speed of [NaN,Infinity,-Infinity,'90',undefined])test('motor action rejects nonfinite or nonnumeric speed '+String(speed),()=>{
  const s=createEditorState(),b=s.addNode('rect');
  assert.throws(()=>jointMotorSpeedAction(speed));assert.throws(()=>copyJointMotorAction({kind:'setJointMotorSpeed',speed}));
  assert.equal(s.addRule(b,motorRule({kind:'setJointMotorSpeed',speed})),false);
  const p=serializeScene(s.root);p.world.children[0].rules=[motorRule({kind:'setJointMotorSpeed',speed})];
  assert.throws(()=>validateProject(p));assert.equal(b.rules,undefined);
});
for(const on of [1,'yes',null])test('motor rule rejects nonboolean on '+String(on),()=>{
  assert.throws(()=>jointMotorSpeedAction(30,{on}));
});
test('motor rules reject selectors rather than silently driving another node',()=>{
  const s=createEditorState(),b=s.addNode('rect');
  assert.equal(s.addRule(b,motorRule({...jointMotorSpeedAction(30),target:{kind:'name',value:b.name}})),false);
});
test('key reducer suppresses repeat and failed motor gate consumes that press',()=>{
  const {w,b}=ruleDoor();createVariable(w,'ready',0);
  b.rules=[motorRule(jointMotorSpeedAction(90),{conditions:[{kind:'exactly',variable:'ready',value:1}]})];
  let keys=reduceKey(createKeyState(),{type:'press',code:'KeyO'});
  keys=reduceKey(keys,{type:'press',code:'KeyO',repeat:true});assert.equal(keys.taps.length,1);
  runRules(w,[],false,keys);assert.equal(w.joints[0].motorSpeed,undefined);
  keys=consumeTaps(keys);setVariable(w,'ready',1);runRules(w,[],false,keys);
  assert.equal(w.joints[0].motorSpeed,undefined);
  keys=reduceKey(keys,{type:'release',code:'KeyO'});keys=reduceKey(keys,{type:'press',code:'KeyO'});
  runRules(w,[],false,keys);near(w.joints[0].motorSpeed,Math.PI/2);
  w.joints[0].motorSpeed=0;runRules(w,[],false,consumeTaps(keys));near(w.joints[0].motorSpeed,0);
});
test('queued key presses recheck motor conditions and preserve sibling and child order',()=>{
  const {w,a,b}=ruleDoor(true);createVariable(w,'count',0);
  a.rules=[motorRule({kind:'sequence',actions:[jointMotorSpeedAction(30),{kind:'changeVariable',variable:'count',value:1}]},
    {conditions:[{kind:'exactly',variable:'count',value:0}]})];
  b.rules=[motorRule(jointMotorSpeedAction(60))];
  runRules(w,[],false,{held:new Set(),taps:['KeyO','KeyO']});
  assert.equal(getVariable(w,'count'),1);near(w.joints[0].motorSpeed,Math.PI/3);
});
test('motor action roundtrips snapshots templates sequences and shared presets without unit drift',()=>{
  const s=createEditorState(),b=s.addNode('rect');
  const then=jointMotorSpeedAction(-45,{on:false});assert.equal(s.addRule(b,motorRule(then)),true);
  s.putSequencePreset({id:'drive',name:'Drive',actions:[then]});
  const p=serializeScene(s.root),c=deserializeScene(stringifyProjectData(p),n=>new Node(n));
  assert.deepEqual(serializeScene(c),p);assert.deepEqual(snapshotNode(c),snapshotNode(s.root));
  const captured=spawnAction(snapshotNode(b));assert.deepEqual(captured.template.rules[0].then,then);
  assert.equal(s.addRule(b,{id:'sequence',when:{kind:'worldStart'},then:{kind:'sequence',actions:[then]}}),true);
  assert.equal(s.addRule(b,{id:'preset',when:{kind:'worldStart'},then:{kind:'runPreset',presetId:'drive'}}),true);
  assert.deepEqual(serializeScene(deserializeScene(serializeScene(s.root),n=>new Node(n))),serializeScene(s.root));
});
test('preset node selector cannot redirect its actor-attached motor leaf',()=>{
  const {w,a,b}=ruleDoor();putSequencePreset(w,{id:'drive',name:'Drive',actions:[jointMotorSpeedAction(25)]});
  b.rules=[motorRule({kind:'runPreset',presetId:'drive',target:{kind:'name',value:a.name}})];
  runRules(w,[],false,motorPress);near(w.joints[0].motorSpeed,25*Math.PI/180);
});
test('motor side effects preserve collision authority cap queue admission and spawn validation',()=>{
  const {w,b}=ruleDoor();keyDrive(w,b,90);setQueueDepthLimit(b,0);
  assert.equal(startMove(b,{kind:'moveBy',dx:1,dz:0,seconds:1,queued:true}),false);
  assert.throws(()=>spawnAction(snapshotNode(b),{initialVelocity:{x:Infinity,y:0,z:0}}));
  for(let i=1;i<64;i++)hinge(w,{name:'Pin '+i});assert.throws(()=>hinge(w,{name:'Overflow'}),/64/);
  keyDrive(w,b,30);assert.equal(w.joints.length,64);
  const wall=body('wall',0,0,null);wall.shape={kind:'rect',w:100,h:2,color:'#ffffff'};w.addChild(wall);
  b.behaviors.physics.sensor=false;step(w);assert.ok(length(w)>1);near((-wall.transform.position.z),0);
});
test('motor rule retains retirement identity instead of reviving replaced endpoints',()=>{
  const {w,b}=ruleDoor();keyDrive(w,b,90);step(w);w.children=w.children.filter(n=>n!==b);
  const replacement=angular(body('b'));w.addChild(replacement);
  const warn=console.warn;try {console.warn=()=>{};assert.equal(setAttachedJointMotorSpeed(w,replacement,jointMotorSpeedAction(45)),0);}
  finally {console.warn=warn;}assert.equal(w.joints.length,0);
});
test('motor rules deterministic replay and resumed snapshots agree',()=>{
  function trial(){const {w,b}=ruleDoor();const out=[];
    for(let i=0;i<100;i++){if(i===0)keyDrive(w,b,90);if(i===30)keyDrive(w,b,0,{on:true});
      const dt=[1/60,1/120,1/50][i%3];update(w,dt);collectTouches(w,dt);out.push(JSON.stringify(serializeScene(w)));}return out;}
  assert.deepEqual(trial(),trial());const {w,b}=ruleDoor();keyDrive(w,b,90);run(w,20);
  const c=deserializeScene(serializeScene(w),n=>new Node(n));run(w,60);run(c,60);assert.deepEqual(serializeScene(w),serializeScene(c));
});
test('unused motor rule support leaves old projects and existing actions bit identical',()=>{
  function trial(){const {w,b}=ruleDoor();b.rules=[{id:'color',when:{kind:'worldStart'},then:{kind:'changeColor',color:'#123456'}}];
    runRules(w,[],true);step(w);const before=JSON.stringify(serializeScene(w));run(w,30);assert.equal(JSON.stringify(serializeScene(w)),before);
    for(const k of ['motorEnabled','motorSpeed','motorStrength'])assert.equal(Object.hasOwn(w.joints[0],k),false);return before;}
  assert.equal(trial(),trial());
});

/**
 * Slider motor contracts use production passes with explicit play deltas.
 * The varying schedule deliberately alternates short and long steps to expose
 * integration assumptions. Isolated fixtures use sensors, not fake solvers.
 * Each trace fixes identities and compares actual transforms and Drift.
 */
import { applyJointForces, DEFAULT_SLIDER_MOTOR_STRENGTH } from '../src/joints.js';
const sliderSchedules={fixed:[1/60],varying:[1/120,1/30,1/50,1/90]};
function railMotor(extra={}) {
  const b=body('b',10),w=world(b);b.behaviors.physics.sensor=true;
  const j=addJoint(w,{name:'Drive rail',kind:'SLIDER',a:{x:0,y:0,z:0},b:{nodeId:'b'},
    motorEnabled:true,motorSpeed:40,motorStrength:80,...extra});
  return {w,b,j};
}
const slideStep=(w,dt)=>{update(w,dt);return collectTouches(w,dt);};
for(const [schedule,deltas] of Object.entries(sliderSchedules)) {
  for(const sign of [-1,1])test('slider motor signed speed acceleration and torque-free '+schedule+' '+sign,()=>{
    const {w,b}=railMotor({motorSpeed:sign*40});
    b.behaviors.physics.angularResponse=true;b.behaviors.physics.spin=0.7;
    let speed=0,travel=10;
    for(let i=0;i<180;i++) {
      const dt=deltas[i%deltas.length];slideStep(w,dt);
      speed=sign*Math.min(Math.abs(speed)+80*dt,40);travel+=speed*dt;
      near(b.behaviors.drift.vx,speed,1e-10);near(b.transform.position.x,travel,1e-9);
      near((-b.behaviors.drift.vz),0);near((-b.transform.position.z),0);
      near(b.behaviors.physics.spin,0.7);
    }
    near(speed,sign*40);
  });
  for(const sign of [-1,1])test('slider motor stop holds exactly and reverses inward '+schedule+' '+sign,()=>{
    const {w,b,j}=railMotor({motorSpeed:sign*40,minTravel:-20,maxTravel:20});
    for(let i=0;i<180;i++)slideStep(w,deltas[i%deltas.length]);
    const bound=sign*20;near(b.transform.position.x,bound);near(b.behaviors.drift.vx,0);
    for(let i=0;i<240;i++) {slideStep(w,deltas[i%deltas.length]);assert.equal(b.transform.position.x,bound);near(b.behaviors.drift.vx,0);}
    j.motorSpeed=-sign*40;slideStep(w,deltas[0]);assert.ok((b.transform.position.x-bound)*sign<0);
  });
  test('slider zero-speed brake and deterministic snapshot replay '+schedule,()=>{
    const {w,b,j}=railMotor();for(let i=0;i<80;i++)slideStep(w,deltas[i%deltas.length]);
    j.motorSpeed=0;
    for(let i=0;i<180;i++)slideStep(w,deltas[i%deltas.length]);
    near(b.behaviors.drift.vx,0);const at=b.transform.position.x;
    const c=deserializeScene(serializeScene(w),n=>new Node(n));
    for(let i=0;i<120;i++) {const dt=deltas[i%deltas.length];slideStep(w,dt);slideStep(c,dt);
      assert.equal(b.transform.position.x,at);assert.deepEqual(serializeScene(w),serializeScene(c));}
  });
  test('slider motor off and absent keep identical old motion '+schedule,()=>{
    const a=railMotor({motorEnabled:false}),b=railMotor();
    for(const k of ['motorEnabled','motorSpeed','motorStrength'])delete b.j[k];
    for(const f of [a,b]){f.w.gravity={x:3,y:0,z:-(8)};f.b.behaviors.drift={kind:'drift',vx:12,vy:0,vz:-(-4)};}
    for(let i=0;i<180;i++){const dt=deltas[i%deltas.length];slideStep(a.w,dt);slideStep(b.w,dt);
      assert.deepEqual(a.b.transform,b.b.transform);assert.deepEqual(a.b.behaviors,b.b.behaviors);}
    for(const k of ['motorEnabled','motorSpeed','motorStrength'])assert.equal(Object.hasOwn(b.j,k),false);
  });
  test('slider motor gravity Drift and servo compete through their caps '+schedule,()=>{
    const {w,b,j}=railMotor({motorSpeed:1000,motorStrength:90});w.gravity={x:12,y:0,z:-(30)};
    b.behaviors.drift={kind:'drift',vx:0,vy:0,vz:0};
    // Gravity follows the motor; rigid projection removes transverse Drift.
    const dt=deltas[0];slideStep(w,dt);near(b.behaviors.drift.vx,102*dt);near((-b.behaviors.drift.vz),0);
    b.behaviors.drift={kind:'drift',vx:0,vy:0,vz:0};b.transform.position.x=10;delete w.gravity;
    b.behaviors.physics.positionServo={enabled:true,target:{x:-10000,y:0,z:0},speed:1000,strength:30};
    for(let i=0;i<30;i++){const h=deltas[i%deltas.length],before=b.behaviors.drift.vx;slideStep(w,h);
      near(b.behaviors.drift.vx-before,60*h,1e-8);near((-b.transform.position.z),0);}
    j.motorEnabled=false;
    const before=b.behaviors.drift.vx;slideStep(w,dt);near(b.behaviors.drift.vx-before,-30*dt,1e-8);
  });
  test('slider motor repeated variable inputs replay deterministically '+schedule,()=>{
    function trial(){const {w,j}=railMotor({minTravel:-30,maxTravel:30});const out=[];
      for(let i=0;i<120;i++){if(i===40)j.motorSpeed=-20;if(i===80)j.motorSpeed=0;
        slideStep(w,deltas[i%deltas.length]);out.push(JSON.stringify(serializeScene(w)));}return out;}
    assert.deepEqual(trial(),trial());
  });
}
test('slider motor uses normalized inverse mass and movable endpoint takes full change',()=>{
  for(const ma of [1,null]) {
    const a=body('a',0,0,ma),b=body('b',10,0,3),w=world(a,b);
    for(const n of [a,b])if(n.behaviors?.physics)n.behaviors.physics.sensor=true;
    addJoint(w,{name:'Rail',kind:'SLIDER',a:{nodeId:'a'},b:{nodeId:'b'},motorEnabled:true,motorSpeed:100,motorStrength:80});
    applyJointForces(w,0.1);
    near(b.behaviors.drift.vx,ma===null?8:2);near(a.behaviors?.drift?.vx??0,ma===null?0:-6);
    near(a.transform.position.x,0);near(b.transform.position.x,10);
  }
});
test('slider motor writes only the composed axis and never spin or transverse velocity',()=>{
  const {w,b}=railMotor({axis:{x:0,y:0,z:-(2)}});
  b.behaviors.drift={kind:'drift',vx:17,vy:0,vz:0};b.behaviors.physics.angularResponse=true;b.behaviors.physics.spin=2;
  applyJointForces(w,0.1);near(b.behaviors.drift.vx,17);near((-b.behaviors.drift.vz),8);
  near(b.behaviors.physics.spin,2);near(b.transform.position.x,10);
});
test('slider motor validation world units default strength and locked stop',()=>{
  assert.equal(DEFAULT_SLIDER_MOTOR_STRENGTH,360);
  const {w,b,j}=railMotor({motorStrength:undefined,minTravel:10,maxTravel:10});
  assert.equal(j.motorSpeed,40);assert.equal(Object.hasOwn(j,'motorStrength'),false);
  for(let i=0;i<100;i++){slideStep(w,1/60);assert.equal(b.transform.position.x,10);near(b.behaviors.drift.vx,0);}
  for(const value of [0,-1,Infinity,NaN,'360'])assert.throws(()=>copyJoints([{...j,motorStrength:value}]));
  for(const value of [Infinity,NaN,'40'])assert.throws(()=>copyJoints([{...j,motorSpeed:value}]));
  assert.throws(()=>copyJoints([{...j,motorEnabled:1}]));
});
for(const side of ['a','b'])test('slider motor rule reaches every attached slider at endpoint '+side,()=>{
  const {w,b}=railMotor();
  for(const k of ['motorEnabled','motorSpeed','motorStrength'])delete w.joints[0][k];
  addJoint(w,{name:'Second',kind:'SLIDER',a:{nodeId:'b'},b:{x:200,y:0,z:0},motorStrength:75,minTravel:-400,maxTravel:400});
  const hinge=addJoint(w,{name:'Hinge',kind:'HINGE',a:{x:10,y:0,z:0},b:{nodeId:'b'}});
  // addJoint revalidates the list, so observe the final installed records.
  const [j,extra]=w.joints;
  if(side==='a'){const swap=j.a;j.a=j.b;j.b=swap;}
  const order=[...w.joints],stops=JSON.stringify([j.minTravel,extra.minTravel,extra.maxTravel]);
  const action=jointMotorSpeedAction(-35,{jointKind:'SLIDER'});assert.equal(action.speed,-35);
  b.rules=[{id:'motor',when:{kind:'worldStart'},then:action}];
  runRules(w,[],true);
  assert.equal(j.motorEnabled,true);assert.equal(j.motorSpeed,-35);assert.equal(j.motorStrength,360);
  assert.equal(extra.motorSpeed,-35);assert.equal(extra.motorStrength,75);assert.equal(hinge.motorSpeed,undefined);
  assert.equal(b.behaviors.drift,undefined);
  for(let i=0;i<order.length;i++)assert.equal(w.joints[i],order[i]);
  assert.equal(JSON.stringify([j.minTravel,extra.minTravel,extra.maxTravel]),stops);
  setAttachedJointMotorSpeed(w,b,jointMotorSpeedAction(0,{jointKind:'SLIDER',on:false}));
  assert.equal(j.motorEnabled,false);assert.equal(j.motorSpeed,0);
  setAttachedJointMotorSpeed(w,b,jointMotorSpeedAction(12,{jointKind:'SLIDER'}));assert.equal(j.motorEnabled,false);
  setAttachedJointMotorSpeed(w,b,jointMotorSpeedAction(12,{jointKind:'SLIDER',on:true}));assert.equal(j.motorEnabled,true);
});
test('slider rule takes effect next motion and warns once per unmatched firing',()=>{
  const {w,b,j}=railMotor({motorEnabled:false});
  b.rules=[{id:'start',when:{kind:'worldStart'},then:jointMotorSpeedAction(30,{jointKind:'SLIDER',on:true})}];
  slideStep(w,1/60);const at=b.transform.position.x;runRules(w,[],true);assert.equal(b.transform.position.x,at);
  slideStep(w,1/60);assert.ok(b.transform.position.x>at);
  const replacement=body('b',10);w.children=[replacement];const messages=[],warn=console.warn;
  try{console.warn=m=>messages.push(m);assert.equal(setAttachedJointMotorSpeed(w,replacement,jointMotorSpeedAction(2,{jointKind:'SLIDER'})),0);}
  finally{console.warn=warn;}
  assert.equal(messages.length,1);assert.equal(w.joints.length,0);assert.equal(j.motorSpeed,30);
});
test('slider rule and project codec preserve selected units and reject invalid kind',()=>{
  const s=createEditorState(),b=s.addNode('rect');const action=jointMotorSpeedAction(42,{jointKind:'SLIDER',on:false});
  assert.equal(s.addRule(b,{id:'rail-rule',when:{kind:'worldStart'},then:action}),true);
  const saved=serializeScene(s.root);assert.deepEqual(serializeScene(deserializeScene(saved,n=>new Node(n))),saved);
  assert.throws(()=>jointMotorSpeedAction(1,{jointKind:'DISTANCE'}));
  assert.throws(()=>copyJointMotorAction({...action,jointKind:'ALL'}));
});
test('powered slider leaves final authority to solid collision',()=>{
  const {w,b}=railMotor();b.behaviors.physics.sensor=false;
  const wall=body('wall',14,0,null);wall.shape={kind:'rect',w:2,h:100,color:'#ffffff'};w.addChild(wall);
  for(let i=0;i<120;i++)slideStep(w,1/60);
  assert.ok(b.transform.position.x<=12+1e-8);near(wall.transform.position.x,14);
});

/**
 * Named motor contracts use the real liveness gate, rule firing and solver.
 * A name narrows kind and actor attachment, never replaces either safety check.
 * Replay compares every serialized frame at fixed and varying explicit deltas.
 */
for (const name of [undefined,'','   ']) test('joint optional name roundtrip '+String(name),()=>{
  const {w}=ruleDoor();const data={...w.joints[0]};delete data.name;
  if(name!==undefined)data.name=name;
  setJoints(w,[data,{...data}]);assert.equal(w.joints.length,2);
  assert.equal(Object.hasOwn(w.joints[0],'name'),name!==undefined);
  const saved=serializeScene(w);assert.deepEqual(serializeScene(deserializeScene(saved,n=>new Node(n))),saved);
});
test('joint exact nonempty names are unique and authoring rejection is atomic',()=>{
  const {w}=ruleDoor(),before=JSON.stringify(w.joints);
  assert.throws(()=>setJoints(w,[w.joints[0],{...w.joints[0]}]),/unique name/);
  assert.equal(JSON.stringify(w.joints),before);
  setJoints(w,[w.joints[0],{...w.joints[0],name:w.joints[0].name.toLowerCase()}]);
  assert.equal(w.joints.length,2);
});
for(const name of ['', ' ', 5, null]) test('motor selector rejects invalid name '+String(name),()=>{
  assert.throws(()=>jointMotorSpeedAction(90,{jointName:name}),TypeError);
});
test('named motor touches only one same-kind joint and keeps record identity',()=>{
  const {w,b}=ruleDoor();hinge(w,{name:'Other'});
  const [chosen,other]=w.joints,before=JSON.stringify(other);
  keyDrive(w,b,75,{jointName:chosen.name});
  assert.equal(w.joints[0],chosen);assert.equal(w.joints[1],other);
  near(chosen.motorSpeed,75*Math.PI/180);assert.equal(JSON.stringify(other),before);
});
for(const reason of ['missing','detached','kind','retired','destroy'])test('named motor unmatched '+reason+' warns once each firing',()=>{
  const {w,a,b}=ruleDoor();let actor=b,name=w.joints[0].name,options={};
  if(reason==='missing')name='Missing';
  if(reason==='detached')actor=a;
  if(reason==='kind')options.jointKind='SLIDER';
  if(reason==='retired'){update(w,1/60);w.children=w.children.filter(n=>n!==b);actor=angular(body('b'));w.addChild(actor);}
  if(reason==='destroy')executeNodeAction(w,b,{kind:'destroy'});
  const messages=[],warn=console.warn;
  try{console.warn=m=>messages.push(m);for(let i=0;i<2;i++)
    assert.equal(setAttachedJointMotorSpeed(w,actor,jointMotorSpeedAction(33,{...options,jointName:name})),0);
  }finally{console.warn=warn;}
  assert.equal(messages.length,2);
  assert.ok((w.joints??[]).every(j=>j.motorSpeed===undefined));
  if(['retired','destroy'].includes(reason))assert.equal(w.joints.length,0);
});
test('named slider uses linear speed and actor may be either endpoint',()=>{
  const {w,a,b}=ruleDoor();slider(w,{name:'Rail',a:{nodeId:'a'},b:{nodeId:'b'}});
  for(const actor of [a,b])assert.equal(setAttachedJointMotorSpeed(w,actor,
    jointMotorSpeedAction(-24,{jointKind:'SLIDER',jointName:'Rail'})),1);
  assert.equal(w.joints[1].motorSpeed,-24);assert.equal(w.joints[0].motorSpeed,undefined);
});
for(const varying of [false,true])test('named fixed and varying replay plus resumed snapshot '+varying,()=>{
  function trial(){const {w,b}=ruleDoor();hinge(w,{name:'Other'});const out=[];
    for(let i=0;i<100;i++){
      if(i===0||i===40)keyDrive(w,b,i?0:90,{jointName:w.joints[0].name,on:true});
      const dt=varying?[1/240,1/30,1/90,1/60][i%4]:1/60;update(w,dt);out.push(JSON.stringify(serializeScene(w)));
    }return out;
  }assert.deepEqual(trial(),trial());
  const {w,b}=ruleDoor();keyDrive(w,b,90,{jointName:w.joints[0].name});update(w,1/60);
  const copy=deserializeScene(serializeScene(w),n=>new Node(n));
  for(let i=0;i<80;i++){const dt=varying?[1/120,1/50,1/60][i%3]:1/60;update(w,dt);update(copy,dt);}
  assert.deepEqual(serializeScene(w),serializeScene(copy));
});
for(const varying of [false,true])test('absent selector is byte-identical to legacy all-attached writes '+varying,()=>{
  function trial(manual){const {w,b}=ruleDoor();hinge(w,{name:'Other'});const out=[];
    for(let i=0;i<90;i++){
      if(i===0){if(manual){for(const j of w.joints){j.motorEnabled=true;j.motorStrength=DEFAULT_MOTOR_STRENGTH;j.motorSpeed=Math.PI/2;}}
        else keyDrive(w,b,90);b.rules=undefined;}
      update(w,varying?[1/240,1/30,1/90][i%3]:1/60);out.push(JSON.stringify(serializeScene(w)));
    }return out;
  }assert.deepEqual(trial(false),trial(true));
});
test('named actions cannot bypass the shared joint cap',()=>{
  const {w,b}=ruleDoor();for(let i=1;i<MAX_JOINTS;i++)hinge(w,{name:'Pin '+i});
  keyDrive(w,b,30,{jointName:'Pin 63'});assert.equal(w.joints.length,MAX_JOINTS);
  assert.equal(w.joints.filter(j=>j.motorSpeed!==undefined).length,1);
  assert.throws(()=>hinge(w,{name:'Overflow'}),/64/);
});


/**
 * Limit rebound acceptance uses production projection and movement, not a toy
 * integrator. A narrow free interval makes every explicit step one impact so
 * geometric decay and the numerical rest bound can be measured without waiting
 * exponentially longer for each crossing. Wide intervals exercise real travel.
 * Fixed and varying schedules are deterministic inputs, never wall-clock time.
 */
import { LIMIT_BOUNCE_THRESHOLD } from '../src/joints.js';
import { readSleepState } from '../src/sleep.js';
import { mountJointsPanel } from '../editor/js/joints-panel.js';
import { angularPivot, rotateAboutMassCenter } from '../src/mass-properties.js';
import { composeWorldTransform } from '../src/transform.js';
const bounceSchedules=[[1/60],[1/240,1/30,1/90,1/60]];
function reboundFixture(kind,e,extra={}) {
  const b=angular(body('b'),0),w=world(b);
  b.behaviors.physics.gravityScale=0;
  b.behaviors.drift={kind:'drift',vx:0,vy:0,vz:0};
  const j=addJoint(w,{kind,a:{x:0,y:0,z:0},b:{nodeId:'b'},
    ...(kind==='HINGE'?{minAngle:-30,maxAngle:30}:{minTravel:-1,maxTravel:1}),
    ...(e!==undefined&&{limitBounce:e}),...extra});
  return {w,b,j};
}
function reboundSpeed(f,value) {
  if(value!==undefined){if(f.j.kind==='HINGE')f.b.behaviors.physics.spin=value;else f.b.behaviors.drift.vx=value;}
  return f.j.kind==='HINGE'?f.b.behaviors.physics.spin:f.b.behaviors.drift.vx;
}
function reboundPosition(f,value) {
  if(value!==undefined){if(f.j.kind==='HINGE')f.b.transform.rotation.y=value;else f.b.transform.position.x=value;}
  return f.j.kind==='HINGE'?hingeAngles(f.w,f.j).angle:f.b.transform.position.x;
}
const reboundStep=(f,dt)=>{update(f.w,dt);collectTouches(f.w,dt);};
for(const kind of ['HINGE','SLIDER'])for(const schedule of bounceSchedules) {
  for(const side of [-1,1])test(kind+' same-pass rebound 8 becomes -2 at fraction .25 '+side+' '+schedule,()=>{
    const f=reboundFixture(kind,.25),bound=kind==='HINGE'?Math.PI/6:1;
    reboundPosition(f,side*(bound-.001));reboundSpeed(f,side*8);
    reboundStep(f,schedule[0]);near(reboundPosition(f),side*bound,1e-12);near(reboundSpeed(f),-side*2,1e-12);
    for(let i=0;i<120;i++){reboundStep(f,schedule[i%schedule.length]);assert.ok(Math.abs(reboundPosition(f))<=bound+1e-12);}
  });
  test(kind+' geometric .5 decay and exact rest within 31 impacts '+schedule,()=>{
    const tiny=1e-12,f=reboundFixture(kind,.5,kind==='HINGE'?{minAngle:0,maxAngle:tiny*180/Math.PI}:{minTravel:0,maxTravel:tiny});
    reboundPosition(f,tiny/2);reboundSpeed(f,8);
    for(let i=1;i<=31;i++){
      reboundStep(f,schedule[(i-1)%schedule.length]);
      const expected=i<=30?8*.5**i:0;
      near(Math.abs(reboundSpeed(f)),expected,1e-14);
      assert.ok(reboundPosition(f)>=-1e-20&&reboundPosition(f)<=tiny+1e-20);
    }
    assert.equal(reboundSpeed(f),0);
  });
  test(kind+' bounce one speed equality and no gain '+schedule,()=>{
    const f=reboundFixture(kind,1,kind==='HINGE'?{minAngle:0,maxAngle:1e-10}:{minTravel:0,maxTravel:1e-12});
    reboundSpeed(f,8);
    for(let i=0;i<100;i++){reboundStep(f,schedule[i%schedule.length]);assert.equal(Math.abs(reboundSpeed(f)),8);}
  });
  test(kind+' zero and absent retain exact legacy data and numerical path '+schedule,()=>{
    const a=reboundFixture(kind),b=reboundFixture(kind,0);reboundSpeed(a,8);reboundSpeed(b,8);
    for(let i=0;i<150;i++){
      reboundStep(a,schedule[i%schedule.length]);reboundStep(b,schedule[i%schedule.length]);
      assert.deepEqual(a.b.transform,b.b.transform);assert.deepEqual(a.b.behaviors,b.b.behaviors);
      const copy=structuredClone(serializeScene(b.w));delete copy.joints[0].limitBounce;
      assert.deepEqual(serializeScene(a.w),copy);
    }
    assert.equal(Object.hasOwn(a.j,'limitBounce'),false);
  });
  test(kind+' motor arrival rebounds then legacy stop gate holds '+schedule,()=>{
    const f=reboundFixture(kind,.5,{motorEnabled:true,motorSpeed:kind==='HINGE'?180:3,motorStrength:kind==='HINGE'?360:6});
    let reflected=false;
    for(let i=0;i<1200;i++){
      reboundStep(f,schedule[i%schedule.length]);
      if(reboundSpeed(f)<0){
        reflected=true;
        // Varying steps can sustain powered return cycles. A stronger drive
        // at this just-hit bound exercises the existing pre-integration gate,
        // not a fictitious restitution-only settling guarantee.
        if(schedule.length>1)f.j.motorStrength=10000;
      }
    }
    assert.equal(reflected,true);near(reboundPosition(f),kind==='HINGE'?Math.PI/6:1,1e-12);near(reboundSpeed(f),0,1e-12);
    for(let i=0;i<120;i++){reboundStep(f,schedule[i%schedule.length]);assert.equal(reboundSpeed(f),0);}
  });
  test(kind+' replay and saved resumption are identical '+schedule,()=>{
    function trace(){const f=reboundFixture(kind,.65);reboundSpeed(f,8);const out=[];
      for(let i=0;i<120;i++){reboundStep(f,schedule[i%schedule.length]);out.push(JSON.stringify(serializeScene(f.w)));}return out;}
    assert.deepEqual(trace(),trace());
    const f=reboundFixture(kind,.65);reboundSpeed(f,8);reboundStep(f,schedule[0]);
    const w=deserializeScene(serializeScene(f.w),n=>new Node(n));
    for(let i=0;i<120;i++){const dt=schedule[i%schedule.length];reboundStep(f,dt);update(w,dt);collectTouches(w,dt);assert.deepEqual(serializeScene(f.w),serializeScene(w));}
  });
  test(kind+' rebound stays awake then sleeps after settling '+schedule,()=>{
    const f=reboundFixture(kind,.5,kind==='HINGE'?{minAngle:0,maxAngle:1e-10}:{minTravel:0,maxTravel:1e-12});
    f.b.behaviors.physics.sleep=true;reboundSpeed(f,8);
    for(let i=0;i<31;i++){
      reboundStep(f,schedule[i%schedule.length]);
      if(Math.abs(reboundSpeed(f))>.01)assert.equal(readSleepState(f.b).asleep,false);
    }
    for(let i=0;i<180;i++)reboundStep(f,schedule[i%schedule.length]);
    assert.equal(reboundSpeed(f),0);assert.equal(readSleepState(f.b).asleep,true);
  });
}
for(const kind of ['HINGE','SLIDER']) {
  for(const speed of [0,1e-12,1e-8])test(kind+' at threshold stops dead '+speed,()=>{
    const f=reboundFixture(kind,1);reboundPosition(f,kind==='HINGE'?Math.PI/6:1);reboundSpeed(f,speed);
    solveDistanceJoints(f.w,1/60);assert.equal(reboundSpeed(f),0);
  });
  test(kind+' equal bounds lock rather than reflect repeatedly',()=>{
    const f=reboundFixture(kind,1,kind==='HINGE'?{minAngle:0,maxAngle:0}:{minTravel:0,maxTravel:0});
    reboundSpeed(f,8);reboundStep(f,1/60);assert.equal(reboundSpeed(f),0);near(reboundPosition(f),0);
  });
  for(const bad of [-1,1.01,NaN,Infinity,-Infinity,'0.5',null,true])test(kind+' rejects limit bounce atomically '+String(bad),()=>{
    const f=reboundFixture(kind,.5),before=serializeScene(f.w),list=f.w.joints;
    assert.throws(()=>setJoints(f.w,[{...f.j,limitBounce:bad}]));assert.equal(f.w.joints,list);
    assert.deepEqual(serializeScene(f.w),before);
    const data=structuredClone(before);data.joints[0].limitBounce=bad;assert.throws(()=>validateProject(data));
  });
  test(kind+' bounced awake endpoint wakes jointed sleeper under unchanged propagation',()=>{
    const f=reboundFixture(kind,.5);f.b.behaviors.physics.sleep=true;
    for(let i=0;i<60;i++)reboundStep(f,1/60);assert.equal(readSleepState(f.b).asleep,true);
    const a=angular(body('awake',20,0),1);f.w.addChild(a);
    addJoint(f.w,{kind,a:{nodeId:'awake'},b:{nodeId:'b'},limitBounce:.5});
    update(f.w,1/60);assert.equal(readSleepState(f.b).asleep,false);
  });
  test(kind+' recipe capture remaps only endpoints and preserves bounce plain data',()=>{
    const s=createEditorState(),a=s.addNode('rect'),b=s.addNode('rect',{},a);
    s.attachBehavior(a,{kind:'physics',angularResponse:true});s.attachBehavior(b,{kind:'physics',angularResponse:true});
    s.addJoint({kind,a:{nodeId:a.id},b:{nodeId:b.id},limitBounce:.37});
    const action=s.makeSpawnAction(a);assert.equal(action.template.jointRecipes[0].limitBounce,.37);
    a.rules=[{id:'birth',when:{kind:'worldStart'},then:action}];runRules(s.root,[],true);
    const born=s.root.children.at(-1),recipe=s.root.joints.at(-1);
    assert.equal(recipe.limitBounce,.37);assert.notEqual(recipe.a.nodeId,a.id);assert.equal(recipe.a.nodeId,born.id);
    const data=serializeScene(s.root);assert.deepEqual(serializeScene(deserializeScene(data,n=>new Node(n))),data);
  });
}
test('COM hinge uses active pivot while returning 8 rad/s as -2 rad/s',()=>{
  const f=reboundFixture('HINGE',.25);f.b.collisionParts=[{x:20,y:0,w:10,h:10,mass:1}];
  f.b.behaviors.physics.centerOfMass=true;
  const pivot=angularPivot(f.b,composeWorldTransform([1,0,0,1,0,0],f.b.transform));
  // Anchor at COM isolates limit restitution from anchor torque. A second
  // offset-pin case below ensures the coupled solver still keeps finite arms.
  setJoints(f.w,[{...f.j,a:{x:pivot[0],y:0,z:-(pivot[1])},b:{nodeId:'b',x:pivot[0],y:0,z:-(pivot[1])}}]);f.j=f.w.joints[0];
  rotateAboutMassCenter(f.b,Math.PI/6-.001);reboundSpeed(f,8);reboundStep(f,1/60);
  near(reboundSpeed(f),-2,1e-9);near(hingeAngles(f.w,f.j).angle,Math.PI/6,1e-12);
  // Eight finite projection visits allow pin residual, not angular penetration.
  const p=jointPoints(f.w,f.j);near(p.a.x,p.b.x,1e-5);near(p.a.y,p.b.y,1e-5);
  setJoints(f.w,[{...f.j,b:{nodeId:'b',x:0,y:0,z:0}}]);f.j=f.w.joints[0];
  for(let i=0;i<120;i++){reboundStep(f,1/120);assert.ok(Number.isFinite(reboundSpeed(f)));assert.ok(Math.abs(hingeAngles(f.w,f.j).angle)<=Math.PI/6+1e-9);}
});

/** Minimal DOM only: every edit below invokes the actual mounted panel handler. */
class BounceElement {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.events={};this.style={};}
  append(...nodes){for(const n of nodes){n.parentElement=this;this.children.push(n);}}
  replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes);}
  set textContent(v){this._text=String(v);this.children=[];}
  get textContent(){return (this._text??'')+this.children.map(n=>n.textContent).join('');}
  setAttribute(){}
  addEventListener(type,fn){this.events[type]=fn;}
  all(){return this.children.flatMap(n=>[n,...n.all()]);}
  querySelector(s){return this.all().find(n=>s[0]==='#'?n.id===s.slice(1):n.tagName===s)??null;}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);}
}
for(const kind of ['HINGE','SLIDER'])test(kind+' mounted bounce panel agrees with code and blank restores absence',()=>{
  const s=createEditorState(),n=s.addNode('rect');s.attachBehavior(n,{kind:'physics',angularResponse:true});
  s.addJoint({kind,a:{x:0,y:0,z:0},b:{nodeId:n.id}});
  const host=new BounceElement(),doc={createElement:tag=>new BounceElement(tag)},errors=[];
  mountJointsPanel(doc,host,s,{active:()=>true,changed(){},report:e=>errors.push(e),view:{x:0,y:0,zoom:1}});
  // Selecting the joint is a real select event, just as in the browser.
  const chooser=host.all().find(e=>e.tagName==='select');chooser.value='0';chooser.events.change();
  const field=()=>host.all().find(e=>e.tagName==='label'&&e.textContent.startsWith('Limit bounce fraction')).children.find(e=>e.tagName==='input');
  let input=field();input.value='.42';input.events.change();assert.equal(s.root.joints[0].limitBounce,.42);
  const f=reboundFixture(kind,.42);assert.equal(f.j.limitBounce,s.root.joints[0].limitBounce);
  assert.ok(host.textContent.includes('"limitBounce": 0.42'));
  input=field();input.value='2';input.events.change();assert.equal(s.root.joints[0].limitBounce,.42);assert.equal(errors.length,1);
  input=field();input.value='';input.events.change();assert.equal(Object.hasOwn(s.root.joints[0],'limitBounce'),false);
});
