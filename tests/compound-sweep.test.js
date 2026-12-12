import { copyCollisionLayers, copyCollisionFilter, collisionAdmission, addCollisionLayer, renameCollisionLayer, removeCollisionLayer, setCollisionFilter, collisionLayerWarnings } from '../src/collision-layers.js';
/**
 * Compound and continuous collision contracts execute in the ordinary CI glob.
 * Expected contact positions, times and velocities are hand-derived. The real
 * movement, codec, rules and mounted inspector are exercised without a browser,
 * random inputs, external packages or a duplicate collision implementation.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { composeWorldTransform } from '../src/transform.js';
import { copyCollisionParts, setCollisionParts } from '../src/collision-parts.js';
import { collisionShapes, compoundContact, sweepTranslation, collectTouches } from '../src/systems/collision.js';
import { update, startMove, setQueueDepthLimit, enqueueMove } from '../src/systems/movement.js';
import { SPAWN_CAP, spawnAction, runRules, executeNodeAction } from '../src/systems/rules.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { createEditorUI } from '../editor/js/editor-ui.js';
import { snapshotNode, serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';
const identity = [1,0,0,1,0,0];
const near = (a,b,e=1e-8) => assert.ok(Math.abs(a-b)<=e,a+' != '+b);
const part = (x=0,y=0,w=2,h=2) => ({x,y,w,h});
function canonicalBox(x=0,y=0,w=2,h=2) {
  const n = new Node('Box'); n.shape={kind:'rect',w,h,color:'#ffffff'};
  Object.assign(n.transform.position,{x,y:0,z:-y}); return n;
}
function solid(n,bounce=1,friction=0,mass=1) {
  n.behaviors={physics:{kind:'physics',mass,bounce,friction}}; return n;
}
function canonicalDrift(n,vx,vy=0) { n.behaviors ??= {}; n.behaviors.drift={kind:'drift',vx,vy:0,vz:-vy}; return n; }
function world(...nodes) { const n=new Node('World'); nodes.forEach(x=>n.addChild(x)); return n; }
function step(w,dt=1) { update(w,dt); return collectTouches(w,dt); }
const shapes = n => collisionShapes(n,composeWorldTransform(identity,n.transform));

test('parts validate atomically and detach every record',()=>{
  const n=canonicalBox(), input=[part(3,4)]; assert.equal(setCollisionParts(n,input),true);
  input[0].x=900; near(n.collisionParts[0].x,3);
  for(const bad of [null,{},[part(0,0,0)], [part(NaN)], [part(0,Infinity)]]) {
    assert.equal(setCollisionParts(n,bad),false); near(n.collisionParts[0].x,3);
    assert.throws(()=>copyCollisionParts(bad));
  }
  assert.equal(setCollisionParts(n,[]),true); assert.equal('collisionParts' in n,false);
});
for (const angle of [0,0.3,Math.PI/2]) test('single origin part is identical to legacy rectangle '+angle,()=>{
  function sample(compound) {
    const a=canonicalDrift(solid(canonicalBox(),0.7,0.4),4,2), b=canonicalBox(1,0,2,10);
    a.transform.rotation.y=b.transform.rotation.y=angle;
    a.transform.scale.x=1.3;
    if(compound) setCollisionParts(a,[part()]);
    collectTouches(world(a,b),0.25);
    return [a.transform.position,a.behaviors];
  }
  assert.deepEqual(sample(true),sample(false));
});
test('absent and empty lists retain the exact primitive geometry',()=>{
  const n=canonicalBox(); const a=shapes(n); n.collisionParts=[];
  assert.deepEqual(shapes(n),a); delete n.collisionParts;
  n.shape={kind:'circle',r:3,color:'#ffffff'};
  const circle=shapes(n); n.collisionParts=[]; assert.deepEqual(shapes(n),circle);
});
test('part offset includes rotated scaled and reflected ancestors',()=>{
  const n=canonicalBox(); setCollisionParts(n,[part(3,4,6,8)]);
  const m=[0,2,3,0,10,20], s=collisionShapes(n,m)[0];
  near(s.x,22); near(s.y,26); assert.deepEqual(s.u,[0,6]); assert.deepEqual(s.v,[12,0]);
});
test('compound pair chooses smallest penetration and separates only once',()=>{
  const a=solid(canonicalBox()), b=canonicalBox();
  setCollisionParts(a,[part(),part(0,10)]);
  setCollisionParts(b,[part(1.5,0),part(0.5,10)]);
  near(compoundContact(shapes(a),shapes(b)).depth,0.5);
  const pairs=collectTouches(world(a,b),1);
  near(a.transform.position.x,-0.5); near(b.transform.position.x,0);
  assert.equal(pairs.length,1);
  // The deeper partner remains overlapped by design, not repeatedly pushed out.
  assert.ok(shapes(a).some(x=>compoundContact([x],[shapes(b)[1]])?.depth>0.9));
});
test('compound protruding part owns normal bounce friction and immovable wall',()=>{
  const a=canonicalDrift(solid(canonicalBox(),0.5,0.7),4,2), b=canonicalBox(5.5,0,2,100);
  setCollisionParts(a,[part(),part(4,0)]);
  collectTouches(world(a,b),0.5);
  near(a.transform.position.x,-0.5); near(b.transform.position.x,5.5);
  near(a.behaviors.drift.vx,-2); near((-a.behaviors.drift.vz),2*Math.exp(-0.35));
});
test('compound mass is whole node and duplicate parts do not multiply pushes',()=>{
  const a=solid(canonicalBox(),0,0,3),b=solid(canonicalBox(1,0),0,0,1);
  setCollisionParts(a,[part(),part()]); setCollisionParts(b,[part()]);
  collectTouches(world(a,b),1); near(a.transform.position.x,-0.25); near(b.transform.position.x,1.75);
});
test('nonphysics compound is an immovable wall and detection has one node pair',()=>{
  const a=solid(canonicalBox(4.5,0)),b=canonicalBox(); setCollisionParts(b,[part(),part(4,0)]);
  const hits=collectTouches(world(a,b),1); near(a.transform.position.x,6); near(b.transform.position.x,0);
  assert.equal(hits.length,1);
});
for(const axis of ['x','y']) test('fast rectangle thin wall first impact '+axis,()=>{
  const a=canonicalDrift(solid(canonicalBox()),axis==='x'?100:0,axis==='y'?100:0);
  const wall=axis==='x'?canonicalBox(5,0,2,100):canonicalBox(0,5,100,2);
  const hits=step(world(a,wall)); near(axis==='x'?a.transform.position.x:-a.transform.position.z,3);
  near(axis==='x'?a.behaviors.drift.vx:-a.behaviors.drift.vz,-100); assert.equal(hits.length,1);
});
test('sweep ignores near misses and slow no-hit bodies stay bit-identical',()=>{
  const a=canonicalDrift(solid(canonicalBox(0,20)),1,2), w=world(a,canonicalBox(5,0));
  step(w,0.1); near(a.transform.position.x,0.1); near((-a.transform.position.z),20.2);
  assert.deepEqual(a.behaviors.drift,{kind:'drift',vx:1,vy:0,vz:-2});
  assert.equal(sweepTranslation(shapes(canonicalBox())[0],shapes(canonicalBox(5,20))[0],[100,0]),null);
});
test('relative sweep catches two fast moving bodies and preserves inverse mass split',()=>{
  const a=canonicalDrift(solid(canonicalBox(-10),1,0,3),100), b=canonicalDrift(solid(canonicalBox(10)), -100);
  step(world(a,b),0.2);
  near(a.transform.position.x,4.5); near(b.transform.position.x,6.5);
  near(a.behaviors.drift.vx,-100); near(b.behaviors.drift.vx,100);
});
test('first wall wins independent of wall tree order',()=>{
  for(const reverse of [false,true]) {
    const a=canonicalDrift(solid(canonicalBox()),100), walls=[canonicalBox(5,0,2,100),canonicalBox(20,0,2,100)];
    step(world(a,...(reverse?walls.reverse():walls))); near(a.transform.position.x,3);
  }
});
test('incoming edge remains solid while outgoing edge can leave',()=>{
  const a=canonicalDrift(solid(canonicalBox(3)),100), wall=canonicalBox(5,0,2,100), w=world(a,wall);
  step(w); near(a.transform.position.x,3); near(a.behaviors.drift.vx,-100);
  step(w,0.01); near(a.transform.position.x,2);
});
test('penetrating frame start retains legacy shortest separation',()=>{
  const a=solid(canonicalBox()),b=canonicalBox(1); step(world(a,b),0.1); near(a.transform.position.x,-1);
});
test('relative sweep includes parent drift plus queued child movement',()=>{
  const parent=canonicalDrift(new Node('Parent'),30),a=canonicalDrift(solid(canonicalBox()),4),wall=canonicalBox(5,0,2,100);
  parent.addChild(a); const w=world(parent,wall);
  startMove(a,{kind:'moveBy',dx:40,dz:0,seconds:1,queued:true});
  startMove(a,{kind:'moveBy',dx:40,dz:0,seconds:1,queued:true});
  step(w,1);
  near(parent.transform.position.x+a.transform.position.x,3); near(a.behaviors.drift.vx,-4);
  // Position ownership remains unchanged: active glides suppress own Drift.
});
test('rect sweep under rotated parent uses composed translation',()=>{
  const parent=new Node('Parent'); parent.transform.rotation.y=Math.PI/2;
  const a=canonicalDrift(solid(canonicalBox()),0,-100);parent.addChild(a);
  const w=world(parent,canonicalBox(5,0,2,100)); step(w);
  near((-a.transform.position.z),-3); near((-a.behaviors.drift.vz),100);
});
test('true circles use first quadratic impact',()=>{
  const a=canonicalDrift(solid(canonicalBox()),100),b=canonicalBox(5);
  a.shape=b.shape={kind:'circle',r:1,color:'#ffffff'};
  step(world(a,b));near(a.transform.position.x,3);near(a.behaviors.drift.vx,-100);
});
test('ellipse and box use support-distance sweep rather than bounds',()=>{
  const a=canonicalDrift(solid(canonicalBox()),100),b=canonicalBox(5,0,2,100);
  a.shape={kind:'circle',r:1,color:'#ffffff'};a.transform.scale.x=2;
  step(world(a,b));near(a.transform.position.x,2,1e-6);near(a.behaviors.drift.vx,-100,1e-6);
});
test('sweeping a compound stops at its protruding part',()=>{
  const a=canonicalDrift(solid(canonicalBox()),100);setCollisionParts(a,[part(),part(4)]);
  step(world(a,canonicalBox(10,0,2,100)));near(a.transform.position.x,4);near(a.behaviors.drift.vx,-100);
});
test('repeated identical inputs replay identical complete snapshots',()=>{
  function sample() {
    const a=canonicalDrift(solid(canonicalBox()),100,1);setCollisionParts(a,[part(),part(0,4)]);
    const w=world(a,canonicalBox(5,0,2,100)); for(let i=0;i<10;i++) step(w,0.1);
    return JSON.stringify(snapshotNode(w));
  }
  assert.equal(sample(),sample());
});
test('compound codec round trip is detached and legacy data adds no parts',()=>{
  const state=createEditorState(),n=state.addNode('rect');
  const legacy=serializeScene(state.root);
  assert.deepEqual(serializeScene(deserializeScene(legacy,name=>new Node(name))),legacy);
  assert.equal('collisionParts' in legacy.world.children[0],false);
  assert.equal(state.setCollisionParts(n,[part(),part(4)]),true);
  const saved=serializeScene(state.root), restored=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(restored),saved);
  restored.children[0].collisionParts[0].x=999;near(n.collisionParts[0].x,0);
  saved.world.children[0].collisionParts[0].w=0;assert.throws(()=>validateProject(saved));
});
test('spawn detaches parts and destroy retirement and queue caps still apply',()=>{
  const source=solid(canonicalBox()),owner=new Node('Owner'),w=world(owner,canonicalBox(5,0,2,100));
  setCollisionParts(source,[part()]);setQueueDepthLimit(source,0);
  owner.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(snapshotNode(source),
    {atOwner:true,space:'local',initialVelocity:{x:100,y:0,z:0}})}];
  runRules(w,[],true);const born=w.children.at(-1);step(w);near(born.transform.position.x,3);
  assert.notEqual(born.collisionParts,source.collisionParts);
  startMove(born,{kind:'moveBy',dx:1,dz:0,seconds:1});
  assert.equal(enqueueMove(born,{kind:'moveBy',dx:1,dz:0,seconds:1,queued:true}).accepted,false);
  executeNodeAction(w,born,{kind:'destroy'});assert.equal(startMove(born,{kind:'moveBy',dx:1,dz:0,seconds:1}),false);
});

/** Inherited fixtures below remain an explicit pending conversion boundary. */
function box(x=0,y=0,w=2,h=2) {
  const n = new Node('Box'); n.shape={kind:'rect',w,h,color:'#ffffff'};
  Object.assign(n.transform.position,{x,y}); return n;
}
function drift(n,vx,vy=0) { n.behaviors ??= {}; n.behaviors.drift={kind:'drift',vx,vy}; return n; }

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.dataset = {}; this.value = ''; this._text = ''; }
  get textContent() { return this._text + this.children.map(c => typeof c === 'string' ? c : c.textContent).join(''); }
  set textContent(value) { this._text = String(value); this.children = []; }
  get options() { return this.children.filter(child => child?.tag === 'option'); }
  get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); }
  append(...items) { for (const item of items) { this.children.push(item); if (typeof item !== 'string') item.parentElement = this; } }
  replaceChildren(...items) { this.children = []; this._text = ''; this.append(...items); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this); }
  insertBefore(child, before) { child.parentElement = this; this.children.splice(this.children.indexOf(before), 0, child); }
  setCustomValidity(message) { this.validationMessage = message; }
  setAttribute(key, value) { this[key] = value; }
  addEventListener() {}
  all() { return this.children.filter(c => typeof c !== 'string').flatMap(c => [c, ...c.all()]); }
  querySelectorAll(selector) { return this.all().filter(e => selector.startsWith('#') ? e.id === selector.slice(1) : e.tag === selector); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

/** Mount the production inspector and drive its real authoring handlers. */
test('actual inspector add edit offset remove equals the code API',()=>{
  const state=createEditorState(),node=state.addNode('rect'),doc=new Element('document');
  doc.createElement=tag=>new Element(tag);const host=new Element('main');doc.append(host);
  for(const id of ['viewport','tree','inspector','palette','tool-status','help']) {
    const e=new Element('div');e.id=id;host.append(e);
  }
  const toolbar=new Element('div');host.append(toolbar);
  const query=doc.querySelector.bind(doc);doc.querySelector=s=>s==='.toolbar'?toolbar:query(s);
  state.selectNode(node);createEditorUI(doc,state,{});
  const button=text=>doc.all().find(e=>e.tag==='button'&&e.textContent===text);
  button('Add collision part').onclick();button('Add collision part').onclick();
  const x=doc.all().find(e=>e['aria-label']==='Part 2 X offset');x.value='70';x.oninput();
  const other=box();setCollisionParts(other,[part(0,0,100,64),part(70,0,100,64)]);
  assert.deepEqual(node.collisionParts,other.collisionParts);
  x.value='NaN';x.oninput();near(node.collisionParts[1].x,70);
  assert.ok(x.validationMessage);
  button('Remove part 1').onclick();assert.deepEqual(node.collisionParts,[part(70,0,100,64)]);
  button('Remove part 1').onclick();assert.equal('collisionParts' in node,false);
});

/** Penetrating-start recovery applies to the entire body, not individual parts. */
test('a trailing part does not sweep a compound that already began penetrating',()=>{
  const a=drift(solid(box()),20),wall=box(1,0,2,100);
  setCollisionParts(a,[part(),part(-10)]);
  step(world(a,wall));
  // Legacy recovery sees the separated end pose, not a later trailing-part hit.
  near(a.transform.position.x,20);near(a.behaviors.drift.vx,20);
});

/**
 * Collision events and gravity use the production frame order and real codecs.
 * Every test below is picked up by the existing CI test glob. There is no mock
 * collision detector, alternate movement loop, random seed or wall clock.
 */
import { setGravity, copyGravity, copyBehavior } from '../src/systems/movement.js';
import { createVariable, getVariable, setVariable } from '../src/variables.js';
import { isTouching } from '../src/systems/collision.js';
const collideRule = (id,kind='collidesWith',filter={filter:'any'},value=1) => ({
  id,when:{kind,...filter},then:{kind:'changeVariable',variable:'hits',value}
});
function collisionScene(physics=false) {
  const a=canonicalDrift(physics?solid(canonicalBox(),0):canonicalBox(),10), b=canonicalBox(5,0,2,100), w=world(a,b);
  a.name='Actor';b.name='Floor';b.tags=['wall'];
  createVariable(w,'hits',0);a.rules=[collideRule('begin')];
  return {a,b,w};
}
function collisionStep(w,dt=0.3,first=false) {
  const pairs=step(w,dt);runRules(w,pairs,first,undefined,dt);return pairs;
}
test('collision begins once, lingers, separates and can begin again',()=>{
  const {a,w}=collisionScene();
  collisionStep(w,0.3,true);near(getVariable(w,'hits'),1);
  a.behaviors.drift.vx=0;
  for(let i=0;i<4;i++) collisionStep(w);near(getVariable(w,'hits'),1);
  a.rules.push(collideRule('end','separatesFrom',{filter:'any'},10));
  a.behaviors.drift.vx=-10;collisionStep(w,0.3);near(getVariable(w,'hits'),11);
  a.behaviors.drift.vx=10;collisionStep(w,0.3);near(getVariable(w,'hits'),12);
});
test('a body already touching at frame start never synthesizes collision begin',()=>{
  const {a,w}=collisionScene();a.transform.position.x=3;a.behaviors.drift.vx=0;
  const pairs=collisionStep(w,0.1,true);
  assert.equal(pairs.collisionEdges.begins.length,0);near(getVariable(w,'hits'),0);
});
test('swept first impact fires and compound duplicates count as one whole pair',()=>{
  const {a,w}=collisionScene(true);a.behaviors.drift.vx=100;
  setCollisionParts(a,[part(),part()]);
  const pairs=collisionStep(w,1,true);
  assert.equal(pairs.collisionEdges.begins.length,1);near(getVariable(w,'hits'),1);
  near(a.transform.position.x,3);collisionStep(w,1);near(getVariable(w,'hits'),1);
});
for(const filter of [{filter:'name',name:'Floor'},{filter:'tag',tag:'wall'},{filter:'any'}]) {
  test('collision selector '+filter.filter+' matches a nonphysics wall independently on both members',()=>{
    const {a,b,w}=collisionScene(true);a.rules=[collideRule('a','collidesWith',filter)];
    b.rules=[collideRule('b','collidesWith',{filter:'name',name:'Actor'},10)];
    collisionStep(w,1,true);near(getVariable(w,'hits'),11);
  });
}
test('collision name is exact and tag is case sensitive',()=>{
  const {a,w}=collisionScene();a.rules=[collideRule('name','collidesWith',{filter:'name',name:'floor'}),
    collideRule('tag','collidesWith',{filter:'tag',tag:'Wall'})];
  collisionStep(w,0.3,true);near(getVariable(w,'hits'),0);
});
test('failed collision conditions consume the edge and do not retry while touching',()=>{
  const {a,w}=collisionScene();a.rules[0].conditions=[{kind:'exactly',variable:'hits',value:9}];
  collisionStep(w,0.3,true);a.behaviors.drift.vx=0;setVariable(w,'hits',9);
  collisionStep(w);near(getVariable(w,'hits'),9);
});
test('same-pass conditions recheck and parent/tree then rule order is preserved',()=>{
  const {a,b,w}=collisionScene();
  a.rules.push({...collideRule('second'),conditions:[{kind:'exactly',variable:'hits',value:1}]});
  b.rules=[{...collideRule('partner'),conditions:[{kind:'exactly',variable:'hits',value:2}]}];
  collisionStep(w,0.3,true);near(getVariable(w,'hits'),3);
});
test('destroyed collision partners cannot fire their own later queued rules',()=>{
  const {a,b,w}=collisionScene();
  a.rules=[{id:'retire',when:{kind:'collidesWith',filter:'any'},then:{kind:'destroy',target:{kind:'name',value:'Floor'}}}];
  b.rules=[collideRule('late')];collisionStep(w,0.3,true);
  assert.equal(w.children.includes(b),false);near(getVariable(w,'hits'),0);
  assert.equal(startMove(b,{kind:'moveBy',dx:1,dz:0,seconds:1}),false);
});
test('collision event queue is not generated for a rules-pass birth',()=>{
  const {a,w}=collisionScene();a.behaviors.drift.vx=0;
  const source=canonicalBox();source.rules=[collideRule('born')];
  a.rules=[{id:'spawn',when:{kind:'worldStart'},then:spawnAction(snapshotNode(source),{atOwner:true})}];
  collisionStep(w,0.1,true);near(getVariable(w,'hits'),0);
  collisionStep(w,0.1);near(getVariable(w,'hits'),0);
});
test('isTouching keeps the legacy resolved snapshot independently from collision edges',()=>{
  const {a,b,w}=collisionScene();a.transform.position.x=3;a.behaviors.drift.vx=0;
  const pairs=collisionStep(w,0.1,true);assert.equal(isTouching(w,a,{name:b.name}),true);
  assert.equal(pairs.collisionEdges.begins.length,0);
});
test('absent and zero gravity preserve complete old scene snapshots bit for bit',()=>{
  function sample(gravity) {
    const {a,w}=collisionScene(true);if(gravity)setGravity(w,gravity);
    for(let i=0;i<10;i++)step(w,0.01);return JSON.stringify(snapshotNode(w));
  }
  assert.equal(sample(),sample({x:0,y:0}));
  const w=world(solid(canonicalBox()));step(w);assert.equal(w.children[0].behaviors.drift,undefined);
});
test('gravity accelerates only physics bodies before movement and scale zero floats',()=>{
  const a=solid(canonicalBox()),b=canonicalBox(),c=solid(canonicalBox());c.behaviors.physics.gravityScale=0;
  const w=world(a,b,c);setGravity(w,{x:2,y:0,z:-(10)});update(w,0.5);
  near(a.behaviors.drift.vx,1);near((-a.behaviors.drift.vz),5);
  near(a.transform.position.x,0.5);near((-a.transform.position.z),2.5);
  assert.equal(b.behaviors,undefined);assert.equal(c.behaviors.drift,undefined);
  update(w,0.5);near((-a.behaviors.drift.vz),10);near((-a.transform.position.z),7.5);
});
test('gravity scale changes acceleration without changing mass',()=>{
  const a=solid(canonicalBox());a.behaviors.physics.gravityScale=3;
  const w=world(a);setGravity(w,{x:0,y:0,z:-(4)});update(w,0.5);
  near((-a.behaviors.drift.vz),6);near(a.behaviors.physics.mass,1);
});
test('gravity flows through swept bounce and tangent friction unchanged',()=>{
  const a=canonicalDrift(solid(canonicalBox(),0.5,0.7),4,0),b=canonicalBox(0,5,100,2),w=world(a,b);
  setGravity(w,{x:0,y:0,z:-(100)});const pairs=step(w,1);
  near((-a.transform.position.z),3);near((-a.behaviors.drift.vz),-50);
  near(a.behaviors.drift.vx,4*Math.exp(-0.7));assert.equal(pairs.collisionEdges.begins.length,1);
});
test('world gravity inverts the full parent transform before changing Drift',()=>{
  const parent=new Node('Parent'),a=solid(canonicalBox());parent.transform.rotation.y=Math.PI/2;
  parent.transform.scale.x=2;parent.addChild(a);const w=world(parent);
  setGravity(w,{x:0,y:0,z:-(10)});update(w,1);near(a.behaviors.drift.vx,5);near((-a.behaviors.drift.vz),0);
});
test('invalid gravity and scales reject atomically and singular parents stay finite',()=>{
  const w=world(solid(canonicalBox()));setGravity(w,{x:1,y:0,z:-(2)});
  assert.throws(()=>setGravity(w,{x:NaN,y:0,z:-(0)}));assert.deepEqual(w.gravity,{x:1,y:0,z:-2});
  assert.throws(()=>copyGravity(null));assert.equal(copyBehavior({kind:'physics',gravityScale:Infinity}),null);
  w.transform.scale.x=0;update(w,1);assert.equal(w.children[0].behaviors.drift,undefined);
});
test('collision gravity serialization roundtrip preserves absence and detached settings',()=>{
  const state=createEditorState(),n=state.addNode('rect');
  const old=serializeScene(state.root);assert.equal('gravity' in old,false);
  assert.equal(state.attachBehavior(n,{kind:'physics',gravityScale:0}),true);
  assert.equal(state.setGravity({x:2,y:3}),true);
  for(const kind of ['collidesWith','separatesFrom']) assert.equal(state.addRule(n,{id:kind,
    when:{kind,filter:'tag',tag:'wall'},then:{kind:'changeColor',color:'#00ff00'}}),true);
  const saved=serializeScene(state.root),copy=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(copy),saved);copy.gravity.x=99;near(state.root.gravity.x,2);
  saved.gravity.y=NaN;assert.throws(()=>validateProject(saved));
});
test('gravity collision deterministic replay includes event counts and all body data',()=>{
  function sample(){const {w}=collisionScene(true);setGravity(w,{x:5,y:0,z:-(0)});
    for(let i=0;i<60;i++)collisionStep(w,1/60,i===0);
    return JSON.stringify(serializeScene(w));}
  assert.equal(sample(),sample());
});

/** Drive the same mounted controls that browser creators use, not a UI fixture API. */
test('mounted collision and gravity controls produce identical code authored data',()=>{
  const state=createEditorState(),node=state.addNode('rect'),doc=new Element('document');
  doc.createElement=tag=>new Element(tag);const host=new Element('main');doc.append(host);
  for(const id of ['viewport','tree','inspector','palette','tool-status','help']) {
    const e=new Element('div');e.id=id;host.append(e);
  }
  const toolbar=new Element('div');host.append(toolbar);
  const query=doc.querySelector.bind(doc);doc.querySelector=s=>s==='.toolbar'?toolbar:query(s);
  state.selectNode(node);createEditorUI(doc,state,{});
  const button=text=>doc.all().find(e=>e.tag==='button'&&e.textContent===text);
  const field=label=>doc.all().find(e=>e.tag==='label'&&e.children[0]===label)?.children.find(e=>e.tag==='input'||e.tag==='select');
  const gravity=field('Gravity Y');gravity.value='120';gravity.onchange();
  assert.deepEqual(state.root.gravity,{x:0,y:120});
  button('Attach Physics').onclick();
  const scale=field('Physics gravityScale');scale.value='0';scale.oninput();
  near(node.behaviors.physics.gravityScale,0);
  button('Add rule').onclick();
  let trigger=field('When');trigger.value='collidesWith';trigger.onchange();
  let filter=field('Overlap filter');filter.value='tag';filter.onchange();
  const tag=field('Other node tag (blank means any)');tag.value='wall';tag.oninput();
  const expected=createEditorState(),other=expected.addNode('rect');
  expected.setGravity({x:0,y:120});expected.attachBehavior(other,{kind:'physics',mass:1,bounce:0,friction:0,gravityScale:0});
  expected.addRule(other,{...node.rules[0],when:{kind:'collidesWith',filter:'tag',tag:'wall'}});
  assert.deepEqual(node.behaviors,other.behaviors);assert.deepEqual(node.rules,other.rules);
  trigger=field('When');trigger.value='separatesFrom';trigger.onchange();
  assert.equal(node.rules[0].when.kind,'separatesFrom');
  assert.deepEqual(serializeScene(deserializeScene(serializeScene(state.root),name=>new Node(name))),serializeScene(state.root));
});

test('a later collision event is skipped if an earlier firing retires its partner',()=>{
  const {a,b,w}=collisionScene();const c=canonicalBox(5,0,2,100);c.tags=['wall'];w.addChild(c);
  a.rules=[{id:'retire-all',when:{kind:'collidesWith',filter:'tag',tag:'wall'},then:{kind:'sequence',actions:[
    {kind:'changeVariable',variable:'hits',value:1},
    {kind:'destroy',target:{kind:'tag',value:'wall'}}]}}];
  collisionStep(w,0.3,true);near(getVariable(w,'hits'),1);
  assert.equal(w.children.includes(b),false);assert.equal(w.children.includes(c),false);
});

test('collision actions obey existing running-excluded queue admission limits',()=>{
  const {a,w}=collisionScene();setQueueDepthLimit(a,0);
  a.rules=[{id:'queue',when:{kind:'collidesWith',filter:'any'},then:{kind:'sequence',actions:[
    {kind:'moveBy',dx:1,dz:0,seconds:1,easing:'linear'},
    {kind:'moveBy',dx:100,dz:0,seconds:1,easing:'linear',queued:true}]}}];
  collisionStep(w,0.3,true);a.behaviors.drift.vx=0;update(w,1);near(a.transform.position.x,4);
  update(w,1);near(a.transform.position.x,4);
});

/**
 * Sensor contracts use production movement, collision, event queues and inspector
 * handlers. Expected positions and velocities are independent arithmetic. No
 * sampling clock or extra response implementation can hide a regression here.
 */
const sensorBody = n => { n.behaviors.physics.sensor=true; return n; };
for (const mode of ['body','part','two sensors','nonphysics part']) test('sensor passes freely: '+mode,()=>{
  const a=canonicalDrift(solid(canonicalBox(),1,1),10,2), b=canonicalBox(5,0,2,100), w=world(a,b);
  if(mode==='body'||mode==='two sensors') sensorBody(a);
  if(mode==='part') setCollisionParts(a,[{...part(),sensor:true}]);
  if(mode==='two sensors') sensorBody(solid(b));
  if(mode==='nonphysics part') setCollisionParts(b,[{...part(0,0,2,100),sensor:true}]);
  const pairs=step(w,1);near(a.transform.position.x,10);near((-a.transform.position.z),2);
  near(a.behaviors.drift.vx,10);near((-a.behaviors.drift.vz),2);near(b.transform.position.x,5);
  assert.equal(pairs.collisionEdges.begins.length,1);
});
test('sensor entering touching and leaving dispatch both partners independently',()=>{
  const {a,b,w}=collisionScene(true);sensorBody(a);sensorBody(solid(b));
  a.rules.push(collideRule('exit','separatesFrom',{},100));
  b.rules=[collideRule('other','collidesWith',{},10)];
  collisionStep(w,0.4,true);near(getVariable(w,'hits'),11);
  assert.equal(isTouching(w,a),true);assert.equal(isTouching(w,b),true);
  a.behaviors.drift.vx=0;collisionStep(w,0.1);near(getVariable(w,'hits'),11);
  a.behaviors.drift.vx=10;collisionStep(w,0.4);near(getVariable(w,'hits'),111);
  assert.equal(isTouching(w,a),false);
});
test('mixed compound resolves only its solid parts and ignores shallower sensor',()=>{
  const a=canonicalDrift(solid(canonicalBox(),0.5,0),4),b=canonicalBox(1,0,2,100);
  setCollisionParts(a,[{...part(-0.5),sensor:true},part()]);
  const pairs=collectTouches(world(a,b),1);
  near(a.transform.position.x,-1);near(a.behaviors.drift.vx,-2);assert.equal(pairs.length,1);
});
test('overlapping sensor part never suppresses a later solid sweep',()=>{
  const a=canonicalDrift(solid(canonicalBox(),0),10),b=canonicalBox(5,0,2,100);
  setCollisionParts(a,[{...part(5),sensor:true},part()]);
  step(world(a,b),1);near(a.transform.position.x,3);near(a.behaviors.drift.vx,0);
});
test('mixed compound sensor extension overlaps floor while solid foot lands',()=>{
  const a=canonicalDrift(solid(canonicalBox(),0),0,10),b=canonicalBox(0,5,100,2);
  setCollisionParts(a,[{...part(0,4),sensor:true},part()]);
  const w=world(a,b);step(w,1);near((-a.transform.position.z),3);near((-a.behaviors.drift.vz),0);
  assert.equal(isTouching(w,a),true);
});
for(const behind of [false,true]) test('sensor sweep respects realized blocking path '+behind,()=>{
  const a=canonicalDrift(solid(canonicalBox(),0),100),wall=canonicalBox(10,0,2,100),s=canonicalBox(behind?20:5,0,2,100);
  setCollisionParts(s,[{...part(0,0,2,100),sensor:true}]);
  const pairs=step(world(a,wall,s),1);near(a.transform.position.x,8);
  assert.equal(pairs.collisionEdges.begins.some(p=>p.includes(a)&&p.includes(s)),!behind);
});
test('fast sensor crossing fires once without latching touching or a synthetic exit',()=>{
  const {a,w}=collisionScene(true);sensorBody(a);a.behaviors.drift.vx=100;
  collisionStep(w,1,true);near(a.transform.position.x,100);near(getVariable(w,'hits'),1);
  assert.equal(isTouching(w,a),false);
  const pairs=collisionStep(w,1);assert.equal(pairs.collisionEdges.ends.length,0);
  near(getVariable(w,'hits'),1);
});
test('gravity falls through a sensor floor and collision rule recolors during overlap',()=>{
  const a=solid(canonicalBox()),b=sensorBody(solid(canonicalBox(0,5,100,2))),w=world(a,b);
  a.rules=[{id:'color',when:{kind:'collidesWith'},then:{kind:'changeColor',color:'#00ff00'}}];
  b.behaviors.physics.gravityScale=0; // A stationary trigger floor still owns physics data.
  setGravity(w,{x:0,y:0,z:-(10)});collisionStep(w,0.6,true);
  near((-a.transform.position.z),3.6);near((-a.behaviors.drift.vz),6);
  assert.equal(a.shape.color,'#00ff00');assert.equal(isTouching(w,a),true);
  collisionStep(w,0.6);near((-a.transform.position.z),10.8);near((-a.behaviors.drift.vz),12);
});
test('false and absent sensor flags retain exact legacy numerical response',()=>{
  function sample(flag){const a=canonicalDrift(solid(canonicalBox(),0.5,0.7),10,2),b=canonicalBox(5,0,2,100);
    if(flag!==undefined){a.behaviors.physics.sensor=flag;setCollisionParts(b,[{...part(0,0,2,100),sensor:flag}]);}
    step(world(a,b),1);return [a.transform.position,a.behaviors.drift,b.transform.position];}
  assert.deepEqual(sample(false),sample());
});
test('sensor validation rejects malformed flags and codec preserves absence and booleans',()=>{
  const state=createEditorState(),a=state.addNode('rect');
  for(const sensor of [null,1,'true',{},[]]) {
    assert.equal(copyBehavior({kind:'physics',sensor}),null);
    assert.equal(state.setCollisionParts(a,[{...part(),sensor}]),false);
  }
  assert.equal(state.attachBehavior(a,{kind:'physics',sensor:true}),true);
  assert.equal(state.setCollisionParts(a,[{...part(),sensor:false},{...part(2),sensor:true}]),true);
  const data=serializeScene(state.root),copy=deserializeScene(data,name=>new Node(name));
  assert.deepEqual(serializeScene(copy),data);copy.children[0].collisionParts[0].sensor=true;
  assert.equal(a.collisionParts[0].sensor,false);
});
test('sensor collision events retain queue cap and retired partner protection',()=>{
  const {a,b,w}=collisionScene(true);sensorBody(a);const c=canonicalBox(5,0,2,100);c.tags=['wall'];w.addChild(c);
  setQueueDepthLimit(a,0);
  a.rules=[{id:'bounded',when:{kind:'collidesWith',filter:'tag',tag:'wall'},then:{kind:'sequence',actions:[
    {kind:'changeVariable',variable:'hits',value:1},
    {kind:'moveBy',dx:1,dz:0,seconds:1,easing:'linear'},
    {kind:'moveBy',dx:100,dz:0,seconds:1,easing:'linear',queued:true},
    {kind:'destroy',target:{kind:'tag',value:'wall'}}]}}];
  collisionStep(w,0.4,true);near(getVariable(w,'hits'),1);
  assert.equal(w.children.includes(b),false);assert.equal(w.children.includes(c),false);
  a.behaviors.drift.vx=0;update(w,1);near(a.transform.position.x,5);
  update(w,1);near(a.transform.position.x,5);
});
test('sensor replay is deterministic across mixed contacts gravity and event rules',()=>{
  function replay(){const {a,b,w}=collisionScene(true);setCollisionParts(b,[{...part(0,0,2,100),sensor:true}]);
    setGravity(w,{x:0,y:0,z:-(2)});for(let i=0;i<60;i++)collisionStep(w,1/60,i===0);
    return JSON.stringify(serializeScene(w));}
  assert.equal(replay(),replay());
});
test('mounted body and per-part sensor checkboxes equal the shared code API',()=>{
  const state=createEditorState(),node=state.addNode('rect'),doc=new Element('document');
  doc.createElement=tag=>new Element(tag);const host=new Element('main');doc.append(host);
  for(const id of ['viewport','tree','inspector','palette','tool-status','help']) {const e=new Element('div');e.id=id;host.append(e);}
  const toolbar=new Element('div');host.append(toolbar);const query=doc.querySelector.bind(doc);
  doc.querySelector=s=>s==='.toolbar'?toolbar:query(s);state.selectNode(node);createEditorUI(doc,state,{});
  const button=text=>doc.all().find(e=>e.tag==='button'&&e.textContent===text);
  const field=text=>doc.all().find(e=>e.tag==='label'&&e.children[0]===text)?.children.find(e=>e.tag==='input');
  button('Attach Physics').onclick();let control=field('Physics sensor');
  assert.equal(control.type,'checkbox');control.checked=true;control.onchange();
  button('Add collision part').onclick();control=field('Sensor part');
  assert.equal(control.type,'checkbox');control.checked=true;control.onchange();
  const expected=createEditorState(),other=expected.addNode('rect');
  expected.attachBehavior(other,{kind:'physics',mass:1,bounce:0,friction:0,gravityScale:1,sensor:true});
  expected.setCollisionParts(other,[{x:0,y:0,w:100,h:64,sensor:true}]);
  assert.deepEqual(node.behaviors,other.behaviors);assert.deepEqual(node.collisionParts,other.collisionParts);
  control.checked=false;control.onchange();assert.equal(node.collisionParts[0].sensor,false);
});

/**
 * Layer and impact regressions use the real movement/collision/rules pipeline.
 * No replacement solver or clock is used. Speeds are world units per play second.
 * These tests run in the existing CI glob alongside queue and spawn protections.
 */
function layeredScene() {
  const scene=collisionScene(true);
  addCollisionLayer(scene.w,'Actor');addCollisionLayer(scene.w,'Wall');
  setCollisionFilter(scene.a,{collisionLayer:'Actor',collidesWithLayers:['Wall']});
  setCollisionFilter(scene.b,{collisionLayer:'Wall',collidesWithLayers:['Actor']});
  return scene;
}
for(const mode of ['mutual','absent','empty']) test('layer permission admits '+mode,()=>{
  const {a,b,w}=layeredScene();
  if(mode==='absent'){setCollisionFilter(a,{collisionLayer:'Actor'});setCollisionFilter(b,{collisionLayer:'Wall'});}
  if(mode==='empty'){a.collidesWithLayers=[];b.collidesWithLayers=[];}
  const pairs=collisionStep(w,1,true);
  near(a.transform.position.x,3);assert.equal(pairs.collisionEdges.begins.length,1);
  near(getVariable(w,'hits'),1);assert.equal(isTouching(w,a),true);
});
for(const mode of ['one way','reverse one way','unknown member','unknown permission','compound','sensor A','sensor B']) {
  test('filtered body pair is fully invisible: '+mode,()=>{
    const {a,b,w}=layeredScene();
    b.collidesWithLayers=['Wall'];
    if(mode==='reverse one way'){b.collidesWithLayers=['Actor'];a.collidesWithLayers=['Actor'];}
    if(mode==='unknown member')a.collisionLayer='Lost';
    if(mode==='unknown permission')a.collidesWithLayers=['Lost'];
    if(mode==='compound')setCollisionParts(a,[part(),part(2)]);
    if(mode==='sensor A')sensorBody(a);
    if(mode==='sensor B')sensorBody(solid(b));
    const pairs=collisionStep(w,1,true);
    near(a.transform.position.x,10);near(a.behaviors.drift.vx,10);
    assert.equal(pairs.length,0);assert.equal(pairs.edges.begins.length,0);
    assert.equal(pairs.collisionEdges.begins.length,0);assert.equal(pairs.collisionEdges.ends.length,0);
    assert.equal(isTouching(w,a),false);assert.equal(isTouching(w,b),false);near(getVariable(w,'hits'),0);
    a.transform.position.x=5;a.behaviors.drift.vx=0;
    const overlap=collisionStep(w,0.1);assert.equal(overlap.length,0);assert.equal(isTouching(w,a),false);
  });
}
test('filtering a previously touching pair does not synthesize exit events',()=>{
  const {a,b,w}=layeredScene();collisionStep(w,0.3,true);
  b.collidesWithLayers=['Wall'];a.rules=[collideRule('exit','separatesFrom')];
  const pairs=collisionStep(w,0.1);assert.equal(pairs.edges.ends.length,0);
  assert.equal(pairs.collisionEdges.ends.length,0);near(getVariable(w,'hits'),1);
});
test('layer rename and removal repair members permissions and captured templates',()=>{
  const {a,b,w}=layeredScene();
  const template=snapshotNode(a);b.rules=[{id:'spawn',when:{kind:'worldStart'},then:spawnAction(template)}];
  assert.equal(renameCollisionLayer(w,'Actor','Player'),true);
  assert.equal(a.collisionLayer,'Player');assert.deepEqual(b.collidesWithLayers,['Player']);
  assert.equal(b.rules[0].then.template.collisionLayer,'Player');
  assert.equal(removeCollisionLayer(w,'Player'),true);assert.equal(a.collisionLayer,'Default');
  assert.deepEqual(b.collidesWithLayers,['Default']);assert.equal(b.rules[0].then.template.collisionLayer,'Default');
  assert.equal(removeCollisionLayer(w,'Default'),false);assert.equal(renameCollisionLayer(w,'Default','X'),false);
});
test('layer data validates atomically detaches and warns without rejecting unknown names',()=>{
  const {a,w}=layeredScene();const before=JSON.stringify(a);
  for(const bad of [{collisionLayer:''},{collidesWithLayers:['Wall','Wall']},{collidesWithLayers:null}]) {
    assert.equal(setCollisionFilter(a,bad),false);assert.equal(JSON.stringify(a),before);
  }
  const input={collisionLayer:'Lost',collidesWithLayers:['Gone']};setCollisionFilter(a,input);input.collidesWithLayers.push('Other');
  assert.deepEqual(a.collidesWithLayers,['Gone']);assert.equal(collisionLayerWarnings(w).length,2);
  assert.equal(collisionAdmission(w)(a,w.children[1]),false);
  assert.throws(()=>copyCollisionLayers(['A','A']));assert.throws(()=>copyCollisionFilter({collisionLayer:null}));
});
test('unknown layers survive full project roundtrip and still interact with nothing',()=>{
  const {a,w}=layeredScene();a.collisionLayer='Missing';a.collidesWithLayers=['Not defined'];
  const saved=serializeScene(w),copy=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(copy),saved);const pairs=collisionStep(copy,1,true);
  assert.equal(pairs.length,0);assert.equal(pairs.collisionEdges.begins.length,0);
  near(copy.children[0].transform.position.x,10);
});
test('default-only project leaves absent layer data and legacy motion byte identical',()=>{
  function sample(explicit){const {a,b,w}=collisionScene(true);
    if(explicit){w.collisionLayers=['Default'];setCollisionFilter(a,{collisionLayer:'Default',collidesWithLayers:[]});setCollisionFilter(b,{collisionLayer:'Default'});}
    collisionStep(w,1,true);return JSON.stringify([a.transform,a.behaviors,b.transform,getVariable(w,'hits')]);}
  assert.equal(sample(false),sample(true));
  const {w}=collisionScene();const saved=serializeScene(w);
  assert.equal('collisionLayers' in saved,false);assert.equal('collisionLayer' in saved.world.children[0],false);
  assert.deepEqual(serializeScene(deserializeScene(saved,name=>new Node(name))),saved);
});
for(const [speed,threshold,expected] of [[20,10,1],[4,10,0],[4,undefined,1],[4,4,1],[0.1,undefined,1]]) {
  test('collision strength gate '+speed+' minimum '+threshold,()=>{
    const {a,w}=collisionScene(true);a.behaviors.drift.vx=speed;
    a.rules=[collideRule('hit','collidesWith',threshold===undefined?{}:{minImpactSpeed:threshold})];
    const pairs=collisionStep(w,40,true);near(pairs.collisionEdges.begins[0].impactSpeed,speed);
    near(getVariable(w,'hits'),expected);
    for(let i=0;i<3;i++)collisionStep(w,0.1);near(getVariable(w,'hits'),expected);
  });
}
test('impact speed is relative symmetric normal speed not tangential speed',()=>{
  const {a,b,w}=collisionScene(true);canonicalDrift(a,20,30);canonicalDrift(b,5,30);
  const pairs=collisionStep(w,0.3,true);near(pairs.collisionEdges.begins[0].impactSpeed,15);
  assert.equal(Object.keys(pairs.collisionEdges.begins[0]).length,2);
});
test('separation carries no strength and a rejected weak begin is consumed',()=>{
  const {a,w}=collisionScene(true);a.rules=[collideRule('weak','collidesWith',{minImpactSpeed:100})];
  collisionStep(w,1,true);near(getVariable(w,'hits'),0);
  a.rules[0].when.minImpactSpeed=0;collisionStep(w,1);near(getVariable(w,'hits'),0);
  a.behaviors.drift.vx=-10;const pairs=collisionStep(w,0.1);
  assert.equal(pairs.collisionEdges.ends.length,1);assert.equal(pairs.collisionEdges.ends[0].impactSpeed,undefined);
});
test('sensor crossing reports realized normal approach speed but stationary overlap has none',()=>{
  const {a,b,w}=collisionScene(true);sensorBody(solid(b));a.rules[0].when.minImpactSpeed=5;
  let pairs=collisionStep(w,1,true);near(pairs.collisionEdges.begins[0].impactSpeed,10);near(getVariable(w,'hits'),1);
  assert.equal(isTouching(w,a),false);near(a.transform.position.x,10);
  const s=collisionScene();sensorBody(solid(s.b));s.a.behaviors.drift.vx=0;
  collectTouches(s.w);s.a.transform.position.x=5;
  pairs=collectTouches(s.w);assert.equal(pairs.collisionEdges.begins.length,0);
});
test('gravity fall strength scales with fall height and hard threshold rejects soft drop',()=>{
  function fall(height){const a=solid(canonicalBox(0,0)),b=canonicalBox(0,height+2,100,2),w=world(a,b);
    createVariable(w,'hits',0);a.rules=[collideRule('drop','collidesWith',{minImpactSpeed:8})];setGravity(w,{x:0,y:0,z:-(10)});
    for(let i=0;i<300;i++){const pairs=collisionStep(w,0.02,i===0);if(pairs.collisionEdges.begins.length)return {speed:pairs.collisionEdges.begins[0].impactSpeed,hits:getVariable(w,'hits')};}
    assert.fail('fall never landed');}
  const soft=fall(1),hard=fall(10);assert.ok(hard.speed>soft.speed*2);
  near(soft.hits,0);near(hard.hits,1);
});
test('layer and threshold deterministic replay survives codec with detached fields',()=>{
  function replay(){const {a,w}=layeredScene();a.rules[0].when.minImpactSpeed=5;
    const copy=deserializeScene(serializeScene(w),name=>new Node(name));
    let trace=[];for(let i=0;i<8;i++){const pairs=collisionStep(copy,0.1,i===0);trace.push([copy.children[0].transform.position.x,getVariable(copy,'hits'),pairs.collisionEdges.begins.map(p=>p.impactSpeed)]);}
    return JSON.stringify([trace,serializeScene(copy)]);}
  assert.equal(replay(),replay());
});
test('threshold roundtrip rejects malformed gates through the shared editor API',()=>{
  const state=createEditorState(),a=state.addNode('rect');
  const rule={id:'threshold',when:{kind:'collidesWith',filter:'any',minImpactSpeed:5},then:{kind:'changeColor',color:'#00ff00'}};
  assert.equal(state.addRule(a,rule),true);
  const saved=serializeScene(state.root);assert.deepEqual(serializeScene(deserializeScene(saved,name=>new Node(name))),saved);
  for(const minImpactSpeed of [-1,NaN,Infinity,'5'])assert.equal(state.addRule(a,{...rule,when:{...rule.when,minImpactSpeed}}),false);
});
test('mounted layer picker multiselect threshold and project controls equal code authoring',()=>{
  const state=createEditorState(),node=state.addNode('rect'),doc=new Element('document');
  doc.createElement=tag=>new Element(tag);const host=new Element('main');doc.append(host);
  for(const id of ['viewport','tree','inspector','palette','tool-status','help']){const e=new Element('div');e.id=id;host.append(e);}
  const toolbar=new Element('div');host.append(toolbar);const query=doc.querySelector.bind(doc);
  doc.querySelector=s=>s==='.toolbar'?toolbar:query(s);state.selectNode(node);createEditorUI(doc,state,{});
  const button=text=>doc.all().find(e=>e.tag==='button'&&e.textContent===text);
  const field=label=>doc.all().find(e=>e.tag==='label'&&e.children[0]===label)?.children.find(e=>e.tag==='input'||e.tag==='select');
  let input=doc.all().find(e=>e['aria-label']==='New collision layer');input.value='Player';button('Add collision layer').onclick();
  input=field('Collision layer');input.value='Player';input.onchange();
  input=doc.all().find(e=>e['aria-label']==='Collides with layers');input.options.forEach(o=>o.selected=o.value==='Default');input.onchange();
  button('Attach Physics').onclick();button('Add rule').onclick();input=field('When');input.value='collidesWith';input.onchange();
  input=doc.all().find(e=>e['aria-label']==='Minimum impact speed');input.value='12';input.onchange();
  const expected=createEditorState(),other=expected.addNode('rect');expected.addCollisionLayer('Player');
  expected.setCollisionFilter(other,{collisionLayer:'Player',collidesWithLayers:['Default']});
  expected.attachBehavior(other,{kind:'physics',mass:1,bounce:0,friction:0,gravityScale:1});
  expected.addRule(other,{...node.rules[0],when:{kind:'collidesWith',name:'',minImpactSpeed:12}});
  assert.deepEqual(copyCollisionFilter(node),copyCollisionFilter(other));assert.deepEqual(node.rules,other.rules);
  assert.deepEqual(state.root.collisionLayers,expected.root.collisionLayers);
  input=doc.all().find(e=>e['aria-label']==='Rename layer Player');input.value='Hero';input.onchange();
  assert.equal(node.collisionLayer,'Hero');button('Remove layer Hero').onclick();assert.equal(node.collisionLayer,'Default');
});

/**
 * One-way platforms exercise production movement, response, detection, rules,
 * serialization and mounted inspector handlers. All steps are fixed and bounded.
 * A nonphysics part is an immovable platform; a physics body retains ordinary
 * mass sharing. No test replaces collision math or relies on canvas snapshots.
 */
function oneWayFloor(x=0,y=0,w=20,h=2) {
  const n=canonicalBox(x,y,w,h); n.name='Platform';
  setCollisionParts(n,[{x:0,y:0,w,h,oneWay:true}]); return n;
}
const fallingBox = (x,y,vx,vy) => canonicalDrift(solid(canonicalBox(x,y),0),vx,vy);
for(const fast of [false,true]) test('one-way rising '+(fast?'sweep':'overlap')+' leaves position and Drift untouched',()=>{
  const a=fallingBox(0,5,0,fast?-100:-4),p=oneWayFloor(),w=world(a,p);
  a.behaviors.physics.bounce=1;a.behaviors.physics.friction=1;
  step(w);near((-a.transform.position.z),fast?-95:1);near((-a.behaviors.drift.vz),fast?-100:-4);
  near(a.transform.position.x,0);near(a.behaviors.drift.vx,0);
});
for(const speed of [4,100]) test('one-way downward first impact '+speed+' and gravity rest stability',()=>{
  const a=fallingBox(0,-5,0,speed),p=oneWayFloor(),w=world(a,p);
  step(w);near((-a.transform.position.z),-2);near((-a.behaviors.drift.vz),0);
  setGravity(w,{x:0,y:0,z:-10});
  for(let i=0;i<120;i++){step(w,1/60);near((-a.transform.position.z),-2);near((-a.behaviors.drift.vz),0);}
  near((-p.transform.position.z),0);
});
for(const x of [-20,20]) test('one-way horizontal side passage '+x,()=>{
  const a=fallingBox(x,0,-2*x,0),p=oneWayFloor(),w=world(a,p);
  step(w);near(a.transform.position.x,-x);near(a.behaviors.drift.vx,-2*x);near((-a.transform.position.z),0);
});
for(const y of [0,0.5,1.5]) test('one-way initially overlapping below or side is not corrected '+y,()=>{
  const a=fallingBox(0,y,0,-0.1),w=world(a,oneWayFloor());
  step(w);near((-a.transform.position.z),y-0.1);near((-a.behaviors.drift.vz),-0.1);
});
for(const angle of [0.3,Math.PI/2,Math.PI]) test('one-way rotated composed local top '+angle,()=>{
  for(const direction of [-1,1]) {
    const parent=new Node('Rotated parent');parent.transform.rotation.y=angle;
    const p=oneWayFloor();parent.addChild(p);
    // Local up transformed through the ancestor, not a world-Y exception.
    const up=[Math.sin(angle),-Math.cos(angle)],a=fallingBox(up[0]*5*direction,up[1]*5*direction,-up[0]*10*direction,-up[1]*10*direction);
    a.transform.rotation.y=angle;const w=world(a,parent);step(w);
    near(a.transform.position.x,up[0]*(direction===1?2:5));
    near((-a.transform.position.z),up[1]*(direction===1?2:5));
    near(a.behaviors.drift.vx,direction===1?0:up[0]*10);
    near((-a.behaviors.drift.vz),direction===1?0:up[1]*10);
  }
});
test('one-way resting body walking off matches ordinary solid exactly',()=>{
  function replay(flag){const a=fallingBox(0,-2,4,0),p=oneWayFloor(),w=world(a,p);
    p.collisionParts[0].oneWay=flag;const trace=[];
    // Walk tangentially at rest, then apply gravity after leaving the footprint.
    // Ordinary first-impact response still discards residual frame travel.
    for(let i=0;i<80;i++){if(i===30)setGravity(w,{x:0,y:0,z:-10});step(w,0.1);trace.push([a.transform.position.x,(-a.transform.position.z),(-a.behaviors.drift.vz)]);}
    assert.ok((-a.transform.position.z)>10);return trace;}
  assert.deepEqual(replay(true),replay(false));
});
test('one-way landing keeps ordinary bounce and tangent friction',()=>{
  function replay(flag){const a=fallingBox(0,-5,1,10),p=oneWayFloor(),w=world(a,p);
    p.collisionParts[0].oneWay=flag;a.behaviors.physics.bounce=0.5;a.behaviors.physics.friction=0.5;
    step(w);return [a.transform.position.x,(-a.transform.position.z),a.behaviors.drift.vx,(-a.behaviors.drift.vz)];}
  assert.deepEqual(replay(true),replay(false));near(replay(true)[3],-5);
});
test('one-way passed geometry fires begin and separation independently on both partners',()=>{
  const a=fallingBox(0,5,0,-4),p=oneWayFloor(),w=world(a,p);createVariable(w,'hits',0);
  for(const n of [a,p])n.rules=[collideRule('begin'),collideRule('end','separatesFrom',{},10)];
  let pairs=collisionStep(w,1,true);near(getVariable(w,'hits'),2);assert.equal(isTouching(w,a),true);
  pairs=collisionStep(w,1);near(getVariable(w,'hits'),22);assert.equal(pairs.collisionEdges.ends.length,1);
  assert.equal(isTouching(w,a),false);near((-a.behaviors.drift.vz),-4);
});
test('one-way full upward crossing begins without touching latch or synthetic later end',()=>{
  const a=fallingBox(0,5,0,-100),w=world(a,oneWayFloor());
  let pairs=step(w);assert.equal(pairs.length,0);assert.equal(pairs.collisionEdges.begins.length,1);
  near(pairs.collisionEdges.begins[0].impactSpeed,100);assert.equal(isTouching(w,a),false);
  pairs=step(w);assert.equal(pairs.collisionEdges.begins.length,0);assert.equal(pairs.collisionEdges.ends.length,0);
});
test('one-way crossing beyond a solid wall is absent on realized path',()=>{
  const a=fallingBox(0,10,0,-100),wall=canonicalBox(0,5,30,2),p=oneWayFloor(),w=world(a,wall,p);
  const pairs=step(w);near((-a.transform.position.z),7);
  assert.equal(pairs.collisionEdges.begins.some(pair=>pair.includes(a)&&pair.includes(p)),false);
});
for(const sensor of ['body','part']) test('one-way '+sensor+' sensor remains pure detection on downward travel',()=>{
  const a=fallingBox(0,-5,0,100),p=oneWayFloor(),w=world(a,p);
  if(sensor==='body')a.behaviors.physics.sensor=true;else p.collisionParts[0].sensor=true;
  const pairs=step(w);near((-a.transform.position.z),95);near((-a.behaviors.drift.vz),100);
  assert.equal(pairs.collisionEdges.begins.length,1);assert.equal(pairs.length,0);
});
for(const speed of [-100,100]) test('one-way filtered pairs are invisible '+speed,()=>{
  const a=fallingBox(0,speed>0?-5:5,0,speed),p=oneWayFloor(),w=world(a,p);
  w.collisionLayers=['Default','Ghost'];a.collisionLayer='Ghost';p.collidesWithLayers=['Default'];
  const pairs=step(w);assert.equal(pairs.length,0);assert.equal(pairs.collisionEdges.begins.length,0);
  assert.equal(isTouching(w,a),false);near((-a.behaviors.drift.vz),speed);
});
test('mixed one-way overlap cannot suppress solid trailing part sweep',()=>{
  const a=fallingBox(0,0,0,-20),p=canonicalBox(),w=world(a,p);
  setCollisionParts(p,[{x:0,y:0,w:20,h:2,oneWay:true},{x:0,y:-10,w:20,h:2}]);
  step(w);near((-a.transform.position.z),-8);near((-a.behaviors.drift.vz),0);
});
test('body one-way default and explicit part false keep mixed compounds independent',()=>{
  const p=solid(canonicalBox(),0);p.behaviors.physics.oneWay=true;
  setCollisionParts(p,[{...part(),oneWay:false},{...part(10)}]);
  const ss=shapes(p);assert.equal(ss[0].oneWay,undefined);near(ss[1].oneWay[0],0);near(ss[1].oneWay[1],-1);
  setCollisionParts(p,[{...part(),oneWay:true}]);p.behaviors.physics.oneWay=false;
  near(shapes(p)[0].oneWay[0],0);near(shapes(p)[0].oneWay[1],-1);
});
test('one-way physics body uses ordinary inverse mass response',()=>{
  const p=solid(canonicalBox(0,0,20,2),0),a=fallingBox(0,-5,0,10),w=world(a,p);
  p.behaviors.physics.oneWay=true;step(w);
  near((-a.transform.position.z),1.5);near((-p.transform.position.z),3.5);near((-a.behaviors.drift.vz),0);
});
test('one-way validators reject nonbooleans and preserve absent and explicit false',()=>{
  for(const value of [null,0,1,'true',{},[]]){
    assert.equal(copyBehavior({kind:'physics',oneWay:value}),null);
    assert.throws(()=>copyCollisionParts([{...part(),oneWay:value}]));
  }
  assert.equal('oneWay' in copyBehavior({kind:'physics'}),false);
  assert.equal('oneWay' in copyCollisionParts([part()])[0],false);
  assert.equal(copyBehavior({kind:'physics',oneWay:false}).oneWay,false);
  assert.equal(copyCollisionParts([{...part(),oneWay:false}])[0].oneWay,false);
});
test('absent and false one-way fields are numerically bit-identical for old compound motion',()=>{
  function replay(explicit){const a=fallingBox(0,-5,1,20),p=canonicalBox(0,0,30,2),w=world(a,p);
    setCollisionParts(a,[part(),part(4)]);if(explicit){a.behaviors.physics.oneWay=false;a.collisionParts.forEach(p=>p.oneWay=false);}
    const trace=[];for(let i=0;i<20;i++){const pairs=step(w,0.1);trace.push([a.transform.position.x,(-a.transform.position.z),a.behaviors.drift.vx,(-a.behaviors.drift.vz),pairs.length]);}return trace;}
  assert.deepEqual(replay(true),replay(false));
});
test('one-way project roundtrip spawn detachment queue cap and destroy retirement',()=>{
  const state=createEditorState(),a=state.addNode('rect');state.attachBehavior(a,{kind:'physics',oneWay:true});
  state.setCollisionParts(a,[{...part(),oneWay:true},{...part(10),oneWay:false}]);
  const saved=serializeScene(state.root),copy=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(copy),saved);
  const source=copy.children[0],owner=new Node('Owner'),w=world(owner);setQueueDepthLimit(source,0);
  owner.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(snapshotNode(source),{atOwner:true,space:'local'})}];
  runRules(w,[],true);const born=w.children.at(-1);assert.equal(born.behaviors.physics.oneWay,true);
  assert.deepEqual(born.collisionParts,source.collisionParts);assert.notEqual(born.collisionParts,source.collisionParts);
  startMove(born,{kind:'moveBy',dx:1,dz:0,seconds:1});
  assert.equal(enqueueMove(born,{kind:'moveBy',dx:1,dz:0,seconds:1,queued:true}).accepted,false);
  executeNodeAction(w,born,{kind:'destroy'});assert.equal(startMove(born,{kind:'moveBy',dx:1,dz:0,seconds:1}),false);
});
test('one-way deterministic gravity replay survives serialization',()=>{
  function replay(){const w=world(fallingBox(0,5,0,-20),oneWayFloor());setGravity(w,{x:0,y:0,z:-10});
    const c=deserializeScene(serializeScene(w),name=>new Node(name)),trace=[];
    for(let i=0;i<240;i++){const pairs=step(c,1/60);trace.push([c.children[0].transform.position.y,c.children[0].behaviors.drift.vy,pairs.length,pairs.collisionEdges.begins.length]);}return trace;}
  assert.deepEqual(replay(),replay());
});
test('mounted one-way body and per-part checkboxes equal code API including false override',()=>{
  const state=createEditorState(),node=state.addNode('rect'),doc=new Element('document');
  doc.createElement=tag=>new Element(tag);const host=new Element('main');doc.append(host);
  for(const id of ['viewport','tree','inspector','palette','tool-status','help']){const e=new Element('div');e.id=id;host.append(e);}
  const toolbar=new Element('div');host.append(toolbar);const query=doc.querySelector.bind(doc);
  doc.querySelector=s=>s==='.toolbar'?toolbar:query(s);state.selectNode(node);createEditorUI(doc,state,{});
  const button=text=>doc.all().find(e=>e.tag==='button'&&e.textContent===text);
  const expected=createEditorState(),other=expected.addNode('rect');
  const field=label=>doc.all().find(e=>e.tag==='label'&&e.children[0]===label)?.children.find(e=>e.tag==='input');
  button('Attach Physics').onclick();let input=field('One-way physics body');assert.ok(input);input.checked=true;input.onchange();
  expected.attachBehavior(other,{kind:'physics',mass:1,bounce:0,friction:0,gravityScale:1,oneWay:true});
  assert.deepEqual(node.behaviors,other.behaviors);
  button('Add collision part').onclick();input=field('One-way part');assert.equal(input.checked,true);
  input.checked=false;input.onchange();expected.setCollisionParts(other,[{x:0,y:0,w:100,h:64,oneWay:false}]);
  assert.deepEqual(node.collisionParts,other.collisionParts);
  input.checked=true;input.onchange();expected.setCollisionParts(other,[{x:0,y:0,w:100,h:64,oneWay:true}]);
  assert.deepEqual(node.collisionParts,other.collisionParts);
});

/**
 * Drop-through acceptance suite. These tests use the production frame order,
 * composed shapes, queues, rule dispatch, codec and mounted action picker.
 * Countdown assertions count collision passes, never time or rendering speed.
 */
import { DROP_THROUGH_FRAMES, readOneWayPass, resetOverlaps } from '../src/systems/collision.js';
import { dropThroughOneWay, copyMoveAction, readQueueState, cancelQueuedByLabel } from '../src/systems/movement.js';
function dropScene() {
  const a=fallingBox(0,-2,0,0),p=oneWayFloor(),floor=canonicalBox(0,20,30,2),w=world(a,p,floor);
  a.id='actor';p.id='platform';floor.id='floor';a.name='Actor';a.tags=['players'];
  return {a,p,floor,w};
}
const dropRule = (then={kind:'dropThroughOneWay'}) => ({id:'drop',
  when:{kind:'key',code:'ArrowDown',label:'ArrowDown',mode:'tapped'},then});
function tapDrop(w,first=false) { runRules(w,[],first,{held:new Set(),taps:['ArrowDown']}); }
const glideAction = (extra={}) => ({kind:'moveBy',dx:0,dz:0,seconds:1,easing:'linear',...extra});

test('drop key from rest falls through one-way and lands on solid below',()=>{
  const {a,w}=dropScene();a.rules=[dropRule()];setGravity(w,{x:0,y:0,z:-60});
  step(w,1/60);near((-a.transform.position.z),-2);tapDrop(w,true);
  assert.equal(readOneWayPass(a),DROP_THROUGH_FRAMES);
  let below=false;for(let i=0;i<180;i++){step(w,1/60);below ||= (-a.transform.position.z)>2;}
  assert.ok(below);near((-a.transform.position.z),18);near((-a.behaviors.drift.vz),0);
  assert.equal(readOneWayPass(a),0);
});
test('drop has no one-way correction bounce friction or velocity mutation',()=>{
  const {a,w}=dropScene();a.behaviors.physics.bounce=1;a.behaviors.physics.friction=1;
  a.behaviors.drift.vx=3;a.behaviors.drift.vz=-(4);
  assert.equal(dropThroughOneWay(w,a.id),true);step(w,0.5);
  near(a.transform.position.x,1.5);near((-a.transform.position.z),0);
  near(a.behaviors.drift.vx,3);near((-a.behaviors.drift.vz),4);
});
test('drop remains active when ordinary solid floor arrests travel mid-overlap',()=>{
  const {a,floor,w}=dropScene();floor.transform.position.z=-(1);
  dropThroughOneWay(w,a.id);a.behaviors.drift.vz=-(10);step(w,0.1);
  near((-a.transform.position.z),-1);near((-a.behaviors.drift.vz),0);
  assert.equal(readOneWayPass(a),29);
});
test('drop solid sibling and side wall retain first-impact authority',()=>{
  const {a,p,w}=dropScene();setCollisionParts(p,[part(0,0,20,2),{...part(0,5,20,2),oneWay:false}]);
  p.collisionParts[0].oneWay=true;dropThroughOneWay(w,a.id);a.behaviors.drift.vz=-(100);
  step(w,0.1);near((-a.transform.position.z),3);near((-a.behaviors.drift.vz),0);
  const wall=canonicalBox(4,3,2,100);w.addChild(wall);a.behaviors.drift.vx=100;
  step(w,0.1);near(a.transform.position.x,2);near(a.behaviors.drift.vx,0);
});
test('drop clears fully then rises through and lands on the same platform',()=>{
  const {a,w}=dropScene();dropThroughOneWay(w,a.id);a.behaviors.drift.vz=-(6);
  step(w,1);near((-a.transform.position.z),4);assert.equal(readOneWayPass(a),0);
  a.behaviors.drift.vz=-(-10);step(w,1);near((-a.transform.position.z),-6);
  a.behaviors.drift.vz=-(10);step(w,1);near((-a.transform.position.z),-2);near((-a.behaviors.drift.vz),0);
});
test('drop expires after thirty overlapping passes and top supports again',()=>{
  const {a,w}=dropScene();dropThroughOneWay(w,a.id);
  for(let i=1;i<=DROP_THROUGH_FRAMES;i++){step(w,1/60);assert.equal(readOneWayPass(a),DROP_THROUGH_FRAMES-i);}
  a.behaviors.drift.vz=-(10);step(w,0.1);near((-a.transform.position.z),-2);near((-a.behaviors.drift.vz),0);
});
test('drop timeout below the supporting plane does not invent penetration recovery',()=>{
  const {a,w}=dropScene();a.transform.position.z=-(0);dropThroughOneWay(w,a.id);
  for(let i=0;i<30;i++)step(w,0.01);assert.equal(readOneWayPass(a),0);
  a.behaviors.drift.vz=-(1);step(w,1);near((-a.transform.position.z),1);near((-a.behaviors.drift.vz),1);
});
test('drop refresh replaces countdown without stacking',()=>{
  const {a,w}=dropScene();dropThroughOneWay(w,a.id);
  for(let i=0;i<29;i++)step(w,0.01);assert.equal(readOneWayPass(a),1);
  for(let i=0;i<100;i++)dropThroughOneWay(w,a.id);
  assert.equal(readOneWayPass(a),30);for(let i=0;i<30;i++)step(w,0.01);
  assert.equal(readOneWayPass(a),0);
});
test('drop waits until clear of every admitted one-way part',()=>{
  const {a,p,w}=dropScene();setCollisionParts(p,[{...part(0,0,20,2),oneWay:true},{...part(0,3,20,2),oneWay:true}]);
  dropThroughOneWay(w,a.id);a.behaviors.drift.vz=-(4);step(w,1);
  near((-a.transform.position.z),2);assert.equal(readOneWayPass(a),29);
  step(w,1);assert.equal(readOneWayPass(a),0);
});
test('drop sensors still fire collision edges during realized passage',()=>{
  const {a,w}=dropScene(),sensor=canonicalBox(0,1,20,1);sensorBody(solid(sensor));w.addChild(sensor);
  createVariable(w,'hits',0);sensor.rules=[collideRule('sense','collidesWith',{filter:'name',name:'Actor'})];
  dropThroughOneWay(w,a.id);a.behaviors.drift.vz=-(10);collisionStep(w,0.5,true);
  near((-a.transform.position.z),3);near((-a.behaviors.drift.vz),10);near(getVariable(w,'hits'),1);
});
test('drop filtered one-way pairs remain invisible and do not hold clearance',()=>{
  const {a,p,w}=dropScene();addCollisionLayer(w,'Ghost');
  setCollisionFilter(a,{collisionLayer:'Ghost',collidesWithLayers:['Ghost']});
  dropThroughOneWay(w,a.id);const pairs=step(w,0.1);
  assert.equal(pairs.some(pair=>pair.includes(p)),false);assert.equal(pairs.collisionEdges.begins.length,0);
  assert.equal(readOneWayPass(a),0);
});
for(const kind of ['name','tag'])test('drop resolves '+kind+' targets without affecting owner',()=>{
  const {a,w}=dropScene(),owner=new Node('Controller');owner.id='controller';w.addChild(owner);
  const target={kind,value:kind==='name'?'Actor':'players'};owner.rules=[dropRule({kind:'dropThroughOneWay',target})];
  tapDrop(w,true);assert.equal(readOneWayPass(a),30);assert.equal(readOneWayPass(owner),0);
  step(w,0.01);assert.equal(dropThroughOneWay(w,owner.id,{target}),true);assert.equal(readOneWayPass(a),30);
});
test('drop failed condition consumes key press instead of retrying',()=>{
  const {a,w}=dropScene();createVariable(w,'gate',0);a.rules=[{...dropRule(),conditions:[{kind:'exactly',variable:'gate',value:1}]}];
  tapDrop(w,true);assert.equal(readOneWayPass(a),0);setVariable(w,'gate',1);
  runRules(w,[],false,{held:new Set(),taps:[]});assert.equal(readOneWayPass(a),0);
  tapDrop(w);assert.equal(readOneWayPass(a),30);
});
test('drop queued command obeys position cap and preserves following FIFO work',()=>{
  const {a,w}=dropScene();setQueueDepthLimit(a,0);assert.equal(startMove(a,glideAction()),true);
  assert.equal(dropThroughOneWay(w,a.id,{queued:true}),false);assert.equal(readOneWayPass(a),0);
  setQueueDepthLimit(a,2);assert.equal(dropThroughOneWay(w,a.id,{queued:true,label:'drop'}),true);
  assert.equal(startMove(a,glideAction({dx:5,seconds:0,queued:true})),true);
  assert.equal(dropThroughOneWay(w,a.id,{queued:true}),false);
  update(w,1);assert.equal(readOneWayPass(a),30);near(a.transform.position.x,5);
  assert.equal(readQueueState(a).channels.position.queued.length,0);
});
test('drop queue label cancellation and destroy owner retirement prevent dispatch',()=>{
  const {a,w}=dropScene(),owner=new Node('Owner');owner.id='owner';w.addChild(owner);
  startMove(a,glideAction());dropThroughOneWay(w,a.id,{queued:true,label:'cancel'});
  cancelQueuedByLabel(w,a.id,{label:'cancel'});update(w,1);assert.equal(readOneWayPass(a),0);
  startMove(a,glideAction());executeNodeAction(w,owner,{kind:'dropThroughOneWay',queued:true,target:{kind:'name',value:'Actor'}});
  executeNodeAction(w,owner,{kind:'destroy'});update(w,1);assert.equal(readOneWayPass(a),0);
});
test('drop destroy takes state and later actions cannot revive a retired target',()=>{
  const {a,w}=dropScene();dropThroughOneWay(w,a.id);assert.equal(readOneWayPass(a),30);
  executeNodeAction(w,a,{kind:'destroy'});assert.equal(readOneWayPass(a),0);
  assert.equal(executeNodeAction(w,a,{kind:'dropThroughOneWay'}),0);
  assert.equal(startMove(a,{kind:'dropThroughOneWay'}),false);
});
test('drop fresh play reset clears countdown without serializing it',()=>{
  const {a,w}=dropScene();dropThroughOneWay(w,a.id);resetOverlaps(w);assert.equal(readOneWayPass(a),0);
});
test('drop codec before during and after has no runtime state and no migration',()=>{
  const state=createEditorState(),a=state.addNode('rect');assert.equal(state.addRule(a,dropRule()),true);
  const saved=serializeScene(state.root);dropThroughOneWay(state.root,a.id);
  assert.equal(readOneWayPass(a),30);assert.deepEqual(serializeScene(state.root),saved);
  const restored=deserializeScene(saved,name=>new Node(name));assert.equal(readOneWayPass(restored.children[0]),0);
  assert.deepEqual(serializeScene(restored),saved);step(state.root,0.1);
  assert.equal(readOneWayPass(a),0);assert.deepEqual(serializeScene(state.root),saved);
});
test('drop action validates malformed targets queue metadata and preset roundtrip',()=>{
  const state=createEditorState(),a=state.addNode('rect');
  for(const then of [{kind:'dropThroughOneWay',target:{kind:'id',value:'x'}},{kind:'dropThroughOneWay',queued:'yes'},
    {kind:'dropThroughOneWay',queued:true,loop:true},{kind:'dropThroughOneWay',label:'x'}]) {
    assert.equal(copyMoveAction(then),null);assert.equal(state.addRule(a,dropRule(then)),false);
  }
  state.putSequencePreset({id:'drop-preset',name:'Drop',actions:[{kind:'dropThroughOneWay',target:{kind:'name',value:a.name}}]});
  assert.equal(state.addRule(a,dropRule({kind:'runPreset',presetId:'drop-preset'})),true);
  const copy=deserializeScene(serializeScene(state.root),name=>new Node(name));tapDrop(copy,true);
  assert.equal(readOneWayPass(copy.children[0]),30);
});
test('drop deterministic replay including countdown and collision edges',()=>{
  const replay=()=>{const {a,w}=dropScene();a.rules=[dropRule()];setGravity(w,{x:0,y:0,z:-60});
    const trace=[];for(let i=0;i<180;i++){if(i===1||i===8)tapDrop(w,i===1);
      const pairs=step(w,1/60);trace.push([(-a.transform.position.z),(-a.behaviors.drift.vz),readOneWayPass(a),pairs.collisionEdges.begins.length]);}return trace;};
  assert.deepEqual(replay(),replay());
});
test('mounted drop picker key targets and queue checkbox equal code API',()=>{
  const state=createEditorState(),node=state.addNode('rect'),doc=new Element('document');
  doc.createElement=tag=>new Element(tag);for(const id of ['viewport','tree','inspector','palette','tool-status','help']){const e=new Element('div');e.id=id;doc.append(e);}
  const toolbar=new Element('div');doc.append(toolbar);const query=doc.querySelector.bind(doc);
  doc.querySelector=s=>s==='.toolbar'?toolbar:query(s);state.selectNode(node);createEditorUI(doc,state,{});
  const button=text=>doc.all().find(e=>e.tag==='button'&&e.textContent===text);
  const field=label=>doc.all().find(e=>e.tag==='label'&&e.children[0]===label)?.children.find(e=>e.tag==='input'||e.tag==='select');
  button('Add rule').onclick();let input=field('Then');assert.ok(input.options.some(o=>o.value==='dropThroughOneWay'));
  input.value='dropThroughOneWay';input.onchange();assert.equal(node.rules[0].then.kind,'dropThroughOneWay');
  input=field('Target (blank means this node)');input.value='Actor';input.oninput();
  let wait=doc.all().find(e=>e.tag==='label'&&e.textContent==='Wait for the current move to finish').children[0];
  wait.checked=true;wait.onchange();
  assert.deepEqual(node.rules[0].then,{kind:'dropThroughOneWay',target:{kind:'name',value:'Actor'},queued:true});
  const code=createEditorState(),other=code.addNode('rect');
  assert.equal(code.addRule(other,{...node.rules[0],id:'code'}),true);
  assert.deepEqual(other.rules[0].then,node.rules[0].then);
});

/** A removed collider is full clearance even though its recipient remains live. */
test('drop clears a geometryless recipient on the next collision pass',()=>{
  const {a,w}=dropScene();dropThroughOneWay(w,a.id);delete a.shape;
  step(w,0.1);assert.equal(readOneWayPass(a),0);
});

/**
 * Per-part membership contracts. Drive the production collision pass, rules,
 * codec and mounted inspector, never a parallel implementation. A filtered
 * leading part must not mask the admitted trailing part's sweep or strength.
 * Fixed poses and authored order make all replays deterministic in ordinary CI.
 */
function partLayerScene() {
  const a=canonicalDrift(solid(canonicalBox(),0),30), b=canonicalBox(), w=world(a,b);
  a.name='Actor'; b.name='Compound';
  for(const name of ['Actor','Hidden','Shield']) addCollisionLayer(w,name);
  setCollisionFilter(a,{collisionLayer:'Actor',collidesWithLayers:['Shield']});
  setCollisionFilter(b,{collisionLayer:'Hidden',collidesWithLayers:['Actor']});
  setCollisionParts(b,[part(5),{...part(15),layer:'Shield'}]);
  createVariable(w,'hits',0); a.rules=[collideRule('part-hit')];
  return {a,b,w};
}
test('part override replaces body team and filtered leading part does not block',()=>{
  const {a,b,w}=partLayerScene(); const pairs=collisionStep(w,1,true);
  near(a.transform.position.x,13); near(a.behaviors.drift.vx,0);
  near(b.transform.position.x,0); assert.equal(pairs.collisionEdges.begins.length,1);
  near(pairs.collisionEdges.begins[0].impactSpeed,30); near(getVariable(w,'hits'),1);
});
test('absent override inherits body layer and explicit Default is not inheritance',()=>{
  for(const layer of [undefined,'Default']) {
    const {a,b,w}=partLayerScene();
    if(layer===undefined) delete b.collisionParts[1].layer; else b.collisionParts[1].layer=layer;
    const pairs=collisionStep(w,1,true); near(a.transform.position.x,30);
    assert.equal(pairs.length,0); assert.equal(pairs.collisionEdges.begins.length,0);
    near(getVariable(w,'hits'),0);
  }
});
for(const denied of ['actor','compound','both']) test('part mutual permission rejects '+denied,()=>{
  const {a,b,w}=partLayerScene();
  if(denied!=='compound') a.collidesWithLayers=['Hidden'];
  if(denied!=='actor') b.collidesWithLayers=['Hidden'];
  // The actor-side denial alone admits the inherited leading part. Remove it
  // here to isolate the override's mutual gate in each direction.
  b.collisionParts=[b.collisionParts[1]];
  const pairs=collisionStep(w,1,true); near(a.transform.position.x,30);
  assert.equal(pairs.length,0); assert.equal(pairs.collisionEdges.begins.length,0);
  near(getVariable(w,'hits'),0);
});
test('mutual part to part admission uses both overrides not either body layer',()=>{
  const {a,b,w}=partLayerScene(); a.collisionLayer='Hidden';
  setCollisionParts(a,[{...part(),layer:'Actor'}]);
  collisionStep(w,1,true); near(a.transform.position.x,13); near(getVariable(w,'hits'),1);
});
test('unknown body membership does not poison an explicit known part override',()=>{
  const {a,b,w}=partLayerScene(); b.collisionLayer='Lost';
  collisionStep(w,1,true); near(a.transform.position.x,13);
  assert.ok(collisionLayerWarnings(w).some(s=>s.includes('Lost')));
});
for(const threshold of [29,30,31]) test('part event impact gate '+threshold,()=>{
  const {a,w}=partLayerScene(); a.rules[0].when.minImpactSpeed=threshold;
  collisionStep(w,1,true); near(getVariable(w,'hits'),threshold<=30?1:0);
  a.rules[0].when.minImpactSpeed=0; collisionStep(w,1);
  near(getVariable(w,'hits'),threshold<=30?1:0);
});
for(const admitted of [false,true]) test('overridden sensor realized crossing '+admitted,()=>{
  const {a,b,w}=partLayerScene(); b.collisionParts.forEach(p=>p.sensor=true);
  if(!admitted) b.collidesWithLayers=['Hidden'];
  const pairs=collisionStep(w,1,true); near(a.transform.position.x,30);
  assert.equal(pairs.collisionEdges.begins.length,admitted?1:0);
  near(getVariable(w,'hits'),admitted?1:0); assert.equal(pairs.length,0);
});
test('filtered sibling overlap cannot donate contact or a sensor edge',()=>{
  const {a,b,w}=partLayerScene(); a.transform.position.x=5; a.behaviors.drift.vx=0;
  b.collisionParts[0].sensor=true;
  const pairs=collisionStep(w,1,true);
  assert.equal(pairs.length,0); assert.equal(pairs.collisionEdges.begins.length,0);
  assert.equal(isTouching(w,a,{name:b.name}),false); near(getVariable(w,'hits'),0);
});
test('filtered initial penetration does not suppress a later admitted sweep',()=>{
  const {a,b,w}=partLayerScene(); a.transform.position.x=5;
  collisionStep(w,1,true); near(a.transform.position.x,13); near(getVariable(w,'hits'),1);
});
for(const admitted of [false,true]) test('one-way top uses effective part layer '+admitted,()=>{
  const {a,b,w}=partLayerScene(); a.behaviors.drift={kind:'drift',vx:0,vy:0,vz:-30};
  setCollisionParts(b,[{...part(0,5,20,2),oneWay:true},
    {...part(0,15,20,2),oneWay:true,layer:admitted?'Shield':'Hidden'}]);
  collisionStep(w,1,true); near((-a.transform.position.z),admitted?13:30);
  near((-a.behaviors.drift.vz),admitted?0:30); near(getVariable(w,'hits'),admitted?1:0);
});
test('admitted one-way underside passes but still detects its part team',()=>{
  const {a,b,w}=partLayerScene(); a.transform.position.z=-(30);
  a.behaviors.drift={kind:'drift',vx:0,vy:0,vz:30};
  setCollisionParts(b,[{...part(0,15,20,2),oneWay:true,layer:'Shield'}]);
  collisionStep(w,1,true); near((-a.transform.position.z),0); near(getVariable(w,'hits'),1);
});
test('unknown part layer fails closed with a precise warning and survives codec',()=>{
  const {a,b,w}=partLayerScene(); b.collisionParts[1].layer='Missing';
  const saved=serializeScene(w), copy=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(serializeScene(copy),saved);
  assert.ok(collisionLayerWarnings(copy).some(s=>s.includes('part 2')&&s.includes('Missing')));
  const pairs=collisionStep(copy,1,true); near(copy.children[0].transform.position.x,30);
  assert.equal(pairs.collisionEdges.begins.length,0); near(getVariable(copy,'hits'),0);
});
test('rename rewrites explicit part references including captured spawn templates',()=>{
  const {a,b,w}=partLayerScene();
  a.rules.push({id:'spawn-parts',when:{kind:'worldStart'},then:spawnAction(snapshotNode(b))});
  assert.equal(renameCollisionLayer(w,'Shield','Armor'),true);
  assert.equal(b.collisionParts[1].layer,'Armor'); assert.equal('layer' in b.collisionParts[0],false);
  assert.equal(a.rules[1].then.template.collisionParts[1].layer,'Armor');
  assert.deepEqual(a.collidesWithLayers,['Armor']);
});
test('remove preserves explicit part names failed closed while body references retarget',()=>{
  const {a,b,w}=partLayerScene();
  a.rules.push({id:'spawn-parts',when:{kind:'worldStart'},then:spawnAction(snapshotNode(b))});
  assert.equal(removeCollisionLayer(w,'Shield'),true);
  assert.equal(b.collisionParts[1].layer,'Shield'); assert.deepEqual(a.collidesWithLayers,['Default']);
  assert.equal(a.rules[1].then.template.collisionParts[1].layer,'Shield');
  assert.ok(collisionLayerWarnings(w).some(s=>s.includes('part 2')&&s.includes('Shield')));
  a.rules=[collideRule('hit')]; collisionStep(w,1,true); near(a.transform.position.x,30);
  assert.equal(addCollisionLayer(w,'Shield'),true);
  assert.equal(collisionLayerWarnings(w).length,0);
});
test('base primitive keeps body membership when there are no parts',()=>{
  const {a,b,w}=partLayerScene(); delete b.collisionParts;
  b.transform.position.x=15;
  collisionStep(w,1,true); near(a.transform.position.x,30);
  const fresh=partLayerScene(); delete fresh.b.collisionParts;
  fresh.b.transform.position.x=15; fresh.b.collisionLayer='Shield';
  collisionStep(fresh.w,1,true); near(fresh.a.transform.position.x,13);
});
test('part layers validate atomically detach and preserve omission in snapshots',()=>{
  const n=canonicalBox(); const input=[{...part(),layer:'Shield'},part()];
  assert.equal(setCollisionParts(n,input),true); input[0].layer='Other';
  assert.equal(n.collisionParts[0].layer,'Shield'); assert.equal('layer' in n.collisionParts[1],false);
  const before=JSON.stringify(n.collisionParts);
  for(const layer of ['',null,3,' Shield','Shield ']) {
    assert.equal(setCollisionParts(n,[{...part(),layer}]),false);
    assert.equal(JSON.stringify(n.collisionParts),before);
  }
});
test('part layer codec replay is deterministic and absent overrides remain byte identical',()=>{
  const replay=explicit=>{
    const {b,w}=partLayerScene();
    if(explicit) b.collisionParts[0].layer='Hidden';
    const copy=deserializeScene(serializeScene(w),name=>new Node(name));
    for(let i=0;i<20;i++) collisionStep(copy,0.1,i===0);
    return JSON.stringify([copy.children[0].transform,copy.children[0].behaviors,getVariable(copy,'hits')]);
  };
  assert.equal(replay(false),replay(false)); assert.equal(replay(false),replay(true));
});
test('mounted part layer selector inherits overrides warns and matches code API',()=>{
  const state=createEditorState(),node=state.addNode('rect'),doc=new Element('document');
  doc.createElement=tag=>new Element(tag); const host=new Element('main'); doc.append(host);
  for(const id of ['viewport','tree','inspector','palette','tool-status','help']){const e=new Element('div');e.id=id;host.append(e);}
  const toolbar=new Element('div');host.append(toolbar);const query=doc.querySelector.bind(doc);
  doc.querySelector=s=>s==='.toolbar'?toolbar:query(s);state.selectNode(node);createEditorUI(doc,state,{});
  const button=text=>doc.all().find(e=>e.tag==='button'&&e.textContent===text);
  const field=()=>doc.all().find(e=>e['aria-label']==='Part 1 layer');
  let input=doc.all().find(e=>e['aria-label']==='New collision layer');input.value='Shield';button('Add collision layer').onclick();
  button('Add collision part').onclick(); assert.equal(field().value,'');
  assert.equal('layer' in node.collisionParts[0],false);
  field().value='Shield';field().onchange();
  const code=canonicalBox();setCollisionParts(code,[{...part(0,0,100,64),layer:'Shield'}]);
  assert.deepEqual(node.collisionParts,code.collisionParts);
  button('Remove layer Shield').onclick();
  assert.ok(doc.all().some(e=>e.role==='status'&&e.textContent.includes('part 1')&&e.textContent.includes('Shield')));
  assert.equal(field().value,'Shield'); field().value='';field().onchange();
  assert.equal('layer' in node.collisionParts[0],false);
  assert.equal(collisionLayerWarnings(state.root).length,0);
});

/** An admitted remote sibling must never donate a filtered contact's exit. */
for(const edit of ['part membership','body permission']) test('part history hides exits after '+edit+' changes',()=>{
  const {a,b,w}=partLayerScene();
  b.collisionParts[0]={...part(5,100),layer:'Hidden'};
  a.collidesWithLayers=['Hidden','Shield'];
  collisionStep(w,1,true);near(a.transform.position.x,13);
  if(edit==='part membership') b.collisionParts[1].layer='Default';
  else a.collidesWithLayers=['Hidden'];
  const pairs=collisionStep(w,0.1);
  assert.equal(pairs.length,0);assert.equal(pairs.edges.ends.length,0);
  assert.equal(pairs.collisionEdges.ends.length,0);
});
test('admitted part history still reports a real geometric exit',()=>{
  const {a,w}=partLayerScene();collisionStep(w,1,true);
  a.behaviors.drift.vx=-30;const pairs=collisionStep(w,0.1);
  assert.equal(pairs.edges.ends.length,1);assert.equal(pairs.collisionEdges.ends.length,1);
});

/**
 * Optional part mass contracts exercise the production contact solver and UI.
 * Hand-derived shares use a unit penetration against a unit-mass partner.
 * Velocity reflection has never shared momentum: preserve each body's own
 * bounce and exponential friction while weighting position correction only.
 */
import { addJoint } from '../src/joints.js';
function massScene(mass, y=0, sweep=false) {
  const a=canonicalDrift(solid(canonicalBox(),0.5,0.7,4),sweep?10:4,2);
  const b=solid(canonicalBox(sweep?5:1,y,2,10),0,0,1);
  setCollisionParts(a,[{...part(),...(mass!==undefined&&{mass})},part(0,20)]);
  return {a,b,w:world(a,b)};
}
for(const mass of [0,-1,NaN,Infinity,-Infinity,null,'2',true]) test('part mass rejects invalid '+String(mass),()=>{
  const n=canonicalBox();setCollisionParts(n,[part()]);const before=snapshotNode(n);
  assert.equal(setCollisionParts(n,[{...part(),mass}]),false);
  assert.throws(()=>copyCollisionParts([{...part(),mass}]));
  assert.deepEqual(snapshotNode(n),before);
});
test('heavy and light contact sides of one mixed compound weight only the chosen part',()=>{
  const trial=y=>{const {a,b,w}=massScene(9,y);a.collisionParts[1].mass=1;
    collectTouches(w,0.25);return {a,b};};
  const heavy=trial(0),light=trial(20);
  near(heavy.a.transform.position.x,-0.1);near(light.a.transform.position.x,-0.5);
  near(heavy.b.transform.position.x,1.9);near(light.b.transform.position.x,1.5);
  assert.ok(Math.abs(heavy.a.transform.position.x)<Math.abs(light.a.transform.position.x));
  near(heavy.a.transform.rotation.y,0);near(light.a.transform.rotation.y,0);
});
test('mixed inherited part and base primitive keep whole-node mass exactly',()=>{
  const {a,b,w}=massScene(9,20);collectTouches(w,0.25);
  near(a.transform.position.x,-0.2);near(b.transform.position.x,1.8);
  const base=massScene(undefined);delete base.a.collisionParts;collectTouches(base.w,0.25);
  near(base.a.transform.position.x,-0.2);near(base.b.transform.position.x,1.8);
});
test('absent part mass has exact legacy arithmetic and no authored default',()=>{
  const trial=compound=>{const {a,b,w}=massScene(undefined);if(!compound)delete a.collisionParts;
    collectTouches(w,0.25);return [a.transform,a.behaviors,b.transform];};
  assert.deepEqual(trial(true),trial(false));
  assert.deepEqual(copyCollisionParts([part()]),[part()]);
});
test('swept selected part shares residual travel and preserves bounce and friction',()=>{
  for(const mass of [1,9]) {
    const {a,b,w}=massScene(mass,0,true);a.behaviors.drift.vz=-(0);
    step(w,1);near(a.transform.position.x,10-7/(mass+1));
    near(b.transform.position.x,5+7*mass/(mass+1));near(a.behaviors.drift.vx,-5);
    const discrete=massScene(mass);collectTouches(discrete.w,0.25);
    near(discrete.a.transform.position.x,-1/(mass+1));
    near(discrete.a.behaviors.drift.vx,-2);
    near((-discrete.a.behaviors.drift.vz),2*Math.exp(-0.175));
  }
});
test('both explicit masses and extreme finite masses use stable normalized shares',()=>{
  for(const mass of [Number.MIN_VALUE,Number.MAX_VALUE,9]) {
    const {a,b,w}=massScene(mass);setCollisionParts(b,[{...part(0,0,2,10),mass}]);
    collectTouches(w,0.25);near(a.transform.position.x,-0.5);near(b.transform.position.x,1.5);
  }
});
test('part mass codec snapshots templates and spawned instances detach and roundtrip',()=>{
  const {a,w}=massScene(9);const template=snapshotNode(a),owner=new Node('Owner');w.addChild(owner);
  owner.rules=[{id:'mass-birth',when:{kind:'worldStart'},then:spawnAction(template,{atOwner:true})}];
  const saved=serializeScene(w),copy=deserializeScene(saved,n=>new Node(n));
  assert.deepEqual(serializeScene(copy),saved);assert.equal(copy.children[0].collisionParts[0].mass,9);
  runRules(copy,[],true);const born=copy.children.at(-1);assert.equal(born.collisionParts[0].mass,9);
  born.collisionParts[0].mass=3;assert.equal(copy.children[2].rules[0].then.template.collisionParts[0].mass,9);
  const bad=structuredClone(saved);bad.world.children[0].collisionParts[0].mass=0;
  assert.throws(()=>validateProject(bad));
});
test('gravity accelerates heavy and light parts equally',()=>{
  const trial=mass=>{const a=solid(canonicalBox());setCollisionParts(a,[{...part(),mass}]);
    const w=world(a);setGravity(w,{x:0,y:0,z:-20});for(let i=0;i<10;i++)step(w,0.1);
    return [a.transform,a.behaviors];};assert.deepEqual(trial(1),trial(100));
});
for(const kind of ['RIGID','SPRING']) test('part mass does not flow into '+kind+' joints',()=>{
  const trial=mass=>{const a=solid(canonicalBox(),0,0,4),b=solid(canonicalBox(20));a.id='a';b.id='b';
    setCollisionParts(a,[{...part(),...(mass!==undefined&&{mass})}]);const w=world(a,b);
    addJoint(w,{name:'Link',kind,a:{nodeId:'a',x:0,y:0},b:{nodeId:'b',x:0,y:0},distance:10,stiffness:20,damping:2});
    for(let i=0;i<12;i++)step(w,1/60);return [a.transform,a.behaviors,b.transform,b.behaviors];};
  assert.deepEqual(trial(100),trial(undefined));
});
for(const gate of ['sensor','layer','oneWay']) test('part mass leaves '+gate+' admission unchanged',()=>{
  const trial=mass=>{const {a,b,w}=massScene(mass);if(gate==='sensor')a.collisionParts[0].sensor=true;
    if(gate==='layer')a.collisionParts[0].layer='Unknown';if(gate==='oneWay')b.behaviors.physics.oneWay=true;
    const pairs=collectTouches(w,0.25);return [a.transform,a.behaviors,b.transform,pairs.length];};
  assert.deepEqual(trial(9),trial(undefined));
});
test('part mass leaves incoming impact strength and threshold gates unchanged',()=>{
  for(const mass of [1,100])for(const threshold of [29,30,31]) {
    const {a,b,w}=partLayerScene();b.collisionParts[1].mass=mass;a.rules[0].when.minImpactSpeed=threshold;
    const pairs=collisionStep(w,1,true);near(pairs.collisionEdges.begins[0].impactSpeed,30);
    near(getVariable(w,'hits'),threshold<=30?1:0);
  }
});
test('part mass replay is deterministic through codec and collision',()=>{
  const trial=()=>{const {w}=massScene(9,0,true),saved=serializeScene(w),copy=deserializeScene(saved,n=>new Node(n));
    const out=[];for(let i=0;i<20;i++){step(copy,0.1);out.push(serializeScene(copy));}return out;};
  assert.deepEqual(trial(),trial());
});
test('mounted optional mass input inherits rejects and matches the code API',()=>{
  const state=createEditorState(),node=state.addNode('rect'),doc=new Element('document');
  doc.createElement=tag=>new Element(tag);const host=new Element('main');doc.append(host);
  for(const id of ['viewport','tree','inspector','palette','tool-status','help']) {
    const e=new Element('div');e.id=id;host.append(e);
  }
  const toolbar=new Element('div');host.append(toolbar);const query=doc.querySelector.bind(doc);
  doc.querySelector=s=>s==='.toolbar'?toolbar:query(s);state.selectNode(node);createEditorUI(doc,state,{});
  doc.all().find(e=>e.tag==='button'&&e.textContent==='Add collision part').onclick();
  const input=doc.all().find(e=>e['aria-label']==='Part 1 mass');assert.equal(input.value,'');
  input.value='9';input.oninput();const code=canonicalBox();setCollisionParts(code,[{...part(0,0,100,64),mass:9}]);
  assert.deepEqual(node.collisionParts,code.collisionParts);
  for(const bad of ['0','-1','Infinity','NaN']){input.value=bad;input.oninput();assert.equal(node.collisionParts[0].mass,9);assert.ok(input.validationMessage);}
  input.value='';input.oninput();assert.equal(Object.hasOwn(node.collisionParts[0],'mass'),false);assert.equal(input.validationMessage,'');
});

/** Angular motion must retain collision admission and event contracts. */
test('live off-center strike regression survives rotated swept event metadata',()=>{
  const a=solid(canonicalBox(400,300,100,100),0),b=canonicalDrift(canonicalBox(200,270,20,20),200),w=world(a,b);
  a.behaviors.physics.angularResponse=true;a.behaviors.physics.spin=0;
  let firstSpin,firstAngle;
  for(let i=0;i<240;i++){
    const pairs=step(w,1/60);
    if(firstSpin===undefined && a.behaviors.physics.spin>0)firstSpin=a.behaviors.physics.spin;
    if(firstAngle===undefined && a.transform.rotation.y>0)firstAngle=a.transform.rotation.y;
    for(const p of pairs.collisionEdges.begins)assert.ok(p.impactSpeed===undefined||Number.isFinite(p.impactSpeed));
    assert.ok(Number.isFinite(a.transform.rotation.y));
  }
  assert.ok(firstSpin>0);assert.ok(firstAngle>0);
});
for(const mode of ['body filter','part override','unknown layer'])test('angular contact fails closed without torque '+mode,()=>{
  const {a,b,w}=collisionScene(true);a.behaviors.physics.angularResponse=true;
  addCollisionLayer(w,'Actor');addCollisionLayer(w,'Wall');
  setCollisionFilter(a,{collisionLayer:'Actor',collidesWithLayers:['Wall']});
  setCollisionFilter(b,{collisionLayer:'Wall',collidesWithLayers:['Wall']});
  if(mode==='part override'){b.collidesWithLayers=[];setCollisionParts(a,[{...part(),layer:'Wall'}]);a.collidesWithLayers=['Actor'];}
  if(mode==='unknown layer'){b.collidesWithLayers=[];a.collisionLayer='Lost';}
  const pairs=collisionStep(w,1,true);near(a.transform.position.x,10);near(a.behaviors.physics.spin??0,0);
  assert.equal(pairs.length,0);assert.equal(pairs.collisionEdges.begins.length,0);near(getVariable(w,'hits'),0);
});
for(const threshold of [4,10,21])test('angular strength and consumed gate '+threshold,()=>{
  const {a,w}=collisionScene(true);a.behaviors.physics.angularResponse=true;a.behaviors.drift.vx=20;
  a.rules=[collideRule('hit','collidesWith',{minImpactSpeed:threshold})];
  const pairs=collisionStep(w,1,true);near(pairs.collisionEdges.begins[0].impactSpeed,20);
  near(getVariable(w,'hits'),threshold<=20?1:0);near(a.behaviors.physics.spin??0,0);
  a.rules[0].when.minImpactSpeed=0;collisionStep(w,0.1);near(getVariable(w,'hits'),threshold<=20?1:0);
});
for(const direction of [-1,1])test('spun one-way plane gates composed landing '+direction,()=>{
  const parent=new Node('Parent');parent.transform.rotation.y=0.3;
  const p=solid(oneWayFloor(),0,0,1e20);p.behaviors.physics.angularResponse=true;p.behaviors.physics.spin=Math.PI/2;
  parent.addChild(p);const w=world(parent);step(w,1);p.behaviors.physics.spin=0;
  const angle=0.3+Math.PI/2,up=[Math.sin(angle),-Math.cos(angle)];
  const a=fallingBox(up[0]*5*direction,up[1]*5*direction,-up[0]*10*direction,-up[1]*10*direction);
  a.behaviors.physics.angularResponse=true;a.transform.rotation.y=angle;w.addChild(a);step(w,1);
  near(a.transform.position.x,up[0]*(direction===1?2:5));near((-a.transform.position.z),up[1]*(direction===1?2:5));
  near(a.behaviors.drift.vx,direction===1?0:up[0]*10);near((-a.behaviors.drift.vz),direction===1?0:up[1]*10);
  near(p.transform.rotation.y,Math.PI/2);near(a.behaviors.physics.spin??0,0);
});
test('spinning sensor parts detect only their realized composed location',()=>{
  const p=solid(canonicalBox(),0);p.behaviors.physics={...p.behaviors.physics,angularResponse:true,spin:Math.PI/2,sensor:true};
  setCollisionParts(p,[{x:5,y:0,w:2,h:2}]);const w=world(p);step(w,1);p.behaviors.physics.spin=0;
  const atNew=solid(canonicalBox(0,5),0),atOld=solid(canonicalBox(5,0),0);w.addChild(atNew);w.addChild(atOld);
  const pairs=step(w,0.1);assert.ok(pairs.some(pair=>pair.includes(p)&&pair.includes(atNew)));
  assert.ok(!pairs.some(pair=>pair.includes(p)&&pair.includes(atOld)));
  near((-atNew.transform.position.z),5);near(atNew.behaviors.physics.spin??0,0);near(p.behaviors.physics.spin,0);
});
test('angular templates obey the global birth cap with detached spin records',()=>{
  const template=solid(canonicalBox(),0);template.behaviors.physics={...template.behaviors.physics,angularResponse:true,spin:2};
  const anchor=new Node('Anchor'),w=world(anchor);
  anchor.rules=Array.from({length:SPAWN_CAP+1},(_,i)=>({id:'birth'+i,when:{kind:'worldStart'},then:spawnAction(snapshotNode(template))}));
  runRules(w,[],true,undefined,0.1);assert.equal(w.children.length,SPAWN_CAP+1);
  for(const n of w.children.slice(1)){assert.equal(n.behaviors.physics.spin,2);assert.equal(n.behaviors.physics.angularResponse,true);}
  w.children[1].behaviors.physics.spin=3;assert.equal(w.children[2].behaviors.physics.spin,2);
});

/**
 * Rotational sweep acceptance uses real movement, collision, codecs and panels.
 * Headline: an offset 2 by 2 part orbits at 4*pi rad/s through a 0.2-unit
 * wall in one 0.25-second pass. Both endpoint poses are clear. No clocks,
 * dependencies or alternate solver are involved. Each schedule is repeatable.
 */
import { rotationalSampleCount, ROTATIONAL_SWEEP_CAP, ROTATIONAL_SWEEP_STEP } from '../src/systems/collision.js';
import { angularPivot } from '../src/mass-properties.js';
import { readSleepState } from '../src/sleep.js';
function arcScene(...args) {
  const flag=args.length?args[0]:true;
  const a=canonicalBox(),b=canonicalBox(0,10,4,0.2);
  a.id='spinner';b.id='wall';
  a.behaviors={physics:copyBehavior({kind:'physics',angularResponse:true,spin:4*Math.PI,
    ...(flag!==undefined && {rotationalSweep:flag})})};
  setCollisionParts(a,[part(10,0,2,2)]);
  return {a,b,w:world(a,b)};
}
const arcMotion=a=>[a.transform.position.x,-a.transform.position.z,a.transform.rotation.y,a.behaviors.physics.spin];
for(const dt of [0.25,0.241,0.263]) test('rotational sweep catches endpoint-clear thin wall in one pass '+dt,()=>{
  const {a,w}=arcScene();const pairs=step(w,dt);
  assert.ok(a.transform.rotation.y>1 && a.transform.rotation.y<Math.PI/2);
  assert.ok(a.behaviors.physics.spin<4*Math.PI,'contact changes angular motion');
  assert.ok(Math.abs(a.behaviors.physics.spin-4*Math.PI)<=20);
  assert.equal(pairs.collisionEdges.begins.length,1);
  assert.equal(pairs.length,1,'actual final contact, not merely a synthesized event');
});
for(const flag of [false,undefined]) test('rotational sweep disabled tunnels through arc exactly as before '+flag,()=>{
  const {a,w}=arcScene(flag);step(w,0.25);near(a.transform.rotation.y,Math.PI);
  near(a.behaviors.physics.spin,4*Math.PI);
});
test('rotational sweep false and absent have identical old-project numerical paths',()=>{
  const a=arcScene(false),b=arcScene(undefined);delete b.a.behaviors.physics.rotationalSweep;
  for(const dt of [0.25,0.013,0.027,0.041,0.3]){step(a.w,dt);step(b.w,dt);assert.deepEqual(arcMotion(a.a),arcMotion(b.a));}
  const saved=serializeScene(b.w);assert.equal(JSON.stringify(saved).includes('rotationalSweep'),false);
  assert.deepEqual(serializeScene(deserializeScene(saved,name=>new Node(name))),saved);
});
for(const angle of [0,0.001,0.2,Math.PI,1e12]) test('rotational sample count is deterministic and bounded '+angle,()=>{
  const {a}=arcScene(),ss=shapes(a);
  const n=rotationalSampleCount(angle,ss,[0,0]);
  assert.equal(n,rotationalSampleCount(angle,ss,[0,0]));
  assert.ok(n>=0 && n<=ROTATIONAL_SWEEP_CAP);
  if(angle===0)assert.equal(n,0);
  if(angle===1e12)assert.equal(n,64);
  near(ROTATIONAL_SWEEP_STEP,Math.PI/90);
});
test('smaller collision extent refines angular intervals',()=>{
  const large=[{kind:'rect',x:10,y:0,u:[1,0],v:[0,1]}];
  const small=[{...large[0],u:[0.01,0],v:[0,0.01]}];
  assert.ok(rotationalSampleCount(0.1,small,[0,0])>rotationalSampleCount(0.1,large,[0,0]));
});
test('extreme full turns retain unwrapped travel and bounded samples',()=>{
  const {a,w}=arcScene();a.behaviors.physics.spin=1e12;
  step(w,0.25);assert.ok(arcMotion(a).every(Number.isFinite));
});
test('first angular wall wins even when authored later',()=>{
  function run(reverse){const {a,b,w}=arcScene();const early=canonicalBox(7,7,0.2,4);
    if(reverse){w.children=[a,early,b];}else w.addChild(early);
    step(w,0.25);return arcMotion(a);}
  const a=run(false),b=run(true);assert.deepEqual(a,b);assert.ok(a[2]<1);
});
test('swept angular contact wakes a settled partner',()=>{
  const {a,b,w}=arcScene();b.behaviors={physics:copyBehavior({kind:'physics',sleep:true})};
  a.behaviors.physics.spin=0;
  for(let i=0;i<40;i++)step(w,1/60);
  assert.equal(readSleepState(b).asleep,true);
  a.behaviors.physics.spin=4*Math.PI;const pairs=step(w,0.25);
  assert.equal(readSleepState(b).asleep,false);
  assert.ok(pairs.collisionEdges.begins.some(pair=>pair.includes(a)&&pair.includes(b)));
});
test('sleeping enabled body has no arc to sweep',()=>{
  const {a,w}=arcScene();a.behaviors.physics.spin=0;a.behaviors.physics.sleep=true;
  for(let i=0;i<40;i++)step(w,1/60);
  assert.equal(readSleepState(a).asleep,true);const before=arcMotion(a);step(w,0.25);
  assert.deepEqual(arcMotion(a),before);
});
for(const sensor of ['body','part','partner']) test('rotational sensor crossing reports without clamping '+sensor,()=>{
  const {a,b,w}=arcScene();
  if(sensor==='body')a.behaviors.physics.sensor=true;
  if(sensor==='part')a.collisionParts[0].sensor=true;
  if(sensor==='partner')b.behaviors={physics:copyBehavior({kind:'physics',sensor:true})};
  const pairs=step(w,0.25);near(a.transform.rotation.y,Math.PI);near(a.behaviors.physics.spin,4*Math.PI);
  assert.equal(pairs.collisionEdges.begins.length,1);
});
test('sensor beyond an angular blocking wall is not reached',()=>{
  const {a,b,w}=arcScene();const sensor=canonicalBox(-7,7,0.2,4);
  sensor.behaviors={physics:copyBehavior({kind:'physics',sensor:true})};w.addChild(sensor);
  const pairs=step(w,0.25);
  assert.ok(pairs.collisionEdges.begins.some(p=>p.includes(b)));
  assert.ok(!pairs.collisionEdges.begins.some(p=>p.includes(sensor)));
});
test('COM rotation clamps around the preserved world mass pivot',()=>{
  const {a,b,w}=arcScene();a.behaviors.physics.centerOfMass=true;
  b.transform.position.x=5;b.transform.position.z=-5;
  const before=angularPivot(a,composeWorldTransform(identity,a.transform));
  const pairs=step(w,0.25),after=angularPivot(a,composeWorldTransform(identity,a.transform));
  near(before[0],5);near(after[0],before[0]);near(after[1],before[1]);
  assert.ok(a.transform.rotation.y<Math.PI/2);assert.equal(pairs.collisionEdges.begins.length,1);
});
test('sample composition preserves rotated reflected nonuniform parent path',()=>{
  const {a,b}=arcScene(),parent=new Node('Parent');
  parent.transform.rotation.y=0.3;parent.transform.scale.x=-2;parent.transform.scale.z=0.7;
  parent.addChild(a);parent.addChild(b);const w=world(parent);
  const pairs=step(w,0.25);assert.ok(a.transform.rotation.y<Math.PI/2);
  assert.equal(pairs.collisionEdges.begins.length,1);
});
test('ancestor-driven rotation is swept and collision can truncate its path',()=>{
  const {a,b}=arcScene();a.behaviors.physics.spin=0;
  const parent=new Node('Driver');parent.behaviors={physics:copyBehavior({kind:'physics',angularResponse:true,spin:4*Math.PI})};
  parent.addChild(a);const w=world(parent,b);const pairs=step(w,0.25);
  assert.ok(parent.transform.rotation.y<Math.PI/2);assert.equal(pairs.collisionEdges.begins.length,1);
});
test('rotation glide uses the same arc as spin',()=>{
  const {a,w}=arcScene();a.behaviors.physics.spin=0;
  assert.equal(startMove(a,{kind:'rotateBy',degrees:180,seconds:0.25,easing:'linear'}),true);
  const pairs=step(w,0.25);assert.ok(a.transform.rotation.y<Math.PI/2);assert.equal(pairs.collisionEdges.begins.length,1);
});
test('position servo stays torque-free while authored spin sweeps',()=>{
  const {a,w}=arcScene();a.behaviors.physics.positionServo={enabled:true,target:{x:0,y:0,z:0},speed:120,strength:360};
  step(w,0.25);assert.ok(a.transform.rotation.y<Math.PI/2);
  near(a.transform.position.x,0);near(a.transform.position.y,0);
});
test('hinge motor rotation sweeps after motor forces and joint projection',()=>{
  const {a,w}=arcScene();a.behaviors.physics.spin=0;
  addJoint(w,{kind:'HINGE',name:'Motor',a:{x:0,y:0,z:0},b:{nodeId:a.id,x:0,y:0,z:0},motorEnabled:true,motorSpeed:720,motorStrength:10000});
  const pairs=step(w,0.25);assert.ok(a.transform.rotation.y>1 && a.transform.rotation.y<Math.PI/2);
  assert.equal(pairs.collisionEdges.begins.length,1);
  const stopped=a.transform.rotation.y;
  for(let i=0;i<12;i++){step(w,0.25);near(a.transform.rotation.y,stopped,1e-5);}
});
for(const oneWay of [false,true]) test('one-way face policy is unchanged by angular sampling '+oneWay,()=>{
  const {a,b,w}=arcScene();b.behaviors={physics:copyBehavior({kind:'physics',oneWay})};
  const pairs=step(w,0.25);
  // The offset part starts above the platform and enters its top face.
  assert.ok(a.transform.rotation.y<Math.PI/2);assert.equal(pairs.collisionEdges.begins.length,1);
});
for(const bad of [null,0,1,'true',[],{}]) test('rotationalSweep rejects nonboolean '+JSON.stringify(bad),()=>{
  const state=createEditorState(),node=state.addNode('rect');
  assert.equal(copyBehavior({kind:'physics',rotationalSweep:bad}),null);
  assert.equal(state.attachBehavior(node,{kind:'physics',rotationalSweep:bad}),false);
  assert.equal(node.behaviors?.physics,undefined);
});
for(const flag of [false,true]) test('sweep codec and captured recipe retain plain boolean '+flag,()=>{
  const {a,w}=arcScene(flag),data=serializeScene(w),copy=deserializeScene(data,name=>new Node(name));
  assert.deepEqual(serializeScene(copy),data);
  const template=snapshotNode(a),owner=new Node('Owner'),spawnWorld=world(owner);
  owner.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(template,{atOwner:true,space:'local'})}];
  runRules(spawnWorld,[],true);const born=spawnWorld.children.at(-1);
  assert.equal(born.behaviors.physics.rotationalSweep,flag);
  assert.notEqual(born.behaviors.physics,a.behaviors.physics);
});
for(const schedule of [[0.25,0.01,0.02],[0.241,0.013,0.027]]) test('rotational replay and saved resumption are identical '+schedule,()=>{
  function replay(){const {w}=arcScene();for(const dt of schedule)step(w,dt);return serializeScene(w);}
  assert.deepEqual(replay(),replay());
  const {w}=arcScene();step(w,schedule[0]);const copy=deserializeScene(serializeScene(w),name=>new Node(name));
  for(const dt of schedule.slice(1)){step(w,dt);step(copy,dt);}
  assert.deepEqual(serializeScene(w),serializeScene(copy));
});
test('mounted rotational sweep toggle agrees with shared code authoring',()=>{
  const state=createEditorState(),node=state.addNode('rect'),doc=new Element('document');
  doc.createElement=tag=>new Element(tag);const host=new Element('main');doc.append(host);
  for(const id of ['viewport','tree','inspector','palette','tool-status','help']){const e=new Element('div');e.id=id;host.append(e);}
  const toolbar=new Element('div');host.append(toolbar);const query=doc.querySelector.bind(doc);
  doc.querySelector=s=>s==='.toolbar'?toolbar:query(s);state.selectNode(node);createEditorUI(doc,state,{});
  doc.all().find(e=>e.tag==='button'&&e.textContent==='Attach Physics').onclick();
  const toggle=doc.all().find(e=>e['aria-label']==='Rotational sweep');
  assert.equal(toggle.checked,false);toggle.checked=true;toggle.onchange();
  const expected=createEditorState(),other=expected.addNode('rect');
  expected.attachBehavior(other,{kind:'physics',mass:1,bounce:0,friction:0,gravityScale:1,rotationalSweep:true});
  assert.deepEqual(node.behaviors,other.behaviors);
});

test('rotational catches dispatch normal collision rules at the contact pose',()=>{
  const {a,w}=arcScene();a.rules=[{id:'catch',when:{kind:'collidesWith'},then:{kind:'changeColor',color:'#12ab34'}}];
  const pairs=step(w,0.25);runRules(w,pairs,true,undefined,0.25);
  assert.equal(a.shape.color,'#12ab34');assert.ok(a.transform.rotation.y<Math.PI/2);
});
test('rotation-only opt-in does not replace existing straight-line sweep',()=>{
  const {a,b,w}=arcScene();a.behaviors.physics.spin=0;setCollisionParts(a,[part()]);
  a.behaviors.drift={kind:'drift',vx:100,vy:0};b.transform.position.x=5;b.transform.position.z=0;b.shape={kind:'rect',w:0.2,h:100,color:'#ffffff'};
  step(w,0.25);near(a.transform.position.x,3.9);near(a.behaviors.drift.vx,0);
});
test('collision filters still suppress every rotational pose',()=>{
  const {a,b,w}=arcScene();addCollisionLayer(w,'Spinner');addCollisionLayer(w,'Wall');
  setCollisionFilter(a,{collisionLayer:'Spinner',collidesWithLayers:['Spinner']});
  setCollisionFilter(b,{collisionLayer:'Wall',collidesWithLayers:['Wall']});
  const pairs=step(w,0.25);near(a.transform.rotation.y,Math.PI);assert.equal(pairs.collisionEdges.begins.length,0);
});
