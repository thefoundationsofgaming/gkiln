/**
 * Player memory contracts execute under the normal npm test / GitHub Actions
 * entry point. The storage mock is deterministic, origin-local and injectable;
 * no browser account, network, clock, dependencies or shared host state is used.
 * Rules are advanced with explicit event snapshots, exactly like production.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { createLoop } from '../src/loop.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, copyRule } from '../editor/js/project.js';
import { runRules } from '../src/systems/rules.js';
import { createVariable, getVariable, setVariable, resetVariableValues, renameVariable, removeVariable, listVariables, copyPositionToVariables } from '../src/variables.js';
import { putSequencePreset } from '../src/rule-authoring.js';
import { SAVE_ACTIONS, copySaveAction, playerDataPrefix, preparePlayerData, saveToSlot,
  loadFromSlot, clearSlot, clearPlayerData, playerSlotCount } from '../src/player-data.js';

/** Full Storage-shaped fake, including failures before any write takes effect. */
class MemoryStorage {
  values=new Map(); reads=0; failRead=false; failWrite=false; failDelete=false;
  get length(){if(this.failRead) throw new Error('Storage disabled');return this.values.size;}
  key(index){return [...this.values.keys()][index]??null;}
  getItem(key){this.reads++;if(this.failRead) throw new Error('Storage disabled');return this.values.get(key)??null;}
  setItem(key,value){if(this.failWrite) throw new Error('Quota exceeded');this.values.set(key,value);}
  removeItem(key){if(this.failDelete) throw new Error('Storage disabled');this.values.delete(key);}
}

/** A real editor world and real variable session with an explicit storage input. */
function fixture(id='project-a',storage=new MemoryStorage()) {
  const state=createEditorState(),root=state.root;root.id=id;
  state.createVariable('score',0);state.createVariable('name','Guest','string');state.createVariable('unlocked',false,'boolean');
  const actor=state.addNode('rect'),logs=[];
  runRules(root,[],true);preparePlayerData(root,{storage,report:message=>logs.push(message)});
  return {state,root,actor,storage,logs};
}
const values=root=>['score','name','unlocked'].map(name=>getVariable(root,name));
function tap(f,then,taps=['KeyS']) {
  f.actor.rules=[{id:'save-rule',when:{kind:'key',mode:'tapped',code:'KeyS',label:'s'},then}];
  runRules(f.root,[],false,{held:new Set(),taps},1/60);
}

test('player data round trip captures numbers strings booleans by value',()=>{
  const f=fixture();setVariable(f.root,'score',17);setVariable(f.root,'name','007');setVariable(f.root,'unlocked',true);
  assert.equal(saveToSlot(f.root,'main'),true);
  setVariable(f.root,'score',99);setVariable(f.root,'name','Other');setVariable(f.root,'unlocked',false);
  assert.equal(loadFromSlot(f.root,'main'),true);assert.deepEqual(values(f.root),[17,'007',true]);
  assert.deepEqual(JSON.parse([...f.storage.values.values()][0]),{variables:[{name:'score',type:'number',value:17},{name:'name',type:'string',value:'007'},{name:'unlocked',type:'boolean',value:true}]});
});

test('player data slots are independent including empty and punctuation names',()=>{
  const f=fixture();saveToSlot(f.root,'');setVariable(f.root,'score',8);saveToSlot(f.root,'a:/%');
  loadFromSlot(f.root,'');assert.equal(getVariable(f.root,'score'),0);
  loadFromSlot(f.root,'a:/%');assert.equal(getVariable(f.root,'score'),8);assert.equal(playerSlotCount(f.root),2);
});

test('player data project identities isolate the same slot on one origin',()=>{
  const storage=new MemoryStorage(),a=fixture('a:b',storage),b=fixture('a',storage);
  setVariable(a.root,'score',12);saveToSlot(a.root,'same');
  assert.equal(loadFromSlot(b.root,'same'),false);saveToSlot(b.root,'same');
  preparePlayerData(a.root);loadFromSlot(a.root,'same');assert.equal(getVariable(a.root,'score'),12);
  clearPlayerData(b.root);assert.equal(storage.values.size,1);
});

test('player data missing load consumes a tap without mutation or queued retry',()=>{
  const f=fixture();setVariable(f.root,'score',4);tap(f,{kind:'loadFromSlot',slot:'missing'});
  assert.equal(getVariable(f.root,'score'),4);assert.match(f.logs[0],/Slot does not exist/);
  setVariable(f.root,'score',8);saveToSlot(f.root,'missing');setVariable(f.root,'score',9);
  runRules(f.root,[],false,{held:new Set(),taps:[]},1/60);assert.equal(getVariable(f.root,'score'),9);
});

test('player data corrupt JSON consumes and logs without mutation',()=>{
  const f=fixture();f.storage.setItem(playerDataPrefix(f.root)+'bad','{bad');preparePlayerData(f.root);
  tap(f,{kind:'loadFromSlot',slot:'bad'});assert.deepEqual(values(f.root),[0,'Guest',false]);assert.match(f.logs[0],/load failed/);
  setVariable(f.root,'score',1);saveToSlot(f.root,'bad');setVariable(f.root,'score',2);
  runRules(f.root,[],false,{held:new Set(),taps:[]},1/60);assert.equal(getVariable(f.root,'score'),2);
});

test('player data clear missing succeeds in code and a rules sequence',()=>{
  const f=fixture();assert.equal(clearSlot(f.root,'missing'),true);
  tap(f,{kind:'sequence',actions:[{kind:'clearSlot',slot:'missing'},{kind:'setVariable',variable:'score',value:3}]});
  assert.equal(getVariable(f.root,'score'),3);assert.equal(f.logs.length,0);assert.equal(f.storage.values.size,0);
});

test('player data quota failure consumes save without crashing the frame',()=>{
  const f=fixture();f.storage.failWrite=true;
  assert.doesNotThrow(()=>tap(f,{kind:'saveToSlot',slot:'main'}));assert.match(f.logs[0],/Quota exceeded/);
  assert.equal(playerSlotCount(f.root),0);f.storage.failWrite=false;
  runRules(f.root,[],false,{held:new Set(),taps:[]},1/60);assert.equal(f.storage.values.size,0);
  assert.equal(saveToSlot(f.root,'main'),true);
});

test('player data disabled storage is an input failure rather than a frame exception',()=>{
  const f=fixture();f.storage.failRead=true;assert.equal(preparePlayerData(f.root),false);
  assert.equal(saveToSlot(f.root,'main'),false);assert.equal(loadFromSlot(f.root,'main'),false);assert.equal(clearSlot(f.root,'main'),false);
  assert.ok(f.logs.every(message=>message.includes('Storage disabled')));
});

test('player data same-slot double save is last-write-wins within one frame',()=>{
  const f=fixture();tap(f,{kind:'sequence',actions:[{kind:'setVariable',variable:'score',value:2},{kind:'saveToSlot',slot:'main'},
    {kind:'setVariable',variable:'score',value:7},{kind:'saveToSlot',slot:'main'},{kind:'setVariable',variable:'score',value:10},{kind:'loadFromSlot',slot:'main'}]});
  assert.equal(getVariable(f.root,'score'),7);assert.equal(playerSlotCount(f.root),1);
});

test('player data variable set drift restores saved names and retains newer values',()=>{
  const f=fixture();setVariable(f.root,'score',7);saveToSlot(f.root,'main');
  createVariable(f.root,'newer',2);setVariable(f.root,'newer',30);setVariable(f.root,'score',40);
  assert.equal(loadFromSlot(f.root,'main'),true);assert.equal(getVariable(f.root,'score'),7);assert.equal(getVariable(f.root,'newer'),30);
});

test('player data removed definitions stay removed and incompatible types fail atomically',()=>{
  const f=fixture();setVariable(f.root,'score',7);saveToSlot(f.root,'main');removeVariable(f.root,'name');
  assert.equal(loadFromSlot(f.root,'main'),true);assert.equal(getVariable(f.root,'name'),'Guest');assert.equal(listVariables(f.root).some(v=>v.name==='name'),false);
  removeVariable(f.root,'unlocked');createVariable(f.root,'unlocked','yes','string');setVariable(f.root,'score',50);
  assert.equal(loadFromSlot(f.root,'main'),false);assert.equal(getVariable(f.root,'score'),50);assert.match(f.logs.at(-1),/type changed/);
});

test('player data slot string variables are captured at each action not late-bound',()=>{
  const f=fixture();createVariable(f.root,'slot','one','string');setVariable(f.root,'slot','one');
  tap(f,{kind:'sequence',actions:[{kind:'setVariable',variable:'score',value:5},{kind:'saveToSlot',slotVariable:'slot'},
    {kind:'setVariable',variable:'slot',value:'two'},{kind:'setVariable',variable:'score',value:6},{kind:'saveToSlot',slotVariable:'slot'}]});
  assert.equal(f.storage.values.size,2);loadFromSlot(f.root,'one');assert.equal(getVariable(f.root,'score'),5);assert.equal(getVariable(f.root,'slot'),'one');
  assert.equal(loadFromSlot(f.root,{variable:'score'}),false);
});

for(const kind of SAVE_ACTIONS) test('player data code and rules parity for '+kind,()=>{
  const a=fixture(),b=fixture();setVariable(a.root,'score',4);setVariable(b.root,'score',4);
  if(kind!=='saveToSlot'){saveToSlot(a.root,'main');saveToSlot(b.root,'main');setVariable(a.root,'score',8);setVariable(b.root,'score',8);}
  const api={saveToSlot,loadFromSlot,clearSlot}[kind];assert.equal(api(a.root,'main'),true);tap(b,{kind,slot:'main'});
  assert.deepEqual(values(a.root),values(b.root));assert.deepEqual([...a.storage.values],[...b.storage.values]);
});

test('player data identical input runs produce identical values storage and diagnostics',()=>{
  function run(){const f=fixture();tap(f,{kind:'sequence',actions:[{kind:'setVariable',variable:'score',value:9},{kind:'saveToSlot',slot:'main'},{kind:'loadFromSlot',slot:'main'},{kind:'clearSlot',slot:'gone'}]});return {values:values(f.root),storage:[...f.storage.values],logs:f.logs};}
  assert.deepEqual(run(),run());
});

test('player data Stop discards preview variables but leaves slots and authored world untouched',()=>{
  const f=fixture(),project=serializeScene(f.root,'Memory'),before=JSON.stringify(project);
  let preview=deserializeScene(project,name=>new Node(name));resetVariableValues(preview);preparePlayerData(preview,{storage:f.storage});
  setVariable(preview,'score',18);saveToSlot(preview,'main');preview=null;
  assert.equal(JSON.stringify(serializeScene(f.root,'Memory')),before);assert.equal(getVariable(f.root,'score'),0);
  preview=deserializeScene(project,name=>new Node(name));resetVariableValues(preview);preparePlayerData(preview,{storage:f.storage});
  assert.equal(loadFromSlot(preview,'main'),true);assert.equal(getVariable(preview,'score'),18);assert.equal(f.storage.values.size,1);
});

test('player data zero-variable project writes an empty valid slot',()=>{
  const root=new Node('Empty');root.id='empty';const storage=new MemoryStorage();preparePlayerData(root,{storage});
  assert.equal(saveToSlot(root,'main'),true);assert.equal(loadFromSlot(root,'main'),true);assert.deepEqual(JSON.parse([...storage.values.values()][0]),{variables:[]});
});

test('player data storage reads occur only at the external boundary, never on load',()=>{
  const f=fixture();saveToSlot(f.root,'main');const reads=f.storage.reads;
  f.storage.failRead=true;assert.equal(loadFromSlot(f.root,'main'),true);assert.equal(f.storage.reads,reads);
});

test('player data malformed value lists reject atomically before any saved write',()=>{
  const f=fixture();for(const bad of [null,{}, {variables:[{name:'score',type:'number',value:1},{name:'name',type:'string',value:2}]},
    {variables:[{name:'score',type:'number',value:1},{name:'score',type:'number',value:2}]}]) {
    f.storage.setItem(playerDataPrefix(f.root)+'bad',JSON.stringify(bad));preparePlayerData(f.root);
    assert.equal(loadFromSlot(f.root,'bad'),false);assert.equal(getVariable(f.root,'score'),0);
  }
});

test('player data clear all is project-local and reports delete failures honestly',()=>{
  const f=fixture();saveToSlot(f.root,'one');saveToSlot(f.root,'two');f.storage.setItem('gkiln.workspace','do not touch');
  f.storage.failDelete=true;assert.equal(clearPlayerData(f.root),false);assert.equal(playerSlotCount(f.root),2);
  f.storage.failDelete=false;assert.equal(clearPlayerData(f.root),true);assert.equal(playerSlotCount(f.root),0);assert.equal(f.storage.getItem('gkiln.workspace'),'do not touch');
});

test('player data recipes share visual state, export and preset validation without exporting saves',()=>{
  const f=fixture();for(const kind of SAVE_ACTIONS){const then={kind,slotVariable:'name'};
    assert.equal(f.state.addRule(f.actor,{id:kind,when:{kind:'worldStart'},then}),true);assert.deepEqual(copyRule({id:kind,when:{kind:'worldStart'},then}).then,then);}
  putSequencePreset(f.root,{id:'memory',name:'Memory',actions:[{kind:'saveToSlot',slot:'main'}]});saveToSlot(f.root,'main');
  const project=serializeScene(f.root,'Memory');/* The coordinated public boundary publishes canonical 18. */ assert.equal(project.schemaVersion,18);assert.equal(project.world.id,f.root.id);
  assert.equal('slots' in project,false);assert.equal('playerData' in project,false);
  assert.deepEqual(serializeScene(deserializeScene(project,name=>new Node(name)),'Memory'),project);
  assert.equal(renameVariable(f.root,'name','playerName'),true);assert.ok(f.actor.rules.every(rule=>rule.then.slotVariable==='playerName'));
});

test('player data action validation rejects invalid names and requires explicit preparation',()=>{
  assert.throws(()=>copySaveAction({kind:'saveToSlot',slot:1}),/text/);assert.throws(()=>copySaveAction({kind:'loadFromSlot',slotVariable:' bad'}),/legal/);
  assert.throws(()=>playerDataPrefix({}),/stable/);assert.deepEqual(copySaveAction({kind:'clearSlot',slot:''}),{kind:'clearSlot',slot:''});
});

test('loop external input hook precedes every simulation update without changing pass time',()=>{
  const events=[];let callback;const loop=createLoop({fixedStep:1/60,requestFrame:fn=>(callback=fn,1),cancelFrame:()=>{},
    beforeUpdate:()=>events.push('input'),update:dt=>events.push(dt),draw:()=>events.push('draw')});
  loop.start();callback(0);callback(40);loop.stop();assert.deepEqual(events,['input',0,'draw','input',1/60,'input',1/60,'draw']);
});


test('position-to-variable bridge copies local XY before saving through rules and code',()=>{
  const a=fixture(),b=fixture();for(const f of [a,b]){f.state.createVariable('savedX',0);f.state.createVariable('savedY',0);f.actor.transform.position.x=31;f.actor.transform.position.y=-9;}
  const action={kind:'copyPositionToVariables',nodeId:b.actor.id,xVariable:'savedX',yVariable:'savedY'};
  assert.equal(b.state.addRule(b.actor,{id:'position',when:{kind:'worldStart'},then:action}),true);
  assert.equal(copyPositionToVariables(a.root,a.actor.id,'savedX','savedY'),true);saveToSlot(a.root,'place');
  tap(b,{kind:'sequence',actions:[action,{kind:'saveToSlot',slot:'place'}]});
  assert.deepEqual([...a.storage.values],[...b.storage.values]);assert.equal(getVariable(b.root,'savedX'),31);assert.equal(getVariable(b.root,'savedY'),-9);
  const before=[getVariable(b.root,'savedX'),getVariable(b.root,'savedY')];assert.equal(copyPositionToVariables(b.root,'missing','savedX','savedY'),false);
  assert.equal(copyPositionToVariables(b.root,b.actor.id,'savedX','name'),false);assert.deepEqual([getVariable(b.root,'savedX'),getVariable(b.root,'savedY')],before);
  const project=serializeScene(b.root,'Position');assert.deepEqual(serializeScene(deserializeScene(project,name=>new Node(name)),'Position'),project);
});

/** Position-derived scalar signs survive a fresh storage input boundary. */
test('player slots retain native signed zero and literal token-shaped text',()=>{
  const f=fixture();
  setVariable(f.root,'score',-0);
  setVariable(f.root,'name','-0 [0] {"value":0}');
  assert.equal(saveToSlot(f.root,'native'),true);
  const raw=[...f.storage.values.values()][0];
  assert.equal(Object.is(JSON.parse(raw).variables[0].value,-0),true);
  setVariable(f.root,'score',1);setVariable(f.root,'name','changed');
  assert.equal(preparePlayerData(f.root,{storage:f.storage}),true);
  assert.equal(loadFromSlot(f.root,'native'),true);
  assert.equal(Object.is(getVariable(f.root,'score'),-0),true);
  assert.equal(getVariable(f.root,'name'),'-0 [0] {"value":0}');
});
