/**
 * Executable Z authoring parity and falling-floor event contracts.
 * These exercise production passes. They do not claim a basis migration.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { Z_ACTIONS, copyZAction, executeZAction } from '../src/z-state-actions.js';
import { update, readZState, setZPosition, setZVelocity, setGroundHeight } from '../src/systems/movement.js';
import { runRules, spawnAction } from '../src/systems/rules.js';
import { stepPlay } from '../src/play-step.js';
import { createVariable, getVariable, setVariable, renameVariable } from '../src/variables.js';
import { serializeScene, deserializeScene, validateProject, snapshotNode } from '../editor/js/project.js';
import { createEditorState } from '../editor/js/editor-state.js';

/** Isolate ordinary authored floor data from all planar collision geometry. */
function scene() {
  const world=new Node('World'), body=new Node('Body');
  body.id='body';
  body.behaviors={physics:{kind:'physics',mass:1,bounce:0,friction:0,groundHeight:0},drift:{kind:'drift',vx:0,vy:0,vz:0}};
  world.addChild(body);
  return {world,body};
}
const rule=(id,when,then,extra={})=>({id,when:{kind:when},then,...extra});
const read=(body,field,variable)=>({kind:'copyZStateToVariable',nodeId:body.id,field,variable});
const tick=(world,dt=1/60)=>{update(world,dt);runRules(world,[],false,undefined,dt);};

for (const field of ['z','velocity','grounded','groundHeight']) {
  test('Z variable bridge reads '+field+' through the same rule and code leaf',()=>{
    const code=scene(), visual=scene();
    for (const s of [code,visual]) {
      setZPosition(s.body,3);setZVelocity(s.body,5);
      createVariable(s.world,'result',field==='grounded'?true:99,field==='grounded'?'boolean':'number');
    }
    const action=read(code.body,field,'result');
    assert.equal(executeZAction(code.world,code.body,action),1);
    visual.body.rules=[rule('read','worldStart',action)];runRules(visual.world,[],true);
    assert.equal(getVariable(visual.world,'result'),getVariable(code.world,'result'));
    assert.equal(getVariable(code.world,'result'),readZState(code.body)[field]);
  });
}

for (const [kind,write] of [['setZPosition',setZPosition],['setZVelocity',setZVelocity],['setGroundHeight',setGroundHeight]]) {
  test(kind+' rules share the direct setter result and preserve planar state',()=>{
    const code=scene(), visual=scene();
    assert.equal(write(code.body,7),true);
    visual.body.rules=[rule('write','worldStart',{kind,value:7})];runRules(visual.world,[],true);
    assert.deepEqual(readZState(visual.body),readZState(code.body));
    assert.deepEqual(visual.body.transform.position,code.body.transform.position);
    assert.deepEqual(visual.body.behaviors,code.body.behaviors);
  });
}

test('ground removal is a real deletion and absent floor reads do not write',()=>{
  const {world,body}=scene();createVariable(world,'height',99);
  assert.equal(executeZAction(world,body,{kind:'clearGroundHeight'}),1);
  assert.equal(Object.hasOwn(body.behaviors.physics,'groundHeight'),false);
  assert.equal(executeZAction(world,body,read(body,'groundHeight','height')),0);
  assert.equal(getVariable(world,'height'),99);
  body.rules=[rule('floor','worldStart',{kind:'setGroundHeight',value:0}),rule('clear','worldStart',{kind:'clearGroundHeight'})];
  runRules(world,[],true);
  assert.equal(Object.hasOwn(body.behaviors.physics,'groundHeight'),false);
});

test('Z reads fail closed for missing nodes variables and mismatched types',()=>{
  const {world,body}=scene();createVariable(world,'number',8);createVariable(world,'boolean',true,'boolean');
  for (const action of [read(body,'grounded','number'),read(body,'z','boolean'),read(body,'z','missing'),{...read(body,'z','number'),nodeId:'missing'}])
    assert.equal(executeZAction(world,body,action),0);
  assert.equal(getVariable(world,'number'),8);assert.equal(getVariable(world,'boolean'),true);
});

test('Z action validation is finite atomic detached and preserves absent selectors',()=>{
  const {world,body}=scene(), before=JSON.stringify(body.behaviors);
  for (const kind of ['setZPosition','setZVelocity','setGroundHeight']) for(const value of [NaN,Infinity,'3',null]) {
    assert.throws(()=>copyZAction({kind,value}),TypeError);
    assert.equal(executeZAction(world,body,{kind,value}),0);
  }
  assert.equal(JSON.stringify(body.behaviors),before);
  assert.throws(()=>copyZAction({kind:'setGrounded',value:true}),TypeError);
  assert.throws(()=>copyZAction(read(body,'missing','result')),TypeError);
  const action={kind:'setZPosition',value:2,target:{kind:'tag',value:'actors'}},copy=copyZAction(action);
  action.target.value='changed';assert.equal(copy.target.value,'actors');
  assert.deepEqual(copyZAction({kind:'clearGroundHeight'}),{kind:'clearGroundHeight'});
});

test('Z setters use ordinary name and tag addressing without editing unrelated nodes',()=>{
  const {world,body}=scene(), other=new Node('Other');other.tags=['actors'];body.tags=['actors'];world.addChild(other);
  assert.equal(executeZAction(world,body,{kind:'setZPosition',value:4,target:{kind:'tag',value:'actors'}}),2);
  assert.equal(other.transform.position.z,4);assert.equal(world.transform.position.z,0);
  assert.equal(executeZAction(world,body,{kind:'setZPosition',value:9,target:{kind:'name',value:'Body'}}),1);
  assert.equal(body.transform.position.z,9);assert.equal(other.transform.position.z,4);
  assert.equal(executeZAction(world,body,{kind:'setZPosition',value:1,target:{kind:'tag',value:''}}),0);
});

test('floor writes require physics and never silently attach a behavior',()=>{
  const {world}=scene(), node=new Node('Plain');world.addChild(node);
  for(const action of [{kind:'setGroundHeight',value:0},{kind:'clearGroundHeight'}]) assert.equal(executeZAction(world,node,action),0);
  assert.equal(node.behaviors,undefined);
});

test('landing rule fires once from falling and not from stable rest or upward departure',()=>{
  const {world,body}=scene();createVariable(world,'landings',0);
  body.rules=[rule('land','landed',{kind:'changeVariable',variable:'landings',value:1})];
  runRules(world,[],true);setZPosition(body,1);setZVelocity(body,-2);tick(world,1);
  assert.equal(getVariable(world,'landings'),1);
  for(let i=0;i<10;i++)tick(world);
  assert.equal(getVariable(world,'landings'),1);
  setZVelocity(body,4);tick(world,0.1);
  assert.equal(getVariable(world,'landings'),1);assert.ok(body.transform.position.z>0);
});

test('landing event snapshot survives a jump before sibling and child rules',()=>{
  const {world,body}=scene(), child=new Node('Child');child.id='child';
  child.behaviors={physics:{kind:'physics',mass:1,bounce:0,friction:0,groundHeight:0},drift:{kind:'drift',vx:0,vy:0,vz:-2}};
  // Sibling recipient is a root child, so local Z motion is independent.
  world.addChild(child);body.tags=['jump'];child.tags=['jump'];
  createVariable(world,'seen',0);
  body.rules=[rule('jump','landed',{kind:'setZVelocity',value:5,target:{kind:'tag',value:'jump'}}),rule('same','landed',{kind:'changeVariable',variable:'seen',value:1})];
  child.rules=[rule('child','landed',{kind:'changeVariable',variable:'seen',value:1})];
  runRules(world,[],true);setZPosition(body,1);setZVelocity(body,-2);setZPosition(child,1);tick(world,1);
  assert.equal(getVariable(world,'seen'),2);assert.equal(readZState(body).velocity,5);assert.equal(readZState(child).velocity,5);
});

test('failed landing conditions consume the edge rather than delaying it',()=>{
  const {world,body}=scene();createVariable(world,'gate',0);createVariable(world,'seen',0);
  body.rules=[rule('land','landed',{kind:'changeVariable',variable:'seen',value:1},{conditions:[{kind:'exactly',variable:'gate',value:1}]})];
  runRules(world,[],true);setZPosition(body,1);setZVelocity(body,-2);tick(world,1);
  setVariable(world,'gate',1);tick(world);
  assert.equal(getVariable(world,'seen'),0);
});

test('sensors and bodies without authored floors never emit floor landing rules',()=>{
  for(const sensor of [true,false]) {
    const {world,body}=scene();createVariable(world,'seen',0);
    if(sensor)body.behaviors.physics.sensor=true;else delete body.behaviors.physics.groundHeight;
    body.rules=[rule('land','landed',{kind:'changeVariable',variable:'seen',value:1})];
    runRules(world,[],true);setZPosition(body,1);setZVelocity(body,-2);tick(world,1);
    assert.equal(getVariable(world,'seen'),0);assert.equal(body.transform.position.z,-1);
  }
});

test('created floor contact under gravity is grounded but never a falling event',()=>{
  const {world,body}=scene();world.gravity={x:0,y:0,z:-10};createVariable(world,'seen',0);
  body.rules=[rule('land','landed',{kind:'changeVariable',variable:'seen',value:1})];
  runRules(world,[],true);for(let i=0;i<20;i++)tick(world);
  assert.equal(readZState(body).grounded,true);assert.equal(getVariable(world,'seen'),0);
});

test('key jump arcs lands once and repeats exactly through the production shared step',()=>{
  function run() {
    const {world,body}=scene();world.gravity={x:0,y:0,z:-10};createVariable(world,'seen',0);
    body.rules=[{id:'key',when:{kind:'key',mode:'tapped',code:'Space',label:'Space'},then:{kind:'setZVelocity',value:5}},rule('land','landed',{kind:'changeVariable',variable:'seen',value:1})];
    let keys={held:new Set(),taps:[]};const frame=first=>({first,keys,camera:()=>{}});
    keys=stepPlay(world,0,frame(true));const trace=[];
    for(let i=0;i<180;i++) {
      if(i===0)keys={...keys,taps:['Space']};
      keys=stepPlay(world,1/60,frame(false));
      trace.push({...readZState(body),seen:getVariable(world,'seen')});
    }
    return trace;
  }
  const a=run(),b=run();assert.deepEqual(a,b);
  assert.ok(a.some(s=>s.z>1));assert.ok(a.some(s=>s.velocity<0));
  assert.equal(a.filter(s=>s.landed).length,1);assert.equal(a.at(-1).seen,1);assert.equal(a.at(-1).z,0);
});

test('Z actions and landing trigger roundtrip while the unsupported schema stays rejected after canonical publication',()=>{
  const {world,body}=scene();createVariable(world,'number',0);createVariable(world,'boolean',false,'boolean');
  const actions=[...['setZPosition','setZVelocity','setGroundHeight'].map(kind=>({kind,value:3})),{kind:'clearGroundHeight'},...['z','velocity','groundHeight','grounded'].map(field=>read(body,field,field==='grounded'?'boolean':'number'))];
  body.rules=[rule('sequence','landed',{kind:'sequence',actions})];
  const saved=serializeScene(world),loaded=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(loaded.children[0].rules,body.rules);assert.equal(saved.schemaVersion,18);
  const next=structuredClone(saved);next.schemaVersion=19;assert.throws(()=>validateProject(next),/Unsupported/);
  const bad=structuredClone(saved);bad.world.children[0].rules[0].then.actions[0].value=Infinity;assert.throws(()=>validateProject(bad));
});

test('both editor authoring doors retain Z actions landing and optional push Z',()=>{
  const state=createEditorState(),node=state.addNode('rect');state.createVariable('height',0);
  for(const [index,then] of [...Z_ACTIONS.filter(k=>k!=='copyZStateToVariable').map(kind=>kind==='clearGroundHeight'?{kind}:{kind,value:2}),read(node,'z','height'),{kind:'push',vx:1,vy:2,vz:7}].entries()) {
    const data=rule('rule-'+index,'landed',then);
    assert.equal(state.addRule(node,data),true);assert.deepEqual(node.rules.at(-1).then,then);
  }
  assert.equal(state.addRule(node,rule('bad','landed',{kind:'push',vx:1,vy:2,vz:Infinity})),false);
});

test('variable rename follows ordinary Z read rules',()=>{
  const {world,body}=scene();createVariable(world,'height',0);
  body.rules=[rule('read','worldStart',read(body,'z','height'))];
  assert.equal(renameVariable(world,'height','altitude'),true);
  assert.equal(body.rules[0].then.variable,'altitude');
});

test('spawn remaps internal Z read identities but leaves external sources alone',()=>{
  const {world,body}=scene();createVariable(world,'height',0);
  body.rules=[rule('inside','worldStart',read(body,'z','height')),rule('outside','worldStart',{...read(body,'z','height'),nodeId:'external'})];
  const template=snapshotNode(body);world.children=[];
  world.rules=[rule('spawn','worldStart',spawnAction(template))];
  runRules(world,[],true);const born=world.children[0];
  assert.notEqual(born.id,body.id);assert.equal(born.rules[0].then.nodeId,born.id);assert.equal(born.rules[1].then.nodeId,'external');
});

/** Ordinary axis data drives the same visual and direct-code state core. */
for(const axis of ['x','y','z']) {
  test('state action channel '+axis+' retains direct rule and project parity',()=>{
    const code=scene(),visual=scene();
    for(const [kind,write] of [['setZPosition',setZPosition],['setZVelocity',setZVelocity],['setGroundHeight',setGroundHeight]]) {
      assert.equal(write(code.body,-0,axis),true);
      visual.body.rules=[rule('write-'+kind,'worldStart',{kind,value:-0,axis})];
      runRules(visual.world,[],true);
      assert.deepEqual(visual.body.transform,code.body.transform);
      assert.deepEqual(visual.body.behaviors,code.body.behaviors);
    }
    for(const field of ['z','velocity','grounded','groundHeight']) {
      const type=field==='grounded'?'boolean':'number';
      const variable='result_'+field;
      createVariable(visual.world,variable,type==='boolean'?true:99,type);
      assert.equal(executeZAction(visual.world,visual.body,{...read(visual.body,field,variable),axis}),1);
      assert.equal(getVariable(visual.world,variable),readZState(visual.body,axis)[field]);
    }
    const saved=serializeScene(visual.world,'Axis data');
    const loaded=deserializeScene(saved,name=>new Node(name));
    assert.deepEqual(loaded.children[0].behaviors,visual.body.behaviors);
    assert.equal(loaded.children[0].rules[0].then.axis,axis);
    assert.ok(Object.is(loaded.children[0].rules[0].then.value,-0));
  });
}

test('invalid state axes reject atomically and default channel stays absent',()=>{
  const {world,body}=scene(),before=structuredClone(body.behaviors);
  for(const axis of ['depth','',null,0]) {
    for(const kind of Z_ACTIONS) {
      const action=kind==='copyZStateToVariable' ? {...read(body,'z','value'),axis}
        : {kind,value:3,axis};
      assert.throws(()=>copyZAction(action),TypeError);
      assert.equal(executeZAction(world,body,action),0);
    }
    assert.equal(setZPosition(body,9,axis),false);
    assert.equal(setZVelocity(body,9,axis),false);
    assert.equal(setGroundHeight(body,9,axis),false);
  }
  assert.deepEqual(body.behaviors,before);
  assert.equal(Object.hasOwn(copyZAction({kind:'setZPosition',value:-0}),'axis'),false);
});
