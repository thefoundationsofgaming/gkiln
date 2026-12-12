/**
 * Typed Z transport contracts. These exercise candidate authored payloads only.
 * They do not claim codec integration, migrated runtime traces or live acceptance.
 * Frozen inputs prevent a partial converter from rewriting the source workspace.
 * Run by the existing GitHub Actions node --test glob, never a local shell.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EASINGS, sampleTrack } from '../src/animation.js';
import { copyCameraAction, readCameraConfig } from '../src/play-camera.js';
// Broken assumption: old fixture admission is codec-only, not canonical runtime.
import { copyBehavior, copyMoveAction, copyJoints } from '../src/schema17-authored-codec.js';
import { Node } from '../src/node.js';
import { serializeScene, validateProject } from '../editor/js/project.js';
import {
  toZUpGravity, toZUpTransform, toZUpBehavior, toZUpServoAction,
  toZUpMoveAction, toZUpJoints, toZUpClips, toZUpAnimationAction,
  toZUpCameraConfig, toZUpCameraAction,
} from '../src/z-up-authored.js';

/** Freeze recursively so validation and transport must detach before writing. */
function frozen(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(frozen); Object.freeze(value);
  }
  return value;
}
/** Numeric equivalence includes roundoff, but never accepts missing/NaN values. */
function near(actual,expected) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual-expected)<1e-10,
    String(actual)+' != '+String(expected));
}
const keys = easing => [
  {time:0,value:-13,easing}, {time:.7,value:29,easing}, {time:2,value:-4,easing},
];

test('typed Z transport preserves absent optional transform fields', () => {
  const old=frozen({position:{x:2,y:3,z:7}});
  const out=toZUpTransform(old);
  assert.deepEqual(out,{position:{x:2,y:7,z:-3}});
  out.position.x=99; assert.equal(old.position.x,2);
});
test('typed Z transform swaps reflected and singular scales without negating them', () => {
  const old=frozen({position:{x:9,y:-6,z:4},rotation:{x:0,y:0,z:.7},scale:{x:-2,y:0,z:3}});
  const out=toZUpTransform(old);
  assert.deepEqual(out.position,{x:9,y:4,z:6});
  assert.deepEqual(out.rotation,{x:0,y:.7,z:-0});
  assert.deepEqual(out.scale,{x:-2,y:3,z:0});
  out.scale.z=10; assert.equal(old.scale.y,0);
});
test('typed Z gravity preserves absence and rotates acceleration instead of time or mass', () => {
  assert.equal(toZUpGravity(undefined),undefined);
  assert.deepEqual(toZUpGravity(frozen({x:12,y:98})),{x:12,y:0,z:-98});
});
for (const kind of ['drift','bounce']) test('typed Z '+kind+' preserves velocity magnitude and sign', () => {
  const old=frozen({kind,vx:-17,vy:23});
  const out=toZUpBehavior(old);
  assert.deepEqual(out,{kind,vx:-17,vy:0,vz:-23});
  near(Math.hypot(out.vx,out.vy,out.vz),Math.hypot(old.vx,old.vy));
});
for (const old of [
  {kind:'wander',speed:3,turn:.5}, {kind:'pulse',speed:4,amount:.2},
  {kind:'seek',target:'y',speed:5}, {kind:'follow',target:'z',speed:6,distance:7},
  {kind:'physics',mass:8,bounce:.4,friction:.2,spin:-2,oneWay:true,
    centerOfMass:true,angularResponse:true,traction:true,rollingResistance:3},
]) test('typed Z '+old.kind+' leaves scalar tuning and names unchanged', () => {
  frozen(old); assert.deepEqual(toZUpBehavior(old),copyBehavior(old));
});
test('typed Z physics transports a local COM servo without changing strengths or opt-ins', () => {
  const old=frozen({kind:'physics',mass:2,bounce:0,friction:0,positionServo:{
    enabled:false,target:{x:13,y:-19},speed:120,strength:360,targetSpace:'local',targetAnchor:'com'}});
  const out=toZUpBehavior(old);
  assert.deepEqual(out.positionServo,{enabled:false,target:{x:13,y:0,z:19},speed:120,
    strength:360,targetSpace:'local',targetAnchor:'com'});
  assert.equal('floor' in out,false); assert.equal('ground' in out,false);
  out.positionServo.target.z=0; assert.equal(old.positionServo.target.y,-19);
});
test('typed Z servo action keeps absence distinct from explicit false', () => {
  const old=frozen({kind:'setServoTarget',target:{x:8,y:9}});
  const out=toZUpServoAction(old);
  assert.deepEqual(out,{kind:'setServoTarget',target:{x:8,y:0,z:-9}});
  assert.deepEqual(toZUpServoAction({...old,on:false,targetSpace:'world',targetAnchor:'origin'}),
    {...out,on:false,targetSpace:'world',targetAnchor:'origin'});
  out.target.x=0; assert.equal(old.target.x,8);
});
const metadata={seconds:2,easing:'linear',queued:true,label:'rise',loop:true,target:{kind:'name',value:'y'}};
for (const [old,expected] of [
  [{kind:'moveBy',dx:3,dy:4},{kind:'moveBy',dx:3,dz:-4}],
  [{kind:'moveTo',x:3,y:4},{kind:'moveTo',x:3,z:-4}],
  [{kind:'scaleTo',x:-3,y:0},{kind:'scaleTo',x:-3,z:0}],
  [{kind:'scaleBy',x:3,y:2},{kind:'scaleBy',x:3,z:2}],
]) test('typed Z '+old.kind+' transports only its typed axes', () => {
  // Obtain a valid selector from the old contract; no string/name heuristic.
  const source=frozen({...old,...metadata});
  const accepted=copyMoveAction(source), out=toZUpMoveAction(source);
  assert.deepEqual(out,{...expected,seconds:accepted.seconds,easing:accepted.easing,
    queued:true,label:'rise',loop:true,target:{kind:'name',value:'y'}});
});
test('typed Z absolute planar commands never overwrite transported dormant depth', () => {
  const old=frozen({position:{x:1,y:2,z:91},scale:{x:2,y:3,z:7}});
  const out=toZUpTransform(old);
  for (const [kind,field,x,y] of [['moveTo','position',9,8],['scaleTo','scale',4,-3]]) {
    const leaf=toZUpMoveAction({kind,x,y,seconds:0,easing:'linear'});
    assert.equal(Object.hasOwn(leaf,'y'),false);
    // Model only the authored endpoint assignment, not a runtime integration.
    out[field].x=leaf.x; out[field].z=leaf.z;
  }
  assert.equal(out.position.y,91); assert.equal(out.scale.y,7);
});
for (const old of [
  {kind:'rotateBy',degrees:-65,seconds:2,easing:'linear'},
  {kind:'rotateTo',degrees:720,seconds:0,easing:'linear'},
  {kind:'cancelQueuedByLabel',label:'y'},
  {kind:'dropThroughOneWay',queued:true,label:'z'},
]) test('typed Z '+old.kind+' preserves planar angle or queue semantics', () => {
  frozen(old); assert.deepEqual(toZUpMoveAction(old),copyMoveAction(old));
});
for (const kind of ['RIGID','SPRING','SLIDER','HINGE']) test('typed Z '+kind+' transports endpoint frames and preserves scalar limits', () => {
  const old=frozen([{kind,name:'y',a:{nodeId:'z',x:2,y:-3},b:{x:11,y:13},distance:17,
    axis:{x:-2,y:5},mode:'RIGID',minTravel:-8,maxTravel:9,minAngle:-1,maxAngle:2,
    referenceAngle:.3,motorEnabled:true,motorSpeed:-4,motorStrength:360,limitBounce:.4}]);
  const accepted=copyJoints(old)[0], out=toZUpJoints(old)[0];
  assert.deepEqual(out.a,{nodeId:'z',x:2,y:0,z:3});
  assert.deepEqual(out.b,{x:11,y:0,z:-13});
  for (const key of Object.keys(accepted).filter(k=>!['a','b','axis'].includes(k))) {
    assert.deepEqual(out[key],accepted[key]);
  }
  if (kind === 'SLIDER') {
    assert.deepEqual(out.axis,{x:-2,y:0,z:-5});
    // A proper rotation preserves signed travel along the transported axis.
    const dx=accepted.b.x-accepted.a.x, dy=accepted.b.y-accepted.a.y;
    near(dx*accepted.axis.x+dy*accepted.axis.y,
      (out.b.x-out.a.x)*out.axis.x+(out.b.z-out.a.z)*out.axis.z);
  }
  out.a.x=0; assert.equal(old[0].a.x,2);
});
test('typed Z joint lists preserve absent, empty and template-local identities', () => {
  assert.equal(toZUpJoints(undefined),undefined); assert.deepEqual(toZUpJoints([]),[]);
  const out=toZUpJoints([{kind:'RIGID',a:{nodeId:'first'},b:{nodeId:'second'},distance:0}]);
  assert.equal(out[0].a.nodeId,'first'); assert.equal(out[0].b.nodeId,'second');
});
test('typed Z spring slider keeps signed travel and spring parameters', () => {
  const out=toZUpJoints([{kind:'SLIDER',mode:'SPRING',a:{nodeId:'a'},b:{nodeId:'b'},
    axis:{x:0,y:2},minTravel:-5,maxTravel:-1,stiffness:44,damping:7}])[0];
  assert.equal(out.stiffness,44); assert.equal(out.damping,7);
  assert.equal(out.minTravel,-5); assert.equal(out.maxTravel,-1); assert.equal(out.axis.z,-2);
});
for (const easing of Object.keys(EASINGS)) {
  test('typed Z vertical keyframe samples preserve the display trace with '+easing, () => {
    const old=frozen([{name:'y',loop:true,tracks:[{property:'y',keys:keys(easing)}]}]);
    const out=toZUpClips(old), a=old[0].tracks[0], b=out[0].tracks[0];
    assert.equal(b.property,'z'); assert.equal(out[0].name,'y'); assert.equal(out[0].loop,true);
    assert.deepEqual(b.keys.map(k=>k.time),a.keys.map(k=>k.time));
    assert.deepEqual(b.keys.map(k=>k.easing),a.keys.map(k=>k.easing));
    for (const time of [-1,0,.1,.35,.699,.7,.9,1.35,1.999,2,3]) near(-sampleTrack(b,time),sampleTrack(a,time));
    b.keys[0].value=9; assert.equal(a.keys[0].value,-13);
  });
  test('typed Z scale keyframes do not reflect with '+easing, () => {
    const old=frozen([{name:'scale',loop:false,tracks:[{property:'scaleY',keys:keys(easing)}]}]);
    const b=toZUpClips(old)[0].tracks[0]; assert.equal(b.property,'scaleZ');
    for (const time of [0,.35,.7,1,2]) near(sampleTrack(b,time),sampleTrack(old[0].tracks[0],time));
  });
  test('typed Z tween endpoints preserve channel units with '+easing, () => {
    for (const [property,value,next,expected] of [
      ['y',12,'z',-12], ['x',12,'x',12], ['scaleY',-2,'scaleZ',-2],
      ['scaleX',0,'scaleX',0], ['rotation',8,'rotation',8],
      ['frame',2,'frame',2], ['color','#aabbcc','color','#aabbcc'],
    ]) {
      const old=frozen({kind:'tween',property,value,duration:.7,easing});
      assert.deepEqual(toZUpAnimationAction(old),{...old,property:next,value:expected});
    }
  });
}
test('typed Z animation leaves colors, frames, scalar angles and empty tracks intact', () => {
  assert.deepEqual(toZUpClips(undefined),[]);
  const old=frozen([{name:'literal y',loop:false,tracks:[
    {property:'rotation',keys:keys('linear')},{property:'frame',keys:[{time:0,value:2,easing:'step'}]},
    {property:'color',keys:[{time:0,value:'#112233',easing:'linear'}]},{property:'x',keys:[]},
  ]}]);
  assert.deepEqual(toZUpClips(old),old);
  assert.deepEqual(toZUpAnimationAction({kind:'playAnimation',clip:'y'}),{kind:'playAnimation',clip:'y'});
  assert.deepEqual(toZUpAnimationAction({kind:'stopAnimation'}),{kind:'stopAnimation'});
});
test('typed Z camera remaps smoothing as time, offsets as vectors and bounds as intervals', () => {
  const old=frozen({camera:{enabled:true,followTarget:'y',smoothingX:.2,smoothingY:.6,
    offsetX:7,offsetY:-8,zoom:2,bounds:{minX:-1,maxX:20,minY:-30,maxY:40},
    shake:{strength:9,duration:.4,seed:42}}});
  const out=toZUpCameraConfig(old);
  assert.deepEqual(out,{enabled:true,followTarget:'y',smoothingX:.2,smoothingY:0,smoothingZ:.6,
    offsetX:7,offsetY:0,offsetZ:8,zoom:2,bounds:{minX:-1,maxX:20,minZ:-40,maxZ:30},
    shake:{strength:9,duration:.4,seed:42},pitch:0});
  out.bounds.minZ=0; out.shake.seed=0;
  assert.equal(old.camera.bounds.maxY,40); assert.equal(old.camera.shake.seed,42);
});
for (const [bound,value,next,expected] of [
  ['minY',-8,'maxZ',8], ['maxY',-8,'minZ',8], ['minX',-8,'minX',-8], ['maxX',8,'maxX',8],
]) test('typed Z camera preserves a one-sided '+bound+' bound', () => {
  assert.deepEqual(toZUpCameraConfig({camera:{bounds:{[bound]:value}}}).bounds,{[next]:expected});
});
test('typed Z old camera defaults remain zero pitch and do not author a floor', () => {
  const old=frozen({playSettings:{cameraSmoothing:.5,defaultPlayZoom:2},cameraTargetId:'y'});
  const out=toZUpCameraConfig(old), accepted=readCameraConfig(old);
  assert.equal(out.pitch,0); assert.equal(out.followTarget,accepted.followTarget);
  assert.equal(out.smoothingZ,accepted.smoothingY); assert.equal(out.zoom,2);
  assert.equal(out.bounds,null); assert.equal('floor' in out,false); assert.equal('ground' in out,false);
});
for (const old of [
  {kind:'cameraMoveTo',x:11,y:-19,duration:2,easing:'easeInOut'},
  {kind:'cameraSetOffset',x:-3,y:7},
]) test('typed Z '+old.kind+' moves the vertical coordinate with no distance scaling', () => {
  frozen(old); const {x,y,...rest}=copyCameraAction(old);
  assert.deepEqual(toZUpCameraAction(old),{...rest,x,y:0,z:-y});
});
for (const old of [
  {kind:'cameraFollow',nodeId:'y'}, {kind:'cameraStopFollowing'},
  {kind:'cameraZoomTo',zoom:2,duration:3,easing:'easeOut'},
  {kind:'cameraShake'}, {kind:'cameraShake',strength:0,duration:0},
]) test('typed Z '+old.kind+' preserves noncoordinate parameters '+JSON.stringify(old), () => {
  frozen(old); assert.deepEqual(toZUpCameraAction(old),copyCameraAction(old));
});
for (const [name,call] of [
  ['transform',()=>toZUpTransform(null)],
  ['transform infinity',()=>toZUpTransform({position:{x:Infinity}})],
  ['gravity',()=>toZUpGravity({x:0,y:NaN})],
  ['behavior',()=>toZUpBehavior({kind:'drift',vx:1,vy:Infinity})],
  ['servo',()=>toZUpServoAction({kind:'setServoTarget',target:{x:1,y:'2'}})],
  ['move',()=>toZUpMoveAction({kind:'moveBy',dx:1,dy:2,seconds:-1,easing:'linear'})],
  ['scale factor',()=>toZUpMoveAction({kind:'scaleBy',x:-1,y:2,seconds:1,easing:'linear'})],
  ['joint axis',()=>toZUpJoints([{kind:'SLIDER',a:{nodeId:'a'},b:{x:0,y:0},axis:{x:0,y:0}}])],
  ['joint limits',()=>toZUpJoints([{kind:'HINGE',a:{nodeId:'a'},b:{x:0,y:0},minAngle:2,maxAngle:1}])],
  ['clips',()=>toZUpClips([{name:'a',loop:false,tracks:[{property:'z',keys:[]}]}])],
  ['tween',()=>toZUpAnimationAction({kind:'tween',property:'y',value:1,duration:1,easing:'unknown'})],
  ['camera bounds',()=>toZUpCameraConfig({camera:{bounds:{minY:5,maxY:4}}})],
  ['camera action',()=>toZUpCameraAction({kind:'cameraMoveTo',x:0,y:NaN})],
]) test('typed Z transport rejects invalid old '+name+' before returning output', () => assert.throws(call));

test('typed Z helpers do not publish schema support or change existing default projects', () => {
  const before=serializeScene(new Node('Scene'),'untouched');
  toZUpCameraConfig(before); toZUpClips(before.clips); toZUpTransform(before.world);
  const after=serializeScene(new Node('Scene'),'untouched');
  assert.deepEqual(after,before); assert.equal(before.schemaVersion,17);
  assert.equal('floor' in before,false); assert.equal('ground' in before,false);
  assert.throws(()=>validateProject({...before,schemaVersion:18}),/Unsupported/);
});

import { toZUpAuthoredAction, toZUpAuthoredTree, toZUpAuthoredPresets } from '../src/z-up-authored.js';
import { Transform, composeWorldTransform } from '../src/transform.js';

/** A detached old authored tree with reflected and independent depth axes. */
function oldTree(depth = 0) {
  return {name:'y',id:'node-'+depth,position:{x:3+depth,y:depth ? -0 : 7,z:11},
    rotation:{x:0,y:0,z:.25},scale:{x:-2,y:depth === 2 ? 0 : 3,z:-1},
    tags:['y'],behaviors:[{kind:'drift',vx:-0,vy:2,vz:5}],rules:[],
    children:depth < 3 ? [oldTree(depth+1)] : []};
}
/** Frozen planar arithmetic from the standing old-door contract, not runtime. */
function oldCompose(parent,t) {
  const [a,b,c,d,x,y]=parent,p=t.position,u=Math.cos(t.rotation.z),v=Math.sin(t.rotation.z);
  return [(a*u+c*v)*t.scale.x,(b*u+d*v)*t.scale.x,
    (c*u-a*v)*t.scale.y,(d*u-b*v)*t.scale.y,
    a*p.x+c*p.y+x,b*p.x+d*p.y+y];
}
for (const collapsed of [false,true]) test('recursive authored conjugation retains exact inherited plane collapsed='+collapsed,()=>{
  const source=oldTree();
  if (!collapsed) source.children[0].children[0].scale.y=-3;
  frozen(source);
  const out=toZUpAuthoredTree(source);
  function visit(old,next,a=[1,0,0,1,0,0],b=[1,0,0,1,0,0]) {
    a=oldCompose(a,old);b=composeWorldTransform(b,new Transform(next));
    assert.deepEqual([...b],a);
    assert.deepEqual(next.position,{x:old.position.x,y:old.position.z,z:-old.position.y});
    assert.deepEqual(next.behaviors[0],{kind:'drift',vx:-0,vy:5,vz:-2});
    assert.equal(next.id,old.id);assert.deepEqual(next.tags,old.tags);
    old.children.forEach((child,i)=>visit(child,next.children[i],a,b));
  }
  visit(source,out);
  out.children[0].tags.push('detached');assert.deepEqual(source.children[0].tags,['y']);
});
test('recursive authored sequences retain envelopes and recurse into spawn rules',()=>{
  const template=oldTree(3);
  template.rules=[{id:'inner',when:{kind:'worldStart'},then:{kind:'moveBy',dx:2,dy:-0,seconds:0,easing:'linear'}}];
  const source=frozen({kind:'sequence',actions:[
    {kind:'moveTo',x:1,y:-0,seconds:0,easing:'linear',target:{kind:'tag',value:'y'},queued:true,label:'y'},
    {kind:'spawn',template,y:0,z:-0,initialVelocity:{x:1,y:-0,z:4},parent:{kind:'tag',value:'y'}}]});
  const out=toZUpAuthoredAction(source),move=out.actions[0],birth=out.actions[1];
  assert.equal(Object.hasOwn(move,'y'),false);assert.ok(Object.is(move.z,0));
  assert.equal(move.queued,true);assert.equal(move.label,'y');assert.deepEqual(move.target,source.actions[0].target);
  assert.ok(Object.is(birth.y,-0));assert.ok(Object.is(birth.z,-0));
  assert.deepEqual(birth.initialVelocity,{x:1,y:4,z:0});
  assert.deepEqual(birth.template.rules[0].then,{kind:'moveBy',dx:2,dz:0,seconds:0,easing:'linear'});
  assert.deepEqual(birth.parent,source.actions[1].parent);
});
test('recursive authored births preserve omitted offsets and detached scalar data',()=>{
  const source=frozen({kind:'spawn',template:oldTree(3),cooldown:2});
  const out=toZUpAuthoredAction(source);
  for (const key of ['x','y','z','initialVelocity']) assert.equal(Object.hasOwn(out,key),false);
  assert.equal(out.cooldown,2);assert.equal(out.template.name,'y');
});
test('recursive authored presets transport unreferenced templates without expanding identities',()=>{
  const source=frozen([{id:'y',name:'y',actions:[{kind:'spawn',template:oldTree(3),y:9},
    {kind:'copyPositionToVariables',nodeId:'node-3',xVariable:'x',yVariable:'y'}]}]);
  const out=toZUpAuthoredPresets(source);
  assert.equal(out[0].id,'y');assert.equal(out[0].actions[0].z,-9);
  assert.equal(out[0].actions[0].template.position.z,0);
  assert.deepEqual(out[0].actions[1],{kind:'copyPositionToVariables',nodeId:'node-3',xVariable:'x',zVariable:'y',multipliers:{z:-1}});
  out[0].actions[0].template.tags.push('detached');assert.deepEqual(source[0].actions[0].template.tags,['y']);
  assert.deepEqual(toZUpAuthoredAction({kind:'runPreset',presetId:'y'}),{kind:'runPreset',presetId:'y'});
});
test('recursive authored push retains signed velocity depth and scalar targets',()=>{
  const out=toZUpAuthoredAction(frozen({kind:'push',vx:-0,vy:0,vz:-0,target:{kind:'tag',value:'y'}}));
  assert.deepEqual(out,{kind:'push',vx:-0,vy:-0,vz:-0,target:{kind:'tag',value:'y'}});
});
