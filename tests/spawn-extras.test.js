/**
 * Birth options exercise the real rule, movement, collision and project APIs.
 * Hand-derived point transforms provide an independent affine oracle to a
 * billionth of a world unit. The normal node test glob executes this file in CI.
 * No DOM, timing sleeps, random numbers or alternate physics implementation.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { composeWorldTransform } from '../src/transform.js';
import { spawnAction, runRules, SPAWN_CAP, executeNodeAction } from '../src/systems/rules.js';
import { update, startMove, readQueueState } from '../src/systems/movement.js';
import { collectTouches } from '../src/systems/collision.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { snapshotNode, serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';

const near = (a,b) => assert.ok(Math.abs(a-b) <= 1e-9, a + ' != ' + b);
const birth = then => ({ id: 'birth', when: { kind: 'worldStart' }, then });
function node(name) {
  const n = new Node(name); n.id = name; n.rules = []; n.behaviors = {}; return n;
}
/** Build only authoring data, with no visible ancestor geometry to hit by accident. */
function fixture() {
  const state = createEditorState();
  state.setEditorSettings({ nodeSnapThreshold: 0 });
  const owner = state.addNode('rect', { x: 0, y: 0 });
  owner.id = 'Owner'; owner.name = 'Owner'; delete owner.shape;
  const grand = node('Grand'), parent = node('Parent'), source = node('Copy');
  source.shape = { kind: 'circle', r: 1, color: '#123456' };
  source.transform.position.y = 7;
  state.root.children = [grand]; grand.addChild(parent); parent.addChild(owner);
  return { state, world: state.root, grand, parent, owner, source };
}
function arm(f, options = {}) {
  f.owner.rules = [birth(spawnAction(snapshotNode(f.source), options))];
  runRules(f.world, [], true);
  return f.world.children.at(-1);
}
function matrix(root, target) {
  function visit(n, m) {
    const here = composeWorldTransform(m, n.transform);
    if (n === target) return here;
    for (const child of n.children) { const found = visit(child, here); if (found) return found; }
  }
  return visit(root, [1,0,0,1,0,0]);
}
/** Independent point evaluation, leaf to root, rather than matrix composition. */
function point(chain, x, y, vector = false) {
  for (const n of chain) {
    const t = n.transform, u = Math.cos(t.rotation.y), v = Math.sin(t.rotation.y);
    const sx = x*t.scale.x, sy = y*t.scale.z;
    x = u*sx-v*sy+(vector ? 0 : t.position.x);
    y = v*sx+u*sy+(vector ? 0 : (-t.position.z));
  }
  return [x,y];
}
function chain(f) { return [f.owner,f.parent,f.grand,f.world]; }
function setupChain(f) {
  Object.assign(f.grand.transform.position,{x:100,y:0,z:-(200 )});
  f.grand.transform.rotation.y = Math.PI/2;
  Object.assign(f.grand.transform.scale, { x: 2, y: 1, z: 3 });
  Object.assign(f.parent.transform.position,{x:10,y:0,z:-(20 )});
  f.parent.transform.rotation.y = -Math.PI/2;
  Object.assign(f.parent.transform.scale, { x: 4, y: 1, z: 5 });
  Object.assign(f.owner.transform.position,{x:1,y:0,z:-(2 )});
  f.owner.transform.rotation.y = Math.PI/2;
  Object.assign(f.owner.transform.scale, { x: 2, y: 1, z: 3 });
}

test('spawn owner origin includes a rotated grandparent and scaled parent', () => {
  const f = fixture(); setupChain(f);
  const born = arm(f, { atOwner: true });
  near(matrix(f.world,born)[4],52); near(matrix(f.world,born)[5],240);
  assert.equal(born.transform.position.y,7);
});
for (const space of ['local','world']) test('spawn '+space+' hand-derived offset and velocity', () => {
  const f = fixture(); setupChain(f);
  const born = arm(f, { atOwner: true, space, x: 3, z: -4, initialVelocity:{x:5,y:0,z:-(6 )} });
  const p = matrix(f.world,born), d = born.behaviors.drift;
  near(p[4],space === 'local' ? -92 : 55); near(p[5],space === 'local' ? 300 : 244);
  near(d.vx,space === 'local' ? -216 : 5); near((-d.vz),space === 'local' ? 100 : 6);
  assert.equal(born.transform.position.y,7);
});
for (const angle of [0.17,-0.8,Math.PI/2]) for (const space of ['local','world']) {
  test('spawn affine proof through shear reflection and root rotation '+angle+' '+space, () => {
    const f = fixture(); setupChain(f);
    f.grand.transform.rotation.y = angle; f.parent.transform.scale.x = -4;
    f.world.transform.rotation.y = 0.31; f.world.transform.scale.z = 0.75;
    f.world.transform.position.x = 18;
    const expected = space === 'local' ? point(chain(f),3,4) : point(chain(f),0,0).map((v,i)=>v+[3,4][i]);
    const velocity = space === 'local' ? point(chain(f),5,6,true) : [5,6];
    const born = arm(f,{ atOwner:true, space, x:3, z:-4, initialVelocity:{x:5,y:0,z:-(6)} });
    const p = matrix(f.world,born), root = matrix(f.world,f.world), drift = born.behaviors.drift;
    near(p[4],expected[0]); near(p[5],expected[1]);
    near(root[0]*drift.vx+root[2]*(-drift.vz),velocity[0]);
    near(root[1]*drift.vx+root[3]*(-drift.vz),velocity[1]);
  });
}
test('spawn child converts placement and Drift into the selected parent space', () => {
  const f = fixture(); setupChain(f);
  arm(f,{ atOwner:true, space:'local', x:3,z:-4,initialVelocity:{x:5,y:0,z:-(6)},parent:{kind:'name',value:'Parent'} });
  const born = f.parent.children.at(-1), p = matrix(f.world,born), m = matrix(f.world,f.parent);
  near(p[4],-92); near(p[5],300);
  near(m[0]*born.behaviors.drift.vx+m[2]*(-born.behaviors.drift.vz),-216);
  near(m[1]*born.behaviors.drift.vx+m[3]*(-born.behaviors.drift.vz),100);
  const before = p.slice(4); update(f.world,0.1);
  near(matrix(f.world,born)[4],before[0]-21.6); near(matrix(f.world,born)[5],before[1]+10);
});
test('spawn at owner overrides the old touch anchor only when enabled', () => {
  for (const atOwner of [undefined,false,true]) {
    const f = fixture(); setupChain(f); const touched = node('Touched');
    Object.assign(touched.transform.position,{x:9,y:0,z:-(8)}); f.world.addChild(touched);
    const then = spawnAction(snapshotNode(f.source),{atOwner});
    f.owner.rules = [{id:'touch',when:{kind:'touch',target:'Touched'},then}];
    runRules(f.world,[[f.owner,touched]],true);
    const p = matrix(f.world,f.world.children.at(-1));
    near(p[4],atOwner ? 52 : 9); near(p[5],atOwner ? 240 : 8);
  }
});
test('spawn absent options preserve additive native positions rather than composed world math', () => {
  const f = fixture(); setupChain(f); const born = arm(f,{x:3,z:-4});
  near(born.transform.position.x,114); near(-born.transform.position.z,226);
  assert.equal(born.behaviors.drift,undefined);
  assert.equal(born.name,'Copy'); assert.equal(born.id,'spawn-1');
});
test('spawn omitted initial velocity preserves template Drift without adding or sharing it', () => {
  const f = fixture(); f.source.behaviors.drift = {kind:'drift',vx:8,vy:0,vz:-9};
  const born = arm(f); assert.deepEqual(born.behaviors.drift,f.source.behaviors.drift);
  born.behaviors.drift.vx = 22; assert.equal(f.source.behaviors.drift.vx,8);
});
test('spawn Drift assigned once then movement and rule writes own it', () => {
  const f = fixture(); const born = arm(f,{initialVelocity:{x:10,y:0,z:-(-4)}});
  near(born.transform.position.x,0); update(f.world,0.25); near(born.transform.position.x,2.5);
  born.behaviors.drift.vx = -3; runRules(f.world,[],false); update(f.world,1);
  near(born.transform.position.x,-0.5); near(born.behaviors.drift.vx,-3);
  assert.equal(f.world.children.length,2);
});
for (const mass of [1,7]) for (const friction of [0,0.5]) test('spawn Drift wall bounce and tangential damping '+mass+' '+friction, () => {
  const f = fixture();
  f.source.behaviors.physics = {kind:'physics',mass,bounce:0.5,friction};
  const born = arm(f,{atOwner:true,space:'world',initialVelocity:{x:2,y:0,z:-(3)}});
  const wall = node('Wall'); wall.shape = {kind:'rect',w:2,h:100,color:'#ffffff'};
  wall.transform.position.x = 2; f.world.addChild(wall);
  const frozen = JSON.stringify(wall.transform);
  update(f.world,0.25); collectTouches(f.world,0.25);
  near(born.transform.position.x,0); near(born.behaviors.drift.vx,-1);
  near((-born.behaviors.drift.vz),3*Math.exp(-friction*0.25));
  assert.equal(JSON.stringify(wall.transform),frozen);
  runRules(f.world,[],false); near(born.behaviors.drift.vx,-1);
});
test('spawn own mass controls inverse-mass separation from another solid', () => {
  const f = fixture(); f.source.behaviors.physics = {kind:'physics',mass:3,bounce:0,friction:0};
  const born = arm(f,{atOwner:true,initialVelocity:{x:0,y:0,z:0}});
  const other = node('Other'); other.shape = {kind:'circle',r:1,color:'#ffffff'};
  other.transform.position.x = 1; other.behaviors.physics = {kind:'physics',mass:1,bounce:0,friction:0};
  f.world.addChild(other); collectTouches(f.world,0.1);
  near(born.transform.position.x,-0.25); near(other.transform.position.x,1.75);
});
test('spawn fast projectile meets thin wall at first impact and bounces', () => {
  const f = fixture(); f.source.behaviors.physics = {kind:'physics',mass:1,bounce:1,friction:0};
  const born = arm(f,{initialVelocity:{x:100,y:0,z:0}});
  const wall = node('Wall'); wall.shape = {kind:'rect',w:2,h:100,color:'#ffffff'};
  wall.transform.position.x = 5; f.world.addChild(wall);
  update(f.world,1); collectTouches(f.world,1);
  // Radius one meets the wall left face at four when its center reaches three.
  near(born.transform.position.x,3); near(born.behaviors.drift.vx,-100);
});
/** Exact live editor fixture: rotated local launcher, radius-one projectile, thin wall. */
test('local-space launcher projectile resolves first impact instead of tunneling', () => {
  const f = fixture(); f.owner.transform.rotation.y = Math.PI / 2;
  f.source.behaviors.physics = {kind:'physics',mass:1,bounce:1,friction:0};
  const born = arm(f,{atOwner:true,space:'local',initialVelocity:{x:0,y:0,z:-(-100)}});
  const wall = node('Wall'); wall.shape = {kind:'rect',w:2,h:100,color:'#ffffff'};
  wall.transform.position.x = 5; f.world.addChild(wall);
  near(born.behaviors.drift.vx,100); near((-born.behaviors.drift.vz),0);
  update(f.world,1); near(born.transform.position.x,100);
  const pairs = collectTouches(f.world,1);
  near(born.transform.position.x,3); near(-born.transform.position.z,0);
  near(born.behaviors.drift.vx,-100); near((-born.behaviors.drift.vz),0);
  assert.ok(pairs.some(pair=>pair.includes(born)&&pair.includes(wall)));
});

test('spawn rejects a collapsed destination before allocating a numbered identity', () => {
  const f = fixture(); f.parent.transform.scale.x = 0;
  arm(f,{atOwner:true,parent:{kind:'name',value:'Parent'},initialVelocity:{x:1,y:0,z:-(2)}});
  assert.equal(f.parent.children.length,1);
  f.owner.rules = [{id:'key',when:{kind:'key',code:'KeyS',mode:'tapped'},then:spawnAction(snapshotNode(f.source),{atOwner:true})}];
  runRules(f.world,[],false,{taps:['KeyS']}); assert.equal(f.world.children.at(-1).id,'spawn-1');
});
test('spawn new options preserve subtree birth caps atomically and numbered identity discipline', () => {
  const f = fixture(); f.source.addChild(node('Inside'));
  const then = spawnAction(snapshotNode(f.source),{atOwner:true,space:'local',initialVelocity:{x:1,y:0,z:-(2)}});
  f.owner.rules = [{id:'key',when:{kind:'key',code:'KeyS',mode:'tapped'},then}];
  for(let i=0;i<SPAWN_CAP/2+2;i++) runRules(f.world,[],i===0,{taps:['KeyS']});
  assert.equal(f.world.children.length,1+SPAWN_CAP/2);
  const born = f.world.children.at(-1);
  assert.equal(born.id,'spawn-'+(SPAWN_CAP-1)); assert.equal(born.children[0].id,'spawn-'+SPAWN_CAP);
});
test('spawn keeps root and descendant queue caps and destroy retires their work', () => {
  const f = fixture(); f.source.queueDepthLimit = 0; const child = node('Inside');
  child.queueDepthLimit = 1; f.source.addChild(child);
  const born = arm(f,{atOwner:true,space:'local',initialVelocity:{x:1,y:0,z:-(2)}});
  const action = {kind:'moveBy',dx:1,dz:0,seconds:1,easing:'linear',queued:true};
  assert.equal(startMove(born,action),true); assert.equal(startMove(born,action),false);
  assert.equal(startMove(born.children[0],action),true); assert.equal(startMove(born.children[0],action),true);
  assert.equal(startMove(born.children[0],action),false);
  assert.equal(readQueueState(born).channels.position.queued.length,0);
  const inside = born.children[0]; executeNodeAction(f.world,born,{kind:'destroy'});
  assert.equal(startMove(born,action),false); assert.equal(startMove(inside,action),false);
  assert.equal(readQueueState(inside).channels.position.running,null);
});
for (const space of [undefined,'world','local']) test('spawn editor code parity and serialization '+space, () => {
  const f = fixture(); const options = {atOwner:true,space,x:3,z:-4,initialVelocity:{x:5,y:0,z:-(6)}};
  const visual = f.state.makeSpawnAction(f.source,options);
  // A source must belong to the editor tree, just like a visual source picker.
  assert.equal(visual,null); f.world.addChild(f.source);
  const action = f.state.makeSpawnAction(f.source,options);
  assert.deepEqual(action,spawnAction(snapshotNode(f.source),options));
  assert.equal(f.state.addRule(f.owner,birth(action)),true);
  const saved = serializeScene(f.world), restored = deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(restored),saved);
  const before = JSON.stringify(saved); runRules(restored,[],true); assert.equal(JSON.stringify(saved),before);
});
test('spawn old project round trip adds none of the optional fields', () => {
  const f = fixture(); f.owner.rules = [birth(spawnAction(snapshotNode(f.source)))];
  const saved = serializeScene(f.world), restored = deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(restored),saved);
  const action = restored.children[0].children[0].children[0].rules[0].then;
  for(const key of ['atOwner','space','initialVelocity']) assert.equal(Object.hasOwn(action,key),false);
});
for(const options of [{atOwner:1},{atOwner:null},{space:'screen'},{space:null},{initialVelocity:null},
  {initialVelocity:{x:1}},{initialVelocity:{x:Infinity,y:0,z:0}},{initialVelocity:{x:0,y:0,z:-(NaN)}}]) {
  test('spawn invalid new data rejects atomically '+JSON.stringify(options), () => {
    const f = fixture(), template = snapshotNode(f.source);
    assert.throws(()=>spawnAction(template,options),TypeError);
    const action = {kind:'spawn',template,...options}, before = JSON.stringify(serializeScene(f.world));
    assert.equal(f.state.addRule(f.owner,birth(action)),false);
    assert.equal(JSON.stringify(serializeScene(f.world)),before);
    const saved = serializeScene(f.world); saved.world.rules.push(birth(action));
    assert.throws(()=>validateProject(saved));
  });
}
test('spawn copies option vectors instead of retaining the caller object', () => {
  const f = fixture(), initialVelocity = {x:2,y:0,z:-3};
  const action = spawnAction(snapshotNode(f.source),{initialVelocity}); initialVelocity.x = 99;
  assert.deepEqual(action.initialVelocity,{x:2,y:0,z:-3});
});

/**
 * Joint recipe regressions use the production capture, codec, queue and solver.
 * Template keys are deliberately reused across births to expose raw-ID binding.
 * Every scenario runs in ordinary headless CI, with fixed inputs and no mocks
 * of physics. Console interception is scoped only to assertions about warnings.
 */
import { addJoint as recipeJoint, copyJoints as recipeCopy, captureJointRecipes,
  copyJointRecipes, jointWarning as recipeWarning, MAX_JOINTS } from '../src/joints.js';
import { copyBehavior as recipePhysics } from '../src/systems/movement.js';

/** A selected container is the editor's existing group capture boundary. */
function recipeFixture(kind = 'HINGE') {
  const state = createEditorState(), world = state.root;
  world.children = [];
  const source = node('Assembly'), a = node('A'), b = node('B'), owner = node('Launcher');
  source.id = 'assembly'; a.id = 'a'; b.id = 'b'; owner.id = 'owner';
  for (const n of [a,b]) {
    n.shape = {kind:'circle',r:1,color:'#ffffff'};
    n.behaviors.physics = recipePhysics({kind:'physics',mass:1,angularResponse:true});
  }
  source.addChild(a); source.addChild(b); world.addChild(source); world.addChild(owner);
  recipeJoint(world,{name:'Axle',kind,a:{nodeId:a.id,x:0,y:0,z:0},b:{nodeId:b.id,x:0,y:0,z:0},
    ...(kind === 'HINGE' ? {minAngle:-35,maxAngle:70,motorEnabled:true,motorSpeed:90,motorStrength:180}
      : kind === 'SLIDER' ? {mode:'SPRING',axis:{x:2,y:0,z:-(1)},minTravel:-4,maxTravel:18,stiffness:12,damping:3,motorEnabled:true,motorSpeed:-24,motorStrength:120}
      : {distance:20,...(kind === 'SPRING' && {stiffness:12,damping:3})})});
  return {state,world,source,a,b,owner};
}
function recipeArm(f, action = f.state.makeSpawnAction(f.source)) {
  f.owner.rules = [birth(action)]; runRules(f.world,[],true);
  return f.world.children.at(-1);
}
function recipeKeys(f, action) {
  f.owner.rules = [{id:'again',when:{kind:'key',code:'KeyS',mode:'tapped'},then:action}];
}
const recipeTap = (f,first = false) => runRules(f.world,[],first,{taps:['KeyS']});

test('recipe captures hinge anchors reference limits and motor fields without aliasing', () => {
  const f = recipeFixture(), before = JSON.stringify(f.world.joints);
  const action = f.state.makeSpawnAction(f.source);
  assert.deepEqual(action.template.jointRecipes,f.world.joints);
  assert.notEqual(action.template.jointRecipes[0],f.world.joints[0]);
  action.template.jointRecipes[0].motorSpeed = -9;
  assert.equal(JSON.stringify(f.world.joints),before);
});
test('recipe spawn rebinds only newborn endpoints and leaves original records untouched', () => {
  const f = recipeFixture(), original = f.world.joints[0], before = JSON.stringify(original);
  const born = recipeArm(f), j = f.world.joints[1];
  assert.equal(j.a.nodeId,born.children[0].id); assert.equal(j.b.nodeId,born.children[1].id);
  assert.notEqual(j.a.nodeId,f.a.id); assert.notEqual(j.b.nodeId,f.b.id);
  assert.equal(f.world.joints[0],original); assert.equal(JSON.stringify(original),before);
  assert.equal(j.motorSpeed,original.motorSpeed); assert.equal(j.referenceAngle,original.referenceAngle);
  assert.notEqual(j.name,original.name);
});
for (const kind of ['RIGID','SPRING','SLIDER','HINGE']) test('recipe codec snapshot and project roundtrip '+kind, () => {
  const f = recipeFixture(kind), action = f.state.makeSpawnAction(f.source);
  f.owner.rules = [birth(action)];
  const saved = serializeScene(f.world), text = JSON.stringify(saved);
  const restored = deserializeScene(text,name=>new Node(name));
  assert.equal(JSON.stringify(serializeScene(restored)),text);
  assert.deepEqual(snapshotNode(f.owner).rules[0].then,action);
  assert.deepEqual(restored.children[1].rules[0].then,action);
  runRules(restored,[],true); assert.equal(restored.joints.length,2);
  assert.equal(JSON.stringify(saved),text);
});
test('recipe multi-link parent child assembly remaps every local endpoint', () => {
  const f = recipeFixture('RIGID'); f.source.children.pop(); f.a.addChild(f.b);
  const c = node('C'); c.id = 'c'; f.b.addChild(c);
  recipeJoint(f.world,{name:'Rail',kind:'SLIDER',a:{nodeId:'b'},b:{nodeId:'c'},axis:{x:1,y:0,z:0}});
  const born = recipeArm(f), a = born.children[0], b = a.children[0], c2 = b.children[0];
  assert.deepEqual(f.world.joints.slice(2).map(j=>[j.a.nodeId,j.b.nodeId]),[[a.id,b.id],[b.id,c2.id]]);
  assert.equal(f.world.joints.length,4);
});
test('recipe capture omits one-endpoint and world-point links', () => {
  const f = recipeFixture();
  recipeJoint(f.world,{name:'Outside',kind:'RIGID',a:{nodeId:'a'},b:{nodeId:'owner'},distance:0});
  recipeJoint(f.world,{name:'World',kind:'RIGID',a:{nodeId:'b'},b:{x:1,y:0,z:-(2)},distance:0});
  const captured = f.state.makeSpawnAction(f.source).template.jointRecipes;
  assert.deepEqual(captured.map(j=>j.name),['Axle']);
  assert.equal(f.state.makeSpawnAction(f.a).template.jointRecipes,undefined);
});
test('recipe repeated births are disjoint despite capture keys and live spawn ID collisions', () => {
  const f = recipeFixture(), blocker = node('Reserved'); blocker.id = 'spawn-1'; f.world.addChild(blocker);
  recipeKeys(f,f.state.makeSpawnAction(f.source)); recipeTap(f,true); recipeTap(f);
  const born = f.world.children.slice(-2);
  assert.notEqual(born[0].id,'spawn-1');
  for (let i=0;i<2;i++) assert.deepEqual([f.world.joints[i+1].a.nodeId,f.world.joints[i+1].b.nodeId],born[i].children.map(n=>n.id));
  assert.equal(new Set(f.world.joints.map(j=>j.name)).size,3);
});
test('recipe shared cap reserves pending births and drops whole overflow without consuming IDs', () => {
  const f = recipeFixture();
  while (f.world.joints.length < MAX_JOINTS-1) recipeJoint(f.world,{...f.world.joints[0],name:'Fill '+f.world.joints.length});
  const action = f.state.makeSpawnAction(f.source);
  // A single-link recipe competes for the one remaining slot in this pass.
  action.template.jointRecipes = [action.template.jointRecipes[0]];
  f.owner.rules = [birth(action),{...birth(structuredClone(action)),id:'second'}];
  runRules(f.world,[],true);
  assert.equal(f.world.joints.length,MAX_JOINTS); assert.equal(f.world.children.length,3);
  const first = f.world.children.at(-1); assert.equal(first.id,'spawn-1');
  f.world.joints.pop(); recipeKeys(f,action); recipeTap(f);
  assert.equal(f.world.children.at(-1).id,'spawn-4'); assert.equal(f.world.joints.length,MAX_JOINTS);
});
test('recipe mapping miss logs loudly and admits no nodes joints or identity reservations', () => {
  const f = recipeFixture(), action = f.state.makeSpawnAction(f.source);
  action.template.jointRecipes[0].b.nodeId = 'owner';
  const errors = [], prior = console.error; console.error = message=>errors.push(message);
  try { recipeArm(f,action); } finally { console.error = prior; }
  assert.match(errors.join(' '),/Spawn rejected: Joint recipe endpoint mapping missing/);
  assert.equal(f.world.children.length,2); assert.equal(f.world.joints.length,1);
  recipeKeys(f,f.state.makeSpawnAction(f.source)); recipeTap(f);
  assert.equal(f.world.children.at(-1).id,'spawn-1');
});
for (const field of ['axis','motorStrength','minAngle']) test('recipe invalid authored '+field+' rejects capture API and codec', () => {
  const f = recipeFixture(field === 'axis' ? 'SLIDER' : 'HINGE'), action = f.state.makeSpawnAction(f.source);
  action.template.jointRecipes[0][field] = field === 'axis' ? {x:0,y:0,z:0} : field === 'motorStrength' ? -1 : Infinity;
  assert.throws(()=>spawnAction(action.template),TypeError);
  const saved = serializeScene(f.world); saved.world.rules = [birth(action)];
  assert.throws(()=>validateProject(saved));
});
test('recipe same-body and immovable warnings are accepted no-ops at birth', () => {
  const f = recipeFixture(); delete f.a.behaviors.physics; delete f.b.behaviors.physics;
  recipeJoint(f.world,{name:'Self',kind:'RIGID',a:{nodeId:'a'},b:{nodeId:'a',x:3},distance:10});
  const warnings = [], prior = console.warn; console.warn = message=>warnings.push(message);
  let born;
  try { born = recipeArm(f); } finally { console.warn = prior; }
  assert.equal(f.world.joints.length,4);
  assert.match(warnings.join(' '),/immovable/); assert.match(warnings.join(' '),/same body/);
  for (const j of f.world.joints.slice(2)) assert.match(recipeWarning(j,f.world),/no-op/);
  const before = JSON.stringify(born); update(f.world,1/60); assert.equal(JSON.stringify(born),before);
});
test('recipe destroy retires its live link and reused endpoint identity cannot resurrect it', () => {
  const f = recipeFixture(), born = recipeArm(f), original = f.world.joints[0];
  const endpoint = born.children[1];
  assert.equal(executeNodeAction(f.world,endpoint,{kind:'destroy'}),1);
  assert.deepEqual(f.world.joints,[original]);
  const replacement = node('Replacement'); replacement.id = endpoint.id; born.addChild(replacement);
  update(f.world,1/60); assert.deepEqual(f.world.joints,[original]);
});
test('recipe new identity binding survives later recipe installation and rejects raw replacement', () => {
  const f = recipeFixture(); recipeKeys(f,f.state.makeSpawnAction(f.source));
  recipeTap(f,true); const born = f.world.children.at(-1), id = born.children[1].id;
  recipeTap(f); const replacement = node('Replacement'); replacement.id = id;
  born.children[1] = replacement; update(f.world,1/60);
  assert.equal(f.world.joints.length,2);
  assert.ok(f.world.joints.every(j=>j.b.nodeId !== id));
});
test('recipe code and panel capture share byte-identical actions and replay results', () => {
  function replay(code) {
    const f = recipeFixture(), template = captureJointRecipes(f.world,snapshotNode(f.source));
    const action = code ? spawnAction(template,{x:100}) : f.state.makeSpawnAction(f.source,{x:100});
    assert.deepEqual(action,f.state.makeSpawnAction(f.source,{x:100}));
    recipeArm(f,action); for(let i=0;i<20;i++) update(f.world,1/60);
    return {joints:JSON.stringify(f.world.joints),born:JSON.stringify(snapshotNode(f.world.children.at(-1)))};
  }
  assert.deepEqual(replay(true),replay(false)); assert.deepEqual(replay(true),replay(true));
});
test('recipe absent templates and projects retain byte-identical legacy serialization', () => {
  const f = recipeFixture(); delete f.world.joints;
  const snapshot = snapshotNode(f.source), before = JSON.stringify(snapshot);
  const captured = captureJointRecipes(f.world,snapshotNode(f.source));
  assert.equal(JSON.stringify(captured),before); assert.equal(Object.hasOwn(captured,'jointRecipes'),false);
  assert.equal(JSON.stringify(f.state.makeSpawnAction(f.source)),JSON.stringify(spawnAction(snapshot)));
  f.owner.rules = [birth(spawnAction(snapshot))];
  const saved = JSON.stringify(serializeScene(f.world));
  const restored = deserializeScene(saved,name=>new Node(name));
  assert.equal(JSON.stringify(serializeScene(restored)),saved);
  runRules(restored,[],true); assert.equal(Object.hasOwn(restored,'joints'),false);
});
test('recipe birth and movement queue limits remain whole-subtree and persistent', () => {
  const f = recipeFixture(); f.source.queueDepthLimit = 0; f.b.queueDepthLimit = 1;
  // More nodes than the lifetime birth budget reject without any partial links.
  const action = f.state.makeSpawnAction(f.source);
  for(let i=0;i<SPAWN_CAP;i++) action.template.children.push(snapshotNode(node('Extra '+i)));
  recipeArm(f,action); assert.equal(f.world.children.length,2); assert.equal(f.world.joints.length,1);
  const born = recipeArm(f);
  const move = {kind:'moveBy',dx:1,dz:0,seconds:1,easing:'linear',queued:true};
  assert.equal(startMove(born,move),true); assert.equal(startMove(born,move),false);
  assert.equal(startMove(born.children[1],move),true); assert.equal(startMove(born.children[1],move),true);
  assert.equal(startMove(born.children[1],move),false);
});
test('recipe queued birth under a later destroyed parent creates neither nodes nor joints', () => {
  const f = recipeFixture(), action = f.state.makeSpawnAction(f.source,{parent:{kind:'name',value:'Launcher'}});
  f.owner.rules = [birth(action),{id:'destroy',when:{kind:'worldStart'},then:{kind:'destroy'}}];
  runRules(f.world,[],true); assert.equal(f.world.children.length,1); assert.equal(f.world.joints.length,1);
});
test('recipe detached validator preserves distance and slider records without mutation', () => {
  for (const kind of ['RIGID','SPRING','SLIDER']) {
    const f = recipeFixture(kind), t = f.state.makeSpawnAction(f.source).template, before = JSON.stringify(t);
    assert.deepEqual(copyJointRecipes(t),recipeCopy(t.jointRecipes)); assert.equal(JSON.stringify(t),before);
  }
});

/** Slider motors are ordinary recipe data, never borrowed live bindings. */
test('slider recipe capture spawn and codec preserve motor units stops and fresh bindings',()=>{
  const f=recipeFixture('SLIDER'),action=f.state.makeSpawnAction(f.source);
  const recipe=action.template.jointRecipes[0];
  assert.equal(recipe.motorEnabled,true);assert.equal(recipe.motorSpeed,-24);assert.equal(recipe.motorStrength,120);
  const born=recipeArm(f,action),j=f.world.joints.at(-1);
  assert.equal(j.a.nodeId,born.children[0].id);assert.equal(j.b.nodeId,born.children[1].id);
  assert.notEqual(j.a.nodeId,f.a.id);assert.notEqual(j.b.nodeId,f.b.id);
  for(const key of ['motorEnabled','motorSpeed','motorStrength','minTravel','maxTravel'])assert.equal(j[key],recipe[key]);
  j.motorSpeed=12;assert.equal(recipe.motorSpeed,-24);assert.equal(f.world.joints[0].motorSpeed,-24);
  const saved=serializeScene(f.world);assert.deepEqual(serializeScene(deserializeScene(saved,name=>new Node(name))),saved);
});

/** Named recipe selection follows the existing namespace, not a second solver. */
import { jointMotorSpeedAction as namedMotor, setAttachedJointMotorSpeed as applyNamedMotor } from '../src/joints.js';
test('named recipe actions capture spawn remap and fire against only newborn links',()=>{
  const f=recipeFixture();
  f.a.rules=[{id:'drive',when:{kind:'key',code:'KeyO',label:'o',mode:'tapped'},
    then:{kind:'sequence',actions:[namedMotor(45,{jointName:'Axle'})]}}];
  const action=f.state.makeSpawnAction(f.source),before=JSON.stringify(action);
  assert.equal(action.template.jointRecipes[0].name,'Axle');
  assert.equal(action.template.children[0].rules[0].then.actions[0].jointName,'Axle');
  const born=recipeArm(f,action),j=f.world.joints.at(-1),leaf=born.children[0].rules[0].then.actions[0];
  assert.equal(j.name,born.id+':0:Axle');assert.equal(leaf.jointName,j.name);
  const original=JSON.stringify(f.world.joints[0]);
  assert.equal(applyNamedMotor(f.world,born.children[0],leaf),1);
  assert.equal(j.motorSpeed,Math.PI/4);assert.equal(JSON.stringify(f.world.joints[0]),original);
  assert.equal(JSON.stringify(action),before);
  const saved=serializeScene(f.world);assert.deepEqual(serializeScene(deserializeScene(saved,n=>new Node(n))),saved);
});
test('recipe joint name collision uses exact existing trailing colon precedent',()=>{
  const f=recipeFixture();
  recipeJoint(f.world,{...f.world.joints[0],name:'spawn-1:0:Axle'});
  recipeJoint(f.world,{...f.world.joints[0],name:'spawn-1:0:Axle:'});
  const action=f.state.makeSpawnAction(f.source);
  // Capture just one link so the collision fixture is not itself cloned.
  action.template.jointRecipes=action.template.jointRecipes.slice(0,1);
  const born=recipeArm(f,action);
  assert.equal(born.id,'spawn-1');assert.equal(f.world.joints.at(-1).name,'spawn-1:0:Axle::');
});
for(const name of [undefined,'',' '])test('unnamed recipe remains unaddressable after birth '+String(name),()=>{
  const f=recipeFixture(),data={...f.world.joints[0]};delete data.name;if(name!==undefined)data.name=name;
  f.state.setJoints([data]);const action=f.state.makeSpawnAction(f.source);
  const born=recipeArm(f,action),j=f.world.joints.at(-1);
  assert.equal(j.name,name);assert.equal(Object.hasOwn(j,'name'),name!==undefined);
  assert.equal(j.a.nodeId,born.children[0].id);
});

/** Native depth and height are independent at the shared birth boundary. */
test('native spawn writes XYZ offsets and XYZ velocity without mixing depth and height',()=>{
  const f=fixture();Object.assign(f.owner.transform.position,{x:10,y:20,z:30});
  const born=arm(f,{atOwner:true,x:2,y:3,z:4,initialVelocity:{x:1,y:2,z:3}});
  assert.deepEqual(born.transform.position,{x:12,y:23,z:34});
  assert.deepEqual(born.behaviors.drift,{kind:'drift',vx:1,vy:2,vz:3});
});
for(const depth of [0,1])test('collapsed birth-parent depth admits only representable velocity '+depth,()=>{
  const f=fixture();f.parent.transform.scale.y=0;
  arm(f,{atOwner:true,parent:{kind:'name',value:'Parent'},initialVelocity:{x:1,y:depth,z:2}});
  assert.equal(f.parent.children.length,depth===0?2:1);
  if(depth===0){const born=f.parent.children[1];assert.equal(born.id,'spawn-1');
    assert.equal(born.transform.position.y,7);assert.equal(born.behaviors.drift.vz,2);}
});

test('captured inherited recipes and each birth retain signed native payloads',()=>{
 const world=node('World'),owner=node('Owner'),source=node('Source'),child=node('Child'),nested=node('Nested');
 world.addChild(owner);source.addChild(child);
 for(const current of [source,child,nested]){
  Object.assign(current.transform.position,{x:-0,y:-0,z:-0});Object.assign(current.transform.scale,{x:-0,y:1,z:-0});
  current.behaviors={drift:{kind:'drift',vx:-0,vy:-0,vz:-0}};
 }
 child.rules=[{id:'later',when:{kind:'after',seconds:1000},then:{kind:'sequence',actions:[
 {kind:'cameraSetOffset',x:-0,y:-0,z:-0},spawnAction(snapshotNode(nested))]}}];
 const template=snapshotNode(source),expected=structuredClone(template),action=spawnAction(template,{atOwner:true});
 assert.deepEqual(action.template,expected);template.children[0].position.z=99;assert.deepEqual(action.template,expected);
 owner.rules=[birth(action)];runRules(world,[],true);const born=world.children.at(-1);
 assert.notEqual(born,owner);assert.deepEqual(born.children[0].transform.position,expected.children[0].position);
 assert.deepEqual(born.transform.scale,expected.scale);assert.deepEqual(born.behaviors.drift,{kind:'drift',vx:-0,vy:-0,vz:-0});
 assert.deepEqual(born.children[0].rules,expected.children[0].rules);
 born.children[0].rules[0].then.actions[1].template.position.z=87;assert.deepEqual(action.template,expected);
});
