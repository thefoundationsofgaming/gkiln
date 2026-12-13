/** Actual production persistence proof with frozen authored and canonical charts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Node} from '../src/node.js';
import {deserializeScene,validateProject as admit,serializeScene as publish,
  deserializeScene as decode} from '../editor/js/project.js';
import {stringifyProjectData as exact} from '../src/project-json.js';
import {stepPlay} from '../src/play-step.js';
import {createKeyState} from '../src/key-state.js';
import {listVariables,getVariable} from '../src/variables.js';
import {jointPoints,jointAxis,hingeAngles} from '../src/joints.js';

const frozen=JSON.parse(await readFile(new URL('./position-production-expanded.json',import.meta.url),'utf8'));
const make=name=>new Node(name);
/** Observe authored optional fields separately from constructor defaults. */
function authored(n){return [{name:n.name,position:n.position,rotation:n.rotation,scale:n.scale},...n.children.flatMap(authored)];}
/** Omit generated identities, never coordinates or zero signs. */
function poses(n){return [{name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}},...n.children.flatMap(poses)];}
/** Fixed Play passes only. Schedules are counted and camera requests not replayed. */
function trace(root){
  let keys=createKeyState(),scheduled=0;const frames=[];
  for(let frame=0;frame<=12;frame++){
    const dt=frame===0?0:1/60;
    keys=stepPlay(root,dt,{first:frame===0,keys,schedule:()=>{scheduled++;},camera:()=>{}});
    frames.push({frame,dt,nodes:poses(root),variables:listVariables(root).map(v=>({name:v.name,value:getVariable(root,v.name)})),joints:(root.joints??[]).map(j=>({record:structuredClone(j),points:jointPoints(root,j),axis:j.kind==='SLIDER'?jointAxis(root,j):null,angles:j.kind==='HINGE'?hingeAngles(root,j):null})),scheduled});
  }
  return frames;
}

for(const row of frozen.rows)test('run45 paired production '+row.surface,()=>{
  for(const [index,entry] of row.cases.entries()){
    const source=JSON.parse(entry.raw),before=exact(source),accepted=admit(source);
    assert.equal(accepted.schemaVersion,18);
    assert.equal(exact(authored(accepted.world)),exact(entry.expectedCanonicalInitialRuntime));
    assert.equal(exact(source),before,'Source fixture remains unchanged');
    assert.equal(exact(admit(accepted)),exact(accepted),'Canonical admission never transports twice');
    const root=decode(source,make),saved=publish(root,source.name),loaded=decode(saved,make);
    // Frozen authored expectations gain only the constructor's documented defaults.
    // No transport, tolerance or zero normalization enters the expected runtime.
    const expectedRuntime=entry.expectedCanonicalInitialRuntime.map(n=>({name:n.name,
      position:{x:0,y:0,z:0,...n.position},rotation:{x:0,y:0,z:0,...n.rotation},
      scale:{x:1,y:1,z:1,...n.scale}}));
    assert.equal(exact(poses(root)),exact(expectedRuntime),'Actual production initial runtime');
    assert.equal(saved.schemaVersion,18);
    assert.equal(exact(publish(loaded,source.name)),exact(saved),'Canonical resave bytes');
    const frames=trace(root),replay=trace(loaded);
    // Preserve both raw observations before every strict comparison.
    console.log('RUN45_CANDIDATE '+exact({surface:row.surface,index,saved,frames,replay}));
    assert.deepEqual(frames,replay,'Fixed Play save/load replay, including signed zero');
    assert.equal(frames.length,13);
  }
});

test('run45 canonical witness saves at eighteen and reloads without rotation',async()=>{
  const map=JSON.parse(await readFile(new URL('./position-canonical-nested.json',import.meta.url),'utf8'));
  const entry=map.cases[0],native=deserializeScene({...JSON.parse(entry.canonical.saved),schemaVersion:18},make);
  assert.deepEqual(poses(native).find(n=>n.name==='Wall').position,{x:200,y:0,z:-200});
  const saved=publish(native,'witness'),loaded=decode(saved,make);
  assert.equal(saved.schemaVersion,18);
  assert.equal(exact(poses(loaded)),exact(poses(native)));
  assert.equal(exact(publish(loaded,'witness')),exact(saved));
});

test('run45 canonical zero-depth signs survive both resaves exactly',()=>{
  const root=new Node('signed zero');
  Object.assign(root.transform.position,{x:-0,y:-0,z:0});
  const first=publish(root,'zero'),second=publish(decode(first,make),'zero');
  assert.equal(exact(second),exact(first));
  assert.ok(Object.is(second.world.position.x,-0));
  assert.ok(Object.is(second.world.position.y,-0));
  assert.ok(Object.is(second.world.position.z,0));
});

test('run45 production rejects unknown schema data without touching production gates',()=>{
  for(const schemaVersion of [0,19,99,'18',null]){
    const p={...JSON.parse(frozen.rows[0].cases[0].raw),schemaVersion};
    assert.throws(()=>admit(p));
  }
});
