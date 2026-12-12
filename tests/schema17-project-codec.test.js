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
  return {...serializeScene(new Node('Scene'),'old'),world:node()};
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
test('frozen admission and production gate both reject unsupported schemas honestly',()=>{
  for (const schemaVersion of [0,18,99,'17',null]) {
    const p={...project(),schemaVersion};
    assert.throws(()=>validateSchema17Project(p));assert.throws(()=>validateProject(p));
  }
});
