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
import { spawnAction, runRules, executeNodeAction } from '../src/systems/rules.js';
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
