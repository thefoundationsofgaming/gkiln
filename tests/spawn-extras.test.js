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
  source.transform.position.z = 7;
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
    const t = n.transform, u = Math.cos(t.rotation.z), v = Math.sin(t.rotation.z);
    const sx = x*t.scale.x, sy = y*t.scale.y;
    x = u*sx-v*sy+(vector ? 0 : t.position.x);
    y = v*sx+u*sy+(vector ? 0 : t.position.y);
  }
  return [x,y];
}
function chain(f) { return [f.owner,f.parent,f.grand,f.world]; }
function setupChain(f) {
  Object.assign(f.grand.transform.position, { x: 100, y: 200 });
  f.grand.transform.rotation.z = Math.PI/2;
  Object.assign(f.grand.transform.scale, { x: 2, y: 3 });
  Object.assign(f.parent.transform.position, { x: 10, y: 20 });
  f.parent.transform.rotation.z = -Math.PI/2;
  Object.assign(f.parent.transform.scale, { x: 4, y: 5 });
  Object.assign(f.owner.transform.position, { x: 1, y: 2 });
  f.owner.transform.rotation.z = Math.PI/2;
  Object.assign(f.owner.transform.scale, { x: 2, y: 3 });
}

test('spawn owner origin includes a rotated grandparent and scaled parent', () => {
  const f = fixture(); setupChain(f);
  const born = arm(f, { atOwner: true });
  near(matrix(f.world,born)[4],52); near(matrix(f.world,born)[5],240);
  assert.equal(born.transform.position.z,7);
});
for (const space of ['local','world']) test('spawn '+space+' hand-derived offset and velocity', () => {
  const f = fixture(); setupChain(f);
  const born = arm(f, { atOwner: true, space, x: 3, y: 4, initialVelocity: { x: 5, y: 6 } });
  const p = matrix(f.world,born), d = born.behaviors.drift;
  near(p[4],space === 'local' ? -92 : 55); near(p[5],space === 'local' ? 300 : 244);
  near(d.vx,space === 'local' ? -216 : 5); near(d.vy,space === 'local' ? 100 : 6);
  assert.equal(born.transform.position.z,7);
});
for (const angle of [0.17,-0.8,Math.PI/2]) for (const space of ['local','world']) {
  test('spawn affine proof through shear reflection and root rotation '+angle+' '+space, () => {
    const f = fixture(); setupChain(f);
    f.grand.transform.rotation.z = angle; f.parent.transform.scale.x = -4;
    f.world.transform.rotation.z = 0.31; f.world.transform.scale.y = 0.75;
    f.world.transform.position.x = 18;
    const expected = space === 'local' ? point(chain(f),3,4) : point(chain(f),0,0).map((v,i)=>v+[3,4][i]);
    const velocity = space === 'local' ? point(chain(f),5,6,true) : [5,6];
    const born = arm(f,{ atOwner:true, space, x:3, y:4, initialVelocity:{x:5,y:6} });
    const p = matrix(f.world,born), root = matrix(f.world,f.world), drift = born.behaviors.drift;
    near(p[4],expected[0]); near(p[5],expected[1]);
    near(root[0]*drift.vx+root[2]*drift.vy,velocity[0]);
    near(root[1]*drift.vx+root[3]*drift.vy,velocity[1]);
  });
}
test('spawn child converts placement and Drift into the selected parent space', () => {
  const f = fixture(); setupChain(f);
  arm(f,{ atOwner:true, space:'local', x:3,y:4,initialVelocity:{x:5,y:6},parent:{kind:'name',value:'Parent'} });
  const born = f.parent.children.at(-1), p = matrix(f.world,born), m = matrix(f.world,f.parent);
  near(p[4],-92); near(p[5],300);
  near(m[0]*born.behaviors.drift.vx+m[2]*born.behaviors.drift.vy,-216);
  near(m[1]*born.behaviors.drift.vx+m[3]*born.behaviors.drift.vy,100);
  const before = p.slice(4); update(f.world,0.1);
  near(matrix(f.world,born)[4],before[0]-21.6); near(matrix(f.world,born)[5],before[1]+10);
});
test('spawn at owner overrides the old touch anchor only when enabled', () => {
  for (const atOwner of [undefined,false,true]) {
    const f = fixture(); setupChain(f); const touched = node('Touched');
    Object.assign(touched.transform.position,{x:9,y:8}); f.world.addChild(touched);
    const then = spawnAction(snapshotNode(f.source),{atOwner});
    f.owner.rules = [{id:'touch',when:{kind:'touch',target:'Touched'},then}];
    runRules(f.world,[[f.owner,touched]],true);
    const p = matrix(f.world,f.world.children.at(-1));
    near(p[4],atOwner ? 52 : 9); near(p[5],atOwner ? 240 : 8);
  }
});
test('spawn absent options preserve additive legacy positions rather than pretend world math', () => {
  const f = fixture(); setupChain(f); const born = arm(f,{x:3,y:4});
  near(born.transform.position.x,114); near(born.transform.position.y,226);
  assert.equal(born.behaviors.drift,undefined);
  assert.equal(born.name,'Copy'); assert.equal(born.id,'spawn-1');
});
test('spawn omitted initial velocity preserves template Drift without adding or sharing it', () => {
  const f = fixture(); f.source.behaviors.drift = {kind:'drift',vx:8,vy:9};
  const born = arm(f); assert.deepEqual(born.behaviors.drift,f.source.behaviors.drift);
  born.behaviors.drift.vx = 22; assert.equal(f.source.behaviors.drift.vx,8);
});
test('spawn Drift assigned once then movement and rule writes own it', () => {
  const f = fixture(); const born = arm(f,{initialVelocity:{x:10,y:-4}});
  near(born.transform.position.x,0); update(f.world,0.25); near(born.transform.position.x,2.5);
  born.behaviors.drift.vx = -3; runRules(f.world,[],false); update(f.world,1);
  near(born.transform.position.x,-0.5); near(born.behaviors.drift.vx,-3);
  assert.equal(f.world.children.length,2);
});
for (const mass of [1,7]) for (const friction of [0,0.5]) test('spawn Drift wall bounce and tangential damping '+mass+' '+friction, () => {
  const f = fixture();
  f.source.behaviors.physics = {kind:'physics',mass,bounce:0.5,friction};
  const born = arm(f,{atOwner:true,space:'world',initialVelocity:{x:2,y:3}});
  const wall = node('Wall'); wall.shape = {kind:'rect',w:2,h:100,color:'#ffffff'};
  wall.transform.position.x = 2; f.world.addChild(wall);
  const frozen = JSON.stringify(wall.transform);
  update(f.world,0.25); collectTouches(f.world,0.25);
  near(born.transform.position.x,0); near(born.behaviors.drift.vx,-1);
  near(born.behaviors.drift.vy,3*Math.exp(-friction*0.25));
  assert.equal(JSON.stringify(wall.transform),frozen);
  runRules(f.world,[],false); near(born.behaviors.drift.vx,-1);
});
test('spawn own mass controls inverse-mass separation from another solid', () => {
  const f = fixture(); f.source.behaviors.physics = {kind:'physics',mass:3,bounce:0,friction:0};
  const born = arm(f,{atOwner:true,initialVelocity:{x:0,y:0}});
  const other = node('Other'); other.shape = {kind:'circle',r:1,color:'#ffffff'};
  other.transform.position.x = 1; other.behaviors.physics = {kind:'physics',mass:1,bounce:0,friction:0};
  f.world.addChild(other); collectTouches(f.world,0.1);
  near(born.transform.position.x,-0.25); near(other.transform.position.x,1.75);
});
test('spawn fast projectile meets thin wall at first impact and bounces', () => {
  const f = fixture(); f.source.behaviors.physics = {kind:'physics',mass:1,bounce:1,friction:0};
  const born = arm(f,{initialVelocity:{x:100,y:0}});
  const wall = node('Wall'); wall.shape = {kind:'rect',w:2,h:100,color:'#ffffff'};
  wall.transform.position.x = 5; f.world.addChild(wall);
  update(f.world,1); collectTouches(f.world,1);
  // Radius one meets the wall left face at four when its center reaches three.
  near(born.transform.position.x,3); near(born.behaviors.drift.vx,-100);
});
/** Exact live editor fixture: rotated local launcher, radius-one projectile, thin wall. */
test('local-space launcher projectile resolves first impact instead of tunneling', () => {
  const f = fixture(); f.owner.transform.rotation.z = Math.PI / 2;
  f.source.behaviors.physics = {kind:'physics',mass:1,bounce:1,friction:0};
  const born = arm(f,{atOwner:true,space:'local',initialVelocity:{x:0,y:-100}});
  const wall = node('Wall'); wall.shape = {kind:'rect',w:2,h:100,color:'#ffffff'};
  wall.transform.position.x = 5; f.world.addChild(wall);
  near(born.behaviors.drift.vx,100); near(born.behaviors.drift.vy,0);
  update(f.world,1); near(born.transform.position.x,100);
  const pairs = collectTouches(f.world,1);
  near(born.transform.position.x,3); near(born.transform.position.y,0);
  near(born.behaviors.drift.vx,-100); near(born.behaviors.drift.vy,0);
  assert.ok(pairs.some(pair=>pair.includes(born)&&pair.includes(wall)));
});

test('spawn rejects a collapsed destination before allocating a numbered identity', () => {
  const f = fixture(); f.parent.transform.scale.x = 0;
  arm(f,{atOwner:true,parent:{kind:'name',value:'Parent'},initialVelocity:{x:1,y:2}});
  assert.equal(f.parent.children.length,1);
  f.owner.rules = [{id:'key',when:{kind:'key',code:'KeyS',mode:'tapped'},then:spawnAction(snapshotNode(f.source),{atOwner:true})}];
  runRules(f.world,[],false,{taps:['KeyS']}); assert.equal(f.world.children.at(-1).id,'spawn-1');
});
test('spawn new options preserve subtree birth caps atomically and numbered identity discipline', () => {
  const f = fixture(); f.source.addChild(node('Inside'));
  const then = spawnAction(snapshotNode(f.source),{atOwner:true,space:'local',initialVelocity:{x:1,y:2}});
  f.owner.rules = [{id:'key',when:{kind:'key',code:'KeyS',mode:'tapped'},then}];
  for(let i=0;i<SPAWN_CAP/2+2;i++) runRules(f.world,[],i===0,{taps:['KeyS']});
  assert.equal(f.world.children.length,1+SPAWN_CAP/2);
  const born = f.world.children.at(-1);
  assert.equal(born.id,'spawn-'+(SPAWN_CAP-1)); assert.equal(born.children[0].id,'spawn-'+SPAWN_CAP);
});
test('spawn keeps root and descendant queue caps and destroy retires their work', () => {
  const f = fixture(); f.source.queueDepthLimit = 0; const child = node('Inside');
  child.queueDepthLimit = 1; f.source.addChild(child);
  const born = arm(f,{atOwner:true,space:'local',initialVelocity:{x:1,y:2}});
  const action = {kind:'moveBy',dx:1,dy:0,seconds:1,easing:'linear',queued:true};
  assert.equal(startMove(born,action),true); assert.equal(startMove(born,action),false);
  assert.equal(startMove(born.children[0],action),true); assert.equal(startMove(born.children[0],action),true);
  assert.equal(startMove(born.children[0],action),false);
  assert.equal(readQueueState(born).channels.position.queued.length,0);
  const inside = born.children[0]; executeNodeAction(f.world,born,{kind:'destroy'});
  assert.equal(startMove(born,action),false); assert.equal(startMove(inside,action),false);
  assert.equal(readQueueState(inside).channels.position.running,null);
});
for (const space of [undefined,'world','local']) test('spawn editor code parity and serialization '+space, () => {
  const f = fixture(); const options = {atOwner:true,space,x:3,y:4,initialVelocity:{x:5,y:6}};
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
  {initialVelocity:{x:1}},{initialVelocity:{x:Infinity,y:0}},{initialVelocity:{x:0,y:NaN}}]) {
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
  const f = fixture(), initialVelocity = {x:2,y:3};
  const action = spawnAction(snapshotNode(f.source),{initialVelocity}); initialVelocity.x = 99;
  assert.deepEqual(action.initialVelocity,{x:2,y:3});
});
