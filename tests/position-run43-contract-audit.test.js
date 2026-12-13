/**
 * Run forty-three authored contract audit over every frozen real-door source.
 * This proves detached typed transport, not production or dynamic acceptance.
 * Golden pose records retain optional absence and signed zero independently of
 * runtime defaults. Never relabel a candidate with a published schema.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {prepareZUpAuthoredProject} from '../src/z-up-authored.js';
import {toZUpVector,toZUpScale} from '../src/z-up-basis.js';
import {stringifyProjectData as exact} from '../src/project-json.js';

const frozen=JSON.parse(await readFile(new URL('./position-production-expanded.json',import.meta.url),'utf8'));

/** Freeze recursively without JSON encoding, retaining every numeric zero sign. */
function freeze(value){
  if(value && typeof value==='object'){
    Object.values(value).forEach(freeze);Object.freeze(value);
  }
  return value;
}

/** Observe authored records only. Missing rotation is not a default runtime pose. */
function poses(node){
  return [{name:node.name,position:node.position,rotation:node.rotation,scale:node.scale},
    ...node.children.flatMap(poses)];
}

/** Audit every hierarchy and captured birth, without expanding preset references. */
function tree(old,next){
  assert.deepEqual(next.position,toZUpVector(old.position));
  for(const [key,transport] of [['rotation',toZUpVector],['scale',toZUpScale]]){
    assert.equal(Object.hasOwn(next,key),Object.hasOwn(old,key));
    if(Object.hasOwn(old,key))assert.deepEqual(next[key],transport(old[key]));
  }
  assert.equal(next.children.length,old.children.length,'No floor or extra child');
  for(const key of ['name','id','kind','tags','shape','tilemap','collisionParts']){
    assert.deepEqual(next[key],old[key],key+' remains authored data');
  }
  assert.equal(next.rules?.length,old.rules?.length);
  for(let i=0;i<(old.rules?.length??0);i++)action(old.rules[i].then,next.rules[i].then);
  old.children.forEach((child,i)=>tree(child,next.children[i]));
}

/** Inspect recursive birth ownership and invariant scalar rule envelopes. */
function action(old,next){
  for(const key of ['kind','target','parent','queued','label','loop','conditions','conditionMode','presetId']){
    assert.deepEqual(next[key],old[key],key+' is not a coordinate');
  }
  if(old.kind==='spawn')tree(old.template,next.template);
  if(old.kind==='sequence'){
    assert.equal(next.actions.length,old.actions.length);
    old.actions.forEach((leaf,i)=>action(leaf,next.actions[i]));
  }
}

for(const row of frozen.rows)test('run43 authored contract: '+row.surface,()=>{
  assert.ok(row.cases.length>0);
  for(const entry of row.cases){
    const source=freeze(JSON.parse(entry.raw)),before=exact(source);
    const candidate=prepareZUpAuthoredProject(source),payload=candidate.payload;
    assert.equal(candidate.sourceSchemaVersion,source.schemaVersion);
    assert.equal(Object.hasOwn(payload,'schemaVersion'),false,'Candidate is not a published save');
    assert.equal(exact(poses(payload.world)),exact(entry.expectedCanonicalInitialRuntime),
      'Every frozen canonical authored pose byte, including zero signs and absent fields');
    tree(source.world,payload.world);
    assert.equal(payload.sequencePresets?.length,source.sequencePresets?.length);
    for(let i=0;i<(source.sequencePresets?.length??0);i++){
      const old=source.sequencePresets[i],next=payload.sequencePresets[i];
      assert.equal(next.id,old.id);assert.equal(next.name,old.name);
      assert.equal(next.actions.length,old.actions.length);
      old.actions.forEach((leaf,j)=>action(leaf,next.actions[j]));
    }
    assert.equal(exact(source),before,'Frozen source is immutable');
    assert.equal(exact(prepareZUpAuthoredProject(source)),exact(candidate),
      'Repeated independent preparation of the same source is exact, not double transport');
  }
});

test('run43 inventory is fourteen groups and twenty-six source observations',()=>{
  assert.equal(frozen.rows.length,14);
  assert.equal(frozen.rows.reduce((n,row)=>n+row.cases.length,0),26);
  assert.equal(frozen.migrationGateOpen,false);
  assert.ok(frozen.rows.every(row=>row.wholeRuntimeAcceptance===false));
});

test('run43 unsupported schemas reject before authored transport',()=>{
  for(const schemaVersion of [0,18,99]){
    const source=JSON.parse(frozen.rows[0].cases[0].raw);source.schemaVersion=schemaVersion;
    assert.throws(()=>prepareZUpAuthoredProject(source),/Unsupported/);
  }
});

test('run43 original workspace source remains the immutable schema twelve text',()=>{
  const row=frozen.rows.find(row=>row.surface==='Workspace startup'),raw=row.cases[0].raw;
  assert.equal(raw.length,1473);assert.equal(JSON.parse(raw).schemaVersion,12);
  assert.equal(createHash('sha256').update(raw).digest('hex'),
    'beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c');
});

/**
 * Existing disposable native controls already save schema seventeen. This is a
 * measured publication collision, not permission to relabel another candidate.
 * A seam-only unconditional transport cannot be applied to both stored charts.
 */
test('run43 committed native control witnesses the repeated transport hazard',async()=>{
  const map=JSON.parse(await readFile(new URL('./position-canonical-nested.json',import.meta.url),'utf8'));
  const entry=map.cases[0],old=JSON.parse(entry.old.raw),native=freeze(JSON.parse(entry.canonical.saved));
  assert.equal(old.schemaVersion,17);assert.equal(native.schemaVersion,17);
  const before=exact(native),wall=native.world.children.find(node=>node.name==='Wall');
  assert.deepEqual(wall.position,{x:200,y:0,z:-200});
  const rotated=prepareZUpAuthoredProject(native).payload.world.children.find(node=>node.name==='Wall');
  assert.deepEqual(rotated.position,{x:200,y:-200,z:-0});
  assert.notDeepEqual(rotated.position,wall.position,'A canonical save must not be transported twice');
  assert.equal(exact(native),before);
  console.log('RUN43_PUBLICATION_WITNESS '+exact({schemaVersion:native.schemaVersion,
    canonical:wall.position,transportedAgain:rotated.position,
    productionFix:false,migrationGateOpen:false}));
});
