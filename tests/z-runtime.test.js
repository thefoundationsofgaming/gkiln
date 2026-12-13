/**
 * Executable additive Z runtime contracts. These do not open the basis migration
 * gate: planar collision, rules and projection still require conversion.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { toZUpTransform } from '../src/z-up-authored.js';
import { Transform, composeWorldTransform } from '../src/transform.js';
import { Node } from '../src/node.js';
import { copyBehavior, copyGravity, update, readZState, setZPosition, setZVelocity, setGroundHeight, applyVelocityAction } from '../src/systems/movement.js';
import { runRules } from '../src/systems/rules.js';
import { serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';
import { finishSleepFrame, isSleeping } from '../src/sleep.js';

/** Old geometry samples enter the canonical door once, not the runtime as XY. */
function canonicalFixture(options){return new Transform(toZUpTransform(new Transform(options)));}
const identity = () => [1,0,0,1,0,0];
function scene(vz = 3) {
  const world = new Node('World'), body = new Node('Body');
  body.behaviors = { drift: {kind:'drift',vx:2,vy:4,vz},
    physics: {kind:'physics',mass:1,bounce:0,friction:0} };
  world.addChild(body);
  return {world,body};
}

test('Z chain composes parent translation and scale without changing Canvas entries', () => {
  const parent = composeWorldTransform(identity(), canonicalFixture({position:{x:3,y:5,z:7},scale:{z:2}}));
  const child = composeWorldTransform(parent, canonicalFixture({position:{x:11,y:13,z:17},scale:{z:3}}));
  assert.deepEqual([...child], [1,0,0,1,14,18]);
  assert.equal(child.z, 41);
  assert.equal(child.scaleZ, 6);
  assert.deepEqual(Object.keys(child), ['0','1','2','3','4','5']);
});

test('zero Z scale is not replaced by identity', () => {
  const parent = composeWorldTransform(identity(), canonicalFixture({position:{z:7},scale:{z:0}}));
  const child = composeWorldTransform(parent, canonicalFixture({position:{z:17},scale:{z:3}}));
  assert.equal(child.z, 7);
  assert.equal(child.scaleZ, 0);
});

test('planar transform values and context operations stay identical', () => {
  const calls = [], context = Object.fromEntries(['translate','rotate','scale'].map(k=>[k,(...v)=>calls.push([k,...v])]));
  const value = composeWorldTransform(identity(), canonicalFixture({position:{x:2,y:3},scale:{x:4,y:5}}), context);
  assert.deepEqual(value, [4,0,0,5,2,3]);
  assert.equal(value.z, 0);
  assert.equal(value.scaleZ, 1);
  assert.deepEqual(calls, [['translate',2,3],['rotate',0],['scale',4,5]]);
});

test('drift and bounce validate optional Z without authoring absent values', () => {
  for (const kind of ['drift','bounce']) {
    assert.deepEqual(copyBehavior({kind,vx:1,vy:2}), {kind,vx:1,vy:2});
    assert.deepEqual(copyBehavior({kind,vx:1,vy:2,vz:0}), {kind,vx:1,vy:2,vz:0});
    assert.equal(copyBehavior({kind,vx:1,vy:2,vz:NaN}), null);
  }
});

test('gravity validates optional Z and preserves absence', () => {
  assert.deepEqual(copyGravity({x:0,y:4}), {x:0,y:4});
  assert.deepEqual(copyGravity({x:0,y:0,z:-9}), {x:0,y:0,z:-9});
  assert.throws(()=>copyGravity({x:0,y:0,z:Infinity}), TypeError);
  assert.equal(copyGravity(undefined), undefined);
});

test('fixed step integrates positive Z velocity and negative Z gravity', () => {
  const {world,body} = scene(3);
  world.gravity = {x:0,y:0,z:-2};
  update(world, 0.5);
  assert.deepEqual(body.transform.position, {x:1,y:2,z:1});
  assert.equal(body.behaviors.drift.vz, 2);
});

test('world Z gravity is converted through the parent scale', () => {
  const {world,body} = scene(0);
  world.transform.scale.z = 2;
  world.gravity = {x:0,y:0,z:-8};
  update(world, 0.5);
  assert.equal(body.behaviors.drift.vz, -2);
  assert.equal(body.transform.position.z, -1);
});

test('collapsed parent Z scale receives no unrepresentable Z impulse', () => {
  const {world,body} = scene(0);
  world.transform.scale.z = 0;
  world.gravity = {x:0,y:0,z:-8};
  update(world, 0.5);
  assert.equal(body.behaviors.drift.vz, 0);
  assert.equal(body.transform.position.z, 0);
});

test('two identical Z dynamics runs have identical every-step traces', () => {
  function trace() {
    const {world,body} = scene(13), result = [];
    world.gravity = {x:0,y:0,z:-9.8};
    for (let i=0;i<120;i++) {
      update(world,1/60);
      result.push([body.transform.position.z,body.behaviors.drift.vz]);
    }
    return result;
  }
  const a = trace(), b = trace();
  assert.deepEqual(a,b);
  assert.notEqual(a[0][0],a[119][0]);
});

test('moving solely in Z cannot earn a sleep window', () => {
  const {world,body} = scene(3);
  body.behaviors.drift.vx = body.behaviors.drift.vy = 0;
  body.behaviors.physics.sleep = true;
  for (let i=0;i<90;i++) {update(world,1/60);finishSleepFrame(world);}
  assert.equal(isSleeping(body),false);
  assert.ok(body.transform.position.z > 4);
});


test('authored floor clamps a falling crossing and reports landing for one step', () => {
  const {world,body} = scene(-10);
  setGroundHeight(body,0);
  setZPosition(body,1);
  world.gravity = {x:0,y:0,z:-2};
  update(world,0.2);
  assert.equal(body.transform.position.z,0);
  assert.deepEqual(readZState(body), {z:0,velocity:0,groundHeight:0,grounded:true,landed:true});
  update(world,0.2);
  assert.equal(readZState(body).landed,false);
  assert.equal(readZState(body).grounded,true);
});

test('standing on a floor without falling is grounded but is not a landing', () => {
  const {world,body} = scene(0);
  setGroundHeight(body,0);
  update(world,0.1);
  assert.equal(readZState(body).grounded,true);
  assert.equal(readZState(body).landed,false);
});

test('positive Z velocity jumps, with one new landing only after falling back', () => {
  const {world,body} = scene(0);
  setGroundHeight(body,0);
  world.gravity = {x:0,y:0,z:-10};
  update(world,0.1);
  setZVelocity(body,5);
  update(world,0.1);
  assert.equal(readZState(body).grounded,false);
  assert.equal(readZState(body).landed,false);
  assert.ok(body.transform.position.z>0);
  let landed = 0;
  for(let i=0;i<30;i++) {update(world,0.1);landed+=Number(readZState(body).landed);}
  assert.equal(landed,1);
  assert.equal(readZState(body).grounded,true);
});

test('each body owns its authored world ground height', () => {
  const {world,body} = scene(-10), other = new Node('Other');
  other.behaviors = {drift:{kind:'drift',vx:0,vy:0,vz:-10},physics:{kind:'physics'}};
  world.addChild(other);
  setZPosition(body,10);setZPosition(other,10);
  setGroundHeight(body,2);setGroundHeight(other,7);
  update(world,1);
  assert.equal(body.transform.position.z,2);
  assert.equal(other.transform.position.z,7);
  assert.equal(readZState(body).landed,true);
  assert.equal(readZState(other).landed,true);
});

test('ground absence never invents a floor and explicit ground is removable', () => {
  const {world,body} = scene(-10);
  update(world,1);
  assert.equal(body.transform.position.z,-10);
  assert.equal(readZState(body).groundHeight,undefined);
  setGroundHeight(body,0);setZPosition(body,1);
  setGroundHeight(body,undefined);
  update(world,1);
  assert.equal(body.transform.position.z,-9);
  assert.equal(readZState(body).grounded,false);
});

test('world floor correction respects parent Z translation and negative scale', () => {
  const {world,body} = scene(10);
  world.transform.position.z=10;world.transform.scale.z=-2;
  setGroundHeight(body,4);setZPosition(body,1);
  update(world,1);
  assert.equal(body.transform.position.z,3);
  assert.equal(readZState(body).grounded,true);
});

test('floor rest is stable and sleep eligible, jump wakes it', () => {
  const {world,body} = scene(0);
  body.behaviors.drift.vx=body.behaviors.drift.vy=0;
  body.behaviors.physics.sleep=true;
  world.gravity={x:0,y:0,z:-10};
  setGroundHeight(body,0);setZPosition(body,1);
  for(let i=0;i<180;i++) {update(world,1/60);finishSleepFrame(world);}
  assert.equal(body.transform.position.z,0);
  assert.equal(isSleeping(body),true);
  setZVelocity(body,3);
  assert.equal(isSleeping(body),false);
  update(world,1/60);
  assert.ok(body.transform.position.z>0);
});

test('Z writes reject nonfinite values atomically and detach read snapshots', () => {
  const {world,body} = scene(3);
  assert.equal(setGroundHeight(body,4),true);
  assert.equal(setGroundHeight(body,NaN),false);
  assert.equal(setZPosition(body,Infinity),false);
  assert.equal(setZVelocity(body,NaN),false);
  assert.equal(copyBehavior({...body.behaviors.physics,groundHeight:Infinity}),null);
  assert.equal(copyBehavior({...body.behaviors.physics}).groundHeight,4);
  const state=readZState(body);state.groundHeight=100;
  assert.equal(readZState(body).groundHeight,4);
  assert.equal(body.transform.position.z,0);
  assert.equal(readZState(body).velocity,3);
});


test('independent depth gravity remains representable when the native XZ plane collapses', () => {
  const {world,body} = scene(0);
  world.transform.scale.x=0;world.transform.scale.y=2;
  body.behaviors.drift={kind:'drift',vx:2,vy:0,vz:-4};
  world.gravity={x:7,y:-8,z:-8};
  update(world,0.5);
  assert.equal(body.behaviors.drift.vx,2);
  assert.equal(body.behaviors.drift.vy,-2);
  assert.equal(body.behaviors.drift.vz,-4);
  assert.equal(body.transform.position.y,-1);
  assert.equal(body.transform.position.z,-2);
});

test('an explicitly authored floor does not respond to a sensor body', () => {
  const {world,body} = scene(-10);
  body.behaviors.physics.sensor=true;
  setGroundHeight(body,0);setZPosition(body,1);
  update(world,1);
  assert.equal(body.transform.position.z,-9);
  assert.equal(readZState(body).grounded,false);
  assert.equal(readZState(body).landed,false);
});

test('push stop and reverse rules use exactly the direct XYZ velocity core', () => {
  for(const action of [{kind:'push',vx:1,vy:2,vz:5},{kind:'stop'},{kind:'reverse'}]) {
    const code=scene(3), visual=scene(3);
    visual.body.rules=[{id:'velocity',when:{kind:'worldStart'},then:action}];
    assert.equal(applyVelocityAction(code.body,action),true);
    runRules(visual.world,[],true);
    assert.deepEqual(visual.body.behaviors,code.body.behaviors);
  }
});

test('velocity action validation is atomic and planar absence stays absent', () => {
  const {body} = scene(3), before=JSON.stringify(body.behaviors);
  assert.equal(applyVelocityAction(body,{kind:'push',vx:7,vy:8,vz:NaN}),false);
  assert.equal(JSON.stringify(body.behaviors),before);
  delete body.behaviors.drift.vz;
  for(const action of [{kind:'push',vx:1,vy:2},{kind:'reverse'},{kind:'stop'}]) {
    applyVelocityAction(body,action);
    assert.equal(Object.hasOwn(body.behaviors.drift,'vz'),false);
  }
});

test('Z gravity ground and impulse roundtrip through canonical publication without a storage rewrite', () => {
  const {world,body} = scene(3);
  body.id='body';world.gravity={x:0,y:0,z:-8};
  setGroundHeight(body,2);
  body.rules=[{id:'push-z',when:{kind:'worldStart'},then:{kind:'push',vx:0,vy:0,vz:4}}];
  const saved=serializeScene(world,'Z authored data');
  assert.equal(saved.schemaVersion,18);
  const loaded=deserializeScene(saved,name=>new Node(name));
  assert.equal(loaded.children[0].behaviors.physics.groundHeight,2);
  assert.equal(loaded.children[0].behaviors.drift.vz,3);
  assert.equal(loaded.gravity.z,-8);
  runRules(loaded,[],true);
  assert.equal(loaded.children[0].behaviors.drift.vz,7);
  const invalid=structuredClone(saved);invalid.world.children[0].rules[0].then.vz=Infinity;
  assert.throws(()=>validateProject(invalid));
});

test('older project normalization invents no per-body ground data', () => {
  const {world} = scene(0), saved=serializeScene(world);
  delete saved.world.children[0].behaviors.find(b=>b.kind==='drift').vz;
  saved.schemaVersion=12;
  const loaded=deserializeScene(saved,name=>new Node(name));
  const physics=loaded.children[0].behaviors.physics;
  assert.equal(Object.hasOwn(physics,'groundHeight'),false);
  assert.equal(readZState(loaded.children[0]).groundHeight,undefined);
});

test('unsupported schema remains rejected after canonical publication', () => {
  const {world} = scene(0), saved=serializeScene(world);
  saved.schemaVersion=19;
  assert.throws(()=>validateProject(saved),/Unsupported/);
});

/** Support planes select ordinary native geometry, not a historical runtime. */
test('explicit support planes validate axis data without adding a default field', () => {
  const base={kind:'physics',mass:1,bounce:0,friction:0,groundHeight:-0};
  for(const groundAxis of ['x','y','z']) {
    const copy=copyBehavior({...base,groundAxis});
    assert.equal(copy.groundAxis,groundAxis);
    assert.ok(Object.is(copy.groundHeight,-0));
  }
  assert.equal(copyBehavior({...base,groundAxis:'depth'}),null);
  assert.equal(Object.hasOwn(copyBehavior(base),'groundAxis'),false);
});

test('native Y support cancels only depth speed and emits a single falling edge', () => {
  const {world,body}=scene(3);
  body.transform.position.y=1;
  body.behaviors.drift.vy=-10;
  body.behaviors.physics.groundHeight=0;
  body.behaviors.physics.groundAxis='y';
  update(world,0.2);
  assert.equal(body.transform.position.y,0);
  assert.equal(body.behaviors.drift.vy,0);
  assert.equal(body.behaviors.drift.vx,2);
  assert.equal(body.behaviors.drift.vz,3);
  assert.equal(readZState(body).landed,true);
  update(world,0.2);
  assert.equal(readZState(body).grounded,true);
  assert.equal(readZState(body).landed,false);
});

test('support uses inherited world Y scale and rejects a collapsed depth plane', () => {
  for(const scale of [2,-2,0]) {
    const {world,body}=scene(3);
    world.transform.position.y=5;world.transform.scale.y=scale;
    body.transform.position.y=scale ? 2/scale : 1;
    body.behaviors.drift.vy=scale ? -10/scale : -10;
    body.behaviors.physics.groundHeight=5;
    body.behaviors.physics.groundAxis='y';
    update(world,0.3);
    assert.equal(readZState(body).grounded,scale!==0);
    assert.equal(readZState(body).landed,scale!==0);
    if(scale) assert.equal(body.transform.position.y,(5-5)/scale);
    else assert.equal(body.behaviors.drift.vy,-10);
  }
});

test('native X support preserves tangential Z and independent Y motion', () => {
  const {world,body}=scene(3);
  body.transform.position.x=1;body.behaviors.drift.vx=-10;
  body.behaviors.physics.groundHeight=0;body.behaviors.physics.groundAxis='x';
  update(world,0.2);
  assert.equal(body.transform.position.x,0);
  assert.equal(body.behaviors.drift.vx,0);
  assert.equal(body.behaviors.drift.vy,4);
  assert.equal(body.behaviors.drift.vz,3);
  assert.equal(readZState(body).landed,true);
});

/**
 * Independent old-depth reference, transcribed from immutable main
 * 1fae8a6270eb61aef9c0caa482466457e603a7ea movement support arithmetic.
 * Keep its evaluation order: sum then scale, direct inverse assignment, +0 stop.
 * This is a before-trace oracle, never imported by production code.
 */
function oldDepthStep(state,scale,origin,height,dt,sensor=false) {
  const before=origin+state.z*scale;
  for(const mover of state.movers) state.z=state.z+mover.vz*dt;
  const previous=state.grounded;
  state.grounded=false;state.landed=false;
  if(!Number.isFinite(height)||!scale||sensor) return;
  const velocity=state.movers.reduce((v,b)=>v+(b.vz??0),0)*scale;
  const z=origin+state.z*scale;
  if(velocity<=0 && before>=height && z<=height) {
    state.z=(height-origin)/scale;
    for(const mover of state.movers) if(mover.vz!==undefined) mover.vz=0;
    state.grounded=true;
    state.landed=velocity<0 && before>height && !previous;
  }
}

for(const scale of [1,-1,.3,-1.7,0,-0]) {
  test('old depth floor every-step exact before and native Y after, scale '+String(scale),()=>{
    const {world,body}=scene(0),origin=5.1,height=.1,dt=1/60;
    world.transform.position.y=origin;world.transform.scale.y=scale;
    // Independent support remains valid even if the unrelated plane collapses.
    world.transform.scale.x=0;world.transform.rotation.y=.7;
    body.transform.position.y=scale ? (height-origin+1)/scale : -0;
    const speed=scale ? -3/scale : -0;
    body.behaviors={physics:{kind:'physics',groundHeight:height,groundAxis:'y'},
      drift:{kind:'drift',vx:0,vy:speed,vz:0},
      extra:{kind:'drift',vx:0,vy:speed/3,vz:0}};
    const old={z:body.transform.position.y,movers:[{vz:speed},{vz:speed/3}],grounded:false,landed:false};
    for(let frame=0;frame<120;frame++) {
      oldDepthStep(old,scale,origin,height,dt);
      update(world,dt);
      assert.deepEqual([body.transform.position.y,body.behaviors.drift.vy,body.behaviors.extra.vy,
        readZState(body).grounded,readZState(body).landed],
        [old.z,old.movers[0].vz,old.movers[1].vz,old.grounded,old.landed],'frame '+frame);
    }
  });
}
