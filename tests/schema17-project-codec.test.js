/**
 * Frozen old-project admission contracts at the pending codec boundary.
 * No migration or mounted runtime proof is implied by admission alone.
 * All numbers compare exactly, including signed zero and rejected nonfinites.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { serializeScene, validateProject } from '../editor/js/project.js';
import { validateSchema17Project } from '../src/schema17-project-codec.js';
import { toZUpAuthoredTree, toZUpAuthoredPresets } from '../src/z-up-authored.js';

/** Old local XY tree, independent old depth, and no inferred floor. */
function node(id='old') {
  return {id,name:id,tags:[],position:{x:-0,y:0,z:-0},children:[],
    behaviors:[{kind:'drift',vx:-0,vy:2,vz:-0}],rules:[]};
}
/** Use only the empty real envelope; all position-bearing fixtures are old. */
function project() {
  // This fixture is authored XY, never the chart chosen by current publication.
  return {...serializeScene(new Node('Scene'),'old'),schemaVersion:17,world:node()};
}
function rule(then) { return {id:'r',when:{kind:'worldStart'},then}; }
function move() { return {kind:'moveBy',dx:-0,dy:0,seconds:0,easing:'linear'}; }
function freeze(value) {
  if (value && typeof value==='object') {Object.values(value).forEach(freeze);Object.freeze(value);}
  return value;
}

test('frozen project admission reaches XY leaves in rules presets and nested captured births',()=>{
  const p=project(),birth=node('birth'),inner=node('inner');
  inner.rules=[rule(move())];
  birth.rules=[rule({kind:'spawn',template:inner,y:-0})];
  p.world.rules=[rule({kind:'sequence',actions:[move(),{kind:'spawn',template:birth}]})];
  p.sequencePresets=[{id:'unused',name:'Unused',actions:[{kind:'spawn',template:birth},
    {kind:'copyPositionToVariables',nodeId:'old',xVariable:'x',yVariable:'y'},
    {kind:'copyTouchToVariables',space:'world',xVariable:'x',yVariable:'y'}]}];
  freeze(p);const accepted=validateSchema17Project(p);
  assert.deepEqual(accepted.world.rules,p.world.rules);
  assert.deepEqual(accepted.sequencePresets,p.sequencePresets);
  const tree=toZUpAuthoredTree(accepted.world),presets=toZUpAuthoredPresets(accepted.sequencePresets);
  assert.ok(Object.is(tree.rules[0].then.actions[0].dz,-0));
  assert.ok(Object.is(tree.rules[0].then.actions[1].template.rules[0].then.z,0));
  assert.equal(presets[0].actions[1].zVariable,'y');
  assert.notEqual(accepted.world.rules[0].then.actions[1].template,birth);
  assert.notEqual(accepted.sequencePresets[0].actions[0].template,birth);
});

test('frozen admission rejects nonfinite unused preset leaf before transport',()=>{
  const p=project();p.sequencePresets=[{id:'unused',name:'Unused',actions:[{...move(),dy:Infinity}]}];
  assert.throws(()=>validateSchema17Project(p));
});
test('frozen admission rejects malformed rules inside recursively captured templates',()=>{
  const p=project(),birth=node('birth'),inner=node('inner');
  inner.rules=[rule({kind:'copyTouchToVariables',space:'world',xVariable:'same',yVariable:'same'})];
  birth.rules=[rule({kind:'spawn',template:inner})];
  p.world.rules=[rule({kind:'spawn',template:birth})];
  assert.throws(()=>validateSchema17Project(p));
});
test('frozen admission checks unknown and duplicate identities without altering source',()=>{
  const p=project();p.world.children=[node('old')];freeze(p);
  assert.throws(()=>validateSchema17Project(p));
  assert.equal(p.world.children[0].id,'old');
});
test('frozen admission retains exact detached signs and rejects nonfinite coordinates',()=>{
  const p=project();const accepted=validateSchema17Project(freeze(p));
  assert.ok(Object.is(accepted.world.position.x,-0));assert.ok(Object.is(accepted.world.position.z,-0));
  accepted.world.position.x=5;assert.ok(Object.is(p.world.position.x,-0));
  const bad=project();bad.world.position.z=NaN;assert.throws(()=>validateSchema17Project(bad));
});
for (let schemaVersion=1;schemaVersion<=17;schemaVersion++) {
  test('frozen historical admission normalizes schema '+schemaVersion+' without ground',()=>{
    const p=project();p.schemaVersion=schemaVersion;
    const accepted=validateSchema17Project(freeze(p));
    assert.equal(accepted.schemaVersion,17);
    for (const key of ['ground','floor']) assert.equal(Object.hasOwn(accepted,key),false);
    assert.equal(accepted.world.children.length,0);
    assert.ok(Object.is(accepted.world.position.x,-0));
  });
}
test('frozen and canonical admission reject only their unsupported schemas honestly',()=>{
  for (const schemaVersion of [0,18,19,99,'17','18',null]) {
    const p={...project(),schemaVersion};
    assert.throws(()=>validateSchema17Project(p));
    // Canonical 18 is supported only by production and must bypass XY transport.
    if (schemaVersion===18) {
      const accepted=validateProject(p);
      assert.equal(accepted.schemaVersion,18);
      assert.deepEqual(accepted.world,p.world);
      assert.notEqual(accepted.world,p.world);
    } else assert.throws(()=>validateProject(p));
  }
});

import { prepareZUpAuthoredProject } from '../src/z-up-authored.js';

test('whole-envelope preparation coordinates old gravity camera clips joints and unused births once',()=>{
  const p=project();p.gravity={x:-0,y:9,z:-0};
  p.camera={enabled:true,followTarget:'old',smoothingX:1,smoothingY:2,offsetX:-0,offsetY:0,zoom:1,
    bounds:{minY:-4,maxY:7},shake:{strength:0,duration:0,seed:1}};
  p.clips=[{name:'rise',loop:false,tracks:[{property:'y',keys:[{time:0,value:0,easing:'linear'},{time:1,value:-3,easing:'linear'}]}]}];
  p.joints=[{name:'j',kind:'RIGID',a:{nodeId:'old',x:-0,y:0},b:{x:5,y:6},distance:4}];
  p.sequencePresets=[{id:'unused',name:'Unused',actions:[{kind:'spawn',template:node('birth'),y:0}]}];
  const before=structuredClone(p),out=prepareZUpAuthoredProject(freeze(p)),q=out.payload;
  assert.equal(out.sourceSchemaVersion,17);assert.equal(Object.hasOwn(q,'schemaVersion'),false);
  assert.deepEqual(q.gravity,{x:-0,y:-0,z:-9});
  assert.equal(q.camera.pitch,0);assert.ok(Object.is(q.camera.offsetZ,-0));
  assert.deepEqual(q.camera.bounds,{minZ:-7,maxZ:4});
  assert.equal(q.clips[0].tracks[0].property,'z');
  assert.ok(Object.is(q.clips[0].tracks[0].keys[0].value,-0));
  assert.equal(q.clips[0].tracks[0].keys[1].value,3);
  assert.equal(q.joints[0].b.z,-6);assert.ok(Object.is(q.joints[0].a.z,-0));
  assert.ok(Object.is(q.sequencePresets[0].actions[0].z,-0));
  assert.deepEqual(p,before);assert.throws(()=>validateProject(q));
  assert.equal(Object.hasOwn(q,'ground'),false);assert.equal(Object.hasOwn(q,'floor'),false);
});
test('whole-envelope preparation retains optional catalog absence and source isolation',()=>{
  const p=project();const q=prepareZUpAuthoredProject(freeze(p)).payload;
  for (const key of ['gravity','joints','sequencePresets']) assert.equal(Object.hasOwn(q,key),false);
  q.world.position.x=9;q.variables.push({name:'new',start:1,type:'number'});
  assert.ok(Object.is(p.world.position.x,-0));assert.equal(p.variables.length,0);
});
test('whole-envelope preparation validates dormant old records before producing output',()=>{
  const p=project();p.sequencePresets=[{id:'unused',name:'Unused',actions:[{kind:'moveTo',x:1,y:NaN,seconds:0,easing:'linear'}]}];
  assert.throws(()=>prepareZUpAuthoredProject(p));
});
for (const kind of ['setZPosition','setZVelocity','setGroundHeight','clearGroundHeight','copyZStateToVariable']) {
  test('old height extension transports to the independent native channel: '+kind,()=>{
    const p=project();const then=kind==='copyZStateToVariable'
      ? {kind,nodeId:'old',field:'z',variable:'height'} : {kind,...(kind!=='clearGroundHeight'&&{value:-0})};
    p.sequencePresets=[{id:'unused',name:'Unused',actions:[then]}];
    assert.doesNotThrow(()=>validateSchema17Project(freeze(p)));
    const out=toZUpAuthoredPresets(validateSchema17Project(p).sequencePresets)[0].actions[0];
    assert.deepEqual(out,{...then,axis:'y'});
    if(kind!=='clearGroundHeight' && kind!=='copyZStateToVariable') assert.ok(Object.is(out.value,-0));
  });
}
test('old depth-floor and landing transport reaches captured births without adding a floor',()=>{
  const p=project(),birth=node('birth');birth.behaviors=[{kind:'physics',groundHeight:-0}];
  p.world.rules=[rule({kind:'spawn',template:birth,initialVelocity:{x:1,y:2}})];
  assert.doesNotThrow(()=>validateSchema17Project(freeze(p)));
  const out=toZUpAuthoredTree(validateSchema17Project(p).world);
  const floor=out.rules[0].then.template.behaviors[0];
  assert.equal(floor.groundAxis,'y');assert.ok(Object.is(floor.groundHeight,-0));
  assert.equal(out.behaviors.some(b=>b.groundHeight!==undefined),false);
  const landing=project();landing.world.rules=[{id:'landing',when:{kind:'landed'},then:{kind:'stop'}}];
  assert.doesNotThrow(()=>validateSchema17Project(landing));
  const landed=toZUpAuthoredTree(validateSchema17Project(landing).world);
  assert.deepEqual(landed.rules[0].when,{kind:'landed'});
  assert.equal(landed.behaviors.some(b=>b.groundHeight!==undefined),false);
});

/** Frozen envelope rejection remains independent of canonical runtime growth. */
for (const [name,change] of [
  ['empty sequence',p=>{p.world.rules=[rule({kind:'sequence',actions:[]})];}],
  ['nested sequence',p=>{p.world.rules=[rule({kind:'sequence',actions:[{kind:'sequence',actions:[move()]}]})];}],
  ['duplicate preset IDs',p=>{p.sequencePresets=[{id:'same',name:'First',actions:[move()]},{id:'same',name:'Second',actions:[move()]}];}],
  ['preset references in presets',p=>{p.sequencePresets=[{id:'p',name:'P',actions:[{kind:'runPreset',presetId:'p'}]}];}],
  ['zero axis threshold',p=>{p.world.rules=[{...rule(move()),when:{kind:'gamepadAxis',axis:0,threshold:0}}];}],
  ['out of range button',p=>{p.world.rules=[{...rule(move()),when:{kind:'gamepadButton',button:17}}];}],
]) test('frozen old graph rejects '+name,()=>{
  const p=project();change(p);assert.throws(()=>validateSchema17Project(freeze(p)));
});
test('frozen old input edges and signed preset captures remain accepted without expansion',()=>{
  const p=project();p.world.rules=[{...rule(move()),when:{kind:'gamepadAxis',axis:3,threshold:.5,direction:-1}}];
  p.sequencePresets=[{id:'p',name:'P',actions:[move()]}];
  p.world.children=[{...node('child'),rules:[rule({kind:'runPreset',presetId:'p'})]}];
  const out=validateSchema17Project(freeze(p));
  assert.deepEqual(out.world.rules,p.world.rules);
  assert.ok(Object.is(out.sequencePresets[0].actions[0].dx,-0));
  assert.deepEqual(out.world.children[0].rules[0].then,{kind:'runPreset',presetId:'p'});
});

import { update, readZState } from '../src/systems/movement.js';
import { runRules } from '../src/systems/rules.js';
import { createVariable, getVariable } from '../src/variables.js';

/** Mount admitted native data without inventing a schema or using old admission. */
function mountCandidate(data) {
  const live=new Node(data.name);live.id=data.id;
  for(const key of ['position','rotation','scale']) if(data[key]) Object.assign(live.transform[key],data[key]);
  live.behaviors=Object.fromEntries((data.behaviors??[]).map(b=>[b.kind,structuredClone(b)]));
  live.rules=structuredClone(data.rules??[]);
  for(const child of data.children) live.addChild(mountCandidate(child));
  return live;
}

test('whole candidate transports height state through unused sequences and recursive captures',()=>{
  const p=project(),birth=node('birth'),inner=node('inner');
  inner.behaviors=[{kind:'physics',groundHeight:-0}];
  inner.rules=[{id:'edge',when:{kind:'landed'},then:{kind:'setZVelocity',value:-0}}];
  birth.rules=[rule({kind:'spawn',template:inner})];
  p.sequencePresets=[{id:'unused',name:'Unused',actions:[{kind:'spawn',template:birth},
    {kind:'copyZStateToVariable',nodeId:'old',field:'groundHeight',variable:'height'},
    {kind:'setGroundHeight',value:-0},{kind:'clearGroundHeight'}]}];
  const q=prepareZUpAuthoredProject(freeze(p)).payload;
  const actions=q.sequencePresets[0].actions;
  const captured=actions[0].template.rules[0].then.template;
  assert.equal(captured.behaviors[0].groundAxis,'y');
  assert.ok(Object.is(captured.behaviors[0].groundHeight,-0));
  assert.deepEqual(captured.rules[0].when,{kind:'landed'});
  assert.deepEqual(captured.rules[0].then,{kind:'setZVelocity',value:-0,axis:'y'});
  assert.deepEqual(actions[1],{...p.sequencePresets[0].actions[1],axis:'y'});
  assert.ok(Object.is(actions[2].value,-0));assert.equal(actions[2].axis,'y');
  assert.deepEqual(actions[3],{kind:'clearGroundHeight',axis:'y'});
  assert.equal(Object.hasOwn(q,'schemaVersion'),false);
  assert.equal(q.world.behaviors.some(b=>b.groundHeight!==undefined),false);
});

test('admitted old falling depth produces exact native support and real landed rule traces',()=>{
  const p=project();p.world=node('root');p.world.behaviors=[];
  const body=node('body');body.position={x:10,y:20,z:1};
  body.behaviors=[{kind:'physics',groundHeight:0},{kind:'drift',vx:0,vy:0,vz:-3}];
  body.rules=[{id:'land',when:{kind:'landed'},then:{kind:'changeVariable',variable:'landings',value:1}}];
  p.world.children=[body];p.gravity={x:0,y:0,z:-2};
  const q=prepareZUpAuthoredProject(freeze(p)).payload,world=mountCandidate(q.world);
  world.gravity=q.gravity;createVariable(world,'landings',0);
  const live=world.children[0],trace=[];
  for(let frame=0;frame<4;frame++) {
    update(world,.25);runRules(world,[],false,undefined,.25);
    const state=readZState(live,'y');
    trace.push([state.z,state.velocity,state.grounded,state.landed,getVariable(world,'landings')]);
    assert.equal(live.transform.position.x,10);assert.equal(live.transform.position.z,-20);
  }
  assert.deepEqual(trace,[[.125,-3.5,false,false,0],[0,0,true,true,1],[0,0,true,false,1],[0,0,true,false,1]]);
});
