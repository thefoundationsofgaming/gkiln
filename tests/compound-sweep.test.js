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
function box(x=0,y=0,w=2,h=2) {
  const n = new Node('Box'); n.shape={kind:'rect',w,h,color:'#ffffff'};
  Object.assign(n.transform.position,{x,y}); return n;
}
function solid(n,bounce=1,friction=0,mass=1) {
  n.behaviors={physics:{kind:'physics',mass,bounce,friction}}; return n;
}
function drift(n,vx,vy=0) { n.behaviors ??= {}; n.behaviors.drift={kind:'drift',vx,vy}; return n; }
function world(...nodes) { const n=new Node('World'); nodes.forEach(x=>n.addChild(x)); return n; }
function step(w,dt=1) { update(w,dt); return collectTouches(w,dt); }
const shapes = n => collisionShapes(n,composeWorldTransform(identity,n.transform));

test('parts validate atomically and detach every record',()=>{
  const n=box(), input=[part(3,4)]; assert.equal(setCollisionParts(n,input),true);
  input[0].x=900; near(n.collisionParts[0].x,3);
  for(const bad of [null,{},[part(0,0,0)], [part(NaN)], [part(0,Infinity)]]) {
    assert.equal(setCollisionParts(n,bad),false); near(n.collisionParts[0].x,3);
    assert.throws(()=>copyCollisionParts(bad));
  }
  assert.equal(setCollisionParts(n,[]),true); assert.equal('collisionParts' in n,false);
});
for (const angle of [0,0.3,Math.PI/2]) test('single origin part is identical to legacy rectangle '+angle,()=>{
  function sample(compound) {
    const a=drift(solid(box(),0.7,0.4),4,2), b=box(1,0,2,10);
    a.transform.rotation.z=b.transform.rotation.z=angle;
    a.transform.scale.x=1.3;
    if(compound) setCollisionParts(a,[part()]);
    collectTouches(world(a,b),0.25);
    return [a.transform.position,a.behaviors];
  }
  assert.deepEqual(sample(true),sample(false));
});
test('absent and empty lists retain the exact primitive geometry',()=>{
  const n=box(); const a=shapes(n); n.collisionParts=[];
  assert.deepEqual(shapes(n),a); delete n.collisionParts;
  n.shape={kind:'circle',r:3,color:'#ffffff'};
  const circle=shapes(n); n.collisionParts=[]; assert.deepEqual(shapes(n),circle);
});
test('part offset includes rotated scaled and reflected ancestors',()=>{
  const n=box(); setCollisionParts(n,[part(3,4,6,8)]);
  const m=[0,2,3,0,10,20], s=collisionShapes(n,m)[0];
  near(s.x,22); near(s.y,26); assert.deepEqual(s.u,[0,6]); assert.deepEqual(s.v,[12,0]);
});
test('compound pair chooses smallest penetration and separates only once',()=>{
  const a=solid(box()), b=box();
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
  const a=drift(solid(box(),0.5,0.7),4,2), b=box(5.5,0,2,100);
  setCollisionParts(a,[part(),part(4,0)]);
  collectTouches(world(a,b),0.5);
  near(a.transform.position.x,-0.5); near(b.transform.position.x,5.5);
  near(a.behaviors.drift.vx,-2); near(a.behaviors.drift.vy,2*Math.exp(-0.35));
});
test('compound mass is whole node and duplicate parts do not multiply pushes',()=>{
  const a=solid(box(),0,0,3),b=solid(box(1,0),0,0,1);
  setCollisionParts(a,[part(),part()]); setCollisionParts(b,[part()]);
  collectTouches(world(a,b),1); near(a.transform.position.x,-0.25); near(b.transform.position.x,1.75);
});
test('nonphysics compound is an immovable wall and detection has one node pair',()=>{
  const a=solid(box(4.5,0)),b=box(); setCollisionParts(b,[part(),part(4,0)]);
  const hits=collectTouches(world(a,b),1); near(a.transform.position.x,6); near(b.transform.position.x,0);
  assert.equal(hits.length,1);
});
for(const axis of ['x','y']) test('fast rectangle thin wall first impact '+axis,()=>{
  const a=drift(solid(box()),axis==='x'?100:0,axis==='y'?100:0);
  const wall=axis==='x'?box(5,0,2,100):box(0,5,100,2);
  const hits=step(world(a,wall)); near(a.transform.position[axis],3);
  near(a.behaviors.drift[axis==='x'?'vx':'vy'],-100); assert.equal(hits.length,1);
});
test('sweep ignores near misses and slow no-hit bodies stay bit-identical',()=>{
  const a=drift(solid(box(0,20)),1,2), w=world(a,box(5,0));
  step(w,0.1); near(a.transform.position.x,0.1); near(a.transform.position.y,20.2);
  assert.deepEqual(a.behaviors.drift,{kind:'drift',vx:1,vy:2});
  assert.equal(sweepTranslation(shapes(box())[0],shapes(box(5,20))[0],[100,0]),null);
});
test('relative sweep catches two fast moving bodies and preserves inverse mass split',()=>{
  const a=drift(solid(box(-10),1,0,3),100), b=drift(solid(box(10)), -100);
  step(world(a,b),0.2);
  near(a.transform.position.x,4.5); near(b.transform.position.x,6.5);
  near(a.behaviors.drift.vx,-100); near(b.behaviors.drift.vx,100);
});
test('first wall wins independent of wall tree order',()=>{
  for(const reverse of [false,true]) {
    const a=drift(solid(box()),100), walls=[box(5,0,2,100),box(20,0,2,100)];
    step(world(a,...(reverse?walls.reverse():walls))); near(a.transform.position.x,3);
  }
});
test('incoming edge remains solid while outgoing edge can leave',()=>{
  const a=drift(solid(box(3)),100), wall=box(5,0,2,100), w=world(a,wall);
  step(w); near(a.transform.position.x,3); near(a.behaviors.drift.vx,-100);
  step(w,0.01); near(a.transform.position.x,2);
});
test('penetrating frame start retains legacy shortest separation',()=>{
  const a=solid(box()),b=box(1); step(world(a,b),0.1); near(a.transform.position.x,-1);
});
test('relative sweep includes parent drift plus queued child movement',()=>{
  const parent=drift(new Node('Parent'),30),a=drift(solid(box()),4),wall=box(5,0,2,100);
  parent.addChild(a); const w=world(parent,wall);
  startMove(a,{kind:'moveBy',dx:40,dy:0,seconds:1,queued:true});
  startMove(a,{kind:'moveBy',dx:40,dy:0,seconds:1,queued:true});
  step(w,1);
  near(parent.transform.position.x+a.transform.position.x,3); near(a.behaviors.drift.vx,-4);
  // Position ownership remains unchanged: active glides suppress own Drift.
});
test('rect sweep under rotated parent uses composed translation',()=>{
  const parent=new Node('Parent'); parent.transform.rotation.z=Math.PI/2;
  const a=drift(solid(box()),0,-100);parent.addChild(a);
  const w=world(parent,box(5,0,2,100)); step(w);
  near(a.transform.position.y,-3); near(a.behaviors.drift.vy,100);
});
test('true circles use first quadratic impact',()=>{
  const a=drift(solid(box()),100),b=box(5);
  a.shape=b.shape={kind:'circle',r:1,color:'#ffffff'};
  step(world(a,b));near(a.transform.position.x,3);near(a.behaviors.drift.vx,-100);
});
test('ellipse and box use support-distance sweep rather than bounds',()=>{
  const a=drift(solid(box()),100),b=box(5,0,2,100);
  a.shape={kind:'circle',r:1,color:'#ffffff'};a.transform.scale.x=2;
  step(world(a,b));near(a.transform.position.x,2,1e-6);near(a.behaviors.drift.vx,-100,1e-6);
});
test('sweeping a compound stops at its protruding part',()=>{
  const a=drift(solid(box()),100);setCollisionParts(a,[part(),part(4)]);
  step(world(a,box(10,0,2,100)));near(a.transform.position.x,4);near(a.behaviors.drift.vx,-100);
});
test('repeated identical inputs replay identical complete snapshots',()=>{
  function sample() {
    const a=drift(solid(box()),100,1);setCollisionParts(a,[part(),part(0,4)]);
    const w=world(a,box(5,0,2,100)); for(let i=0;i<10;i++) step(w,0.1);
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
  const source=solid(box()),owner=new Node('Owner'),w=world(owner,box(5,0,2,100));
  setCollisionParts(source,[part()]);setQueueDepthLimit(source,0);
  owner.rules=[{id:'birth',when:{kind:'worldStart'},then:spawnAction(snapshotNode(source),
    {atOwner:true,space:'local',initialVelocity:{x:100,y:0}})}];
  runRules(w,[],true);const born=w.children.at(-1);step(w);near(born.transform.position.x,3);
  assert.notEqual(born.collisionParts,source.collisionParts);
  startMove(born,{kind:'moveBy',dx:1,dy:0,seconds:1});
  assert.equal(enqueueMove(born,{kind:'moveBy',dx:1,dy:0,seconds:1,queued:true}).accepted,false);
  executeNodeAction(w,born,{kind:'destroy'});assert.equal(startMove(born,{kind:'moveBy',dx:1,dy:0,seconds:1}),false);
});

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
  const a=drift(physics?solid(box(),0):box(),10), b=box(5,0,2,100), w=world(a,b);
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
  assert.equal(startMove(b,{kind:'moveBy',dx:1,dy:0,seconds:1}),false);
});
test('collision event queue is not generated for a rules-pass birth',()=>{
  const {a,w}=collisionScene();a.behaviors.drift.vx=0;
  const source=box();source.rules=[collideRule('born')];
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
  const w=world(solid(box()));step(w);assert.equal(w.children[0].behaviors.drift,undefined);
});
test('gravity accelerates only physics bodies before movement and scale zero floats',()=>{
  const a=solid(box()),b=box(),c=solid(box());c.behaviors.physics.gravityScale=0;
  const w=world(a,b,c);setGravity(w,{x:2,y:10});update(w,0.5);
  near(a.behaviors.drift.vx,1);near(a.behaviors.drift.vy,5);
  near(a.transform.position.x,0.5);near(a.transform.position.y,2.5);
  assert.equal(b.behaviors,undefined);assert.equal(c.behaviors.drift,undefined);
  update(w,0.5);near(a.behaviors.drift.vy,10);near(a.transform.position.y,7.5);
});
test('gravity scale changes acceleration without changing mass',()=>{
  const a=solid(box());a.behaviors.physics.gravityScale=3;
  const w=world(a);setGravity(w,{x:0,y:4});update(w,0.5);
  near(a.behaviors.drift.vy,6);near(a.behaviors.physics.mass,1);
});
test('gravity flows through swept bounce and tangent friction unchanged',()=>{
  const a=drift(solid(box(),0.5,0.7),4,0),b=box(0,5,100,2),w=world(a,b);
  setGravity(w,{x:0,y:100});const pairs=step(w,1);
  near(a.transform.position.y,3);near(a.behaviors.drift.vy,-50);
  near(a.behaviors.drift.vx,4*Math.exp(-0.7));assert.equal(pairs.collisionEdges.begins.length,1);
});
test('world gravity inverts the full parent transform before changing Drift',()=>{
  const parent=new Node('Parent'),a=solid(box());parent.transform.rotation.z=Math.PI/2;
  parent.transform.scale.x=2;parent.addChild(a);const w=world(parent);
  setGravity(w,{x:0,y:10});update(w,1);near(a.behaviors.drift.vx,5);near(a.behaviors.drift.vy,0);
});
test('invalid gravity and scales reject atomically and singular parents stay finite',()=>{
  const w=world(solid(box()));setGravity(w,{x:1,y:2});
  assert.throws(()=>setGravity(w,{x:NaN,y:0}));assert.deepEqual(w.gravity,{x:1,y:2});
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
  function sample(){const {w}=collisionScene(true);setGravity(w,{x:5,y:0});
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
  const {a,b,w}=collisionScene();const c=box(5,0,2,100);c.tags=['wall'];w.addChild(c);
  a.rules=[{id:'retire-all',when:{kind:'collidesWith',filter:'tag',tag:'wall'},then:{kind:'sequence',actions:[
    {kind:'changeVariable',variable:'hits',value:1},
    {kind:'destroy',target:{kind:'tag',value:'wall'}}]}}];
  collisionStep(w,0.3,true);near(getVariable(w,'hits'),1);
  assert.equal(w.children.includes(b),false);assert.equal(w.children.includes(c),false);
});

test('collision actions obey existing running-excluded queue admission limits',()=>{
  const {a,w}=collisionScene();setQueueDepthLimit(a,0);
  a.rules=[{id:'queue',when:{kind:'collidesWith',filter:'any'},then:{kind:'sequence',actions:[
    {kind:'moveBy',dx:1,dy:0,seconds:1,easing:'linear'},
    {kind:'moveBy',dx:100,dy:0,seconds:1,easing:'linear',queued:true}]}}];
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
  const a=drift(solid(box(),1,1),10,2), b=box(5,0,2,100), w=world(a,b);
  if(mode==='body'||mode==='two sensors') sensorBody(a);
  if(mode==='part') setCollisionParts(a,[{...part(),sensor:true}]);
  if(mode==='two sensors') sensorBody(solid(b));
  if(mode==='nonphysics part') setCollisionParts(b,[{...part(0,0,2,100),sensor:true}]);
  const pairs=step(w,1);near(a.transform.position.x,10);near(a.transform.position.y,2);
  near(a.behaviors.drift.vx,10);near(a.behaviors.drift.vy,2);near(b.transform.position.x,5);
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
  const a=drift(solid(box(),0.5,0),4),b=box(1,0,2,100);
  setCollisionParts(a,[{...part(-0.5),sensor:true},part()]);
  const pairs=collectTouches(world(a,b),1);
  near(a.transform.position.x,-1);near(a.behaviors.drift.vx,-2);assert.equal(pairs.length,1);
});
test('overlapping sensor part never suppresses a later solid sweep',()=>{
  const a=drift(solid(box(),0),10),b=box(5,0,2,100);
  setCollisionParts(a,[{...part(5),sensor:true},part()]);
  step(world(a,b),1);near(a.transform.position.x,3);near(a.behaviors.drift.vx,0);
});
test('mixed compound sensor extension overlaps floor while solid foot lands',()=>{
  const a=drift(solid(box(),0),0,10),b=box(0,5,100,2);
  setCollisionParts(a,[{...part(0,4),sensor:true},part()]);
  const w=world(a,b);step(w,1);near(a.transform.position.y,3);near(a.behaviors.drift.vy,0);
  assert.equal(isTouching(w,a),true);
});
for(const behind of [false,true]) test('sensor sweep respects realized blocking path '+behind,()=>{
  const a=drift(solid(box(),0),100),wall=box(10,0,2,100),s=box(behind?20:5,0,2,100);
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
  const a=solid(box()),b=sensorBody(solid(box(0,5,100,2))),w=world(a,b);
  a.rules=[{id:'color',when:{kind:'collidesWith'},then:{kind:'changeColor',color:'#00ff00'}}];
  b.behaviors.physics.gravityScale=0; // A stationary trigger floor still owns physics data.
  setGravity(w,{x:0,y:10});collisionStep(w,0.6,true);
  near(a.transform.position.y,3.6);near(a.behaviors.drift.vy,6);
  assert.equal(a.shape.color,'#00ff00');assert.equal(isTouching(w,a),true);
  collisionStep(w,0.6);near(a.transform.position.y,10.8);near(a.behaviors.drift.vy,12);
});
test('false and absent sensor flags retain exact legacy numerical response',()=>{
  function sample(flag){const a=drift(solid(box(),0.5,0.7),10,2),b=box(5,0,2,100);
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
  const {a,b,w}=collisionScene(true);sensorBody(a);const c=box(5,0,2,100);c.tags=['wall'];w.addChild(c);
  setQueueDepthLimit(a,0);
  a.rules=[{id:'bounded',when:{kind:'collidesWith',filter:'tag',tag:'wall'},then:{kind:'sequence',actions:[
    {kind:'changeVariable',variable:'hits',value:1},
    {kind:'moveBy',dx:1,dy:0,seconds:1,easing:'linear'},
    {kind:'moveBy',dx:100,dy:0,seconds:1,easing:'linear',queued:true},
    {kind:'destroy',target:{kind:'tag',value:'wall'}}]}}];
  collisionStep(w,0.4,true);near(getVariable(w,'hits'),1);
  assert.equal(w.children.includes(b),false);assert.equal(w.children.includes(c),false);
  a.behaviors.drift.vx=0;update(w,1);near(a.transform.position.x,5);
  update(w,1);near(a.transform.position.x,5);
});
test('sensor replay is deterministic across mixed contacts gravity and event rules',()=>{
  function replay(){const {a,b,w}=collisionScene(true);setCollisionParts(b,[{...part(0,0,2,100),sensor:true}]);
    setGravity(w,{x:0,y:2});for(let i=0;i<60;i++)collisionStep(w,1/60,i===0);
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
  const {a,b,w}=collisionScene(true);drift(a,20,30);drift(b,5,30);
  const pairs=collisionStep(w,0.3,true);near(pairs.collisionEdges.begins[0].impactSpeed,15);
  assert.equal(Object.keys(pairs.collisionEdges.begins[0]).length,2);
});
test('separation carries no strength and a rejected weak begin is consumed',()=>{
  const {a,w}=collisionScene(true);a.rules=[collideRule('weak','collidesWith',{minImpactSpeed:100})];
  collisionStep(w,1,true);near(getVariable(w,'hits'),0);
  a.rules[0].when.minImpactSpeed=0;collisionStep(w,1);near(getVariable(w,'hits'),0);
  a.behaviors.drift.vx=-10;const pairs=collisionStep(w,0.1);
  assert.equal(pairs.collisionEdges.ends.length,1);assert.equal
/**
 * Rotational sweep acceptance uses real movement, collision, codecs and panels.
 * Headline: an offset 2 by 2 part orbits at 4*pi rad/s through a 0.2-unit
 * wall in one 0.25-second pass. Both endpoint poses are clear. No clocks,
 * dependencies or alternate solver are involved. Each schedule is repeatable.
 */
import { rotationalSampleCount, ROTATIONAL_SWEEP_CAP, ROTATIONAL_SWEEP_STEP } from '../src/systems/collision.js';
import { angularPivot } from '../src/mass-properties.js';
import { readSleepState } from '../src/sleep.js';
import { addJoint } from '../src/joints.js';
function arcScene(flag=true) {
  const a=box(),b=box(0,10,4,0.2);
  a.id='spinner';b.id='wall';
  a.behaviors={physics:copyBehavior({kind:'physics',angularResponse:true,spin:4*Math.PI,
    ...(flag!==undefined && {rotationalSweep:flag})})};
  setCollisionParts(a,[part(10,0,2,2)]);
  return {a,b,w:world(a,b)};
}
const arcMotion=a=>[a.transform.position.x,a.transform.position.y,a.transform.rotation.z,a.behaviors.physics.spin];
for(const dt of [0.25,0.241,0.263]) test('rotational sweep catches endpoint-clear thin wall in one pass '+dt,()=>{
  const {a,w}=arcScene();const pairs=step(w,dt);
  assert.ok(a.transform.rotation.z>1 && a.transform.rotation.z<Math.PI/2);
  assert.ok(a.behaviors.physics.spin<4*Math.PI,'contact changes angular motion');
  assert.ok(Math.abs(a.behaviors.physics.spin-4*Math.PI)<=20);
  assert.equal(pairs.collisionEdges.begins.length,1);
  assert.equal(pairs.length,1,'actual final contact, not merely a synthesized event');
});
for(const flag of [false,undefined]) test('rotational sweep disabled tunnels through arc exactly as before '+flag,()=>{
  const {a,w}=arcScene(flag);step(w,0.25);near(a.transform.rotation.z,Math.PI);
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
  function run(reverse){const {a,b,w}=arcScene();const early=box(7,7,0.2,4);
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
  const pairs=step(w,0.25);near(a.transform.rotation.z,Math.PI);near(a.behaviors.physics.spin,4*Math.PI);
  assert.equal(pairs.collisionEdges.begins.length,1);
});
test('sensor beyond an angular blocking wall is not reached',()=>{
  const {a,b,w}=arcScene();const sensor=box(-7,7,0.2,4);
  sensor.behaviors={physics:copyBehavior({kind:'physics',sensor:true})};w.addChild(sensor);
  const pairs=step(w,0.25);
  assert.ok(pairs.collisionEdges.begins.some(p=>p.includes(b)));
  assert.ok(!pairs.collisionEdges.begins.some(p=>p.includes(sensor)));
});
test('COM rotation clamps around the preserved world mass pivot',()=>{
  const {a,b,w}=arcScene();a.behaviors.physics.centerOfMass=true;
  b.transform.position.x=5;b.transform.position.y=5;
  const before=angularPivot(a,composeWorldTransform(identity,a.transform));
  const pairs=step(w,0.25),after=angularPivot(a,composeWorldTransform(identity,a.transform));
  near(before[0],5);near(after[0],before[0]);near(after[1],before[1]);
  assert.ok(a.transform.rotation.z<Math.PI/2);assert.equal(pairs.collisionEdges.begins.length,1);
});
test('sample composition preserves rotated reflected nonuniform parent path',()=>{
  const {a,b}=arcScene(),parent=new Node('Parent');
  parent.transform.rotation.z=0.3;parent.transform.scale.x=-2;parent.transform.scale.y=0.7;
  parent.addChild(a);parent.addChild(b);const w=world(parent);
  const pairs=step(w,0.25);assert.ok(a.transform.rotation.z<Math.PI/2);
  assert.equal(pairs.collisionEdges.begins.length,1);
});
test('ancestor-driven rotation is swept and collision can truncate its path',()=>{
  const {a,b}=arcScene();a.behaviors.physics.spin=0;
  const parent=new Node('Driver');parent.behaviors={physics:copyBehavior({kind:'physics',angularResponse:true,spin:4*Math.PI})};
  parent.addChild(a);const w=world(parent,b);const pairs=step(w,0.25);
  assert.ok(parent.transform.rotation.z<Math.PI/2);assert.equal(pairs.collisionEdges.begins.length,1);
});
test('rotation glide uses the same arc as spin',()=>{
  const {a,w}=arcScene();a.behaviors.physics.spin=0;
  startMove(a,{kind:'rotateBy',dz:180,seconds:0.25,easing:'linear'});
  const pairs=step(w,0.25);assert.ok(a.transform.rotation.z<Math.PI/2);assert.equal(pairs.collisionEdges.begins.length,1);
});
test('position servo stays torque-free while authored spin sweeps',()=>{
  const {a,w}=arcScene();a.behaviors.physics.positionServo={enabled:true,target:{x:0,y:0},speed:120,strength:360};
  step(w,0.25);assert.ok(a.transform.rotation.z<Math.PI/2);
  near(a.transform.position.x,0);near(a.transform.position.y,0);
});
test('hinge motor rotation sweeps after motor forces and joint projection',()=>{
  const {a,w}=arcScene();a.behaviors.physics.spin=0;
  addJoint(w,{kind:'HINGE',name:'Motor',a:{x:0,y:0},b:{nodeId:a.id,x:0,y:0},motorEnabled:true,motorSpeed:720,motorStrength:10000});
  const pairs=step(w,0.25);assert.ok(a.transform.rotation.z>1 && a.transform.rotation.z<Math.PI/2);
  assert.equal(pairs.collisionEdges.begins.length,1);
});
for(const oneWay of [false,true]) test('one-way face policy is unchanged by angular sampling '+oneWay,()=>{
  const {a,b,w}=arcScene();b.behaviors={physics:copyBehavior({kind:'physics',oneWay})};
  const pairs=step(w,0.25);
  // The offset part starts above the platform and enters its top face.
  assert.ok(a.transform.rotation.z<Math.PI/2);assert.equal(pairs.collisionEdges.begins.length,1);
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
